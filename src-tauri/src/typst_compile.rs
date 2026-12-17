//! Typst live preview backend.
//!
//! Verified against typst 0.15.1 + typst-assets 0.15.1.
//!
//! API surface (pinned 0.15.1):
//! - `typst::compile::<PagedDocument>(&dyn World) -> Warned<SourceResult<PagedDocument>>`
//!   where `Warned { output, warnings: EcoVec<SourceDiagnostic> }` and
//!   `SourceResult<T> = Result<T, EcoVec<SourceDiagnostic>>`.
//! - `typst::World` trait requires: `library`, `book`, `main`, `source`, `file`,
//!   `font`, `today` (no `package`/`resolve` in this version).
//! - `typst::Source::detached(text) -> Source` (root = `/main.typ`, interned
//!   via `RootedPath`/`VirtualRoot::Project`); the detached entry file keeps
//!   that id so a detached compile reuses its parsed source.
//! - `typst_syntax::Source::replace(&str) -> Range<usize>` patches a source
//!   in place: it diffs old/new by common prefix/suffix and reparses only
//!   the edited region (falling back to a full parse when it cannot).
//! - `typst_assets::fonts() -> impl Iterator<Item = &'static [u8]>` (feature
//!   `fonts`); paired with `Font::new(Bytes::new(bytes), 0)` and
//!   `FontBook::push(info)`.
//! - `typst_svg::svg(page: &Page, opts: &SvgOptions) -> String` for per-page
//!   SVG; `SvgOptions: Default` (both fields default to `false`).
//! - Diagnostics: `SourceDiagnostic { span: DiagSpan, message: EcoString, .. }`.
//!   Resolve the byte range via `WorldExt::range(diag.span)` and convert to a
//!   1-based line with the span's file's `Source::lines().byte_to_line`.
//!
//! Workspace / folder mode: when the frontend passes a `root` and a `path` that
//! lies under it, the entry's `FileId` is project-rooted and lookups in
//! `source()` / `file()` resolve to files on disk under `root`, with
//! `overrides` (forward-slash relpaths of dirty buffers) shadowing the disk.
//! `VirtualRoot::Project` is a unit variant in 0.15.1, so the project root
//! path lives in `SingleFileWorld.context` rather than on the FileId.
//!
//! Live preview keeps a session of parsed sources: an edit patches the
//! stored `Source` (only the edited region is reparsed) instead of parsing
//! the file again, and the session is dropped when the compile context
//! changes, so another project's files cannot leak into a preview.

use serde::Serialize;
use std::collections::HashMap;
#[cfg(feature = "typst")]
use std::path::PathBuf;
#[cfg(feature = "typst")]
use std::sync::{Arc, Mutex, OnceLock};
#[cfg(feature = "typst")]
use std::time::{SystemTime, UNIX_EPOCH};
#[cfg(feature = "typst")]
use typst::diag::{FileError, SourceDiagnostic};
#[cfg(feature = "typst")]
use typst::foundations::Bytes;
#[cfg(feature = "typst")]
use typst::introspection::PagedPosition;
#[cfg(feature = "typst")]
use typst::layout::{Abs, Point};
#[cfg(feature = "typst")]
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
#[cfg(feature = "typst")]
use typst::text::{Font, FontBook};
#[cfg(feature = "typst")]
use typst::utils::LazyHash;
#[cfg(feature = "typst")]
use typst::{LibraryExt, World, WorldExt};
#[cfg(feature = "typst")]
use typst_kit::downloader::SystemDownloader;
#[cfg(feature = "typst")]
use typst_kit::packages::{FsPackages, SystemPackages, UniversePackages};

/// Cross-boundary contract: lite builds (feature "typst" disabled) return
/// this marker from every typst command; `src/preview.ts` matches the
/// `typst-preview-unavailable` prefix to show its unavailable notice.
/// Change both sides together.
#[cfg(not(feature = "typst"))]
pub(crate) const TYPST_UNAVAILABLE: &str = "typst-preview-unavailable";

