"use strict";

const fs = require("node:fs");
const { fail, object, text, strings } = require("./contract.cjs");

function validateCostReview(file, options) {
  let review;
  try { review = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch { fail("Não foi possível ler a revisão local de custos."); }
  object(review, "Revisão de custos");
  if (review.version !== 1 || review.status !== "zero-confirmed" ||
      review.repository?.toLowerCase() !== options.expectedRepo.toLowerCase() ||
      review.head?.toLowerCase() !== options.expectedHead.toLowerCase() || review.base !== options.base ||
      review.visibility !== options.expectedVisibility.toUpperCase()) {
    fail("A revisão de custos não confirma este destino, commit, base e visibilidade.");
  }
  text(review.reviewedBy, "Responsável pela revisão de custos");
  text(review.finding, "Conclusão da revisão de custos");
  const when = Date.parse(text(review.reviewedAt, "Data da revisão de custos"));
  if (!Number.isFinite(when) || when > Date.now()) fail("Data da revisão de custos inválida.");
  if (["githubActions", "otherIntegrations", "quotas"].some((key) => review.checks?.[key] !== true)) {
    fail("A revisão deve conferir workflows, integrações externas e cotas.");
  }
  const references = strings(review.references, "Fontes da revisão de custos", 1);
  const urls = references.map((reference) => {
    let url;
    try { url = new URL(reference); } catch { fail("Referência de custos inválida."); }
    if (url.protocol !== "https:" || url.username || url.password) fail("Referência de custos inválida.");
    return url;
  });
  if (!urls.some((url) => url.hostname === "docs.github.com")) fail("Inclua a fonte oficial do GitHub na revisão de custos.");
  return { reviewedBy: review.reviewedBy, reviewedAt: review.reviewedAt };
}
module.exports = { validateCostReview };
