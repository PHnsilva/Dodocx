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
function newTarget(root, relative) {
  const parts = relativePath(relative).split("/");
  let target = root;
  for (const part of parts.slice(0, -1)) {
    target = path.join(target, part);
    try { fs.mkdirSync(target); } catch (error) { if (error.code !== "EEXIST") throw error; }
    const info = fs.lstatSync(target);
    if (!info.isDirectory() || info.isSymbolicLink()) fail("Diretório de destino inválido, " + relative + ".");
  }
  return path.join(target, parts.at(-1));
}
function atomicReplace(root, change) {
  const creating = change.beforeSha256 === null;
  const target = creating ? newTarget(root, change.path) : safeFile(root, change.path);
  if (!creating && digest(fs.readFileSync(target)) !== change.beforeSha256) fail("O arquivo mudou após a prévia, " + change.path + ".");
  const mode = creating ? 0o666 : fs.statSync(target).mode;
  const temporary = path.join(path.dirname(target), ".dodocx-" + randomBytes(12).toString("hex") + ".tmp");
  let created = false;
  try {
    const fd = fs.openSync(temporary, "wx", mode);
    created = true;
    try { fs.writeFileSync(fd, change.after, "utf8"); } finally { fs.closeSync(fd); }
    if (creating) {
      fs.linkSync(temporary, target);
    } else {
      if (digest(fs.readFileSync(safeFile(root, change.path))) !== change.beforeSha256) {
        fail("O arquivo mudou durante a atualização, " + change.path + ".");
      }
      fs.renameSync(temporary, target);
      created = false;
    }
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
        if (change.beforeSha256 === null) {
          const target = safeFile(root, change.path);
          if (digest(fs.readFileSync(target)) !== digest(change.after)) fail("O arquivo mudou durante a restauração.");
          fs.unlinkSync(target);
        } else atomicReplace(root, { path: change.path, beforeSha256: digest(change.after), after: change.before });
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
