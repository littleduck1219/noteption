---
name: cheatsheet
description: Use when the user invokes noteption:cheatsheet or requests reusable formulas, practical tips, quick references or cheatsheets shared across projects.
---

# Shared cheatsheets

Read [the shared workspace contract](../noteption/references/workspace.md) first.

Keep one reusable Markdown source in the configured effective cheatsheet folder. If cheatsheetsRoot is absolute, use it directly; otherwise resolve it under storage.root. With cheatsheetsSeparate false this is contentRoot/Cheatsheets alongside Projects. With separation enabled it may be a distinct selected folder outside storage.root. A project supplies context and links; it does not own a copy. A standalone cheatsheet needs no project or Obsidian installation.

1. Resolve effective storage and search existing cheatsheets by subject, title and content before creating anything. Resolve ambiguous matches with the user. For a new detail note use `📘 <subject>.md`, validating the filename as a single safe component. A read/search request only returns matching notes.
2. For writing, distill supplied material into a compact reference: purpose, formula or procedure, symbol definitions and units, applicability/assumptions, one worked example, pitfalls, source and verification status. Include only sections relevant to the material. Do not invent formulas or mark them verified without checking the source and example; label unverified claims explicitly. Project-specific measurements/results stay in the project wiki.
3. Preserve existing raw frontmatter and unrelated content; follow shared conflict checks and read back the saved note. Do not initialize a project to save a shared cheatsheet.
4. If the user requests a project association (or explicitly supplies the originating project), resolve it by canonical projectPath/wikiRoot from the existing registry, in the same canonical storageRoot. IDs are registry `id` values, not slugs. If the project is missing or ambiguous, save authorized standalone content but report the association pending; never fabricate a registration. Do not infer an association merely from the current working directory.
5. Save body and association separately. Prefer desktop relationship controls when available. If editing the JSON directly, follow the exact contract below. An optional project wiki backlink must point to this shared source; it is not a replacement for the relation file.

## Relationship contract

`<storage.root>/.noteption/cheatsheet-links.json` is the single source. Version 1:

```json
{"version":1,"links":{"Cheatsheets/📘 Loop Engineering.md":["registered-project-id"]}}
```

The example folder is illustrative. For a folder inside storage.root, construct the key relative to **storage.root**, including configured cheatsheetsRoot, with `/` separators. For an external absolute folder, the key is `external:<canonical-absolute-note-path>` (for example `external:/Users/example/Reference/📘 Loop.md`). Do not prepend storage.root to an absolute folder or use a root-relative key for an external note. Inside-root absolute folder choices normalize to relative paths and retain existing keys. The relationship file itself stays in storage.root/.noteption/cheatsheet-links.json. The note must already exist.

Read the complete registry and relationship file first. Validate version 1, a links object with arrays of string IDs, bounded UTF-8 JSON and relative keys for inside-root notes or external keys for explicitly configured outside-root notes; preserve other entries and unrelated fields. Missing file starts with version 1 and empty links. Malformed/unsupported data blocks association changes without overwriting it; report any already-saved body separately. Reject symlinks and paths outside the effective configured cheatsheet folder. External keys are identifiers, not permission to access arbitrary absolute paths; verify the canonical note path is inside that selected folder. Only associate known same-storage IDs. Add requested IDs by merging/deduplicating with the current note's array, retaining existing associations. Remove an association only on explicit request; remove the key if its array becomes empty.

Recheck original config, registry, relationship bytes and note existence before atomic save; refuse changed inputs and retain the proposed change. Enforce the 1 MiB serialized limit and preserve permissions (new relationship file 0600). Read back the note's entry and report associated project names/IDs. If writing cannot meet these checks, leave relations unchanged and direct the user to desktop checkboxes → 연결 저장; do not claim success.

Example: `noteption:cheatsheet 이 루프 공식을 업무용으로 저장하고 Loop Lab 프로젝트와 연결해줘` produces one shared reference plus a registry-backed association.
