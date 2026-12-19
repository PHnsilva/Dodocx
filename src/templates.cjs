"use strict";

const TEMPLATES = {
  escopo: { title: "Escopo", path: "escopo.md", include: ["scope", "openQuestions"] },
  especificacao: { title: "Especificação", path: "especificacao.md", include: ["scope", "requirements", "openQuestions"] },
  "casos-de-uso": { title: "Casos de uso", path: "casos-de-uso.md", include: ["useCases", "openQuestions"] },
  arquitetura: { title: "Arquitetura", path: "arquitetura.md", include: ["architecture", "openQuestions"] },
  "itens-de-trabalho": { title: "Itens de trabalho", path: "itens-de-trabalho.md", include: ["workItems", "openQuestions"] },
  "fluxos-de-interface": { title: "Fluxos de interface", path: "fluxos-de-interface.md", include: ["uiFlows", "openQuestions"] },
  pendencias: { title: "Pendências", path: "pendencias.md", include: ["openQuestions"] }
};

module.exports = { TEMPLATES };
