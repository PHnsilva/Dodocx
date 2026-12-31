"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { createHash } = require("node:crypto");
const { fail, object } = require("./contract.cjs");

function inside(root, relative) {
  if (typeof relative !== "string" || path.isAbsolute(relative) || relative.split(/[\\/]/).includes("..")) fail("Caminho inválido no catálogo.");
  const file = fs.realpathSync(path.join(root, relative)), rel = path.relative(root, file);
  if (!rel || rel.startsWith(".." + path.sep) || rel === ".." || path.isAbsolute(rel)) fail("Arquivo fora do catálogo.");
  return file;
}
function key(name) { return name.trim().toLowerCase().normalize("NFKC"); }
function loadCatalog(file) {
  const location = fs.realpathSync(file);
  const catalog = object(JSON.parse(fs.readFileSync(location, "utf8").replace(/^\uFEFF/, "")), "Catálogo");
  const { version, pathBase, technologies, attribution, revision } = catalog;
  if (version !== 1 || pathBase !== "nodiagramn-root" || !Array.isArray(technologies) || !attribution) fail("Contrato de catálogo não suportado.");
  const digest = createHash("sha256").update(JSON.stringify({ version, pathBase, technologies, attribution })).digest("hex");
  if (digest !== revision) fail("Revisão do catálogo divergente.");
  const ids = new Set(), names = new Map();
  for (const item of technologies) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id) || typeof item.name !== "string" || ids.has(item.id)) fail("Referência de tecnologia inválida.");
    ids.add(item.id);
    const name = key(item.name);
    names.set(name, [...(names.get(name) ?? []), item]);
  }
  return { catalog, names, root: fs.realpathSync(path.dirname(path.dirname(location))) };
}
function resolveTechnologies(technologies, options = {}) {
  const entries = [], warnings = [], files = [], attributions = [], notices = new Set();
  if (!options.catalog) return { entries: technologies, files, attributions,
    warnings: technologies.map(t => ({ code: "technology_catalog_not_configured", name: t.name })) };
  const { catalog, names, root } = loadCatalog(options.catalog);
  let Resvg;
  for (const tech of technologies) {
    const matches = names.get(key(tech.name)) ?? [];
    if (matches.length !== 1) {
      entries.push(tech); warnings.push({ code: "technology_reference_not_found_or_ambiguous", name: tech.name }); continue;
    }
    const ref = matches[0], icon = ref.icon, terms = icon && catalog.attribution[icon.source];
    const entry = { ...tech, referenceId: ref.id };
    // Somente Devicon tem licença MIT e aviso local verificável neste adaptador.
    if (!icon || icon.source !== "devicon" || terms?.license !== "MIT" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(icon.id)) {
      entries.push(entry); warnings.push({ code: "icon_unavailable_or_terms_unverified", name: tech.name }); continue;
    }
    if (!Resvg) {
      try {
        const rendererRoot = options.renderer ? fs.realpathSync(options.renderer) : root;
        Resvg = createRequire(inside(rendererRoot, "package.json"))("@resvg/resvg-js").Resvg;
      } catch {
        entries.push(entry); warnings.push({ code: "icon_renderer_unavailable", name: tech.name }); continue;
      }
    }
    const svg = fs.readFileSync(inside(root, icon.file));
    const notice = fs.readFileSync(inside(root, "third_party/DEVICON-LICENSE.txt"));
    if (!notice.toString("utf8").includes("Permission is hereby granted")) fail("Aviso MIT do catálogo inválido.");
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 32 } }).render().asPng();
    const noticeName = "devicon-MIT.txt";
    if (!files.some(f => f.path === "docs/ativos/tecnologias/" + icon.id + ".png"))
      files.push({ kind: "asset", path: "docs/ativos/tecnologias/" + icon.id + ".png", content: png });
    if (!notices.has(noticeName)) {
      files.push({ kind: "notice", path: ".mytools/licencas/" + noticeName, content: notice }); notices.add(noticeName);
    }
    entries.push({ ...entry, iconId: icon.id, iconScope: icon.scope });
    attributions.push({ id: icon.id, name: tech.name, scope: icon.scope, version: terms.version,
      license: terms.license, licenseUrl: terms.licenseUrl, sourceUrl: terms.sourceUrl, noticeName });
  }
  return { entries, warnings, files, attributions, catalogRevision: catalog.revision };
}
module.exports = { resolveTechnologies, loadCatalog };
