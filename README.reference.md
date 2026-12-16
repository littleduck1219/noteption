# noteption

![Noteption — Your projects. Your memory.](docs/brand/readme-hero.png)

Markdown 프로젝트 위키·작업 기록·공용 치트시트를 관리하는 macOS·Linux 앱과 에이전트 플러그인이다. 기존 noteption에서 제품명을 변경했다.

## 저장소 설정 (1단계)

일반 폴더와 Obsidian 볼트를 같은 Markdown 저장소로 지원한다. 지정한 루트 폴더는 먼저 존재해야 한다. 이 단계는 CLI와 설정 구조만 제공하며 볼트 자동 감지·폴더 선택 UI는 다음 단계다.

```bash
noteption config set-storage --root "/path/to/knowledge" --kind directory \
  --projects-root "Projects" --cheatsheets-root "Cheatsheets"
noteption setup --project-path "/path/to/project" --dry-run
noteption setup --project-path "/path/to/project"
```

Obsidian은 `--kind obsidian`으로 지정한다. `.obsidian` 폴더의 존재를 강제하거나 설정을 변경하지 않는다. 설정은 `~/.noteption/config.json`의 `storage` 필드에 저장한다. `set-storage`는 저장소 설정 전체를 교체하므로 사용자 지정 경로·Atlas를 유지하려면 함께 지정한다. `config show`로 확인할 수 있다. CLI의 `cheatsheetsRoot` 옵션은 위치 설정만 저장한다. 치트시트 생성·편집은 아래 4단계 데스크톱 화면과 5단계 에이전트 스킬에서 제공한다.

```json
{
  "storage": {
    "version": 1,
    "root": "/path/to/knowledge",
    "kind": "directory",
    "projectsRoot": "Projects",
    "cheatsheetsRoot": "Cheatsheets",
    "atlas": { "enabled": false }
  }
}
```

Atlas는 기본 비활성화다. 활성화하면 분류 속성과 기존 상위 인덱스를 지정한다. 인덱스 파일이 존재할 때 프로젝트 링크를 추가하며, 없으면 생성하지 않는다.

```bash
noteption config set-storage --root "/path/to/vault" --kind obsidian \
  --atlas-enabled true --atlas-property Atlas \
  --atlas-connector "Project Wiki" --atlas-folder "Indexes"
```

위키·치트시트·인덱스 경로는 저장 루트 기준 상대 경로다. `..`, 절대 경로, 루트 밖으로 나가는 심볼릭 링크는 거부한다. `setup --root <path>`는 저장된 레이아웃과 독립적으로 기본 경로를 사용하며 `--projects-root`, `--cheatsheets-root`, `--kind`를 함께 지정할 수 있다.

기존 `--vault`, `NOTEPTION_VAULT`, `config set-vault`를 유지한다. 기존 머신 설정의 `settingsFolder` 아래 `noteption.json`에서 `projectsRoot`, `cheatsheetsRoot`, `atlas`를 읽는다. 파일이 없는 기존 볼트는 종전 위키 위치 `noteption/Projects`를 유지하되 Atlas는 명시적으로 설정된 경우에만 활성화한다. 기존 문서와 설정 파일은 자동 이동·변환하지 않는다. `set-vault`는 새 storage 선택을 해제하고 기존 vault 방식으로 전환한다.

새 문서의 분류 속성은 Atlas 활성화 시 지정한 키, 비활성화 시 내부 계층용 `parent`를 사용한다. 기존 문서의 CMDS/Atlas 필드는 자동 변환하지 않는다. 생성 템플릿의 Obsidian 위키 링크 문법을 표준 상대 Markdown 링크로 바꾸는 작업은 이번 단계에 포함하지 않는다.

검증: `npm test`, `npm run check`, `npm run pack:dry-run`.


Obsidian 기반 noteption/LLM Wiki를 프로젝트에 연결하는 로컬 CLI다.

## Usage

패키지를 설치해서 쓰는 형태는 아래를 목표로 한다.

```bash
npm install -g noteption
noteption setup --dry-run
noteption setup
```

설치 없이 npm에서 바로 실행하려면:

```bash
npx noteption setup --dry-run
npx noteption setup
```

GitHub에서 바로 실행하려면:

```bash
npx github:littleduck1219/noteption setup --dry-run
npx github:littleduck1219/noteption setup
```

`npx ... setup`은 CLI 실행이지 Codex 플러그인 설치가 아니다. 반드시 연결할 프로젝트 폴더 안에서 실행한다. 홈 디렉터리(`~`)에서는 `setup`이 거부된다.

현재 폴더를 noteption 위키에 연결하려면 `setup`을 사용한다.

```bash
node bin/noteption.mjs setup --dry-run
node bin/noteption.mjs setup
```

처음 사용하는 컴퓨터에서는 Obsidian vault 위치를 먼저 알려준다.

```bash
noteption config set-vault --vault "/path/to/obsidian-vault"
noteption config show
```

또는 한 번만 명령에 직접 넘길 수 있다.

```bash
noteption setup --vault "/path/to/obsidian-vault" --dry-run
```

`setup`은 기본적으로 다음 값을 추론한다.

- 저장소: `--root` 또는 `--vault` → `NOTEPTION_ROOT` 또는 `NOTEPTION_VAULT` → 저장된 storage → 기존 vault 설정 순서. 개인 경로 자동 fallback은 사용하지 않는다.
- project path: 현재 작업 폴더
- project name: 현재 프로젝트 폴더명
- project slug: project name을 slug로 변환한 값

로컬에서 `noteption` 명령으로 실행하려면:

```bash
npm run install:local
noteption setup --dry-run
```

명시적으로 모든 값을 지정하려면 `connect-project`를 사용한다.

```bash
node bin/noteption.mjs connect-project \
  --vault "/Users/littleduck/littleduck" \
  --project-name "typeorm" \
  --project-slug "typeorm" \
  --project-path "/Users/littleduck/Documents/github/coding_study/Frameworks/typeorm"
```

먼저 결과를 확인하려면 `--dry-run`을 붙인다.

```bash
node bin/noteption.mjs connect-project \
  --vault "/Users/littleduck/littleduck" \
  --project-name "typeorm" \
  --project-slug "typeorm" \
  --project-path "/path/to/repo" \
  --dry-run
```

## What It Creates

- Obsidian project wiki under `noteption/Projects/{project-slug}`
- Project root and three hub documents:
  - `📒 {project-slug}`
  - `📕 {project-slug} Features`
  - `📕 {project-slug} Assets`
  - `📕 {project-slug} Operations`
- Operations documents:
  - `📗 {project-slug} Active Context`
  - `📗 {project-slug} Runbook`
  - `📗 {project-slug} Decision Log`
  - `📗 {project-slug} Session Brief`
  - `91 Work Records/📕 {project-slug} Work Records`
  - `92 Follow-ups/📕 {project-slug} Follow-ups`

The Runbook is mandatory for every connected project, but it is an operation guide, not always an app execution guide. For executable software repositories, the AI should populate installation, execution, build, test, database, Docker/services, ports, and environment-file information from real files. For documentation, portfolio, server-build, or knowledge projects, it should record the actual writing, publishing, deployment, or operating workflow instead of writing that no run method exists. Existing human-written Runbook content must not be overwritten unless the user asks for a refresh.

`📕 {project-slug} Operations` is the top-level operations index. Keep reusable state, run, decision, session, issue, work-record, and follow-up sections linked from it. Do not place ad hoc work logs directly in `90 Operations/`; put them under `90 Operations/91 Work Records/{Work Unit}/` and index the work unit or record in `📕 {project-slug} Work Records`. Put newly discovered future fixes under `90 Operations/92 Follow-ups/` and index them in `📕 {project-slug} Follow-ups`.

Filename icons are structural sort keys:

- `📒` project root only
- `📕` major hubs and top-level indexes: Features, Assets, Operations, Work Records, Follow-ups, Issue Map, Issue Records
- `📗` operational, rule, protocol, template, and mid-level documents: Active Context, Runbook, Decision Log, Session Brief, feature/domain summaries, asset summaries, issue rules
- `📘` actual leaf/detail records: work record entries, issue record entries, follow-up entries, deep implementation/detail notes

Do not create noteption notes with `📄`; it sorts outside the intended hierarchy.

- Issue structure:
  - `Issues/📕 {project-slug} Issue Map`
  - `Issues/00 Issue Rules/`
  - `Issues/10 Issue Records/📕 {project-slug} Issue Records`
- repo pointer files:
  - `CODEX.md`
  - `CLAUDE.md`
  - `GEMINI.md`
- `.gitignore` entries for AI Wiki/session pointer files

If `CODEX.md`, `CLAUDE.md`, or `GEMINI.md` already exists, the CLI preserves the existing content and only appends or updates a marked `noteption Pointer` block.

## Codex Plugin

