#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { queryMemory, readMemory, exploreMemory, retrieveMemory, inspectSource, readSourceRange, sourceRangeBudgetDetails, buildPreparedNavigation, lookupPreparedNavigation } from "../lib/retrieval.mjs";
import { createStorage, resolveStorage, storagePath } from "../lib/storage.mjs";
const CONFIG_DIR = path.join(os.homedir(), ".noteption");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
const IGNORE_BLOCK = `# AI Wiki / LLM session pointers
/CODEX.md
/CLAUDE.md
/GEMINI.md
/AGENTS.md
/docs/ai/
/.claude/
/.codex/
`;

async function main() {
  const [command, ...argv] = process.argv.slice(2);
  if (command === "navigation") {
    const [action,...flags]=argv;
    const help="Usage: noteption navigation build|lookup --home <profile> (--project-path <folder> | --project <id|name>)\nlookup requires --query <text>; optional --budget 384..12000. Locations are unread snapshots, not evidence.";
    if ((argv.length===1 && ["--help","-h"].includes(action)) || (["build","lookup"].includes(action) && flags.length===1 && ["--help","-h"].includes(flags[0]))) { console.log(help); return; }
    if (!["build","lookup"].includes(action)) fail(help);
    const allowed=new Set(["--home","--project","--project-path",...(action==="lookup"?["--query","--budget"]:[])]),seen=new Set();
    for(let i=0;i<flags.length;i+=2){const flag=flags[i],value=flags[i+1];if(!allowed.has(flag))fail(`Unsupported navigation option: ${flag}`);if(seen.has(flag))fail(`Duplicate ${flag} option`);seen.add(flag);if(!value||value.startsWith("-")||!value.trim())fail(`Missing value for ${flag}`);if(flag==="--budget"&&!/^[1-9]\d*$/.test(value))fail("Invalid navigation budget");}
    const args=parseArgs(flags);if(args.budget!==undefined)args.budget=Number(args.budget);
    console.log(JSON.stringify(action==="build"?buildPreparedNavigation(args):lookupPreparedNavigation(args)));return;
  }
  if (command === "mcp") {
    if (argv.length === 1 && ["--help", "-h"].includes(argv[0])) {
      console.log("Usage: noteption mcp --home <profile> (--project-path <folder> | --project <id|name>)\nRead-only MCP server over newline-delimited JSON stdio.");
      return;
    }
    const allowed = new Set(["--home", "--project-path", "--project"]);
    const seen = new Set();
    for (let index = 0; index < argv.length; index += 2) {
      const flag = argv[index];
      if (!allowed.has(flag)) fail(`Unsupported option for mcp: ${flag}`);
      if (seen.has(flag)) fail(`Duplicate ${flag} option`);
      seen.add(flag);
      const value = argv[index + 1];
      if (!value || value.startsWith("-") || !value.trim()) fail(`Missing value for ${flag}`);
    }
    if (!seen.has("--home")) fail("mcp requires --home <profile>");
    if (seen.has("--project") === seen.has("--project-path")) fail("mcp requires exactly one of --project or --project-path");
    const { serveMcp } = await import("../lib/mcp-server.mjs");
    await serveMcp(parseArgs(argv));
    return;
  }
  if (!["retrieve", "source-read"].includes(command) && argv.includes("--callees")) fail("--callees is available only for retrieve or source-read");

  if (!command || command === "--help" || command === "-h") {
    printMainHelp();
    return;
  }

  if (command === "source-read") {
    if (argv.length === 1 && ["--help", "-h"].includes(argv[0])) {
      printSourceReadHelp();
      return;
    }
    const allowed = new Set(["--file", "--symbol", "--callees", "--start", "--end", "--expected-hash", "--budget", "--home", "--project", "--project-path"]);
    const seen = new Set();
    for (let index = 0; index < argv.length;) {
      const flag = argv[index], value = argv[index + 1];
      if (!allowed.has(flag)) fail(`Unsupported option for source-read: ${flag}`);
      if (seen.has(flag)) fail(`Duplicate ${flag} option`);
      seen.add(flag);
      if (flag === "--callees") { index += 1; continue; }
      index += 2;
      if (!value || value.startsWith("-") || !value.trim()) fail(`Missing value for ${flag}`);
      if (["--start", "--end", "--budget"].includes(flag) && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) fail(`${flag} must be a positive safe integer`);
    }
    const args = parseArgs(argv);
    if (args.symbol === undefined) for (const key of ["file", "start", "end"]) if (!args[key]) fail(`source-read requires --${key}`);
    if (args.project !== undefined && args.projectPath !== undefined) fail("Use either --project or --project-path, not both");
    if (args.start !== undefined) args.start = Number(args.start);
    if (args.end !== undefined) args.end = Number(args.end);
    args.budget = args.budget === undefined ? 12000 : Number(args.budget);
    try {
      console.log(JSON.stringify(readSourceRange(args)));
    } catch (error) {
      const details = sourceRangeBudgetDetails(error);
      if (!details) throw error;
      const suggestedBudget = details.requiredBytes <= details.maxBudget ? Math.ceil(details.requiredBytes / 1000) * 1000 : null;
      fail(JSON.stringify({error:{...details,suggestedBudget,retry:suggestedBudget === null ? "narrow_range" : "increase_budget"}}));
    }
    return;
  }

  if (command === "symbols") {
    if (argv.length === 1 && ["--help", "-h"].includes(argv[0])) {
      printSymbolsHelp();
      return;
    }
    const allowed = new Set(["--file", "--project-path", "--project", "--home", "--budget"]);
    const seen = new Set();
    for (let index = 0; index < argv.length; index += 2) {
      const flag = argv[index];
      if (!allowed.has(flag)) fail(`Unsupported option for symbols: ${flag}`);
      if (seen.has(flag)) fail(`Duplicate ${flag} option`);
      seen.add(flag);
      const value = argv[index + 1];
      if (!value || value.startsWith("--") || value === "-h") fail(`Missing value for ${flag}`);
    }
    const args = parseArgs(argv);
    if (!args.file) fail("symbols requires --file <source-relative-path>");
    if (args.project !== undefined && args.projectPath !== undefined) fail("Use either --project or --project-path, not both");
    console.log(JSON.stringify(inspectSource(args)));
    return;
  }

  if (["retrieve", "query", "read", "explore"].includes(command)) {
    if (argv.includes('--help') || argv.includes('-h')) {
      console.log('noteption retrieve <question> [--query <facet> ... | --queries <JSON-array>] [--symbol <identifier>] [--selection fixed|adaptive] [--format json|numbered] [--mode auto|code|knowledge|mixed] [--file <source-relative-path>] [--callees] [--project <id|name>] [--project-path <folder>] [--scope project|cheatsheet] [--budget 6000] [--limit 4]\nnoteption query --query <question> [--project <id|name>] [--project-path <folder>] [--scope project|cheatsheet] [--budget 6000] [--limit 3]\nnoteption read --ref <ref> [--project <id>]\nnoteption explore --ref <ref> [--project <id>]'); return;
    }
    const args = parseArgs(["query", "retrieve"].includes(command) && argv[0] && !argv[0].startsWith("--") ? ["--query", ...argv] : argv, { repeatQuery: command === "retrieve" });
    if (command !== "retrieve" && args.format !== undefined) fail("--format is available only for retrieve");
    if (command === "retrieve" && Array.isArray(args.query)) {
      if (args.queries !== undefined) fail("Use repeated --query or --queries, not both");
      args.queries = args.query;
      delete args.query;
    }
    const result = ({ retrieve: retrieveMemory, query: queryMemory, read: readMemory, explore: exploreMemory })[command](args);
    console.log(JSON.stringify(result)); return;
  }

  if (command === "connect-project") {
    connectProject(parseArgs(argv));
    return;
  }

  if (command === "setup") {
    setupProject(parseArgs(argv));
    return;
  }

  if (command === "config") {
    configCommand(argv);
    return;
  }

  if (command === "record-issue") {
    recordIssue(parseArgs(argv));
    return;
  }

  fail(`Unknown command: ${command}`);
}

