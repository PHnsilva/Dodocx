"use strict";

const path = require("node:path");

// Mantém a entrada intacta. Referências locais sem artefato não viram links quebrados.
function resolveProfileLinks(markdown, documentPath, known, warnings) {
  return markdown.replace(/(!?)\[([^\]\r\n]+)\]\(([^)\r\n]+)\)/g, (whole, image, label, target) => {
    if (/^(?:https?:|mailto:|#)/i.test(target)) return whole;
    let decoded;
    try { decoded = decodeURIComponent(target.split("#")[0]); } catch { decoded = ""; }
    const destination = path.posix.normalize(path.posix.join(path.posix.dirname(documentPath), decoded));
    if (decoded && !/^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(decoded) && known.has(destination)) return whole;
    warnings.push({ code: "document_link_unresolved", document: documentPath, target });
    const literal = String.fromCharCode(96) + target.replaceAll(String.fromCharCode(96), "") + String.fromCharCode(96);
    return label + " (referência pendente: " + literal + ")";
  });
}
module.exports = { resolveProfileLinks };
