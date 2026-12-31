"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { inflateRawSync } = require("node:zlib");
const { spawnSync } = require("node:child_process");
const { createPlan } = require("../src/generate.cjs");
const { convert } = require("../src/formats.cjs");
const { interviewWithTranscript, prepareAnswers } = require("../src/interview.cjs");
const { synchronize, initialize } = require("../src/synchronize.cjs");
const { exportDocuments, publish, githubRepo } = require("../src/destination.cjs");
const { writeFiles } = require("../src/files.cjs");
const { readRegion } = require("../src/regions.cjs");

const root = path.resolve(__dirname, "..");
const cli = path.join(root, "bin", "dodocx.cjs");
const example = path.join(root, "examples", "agenda.json");
function input() { return JSON.parse(fs.readFileSync(example, "utf8")); }
function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-batch-"));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(dir)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(dir).startsWith("dodocx-batch-"));
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
function write(root, name, value) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "object" && !Buffer.isBuffer(value) ? JSON.stringify(value) : value);
  return file;
}
function read(root, name) { return fs.readFileSync(path.join(root, name)); }
function run(args, options = {}) { return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", ...options }); }
function ok(result) { assert.equal(result.status, 0, result.stderr || result.stdout); return JSON.parse(result.stdout); }
function unzip(bytes) {
  const entries = new Map();
  let at = 0;
  while (bytes.readUInt32LE(at) === 0x04034b50) {
    const size = bytes.readUInt32LE(at + 18), n = bytes.readUInt16LE(at + 26), extra = bytes.readUInt16LE(at + 28);
    const name = bytes.subarray(at + 30, at + 30 + n).toString("utf8"), start = at + 30 + n + extra;
    entries.set(name, inflateRawSync(bytes.subarray(start, start + size)).toString("utf8"));
    at = start + size;
  }
  assert.equal(bytes.readUInt32LE(at), 0x02014b50);
  return entries;
}
test("lote usa MD e PDF por padrão, formatos opcionais e cartões sem escrita", (t) => {
  const dir = temporary(t);
  const value = input();
  value.documents = [{ template: "readme" }, { template: "arquitetura" }, { template: "planejamento" }];
  const preview = ok(run(["preview", "--input", "-", "--json"], { input: JSON.stringify(value) }));
  assert.equal(preview.cards.length, 3);
  assert.deepEqual(preview.cards[0].paths, ["README.md", "README.pdf"]);
  assert.ok(preview.cards.every((card) => card.review === "pending"));
  assert.ok(!createPlan(value).files.some((file) => file.kind === "support"));
  value.reserveAssets = true;
  const plan = createPlan(value, { formats: ["md", "pdf", "docx", "html", "txt"], handoff: true });
  writeFiles(dir, plan.files);
  assert.ok(read(dir, "README.md").toString().includes("arquitetura.md"));
  assert.ok(read(dir, "README.pdf").toString("ascii").startsWith("%PDF-1.4"));
  const pdf = read(dir, "README.pdf").toString("ascii");
  const offset = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.equal(pdf.slice(offset, offset + 4), "xref");
  const zip = unzip(read(dir, "README.docx"));
  assert.ok(zip.has("[Content_Types].xml") && zip.has("_rels/.rels"));
  assert.match(zip.get("word/document.xml"), /Acervo local/);
  assert.match(read(dir, "README.html").toString(), /<!doctype html>/);
  assert.ok(read(dir, "README.txt").length);
  assert.ok(fs.existsSync(path.join(dir, "diagramas", ".gitkeep")));
  assert.ok(fs.existsSync(path.join(dir, "wireframes", ".gitkeep")));
  assert.equal(JSON.parse(read(dir, "passagem.json")).revision, "r1");
});
test("formatos respeitam Unicode e falham explicitamente quando PDF não suporta", () => {
  assert.match(convert("# Olá 世界", "html"), /世界/);
  assert.match(unzip(convert("# Olá 世界", "docx")).get("word/document.xml"), /世界/);
  assert.match(convert("# Olá 世界", "txt"), /世界/);
  assert.throws(() => convert("# Olá 世界", "pdf"), /não suporta/);
  const html = convert("# <script>\n[x](javascript:alert)", "html");
  assert.ok(!html.includes("<script>") && !html.includes('href="javascript:'));
  const value = input();
  value.documents = [{ template: "escopo", formats: ["txt"] }, { template: "arquitetura", formats: ["docx"] }];
  assert.deepEqual(createPlan(value).files.map((file) => file.path), ["escopo.txt", "arquitetura.docx"]);
  value.documents[0].formats = ["exe"];
  assert.throws(() => createPlan(value), /Formato desconhecido/);
});
test("categorias e detalhes de arquitetura mantêm origem e dúvidas", () => {
  const value = input();
  value.requirements[0].category = "RF";
  value.requirements[1].category = "RG";
  Object.assign(value.architecture[0], {
    rationale: "Consulta local", patterns: ["Camadas"], components: ["Índice"], technologies: ["Node.js"], constraints: ["Offline"]
  });
  value.documents = [{ template: "requisitos-funcionais" }, { template: "regras-de-negocio" }, { template: "arquitetura" }];
  value.formats = ["md"];
  const plan = createPlan(value, { handoff: true });
  assert.match(plan.files[0].content, /RF-01/);
  assert.doesNotMatch(plan.files[0].content, /RG-01/);
  assert.match(plan.files[1].content, /RG-01/);
  for (const word of ["Consulta local", "Camadas", "Índice", "Node.js", "Offline", "SRC-03"]) {
    assert.ok(plan.files[2].content.includes(word), word);
  }
  assert.equal(JSON.parse(plan.files.find((file) => file.kind === "handoff").content).architecture[0].rationale, "Consulta local");
});
test("entrevista e JSON preservam respostas e não sobrescrevem entradas", async (t) => {
  const answers = {
    "ID do projeto": "demo", "Nome do projeto": "Demo", "Revisão": "r1", "Escopo": "Consultar dados.",
    "ID da fonte da entrevista": "SRC-01", "Referência da fonte da entrevista": "Entrevista de teste",
    "Revisão da fonte (opcional)": "r1", "Categoria RF, RNF, RAS ou RG": "RF", "Descrição": "Consultar dados."
  };
  let req = false;
  const session = await interviewWithTranscript(async (question) => {
    if (question.startsWith("Requisito ID")) { if (req) return ""; req = true; return "RF-01"; }
    if (question.startsWith("Modelos separados")) return "readme,visao";
    return answers[question] ?? "";
  });
  const interview = session.input;
  assert.equal(session.transcript.answers[0].answer, "demo");
  await assert.rejects(interviewWithTranscript(async () => "ID inválido"), (error) =>
    error.transcript.answers[0].answer === "ID inválido");
  assert.equal(interview.requirements[0].sourceIds[0], "SRC-01");
  assert.equal(interview.documents.length, 2);
  assert.equal(prepareAnswers(interview).input.revision, "r1");
  const dir = temporary(t);
  const out = path.join(dir, "entrada.json"), raw = path.join(dir, "respostas.json");
  const result = ok(run(["interview", "--answers", "-", "--out", out, "--answers-out", raw, "--json"],
    { input: JSON.stringify(interview) }));
  assert.equal(result.cards.length, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(out)), interview);
  assert.deepEqual(fs.readFileSync(out), fs.readFileSync(raw));
  assert.notEqual(run(["interview", "--answers", out, "--out", out]).status, 0);
});
function fixture(t) {
  const dir = temporary(t), value = input();
  value.documents = [{ template: "readme" }, { template: "arquitetura" }, { template: "planejamento" }, { template: "fluxos-de-interface" }];
  value.formats = ["md", "pdf", "docx", "html", "txt"];
  writeFiles(dir, createPlan(value).files);
  write(dir, "art/diagrama.json", { version: 1, title: "Diagrama" });
  write(dir, "art/diagrama.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64"));
  write(dir, "art/trace.json", { revision: "r1" });
  write(dir, "art/plano.json", { version: 1, issues: [{ key: "WI-01", title: "Consultar", status: "In progress", dependsOn: [] }] });
  write(dir, "art/prototipo.json", { version: 1, screens: [{ id: "S-01", title: "Consulta", trace: { requirementIds: ["RF-01"] } }] });
  write(dir, "art/preview.html", "<!doctype html><title>Prévia</title>");
  write(dir, "art/diagramas.json", { stage: "diagrams", outputs: [
    { kind: "diagram-source", path: "art/diagrama.json" }, { kind: "diagram-image", path: "art/diagrama.png" },
    { kind: "diagram-trace", path: "art/trace.json" }], validation: "Validado localmente." });
  write(dir, "art/aplicacao.json", { mode: "applied", issues: { "WI-01": "https://github.com/example/project/issues/12" } });
  write(dir, "art/planejamento.json", { stage: "planning", outputs: [{ kind: "work-plan", path: "art/plano.json" }, { kind: "work-result", path: "art/aplicacao.json" }], validation: "Prévia local." });
  write(dir, "art/wireframes.json", { stage: "prototype", outputs: [
    { kind: "prototype", path: "art/prototipo.json" }, { kind: "prototype-preview", path: "art/preview.html" }], validation: "Prévia local." });
  const manifest = { version: 1, projectId: "acervo",
    targets: { diagrams: ["README.md", "arquitetura.md"], planning: ["README.md", "planejamento.md"],
      wireframes: ["README.md", "fluxos-de-interface.md"] },
    results: [
      { id: "DG-01", kind: "diagrams", title: "Consulta", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], order: 1, result: "art/diagramas.json" },
      { id: "PL-01", kind: "planning", title: "Plano", revision: "r1", approval: "approved", sourceIds: ["SRC-02"], result: "art/planejamento.json" },
      { id: "WF-01", kind: "wireframes", title: "Consulta", revision: "r1", approval: "approved", sourceIds: ["SRC-02"], result: "art/wireframes.json" },
      { id: "DG-02", kind: "diagrams", approval: "pending", result: "ausente.json" }
    ] };
  return { dir, value, manifest, handoff: createPlan(value, { handoff: true }).files.find((file) => file.kind === "handoff") };
}
test("incorporação aprovada é determinística, idempotente e atualiza derivados", (t) => {
  const { dir, value, manifest, handoff } = fixture(t);
  const before = read(dir, "README.md");
  const options = { handoff: JSON.parse(handoff.content) };
  const preview = synchronize(dir, manifest, options);
  assert.equal(preview.applied, false);
  assert.equal(preview.conflicts.length, 0);
  assert.equal(preview.skipped[0].id, "DG-02");
  assert.ok(read(dir, "README.md").equals(before));
  const applied = synchronize(dir, manifest, { ...options, apply: true });
  assert.equal(applied.applied, true);
  const markdown = read(dir, "README.md").toString();
  assert.match(markdown, /DG-01/);
  assert.match(markdown, /art\/diagrama.png/);
  assert.equal(readRegion(markdown, "diagrams").entries.length, 1);
  assert.equal(readRegion(markdown, "planning").entries[0].id, "PL-01");
  assert.match(markdown, /github\.com\/example\/project\/issues\/12/);
  assert.match(markdown, /S-01.*RF-01/);
  assert.ok(read(dir, "README.pdf").includes(Buffer.from("/Subtype /Image")));
  assert.ok(read(dir, "README.pdf").equals(convert(markdown, "pdf", { resolveAsset: () => read(dir, "art/diagrama.png") })));
  assert.ok(read(dir, "README.docx").equals(convert(markdown, "docx", { resolveAsset: () => read(dir, "art/diagrama.png") })));
  const word = unzip(read(dir, "README.docx"));
  assert.ok(word.has("word/media/image1.png"));
  assert.match(word.get("word/document.xml"), /wp:inline/);
  assert.equal(JSON.parse(read(dir, "art/plano.json")).issues[0].status, "In progress");
  assert.deepEqual(synchronize(dir, manifest, { ...options, apply: true }).changes, []);
  manifest.results[0].revision = "r2";
  manifest.results[0].replaces = "r1";
  write(dir, "art/diagrama.json", { version: 1, title: "Revisado" });
  synchronize(dir, { ...manifest, results: [manifest.results[0]] }, { ...options, apply: true });
  const updated = read(dir, "README.md").toString();
  assert.equal(readRegion(updated, "diagrams").entries[0].revision, "r2");
  assert.equal(readRegion(updated, "planning").entries[0].id, "PL-01");
  assert.equal(value.project.id, manifest.projectId);
});
test("conflitos preservam originais e impedem lote parcial", (t) => {
  const { dir, manifest } = fixture(t);
  synchronize(dir, manifest, { apply: true });
  const original = read(dir, "arquitetura.md");
  const readme = read(dir, "README.md").toString().replace("**DG-01", "**edição manual DG-01");
  write(dir, "README.md", readme);
  manifest.results[0].revision = "r2";
  const result = synchronize(dir, manifest, { apply: true, skipCompanions: true });
  assert.equal(result.applied, false);
  assert.ok(result.conflicts.some((item) => /alterado manualmente/.test(item.message)));
  assert.equal(read(dir, "README.md").toString(), readme);
  assert.ok(read(dir, "arquitetura.md").equals(original));
});
test("revisão repetida com artefato alterado e derivados manuais são conflitos", (t) => {
  const { dir, manifest } = fixture(t);
  synchronize(dir, manifest, { apply: true });
  write(dir, "art/diagrama.json", { version: 1, title: "Mudou" });
  const conflict = synchronize(dir, manifest, { apply: true });
  assert.equal(conflict.applied, false);
  assert.ok(conflict.conflicts.some((item) => /sem nova revisão/.test(item.message)));
  manifest.results[0].revision = "r2";
  manifest.results[0].replaces = "r1";
  write(dir, "README.pdf", "PDF manual");
  const blocked = synchronize(dir, manifest, { apply: true });
  assert.equal(blocked.applied, false);
  assert.ok(blocked.conflicts.some((item) => item.path === "README.pdf"));
  assert.equal(read(dir, "README.pdf").toString(), "PDF manual");
});
test("documentos existentes admitem inicialização explícita sem perder texto manual", (t) => {
  const dir = temporary(t), file = "existente.md";
  const original = "# Documento existente\n\nDecisão manual aprovada.\n";
  write(dir, file, original);
  assert.equal(initialize(dir, file, ["diagrams"]).applied, false);
  assert.equal(read(dir, file).toString(), original);
  initialize(dir, file, ["diagrams"], { apply: true });
  const after = read(dir, file).toString();
  assert.ok(after.startsWith("# Documento existente\n\nDecisão manual aprovada."));
  assert.deepEqual(initialize(dir, file, ["diagrams"], { apply: true }).changes, []);
  assert.throws(() => initialize(dir, "../fora.md", ["diagrams"]), /relativo/);
});
test("origem, caminhos e tipos são conferidos antes da incorporação", (t) => {
  const { dir, manifest, handoff } = fixture(t);
  const wrong = structuredClone(manifest);
  wrong.results[0].sourceIds = ["SRC-404"];
  assert.throws(() => synchronize(dir, wrong, { handoff: JSON.parse(handoff.content) }), /Fonte desconhecida/);
  wrong.results[0].sourceIds = ["SRC-01"];
  wrong.results[0].result = "../fora.json";
  assert.throws(() => synchronize(dir, wrong), /relativo/);
  wrong.results[0].result = "art/planejamento.json";
  assert.throws(() => synchronize(dir, wrong), /Etapa incompatível/);
});
test("exportação local prevê colisões e exige branch com commit", (t) => {
  const dir = temporary(t), source = path.join(dir, "gerados"), repo = path.join(dir, "repo");
  fs.mkdirSync(source); fs.mkdirSync(repo);
  write(source, "escopo.md", "# Escopo\n");
  const git = (args) => {
    const result = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr); return result.stdout;
  };
  git(["init", "--initial-branch=topic"]);
  assert.throws(() => exportDocuments(source, repo, "docs/projeto", { apply: true }), /commit base/);
  git(["-c", "user.name=Teste", "-c", "user.email=teste@example.invalid", "-c", "core.hooksPath=" + source,
    "commit", "--allow-empty", "-m", "Teste sintético"]);
  const preview = exportDocuments(source, repo, "docs/projeto");
  assert.deepEqual(preview.collisions, []);
  assert.equal(fs.existsSync(path.join(repo, "docs")), false);
  exportDocuments(source, repo, "docs/projeto", { apply: true });
  assert.equal(read(repo, "docs/projeto/escopo.md").toString(), "# Escopo\n");
  assert.deepEqual(exportDocuments(source, repo, "docs/projeto").collisions, ["docs/projeto/escopo.md"]);
  assert.throws(() => exportDocuments(source, repo, "docs/projeto", { apply: true }), /colisões/);
});
test("publicação simulada verifica identidade, visibilidade e proteção antes do envio", (t) => {
  const dir = temporary(t), body = write(dir, "pr.md", "Descrição de teste");
  const costs = write(dir, "custos.json", { version: 1, status: "zero-confirmed", repository: "owner/repo", head: "a".repeat(40),
    base: "main", visibility: "PRIVATE", reviewedBy: "pedro", reviewedAt: new Date().toISOString(), finding: "Revisão sintética.",
    checks: { githubActions: true, otherIntegrations: true, quotas: true }, references: ["https://docs.github.com/en/billing"] });
  const options = { authorize: true, expectedAccount: "pedro", expectedRepo: "owner/repo", expectedVisibility: "PRIVATE",
    branch: "topic", expectedHead: "a".repeat(40), base: "main", title: "Documentação", bodyFile: body, costReview: costs };
  function mock(changes = {}) {
    const calls = [];
    function runner(name, args) {
      calls.push([name, ...args]);
      const result = (stdout, status = 0, stderr = "") => ({ stdout, status, stderr });
      if (name === "git") {
        if (args.includes("--show-toplevel")) return result(dir);
        if (args.includes("symbolic-ref")) return result("topic");
        if (args.includes("--verify")) return result("a".repeat(40));
        if (args.includes("get-url")) return result("https://github.com/owner/repo.git");
        if (args.includes("status")) return result(changes.dirty ? " M README.md" : "");
        if (args.includes("push")) return result("");
        return result("");
      }
      if (args.includes("user")) return result(changes.account || "pedro");
      if (args.includes("view")) return result(JSON.stringify({ nameWithOwner: "owner/repo", visibility: changes.visibility || "PRIVATE",
        viewerPermission: "WRITE", defaultBranchRef: { name: "main" } }));
      if (args.includes("--jq") && args.includes(".protected")) return result(changes.protected ? "true" : "false");
      if (args.includes("--jq") && args.includes(".name")) return result("main");
      if (args.includes("list")) return result("[]");
      if (args.includes("create")) return result("https://github.com/owner/repo/pull/1");
      throw Error("Chamada não prevista " + name + " " + args.join(" "));
    }
    return { calls, runner };
  }
  assert.equal(githubRepo("git@github.com:owner/repo.git"), "owner/repo");
  assert.equal(githubRepo("https://token@github.com/owner/repo"), null);
  const success = mock();
  assert.equal(publish(dir, { ...options, runner: success.runner }).published, true);
  assert.ok(success.calls.some((call) => call[0] === "git" && call.includes("push")));
  for (const change of [{ account: "outra" }, { visibility: "PUBLIC" }, { protected: true }, { dirty: true }]) {
    const blocked = mock(change);
    assert.throws(() => publish(dir, { ...options, runner: blocked.runner }));
    assert.ok(!blocked.calls.some((call) => call.includes("push") || call.includes("create")));
  }
  const noCostReview = mock();
  assert.throws(() => publish(dir, { ...options, costReview: undefined, runner: noCostReview.runner }), /revisão de custos/);
  assert.ok(!noCostReview.calls.some((call) => call.includes("push") || call.includes("create")));
  const preview = mock();
  assert.equal(publish(dir, { runner: preview.runner }).published, false);
  assert.ok(!preview.calls.some((call) => call[0] === "gh"));
});



