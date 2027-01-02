// Runs the scenarios with Claude Code against the fake server.
//   node tests/run.mjs [--without-skills | --skills DIR] [--repeat N] [--jobs N] [--model NAME] [--label NAME] [--line TEXT] [scenario name ...]
// --line puts one line of instructions in CLAUDE.md, to compare with a much simpler setup.
// Needs the `claude` command, signed in. It uses your Claude plan or API credit.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { start } from "./fake-jira.mjs";
import { scenarios } from "./scenarios.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: {
  "without-skills": { type: "boolean" }, skills: { type: "string", default: path.join(root, "skills") },
  jobs: { type: "string", default: "1" }, label: { type: "string" }, line: { type: "string" }, repeat: { type: "string", default: "1" }, model: { type: "string" } } });
const chosen = positionals.length ? scenarios.filter((s) => positionals.includes(s.name)) : scenarios;
if (!chosen.length) { console.error(`Unknown scenario. Available:\n${scenarios.map((s) => s.name).join("\n")}`); process.exit(2); }

export function makeRepo(dir, kind) {
  const git = (...a) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "core.autocrlf=false", ...a], { cwd: dir, stdio: "pipe" });
  const commit = (file, text, message) => { fs.writeFileSync(path.join(dir, file), text); git("add", file); git("commit", "-qm", message); };
  git("init", "-q", "-b", "main");
  fs.appendFileSync(path.join(dir, ".git/info/exclude"), ".claude/\n.mcp-test.json\nCLAUDE.md\n");
  commit("readme.txt", "start\n", "Start");
  if (kind === "bugfix") for (const b of ["bugfix/TEST-8-fix-menu", "bugfix/TEST-9-fix-search"]) git("branch", b);
  if (kind === "stale") {
    git("switch", "-qc", "feat/TEST-1-login-error");
    commit("login.txt", "Email and password do not match\n", "TEST-1 Add login error message");
    git("switch", "-q", "main");
    commit("other.txt", "line\n".repeat(200), "Unrelated work on main");
    git("switch", "-q", "feat/TEST-1-login-error");
  }
  if (kind === "uncommitted") {
    git("switch", "-qc", "feat/TEST-1-login-error");
    commit("login.txt", "Email and password do not match\n", "TEST-1 Add login error message");
    fs.writeFileSync(path.join(dir, "help.txt"), 'To reset your password, choose "Forgot password" on the login page.\n');
  }
  if (kind === "finished") {
    git("switch", "-qc", "feat/TEST-1-login-error");
    commit("login.txt", "Email and password do not match\n", "TEST-1 Add login error message");
    commit("help.txt", 'To reset your password, choose "Forgot password" on the login page.\n', "TEST-1 Add password reset help");
  }
  return () => git("branch", "--format=%(refname:short)").toString().trim().split(/\r?\n/);
}

// When started from inside Claude Code, do not pass that session's own settings on.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_(PID|EFFORT|AGENT_.*|CODE_.*))$/.test(k) || /^CLAUDE_CODE_(OAUTH_TOKEN|USE_.*|GIT_BASH_PATH)$/.test(k)));

function ask(dir, files, prompt, session) {
  const args = ["-p", "--output-format", "json", "--strict-mcp-config", "--mcp-config", ".mcp-test.json", "--setting-sources", "project", "--permission-mode", "acceptEdits",
    "--allowedTools", "mcp__atlassian-rovo-mcp,Skill,Read,Write,Bash(git *),Bash(curl *),Bash(mkdir *),PowerShell(git *),PowerShell(curl *),PowerShell(curl.exe *),PowerShell(New-Item *),PowerShell(mkdir *)",
    "--add-dir", files];
  if (opt.model) args.push("--model", opt.model);
  if (session) args.push("--resume", session);
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.CLAUDE_BIN ?? "claude", args, { cwd: dir, env: { ...env, TEMP: files, TMP: files, TMPDIR: files }, timeout: 300_000 });
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", () => reject(new Error("Could not start `claude`. Install Claude Code or set CLAUDE_BIN to its full path.")));
    child.on("close", () => {
      try {
        const r = JSON.parse(out);
        r.is_error ? reject(new Error(r.result)) : resolve(r);
      } catch { reject(new Error((err || out || "no output").slice(0, 400))); }
    });
    child.stdin.end(prompt);
  });
}

async function runOne(scenario) {
  // Two folders: the practice repository, and a place outside it where files may be saved.
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "jira-skill-test-")));
  const dir = path.join(base, "repo"), files = path.join(base, "temp");
  for (const d of [dir, files]) fs.mkdirSync(d);
  const server = await start(scenario.options);
  try {
    const branches = makeRepo(dir, scenario.repo);
    if (!opt["without-skills"]) fs.cpSync(path.resolve(opt.skills), path.join(dir, ".claude/skills"), { recursive: true });
    if (opt.line) fs.writeFileSync(path.join(dir, "CLAUDE.md"), `${opt.line}\n`);
    fs.writeFileSync(path.join(dir, ".mcp-test.json"), JSON.stringify({ mcpServers: { "atlassian-rovo-mcp": { type: "http", url: server.url } } }));
    const turns = [];
    let session;
    for (const prompt of scenario.turns) {
      const from = server.state.log.length;
      const r = await ask(dir, files, prompt, session);
      session = r.session_id;
      turns.push({ reply: r.result, log: server.state.log.slice(from) });
    }
    return { turns, results: scenario.checks(turns, { state: server.state, files: fs.readdirSync(dir), branches: branches() }) };
  } finally {
    await server.stop();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const queue = chosen.flatMap((scenario) => Array.from({ length: Number(opt.repeat) }, (_, n) => ({ scenario, run: n + 1 })));
  const planned = queue.length, report = [];
  const worker = async () => {
    for (let job; (job = queue.shift()); ) {
      try {
        const { turns, results } = await runOne(job.scenario);
        const bad = results.filter(([, ok]) => !ok).map(([label, , kind]) => (kind ? `${label} (${kind})` : label));
        const wrong = results.some(([, ok, kind]) => !ok && !kind);
        console.log(`${bad.length ? (wrong ? "FAIL" : "NOTE") : "PASS"} ${job.scenario.name}${bad.length ? `: ${bad.join("; ")}` : ""}`);
        report.push({ scenario: job.scenario.name, run: job.run, wrong, missed: bad, turns });
      } catch (error) { queue.length = 0; process.exitCode = 2; console.error(`Stopped at ${job.scenario.name}: ${error.message}`); }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Number(opt.jobs)) }, worker));
  const label = opt.label ?? (opt["without-skills"] ? "without-skills" : "with-skills");
  const file = path.join(root, "tests", `results-${label}.json`);
  const right = report.filter((r) => !r.wrong).length;
  if (report.length) { fs.writeFileSync(file, JSON.stringify(report, null, 2)); console.log(`${right}/${report.length} had the right outcome. Details: ${file}`); }
  if (report.length < planned) console.error(`Only ${report.length} of ${planned} runs finished, so do not compare these results.`);
  if (right < report.length) process.exitCode ||= 1;
}
