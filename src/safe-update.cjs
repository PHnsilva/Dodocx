"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { relativePath, fail } = require("./contract.cjs");
const { digest } = require("./regions.cjs");

function rootDirectory(root) {
  const absolute = path.resolve(root);
  const info = fs.lstatSync(absolute);
  if (!info.isDirectory() || info.isSymbolicLink()) fail("A raiz deve ser um diretório real.");
  return fs.realpathSync(absolute);
}
function safeFile(root, relative) {
  const name = relativePath(relative);
  let target = root;
  const parts = name.split("/");
  for (let i = 0; i < parts.length; i++) {
    target = path.join(target, parts[i]);
    const info = fs.lstatSync(target);
    if (info.isSymbolicLink() || (i < parts.length - 1 ? !info.isDirectory() : !info.isFile())) {
      fail("Caminho não é um arquivo local regular, " + name + ".");
    }
  }
  return target;
}
function atomicReplace(root, change) {
  const target = safeFile(root, change.path);
  const current = fs.readFileSync(target);
  if (digest(current) !== change.beforeSha256) fail("O arquivo mudou após a prévia, " + change.path + ".");
  const mode = fs.statSync(target).mode;
  const temporary = path.join(path.dirname(target), ".dodocx-" + randomBytes(12).toString("hex") + ".tmp");
  let created = false;
  try {
    const fd = fs.openSync(temporary, "wx", mode);
    created = true;
    try { fs.writeFileSync(fd, change.after, "utf8"); } finally { fs.closeSync(fd); }
    if (digest(fs.readFileSync(safeFile(root, change.path))) !== change.beforeSha256) {
      fail("O arquivo mudou durante a atualização, " + change.path + ".");
    }
    fs.renameSync(temporary, target);
    created = false;
  } finally {
    if (created) { try { fs.unlinkSync(temporary); } catch { /* Mantém o erro original. */ } }
  }
}
function applyChanges(root, changes) {
  const applied = [];
  try {
    for (const change of changes) {
      atomicReplace(root, change);
      applied.push(change);
    }
  } catch (error) {
    const failed = [];
    for (const change of applied.reverse()) {
      try {
        atomicReplace(root, { path: change.path, beforeSha256: digest(change.after), after: change.before });
      } catch { failed.push(change.path); }
    }
    if (failed.length) fail(error.message + " Não foi possível restaurar " + failed.join(", ") + ".");
    throw error;
  }
}
function changeFor(root, name, after) {
  const before = fs.readFileSync(safeFile(root, name), "utf8");
  return { path: name, before, after, beforeSha256: digest(before), afterSha256: digest(after) };
}
function publicChange(change) {
  return { path: change.path, beforeSha256: change.beforeSha256, afterSha256: change.afterSha256 };
}
module.exports = { rootDirectory, safeFile, applyChanges, changeFor, publicChange };