function printMainHelp() {
  console.log(`noteption CLI

Usage:
  noteption source-read --file <path> --start <row> --end <row> [--project-path <folder> | --project <id|name>] [--home <profile>]
  noteption setup [--project-name <name>]
  noteption config set-vault --vault <path>
  noteption connect-project [--root <path> | --vault <path>] --project-name <name> --project-slug <slug> --project-path <repo>

Commands:
  mcp               Serve read-only MCP tools for an explicit home and project
  retrieve          Route to code/knowledge and return citeable original snapshots
  navigation        Build or look up prepared unread source locations (explicit profile)
  source-read       Read exact numbered source rows with snapshot hash and anchors
  symbols           List unread source declarations with syntax owners, without bodies
  query             Retrieve ranked, bounded Markdown evidence for a question
  read              Read and verify a selected evidence reference
  explore           List scoped linked notes without loading their bodies
  setup             Infer defaults from the current repo and connect it to noteption
  config            Save or show noteption CLI settings
  connect-project   Create or update an Obsidian project wiki and repo pointer files
  record-issue      Create an issue record note and index it under Issue Records
`);
}

function printSourceReadHelp() {
  console.log(`Usage:
  noteption source-read --file <source-relative-path> --start <row> --end <row> [--project-path <folder> | --project <id|name>] [--home <profile>] [--expected-hash <sha256>] [--budget 12000]

Read 1–200 exact physical source rows as numbered JSON originals with hash and citation anchors.
Or use --symbol <identifier> [--file <path>] [--callees] for a full top-level declaration and bounded same-file helper candidates.
Without --file this requires a current prepared navigation snapshot; it never builds one automatically.
Symbol syntax coverage and helper bindings remain unverified; external and dynamic dependencies remain unresolved.
Budget is 1500..24000 bytes; default 12000. Oversized ranges report a suggested budget or ask for a narrower range.
Snapshots are checked source text, not verified answers or runtime evidence.
`);
}

function printSymbolsHelp() {
  console.log(`Usage:
  noteption symbols --file <source-relative-path> [--project-path <folder> | --project <id|name>] [--home <profile>] [--budget 3000]

List bounded JS/TS/Rust callable locations, including methods/local functions, without a query.
Owner and public describe syntax only, not resolved bindings, access or complete parser coverage.
Output is unread syntax navigation with unverified coverage, not body or runtime evidence.
`);
}

function printSetupHelp() {
  console.log(`Usage:
  noteption setup [--root <path> | --vault <path>] [--project-name <name>] [--project-slug <slug>] [--project-path <repo>] [--dry-run] [--force]

Options:
  --root           Storage directory (independent of saved settings)
  --kind           directory (default) or obsidian
  --projects-root  Relative wiki location (default: Projects)
  --cheatsheets-root Relative cheatsheet location (default: Cheatsheets)
  --vault          Legacy Obsidian vault option
  --project-name   Display name, defaults to the project folder name
  --project-slug   Folder slug, defaults to a slugified project name
  --project-path   Local repo/project path, defaults to current working directory
  --dry-run        Print actions without writing files
  --force          Overwrite existing generated wiki files
`);
}

function printConfigHelp() {
  console.log(`Usage:
  noteption config set-storage --root <path> [--kind directory|obsidian] [--projects-root Projects] [--cheatsheets-root Cheatsheets]
  noteption config set-vault --vault <path>
  noteption config show

Options:
  --atlas-enabled true|false (default: false)
  --atlas-property Frontmatter key (default: Atlas)
  --atlas-connector Parent index note name
  --atlas-folder  Relative folder containing the index note
  --vault          Legacy Obsidian vault path to save for future setup commands

Layout options:
  --content-root <relative-folder> --index-enabled true|false --index-path <relative.md>
  --cheatsheets-separate true|false --cheatsheets-root <relative-or-absolute-folder>

Config file:
  ${CONFIG_FILE}
`);
}