#[cfg(not(feature = "typst"))]
fn unavailable() -> String {
    format!("{TYPST_UNAVAILABLE}: Typst preview is not available in this build")
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TypstError {
    pub message: String,
    pub line: Option<u32>,
    pub file: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct TypstResult {
    pub pages: Vec<String>,
    pub errors: Vec<TypstError>,
    /// Generation of the cached compile this result came from; `0` on error.
    pub gen: u64,
    /// Per-page size in typst pt.
    pub page_sizes: Vec<PageSize>,
}

/// Page dimensions in typst pt.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PageSize {
    pub width: f64,
    pub height: f64,
}

/// Jump destination: `file: None` = the main entry (the active tab).
#[derive(Debug, Clone, Serialize)]
pub struct JumpTarget {
    pub file: Option<String>,
    pub byte: usize,
}

/// Rendered position of a source offset; `page` is 1-based, `x`/`y` are pt.
#[derive(Debug, Clone, Serialize)]
pub struct PagePoint {
    pub page: usize,
    pub x: f64,
    pub y: f64,
}

/// The last successful compile, kept for jump queries.
#[derive(Default)]
pub struct PreviewCache {
    #[cfg(feature = "typst")]
    inner: Mutex<Option<CachedCompile>>,
    /// Parsed sources kept across compiles, so an edit reparses only the
    /// changed region instead of the whole file.
    #[cfg(feature = "typst")]
    session: Arc<Mutex<SourceSession>>,
}

#[cfg(feature = "typst")]
struct CachedCompile {
    gen: u64,
    world: SingleFileWorld,
    doc: typst_layout::PagedDocument,
}

/// Which files a compile may touch.
///
/// Sources are reused only inside the same context: `FileId`s are interned
/// per virtual path, so the same relative path in two projects - or two
/// detached files - shares an id and would otherwise serve each other's
/// content.
#[cfg(feature = "typst")]
#[derive(Clone, PartialEq, Eq, Hash)]
enum CompileContext {
    /// Files resolve under the project root.
    Rooted(PathBuf),
    /// Single-file compile; only the entry file exists.
    Detached(Option<PathBuf>),
}

/// Parsed sources kept across compiles, keyed by context and file id.
#[cfg(feature = "typst")]
#[derive(Default)]
struct SourceSession {
    /// Context of the last compile; a change drops the cached sources.
    context: Option<CompileContext>,
    sources: HashMap<(CompileContext, FileId), Source>,
}

#[cfg(feature = "typst")]
impl SourceSession {
    /// Start a compile in `context`, dropping the sources of the previous
    /// context so another project's files cannot leak into this preview.
    fn enter(&mut self, context: &CompileContext) {
        if self.context.as_ref() != Some(context) {
            self.sources.clear();
            self.context = Some(context.clone());
        }
    }

    /// The source for `id` carrying exactly `text`.
    ///
    /// Unchanged text reuses the parsed tree; changed text is patched, so
    /// only the edited region is reparsed.
    fn source(&mut self, context: &CompileContext, id: FileId, text: &str) -> Source {
        let key = (context.clone(), id);
        let mut cached = self.sources.remove(&key);
        let source = match cached.as_mut() {
            Some(cached) => {
                if cached.text() != text {
                    cached.replace(text);
                }
                (*cached).clone()
            }
            None => Source::new(id, text.to_string()),
        };
        // Invariant: a served source carries the text it was asked for; a
        // stale source would preview older content than the buffer holds.
        debug_assert_eq!(source.text(), text);
        self.sources.insert(key, source.clone());
        source
    }
}

#[cfg(feature = "typst")]
impl PreviewCache {
    /// Store the latest successful compile; returns its generation.
    fn store(&self, world: SingleFileWorld, doc: typst_layout::PagedDocument) -> u64 {
        let mut guard = self.inner.lock().expect("preview cache poisoned");
        let gen = guard.as_ref().map_or(1, |c| c.gen + 1);
        *guard = Some(CachedCompile { gen, world, doc });
        gen
    }

    /// State every world of this preview shares.
    fn shared(&self) -> WorldShared {
        WorldShared {
            packages: system_packages().clone(),
            session: self.session.clone(),
        }
    }

    /// Source of the entry file, taken from the session so an edit reparses
    /// only the changed region.
    fn entry_source(&self, context: &CompileContext, id: FileId, text: &str) -> Source {
        let mut session = self.session.lock().expect("source session poisoned");
        session.enter(context);
        session.source(context, id, text)
    }

    #[cfg(test)]
    fn peek_for_test(&self) -> std::sync::MutexGuard<'_, Option<CachedCompile>> {
        self.inner.lock().expect("preview cache poisoned")
    }
}

/// `tauri::State` requires `Send + Sync + 'static`; check it at compile time.
#[allow(dead_code)]
fn _assert_preview_cache_is_send_sync() {
    fn is_send_sync<T: Send + Sync>() {}
    is_send_sync::<PreviewCache>();
}

/// Process-wide state every world of a preview shares.
#[cfg(feature = "typst")]
#[derive(Clone)]
struct WorldShared {
    packages: Arc<SystemPackages>,
    session: Arc<Mutex<SourceSession>>,
}

#[cfg(feature = "typst")]
impl WorldShared {
    /// Source for `id` carrying `text`, taken from the session so an
    /// unchanged file is not reparsed.
    fn session_source(&self, context: &CompileContext, id: FileId, text: &str) -> Source {
        let mut session = self.session.lock().expect("source session poisoned");
        session.source(context, id, text)
    }
}

/// v1 World with an optional workspace overlay: source from the editor
/// buffer, embedded fonts, package lookup matching the typst CLI, and (for a
/// rooted context) project-rooted file lookups against that root with an
/// `overrides` hashmap shadowing dirty buffers.
#[cfg(feature = "typst")]
struct SingleFileWorld {
    source: Source,
    context: CompileContext,
    overrides: HashMap<String, String>,
    shared: WorldShared,
}

#[cfg(feature = "typst")]
impl SingleFileWorld {
    // klad's editor buffer is already LF-normalized (AGENTS.md); no CRLF here.
    fn new(
        source: Source,
        context: CompileContext,
        overrides: HashMap<String, String>,
        shared: WorldShared,
    ) -> Self {
        Self {
            source,
            context,
            overrides,
            shared,
        }
    }

    /// Read one file out of a package, obtaining (downloading if needed)
    /// the package directory first.
    // ponytail: re-reads package files from disk every compile; fine at
    // human typing rates — add an in-memory cache only if preview feels slow.
    fn package_file(
        &self,
        id: FileId,
        spec: &typst::syntax::package::PackageSpec,
    ) -> Result<Bytes, FileError> {
        let root = self.shared.packages.obtain(spec)?;
        root.load(id.vpath())
    }
}

