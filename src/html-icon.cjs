"use strict";

function renderHtmlIcons(value, escapeXml, renderText) {
  const icons = /<img src="([^"]+\.png)" width="(\d{1,2})" alt="([^"]*)">/g;
  let rendered = "", cursor = 0, found = false;
  for (const icon of value.matchAll(icons)) {
    if (Number(icon[2]) < 1 || Number(icon[2]) > 48 || /^(?:[a-z][a-z\d+.-]*:|\/\/)|[\\\u0000-\u0020]/i.test(icon[1])) continue;
    found = true;
    rendered += renderText(value.slice(cursor, icon.index));
    rendered += '<img src="' + escapeXml(icon[1]) + '" width="' + Number(icon[2]) + '" alt="' + icon[3] + '">';
    cursor = icon.index + icon[0].length;
  }
  return found ? rendered + renderText(value.slice(cursor)) : null;
}
module.exports = { renderHtmlIcons };
