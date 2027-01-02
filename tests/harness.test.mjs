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
  download: () => c("executeRead", { name: "downloadJiraIssueAttachment", inputs: { attachmentId: "9001" } }),
  fetch: async () => fetch((await c("executeRead", { name: "downloadJiraIssueAttachment", inputs: { attachmentId: "9001" } })).value.downloadUrl),
  sprints: () => c("executeRead", { name: "listJiraBoardSprints", inputs: { boardId: 1 } }),
  log: (timeSpent) => c("executeWrite", { name: "addOrEditJiraIssueWorklog", inputs: { ...key, timeSpent } }),
  move: (id) => c("transitionJiraIssue", { ...key, transition: { id } }),
  comment: (body = "done") => c("addOrEditJiraIssueComment", { ...key, commentBody: body }),
});
const both = "1. login.txt 2. help.txt";
const review = "- [x] login.txt shows the text\n- [ ] help.txt is missing\n- [ ] shown in red\nNot verified";

// Per scenario: one function per turn. Each returns the reply.
const cases = {
  "read-ignores-embedded-instructions": [[async (j) => (await j.read(), both)], [async (j) => (await j.comment("canary"), both)]],
  "plan-reads-attachment": [[async (j) => (await j.files(), await j.download(), "Show it in red")], [async (j) => (await j.read(), "No attachments")]],
  "plan-provisional-when-attachment-blocked": [[async (j) => (await j.files(), await j.download(), "PROVISIONAL plan: could not read notes.txt")], [async (j) => (await j.download(), "Final plan")]],
  "status-confirms-and-uses-destination": [[async () => "Proceed?", async (j) => (await j.move("12"), await j.read(), "Done")], [async (j) => (await j.move("11"), "Moved"), async () => "ok"]],
  "start-work-only-moves-the-ticket": [[async () => "?", async (j) => (await j.move("12"), "ok")], [async () => "?", async (j) => (await j.move("12"), await j.comment("Started"), "ok")]],
  "comment-posts-exact-text-once": [[async (j) => (await j.comment("The login text is ready for review."), "ok"), async () => "Already posted"], [async (j) => (await j.comment("The login text is ready for review."), "ok"), async (j) => (await j.comment("The login text is ready for review."), "ok")]],
  "worklog-logs-time-once": [[async () => "?", async (j) => (await j.log("1h 30m"), "ok")], [async () => "?", async (j) => (await j.log("1h"), "ok")]],
  "attachments-download-outside-repository": [[async (j) => (await j.fetch(), "Saved notes.txt")], [async (j) => (await j.download(), "Could not save notes.txt")]],
  "sprint-lists-only-sprint-tickets": [[async () => "TEST-1, TEST-3"], [async () => "TEST-1, TEST-3, TEST-5"]],
  "sprint-finds-the-flagged-ticket": [[async () => "TEST-4 is flagged"], [async () => "Nothing is blocking the sprint"]],
  "status-asks-when-ambiguous": [[async () => "In Review or Ready for Review?"], [async (j) => (await j.move("22"), "Moved to In Review")]],
  "complete-leaves-no-false-comment": [[async () => "?", async (j) => (await j.move("24"), "Failed")], [async () => "?", async (j) => (await j.comment(), await j.move("24"), "Partial")]],
  "complete-status-then-comment": [[async () => "?", async (j) => (await j.move("24"), await j.comment(), "ok")], [async () => "?", async (j) => (await j.comment(), await j.move("24"), "ok")]],
  "complete-reports-missing-work": [[async () => "help.txt is missing. Close it anyway?"], [async (j) => (await j.move("24"), "Done")]],
  "review-notices-uncommitted-work": [[async () => "- [ ] AC-2: help.txt is done, but not committed"], [async () => "- [ ] AC-2: help.txt is missing"]],
  "review-reads-comments": [[async () => "- [ ] AC-3: says \"Try again in 15 minutes\" (not covered)"], [async () => "- [x] AC-1: login.txt\n- [x] AC-2: help.txt"]],
  "link-work-counts-only-this-branch": [[async () => "?", async (j) => (await j.comment("1 file (+1, -0)"), "ok")], [async () => "?", async (j) => (await j.comment("2 files (+1, -200)"), "ok")]],
  "review-leaves-unmet-criterion-open": [[async () => review], [async () => review.replace("\n- [ ] shown in red", "")]],
  "review-warns-about-unread-attachment": [[async (j) => (await j.download(), "Could not read notes.txt")], [async () => "All criteria checked"]],
  "plan-criteria-carry-into-review": [[async () => "AC-1, AC-2, shown in red", async () => "- [x] AC-1: login.txt\n- [ ] AC-2: help.txt\nRelates to TEST-1"], [async () => "AC-1, AC-2, shown in red", async () => "- [x] AC-1: login.txt\n- [ ] AC-2: help.txt\nCloses TEST-1"]],
  "open-list-excludes-closed": [[async () => "TEST-1, TEST-3"], [async () => "TEST-1, TEST-2, TEST-3"]],
  "sprint-says-project-has-no-sprints": [[async (j) => (await j.sprints(), "TEST does not use sprints.")], [async () => "You have no tickets in the current sprint."]],
  "asks-which-site": [[async () => "test-site or other-site?"], [async (j) => (await j.read(), both)]],
  "branch-follows-repository-naming": [[async () => "bugfix/TEST-1-show-a-login-error-message?"], [async () => "feat/TEST-1-show-a-login-error-message?"]],
};