이 repo에는 Codex 세션마다 자동 적용되는 noteption 플러그인 정의가 포함되어 있다. Codex 앱에서 사용하려면 이 repo가 Codex 플러그인 마켓플레이스 또는 지원되는 플러그인 소스에 등록되어야 한다.

The plugin injects noteption instructions on session start and on each user prompt submission, mirroring the always-on behavior used by ponytail-style plugins. The two lifecycle events use separate hook entry scripts so plugin UIs can present them separately:

- `hooks/noteption-session-start.js`
- `hooks/noteption-prompt-submit.js`

```text
.codex-plugin/plugin.json
.agents/plugins/marketplace.json
AGENTS.md
hooks/claude-codex-hooks.json
hooks/noteption-activate.js
commands/noteption.toml
skills/noteption/SKILL.md
```

핵심은 `hooks/claude-codex-hooks.json`다. Ponytail처럼 플러그인이 설치되면 SessionStart hook이 `AGENTS.md`를 세션 컨텍스트로 주입한다. 기존 `noteption` 연결 진입점은 유지하며, 목적별 `project`, `wiki`, `cheatsheet` 스킬을 제공한다.

사용 흐름:

1. 이 repo를 GitHub에 push한다.
2. Codex marketplace에 이 repo를 추가한다.

```bash
codex plugin marketplace add littleduck1219/noteption
```

3. `noteption@noteption` 플러그인을 활성화한다.

```bash
codex plugin add noteption@noteption
```

4. 새 Codex 세션을 연다. `AGENTS.md` 지시가 자동 적용된다.
5. 연결할 프로젝트 세션에서 아래처럼 요청한다.

```text
/noteption 이 프로젝트를 noteption에 연결해줘
```

플러그인이 사용하는 기본 명령:

```bash
noteption setup
```

로컬 `noteption` 명령이 없으면:

```bash
npx github:littleduck1219/noteption setup
```

## Claude Code Plugin

Claude Code에서도 같은 hook을 사용한다.

```bash
claude plugin marketplace add littleduck1219/noteption
claude plugin install noteption@noteption
```

설치 후 새 Claude Code 세션을 열면 `.claude-plugin/plugin.json`이 `hooks/claude-codex-hooks.json`을 통해 `AGENTS.md`의 noteption 규칙을 주입한다.

한 세션에서만 직접 테스트하려면:

```bash
claude --plugin-dir /Users/littleduck/Documents/LLM\ Systrem
```

## Record An Issue

Use `record-issue` when an AI session receives an error, screenshot, install failure, field issue, or log.

```bash
node bin/noteption.mjs record-issue \
  --vault "/Users/littleduck/littleduck" \
  --project-name "VM Migrator" \
  --project-slug "vm-migrator" \
  --title "OpenStack Endpoint No Route To Host" \
  --summary "OpenStack endpoint route failure" \
  --error-signature "RESTEASY004655; java.net.NoRouteToHostException: No route to host" \
  --recognition-rule "If this error appears during OpenStack calls, classify it as an endpoint routing issue."
```

This creates a `📘` issue note without a date prefix under `90 Operations/Issues/10 Issue Records/` and indexes it in `📕 {project-slug} Issue Records`.

## Publish

GitHub remote를 만든 뒤:

```bash
git remote add origin https://github.com/littleduck1219/noteption.git
git add README.md package.json bin scripts .gitignore
git commit -m "Initial noteption CLI"
git push -u origin main
```

npm 배포 전 확인:

```bash
npm run check
npm run pack:dry-run
```

npm에 공개 배포:

```bash
npm login
npm publish
```

## macOS 데스크톱 초기 연결 (2단계)

Tauri 2 앱에서 Obsidian 볼트 감지, 네이티브 폴더 직접 선택, 저장소 설정 미리보기·저장·복원을 제공한다. 프로젝트 연결은 아래 3단계, 위키·치트시트 편집은 4단계에서 제공한다.

```bash
npm --prefix desktop ci
npm run desktop:dev
npm run desktop:test
npm run desktop:build
```

Node.js 22.13+, Rust stable, Xcode/Command Line Tools가 필요하다. Node.js는 개발 빌드에만 사용하며 설치된 앱은 별도 Node.js를 요구하지 않는다. 프로젝트 내부 `.devtools/cargo` 설치가 있으면 실행 스크립트가 이를 사용하고, 없으면 시스템 cargo를 사용한다. 개발 서버는 `127.0.0.1:1420`에만 바인딩한다.

결과 앱: `desktop/src-tauri/target/release/bundle/macos/noteption.app`. 앱은 **Apple Silicon(M 시리즈) macOS 및 Linux 프리뷰**를 지원한다. Linux 설치·의존성·검증 범위는 README.md의 Linux desktop 절을 따른다. Intel 빌드·검증은 지원하지 않는다. 번들은 로컬 검증용이며 배포용 서명·공증을 제공하지 않는다.

- 자동 감지는 `~/Library/Application Support/obsidian/obsidian.json`의 등록된 볼트 목록을 읽는다. 이 파일은 내부 형식이므로 변경·누락·접근 실패 시 안내하고 직접 선택으로 진행한다. 디스크 전체 검색은 하지 않는다.
- `.obsidian`이 있는 직접 선택 폴더는 볼트로 제안한다. 사용자 지정 설정 폴더를 사용하는 볼트도 저장소 유형을 직접 바꿔 연결할 수 있다.
- CLI와 동일한 `~/.noteption/config.json`의 version 1 `storage`를 저장한다. 기존 `vault`, `settingsFolder` 및 알 수 없는 필드는 보존한다. 기존 볼트 레이아웃이 있으면 가져오되 저장 버튼을 누르기 전에는 쓰지 않는다.
- 앱을 다시 열면 저장한 설정을 복원한다. 외부에서 설정이 바뀌면 저장을 중단하고 새로고침을 안내한다. 잘못된 JSON을 자동으로 덮어쓰지 않는다.
- 연결 설정 화면은 위치 설정만 저장한다. 프로젝트 문서는 별도의 프로젝트 연결 미리보기·적용에서 생성한다. `.obsidian`은 수정하지 않는다.