test("passagem enriquecida é aceita pelo Nodiagramn local", { skip: !process.env.DODOCX_NODIAGRAMN_DIR }, (t) => {
  const dir = temporary(t), data = JSON.parse(fs.readFileSync(path.join(root, "examples", "lote.json"), "utf8"));
  const plan = createPlan(data, { handoff: true, formats: ["md"] });
  const passage = write(dir, "passagem.json", JSON.parse(plan.files.find((file) => file.kind === "handoff").content));
  const nodiagramn = path.join(process.env.DODOCX_NODIAGRAMN_DIR, "bin", "nodiagranm.js");
  const result = spawnSync(process.execPath, [nodiagramn, "handoff", "map", passage, "--diagram", "activity",
    "--case", "UC-01", "-o", path.join(dir, "atividade.json")], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const trace = JSON.parse(read(dir, "atividade.trace.json"));
  assert.equal(trace.revision, "r1");
});
test("lote e arquivos de suporte integram com o MyTools atual", { skip: !process.env.DODOCX_MYTOOLS_CURRENT_DIR }, (t) => {
  const dir = temporary(t), data = JSON.parse(fs.readFileSync(path.join(root, "examples", "lote.json"), "utf8"));
  data.documents = [{ template: "readme" }, { template: "arquitetura" }];
  const dataFile = write(dir, "entrada.json", data);
  write(dir, "docs/escopo.md", "# Escopo sintético\n");
  const flow = path.join(dir, "fluxo.json"), mycli = path.join(process.env.DODOCX_MYTOOLS_CURRENT_DIR, "fluxo-cli.cjs");
  const call = (script, args) => {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  };
  call(mycli, ["init", flow, "acervo", "Acervo local", "docs/escopo.md", "--mode", "sequence", "--entry", "docs",
    "--stages", "docs,diagrams", "--document", "Documentação do projeto", "--document", "Arquitetura"]);
  call(cli, ["generate", "--input", dataFile, "--out", path.join(dir, "docs", "gerados"), "--flow", flow]);
  call(mycli, ["record", flow, path.join(dir, "mytools-result-docs.json")]);
  call(mycli, ["check", flow]);
  const result = JSON.parse(read(dir, "mytools-result-docs.json"));
  assert.ok(result.outputs.some((item) => item.path.endsWith(".pdf")));
  assert.ok(result.outputs.every((item) => !item.path.endsWith(".gitkeep")));
});



test("incorpora saídas nativas locais de Nodiagramn, Draftus e Prototypa", {
  skip: !process.env.DODOCX_NODIAGRAMN_DIR || !process.env.DODOCX_DRAFTUS_DIR || !process.env.DODOCX_PROTOTYPA_DIR
}, (t) => {
  const dir = temporary(t), value = input();
  value.formats = ["md"];
  value.documents = ["readme", "arquitetura", "planejamento", "fluxos-de-interface"].map((template) => ({ template }));
  writeFiles(dir, createPlan(value, { handoff: true }).files);
  fs.mkdirSync(path.join(dir, "art"));
  const call = (script, args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  };
  call(path.join(process.env.DODOCX_NODIAGRAMN_DIR, "bin", "nodiagranm.js"),
    ["handoff", "map", "passagem.json", "--diagram", "activity", "--case", "UC-01",
      "-o", "art/atividade.json", "--result", "mytools-result-diagrams.json", "--root", dir]);
  call(path.join(process.env.DODOCX_DRAFTUS_DIR, "bin", "ghpo.js"),
    ["handoff-preview", "passagem.json", "--out", "art/plano.json", "--repo", "example/project",
      "--owner-type", "user", "--result", "mytools-result-planning.json", "--project-root", dir]);
  const prototype = JSON.parse(fs.readFileSync(path.join(process.env.DODOCX_PROTOTYPA_DIR, "examples", "modelo.json"), "utf8"));
  prototype.screens[0].trace = { flowIds: ["UI-01"], useCaseIds: ["UC-01"], requirementIds: ["RF-01"] };
  write(dir, "art/modelo.json", prototype);
  call(path.join(process.env.DODOCX_PROTOTYPA_DIR, "bin", "prototypa.cjs"),
    ["model", "--root", dir, "--input", "art/modelo.json", "--output", "art/prototipo.json", "--handoff", "passagem.json",
      "--preview", "art/previa.html", "--result", "mytools-result-prototype.json"]);
  const manifest = { version: 1, projectId: "acervo", targets: { diagrams: ["README.md", "arquitetura.md"],
    planning: ["README.md", "planejamento.md"], wireframes: ["README.md", "fluxos-de-interface.md"] },
    results: [
      { id: "DG-01", kind: "diagrams", title: "Atividade", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: "mytools-result-diagrams.json" },
      { id: "PL-01", kind: "planning", title: "Plano", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: "mytools-result-planning.json" },
      { id: "WF-01", kind: "wireframes", title: "Telas", revision: "r1", approval: "approved", sourceIds: ["SRC-02"], result: "mytools-result-prototype.json" }
    ] };
  const handoff = JSON.parse(read(dir, "passagem.json"));
  const result = synchronize(dir, manifest, { handoff, apply: true });
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.applied, true);
  const markdown = read(dir, "README.md").toString();
  assert.match(markdown, /DG-01/);
  assert.match(markdown, /PL-01/);
  assert.match(markdown, /WF-01/);
  assert.deepEqual(synchronize(dir, manifest, { handoff, apply: true }).changes, []);
});
test("revisão antiga e caminhos por junction são recusados", (t) => {
  const { dir, manifest } = fixture(t);
  synchronize(dir, manifest, { apply: true });
  manifest.results[0].revision = "r0";
  const result = synchronize(dir, manifest, { apply: true });
  assert.equal(result.applied, false);
  assert.ok(result.conflicts.some((item) => /revisão substituída/.test(item.message)));
  const outside = path.join(dir, "outside"), inside = path.join(dir, "inside");
  fs.mkdirSync(outside); fs.mkdirSync(inside);
  write(outside, "original.md", "# Original\n");
  const junction = path.join(inside, "link");
  fs.symlinkSync(outside, junction, process.platform === "win32" ? "junction" : "dir");
  try {
    assert.throws(() => initialize(inside, "link/original.md", ["diagrams"], { apply: true }), /arquivo local regular/);
    assert.throws(() => writeFiles(inside, [{ path: "link/novo.md", content: "Texto" }]), /Diretório de saída inválido/);
    assert.equal(read(outside, "original.md").toString(), "# Original\n");
  } finally {
    if (process.platform === "win32") fs.rmdirSync(junction); else fs.unlinkSync(junction);
  }
});


