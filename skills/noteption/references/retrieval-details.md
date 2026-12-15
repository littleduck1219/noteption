# Detailed retrieval contract

Read only the section relevant to the current API or evidence question. This is reference material, not a mandatory per-request checklist.

## Answer and citation check

For each requested part, explicitly state the applicable inputs/domains, checks and rejection conditions in evaluation order, the object each default or limit applies to, and the outcome. Retain applicable unit steps and operator effects within prior guards. Support these premises with that part’s own cited scope; evidence cited only in another part does not supply a missing premise. Reuse visible originals. This checklist is guidance, not a completeness or execution certificate.

For compound memory questions, preserve every requested part in the query: use the full question within CLI limits, or repeat `--query` with each facet and its shared context. Do not shorten away current decisions, comparisons, conditions or limitations. A MATCH or nonzero facet count does not establish that every requested part has supporting evidence.

Before answering, match each original requested part to the evidence and each added claim, including caveats and absence statements, to the actual cited rows. If a requested part remains unsupported, retrieve that missing facet or explicitly report it unresolved. A citation elsewhere in the answer does not support an uncited claim in this point. Reuse visible originals; do not reread identical text just for this check. Preserve enumerated affected controls, quantities, conditions and statuses when summarizing; say what remains unknown. For human-readable evidence use `retrieve --format numbered`: `numberedText` prefixes each physical source line with its original line number and replaces `text` in that view only. Base JSON mode retains raw `text`. Cite a printed line containing the fact or the returned snapshot range; do not count escaped JSON newlines or invent an exact single-line anchor. The view remains original evidence, not a verified answer. Do not add a duplicate read solely to obtain the same text.

## Supporting citation ranges

In numbered output, combine `path` with `citationRange` as the default source address. Narrow only after checking that the narrower printed rows support every associated claim. `citationScope: full-file` means the returned UTF-16 interval covers that file; `excerpt` does not support unseen characters, including the rest of a partially returned line. Neither proves absence in other files or verifies an answer.

For direct reads, cite the inspected implementation body and relevant branches or the exact observation record. A signature or design comment alone does not support implementation details. Qualify absence statements to the inspected originals and cite their complete relevant scope. Reuse already visible evidence; do not add a reread solely to produce a citation.

## Verification context

Retrieval joins recognized Markdown verification/result sections with their adjacent limitations or scope under the same parent, when the continuous original interval fits the shared budget. A document title does not force unrelated background into a more specific result. The context proposal is at most 4096 raw bytes and retains source/code reservation and the normal response byte cap.

If identified related context cannot be included in returned verification evidence, `requirements` contains `verification-context-incomplete` and `truncated` is true. Inspect the missing scope before describing verification as complete. This signal concerns recognized sections in the inspected file; its absence does not verify an answer, guarantee all limitations were found, or describe other files. Reuse already returned originals rather than repeating a blind search.

When omitted verification scope is known and bytes remain, optional `contextNavigation.sections` lists its exact same-file path, line range and UTF-16 offsets. These are unread locations, not original text or citable facts. Read the needed location before citing its content. The pointer list is bounded and `contextNavigation.truncated` only describes that list; even a complete list does not mean its missing content was returned. The incomplete-context requirement remains when no pointer fits.


## Scoped empty-knowledge navigation

The opt-in empty-knowledge map names its inspected wiki and optional project-linked cheatsheet roots relative to the printed source root. A relative `..` identifies a registered knowledge location outside the source folder. `linkedCheatsheets` describes only documents associated with the selected project; unrelated Markdown can still exist in that folder. The scan reports eligible originals in those scopes at scan time, with changes requiring a recheck. It does not establish global file absence.

The complete structured root line is limited to768UTF-8bytes. If complete scope cannot be represented safely, ordinary retrieval remains available. Scope and review guidance take priority over unread filenames within the2400byte map-context cap; trimmed filename maps retain their indexed count and mark truncation. No extra source-body scan is introduced. Per-part review asks for stated defaults, limits and order, applicable unit steps and operator effects within prior guards/input domains. In original-bearing contexts this reminder uses only bytes left after original and existing navigation packing. These prompts do not verify answers, completeness or model attention.

## Exact source reads

When a source path and rows are known, `noteption source-read --home <profile> --project-path <project> --file <source-relative-path> --start <first-row> --end <last-row>` returns that exact numbered original with its hash and citation range. Read 1–200 valid physical rows per call. The CLI defaults to 12000 bytes; an explicit 1500..24000 byte budget is respected and oversized output fails rather than silently truncating. A branded byte-budget failure reports requiredBytes and a suggestedBudget, or requests a narrower range when it exceeds the maximum. Optional `--expected-hash <sha256>` rejects changed snapshots.

For an unfamiliar large JS/TS/Rust file, optional `symbols --file <path>` gives unread declaration locations. Keep only the same `--home` and project selector when changing subcommands; query/mode/format options belong to retrieval. Choose needed bodies and shared guards, reuse visible originals and cite only supported claims. Direct file reads remain available. When registered knowledge is conclusively empty, the opt-in map offers source-read navigation and a source-only fallback lookup; existing knowledge and uncertain scans retain their previous lookup paths.

