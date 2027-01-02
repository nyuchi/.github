// Reads the results of a CodeQL run from its SARIF files and decides whether they may merge.
//
// In a merge queue the results can't be uploaded first and judged by GitHub after: the queue's
// branch is deleted as soon as it merges. So the judgement is made here, by the rule GitHub's own
// "CodeQL" check has as its default. These block:
//
//   a security finding of high or critical severity (security-severity 7.0 and up)
//   any other finding of level "error"
//
// A finding that the default branch already has, open or dismissed, does not block, and neither
// does one dismissed on this pull request. SARIF and the alerts API share no id, so findings are
// counted: one blocks when its file has more of its rule than the known alerts for that file, and
// the repository has more of that rule than all known alerts. A moved file is then no new finding.
//
// No SARIF file, or no answer about the known alerts, is a failure, never a pass.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Every finding in a parsed SARIF file, with what is needed to judge it. */
export function findings(sarif) {
  const out = [];
  for (const run of sarif.runs ?? []) {
    const parts = [run.tool?.driver, ...(run.tool?.extensions ?? [])].filter(Boolean);
    const rules = new Map(parts.flatMap((part) => (part.rules ?? []).map((rule) => [rule.id, rule])));
    for (const result of run.results ?? []) {
      const id = result.ruleId ?? result.rule?.id;
      const rule = rules.get(id);
      const place = result.locations?.[0]?.physicalLocation;
      const severity = Number.parseFloat(rule?.properties?.["security-severity"] ?? "");
      const level = result.level ?? rule?.defaultConfiguration?.level ?? "warning";
      out.push({
        rule: id ?? "unknown rule",
        path: place?.artifactLocation?.uri ?? "",
        line: place?.region?.startLine ?? 1,
        message: result.message?.text ?? "",
        // A rule that can't be read is taken as serious.
        blocks: !rule || (Number.isNaN(severity) ? level === "error" : severity >= 7),
      });
    }
  }
  return out;
}

const tally = (items, key) => {
  const counts = new Map();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
};

/** The findings that block: serious, and more of them than are known. */
export function newOnes(found, known) {
  const serious = found.filter((finding) => finding.blocks);
  const file = (item) => `${item.rule}\n${item.path}`;
  const rule = (item) => item.rule;
  const [foundFile, foundRule] = [tally(serious, file), tally(serious, rule)];
  const [knownFile, knownRule] = [tally(known, file), tally(known, rule)];
  return serious.filter(
    (finding) =>
      foundFile.get(file(finding)) > (knownFile.get(file(finding)) ?? 0) &&
      foundRule.get(rule(finding)) > (knownRule.get(rule(finding)) ?? 0),
  );
}

export function sarifFiles(folder) {
  const files = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) files.push(...sarifFiles(path));
    else if (name.endsWith(".sarif")) files.push(path);
  }
  return files;
}

function alerts(query) {
  const text = execFileSync(
    "gh",
    [
      "api",
      "--paginate",
      `repos/${process.env.REPO}/code-scanning/alerts?tool_name=CodeQL&per_page=100&${query}`,
      "--jq",
      ".[] | {rule: .rule.id, path: .most_recent_instance.location.path, state} | tojson",
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function main() {
  const files = sarifFiles(process.env.SARIF);
  if (files.length === 0) throw new Error("the scan left no results file");
  const found = files.flatMap((path) => findings(JSON.parse(readFileSync(path, "utf8"))));
  const known = alerts(`ref=refs/heads/${process.env.BRANCH}`).filter((alert) => alert.state !== "fixed");
  // In a queue, what was dismissed on the pull request.
  const pull = /\/pr-(\d+)-/.exec(process.env.REF ?? "")?.[1];
  if (pull) known.push(...alerts(`pr=${pull}&state=dismissed`));
  if (process.env.GITHUB_OUTPUT && pull) writeFileSync(process.env.GITHUB_OUTPUT, `pull=${pull}\n`, { flag: "a" });

  const blocking = newOnes(found, known);
  console.log(`${found.length} findings, ${known.length} known alerts, ${blocking.length} new and serious`);
  for (const { rule, path, line, message } of blocking) {
    console.log(`::error file=${path},line=${line},title=${rule}::${message.replaceAll("\n", " ")}`);
  }
  if (blocking.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
