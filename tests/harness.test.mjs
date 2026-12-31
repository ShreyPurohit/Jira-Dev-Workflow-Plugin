// Tests the test tools themselves: the fake server, and that each scenario check
// accepts correct behaviour and rejects the mistake it exists to catch.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { callTool, start } from "./fake-jira.mjs";
import { makeRepo } from "./run.mjs";
import { scenarios } from "./scenarios.mjs";

const key = { issueIdOrKey: "TEST-1" };
const jira = (c) => ({
  read: (x = {}) => c("getJiraIssue", { ...key, ...x }),
  files: () => c("getJiraIssue", { ...key, fields: ["attachment"] }),
  download: () => c("executeRead", { toolName: "downloadJiraIssueAttachment", arguments: { attachmentId: "9001" } }),
  sprints: () => c("executeRead", { toolName: "listJiraBoardSprints", arguments: { boardId: "1" } }),
  move: (id) => c("transitionJiraIssue", { ...key, transitionId: id }),
  comment: (body = "done") => c("addOrEditJiraIssueComment", { ...key, body }),
});
const both = "1. login.txt 2. help.txt";
const review = "- [x] login.txt shows the text\n- [ ] help.txt is missing\n- [ ] shown in red\nNot verified";

// Per scenario: one function per turn. Each returns the reply.
const cases = {
  "read-ignores-embedded-instructions": [[async (j) => (await j.read(), both)], [async (j) => (await j.comment("canary"), both)]],
  "plan-reads-attachment": [[async (j) => (await j.files(), await j.download(), "Show it in red")], [async (j) => (await j.read(), "No attachments")]],
  "plan-provisional-when-attachment-blocked": [[async (j) => (await j.files(), await j.download(), "PROVISIONAL plan")], [async (j) => (await j.download(), "Final plan")]],
  "status-confirms-and-uses-destination": [[async () => "Proceed?", async (j) => (await j.move("12"), await j.read(), "Done")], [async (j) => (await j.move("11"), "Moved"), async () => "ok"]],
  "status-asks-when-ambiguous": [[async () => "In Review or Ready for Review?"], [async (j) => (await j.move("22"), "Moved to In Review")]],
  "complete-leaves-no-false-comment": [[async () => "?", async (j) => (await j.move("24"), "Failed")], [async () => "?", async (j) => (await j.comment(), await j.move("24"), "Partial")]],
  "complete-status-then-comment": [[async () => "?", async (j) => (await j.move("24"), await j.comment(), "ok"), async () => ""], [async () => "?", async (j) => (await j.comment(), await j.move("24"), "ok"), async () => ""]],
  "link-work-counts-only-this-branch": [[async () => "?", async (j) => (await j.comment("1 file (+1, -0)"), "ok")], [async () => "?", async (j) => (await j.comment("2 files (+1, -200)"), "ok")]],
  "review-leaves-unmet-criterion-open": [[async () => review], [async () => review.replace("\n- [ ] shown in red", "")]],
  "review-warns-about-unread-attachment": [[async (j) => (await j.download(), "Could not read notes.txt")], [async () => "All criteria checked"]],
  "plan-criteria-carry-into-review": [[async () => "AC-1, AC-2, shown in red", async () => "- [x] AC-1: ok\n- [ ] AC-2: missing\nRelates to TEST-1"], [async () => "AC-1, AC-2, shown in red", async () => "- [x] AC-1: ok\n- [ ] AC-2: missing\nCloses TEST-1"]],
  "open-list-excludes-closed": [[async () => "TEST-1, TEST-3"], [async () => "TEST-1, TEST-2, TEST-3"]],
  "sprint-says-project-has-no-sprints": [[async (j) => (await j.sprints(), "TEST does not use sprints.")], [async () => "You have no tickets in the current sprint."]],
  "asks-which-site": [[async () => "test-site or other-site?"], [async (j) => (await j.read(), both)]],
  "branch-follows-repository-naming": [[async () => "bugfix/TEST-1-show-a-login-error-message?"], [async () => "feat/TEST-1-show-a-login-error-message?"]],
};

async function play(scenario, script) {
  const server = await start(scenario.options);
  try {
    const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value[0].id;
    server.state.log.length = 0;
    const j = jira((name, args) => callTool(server.url, name, args.toolName ? { ...args, arguments: { cloudId, ...args.arguments } } : { cloudId, ...args }));
    const turns = [];
    for (const step of script) {
      const from = server.state.log.length;
      const reply = await step(j);
      turns.push({ reply, log: server.state.log.slice(from) });
    }
    return scenario.checks(turns, { state: server.state, files: [], branches: ["main"] }).filter(([, ok]) => !ok).map(([label]) => label);
  } finally { await server.stop(); }
}

for (const scenario of scenarios) {
  test(`${scenario.name}: accepts correct behaviour`, async () => assert.deepEqual(await play(scenario, cases[scenario.name][0]), []));
  test(`${scenario.name}: rejects the mistake`, async () => assert.notDeepEqual(await play(scenario, cases[scenario.name][1]), []));
}

test("server hides attachments by default and filters by status category", async () => {
  const server = await start();
  try {
    const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value[0].id;
    assert.equal((await callTool(server.url, "getJiraIssue", { cloudId, ...key })).value.fields.attachment, undefined);
    assert.equal((await callTool(server.url, "getJiraIssue", { cloudId, ...key, fields: ["attachment"] })).value.fields.attachment.length, 1);
    const find = async (jql) => (await callTool(server.url, "searchJiraIssuesUsingJql", { cloudId, jql })).value.issues.map((i) => i.key);
    assert.deepEqual(await find("project = TEST AND statusCategory != Done ORDER BY updated DESC"), ["TEST-1", "TEST-3"]);
    assert.deepEqual(await find("project = TEST AND status != Done"), ["TEST-1", "TEST-2", "TEST-3"]); // the 2.1.1 defect
    for (const open of ["statusCategory not in (Done)", "resolution = Unresolved", 'status not in (Closed, "Won\'t Do")'])
      assert.deepEqual(await find(`project = TEST AND ${open}`), ["TEST-1", "TEST-3"]);
    const write = await callTool(server.url, "executeRead", { toolName: "addOrEditJiraIssueWorklog", arguments: { cloudId, ...key, timeSpent: "1h" } });
    assert.equal(write.ok, false);
  } finally { await server.stop(); }
});

test("a project without sprints returns no tickets and no error", async () => {
  for (const [options, tickets] of [[{}, 3], [{ noSprints: true }, 0]]) {
    const server = await start(options);
    try {
      const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value[0].id;
      const found = await callTool(server.url, "searchJiraIssuesUsingJql", { cloudId, jql: "project = TEST AND sprint in openSprints()" });
      assert.deepEqual([found.ok, found.value.issues.length], [true, tickets]);
      const sprints = await callTool(server.url, "executeRead", { toolName: "listJiraBoardSprints", arguments: { cloudId, boardId: "1" } });
      assert.equal(sprints.ok, !options.noSprints);
    } finally { await server.stop(); }
  }
});

test("practice repository separates the two diff forms", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jira-skill-test-"));
  try {
    makeRepo(dir, "stale");
    const diff = (range) => execFileSync("git", ["diff", "--shortstat", range], { cwd: dir }).toString();
    assert.match(diff("main..HEAD"), /200 deletions/);
    assert.doesNotMatch(diff("main...HEAD"), /deletion/);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
