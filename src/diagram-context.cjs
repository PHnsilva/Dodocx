"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { fail, object, text, relativePath, strings } = require("./contract.cjs");
const { digest } = require("./regions.cjs");
const { safeFile } = require("./safe-update.cjs");

function contextPath(tracePath, value) {
  const raw = text(value, "Caminho do contexto").replace(/\\/g, "/");
  if (path.posix.isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) fail("O contexto deve usar caminho relativo ao rastreio.");
  const resolved = relativePath(path.posix.normalize(path.posix.join(path.posix.dirname(tracePath), raw)), "Caminho do contexto");
  if (!/\.md$/i.test(resolved)) fail("O contexto documental deve ser Markdown.");
  return resolved;
}
function contextText(markdown) {
  text(markdown, "Contexto documental");
  if (/\u0000|<!--\s*dodocx:/i.test(markdown)) fail("Contexto documental contém marcadores reservados ou caracteres inválidos.");
  return markdown;
}
function readDiagramContext(root, tracePath, trace) {
  if (trace?.contextDocument === undefined) return undefined;
  const declaration = object(trace.contextDocument, "Contexto do diagrama");
  if (typeof declaration.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(declaration.sha256)) fail("Hash do contexto documental inválido.");
  const name = contextPath(tracePath, declaration.path);
  const bytes = fs.readFileSync(safeFile(root, name));
  if (digest(bytes) !== declaration.sha256) fail("Hash do contexto documental difere do rastreio, " + name + ".");
  const markdown = bytes.toString("utf8");
  if (!Buffer.from(markdown, "utf8").equals(bytes)) fail("O contexto documental deve usar UTF-8.");
  return { path: name, sha256: declaration.sha256, markdown: contextText(markdown) };
}
function validateDiagramContext(context, documentPath) {
  object(context, "Contexto gerenciado");
  const name = relativePath(context.path, "Caminho do contexto");
  if (!/\.md$/i.test(name) || !/^[a-f0-9]{64}$/.test(context.sha256) ||
      context.markdownSha256 !== undefined && !/^[a-f0-9]{64}$/.test(context.markdownSha256)) fail("Contexto gerenciado inválido.");
  for (const target of strings(context.targets, "Destinos do contexto")) {
    relativePath(target, "Destino do contexto");
    if (!/\.md$/i.test(target)) fail("Destino do contexto deve ser Markdown.");
  }
  if (context.markdown !== undefined) {
    if (digest(contextText(context.markdown)) !== (context.markdownSha256 ?? context.sha256)) fail("Contexto gerenciado inválido.");
  } else if (context.targets.includes(documentPath)) fail("Texto do contexto gerenciado ausente.");
}
module.exports = { readDiagramContext, validateDiagramContext };
