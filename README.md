<p align="center">
  <img src="docs/brand/readme-hero.png" alt="Noteption — Your projects. Your memory." width="100%">
</p>

<h1 align="center">Your next session starts where you left off.</h1>

<p align="center">
  Project knowledge, decisions, and development history — connected through Markdown.<br>
  Manage them on your Mac. Bring the context into your AI workflow.
</p>

<p align="center">
  <strong>Apple Silicon macOS</strong> · Markdown &amp; Obsidian · Codex &amp; Claude Code<br>
  <sub>In development · Source-based setup · Local desktop builds</sub>
</p>

<p align="center">
  <a href="#why-noteption">Why Noteption</a> ·
  <a href="#inside-the-app">The app</a> ·
  <a href="#supported-today">Support</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#questions">Questions</a> ·
  <a href="README.ko.md">한국어</a>
</p>

---

## Why Noteption

You fixed the bug. You chose an approach. You know what still needs work.
Then you open a new AI session and explain it all again.

**Noteption gives that context a place to live.** It connects a source project to a Markdown wiki, so your notes, decisions, issues, and next steps can be found and reused across sessions. You can read and edit the same files yourself.

<table>
<tr>
<td width="33%" valign="top">
<h3>Pick up the work.</h3>
Keep current context and next steps beside the project's history. Give the next session a starting point.
</td>
<td width="33%" valign="top">
<h3>Keep the why.</h3>
Record decisions, evidence, and verification limits alongside the changes. Find the reasoning later.
</td>
<td width="33%" valign="top">
<h3>Reuse what you learn.</h3>
Keep shared cheatsheets as one original and connect them to the projects that use them.
</td>
</tr>
</table>

Finish a feature and ask your agent to record the result. Capture an error as an issue. Leave unfinished work as a follow-up. When you return, ask what changed and what comes next.

These benefits depend on maintaining useful records. There is no blanket claim of faster answers, fewer tokens, or guaranteed recall.

## Inside the app

**Your projects and their knowledge, in one workspace.**

Choose a project, open its wiki, and manage Markdown documents and shared cheatsheets. Preview file changes before connecting a new project.

<p align="center">
  <img src="docs/screenshots/project-picker.png" alt="Noteption project list with the wiki project picker open" width="100%">
  <br>
  <sub>Browser-rendered app UI with demo data. No personal project data is shown.</sub>
</p>

### Files you can keep. Context you can inspect.

- **Choose your storage.** Use an ordinary folder or an Obsidian vault.
- **Keep records by purpose.** Separate current context, runbooks, decisions, work records, issues, and follow-ups.
- **Read the evidence.** CLI and read-only MCP retrieval return original passages with source locations and snapshot hashes.
- **Keep team rules.** Existing project instructions take precedence over personal memory workflows.

<details>
<summary><strong>What lives in a project wiki?</strong></summary>

| Record | What it holds |
| --- | --- |
| Project Root | Entry point and navigation |
| Features / Assets | Domain knowledge and shared resources |
| Active Context / Session Brief | Current state and handoff |
| Runbook | Install, run, build, and operating instructions |
| Decision Log | Reasons, tradeoffs, and consequences |
| Work Records | Changes and verification history |
| Issue Map / Issue Records | Error signatures, investigation, and response |
| Follow-ups | Work left for later |

</details>

## Supported today

| Component | Scope |
| --- | --- |
| Desktop | Apple Silicon macOS; storage setup, project connection, wiki and cheatsheet management |
| CLI | Node.js 18+; configuration, connection, issue records, evidence retrieval |
| Agent plugins | Codex and Claude Code workflows and lifecycle hooks |
| MCP | Read-only tools bound to an explicit profile and project |
| Storage | Markdown directories and Obsidian vaults |

**Development preview.** Desktop builds are local builds; public macOS signing and notarization are not complete. Intel Mac, Windows, and Linux desktop builds are unsupported. CLI validation on Windows and Linux is not established here.

The desktop and current CLI work described here is in the development checkout. This README update does not itself publish those source changes or an installable app release. Check the [release readiness record](docs/releases/2026-12-15-readiness.md) before choosing a revision to run.

## Get started

### 1. Prepare the source

Use a checkout containing `bin/noteption.mjs` and the current dependencies. From that checkout:

```bash
npm ci
npm run install:local
```

You can also run `node /path/to/noteption/bin/noteption.mjs` without installing the global command.

### 2. Choose where your knowledge lives

Create or choose an existing directory, then save its location:

