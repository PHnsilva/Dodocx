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
    const plan = createPlan(input, { handoff: true, formats: ["md"] });
    for (const file of plan.files) write(file.path, file.content);
    assert(plan.files.some(f => f.path === DIAGRAM_INDEX));
    const png = Buffer.from([137,80,78,71,13,10,26,10,1]);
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
    assert.match(index, /### Consulta/); assert.match(index, /!\[Consulta\]\(consulta-[a-f0-9]+\.png\)/);
    assert.match(index, /Decisão proposta/); assert.doesNotMatch(index, /\.json|\.mytools|dodocx:item/);
    assert.equal(readRegion(index, "diagrams", state).entries[0].id, id);
    assert.match(read("README.md"), /docs\/arquitetura\/diagramas\/diagramas\.md/);
    assert.deepEqual(synchronize(root, manifest, { apply: true }).changes, []);
    write(".mytools/nodia/modelo.json", '{"changed":true}');
    assert.throws(() => synchronize(root, manifest), /Artefato mudou após a preparação/);
    write(".mytools/nodia/modelo.json", "{}");
    const image = Object.values(state.records)[0].outputs.find(o => o.kind === "diagram-image");
    const updatedPng = Buffer.from([137,80,78,71,13,10,26,10,3]);
    write(".mytools/nodia/imagem.png", updatedPng);
    trace.revision = "r2"; trace.image.sha256 = digest(updatedPng);
    write(".mytools/nodia/rastreio.json", JSON.stringify(trace));
    const next = prepareSync(root, [".mytools/nodia/resultado.json"]).manifest;
    assert.equal(next.results[0].replaces, "r1");
    const nextBytes = JSON.stringify(next); write(".mytools/pendente-r2.json", nextBytes);
    const approved = approveSync(root, ".mytools/pendente-r2.json", digest(nextBytes), [id], true).manifest;
    assert.equal(synchronize(root, approved, { apply: true }).applied, true);
    assert.deepEqual(synchronize(root, approved).changes, []);
    assert.equal((read(DIAGRAM_INDEX).match(/### Consulta/g) ?? []).length, 1);
    write(image.path, Buffer.from([137,80,78,71,13,10,26,10,2]));
    assert.throws(() => synchronize(root, approved, { apply: true }), /Imagem de destino alterada/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
