"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { fixture } = require("./profile-fixture.cjs");
const { selectProfile } = require("../src/profiles.cjs");
const { createPlan } = require("../src/generate.cjs");
const { convert } = require("../src/formats.cjs");
const { loadCatalog, resolveTechnologies } = require("../src/technology-icons.cjs");

test("seis modelos são selecionados por tipo e produzem árvores diferentes", () => {
  const pairs = [["projeto-simples", "enxuta"], ["aplicacao", "produto"], ["sistema", "arquitetura"],
    ["servico", "servico"], ["biblioteca", "biblioteca-api"], ["mod-de-jogo", "extensao-jogo"]];
  const trees = new Set();
  for (const [type, expected] of pairs) {
    const input = fixture(type), plan = createPlan(input, { preview: true, handoff: true });
    assert.equal(plan.profile.selected, expected);
    assert(plan.files.some(f => f.path === ".mytools/perfil.json"));
    assert(plan.files.some(f => f.path === ".mytools/passagem.json"));
    trees.add(plan.files.filter(f => f.path.endsWith(".md")).map(f => f.path).join("|"));
    assert(!Object.hasOwn(input, "documents"));
  }
  assert.equal(trees.size, 6);
});
test("perfis geram README apenas em Markdown e mantêm formatos dos demais documentos", () => {
  for (const type of ["projeto-simples", "aplicacao", "sistema", "servico", "biblioteca", "mod-de-jogo"]) {
    const plan = createPlan(fixture(type), { preview: true, handoff: true });
    assert(plan.files.some(file => file.path === "README.md"), type);
    assert(!plan.files.some(file => file.path === "README.pdf"), type);
    assert(plan.files.some(file => file.path.endsWith(".pdf") && file.path !== "README.pdf"), type);
  }
});
test("seleção incompleta exige dados ou escolha explícita", () => {
  const input = fixture("desconhecido");
  assert.throws(() => selectProfile(input), /Tipo de projeto/);
  assert.equal(selectProfile(input, "enxuta").mode, "manual");
  input.projectProfile.type = "sistema";
  input.projectProfile.documentationNeeds = ["escopo"];
  assert.throws(() => selectProfile(input), /Faltam necessidades essenciais/);
  input.projectProfile.documentationNeeds = [];
  assert.throws(() => selectProfile(input, "produto"), /necessidades documentais/);
  input.projectProfile.documentationNeeds = ["inventada"];
  assert.throws(() => selectProfile(input), /desconhecidas/);
});
test("perfil enxuto reúne casos solicitados e omite conteúdo não solicitado", () => {
  const input = fixture("projeto-simples");
  const plan = createPlan(input);
  const spec = plan.files.find(f => f.path === "docs/especificacao.md").content;
  assert.match(spec, /UC-01/);
  input.projectProfile.documentationNeeds = ["escopo", "requisitos"];
  const reduced = createPlan(input).files.find(f => f.path === "docs/especificacao.md").content;
  assert.doesNotMatch(reduced, /UC-01/);
  assert(!createPlan(input, { preview: true }).files.some(f => f.path.includes("diagramas/")));
});
test("tecnologia não confirmada e diagrama ausente não viram decisões", () => {
  const input = fixture("sistema");
  input.projectProfile.documentationNeeds.push("diagramas");
  const plan = createPlan(input);
  assert(plan.warnings.some(w => w.code === "diagram_artifacts_missing"));
  const tech = plan.files.find(f => f.path === "docs/arquitetura/tecnologias.md").content;
  assert.match(tech, /não confirmada/); assert.match(tech, /alternativa em avaliação/);
  assert.doesNotMatch(tech, /aprovada/);
});
test("catálogo valida revisão e não usa associações como dependências", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-catalog-"));
  try {
    fs.mkdirSync(path.join(dir, "catalog"));
    const content = { version: 1, pathBase: "nodiagramn-root", technologies: [
      { id: "alpha", name: "Alpha", environment: null, category: "test", relatedIds: ["beta"], docsUrl: null, icon: null },
      { id: "beta", name: "Beta", environment: null, category: "test", relatedIds: [], docsUrl: null, icon: null }],
      attribution: {} };
    const revision = crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex");
    const file = path.join(dir, "catalog", "technology-references.json");
    fs.writeFileSync(file, JSON.stringify({ ...content, revision }));
    assert.equal(loadCatalog(file).catalog.revision, revision);
    const result = resolveTechnologies([{ name: "Alpha", status: "não confirmada" }], { catalog: file });
    assert.equal(result.entries.length, 1); assert.equal(result.entries[0].referenceId, "alpha");
    assert.equal(result.files.length, 0);
    fs.writeFileSync(file, JSON.stringify({ ...content, revision: "incorreta" }));
    assert.throws(() => loadCatalog(file), /Revisão/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test("ícone PNG pequeno é incorporado ao PDF e ao HTML", () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aH8AAAAASUVORK5CYII=", "base64");
  const md = '# Tecnologias\n\n- <img src="../ativos/alpha.png" width="24" alt="Ícone de Alpha"> **Alpha**\n';
  const pdf = convert(md, "pdf", { resolveAsset: url => { assert.equal(url, "../ativos/alpha.png"); return png; } });
  assert.match(pdf.toString("latin1"), /\/Subtype \/Image/);
  assert.match(convert(md, "html"), /<img src="\.\.\/ativos\/alpha.png" width="24"/);
  assert.doesNotMatch(convert(md, "txt"), /<img/);
});

test("referências locais ausentes ficam pendentes sem alterar a passagem", () => {
  const input = fixture("sistema");
  input.architecture[0].rationale = "Consulte [diagramas](diagramas/diagramas.md).";
  const plan = createPlan(input, { handoff: true });
  const architecture = plan.files.find(f => f.path === "docs/arquitetura/visao-geral.md").content;
  assert.doesNotMatch(architecture, /\[diagramas\]\(diagramas\/diagramas\.md\)/);
  assert.match(architecture, /referência pendente/);
  assert(plan.warnings.some(w => w.code === "document_link_unresolved"));
  const passage = JSON.parse(plan.files.find(f => f.path === ".mytools/passagem.json").content);
  assert.equal(passage.architecture[0].rationale, input.architecture[0].rationale);
  assert(createPlan(input, { preview: true }).warnings.some(w => w.code === "document_link_unresolved"));
});

test("extensão separa arquitetura e implantação por responsabilidade", () => {
  const input = fixture("mod-de-jogo");
  input.projectProfile.documentationNeeds.push("implantacao");
  input.architecture.push({ id: "DEP-01", kind: "deployment", status: "proposed",
    statement: "Ambiente de teste em avaliação.", requirementIds: ["RF-01"], sourceIds: ["SRC-01"] });
  const plan = createPlan(input, { preview: true });
  const paths = plan.files.map(f => f.path);
  assert(paths.includes("docs/arquitetura/arquitetura-da-extensao.md"));
  assert(paths.includes("docs/operacao/implantacao-da-extensao.md"));
  assert(!paths.some(p => p.startsWith("docs/integracao/")));
});

test("implantação tem documento próprio sem repetir o fato na arquitetura", () => {
  const input = fixture("mod-de-jogo");
  input.projectProfile.documentationNeeds.push("implantacao");
  input.architecture.push({ id: "DEP-01", kind: "deployment", status: "proposed",
    statement: "Ambiente de teste em avaliação.", requirementIds: ["RF-01"], sourceIds: ["SRC-01"] });
  const plan = createPlan(input);
  const architecture = plan.files.find(f => f.path === "docs/arquitetura/arquitetura-da-extensao.md").content;
  const deployment = plan.files.find(f => f.path === "docs/operacao/implantacao-da-extensao.md").content;
  assert.doesNotMatch(architecture, /DEP-01/);
  assert.match(deployment, /DEP-01/);
  assert.doesNotMatch(deployment, /AR-01/);
});
