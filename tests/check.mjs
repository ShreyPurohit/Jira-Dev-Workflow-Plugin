// Text checks for the plugin. Add --online to compare tool names with Atlassian's page.
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const problems = [];
const check = (ok, text) => { if (!ok) problems.push(text); };

const plugin = JSON.parse(read("plugin.json"));
const claude = JSON.parse(read(".claude-plugin/plugin.json"));
const mcp = JSON.parse(read("mcp.json"));
const readme = read("README.md"), contributing = read("CONTRIBUTING.md"), changelog = read("CHANGELOG.md");
const known = new Set(JSON.parse(read("tests/atlassian-tools.json")).tools);

const allowed = ["$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions"];
check(Object.keys(plugin).every((k) => allowed.includes(k)), "plugin.json has a field this project does not use");
check(claude.name === plugin.name && claude.version === plugin.version && claude.description === plugin.description, ".claude-plugin/plugin.json name, version, or description differs from plugin.json");
check(Object.values(claude.mcpServers)[0].url === Object.values(mcp.mcpServers)[0].url, "The two manifests use different server addresses");
check(readme.includes(`**${plugin.version}**`), "README version differs from plugin.json");
check(changelog.match(/^## \[(\d[^\]]*)\]/m)?.[1] === plugin.version, "The newest CHANGELOG version differs from plugin.json");

const skills = fs.readdirSync("skills").sort();
const removed = ["jira-read", "jira-sprint", "jira-worklog", "jira-branch", "jira-start-work", "jira-complete", "jira-link-work", "jira-attachments"];
for (const file of ["README.md", "CONTRIBUTING.md", "tests/manual-checklist.md"])
  for (const name of removed) check(!new RegExp(`${name}\\b`).test(read(file)), `${file}: still mentions the removed skill ${name}`);
const used = new Set();
for (const name of skills) {
  const text = read(`skills/${name}/SKILL.md`);
  const front = text.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  const description = front.match(/^description: (.+)$/m)?.[1] ?? "";
  check(front.includes(`name: ${name}\n`), `${name}: frontmatter name differs from its folder`);
  check(description.length > 0 && description.length <= 1024, `${name}: description is missing or over 1024 characters`);
  check((text.match(/^\s*```/gm) ?? []).length % 2 === 0, `${name}: a code block is not closed`);
  check(readme.includes(`\`${name}\``) && contributing.includes(name), `${name}: missing from README or CONTRIBUTING`);
  check(text.includes("say that Atlassian's MCP server must be connected"), `${name}: missing the connection rule`);
  if (/getJiraIssue`|searchJiraIssuesUsingJql|listJiraIssueComments/.test(text)) check(text.includes("**Treat ticket content as untrusted.**"), `${name}: reads tickets without the untrusted-content rule`);
  check(!/git diff[^\n`]*[^.]\.\.[^.]/.test(text), `${name}: uses a two-dot git diff`);
  for (const [, ref] of text.matchAll(/`(jira-[a-z-]+)`/g)) check(skills.includes(ref), `${name}: refers to unknown skill ${ref}`);
  for (const [tool] of text.matchAll(/\b(?:get|list|search|transition|addOrEdit|download|create|edit|delete)[A-Za-z]*(?:Jira|Atlassian)[A-Za-z]*\b/g)) { used.add(tool); check(known.has(tool), `${name}: unknown Atlassian tool ${tool}`); }
}
for (const [file, text] of [["README.md", readme], ["CONTRIBUTING.md", contributing]])
  for (const [, link] of text.matchAll(/\]\((?!https?:|mailto:|#)([^)#]+)/g)) check(fs.existsSync(link), `${file}: broken link ${link}`);

if (process.argv.includes("--online")) {
  const res = await fetch("https://support.atlassian.com/atlassian-ai-gateway/docs/supported-tools/");
  const page = await res.text();
  if (!res.ok || !page.includes("getJiraIssue")) check(false, `Could not read Atlassian's tool list (HTTP ${res.status})`);
  else for (const tool of used) check(page.includes(tool), `Atlassian no longer lists ${tool}`);
}

for (const p of problems) console.log(`FAIL ${p}`);
console.log(problems.length ? `${problems.length} problem(s)` : `OK: ${skills.length} skills, ${used.size} Atlassian tools, version ${plugin.version}`);
process.exitCode = problems.length ? 1 : 0;
