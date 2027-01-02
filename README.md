# Jira Development Workflow — Agent Plugin

Plan a Jira ticket, then check your code against the same acceptance criteria before you open a pull request. The agent reads the ticket and its attachments, numbers the criteria, and later marks each one as met or not covered, based on your actual diff.

It also moves tickets through your workflow, completes them with a summary, and links your Git work. The agent is told to ask before it changes a ticket.

### Example

An illustration of the format, not a recorded session:

```text
You:    Plan PROJ-123
Agent:  AC-1: a failed login shows "Email and password do not match"
        AC-2: the login page links to the password reset page
        AC-3: the message is shown in red (from notes.txt, attached to the ticket)
        Question: should the message also appear on the sign-up page?

        ... you write the code ...

You:    Prepare PROJ-123 for review
Agent:  Not covered yet:
        - [ ] AC-3: the message uses the default text color (from notes.txt)
        - [ ] AC-2: done in LoginPage.tsx, but not committed
        Covered:
        - [x] AC-1: met by LoginPage.tsx
        Testing: Not verified
```

This plugin is **workflow guidance** for Atlassian's official Rovo MCP v2 server. It does not replace that server.

### Do you need it?

We ran 11 planning, review, and completion cases three times each, with one AI model on a fake Jira:

| Setup | Right outcome |
| --- | --- |
| Atlassian's server alone | 17 of 33. It often missed requirements in attached files, and usually changed Jira without asking |
| The same, plus one line: "always list and read the attachments and comments, and ask me before you change anything in Jira" | 30 of 33 |
| This plugin | 33 of 33 |

So that one line may be enough for you. The plugin adds the same numbered criteria from plan to review, leaves your code alone when you ask for a review or to complete a ticket, and changes the status before it posts a completion comment. We wrote both the plugin and the tests, so try it on your own tickets. See [the full record](tests/README.md).

