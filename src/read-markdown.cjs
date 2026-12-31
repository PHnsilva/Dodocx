"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { fail } = require("./contract.cjs");
const { digest } = require("./regions.cjs");

function readMarkdown(file) {
  if (!/\.(md|markdown)$/i.test(file)) fail("A leitura aceita Markdown.");
  const bytes = fs.readFileSync(file);
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const lines = content.split(/\r?\n/), headings = [];
  let fence, comment = false;
  for (let i = 0; i < lines.length; i++) {
    const marker = !comment && lines[i].match(/^ {0,3}(\x60{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = undefined;
      continue;
    }
    if (fence) continue;
    // Oculta comentários de controle e mantém comentários literais em blocos de código.
    let raw = lines[i], visible = "";
    while (raw) {
      if (comment) {
        const end = raw.indexOf("-->");
        if (end < 0) break;
        raw = raw.slice(end + 3); comment = false;
      } else {
        const start = raw.indexOf("<!--");
        if (start < 0) { visible += raw; break; }
        visible += raw.slice(0, start); raw = raw.slice(start + 4); comment = true;
      }
    }
    lines[i] = visible;
    const match = visible.match(/^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/);
    if (match) headings.push({ index: i, level: match[1].length, heading: match[2] });
  }
  const stack = [], sections = [];
  for (let i = 0; i < headings.length; i++) {
    const h = headings[i];
    while (stack.length && stack[stack.length - 1].level >= h.level) stack.pop();
    const plain = h.heading.replace(/\\([\\\x60*_{}[\]<>#])/g, "$1");
    const named = h.level >= 3 && /^([A-Za-z0-9][A-Za-z0-9._-]{0,63}) · (.+)$/.exec(plain);
    const legacy = h.level >= 3 && /^[A-Z][A-Z0-9]*[-_][A-Z0-9._-]+$/.test(plain);
    const body = lines.slice(h.index + 1, headings[i + 1]?.index ?? lines.length).join("\n").trim();
    const sourceIds = [];
    for (const match of body.matchAll(/^Fontes[ \t]+([A-Za-z0-9._-]+(?:,\s*[A-Za-z0-9._-]+)*)[ \t]*$/gm)) {
      if (match[1] !== "não") sourceIds.push(...match[1].split(/,\s*/));
    }
    for (const match of body.matchAll(/^\*\*Fontes(?: do escopo)?\*\*\n\n((?:- [A-Za-z0-9][A-Za-z0-9._-]*\n?)+)/gm)) {
      sourceIds.push(...match[1].trimEnd().split("\n").map((line) => line.slice(2)));
    }
    sections.push({ line: h.index + 1, level: h.level, heading: h.heading,
      ...(stack.length ? { parentLine: stack[stack.length - 1].index + 1 } : {}),
      ...(named ? { id: named[1], name: named[2] } : legacy ? { id: plain } : {}),
      sourceIds: [...new Set(sourceIds)], markdown: body });
    stack.push(h);
  }
  return { version: 1, source: { name: path.basename(file), sha256: digest(bytes) }, sections };
}
module.exports = { readMarkdown };