function printConnectHelp() {
  console.log(`Usage:
  noteption connect-project [--root <path> | --vault <path>] --project-name <name> --project-slug <slug> --project-path <repo> [--dry-run] [--force]

Options:
  --vault          Obsidian vault path
  --project-name   Display name, e.g. "VM Migrator"
  --project-slug   Folder slug, e.g. "vm-migrator"
  --project-path   Local repo/project path to receive pointer files and .gitignore rules
  --dry-run        Print actions without writing files
  --force          Overwrite existing generated wiki files
`);
}

function configCommand(argv) {
  const [subcommand, ...rest] = argv;

  if (!subcommand || subcommand === "--help" || subcommand === "-h") {
    printConfigHelp();
    return;
  }

  if (subcommand === "show") {
    console.log(JSON.stringify(readConfig(), null, 2));
    return;
  }

  if (subcommand === "set-storage") {
    const args = parseArgs(rest);
    const atlasEnabled = args.atlasEnabled ?? "false";
    if (!["true", "false"].includes(atlasEnabled)) fail("--atlas-enabled must be true or false");
    for (const name of ['indexEnabled', 'cheatsheetsSeparate']) {
      if (args[name] !== undefined) {
        if (!['true','false'].includes(args[name])) fail(`--${toKebab(name)} must be true or false`);
        args[name] = args[name] === 'true';
      }
    }
    const storage = createStorage({ ...args, atlas: {
      enabled: atlasEnabled === "true", property: args.atlasProperty,
      projectConnector: args.atlasConnector, connectorFolder: args.atlasFolder,
    } });
    saveConfig({ ...readConfig(), storage });
    console.log(`saved storage: ${storage.root}`);
    return;
  }

  if (subcommand === "set-vault") {
    const args = parseArgs(rest);
    if (!args.vault) fail("Missing required option: --vault");
    const vault = path.resolve(args.vault);
    createStorage({ root: vault, kind: "obsidian" });
    const config = { ...readConfig(), vault };
    delete config.storage;
    saveConfig(config);
    console.log(`saved vault: ${vault}`);
    return;
  }

  fail(`Unknown config command: ${subcommand}`);
}

function printRecordIssueHelp() {
  console.log(`Usage:
  noteption record-issue [--root <path> | --vault <path>] --project-name <name> --project-slug <slug> --title <title> --summary <summary> --error-signature <text> --recognition-rule <text> [--category <name>] [--dry-run]

Options:
  --vault              Obsidian vault path
  --project-name       Display name, e.g. "VM Migrator"
  --project-slug       Folder slug, e.g. "vm-migrator"
  --title              Issue title without date
  --summary            Short issue summary
  --error-signature    Exact log or error code that identifies this issue
  --recognition-rule   Sentence explaining when this issue should be recognized
  --category           Category label, defaults to "Installation"
  --dry-run            Print actions without writing files
`);
}

function parseArgs(argv, { repeatQuery = false } = {}) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }
    if (arg === "--callees") {
      if (args.callees !== undefined) fail("Duplicate --callees flag");
      args.callees = true;
      continue;
    }
    if (arg === "--dry-run") {
      args.dryRun = true;
      continue;
    }
    if (arg === "--force") {
      args.force = true;
      continue;
    }
    if (!arg.startsWith("--")) fail(`Unexpected argument: ${arg}`);
    const key = toCamel(arg.slice(2));
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) fail(`Missing value for ${arg}`);
    if (repeatQuery && key === "query" && args.query !== undefined) {
      if (Array.isArray(args.query)) args.query.push(value);
      else args.query = [args.query, value];
    } else args[key] = value;
    index += 1;
  }
  return args;
}

function setupProject(args) {
  if (args.help) {
    printSetupHelp();
    return;
  }

  const projectPath = path.resolve(args.projectPath || process.cwd());
  if (!args.projectPath && isHomeDirectory(projectPath)) {
    fail("Refusing to run setup from the home directory. Run this inside a project folder or pass --project-path /path/to/project.");
  }

  const projectName = args.projectName || inferProjectName(projectPath);
  const projectSlug = args.projectSlug || slugify(projectName);
  connectProject({
    ...args,
    projectName,
    projectSlug,
    projectPath,
  });
}

function connectProject(args) {
  if (args.help) {
    printConnectHelp();
    return;
  }

  for (const key of ["projectName", "projectSlug", "projectPath"]) {
    if (!args[key]) fail(`Missing required option: --${toKebab(key)}`);
  }

  const context = buildContext(args);
  const writes = buildProjectWrites(context);
  const updates = buildProjectUpdates(context);
  for (const file of writes.keys()) storagePath(context.storage.root, path.relative(context.storage.root, file));
  validateProjectTargets(context);
  if (context.storage.indexEnabled) {
    const index = storagePath(context.storage.root, context.storage.indexPath);
    if (index.startsWith(context.projectRoot + path.sep)) fail('Project index must be outside the project wiki.');
    const before = fs.existsSync(index) ? fs.readFileSync(index, 'utf8') : '# Projects\n';
    projectIndexContent(before, `[[${context.storage.projectsRoot}/${context.projectSlug}/📒 ${context.projectSlug}|📒 ${context.projectSlug}]]`);
  }
  if (context.storage.atlas.enabled) storagePath(context.storage.root, `${context.storage.atlas.connectorFolder}/${context.storage.atlas.projectConnector}.md`);

  for (const [file, content] of writes) {
    writeFile(file, content, context);
  }

  for (const update of updates) {
    update(context);
  }

  log(context, `done: ${context.projectName} connected to noteption`);
}