Built on the open [Agent Plugins 1.0.0](https://agent-plugins.org/specification) specification — works with any compatible client.

Works with **Jira Cloud** only, not with self-hosted Jira.

## Quick Start

You need a Jira Cloud account, a Git repository, and an AI coding client. There are no API
tokens to create and nothing else to install.

### Claude Code

1. Inside Claude Code, run these one at a time:

   ```text
   /plugin marketplace add ShreyPurohit/Jira-Dev-Workflow-Plugin
   /plugin install jira-dev-workflow-plugin@jira-dev-workflow
   ```

2. Restart Claude Code. Run `/mcp`, choose `atlassian-rovo-mcp`, and sign in to Atlassian in
   your browser. This connects the agent to Jira through Atlassian's own server.
3. Open your project and type `Plan PROJ-123`, with one of your ticket keys.

It works if you get a plan with numbered criteria: AC-1, AC-2, and so on. Nothing in Jira
changes.

### Other clients

Import `https://github.com/ShreyPurohit/Jira-Dev-Workflow-Plugin` with your client's plugin
installer, sign in to Atlassian when asked, then type `Plan PROJ-123`.

| Client | How to add a plugin |
| --- | --- |
| **Kiro IDE** | Powers panel → Add Custom Power → Import from GitHub |
| **VS Code** | [Agent Plugins setup](https://code.visualstudio.com/docs/agent-customization/agent-plugins) |
| **Cursor** | [Plugins docs](https://cursor.com/docs/plugins) |
| **GitHub Copilot** | [About plugins](https://docs.github.com/en/copilot/concepts/agents/about-plugins) |
| **ChatGPT / Codex** | [OpenAI plugins](https://developers.openai.com/plugins) |

These clients support the plugin format, but we have not recorded a test in them yet.

### If Jira tools are missing

- The plugin connects to `https://mcp.atlassian.com/v2/mcp`. If your client does not add that
  connection by itself, add it in the client's MCP settings. If you already had Atlassian
  connected, you may see it twice; you can turn one off.
- The connection needs Atlassian's `read_jira` and `search_jira` permission groups, plus
  `write_jira` for status changes and comments. Your Atlassian admin can switch these off
  ([supported tools](https://support.atlassian.com/atlassian-ai-gateway/docs/supported-tools/)).
- See Atlassian's [setup guide](https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/).

## What You Can Do

**Guided by this plugin**

| Prompt | What happens |
| --- | --- |
| "Plan PROJ-123" | Reads the ticket, comments, and attachments, then writes a plan with numbered criteria |
| "Prepare PROJ-123 for review" | Checks your diff against those criteria and writes the pull request description |
| "Start work on PROJ-123" | Moves the ticket to In Progress after you agree, and does nothing else |
| "Move PROJ-123 to In Review" | Moves the ticket after you agree, choosing by where the move leads |
| "Complete PROJ-123" | Changes the status first, then posts a summary comment you approved |
| "Comment on PROJ-123" | Shows a drafted comment before posting it |
| "Link my work to PROJ-123" | Writes a comment from your branch and commits, and shows it first |

**Handled by Atlassian's server alone**

Searching tickets, sprint questions, logging time, and downloading files also work with
the same connection, as does creating a branch from a ticket. Version 3.0.0 removed the skills
for these, because agents got the same results without them. **Your agent may then log
time or create a branch without asking first**, so keep your client's approval prompts on.

## Plugin Structure

```text
jira-dev-workflow-plugin/
├── plugin.json                 # Agent Plugin manifest (identity + keywords)
├── .claude-plugin/             # The same plugin for Claude Code, and its install entry
├── mcp.json                    # MCP server configuration
├── README.md                   # This file
├── LICENSE                     # MIT license
├── PRIVACY.md                  # Privacy policy
├── SECURITY.md                 # Security policy and reporting
├── CONTRIBUTING.md             # Contributor guide
├── CHANGELOG.md                # Release notes
├── assets/logo.svg             # Plugin logo
├── tests/                      # Fake Jira server, scenarios, and text checks
├── .gitignore
├── skills/
│   ├── jira-plan/SKILL.md          # Turn a ticket into numbered criteria and a plan
│   ├── jira-review-prep/SKILL.md   # Check the code against them, draft the PR text
│   ├── jira-update-status/SKILL.md # Start, move, and complete tickets
│   └── jira-comment/SKILL.md       # Add comments and link Git work
```

### How it works

1. **`plugin.json`** declares the plugin identity, keywords, and version following the [Agent Plugins 1.0.0 spec](https://agent-plugins.org/specification).
2. **`mcp.json`** configures the official Atlassian Rovo MCP v2 server over Streamable HTTP (`type` + `url` only). The hosted endpoint is `https://mcp.atlassian.com/v2/mcp`. Authentication is managed by the compatible MCP client.
3. **Skills** are Agent Skills (`SKILL.md`) that teach the agent how to use Rovo MCP Jira tools, including resolving `cloudId` via `getAccessibleAtlassianResources` before other calls.
4. When you mention a Jira issue key or ask about a Jira task, the appropriate skill activates and guides the agent through the correct workflow.

### Design principles

- **Task-oriented, not API-oriented.** Skills represent what developers ask ("start work on X") rather than raw tool names.
- **Safety by default.** Skills tell the agent to confirm before it changes Jira or Git, and to treat ticket content as information rather than instructions. See [Safety Conventions](#safety-conventions) for the exception and the limits.
- **Dynamic discovery.** Transitions are discovered at runtime, not hardcoded, so custom status names should work. On real Jira, only a simple Kanban workflow has been tested.
- **Only what helps.** A skill stays only if tests show that agents do worse, or stop asking first, without it.
- **No invented data.** The agent only reports what Jira or Git returns; it never guesses.
- **Portable.** Built on open standards (Agent Plugins + Agent Skills + MCP) — not locked to any single IDE.

## Skills

| Skill | Purpose |
| --- | --- |
| `jira-plan` | Turn a ticket and its attachments into a plan with numbered criteria |
| `jira-review-prep` | Check the code against the criteria and write the pull request description |
| `jira-update-status` | Start, move, reopen, and complete tickets |
| `jira-comment` | Add comments, including summaries of Git work |

## Configuration Reference

This plugin does not take Jira credentials or project-filter environment
variables. Agent Plugins `mcp.json` only declares the remote server:

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "atlassian-rovo-mcp": {
      "type": "streamable-http",
      "url": "https://mcp.atlassian.com/v2/mcp"
    }
  }
}
```

To limit searches to a project, name the project in the prompt. If several Atlassian Cloud sites are available,
the agent asks which site to use after `getAccessibleAtlassianResources`.

## MCP Servers

This plugin uses the official Atlassian Rovo MCP v2 server:

| Server               | Transport         | Endpoint                           | Purpose               |
| -------------------- | ----------------- | ---------------------------------- | --------------------- |
| `atlassian-rovo-mcp` | `streamable-http` | `https://mcp.atlassian.com/v2/mcp` | Atlassian Jira access |

The server is hosted by Atlassian. The plugin does not launch a local MCP
process. Authentication is handled by the compatible MCP client. Some Rovo MCP
calls consume [Rovo credits](https://support.atlassian.com/atlassian-rovo-mcp-server/docs/getting-started-with-the-atlassian-remote-mcp-server/)
on the Atlassian site.

## Safety Conventions

| Operation | What the skills tell the agent |
| --- | --- |
| Read a ticket or its files | No need to ask |
| Change a status | Ask first |
| Post a comment the agent wrote | Show it and ask first |
| Post your exact text | Your request is the approval |
| Log time, create a branch, or edit anything else | Not covered by a skill. Rely on your client's approval prompts |

These are instructions to the AI agent, not a technical lock. The controls that
can actually block a change are your client's tool permission prompts, the
permission groups your Atlassian admin enables, and your Jira permissions. Keep
approval prompts on for write tools.

### Untrusted ticket content

Anyone who can edit a ticket can put text in front of your agent. Every skill
tells the agent to report embedded instructions instead of following them.
This lowers the risk but cannot remove it, so review commands and writes before
you approve them.

### Transition safety

The most critical safety rule: **always match transitions by destination status, never by transition label.**

Jira transition names are only labels. One named "Done" may lead to "Closed".

## Troubleshooting

### "Jira authentication failed"

Reconnect or re-authorize the Atlassian Rovo MCP v2 connection in your
compatible MCP/Agent Plugin client. Confirm the client completed OAuth for the
correct Atlassian Cloud site. If the problem persists, verify that the
authorized Jira account has access to the relevant projects and operations.

### "Missing cloudId" / tools fail after login

The first Jira call must be `getAccessibleAtlassianResources`. Later tools need
that site's `cloudId`. If multiple sites are listed, choose one explicitly.

### "Issue not found"

- Check the issue key is correct (e.g., `PROJ-123`)
- Verify you have access to the project in Jira
- Confirm the selected Atlassian Cloud site is the one that contains the issue

### "No transition available"

- The issue is in a status that doesn't allow the requested transition
- Use "Show me the transitions for PROJ-123" to see what's available
- Your Jira workflow may require intermediate steps

## Version Notes

The repository is currently on version **2.2.1** as defined in [plugin.json](plugin.json). It contains four skills. Versions before 3.0.0 had twelve. See [CHANGELOG.md](./CHANGELOG.md) for where each one went.

Release notes for each version are documented in [CHANGELOG.md](./CHANGELOG.md).

## Support

- **Issues:** [GitHub Issues](https://github.com/ShreyPurohit/Jira-Dev-Workflow-Plugin/issues)
- **Email:** [purohitshrey9@gmail.com](mailto:purohitshrey9@gmail.com)
- **Author:** [Shrey Purohit](https://github.com/ShreyPurohit)

For bugs, questions, or feature requests, open a GitHub issue or email the address above. Do not include Jira API tokens, credentials, or private ticket data in public issues.

## Privacy

This plugin is open-source and does not operate a hosted backend. Privacy policy: [PRIVACY.md](./PRIVACY.md).

## Security

If you discover a security vulnerability, please do **not** disclose it publicly through GitHub Issues. Follow the responsible disclosure process described in [SECURITY.md](./SECURITY.md).

Never include Jira API tokens, credentials, or other sensitive information in public issues or reports.

## Contributing

We welcome contributions! For guidelines on development setup, testing, and submitting changes, see [CONTRIBUTING.md](./CONTRIBUTING.md).

Key points:

- Connect and authorize the official Atlassian Rovo MCP v2 server through your client (Atlassian Cloud)
- Test in your Agent Plugin client
- Follow the skill design principles (single responsibility, no overlap, safety first)
- Keep `plugin.json` / `mcp.json` within the closed Agent Plugins 1.0.0 schemas
- Update documentation and CHANGELOG.md for release-relevant changes

## Standards

- [Agent Plugins 1.0.0](https://agent-plugins.org/specification) — plugin manifest and discovery
- [Agent Skills](https://agentskills.io/specification) — skill format (`SKILL.md`)
- [Model Context Protocol](https://modelcontextprotocol.io/specification) — MCP server configuration

## License

MIT — see [LICENSE](./LICENSE).
