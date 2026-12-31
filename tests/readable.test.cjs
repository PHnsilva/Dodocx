"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createPlan } = require("../src/generate.cjs");
const { writeFiles } = require("../src/files.cjs");
const { synchronize } = require("../src/synchronize.cjs");
const { digest, readRegion } = require("../src/regions.cjs");
const { readMarkdown } = require("../src/read-markdown.cjs");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-readable-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith("dodocx-readable-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const input = { version: 1, project: { id: "demo", name: "Exemplo sintético" }, revision: "r1",
    scope: "Consultar cores.", scopeSourceIds: ["SRC-01"],
    sources: [{ id: "SRC-01", reference: "Exemplo sintético", revision: "r1" }],
    requirements: [{ id: "RF-01", statement: "Consultar cores.", acceptance: ["Exibir a cor."], sourceIds: ["SRC-01"], dependsOn: [] }],
    useCases: [{ id: "UC-01", name: "Consultar cor", actor: "Visitante", steps: ["Informar cor.", "Exibir cor."],
      requirementIds: ["RF-01"], sourceIds: ["SRC-01"] }],
    formats: ["md"], documents: [{ template: "casos-de-uso" }, { template: "arquitetura" }, { template: "readme" }] };
  writeFiles(dir, createPlan(input).files);
  return dir;
}
function write(dir, file, data) {
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}
function read(dir, file) { return fs.readFileSync(path.join(dir, file), "utf8"); }
function diagram(dir, markdown) {
  write(dir, "art/contexto.md", markdown);
  write(dir, "art/trace.json", { contextDocument: { path: "contexto.md", sha256: digest(markdown) } });
  write(dir, "art/modelo.json", { version: 1 });
  write(dir, "art/imagem.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64"));
  write(dir, "art/resultado.json", { stage: "diagrams", validation: "Prévia local.", outputs: [
    { kind: "diagram-source", path: "art/modelo.json" }, { kind: "diagram-image", path: "art/imagem.png" },
    { kind: "diagram-trace", path: "art/trace.json" }] });
  return { version: 1, projectId: "demo", targets: { diagrams: ["README.md", "arquitetura.md"] },
    results: [{ id: "DG-01", kind: "diagrams", title: "Consulta", revision: "r1", approval: "approved",
      sourceIds: ["SRC-01"], result: "art/resultado.json" }] };
}
test("casos de uso têm títulos legíveis e leitura estruturada sem arquivos auxiliares", (t) => {
  const dir = fixture(t), file = path.join(dir, "casos-de-uso.md");
  const markdown = read(dir, "casos-de-uso.md");
  assert.match(markdown, /^### UC-01 · Consultar cor$/m);
  assert.doesNotMatch(markdown, /^Nome$/m);
  assert.equal(fs.existsSync(path.join(dir, "diagramas")), false);
  assert.equal(fs.existsSync(path.join(dir, "wireframes")), false);
  assert.equal(fs.existsSync(path.join(dir, "passagem.json")), false);
  const index = readMarkdown(file), section = index.sections.find((s) => s.id === "UC-01");
  assert.equal(section.name, "Consultar cor");
  assert.deepEqual(section.sourceIds, ["SRC-01"]);
  assert.match(section.markdown, /Informar cor/);
  assert.ok(section.parentLine < section.line);
  const result = spawnSync(process.execPath, [path.join(__dirname, "..", "bin", "dodocx.cjs"), "read", "--input", file, "--json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), index);
  write(dir, "manual.md", "# Exemplo\n\n~~~\n### UC-99 · Exemplo de código\n<!-- exemplo literal -->\n~~~\n\n<!-- dodocx:item segredo -->\n\n## Fim\nTexto.\n");
  const manual = readMarkdown(path.join(dir, "manual.md"));
  assert.equal(manual.sections.length, 2);
  assert.match(manual.sections[0].markdown, /<!-- exemplo literal -->/);
  assert.doesNotMatch(manual.sections[0].markdown, /segredo/);
});
test("contexto grande fica apenas no texto e a sincronização aceita CRLF e legado", (t) => {
  const dir = fixture(t);
  const markdown = "# Contexto\r\n\r\n" + "- Proposta sintética a revisar.\r\n".repeat(500);
  const manifest = diagram(dir, markdown);
  const options = { apply: true, skipCompanions: true };
  assert.equal(synchronize(dir, manifest, options).applied, true);
  let doc = read(dir, "arquitetura.md");
  const region = readRegion(doc, "diagrams"), entry = region.entries[0];
  const comment = /<!-- dodocx:item (.+) -->/.exec(doc)[1];
  assert.ok(comment.length < 2500);
  assert.equal(JSON.parse(comment).version, 2);
  assert.equal(JSON.parse(comment).entry.contextDocument.markdown, undefined);
  assert.equal(entry.contextDocument.markdown, markdown.replace(/\r\n/g, "\n"));
  assert.deepEqual(synchronize(dir, manifest, options).changes, []);
  const legacy = structuredClone(entry);
  legacy.contextDocument.markdown = markdown;
  delete legacy.contextDocument.markdownSha256;
  const body = "<!-- dodocx:item " + Buffer.from(JSON.stringify(legacy)).toString("base64url") + " -->\n- Registro anterior\n";
  const block = "<!-- dodocx:begin diagrams sha256=" + digest(body) + " -->\n" + body + "<!-- dodocx:end diagrams -->";
  doc = doc.slice(0, region.start) + block + doc.slice(region.end);
  write(dir, "arquitetura.md", doc);
  const migrated = synchronize(dir, manifest, options);
  assert.deepEqual(migrated.conflicts, []);
  assert.equal(migrated.applied, true);
  assert.match(read(dir, "arquitetura.md"), /"version":2/);
  assert.deepEqual(synchronize(dir, manifest, options).changes, []);
  write(dir, "arquitetura.md", read(dir, "arquitetura.md").replace("Proposta sintética", "Alteração manual"));
  assert.ok(synchronize(dir, manifest, options).conflicts.some((c) => /alterado manualmente/.test(c.message)));
});


test("Markdown canônico reconstrói a passagem e rejeita ambiguidades", (t) => {
  const { rebuildPassage } = require("../src/canonical.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-canonical-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith("dodocx-canonical-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "examples", "canonico.json"), "utf8"));
  input.useCases[0].name = "Consultar [cor] #1";
  input.requirements[0].architecturallySignificant = false;
  input.architecture[0].patterns = [];
  const plan = createPlan(input, { canonical: true, handoff: true });
  writeFiles(dir, plan.files);
  const { reviewMarkdown } = require("../src/review.cjs");
  for (const file of plan.files.filter((f) => f.kind === "documentation" && f.path.endsWith(".md"))) {
    assert.ok(!reviewMarkdown(path.join(dir, file.path), dir).findings.some((f) => f.rule === "duplicate_heading"), file.path);
  }
  assert.deepEqual(readMarkdown(path.join(dir, "casos-de-uso.md")).sections.find((s) => s.id === "UC-01").sourceIds, ["SRC-01"]);
  const expected = JSON.parse(plan.files.find((f) => f.kind === "handoff").content);
  assert.deepEqual(rebuildPassage(dir), expected);
  const expanded = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "examples", "lote.json"), "utf8"));
  expanded.documents = input.documents;
  const larger = createPlan(expanded, { canonical: true, handoff: true, formats: ["md"] });
  const other = path.join(dir, "amplo");
  writeFiles(other, larger.files);
  assert.deepEqual(rebuildPassage(other), JSON.parse(larger.files.find((f) => f.kind === "handoff").content));
  const cli = path.join(__dirname, "..", "bin", "dodocx.cjs");
  const output = path.join(dir, "reconstruida.json");
  const result = spawnSync(process.execPath, [cli, "rebuild", "--input", dir, "--out", output, "--json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(output)), expected);
  assert.notEqual(spawnSync(process.execPath, [cli, "rebuild", "--input", dir, "--out", output], { encoding: "utf8" }).status, 0);
  const file = path.join(dir, "casos-de-uso.md"), original = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, original.replace("Revisão**\n\nr1", "Revisão**\n\nr2"));
  assert.throws(() => rebuildPassage(dir), /revisão divergente/);
  fs.writeFileSync(file, original.replace("**Ator**", "**Campo desconhecido**"));
  assert.throws(() => rebuildPassage(dir), /Campo desconhecido/);
  fs.writeFileSync(file, original + "\nTexto manual fora do padrão.\n");
  assert.throws(() => rebuildPassage(dir), /ambíguo|inválido/);
  fs.writeFileSync(file, original);
  const invalid = structuredClone(input);
  invalid.requirements[0].statement = "Texto\nmultilinha";
  assert.throws(() => createPlan(invalid, { canonical: true }), /uma linha/);
  invalid.requirements[0].statement = "Consultar.";
  invalid.requirements[0].extra = "Não representado";
  assert.throws(() => createPlan(invalid, { canonical: true }), /Campo não representado/);
});

test("reconstrução canônica aceita regiões sincronizadas íntegras e recusa edição manual", (t) => {
  const { rebuildPassage } = require("../src/canonical.cjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-canonical-region-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith("dodocx-canonical-region-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "examples", "canonico.json"), "utf8"));
  const plan = createPlan(input, { canonical: true, handoff: true, formats: ["md"] });
  writeFiles(dir, plan.files);
  const manifest = diagram(dir, "# Contexto\n\nProposta sintética.\n");
  manifest.projectId = "demo";
  manifest.targets.diagrams = ["arquitetura.md"];
  assert.equal(synchronize(dir, manifest, { apply: true, skipCompanions: true }).applied, true);
  assert.deepEqual(rebuildPassage(dir), JSON.parse(plan.files.find((f) => f.kind === "handoff").content));
  write(dir, "arquitetura.md", read(dir, "arquitetura.md").replace("Proposta sintética.", "Edição manual."));
  assert.throws(() => rebuildPassage(dir), /alterado manualmente/);
});
