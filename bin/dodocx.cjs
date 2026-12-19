#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { fail, validateHandoff, relativePath, strings } = require("../src/contract.cjs");
const { createPlan, checkRoute, jsonText } = require("../src/generate.cjs");
const { readJson, within, writeFiles } = require("../src/files.cjs");
const { reviewMarkdown } = require("../src/review.cjs");
const { TEMPLATES } = require("../src/templates.cjs");

const help = [
  "Dodocx · documentação local",
  "  node bin/dodocx.cjs templates [--json]",
  "  node bin/dodocx.cjs generate --input <arquivo.json|-> --out <pasta> [--handoff] [--flow <fluxo.json>] [--json]",
  "  node bin/dodocx.cjs validate <passagem.json> [--json]",
  "  node bin/dodocx.cjs review --input <arquivo.md> --out <relatorio.json> [--flow <fluxo.json>] [--json]",
  "A saída nunca substitui arquivos existentes. Use --input - para ler JSON da entrada padrão."
].join("\n");

function flags(args, values, switches) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (Object.hasOwn(result, key)) fail("Opção repetida " + key + ".");
    if (switches.includes(key)) result[key] = true;
    else if (values.includes(key)) {
      const value = args[++i];
      if (!value || value.startsWith("--")) fail("Falta o valor de " + key + ".");
      result[key] = value;
    } else fail("Opção desconhecida " + key + ".");
  }
  return result;
}
function readInput(input) {
  if (input !== "-") return readJson(input);
  try { return JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, "")); }
  catch (error) { fail("JSON inválido na entrada padrão. " + error.message); }
}
function report(result, json) {
  process.stdout.write((json ? JSON.stringify(result) : JSON.stringify(result, null, 2)) + "\n");
}
function main(args) {
  const [command, ...rest] = args;
  if (!command || command === "--help" || command === "-h") {
    process.stdout.write(help + "\n");
    return;
  }
  if (command === "templates") {
    const options = flags(rest, [], ["--json"]);
    report(TEMPLATES, options["--json"]);
    return;
  }
  if (command === "generate") {
    const options = flags(rest, ["--input", "--out", "--flow"], ["--handoff", "--json"]);
    if (!options["--input"] || !options["--out"]) fail(help);
    const input = readInput(options["--input"]);
    const flow = options["--flow"] ? readJson(options["--flow"]) : undefined;
    if (options["--flow"] && (!flow || typeof flow !== "object" || Array.isArray(flow))) fail("Fluxo deve ser um objeto.");
    const plan = createPlan(input, { handoff: options["--handoff"], flow });
    const outputRoot = path.resolve(options["--out"]);
    let root = outputRoot;
    let files = plan.files;
    if (flow) {
      root = path.dirname(path.resolve(options["--flow"]));
      files = plan.files.map((file) => ({
        ...file, path: relativePath(within(root, path.resolve(outputRoot, file.path)))
      }));
      const result = {
        stage: "docs",
        outputs: files.map(({ kind, path: filePath }) => ({ kind, path: filePath })),
        validation: "Estrutura, IDs, referências e dependências conferidos pelo Dodocx. Conteúdo semântico não verificado."
      };
      files.push({ path: "mytools-result-docs.json", content: jsonText(result), kind: "result" });
    }
    writeFiles(root, files);
    report({ outputs: files.map(({ kind, path: filePath }) => ({ kind, path: filePath })),
      handoff: plan.handoff, warnings: plan.warnings }, options["--json"]);
    return;
  }
  if (command === "validate") {
    const file = rest[0];
    if (!file || file.startsWith("--") || rest.slice(1).some((arg) => arg !== "--json") || rest.length > 2) fail(help);
    const handoff = validateHandoff(readJson(file));
    report({ valid: true, projectId: handoff.project.id, revision: handoff.revision }, rest.includes("--json"));
    return;
  }
  if (command === "review") {
    const options = flags(rest, ["--input", "--out", "--flow"], ["--json"]);
    if (!options["--input"] || !options["--out"] || !/\.json$/i.test(options["--out"])) fail(help);
    const output = path.resolve(options["--out"]);
    let root = path.dirname(output);
    let outputPath = path.basename(output);
    if (options["--flow"]) {
      const flow = readJson(options["--flow"]);
      checkRoute(flow, "review");
      root = path.dirname(path.resolve(options["--flow"]));
      const sourcePath = within(fs.realpathSync(root), fs.realpathSync(options["--input"]));
      const requested = [relativePath(flow.request.scope), ...strings(flow.request.inputFiles, "Arquivos de entrada").map((file) => relativePath(file))];
      if (!requested.some((file) => file.toLowerCase() === sourcePath.toLowerCase())) fail("O arquivo revisado não consta na solicitação do fluxo.");
      outputPath = relativePath(within(root, output));
    }
    const result = reviewMarkdown(options["--input"], root);
    const files = [{ path: outputPath, content: jsonText(result) }];
    if (options["--flow"]) {
      const record = { stage: "docs", outputs: [{ kind: "review", path: outputPath }],
        validation: "Revisão estrutural do Markdown com linhas e hash da fonte. Conteúdo semântico não verificado." };
      files.push({ path: "mytools-result-docs.json", content: jsonText(record) });
    }
    writeFiles(root, files);
    report({ report: options["--out"], findings: result.findings.length, sourceSha256: result.source.sha256 }, options["--json"]);
    return;
  }
  fail("Comando desconhecido.\n" + help);
}
try { main(process.argv.slice(2)); }
catch (error) {
  process.stderr.write("Erro: " + error.message + "\n");
  process.exitCode = 1;
}
