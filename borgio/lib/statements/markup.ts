/**
 * A small scanner for the markup inside spreadsheets and saved web pages. It
 * goes through the text once and never builds a document, so nothing in the
 * file can run, load anything, or grow.
 */
export type Token = { tag: string; close: boolean; attrs: string } | { text: string };

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", ntilde: "ñ", Ntilde: "Ñ", ccedil: "ç", Ccedil: "Ç", middot: "·", ordm: "º", ordf: "ª", uuml: "ü", Uuml: "Ü", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú" };

export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x?[0-9a-f]{1,6}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name[0] !== "#") return NAMED[name] ?? whole;
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

export function* tokens(source: string): Generator<Token> {
  let i = 0;
  while (i < source.length) {
    if (source[i] !== "<") {
      const next = source.indexOf("<", i);
      const end = next === -1 ? source.length : next;
      yield { text: source.slice(i, end) };
      i = end;
      continue;
    }
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      i = end === -1 ? source.length : end + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", i)) {
      const end = source.indexOf("]]>", i + 9);
      yield { text: source.slice(i + 9, end === -1 ? source.length : end).replace(/&/g, "&amp;") };
      i = end === -1 ? source.length : end + 3;
      continue;
    }
    const end = source.indexOf(">", i);
    if (end === -1) return;
    const inside = source.slice(i + 1, end);
    const close = inside.startsWith("/");
    const name = /^[^\s/>]+/.exec(close ? inside.slice(1) : inside)?.[0] ?? "";
    // "x:row" and "row" are the same element.
    const tag = name.slice(name.indexOf(":") + 1);
    const attrs = inside.slice(name.length + (close ? 1 : 0));
    yield { tag, close, attrs };
    // `<c r="A1"/>` opens and closes.
    if (!close && inside.endsWith("/")) yield { tag, close: true, attrs: "" };
    i = end + 1;
  }
}

const patterns = new Map<string, RegExp>();
export function attr(attrs: string, name: string): string | null {
  if (!attrs.includes(name)) return null;
  // Built once: a sheet has hundreds of thousands of cells.
  const pattern = patterns.get(name) ?? new RegExp(`(?:^|\\s)(?:[a-zA-Z]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  patterns.set(name, pattern);
  const m = pattern.exec(attrs);
  return m ? decodeEntities(m[1] ?? m[2]) : null;
}
