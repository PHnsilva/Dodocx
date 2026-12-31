"use strict";

// Apenas a forma restrita emitida pelo gerador de referências tecnológicas.
function parseInlineIcon(line) {
  const match = /^(\s*[-*+]?\s*)<img src="([^"]+\.png)" width="(\d{1,2})" alt="[^"]*"> (.+)$/.exec(line);
  if (!match || Number(match[3]) < 1 || Number(match[3]) > 48 || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(match[2])) return null;
  return { url: match[2], width: Number(match[3]), text: match[1] + match[4] };
}
module.exports = { parseInlineIcon };