```bash
noteption config set-storage \
  --root "/path/to/knowledge" \
  --kind directory \
  --projects-root "Projects" \
  --cheatsheets-root "Cheatsheets"
```

For an Obsidian vault, use `--kind obsidian`. Atlas classification is optional and off by default. Changing storage settings does not move existing documents; preserve custom layout and Atlas options when updating an existing configuration.

### 3. Connect a project

Preview the changes, then apply them:

```bash
noteption setup --project-path "/path/to/project" --dry-run
noteption setup --project-path "/path/to/project"
```

Use the actual project directory, never your home directory. Reuse an existing registration for reading and recording; you do not need to run setup again.

### 4. Bring your agent

<details>
<summary><strong>Codex</strong></summary>

```bash
codex plugin marketplace add littleduck1219/noteption
codex plugin add noteption@noteption
```

</details>

<details>
<summary><strong>Claude Code</strong></summary>

```bash
claude plugin marketplace add littleduck1219/noteption
claude plugin install noteption@noteption
```

</details>

These are the repository's plugin setup commands. Available workflows depend on the host version and installed plugin revision. Start a new session after installation.

```text
Connect this project to Noteption.
Record today's changes, verification results, and remaining work.
Find the reason behind this feature's design decision.
Save this error as an issue and link the follow-up work.
```

Use `project` for tracking, `wiki` for project knowledge, and `cheatsheet` for reusable references. Plugin installation and project connection are separate steps.

<details>
<summary><strong>Run the macOS app from source</strong></summary>

Requires an Apple Silicon Mac, Node.js 22.13+, Rust stable, and Xcode Command Line Tools. From the current development checkout:

```bash
npm ci
npm --prefix desktop ci
npm run desktop:dev
```

In the app: **Storage settings → choose a project folder → preview changes → apply connection**.

To build locally:

```bash
npm run desktop:build
```

Output: `desktop/src-tauri/target/release/bundle/macos/noteption.app`.
The built app does not require a separate Node.js installation. Obsidian detection reads registered vaults; manual folder selection is also available. The app does not modify `.obsidian` settings.

</details>

<details>
<summary><strong>Retrieve evidence or start read-only MCP</strong></summary>

```bash
noteption retrieve \
  --project-path "/path/to/project" \
  --format numbered \
  --query "What is implemented, and what has been verified?"

noteption source-read \
  --project-path "/path/to/project" \
  --file "src/example.ts" --start 1 --end 80

noteption mcp --home "/path/to/profile" --project-path "/path/to/project"
```

Returned originals are evidence, not a certification of answer accuracy or completeness. Review omitted scope and retrieve missing conditions as needed. See the [detailed reference, primarily in Korean](README.reference.md) for retrieval contracts and experimental features.

</details>

## Questions

<details>
<summary><strong>Do I need Obsidian?</strong></summary>

No. An ordinary Markdown directory works too. Some generated notes use wiki-link syntax, so link rendering depends on your editor.

</details>

<details>
<summary><strong>Where does my data go?</strong></summary>

Original documents live in the local directory or vault you choose. Settings and project registrations live under `~/.noteption/`. When used with an AI agent, context sent outside your machine depends on that host and model provider's configuration.

</details>

<details>
<summary><strong>Does it remember every conversation automatically?</strong></summary>

It does not archive every conversation. Workflows read connected project documents and record relevant work, decisions, and issues according to your request. You can inspect the saved records directly.

</details>

<details>
<summary><strong>How are the plugin and MCP different?</strong></summary>

Plugins provide reading and recording workflows. MCP exposes read-only evidence tools for a selected project. Starting MCP does not create a connection or write work records.

</details>

## Build with us

[Report a bug or suggest a feature](https://github.com/littleduck1219/noteption/issues). Include your environment, reproduction steps, and expected versus actual behavior. Remove private paths and secrets from logs and screenshots before sharing.

<details>
<summary><strong>Development checks</strong></summary>

Run from the current development checkout:

```bash
npm test
npm --prefix desktop run test:ui
npm run desktop:test
npm --prefix desktop run build
npm run pack:dry-run
```

Desktop test/build scripts require Apple Silicon macOS. `npm run check` also reads local configuration and runs a connection dry-run, so use a configured environment.

</details>

[한국어](README.ko.md) · [Detailed reference](README.reference.md) · [Release readiness](docs/releases/2026-12-15-readiness.md)

<sub>Package license: UNLICENSED. Included dependencies and third-party assets retain their own terms.</sub>
