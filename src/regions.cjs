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
function documentRecord(entry, documentPath) {
  if (!entry.contextDocument) return entry;
  const { markdown, markdownSha256, ...meta } = entry.contextDocument;
  let normalized = markdown?.replace(/\r\n/g, "\n");
  const renderHash = normalized !== undefined && digest(normalized) !== meta.sha256 ? digest(normalized) : markdownSha256;
  return { ...entry, contextDocument: { ...meta, ...(renderHash ? { markdownSha256: renderHash } : {}),
    ...(meta.targets.includes(documentPath) && normalized !== undefined ? { markdown: normalized } : {}) } };
}
function commentJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/--/g, "\\u002d\\u002d");
}
function recordHash(entry) { return digest(JSON.stringify(entry)); }
function regionBody(region, entries, documentPath, options = {}) {
  if (!REGIONS.includes(region)) fail("Região desconhecida.");
  const lines = [], linkedIndexes = new Set(options.linkedIndexes ?? []);
  for (const original of [...entries].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, "en"))) {
    const entry = documentRecord(original, documentPath);
    const stored = entry.contextDocument ? { ...entry, contextDocument: { ...entry.contextDocument } } : entry;
    if (stored.contextDocument) delete stored.contextDocument.markdown;
    if (options.external) lines.push("<!-- dodocx:ref " + original.id + " sha256=" + recordHash(original) + " -->");
    else lines.push("<!-- dodocx:item " + commentJson({ version: 2, entry: stored }) + " -->");
    if (options.external && region === "diagrams" && entry.diagramIndex) {
      if (documentPath !== entry.diagramIndex) {
        if (!linkedIndexes.has(entry.diagramIndex)) {
          lines.push("- [Diagramas](" + link(documentPath, entry.diagramIndex) + ")");
          linkedIndexes.add(entry.diagramIndex);
        }
        continue;
      }
      lines.push("### " + label(entry.title), "");
      const image = entry.outputs.find((output) => output.kind === "diagram-image");
      if (image) lines.push("![" + label(entry.title) + "](" + link(documentPath, image.path) + ")", "");
      if (entry.diagramSummary) {
        const summary = entry.diagramSummary;
        if (summary.type) lines.push("Tipo " + label(summary.type), "");
        if (summary.references.length) {
          lines.push("Referências documentais", "");
          for (const ref of summary.references) lines.push("- " + label(ref.id) + " · " + label(ref.label));
          lines.push("");
        }
        if (summary.questions.length) {
          lines.push("Pendências com fonte compartilhada", "");
          for (const ref of summary.questions) lines.push("- " + label(ref.id) + " · " + label(ref.label));
          lines.push("");
        }
      }
      if (entry.sourceIds.length) lines.push("Fontes " + entry.sourceIds.map(label).join(", "), "");
      if (entry.contextDocument?.markdown) {
        for (const line of entry.contextDocument.markdown.split(/\r?\n/)) lines.push("> " + line);
        lines.push("");
      }
      continue;
    }
    if (options.external) {
      lines.push("- **" + label(entry.title) + "**");
      if (entry.sourceIds.length) lines.push("  - Fontes " + entry.sourceIds.map(label).join(", "));
      const titles = new Map((entry.details ?? []).map(detail => [detail.id, detail.title]));
      for (const detail of entry.details ?? []) {
        const refs = detail.references.map(id => titles.get(id)).filter(Boolean);
        const dependencies = refs.length ? " · Depende de " + refs.map(label).join(", ") : "";
        const url = detail.url ? " · [Issue](" + detail.url + ")" : "";
        lines.push("  - " + label(detail.title) + dependencies + url);
      }
      const image = entry.outputs.find(output => output.kind === "diagram-image" || output.kind === "prototype-preview" && /\.png$/i.test(output.path));
      if (image) lines.push("  ![" + label(entry.title) + "](" + link(documentPath, image.path) + ")");
      const context = entry.contextDocument;
      if (context?.targets.includes(documentPath)) {
        if (context.markdown === undefined) fail("Texto do contexto gerenciado ausente.");
        lines.push("", "> **Contexto fornecido pelo Nodiagramn**", ">",
          "> Trecho da origem. A incorporação preserva os estados informados e não aprova decisões.", ">", "<!-- dodocx:context -->");
        for (const line of context.markdown.split("\n")) lines.push("> " + line);
        lines.push("<!-- dodocx:context-end -->", "");
      }
      continue;
    }
    const links = entry.outputs.filter((output) => !options.external || ["diagram-image", "prototype-preview"].includes(output.kind))
      .map((output) => "[" + label(output.kind) + "](" + link(documentPath, output.path) + ")");
    lines.push("- **" + label(entry.id) + " · " + label(entry.title) + "** · " + label(entry.revision) + (links.length ? " · " + links.join(" · ") : ""));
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
      if (!options.external) lines.push("  - [Contexto documental](" + link(documentPath, context.path) + ")");
      if (context.targets.includes(documentPath)) {
        if (context.markdown === undefined) fail("Texto do contexto gerenciado ausente.");
        lines.push("", "> **Contexto fornecido pelo Nodiagramn · " + label(entry.revision) + "**", ">",
          "> Trecho da origem. A incorporação preserva os estados informados e não aprova decisões.", ">",
          "<!-- dodocx:context -->");
        for (const line of context.markdown.split("\n")) lines.push("> " + line);
        lines.push("<!-- dodocx:context-end -->");
        lines.push("");
      }
    }
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}
function regionBlock(region, entries = [], documentPath = "README.md", options = {}) {
  const body = regionBody(region, entries, documentPath, options);
  return "<!-- dodocx:begin " + region + " sha256=" + digest(body) + " -->\n" + body +
    "<!-- dodocx:end " + region + " -->";
}
function readRegion(markdown, region, options = {}) {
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
  const refs = [...body.matchAll(/^<!-- dodocx:ref ([A-Za-z0-9][A-Za-z0-9._-]{0,63}) sha256=([a-f0-9]{64}) -->\r?$/gm)];
  const items = [...body.matchAll(/^<!-- dodocx:item (.+) -->\r?$/gm)];
  if (refs.length && items.length) fail("Metadados misturados em " + region + ".");
  for (const [, id, hash] of refs) {
    const entry = options.records?.[hash];
    if (!entry || entry.id !== id || recordHash(entry) !== hash) fail("Registro externo ausente ou inválido, " + id + ".");
    entries.push(entry);
  }
  for (let i = 0; i < items.length; i++) {
    const match = items[i];
    try {
      const payload = match[1];
      if (!payload.startsWith("{")) {
        entries.push(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
        continue;
      }
      const stored = JSON.parse(payload);
      if (stored.version !== 2 || !stored.entry) throw Error();
      const entry = stored.entry;
      const segment = body.slice(match.index + match[0].length, items[i + 1]?.index ?? body.length).replace(/\r\n/g, "\n");
      const start = "<!-- dodocx:context -->\n", end = "\n<!-- dodocx:context-end -->";
      const at = segment.indexOf(start), until = segment.indexOf(end);
      if (at !== -1 || until !== -1) {
        if (!entry.contextDocument || at < 0 || until < at || segment.indexOf(start, at + 1) !== -1 || segment.indexOf(end, until + 1) !== -1) throw Error();
        const quoted = segment.slice(at + start.length, until).split("\n");
        if (quoted.some((line) => !line.startsWith("> "))) throw Error();
        entry.contextDocument.markdown = quoted.map((line) => line.slice(2)).join("\n");
      }
      entries.push(entry);
    } catch { fail("Metadados inválidos em " + region + "."); }
  }
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) fail("IDs repetidos em " + region + ".");
  return { start: start.index, end: end + endTag.length, entries };
}
function replaceRegion(markdown, region, entries, documentPath, options = {}) {
  const current = readRegion(markdown, region, options);
  const before = markdown.slice(0, current.start), after = markdown.slice(current.end);
  const linkedIndexes = options.external && region === "diagrams" && documentPath.toLowerCase() === "readme.md"
    ? [...new Set(entries.map(entry => entry.diagramIndex).filter(index => index && (before + after).includes("](" + link(documentPath, index) + ")")))] : [];
  return before + regionBlock(region, entries, documentPath, { ...options, linkedIndexes }) + after;
}
module.exports = { digest, label, link, NAMES, recordHash, documentRecord, regionBlock, readRegion, replaceRegion };
