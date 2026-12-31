"use strict";

const { deflateRawSync } = require("node:zlib");
const { fail, OUTPUT_FORMATS: FORMATS, formatList: formats } = require("./contract.cjs");
function outputPath(markdownPath, format) { return markdownPath.replace(/\.md$/i, "." + format); }
function escapeXml(value) {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\uFFFE\uFFFF]/u.test(value)) fail("O texto contém caracteres inválidos para XML.");
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function plain(value) {
  return value.replace(/<img src="[^"]+" width="[0-9]{1,2}" alt="[^"]*">/g, "").replace(/!?\[([^\]]*)\]\(([^)\r\n]+)\)/g, (_, label, url) => label + " (" + url + ")")
    .replace(/\\([\\`*_{}[\]<>#])/g, "$1").replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1");
}
function stripComments(markdown) { return markdown.replace(/<!--[\s\S]*?-->\r?\n?/g, ""); }
function linesOf(markdown) {
  markdown = stripComments(markdown);
  let fence = false;
  return markdown.replace(/\r\n/g, "\n").split("\n").flatMap((raw) => {
    raw = raw.replace(/^ {0,3}> ?/, "");
    if (/^\s*```/.test(raw)) { fence = !fence; return []; }
    const heading = !fence && /^(#{1,6})\s+(.+)$/.exec(raw);
    if (heading) return [{ level: heading[1].length, text: plain(heading[2]) }];
    return [{ level: 0, text: plain(raw.replace(/^(\s*)[-*+]\s+/, "$1• ")) }];
  });
}
function htmlInline(value) {
  const icons = require("./html-icon.cjs").renderHtmlIcons(value, escapeXml, htmlInline);
  if (icons !== null) return icons;
  function styled(raw) {
    const pattern = /(\*\*([^*\r\n]+)\*\*|`([^`\r\n]+)`)/g;
    let result = "", end = 0;
    for (const match of raw.matchAll(pattern)) {
      result += escapeXml(raw.slice(end, match.index));
      result += match[2] !== undefined ? "<strong>" + escapeXml(match[2]) + "</strong>" : "<code>" + escapeXml(match[3]) + "</code>";
      end = match.index + match[0].length;
    }
    return result + escapeXml(raw.slice(end));
  }
  const pattern = /(!?)\[([^\]]*)\]\(([^)\r\n]+)\)/g;
  let result = "", end = 0;
  for (const match of value.matchAll(pattern)) {
    result += styled(value.slice(end, match.index));
    const url = match[3];
    const local = !/[\u0000-\u0020\\]/.test(url) && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url);
    const safeLink = local || /^https?:\/\/[^\s\\]+$/i.test(url);
    if (match[1] && local) result += '<img src="' + escapeXml(url) + '" alt="' + escapeXml(match[2]) + '">';
    else if (safeLink && !match[1]) result += '<a href="' + escapeXml(url) + '">' + styled(match[2]) + "</a>";
    else result += styled(match[0]);
    end = match.index + match[0].length;
  }
  return result + styled(value.slice(end));
}
function html(markdown) {
  markdown = stripComments(markdown);
  const body = [];
  let fenced = false, list = null, quote = false;
  function closeList() { if (list) { body.push("</" + list + ">"); list = null; } }
  for (const line of markdown.split(/\r?\n/)) {
    const prefix = /^ {0,3}> ?/.exec(line);
    if (prefix && !quote) { closeList(); body.push("<blockquote>"); quote = true; }
    if (!prefix && quote) {
      closeList();
      if (fenced) { body.push("</code></pre>"); fenced = false; }
      body.push("</blockquote>"); quote = false;
    }
    const raw = prefix ? line.slice(prefix[0].length) : line;
    if (/^\s*```/.test(raw)) {
      closeList(); body.push(fenced ? "</code></pre>" : "<pre><code>"); fenced = !fenced; continue;
    }
    if (fenced) { body.push(escapeXml(raw) + "\n"); continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(raw);
    const item = /^\s*(?:([-*+])|\d+\.)\s+(.+)$/.exec(raw);
    if (item) {
      const type = item[1] ? "ul" : "ol";
      if (list !== type) { closeList(); list = type; body.push("<" + type + ">"); }
      body.push("<li>" + htmlInline(item[2]) + "</li>");
    } else {
      closeList();
      if (heading) body.push("<h" + heading[1].length + ">" + htmlInline(heading[2]) + "</h" + heading[1].length + ">");
      else if (raw.trim()) body.push("<p>" + htmlInline(raw) + "</p>");
    }
  }
  closeList();
  if (fenced) body.push("</code></pre>");
  if (quote) body.push("</blockquote>");
  const title = /^#\s+(.+)$/m.exec(markdown)?.[1] ?? "Documento";
  return '<!doctype html>\n<html lang="pt-BR"><head><meta charset="utf-8"><title>' + escapeXml(plain(title)) +
    '</title></head><body>\n' + body.join("\n") + "\n</body></html>\n";
}
const CP1252 = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f]
]);
function winAnsi(value) {
  return Buffer.from(Array.from(value).flatMap((ch) => {
    if (ch === "→") return [0x2d, 0x3e];
    const code = ch.codePointAt(0);
    if (code >= 32 && code <= 126 || code >= 160 && code <= 255) return code;
    if (CP1252.has(code)) return CP1252.get(code);
    fail("PDF local não suporta o caractere U+" + code.toString(16).toUpperCase() + ". Gere Markdown ou DOCX para esse texto.");
  }));
}
function wrap(value, max) {
  if (!value) return [""];
  const chars = Array.from(value);
  const lines = [];
  while (chars.length > max) {
    let cut = chars.slice(0, max + 1).lastIndexOf(" ");
    if (cut < max / 2) cut = max;
    lines.push(chars.splice(0, cut).join(""));
    while (chars[0] === " ") chars.shift();
  }
  if (chars.length) lines.push(chars.join(""));
  return lines;
}
function pdf(markdown, options) { return require("./pdf.cjs").pdf(markdown, options, { stripComments, linesOf, wrap, winAnsi }); }
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function zip(entries) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const filename = Buffer.from(name), data = Buffer.from(content), compressed = deflateRawSync(data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22); local.writeUInt16LE(filename.length, 26);
    const record = Buffer.concat([local, filename, compressed]);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10); entry.writeUInt16LE(33, 14); entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(compressed.length, 20); entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(filename.length, 28); entry.writeUInt32LE(offset, 42);
    locals.push(record); central.push(Buffer.concat([entry, filename])); offset += record.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
