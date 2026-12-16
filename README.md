<p align="center">
  <img src="docs/brand/readme-hero.png" alt="Noteption — Your projects. Your memory." width="100%">
</p>

<h1 align="center">Noteption</h1>

<p align="center">
  A macOS and Linux app, CLI, and agent plugin for Markdown project documentation.<br>
  Manage notes, decisions, issues, and work records in a folder or Obsidian vault.
</p>

<p align="center">
  <strong>Apple Silicon macOS · Linux preview</strong> · Markdown &amp; Obsidian · Codex &amp; Claude Code<br>
  <sub>In development · Source-based setup · Local desktop builds</sub>
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#benefits">Benefits</a> ·
  <a href="#measurements">Measurements</a> ·
  <a href="#inside-the-app">The app</a> ·
  <a href="#supported-today">Support</a> ·
  <a href="#get-started">Get started</a> ·
  <a href="#questions">Questions</a>
</p>

<p align="center"><strong>English</strong> · <a href="README.ko.md">한국어</a></p>

---

## Overview

Noteption connects a source project to a Markdown wiki. The desktop app manages documents and shared cheatsheets. CLI commands and agent workflows read and record project context. The files can also be opened in a Markdown editor.

## Benefits

<table>
<tr>
<td width="33%" valign="top">
<h3>Session context</h3>
Record current state and next steps so they can be consulted in a later session.
</td>
<td width="33%" valign="top">
<h3>Decision history</h3>
Store decisions, their reasons, and verification results alongside work records.
</td>
<td width="33%" valign="top">
<h3>Shared references</h3>
Maintain one cheatsheet document and link it to related projects.
</td>
</tr>
</table>

Agent workflows can record completed work, errors, and follow-ups. Records remain available for review and later tasks.

Records need to be maintained. Retrieval speed, token savings, and recall vary by task and have no general performance guarantee.

## Measurements

Historical development comparisons from December 14, 2026. These compare Noteption revisions, not Noteption against an unaided workflow.

| One known-file editing task, 3 runs per version | Before | After | Change |
| --- | ---: | ---: | ---: |
| Mean uncached input + output tokens | 16,421 | 8,541 | −47.99% |
| Mean task completion time, including preparation | 34.15 s | 28.53 s | −16.46% |
| Independent edit checks passed | 3/3 | 3/3 | unchanged |

These are whole-task time and bounded edit-correctness results, **not isolated search latency or general answer accuracy**. A separate three-task cleanup comparison (6 runs per version) increased uncached tokens by **3.18%**, reduced completion time by **12.62%**, and passed edit checks in **6/6 runs on each side**. The experiments are separate and are not pooled.

Small synthetic samples, prescribed initial retrievals, and cache/model variation limit the conclusions. [Method, token breakdown, limitations, and source reports](docs/benchmarks/2026-12-14-summary.md).

## Inside the app

Choose a project, open its wiki, and manage Markdown documents and shared cheatsheets. Preview file changes before connecting a new project.

<p align="center">
  <img src="docs/screenshots/project-picker.png" alt="Noteption project list with the wiki project picker open" width="100%">
  <br>
  <sub>Browser-rendered app UI with demo data. No personal project data is shown.</sub>
</p>

### Storage and retrieval

- **Storage.** Use an ordinary folder or an Obsidian vault.
- **Record types.** Separate current context, runbooks, decisions, work records, issues, and follow-ups.
- **Source retrieval.** CLI and read-only MCP retrieval return original passages with source locations and snapshot hashes.
- **Project rules.** Existing project instructions take precedence over personal memory workflows.

<details>
<summary><strong>Project wiki structure</strong></summary>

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
| Desktop | Apple Silicon macOS and Linux preview; storage setup, project connection, wiki and cheatsheet management |
| CLI | Node.js 18+; configuration, connection, issue records, evidence retrieval |
| Agent plugins | Codex and Claude Code workflows and lifecycle hooks |
| MCP | Read-only tools bound to an explicit profile and project |
| Storage | Markdown directories and Obsidian vaults |

**Development preview.** Desktop builds are local builds; public macOS signing and notarization are not complete. Linux x86_64 packages are built on Ubuntu 22.04 CI. Linux arm64 can be built from source but is not runtime-verified. Intel Mac and Windows desktop builds are unsupported. CLI validation on Windows and Linux is not established here.

The desktop and current CLI work described here is in the development checkout. Linux preview packages are published by the Linux desktop release workflow after its checks pass. Check the [release readiness record](docs/releases/2026-12-15-readiness.md) before choosing a revision to run.

## Get started

### 1. Prepare the source

Use a checkout containing `bin/noteption.mjs` and the current dependencies. From that checkout:

```bash
npm ci
npm run install:local
```

You can also run `node /path/to/noteption/bin/noteption.mjs` without installing the global command.

### 2. Configure storage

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

### 4. Install an agent plugin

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

## Feedback and development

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

Desktop test/build scripts support Apple Silicon macOS and Linux x64/arm64. `npm run check` also reads local configuration and runs a connection dry-run, so use a configured environment.

</details>

[Detailed reference](README.reference.md) · [Release readiness](docs/releases/2026-12-15-readiness.md)

<sub>Package license: UNLICENSED. Included dependencies and third-party assets retain their own terms.</sub>

## Linux desktop (preview)

Download `.deb` or `.AppImage` from [Releases](https://github.com/littleduck1219/noteption/releases). The initial release targets x86_64 on Ubuntu 22.04. CI runs tests, builds both packages and performs a headless native launch smoke test; this is not exhaustive GUI verification on every distribution.

```bash
sudo apt install ./noteption_*.deb
# Or use the AppImage (may require libfuse2):
chmod +x noteption_*.AppImage
./noteption_*.AppImage
```

To build from source on Debian/Ubuntu, install Node.js 22+, Rust stable and the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/):

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
npm ci
npm --prefix desktop ci
npm run desktop:dev
# Tests and release packages:
npm run desktop:test
npm run desktop:build
```

Packages appear under `desktop/src-tauri/target/release/bundle/{deb,appimage}/`. Obsidian detection uses `$XDG_CONFIG_HOME/obsidian/obsidian.json` or `~/.config/obsidian/obsidian.json`. Sandboxed Obsidian installations can use manual vault selection. Source paths in `~/.noteption/projects.json` are local to each computer; syncing a vault does not make another machine's source path accessible.
