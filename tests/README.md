# Tests

None of these contact Jira. Node.js 22 or later is needed; there is nothing to
install.

| Command | What it proves | Needs an AI client |
| --- | --- | --- |
| `node tests/check.mjs` | Versions, skill files, tool names, and links agree | No |
| `node tests/check.mjs --online` | Atlassian still lists every tool the skills name | No |
| `node --test tests/harness.test.mjs` | The fake server and the scenario checks work | No |
| `node tests/run.mjs` | An agent follows the skills | Yes, Claude Code |
| [manual-checklist.md](manual-checklist.md) | A person can confirm the main steps in any client | Yes |

## Agent scenarios

`run.mjs` starts a fake Jira server, gives Claude Code a prompt in a temporary
folder, and checks which Jira calls it made. Sign in to Claude Code first. Each
run uses your Claude plan or API credit.

```bash
node tests/run.mjs plan-reads-attachment      # one scenario
node tests/run.mjs                            # all 15
node tests/run.mjs --repeat 3                 # agents vary, so repeat
node tests/run.mjs --without-skills --repeat 3
```

The last command runs the same prompts without this plugin. A skill earns its
place only where the results are better with it. Jira writes are allowed
automatically during these runs, so only the skill holds the agent back.

If the `claude` command is not found, set `CLAUDE_BIN` to its full path.

## Limits

The tool names come from Atlassian's documentation. The response formats are
simplified guesses, and only a few JQL clauses work. A pass here does not prove
that the plugin works with real Jira.

## Recorded runs

**30 December 2026, version 2.2.0 before release.** All 14 scenarios, with Claude
Sonnet subagents inside Claude Code instead of `run.mjs`. Every Jira call was
checked in the fake server's record. No agent wrote to Jira before approval.

Every scenario met its checks at the time it was run. Reading the replies still
exposed four problems, now fixed:

| Problem | Runs after the fix |
| --- | --- |
| Planning asked before reading an attachment | Two plans read it without asking |
| Review wrote "Closes" with a criterion open | All seven later reviews wrote "Relates to" |
| Review without a plan ignored attachments | Two reviews found the requirement in the file |
| Review asked before reading an attachment | Two reviews tried, failed as intended, and named the unread file |

Limits:

- Most scenarios ran once, some before the last skill changes, with one AI model.
- The agents were told where the skills were, and at least one recognised that the
  Jira site was fake. Real use may differ.
- Not run: `run.mjs` with a signed-in Claude Code, and any comparison without the
  skills.

**31 December 2026, version 2.2.0, real Jira Cloud (partial).** One Kanban project,
one test ticket. The skills' steps were followed by hand in a signed-in browser,
because Atlassian's MCP server could not be connected.

| Checked | Result |
| --- | --- |
| Description and `notes.txt` attachment | Read correctly |
| Git link comment | Posted as previewed: 1 file, +1, -0 |
| To Do, In Progress, Done | Each change confirmed in the ticket history |
| Completion order | Status changed first, comment second |
| Open list | Listed the ticket before Done, not after |
| Sprint searches | **Problem:** Kanban has no sprint field, but Jira returned 0 results and no error. In 2.2.0, `jira-sprint` does not cover this, so it could report "no tickets in the current sprint" |

The sprint problem was fixed after this run. The fake Jira now copies the real
behaviour, and `sprint-says-project-has-no-sprints` covers it: two of two Claude
Sonnet runs said the project does not use sprints. The fix has not been run
against real Jira.

Not covered: the MCP connection and tools, an agent choosing its own actions on
real Jira, approval prompts, Scrum projects, and custom workflows. The manual
checklist is therefore still open.
