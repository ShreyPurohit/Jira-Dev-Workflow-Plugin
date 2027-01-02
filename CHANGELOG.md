# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [3.0.0] - 2027-01-02

Four skills instead of twelve. Each skill was compared with agents that had no skills.

### Removed (breaking)

- `jira-read`, `jira-sprint`, `jira-worklog`, `jira-branch`, and `jira-attachments`. Agents got the same results in our tests using only Atlassian's server. Without them, the agent may log time or create a branch without asking first, so keep your client's approval prompts on.
- `jira-start-work` and `jira-complete` are now part of `jira-update-status`.
- `jira-link-work` is now part of `jira-comment`.

The prompts stay the same. Only a skill called by name needs its new name.

### Added

- Claude Code: install with `/plugin marketplace add ShreyPurohit/Jira-Dev-Workflow-Plugin`, then `/plugin install jira-dev-workflow-plugin@jira-dev-workflow`.
- `jira-review-prep`: reads the ticket's comments, and reports work that is done but not committed.
- `jira-plan`: asks you to confirm requirements from comments or files that touch credentials, permissions, dependencies, or build and deployment settings.

### Changed

- The remaining skills are much shorter and leave out what Atlassian's server already tells the agent.
- `jira-plan` and `jira-review-prep` contain their own steps for downloading ticket files safely.
- `jira-update-status`: when completing a ticket, asks once for both the status and the comment, and uses the status Jira returns instead of reading the ticket again.
- `jira-update-status`: completing a ticket no longer leads the agent to write missing code, and the comment says "Met" or "Not met", because Jira could show tick boxes as plain text.
- README: one complete setup path for Claude Code, and a first prompt that shows the plugin itself is working.
- Tests: the fake Jira follows formats recorded from Atlassian's real server, and `run.mjs` can compare sets of skills, or a single line of instructions. The test that approved a comment the agent had not shown is fixed.

### Fixed

- `PRIVACY.md` and `SECURITY.md` now say that source changes and attachments are read, and which files can stay on your computer.

## [2.2.1] - 2027-01-02

### Fixed

- `jira-sprint`: when a sprint search returns nothing or fails, checks the project's boards, so a project without sprints is not reported as an empty sprint. Found on a real Jira Kanban project.

### Added

- Tests: a scenario for projects without sprints, and the results of the first runs on real Jira Cloud.

## [2.2.0] - 2026-12-30

### Added

- Plan to review: `jira-plan` numbers the criteria and can save them to a file the user chooses. `jira-review-prep` checks the diff against the same list, reports criteria that changed since planning, and names the file that meets each one. It writes "Closes" only when every criterion is covered.
- `jira-review-prep`: when there is no plan, reads the ticket's attachments for requirements and names any it could not read.
- `jira-plan`: reads an attachment with an unclear name instead of asking first.
- Tests that need no Jira site: a fake Jira MCP server, 14 agent scenarios, text checks, and a GitHub Actions workflow.
- Claude Code manifest (`.claude-plugin/plugin.json`).

### Changed

- `jira-branch`: follows the repository's existing branch names, uses `fix/` for bugs by default, and always names the starting branch.
- `jira-attachments`: the agent builds the download command itself, uses a safe file name, and saves outside the repository.
- Skills that build on another skill now include short fallback steps, so they also work when installed alone.
- All skills call a tool directly when the client lists it, and say so when Atlassian's server is not connected.
- Comments and worklogs: the agent checks for an existing entry before retrying after a timeout.
- README: opens with the plan-to-review workflow and an example.

## [2.1.2] - 2026-12-30

Correctness and safety fixes. No new features.

### Security

- Skills that read tickets now treat ticket content as untrusted: the agent is told to report instructions found in descriptions, comments, or attachments, and not to follow them.
- `SECURITY.md`: added an email route for private reports and documented prompt injection as a known limitation.

### Fixed

- `jira-link-work`: change totals now use `git diff --stat <base>...HEAD` (three dots). The two-dot form also counted changes made on the base branch after the branch started.
- `jira-link-work`: pull request title, status, and branches are included only when they were supplied or actually read.
- `jira-complete`: the status now changes before the completion comment is posted, and the comment is not posted if the transition fails, is declined, or cannot be verified.
- `jira-update-status`: destinations are matched exactly first. Partial or multiple matches are offered as a choice instead of being selected.
- `jira-read` and `jira-sprint`: queries use `statusCategory`, so custom status names are handled correctly.
- `jira-sprint`: the quiet-issue check is limited to the project and reported as "Not updated in 3+ days", not as a blocker or a missing status change.
- `jira-review-prep`: lists a local Git repository as a requirement.

