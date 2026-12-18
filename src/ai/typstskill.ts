/** Built-in Typst skill injected into the system prompt for Typst projects (Typst 0.15, Klad specifics). */
export const TYPST_SKILL = `# Typst project context (Typst 0.15)

This project is edited in Klad, which compiles Typst with the workspace folder as the project root.

## Language essentials

- Three modes: markup (default), math ($...$), and code (#...). Comments: //, /* ... */.
- Structure: = Heading, == Subheading; *bold*, _italic_; bullet list - item, numbered + item or 1. item; term list / term: body.
- Labels and references: = Section <sec> ... then @sec (or #ref(sec)).
- Code: #let x = 5; #let f(x) = x * 2; call with #f(3). Blocks with #{ ... } or #(...).
- #set changes defaults for the rest of the document (e.g. #set text(size: 11pt), #set page(margin: 2cm)).
- #show restyles elements (e.g. #show heading: it => it.body; #show link: it => underline(it.body)). Show rules only affect content after them - put them near the top.
- Spacing: #v(1fr), #h(1cm); page break #pagebreak(); alignment #align(center)[...].
- Tables: #table(columns: 2, [a], [b]) for content tables; #grid for pure layout.
- Images: #image("img.png", width: 60%).
- Packages: #import "@preview/cetz:0.3.4" for registry packages (Klad has a package manager); local files: #import "utils.typ": helper.

## Math mode

$x^2$, $y_1$, fractions $a/b$, roots $sqrt(x)$, $sum_(i=0)^n i$. Math is spacing-sensitive: spaces affect layout.

## Common pitfalls

- #set page(margin: ...) accepts a length, or (x: .., y: ..); not a bare string.
- Variables defined with #let are visible only after their definition point in document order.
- Do not invent Typst functions; when unsure of an exact signature, keep the edit minimal and compile.
- String escapes: \\" and \\\\ inside strings; unicode escapes \\u{1F600}.

## Klad specifics

- The workspace folder is the compile root: #import paths resolve relative to it.
- Unsaved editor buffers are included in compiles, but prefer making edits and then compiling.
- Call the compile_typst tool after every Typst edit to verify. Errors report 1-based line numbers and file names; fix them before finishing.`;