test("conversão independente preserva o Markdown e recusa substituição", (t) => {
  const dir = temporary(t);
  const source = write(dir, "docs/origem.md", "# Documento\n\n![Imagem](../art/imagem.png)\n");
  write(dir, "art/imagem.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64"));
  const output = path.join(dir, "docs", "origem.pdf");
  const result = ok(run(["convert", "--input", source, "--out", output, "--root", dir, "--json"]));
  assert.equal(result.format, "pdf");
  assert.ok(fs.readFileSync(output).includes(Buffer.from("/Subtype /Image")));
  assert.equal(read(dir, "docs/origem.md").toString(), "# Documento\n\n![Imagem](../art/imagem.png)\n");
  assert.notEqual(run(["convert", "--input", source, "--out", output, "--root", dir]).status, 0);
});


test("planos Draftus novos e legados preservam dependências e rejeitam grafos inválidos", (t) => {
  const { dir, manifest } = fixture(t);
  const planning = { ...manifest, results: [manifest.results[1]] };
  const issues = [{ key: "WI-01", title: "Consultar", dependsOn: [] }, { key: "WI-02", title: "Revisar", dependsOn: ["WI-01"] }];
  const plan = { version: 1, kind: "draftus-work-plan", project: { id: "acervo" }, revision: "r1", config: { issues } };
  write(dir, "art/plano.json", plan);
  const applied = synchronize(dir, planning, { apply: true });
  assert.equal(applied.applied, true);
  const details = readRegion(read(dir, "planejamento.md").toString(), "planning").entries[0].details;
  assert.deepEqual(details[1].references, ["WI-01"]);
  assert.equal(details[0].url, "https://github.com/example/project/issues/12");
  assert.deepEqual(synchronize(dir, planning, { apply: true }).changes, []);
  const invalid = [
    [{ ...plan, version: 2 }, /Formato de plano/],
    [{ ...plan, kind: "outro" }, /Formato de plano/],
    [{ ...plan, project: { id: "outro" } }, /Projeto do artefato/],
    [{ ...plan, config: {} }, /lista de itens/],
    [{ ...plan, config: { issues: [issues[0], issues[0]] } }, /IDs repetidos/],
    [{ ...plan, config: { issues: [{ ...issues[0], dependsOn: ["WI-404"] }] } }, /desconhecida/],
    [{ ...plan, config: { issues: [{ ...issues[0], dependsOn: ["WI-01"] }] } }, /Ciclo/],
    [{ ...plan, config: { issues: [{ ...issues[0], dependsOn: ["WI-02"] }, issues[1]] } }, /Ciclo/],
    [{ ...plan, config: { issues: [issues[0], { ...issues[1], dependsOn: ["WI-01", "WI-01"] }] } }, /repetidos/]
  ];
  for (const [value, expected] of invalid) {
    write(dir, "art/plano.json", value);
    assert.throws(() => synchronize(dir, planning, { apply: true }), expected);
  }
  write(dir, "art/plano.json", { version: 1, issues });
  planning.results[0] = { ...planning.results[0], revision: "r2", replaces: "r1" };
  assert.equal(synchronize(dir, planning, { apply: true }).applied, true);
  assert.deepEqual(synchronize(dir, planning).changes, []);
});