function recordIssue(args) {
  if (args.help) {
    printRecordIssueHelp();
    return;
  }

  for (const key of ["projectName", "projectSlug", "title", "summary", "errorSignature", "recognitionRule"]) {
    if (!args[key]) fail(`Missing required option: --${toKebab(key)}`);
  }

  const context = buildContext({ ...args, projectPath: args.projectPath || process.cwd() });
  const category = args.category || "Installation";
  const date = today();
  const safeTitle = args.title.replace(/[/:]/g, " ").replace(/\s+/g, " ").trim();
  const noteTitle = `📘 ${safeTitle}`;
  const issueFile = path.join(context.projectRoot, "90 Operations", "Issues", "10 Issue Records", `${noteTitle}.md`);
  const recordsHub = path.join(context.projectRoot, "90 Operations", "Issues", "10 Issue Records", `📕 ${context.projectSlug} Issue Records.md`);

  const content = issueRecordNote({
    projectName: context.projectName,
    projectSlug: context.projectSlug,
    title: args.title,
    summary: args.summary,
    errorSignature: args.errorSignature,
    recognitionRule: args.recognitionRule,
    category,
    date,
  });

  storagePath(context.storage.root, path.relative(context.storage.root, issueFile));
  storagePath(context.storage.root, path.relative(context.storage.root, recordsHub));
  writeFile(issueFile, formatRelations(content, context.storage), context);
  appendIssueRecord(recordsHub, noteTitle, context);
  log(context, `done: issue recorded as ${noteTitle}`);
}

function buildContext(args) {
  const storage = resolveStorage(args, readConfig());
  if (!/^[a-zA-Z0-9가-힣][a-zA-Z0-9가-힣_-]*$/.test(args.projectSlug)) fail("Invalid project slug.");
  const projectPath = path.resolve(args.projectPath);
  if (!fs.statSync(projectPath).isDirectory()) fail("Project path must be a directory.");
  const projectName = args.projectName;
  const projectSlug = args.projectSlug;
  const projectRoot = storagePath(storage.root, `${storage.projectsRoot}/${projectSlug}`);

  return {
    storage,
    projectPath,
    projectName,
    projectSlug,
    projectRoot,
    dryRun: Boolean(args.dryRun),
    force: Boolean(args.force),
  };
}

function buildProjectWrites(context) {
  const p = context.projectRoot;
  const n = context.projectName;
  const slug = context.projectSlug;
  const repo = context.projectPath;

  const writes = new Map([
    [path.join(p, `📒 ${slug}.md`), projectIndex(n, slug, repo, context.storage)],
    [path.join(p, "10 Features and Domains", `📕 ${slug} Features.md`), featureHub(n, slug)],
    [path.join(p, "20 Shared Assets", `📕 ${slug} Assets.md`), sharedHub(n, slug)],
    [path.join(p, "90 Operations", `📕 ${slug} Operations.md`), operationsHub(n, slug)],
    [path.join(p, "90 Operations", `📗 ${slug} Active Context.md`), activeContext(n, slug, repo)],
    [path.join(p, "90 Operations", `📗 ${slug} Runbook.md`), runbook(n, slug, repo)],
    [path.join(p, "90 Operations", `📗 ${slug} Decision Log.md`), decisionLog(n, slug)],
    [path.join(p, "90 Operations", `📗 ${slug} Session Brief.md`), sessionBrief(n, slug, repo, context.storage)],
    [path.join(p, "90 Operations", "91 Work Records", `📕 ${slug} Work Records.md`), workRecords(n, slug)],
    [path.join(p, "90 Operations", "92 Follow-ups", `📕 ${slug} Follow-ups.md`), followUps(n, slug)],
    [path.join(p, "90 Operations", "Issues", `📕 ${slug} Issue Map.md`), issueMap(n, slug)],
    [path.join(p, "90 Operations", "Issues", "00 Issue Rules", `📗 ${slug} Installation Issues.md`), issueCategory(n, slug)],
    [path.join(p, "90 Operations", "Issues", "10 Issue Records", `📕 ${slug} Issue Records.md`), issueRecords(n, slug)],
  ]);
  return new Map([...writes].map(([file, content]) => [file, formatRelations(content, context.storage)]));
}

function buildProjectUpdates(context) {
  return [
    () => upsertPointerDocs(context),
    () => appendGitignore(context),
    () => appendProjectWikiConnector(context),
  ];
}

function projectIndex(name, slug, repo, storage) {
  return note(`📒 ${slug}`, storage.atlas.enabled ? `[[${storage.atlas.projectConnector}]]` : "", ["noteption", "llm-wiki", "project", slug, "project-root", "hub"], `# ${slug}

${name} 프로젝트의 LLM Wiki 루트 문서다.

## Ontology Relations

- node_type: project
- contains: [[📕 ${slug} Features]], [[📕 ${slug} Assets]], [[📕 ${slug} Operations]]

## Repo

- \`${repo}\`

## Folder Structure

- root: 프로젝트 입구 문서만 둔다.
- \`10 Features and Domains/\`: 기능, 화면, 도메인 허브와 기능별 하위 폴더
- \`20 Shared Assets/\`: 공통 자산 허브와 자산 영역별 하위 폴더
- \`90 Operations/\`: 운영 허브, 상태, 실행, 결정, 세션 인계, 이슈, 작업 기록, 후속 수정거리

## Project Hubs

- [[📕 ${slug} Features]]
- [[📕 ${slug} Assets]]
- [[📕 ${slug} Operations]]

## Operating Principles

- 이 프로젝트의 장기 컨텍스트는 Markdown 프로젝트 위키에 저장한다.
- repo의 \`CODEX.md\`, \`CLAUDE.md\`, \`GEMINI.md\`는 이 위키를 읽도록 안내하는 포인터로만 사용한다.
- 현재 진행 상태, 결정 이유, 세션 인계, 이슈 상세는 \`📕 ${slug} Operations\` 아래에서 관리한다.
- 기능 문서는 \`10 Features and Domains/{Feature}/\` 아래에서 관리한다.
- 공통 자산 문서는 \`20 Shared Assets/{Asset Area}/\` 아래에서 관리한다.
- 전역 noteption 규칙 문서는 프로젝트 문서에서 직접 링크하지 않는다.
`);
}

