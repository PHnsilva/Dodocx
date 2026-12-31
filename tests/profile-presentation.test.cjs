"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { fixture } = require("./profile-fixture.cjs");
const { createPlan } = require("../src/generate.cjs");
const { synchronize } = require("../src/synchronize.cjs");
const { readRegion } = require("../src/regions.cjs");
const { prepareSync } = require("../src/prepare-sync.cjs");

function temporary(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-apresentacao-"));
  const write = (name, data) => {
    const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  };
  const read = name => fs.readFileSync(path.join(root, name), "utf8");
  try { run(root, write, read); } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
function artifacts(write, project, stages = ["diagrams", "planning"]) {
  const json = (name, value) => write(name, JSON.stringify(value));
  if (stages.includes("diagrams")) {
  write(".mytools/nodia/imagem.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64"));
  json(".mytools/nodia/modelo.json", {});
  json(".mytools/nodia/rastreio.json", { project, revision: "r1", title: "Consulta" });
  json(".mytools/nodia/resultado.json", { stage: "diagrams", validation: "Sintética.", outputs: [
    { kind: "diagram-source", path: ".mytools/nodia/modelo.json" }, { kind: "diagram-image", path: ".mytools/nodia/imagem.png" },
    { kind: "diagram-trace", path: ".mytools/nodia/rastreio.json" }] });
  }
  if (stages.includes("planning")) {
  json(".mytools/draftus/plano.json", { version: 1, kind: "draftus-work-plan", project, revision: "r1", config: { issues: [
    { key: "etapa-1", title: "Preparar consulta", dependsOn: [] },
    { key: "etapa-2", title: "Validar consulta", dependsOn: ["etapa-1"] }] } });
  json(".mytools/draftus/resultado.json", { stage: "planning", validation: "Sintética.", outputs: [
    { kind: "work-plan", path: ".mytools/draftus/plano.json" }] });
  }
}
function result(id, kind, title, file) {
  return { id, kind, title, revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: file };
}
test("sincronizações sequenciais de perfil usam estado externo e um único link de índice", () => temporary((root, write, read) => {
  const input = fixture("sistema"); input.projectProfile.documentationNeeds.push("diagramas"); input.formats = ["md"];
  const plan = createPlan(input, { handoff: true });
  for (const file of plan.files) write(file.path, file.content);
  const handoff = JSON.parse(read(".mytools/passagem.json")); artifacts(write, input.project);
  const planningPath = JSON.parse(read(".mytools/perfil.json")).syncTargets.planning.find(name => name !== "README.md");
  const diagrams = { version: 1, projectId: input.project.id,
    targets: { diagrams: ["README.md", "docs/arquitetura/visao-geral.md"] }, results: [
      result("DG-1111111111111111", "diagrams", "Consulta", ".mytools/nodia/resultado.json"),
      result("DG-2222222222222222", "diagrams", "Atividade", ".mytools/nodia/resultado.json")] };
  const planning = { version: 1, projectId: input.project.id,
    targets: { planning: ["README.md", planningPath] }, results: [
      result("PL-5182e9c7972c2eba", "planning", "Plano de entregas", ".mytools/draftus/resultado.json")] };
  assert(synchronize(root, diagrams, { handoff, apply: true }).applied);
  const planned = synchronize(root, planning, { handoff, apply: true });
  assert(planned.applied, JSON.stringify(planned.conflicts));
  const readme = read("README.md"), document = read(planningPath);
  assert.equal((readme.match(/diagramas\/diagramas\.md/g) ?? []).length, 1);
  for (const md of [readme, document]) {
    assert.match(md, /Plano de entregas/); assert.match(md, /Preparar consulta/); assert.match(md, /Validar consulta/);
    assert.match(md, /Depende de Preparar consulta/);
    assert.doesNotMatch(md.replace(/<!--[\s\S]*?-->/g, ""), /PL-5182e9c7972c2eba|work-plan|\.mytools/);
    assert.doesNotMatch(md, /dodocx:item/);
    assert.match(md, /dodocx:ref/);
  }
  assert(Object.keys(JSON.parse(read(".mytools/dodocx-sync.json")).records).length >= 3);
  assert.deepEqual(synchronize(root, planning, { handoff }).changes, []);
  assert.deepEqual(synchronize(root, diagrams, { handoff }).changes, []);
}));
test("modo independente conserva a apresentação legada", () => temporary((root, write, read) => {
  const input = fixture("sistema"); delete input.projectProfile; input.formats = ["md"];
  input.documents = [{ template: "readme" }, { template: "planejamento" }];
  for (const file of createPlan(input, { handoff: true }).files) write(file.path, file.content);
  artifacts(write, input.project);
  const manifest = { version: 1, projectId: input.project.id, targets: { planning: ["README.md", "planejamento.md"] },
    results: [result("PL-01", "planning", "Plano", ".mytools/draftus/resultado.json")] };
  assert(synchronize(root, manifest, { apply: true }).applied);
  const md = read("planejamento.md");
  assert.match(md, /PL-01/); assert.match(md, /\[work-plan\]\(/);
  assert.equal(readRegion(md, "planning").entries[0].id, "PL-01");
}));
test("perfil migra planejamento já sincronizado para estado externo", () => temporary((root, write, read) => {
  const input = fixture("sistema"); input.formats = ["md"];
  for (const file of createPlan(input, { handoff: true }).files) write(file.path, file.content);
  const profile = read(".mytools/perfil.json"), handoff = JSON.parse(read(".mytools/passagem.json"));
  const planningPath = JSON.parse(profile).syncTargets.planning.find(name => name !== "README.md");
  artifacts(write, input.project);
  const manifest = { version: 1, projectId: input.project.id, targets: { planning: ["README.md", planningPath] },
    results: [result("PL-5182e9c7972c2eba", "planning", "Plano", ".mytools/draftus/resultado.json")] };
  write(".mytools/perfil.json", "{}");
  assert(synchronize(root, manifest, { handoff, apply: true }).applied);
  assert.match(read(planningPath), /dodocx:item/);
  write(".mytools/perfil.json", profile);
  const migrated = synchronize(root, manifest, { handoff, apply: true });
  assert(migrated.applied, JSON.stringify(migrated.conflicts));
  assert.doesNotMatch(read(planningPath), /dodocx:item|work-plan|\.mytools/);
  assert.match(read(planningPath), /Preparar consulta/);
  assert.deepEqual(synchronize(root, manifest, { handoff }).changes, []);
}));
test("descoberta preserva ordem de diagramas quando planejamento chega depois", () => temporary((root, write, read) => {
  const input = fixture("sistema"); input.projectProfile.documentationNeeds.push("diagramas"); input.formats = ["md"];
  for (const file of createPlan(input, { handoff: true }).files) write(file.path, file.content);
  const handoff = JSON.parse(read(".mytools/passagem.json"));
  const approve = manifest => ({ ...manifest, results: manifest.results.map(r => ({ ...r, approval: "approved" })) });
  artifacts(write, input.project, ["diagrams"]);
  const first = prepareSync(root).manifest;
  assert(synchronize(root, approve(first), { handoff, apply: true }).applied);
  artifacts(write, input.project, ["planning"]);
  const second = prepareSync(root).manifest;
  const oldDiagram = second.results.find(r => r.kind === "diagrams"), newPlan = second.results.find(r => r.kind === "planning");
  assert.equal(oldDiagram.order, first.results[0].order);
  assert(newPlan.order > oldDiagram.order);
  assert(synchronize(root, approve(second), { handoff, apply: true }).applied);
  assert.deepEqual(prepareSync(root).preview.changes, []);
  write(".mytools/nodia/modelo.json", '{"alterado":true}');
  assert.throws(() => prepareSync(root), /mudou sem nova revisão/);
}));
