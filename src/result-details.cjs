"use strict";

const { fail, object, text, identifier, strings, noCycles } = require("./contract.cjs");
function issueUrl(value) {
  return typeof value === "string" && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/[1-9]\d*$/.test(value);
}
function planningEntries(plan) {
  if (plan.kind !== undefined) {
    if (plan.kind !== "draftus-work-plan" || plan.version !== 1) fail("Formato de plano Draftus não suportado.");
    object(plan.project, "Projeto do plano"); identifier(plan.project.id, "ID do projeto do plano");
    text(plan.revision, "Revisão do plano");
    return object(plan.config, "Configuração do plano").issues;
  }
  return plan.issues;
}
function resultDetails(kind, native) {
  if (kind === "diagrams") return [];
  const planning = kind === "planning";
  const entries = planning ? planningEntries(native.get("work-plan")) : native.get("prototype").screens;
  if (!Array.isArray(entries)) fail("Artefato sem lista de " + (planning ? "itens" : "telas") + ".");
  const links = native.get("work-result")?.issues ?? {};
  const details = entries.map((entry) => {
    object(entry, "Item do artefato");
    const id = identifier(planning ? entry.key : entry.id, "ID do item do artefato");
    const title = text(entry.title, "Título do item");
    const references = planning ? strings(entry.dependsOn ?? [], "Dependências") :
      [...new Set(["flowIds", "useCaseIds", "requirementIds"].flatMap((key) => strings(entry.trace?.[key] ?? [], key)))];
    references.forEach((ref) => identifier(ref, "Referência do item"));
    const url = planning && issueUrl(links[id]) ? links[id] : undefined;
    return { id, title, references, ...(url ? { url } : {}) };
  });
  if (new Set(details.map((entry) => entry.id)).size !== details.length) fail("IDs repetidos no artefato.");
  if (planning) {
    const ids = new Set(details.map((entry) => entry.id));
    for (const entry of details) for (const ref of entry.references) if (!ids.has(ref)) fail("Dependência de plano desconhecida, " + ref + ".");
    noCycles(details.map((entry) => ({ id: entry.id, dependsOn: entry.references })), "plano");
  }
  return details;
}
function validateDetails(details) {
  if (!Array.isArray(details)) fail("Detalhes gerenciados inválidos.");
  for (const detail of details) {
    object(detail, "Detalhe gerenciado"); identifier(detail.id, "ID"); text(detail.title, "Título");
    strings(detail.references, "Referências").forEach((ref) => identifier(ref, "Referência"));
    if (detail.url !== undefined && !issueUrl(detail.url)) fail("Link gerenciado inválido.");
  }
}
module.exports = { resultDetails, validateDetails };