function featureHub(name, slug) {
  return note(`📕 ${slug} Features`, `[[📒 ${slug}]]`, ["noteption", "llm-wiki", "project", slug, "feature-map", "hub"], `# ${slug} Features

기능, 화면, 도메인 단위의 허브다. 실제 기능 문서는 기능별 하위 폴더에 둔다.

## Ontology Relations

- node_type: feature_map

## Features

-

## Folder Rule

- 기능 허브는 \`10 Features and Domains/\`에 둔다.
- 기능 문서는 \`10 Features and Domains/{Feature}/\` 아래에 둔다.
`);
}

function sharedHub(name, slug) {
  return note(`📕 ${slug} Assets`, `[[📒 ${slug}]]`, ["noteption", "llm-wiki", "project", slug, "shared-assets", "asset-map", "hub"], `# ${slug} Assets

여러 기능과 도메인이 공유하는 자산을 관리하는 허브다. 실제 자산 문서는 자산 영역별 하위 폴더에 둔다.

## Ontology Relations

- node_type: shared_assets

## Shared Nodes

-

## Folder Rule

- 공통 자산 허브는 \`20 Shared Assets/\`에 둔다.
- 공통 자산 문서는 \`20 Shared Assets/{Asset Area}/\` 아래에 둔다.
`);
}

function operationsHub(name, slug) {
  return note(`📕 ${slug} Operations`, `[[📒 ${slug}]]`, ["noteption", "llm-wiki", "project", slug, "operations", "operation", "hub"], `# ${slug} Operations

현재 상태, 실행 기준, 결정 로그, 세션 인계, 이슈 운영, 작업 기록, 후속 수정거리를 모으는 운영 허브다.

이 문서는 \`90 Operations/\`의 상위 인덱스다. 운영 루트에 새 문서를 만들면 반드시 아래의 적절한 섹션에 연결한다.

## Current State

- [[📗 ${slug} Active Context]]
- [[📗 ${slug} Session Brief]]

## Execution

- [[📗 ${slug} Runbook]]

## Decisions

- [[📗 ${slug} Decision Log]]

## Issues

- [[📕 ${slug} Issue Map]]

## Work Records

- [[📕 ${slug} Work Records]]

## Follow-ups

- [[📕 ${slug} Follow-ups]]
`);
}

function activeContext(name, slug, repo) {
  return note(`📗 ${slug} Active Context`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "active-context", "operation"], `# ${slug} Active Context

## Current Goal

-

## Structure Snapshot

- 프로젝트 입구: \`📒 ${slug}\`
- 기능 축 허브: \`📕 ${slug} Features\`
- 공통 자산 허브: \`📕 ${slug} Assets\`
- 운영 축 허브: \`📕 ${slug} Operations\`
- 실행 런북: \`📗 ${slug} Runbook\`
- 작업 기록 허브: \`📕 ${slug} Work Records\`
- 후속 수정거리 허브: \`📕 ${slug} Follow-ups\`

## Current State

- repo 위치: \`${repo}\`

## Observed Issues

-

## Next Steps

1.
`);
}

function runbook(name, slug, repo) {
  return note(`📗 ${slug} Runbook`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "runbook", "operation"], `# ${slug} Runbook

${name} 프로젝트를 운영, 실행, 작성, 배포, 검증하기 위한 런북이다.

> [!IMPORTANT]
> 프로젝트 연결은 이 파일을 생성하는 것으로 끝나지 않는다. 연결을 수행한 AI는 실제 repo를 분석해 아래 항목을 채워야 하며, 확인하지 못한 값은 추측하지 않고 \`미확인\`으로 표시한다. 문서, 포트폴리오, 서버 구축 기록, 지식 프로젝트처럼 실행 대상이 명확하지 않은 경우에는 \`실행 방법 없음\`으로 단정하지 말고 작성, 발행, 배포, 운영 흐름을 기록한다.

## Initialization Requirement

- package manager와 lockfile을 확인한다.
- 소프트웨어 repo라면 설치, 로컬 실행, 빌드, 테스트 명령을 실제 설정 파일에서 확인한다.
- 문서, 포트폴리오, 서버 구축 기록, 지식 프로젝트라면 작성, 발행, 배포, 운영 흐름을 확인한다.
- DB, cache, queue, Docker 사용 여부와 기동 순서를 확인한다.
- 사용 포트와 필수 환경 파일을 확인한다.
- 기존 사람이 작성한 Runbook 내용은 사용자가 갱신을 요청하지 않는 한 덮어쓰지 않는다.

## Environment

- Repo: \`${repo}\`
- Runtime:
- Package Manager:
- Required Services:
- Required Environment Files:
  - \`.env\`
  - \`.env.local\`

## First-Time Setup

\`\`\`bash
# package install command
\`\`\`

## Local Development

\`\`\`bash
# local dev server command
\`\`\`

## Documentation Or Operating Workflow

- Writing entry point:
- Publishing/deployment flow:
- Server or environment operation:

## Build

\`\`\`bash
# production build command
\`\`\`

## Test And Quality

\`\`\`bash
# test command
# lint command
# typecheck command
\`\`\`

## Database

- Engine:
- Local startup:
- Migration:
- Seed:

\`\`\`bash
# database command
\`\`\`

## Docker

- Compose file:
- Services:

\`\`\`bash
# docker compose command
\`\`\`

## Service Startup Order

1. Required infrastructure:
2. Database / cache:
3. Backend:
4. Frontend:
5. Workers / schedulers:

## Ports

- Frontend:
- Backend API:
- Database:
- Other:

## Common Runtime Issues

### Issue Title

- Symptom:
- Error Signature:
- Check:
- Fix:

## Notes For New AI Sessions

- Before changing code, read this Runbook and verify how the project is installed and executed.
- If a command fails, record the failure under \`90 Operations/Issues/10 Issue Records\` when it represents a reusable project issue.
`);
}