/// Package lookup matching the typst CLI: OS data dir, OS cache dir, then
/// download from packages.typst.org for the `preview` namespace.
///
/// Built once per process: the handle only knows directories, so rebuilding
/// it per compile buys nothing.
#[cfg(feature = "typst")]
fn system_packages() -> &'static Arc<SystemPackages> {
    static PACKAGES: OnceLock<Arc<SystemPackages>> = OnceLock::new();
    PACKAGES.get_or_init(|| {
        Arc::new(SystemPackages::from_parts(
            FsPackages::system_data(),
            FsPackages::system_cache(),
            UniversePackages::new(SystemDownloader::new(concat!(
                "klad/",
                env!("CARGO_PKG_VERSION")
            ))),
        ))
    })
}

/// The typst standard library, built once per process.
///
/// `Library::default()` is expensive and never changes; the `LazyHash` keeps
/// its hash cached, so comemo sees the same library across compiles.
#[cfg(feature = "typst")]
fn library() -> &'static LazyHash<typst::Library> {
    static LIBRARY: OnceLock<LazyHash<typst::Library>> = OnceLock::new();
    LIBRARY.get_or_init(|| LazyHash::new(typst::Library::default()))
}

// ponytail: OnceLock rather than LazyLock — `world` instances are short-lived
// (one per Tauri command call) but the embedded font book + bytes are the
// heavy part and benefit from a single parse per process, not per compile.
#[cfg(feature = "typst")]
fn fonts() -> &'static (LazyHash<FontBook>, Vec<Font>) {
    static FONTS: OnceLock<(LazyHash<FontBook>, Vec<Font>)> = OnceLock::new();
    FONTS.get_or_init(|| {
        let mut book = FontBook::new();
        let mut fonts = Vec::new();
        for bytes in typst_assets::fonts() {
            // typst-assets' `fonts()` returns font file bytes; each
            // .otf/.ttf is a single-face collection here, so index 0.
            let data = Bytes::new(bytes.to_vec());
            if let Some(font) = Font::new(data, 0) {
                book.push(font.info().clone());
                fonts.push(font);
            }
        }
        (LazyHash::new(book), fonts)
    })
}

/// File id of the entry file in a detached compile.
///
/// Matches the id `Source::detached` assigns, so a detached compile reuses
/// the source parsed for the previous edit.
#[cfg(feature = "typst")]
fn detached_id() -> FileId {
    static ID: OnceLock<FileId> = OnceLock::new();
    *ID.get_or_init(|| {
        let vpath = VirtualPath::new("main.typ").expect("\"main.typ\" is a valid virtual path");
        RootedPath::new(VirtualRoot::Project, vpath).intern()
    })
}

#[cfg(feature = "typst")]
impl World for SingleFileWorld {
    fn library(&self) -> &LazyHash<typst::Library> {
        library()
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &fonts().0
    }

    fn main(&self) -> FileId {
        self.source.id()
    }

    fn source(&self, id: FileId) -> typst::diag::FileResult<Source> {
        if id == self.source.id() {
            return Ok(self.source.clone());
        }

        if let VirtualRoot::Package(spec) = id.root() {
            let bytes = self.package_file(id, spec)?;
            let text = String::from_utf8(bytes.to_vec()).map_err(|_| FileError::InvalidUtf8)?;
            return Ok(Source::new(id, text));
        }

        // Project-rooted lookup.
        let CompileContext::Rooted(root) = &self.context else {
            return Err(FileError::NotFound(PathBuf::from(
                id.vpath().get_with_slash(),
            )));
        };
        // Use the no-leading-slash form so override keys (forward-slash
        // relpaths) match directly.
        let rel = id.vpath().get_without_slash().to_string();
        let text = match self.overrides.get(&rel) {
            Some(text) => text.clone(),
            None => {
                let path = id.vpath().realize(root).map_err(FileError::Realize)?;
                std::fs::read_to_string(&path).map_err(|e| FileError::from_io(e, &path))?
            }
        };
        Ok(self.shared.session_source(&self.context, id, &text))
    }

    fn file(&self, id: FileId) -> typst::diag::FileResult<Bytes> {
        if id == self.source.id() {
            return Ok(Bytes::from_string(self.source.text().to_string()));
        }

        if let VirtualRoot::Package(spec) = id.root() {
            return self.package_file(id, spec);
        }

        // Project-rooted lookup (raw bytes, e.g. images).
        let CompileContext::Rooted(root) = &self.context else {
            return Err(FileError::NotFound(PathBuf::from(
                id.vpath().get_with_slash(),
            )));
        };
        let path = id.vpath().realize(root).map_err(FileError::Realize)?;
        let bytes = std::fs::read(&path).map_err(|e| FileError::from_io(e, &path))?;
        Ok(Bytes::new(bytes))
    }

    fn font(&self, index: usize) -> Option<Font> {
        fonts().1.get(index).cloned()
    }

