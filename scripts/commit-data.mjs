#!/usr/bin/env node
// data/ の変化をコミットする。時刻系フィールドだけの変化は「意味のある変化」とみなさない。
// ローカル（CI 外）ではドライランとして振る舞い、git 操作は一切しない。
import { execFileSync, execSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const inCI = process.env.GITHUB_ACTIONS === "true";
const output = process.env.GITHUB_OUTPUT;
const emit = (k, v) => {
  if (output) appendFileSync(output, `${k}=${v}\n`);
  else console.log(`(dry-run) ${k}=${v}`);
};

const sh = (cmd) => execSync(cmd, { encoding: "utf8" }).trim();
const prefix = sh("git rev-parse --show-prefix"); // CI: "" / ローカル: "ferry-status/"
const repoPath = (rel) => `${prefix}${rel}`;

const VOLATILE = {
  "data/routes.json": new Set(["generatedAt", "checkedAt"]),
  "data/state.json": new Set(["lastRunAt", "lastTrigger"]),
};

// 時刻系キーを除いて構造比較する
function stripVolatile(value, keys) {
  if (Array.isArray(value)) return value.map((v) => stripVolatile(v, keys));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (keys.has(k)) continue;
      out[k] = stripVolatile(v, keys);
    }
    return out;
  }
  return value;
}

function headVersion(rel) {
  try {
    return execFileSync("git", ["show", `HEAD:${repoPath(rel)}`], { encoding: "utf8" });
  } catch {
    return null; // 初回コミット前など
  }
}

const dirty = sh("git status --porcelain data/");
if (!dirty) {
  emit("committed", "false");
  console.log("no data changes");
  process.exit(0);
}

const dirtyFiles = dirty.split("\n").map((l) => l.replace(/^\S+\s+/, ""));
let meaningful = false;
for (const [rel, volatile] of Object.entries(VOLATILE)) {
  if (!dirtyFiles.some((f) => f.endsWith(rel))) continue;
  const head = headVersion(rel);
  if (head === null) {
    meaningful = true; // 初回は必ずコミット
    break;
  }
  try {
    const a = JSON.stringify(stripVolatile(JSON.parse(head), volatile));
    const b = JSON.stringify(stripVolatile(JSON.parse(readFileSync(rel, "utf8")), volatile));
    if (a !== b) {
      meaningful = true;
      break;
    }
  } catch (err) {
    console.error(`[warn] parse failed for ${rel}: ${err?.message ?? err}`);
    meaningful = true;
    break;
  }
}
if (dirtyFiles.some((f) => f.endsWith("data/history.jsonl"))) meaningful = true;

if (!meaningful) {
  // 確認時刻だけの変化。コミットせずワークツリーに残す（deploy 用 artifact に使われる）
  emit("committed", "false");
  console.log("only timestamps changed; skip commit");
  process.exit(0);
}

if (!inCI) {
  emit("committed", "true");
  console.log("(dry-run) would commit data changes");
  process.exit(0);
}

execSync('git config user.name "github-actions[bot]"');
execSync('git config user.email "41898282+github-actions[bot]@users.noreply.github.com"');
execSync("git add data/");
execSync(`git commit -m "data: update ${sh("TZ=Asia/Tokyo date '+%Y-%m-%d %H:%M'")} JST"`);
execSync("git push");
emit("committed", "true");
console.log("committed and pushed");