function decisionLog(name, slug) {
  return note(`📗 ${slug} Decision Log`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "decision-log", "operation"], `# ${slug} Decision Log

## YYYY-MM-DD - Decision Title

### Context

-

### Decision

-

### Reason

-

### Consequences

-
`);
}

function sessionBrief(name, slug, repo, storage) {
  return note(`📗 ${slug} Session Brief`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "session-brief", "operation"], `# ${slug} Session Brief

이 세션은 Markdown Wiki를 기준으로 ${name} 프로젝트를 이어서 진행한다.

## Targeted retrieval

기존 포인터 연결은 \`${path.join(repo, "CODEX.md")}\` 등 이미 설정된 개인 포인터 위치를 존중한다. 아래 위키 위치에서 주제에 필요한 문서만 검색한다.

위키 위치: \`${path.join(storage.projectsRoot, slug)}\` (저장소 루트 기준).

중앙 등록된 프로젝트는 \`noteption retrieve --query "<현재 질문>" --project-path "<실제 프로젝트>"\`로 관련 구간만 찾는다. 반환된 원문·파일·줄·해시를 근거로 사용하며 동일 구간의 재열람은 필수가 아니다. 추가 문맥이 필요하면 query로 ref를 받아 \`read --ref\`, \`explore --ref\`로 확장한다. 시작 문서 전체를 선로딩하지 않는다. 등록 없는 기존 포인터 연결은 해당 위키에서만 주제 검색을 하며 읽기 요청으로 setup을 실행하지 않는다.

## Issue Behavior

이슈, 설치 장애, 현장 에러, 스크린샷 분석을 전달받으면 답변으로 끝내지 않고 \`90 Operations/Issues/10 Issue Records\` 아래에 이슈 노트를 생성하고 Issue Map에 인덱싱한다.

## Project Connection Behavior

이 프로젝트가 noteption에 새로 연결되었고 Runbook에 빈 항목이 있으면, 코드 수정 전에 repo 구조와 설정 파일을 분석한다. 실행 가능한 소프트웨어 repo라면 설치, 실행, 빌드, 테스트, DB, Docker, 포트 정보를 Runbook에 작성한다. 문서, 포트폴리오, 서버 구축 기록, 지식 프로젝트라면 \`실행 방법 없음\`으로 단정하지 말고 작성, 발행, 배포, 운영 흐름을 Runbook에 작성한다. 기존 사람이 작성한 Runbook은 사용자가 갱신을 요청하지 않는 한 덮어쓰지 않는다.

## Work Record Behavior

작업 이력, 변경 내역, 분석 로그처럼 기능 문서·공유 자산·운영 기준 문서로 분리하기 애매한 기록은 \`90 Operations/91 Work Records/{Work Unit}/📘 {Record Title}.md\`로 만들고 \`📕 ${slug} Work Records\`에 인덱싱한다. \`90 Operations\` 루트에는 기준 문서와 허브 문서만 둔다. \`📄\` 아이콘은 사용하지 않는다.

## Follow-up Behavior

개발·배포·운영 중 새로 발견한 수정거리는 \`90 Operations/92 Follow-ups/\` 아래에 별도 노트로 만들고 \`📕 ${slug} Follow-ups\`에 인덱싱한다. 심각한 장애나 재사용 가능한 버그는 \`Issues/10 Issue Records\`에도 승격한다.
`);
}

function workRecords(name, slug) {
  return note(`📕 ${slug} Work Records`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "work-records", "operation", "hub"], `# ${slug} Work Records

기능 문서나 운영 기준 문서로 분리하기 애매한 실제 작업 기록을 모으는 허브다.

작업 기록은 프로젝트 상태를 설명하는 보조 문서이며, 현재 진행 상태는 [[📗 ${slug} Active Context]], 반복 실행 방법은 [[📗 ${slug} Runbook]], 중요한 설계·운영 결정은 [[📗 ${slug} Decision Log]]에 남긴다.

## Folder Rule

- 실제 작업 기록은 \`90 Operations/91 Work Records/{Work Unit}/\` 아래에 둔다.
- 실제 작업 기록 파일명은 \`📘 {Record Title}.md\`를 사용한다.
- \`91 Work Records/\` 루트에는 이 Work Records 허브만 둔다.
- \`90 Operations/\` 루트에는 Operations, Active Context, Runbook, Decision Log, Session Brief 같은 기준 문서만 둔다.
- 새 작업 단위 폴더나 기록 문서를 만들면 반드시 이 문서의 \`Records\` 섹션에 연결한다.
- \`📄\` 아이콘은 noteption 파일명에 사용하지 않는다.

## Records

-
`);
}

function followUps(name, slug) {
  return note(`📕 ${slug} Follow-ups`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "follow-up", "operation", "hub"], `# ${slug} Follow-ups

개발, 배포, 운영 중 발견한 나중에 처리할 수정거리를 모으는 허브다.

## Rule

- 새 수정거리는 \`90 Operations/92 Follow-ups/📘 {Follow-up Title}.md\`로 별도 노트를 만든다.
- 발견한 작업 기록이나 배포 기록에는 이 Follow-up 노트 링크만 남긴다.
- 바로 고쳐야 하는 장애나 재사용 가능한 버그는 \`90 Operations/Issues/10 Issue Records/\`에도 이슈로 승격한다.
- 설계나 운영 기준이 바뀌면 \`📗 ${slug} Decision Log\`에도 남긴다.

## Pending

-

## Done

-
`);
}

