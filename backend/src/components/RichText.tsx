"use client";
import katex from "katex";
import { useMemo } from "react";

function renderMath(src: string, display: boolean) {
  try { return katex.renderToString(src, { displayMode: display, throwOnError: false, strict: "ignore" }); }
  catch { return src; }
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Minimal safe markdown: paragraphs, bullets, **bold**, `code`, $inline$ and $$display$$ math. */
export function toHtml(text: string) {
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g);
  // Rendered math is kept out of the line/paragraph pass (KaTeX output contains newlines in SVG paths).
  const math: string[] = [];
  const slot = (h: string) => `\u0000${math.push(h) - 1}\u0000`;
  let html = "";
  for (const p of parts) {
    if (/^\$\$[\s\S]+\$\$$/.test(p)) html += slot(renderMath(p.slice(2, -2), true));
    else if (/^\\\[[\s\S]+\\\]$/.test(p)) html += slot(renderMath(p.slice(2, -2), true));
    else if (/^\$[^$\n]+\$$/.test(p)) html += slot(renderMath(p.slice(1, -1), false));
    else if (/^\\\([\s\S]+\\\)$/.test(p)) html += slot(renderMath(p.slice(2, -2), false));
    else html += esc(p).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, '<code class="nl-mono text-cyan">$1</code>');
  }
  return restoreMath(blocks(html), math);
}
function restoreMath(html: string, math: string[]) {
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => math[Number(i)]);
}
function blocks(html: string) {
  return html
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n");
      if (lines.every((l) => /^\s*[-*•]\s+/.test(l) || !l.trim())) return `<ul class="list-disc pl-4 space-y-0.5">${lines.filter((l) => l.trim()).map((l) => `<li>${l.replace(/^\s*[-*•]\s+/, "")}</li>`).join("")}</ul>`;
      return `<p>${lines.join("<br/>")}</p>`;
    })
    .join("");
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const html = useMemo(() => toHtml(text), [text]);
  return <div className={"space-y-2 [&_.katex]:text-[1.02em] " + (className ?? "")} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Tex({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(() => renderMath(latex, display), [latex, display]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