function diagramContextFixture(t) {
  const f = fixture(t);
  const { digest } = require("../src/regions.cjs");
  const markdown = "# Contexto\n\n## Decisões e alternativas\n\n- ADR-01 · aprovada · Consulta local.\n- ADR-02 · proposta · Cache a avaliar.\n\n## Pendências da passagem\n\n- Q-01 · Fonte pendente.\n\nLeitor → Consulta\n";
  write(f.dir, "art/contexto/arquitetura.md", markdown);
  write(f.dir, "art/traces/atividade.json", { revision: "r1", contextDocument: { path: "../contexto/arquitetura.md", sha256: digest(markdown) } });
  write(f.dir, "art/diagramas.json", { stage: "diagrams", outputs: [
    { kind: "diagram-source", path: "art/diagrama.json" }, { kind: "diagram-image", path: "art/diagrama.png" },
    { kind: "diagram-trace", path: "art/traces/atividade.json" }], validation: "Prévia local." });
  f.manifest.results = [f.manifest.results[0]];
  f.manifest.contextTargets = ["arquitetura.md"];
  return { ...f, markdown };
}
test("contexto do rastreio é incorporado apenas nos destinos escolhidos e mantém estados", (t) => {
  const { dir, manifest, markdown } = diagramContextFixture(t);
  const original = read(dir, "art/contexto/arquitetura.md");
  assert.equal(synchronize(dir, manifest, { apply: true }).applied, true);
  const architecture = read(dir, "arquitetura.md").toString(), readme = read(dir, "README.md").toString();
  assert.match(architecture, /> - ADR-01 · aprovada/);
  assert.match(architecture, /> - ADR-02 · proposta/);
  assert.match(architecture, /> - Q-01 · Fonte pendente/);
  assert.match(architecture, /\[Contexto documental\]\(art\/contexto\/arquitetura.md\)/);
  assert.match(readme, /\[Contexto documental\]/);
  assert.doesNotMatch(readme, /> - ADR-02/);
  assert.equal(readRegion(architecture, "diagrams").entries[0].contextDocument.markdown, markdown);
  assert.ok(read(dir, "art/contexto/arquitetura.md").equals(original));
  assert.match(convert(architecture, "html"), /<blockquote>/);
  assert.ok(read(dir, "arquitetura.pdf").includes(Buffer.from("2d3e", "ascii")));
  assert.deepEqual(synchronize(dir, manifest, { apply: true }).changes, []);
});
test("hash, caminhos, revisão e edição manual do contexto geram conflitos sem alterar originais", (t) => {
  const { dir, manifest, markdown } = diagramContextFixture(t);
  const { digest } = require("../src/regions.cjs");
  const original = read(dir, "arquitetura.md");
  const trace = { revision: "r1", contextDocument: { path: "../contexto/arquitetura.md", sha256: "0".repeat(64) } };
  write(dir, "art/traces/atividade.json", trace);
  assert.throws(() => synchronize(dir, manifest, { apply: true }), /Hash do contexto/);
  assert.ok(read(dir, "arquitetura.md").equals(original));
  trace.contextDocument.path = "../../../fora.md";
  write(dir, "art/traces/atividade.json", trace);
  assert.throws(() => synchronize(dir, manifest, { apply: true }), /relativo/);
  trace.contextDocument.path = "../contexto/arquitetura.md";
  trace.contextDocument.sha256 = digest(markdown);
  write(dir, "art/traces/atividade.json", trace);
  assert.equal(synchronize(dir, manifest, { apply: true }).applied, true);
  const manual = read(dir, "arquitetura.md").toString() + "\nDecisão manual aprovada.\n";
  write(dir, "arquitetura.md", manual);
  const changed = markdown.replace("Cache a avaliar.", "Outra proposta.");
  write(dir, "art/contexto/arquitetura.md", changed);
  trace.contextDocument.sha256 = digest(changed);
  write(dir, "art/traces/atividade.json", trace);
  const same = synchronize(dir, manifest, { apply: true, skipCompanions: true });
  assert.equal(same.applied, false);
  assert.ok(same.conflicts.some((c) => /sem nova revisão/.test(c.message)));
  assert.equal(read(dir, "arquitetura.md").toString(), manual);
  manifest.results[0].revision = "r2"; manifest.results[0].replaces = "r1";
  assert.equal(synchronize(dir, manifest, { apply: true, skipCompanions: true }).applied, true);
  assert.match(read(dir, "arquitetura.md").toString(), /Decisão manual aprovada/);
  assert.deepEqual(synchronize(dir, manifest, { apply: true }).changes, []);
  write(dir, "arquitetura.md", read(dir, "arquitetura.md").toString().replace("Outra proposta.", "Edição dentro da região."));
  const conflict = synchronize(dir, manifest, { apply: true, skipCompanions: true });
  assert.equal(conflict.applied, false);
  assert.ok(conflict.conflicts.some((c) => /alterado manualmente/.test(c.message)));
});
test("contexto reservado ou destino fora dos diagramas é recusado", (t) => {
  const { dir, manifest } = diagramContextFixture(t);
  const { digest } = require("../src/regions.cjs");
  manifest.contextTargets = ["planejamento.md"];
  assert.throws(() => synchronize(dir, manifest), /destino|Destino/);
  manifest.contextTargets = ["arquitetura.md"];
  const content = "<!-- dodocx:end diagrams -->";
  write(dir, "art/contexto/arquitetura.md", content);
  write(dir, "art/traces/atividade.json", { contextDocument: { path: "../contexto/arquitetura.md", sha256: digest(content) } });
  assert.throws(() => synchronize(dir, manifest), /marcadores reservados/);
});
test("Nodiagramn contextual e workArtifacts do Draftus integram localmente", {
  skip: !process.env.DODOCX_NODIAGRAMN_CONTEXT_DIR || !process.env.DODOCX_DRAFTUS_DIR
}, async (t) => {
  const dir = temporary(t), value = input();
  value.formats = ["md", "pdf"];
  value.documents = ["readme", "arquitetura", "planejamento"].map((template) => ({ template }));
  writeFiles(dir, createPlan(value, { handoff: true }).files);
  fs.mkdirSync(path.join(dir, "art"));
  const handoff = JSON.parse(read(dir, "passagem.json"));
  const context = { version: 1, project: handoff.project, revision: "r1",
    sources: [{ id: "SRC-99", reference: "decisoes-sinteticas.md", revision: "r1" }], annotations: [],
    decisions: [
      { id: "ADR-01", status: "approved", statement: "Consulta local.", rationale: "Uso local.", elementIds: [], sourceIds: ["SRC-99"] },
      { id: "ADR-02", status: "proposed", statement: "Cache a avaliar.", rationale: "Hipótese.", elementIds: [], sourceIds: ["SRC-99"] }
    ] };
  write(dir, "contexto.json", context);
  const call = (script, args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  };
  call(path.join(process.env.DODOCX_NODIAGRAMN_CONTEXT_DIR, "bin", "nodiagranm.js"),
    ["handoff", "map", "passagem.json", "--diagram", "activity", "--case", "UC-01", "--document-context", "contexto.json",
      "-o", "art/atividade.json", "--result", "mytools-result-diagrams.json", "--root", dir]);
  const { pathToFileURL } = require("node:url");
  const { workArtifacts } = await import(pathToFileURL(path.join(process.env.DODOCX_DRAFTUS_DIR, "src", "work-artifacts.js")).href);
  const output = workArtifacts(handoff, { target: { owner: "example", ownerType: "user", repositories: ["example/project"] }, reference: "passagem.json" },
    [{ id: "arquitetura", name: "Arquitetura", action: "review", missing: [] }]);
  write(dir, "art/plano-novo.json", output.workPlan);
  write(dir, "mytools-result-planning.json", { stage: "planning", outputs: [{ kind: "work-plan", path: "art/plano-novo.json" }], validation: "Prévia local." });
  call(path.join(process.env.DODOCX_DRAFTUS_DIR, "bin", "ghpo.js"),
    ["handoff-preview", "passagem.json", "--out", "art/plano-legado.json", "--repo", "example/project",
      "--owner-type", "user", "--result", "mytools-result-legacy.json", "--project-root", dir]);
  const manifest = { version: 1, projectId: "acervo",
    targets: { diagrams: ["README.md", "arquitetura.md"], planning: ["README.md", "planejamento.md"] },
    results: [
      { id: "DG-01", kind: "diagrams", title: "Atividade", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: "mytools-result-diagrams.json" },
      { id: "PL-01", kind: "planning", title: "Plano", revision: "r1", approval: "approved", sourceIds: ["SRC-01"], result: "mytools-result-planning.json" }
    ] };
  const options = { handoff, apply: true };
  const result = synchronize(dir, manifest, options);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.applied, true);
  const architecture = read(dir, "arquitetura.md").toString();
  assert.match(architecture, /> - ADR-01 · aprovada/);
  assert.match(architecture, /> - ADR-02 · proposta/);
  assert.ok(readRegion(read(dir, "planejamento.md").toString(), "planning").entries[0].details.some((d) => d.id === "documentation"));
  assert.deepEqual(synchronize(dir, manifest, options).changes, []);
  manifest.results[1] = { ...manifest.results[1], revision: "r2", replaces: "r1", result: "mytools-result-legacy.json" };
  assert.equal(synchronize(dir, manifest, options).applied, true);
  assert.deepEqual(synchronize(dir, manifest, options).changes, []);
});