function issueMap(name, slug) {
  return note(`📕 ${slug} Issue Map`, `[[📕 ${slug} Operations]]`, ["noteption", "llm-wiki", "project", slug, "issue-map", "issue", "hub"], `# ${slug} Issue Map

${name} 프로젝트에서 발생한 설치, 운영, QA, 런타임 이슈를 모으는 허브다.

## Ontology Relations

- node_type: issue_map
- contains: [[📗 ${slug} Installation Issues]], [[📕 ${slug} Issue Records]]

## Folder Structure

- \`00 Issue Rules/\`: 이슈 분류 인덱스
- \`10 Issue Records/\`: 실제 발생한 개별 이슈 내용과 \`📕 ${slug} Issue Records\` 허브

## Categories

- [[📗 ${slug} Installation Issues]]

## Issue Records

- [[📕 ${slug} Issue Records]]
`);
}

function issueCategory(name, slug) {
  return note(`📗 ${slug} Installation Issues`, `[[📕 ${slug} Issue Map]]`, ["noteption", "llm-wiki", "project", slug, "installation", "issue"], `# ${slug} Installation Issues

설치, 배포, 현장 지원 중 발생한 이슈를 분류하는 인덱스다.

## Classification Rule

- 설치, 배포, 현장 지원 중 발생한 이슈를 이 분류에 넣는다.
- 실제 이슈 노트는 \`10 Issue Records/📕 ${slug} Issue Records\` 아래에 기록한다.
- 이 문서는 실제 이슈 노트를 직접 링크하지 않는다.

## Related

- 작성 템플릿: \`📗 Issue Note Template\`
`);
}

function issueRecords(name, slug) {
  return note(`📕 ${slug} Issue Records`, `[[📕 ${slug} Issue Map]]`, ["noteption", "llm-wiki", "project", slug, "issue-records", "issue", "hub"], `# ${slug} Issue Records

실제 발생한 개별 이슈 내용만 모으는 허브다.

규칙, 템플릿, 분류 기준은 \`00 Issue Rules/\`에 두고, 이 문서 아래에는 실제 이슈 노트만 연결한다.

## Open Issues

-

## Closed Issues

-
`);
}

function pointerDoc(tool, name, projectRoot) {
  const markerName = tool.toUpperCase();
  return `<!-- NOTEPTION_POINTER:${markerName}:START -->
## noteption Pointer

This repository uses the Markdown project wiki as the long-term project memory.

Retrieve original snapshots with noteption retrieve --query "<question>"; use --mode code|knowledge|mixed to override routing. Cite relevant returned originals without a mandatory second read. Re-query after changes; legacy query/read/explore support additional ref-based expansion. Do not preload all starting documents. The paths below are navigation locations, not a mandatory read list. For older pointer-only connections without a registry entry, search only this wiki for the subject; do not run setup as a read side effect.

- ${path.join(projectRoot, `📒 ${path.basename(projectRoot)}.md`)}
- ${path.join(projectRoot, "90 Operations", `📗 ${path.basename(projectRoot)} Active Context.md`)}
- ${path.join(projectRoot, "90 Operations", `📗 ${path.basename(projectRoot)} Runbook.md`)}
- ${path.join(projectRoot, "90 Operations", `📗 ${path.basename(projectRoot)} Session Brief.md`)}
- ${path.join(projectRoot, "90 Operations", "Issues", `📕 ${path.basename(projectRoot)} Issue Map.md`)}
- ${path.join(projectRoot, "90 Operations", "Issues", "10 Issue Records", `📕 ${path.basename(projectRoot)} Issue Records.md`)}

Issue behavior:

- If the user reports an error, incident, install failure, field issue, screenshot, or log, do not stop at analysis.
- Create or update an issue note under the wiki \`90 Operations/Issues/10 Issue Records\`.
- The issue note must include \`Error Signature\` and \`Recognition Rule\`.
- If you cannot write the issue note, explicitly say why in the final response.

Do not treat this file as the long-term memory store. It is only a pointer into Obsidian.

Project connection requirement:

- When this repository is newly connected to noteption, inspect the repository and populate the Runbook only with information supported by real files or user-provided context.
- For executable software, cover installation, local execution, build, test, database, Docker or required services, ports, and required environment files.
- For documentation, portfolio, server-build, or knowledge projects, record the writing, publishing, deployment, or operating workflow instead of saying there is no run method.
- Do not overwrite existing human-written Runbook content unless the user asks for a refresh.
- Mark unverified values as \`Unverified\` instead of guessing.
<!-- NOTEPTION_POINTER:${markerName}:END -->
`;
}

function issueRecordNote(issue) {
  return note(`📘 ${issue.title}`, `[[📕 ${issue.projectSlug} Issue Records]]`, ["noteption", "llm-wiki", "project", issue.projectSlug, "issue", issue.category.toLowerCase()], [
    `# ${issue.title}`,
    "",
    "## Summary",
    "",
    issue.summary,
    "",
    "## Source",
    "",
    "- Reporter: 사용자 전달",
    "- Channel: AI session",
    `- Received At: ${issue.date}`,
    "- Attachments:",
    "",
    "## Error Signature",
    "",
    "이 로그/에러코드가 보이면 이 이슈가 발생한 것으로 본다.",
    "",
    "~~~text",
    issue.errorSignature,
    "~~~",
    "",
    "## Recognition Rule",
    "",
    `- ${issue.recognitionRule}`,
    "",
    "## Symptoms",
    "",
    "-",
    "",
    "## Impact",
    "",
    "-",
    "",
    "## Cause",
    "",
    "- Status: Unknown | Suspected | Confirmed",
    "- Details:",
    "",
    "## Investigation",
    "",
    "- Checked:",
    "- Excluded:",
    "- Need To Check:",
    "",
    "## Resolution",
    "",
    "-",
    "",
    "## Prevention",
    "",
    "-",
    "",
    "## Related",
    "",
    `- 📕 ${issue.projectSlug} Issue Records`,
    `- 분류 기준: 📗 ${issue.projectSlug} ${issue.category} Issues`,
    "",
  ].join("\n"));
}

