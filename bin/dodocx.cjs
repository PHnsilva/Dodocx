#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline/promises");
const { fail, object, validateHandoff, relativePath, strings } = require("../src/contract.cjs");
const { createPlan, checkRoute, jsonText } = require("../src/generate.cjs");
const { readJson, within, writeFiles } = require("../src/files.cjs");
const { reviewMarkdown } = require("../src/review.cjs");
const { readMarkdown } = require("../src/read-markdown.cjs");
const { rebuildPassage } = require("../src/canonical.cjs");
const { TEMPLATES } = require("../src/templates.cjs");
const { interviewWithTranscript, prepareAnswers } = require("../src/interview.cjs");
const { synchronize, initialize, converterOptions } = require("../src/synchronize.cjs");
const { prepareSync, approveSync, internalPath } = require("../src/prepare-sync.cjs");
const { rootDirectory, safeFile } = require("../src/safe-update.cjs");
const { digest } = require("../src/regions.cjs");
const { convert } = require("../src/formats.cjs");
const { exportDocuments, publish } = require("../src/destination.cjs");

const help = [
  "Dodocx · documentação local",
  "  templates [--json]",
  "  interview --out <entrada.json> [--answers <respostas.json|->] [--answers-out <arquivo.json>] [--json]",
  "  preview --input <entrada.json|-> [--formats md,pdf] [--handoff] [--canonical] [--flow <fluxo.json>] [--json]",
  "  generate --input <entrada.json|-> --out <pasta> [--formats md,pdf] [--handoff] [--canonical] [--flow <fluxo.json>] [--json]",
  "  validate <passagem.json> [--json]",
  "  convert --input <arquivo.md> --out <arquivo.pdf|docx|html|txt|md> [--root <projeto>] [--json]",
  "  review --input <arquivo.md> --out <relatorio.json> [--flow <fluxo.json>] [--json]",
  "  read --input <arquivo.md> [--json]",
  "  rebuild --input <pasta-canônica> --out <passagem.json> [--json]",
  "  init-regions --root <pasta> --file <arquivo.md> --regions diagrams,planning,wireframes [--apply] [--skip-companions] [--json]",
  "  sync --root <pasta> --manifest <resultados.json> [--handoff <passagem.json>] [--apply] [--skip-companions] [--json]",
  "  sync-prepare --root <pasta> [--results <caminhos-relativos-separados-por-vírgula>] --out <.mytools/arquivo.json> [--json]",
  "  sync-approve --root <pasta> --manifest <.mytools/arquivo.json> --expected-sha256 <hash> --ids <IDs> --out <.mytools/arquivo.json> --authorize [--json]",
  "  export --from <pasta> --repo <repositório> --folder <pasta-relativa> [--apply] [--json]",
  "  publish --repo <repositório> [--verify-github] [--authorize --expected-account <conta> --expected-repo <owner/repo>",
  "          --expected-visibility <PUBLIC|PRIVATE|INTERNAL> --expected-head <commit> --branch <branch> --base <base> --title <título> --body-file <arquivo> --cost-review <arquivo>] [--json]",
  "Sem --apply ou --authorize, as operações correspondentes mostram apenas uma prévia."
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
function list(value) { return value.split(",").map((item) => item.trim()).filter(Boolean); }
function planOptions(options, preview) {
  let flow;
  if (options["--flow"]) flow = object(readJson(options["--flow"]), "Fluxo");
  return { preview, handoff: options["--handoff"], canonical: options["--canonical"], flow,
    formats: options["--formats"] ? list(options["--formats"]) : undefined, profile: options["--profile"], technologyCatalog: options["--technology-catalog"], iconRenderer: options["--icon-renderer"] };
}
function planReport(plan) {
  return { outputs: plan.files.map(({ kind, path: filePath }) => ({ kind, path: filePath })),
    handoff: plan.handoff, cards: plan.cards, warnings: plan.warnings, ...(plan.profile ? { profile: plan.profile } : {}) };
}
function saveSingleDirectory(output, extra, content, extraContent = content) {
  const out = path.resolve(output), root = path.dirname(out);
  const files = [{ path: path.basename(out), content }];
  if (extra) {
    const second = path.resolve(extra);
    if (path.dirname(second).toLowerCase() !== root.toLowerCase()) fail("As respostas e a entrada devem ficar na mesma pasta.");
    files.push({ path: path.basename(second), content: extraContent });
  }
  writeFiles(root, files);
}
async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === "--help" || command === "-h") { process.stdout.write(help + "\n"); return; }
  if (command === "read") {
    const options = flags(rest, ["--input"], ["--json"]);
    if (!options["--input"]) fail(help);
    report(readMarkdown(options["--input"]), options["--json"]); return;
  }
  if (command === "rebuild") {
    const options = flags(rest, ["--input", "--out"], ["--json"]);
    if (!options["--input"] || !options["--out"] || !/\.json$/i.test(options["--out"])) fail(help);
    const handoff = rebuildPassage(options["--input"]);
    saveSingleDirectory(options["--out"], null, jsonText(handoff));
    report({ output: options["--out"], projectId: handoff.project.id, revision: handoff.revision }, options["--json"]); return;
  }
  if (command === "templates") {
    const options = flags(rest, [], ["--json"]);
    report(TEMPLATES, options["--json"]); return;
  }
  if (command === "interview") {
    const options = flags(rest, ["--out", "--answers", "--answers-out"], ["--json"]);
    if (!options["--out"]) fail(help);
    let answers, transcript, answersOut = options["--answers-out"];
    if (options["--answers"]) answers = readInput(options["--answers"]);
    else {
      if (!process.stdin.isTTY || !process.stderr.isTTY) fail("Use --answers com JSON ou execute a entrevista em um terminal.");
      const out = path.resolve(options["--out"]);
      answersOut ??= path.join(path.dirname(out), path.basename(out, path.extname(out)) + ".respostas.json");
      const terminal = createInterface({ input: process.stdin, output: process.stderr });
      try {
        const interview = await interviewWithTranscript((question) => terminal.question(question + " > "));
        answers = interview.input; transcript = interview.transcript;
      } catch (error) {
        if (error.transcript) {
          try { saveSingleDirectory(answersOut, null, jsonText(error.transcript)); }
          catch (saveError) { error.message += " Não foi possível salvar as respostas. " + saveError.message; }
        }
        throw error;
      } finally { terminal.close(); }
    }
    const prepared = prepareAnswers(answers);
    saveSingleDirectory(options["--out"], answersOut, prepared.content, transcript ? jsonText(transcript) : prepared.content);
    report({ input: options["--out"], ...(answersOut ? { answers: answersOut } : {}), cards: prepared.plan.cards, warnings: prepared.plan.warnings }, options["--json"]); return;
  }
  if (command === "generate" || command === "preview") {
    const preview = command === "preview";
    const values = ["--input", "--flow", "--formats", "--profile", "--technology-catalog", "--icon-renderer", ...(preview ? [] : ["--out"])];
    const options = flags(rest, values, ["--handoff", "--canonical", "--json"]);
    if (!options["--input"] || !preview && !options["--out"]) fail(help);
    const plan = createPlan(readInput(options["--input"]), planOptions(options, preview));
    if (preview) { report(planReport(plan), options["--json"]); return; }
    const outputRoot = path.resolve(options["--out"]);
    let root = outputRoot, files = plan.files;
    if (options["--flow"]) {
      root = path.dirname(path.resolve(options["--flow"]));
      files = plan.files.map((file) => ({ ...file, path: relativePath(within(root, path.resolve(outputRoot, file.path))) }));
      const result = { stage: "docs", outputs: files.filter((file) => ["documentation", "handoff"].includes(file.kind)).map(({ kind, path: filePath }) => ({ kind, path: filePath })),
        validation: "Estrutura, IDs, referências e dependências conferidos pelo Dodocx. Conteúdo semântico não verificado." };
      files.push({ path: "mytools-result-docs.json", content: jsonText(result), kind: "result" });
    }
    writeFiles(root, files);
    report({ ...planReport({ ...plan, files }), handoff: plan.handoff }, options["--json"]); return;
  }
  if (command === "convert") {
    const options = flags(rest, ["--input", "--out", "--root"], ["--json"]);
    if (!options["--input"] || !options["--out"]) fail(help);
    const source = path.resolve(options["--input"]), root = rootDirectory(options["--root"] || path.dirname(source));
    const name = relativePath(within(root, source));
    if (!/\.md$/i.test(name)) fail("A entrada da conversão deve ser Markdown.");
    const output = path.resolve(options["--out"]), format = path.extname(output).slice(1).toLowerCase();
    if (!["md", "pdf", "docx", "html", "txt"].includes(format)) fail("Formato de saída desconhecido.");
    const markdown = fs.readFileSync(safeFile(root, name), "utf8");
    const content = convert(markdown, format, converterOptions(root, name));
    writeFiles(path.dirname(output), [{ path: path.basename(output), content }]);
    report({ output: options["--out"], format, sourceSha256: digest(markdown) }, options["--json"]); return;
  }
  if (command === "validate") {
    const file = rest[0];
    if (!file || file.startsWith("--") || rest.slice(1).some((arg) => arg !== "--json") || rest.length > 2) fail(help);
    const handoff = validateHandoff(readJson(file));
    report({ valid: true, projectId: handoff.project.id, revision: handoff.revision }, rest.includes("--json")); return;
  }
  if (command === "review") {
    const options = flags(rest, ["--input", "--out", "--flow"], ["--json"]);
    if (!options["--input"] || !options["--out"] || !/\.json$/i.test(options["--out"])) fail(help);
    const output = path.resolve(options["--out"]);
    let root = path.dirname(output), outputPath = path.basename(output);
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
    report({ report: options["--out"], findings: result.findings.length, sourceSha256: result.source.sha256 }, options["--json"]); return;
  }
  if (command === "sync-prepare" || command === "sync-approve") {
    const preparing = command === "sync-prepare";
    const options = flags(rest, preparing ? ["--root", "--results", "--out"] :
      ["--root", "--manifest", "--expected-sha256", "--ids", "--out"], ["--authorize", "--json"]);
    if (!options["--root"] || !options["--out"] || (!preparing &&
      (!options["--manifest"] || !options["--expected-sha256"] || !options["--ids"]))) fail(help);
    if (preparing && options["--authorize"]) fail("A preparação não aprova resultados.");
    const root = rootDirectory(options["--root"]), output = internalPath(options["--out"]);
    const result = preparing ? prepareSync(root, options["--results"] ? list(options["--results"]) : undefined) :
      approveSync(root, options["--manifest"], options["--expected-sha256"], list(options["--ids"]), options["--authorize"]);
    const content = jsonText(result.manifest);
    writeFiles(root, [{ path: output, content }]);
    report({ output, manifestSha256: digest(content), results: result.manifest.results.map(({ id, title, revision, approval }) =>
      ({ id, title, revision, approval })), preview: result.preview, requiresApproval: preparing }, options["--json"]); return;
  }
  if (command === "sync" || command === "init-regions") {
    const isSync = command === "sync";
    const options = flags(rest, isSync ? ["--root", "--manifest", "--handoff"] : ["--root", "--file", "--regions"],
      ["--apply", "--skip-companions", "--json"]);
    if (!options["--root"] || (isSync ? !options["--manifest"] : !options["--file"] || !options["--regions"])) fail(help);
    const settings = { apply: options["--apply"], skipCompanions: options["--skip-companions"] };
    if (options["--handoff"]) settings.handoff = object(readJson(options["--handoff"]), "Passagem");
    const result = isSync ? synchronize(options["--root"], readJson(options["--manifest"]), settings) :
      initialize(options["--root"], options["--file"], list(options["--regions"]), settings);
    report(result, options["--json"]);
    if (result.conflicts.length) process.exitCode = 2;
    return;
  }
  if (command === "export") {
    const options = flags(rest, ["--from", "--repo", "--folder"], ["--apply", "--json"]);
    if (!options["--from"] || !options["--repo"] || !options["--folder"]) fail(help);
    const result = exportDocuments(options["--from"], options["--repo"], options["--folder"], { apply: options["--apply"] });
    report(result, options["--json"]);
    if (result.collisions.length) process.exitCode = 2;
    return;
  }
  if (command === "publish") {
    const options = flags(rest, ["--repo", "--expected-account", "--expected-repo", "--expected-visibility", "--expected-head", "--branch",
      "--base", "--title", "--body-file", "--cost-review"], ["--verify-github", "--authorize", "--json"]);
    if (!options["--repo"]) fail(help);
    const result = publish(options["--repo"], { verifyGithub: options["--verify-github"], authorize: options["--authorize"],
      expectedAccount: options["--expected-account"], expectedRepo: options["--expected-repo"],
      expectedVisibility: options["--expected-visibility"], expectedHead: options["--expected-head"], branch: options["--branch"], base: options["--base"],
      title: options["--title"], bodyFile: options["--body-file"], costReview: options["--cost-review"] });
    report(result, options["--json"]); return;
  }
  fail("Comando desconhecido.\n" + help);
}
main(process.argv.slice(2)).catch((error) => {
  process.stderr.write("Erro: " + error.message + "\n");
  process.exitCode = 1;
});