function docx(markdown, options = {}) {
  const media = [], paragraphs = [];
  const imagePattern = /^\s*!\[((?:\\.|[^\]])*)\]\(([^)\r\n]+)\)\s*$/;
  for (const raw of stripComments(markdown).replace(/\r\n/g, "\n").split("\n")) {
    const image = imagePattern.exec(raw);
    if (image && options.resolveAsset && /\.png$/i.test(image[2]) && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(image[2])) {
      const bytes = options.resolveAsset(image[2]);
      const { width, height } = require("./png.cjs").decodePng(bytes);
      const scale = Math.min(1, 528 / width, 680 / height);
      const cx = Math.round(width * scale * 9525), cy = Math.round(height * scale * 9525);
      const id = media.length + 1, rel = "rId" + (id + 1);
      media.push({ bytes, rel, name: "image" + id + ".png" });
      paragraphs.push('<w:p><w:r><w:drawing><wp:inline><wp:extent cx="' + cx + '" cy="' + cy +
        '"/><wp:docPr id="' + id + '" name="Imagem ' + id + '" descr="' + escapeXml(image[1]) +
        '"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
        '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="image' + id + '.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + rel + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy +
        '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>');
    } else for (const { level, text } of linesOf(raw)) {
      paragraphs.push('<w:p>' + (level ? '<w:pPr><w:pStyle w:val="Heading' + Math.min(level, 3) + '"/></w:pPr>' : "") +
        '<w:r><w:t xml:space="preserve">' + escapeXml(text) + "</w:t></w:r></w:p>");
    }
  }
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const namespaces = ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
    ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"' +
    ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
    ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const entries = [
    ["[Content_Types].xml", xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      (media.length ? '<Default Extension="png" ContentType="image/png"/>' : "") +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
    ["_rels/.rels", xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", xml + '<w:document xmlns:w="' + ns + '"' + namespaces + '><w:body>' + paragraphs.join("") + '<w:sectPr/></w:body></w:document>'],
    ["word/_rels/document.xml.rels", xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      media.map((image) => '<Relationship Id="' + image.rel + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + image.name + '"/>').join("") + "</Relationships>"],
    ["word/styles.xml", xml + '<w:styles xmlns:w="' + ns + '">' + [1, 2, 3].map((n) =>
      '<w:style w:type="paragraph" w:styleId="Heading' + n + '"><w:name w:val="heading ' + n + '"/><w:rPr><w:b/><w:sz w:val="' + (44 - n * 6) + '"/></w:rPr></w:style>').join("") + "</w:styles>"]
  ];
  for (const image of media) entries.push(["word/media/" + image.name, image.bytes]);
  return zip(entries);
}
function convert(markdown, format, options = {}) {
  if (format === "md") return markdown;
  if (format === "pdf") return pdf(markdown, options);
  if (format === "docx") return docx(markdown, options);
  if (format === "html") return html(markdown);
  if (format === "txt") return linesOf(markdown).map((line) => line.text).join("\n");
  fail("Formato desconhecido, " + format + ".");
}
module.exports = { FORMATS, formats, outputPath, convert, linesOf };
