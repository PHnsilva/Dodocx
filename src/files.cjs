"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { relativePath, fail } = require("./contract.cjs");

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch (error) { fail("Não foi possível ler o JSON " + file + ". " + error.message); }
}
function lstat(file) {
  try { return fs.lstatSync(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
function within(root, target) {
  const result = path.relative(path.resolve(root), path.resolve(target));
  if (result === ".." || result.startsWith(".." + path.sep) || path.isAbsolute(result)) {
    fail("A saída deve ficar dentro da pasta do projeto.");
  }
  return result.split(path.sep).join("/");
}
function writeFiles(root, files) {
  const absolute = path.resolve(root);
  const rootInfo = lstat(absolute);
  if (rootInfo && (rootInfo.isSymbolicLink() || !rootInfo.isDirectory())) fail("A pasta de saída deve ser um diretório real.");
  if (!rootInfo) fs.mkdirSync(absolute, { recursive: true });
  const realRoot = fs.realpathSync(absolute);
  const seen = new Set();
  const targets = files.map((file) => {
    const name = relativePath(file.path, "Caminho da saída");
    const key = name.toLowerCase();
    if (seen.has(key)) fail("Caminho de saída repetido, " + name + ".");
    seen.add(key);
    const parts = name.split("/");
    let parent = realRoot;
    for (const part of parts.slice(0, -1)) {
      parent = path.join(parent, part);
      const info = lstat(parent);
      if (info && (info.isSymbolicLink() || !info.isDirectory())) fail("Diretório de saída inválido, " + name + ".");
      if (!info) fs.mkdirSync(parent);
    }
    const target = path.join(parent, parts.at(-1));
    if (lstat(target)) fail("A saída já existe, " + name + ". Escolha outro destino.");
    return { target, content: file.content };
  });
  const created = [];
  try {
    for (const { target, content } of targets) {
      const handle = fs.openSync(target, "wx");
      created.push(target);
      try { fs.writeFileSync(handle, content, "utf8"); }
      finally { fs.closeSync(handle); }
    }
  } catch (error) {
    for (const target of created.reverse()) {
      try { fs.unlinkSync(target); } catch { /* Preserva o erro original. */ }
    }
    throw error;
  }
}
module.exports = { readJson, within, writeFiles };
