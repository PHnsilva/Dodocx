"use strict";

const { TEMPLATES } = require("./templates.cjs");

const CATEGORIES = ["sources", "requirements", "useCases", "architecture", "workItems", "uiFlows", "openQuestions"];
const INCLUDE = ["scope", ...CATEGORIES];
const OUTPUT_FORMATS = ["md", "pdf", "docx", "html", "txt"];
const REGIONS = ["diagrams", "planning", "wireframes"];
const REQUIREMENT_CATEGORIES = ["RF", "RNF", "RAS", "RG"];
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function fail(message) { throw new Error(message); }
function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(label + " deve ser um objeto.");
  return value;
}
function text(value, label) {
  if (typeof value !== "string" || !value.trim()) fail(label + " deve conter texto.");
  return value;
}
function identifier(value, label) {
  if (typeof value !== "string" || !ID.test(value)) fail(label + " deve ser um ID de até 64 caracteres com letras, números, ponto, hífen ou sublinhado.");
  return value;
}
function array(value, label, min = 0) {
  if (!Array.isArray(value) || value.length < min) fail(label + " deve ser uma lista" + (min ? " com pelo menos " + min + " item(ns)." : "."));
  return value;
}
function strings(value, label, min = 0) {
  const items = array(value, label, min).map((item) => text(item, label));
  if (new Set(items).size !== items.length) fail(label + " contém valores repetidos.");
  return items;
}
function formatList(value) {
  const list = strings(value === undefined ? ["md", "pdf"] : value, "Formatos", 1);
  if (list.some((format) => !OUTPUT_FORMATS.includes(format))) fail("Formato desconhecido. Use " + OUTPUT_FORMATS.join(", ") + ".");
  return list;
}
function relativePath(value, label = "Caminho") {
  const normalized = text(value, label).replace(/\\/g, "/");
  if (/[\u0000-\u001f:*?"<>|]/.test(normalized) || normalized.startsWith("/") ||
      normalized.split("/").some((part) => !part || part.toLowerCase() === ".git" || /[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$)(?:\.|$)/i.test(part))) {
    fail(label + " deve ser relativo, sem segmentos . ou ..");
  }
  return normalized;
}
function noCycles(entries, label) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visiting.has(id)) fail("Ciclo de dependências em " + label + ".");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of byId.get(id).dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);
}