## Source control prefixes

Selected JS/TS originals can expand to include enclosing syntactic control prefixes when the continuous original interval is at most 4096 raw bytes and fits the shared response budget. Existing selected originals and facet annotations are retained. This is partial syntax recovery; early returns, helper effects, bindings and runtime behavior still require source interpretation. Rust and unsupported or failed/over-budget analysis retain their existing behavior.

When detected control prefixes remain outside the returned originals, `requirements` contains `code-guard-context-incomplete` and `truncated` is true. Optional `contextNavigation.sections` provides exact unread missing locations when bytes remain. Inspect the needed condition before generalizing a branch; reuse conditions already present in returned originals. Missing pointers or an absent requirement do not certify control-flow completeness. A do-body prefix excludes its later condition; a switch prefix does not establish case matching or fallthrough. Source symbols, static prefixes and returned snapshots leave `answerVerified` false.

## Navigation role recovery

On a lexical MISS, bounded navigation can use several requested roles together and hints from filenames plus visible headings/first prose within the first 2048 UTF-8 bytes. It promotes role diversity before the file-map cap and returns at most two role-hinted originals; the separate small complete-corpus path retains its existing limits. YAML, code examples and HTML comments are excluded from prose hints. Current/old cues only guide navigation order and do not establish authority, adoption or verification. An oversized or unavailable required original can leave only the file map.

These remain unranked originals with `lexicalMatch: false`, `status: MISS` and `answerVerified: false`. This is bounded recovery across a possible vocabulary gap, not multilingual semantic search. A map or snapshot can remain incomplete: inspect missing requested evidence and use only actually returned original text as support. Reuse visible evidence without duplicate reads.


## Explicit read-only lookup profile

An explicit hook `--home` selects registration and retrieval under `<home>/.noteption`. Retain that same `--home` on lookup commands; invalid or unavailable selection must not silently switch to the default profile. This does not override the OS home or retarget unsupported setup/writing commands. Confirm the actual selected document/storage ownership before any separately authorized write.

A bounded source map can come from existing project markers or a unique canonical central registration when no marker exists. Repository-owned history and verification documents are source locations even when the question asks why or what was tested. Use known local evidence first; query missing memory facets when needed. Path presence is navigation, not body evidence or proof of completeness.


## Exact predicates and input domains

When explaining acceptance, rejection or branch conditions, quote the relevant original guard before any simplified interpretation. Preserve its negation and short-circuit structure. State only input-domain constraints the inspected source or an explicit contract establishes; label a narrower interpretation as conditional, never as the function's complete behavior. Inverse comparison operators need not describe the complement for unordered or nullable values. Conversely, a validated finite domain can justify a simpler interpretation: do not invent an exceptional case that the actual validator excludes. Reuse already visible originals; no duplicate read is required merely to restate a guard.


## Documented contracts and execution evidence

A comment or document can establish what contract is stated; cite that text when the question asks for the documented contract. Report it separately from what inspected implementation bodies establish and what execution records actually verified. Missing caller or runtime evidence limits runtime conclusions; it does not erase an explicitly stated contract. Conversely, a stated contract alone does not prove the caller implements it or that an execution occurred. Reuse visible originals.



## Public plain-text source references

Ordinary `.txt` files, case-insensitively, are eligible source references alongside Markdown. They can appear in the bounded source path map and source retrieval, including explicit `--mode code --file contract.txt`. Known paths may still be read directly without retrieval or registration. Code storage kind does not make a text contract an implementation: text references retain reference classification, with existing test/fixture precedence. Visible source text records may supply navigation-role hints like source Markdown; hints do not establish semantic completeness, authority or actual execution.

The existing private-name rule applies to every relative source path component in both maps and actual reads; it does not reject a project merely because its absolute parent name contains that word. Hidden/build/symlink/source-type exclusions, UTF-8/NUL checking and existing file/scan/map/output caps remain. Metadata navigation reads no bodies, so a `.txt` filename is only a candidate and binary-disguised contents can still fail the actual read. The current policy has no blanket logs-directory exclusion: `logs/notes.txt` can be eligible while `.log` remains unsupported. Additional text files compete for bounded scan bytes and path slots; do not infer that an absent contract is nonexistent or that a map is exhaustive.



## Completed empty knowledge scans

Optional `knowledgeScope: {state: "empty-indexed-scope", complete: true, indexedDocuments: 0}` means this completed, warning-free, untruncated scan found no eligible originals in the queried knowledge roots listed in `roots`. It does not mean the directory is physically empty, that other stores have no notes, or that all requested evidence is absent. Nonmatching active documents prevent this signal; inactive, hidden, unlinked or unsupported files may exist outside the eligible selection. Missing metadata is unknown, including when no spare response bytes remain. Avoid repeating unchanged searches in that same scope; use the supplied source paths, verify the selected connection if records were expected, and recheck after changes.

