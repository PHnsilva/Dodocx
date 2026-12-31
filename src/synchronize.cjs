"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { fail, object, text, identifier, strings, relativePath, validateHandoff, REGIONS } = require("./contract.cjs");
const { digest, recordHash, regionBlock, readRegion, replaceRegion, NAMES, documentRecord } = require("./regions.cjs");
const { convert, outputPath } = require("./formats.cjs");
const { resultDetails, validateDetails } = require("./result-details.cjs");
const { readDiagramContext, validateDiagramContext } = require("./diagram-context.cjs");
const { rootDirectory, safeFile, applyChanges, publicChange } = require("./safe-update.cjs");

const TYPES = {
  diagrams: { stage: "diagrams", required: ["diagram-source", "diagram-image"], optional: ["diagram-trace"] },
  planning: { stage: "planning", required: ["work-plan"], optional: ["work-result"] },
  wireframes: { stage: "prototype", required: ["prototype"], optional: ["prototype-preview"] }
};
function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch (error) { fail("JSON inválido, " + file + ". " + error.message); }
}
function readResult(root, item, sourceIds, handoff, projectId) {
  const type = TYPES[item.kind];
  const resultPath = relativePath(item.result, "Resultado da etapa");
  const resultFile = safeFile(root, resultPath);
  const bytes = fs.readFileSync(resultFile);
  if (item.resultSha256 !== undefined && item.resultSha256 !== digest(bytes)) fail("Resultado mudou após a preparação, " + resultPath + ".");
  const result = readJsonFile(resultFile);
  object(result, "Resultado");
  if (result.stage !== type.stage) fail("Etapa incompatível em " + resultPath + ".");
  text(result.validation, "Validação da etapa");
  if (!Array.isArray(result.outputs)) fail("Saídas da etapa inválidas.");
  const seen = new Set(), outputs = [], native = new Map();
  for (const output of result.outputs) {
    object(output, "Saída");
    if (output.kind === "review") continue;
    if (![...type.required, ...type.optional].includes(output.kind) || seen.has(output.kind)) {
      fail("Tipo de saída inválido ou repetido, " + output.kind + ".");
    }
    seen.add(output.kind);
    const filePath = relativePath(output.path, "Caminho da saída");
    const data = fs.readFileSync(safeFile(root, filePath));
    if (item.artifactSha256 !== undefined && item.artifactSha256[output.kind] !== digest(data)) {
      fail("Artefato mudou após a preparação, " + filePath + ".");
    }
    if (!data.length) fail("Saída vazia, " + filePath + ".");
    if (output.kind === "diagram-image" && (!/\.png$/i.test(filePath) ||
        !data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))) {
      fail("Imagem de diagrama inválida, " + filePath + ".");
    }
    if (["diagram-source", "diagram-trace", "work-plan", "work-result", "prototype"].includes(output.kind)) {
      if (!/\.json$/i.test(filePath)) fail("A saída deve ser JSON, " + filePath + ".");
      const parsed = object(readJsonFile(safeFile(root, filePath)), "Artefato " + filePath);
      const declaredProject = ["prototype", "diagram-trace"].includes(output.kind) || output.kind === "work-plan" && parsed.kind === "draftus-work-plan" ? (parsed.project?.id ?? parsed.context?.project?.id) : undefined;
      if (declaredProject && declaredProject !== projectId) fail("Projeto do artefato difere do manifesto, " + filePath + ".");
      native.set(output.kind, parsed);
    }
    outputs.push({ kind: output.kind, path: filePath, sha256: digest(data) });
  }
  for (const kind of type.required) if (!seen.has(kind)) fail("Saída obrigatória ausente, " + kind + ".");
  const refs = strings(item.sourceIds ?? [], "Fontes do resultado");
  refs.forEach((id) => {
    identifier(id, "Fonte do resultado");
    if (sourceIds && !sourceIds.has(id)) fail("Fonte desconhecida, " + id + ".");
  });
  if (handoff) {
    const known = { flowIds: new Set(handoff.uiFlows.map((x) => x.id)), useCaseIds: new Set(handoff.useCases.map((x) => x.id)),
      architectureIds: new Set(handoff.architecture.map((x) => x.id)),
      requirementIds: new Set(handoff.requirements.map((x) => x.id)), sourceIds: new Set(handoff.sources.map((x) => x.id)) };
    const traces = item.kind === "wireframes" ? (native.get("prototype").screens ?? []).map((screen) => screen.trace ?? {}) :
      item.kind === "diagrams" ? (native.get("diagram-trace")?.elements ?? []) : [];
    for (const trace of traces) for (const [key, ids] of Object.entries(known)) {
      for (const ref of strings(trace[key] ?? [], key)) if (!ids.has(ref)) fail("Referência desconhecida no artefato, " + ref + ".");
    }
  }
  const details = resultDetails(item.kind, native);
  const order = item.order ?? 0;
  if (!Number.isSafeInteger(order) || order < 0) fail("Ordem deve ser um inteiro não negativo.");
  const traceOutput = outputs.find((output) => output.kind === "diagram-trace");
  const trace = native.get("diagram-trace");
  if (trace?.image !== undefined) {
    const image = object(trace.image, "Imagem do rastreio");
    const imagePath = text(image.path, "Caminho da imagem").replace(/\\/g, "/");
    if (path.posix.isAbsolute(imagePath) || /^[A-Za-z]:/.test(imagePath)) fail("A imagem deve usar caminho relativo ao rastreio.");
    const resolved = relativePath(path.posix.normalize(path.posix.join(path.posix.dirname(traceOutput.path), imagePath)));
    const declared = outputs.find((output) => output.kind === "diagram-image");
    if (resolved !== declared?.path || image.sha256 !== declared.sha256) fail("Imagem difere do rastreio do diagrama.");
  }
  let diagramSummary;
  if (trace && handoff) {
    const categories = [["useCaseIds", "useCases", "name"], ["requirementIds", "requirements", "statement"],
      ["architectureIds", "architecture", "statement"]];
    const references = [];
    for (const [field, category, label] of categories) {
      const ids = new Set((trace.elements ?? []).flatMap(element => element[field] ?? []));
      for (const id of ids) {
        const entry = handoff[category].find(item => item.id === id);
        if (entry) references.push({ id, label: entry[label] });
      }
    }
    const questions = new Set((trace.openQuestions ?? []).filter(q => q.sharesSourceWithSelection === true).map(q => q.id));
    diagramSummary = { ...(typeof trace.diagram === "string" ? { type: trace.diagram } : {}), references,
      questions: handoff.openQuestions.filter(q => questions.has(q.id)).map(q => ({ id: q.id, label: q.question })) };
  }
  const contextDocument = traceOutput ? readDiagramContext(root, traceOutput.path, native.get("diagram-trace")) : undefined;
  return {
    id: identifier(item.id, "ID do resultado"), kind: item.kind, title: text(item.title, "Título do resultado"),
    revision: text(item.revision, "Revisão do resultado"), order, sourceIds: refs,
    result: resultPath, resultSha256: digest(bytes), outputs, details, ...(contextDocument ? { contextDocument } : {}),
    ...(diagramSummary ? { diagramSummary } : {})
  };
}
function validateStored(item, region, documentPath) {
  object(item, "Registro gerenciado");
  identifier(item.id, "ID gerenciado");
  if (item.kind !== region || !Number.isSafeInteger(item.order) || item.order < 0) fail("Registro gerenciado inválido.");
  text(item.title, "Título gerenciado"); text(item.revision, "Revisão gerenciada");
  strings(item.sourceIds, "Fontes gerenciadas").forEach((id) => identifier(id, "Fonte"));
  relativePath(item.result);
  if (!/^[a-f0-9]{64}$/.test(item.resultSha256)) fail("Hash gerenciado inválido.");
  if (!Array.isArray(item.outputs) || !item.outputs.length) fail("Saídas gerenciadas inválidas.");
  validateDetails(item.details);
  if (item.contextDocument !== undefined) {
    if (region !== "diagrams") fail("Contexto documental fora de diagramas.");
    validateDiagramContext(item.contextDocument, documentPath);
  }
  if (item.diagramSummary !== undefined) {
    if (region !== "diagrams") fail("Resumo fora de diagramas.");
    const summary = object(item.diagramSummary, "Resumo do diagrama");
    if (summary.type !== undefined) text(summary.type, "Tipo do diagrama");
    for (const list of [summary.references, summary.questions]) {
      if (!Array.isArray(list)) fail("Resumo do diagrama inválido.");
      for (const entry of list) { identifier(entry.id, "Referência"); text(entry.label, "Descrição"); }
    }
  }
  for (const output of item.outputs) {
    if (![...TYPES[region].required, ...TYPES[region].optional].includes(output.kind) ||
        !/^[a-f0-9]{64}$/.test(output.sha256)) fail("Saída gerenciada inválida.");
    relativePath(output.path);
  }
}
function makeChange(name, before, after) {
  return { path: name, before, after, beforeSha256: before === null ? null : digest(before), afterSha256: digest(after) };
}
function optionalFile(root, name) {
  try { return fs.readFileSync(safeFile(root, name)); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
function diagramSlug(title) {
  return title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "diagrama";
}
function diagramAssetName(root, index, record, state, counts, reserved) {
  const previous = Object.values(state.records).reverse().find((entry) => entry.id === record.id && entry.diagramIndex === index);
  const oldImage = previous?.outputs.find((output) => output.kind === "diagram-image");
  if (oldImage) return oldImage.path;
  const slug = diagramSlug(record.title), hash = digest(record.id);
  function available(name) {
    return !reserved.has(name.toLowerCase()) && optionalFile(root, name) === null;
  }
  const candidate = suffix => path.posix.join(path.posix.dirname(index), slug + suffix + ".png");
  const plain = candidate("");
  if (counts.get(slug) === 1 && available(plain)) return plain;
  for (let length = 8; length <= hash.length; length += 4) {
    const name = candidate("-" + hash.slice(0, length));
    if (available(name)) return name;
  }
  fail("Não foi possível escolher um nome livre para o diagrama " + record.id + ".");
}
function converterOptions(root, name, staged = new Map()) {
  return { resolveAsset(url) {
    let decoded;
    try { decoded = decodeURIComponent(url); } catch { fail("Referência de imagem inválida, " + url + "."); }
    const asset = relativePath(path.posix.normalize(path.posix.join(path.posix.dirname(name), decoded)), "Imagem");
    if (staged.has(asset)) return staged.get(asset);
    return fs.readFileSync(safeFile(root, asset));
  } };
}
function addCompanions(root, name, before, after, changes, conflicts, staged, createPdf = false) {
  for (const format of ["pdf", "docx", "html", "txt"]) {
    const companion = outputPath(name, format);
    let file;
    try { file = safeFile(root, companion); }
    catch (error) {
      if (error.code === "ENOENT") {
        if (format === "pdf" && createPdf) {
          try { changes.push(makeChange(companion, null, convert(after, format, converterOptions(root, name, staged)))); }
          catch (conversionError) { conflicts.push({ path: companion, message: conversionError.message }); }
        }
        continue;
      }
      conflicts.push({ path: companion, message: error.message }); continue;
    }
    try {
      const bytes = fs.readFileSync(file), expected = Buffer.from(convert(before, format, converterOptions(root, name)));
      if (!bytes.equals(expected)) {
        conflicts.push({ path: companion, message: "O arquivo não corresponde à versão gerada do Markdown. Preserve-o e revise a conversão." });
        continue;
      }
      const next = Buffer.from(convert(after, format, converterOptions(root, name, staged)));
      if (!bytes.equals(next)) changes.push(makeChange(companion, bytes, next));
    } catch (error) { conflicts.push({ path: companion, message: error.message }); }
  }
}
function synchronize(rootPath, manifest, options = {}) {
  const root = rootDirectory(rootPath);
  object(manifest, "Manifesto");
  if (manifest.version !== 1) fail("Versão do manifesto não suportada.");
  const projectId = identifier(manifest.projectId, "Projeto do manifesto");
  let sourceIds, handoff;
  if (options.handoff) {
    handoff = validateHandoff(options.handoff, { id: projectId }, true);
    sourceIds = new Set(handoff.sources.map((source) => source.id));
  }
  object(manifest.targets, "Destinos");
  if (!Array.isArray(manifest.results)) fail("Resultados devem ser uma lista.");
  const records = new Map(), replacements = new Map(), skipped = [], warnings = [];
  const ids = new Set();
  for (const item of manifest.results) {
    object(item, "Resultado");
    const id = identifier(item.id, "ID do resultado");
    if (ids.has(id)) fail("ID de resultado repetido, " + id + ".");
    ids.add(id);
    if (!REGIONS.includes(item.kind)) fail("Tipo de resultado desconhecido, " + item.kind + ".");
    if (!["approved", "pending", "rejected"].includes(item.approval)) fail("Aprovação inválida, " + id + ".");
    if (item.approval !== "approved") { skipped.push({ id, reason: item.approval }); continue; }
    if (item.replaces !== undefined) replacements.set(id, text(item.replaces, "Revisão substituída"));
    const record = readResult(root, item, sourceIds, handoff, projectId);
    if (!record.sourceIds.length) warnings.push({ id, message: "Origem sem IDs de fonte." });
    records.set(id, record);
  }
  if (!sourceIds) warnings.push({ message: "IDs de origem não conferidos contra uma passagem." });
  const targets = new Map(), targetNames = new Set();
  for (const [region, paths] of Object.entries(manifest.targets)) {
    if (!REGIONS.includes(region)) fail("Região de destino desconhecida, " + region + ".");
    for (const raw of strings(paths, "Destinos de " + region, 1)) {
      const name = relativePath(raw, "Destino");
      if (!/\.md$/i.test(name)) fail("Destino deve ser Markdown, " + name + ".");
      const key = name.toLowerCase();
      if (targetNames.has(key) && !targets.has(name)) fail("Destinos com diferenças apenas de maiúsculas.");
      targetNames.add(key);
      targets.set(name, [...(targets.get(name) ?? []), region]);
    }
  }
  // Perfis gerados mantêm o estado fora dos documentos, inclusive em sincronizações só de planejamento.
  const index = require("./profiles.cjs").DIAGRAM_INDEX;
  const profileBytes = optionalFile(root, ".mytools/perfil.json");
  const profile = profileBytes ? JSON.parse(profileBytes.toString("utf8")) : null;
  const indexed = Boolean(profile?.syncTargets);
  const hasDiagramIndex = Boolean(indexed && profile.syncTargets.diagrams?.includes(index) && optionalFile(root, index) !== null);
  const statePath = ".mytools/dodocx-sync.json";
  const stateBytes = indexed ? optionalFile(root, statePath) : null;
  const state = stateBytes ? JSON.parse(stateBytes.toString("utf8")) : { version: 1, records: {} };
  if (indexed && (state.version !== 1 || !state.records || typeof state.records !== "object" || Array.isArray(state.records))) fail("Estado de sincronização inválido.");
  if (indexed) {
    for (const [hash, entry] of Object.entries(state.records)) if (recordHash(entry) !== hash) fail("Registro externo de sincronização inválido.");
    if (hasDiagramIndex && Object.hasOwn(manifest.targets, "diagrams") && !targets.has(index)) targets.set(index, ["diagrams"]);
  }
  const diagramTargets = [...targets].filter(([, regions]) => regions.includes("diagrams")).map(([name]) => name);
  const contextTargets = manifest.contextTargets === undefined
    ? (hasDiagramIndex && diagramTargets.includes(index) ? [index] : diagramTargets.filter((name) => path.posix.basename(name).toLowerCase() !== "readme.md").sort())
    : strings(manifest.contextTargets, "Destinos do contexto").map((name) => relativePath(name, "Destino do contexto")).sort();
  if (new Set(contextTargets).size !== contextTargets.length) fail("Destinos do contexto repetidos.");
  if (contextTargets.some((name) => !diagramTargets.includes(name))) fail("Destino do contexto deve constar nos destinos de diagramas.");
  const assetChanges = [], reservedImages = new Set(), slugCounts = new Map();
  for (const record of records.values()) if (record.kind === "diagrams") {
    const slug = diagramSlug(record.title);
    slugCounts.set(slug, (slugCounts.get(slug) ?? 0) + 1);
  }
  for (const record of records.values()) {
    if (![...targets.values()].some((regions) => regions.includes(record.kind))) fail("Sem destino para " + record.kind + ".");
    if (record.contextDocument) record.contextDocument.targets = contextTargets;
    if (hasDiagramIndex && record.kind === "diagrams") {
      record.diagramIndex = index;
      const image = record.outputs.find((output) => output.kind === "diagram-image");
      const destination = diagramAssetName(root, index, record, state, slugCounts, reservedImages);
      if (reservedImages.has(destination.toLowerCase())) fail("Destino de imagem repetido, " + destination + ".");
      reservedImages.add(destination.toLowerCase());
      const bytes = fs.readFileSync(safeFile(root, image.path));
      const before = optionalFile(root, destination);
      if (before === null || digest(before) !== image.sha256) {
        if (before !== null) {
          const previous = Object.values(state.records).find((entry) => entry.id === record.id && entry.diagramIndex === index &&
            entry.outputs.some((output) => output.kind === "diagram-image" && output.path === destination && output.sha256 === digest(before)));
          if (!previous || replacements.get(record.id) !== previous.revision || record.revision === previous.revision) {
            fail("Imagem de destino alterada ou colisão, " + destination + ".");
          }
        }
        assetChanges.push(makeChange(destination, before, bytes));
      }
      image.path = destination;
    }
  }
  const changes = [...assetChanges], conflicts = [];
  const stagedAssets = new Map(assetChanges.map(change => [change.path, change.after]));
  const external = indexed ? { external: true, records: state.records } : {};
  for (const [name, regions] of targets) {
    const incoming = [...records.values()].filter((record) => regions.includes(record.kind));
    if (!incoming.length) continue;
    try {
      const before = fs.readFileSync(safeFile(root, name), "utf8");
      let after = before;
      for (const region of regions) {
        const additions = incoming.filter((record) => record.kind === region);
        if (!additions.length) continue;
        const current = readRegion(after, region, external);
        current.entries.forEach((entry) => validateStored(entry, region, name));
        const merged = new Map(current.entries.map((entry) => [entry.id, indexed ? entry : documentRecord(entry, name)]));
        for (const incomingRecord of additions) {
          const record = indexed ? incomingRecord : documentRecord(incomingRecord, name);
          const old = merged.get(record.id);
          if (old && old.revision === record.revision && JSON.stringify(old) !== JSON.stringify(record)) {
            const titleCorrection = indexed && record.kind === "diagrams" && record.diagramSummary?.type === "usecase" &&
              old.title === handoff?.project.name && record.title === "Casos de uso" &&
              JSON.stringify({ ...old, title: record.title }) === JSON.stringify(record);
            const { contextDocument: oldContext, ...oldBase } = old;
            const { contextDocument: newContext, ...newBase } = record;
            if (!titleCorrection && (oldContext || !newContext || JSON.stringify(oldBase) !== JSON.stringify(newBase))) {
              fail("Resultado " + record.id + " mudou sem nova revisão.");
            }
          }
          if (old && old.revision !== record.revision && replacements.get(record.id) !== old.revision) {
            fail("Informe a revisão substituída de " + record.id + " antes de atualizar.");
          }
          merged.set(record.id, record);
        }
        if (indexed) for (const entry of merged.values()) state.records[recordHash(entry)] = entry;
        after = replaceRegion(after, region, [...merged.values()], name, external);
      }
      if (after !== before) {
        changes.push(makeChange(name, before, after));
        if (!options.skipCompanions) addCompanions(root, name, before, after, changes, conflicts, stagedAssets, indexed && name === index);
      } else if (indexed && name === index && !options.skipCompanions && optionalFile(root, outputPath(name, "pdf")) === null) {
        addCompanions(root, name, before, after, changes, conflicts, stagedAssets, true);
      }
    } catch (error) { conflicts.push({ path: name, message: error.message }); }
  }
  if (indexed) {
    const next = JSON.stringify(state, null, 2) + "\n";
    if (Object.keys(state.records).length && (stateBytes === null || !stateBytes.equals(Buffer.from(next)))) changes.push(makeChange(statePath, stateBytes, next));
  }
  if (options.apply && !conflicts.length) applyChanges(root, changes);
  return { version: 1, projectId, applied: Boolean(options.apply && !conflicts.length), changes: changes.map(publicChange), conflicts, skipped, warnings };
}
function initialize(rootPath, file, regions, options = {}) {
  const root = rootDirectory(rootPath), name = relativePath(file, "Documento");
  if (!/\.md$/i.test(name)) fail("O documento deve ser Markdown.");
  const selected = strings(regions, "Regiões", 1);
  if (selected.some((region) => !REGIONS.includes(region))) fail("Região desconhecida.");
  const before = fs.readFileSync(safeFile(root, name), "utf8");
  let after = before;
  for (const region of selected) {
    const start = "<!-- dodocx:begin " + region, end = "<!-- dodocx:end " + region + " -->";
    if (after.includes(start) || after.includes(end)) { readRegion(after, region); continue; }
    after += (after.endsWith("\n") ? "\n" : "\n\n") + "## " + NAMES[region] + "\n\n" + regionBlock(region, [], name) + "\n";
  }
  const changes = after === before ? [] : [makeChange(name, before, after)];
  const conflicts = [];
  if (changes.length && !options.skipCompanions) addCompanions(root, name, before, after, changes, conflicts);
  if (options.apply && !conflicts.length) applyChanges(root, changes);
  return { applied: Boolean(options.apply && !conflicts.length), changes: changes.map(publicChange), conflicts };
}
module.exports = { synchronize, initialize, converterOptions };
