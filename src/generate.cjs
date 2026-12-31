"use strict";

const { fail, object, strings, formatList, normalizeInput, validateHandoff } = require("./contract.cjs");
const { convert, outputPath } = require("./formats.cjs");
const { regionBlock, link, NAMES } = require("./regions.cjs");
const { checkCanonical, renderCanonical } = require("./canonical.cjs");

const LABELS = {
  scope: "Escopo", sources: "Fontes", requirements: "Requisitos", useCases: "Casos de uso",
  architecture: "Arquitetura", workItems: "Itens de trabalho", uiFlows: "Fluxos de interface",
  openQuestions: "Dúvidas em aberto"
};
const KINDS = { requirement: "Requisito", rule: "Regra", architecture: "Arquitetura", decision: "Decisão", deployment: "Implantação" };
const FIELDS = {
  requirements: [["statement", "Descrição"], ["stimulus", "Estímulo"], ["response", "Resposta"], ["architectureImpact", "Impacto na arquitetura"], ["acceptance", "Aceite"], ["dependsOn", "Depende de"], ["sourceIds", "Fontes"]],
  useCases: [["name", "Nome"], ["actor", "Ator"], ["trigger", "Gatilho"], ["preconditions", "Pré-condições"], ["steps", "Passos"], ["alternatives", "Alternativas e exceções"], ["outcome", "Resultado"], ["requirementIds", "Requisitos"], ["sourceIds", "Fontes"]],
  architecture: [["statement", "Fato"], ["status", "Estado"], ["rationale", "Justificativa"], ["patterns", "Padrões"], ["components", "Componentes"], ["technologies", "Tecnologias"], ["constraints", "Restrições"], ["requirementIds", "Requisitos"], ["sourceIds", "Fontes"]],
  workItems: [["title", "Título"], ["description", "Descrição"], ["state", "Estado informado"], ["acceptance", "Aceite"], ["requirementIds", "Requisitos"], ["dependsOn", "Depende de"], ["milestoneId", "Marco"], ["sourceIds", "Fontes"]],
  uiFlows: [["name", "Nome"], ["useCaseIds", "Casos de uso"], ["steps", "Passos"], ["sourceIds", "Fontes"]],
  openQuestions: [["question", "Pergunta"], ["sourceIds", "Fontes"]]
};
function inline(value) { return value.replace(/[\r\n]+/g, " ").replace(/([\\\x60*_{}[\]<>#])/g, "\\$1"); }
function jsonText(value) { return JSON.stringify(value, null, 2) + "\n"; }
function sectionEntries(handoff, document, section) {
  let entries = handoff[section];
  if (section === "requirements" && document.category) entries = entries.filter((item) =>
    item.category === document.category || document.category === "RAS" && item.architecturallySignificant);
  if (section === "architecture" && document.architectureKind) entries = entries.filter((item) => item.kind === document.architectureKind);
  if (section === "architecture" && document.architectureKinds) entries = entries.filter((item) => !item.kind || document.architectureKinds.includes(item.kind));
  return entries;
}
function renderDocument(input, document) {
  const { handoff, scope, scopeSourceIds } = input;
  const lines = ["# " + inline(document.title), "", "Projeto " + inline(handoff.project.name) + " · " + inline(handoff.project.id),
    "", "Revisão " + inline(handoff.revision), ""];
  const usedSources = new Set();
  let hasSection = false;
  function heading(title) {
    const repeatsTitle = inline(title).trim().toLowerCase() === inline(document.title).trim().toLowerCase();
    if (!repeatsTitle) lines.push("## " + inline(title), "");
    else if (hasSection) lines.push("## " + inline("Detalhamento de " + title.toLowerCase()), "");
    hasSection = true;
  }
  function sources(ids) {
    for (const id of ids ?? []) usedSources.add(id);
    return ids?.length ? ids.join(", ") : "não informada";
  }
  const linked = new Set();
  function trace(entry, category) {
    const key = category + ":" + entry.id;
    if (linked.has(key)) return;
    linked.add(key);
    for (const id of entry.sourceIds ?? []) usedSources.add(id);
    const links = [["requirementIds", "requirements"], ["useCaseIds", "useCases"]];
    if (["requirements", "workItems"].includes(category)) links.push(["dependsOn", category]);
    for (const [field, target] of links) {
      for (const id of entry[field] ?? []) {
        const match = handoff[target].find((item) => item.id === id);
        if (match) trace(match, target);
      }
    }
  }
  for (const section of document.include) {
    if (section === "sources") continue;
    heading(LABELS[section]);
    if (section === "scope") {
      lines.push(scope, "", "Fontes " + sources(scopeSourceIds), "");
      continue;
    }
    const entries = sectionEntries(handoff, document, section);
    if (!entries.length) {
      lines.push("Nenhuma informação fornecida.", "");
      continue;
    }
    for (const entry of entries) {
      trace(entry, section);
      const caseName = section === "useCases" ? " · " + inline(entry.name) : "";
      lines.push("### " + inline(entry.id) + caseName, "");
      if (["requirements", "architecture"].includes(section) && entry.kind) lines.push("Tipo " + KINDS[entry.kind], "");
      if (section === "requirements" && entry.category) lines.push("Categoria " + entry.category, "");
      if (section === "requirements" && entry.architecturallySignificant) lines.push("Requisito arquiteturalmente significativo.", "");
      for (const [key, label] of FIELDS[section]) {
        const value = entry[key];
        if (value === undefined) continue;
        if (section === "useCases" && key === "name" && !/[\r\n]/.test(value)) continue;
        if (key === "sourceIds") {
          lines.push(label + " " + sources(value), "");
        } else if (Array.isArray(value)) {
          if (!value.length) {
            if (key === "acceptance") lines.push(label + " não informado.", "");
          } else {
            lines.push(label, "");
            value.forEach((item, index) => lines.push((key === "steps" ? (index + 1) + ". " : "- ") + item.replace(/\r?\n/g, "\n  ")));
            lines.push("");
          }
        } else {
          lines.push(label, "", value, "");
        }
      }
    }
  }
  if (document.include.includes("workItems") && handoff.milestones?.length) {
    heading("Marcos");
    for (const item of handoff.milestones) {
      lines.push("### " + inline(item.id) + " · " + inline(item.title), "");
      if (item.description !== undefined) lines.push(item.description, "");
      if (item.dueDate !== undefined) lines.push("Data prevista " + item.dueDate, "");
      if (item.sourceIds !== undefined) lines.push("Fontes " + sources(item.sourceIds), "");
    }
  }
  if (document.index) {
    const others = input.documents.filter((item) => item.id !== document.id);
    if (others.length) {
      heading("Documentos");
      for (const item of others) {
        const format = item.formats.includes("md") ? "md" : item.formats[0];
        lines.push("- [" + inline(item.title) + "](" + link(document.path, outputPath(item.path, format)) + ")");
      }
      lines.push("");
    }
  }
  for (const section of document.sections) {
    lines.push("## " + inline(section.title), "", section.text, "", "Fontes " + sources(section.sourceIds), "");
    hasSection = true;
  }
  if (document.include.includes("sources")) handoff.sources.forEach((source) => usedSources.add(source.id));
  if (usedSources.size) {
    heading("Fontes");
    for (const source of handoff.sources.filter((item) => usedSources.has(item.id))) {
      lines.push("- " + inline(source.id) + " · " + source.reference +
        (source.revision ? " · revisão " + inline(source.revision) : ""));
    }
    lines.push("");
  }
  for (const region of document.regions) {
    heading(NAMES[region]);
    lines.push(regionBlock(region, [], document.path), "");
  }
  return lines.join("\n").replace(/\n+$/, "") + "\n";
}

function checkRoute(flow, action) {
  object(flow, "Fluxo");
  if (flow.version !== 1) fail("Versão do fluxo não suportada.");
  object(flow.project, "Projeto do fluxo");
  const route = object(flow.route, "Rota");
  const order = ["docs", "diagrams", "planning", "prototype"];
  if (!["single", "sequence"].includes(route.mode) || route.entry !== "docs" ||
      route.action !== action || route.actions?.docs !== action) {
    fail("A operação exige uma rota iniciada em docs com a ação " + action + ".");
  }
  if (!Array.isArray(route.stages) || !route.stages.length || route.stages[0] !== "docs" ||
      (route.mode === "single" && route.stages.length !== 1)) fail("Etapas da rota inválidas.");
  let previous = -1;
  for (const stage of route.stages) {
    const index = order.indexOf(stage);
    if (index <= previous) fail("Selecione etapas conhecidas na ordem definida.");
    previous = index;
  }
  if (!Array.isArray(flow.stages) || flow.stages.length !== route.stages.length ||
      flow.stages.some((stage, index) => stage.id !== route.stages[index]) ||
      !["pending", "blocked"].includes(flow.stages[0]?.status)) {
    fail("A etapa docs deve estar pendente ou bloqueada na rota.");
  }
  return route.stages.length > 1;
}

function flowDecision(flow, input) {
  const needsHandoff = checkRoute(flow, "create");
  if (flow.project.id !== input.handoff.project.id) fail("O projeto do fluxo difere da entrada.");
  const requested = strings(flow.request?.documents, "Documentos do fluxo", 1);
  const titles = input.documents.map((document) => document.title);
  if (requested.length !== titles.length || requested.some((title) => !titles.includes(title))) {
    fail("Os títulos dos documentos diferem dos solicitados no fluxo.");
  }
  return needsHandoff;
}

function createPlan(rawInput, options = {}) {
  const prepared = rawInput.projectProfile !== undefined && rawInput.documents === undefined
    ? require("./profiles.cjs").prepareProfile(rawInput, options) : null;
  if (!prepared && (options.profile !== undefined || options.technologyCatalog !== undefined || options.iconRenderer !== undefined)) fail("As opções de perfil exigem projectProfile sem documents.");
  if (prepared && options.canonical) fail("O formato canônico fixo não aceita perfis documentais.");
  const input = normalizeInput(prepared ? prepared.input : rawInput);
  const override = options.formats === undefined ? null : formatList(options.formats);
  if (override) for (const document of input.documents) document.formats = override;
  const flowNeedsHandoff = options.flow !== undefined ? flowDecision(options.flow, input) : false;
  const needHandoff = Boolean(options.handoff) || flowNeedsHandoff;
  if (needHandoff) validateHandoff(input.handoff);
  if (options.canonical) checkCanonical(input);
  const files = [], cards = [], warnings = [...(prepared?.warnings ?? [])];
  const virtualAssets = new Map((prepared?.assets ?? []).map(f => [f.path, f.content]));
  const knownPaths = new Set([...input.documents.flatMap(d => d.formats.map(format => outputPath(d.path, format))), ...virtualAssets.keys(), ".mytools/perfil.json", ".mytools/passagem.json"]);
  for (const document of input.documents) {
    let markdown = options.preview && !prepared ? null : options.canonical ? renderCanonical(input, document.id) : renderDocument(input, document);
    if (prepared) markdown = require("./profile-links.cjs").resolveProfileLinks(markdown, document.path, knownPaths, warnings);
    const paths = document.formats.map((format) => outputPath(document.path, format));
    for (let index = 0; index < paths.length; index++) {
      const format = document.formats[index];
      files.push({ path: paths[index], kind: "documentation", content: options.preview ? undefined : convert(markdown, format, prepared ? { resolveAsset: url => {
        const name = require("node:path").posix.normalize(require("node:path").posix.join(require("node:path").posix.dirname(document.path), decodeURIComponent(url)));
        if (!virtualAssets.has(name)) fail("Imagem não disponível na geração, " + name + ".");
        return virtualAssets.get(name);
      } } : {}) });
    }
    const sourceIds = new Set(document.include.includes("scope") ? input.scopeSourceIds : []), visited = new Set();
    function collect(entry, category) {
      const key = category + ":" + entry.id;
      if (visited.has(key)) return;
      visited.add(key);
      if (category === "sources") sourceIds.add(entry.id);
      for (const id of entry.sourceIds ?? []) sourceIds.add(id);
      const links = [["requirementIds", "requirements"], ["useCaseIds", "useCases"]];
      if (["requirements", "workItems"].includes(category)) links.push(["dependsOn", category]);
      for (const [field, target] of links) for (const id of entry[field] ?? []) {
        const found = input.handoff[target].find((item) => item.id === id);
        if (found) collect(found, target);
      }
    }
    for (const section of document.include.filter((name) => name !== "scope")) {
      for (const entry of sectionEntries(input.handoff, document, section)) collect(entry, section);
    }
    if (document.include.includes("workItems")) for (const milestone of input.handoff.milestones ?? []) {
      for (const id of milestone.sourceIds ?? []) sourceIds.add(id);
    }
    for (const section of document.sections) for (const id of section.sourceIds) sourceIds.add(id);
    cards.push({ id: document.id, title: document.title, paths, sourceIds: [...sourceIds],
      openQuestionIds: document.include.includes("openQuestions") ? input.handoff.openQuestions.map((item) => item.id) : [], review: "pending" });
  }
  if (prepared) {
    files.push(...prepared.assets.map(f => ({ ...f, content: options.preview ? undefined : f.content })));
    files.push({ path: ".mytools/perfil.json", content: options.preview ? undefined : jsonText({ ...prepared.selection, warnings }), kind: "metadata" });
  }
  if (needHandoff) files.push({ path: prepared ? ".mytools/passagem.json" : "passagem.json", content: options.preview ? undefined : jsonText(input.handoff), kind: "handoff" });
  const reserve = input.reserveAssets ?? false;
  if (reserve) for (const directory of ["diagramas", "wireframes"]) {
    files.push({ path: directory + "/.gitkeep", content: options.preview ? undefined : "", kind: "support" });
  }
  const paths = new Set();
  for (const file of files) {
    const key = file.path.toLowerCase();
    if ([...paths].some((other) => other === key || other.startsWith(key + "/") || key.startsWith(other + "/"))) {
      fail("Caminhos de saída em conflito, " + file.path + ".");
    }
    paths.add(key);
  }
  for (const requirement of input.handoff.requirements) {
    if (!requirement.acceptance.length) warnings.push({ code: "acceptance_missing", id: requirement.id, message: "Critério de aceite não informado." });
    if (!requirement.category) warnings.push({ code: "requirement_category_missing", id: requirement.id, message: "Categoria RF, RNF, RAS ou RG não informada." });
  }
  for (const source of input.handoff.sources) {
    if (!source.revision) warnings.push({ code: "source_revision_missing", id: source.id, message: "Revisão da fonte não informada." });
  }
  for (const question of input.handoff.openQuestions) warnings.push({ code: "open_question", id: question.id, message: question.question });
  if (!input.scopeSourceIds.length) warnings.push({ code: "scope_source_missing", message: "Fonte do escopo não informada." });
  for (const document of input.documents) {
    for (const section of document.include) {
      const entries = section === "scope" ? [] : sectionEntries(input.handoff, document, section);
      if (section !== "scope" && !entries.length) warnings.push({ code: "section_data_missing", message: "Sem dados para " + section + " em " + document.title + "." });
    }
    for (const section of document.sections) if (!section.sourceIds.length) warnings.push({ code: "section_source_missing", message: "Fonte não informada para a seção " + section.title + "." });
  }
  return { files, warnings, cards, handoff: needHandoff, ...(prepared ? { profile: prepared.selection } : {}) };
}
module.exports = { createPlan, renderDocument, flowDecision, checkRoute, jsonText };
