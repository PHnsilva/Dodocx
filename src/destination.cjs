"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { fail, relativePath, text } = require("./contract.cjs");
const { rootDirectory, safeFile } = require("./safe-update.cjs");
const { writeFiles } = require("./files.cjs");
const { validateCostReview } = require("./cost-review.cjs");

function executable(name) {
  if (name !== "gh" || process.platform !== "win32") return name;
  const installed = path.join(os.homedir(), "AppData", "Local", "Programs", "GitHubCLI", "bin", "gh.exe");
  return fs.existsSync(installed) ? installed : name;
}
function run(name, args, cwd) {
  const result = spawnSync(executable(name), args, { cwd, encoding: "utf8", windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
  return { status: result.status, stdout: result.stdout || "", stderr: result.stderr || "", error: result.error?.message };
}
function checked(runner, name, args, cwd, label) {
  const result = runner(name, args, cwd);
  if (result.status !== 0) fail(label + " falhou" + (result.error ? ". Verifique a instalação de " + name : ". Verifique acesso e configuração de " + name) + ".");
  return result.stdout.trim();
}
function githubRepo(value) {
  const ssh = /^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(value);
  if (ssh) return validRepo(ssh[1]) ? ssh[1] : null;
  const match = /^(?:https|ssh):\/\/(?:git@)?github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(value);
  return match && validRepo(match[1]) ? match[1] : null;
}
function validRepo(value) {
  const [owner, repo] = value.split("/");
  return /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(owner) && repo !== "." && repo !== "..";
}
function branchName(name, root, runner) {
  text(name, "Branch");
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name) ||
      runner("git", ["check-ref-format", "refs/heads/" + name], root).status !== 0) fail("Nome de branch inválido.");
  return name;
}
function repository(location, runner = run) {
  const requested = path.resolve(location);
  const root = checked(runner, "git", ["--no-optional-locks", "rev-parse", "--show-toplevel"], requested, "Leitura do repositório");
  const real = rootDirectory(root);
  const branch = runner("git", ["--no-optional-locks", "symbolic-ref", "--quiet", "--short", "HEAD"], real);
  const head = runner("git", ["--no-optional-locks", "rev-parse", "--verify", "HEAD"], real);
  const defaultRef = runner("git", ["--no-optional-locks", "symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], real);
  const defaultBranch = defaultRef.status === 0 && defaultRef.stdout.trim().startsWith("refs/remotes/origin/") ? defaultRef.stdout.trim().slice(20) : null;
  const fetch = runner("git", ["remote", "get-url", "--all", "origin"], real);
  const push = runner("git", ["remote", "get-url", "--push", "--all", "origin"], real);
  const urls = (result) => result.status === 0 ? result.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
  const fetchUrls = urls(fetch), pushUrls = urls(push);
  const fetchRepo = fetchUrls.length === 1 ? githubRepo(fetchUrls[0]) : null;
  const pushRepo = pushUrls.length === 1 ? githubRepo(pushUrls[0]) : null;
  return { root: real, defaultBranch, branch: branch.status === 0 ? branch.stdout.trim() : null,
    head: head.status === 0 ? head.stdout.trim() : null,
    githubRepository: fetchRepo && pushRepo && fetchRepo.toLowerCase() === pushRepo.toLowerCase() ? fetchRepo : null };
}
function editableBranch(repo) {
  if (!repo.branch || ["main", "master", repo.defaultBranch?.toLowerCase()].includes(repo.branch.toLowerCase())) fail("Use uma branch de trabalho própria.");
  if (!repo.head) fail("O repositório precisa de um commit base.");
}
function enumerate(source) {
  const files = [];
  function walk(directory, prefix) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const name = prefix ? prefix + "/" + entry.name : entry.name;
      relativePath(name);
      const absolute = path.join(directory, entry.name);
      const stat = fs.lstatSync(absolute);
      if (stat.isSymbolicLink()) fail("Link não permitido na origem, " + name + ".");
      if (stat.isDirectory()) walk(absolute, name);
      else if (stat.isFile()) {
        if (!/(\.(md|pdf|docx|html|txt|json|png)|(^|\/)\.gitkeep)$/i.test(name)) fail("Tipo de arquivo não permitido, " + name + ".");
        files.push({ path: name, content: fs.readFileSync(safeFile(source, name)) });
      } else fail("Arquivo especial não permitido, " + name + ".");
    }
  }
  walk(source, "");
  if (!files.length) fail("A origem não contém arquivos.");
  return files;
}
function collision(root, name) {
  let target = root;
  for (const part of name.split("/")) {
    target = path.join(target, part);
    let stat;
    try { stat = fs.lstatSync(target); } catch (error) { if (error.code === "ENOENT") return false; throw error; }
    if (stat.isSymbolicLink() || !stat.isDirectory() && target !== path.join(root, ...name.split("/"))) return true;
  }
  return true;
}
function exportDocuments(sourcePath, repoPath, folder, options = {}) {
  const source = rootDirectory(sourcePath), repo = repository(repoPath, options.runner);
  const destination = relativePath(folder, "Pasta documental");
  const relative = path.relative(source, repo.root);
  if (!relative || !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)) {
    fail("A origem não pode conter o repositório de destino.");
  }
  const files = enumerate(source).map((file) => ({ ...file, path: destination + "/" + file.path }));
  const collisions = files.filter((file) => collision(repo.root, file.path)).map((file) => file.path);
  if (options.apply) {
    editableBranch(repo);
    if (collisions.length) fail("Há colisões no destino. Nenhum arquivo foi copiado.");
    writeFiles(repo.root, files);
  }
  return { applied: Boolean(options.apply), branch: repo.branch, head: repo.head, repository: repo.githubRepository,
    paths: files.map((file) => file.path), collisions, githubVisibility: "unverified" };
}
function verifyGithub(repo, options, runner) {
  if (!repo.githubRepository) fail("A origem e o destino de envio devem apontar ao mesmo repositório github.com.");
  const account = checked(runner, "gh", ["api", "--hostname", "github.com", "user", "--jq", ".login"], repo.root, "Identidade GitHub");
  const raw = checked(runner, "gh", ["repo", "view", "github.com/" + repo.githubRepository, "--json",
    "nameWithOwner,visibility,viewerPermission,defaultBranchRef"], repo.root, "Leitura do destino GitHub");
  let info;
  try { info = JSON.parse(raw); } catch { fail("Resposta do repositório GitHub inválida."); }
  if (info.nameWithOwner?.toLowerCase() !== repo.githubRepository.toLowerCase()) fail("O destino GitHub retornado difere da origem.");
  if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(account) || !["PUBLIC", "PRIVATE", "INTERNAL"].includes(info.visibility) || !info.defaultBranchRef?.name) fail("Identidade ou visibilidade GitHub não confirmada.");
  if (!["WRITE", "MAINTAIN", "ADMIN"].includes(info.viewerPermission)) fail("A conta GitHub não tem permissão de escrita no destino.");
  if (options.expectedAccount && account.toLowerCase() !== options.expectedAccount.toLowerCase()) fail("A conta GitHub difere da esperada.");
  if (options.expectedRepo && info.nameWithOwner.toLowerCase() !== options.expectedRepo.toLowerCase()) fail("O repositório GitHub difere do esperado.");
  if (options.expectedVisibility && info.visibility !== options.expectedVisibility.toUpperCase()) fail("A visibilidade GitHub difere da esperada.");
  return { account, repository: info.nameWithOwner, visibility: info.visibility, defaultBranch: info.defaultBranchRef?.name };
}
function publish(repoPath, options = {}) {
  const runner = options.runner || run, repo = repository(repoPath, runner);
  const report = { branch: repo.branch, head: repo.head, repository: repo.githubRepository, github: null, published: false };
  if (!options.verifyGithub && !options.authorize) return report;
  if (!options.authorize) { report.github = verifyGithub(repo, options, runner); return report; }
  editableBranch(repo);
  if (!options.expectedAccount || !options.expectedRepo || !options.expectedVisibility ||
      !options.branch || !options.base || !options.title || !options.bodyFile || !options.expectedHead || !options.costReview) {
    fail("Envio exige conta, repositório, visibilidade, branch, commit, base, título, descrição e revisão de custos.");
  }
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(options.expectedHead) || repo.head.toLowerCase() !== options.expectedHead.toLowerCase()) fail("O commit difere do esperado.");
  const costReview = validateCostReview(path.resolve(options.costReview), options);
  const github = verifyGithub(repo, options, runner);
  report.github = github;
  report.costReview = costReview;
  branchName(options.branch, repo.root, runner); branchName(options.base, repo.root, runner);
  if (repo.branch !== options.branch || repo.branch === options.base || repo.branch === github.defaultBranch) {
    fail("A branch de trabalho deve corresponder à esperada e ser diferente da base e da branch padrão.");
  }
  if (!/^(PUBLIC|PRIVATE|INTERNAL)$/.test(options.expectedVisibility.toUpperCase())) fail("Visibilidade esperada inválida.");
  const body = path.resolve(options.bodyFile);
  if (!fs.statSync(body).isFile() || !fs.readFileSync(body, "utf8").trim()) fail("Descrição do PR vazia.");
  if (checked(runner, "git", ["--no-optional-locks", "status", "--porcelain=v1", "--untracked-files=all"], repo.root, "Estado Git")) {
    fail("Registre as alterações locais antes de enviar o commit da branch.");
  }
  const remote = "repos/" + github.repository + "/branches/";
  checked(runner, "gh", ["api", "--hostname", "github.com", remote + encodeURIComponent(options.base), "--jq", ".name"], repo.root, "Leitura da base");
  const protection = runner("gh", ["api", "--hostname", "github.com", remote + encodeURIComponent(repo.branch), "--jq", ".protected"], repo.root);
  if (protection.status === 0 ? protection.stdout.trim() !== "false" : !/HTTP 404\b/.test(protection.stderr)) {
    fail("Não foi possível confirmar que a branch de destino está livre de proteção.");
  }
  const prs = checked(runner, "gh", ["pr", "list", "--repo", "github.com/" + github.repository, "--head", repo.branch,
    "--state", "open", "--json", "url,baseRefName"], repo.root, "Consulta de PRs");
  let open;
  try { open = JSON.parse(prs); } catch { fail("Resposta da consulta de PRs inválida."); }
  if (!Array.isArray(open) || open.length) fail("Já existe PR aberto para esta branch ou a consulta é inválida.");
  const current = repository(repo.root, runner);
  if (current.head !== repo.head || current.branch !== repo.branch || current.githubRepository !== repo.githubRepository) {
    fail("O repositório mudou durante a verificação.");
  }
  const gh = executable("gh").replace(/\\/g, "/");
  const helper = "!\"" + gh + "\" auth git-credential";
  checked(runner, "git", ["-c", "credential.helper=", "-c", "credential.helper=" + helper, "-c", "push.followTags=false",
    "push", "--no-follow-tags", "https://github.com/" + github.repository + ".git", "HEAD:refs/heads/" + repo.branch], repo.root, "Envio da branch");
  const pr = runner("gh", ["pr", "create", "--repo", "github.com/" + github.repository, "--base", options.base,
    "--head", repo.branch, "--title", options.title, "--body-file", body], repo.root);
  if (pr.status !== 0) fail("A branch foi enviada, mas a criação do PR falhou. Confira o GitHub antes de tentar novamente.");
  return { ...report, published: true, pullRequest: pr.stdout.trim() };
}
module.exports = { githubRepo, repository, exportDocuments, publish };