    fn today(
        &self,
        _offset: Option<typst::foundations::Duration>,
    ) -> Option<typst::foundations::Datetime> {
        // ponytail: UTC date. A "true local" date needs Win32
        // GetTimeZoneInformation / libc localtime_r, neither in std. The spec
        // §3.1 says "verify against the pinned version's `World::today`
        // signature"; the signature only needs `Option<Datetime>`, and
        // typst's `datetime.today()` without an offset just uses the value
        // we hand back. Users on CET see UTC dates — accept the discrepancy
        // for v1; add a local-zone shim when datetime matters to a layout.
        let (y, m, d) = utc_ymd(SystemTime::now());
        typst::foundations::Datetime::from_ymd(y, m, d)
    }
}

#[cfg(feature = "typst")]
impl typst_ide::IdeWorld for SingleFileWorld {
    fn upcast(&self) -> &dyn World {
        self
    }
}

/// Forward-slash relpath of `path` under `root`, or `None` when outside (or
/// equal to root). Accepts both `/` and `\` separators in inputs.
#[cfg(feature = "typst")]
fn rel_path_under(root: &str, path: &str) -> Option<String> {
    let norm = |p: &str| p.replace('\\', "/");
    let r = norm(root).trim_end_matches('/').to_string();
    let p = norm(path).trim_end_matches('/').to_string();
    if !p.starts_with(&format!("{r}/")) {
        return None;
    }
    Some(p[r.len() + 1..].to_string())
}

/// Resolve a `SourceDiagnostic` to the banner shape: message, 1-based line in
/// the span's source (when resolvable), and the span's file vpath.
#[cfg(feature = "typst")]
fn format_diag(world: &SingleFileWorld, d: &SourceDiagnostic) -> TypstError {
    let message = d.message.to_string();
    let span_id = d.span.id();
    let line = span_id.and_then(|id| {
        let range = world.range(d.span)?;
        let src = world.source(id).ok()?;
        let line0 = src.lines().byte_to_line(range.start)?;
        Some((line0 as u32) + 1)
    });
    let file = span_id.map(|id| id.vpath().get_without_slash().to_string());
    TypstError {
        message,
        line,
        file,
    }
}

/// `async` = run this sync body on the blocking threadpool: a plain sync
/// command executes inline on the IPC/main thread in Tauri 2, and a first-use
/// package download would freeze the whole window. invoke() is unchanged.
#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
pub fn compile_typst(
    state: tauri::State<'_, PreviewCache>,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    compile_impl(&state, text, path, root, overrides)
}

/// Lite-build stub: the preview frontend matches `TYPST_UNAVAILABLE`.
#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
#[allow(unused_variables)]
pub fn compile_typst(
    state: tauri::State<'_, PreviewCache>,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    Err(unavailable())
}

/// Resolve a click on a rendered page to a source position.
#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
pub fn typst_jump_from_click(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    page: usize,
    x: f64,
    y: f64,
) -> Result<Option<JumpTarget>, String> {
    Ok(jump_from_click_impl(&state, gen, page, x, y))
}

/// Lite-build stub: the preview frontend matches `TYPST_UNAVAILABLE`.
#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
#[allow(unused_variables)]
pub fn typst_jump_from_click(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    page: usize,
    x: f64,
    y: f64,
) -> Result<Option<JumpTarget>, String> {
    Err(unavailable())
}

/// Resolve a source offset to its rendered position(s).
#[cfg(feature = "typst")]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
pub fn typst_jump_from_cursor(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    byte: usize,
) -> Result<Vec<PagePoint>, String> {
    Ok(jump_from_cursor_impl(&state, gen, byte))
}

/// Lite-build stub: the preview frontend matches `TYPST_UNAVAILABLE`.
#[cfg(not(feature = "typst"))]
#[tauri::command(async)]
#[allow(dead_code)] // Tauri generates a parallel command wrapper; this symbol is reachable only via invoke_handler
#[allow(unused_variables)]
pub fn typst_jump_from_cursor(
    state: tauri::State<'_, PreviewCache>,
    gen: u64,
    byte: usize,
) -> Result<Vec<PagePoint>, String> {
    Err(unavailable())
}

/// Compile `text` and remember the result in `cache` for jump queries.
#[cfg(feature = "typst")]
pub fn compile_impl(
    cache: &PreviewCache,
    text: String,
    path: Option<String>,
    root: Option<String>,
    overrides: HashMap<String, String>,
) -> Result<TypstResult, String> {
    // Choose entry source: project-rooted when both `path` and `root` are
    // supplied and `path` lies under `root`; detached fallback otherwise.
    if let (Some(p), Some(r)) = (path.as_deref(), root.as_deref()) {
        if let Some(rel) = rel_path_under(r, p) {
            let vpath = VirtualPath::new(rel.as_str()).map_err(|e| e.to_string())?;
            let id = RootedPath::new(VirtualRoot::Project, vpath).intern();
            let context = CompileContext::Rooted(PathBuf::from(r));
            let source = cache.entry_source(&context, id, &text);
            let world = SingleFileWorld::new(source, context, overrides, cache.shared());
            return compile_with_world(cache, world);
        }
    }
    let context = CompileContext::Detached(path.map(PathBuf::from));
    let source = cache.entry_source(&context, detached_id(), &text);
    let world = SingleFileWorld::new(source, context, overrides, cache.shared());
    compile_with_world(cache, world)
}

