"use strict";

const { decodePng } = require("./png.cjs");
const { parseInlineIcon } = require("./pdf-inline.cjs");

function pdf(markdown, options, { stripComments, linesOf, wrap, winAnsi }) {
  const pages = [], images = [], imageCache = new Map();
  let commands = [], y = 790;
  function page() { pages.push(commands.join("\n") + "\n"); commands = []; y = 790; }
  function imageIndex(url) {
    let index = imageCache.get(url);
    if (index === undefined) {
      const decoded = decodePng(options.resolveAsset(url));
      index = images.length; images.push(decoded); imageCache.set(url, index);
    }
    return index;
  }
  function drawLine(line, indent = 0) {
    const size = line.level === 1 ? 20 : line.level === 2 ? 15 : line.level ? 12 : 10;
    const height = size + 4, max = Math.floor((500 - indent) / (size * 0.59));
    for (const part of wrap(line.text.replace(/\t/g, " "), max)) {
      if (y - height < 48) page();
      if (part) commands.push("BT /" + (line.level ? "F2" : "F1") + " " + size + " Tf " + (48 + indent) + " " + y +
        " Td <" + winAnsi(part).toString("hex") + "> Tj ET");
      y -= height;
    }
  }
  for (const raw of stripComments(markdown).replace(/\r\n/g, "\n").split("\n")) {
    const image = /^\s*!\[(?:\\.|[^\]])*\]\(([^)\r\n]+)\)\s*$/.exec(raw);
    const icon = parseInlineIcon(raw);
    if (icon && options.resolveAsset) {
      const index = imageIndex(icon.url), info = images[index];
      const scale = Math.min(icon.width * 0.75 / info.width, 36 / info.height);
      const width = Math.round(info.width * scale * 100) / 100, height = Math.round(info.height * scale * 100) / 100;
      if (y - Math.max(height, 14) - 12 < 48) page();
      commands.push("q " + width + " 0 0 " + height + " 48 " + (y - height + 2) + " cm /Im" + index + " Do Q");
      for (const line of linesOf(icon.text)) drawLine(line, width + 6);
      y -= Math.max(0, height - 14); continue;
    }
    if (image && options.resolveAsset && /\.png$/i.test(image[1]) && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(image[1])) {
      let index = imageCache.get(image[1]);
      if (index === undefined) {
        const decoded = decodePng(options.resolveAsset(image[1]));
        index = images.length; images.push(decoded); imageCache.set(image[1], index);
      }
      const info = images[index], scale = Math.min(499 / info.width, 650 / info.height, 1);
      const width = Math.round(info.width * scale * 100) / 100, height = Math.round(info.height * scale * 100) / 100;
      if (y - height - 12 < 48) page();
      y -= height + 8;
      commands.push("q " + width + " 0 0 " + height + " 48 " + y + " cm /Im" + index + " Do Q");
      y -= 4;
    } else for (const line of linesOf(raw)) drawLine(line);
  }
  page();
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>", "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  ];
  const kids = [], imageIds = [];
  let nextId = 5 + pages.length * 2;
  for (const image of images) {
    imageIds.push(nextId++);
    if (image.alpha) nextId++;
  }
  const resources = imageIds.length ? " /XObject << " + imageIds.map((id, i) => "/Im" + i + " " + id + " 0 R").join(" ") + " >>" : "";
  for (const stream of pages) {
    const pageId = objects.length + 1, streamId = pageId + 1;
    kids.push(pageId + " 0 R");
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + resources + " >> /Contents " + streamId + " 0 R >>");
    objects.push("<< /Length " + Buffer.byteLength(stream, "ascii") + " >>\nstream\n" + stream + "endstream");
  }
  objects[1] = "<< /Type /Pages /Count " + kids.length + " /Kids [" + kids.join(" ") + "] >>";
  function streamObject(dictionary, bytes) {
    return Buffer.concat([Buffer.from("<< " + dictionary + " /Length " + bytes.length + " >>\nstream\n", "ascii"),
      bytes, Buffer.from("\nendstream", "ascii")]);
  }
  for (const image of images) {
    const size = " /Width " + image.width + " /Height " + image.height + " /BitsPerComponent 8 /Filter /FlateDecode";
    const mask = image.alpha ? " /SMask " + (objects.length + 2) + " 0 R" : "";
    objects.push(streamObject("/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB" + size + mask, image.rgb));
    if (image.alpha) objects.push(streamObject("/Type /XObject /Subtype /Image /ColorSpace /DeviceGray" + size, image.alpha));
  }
  const chunks = [Buffer.from("%PDF-1.4\n", "ascii")], offsets = [0];
  let offset = chunks[0].length;
  for (let i = 0; i < objects.length; i++) {
    offsets.push(offset);
    const object = Buffer.concat([Buffer.from((i + 1) + " 0 obj\n", "ascii"),
      Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(objects[i], "ascii"), Buffer.from("\nendobj\n", "ascii")]);
    chunks.push(object); offset += object.length;
  }
  let trailer = "xref\n0 " + offsets.length + "\n0000000000 65535 f \n";
  for (const n of offsets.slice(1)) trailer += String(n).padStart(10, "0") + " 00000 n \n";
  trailer += "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + offset + "\n%%EOF\n";
  chunks.push(Buffer.from(trailer, "ascii"));
  return Buffer.concat(chunks);
}
module.exports = { pdf };