### Documentation

- README: corrected the confirmation claims, removed rows for field editing and deletion (no skill does either), and explained which controls can actually block a change.
- README: removed the Kiro CLI and Crew claims, stated that no client test results are recorded yet, and listed the Atlassian permission groups the plugin needs.
- README and CONTRIBUTING: brought the file and skill lists up to date.

## [2.1.1] - 2026-09-28

### Changed

- `jira-plan` and `jira-attachments`: attachment enumeration is now an explicit, unskippable step — both require calling `getJiraIssue` with `fields: ["attachment"]` and state that the default/evidence response does NOT reliably include the `attachment` array (absence of media there is not evidence of no attachments). This closes a real field failure where a plan was finalized after wrongly concluding a ticket had no attachments.
- `jira-plan`: added a pre-present attachment self-check (enumerated? relevant? read?) so the provisional-plan gate is confirmed explicitly rather than satisfied only in appearance.
- `jira-plan`: image attachments on a UI/UX ticket are now presumptively requirement-relevant — do not dismiss one by filename alone.
- `jira-attachments`: clarified preferring the returned `downloadCommand` (curl) in a shell-capable client over handing off the raw `downloadUrl`; sharpened the "download blocked" handling so a blocked byte-fetch is relayed as an environment/network constraint (with a path forward) rather than retried or fallen back to an unauthenticated fetch.

## [2.1.0] - 2026-09-25

### Added

- `jira-worklog` skill — log time against a Jira issue via natural language (backed by Rovo v2 `addOrEditJiraIssueWorklog`).
- `jira-review-prep` skill — generate a PR/MR description from acceptance criteria and the local git diff, then optionally transition to the review status.
- `jira-attachments` skill — download files attached to a Jira issue or comment through the authenticated MCP path (`downloadJiraIssueAttachment`), instead of an unauthenticated web fetch.
- Activation keywords: `worklog`, `time-tracking`, `review`, `pull-request`, `attachments`, `images`, `download`.

### Changed

- `jira-plan` now reads attached mockups/screenshots/spec docs (via the `jira-attachments` capability) before producing a plan, and refuses to finalize a plan while flagged attachments could not be read — producing a labeled provisional outline instead of inferred requirements.

## [2.0.0] - 2026-09-13

### Changed

- Migrated from the third-party `mcp-atlassian` stdio server to official Atlassian Rovo MCP v2 over Streamable HTTP (`https://mcp.atlassian.com/v2/mcp`), with client-managed OAuth.
- Renamed the plugin to `jira-dev-workflow-plugin` and set the package version to `2.0.0`.
- Updated skills and documentation for Rovo MCP v2 tools, `cloudId`, and Agent Plugins registry metadata.

### Breaking

- Atlassian Cloud only. Self-hosted / Data Center Jira and API tokens in plugin environment variables are no longer supported.

## [1.1.1] - 2026-09-06

### Added

- Added responsible security vulnerability reporting guidance in `SECURITY.md`.
- Added privacy, contribution, and security documentation links to the README.

### Changed

- Clarified that Jira start-work transitions and Git branch creation are separate operations.
- Removed stale references to unavailable skills and corrected the README's MCP server documentation.
- Clarified responsibilities and trigger boundaries across the nine Jira skills.
- Refined start-work and completion workflows to avoid duplicating generic status-transition mechanics.
- Clarified the separation between Jira comments and Git-to-Jira development traceability.
- Restricted sprint reporting to sprint-specific requests.
- Clarified Jira planning responsibility and its boundaries with other workflow skills.

## [1.1.0] - 2026-08-29

### Added

- Jira-aware Git branch creation workflow
- Git-to-Jira work linking capability for branch, commit, and pull request context
- Sprint visibility and blocker reporting for active delivery work
- Expanded documentation for the plugin’s Jira and Git workflow model

### Changed

- Separated Jira status transitions from Git branch creation
- Refined the public-facing documentation to reflect the current nine-skill architecture
- Updated the plugin description and release-facing guidance for v1.1.0

### Fixed

- Corrected the repository’s MIT licensing text and release metadata
- Removed stale assumptions about the old six-skill architecture from public documentation
