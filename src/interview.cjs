"use strict";

const { TEMPLATES } = require("./templates.cjs");
const { createPlan, jsonText } = require("./generate.cjs");
const { identifier, text } = require("./contract.cjs");

function csv(value) { return value.split(",").map((item) => item.trim()).filter(Boolean); }
function parts(value) { return value.split("|").map((item) => item.trim()).filter(Boolean); }
async function collectInterview(ask) {
  async function required(question) {
    const value = (await ask(question)).trim();
    return text(value, question);
  }
  async function entries(label, collect) {
    const result = [];
    for (;;) {
      const id = (await ask(label + " ID (vazio encerra)")).trim();
      if (!id) return result;
      identifier(id, label + " ID");
      result.push(await collect(id));
    }
  }
  const project = {
    id: identifier(await required("ID do projeto"), "ID do projeto"),
    name: await required("Nome do projeto")
  };
  const revision = await required("Revisão");
  const scope = await required("Escopo");
  const sourceId = identifier(await required("ID da fonte da entrevista"), "ID da fonte");
  const reference = await required("Referência da fonte da entrevista");
  const sourceRevision = (await ask("Revisão da fonte (opcional)")).trim();
  const sources = [{ id: sourceId, reference, ...(sourceRevision ? { revision: sourceRevision } : {}) }];
  sources.push(...await entries("Fonte adicional", async (id) => {
    const reference = await required("Referência da fonte");
    const revision = (await ask("Revisão da fonte (opcional)")).trim();
    return { id, reference, ...(revision ? { revision } : {}) };
  }));
  const refs = async () => {
    const value = (await ask("IDs das fontes separados por vírgula (vazio usa a fonte da entrevista)")).trim();
    return value ? csv(value) : [sourceId];
  };
  const requirements = await entries("Requisito", async (id) => {
    const category = await required("Categoria RF, RNF, RAS ou RG");
    const statement = await required("Descrição");
    const acceptance = parts(await ask("Critérios de aceite separados por | (opcional)"));
    const dependsOn = csv(await ask("IDs de dependências separados por vírgula (opcional)"));
    const significant = (await ask("Significativo para arquitetura? s/n (opcional)")).trim().toLowerCase();
    if (significant && !["s", "n"].includes(significant)) throw Error("Responda s ou n.");
    const details = {};
    if (significant === "s" || category === "RAS") {
      if (significant === "s") details.architecturallySignificant = true;
      for (const [key, label] of [["stimulus", "Estímulo"], ["response", "Resposta observável"], ["architectureImpact", "Impacto na arquitetura"]]) {
        const value = (await ask(label + " (opcional)")).trim(); if (value) details[key] = value;
      }
    }
    return { id, category, statement, acceptance, dependsOn, ...details, sourceIds: await refs(), ...(category === "RG" ? { kind: "rule" } : {}) };
  });
  const useCases = await entries("Caso de uso", async (id) => {
    const name = await required("Nome do caso"), details = {};
    for (const [key, label] of [["actor", "Ator"], ["trigger", "Gatilho"], ["outcome", "Resultado"]]) {
      const value = (await ask(label + " (opcional)")).trim(); if (value) details[key] = value;
    }
    details.preconditions = parts(await ask("Pré-condições separadas por | (opcional)"));
    details.alternatives = parts(await ask("Alternativas e exceções separadas por | (opcional)"));
    return { id, name, ...details, steps: parts(await required("Passos separados por |")),
      requirementIds: csv(await required("IDs dos requisitos")), sourceIds: await refs() };
  });
  const architecture = await entries("Arquitetura", async (id) => {
    const kind = await required("Tipo architecture, decision ou deployment");
    const statement = await required("Fato ou decisão");
    const rationale = (await ask("Justificativa (opcional)")).trim();
    const status = (await ask("Estado proposed, approved ou superseded (opcional)")).trim();
    const patterns = parts(await ask("Padrões separados por | (opcional)"));
    const components = parts(await ask("Componentes separados por | (opcional)"));
    const technologies = parts(await ask("Tecnologias separadas por | (opcional)"));
    const constraints = parts(await ask("Restrições separadas por | (opcional)"));
    return { id, kind, statement, ...(rationale ? { rationale } : {}), ...(status ? { status } : {}), patterns, components, technologies, constraints,
      requirementIds: csv(await ask("IDs dos requisitos relacionados (opcional)")), sourceIds: await refs() };
  });
  const workItems = await entries("Item de trabalho", async (id) => ({
    id, title: await required("Título do item"), requirementIds: csv(await required("IDs dos requisitos")),
    dependsOn: csv(await ask("IDs dos itens de dependência (opcional)")), acceptance: parts(await ask("Aceite separado por | (opcional)")),
    state: (await ask("Estado de implementação informado (opcional)")).trim() || undefined, sourceIds: await refs()
  }));
  const milestones = await entries("Marco", async (id) => {
    const title = await required("Título do marco");
    const description = (await ask("Descrição do marco (opcional)")).trim();
    const dueDate = (await ask("Data do marco YYYY-MM-DD (opcional)")).trim();
    return { id, title, ...(description ? { description } : {}), ...(dueDate ? { dueDate } : {}), sourceIds: await refs() };
  });
  if (milestones.length) for (const item of workItems) {
    const milestoneId = (await ask("ID do marco de " + item.id + " (opcional)")).trim();
    if (milestoneId) item.milestoneId = milestoneId;
  }
  const uiFlows = await entries("Fluxo de interface", async (id) => ({
    id, name: await required("Nome do fluxo"), useCaseIds: csv(await required("IDs dos casos de uso")),
    steps: parts(await required("Passos separados por |")), sourceIds: await refs()
  }));
  const openQuestions = await entries("Dúvida", async (id) => ({
    id, question: await required("Pergunta"), sourceIds: await refs()
  }));
  const templates = Object.keys(TEMPLATES).join(", ");
  const selected = csv(await required("Modelos separados por vírgula [" + templates + "]"));
  const selectedFormats = csv((await ask("Formatos md, pdf, docx, html, txt (vazio usa md,pdf)")).trim() || "md,pdf");
  const input = { version: 1, project, revision, scope, scopeSourceIds: [sourceId], sources, requirements, useCases,
    architecture, workItems, ...(milestones.length ? { milestones } : {}), uiFlows, openQuestions, formats: selectedFormats, documents: selected.map((template) => ({ template })) };
  createPlan(input, { preview: true });
  return input;
}
async function interviewWithTranscript(ask) {
  const answers = [];
  const transcript = { version: 1, kind: "interview-transcript", answers };
  try {
    const input = await collectInterview(async (question) => {
      const answer = await ask(question);
      answers.push({ question, answer });
      return answer;
    });
    return { input, transcript };
  } catch (error) { error.transcript = transcript; throw error; }
}
function prepareAnswers(answers) {
  const input = structuredClone(answers);
  const plan = createPlan(input, { preview: true });
  return { input, plan, content: jsonText(input) };
}
module.exports = { collectInterview, interviewWithTranscript, prepareAnswers };
