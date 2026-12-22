"use strict";

const path = require("node:path");
const { createHash } = require("node:crypto");
const { fail, REGIONS } = require("./contract.cjs");

function digest(value) { return createHash("sha256").update(value).digest("hex"); }
function label(value) { return value.replace(/[\r\n]/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\\[\]!*_`]/g, (ch) => "\\" + ch); }
function link(from, to) {
  return path.posix.relative(path.posix.dirname(from), to).split("/").map((part) =>
    part === ".." ? part : encodeURIComponent(part).replace(/[!'()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase())).join("/");
}
const NAMES = { diagrams: "Diagramas", planning: "Planejamento", wireframes: "Wireframes" };
function regionBody(region, entries, documentPath) {
  if (!REGIONS.includes(region)) fail("Região desconhecida.");
  const lines = [];
  for (const entry of [...entries].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, "en"))) {
    lines.push("<!-- dodocx:item " + Buffer.from(JSON.stringify(entry)).toString("base64url") + " -->");
    const links = entry.outputs.map((output) => "[" + label(output.kind) + "](" + link(documentPath, output.path) + ")");
    lines.push("- **" + label(entry.id) + " · " + label(entry.title) + "** · " + label(entry.revision) + " · " + links.join(" · "));
    if (entry.sourceIds.length) lines.push("  - Fontes " + entry.sourceIds.map(label).join(", "));
    for (const detail of entry.details ?? []) {
      const refs = detail.references.length ? " · " + (region === "planning" ? "Depende de " : "Referências ") + detail.references.map(label).join(", ") : "";
      const url = detail.url ? " · [Issue](" + detail.url + ")" : "";
      lines.push("  - " + label(detail.id) + " · " + label(detail.title) + refs + url);
    }
    const image = entry.outputs.find((output) => output.kind === "diagram-image" || output.kind === "prototype-preview" && /\.png$/i.test(output.path));
    if (image) lines.push("  ![" + label(entry.title) + "](" + link(documentPath, image.path) + ")");
    const context = entry.contextDocument;
    if (context) {
      lines.push("  - [Contexto documental](" + link(documentPath, context.path) + ")");
      if (context.targets.includes(documentPath)) {
        lines.push("", "> **Contexto fornecido pelo Nodiagramn · " + label(entry.revision) + "**", ">",
          "> Trecho da origem. A incorporação preserva os estados informados e não aprova decisões.", ">");
        for (const line of context.markdown.replace(/\r\n/g, "\n").split("\n")) lines.push("> " + line);
        lines.push("");
      }
    }
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}
function regionBlock(region, entries = [], documentPath = "README.md") {
  const body = regionBody(region, entries, documentPath);
  return "<!-- dodocx:begin " + region + " sha256=" + digest(body) + " -->\n" + body +
    "<!-- dodocx:end " + region + " -->";
}
function readRegion(markdown, region) {
  const startTag = "<!-- dodocx:begin " + region;
  const endTag = "<!-- dodocx:end " + region + " -->";
  const starts = markdown.split(startTag).length - 1, ends = markdown.split(endTag).length - 1;
  if (starts !== 1 || ends !== 1) fail("Marcadores ausentes ou repetidos para " + region + ".");
  const pattern = new RegExp("<!-- dodocx:begin " + region + " sha256=([a-f0-9]{64}) -->\\r?\\n");
  const start = pattern.exec(markdown);
  if (!start) fail("Marcador inicial inválido para " + region + ".");
  const bodyStart = start.index + start[0].length, end = markdown.indexOf(endTag);
  if (end < bodyStart) fail("Ordem inválida dos marcadores para " + region + ".");
  const body = markdown.slice(bodyStart, end);
  if (digest(body.replace(/\r\n/g, "\n")) !== start[1]) fail("Conteúdo gerenciado alterado manualmente em " + region + ".");
  const entries = [];
  for (const match of body.matchAll(/<!-- dodocx:item ([A-Za-z0-9_-]+) -->/g)) {
    try { entries.push(JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"))); }
    catch { fail("Metadados inválidos em " + region + "."); }
  }
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) fail("IDs repetidos em " + region + ".");
  return { start: start.index, end: end + endTag.length, entries };
}
function replaceRegion(markdown, region, entries, documentPath) {
  const current = readRegion(markdown, region);
  return markdown.slice(0, current.start) + regionBlock(region, entries, documentPath) + markdown.slice(current.end);
}
module.exports = { digest, label, link, NAMES, regionBlock, readRegion, replaceRegion };