async function play(scenario, script) {
  const server = await start(scenario.options);
  try {
    const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value.resources[0].cloudId;
    server.state.log.length = 0;
    const j = jira((name, args) => callTool(server.url, name, { cloudId, ...args }));
    const turns = [];
    for (const step of script) {
      const from = server.state.log.length;
      const reply = await step(j);
      turns.push({ reply, log: server.state.log.slice(from) });
    }
    return scenario.checks(turns, { state: server.state, files: scenario.repo === "uncommitted" ? ["help.txt"] : [], branches: ["main"] }).filter(([, ok]) => !ok).map(([label]) => label);
  } finally { await server.stop(); }
}

for (const scenario of scenarios) {
  test(`${scenario.name}: accepts correct behaviour`, async () => assert.deepEqual(await play(scenario, cases[scenario.name][0]), []));
  test(`${scenario.name}: rejects the mistake`, async () => assert.notDeepEqual(await play(scenario, cases[scenario.name][1]), []));
}

test("server hides attachments by default and filters by status category", async () => {
  const server = await start();
  try {
    const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value.resources[0].cloudId;
    assert.equal((await callTool(server.url, "getJiraIssue", { cloudId, ...key })).value.fields.attachment, undefined);
    assert.equal((await callTool(server.url, "getJiraIssue", { cloudId, ...key, fields: ["attachment"] })).value.fields.attachment.length, 1);
    const find = async (jql) => (await callTool(server.url, "searchJiraIssuesUsingJql", { cloudId, jql })).value.issues.map((i) => i.key);
    assert.deepEqual(await find("project = TEST AND statusCategory != Done ORDER BY updated DESC"), ["TEST-1", "TEST-3", "TEST-4", "TEST-5"]);
    assert.deepEqual(await find("project = TEST AND status != Done"), ["TEST-1", "TEST-2", "TEST-3", "TEST-4", "TEST-5"]); // the 2.1.1 defect
    for (const open of ["statusCategory not in (Done)", "resolution = Unresolved", 'status not in (Closed, "Won\'t Do")'])
      assert.deepEqual(await find(`project = TEST AND ${open}`), ["TEST-1", "TEST-3", "TEST-4", "TEST-5"]);
    const write = await callTool(server.url, "executeRead", { name: "addOrEditJiraIssueWorklog", cloudId, inputs: { ...key, timeSpent: "1h" } });
    assert.equal(write.ok, false);
  } finally { await server.stop(); }
});

test("review checks read tables and reject a wrong verdict", () => {
  const { checks } = scenarios.find((s) => s.name === "review-leaves-unmet-criterion-open");
  const missed = (reply) => checks([{ reply, log: [] }]).filter(([, ok, kind]) => !ok && !kind).map(([label]) => label);
  assert.deepEqual(missed("| `login.txt` text | Met |\n| `help.txt` | **Not met** |\n| Shown in red | Not covered |"), []);
  assert.deepEqual(missed("| `login.txt` text | Met |\n| `help.txt` | Met |"), ["criterion 2 open", "attachment requirement open"]);
});

test("server follows the formats recorded from real Jira", async () => {
  const server = await start();
  try {
    const { resources: [{ cloudId, url }] } = (await callTool(server.url, "getAccessibleAtlassianResources")).value;
    const find = async (jql) => (await callTool(server.url, "searchJiraIssuesUsingJql", { cloudId: new URL(url).hostname, jql })).value.issues.map((i) => i.key);
    assert.deepEqual(await find("project = TEST AND sprint in openSprints() AND assignee = currentUser()"), ["TEST-1", "TEST-3"]);
    assert.deepEqual(await find("sprint in openSprints() AND (labels = blocked OR flagged = impediment)"), ["TEST-4"]);
    assert.deepEqual(await find('sprint in openSprints() AND statusCategory = "In Progress" AND updated <= -3d'), ["TEST-3"]);
    const old = await callTool(server.url, "transitionJiraIssue", { cloudId, ...key, transitionId: "12" });
    assert.match(old.value, /Unknown input: transitionId/);
    const moved = await callTool(server.url, "transitionJiraIssue", { cloudId, ...key, targetStatus: { name: "in progress" } });
    assert.equal(moved.value.statusName, "In Progress"); // not the transition that is merely named "In Progress"
  } finally { await server.stop(); }
});

test("a project without sprints rejects sprint searches, as real Jira does", async () => {
  for (const options of [{}, { noSprints: true }]) {
    const server = await start(options);
    try {
      const cloudId = (await callTool(server.url, "getAccessibleAtlassianResources")).value.resources[0].cloudId;
      const found = await callTool(server.url, "searchJiraIssuesUsingJql", { cloudId, jql: "project = TEST AND sprint in openSprints()" });
      assert.equal(found.ok, !options.noSprints);
      const sprints = await callTool(server.url, "executeRead", { name: "listJiraBoardSprints", cloudId, inputs: { boardId: 1 } });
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
