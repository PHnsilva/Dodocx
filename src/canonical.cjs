"use strict";

const fs = require("node:fs");
const { fail, object, text, identifier, strings, validateHandoff } = require("./contract.cjs");
const { TEMPLATES } = require("./templates.cjs");
const { regionBlock, readRegion, replaceRegion } = require("./regions.cjs");
const { rootDirectory, safeFile } = require("./safe-update.cjs");

const SCHEMA = {
  sources: [["reference", "Referência"], ["revision", "Revisão"]],
  requirements: [["kind", "Tipo"], ["category", "Categoria"], ["architecturallySignificant", "Significativo para arquitetura", "bool"],
    ["statement", "Descrição"], ["stimulus", "Estímulo"], ["response", "Resposta"], ["architectureImpact", "Impacto na arquitetura"],
    ["acceptance", "Aceite", "list"], ["dependsOn", "Depende de", "list"], ["sourceIds", "Fontes", "list"]],
  useCases: [["name", "Nome"], ["actor", "Ator"], ["trigger", "Gatilho"], ["preconditions", "Pré-condições", "list"],
    ["steps", "Passos", "ordered"], ["alternatives", "Alternativas e exceções", "list"], ["outcome", "Resultado"],
    ["requirementIds", "Requisitos", "list"], ["sourceIds", "Fontes", "list"]],
  architecture: [["kind", "Tipo"], ["statement", "Fato"], ["status", "Estado"], ["rationale", "Justificativa"],
    ["patterns", "Padrões", "list"], ["components", "Componentes", "list"], ["technologies", "Tecnologias", "list"],
    ["constraints", "Restrições", "list"], ["requirementIds", "Requisitos", "list"], ["sourceIds", "Fontes", "list"]],
  milestones: [["title", "Título"], ["description", "Descrição"], ["dueDate", "Data prevista"], ["sourceIds", "Fontes", "list"]],
  workItems: [["title", "Título"], ["description", "Descrição"], ["state", "Estado informado"], ["acceptance", "Aceite", "list"],
    ["requirementIds", "Requisitos", "list"], ["dependsOn", "Depende de", "list"], ["milestoneId", "Marco"], ["sourceIds", "Fontes", "list"]],
  uiFlows: [["name", "Nome"], ["useCaseIds", "Casos de uso", "list"], ["steps", "Passos", "ordered"], ["sourceIds", "Fontes", "list"]],
  openQuestions: [["question", "Pergunta"], ["sourceIds", "Fontes", "list"]]
};
const LAYOUT = {
  escopo: [["Descrição do escopo", "scope"], ["Fontes", "sources"], ["Dúvidas em aberto", "openQuestions"]],
  especificacao: [["Requisitos", "requirements"]],
  "casos-de-uso": [["Casos registrados", "useCases"]],
  arquitetura: [["Fatos de arquitetura", "architecture"]],
  planejamento: [["Itens de trabalho", "workItems"]],
  "fluxos-de-interface": [["Jornadas de interface", "uiFlows"]]
};
const EMPTY = "Nenhum item informado.";
function line(value) {
  text(value, "Campo Markdown");
  if (value !== value.trim() || /[\u0000-\u001f\u007f\u2028\u2029]/u.test(value) || /<!--|^#{1,6}\s|^\*\*.*\*\*$/u.test(value)) {
    fail("O formato canônico exige texto de uma linha, sem marcadores de seção ou espaços nas extremidades.");
  }
  return value;
}
function inline(value) { return value.replace(/([\\\x60*_{}[\]<>#])/g, "\\$1"); }
function uninline(value) { return value.replace(/\\([\\\x60*_{}[\]<>#])/g, "$1"); }
function field(label, value, type) {
  let rendered;
  if (type === "bool") rendered = value ? "Sim" : "Não";
  else if (type === "list" || type === "ordered") {
    rendered = value.length ? value.map((v, i) => (type === "ordered" ? (i + 1) + ". " : "- ") + line(v)).join("\n") : EMPTY;
  } else rendered = line(value);
  return ["**" + label + "**", rendered];
}
function checkKeys(value, allowed, label) {
  object(value, label);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail("Campo não representado no formato canônico, " + label + "." + key + ".");
}
function checkCanonical(input) {
  const { handoff, documents } = input;
  validateHandoff(handoff);
  checkKeys(handoff.project, ["id", "name"], "project");
  line(handoff.project.name); line(handoff.revision); line(input.scope);
  for (const id of strings(input.scopeSourceIds, "Fontes do escopo")) if (!handoff.sources.some((s) => s.id === id)) fail("Fonte do escopo desconhecida.");
  if (documents.length !== Object.keys(LAYOUT).length) fail("O formato canônico exige os seis modelos documentados.");
  for (const [id] of Object.entries(LAYOUT)) {
    const doc = documents.find((d) => d.id === id), template = TEMPLATES[id];
    if (!doc || doc.title !== template.title || doc.path !== template.path || !doc.formats.includes("md") ||
        doc.sections.length || JSON.stringify(doc.include) !== JSON.stringify(template.include) ||
        JSON.stringify(doc.regions) !== JSON.stringify(template.regions ?? [])) fail("Use o modelo canônico padrão " + id + " com Markdown.");
  }
  for (const [category, fields] of Object.entries(SCHEMA)) for (const item of handoff[category] ?? []) {
    checkKeys(item, ["id", ...fields.map(([key]) => key)], category);
    for (const [key, , type] of fields) if (item[key] !== undefined) field(key, item[key], type);
  }
}
function renderCanonical(input, id) {
  const { handoff, scope, scopeSourceIds } = input;
  const blocks = ["# " + TEMPLATES[id].title,
    ...field("Projeto", handoff.project.name), ...field("ID do projeto", handoff.project.id), ...field("Revisão", handoff.revision)];
  const layout = [...LAYOUT[id], ...(id === "planejamento" && handoff.milestones !== undefined ? [["Marcos", "milestones"]] : [])];
  for (const [title, category] of layout) {
    blocks.push("## " + title);
    if (category === "scope") {
      blocks.push(...field("Descrição", scope), ...field("Fontes do escopo", scopeSourceIds, "list"));
      continue;
    }
    const items = handoff[category];
    if (!items.length) blocks.push(EMPTY);
    for (const item of items) {
      blocks.push("### " + item.id + (category === "useCases" ? " · " + inline(item.name) : ""));
      for (const [key, label, type] of SCHEMA[category]) {
        if (item[key] === undefined || category === "useCases" && key === "name") continue;
        blocks.push(...field(label, item[key], type));
      }
    }
  }
  for (const region of TEMPLATES[id].regions ?? []) {
    const names = { diagrams: "Diagramas", planning: "Detalhamento de planejamento", wireframes: "Wireframes" };
    blocks.push("## " + names[region], regionBlock(region, [], TEMPLATES[id].path));
  }
  return blocks.join("\n\n") + "\n";
}
function parseCanonical(markdown, id) {
  const template = TEMPLATES[id];
  let normalized = markdown.replace(/\r\n/g, "\n");
  for (const region of template.regions ?? []) {
    readRegion(normalized, region);
    normalized = replaceRegion(normalized, region, [], template.path);
  }
  const blocks = normalized.replace(/\n+$/, "").split("\n\n");
  let at = 0;
  function expect(value) { if (blocks[at++] !== value) fail("Markdown canônico inválido em " + template.path + ", bloco " + at + "."); }
  function readField(label, type) {
    expect("**" + label + "**");
    const value = blocks[at++];
    if (value === undefined) fail("Campo ausente, " + label + ".");
    if (type === "bool") {
      if (!["Sim", "Não"].includes(value)) fail("Booleano inválido, " + label + ".");
      return value === "Sim";
    }
    if (type === "list" || type === "ordered") {
      if (value === EMPTY) return [];
      return value.split("\n").map((v, index) => {
        const prefix = type === "ordered" ? (index + 1) + ". " : "- ";
        if (!v.startsWith(prefix)) fail("Lista inválida, " + label + ".");
        return line(v.slice(prefix.length));
      });
    }
    return line(value);
  }
  expect("# " + template.title);
  const project = { name: readField("Projeto"), id: identifier(readField("ID do projeto"), "Projeto") };
  const revision = readField("Revisão"), data = {};
  const layout = [...LAYOUT[id], ...(id === "planejamento" && blocks.includes("## Marcos") ? [["Marcos", "milestones"]] : [])];
  for (const [title, category] of layout) {
    expect("## " + title);
    if (category === "scope") {
      data.scope = readField("Descrição"); data.scopeSourceIds = readField("Fontes do escopo", "list"); continue;
    }
    const items = [];
    if (blocks[at] === EMPTY) at++;
    else while (/^### /.test(blocks[at] ?? "")) {
      const heading = blocks[at++].slice(4);
      const match = category === "useCases" ? /^([A-Za-z0-9][A-Za-z0-9._-]{0,63}) · (.+)$/.exec(heading) : null;
      if (category === "useCases" && !match) fail("Título de caso de uso ambíguo.");
      const item = { id: identifier(match ? match[1] : heading, "ID") };
      if (match) item.name = uninline(match[2]);
      const fields = new Map(SCHEMA[category].map(([key, label, type]) => [label, { key, type }]));
      while (/^\*\*.+\*\*$/.test(blocks[at] ?? "")) {
        const label = blocks[at].slice(2, -2), fieldSpec = fields.get(label);
        if (!fieldSpec || Object.hasOwn(item, fieldSpec.key)) fail("Campo desconhecido ou repetido, " + label + ".");
        item[fieldSpec.key] = readField(label, fieldSpec.type);
      }
      items.push(item);
    }
    if (!items.length && blocks[at - 1] !== EMPTY) fail("Seção sem itens ou indicação de ausência, " + title + ".");
    data[category] = items;
  }
  return { project, revision, data, normalized };
}
function rebuildPassage(rootPath) {
  const root = rootDirectory(rootPath), parsed = {}, originals = {};
  for (const id of Object.keys(LAYOUT)) {
    const file = TEMPLATES[id].path;
    const bytes = fs.readFileSync(safeFile(root, file));
    const markdown = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    parsed[id] = parseCanonical(markdown, id); originals[id] = markdown.replace(/\r\n/g, "\n");
  }
  const { project, revision } = parsed.escopo;
  const data = Object.assign({}, ...Object.values(parsed).map((p) => p.data));
  for (const p of Object.values(parsed)) if (JSON.stringify(p.project) !== JSON.stringify(project) || p.revision !== revision) {
    fail("Projeto ou revisão divergente entre documentos.");
  }
  const { scope, scopeSourceIds, ...categories } = data;
  const handoff = { version: 1, project, revision, scope, scopeSourceIds, ...categories };
  const input = { handoff, scope, scopeSourceIds, documents: Object.keys(LAYOUT).map((id) => ({
    id, ...TEMPLATES[id], formats: ["md"], sections: [], regions: TEMPLATES[id].regions ?? []
  })) };
  checkCanonical(input);
  for (const id of Object.keys(LAYOUT)) {
    const expected = renderCanonical(input, id);
    if (parsed[id].normalized !== expected || !originals[id].endsWith("\n")) fail("Conteúdo ambíguo ou fora do padrão em " + TEMPLATES[id].path + ".");
  }
  return handoff;
}
module.exports = { checkCanonical, renderCanonical, rebuildPassage, LAYOUT };
