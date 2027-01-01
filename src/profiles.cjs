"use strict";

const { fail, object, strings, text } = require("./contract.cjs");
const { resolveTechnologies } = require("./technology-icons.cjs");
const DIAGRAM_INDEX = "docs/arquitetura/diagramas/diagramas.md";

// Os caminhos são relativos à raiz da saída e pertencem ao modelo escolhido.
const common = {
  escopo: ["Escopo do projeto", "docs/produto/escopo-do-projeto.md", ["scope", "openQuestions"]],
  requisitos: ["Requisitos e regras", "docs/especificacao/requisitos-e-regras.md", ["requirements", "openQuestions"]],
  "casos-de-uso": ["Casos de uso", "docs/especificacao/casos-de-uso.md", ["useCases", "openQuestions"]],
  arquitetura: ["Visão da arquitetura", "docs/arquitetura/visao-geral.md", ["architecture", "openQuestions"], ["diagrams"]],
  implantacao: ["Implantação", "docs/operacao/implantacao.md", ["architecture", "openQuestions"]],
  planejamento: ["Plano de entregas", "docs/planejamento/plano-de-entregas.md", ["workItems", "openQuestions"], ["planning"]],
  "fluxos-de-interface": ["Fluxos de interface", "docs/experiencia/fluxos-de-interface.md", ["uiFlows", "openQuestions"], ["wireframes"]]
};
const variants = {
  enxuta: {
    escopo: ["Escopo", "docs/escopo.md", ["scope", "openQuestions"]],
    requisitos: ["Especificação", "docs/especificacao.md", ["requirements", "useCases", "openQuestions"]],
    arquitetura: ["Arquitetura", "docs/arquitetura.md", ["architecture", "openQuestions"], ["diagrams"]],
    "casos-de-uso": null,
    planejamento: ["Planejamento", "docs/planejamento.md", ["workItems", "openQuestions"], ["planning"]],
    "fluxos-de-interface": ["Fluxos de interface", "docs/interface.md", ["uiFlows", "openQuestions"], ["wireframes"]],
    implantacao: ["Implantação", "docs/implantacao.md", ["architecture", "openQuestions"]]
  },
  produto: {},
  arquitetura: {
    escopo: ["Contexto e objetivos", "docs/contexto/escopo.md", ["scope", "openQuestions"]],
    requisitos: ["Requisitos e restrições", "docs/requisitos/requisitos-e-restricoes.md", ["requirements", "openQuestions"]],
    "casos-de-uso": ["Cenários de uso", "docs/cenarios/casos-de-uso.md", ["useCases", "openQuestions"]],
    implantacao: ["Implantação", "docs/arquitetura/implantacao.md", ["architecture", "openQuestions"]],
    planejamento: ["Plano de entregas", "docs/entregas/plano-de-entregas.md", ["workItems", "openQuestions"], ["planning"]]
  },
  servico: {
    escopo: ["Finalidade do serviço", "docs/servico/finalidade.md", ["scope", "openQuestions"]],
    requisitos: ["Contrato de comportamento", "docs/contratos/comportamento.md", ["requirements", "useCases", "openQuestions"]],
    "casos-de-uso": null,
    arquitetura: ["Arquitetura do serviço", "docs/servico/arquitetura.md", ["architecture", "openQuestions"], ["diagrams"]],
    planejamento: ["Entregas do serviço", "docs/entregas/servico.md", ["workItems", "openQuestions"], ["planning"]],
    "fluxos-de-interface": ["Fluxos de interface", "docs/contratos/fluxos-de-interface.md", ["uiFlows", "openQuestions"], ["wireframes"]]
  },
  "biblioteca-api": {
    escopo: ["Visão da biblioteca ou API", "docs/biblioteca/visao-geral.md", ["scope", "openQuestions"]],
    requisitos: ["Contrato da API", "docs/referencia/contrato-da-api.md", ["requirements", "openQuestions"]],
    "casos-de-uso": ["Cenários de uso da API", "docs/referencia/cenarios-de-uso.md", ["useCases", "openQuestions"]],
    arquitetura: ["Organização interna", "docs/biblioteca/organizacao-interna.md", ["architecture", "openQuestions"], ["diagrams"]],
    implantacao: ["Distribuição e implantação", "docs/distribuicao/implantacao.md", ["architecture", "openQuestions"]],
    planejamento: ["Entregas da biblioteca", "docs/distribuicao/plano-de-entregas.md", ["workItems", "openQuestions"], ["planning"]],
    "fluxos-de-interface": ["Fluxos de interface", "docs/referencia/fluxos-de-interface.md", ["uiFlows", "openQuestions"], ["wireframes"]]
  },
  "extensao-jogo": {
    escopo: ["Escopo da extensão", "docs/produto/escopo-da-extensao.md", ["scope", "openQuestions"]],
    arquitetura: ["Arquitetura da extensão", "docs/arquitetura/arquitetura-da-extensao.md", ["architecture", "openQuestions"], ["diagrams"]],
    implantacao: ["Implantação da extensão", "docs/operacao/implantacao-da-extensao.md", ["architecture", "openQuestions"]]
  }
};
const types = {
  "projeto-simples": "enxuta", aplicacao: "produto", produto: "produto",
  sistema: "arquitetura", servico: "servico", biblioteca: "biblioteca-api",
  api: "biblioteca-api", "mod-de-jogo": "extensao-jogo"
};
const needs = new Set(["escopo", "requisitos", "casos-de-uso", "arquitetura", "implantacao", "planejamento", "fluxos-de-interface", "diagramas", "wireframes"]);
const profiles = Object.keys(variants);
const essential = { enxuta: ["escopo"], produto: ["escopo", "requisitos"], arquitetura: ["arquitetura"],
  servico: ["requisitos"], "biblioteca-api": ["requisitos"], "extensao-jogo": ["arquitetura"] };