function validateHandoff(handoff, project, allowEmpty = false) {
  object(handoff, "Passagem");
  if (handoff.version !== 1) fail("Versão da passagem não suportada.");
  object(handoff.project, "Projeto");
  identifier(handoff.project.id, "ID do projeto");
  text(handoff.project.name, "Nome do projeto");
  if (project && handoff.project.id !== project.id) fail("O projeto da passagem não corresponde ao fluxo.");
  text(handoff.revision, "Revisão");
  const ids = {};
  const all = new Set();
  for (const category of CATEGORIES) {
    const min = !allowEmpty && ["sources", "requirements"].includes(category) ? 1 : 0;
    ids[category] = new Set();
    for (const entry of array(handoff[category], category, min)) {
      object(entry, category);
      const id = identifier(entry.id, "ID de " + category);
      if (all.has(id)) fail("ID repetido na passagem, " + id + ".");
      all.add(id);
      ids[category].add(id);
    }
  }
  if (handoff.milestones !== undefined) {
    ids.milestones = new Set();
    for (const item of array(handoff.milestones, "milestones")) {
      object(item, "Marco");
      const id = identifier(item.id, "ID do marco");
      if (all.has(id)) fail("ID repetido na passagem, " + id + ".");
      all.add(id); ids.milestones.add(id);
    }
  }
  function refs(value, label, category, min = 0) {
    for (const id of strings(value, label, min)) {
      identifier(id, label);
      if (!ids[category].has(id)) fail(label + " aponta para ID inexistente, " + id + ".");
    }
  }
  if (handoff.scope !== undefined) text(handoff.scope, "Escopo");
  if (handoff.scopeSourceIds !== undefined) refs(handoff.scopeSourceIds, "Fontes do escopo", "sources");
  for (const item of handoff.sources) {
    text(item.reference, "Referência da fonte");
    if (item.revision !== undefined) text(item.revision, "Revisão da fonte");
  }
  for (const item of handoff.requirements) {
    if (item.kind !== undefined && !["requirement", "rule"].includes(item.kind)) fail("Tipo de requisito inválido.");
    if (item.category !== undefined && !REQUIREMENT_CATEGORIES.includes(item.category)) fail("Categoria de requisito inválida.");
    if (item.architecturallySignificant !== undefined && typeof item.architecturallySignificant !== "boolean") fail("architecturallySignificant deve ser booleano.");
    for (const field of ["stimulus", "response", "architectureImpact"]) if (item[field] !== undefined) text(item[field], field);
    text(item.statement, "Requisito");
    strings(item.acceptance, "Critérios de aceite");
    refs(item.sourceIds, "Fontes do requisito", "sources", 1);
    refs(item.dependsOn, "Dependências do requisito", "requirements");
  }
  for (const item of handoff.useCases) {
    text(item.name, "Nome do caso de uso");
    for (const field of ["actor", "trigger", "outcome"]) if (item[field] !== undefined) text(item[field], field);
    for (const field of ["preconditions", "alternatives"]) if (item[field] !== undefined) strings(item[field], field);
    strings(item.steps, "Passos do caso de uso", 1);
    refs(item.requirementIds, "Requisitos do caso de uso", "requirements", 1);
    if (item.sourceIds !== undefined) refs(item.sourceIds, "Fontes do caso de uso", "sources");
  }
  for (const item of handoff.architecture) {
    if (item.kind !== undefined && !["architecture", "decision", "deployment"].includes(item.kind)) fail("Tipo de fato de arquitetura inválido.");
    text(item.statement, "Fato de arquitetura");
    if (item.rationale !== undefined) text(item.rationale, "Justificativa");
    if (item.status !== undefined && !["proposed", "approved", "superseded"].includes(item.status)) fail("Estado de decisão inválido.");
    for (const field of ["patterns", "components", "technologies", "constraints"]) {
      if (item[field] !== undefined) strings(item[field], field);
    }
    refs(item.requirementIds, "Requisitos da arquitetura", "requirements");
    refs(item.sourceIds, "Fontes da arquitetura", "sources", 1);
  }
  for (const item of handoff.milestones ?? []) {
    text(item.title, "Título do marco");
    if (item.description !== undefined) text(item.description, "Descrição do marco");
    if (item.dueDate !== undefined) {
      const value = item.dueDate;
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
          new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value) fail("Data do marco inválida. Use YYYY-MM-DD.");
    }
    if (item.sourceIds !== undefined) refs(item.sourceIds, "Fontes do marco", "sources");
  }
  for (const item of handoff.workItems) {
    text(item.title, "Título do item");
    for (const field of ["state", "description"]) if (item[field] !== undefined) text(item[field], field);
    if (item.acceptance !== undefined) strings(item.acceptance, "Aceite do item");
    refs(item.requirementIds, "Requisitos do item", "requirements", 1);
    refs(item.dependsOn, "Dependências do item", "workItems");
    if (item.sourceIds !== undefined) refs(item.sourceIds, "Fontes do item", "sources");
    if (item.milestoneId !== undefined) {
      identifier(item.milestoneId, "Marco do item");
      if (!ids.milestones?.has(item.milestoneId)) fail("Marco do item inexistente, " + item.milestoneId + ".");
    }
  }
  for (const item of handoff.uiFlows) {
    text(item.name, "Nome da jornada");
    refs(item.useCaseIds, "Casos de uso da jornada", "useCases", 1);
    strings(item.steps, "Passos da jornada", 1);
    if (item.sourceIds !== undefined) refs(item.sourceIds, "Fontes da jornada", "sources");
  }
  for (const item of handoff.openQuestions) {
    text(item.question, "Pergunta pendente");
    refs(item.sourceIds, "Fontes da pergunta", "sources");
  }
  noCycles(handoff.requirements, "requirements");
  noCycles(handoff.workItems, "workItems");
  return handoff;
}

