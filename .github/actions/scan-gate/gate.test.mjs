import assert from "node:assert/strict";
import { test } from "node:test";
import { findings, newOnes } from "./gate.mjs";

const rules = [
  { id: "rust/sql-injection", properties: { "security-severity": "8.8" }, defaultConfiguration: { level: "error" } },
  { id: "rust/weak-hash", properties: { "security-severity": "5.0" }, defaultConfiguration: { level: "error" } },
  { id: "rust/broken", defaultConfiguration: { level: "error" } },
  { id: "rust/style", defaultConfiguration: { level: "note" } },
];
const at = (ruleId, uri) => ({
  ruleId,
  message: { text: "why" },
  locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: 3 } } }],
});
// CodeQL puts its rules in an extension, not in the driver.
const sarif = (...results) => ({ runs: [{ tool: { driver: { name: "CodeQL" }, extensions: [{ rules }] }, results }] });
const judge = (known, ...results) => newOnes(findings(sarif(...results)), known).map((one) => `${one.rule} ${one.path}`);

test("a serious finding blocks", () => {
  assert.deepEqual(judge([], at("rust/sql-injection", "a.rs")), ["rust/sql-injection a.rs"]);
  assert.deepEqual(judge([], at("rust/broken", "a.rs")), ["rust/broken a.rs"]);
});
test("a lesser one does not", () => {
  assert.deepEqual(judge([], at("rust/weak-hash", "a.rs"), at("rust/style", "a.rs")), []);
});
test("one the default branch has does not, and a second in that file does", () => {
  const known = [{ rule: "rust/sql-injection", path: "a.rs" }];
  assert.deepEqual(judge(known, at("rust/sql-injection", "a.rs")), []);
  assert.equal(judge(known, at("rust/sql-injection", "a.rs"), at("rust/sql-injection", "a.rs")).length, 2);
});
test("a moved file is no new finding, a new file with its own is", () => {
  const known = [{ rule: "rust/sql-injection", path: "old.rs" }];
  assert.deepEqual(judge(known, at("rust/sql-injection", "new.rs")), []);
  assert.deepEqual(judge(known, at("rust/sql-injection", "old.rs"), at("rust/sql-injection", "new.rs")), [
    "rust/sql-injection new.rs",
  ]);
});
test("a rule that can't be read blocks", () => {
  assert.deepEqual(judge([], at("rust/unheard-of", "a.rs")), ["rust/unheard-of a.rs"]);
});
