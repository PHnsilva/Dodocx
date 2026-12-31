"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createPlan } = require("../src/generate.cjs");
const { validateHandoff } = require("../src/contract.cjs");

function example() {
  const input = JSON.parse(fs.readFileSync(path.join(__dirname, "../examples/canonico.json"), "utf8"));
  input.scope = "Mod de jogo para Minecraft com animações.";
  input.requirements[0].statement = "Executar animações de ataque.";
  return input;
}
test("escopo opcional e fontes são validados na passagem", () => {
  const input = example();
  const plan = createPlan(input, { handoff: true });
  const passage = JSON.parse(plan.files.find(f => f.path === "passagem.json").content);
  assert.equal(passage.scope, input.scope); assert.deepEqual(passage.scopeSourceIds, ["SRC-01"]);
  for (const [key, value] of [["scope", null], ["scope", " "], ["scopeSourceIds", "SRC-01"],
    ["scopeSourceIds", ["SRC-99"]], ["scopeSourceIds", ["SRC-01", "SRC-01"]]]) {
    const invalid = structuredClone(passage); invalid[key] = value;
    assert.throws(() => validateHandoff(invalid), /Escopo|Fontes do escopo/);
  }
  delete passage.scope; delete passage.scopeSourceIds;
  assert.equal(validateHandoff(passage), passage);
});
test("saída real e reconstrução canônica preservam contexto para Nodiagramn", {
  skip: !process.env.DODOCX_NODIAGRAMN_DIR
}, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dodocx-escopo-"));
  function run(script, args) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", maxBuffer: 16000000 });
    assert.equal(result.status, 0, result.stderr || result.stdout); return result.stdout;
  }
  try {
    const input = example(), inputPath = path.join(root, "entrada.json");
    fs.writeFileSync(inputPath, JSON.stringify(input));
    const dodocx = path.resolve(__dirname, "../bin/dodocx.cjs"), nodia = path.join(process.env.DODOCX_NODIAGRAMN_DIR, "bin", "nodiagranm.js");
    const generated = path.join(root, "gerado"), rebuilt = path.join(root, "reconstruida.json");
    run(dodocx, ["generate", "--input", inputPath, "--out", generated, "--canonical", "--handoff", "--json"]);
    const passage = path.join(generated, "passagem.json");
    run(dodocx, ["rebuild", "--input", generated, "--out", rebuilt, "--json"]);
    const original = JSON.parse(fs.readFileSync(passage, "utf8"));
    assert.deepEqual(JSON.parse(fs.readFileSync(rebuilt, "utf8")), original);
    assert.equal(original.scope, input.scope);
    assert(!original.architecture.some(a => a.technologies?.length));
    for (const file of [passage, rebuilt]) {
      const suggestions = JSON.parse(run(nodia, ["model", "suggest-passage", file, "--limit", "3"]));
      const animation = suggestions.suggestions.find(s => s.capability === "game-animation");
      assert(animation); assert(animation.contextTerms.includes("minecraft"));
      assert(animation.matches.some(m => m.id === "RF-01" && m.sourceIds.includes("SRC-01")));
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