/// Click on a rendered page -> source position. `None` when the generation is
/// stale or the click hits nothing.
#[cfg(feature = "typst")]
pub fn jump_from_click_impl(
    cache: &PreviewCache,
    gen: u64,
    page: usize,
    x: f64,
    y: f64,
) -> Option<JumpTarget> {
    let guard = cache.inner.lock().ok()?;
    let cached = guard.as_ref()?;
    if cached.gen != gen {
        return None;
    }
    let pos = PagedPosition {
        page: std::num::NonZeroUsize::new(page)?,
        point: Point::new(Abs::pt(x), Abs::pt(y)),
    };
    match typst_ide::jump_from_click(&cached.world, &cached.doc, &pos)? {
        typst_ide::Jump::File(id, byte) => {
            // `file: None` when the click maps into the main entry; otherwise
            // the import's vpath, resolved like `format_diag` resolves error
            // files.
            let file = if id == cached.world.main() {
                None
            } else {
                Some(id.vpath().get_without_slash().to_string())
            };
            Some(JumpTarget { file, byte })
        }
        // Jump::Url / Jump::Position: no-op in v1.
        _ => None,
    }
}

/// Source offset -> rendered position(s). Empty when the generation is stale
/// or the offset is not rendered.
#[cfg(feature = "typst")]
pub fn jump_from_cursor_impl(cache: &PreviewCache, gen: u64, byte: usize) -> Vec<PagePoint> {
    let Ok(guard) = cache.inner.lock() else {
        return vec![];
    };
    let Some(cached) = guard.as_ref() else {
        return vec![];
    };
    if cached.gen != gen {
        return vec![];
    }
    let Ok(source) = cached.world.source(cached.world.main()) else {
        return vec![];
    };
    typst_ide::jump_from_cursor(&cached.doc, &source, byte)
        .into_iter()
        .map(|p| PagePoint {
            page: p.page.get(),
            x: p.point.x.to_pt(),
            y: p.point.y.to_pt(),
        })
        .collect()
}

#[cfg(all(test, feature = "typst"))]
fn compile_with_packages(text: String, packages: SystemPackages) -> Result<TypstResult, String> {
    let cache = PreviewCache::default();
    let context = CompileContext::Detached(None);
    let source = cache.entry_source(&context, detached_id(), &text);
    let shared = WorldShared {
        packages: Arc::new(packages),
        session: cache.session.clone(),
    };
    let world = SingleFileWorld::new(source, context, HashMap::new(), shared);
    compile_with_world(&cache, world)
}

#[cfg(feature = "typst")]
fn compile_with_world(cache: &PreviewCache, world: SingleFileWorld) -> Result<TypstResult, String> {
    let warned = typst::compile::<typst_layout::PagedDocument>(&world);
    // Warnings are out-of-band; v1 banner shows errors only. Surfacing
    // warnings can land in a later polish slice.
    let _ = warned.warnings;
    match warned.output {
        Ok(document) => {
            let opts = typst_svg::SvgOptions::default();
            let mut pages = Vec::new();
            let mut page_sizes = Vec::new();
            for page in document.pages() {
                pages.push(typst_svg::svg(page, &opts));
                page_sizes.push(PageSize {
                    width: page.frame.width().to_pt(),
                    height: page.frame.height().to_pt(),
                });
            }
            // Only a successful compile updates the cache; the last good
            // compile survives a broken one.
            let gen = cache.store(world, document);
            Ok(TypstResult {
                pages,
                errors: vec![],
                gen,
                page_sizes,
            })
        }
        Err(diags) => {
            let errors = diags.iter().map(|d| format_diag(&world, d)).collect();
            Ok(TypstResult {
                pages: vec![],
                errors,
                gen: 0,
                page_sizes: vec![],
            })
        }
    }
}

/// Convert a `SystemTime` to a (year, month, day) tuple in UTC. Howard
/// Hinnant's civil-from-days algorithm: ~15 lines, no `chrono`/`time` dep.
#[cfg(feature = "typst")]
fn utc_ymd(now: SystemTime) -> (i32, u8, u8) {
    let secs = now
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    civil_from_unix_days(secs / 86_400)
}

// Hinnant's civil_from_days: takes days since 1970-01-01, returns (y,m,d).
// See http://howardhinnant.github.io/date_algorithms.html#civil_from_days.
#[cfg(feature = "typst")]
fn civil_from_unix_days(z: i64) -> (i32, u8, u8) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = doy - (153 * mp + 2) / 5 + 1; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    let y = if m <= 2 { y + 1 } else { y };
    (y as i32, m as u8, d as u8)
}

#[cfg(all(test, feature = "typst"))]
mod tests {
    use super::*;
    use std::any::Any;
    use std::io::{ErrorKind, Read};
    use std::path::Path;
    use typst_kit::downloader::Downloader;
    use typst_kit::packages::{FsPackages, SystemPackages, UniversePackages};

    /// Downloader that never touches the network — tests must not download.
    struct NoNetwork;

    impl Downloader for NoNetwork {
        fn stream(
            &self,
            _key: &dyn Any,
            _url: &str,
        ) -> std::io::Result<(Option<usize>, Box<dyn Read>)> {
            Err(std::io::Error::new(
                ErrorKind::NotFound,
                "no network in tests",
            ))
        }
    }

