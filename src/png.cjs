"use strict";

const { inflateSync, deflateSync } = require("node:zlib");
const { fail } = require("./contract.cjs");
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) fail("Imagem PNG inválida.");
  let width, height, depth, color, interlace, palette, transparency;
  const data = [];
  let pos = 8, ended = false;
  while (pos + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(pos), type = bytes.toString("ascii", pos + 4, pos + 8);
    if (size > bytes.length - pos - 12) fail("PNG truncado.");
    const chunk = bytes.subarray(pos + 8, pos + 8 + size);
    if (type === "IHDR") {
      if (size !== 13 || width !== undefined) fail("Cabeçalho PNG inválido.");
      width = chunk.readUInt32BE(0); height = chunk.readUInt32BE(4); depth = chunk[8]; color = chunk[9]; interlace = chunk[12];
      if (chunk[10] || chunk[11]) fail("Compressão ou filtro PNG não suportado.");
    } else if (type === "IDAT") data.push(chunk);
    else if (type === "PLTE") palette = chunk;
    else if (type === "tRNS") transparency = chunk;
    else if (type === "IEND") { ended = true; break; }
    pos += size + 12;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!ended || !width || !height || width > 8192 || height > 8192 || width * height > 24000000 ||
      depth !== 8 || interlace || !channels || !data.length || color === 3 && (!palette || palette.length % 3)) {
    fail("PNG não suportado. Use imagem não entrelaçada de 8 bits, até 24 megapixels.");
  }
  const stride = width * channels, length = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(data), { maxOutputLength: length });
  if (raw.length !== length) fail("Dados PNG inválidos.");
  const scan = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) fail("Filtro PNG inválido.");
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x, a = x >= channels ? scan[index - channels] : 0;
      const b = y ? scan[index - stride] : 0, c = y && x >= channels ? scan[index - stride - channels] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? Math.floor((a + b) / 2) : paeth(a, b, c);
      scan[index] = (raw[y * (stride + 1) + x + 1] + predictor) & 255;
    }
  }
  const rgb = Buffer.alloc(width * height * 3), alpha = Buffer.alloc(width * height);
  let hasAlpha = false;
  for (let i = 0; i < width * height; i++) {
    const at = i * channels, to = i * 3;
    let r, g, b, a = 255;
    if (color === 3) {
      const n = scan[at];
      if (n * 3 + 2 >= palette.length) fail("Paleta PNG inválida.");
      r = palette[n * 3]; g = palette[n * 3 + 1]; b = palette[n * 3 + 2]; a = transparency?.[n] ?? 255;
    } else if (color === 0 || color === 4) {
      r = g = b = scan[at];
      if (color === 4) a = scan[at + 1];
      else if (transparency?.length === 2 && transparency.readUInt16BE(0) === r) a = 0;
    } else {
      r = scan[at]; g = scan[at + 1]; b = scan[at + 2];
      if (color === 6) a = scan[at + 3];
      else if (transparency?.length === 6 && transparency.readUInt16BE(0) === r &&
        transparency.readUInt16BE(2) === g && transparency.readUInt16BE(4) === b) a = 0;
    }
    rgb[to] = r; rgb[to + 1] = g; rgb[to + 2] = b; alpha[i] = a;
    if (a !== 255) hasAlpha = true;
  }
  return { width, height, rgb: deflateSync(rgb), alpha: hasAlpha ? deflateSync(alpha) : null };
}
module.exports = { decodePng };
