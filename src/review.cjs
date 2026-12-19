"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { fail } = require("./contract.cjs");

function reviewMarkdown(file, root = process.cwd()) {
  if (!/\.(md|markdown)$/i.test(file)) fail("A revisão local aceita Markdown.");
  const bytes = fs.readFileSync(file);
  const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const lines = content.split(/\r?\n/);
  const headings = [];
  const findings = [];
  let fence = null;
  function finding(rule, line, evidence, impact, suggestion) {
    findings.push({ id: "", rule, line, evidence: evidence.trim().slice(0, 240), impact, suggestion });
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*#*\s*$/);
    if (heading) headings.push({ index, level: heading[1].length, title: heading[2].trim().toLowerCase(), raw: line });
    if (/\b(TODO|TBD)\b/i.test(line)) {
      finding("unresolved_marker", index + 1, line, "Há uma marcação de conteúdo pendente.",
        "Confirme o conteúdo pendente e atualize o documento após autorização.");
    }
  }
  const seen = new Set();
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    if (seen.has(heading.title)) {
      finding("duplicate_heading", heading.index + 1, heading.raw, "Títulos iguais podem dificultar a referência.",
        "Confira se os títulos precisam ser distintos.");
    }
    seen.add(heading.title);
    const next = headings.slice(i + 1).find((item) => item.level <= heading.level);
    const end = next ? next.index : lines.length;
    const hasBody = lines.slice(heading.index + 1, end).some((line) => line.trim() && !/^ {0,3}#{1,6}[ \t]+/.test(line));
    if (!hasBody) {
      finding("empty_section", heading.index + 1, heading.raw, "A seção não contém texto verificável.",
        "Preencha a seção ou remova o título mediante autorização.");
    }
  }
  findings.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  findings.forEach((item, index) => { item.id = "F-" + String(index + 1).padStart(3, "0"); });
  return {
    version: 1,
    source: { path: path.relative(root, path.resolve(file)).split(path.sep).join("/"),
      sha256: createHash("sha256").update(bytes).digest("hex") },
    findings,
    limitations: ["Verificação estrutural de Markdown. A correção dos fatos e a qualidade semântica exigem revisão humana ou do agente."]
  };
}
module.exports = { reviewMarkdown };
