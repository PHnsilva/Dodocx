"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { createPlan } = require("../src/generate.cjs");
const { validateHandoff } = require("../src/contract.cjs");

const root = path.resolve(__dirname, "..");
const cli = path.join(root, "bin", "dodocx.cjs");
const example = path.join(root, "examples", "agenda.json");
const input = () => ({ ...JSON.parse(fs.readFileSync(example, "utf8")), formats: ["md"] });
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-test-"));
  t.after(() => {
    const resolved = path.resolve(dir);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith("dodocx-test-"));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return dir;
}
function run(script, args, options = {}) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", ...options });
}
function ok(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}
function failed(result, pattern) {
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, pattern);
}
function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
}
function flow(stages = ["docs", "planning"]) {
  return {
    version: 1, project: { id: "acervo", name: "Acervo local" },
    route: { mode: stages.length === 1 ? "single" : "sequence", entry: "docs", action: "create",
      stages, actions: Object.fromEntries(stages.map((id) => [id, id === "docs" ? "create" : "organize"])) },
    request: { scope: "docs/escopo.md", documents: ["Especificação", "Casos de uso"], inputFiles: [] },
    stages: stages.map((id) => ({ id, status: "pending", outputs: [] })), events: []
  };
}

test("gera Markdown independente com fontes diretas e indiretas", () => {
  const plan = createPlan(input());
  assert.equal(plan.handoff, false);
  assert.equal(plan.files.length, 2);
  assert.match(plan.files[0].content, /# Especificação/);
  assert.match(plan.files[0].content, /RF-01/);
  assert.match(plan.files[1].content, /UC-01/);
  assert.match(plan.files[1].content, /SRC-01 · examples\/escopo.md/);
  assert.ok(plan.warnings.some((warning) => warning.id === "Q-01"));
});

test("passagem explícita preserva IDs, revisão e dúvidas", () => {
  const plan = createPlan(input(), { handoff: true });
  const handoff = JSON.parse(plan.files.find((file) => file.kind === "handoff").content);
  validateHandoff(handoff);
  assert.equal(handoff.revision, "r1");
  assert.equal(handoff.sources[0].revision, "r1");
  assert.deepEqual(handoff.openQuestions, input().openQuestions);
  assert.deepEqual(handoff.requirements, input().requirements);
});

test("valida referências, IDs, ciclos e caminhos antes de gerar", () => {
  const cases = [
    [(v) => { v.requirements[0].sourceIds = ["SRC-404"]; }, /inexistente/],
    [(v) => { v.useCases[0].id = "RF-01"; }, /ID repetido/],
    [(v) => { v.requirements[0].dependsOn = ["RF-01"]; }, /Ciclo/],
    [(v) => { v.workItems[0].dependsOn = ["WI-01"]; }, /Ciclo/],
    [(v) => { v.documents[0].path = "../fora.md"; }, /relativo/],
    [(v) => { v.documents[1].path = "ESPECIFICACAO.MD"; v.documents[0].path = "especificacao.md"; }, /repetido/],
    [(v) => { v.documents[0].path = "arquivo.pdf"; }, /\.md/],
    [(v) => { v.scopeSourceIds = ["inexistente"]; }, /inexistente/]
  ];
  for (const [change, pattern] of cases) {
    const value = input();
    change(value);
    assert.throws(() => createPlan(value), pattern);
  }
});

test("conteúdo ausente gera avisos e passagem exige fontes e requisitos", () => {
  const value = input();
  value.requirements[0].acceptance = [];
  delete value.sources[0].revision;
  value.scopeSourceIds = [];
  value.documents[0].sections[0].sourceIds = [];
  const warnings = createPlan(value).warnings.map((item) => item.code);
  for (const code of ["acceptance_missing", "source_revision_missing", "scope_source_missing", "section_source_missing", "open_question"]) {
    assert.ok(warnings.includes(code), code);
  }
  const minimal = { version: 1, formats: ["md"], project: value.project, revision: "r1", scope: "Escopo",
    documents: [{ title: "Escopo", path: "escopo.md", include: ["scope"] }] };
  assert.equal(createPlan(minimal).files.length, 1);
  assert.throws(() => createPlan(minimal, { handoff: true }), /sources/);
});

test("rota opcional gera passagem somente quando há etapa posterior", () => {
  assert.equal(createPlan(input(), { flow: flow(["docs"]) }).handoff, false);
  assert.equal(createPlan(input(), { flow: flow(["docs", "planning"]) }).handoff, true);
  const wrong = flow();
  wrong.project.id = "outro";
  assert.throws(() => createPlan(input(), { flow: wrong }), /projeto/);
  const titles = flow();
  titles.request.documents = ["Outro"];
  assert.throws(() => createPlan(input(), { flow: titles }), /títulos/);
  const order = flow(["docs", "planning", "diagrams"]);
  assert.throws(() => createPlan(input(), { flow: order }), /ordem/);
  const complete = flow();
  complete.stages[0].status = "completed";
  assert.throws(() => createPlan(input(), { flow: complete }), /pendente/);
});

test("CLI aceita entrada padrão, valida passagem e protege arquivos existentes", (t) => {
  const dir = temporary(t);
  const out = path.join(dir, "saida");
  const response = JSON.parse(ok(run(cli, ["generate", "--input", "-", "--out", out, "--handoff", "--json"],
    { input: JSON.stringify(input()) })));
  assert.equal(response.handoff, true);
  const file = path.join(out, "passagem.json");
  assert.equal(JSON.parse(ok(run(cli, ["validate", file, "--json"]))).valid, true);
  const original = fs.readFileSync(path.join(out, "especificacao.md"), "utf8");
  failed(run(cli, ["generate", "--input", example, "--out", out, "--handoff"]), /já existe/);
  assert.equal(fs.readFileSync(path.join(out, "especificacao.md"), "utf8"), original);
  const invalidFlow = path.join(dir, "invalid.json");
  write(invalidFlow, "null");
  failed(run(cli, ["generate", "--input", example, "--out", path.join(dir, "outra"), "--flow", invalidFlow]), /objeto/);
  assert.equal(fs.existsSync(path.join(dir, "outra")), false);
});

test("revisão registra evidência e hash sem alterar o Markdown", (t) => {
  const dir = temporary(t);
  const source = path.join(dir, "origem.md");
  const report = path.join(dir, "revisao.json");
  const contents = "# Projeto\n\n## Pendência\n\nTODO confirmar.\n\n## Vazia\n\n## Vazia\n\nTexto.\n\n~~~\nTODO ignorado\n~~~\n";
  write(source, contents);
  ok(run(cli, ["review", "--input", source, "--out", report, "--json"]));
  const result = JSON.parse(fs.readFileSync(report, "utf8"));
  assert.equal(result.source.sha256, createHash("sha256").update(contents).digest("hex"));
  assert.deepEqual(new Set(result.findings.map((item) => item.rule)),
    new Set(["unresolved_marker", "empty_section", "duplicate_heading"]));
  assert.ok(result.findings.every((item) => item.line > 0 && item.evidence && item.suggestion));
  assert.equal(result.findings.filter((item) => item.rule === "unresolved_marker").length, 1);
  assert.equal(fs.readFileSync(source, "utf8"), contents);
  failed(run(cli, ["review", "--input", source, "--out", report]), /já existe/);
});

const mytools = process.env.DODOCX_MYTOOLS_DIR;
function gitBlob(file) {
  const bytes = fs.readFileSync(file);
  return createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
}
test("integra com CLI e núcleo MyTools no commit 5618f6a", { skip: !mytools }, (t) => {
  const coreFile = path.join(mytools, "fluxo-core.js");
  const mycli = path.join(mytools, "fluxo-cli.cjs");
  assert.equal(gitBlob(coreFile), "98c0f87d16b8d96542e162d6f6d30cab9c0ba773");
  assert.equal(gitBlob(mycli), "046d0af92365cda9538350d24f9f545797bad550");
  const core = require(coreFile);
  for (const sequence of [false, true]) {
    const dir = temporary(t);
    write(path.join(dir, "docs", "escopo.md"), fs.readFileSync(path.join(root, "examples", "escopo.md"), "utf8"));
    const flowFile = path.join(dir, "fluxo.json");
    const args = ["init", flowFile, "acervo", "Acervo local", "docs/escopo.md",
      "--mode", sequence ? "sequence" : "single", "--entry", "docs",
      "--document", "Especificação", "--document", "Casos de uso"];
    if (sequence) args.push("--stages", "docs,planning");
    ok(run(mycli, args));
    const generated = JSON.parse(ok(run(cli, ["generate", "--input", example, "--out", path.join(dir, "docs", "gerados"),
      "--flow", flowFile, "--json"])));
    assert.equal(generated.handoff, sequence);
    if (sequence) {
      const handoff = JSON.parse(fs.readFileSync(path.join(dir, "docs", "gerados", "passagem.json"), "utf8"));
      core.validateHandoff(handoff, { id: "acervo" });
    }
    const resultFile = path.join(dir, "mytools-result-docs.json");
    ok(run(mycli, ["record", flowFile, resultFile]));
    ok(run(mycli, ["check", flowFile]));
    const recorded = JSON.parse(fs.readFileSync(flowFile, "utf8"));
    assert.equal(recorded.stages[0].status, "completed");
    assert.equal(recorded.stages[0].verification, "files-checked");
    assert.match(ok(run(mycli, ["next", flowFile])), sequence ? /Draftus/ : /conclu/i);
    fs.appendFileSync(path.join(dir, "docs", "gerados", "especificacao.md"), "\nAlteração posterior.\n");
    failed(run(mycli, ["check", flowFile]), /mudou desde o registro/);
  }
});


const nodiagramn = process.env.DODOCX_NODIAGRAMN_DIR;
test("interoperabilidade Nodiagranm aceita passagem com metadados opcionais", { skip: !nodiagramn }, (t) => {
  const dir = temporary(t);
  const generated = path.join(dir, "gerados");
  ok(run(cli, ["generate", "--input", example, "--out", generated, "--handoff", "--json"]));
  const passage = path.join(generated, "passagem.json");
  const value = JSON.parse(fs.readFileSync(passage, "utf8"));
  assert.equal(value.sources[0].revision, "r1");
  assert.equal(value.requirements[1].kind, "rule");
  assert.equal(value.architecture[0].kind, "decision");
  assert.deepEqual(value.useCases[0].sourceIds, ["SRC-02"]);
  const nodiagramnCli = path.join(nodiagramn, "bin", "nodiagranm.js");
  const model = path.join(dir, "diagrama.json");
  const result = run(nodiagramnCli, ["handoff", "map", passage, "--diagram", "activity", "--case", "UC-01", "-o", model]);
  ok(result);
  const trace = JSON.parse(fs.readFileSync(path.join(dir, "diagrama.trace.json"), "utf8"));
  assert.equal(trace.revision, "r1");
  assert.equal(trace.sources.find((source) => source.id === "SRC-02")?.revision, "r1");
  assert.ok(trace.elements.some((element) => element.sourceIds.includes("SRC-02")));
  assert.ok(trace.elements.some((element) => element.requirementIds.includes("RF-01")));
  assert.ok(fs.statSync(path.join(dir, "diagrama.png")).size > 8);
});

test("Nodiagranm aceita a passagem equivalente sem extensões", { skip: !nodiagramn }, (t) => {
  const dir = temporary(t);
  const plan = createPlan(input(), { handoff: true });
  const passage = JSON.parse(plan.files.find((file) => file.kind === "handoff").content);
  for (const source of passage.sources) delete source.revision;
  for (const requirement of passage.requirements) delete requirement.kind;
  for (const item of passage.architecture) delete item.kind;
  for (const item of [...passage.useCases, ...passage.workItems, ...passage.uiFlows]) delete item.sourceIds;
  const file = path.join(dir, "passagem.json");
  write(file, passage);
  const nodiagramnCli = path.join(nodiagramn, "bin", "nodiagranm.js");
  ok(run(nodiagramnCli, ["handoff", "map", file, "--diagram", "activity", "--case", "UC-01", "-o", path.join(dir, "diagrama.json")]));
});


test("Nodiagranm valida cada extensão opcional da passagem", { skip: !nodiagramn }, async () => {
  const { pathToFileURL } = require("node:url");
  const modulePath = pathToFileURL(path.join(nodiagramn, "src", "handoff.js")).href;
  const { validatePassage } = await import(modulePath);
  const plan = createPlan(input(), { handoff: true });
  const full = JSON.parse(plan.files.find((file) => file.kind === "handoff").content);
  const base = structuredClone(full);
  for (const source of base.sources) delete source.revision;
  for (const requirement of base.requirements) delete requirement.kind;
  for (const item of base.architecture) delete item.kind;
  for (const item of [...base.useCases, ...base.workItems, ...base.uiFlows]) delete item.sourceIds;
  const extensions = [
    ["sources", 0, "revision"], ["requirements", 1, "kind"],
    ["architecture", 0, "kind"], ["useCases", 0, "sourceIds"]
  ];
  const failures = [];
  for (const [category, index, field] of extensions) {
    const candidate = structuredClone(base);
    candidate[category][index][field] = full[category][index][field];
    try { validatePassage(candidate); }
    catch (error) { failures.push(category + "[" + index + "]." + field + ": " + error.message); }
  }
  assert.deepEqual(failures, []);
});

test("revisão com fluxo grava resultado separado e confere a origem", (t) => {
  const dir = temporary(t);
  const source = path.join(dir, "docs", "existente.md");
  const contents = "# Documento\n\nTODO confirmar.\n";
  write(source, contents);
  write(path.join(dir, "docs", "escopo.md"), "# Escopo\n");
  const f = flow(["docs"]);
  f.route.action = "review";
  f.route.actions.docs = "review";
  f.request.inputFiles = ["docs/existente.md"];
  const flowFile = path.join(dir, "fluxo.json");
  write(flowFile, f);
  const report = path.join(dir, "revisao.json");
  ok(run(cli, ["review", "--input", source, "--out", report, "--flow", flowFile]));
  const result = JSON.parse(fs.readFileSync(path.join(dir, "mytools-result-docs.json"), "utf8"));
  assert.deepEqual(result.outputs, [{ kind: "review", path: "revisao.json" }]);
  assert.equal(JSON.parse(fs.readFileSync(report, "utf8")).source.path, "docs/existente.md");
  assert.equal(fs.readFileSync(source, "utf8"), contents);
  const other = path.join(dir, "docs", "outro.md");
  write(other, "# Outro\n");
  failed(run(cli, ["review", "--input", other, "--out", path.join(dir, "outro.json"), "--flow", flowFile]), /não consta/);
  failed(run(cli, ["review", "--input", source, "--out", path.join(path.dirname(dir), "fora.json"), "--flow", flowFile]), /dentro/);
  f.route.action = "create";
  f.route.actions.docs = "create";
  write(flowFile, f);
  failed(run(cli, ["review", "--input", source, "--out", path.join(dir, "outro.json"), "--flow", flowFile]), /review/);
});

test("revisão registra no fluxo MyTools", { skip: !mytools }, (t) => {
  const dir = temporary(t);
  const source = path.join(dir, "docs", "existente.md");
  const contents = "# Documento\n\nTODO confirmar.\n";
  write(source, contents);
  write(path.join(dir, "docs", "escopo.md"), "# Escopo\n");
  const flowFile = path.join(dir, "fluxo.json");
  const mycli = path.join(mytools, "fluxo-cli.cjs");
  ok(run(mycli, ["init", flowFile, "acervo", "Acervo local", "docs/escopo.md",
    "--mode", "single", "--entry", "docs", "--action", "review", "--input", "docs/existente.md"]));
  ok(run(cli, ["review", "--input", source, "--out", path.join(dir, "revisao.json"), "--flow", flowFile]));
  ok(run(mycli, ["record", flowFile, path.join(dir, "mytools-result-docs.json")]));
  ok(run(mycli, ["check", flowFile]));
  const recorded = JSON.parse(fs.readFileSync(flowFile, "utf8"));
  assert.equal(recorded.stages[0].verification, "files-checked");
  assert.equal(recorded.stages[0].outputs[0].kind, "review");
  assert.equal(fs.readFileSync(source, "utf8"), contents);
});

test("rejeita caminhos especiais do Windows", () => {
  for (const unsafe of ["../fora.md", ".. /fora.md", "CON.md", "docs/LPT1.md", "pasta./a.md", "a?.md"]) {
    const value = input();
    value.documents[0].path = unsafe;
    assert.throws(() => createPlan(value), /relativo/);
  }
});


test("fluxo completo de documentação para diagrama registra as duas etapas", { skip: !mytools || !nodiagramn }, (t) => {
  const dir = temporary(t);
  const scope = path.join(dir, "docs", "escopo.md");
  write(scope, fs.readFileSync(path.join(root, "examples", "escopo.md"), "utf8"));
  const data = input();
  for (const source of data.sources) source.reference = source.reference.replace("examples/escopo.md", "docs/escopo.md");
  const dataFile = path.join(dir, "entrada.json");
  write(dataFile, data);
  const flowFile = path.join(dir, "fluxo.json");
  const mycli = path.join(mytools, "fluxo-cli.cjs");
  const ndcli = path.join(nodiagramn, "bin", "nodiagranm.js");
  ok(run(mycli, ["init", flowFile, "acervo", "Acervo local", "docs/escopo.md",
    "--mode", "sequence", "--entry", "docs", "--stages", "docs,diagrams",
    "--document", "Especificação", "--document", "Casos de uso"]));
  const generated = path.join(dir, "docs", "gerados");
  ok(run(cli, ["generate", "--input", dataFile, "--out", generated, "--flow", flowFile]));
  ok(run(mycli, ["record", flowFile, path.join(dir, "mytools-result-docs.json")]));
  const diagram = path.join(dir, "docs", "atividade.json");
  const result = path.join(dir, "mytools-result-diagrams.json");
  ok(run(ndcli, ["handoff", "map", path.join(generated, "passagem.json"), "--diagram", "activity",
    "--case", "UC-01", "-o", diagram, "--result", result, "--root", dir, "--omit-trace"]));
  ok(run(mycli, ["record", flowFile, result]));
  ok(run(mycli, ["check", flowFile]));
  const stages = JSON.parse(fs.readFileSync(flowFile, "utf8")).stages;
  assert.deepEqual(stages.map((stage) => stage.status), ["completed", "completed"]);
  assert.ok(stages.every((stage) => stage.verification === "files-checked"));
  const trace = JSON.parse(fs.readFileSync(path.join(dir, "docs", "atividade.trace.json"), "utf8"));
  assert.ok(trace.sources.some((source) => source.id === "SRC-02" && source.revision === "r1"));
});


test("modelos locais reduzem a entrada e registram dados ausentes", (t) => {
  const value = input();
  value.documents = [{ template: "especificacao" }, { template: "casos-de-uso", title: "Fluxos", path: "fluxos.md" }];
  const plan = createPlan(value);
  assert.equal(plan.files[0].path, "especificacao.md");
  assert.match(plan.files[0].content, /## Requisitos/);
  assert.equal(plan.files[1].path, "fluxos.md");
  assert.match(plan.files[1].content, /# Fluxos/);
  value.documents = [{ template: "arquitetura" }];
  value.architecture = [];
  assert.ok(createPlan(value).warnings.some((warning) => warning.code === "section_data_missing"));
  value.documents = [{ template: "inexistente" }];
  assert.throws(() => createPlan(value), /Modelo desconhecido/);
  assert.ok(JSON.parse(ok(run(cli, ["templates", "--json"]))).especificacao);
});
