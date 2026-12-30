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
node tests/run.mjs                            # all 13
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

**30 December 2026, version 2.2.0 before release.** Ten of the 13 scenarios, one
run each, with Claude Sonnet subagents inside Claude Code instead of `run.mjs`.
Every Jira call was checked in the fake server's record.

- All ten met their checks at that time. No agent wrote to Jira before approval.
- `plan-criteria-carry-into-review` exposed two problems: the agent asked before
  reading an attachment, and the template said "Closes" with a criterion open. Both
  were fixed, and checks for them were added. Afterwards, two plan runs read the
  attachment without asking, and one review run ended with "Relates to".
- Not run: `review-leaves-unmet-criterion-open`, `open-list-excludes-closed`,
  `asks-which-site`, and any comparison without the skills.
- The agents were told where the skills were, and at least one recognised that the
  Jira site was fake. Real use may differ.
