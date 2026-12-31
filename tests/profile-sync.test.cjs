"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { fixture } = require("./profile-fixture.cjs");
const { createPlan } = require("../src/generate.cjs");
const { readRegion } = require("../src/regions.cjs");

test("README reserva somente regiões solicitadas", () => {
  const input = fixture("sistema");
  input.projectProfile.documentationNeeds = ["escopo", "arquitetura", "fluxos-de-interface"];
  let plan = createPlan(input);
  let readme = plan.files.find(f => f.path === "README.md").content;
  assert(!readme.includes("dodocx:begin"));
  const interfaceDoc = plan.files.find(f => f.path === "docs/experiencia/fluxos-de-interface.md").content;
  assert(!interfaceDoc.includes("dodocx:begin wireframes"));
  input.projectProfile.documentationNeeds.push("diagramas", "planejamento", "wireframes");
  plan = createPlan(input);
  readme = plan.files.find(f => f.path === "README.md").content;
  for (const region of ["diagrams", "planning", "wireframes"]) assert.deepEqual(readRegion(readme, region).entries, []);
  assert(plan.warnings.some(w => w.code === "wireframe_artifacts_missing"));
});

test("geração e sincronização do README com resultado nativo Nodiagramn", {
  skip: !process.env.DODOCX_NODIAGRAMN_DIR
}, () => {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "dodocx-readme-sync-"));
  try {
    const input = fixture("sistema");
    input.projectProfile.documentationNeeds.push("diagramas");
    input.architecture[0].rationale = "Consulte [diagramas](diagramas/diagramas.md).";
    const inputFile = path.join(root, "entrada.json"), out = path.join(root, "saida");
    fs.writeFileSync(inputFile, JSON.stringify(input));
    const cli = path.resolve(__dirname, "../bin/dodocx.cjs");
    const run = (script, args) => {
      const r = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8", maxBuffer: 16000000 });
      assert.equal(r.status, 0, r.stderr || r.stdout);
      return r.stdout;
    };
    const generated = JSON.parse(run(cli, ["generate", "--input", inputFile, "--out", out, "--handoff", "--json"]));
    assert(!generated.warnings.some(w => w.code === "document_link_unresolved"));
    fs.mkdirSync(path.join(out, "art"));
    const nodiagramn = path.join(process.env.DODOCX_NODIAGRAMN_DIR, "bin", "nodiagranm.js");
    run(nodiagramn, ["handoff", "map", path.join(out, ".mytools", "passagem.json"), "--diagram", "activity",
      "--case", "UC-01", "-o", path.join(out, "art", "atividade.json"),
      "--result", path.join(out, "art", "resultado.json"), "--root", out]);
    fs.writeFileSync(path.join(out, "art", "plano.json"), JSON.stringify({ version: 1,
      issues: [{ key: "WI-01", title: "Descrever consulta", dependsOn: [] }] }));
    fs.writeFileSync(path.join(out, "art", "planejamento.json"), JSON.stringify({ stage: "planning",
      outputs: [{ kind: "work-plan", path: "art/plano.json" }], validation: "Plano sintético." }));
    const manifest = { version: 1, projectId: input.project.id,
      targets: { diagrams: ["README.md", "docs/arquitetura/visao-geral.md"], planning: ["README.md", "docs/entregas/plano-de-entregas.md"] },
      results: [{ id: "DG-01", kind: "diagrams", title: "Atividade", revision: "r1",
        approval: "approved", sourceIds: ["SRC-01"], result: "art/resultado.json" },
        { id: "PL-01", kind: "planning", title: "Plano", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: "art/planejamento.json" }] };
    const manifestFile = path.join(out, "art", "manifesto.json");
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    const args = ["sync", "--root", out, "--manifest", manifestFile, "--handoff", path.join(out, ".mytools", "passagem.json"), "--json"];
    const preview = JSON.parse(run(cli, args));
    assert.equal(preview.conflicts.length, 0);
    assert(preview.changes.some(c => c.path === "README.md"));
    const applied = JSON.parse(run(cli, [...args, "--apply"]));
    assert(applied.applied); assert.equal(applied.conflicts.length, 0);
    const readme = fs.readFileSync(path.join(out, "README.md"), "utf8");
    const state = JSON.parse(fs.readFileSync(path.join(out, ".mytools", "dodocx-sync.json"), "utf8"));
    assert.equal(readRegion(readme, "diagrams", state).entries.length, 1);
    assert.equal(readRegion(readme, "planning", state).entries.length, 1);
    assert.match(readme, /docs\/arquitetura\/diagramas\/diagramas\.md/);
    assert.doesNotMatch(readme, /art\/atividade\.json|dodocx:item/);
    const index = fs.readFileSync(path.join(out, "docs", "arquitetura", "diagramas", "diagramas.md"), "utf8");
    assert.match(index, /!\[Atividade\]\([^)]+\.png\)/);
    assert.doesNotMatch(index, /\.json|dodocx:item/);
    const architecture = fs.readFileSync(path.join(out, "docs", "arquitetura", "visao-geral.md"), "utf8");
    assert.match(architecture, /\[diagramas\]\(diagramas\/diagramas\.md\)/);
    const repeat = JSON.parse(run(cli, args));
    assert.equal(repeat.changes.length, 0); assert.equal(repeat.conflicts.length, 0);
  } finally {
    assert.equal(path.dirname(root), parent);
    assert(path.basename(root).startsWith("dodocx-readme-sync-"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
