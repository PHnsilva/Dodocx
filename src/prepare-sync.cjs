"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { fail, object, text, identifier, strings, relativePath } = require("./contract.cjs");
const { rootDirectory, safeFile } = require("./safe-update.cjs");
const { digest } = require("./regions.cjs");
const { synchronize } = require("./synchronize.cjs");

function jsonAt(root, name) {
  try { return JSON.parse(fs.readFileSync(safeFile(root, name), "utf8").replace(/^\uFEFF/, "")); }
  catch (error) { fail("Não foi possível ler " + name + ". " + error.message); }
}
function internalPath(name) {
  const value = relativePath(name);
  if (!value.startsWith(".mytools/") || !value.endsWith(".json")) fail("O manifesto deve ser um JSON dentro de .mytools/.");
  return value;
}
function discoverResults(root) {
  const found = [];
  let count = 0;
  function visit(folder, depth) {
    if (depth > 12) fail("A busca em .mytools excedeu a profundidade permitida. Informe --results.");
    const directory = path.join(root, ...folder.split("/"));
    const info = fs.lstatSync(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) fail("Diretório interno inválido, " + folder + ".");
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      if (++count > 10000) fail("A busca em .mytools excedeu o limite. Informe --results.");
      const name = folder + "/" + entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) visit(name, depth + 1);
      else if (entry.isFile() && name.toLowerCase().endsWith(".json")) {
        let value;
        try { value = JSON.parse(fs.readFileSync(safeFile(root, name), "utf8")); } catch { continue; }
        if (["diagrams", "planning", "prototype"].includes(value?.stage) && Array.isArray(value.outputs) && typeof value.validation === "string") found.push(name);
      }
    }
  }
  visit(".mytools", 0);
  return found;
}
function prepareSync(rootPath, resultPaths, handoff) {
  const root = rootDirectory(rootPath);
  const profile = object(jsonAt(root, ".mytools/perfil.json"), "Perfil gerado");
  const available = object(profile.syncTargets, "Destinos do perfil");
  const passage = handoff ?? jsonAt(root, ".mytools/passagem.json");
  let prior = {};
  try { prior = JSON.parse(fs.readFileSync(safeFile(root, ".mytools/dodocx-sync.json"), "utf8")).records; }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  let nextOrder = Math.max(-1, ...Object.values(prior ?? {}).map(entry => entry.order)
    .filter(order => Number.isSafeInteger(order) && order >= 0)) + 1;
  const targets = {}, results = [];
  for (const raw of strings(resultPaths ?? discoverResults(root), "Resultados", 1)) {
    const name = relativePath(raw), bytes = fs.readFileSync(safeFile(root, name));
    const result = object(JSON.parse(bytes.toString("utf8")), "Resultado");
    const kind = { diagrams: "diagrams", planning: "planning", prototype: "wireframes" }[result.stage];
    if (!kind || !Array.isArray(result.outputs)) fail("Resultado MyTools não reconhecido, " + name + ".");
    if (!available[kind]?.length) fail("O perfil não reservou destinos para " + kind + ".");
    targets[kind] = [...available[kind]];
    const artifacts = {}, native = {};
    for (const output of result.outputs) {
      if (output.kind === "review") continue;
      if (Object.hasOwn(artifacts, output.kind)) fail("Saída repetida, " + output.kind + ".");
      const file = relativePath(output.path), data = fs.readFileSync(safeFile(root, file));
      artifacts[output.kind] = digest(data);
      if (["diagram-trace", "work-plan", "prototype"].includes(output.kind)) native[output.kind] = JSON.parse(data.toString("utf8"));
    }
    const metadata = native[({ diagrams: "diagram-trace", planning: "work-plan", wireframes: "prototype" })[kind]];
    if (!metadata) fail("Falta a saída nativa com revisão e origem, " + name + ".");
    const revision = text(metadata.revision, "Revisão nativa");
    const title = text(kind === "diagrams" && metadata.diagram === "usecase" ? "Casos de uso" :
      metadata.title ?? (kind === "planning" ? "Plano de entregas" : kind === "wireframes" ? "Fluxos de interface" : undefined), "Título nativo");
    const sources = kind === "diagrams" ? (metadata.sources ?? []).map(s => s.id) :
      kind === "planning" ? (metadata.config?.issues ?? metadata.issues ?? []).flatMap(i => i.sourceIds ?? []) :
        (metadata.screens ?? []).flatMap(s => s.trace?.sourceIds ?? []);
    const id = ({ diagrams: "DG-", planning: "PL-", wireframes: "WF-" })[kind] + digest(kind + ":" + name).slice(0, 16);
    const previous = Object.values(prior ?? {}).reverse().find(entry => entry.id === id);
    results.push({ id, kind, title, revision, approval: "pending", sourceIds: [...new Set(sources)], order: previous?.order ?? nextOrder++,
      result: name, resultSha256: digest(bytes), artifactSha256: artifacts,
      ...(previous && previous.revision !== revision ? { replaces: previous.revision } : {}) });
  }
  const manifest = { version: 1, preparedBy: "dodocx", projectId: identifier(passage.project.id, "Projeto"), targets, results };
  const preview = synchronize(root, { ...manifest, results: results.map(r => ({ ...r, approval: "approved" })) }, { handoff: passage });
  if (preview.conflicts.length) fail("Prévia de sincronização com conflitos. " + JSON.stringify(preview.conflicts));
  return { manifest, preview };
}
function approveSync(rootPath, manifestPath, expectedHash, ids, authorize) {
  if (!authorize) fail("A aprovação exige autorização explícita com --authorize.");
  const root = rootDirectory(rootPath), name = internalPath(manifestPath);
  const bytes = fs.readFileSync(safeFile(root, name));
  if (!/^[a-f0-9]{64}$/.test(expectedHash) || digest(bytes) !== expectedHash) fail("O manifesto difere da prévia aprovada.");
  const manifest = object(JSON.parse(bytes.toString("utf8")), "Manifesto");
  if (manifest.preparedBy !== "dodocx" || manifest.version !== 1 || !Array.isArray(manifest.results)) fail("Manifesto não preparado pelo Dodocx.");
  const selected = new Set(strings(ids, "IDs aprovados", 1));
  for (const id of selected) if (!manifest.results.some(r => r.id === id && r.approval === "pending")) fail("Resultado pendente desconhecido, " + id + ".");
  for (const result of manifest.results) if (selected.has(result.id)) result.approval = "approved";
  const passage = jsonAt(root, ".mytools/passagem.json");
  const preview = synchronize(root, manifest, { handoff: passage });
  if (preview.conflicts.length) fail("A aprovação encontrou conflitos. " + JSON.stringify(preview.conflicts));
  return { manifest, preview };
}
module.exports = { prepareSync, approveSync, internalPath };