    /// Packages with a temp data dir, no cache dir, and a dead universe URL.
    /// FsPackages' root is the "packages" dir itself (mirrors
    /// `FsPackages::system_data()` passing `data_dir.join("typst/packages")`).
    fn test_packages(data_dir: &Path) -> SystemPackages {
        SystemPackages::from_parts(
            Some(FsPackages::new(data_dir.join("typst/packages"))),
            None,
            UniversePackages::with_url(NoNetwork, "http://127.0.0.1:9"),
        )
    }

    /// Create `<tmp>/typst/packages/local/tiny/0.1.0/` with a minimal package.
    fn fixture_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("klad-typst-pkg-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let pkg = dir.join("typst/packages/local/tiny/0.1.0");
        std::fs::create_dir_all(&pkg).unwrap();
        std::fs::write(
            pkg.join("typst.toml"),
            "[package]\nname = \"tiny\"\nversion = \"0.1.0\"\nentrypoint = \"lib.typ\"\n",
        )
        .unwrap();
        std::fs::write(pkg.join("lib.typ"), "#let greeting = \"hello package\"\n").unwrap();
        dir
    }

    /// Write a file at `<root>/<rel>`, creating parent dirs as needed.
    fn write_file(root: &Path, rel: &str, content: &str) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, content).unwrap();
    }

    /// Test-only wrapper: invoke the command exactly as the IPC layer does,
    /// exercising the (path, root, overrides) surface.
    fn compile_with(
        text: &str,
        path: Option<&str>,
        root: Option<&str>,
        overrides: HashMap<String, String>,
    ) -> TypstResult {
        compile_impl(
            &PreviewCache::default(),
            text.to_string(),
            path.map(String::from),
            root.map(String::from),
            overrides,
        )
        .unwrap()
    }

    #[test]
    fn imports_local_package() {
        let dir = fixture_dir("local");
        let r = compile_with_packages(
            "#import \"@local/tiny:0.1.0\": greeting\n#greeting".to_string(),
            test_packages(&dir),
        )
        .unwrap();
        assert!(r.errors.is_empty(), "errors: {:?}", r.errors);
        assert_eq!(r.pages.len(), 1);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn missing_package_is_clean_error() {
        let dir = fixture_dir("missing");
        let r = compile_with_packages(
            "#import \"@local/missing:9.9.9\": x".to_string(),
            test_packages(&dir),
        )
        .unwrap();
        assert!(!r.errors.is_empty());
        assert!(r.pages.is_empty());
        assert!(
            r.errors[0].message.to_lowercase().contains("package"),
            "message: {}",
            r.errors[0].message
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn compiles_trivial_doc() {
        let r = compile_with("#set page(width: 40pt)\nHi", None, None, HashMap::new());
        assert!(r.errors.is_empty(), "unexpected errors: {:?}", r.errors);
        assert!(!r.pages.is_empty(), "expected at least one page");
        assert!(
            r.pages[0].contains("<svg"),
            "page should be an SVG: {}",
            &r.pages[0][..r.pages[0].len().min(200)]
        );
    }

    #[test]
    fn returns_errors_for_broken_doc() {
        // malformed: width takes a value, not empty
        let r = compile_impl(
            &PreviewCache::default(),
            "#set page(width: )".into(),
            None,
            None,
            HashMap::new(),
        )
        .unwrap();
        assert!(r.pages.is_empty(), "expected no pages on compile error");
        assert!(!r.errors.is_empty(), "expected at least one error");
    }

    #[test]
    fn imports_error_without_root() {
        // preserves old v1 coverage (was: include_is_clean_error_in_v1)
        let result = compile_with("#import \"other.typ\": x\n#x", None, None, HashMap::new());
        assert!(!result.errors.is_empty());
    }

    #[test]
    fn project_imports_resolve_across_files() {
        let root = fixture_dir("ws_project_imports");
        write_file(&root, "lib.typ", "#let greeting = [hello]");
        write_file(
            &root,
            "ch1/main.typ",
            "#import \"../lib.typ\": greeting\n#greeting",
        );
        let result = compile_with(
            "#import \"../lib.typ\": greeting\n#greeting",
            Some(root.join("ch1/main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            HashMap::new(),
        );
        std::fs::remove_dir_all(&root).ok();
        assert!(result.errors.is_empty(), "errors: {:?}", result.errors);
        assert_eq!(result.pages.len(), 1);
    }

    #[test]
    fn dirty_override_wins_over_disk() {
        let root = fixture_dir("ws_dirty_override");
        // disk copy is broken; override supplies valid text -> compile succeeds only if override used
        write_file(&root, "lib.typ", "#let greeting = ");
        write_file(
            &root,
            "main.typ",
            "#import \"lib.typ\": greeting\n#greeting",
        );
        let mut overrides = HashMap::new();
        overrides.insert("lib.typ".to_string(), "#let greeting = [hi]".to_string());
        let result = compile_with(
            "#import \"lib.typ\": greeting\n#greeting",
            Some(root.join("main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            overrides,
        );
        std::fs::remove_dir_all(&root).ok();
        assert!(result.errors.is_empty(), "errors: {:?}", result.errors);
    }

    #[test]
    fn missing_import_stays_clean_error() {
        let root = fixture_dir("ws_missing_import");
        let result = compile_with(
            "#import \"nope.typ\": x\n#x",
            Some(root.join("main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            HashMap::new(),
        );
        std::fs::remove_dir_all(&root).ok();
        assert!(!result.errors.is_empty());
        assert!(
            result.errors[0].message.contains("nope.typ"),
            "msg: {}",
            result.errors[0].message
        );
    }

    #[test]
    fn error_in_imported_file_carries_file() {
        let root = fixture_dir("ws_error_file");
        write_file(&root, "lib.typ", "#assert(false)");
        write_file(&root, "main.typ", "#import \"lib.typ\"\n");
        let result = compile_with(
            "#import \"lib.typ\"\n",
            Some(root.join("main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            HashMap::new(),
        );
        std::fs::remove_dir_all(&root).ok();
        assert!(!result.errors.is_empty());
        assert_eq!(result.errors[0].file.as_deref(), Some("lib.typ"));
        assert_eq!(result.errors[0].line, Some(1));
    }

    #[test]
    fn entry_outside_root_falls_back_to_detached() {
        let root = fixture_dir("ws_outside_root");
        let elsewhere = fixture_dir("ws_outside_elsewhere");
        write_file(&root, "lib.typ", "#let greeting = [hi]");
        let result = compile_with(
            "#import \"lib.typ\": greeting\n#greeting",
            Some(elsewhere.join("main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            HashMap::new(),
        );
        std::fs::remove_dir_all(&root).ok();
        std::fs::remove_dir_all(&elsewhere).ok();
        assert!(
            !result.errors.is_empty(),
            "entry outside root must behave as detached"
        );
    }

    /// Compile detached text through the cached compile path.
    fn compile_for_test(cache: &PreviewCache, text: &str) -> TypstResult {
        compile_impl(cache, text.to_string(), None, None, HashMap::new()).unwrap()
    }

    #[test]
    fn jump_cursor_then_click_round_trips() {
        let cache = PreviewCache::default();
        let text = "Hello _world_ end";
        let result = compile_for_test(&cache, text);
        assert!(result.errors.is_empty(), "{:?}", result.errors);
        assert_eq!(result.page_sizes.len(), 1);
        assert!(
            result.page_sizes[0].width > 500.0 && result.page_sizes[0].width < 700.0,
            "A4 pt"
        );

        let byte = text.find("world").unwrap();
        let pts = jump_from_cursor_impl(&cache, result.gen, byte);
        assert!(!pts.is_empty());
        assert_eq!(pts[0].page, 1);
        assert!(pts[0].y > 0.0);

        let target = jump_from_click_impl(&cache, result.gen, pts[0].page, pts[0].x, pts[0].y)
            .expect("click at the cursor's rendered position resolves");
        assert!(target.file.is_none(), "main file -> None");
        assert!(
            target.byte >= byte && target.byte < byte + "world".len(),
            "byte {} within world range",
            target.byte
        );
    }

    #[test]
    fn jump_stale_gen_is_noop() {
        let cache = PreviewCache::default();
        let result = compile_for_test(&cache, "Hello");
        assert!(jump_from_click_impl(&cache, result.gen + 999, 1, 100.0, 100.0).is_none());
        assert!(jump_from_cursor_impl(&cache, result.gen + 999, 0).is_empty());
    }

    #[test]
    fn jump_cursor_on_second_page() {
        let cache = PreviewCache::default();
        let text = "First\n#pagebreak()\nSecond";
        let result = compile_for_test(&cache, text);
        assert_eq!(result.page_sizes.len(), 2);
        let byte = text.find("Second").unwrap();
        let pts = jump_from_cursor_impl(&cache, result.gen, byte);
        assert!(!pts.is_empty());
        assert_eq!(pts[0].page, 2);
    }

    #[test]
    fn jump_click_in_imported_file() {
        let root = fixture_dir("ws_jump_import");
        write_file(&root, "child.typ", "importedword");
        write_file(&root, "main.typ", "#include \"child.typ\"");
        let cache = PreviewCache::default();
        let result = compile_impl(
            &cache,
            "#include \"child.typ\"".to_string(),
            Some(root.join("main.typ").to_string_lossy().into_owned()),
            Some(root.to_string_lossy().into_owned()),
            HashMap::new(),
        )
        .unwrap();
        assert!(result.errors.is_empty(), "errors: {:?}", result.errors);

        // The child's own FileId, built the way the world builder builds it.
        let byte = "importedword".len() / 2;
        let child_id =
            RootedPath::new(VirtualRoot::Project, VirtualPath::new("child.typ").unwrap()).intern();
        // Scope the cache lock: the click impl locks it again (std Mutex is
        // not reentrant).
        let (page, x, y) = {
            let guard = cache.peek_for_test();
            let cached = guard.as_ref().unwrap();
            let child_source = cached.world.source(child_id).unwrap();
            let pts = typst_ide::jump_from_cursor(&cached.doc, &child_source, byte);
            assert!(!pts.is_empty());
            (
                pts[0].page.get(),
                pts[0].point.x.to_pt(),
                pts[0].point.y.to_pt(),
            )
        };

        let target = jump_from_click_impl(&cache, result.gen, page, x, y)
            .expect("click resolves inside import");
        assert!(target.file.unwrap().ends_with("child.typ"));
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn project_file_resolves_binary_asset() {
        let root = fixture_dir("ws_binary_asset");
        write_file(
            &root,
            "tiny.svg",
            "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"><rect width=\"10\" height=\"10\" fill=\"red\"/></svg>",
        );
        let result = compile_with(
            "#image(\"tiny.svg\")",
            Some(root.join("main.typ").to_string_lossy().as_ref()),
            Some(root.to_string_lossy().as_ref()),
            HashMap::new(),
        );
        std::fs::remove_dir_all(&root).ok();
        assert!(result.errors.is_empty(), "errors: {:?}", result.errors);
        assert_eq!(result.pages.len(), 1);
    }

    /// Compile `text` in `root` through the given cache.
    fn compile_in_project(cache: &PreviewCache, root: &Path, text: &str) -> TypstResult {
        compile_impl(
            cache,
            text.to_string(),
            Some(root.join("main.typ").to_string_lossy().into_owned()),
            Some(root.to_string_lossy().into_owned()),
            HashMap::new(),
        )
        .unwrap()
    }

    #[test]
    fn patched_source_compiles_like_a_fresh_parse() {
        let cache = PreviewCache::default();
        let first = compile_for_test(&cache, "Hello _world_");
        assert!(first.errors.is_empty(), "{:?}", first.errors);
        // Each text is a different shape of edit: a word change, a wholesale
        // replacement, a deletion, and code.
        for edited in [
            "Hello _brave_ world",
            "Completely different document",
            "Hello",
            "#let x = 1\n#x",
        ] {
            let patched = compile_for_test(&cache, edited);
            assert!(patched.errors.is_empty(), "{:?}", patched.errors);
            // A stateless compile of the same text must render the same pages.
            let fresh = compile_for_test(&PreviewCache::default(), edited);
            assert_eq!(patched.pages, fresh.pages, "text: {edited:?}");
            assert_eq!(patched.page_sizes, fresh.page_sizes, "text: {edited:?}");
        }
    }

    #[test]
    fn unchanged_text_reuses_the_parsed_source() {
        let cache = PreviewCache::default();
        let first = compile_for_test(&cache, "Hello _world_");
        let second = compile_for_test(&cache, "Hello _world_");
        assert_eq!(first.pages, second.pages);
        assert_eq!(second.gen, first.gen + 1, "generation stays monotonic");
    }

    #[test]
    fn session_source_always_carries_the_requested_text() {
        let mut session = SourceSession::default();
        let context = CompileContext::Detached(None);
        let id = detached_id();
        for text in [
            "",
            "Hello",
            "Hello world",
            "Hello brave world",
            "#let x = 1",
        ] {
            let source = session.source(&context, id, text);
            assert_eq!(source.text(), text);
            let cached = session
                .sources
                .get(&(context.clone(), id))
                .expect("entry stays cached");
            assert_eq!(cached.text(), text);
        }
    }

    #[test]
    fn compiled_entry_source_matches_the_compiled_text() {
        let cache = PreviewCache::default();
        let text = "Hello _world_";
        compile_for_test(&cache, text);
        let session = cache.session.lock().expect("session poisoned");
        let source = session
            .sources
            .get(&(CompileContext::Detached(None), detached_id()))
            .expect("entry is cached");
        assert_eq!(source.text(), text);
    }

    #[test]
    fn edited_import_is_reparsed_and_not_stale() {
        let root = fixture_dir("ws_session_import");
        write_file(&root, "lib.typ", "#let greeting = [hi]");
        let entry = "#import \"lib.typ\": greeting\n#greeting";
        let cache = PreviewCache::default();
        let first = compile_in_project(&cache, &root, entry);
        assert!(first.errors.is_empty(), "errors: {:?}", first.errors);

        // The import changes in the editor: the preview must follow.
        let mut overrides = HashMap::new();
        overrides.insert("lib.typ".to_string(), "#let greeting = [bye]".to_string());
        let second = compile_impl(
            &cache,
            entry.to_string(),
            Some(root.join("main.typ").to_string_lossy().into_owned()),
            Some(root.to_string_lossy().into_owned()),
            overrides,
        )
        .unwrap();
        assert!(second.errors.is_empty(), "errors: {:?}", second.errors);
        assert_ne!(first.pages, second.pages, "preview must follow the edit");

        let child_id =
            RootedPath::new(VirtualRoot::Project, VirtualPath::new("lib.typ").unwrap()).intern();
        let session = cache.session.lock().expect("session poisoned");
        let source = session
            .sources
            .iter()
            .find(|((_, id), _)| *id == child_id)
            .map(|(_, source)| source)
            .expect("import is cached");
        assert_eq!(source.text(), "#let greeting = [bye]");
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn another_project_does_not_reuse_the_first_projects_sources() {
        let first_root = fixture_dir("ws_session_project_a");
        let second_root = fixture_dir("ws_session_project_b");
        write_file(&first_root, "lib.typ", "#let greeting = [alpha]");
        write_file(&second_root, "lib.typ", "#let greeting = [beta]");
        let entry = "#import \"lib.typ\": greeting\n#greeting";
        let cache = PreviewCache::default();
        let first = compile_in_project(&cache, &first_root, entry);
        let second = compile_in_project(&cache, &second_root, entry);
        assert!(first.errors.is_empty(), "errors: {:?}", first.errors);
        assert!(second.errors.is_empty(), "errors: {:?}", second.errors);
        assert_ne!(
            first.pages, second.pages,
            "the second project must not preview the first one's files"
        );
        std::fs::remove_dir_all(&first_root).ok();
        std::fs::remove_dir_all(&second_root).ok();
    }
}