function note(title, cmds, tags, body) {
  return `---
title: ${title}
CMDS: "${cmds}"
type:
  - note
tags:
${tags.map((tag) => `  - ${tag}`).join("\n")}
created: ${today()} 00:00
modified: ${today()} 00:00
---
${body}`;
}

function validateProjectTargets(context) {
  for (const name of ["CODEX.md", "CLAUDE.md", "GEMINI.md", ".gitignore"]) storagePath(context.projectPath, name);
}

function appendGitignore(context) {
  const file = path.join(context.projectPath, ".gitignore");
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (current.includes("# AI Wiki / LLM session pointers")) return;
  const next = `${current}${current.endsWith("\n") || current.length === 0 ? "" : "\n"}\n${IGNORE_BLOCK}`;
  writeFile(file, next, { ...context, force: true });
}

function upsertPointerDocs(context) {
  const pointers = [
    ["CODEX.md", "Codex"],
    ["CLAUDE.md", "Claude"],
    ["GEMINI.md", "Gemini"],
  ];

  for (const [fileName, tool] of pointers) {
    const file = path.join(context.projectPath, fileName);
    const content = pointerDoc(tool, context.projectName, context.projectRoot);
    upsertManagedBlock(file, content, `NOTEPTION_POINTER:${tool.toUpperCase()}`, context);
  }
}

function upsertManagedBlock(file, block, marker, context) {
  if (context.dryRun) {
    console.log(`[dry-run] upsert ${file} ${marker}`);
    return;
  }

  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const start = `<!-- ${marker}:START -->`;
  const end = `<!-- ${marker}:END -->`;
  const pattern = new RegExp(`${escapeRegExp(start)}[\\s\\S]*?${escapeRegExp(end)}\\n?`);
  const normalizedBlock = block.endsWith("\n") ? block : `${block}\n`;
  const next = current.includes(start) && current.includes(end)
    ? current.replace(pattern, normalizedBlock)
    : `${current.trimEnd()}${current.trimEnd() ? "\n\n" : ""}${normalizedBlock}`;

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next, "utf8");
  console.log(fs.existsSync(file) && current ? `[update] ${file}` : `[write] ${file}`);
}

function projectIndexContent(current, link) {
  const start = '<!-- NOTEPTION_PROJECT_INDEX:START -->', end = '<!-- NOTEPTION_PROJECT_INDEX:END -->';
  const a = current.indexOf(start), b = current.indexOf(end);
  if (Buffer.byteLength(current) > 1_048_576 || (a < 0) !== (b < 0) || a >= 0 && (b < a || current.indexOf(start, a + start.length) >= 0 || current.indexOf(end, b + end.length) >= 0)) fail('Project index managed block is malformed or too large.');
  if (current.includes(link)) return current;
  return a >= 0 ? current.slice(0, b) + `- ${link}\n` + current.slice(b)
    : current.trimEnd() + `\n\n${start}\n- ${link}\n${end}\n`;
}

function appendProjectWikiConnector(context) {
  const { storage } = context;
  if (!storage.indexEnabled) return;
  const link = `[[${storage.projectsRoot}/${context.projectSlug}/📒 ${context.projectSlug}|📒 ${context.projectSlug}]]`;
  const index = storagePath(storage.root, storage.indexPath);
  const current = fs.existsSync(index) ? fs.readFileSync(index, 'utf8') : '# Projects\n';
  const after = projectIndexContent(current, link);
  if (after !== current) writeFile(index, after, { ...context, force: true });
  if (!storage.atlas.enabled) return;
  const file = storagePath(storage.root, `${storage.atlas.connectorFolder}/${storage.atlas.projectConnector}.md`);
  if (file === index || !fs.existsSync(file)) return;
  const before = fs.readFileSync(file, 'utf8');
  if (!before.includes(link)) writeFile(file, `${before.trimEnd()}\n- ${link}\n`, { ...context, force: true });
}

function appendIssueRecord(file, noteTitle, context) {
  const link = `[[${noteTitle}]]`;
  if (!fs.existsSync(file)) {
    writeFile(file, formatRelations(issueRecords(context.projectName, context.projectSlug), context.storage), context);
  }
  if (context.dryRun) {
    console.log(`[dry-run] update ${file} with ${link}`);
    return;
  }
  const current = fs.readFileSync(file, "utf8");
  if (current.includes(link)) return;
  const next = current.includes("## Open Issues")
    ? current.replace(/## Open Issues\n\n-\s*(\n|$)/, `## Open Issues\n\n- ${link}\n`)
    : `${current.trimEnd()}\n\n## Open Issues\n\n- ${link}\n`;
  writeFile(file, next, { ...context, force: true });
}

function writeFile(file, content, context) {
  if (context.dryRun) {
    console.log(`[dry-run] write ${file}`);
    return;
  }
  if (fs.existsSync(file) && !context.force) {
    console.log(`[skip] exists ${file}`);
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  console.log(`[write] ${file}`);
}

function log(context, message) {
  console.log(context.dryRun ? `[dry-run] ${message}` : message);
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}

function toKebab(value) {
  return value.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function inferProjectName(projectPath) {
  return path.basename(projectPath);
}

function isHomeDirectory(projectPath) {
  return path.resolve(projectPath) === path.resolve(os.homedir());
}

function saveConfig(config) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const temporary = `${CONFIG_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, CONFIG_FILE);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function readConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};
  try {
    const config = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid config");
    return config;
  } catch {
    fail(`Invalid config file: ${CONFIG_FILE}`);
  }
}

function formatRelations(content, storage) {
  return content.replace(/^CMDS: "(.*)"$/m, (_, parent) =>
    parent ? `${storage.atlas.enabled ? storage.atlas.property : "parent"}: ${JSON.stringify(parent)}` : ""
  );
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-+|-+$/g, "") || "project";
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

export { buildProjectWrites, pointerDoc };

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (error) { fail(error.message); }
}
