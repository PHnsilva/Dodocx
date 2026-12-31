"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createPlan } = require("../src/generate.cjs");
const { rebuildPassage } = require("../src/canonical.cjs");
const { validateHandoff } = require("../src/contract.cjs");

function temporary(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-marcos-"));
  try { return run(root); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
}
function writePlan(root, plan) {
  for (const file of plan.files) {
    const target = path.join(root, file.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content);
  }
}
function example() {
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "../examples/canonico.json"), "utf8"));
  input.milestones = [
    { id: "MS-01", title: "Pesquisa", sourceIds: ["SRC-01"] },
    { id: "MS-02", title: "Entrega", description: "Revisar catálogo.", dueDate: "2028-02-29" }
  ];
  input.workItems[0].milestoneId = "MS-01";
  return input;
}
test("marcos e vínculos sobrevivem à geração e reconstrução canônicas", () => temporary(root => {
  const input = example();
  const plan = createPlan(input, { canonical: true, handoff: true });
  writePlan(root, plan);
  const original = JSON.parse(fs.readFileSync(path.join(root, "passagem.json"), "utf8"));
  assert.deepEqual(rebuildPassage(root), original);
  const markdown = fs.readFileSync(path.join(root, "planejamento.md"), "utf8");
  assert.match(markdown, /## Marcos/);
  assert.match(markdown, /2028-02-29/);
  assert.match(markdown, /\*\*Marco\*\*\n\nMS-01/);
  assert.equal(Object.hasOwn(original.milestones[0], "dueDate"), false);
  assert.equal(Object.hasOwn(original.milestones[1], "sourceIds"), false);
}));
test("valida datas, IDs e fontes sem inferir valores", () => {
  for (const date of ["2027-02-29", "2028-02-30", "2028-02-29T00:00:00Z", "29/02/2028", null]) {
    const input = example(); input.milestones[0].dueDate = date;
    assert.throws(() => createPlan(input), /Data do marco/);
  }
  const missing = example(); missing.workItems[0].milestoneId = "MS-99";
  assert.throws(() => createPlan(missing), /Marco do item inexistente/);
  const source = example(); source.milestones[0].sourceIds = ["SRC-99"];
  assert.throws(() => createPlan(source), /Fontes do marco/);
  const duplicate = example(); duplicate.milestones[0].id = "RF-01";
  assert.throws(() => createPlan(duplicate), /ID repetido/);
  const legacy = example(); delete legacy.milestones; delete legacy.workItems[0].milestoneId;
  const plan = createPlan(legacy, { handoff: true });
  const passage = JSON.parse(plan.files.find(f => f.path === "passagem.json").content);
  assert.equal(Object.hasOwn(passage, "milestones"), false);
  assert.equal(validateHandoff(passage), passage);
});
test("lista vazia de marcos preserva a presença no formato canônico", () => temporary(root => {
  const input = example(); input.milestones = []; delete input.workItems[0].milestoneId;
  const plan = createPlan(input, { canonical: true, handoff: true });
  writePlan(root, plan);
  assert.deepEqual(rebuildPassage(root).milestones, []);
}));
test("Draftus consome marcos e vínculos da passagem", { skip: !process.env.DODOCX_DRAFTUS_DIR }, async () => {
  const { pathToFileURL } = require("node:url");
  const { workArtifacts } = await import(pathToFileURL(path.join(process.env.DODOCX_DRAFTUS_DIR, "src", "work-artifacts.js")).href);
  const input = example();
  const plan = createPlan(input, { handoff: true });
  const handoff = JSON.parse(plan.files.find(f => f.path === "passagem.json").content);
  const { workPlan } = workArtifacts(handoff, { target: { owner: "example", ownerType: "user", repositories: ["example/project"] } });
  assert.equal(workPlan.config.milestones.length, 2);
  assert.equal(workPlan.config.issues[0].milestone, workPlan.config.milestones[0].key);
});
