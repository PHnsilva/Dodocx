"use strict";

function fixture(type = "aplicacao") {
  return {
    version: 1, project: { id: "exemplo", name: "Projeto sintético" }, revision: "r1",
    projectProfile: { type, domain: "exemplo", audience: ["desenvolvimento"],
      architectureStatus: "a-definir", teamSize: "a-definir",
      documentationNeeds: ["escopo", "requisitos", "casos-de-uso", "arquitetura", "planejamento", "fluxos-de-interface"] },
    scope: "Registrar consultas de exemplo.", scopeSourceIds: ["SRC-01"],
    sources: [{ id: "SRC-01", reference: "Escopo sintético", revision: "r1" }],
    requirements: [{ id: "RF-01", category: "RF", statement: "Consultar registros.", acceptance: ["Exibir registros."],
      dependsOn: [], sourceIds: ["SRC-01"] }],
    useCases: [{ id: "UC-01", name: "Consultar", steps: ["Solicitar consulta."], requirementIds: ["RF-01"], sourceIds: ["SRC-01"] }],
    architecture: [{ id: "AR-01", kind: "architecture", status: "proposed", statement: "Estrutura em avaliação.",
      requirementIds: ["RF-01"], sourceIds: ["SRC-01"], technologies: ["FastAPI — alternativa em avaliação."] }],
    uiFlows: [{ id: "FL-01", name: "Consulta", useCaseIds: ["UC-01"], steps: ["Abrir consulta."], sourceIds: ["SRC-01"] }],
    workItems: [{ id: "WI-01", title: "Descrever consulta", requirementIds: ["RF-01"], dependsOn: [], sourceIds: ["SRC-01"], acceptance: [] }],
    openQuestions: [{ id: "Q-01", question: "Qual a versão?", sourceIds: ["SRC-01"] }],
    formats: ["md", "pdf"]
  };
}
module.exports = { fixture };
