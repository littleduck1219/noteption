---
name: noteption
description: Use when the user asks to connect a project to noteption, initialize project wiki docs, create project pointer files, or invokes the noteption connection entry.
---

# noteption — project connection

Read [the shared workspace contract](references/workspace.md) first. This entry preserves the original connection workflow for Obsidian vaults and ordinary directories.

If the request is project progress, use `project`; if it is project knowledge editing, use `wiki`; if it is a reusable formula or reference, use `cheatsheet`. Those operations do not run setup.

1. Inspect the actual project root, existing instructions, pointer files and .gitignore. Never run setup from home. Use an explicit `--project-path` when needed.
2. Resolve configured storage using the shared contract. If unconfigured, ask for folder/type or use desktop Settings. Save the chosen folder with `noteption config set-storage --root "/chosen/path" --kind directory` (or `obsidian`). Use the GitHub npx fallback below if no local CLI exists. Do not replace a valid existing storage configuration.
3. Prefer `noteption setup --project-path "/actual/project" --dry-run`, then apply without `--dry-run` after inspecting the generated paths. If unavailable, use `npx github:littleduck1219/noteption setup` with the same arguments; inspect that CLI's `--help` because a published version may differ. Never use `--force` implicitly.
4. Preserve team-owned AGENTS.md, CLAUDE.md and CODEX.md. If they contain unrelated rules, use the desktop project connection flow, which writes `.noteption/CODEX.md`, rather than modifying team files. Keep `.noteption/` ignored. If that flow is unavailable, report the connection blocked before modifying team files; do not invent a CLI pointer option.
5. Read the generated pointer. Verify Project Root, Active Context, Runbook, Session Brief, Decision Log, Work Records, Follow-ups and Issue Map exist.
6. Fill missing Runbook details from real project files: install/run/build/test/services/environment for software; writing/publishing/operating workflows for other projects. Mark unknown facts unverified. Preserve human-written content unless a refresh was requested.

New filename roles: 📒 project root; 📕 hubs; 📗 operational/rule/template documents; 📘 detail/work/issue/follow-up records. Never create 📄 notes.

Return the command actually run, connected paths, preserved team files and Runbook unknowns. CLI setup does not automatically create a desktop registry entry; do not claim desktop registration without checking it.
