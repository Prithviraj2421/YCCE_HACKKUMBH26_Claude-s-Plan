// Parser for the framed generation protocol:  @@MODE / @@META / @@CODE / @@END / @@ERROR
// Partial JavaScript is never returned as executable — only after @@END arrives.

/** Split the leading `@@MODEL <id>` line (which model actually answered) from the body. */
export function splitModel(text: string): { model?: string; text: string } {
  const m = /^@@MODEL ([^\n]*)\n?/.exec(text);
  return m ? { model: m[1].trim(), text: text.slice(m[0].length) } : { text: text.startsWith("@@MODEL") ? "" : text };
}

export interface Frames {
  model?: string;
  mode?: string;
  metaText?: string;
  metaComplete: boolean;
  code?: string;
  codeComplete: boolean;
  /** braces balance — used to accept a repair whose stream lost the @@END marker */
  balanced?: boolean;
  error?: string;
}

export function parseFrames(raw: string): Frames {
  const sm = splitModel(raw);
  const f: Frames = { metaComplete: false, codeComplete: false, model: sm.model };
  const t = sm.text.replace(/^\s*```[a-z]*\s*/i, "");
  const err = /@@ERROR\s+([\s\S]*)$/.exec(t);
  if (err) f.error = err[1].trim();
  const mode = /@@MODE\s*\n?\s*(extend|replace)/i.exec(t);
  if (mode) f.mode = mode[1].toLowerCase();
  const mi = t.indexOf("@@META");
  const ci = t.indexOf("@@CODE");
  const ei = t.indexOf("@@END");
  if (mi >= 0) {
    f.metaText = t.slice(mi + 6, ci >= 0 ? ci : undefined).trim();
    f.metaComplete = ci >= 0;
  }
  if (ci >= 0) {
    let code = t.slice(ci + 6, ei >= 0 ? ei : undefined);
    code = code.replace(/^\s*```(?:javascript|js)?\s*\n/i, "").replace(/\n```\s*$/i, "");
    f.code = normalizeModuleCode(code.replace(/^\n+/, "").replace(/\s+$/, ""));
    f.codeComplete = ei >= 0;
    f.balanced = bracesBalanced(f.code);
  }
  return f;
}

/** Index of the `}` matching the `{` at `open` (string/template/comment aware), or -1. */
function matchBrace(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { i = src.indexOf("\n", i); if (i < 0) return -1; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2); if (i < 0) return -1; i++; continue; }
    if (c === "'" || c === '"' || c === "`") {
      for (i++; i < src.length && src[i] !== c; i++) {
        if (src[i] === "\\") i++;
        else if (c === "`" && src[i] === "$" && src[i + 1] === "{") { const e = matchBrace(src, i + 1); if (e < 0) return -1; i = e; }
      }
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return -1;
}
export function bracesBalanced(src: string) {
  const wrapped = `{${src}\n}`;
  return matchBrace(wrapped, 0) === wrapped.length - 1;
}

/**
 * The runtime expects the BODY of `async (lab, THREE, math, app) => {}`. Models sometimes return the
 * whole function (`async function(lab, …) {…}`, an arrow, an IIFE or `export default`). Unwrap it when
 * the wrapper encloses the entire output; otherwise leave the code untouched.
 */
export function normalizeModuleCode(code: string): string {
  let src = code.trim().replace(/^["']use strict["'];?\s*/, "");
  // strip leading comments so the wrapper check sees the first statement
  const lead = /^(\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/))*\s*/.exec(src)?.[0] ?? "";
  const body = src.slice(lead.length);
  const head =
    /^(?:export\s+default\s+)?\(?\s*(?:async\s+)?function\s*[\w$]*\s*\(([^)]*)\)\s*\{/.exec(body) ??
    /^(?:export\s+default\s+|(?:const|let|var)\s+[\w$]+\s*=\s*)?\(?\s*(?:async\s*)?\(([^)]*)\)\s*=>\s*\{/.exec(body);
  if (!head) return code;
  const params = head[1].trim();
  if (params && !/\blab\b/.test(params)) return code; // a helper function, not a module wrapper
  const open = head[0].length - 1;
  const close = matchBrace(body, open);
  if (close < 0) return code;
  const rest = body.slice(close + 1).replace(/[\s;)]|\(\s*(lab\s*,?\s*THREE\s*,?\s*math\s*,?\s*app)?\s*\)/g, "");
  if (rest.length) return code; // more code follows the function: not a wrapper
  return body.slice(open + 1, close).replace(/^\n/, "").replace(/\s+$/, "");
}

/**
 * Make model-written JSON safe: LaTeX inside strings ("\\delta", "\\frac", "\\theta") arrives with single
 * backslashes, which is invalid JSON (\\d) or silently wrong (\\t → tab). Inside strings, a backslash that does
 * not start a real JSON escape is doubled; raw line breaks/tabs inside strings are escaped.
 */
export function fixJsonText(src: string): string {
  let out = "", inStr = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (!inStr) { out += c; if (c === '"') inStr = true; continue; }
    if (c === '"') { out += c; inStr = false; continue; }
    if (c === "\\") {
      const n = src[i + 1] ?? "";
      if (n === '"' || n === "\\" || n === "/") { out += c + n; i++; continue; }
      if (n === "u" && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) { out += c + n; i++; continue; }
      if ("bfnrt".includes(n) && n && !/[A-Za-z]/.test(src[i + 2] ?? "")) { out += c + n; i++; continue; }
      out += "\\\\"; continue; // LaTeX command or stray backslash → literal backslash
    }
    if (c === "\n") { out += "\\n"; continue; }
    if (c === "\r") continue;
    if (c === "\t") { out += "\\t"; continue; }
    out += c;
  }
  return out;
}

export function parseMetaJson(s: string): unknown {
  const clean = fixJsonText(s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
  try { return JSON.parse(clean); } catch {}
  // tolerate trailing commas / comments occasionally produced by models
  const relaxed = clean.replace(/\/\/[^\n"]*$/gm, "").replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(relaxed);
}

/** Read a streamed text response, invoking onText with the accumulated text. */
export async function readStream(res: Response, onText: (full: string, chunk: string) => void, signal?: AbortSignal) {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let full = "";
  for (;;) {
    if (signal?.aborted) { reader.cancel(); throw new DOMException("aborted", "AbortError"); }
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = dec.decode(value, { stream: true });
    full += chunk;
    onText(full, chunk);
  }
  return full;
}