function selectProfile(raw, override = "auto") {
  const p = object(raw.projectProfile, "Perfil do projeto");
  const requested = strings(p.documentationNeeds ?? [], "Necessidades documentais");
  if (!requested.length) fail("Informe as necessidades documentais em projectProfile.documentationNeeds.");
  if (new Set(requested).size !== requested.length) fail("Necessidades documentais repetidas.");
  const unknown = requested.filter(n => !needs.has(n));
  if (unknown.length) fail("Necessidades documentais desconhecidas: " + unknown.join(", ") + ".");
  if (override !== "auto" && !profiles.includes(override)) fail("Perfil documental desconhecido. Opções: " + profiles.join(", ") + ".");
  const type = typeof p.type === "string" ? p.type.trim() : "";
  const selected = override === "auto" ? (Object.hasOwn(types, type) ? types[type] : null) : override;
  if (!selected) fail("Tipo de projeto ausente ou sem regra. Informe projectProfile.type ou escolha --profile entre " + profiles.join(", ") + ".");
  const dataPresent = { escopo: typeof raw.scope === "string" && !!raw.scope.trim(),
    requisitos: Array.isArray(raw.requirements) && raw.requirements.length > 0,
    arquitetura: Array.isArray(raw.architecture) && raw.architecture.length > 0 };
  const missing = essential[selected].filter(n => !requested.includes(n) || !dataPresent[n]);
  if (override === "auto" && missing.length) fail("Faltam necessidades essenciais para " + selected + ": " + missing.join(", ") + ". Escolha explicitamente um perfil com --profile ou complete o escopo.");
  return {
    version: 1, selected, rule: override === "auto" ? "type:" + type : "user-override", mode: override === "auto" ? "auto" : "manual",
    criteria: { type: type || null, documentationNeeds: [...requested] },
    reason: override === "auto" ? "Regra exata para o tipo de projeto." : "Escolha explícita do usuário."
  };
}
function escapeHtml(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function prepareProfile(raw, options = {}) {
  if (raw.documents !== undefined) fail("Use projectProfile sem documents para seleção automática.");
  const selection = selectProfile(raw, options.profile ?? "auto");
  const requested = new Set(selection.criteria.documentationNeeds);
  const map = { ...common, ...variants[selection.selected] };
  const readmeRegions = [["diagramas", "diagrams"], ["planejamento", "planning"], ["wireframes", "wireframes"]]
    .filter(([need]) => requested.has(need)).map(([, region]) => region);
  const docs = [{ template: "readme", include: ["scope"], regions: readmeRegions, formats: ["md"] }];
  const warnings = [], assets = [];
  const available = {
    escopo: true, requisitos: (raw.requirements ?? []).length > 0,
    "casos-de-uso": (raw.useCases ?? []).length > 0,
    arquitetura: (raw.architecture ?? []).length > 0,
    implantacao: (raw.architecture ?? []).some(x => x.kind === "deployment"),
    planejamento: (raw.workItems ?? []).length > 0,
    "fluxos-de-interface": (raw.uiFlows ?? []).length > 0,
    diagramas: false
  };
  const mergeCases = ["enxuta", "servico"].includes(selection.selected);
  if (mergeCases && requested.has("casos-de-uso") && available["casos-de-uso"]) {
    if (requested.has("requisitos") && available.requisitos) map.requisitos = [...map.requisitos.slice(0, 2), [...new Set([...map.requisitos[2], "useCases"])], map.requisitos[3]];
    else map["casos-de-uso"] = ["Casos de uso", selection.selected === "enxuta" ? "docs/casos-de-uso.md" : "docs/contratos/casos-de-uso.md", ["useCases", "openQuestions"]];
  }
  for (const key of Object.keys(common)) {
    if (!requested.has(key)) continue;
    if (!available[key]) { warnings.push({ code: "profile_data_missing", need: key }); continue; }
    const spec = map[key];
    if (!spec) continue;
    const [title, path, include, regions = []] = spec;
    const filtered = include.filter(s => (s !== "openQuestions" || (raw.openQuestions ?? []).length) && (s !== "useCases" || requested.has("casos-de-uso")));
    // O modelo enxuto reúne casos de uso na especificação quando há dados.
    if (selection.selected === "enxuta" && key === "requisitos" && !available["casos-de-uso"]) {
      const at = filtered.indexOf("useCases"); if (at >= 0) filtered.splice(at, 1);
    }
    docs.push({ id: "DOC-" + key.toUpperCase(), title, path, include: filtered, regions: regions.filter(r => r !== "wireframes" || requested.has("wireframes")),
      ...(key === "arquitetura" && requested.has("implantacao") && available.implantacao ? { architectureKinds: ["architecture", "decision"] } : {}),
      ...(key === "implantacao" ? { template: "implantacao" } : {}) });
  }
  if (requested.has("diagramas")) {
    docs.push({ id: "DOC-DIAGRAMAS", title: "Diagramas", path: DIAGRAM_INDEX, formats: ["md", "pdf"], regions: ["diagrams"] });
    warnings.push({ code: "diagram_artifacts_missing", need: "diagramas" });
  }
  if (requested.has("wireframes")) warnings.push({ code: "wireframe_artifacts_missing", need: "wireframes" });
  const technologies = [];
  for (const a of raw.architecture ?? []) for (const entry of a.technologies ?? []) {
    const match = /^([^—\r\n]+?)\s+—\s+/.exec(entry);
    const name = (match?.[1] ?? entry).trim();
    if (!technologies.some(t => t.description === entry)) technologies.push({ name, description: entry, sourceIds: a.sourceIds ?? [], status: "não confirmada" });
  }
  if (technologies.length && requested.has("arquitetura")) {
    const techPath = "docs/arquitetura/tecnologias.md";
    const icons = resolveTechnologies(technologies, { catalog: options.technologyCatalog, renderer: options.iconRenderer });
    warnings.push(...icons.warnings); assets.push(...icons.files);
    selection.catalogRevision = icons.catalogRevision ?? null;
    selection.technologies = icons.entries.map(({ name, iconId, referenceId, iconScope, status }) => ({ name, ...(referenceId ? { referenceId } : {}), ...(iconId ? { iconId, iconScope } : {}), status }));
    const lines = icons.entries.map(t => {
      const img = t.iconId ? '<img src="../ativos/tecnologias/' + t.iconId + '.png" width="24" alt="Ícone de ' + escapeHtml(t.name) + '">' : "";
      return "- " + (img ? img + " " : "") + "**" + escapeHtml(t.name) + "** · " + t.status + ". " + escapeHtml(t.description);
    });
    docs.push({ id: "DOC-TECNOLOGIAS", title: "Tecnologias mencionadas", path: techPath,
      sections: [{ title: "Tecnologias e estado", text: lines.join("\n"), sourceIds: [...new Set(technologies.flatMap(t => t.sourceIds))] }] });
    if (icons.attributions.length) {
      docs.push({ id: "DOC-ATRIBUICOES", title: "Atribuições dos ícones", path: "docs/ativos/tecnologias/atribuicoes.md",
        sections: icons.attributions.map(a => ({
          title: a.name, text: "Catálogo Nodiagramn · ID " + a.id + " · revisão " + a.version +
            ". Licença [" + a.license + "](" + a.licenseUrl + "). [Origem](" + a.sourceUrl + "). " +
            "Aviso local [" + a.noticeName + "](../../../.mytools/licencas/" + a.noticeName + ").",
          sourceIds: []
        })) });
    }
  }
  selection.syncTargets = {};
  for (const doc of docs) for (const region of doc.regions ?? []) {
    const name = doc.path ?? require("./templates.cjs").TEMPLATES[doc.template].path;
    (selection.syncTargets[region] ??= []).push(name);
  }
  return { input: { ...raw, documents: docs, reserveAssets: false }, selection, warnings, assets };
}
module.exports = { selectProfile, prepareProfile, profiles, DIAGRAM_INDEX };