test("registro anterior sem contexto recebe o Markdown verificado sem trocar a revisão", (t) => {
  const { dir, manifest } = diagramContextFixture(t);
  delete manifest.contextTargets;
  assert.equal(synchronize(dir, manifest, { apply: true, skipCompanions: true }).applied, true);
  const { replaceRegion } = require("../src/regions.cjs");
  for (const file of ["README.md", "arquitetura.md"]) {
    const markdown = read(dir, file).toString();
    const entries = readRegion(markdown, "diagrams").entries.map(({ contextDocument, ...entry }) => entry);
    write(dir, file, replaceRegion(markdown, "diagrams", entries, file));
  }
  const result = synchronize(dir, manifest, { apply: true, skipCompanions: true });
  assert.equal(result.applied, true);
  assert.match(read(dir, "arquitetura.md").toString(), /> - ADR-02 · proposta/);
  assert.doesNotMatch(read(dir, "README.md").toString(), /> - ADR-02/);
  assert.deepEqual(synchronize(dir, manifest, { apply: true }).changes, []);
});


test("geração e revisão não repetem títulos dos modelos", (t) => {
  const { TEMPLATES } = require("../src/templates.cjs");
  const { reviewMarkdown } = require("../src/review.cjs");
  const dir = temporary(t), value = input();
  value.formats = ["md"];
  value.documents = Object.keys(TEMPLATES).map((template) => ({ template }));
  writeFiles(dir, createPlan(value).files);
  for (const template of Object.values(TEMPLATES)) {
    const file = path.join(dir, template.path);
    const report = reviewMarkdown(file, dir);
    assert.deepEqual(report.findings.filter((item) => item.rule === "duplicate_heading"), [], template.path);
  }
  const architecture = read(dir, "arquitetura.md").toString();
  assert.match(architecture, /^# Arquitetura\n/);
  assert.doesNotMatch(architecture, /^## Arquitetura$/m);
  assert.match(architecture, /### ADR-01/);
  assert.match(architecture, /## Fontes/);
  ok(run(["review", "--input", path.join(dir, "arquitetura.md"), "--out", path.join(dir, "revisao.json"), "--json"]));
  const report = JSON.parse(read(dir, "revisao.json"));
  assert.ok(!report.findings.some((item) => item.rule === "duplicate_heading"));
});

test("seção posterior com título igual mantém seu conteúdo e título distinto", (t) => {
  const { reviewMarkdown } = require("../src/review.cjs");
  const dir = temporary(t), value = input();
  value.formats = ["md"];
  value.documents = [{ title: "Arquitetura", path: "custom.md", include: ["scope", "architecture"] }];
  writeFiles(dir, createPlan(value).files);
  const markdown = read(dir, "custom.md").toString();
  assert.match(markdown, /## Escopo/);
  assert.match(markdown, /## Detalhamento de arquitetura/);
  assert.match(markdown, /### ADR-01/);
  assert.ok(!reviewMarkdown(path.join(dir, "custom.md"), dir).findings.some((item) => item.rule === "duplicate_heading"));
  write(dir, "manual.md", "# Arquitetura\n\nTexto.\n\n## Arquitetura\n\nOutro texto.\n");
  assert.ok(reviewMarkdown(path.join(dir, "manual.md"), dir).findings.some((item) => item.rule === "duplicate_heading"));
});
