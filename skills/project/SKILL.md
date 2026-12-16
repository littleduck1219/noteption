---
name: project
description: Use when the user invokes noteption:project or requests project connection, progress tracking, work records, decisions, issues or follow-ups.
---

# Project connection and tracking

Read [the shared workspace contract](../noteption/references/workspace.md) first.

| Request | Action |
| --- | --- |
| Connect a new project | Use the existing `noteption` connection skill in `../noteption/SKILL.md`. |
| Progress/status | Query relevant current-state passages first and verify their source; distinguish completed, verified, blocked and next work. |
| Record completed work | Append a `📘` dated entry under the existing Work Records task folder; link it from the Work Records hub. |
| Decision | Record the decision, evidence, tradeoff and consequence in Decision Log. |
| Issue/log | Create/update an Issue Record with Error Signature and Recognition Rule; link Issue Map/Issue Records hub. |
| Deferred operational change | Add a `📘` entry under `90 Operations/92 Follow-ups/` and link the Follow-ups hub. |

For progress writes, update Active Context and Session Brief only with relevant verified changes and next steps; update Runbook when operating commands actually changed. Reuse the project's existing folders and links. Preserve history and human-written content.

An existing project tracking request does not run setup/connect-project or recreate the wiki. If no pointer exists, check registered projects by canonical projectPath. If still unconnected, report that state and ask for the target project/storage before creating a connection. Do not turn a status-only request into initialization or a work record.

Reusable formulas and techniques belong in the `cheatsheet` workflow. Project-specific outcomes stay here, with links to shared knowledge rather than copies.

Example: `noteption:project 오늘 검증한 루프 계산기 개발 내용 기록해줘` records work and evidence in the existing project, without setup.

Return the project, changed record paths, checks actually performed and next task. Do not mark unfinished work complete.
