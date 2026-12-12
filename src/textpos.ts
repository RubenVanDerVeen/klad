/**
 * Byte-offset conversion between CodeMirror (UTF-16 code units) and the
 * Rust/typst world (UTF-8 bytes). The editor buffers are LF-normalized
 * and travel verbatim to compile_typst, so UTF-8 offsets are stable ids
 * for source positions on both sides of the IPC boundary.
 */

/** CodeMirror offset (UTF-16 code units) -> UTF-8 byte offset. */
export function posToUtf8(text: string, pos: number): number {
  return new TextEncoder().encode(text.slice(0, Math.min(pos, text.length))).length;
}

/** UTF-8 byte offset -> CodeMirror offset (UTF-16 code units), clamped. */
export function utf8ToPos(text: string, byte: number): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    if (bytes >= byte) return i;
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        if (bytes + 4 > byte) return i; // lands inside the pair: pair start
        bytes += 4;
        i++;
        continue;
      }
    }
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
  }
  return text.length;
}