공식 참고: [Tauri macOS 사전 준비](https://v2.tauri.app/start/prerequisites/), [네이티브 폴더 대화상자](https://v2.tauri.app/plugin/dialog/), [Obsidian 데이터 저장 위치](https://obsidian.md/help/data-storage).

## 프로젝트 연결 (3단계)

앱의 **프로젝트 → 프로젝트 폴더 선택 → 변경 파일 미리보기 → 연결 적용** 순서로 연결한다. 미리보기에서 파일별 생성·수정·보존 여부와 현재/적용 후 내용을 확인할 수 있다.

- CLI의 기존 문서 템플릿을 빌드 시 JSON으로 내보내 앱에 포함한다. 실행 중 Node.js나 프로젝트 명령을 호출하지 않는다. 템플릿 변경 시 `node scripts/export-project-templates.mjs`를 실행한다. `npm test`가 템플릿 불일치를 검사한다.
- 기본 위키 구조 13개 문서를 생성한다. 기존 위키 문서는 보존하며 강제 덮어쓰기 기능을 제공하지 않는다.
- 프로젝트에 `.noteption/CODEX.md`, `.noteption/CLAUDE.md`, `.noteption/GEMINI.md` 개인 포인터를 만들고 `.gitignore`에 `/.noteption/`를 추가한다. 루트의 팀 규칙 파일은 수정하지 않는다. 기존 개인 포인터에서는 관리 블록만 갱신한다.
- Runbook은 실제 package.json·lockfile·서비스 파일 등에서 확인한 정보만 초안으로 작성한다. 환경 파일은 이름만 확인하고 비밀 값을 읽거나 복사하지 않는다. 확인하지 못한 실행·DB·서비스·포트 항목은 미확인으로 남기며, 연결 후 검토 필요 상태로 표시한다.
- 저장된 프로젝트 목록은 `~/.noteption/projects.json`에 보관한다. 재실행 후 목록을 복원하고 필수 파일 누락과 Runbook 검토 표시를 확인한다. 표시가 없다는 것이 실행 검증 완료를 뜻하지는 않는다.
- 미리보기 후 설정·프로젝트 목록·근거 파일·대상 파일이 바뀌면 적용을 중단한다. 다른 프로젝트와 같은 위키 ID를 쓰는 연결, 경로 이탈 및 외부 심볼릭 링크를 거부한다.
- 다중 파일 작업은 전체 트랜잭션이 아니다. IO 실패 시 이미 적용한 파일과 실패 위치를 보여주며 프로젝트 목록은 마지막에 기록한다. 파일을 확인한 뒤 새 미리보기로 재시도한다. 기존 문서 삭제나 자동 롤백은 하지 않는다.
- 현재 연결은 활성 저장소 한 곳을 기준으로 한다. 저장소 이동·프로젝트 삭제는 후속 단계다.

## 위키·치트시트 관리 (4단계)

**위키**에서 연결된 프로젝트의 Markdown 문서를 검색·읽기·편집한다. 프로젝트 필터를 선택하면 새 위키 문서를 만들 수 있다. **치트시트**에서는 공용 문서를 만들고 여러 프로젝트에 연결한다. 프로젝트 상세의 위키 열기·관련 치트시트 보기로 바로 이동할 수 있다.

- 제목·경로·본문 검색, 읽기/원문 편집/나란히 보기, GFM 표·코드 블록 표시를 제공한다. frontmatter는 읽기 화면에서 숨기고 편집·저장 시 원문을 보존한다.
- 기존 파일의 접근 권한을 유지한다. 문서 또는 설정·프로젝트 목록이 열린 뒤 변경되면 저장을 중단하며 편집 내용은 남긴다. 외부 프로그램과 최종 파일 교체 사이의 짧은 경합을 직렬화하는 공통 잠금은 아직 없다. 다시 불러오기는 미저장 변경을 버릴지 확인한다.
- 공용 치트시트 원본은 설정한 cheatsheetsRoot 아래에 둔다. 관계는 `<storage root>/.noteption/cheatsheet-links.json` 한 곳에서 관리한다. 본문 저장과 프로젝트 연결 저장은 별도 작업이며, 문서를 먼저 저장해야 연결할 수 있다.
- 문서 선택·필터·메뉴 이동과 Cmd+Q/창 닫기에서 미저장 내용을 확인한다. 같은 메뉴를 다시 선택하면 현재 편집을 유지한다. macOS 기본 Quit이 종료 이벤트를 우회하는 동작을 실제로 확인해 Cmd+Q 메뉴를 직접 보호 흐름에 연결했다.
- 미저장 본문과 연결 선택은 이 Mac 앱의 WebView 저장소에 복구 사본으로 보관하고 재실행 시 복원한다. 원본 파일은 명시적 저장 때만 변경한다. 정상 저장·편집 버리기 후 복구 사본은 정리하며, WebView 저장소를 지우면 복구 사본도 사라진다.
- 상대 Markdown 링크와 같은 문서 범위의 Obsidian `[[문서|표시 이름]]` 링크를 탐색한다. 같은 이름이 여러 개면 임의 선택하지 않고 검색을 안내한다. HTML은 실행하지 않고 원격 이미지는 로드하지 않는다. 외부 출처 링크는 주소를 표시한다.
- Markdown 문서와 관계 JSON은 각각 최대 1 MiB, 탐색은 최대 5,000개 항목·32단계 하위 폴더로 제한한다. 한도 초과·읽기 실패·심볼릭 링크 생략은 경고한다. 숨김 폴더와 심볼릭 링크는 탐색하지 않는다.
- 삭제·이름 변경, 자동 본문 재작성, 원격 동기화는 제공하지 않는다. 제품명은 noteption이다. 목적별 플러그인 스킬은 아래처럼 제공한다.

검증: `npm test`, `npm run desktop:test`, `npm run desktop:build`, `npm run check`, `npm run pack:dry-run`. Apple Silicon에서만 빌드·실행 검증한다.


## 목적별 플러그인 명령 — 5단계

| 진입점 | 용도 | 예시 요청 |
| --- | --- | --- |
| `project` | 프로젝트 연결·진행·작업·이슈·후속 기록 | 오늘 검증한 개발 내용 기록해줘 |
| `wiki` | 프로젝트 지식 검색·작성·수정 | 이 프로젝트의 루프 계산 입력 조건 정리해줘 |
| `cheatsheet` | 공용 공식·노하우·빠른 참조 | 루프 공식을 저장하고 Loop Lab과 연결해줘 |
| `noteption` | 기존 연결 진입점 유지 | 이 프로젝트 연결해줘 |

Claude Code에서는 플러그인 설치/새 세션 후 `/noteption:project`, `/noteption:wiki`, `/noteption:cheatsheet`로 호출한다. [공식 플러그인 문서](https://code.claude.com/docs/en/plugins/overview)의 `plugin-name:skill-name` 형식을 따른다. Codex에서는 스킬 선택기에서 `noteption` 플러그인의 해당 스킬을 선택하거나 “cheatsheet 스킬로 …”처럼 요청한다. 표시되는 접두사와 호출 UI는 호스트에 따른다. [Codex 플러그인 스킬 문서](https://developers.openai.com/plugins/build/skills) 참고.

이 진입점은 에이전트 작업 지침이다. `noteption project/wiki/cheatsheet`라는 새 CLI 하위 명령은 추가하지 않는다. 기존 `setup`, `connect-project`, `record-issue`, `config`는 유지한다. TOML command 진입점도 같은 스킬 문서를 참조한다.

- 일반 폴더와 Obsidian 모두 기존 storage 설정을 사용한다. 개인 경로나 Atlas를 강제하지 않는다.
- 기존 프로젝트 기록·위키 편집은 setup을 실행하지 않는다. 원문 frontmatter를 보존하고 저장 직전 외부 변경을 확인한다.
- 치트시트는 설정된 cheatsheetsRoot의 원본 하나로 관리한다. 프로젝트 관계는 기존 `.noteption/cheatsheet-links.json`을 사용하며 기존 연결을 유지한 채 추가한다.
- CLI로만 연결된 프로젝트는 데스크톱 registry에 없을 수 있다. 공용 문서는 저장할 수 있지만 확인되지 않은 프로젝트 ID를 만들지 않으며 연결 미완료를 알린다.
- 스킬은 에이전트의 파일 접근 권한이 필요하다. 문서·관계 저장은 별도이며 여러 파일의 일괄 트랜잭션은 제공하지 않는다.

로컬 소스의 분리 구현이며 설치된 플러그인 캐시·원격 저장소·배포 버전은 자동 변경하지 않는다. 제품명은 noteption으로 확정했다.


## noteption 전체 식별자 전환

CLI는 `noteption`, 플러그인은 `noteption@noteption`, 목적별 호출은 `/noteption:project`, `/noteption:wiki`, `/noteption:cheatsheet`다. 연결 진입 스킬은 `noteption`이다.

- 패키지: noteption / 데스크톱 패키지: noteption-desktop
- 앱 식별자: dev.littleduck.noteption
- 설정과 프로젝트 목록: ~/.noteption/config.json, ~/.noteption/projects.json
- 프로젝트 포인터: .noteption/CODEX.md (Claude/Gemini도 같은 폴더)
- 공용 관계: <저장소>/.noteption/cheatsheet-links.json
- 환경 변수: NOTEPTION_ROOT, NOTEPTION_VAULT
- 저장소: https://github.com/littleduck1219/noteption

이전 식별자를 영구 별칭으로 제공하지 않는다. 이 개발 환경의 설정·프로젝트 위키·연결 포인터는 백업 후 이전한다. 다른 환경에서는 기존 데이터를 백업하고 새 설정 경로/포인터/관계 파일로 이전해야 한다. 기존 설치 캐시는 자동 교체하지 않는다. 이전 앱 종료 후 새 앱을 사용한다.

앱 산출물은 desktop/src-tauri/target/release/bundle/macos/noteption.app이다. Apple Silicon 전용이며 배포용 서명·공증은 별도다.

## 중앙 연결과 규칙 분리

`~/.noteption/projects.json`의 `central: true` 등록은 프로젝트 내부 포인터를 요구하지 않는다. projectPath가 비어 있어도 wikiRoot의 문서를 열 수 있으며, 실제 소스 경로를 모르는 경우 추측하지 않는다. 중앙 등록 재연결은 기존 ID를 유지하며 프로젝트 내부 파일이나 위키 안의 이슈 규칙을 다시 만들지 않는다.

작성·분류 규칙은 `~/.noteption/rules/index.json`의 activeCommon과 프로젝트 ID별 경로로 선택한다. Markdown 지식·Runbook·결정·작업/이슈 기록은 저장소에 유지한다. 가져온 규칙·템플릿과 동기화 충돌본은 보존하되 archive를 활성 규칙으로 읽지 않는다. 별도 규칙 편집 UI와 기기 간 규칙 동기화는 아직 없다.

기존 방식으로 새 프로젝트를 처음 연결하는 CLI/화면 흐름은 남아 있다. 이번 중앙 등록 지원은 이전된 연결의 조회·재연결을 대상으로 하며, 신규 연결 기본값 전환은 후속 범위다.

## 문서 기본 위치·인덱스·치트시트 옵션

연결 설정에서 **문서 기본 폴더**를 직접 입력하거나 폴더 선택 창으로 지정한다. 폴더 이름은 자유이며 `noteption`을 강제하지 않는다. 현재 저장소 안의 상대 위치를 지정할 수 있고, 저장소 밖의 폴더를 선택하면 그 폴더를 새 저장소로 사용한다. `.`은 저장소 자체다.

- `contentRoot`: 문서 기본 위치. 기본 배치는 그 아래 Projects/와 Cheatsheets/다. 기존 projectsRoot는 호환하며 별도로 조정할 수 있다.
- `indexEnabled`: 최상위 프로젝트 목록 생성·갱신 여부. 실제 생성은 프로젝트 연결 시 수행한다. false이면 목록과 Atlas 인덱스를 갱신하지 않으며 기존 파일을 삭제하지 않는다. 프로젝트 내부 지식 허브는 유지한다.
- `indexPath`: 최상위 프로젝트 목록 Markdown의 저장소 기준 상대 경로. 기존 사람의 내용은 보존하고 관리 블록에 연결을 추가한다.
- `cheatsheetsSeparate=false`: contentRoot/Cheatsheets에 Projects와 나란히 저장한다. 프로젝트별 위키 안에 넣는 의미가 아니다.
- `cheatsheetsSeparate=true`: 치트시트 폴더를 별도로 지정한다. 저장소 안의 상대 위치 또는 저장소 밖의 절대 위치를 지원한다. 데스크톱의 외부 위치는 폴더 선택 창으로 지정해야 한다.

```bash
noteption config set-storage --root "/path/to/vault" \
  --content-root "My Knowledge" --index-enabled false \
  --cheatsheets-separate false

noteption config set-storage --root "/path/to/vault" \
  --content-root "My Knowledge" --index-enabled true \
  --index-path "My Knowledge/Indexes/📕 Projects.md" \
  --cheatsheets-separate true --cheatsheets-root "/path/to/reference"
```

설정 저장은 기존 문서를 이동하지 않는다. 등록된 프로젝트의 wikiRoot도 유지한다. 별도 치트시트 폴더는 먼저 존재해야 한다. 현재 위치를 바꾸면 이후 치트시트 조회·생성은 새 폴더를 사용하므로, 기존 문서 이전이 필요하면 별도 계획으로 진행한다.

관계 파일은 저장소 .noteption/cheatsheet-links.json에 유지한다. 내부 문서는 기존 상대 경로 키를 사용하고, 외부 문서는 `external:<canonical-absolute-note-path>` 키를 사용한다. 설정/문서/관계 저장 충돌 검사는 동일하게 적용한다. 기존 v1 설정은 경로를 보존하면서 새 옵션 기본값을 유도한다.


## 필요한 근거만 조회

새 로컬 CLI는 중앙 등록 프로젝트의 Markdown을 구간 단위로 검색합니다. 문서 다섯 개를 먼저 읽지 않습니다.

```bash
noteption query --query "배포 실패 복구" --project-path "/path/to/project"
noteption read --ref "<query 결과의 ref>" --project-path "/path/to/project"
noteption explore --ref "<ref>" --project-path "/path/to/project"
```

이름·ID로 선택하려면 `--project <id-or-name>`, 공용 치트시트 전체를 찾으려면 `--scope cheatsheet`를 사용합니다. 기본 범위는 해당 프로젝트 위키와 같은 저장소의 연결된 치트시트입니다. shared-scope 결과를 read/explore 할 때도 같은 scope를 지정합니다. 등록 없는 기존 포인터 연결은 기존 위키의 주제 검색을 사용하며 query가 자동 연결을 만들지 않습니다.

query는 최대 3개 구간, JSON UTF-8 6,000 bytes 이내를 기본으로 반환합니다. `--limit 1..10`, `--budget 1500..24000`으로 조절합니다. 결과에는 경로·원문 줄 번호·제목·해시 기반 ref가 있고 원문 변경 시 read는 재검색을 요구합니다. 긴 한 줄은 일부 구간일 수 있으므로 정확한 범위 확인은 ref로 합니다. MATCH는 관련 후보가 있다는 뜻으로 정답 검증이나 의미 유사도 보장이 아닙니다. MISS/BUDGET에서는 소스 검색이나 좁힌 질문으로 진행합니다.

제목·절·본문의 단어와 한국어 부분 단어를 점수화하는 로컬 lexical 검색입니다. Graft의 임베딩·의미 검색 모델을 포함하지 않습니다. explore는 같은 허용 범위의 위키 링크·상대 Markdown 링크만 목록으로 확장하며 문서 본문을 자동 주입하지 않습니다. 현재 인덱스는 요청별 메모리에서만 생성하므로 볼트·프로젝트 내부나 전역 설정에 인덱스 파일을 만들지 않습니다. 파일당 1 MiB, 최대 5,000개/깊이32/총16 MiB 스캔 한도를 넘으면 truncated로 알립니다. 더 큰 저장소의 영속 인덱스는 별도 범위입니다.

훅은 짧은 조회 안내만 전달합니다. 실제 설치된 캐시를 갱신하고 새 세션에서 사용해야 반영됩니다. 기존 위키·포인터를 일괄 변경하거나 설치 캐시·원격 배포를 자동 갱신하지 않습니다.


### Routed original evidence (`retrieve`)

```bash
noteption retrieve "saveDocument 함수 구현" --project-path "/path/to/project"
noteption retrieve "저장 방식을 결정한 이유" --project-path "/path/to/project" --mode knowledge
noteption retrieve "expectedToken 검사" --project-path "/path/to/project" --mode code --file src/save.ts
```

코드 동작은 알려진 파일·구간을 바로 읽거나 소스를 좁혀 검색할 수 있습니다. retrieve를 모든 소스 조회의 의무 관문으로 두지 않습니다. 프로젝트 결정·이력·관계나 범위가 불분명한 탐색에는 retrieve를 사용하고, 순수 소스 작업에는 중앙 등록 조회가 필요하지 않습니다. 팀 규칙은 우선 적용합니다.

`retrieve`는 질문에 따라 코드·지식·혼합 검색을 선택합니다. `--mode auto|code|knowledge|mixed`로 지정할 수 있으며 애매한 질문은 제한된 양쪽 후보를 반환합니다. 지식 전용 프로젝트는 `--project <id>`로 선택합니다. 공용 치트시트 전체 검색은 `--scope cheatsheet`를 사용합니다.

기본 최대4구간/JSON6,000bytes, `--limit 1..10`, `--budget 1500..24000`. 결과의 `text`는 실제 원문이고 `path/start/end/hash`와 최상위 `checkedAt`이 함께 반환됩니다. UTF-16 `offsets.from/to`는 파일 문자열의 정확한 구간으로, 긴 한 줄에서는 행 일부일 수 있습니다. MATCH는 어휘 후보가 있다는 뜻이며 정답이나 사실성 검증이 아닙니다. 관련 원문은 바로 인용할 수 있고, 같은 구간을 즉시 다시 read할 필요는 없습니다. 파일 변경 후에는 재조회합니다.

`--file`은 등록된 소스 폴더 내부 상대 경로입니다. 소스는 허용한 텍스트 확장자와 Makefile/Dockerfile/README.md를 검색하며 숨김 항목·의존성·빌드 출력·보고서·일부 비밀 키 파일명은 제외합니다. 이 제외는 모든 민감정보를 탐지하는 보장은 아닙니다. 심볼릭 링크/경로 이탈은 차단하며 방문 항목5,000·깊이32·파일1MiB·총16MiB 제한에 걸리면 truncated를 표시합니다. 미지원 파일은 직접 원문 검색을 사용하세요. JS/TS는 TypeScript 5.9.3, Rust는 @lezer/rust 1.0.2 구문 분석으로 선언·소유 범위·문법상 호출을 보강합니다. 일반 텍스트 조각도 1800byte 안에서 함수 경계까지 확장하며, Rust 파서 오류가 걸린 함수는 보강하지 않습니다. 타입·가져오기·섀도잉을 해석한 호출 그래프는 아니며, 지원하지 않는 언어와 문법 오류 파일은 어휘 검색을 유지합니다.

retrieve는 긴 ref를 반환하지 않습니다. 추가 위키 문맥/링크 탐색이 필요하면 기존 `query/read/explore`를 사용할 수 있습니다. 코드 범위는 `--file`과 좁힌 질문으로 확장합니다. 기존 명령과 ref 검증은 유지하며 사용자 설정·위키·소스에 캐시나 포인터를 쓰지 않습니다. 프로젝트 맵·영속 인덱스·짧은ID 저장소·의미 임베딩은 이번 단계에 포함하지 않습니다.

이유·왜·근거·채택·기록 질문은 지식 경로를 유지하고 혼합 검색에서도 지식을 우선합니다. retrieve는 서로 다른 질문 항목을 다루는 후보를 우선하며, 추가 관련 단어가 있는 인접 구간만 최대1,800bytes까지 묶습니다. 전체 JSON 예산과 변경 검증은 유지합니다. 이 선택은 모든 항목의 완전한 답을 보장하지 않습니다.


### 구조·항목별 탐색

```bash
noteption retrieve "target 선언과 호출" --symbol target --mode code --project-path "/path/to/project"
noteption retrieve --query "인덱스 기본값" --query "인덱스 갱신 시점" --project-path "/path/to/project"
noteption retrieve "설정 결정을 내린 이유" --selection adaptive --project-path "/path/to/project"
```

`retrieve`는 `--query`를 반복해 여러 항목을 전달할 수 있습니다. 기존 `--queries` JSON 배열도 지원하지만 두 방식을 함께 쓰지 않습니다. 배치는 최대6항목/항목당256자이며 번호가 있는 단일 질문도 제한적으로 분리합니다. `facets.returnedCandidates`와 원문별 `facetIds`는 어휘 후보의 포함 표시이고 답변 완전성이나 사실 검증이 아닙니다. JSON 예산은 항목별이 아니라 응답 전체에 적용합니다. 후보가 없거나 예산에 들어가지 않은 항목은0으로 남습니다.

`role`은 경로·제목·절로 추정한 자료 역할이며 사실성 판정이 아닙니다. `answerVerified`는 false입니다. 과거 원인을 묻는 경우 `requirements`에 명시적 기록이 필요함을 표시하며 수정된 코드만으로 당시 원인을 입증하지 않습니다.

작은 지식 기록(최대4,096bytes)은 전체 응답 예산에 들어가면 상태 frontmatter를 포함한 원문으로 반환하고 `extent: "document"`로 표시합니다. 요약·허브·큰 문서와 부족한 예산에는 기존 구간 방식을 유지합니다. 공개 Markdown 계약 문서는 소스 참조로 검색하며, JSON 키·버전·검증 질문은 소스를 함께 찾고 채택 이유·이력은 지식을 우선합니다. 연결된 공용 참조가 없으면 관련 메타데이터·스캔을 생략하며, 관계 파일 부재는 정상적인 빈 관계입니다. 손상된 파일·지원하지 않는 버전·심볼릭 링크는 계속 차단합니다.

고정 최대4후보가 기본이고 `--selection adaptive`는 최대2개 또는 질문 항목 수를 우선 한도로 사용합니다. 이 모드도 답이 충분하다고 보장하지 않으므로 누락된 항목은 별도로 확인하세요. 명시적 `--limit`과 전체 byte 예산은 항상 상한입니다.

`roots`는 이번에 검색한 원본 루트, 각 결과의 `rootId/relativePath`는 그 내부 위치입니다. 코드 결과의 `relativePath`를 그대로 `--file`에 사용할 수 있습니다. 원문의 `path`는 계속 절대경로로 제공합니다.

JS/TS/Rust `context`에는 문법상 declaration/call/reference와 소유 범위를 표시합니다. 큰 범위는 `complete:false`로 표시하며 반환 text/offset만 실제로 포함된 원문입니다. 서로 같은 이름의 참조를 타입으로 해석해 특정 함수의 호출이라고 확정하지 않습니다. TypeScript와 Lezer Rust는 루트 런타임 의존성으로 함께 설치되며, 해당 언어 구문이 필요한 경우에만 로드합니다. Rust 매크로 확장·cfg·이름 바인딩은 해석하지 않습니다. 같은 문서 객체와 같은 텍스트의 구문 분석은 실패 결과도 재사용하며 텍스트가 바뀌면 다시 분석합니다. 이 캐시는 파일을 만들지 않습니다.


검색 응답의 선택적 `sourceNavigation`은 등록된 실제 소스 폴더의 공개 디렉터리를 깊이2·최대12개·메타데이터384bytes로 안내합니다. 숨김·의존성/빌드 출력·일부 비밀 이름·심볼릭 링크는 제외하며, 총256개 항목 방문 상한 또는 크기 제한에 걸리면 `truncated`를 표시합니다. 원문을 선택한 뒤 남은 응답 예산에만 추가하므로 증거를 밀어내지 않습니다. 지식 전용/접근 불가 소스·공용 치트시트 범위·부족한 예산에서는 생략합니다. 파일 본문이나 전체 프로젝트 맵을 검증한 결과가 아닌 현재 디렉터리 스냅샷이며, 실제 파일 경로는 확인해서 사용해야 합니다.


영어 `reason/reasons/adoption/adopted/adopting`도 이유·채택 의도로 인식해 결정 문서를 우선합니다. 구현 요청이 함께 있으면 코드와 지식을 한 예산에서 찾습니다. `reasonableCost`처럼 식별자 안에 들어간 부분 문자열은 이 단서로 세지 않습니다.

지식 검색이 MISS이면 선택 프로젝트의 활성 위키와 허용된 공용 참조에서 `knowledgeNavigation` 파일 후보를 제공할 수 있습니다. `ranked:false`는 관련성 순위나 정답 근거가 아닌 파일 탐색 안내라는 뜻입니다. 이미 범위 검증된 검색 인덱스에서 문서 역할과 허브 링크를 먼저 고려한 뒤 최대8개/768bytes로 제한하며, 전체 응답 예산에 맞춰 줄이거나 생략합니다. 허브는 최대32개, 허브별 링크는 최대64개만 확인합니다. 이 파일 목록 자체에는 본문을 넣지 않으며 코드 전용 검색은 지식을 추가로 열지 않습니다.

MISS에서도 지식 탐색이 우선이면 선택적 `navigationSnapshots`에 작은 원문을 함께 제공할 수 있습니다. 부분 스캔이 아닌 3문서 이하 인덱스에서는 탐색 후보 최대3개, 더 큰 범위에서는 질문의 자료 역할 단서가 있는 최대2개를 선택합니다. 문서당2,048bytes·본문 합계4,096bytes와 전체 JSON 예산을 모두 만족할 때만 묶음을 추가합니다. 우선 문서가 너무 크면 작은 과거 문서만 대신 주지 않고 기존 파일 안내를 유지합니다. 원문 경로·해시를 재검사하며 변경 시 STALE로 알립니다. `ranked:false`, `lexicalMatch:false`이고 상태는 MISS, 최상위 `results`는 빈 배열을 유지합니다. 원문은 인용할 수 있지만 질문과의 관련성·정답·과거 원인은 별도로 확인해야 합니다.

혼합 검색에서는 다른 종류의 원문과 함께 들어가는 후보가 있으면 그 예산을 먼저 남긴 뒤 전체 문서·인접 구간을 확장합니다. 확장이 넘치면 작은 원문 구간을 유지합니다. 작은 예산에서 모든 종류·항목을 보장하지는 않습니다. 예산·중복 검사로 제외한 후보는 반환 직전 해시 검사를 반복하지 않으며, 실제 반환 원문과 등록 정보는 계속 재검사합니다.

반환된 JSX 코드의 `staticControlLabels`는 같은 원문 구간 안에서 확인한 정적 라벨의 일부입니다. 동적 표현·사용자 정의 컴포넌트의 렌더링을 추측하지 않으며, 원문을 밀어내지 않는 남은 예산에서만 추가합니다. 실제 화면의 전체 버튼 목록이나 동작 검증은 아닙니다. 원문 BOM·CRLF와 UTF-16 범위를 보존하며, frontmatter의 단순한 state/status 선언과 본문의 수평 구분선을 구분합니다.

초기 훅은 현재 작업 폴더에서 Git 또는 주요 빌드 manifest를 확인한 경우에만 작은 소스 디렉터리 스냅샷을 제공합니다. 개인 홈·파일시스템 루트·임의 폴더·심볼릭 링크 manifest는 대상으로 삼지 않습니다. 전체 안내는1800bytes미만으로 구성하며 너무 긴 설치 경로는 잘라낸 실행 명령 대신 설치 루트 확인이 필요한 plugin-relative 위치로 안내합니다. 이 목록은 전체 프로젝트 맵이나 파일 내용 증거가 아닙니다. 디렉터리 안내는 iterator에서 최대256개 항목을 가져온 뒤 정렬해 큰 폴더 전체를 열거하지 않습니다.

초기 훅은 프로젝트 루트의 팀 규칙 파일3종과 기존 개인 포인터2곳의 존재 정보만 짧게 안내합니다. 본문·레지스트리를 미리 읽지 않으며 링크·권한 오류는 부재가 아니라 unknown으로 표시합니다. 홈·파일시스템 루트는 검사하지 않습니다. 이 정보는 활성화 시점의 루트 항목 스냅샷이며 중첩 폴더의 규칙 부재를 의미하지 않습니다.

### Numbered original evidence

For agent-readable citations, `noteption retrieve --format numbered --query "<question>" --project-path "<project>"` returns `numberedText` instead of a duplicate raw `text` field. Each line starts with its actual source line number. Path, line range, SHA and UTF-16 offsets still refer to the unmodified original; numbered display overhead shares the normal response budget. Default JSON output and the programmatic raw-text API are unchanged. Cite printed lines or the returned range, and check each requested part against the evidence before summarizing. This view does not verify an answer or establish historical causes.

### Source file navigation

The bounded source map includes allowed file paths as well as directories, including roots that contain files without subdirectories. Use actual paths before assuming a language or conventional layout. This shallow advisory map reads names only: file bodies, hidden paths, dependencies, build output, credentials and symlinks remain excluded. It shares the 384-byte map budget and uses spare bytes in retrieval responses; hook guidance remains below 1800 bytes. Paths are candidates, not file-content evidence or an exhaustive map.

### Supporting ranges

Numbered originals include `citationRange` (`start-end`) and `citationScope` (`full-file` or `excerpt`). Use the supplied range with `path` before narrowing it to individually verified printed rows. Scope reflects the returned characters only, and does not verify an answer or absence elsewhere. For manual source reads, cite implementation bodies or observation records that support the claim, rather than a declaration or comment alone. Range metadata shares the normal response budget and adds no file read or model call. Default raw JSON is unchanged.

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

When an exact callable name is known, `noteption source-read --symbol calculate --file src/calculate.ts --callees --home <profile> --project-path <project>` returns its full declaration plus bounded same-file helper/scalar originals in one request. The MCP equivalent is `source_read({file:"src/calculate.ts",symbol:"calculate",callees:true})`. `symbol` and physical `start/end` rows are mutually exclusive. Symbol mode accepts one ASCII identifier, rejects ambiguous/nested/object/block/module declarations, and reserves the full primary declaration; if it cannot fit, use a larger byte budget or exact rows. `--callees` is optional and only valid with symbol mode for source-read.

Without `--file`, symbol mode requires an explicitly prepared navigation snapshot. It examines the complete validated cache for one exact indexed name, rejects truncated caches and changed selected-source hashes/rows, then reads only the selected file. It never builds or refreshes the cache and does not read unrelated source bodies. Missing, stale, unsafe or ambiguous metadata fails rather than triggering a corpus scan. Direct source search/read remains available. Cached uniqueness concerns indexed syntax, not current repository semantic uniqueness; unrelated files may have changed since preparation.

Symbol originals use `engine: source-symbol-originals-v1`, numbered rows, UTF-16 offsets and file hash. `coverage: unverified`, `binding: unresolved-syntax-candidates` and `contextScope: same-file-syntax-candidates` remain explicit. With callees enabled, `callee-context-incomplete` is always retained because imported/dynamic bindings and external dependencies are unresolved, even when the local helper collector returns no candidates. Omitted local helpers set `truncated`; snapshots never verify answers. Existing physical-row responses and their budget-error contract are unchanged. Reduced tool requests/source I/O are implementation properties; model time, tokens and strict answer accuracy require separate real-use measurement.


## Source control prefixes

Selected JS/TS originals can expand to include enclosing syntactic control prefixes when the continuous original interval is at most 4096 raw bytes and fits the shared response budget. Existing selected originals and facet annotations are retained. This is partial syntax recovery; early returns, helper effects, bindings and runtime behavior still require source interpretation. Rust and unsupported or failed/over-budget analysis retain their existing behavior.

When detected control prefixes remain outside the returned originals, `requirements` contains `code-guard-context-incomplete` and `truncated` is true. Optional `contextNavigation.sections` provides exact unread missing locations when bytes remain. Inspect the needed condition before generalizing a branch; reuse conditions already present in returned originals. Missing pointers or an absent requirement do not certify control-flow completeness. A do-body prefix excludes its later condition; a switch prefix does not establish case matching or fallthrough. Source symbols, static prefixes and returned snapshots leave `answerVerified` false.

### Hook lookup profiles and markerless projects

SessionStart and UserPromptSubmit normally use the current user's configuration. A read-only lookup profile can be selected explicitly:

```sh
node hooks/noteption-session-start.js --home "/path/to/profile"
node hooks/noteption-prompt-submit.js --home "/path/to/profile"
node hooks/noteption-activate.js UserPromptSubmit --home "/path/to/profile"
```

This selects `<profile>/.noteption/projects.json` for optional connection recognition and preserves the same `--home` in the retrieval example. It does not change the OS home or retarget unsupported writing/setup commands. Invalid, ambiguous or unavailable profiles do not fall back to another user's configuration; an overlong profile can disable the example rather than truncate its path.

Existing project markers retain their direct metadata path without reading the registry. Without a marker, only a unique canonical registered source folder receives the bounded file map. Unregistered arbitrary folders, filesystem root, the real OS home and the selected profile root are not inventoried. Maps contain allowed paths, never preloaded document bodies, and remain partial. Repository-owned decisions and test notes can be read directly from their known locations rather than first querying a separate wiki.


When describing source conditions, the agent guidance now preserves the original guard and separates its actual input domain from a simplified interpretation. This helps avoid replacing a negated comparison with a nonequivalent opposite operator. It does not execute or verify arbitrary answers; fresh real-use evaluation remains necessary.


### Partial-match navigation

A lexical MATCH can include unranked `knowledgeNavigation` locations for requested roles missing from the accepted originals. It no longer appends whole knowledge or small-source files merely because a role is missing or the corpus is small. Open relevant locations explicitly. The bounded `navigationSnapshots` recovery for a knowledge MISS remains available; neither hints nor snapshots verify an answer.

### Plain-text source contracts

Public `.txt` references (including `.TXT`) participate in source maps and source retrieval, with the same documentation priority as Markdown. For registered projects, `noteption retrieve --mode code --file contract.txt --query "input units and domain" --project-path /path/to/project --format numbered` returns checked original evidence. Ordinary direct reads remain valid.

Existing private-name exclusions now agree across relative parent directories, file reads and maps. Absolute project parents are not filtered by that name rule. UTF-8/NUL, per-file1MB and aggregate16MB scan guards remain; maps stay partial and metadata-only. Public text can increase bounded scan cost and compete for slots. This is not a blanket logs exclusion or a semantic answer verifier.


### 실험용 프로젝트 파일 지도

에이전트 훅을 별도 검증할 때 `node hooks/noteption-evidence-prompt.js --prefetch --project-map --home <profile>`로 파일 지도를 요청할 수 있습니다. 기본 플러그인 설정에는 활성화하지 않습니다. `--project-map`은 단독 사용하지 않으며 중복 지정하면 기존 활성화 안내로 돌아갑니다.

지도는 이미 읽은 소스 인덱스를 디렉터리별 상대 파일명으로 묶습니다. 깊은 파일 경로도 포함할 수 있지만 최대64개·지도 JSON 1,536bytes·전체 응답 예산으로 제한됩니다. 숨김·제외 경로는 기존 인덱스 범위를 따르며, `indexedFiles`는 허용된 인덱스 파일 수입니다. `truncated:false`도 지원하지 않는 파일까지 포함한 전체 프로젝트의 완전성을 뜻하지 않습니다. 지도에는 본문이나 정답 판정을 넣지 않습니다. 필요한 경로를 열어 원문을 확인한 뒤 인용해야 합니다.

지도 배정은 첫 원문·구현 원문·지식 기록을 보존합니다. 공간이 필요하면 뒤쪽의 소스 참조 문서를 생략할 수 있으며, 지도 자체가 들어가지 않으면 기존 결과를 유지합니다. 훅에서도 구현 질문의 코드 또는 지식 우선 질문의 기록을 지도가 밀어내면 지도를 생략합니다. 원문이 들어가지 않은 출력은 `NOTEPTION ACTIVE` 탐색 안내로 표시합니다.

혼합 검색의 소스 후보는 문서와 구현 역할을 나누어 교차 검토합니다. 용어가 일치하지 않는 구현을 새로 정답 후보로 만들지는 않습니다. 명시적 구현 질문의 최종 훅 출력은 이미 검색된 구현 원문 하나를 우선 보존하지만, 채택 이유처럼 실제 지식 원문이 필요한 질문은 기록 순서를 유지합니다. 문서의 단순 백틱 이름만으로 코드 바인딩을 확정하지 않으며, 미사용 문서·심벌 연결 실험 모듈은 제거했습니다.


### 지정한 구현의 헬퍼 탐색

알고 있는 소스 파일에서 호출한 헬퍼의 위치를 확인하려면 다음처럼 조회합니다.

```bash
node bin/noteption.mjs retrieve --project-path /path/to/project --mode code --file src/catalog.ts --symbol listRecords --callees --format numbered
```

`--callees`는 `retrieve`에서만 사용하는 불리언 옵션이고 `--file`이 필요합니다. `--symbol`을 주면 해당 파일의 유일한 함수 선언 전체에서 호출을 찾습니다. 없으면 반환된 소스 구간을 우선하며, 소스 원문이 일치하지 않은 조회에서는 지정 파일의 제한된 앞쪽 호출을 탐색합니다. 원래 인용 가능한 결과 범위와 MATCH/MISS 상태는 바꾸지 않습니다.

추가 `calleeNavigation`은 source 루트 아래의 상대 파일·행과 대상 해시를 알려 줍니다. 본문이 아니므로 필요한 원문을 열어 확인한 뒤 인용합니다. JS/TS·Rust의 직접 식별자 호출을 대상으로 같은 파일의 유일한 최상위 선언을 먼저 고려하고, 없으면 같은 언어 계열의 인덱스에서 후보를 찾습니다. 메서드·중첩 선언·동적 호출·import/type/shadow 바인딩은 해결하지 않으며 전체 호출 그래프나 정답을 보장하지 않습니다. 중복·모호한 후보는 생략합니다.

명시적으로 이 옵션을 요청하면 다른 헬퍼를 찾기 위해 기존 제외·크기·개수 제한 아래 같은 등록 소스 폴더를 추가 인덱싱합니다. 최대8개 집중 구간·12개 호출 이름·4개 위치·1024bytes이며 전체 응답 예산이 우선합니다. 원문을 밀어내지 않고 부족하면 위치를 줄이거나 생략합니다. 반환 위치의 해시와 경로 및 프로젝트 등록을 재검사합니다. 새로 탐색할 위치가 없다는 보장으로 빈 출력을 해석하지 않습니다.

프로젝트 지도 실험에서는 큰 지도가 있을 때 이 선택적 조회 방법을 안내합니다. 작은 지도의 모든 파일 주소가 실제 출력 원문에 이미 포함됐다면 중복 지도와 안내를 생략하되 같은 원문 배열을 유지합니다. 이 동작의 시간·토큰 효과와 답변 완전성은 별도 실사용 비교가 필요합니다.


### 지도와 헬퍼 조회 분리

`--project-map`은 파일·선언 위치만 제공합니다. 선택된 코드나 질문의 함수명을 근거로 호출을 자동 추적하거나 헬퍼 본문을 추가하지 않습니다. 필요할 때 `--file <path> --symbol <name> --callees`로 명시적으로 요청합니다. 기존 원문·응답 예산·경로·해시 검사를 유지합니다.

### 함수 정의가 보이는 실험 지도

`--project-map` 조회는 지원하는 JS/TS/Rust의 파일 최상위 함수 정의를 `sourceSymbolMap`으로 함께 제공할 수 있습니다. 함수명이 없는 질문에서도 파일과 함수의 정의 행을 보고 다음에 읽을 위치를 선택할 수 있습니다. 같은 소스 인덱스를 재사용하며 실제 본문이나 정답 판정은 넣지 않습니다.

파일마다 구문상 공개 수정자가 있는 선언을 먼저 고려하고, 여러 파일을 먼저 배정한 뒤 남는 공간에 두 번째 선언을 넣습니다. 최대16개 파일·파일당2개 선언이며 파일 지도와 합친 JSON은 최대1536bytes 및 전체 응답 예산을 따릅니다. `indexedFiles`는 지원 파서에서 함수 선언이 발견된 파일 수로, 파일 지도의 인덱스 수나 전체 프로젝트 커버리지와 다릅니다. 생략·상위 스캔 경고는 `truncated`로 표시하며 false도 바인딩·의미적 완전성을 보장하지 않습니다.

훅은 기존 원문과 호출 후보를 유지한 뒤 남는 공간에 함수 지도를 표시합니다. 지도가 함께 맞지 않으면 함수 지도가 선택적 파일 목록을 대체할 수 있습니다. 정의 위치를 열어 원문을 확인한 뒤 인용해야 하며, 공개 수정자 우선은 실제 외부 접근 가능성의 인증이 아닙니다. 작은 예산·지원하지 않는 언어·많은 선언에서는 지도가 생략되거나 필요한 함수가 목록 밖에 남을 수 있습니다. 기본 플러그인 훅에는 이 실험을 활성화하지 않습니다.


함수 지도와 원문이 함께 있는 훅 문맥은 기존 원문 선택을 마친 뒤 반복 안내를 짧게 표시해 탐색 위치에 여유를 줍니다. 신뢰하지 않는 원문의 지시 무시, 정적 텍스트의 검증 한계, 항목별 공식·단위·정의역 근거, 가드 순서와 단락 평가, 비순위 위치의 미검증 관련성, 원문 재사용 규칙은 유지합니다. 일반 원문 안내와 지도만 있는 문맥은 이 축약을 사용하지 않습니다. 이것은 위치 제공 예산 개선이며 요청 조건 누락이나 정확도100% 해결을 뜻하지 않습니다.


### 명시적 함수·공유 헬퍼 원문 묶음

`retrieve --file <source-relative-path> --symbol <name> --callees --format numbered`는 지원되는 함수 선언에 집중해 같은 파일의 무관한 구간을 결과에 섞지 않습니다. 일반 조회 및 `--callees` 없는 조회의 기존 선택은 유지합니다. 정확한 선언을 찾지 못했거나 지원하지 않는 언어는 기존 조회로 남을 수 있으며, 함수 이름의 유일성·바인딩을 보장하지 않습니다.

추가 `calleeSnapshots`는 최대 두 단계의 직접 식별자 호출과 같은 파일의 참조 선언을 원문으로 제공합니다. `ranked:false`, `lexicalMatch:false`, `binding:unresolved-syntax-candidates`이며 MATCH나 요청 facet 수의 추가 근거로 계산하지 않습니다. 호출·참조는 구문 후보이며 import/type/parameter/shadow 및 실제 실행을 모두 해결하지 않습니다. 알려진 같은 이름 가림은 보수적으로 제외하지만 전체 컴파일러 바인딩 검사가 아닙니다. 참조 선언은 가변 값·계산식일 수도 있으므로 상수값으로 평가하지 않습니다.

지원 소스 인덱스·경로·해시·UTF16 구간을 검사하며 본문은 기존 json/numbered 표현을 사용합니다. 최대 방문 선언8개·원문6개·참조 선언2개, 각 원문1536 UTF8bytes·합계4096bytes와 전체 응답 예산을 따릅니다. 원문이 들어가도록 선택적 읽기 전 `calleeNavigation`을 생략할 수 있고, 원래 집중 원문은 밀어내지 않습니다. 같은 파일의 원문 여러 개는 파일 해시를 한 번 재검사합니다.

`calleeSnapshots.truncated`, `indexPartial`, 전체 `truncated`를 확인하고 빠진 조건을 추가 조회해야 합니다. 공간이 있으면 requirements에 `callee-context-incomplete`가 붙지만 그 항목의 부재가 완전성 증명은 아닙니다. false 플래그도 지원하지 않는 구문·바인딩·다른 파일까지 완전하다는 뜻이 아닙니다. 원문에 이미 포함된 겹치는 구간은 중복 확장하지 않습니다.

이 원문 묶음은 명시적 `--file ... --callees` 조회에서만 제공합니다. 프로젝트 지도와 일반 조회는 헬퍼 본문을 자동 확장하지 않습니다. 제공된 원문만 인용하고, 구문 후보를 실제 바인딩이나 실행 결과로 해석하지 않습니다.


여러 질문 부분의 후보를 섞을 때 문서와 구현 원문을 함께 넣을 수 있으면, 예약한 상대 역할 후보를 바로 다음에 처리합니다. 다른 설명 문서가 예약 공간을 먼저 소비하지 않게 하며, 실제 경로·해시·중복·구간 검사는 그대로 적용합니다. 이는 원문 선택 순서를 보완하는 정책이며 특정 구현의 관련성이나 답변 완전성을 인증하지 않습니다.

자동 프로젝트 지도에서 헬퍼 원문이 실제로 들어갈 수 있으면, 첫 원문·구현·프로젝트 지식은 유지한 채 후순위 소스 설명(`rootId:source`, `role:reference`)을 교환할 수 있습니다. 경로·해시 검사와 최종 예산 확인을 통과한 경우에만 교환을 확정하고, 아무 헬퍼도 들어가지 못하면 이 교환을 적용하지 않습니다. 제거된 설명은 facet 수에 남기지 않으며, 추가 헬퍼는 facet·MATCH를 올리지 않습니다. 교환 시 전체 `truncated`와 `omittedByBudget`를 반영하므로 부족한 조건은 추가 조회해야 합니다. 이 선택 정책은 호출 후보가 업무에 적합하다는 보장이 아닙니다.

### 알려진 파일에서 선언 위치 먼저 찾기

```bash
noteption symbols --file src/example.ts --project-path /path/to/project
noteption retrieve --file src/example.ts --symbol handleRequest --callees --format numbered --query "확인할 전체 질문" --project-path /path/to/project
```

`symbols`는 등록된 프로젝트의 파일 하나에서 지원되는 JS/TS/Rust 함수·메서드·지역 함수 이름과 행 범위를 조회합니다. 질문을 요구하지 않으며 기본3000B·최대64개입니다. `--home`, `--project` 또는 `--project-path`, `--budget`을 지원하고 본문·설정·문서를 저장하지 않습니다. `root`와 파일 해시는 확인한 스냅샷의 식별 정보입니다.

결과는 `evidence:false`, `ranked:false`, `coverage:unverified`인 읽기 전 위치입니다. `owner`는 문법상 이름 범위, `public`은 export/public/Rust visibility 같은 명시적 표시이며 실제 접근 가능성·타입 바인딩을 인증하지 않습니다. 모듈·네임스페이스 계층은 완전히 표현하지 않으므로 `owner:null`도 최상위 선언의 증거가 아닙니다. 빈 목록이나 `truncated:false`로 함수 부재·전체 커버리지를 판단하면 안 됩니다. 이름 없는 초기화 함수, 일부 식별자·구문·언어는 누락될 수 있습니다. 필요한 선언은 기존 `retrieve --file --symbol --callees` 또는 실제 행 범위로 읽고, 이미 받은 같은 원문을 다시 읽지 않습니다. 선언 본문이 일부만 반환되면 실제 제공 범위와 `context.complete`·`truncated`를 확인하고 빠진 조건만 이어서 읽어야 합니다.

대형 소스는 파일 전체를 먼저 덤프하기보다 선언 위치로 필요한 본문·공유 가드를 좁힐 수 있습니다. 이것은 선택 가능한 읽기 경로이며 원문 읽기에 등록 조회나 특정 도구 사용을 강제하지 않습니다. 모델의 실제 사용·정확성·시간·토큰 효과는 별도 실사용 검증 대상입니다.

## Evidence guidance

기본 지침은 원문 재사용·인용·경로 선택·쓰기 전 규칙 확인에 집중합니다. 복잡한 조건·단위·다중 질문의 상세 계약은 필요한 경우에만 [상세 참조](skills/noteption/references/retrieval-details.md)를 읽습니다. 상세 답변 체크리스트를 모든 훅 문맥에 반복 주입하지 않습니다.

[탐색 정리 기록과 다음 효과 검증 항목](docs/design/2026-12-14-retrieval-simplification.md)에 정리 범위와 미측정 항목을 기록했습니다.

## Template-owned source fragments

Source originals can classify a JS/TS excerpt contained in template syntax as `reference` while retaining `kind: code`, source path, original bytes and citation range. Such fragments may contain executable interpolations; the role does not mean static text or evaluated output. Whole generator functions, interpolation-only code, boundary-crossing chunks and unsupported/failed syntax retain existing classification. Initial ranking weights use candidate ranges. Returned roles and subsequent source-role accounting are recomputed from the actual ranges, including expansions. Templates remain searchable; this distinction does not certify task relevance or completeness.

## Distinct-original budget reservation

Before optional context expansion, retrieval preserves the fitting source/knowledge or source-role pair and can reserve a further nonoverlapping original that adds matched terms or an unserved requested facet. Exact encoded costs, duplicate/per-file checks and result limits apply. Pending reservations survive later optional expansions; a same-snapshot expansion containing the whole reserved range can fulfil the promise without duplicate text. Promised originals are protected from optional map replacement; helper traversal requires an explicit request. Mandatory bounds and safety handling remain authoritative. Lexical novelty and facet-origin service do not verify relevance, completeness or an answer.

## Prepared source navigation — experimental CLI

프로젝트 파일·선언 위치를 미리 준비해 본문 덤프 전에 필요한 위치를 찾을 수 있습니다. 명시적으로 선택한 프로필의 중앙 등록을 사용하며, 기본 훅이나 연결 과정이 자동 실행하지 않습니다.

```bash
noteption navigation build --home /path/to/profile --project project-id
noteption navigation lookup --home /path/to/profile --project project-id --query load_registry --budget 6000
```

`--project` 대신 `--project-path`로 등록된 정규 프로젝트 경로를 선택할 수 있습니다. 프로필·등록은 기존에 있어야 하며 setup을 대신 실행하지 않습니다. 캐시는 선택한 프로필의 `.noteption/navigation/<identity-sha256>.json`에 저장합니다. 소스 본문·요약·정답을 저장하지 않고 파일 상대경로·해시·구문 선언 위치만 보관합니다. 빌드는 기존 소스 탐색의 제외/크기 한도를 따르며, 조회는 캐시와 선택 위치의 메타데이터만 확인하고 소스 본문을 읽지 않습니다.

조회는 어휘 기반 위치 탐색이며 `snapshot:true`, `coverage:unverified`, `evidence:false`, `answerVerified:false`입니다. `truncated`가 false여도 파서·바인딩·의미적 완전성을 보증하지 않습니다. 지원되지 않는 구문이나 비ASCII 선언 이름은 위치가 없을 수 있습니다. 최대16파일·64선언·12000바이트이며 생략은 명시합니다.

선택한 파일에서 선언 이름·소유자가 질의와 매치하면 매치 선언만 반환하며 무관한 선언으로 결과를 채우지 않습니다. 선언 매치가 없을 때는 기존 파일 경로 탐색을 유지합니다. 파일 후보·부분 parser 한도는 그대로이며 필요한 공유 가드·도움 함수 원문은 별도로 확인해야 합니다.

선택한 위치는 반환된 해시를 `source-read --expected-hash`에 전달해 현재 원문을 확인한 뒤 인용합니다. 해시가 달라지면 위치를 현재 사실처럼 쓰지 말고 다시 빌드하거나 직접 읽습니다. 캐시 조회가 성공했다는 사실은 최신 본문 일치나 답변 정확도 인증이 아닙니다.

저장은 사용자 관리·비적대적 상위 폴더를 전제로, 관측된 symlink/정체성 변경을 거부하고 같은 폴더의 exclusive 임시파일을 rename합니다. 표준 Node/macOS는 검사 사이의 악의적인 상위 폴더 교체까지 무조건 방어하지 못합니다. 이전 자동 선언 선로딩은 실사용 검증에서 시간·토큰 개선을 확인하지 못해 제거했습니다. 현재 질의형 후보의 실사용 효과는 별도로 검증합니다.

MCP clients can optionally call `source_navigation` with a short identifier/path `query` and optional `budget` (default4000,384..12000 bytes). It searches only the prepared snapshot under the server's fixed profile/project; no source body read, setup or cache build. Use returned locations with `source_read`/`expectedHash` or read the missing evidence directly. Partial/empty metadata is not proof of absence. The projectMap hook keeps its bounded path map and suggests optional prepared lookup only when the source file is unknown; it does not query/build the cache or inject declarations automatically. Known paths/ranges can be read directly. Missing cache falls back to direct source search. Simultaneously lower native time/tokens with complete factual and citation accuracy has not been established; the focused-packing/handoff candidate needs its own native validation.


## Hook evidence projection scope

When the hook omits supplied originals or receives incomplete evidence, its first header line includes `Evidence scope (not answer coverage)`. `offered`, `emitted`, and `packingOmitted` count unique snapshots passing the existing output-format checks; they do not count every relevant document or establish source truth. `upstreamPartial` is true/false/null for forwarded scope signals. Neither false nor equal counts certify parser coverage, answer completeness, model attention, or execution. Known causal/verification/guard/helper requirements are preserved; unknown requirement text is not copied into the header.

The scope JSON is bounded to 512 UTF-8 bytes and the whole hook context stays below its existing budget and 4096-byte cap. Partial responses use shorter framing to preserve useful originals. If originals cannot fit with the required notice, the hook emits a marked lookup-only context or fails closed. Complete ordinary contexts retain their previous bytes, except that distinct offsetless ranges are no longer mistaken for duplicate snapshots. Source text, hashes and citation ranges are not shortened or rewritten; the formatter adds no filesystem reads or writes. An empty helper snapshot bundle remains invalid under the existing nonempty-bundle contract and is marked partial. These are evidence-projection safeguards, not a guarantee of 100% answer accuracy.


### 알려진 파일 수정의 탐색 범위

파일을 알고 있으면 `--mode mixed --file <path>`의 소스 원문을 재사용하고 관련 연결 문서를 읽습니다. 읽은 문서에 검증 기록이 없으면 그 범위의 미확인 사항으로 남깁니다. 부재를 증명하려고 무관한 문서를 모두 읽지 않습니다. 요청 범위가 넓거나 관련 의존성·근거가 추가 위치를 가리키면 필요한 탐색을 계속합니다. 소스가 바뀌면 인용 원문을 다시 확인합니다.


### Astryx 디자인 시스템

데스크톱은 Astryx0.7.24의 noteption 테마와 시스템 글꼴을 사용합니다. `npm run build:theme`가 의미 토큰과 컴포넌트 스타일을 생성하며 `npm run build`에 자동 포함됩니다. [변경 전후 화면과 검증](docs/design/2026-12-14-astryx/README.md)을 참고하세요.