The opt-in prefetch lookup retains `--mode mixed` and the same explicit `--home` as its initial retrieval. A metadata-only `NOTEPTION ACTIVE` context can describe a MISS or an original that did not fit the hook budget. It supplies navigation, not a matched original or a verified answer; retrieval status and evidence remain unchanged.


## Experimental source file maps

The opt-in evidence hook accepts `--prefetch --project-map` for a bounded `sourceProjectMap` of unread file locations. Paths are relative to its supplied source root. Open the needed originals before citing; file names, `indexedFiles`, and `truncated:false` do not establish whole-project completeness, semantic relationships or answer correctness. A map-only `NOTEPTION ACTIVE` context contains no citeable original body. Ordinary prefetch and default plugin manifests do not enable this map flag.



## Experimental declaration maps

Opt-in project-map lookups may include `sourceSymbolMap`: unread top-level JS/TS/Rust callable names and definition rows. Use a fitting location to select the next original; the map is not body evidence, a relevance ranking, resolved binding or verified answer. It favors syntax visibility modifiers and distributes locations across files, with up to16 files and2 names per file under the shared metadata budget. `indexedFiles` counts only files where callable sites were found; parser coverage and whole-project completeness remain unknown. A missing function can be omitted by language, syntax, file or byte limits. Existing originals retain priority; inspect a target before citing its content.


## Focused helper originals

An explicit `retrieve --file <source-relative-path> --symbol <name> --callees` can provide unranked `calleeSnapshots` containing bounded original helper/reference declarations. Reuse their actual text when it supports the requested point. These are unresolved syntax candidates, not resolved bindings, extra lexical matches or verified answers. A referenced declaration may be mutable or computed; do not evaluate it as a certified constant.

Named callable lookup focuses on the selected declaration; missing/scalar symbols must not expand unrelated whole-file calls. Check snapshot/global `truncated` and `indexPartial`, then inspect missing guards or dependencies as needed. `callee-context-incomplete` may be absent when response space runs out. False flags do not certify semantic completeness or unsupported syntax. Ordinary lookups do not preload these helper bodies. Project maps do not follow calls or append helper bodies. Explicit `--file ... --callees` follows selected original syntax; query-name-only locators and prose examples do not establish body evidence. `callees:true` is an explicit opt-in requiring a source file; `callees:false` leaves helper traversal disabled. Preserve original citations and distinguish unread locations from provided originals.

Explicit helper packing uses remaining bytes and does not replace selected originals. The first original, implementations, test source and project knowledge are retained. Check updated facets, `omittedByBudget` and `truncated`; helper bodies never increase lexical facet counts. A partial overlap that leaves unseen helper text is marked incomplete even when the body is suppressed to avoid duplicate reads. Neither a fitting helper nor a source-role reservation proves task relevance or completeness.

## Known source declaration locations

For a known large JS/TS/Rust file, `noteption symbols --file <source-relative-path> --project-path <project>` can locate named declarations without loading their bodies into the response. It is optional navigation, not a required source-read gateway. Choose the needed declaration, then use focused `retrieve --file --symbol --callees --format numbered` or a direct range read. Reuse visible originals and follow only missing guards/dependencies instead of repeating a whole file dump.

Symbol locations have `evidence:false`, `ranked:false`, `coverage:unverified`; owner and public are syntax labels, not actual bindings, accessibility or execution. Empty results and false truncation do not certify absence or parser completeness. Read the actual target before citing content. A map or compact selected declaration does not establish all guards; respect actual returned ranges and `context.complete` when present.

## Template-owned source fragments

Source originals can classify a JS/TS excerpt contained in template syntax as `reference` while retaining `kind: code`, source path, original bytes and citation range. Such fragments may contain executable interpolations; the role does not mean static text or evaluated output. Whole generator functions, interpolation-only code, boundary-crossing chunks and unsupported/failed syntax retain existing classification. Initial ranking weights use candidate ranges. Returned roles and subsequent source-role accounting are recomputed from the actual ranges, including expansions. Templates remain searchable; this distinction does not certify task relevance or completeness.

## Distinct-original budget reservation

Before optional context expansion, retrieval preserves the fitting source/knowledge or source-role pair and can reserve a further nonoverlapping original that adds matched terms or an unserved requested facet. Exact encoded costs, duplicate/per-file checks and result limits apply. Pending reservations survive later optional expansions; a same-snapshot expansion containing the whole reserved range can fulfil the promise without duplicate text. Promised originals are protected from optional map and helper packing. Mandatory bounds and safety handling remain authoritative. Lexical novelty and facet-origin service do not verify relevance, completeness or an answer.

## Current navigation scope

A MATCH may include missing-role document locations in `knowledgeNavigation`, but never auto-appends supplemental bodies or small source corpora. `sourceKnowledgeNavigation` links a selected source file to eligible documents by explicit textual references. Open relevant originals before changing behavior. Project-map mode does not trigger call traversal; use explicit `--file ... --symbol ... --callees`.
