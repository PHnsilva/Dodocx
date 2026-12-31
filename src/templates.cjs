"use strict";

const TEMPLATES = {
  readme: { title: "Documentação do projeto", path: "README.md", include: ["scope", "openQuestions"], index: true, regions: ["diagrams", "planning", "wireframes"] },
  visao: { title: "Visão do projeto", path: "visao.md", include: ["scope", "openQuestions"] },
  escopo: { title: "Escopo", path: "escopo.md", include: ["scope", "openQuestions"] },
  especificacao: { title: "Especificação", path: "especificacao.md", include: ["scope", "requirements", "openQuestions"] },
  "requisitos-funcionais": { title: "Requisitos funcionais", path: "requisitos-funcionais.md", include: ["requirements", "openQuestions"], category: "RF" },
  "requisitos-nao-funcionais": { title: "Requisitos não funcionais", path: "requisitos-nao-funcionais.md", include: ["requirements", "openQuestions"], category: "RNF" },
  ras: { title: "RAS", path: "ras.md", include: ["requirements", "openQuestions"], category: "RAS" },
  "regras-de-negocio": { title: "Regras de negócio", path: "regras-de-negocio.md", include: ["requirements", "openQuestions"], category: "RG" },
  "casos-de-uso": { title: "Casos de uso", path: "casos-de-uso.md", include: ["useCases", "openQuestions"] },
  arquitetura: { title: "Arquitetura", path: "arquitetura.md", include: ["architecture", "openQuestions"], regions: ["diagrams"] },
  decisoes: { title: "Decisões de arquitetura", path: "decisoes.md", include: ["architecture", "openQuestions"], architectureKind: "decision" },
  implantacao: { title: "Implantação", path: "implantacao.md", include: ["architecture", "openQuestions"], architectureKind: "deployment" },
  planejamento: { title: "Planejamento", path: "planejamento.md", include: ["workItems", "openQuestions"], regions: ["planning"] },
  "itens-de-trabalho": { title: "Itens de trabalho", path: "itens-de-trabalho.md", include: ["workItems", "openQuestions"], regions: ["planning"] },
  "fluxos-de-interface": { title: "Fluxos de interface", path: "fluxos-de-interface.md", include: ["uiFlows", "openQuestions"], regions: ["wireframes"] },
  pendencias: { title: "Pendências", path: "pendencias.md", include: ["openQuestions"] }
};

module.exports = { TEMPLATES };
