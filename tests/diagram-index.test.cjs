"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { fixture } = require("./profile-fixture.cjs");
const { createPlan } = require("../src/generate.cjs");
const { synchronize } = require("../src/synchronize.cjs");
const { prepareSync, approveSync } = require("../src/prepare-sync.cjs");
const { digest, readRegion } = require("../src/regions.cjs");
const { DIAGRAM_INDEX } = require("../src/profiles.cjs");

test("índice único recebe imagem e contexto sem expor artefatos internos", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-indice-"));
  const write = (name, data) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data);
  };
  const read = name => fs.readFileSync(path.join(root, name), "utf8");
  try {
    const input = fixture("sistema"); input.projectProfile.documentationNeeds.push("diagramas");
    const plan = createPlan(input, { handoff: true });
    for (const file of plan.files) write(file.path, file.content);
    assert(plan.files.some(f => f.path === DIAGRAM_INDEX));
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64");
    const context = "# Contexto\n\nDecisão proposta para consulta.\n";
    write(".mytools/nodia/modelo.json", "{}");
    write(".mytools/nodia/imagem.png", png);
    write(".mytools/nodia/contexto.md", context);
    const trace = { project: input.project, title: "Consulta", revision: "r1",
      sources: [{ id: "SRC-01" }], image: { path: "imagem.png", sha256: digest(png) },
      contextDocument: { path: "contexto.md", sha256: digest(context) } };
    write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    write(".mytools/nodia/resultado.json", JSON.stringify({ stage: "diagrams", validation: "Sintética.", outputs: [
      { kind: "diagram-source", path: ".mytools/nodia/modelo.json" },
      { kind: "diagram-image", path: ".mytools/nodia/imagem.png" },
      { kind: "diagram-trace", path: ".mytools/nodia/rastreio.json" }] }));
    trace.diagram = "usecase"; write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    assert.equal(prepareSync(root, [".mytools/nodia/resultado.json"]).manifest.results[0].title, "Casos de uso");
    trace.diagram = "activity"; write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    const prepared = prepareSync(root, [".mytools/nodia/resultado.json"]);
    assert.deepEqual(prepareSync(root).manifest, prepared.manifest);
    assert.equal(prepared.manifest.results[0].approval, "pending");
    const id = prepared.manifest.results[0].id, bytes = JSON.stringify(prepared.manifest);
    write(".mytools/pendente.json", bytes);
    assert.throws(() => approveSync(root, ".mytools/pendente.json", digest(bytes), [id], false), /autorização explícita/);
    assert.throws(() => approveSync(root, ".mytools/pendente.json", "0".repeat(64), [id], true), /difere da prévia/);
    const { manifest } = approveSync(root, ".mytools/pendente.json", digest(bytes), [id], true);
    const preview = synchronize(root, manifest);
    assert.equal(preview.conflicts.length, 0);
    assert(!fs.existsSync(path.join(root, ".mytools/dodocx-sync.json")));
    assert(preview.changes.some(c => c.path.endsWith(".png")));
    const applied = synchronize(root, manifest, { apply: true });
    assert.equal(applied.applied, true, JSON.stringify(applied.conflicts));
    const index = read(DIAGRAM_INDEX), state = JSON.parse(read(".mytools/dodocx-sync.json"));
    assert.match(index, /### Consulta/); assert.match(index, /!\[Consulta\]\(consulta\.png\)/);
    const pdfPath = path.join(root, "docs/arquitetura/diagramas/diagramas.pdf");
    const firstPdf = fs.readFileSync(pdfPath);
    assert(firstPdf.includes(Buffer.from("/Subtype /Image")));
    assert.match(index, /Decisão proposta/); assert.doesNotMatch(index, /\.json|\.mytools|dodocx:item/);
    assert.equal(readRegion(index, "diagrams", state).entries[0].id, id);
    assert.match(read("README.md"), /docs\/arquitetura\/diagramas\/diagramas\.md/);
    assert.deepEqual(synchronize(root, manifest, { apply: true }).changes, []);
    fs.unlinkSync(pdfPath);
    const repaired = synchronize(root, manifest, { apply: true });
    assert(repaired.applied); assert(fs.readFileSync(pdfPath).includes(Buffer.from("/Subtype /Image")));
    assert.deepEqual(synchronize(root, manifest).changes, []);
    write(".mytools/nodia/modelo.json", '{"changed":true}');
    assert.throws(() => synchronize(root, manifest), /Artefato mudou após a preparação/);
    write(".mytools/nodia/modelo.json", "{}");
    const image = Object.values(state.records)[0].outputs.find(o => o.kind === "diagram-image");
    const updatedPng = fs.readFileSync(path.join(__dirname, "../docs/arquitetura-local.png"));
    write(".mytools/nodia/imagem.png", updatedPng);
    trace.revision = "r2"; trace.image.sha256 = digest(updatedPng);
    write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    const next = prepareSync(root, [".mytools/nodia/resultado.json"]).manifest;
    assert.equal(next.results[0].replaces, "r1");
    const nextBytes = JSON.stringify(next); write(".mytools/pendente-r2.json", nextBytes);
    const approved = approveSync(root, ".mytools/pendente-r2.json", digest(nextBytes), [id], true).manifest;
    assert.equal(synchronize(root, approved, { apply: true }).applied, true);
    assert(!firstPdf.equals(fs.readFileSync(pdfPath)));
    assert.deepEqual(synchronize(root, approved).changes, []);
    assert.equal((read(DIAGRAM_INDEX).match(/### Consulta/g) ?? []).length, 1);
    write(image.path, Buffer.from([137,80,78,71,13,10,26,10,2]));
    assert.throws(() => synchronize(root, approved, { apply: true }), /Imagem de destino alterada/);
    write(image.path, updatedPng);
    write("docs/arquitetura/diagramas/outro.png", png);
    trace.title = "Outro"; trace.revision = "r3";
    write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    write(".mytools/nodia/segundo.json", read(".mytools/nodia/resultado.json"));
    const collision = prepareSync(root, [".mytools/nodia/segundo.json"]).manifest;
    const collisionBytes = JSON.stringify(collision); write(".mytools/colisao.json", collisionBytes);
    const collisionApproved = approveSync(root, ".mytools/colisao.json", digest(collisionBytes), [collision.results[0].id], true).manifest;
    assert(synchronize(root, collisionApproved, { apply: true }).applied);
    assert.match(read(DIAGRAM_INDEX), /!\[Outro\]\(outro-[a-f0-9]{8}\.png\)/);
    assert.deepEqual(fs.readFileSync(path.join(root, "docs/arquitetura/diagramas/outro.png")), png);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("correção do título de casos de uso preserva caminho já gerenciado", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-titulo-"));
  const write = (name, data) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data);
  };
  try {
    const input = fixture("sistema"); input.projectProfile.documentationNeeds.push("diagramas");
    for (const file of createPlan(input, { handoff: true, formats: ["md"] }).files) write(file.path, file.content);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64");
    write(".mytools/nodia/modelo.json", "{}"); write(".mytools/nodia/imagem.png", png);
    write(".mytools/nodia/rastreio.json", JSON.stringify({ project: input.project, title: input.project.name,
      diagram: "usecase", revision: "r1", sources: [{ id: "SRC-01" }] }));
    write(".mytools/nodia/resultado.json", JSON.stringify({ stage: "diagrams", validation: "Sintética.", outputs: [
      { kind: "diagram-source", path: ".mytools/nodia/modelo.json" }, { kind: "diagram-image", path: ".mytools/nodia/imagem.png" },
      { kind: "diagram-trace", path: ".mytools/nodia/rastreio.json" }] }));
    const prepared = prepareSync(root).manifest;
    prepared.results[0].title = input.project.name; prepared.results[0].approval = "approved";
    assert(synchronize(root, prepared, { apply: true, handoff: JSON.parse(fs.readFileSync(path.join(root, ".mytools/passagem.json"))) }).applied);
    const statePath = path.join(root, ".mytools/dodocx-sync.json");
    const oldPath = Object.values(JSON.parse(fs.readFileSync(statePath)).records)[0].outputs.find(o => o.kind === "diagram-image").path;
    const corrected = prepareSync(root).manifest;
    assert.equal(corrected.results[0].title, "Casos de uso"); corrected.results[0].approval = "approved";
    const handoff = JSON.parse(fs.readFileSync(path.join(root, ".mytools/passagem.json")));
    assert(synchronize(root, corrected, { apply: true, handoff }).applied);
    const index = fs.readFileSync(path.join(root, DIAGRAM_INDEX), "utf8");
    assert.match(index, /### Casos de uso/); assert(index.includes(path.posix.basename(oldPath)));
    assert.deepEqual(synchronize(root, corrected, { handoff }).changes, []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