function normalizeInput(input) {
  object(input, "Entrada");
  const data = { version: input.version, project: structuredClone(input.project), revision: input.revision };
  data.scope = text(input.scope, "Escopo");
  data.scopeSourceIds = structuredClone(input.scopeSourceIds === undefined ? [] : input.scopeSourceIds);
  for (const category of CATEGORIES) data[category] = structuredClone(input[category] === undefined ? [] : input[category]);
  if (input.milestones !== undefined) data.milestones = structuredClone(input.milestones);
  validateHandoff(data, null, true);
  const sourceIds = new Set(data.sources.map((item) => item.id));
  function checkSources(value, label) {
    for (const id of strings(value, label)) {
      if (!sourceIds.has(id)) fail(label + " aponta para fonte inexistente, " + id + ".");
    }
    return value;
  }
  const scope = text(input.scope, "Escopo");
  const scopeSourceIds = checkSources(input.scopeSourceIds === undefined ? [] : input.scopeSourceIds, "Fontes do escopo");
  const seenPaths = new Set();
  const seenTitles = new Set();
  const seenIds = new Set();
  const defaultFormats = formatList(input.formats);
  if (input.reserveAssets !== undefined && typeof input.reserveAssets !== "boolean") fail("reserveAssets deve ser booleano.");
  const documents = array(input.documents, "Documentos", 1).map((document) => {
    object(document, "Documento");
    if (document.template !== undefined && (typeof document.template !== "string" || !Object.hasOwn(TEMPLATES, document.template))) {
      fail("Modelo desconhecido, " + document.template + ".");
    }
    const template = document.template === undefined ? {} : TEMPLATES[document.template];
    const title = text(document.title === undefined ? template.title : document.title, "Título do documento");
    const path = relativePath(document.path === undefined ? template.path : document.path, "Caminho do documento");
    const id = identifier(document.id ?? document.template ?? ("DOC-" + require("node:crypto").createHash("sha256").update(path.toLowerCase()).digest("hex").slice(0, 12)), "ID do documento");
    if (seenIds.has(id)) fail("ID de documento repetido, " + id + ".");
    seenIds.add(id);
    if (!/\.md$/i.test(path)) fail("A geração atual aceita somente arquivos .md.");
    if (seenPaths.has(path.toLowerCase()) || seenTitles.has(title)) fail("Documento repetido, " + title + ".");
    seenPaths.add(path.toLowerCase());
    seenTitles.add(title);
    const include = strings(document.include === undefined ? (template.include ?? []) : document.include, "Seções do documento");
    for (const name of include) if (!INCLUDE.includes(name)) fail("Seção desconhecida, " + name + ".");
    const sections = array(document.sections === undefined ? [] : document.sections, "Seções adicionais").map((section) => {
      object(section, "Seção adicional");
      return {
        title: text(section.title, "Título da seção"),
        text: text(section.text, "Texto da seção"),
        sourceIds: checkSources(section.sourceIds === undefined ? [] : section.sourceIds, "Fontes da seção")
      };
    });
    const formats = document.formats === undefined ? defaultFormats : formatList(document.formats);
    const architectureKinds = document.architectureKinds;
    if (architectureKinds !== undefined && (!Array.isArray(architectureKinds) || !architectureKinds.length ||
      architectureKinds.some(k => !["architecture", "decision", "deployment"].includes(k)))) fail("Tipos de arquitetura inválidos.");
    const regions = strings(document.regions === undefined ? (template.regions ?? []) : document.regions, "Regiões gerenciadas");
    if (regions.some((region) => !REGIONS.includes(region))) fail("Região gerenciada desconhecida.");
    if (!include.length && !sections.length && !regions.length) fail("O documento deve selecionar seções, regiões ou conteúdo adicional.");
    return { id, title, path, include, sections, formats, regions, index: Boolean(template.index), category: template.category, architectureKind: template.architectureKind, architectureKinds };
  });
  return { handoff: data, scope, scopeSourceIds, documents, reserveAssets: input.reserveAssets };
}

module.exports = { noCycles, CATEGORIES, INCLUDE, OUTPUT_FORMATS, REGIONS, REQUIREMENT_CATEGORIES, formatList, fail, object, text, identifier, array, strings, relativePath, validateHandoff, normalizeInput };
