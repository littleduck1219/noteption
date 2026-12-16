[English](README.md) · **한국어**

![Noteption — Your projects. Your memory.](docs/brand/readme-hero.png)

# Noteption

**Markdown 프로젝트 문서를 관리하는 macOS·Linux 앱·CLI·에이전트 플러그인입니다.**

일반 폴더나 Obsidian 볼트에서 노트, 결정 사항, 이슈와 작업 기록을 관리합니다.

[프로젝트 소개](#프로젝트-소개) · [효과](#효과) · [측정 결과](#측정-결과) · [지원 환경](#지원-환경) · [사용 방법](#사용-방법) · [자주 묻는 질문](#자주-묻는-질문)

## 프로젝트 소개

Noteption은 소스 프로젝트와 Markdown 위키를 연결합니다. 앱에서 문서와 공용 치트시트를 관리하고, CLI와 Codex·Claude Code 플러그인으로 프로젝트 기록을 조회하거나 작성합니다. 같은 파일을 Markdown 편집기에서 열고 수정할 수도 있습니다.

예를 들어 기능 개발을 마치면 변경 내용과 검증 결과를 작업 기록에 남기고, 다음 세션에서는 현재 상태와 미완료 항목을 확인해 이어갑니다. 오류는 이슈로, 결정 이유는 Decision Log로, 여러 프로젝트에 재사용할 지식은 공용 치트시트로 관리합니다.

### 앱 화면

![Noteption 프로젝트 목록과 위키 프로젝트 선택](docs/screenshots/project-picker.png)

프로젝트 목록에서 위키를 열 프로젝트를 선택합니다. 위 화면은 개인정보가 없는 데모 데이터로 촬영한 브라우저 실행 화면입니다.

## 효과

### 세션 간 맥락 참조

현재 상태와 다음 작업을 Active Context와 Session Brief에 정리합니다. 에이전트는 연결된 기록을 찾아 작업을 시작할 수 있고, 사람도 같은 문서를 읽고 수정할 수 있습니다.

### 결정 및 작업 이력 관리

무엇을 수정했는지뿐 아니라 왜 결정했는지, 어디까지 검증했는지, 무엇이 남았는지를 구분해 기록합니다. 시간이 지난 뒤에도 변경의 배경을 찾아볼 수 있습니다.

### 공용 자료 재사용

공식, 절차, 실무 팁은 공용 치트시트 원본 하나로 관리하고 관련 프로젝트와 연결합니다. 같은 원본을 여러 프로젝트에서 참조할 수 있습니다.

### 원문 조회

CLI와 읽기 전용 MCP는 질문에 맞는 소스·문서 원문과 경로·행·해시를 제공합니다. 전체 자료를 매번 읽는 대신 필요한 범위를 조회하고, 근거가 부족한 부분을 추가로 확인할 수 있습니다.

기록은 지속적인 관리가 필요합니다. 조회 속도, 토큰 사용량과 답변 정확도는 작업에 따라 달라집니다.

## 측정 결과

2026년 12월 14일 개발 버전 간 비교입니다. Noteption 사용·미사용 비교가 아닙니다.

| 알려진 파일 수정 과제 1개, 버전별 3회 | 변경 전 | 변경 후 | 변화 |
| --- | ---: | ---: | ---: |
| 평균 비캐시 입력+출력 토큰 | 16,421 | 8,541 | −47.99% |
| 평균 작업 완료 시간, 준비 포함 | 34.15초 | 28.53초 | −16.46% |
| 독립 수정 검증 통과 | 3/3 | 3/3 | 동일 |

**순수 검색 시간이나 일반 답변 정확도 측정은 아닙니다.** 전체 작업 시간과 해당 수정 조건의 검증 결과입니다. 별도 3과제 정리 전후 비교(버전별 6회)에서는 비캐시 토큰이 **3.18% 증가**하고, 완료 시간은 **12.62% 감소**했으며 수정 검증은 **양쪽 6/6** 통과했습니다. 두 실험의 평균은 합치지 않습니다.

소규모 합성 과제이며 첫 조회를 지정했습니다. 캐시·모델 실행 변동이 있어 일반 절감률로 해석할 수 없습니다. [측정 방법·토큰 구분·한계·원본 보고서](docs/benchmarks/2026-12-14-summary.md)를 참고하세요.

## 지원 환경

| 구성 | 지원 내용 |
| --- | --- |
| 데스크톱 앱 | Apple Silicon macOS 및 Linux 프리뷰에서 저장소 설정, 프로젝트 연결, 위키·치트시트 관리 |
| CLI | Node.js 18 이상에서 연결·설정·이슈 기록·원문 조회 |
| 에이전트 플러그인 | Codex·Claude Code의 목적별 스킬과 세션 훅 |
| MCP | 프로필과 프로젝트를 지정하는 읽기 전용 원문 조회 |
| 지식 저장소 | 일반 Markdown 폴더 또는 Obsidian 볼트 |

**현재 개발 중이며 소스 실행·로컬 빌드 기준으로 안내합니다.** Linux x86_64는 Ubuntu 22.04 CI 패키지 프리뷰로 지원합니다. arm64 소스 빌드는 허용하지만 실제 실행은 미검증입니다. Intel Mac·Windows는 지원하지 않습니다. 공개 배포용 macOS 서명·공증은 아직 완료되지 않았습니다. CLI의 Windows·Linux 검증 범위는 별도로 확인해야 합니다.

현재 앱·CLI 변경은 개발 체크아웃 기준입니다. 문서 배포와 실행 가능한 소스·앱 배포는 별개이므로 [배포 준비 상태](docs/releases/2026-12-15-readiness.md)를 확인하세요.

## 사용 방법

### CLI로 시작하기

#### 1. CLI 설치

`bin/noteption.mjs`와 현재 의존성이 포함된 개발 체크아웃에서 설치합니다.

```bash
npm ci
npm run install:local
```

전역 명령을 설치하지 않고 `node /path/to/noteption/bin/noteption.mjs`로도 실행할 수 있습니다.

#### 2. 지식 저장소 지정

먼저 사용할 폴더를 준비한 뒤 경로를 저장합니다.

```bash
noteption config set-storage \
  --root "/path/to/knowledge" \
  --kind directory \
  --projects-root "Projects" \
  --cheatsheets-root "Cheatsheets"

noteption config show
```

Obsidian 볼트는 `--kind obsidian`을 사용합니다. Atlas 분류는 선택 사항이며 기본 비활성화입니다. 저장 위치 설정을 바꾸는 것만으로 기존 문서가 이동되지는 않습니다. 기존 설정을 변경할 때는 사용자 지정 경로와 Atlas 옵션도 함께 확인하세요.

#### 3. 프로젝트 연결

실제 프로젝트 경로를 지정하고 미리보기를 확인한 뒤 적용합니다.

```bash
noteption setup --project-path "/path/to/project" --dry-run
noteption setup --project-path "/path/to/project"
```

홈 디렉터리에서 `setup`을 실행하지 않습니다. 이미 연결된 프로젝트는 기존 등록을 재사용합니다.

### macOS 앱으로 시작하기

개발에는 Apple Silicon Mac, Node.js 22.13 이상, Rust stable, Xcode Command Line Tools가 필요합니다.

```bash
# 저장소 루트에서 실행
npm ci
npm --prefix desktop ci
npm run desktop:dev
```

앱에서 **저장소 설정 → 프로젝트 폴더 선택 → 변경 파일 미리보기 → 연결 적용** 순서로 시작합니다. 연결 후 프로젝트 위키와 공용 치트시트를 관리할 수 있습니다.

Obsidian 감지는 등록된 볼트 목록을 사용하며, 폴더를 직접 선택할 수도 있습니다. 앱은 `.obsidian` 설정을 수정하지 않습니다. 설치된 앱 실행에는 별도의 Node.js가 필요하지 않습니다.

로컬 앱을 빌드하려면:

```bash
npm run desktop:build
```

결과물: `desktop/src-tauri/target/release/bundle/macos/noteption.app`

### AI 에이전트 연결

저장소에 포함된 설치 정의와 명령 예시입니다. 호스트 버전과 설치된 플러그인에 따라 사용 가능한 기능이 달라질 수 있습니다.

#### Codex

```bash
codex plugin marketplace add littleduck1219/noteption
codex plugin add noteption@noteption
```

#### Claude Code

```bash
claude plugin marketplace add littleduck1219/noteption
claude plugin install noteption@noteption
```

설치 후 새 세션에서 목적에 맞는 스킬을 사용합니다.

| 스킬 | 용도 |
| --- | --- |
| `noteption` | 프로젝트 연결 진입점 |
| `project` | 진행 상황·작업 기록·결정·이슈·후속 작업 |
| `wiki` | 프로젝트 지식 검색·정리·편집 |
| `cheatsheet` | 재사용할 지식과 프로젝트 관계 관리 |

요청 예시:

```text
이 프로젝트를 noteption에 연결해줘.
오늘 개발한 내용과 검증 결과를 기록해줘.
이 기능의 결정 이유를 프로젝트 위키에서 찾아줘.
이 오류를 이슈로 기록하고 후속 작업을 정리해줘.
```

플러그인 설치와 프로젝트 연결은 별개입니다. 기존 연결을 읽거나 기록하기 위해 setup을 다시 실행할 필요는 없습니다.

## 프로젝트 기억 구조

프로젝트별 기록은 역할에 따라 나눕니다.

| 문서 | 역할 |
| --- | --- |
| Project Root | 프로젝트 진입점 |
| Features / Assets | 기능·도메인 지식과 공용 자산 |
| Active Context / Session Brief | 현재 상태와 다음 세션 인계 |
| Runbook | 설치·실행·빌드·운영 방법 |
| Decision Log | 결정의 근거와 영향 |
| Work Records | 작업과 검증 이력 |
| Issue Map / Issue Records | 오류 식별·분석·대응 기록 |
| Follow-ups | 나중에 처리할 작업 |

기본 작업 기록은 `90 Operations/91 Work Records/`, 후속 작업은 `90 Operations/92 Follow-ups/` 아래에 둡니다. Runbook의 미확인 항목은 검토가 필요하며, 문서가 생성됐다는 사실이 실행 검증 완료를 뜻하지는 않습니다.

설정은 `~/.noteption/config.json`, 프로젝트 등록은 `~/.noteption/projects.json`에서 관리합니다. 프로젝트의 기존 팀 규칙과 사람이 작성한 위키 내용은 보존하는 것을 기준으로 합니다.

## 원문 조회와 MCP

프로젝트에 연결된 지식과 소스에서 필요한 근거를 조회할 수 있습니다.

```bash
noteption retrieve \
  --project-path "/path/to/project" \
  --format numbered \
  --query "이 기능의 현재 동작과 검증 결과는?"
```

알고 있는 파일의 특정 행을 읽으려면:

```bash
noteption source-read \
  --project-path "/path/to/project" \
  --file "src/example.ts" --start 1 --end 80
```

읽기 전용 MCP 서버는 프로필과 프로젝트를 명시해 시작합니다.

```bash
noteption mcp --home "/path/to/profile" --project-path "/path/to/project"
```

조회 결과는 원문 근거이며 답변의 정확성이나 완전성을 보증하지 않습니다. 반환 범위와 생략 여부를 확인하고 필요한 조건을 추가로 읽어야 합니다. 준비된 소스 탐색 등 실험적 기능과 세부 계약은 [상세 참고 문서](README.reference.md)를 확인하세요.

## 자주 묻는 질문

### Obsidian이 꼭 필요한가요?

아니요. 일반 폴더도 지식 저장소로 사용할 수 있습니다. 다만 생성 문서 일부는 위키 링크 문법을 사용하므로 링크 표시 방식은 사용하는 Markdown 편집기에 따라 다릅니다.

### 기록은 어디에 저장되나요?

문서 원본은 선택한 로컬 폴더나 볼트에 저장합니다. 설정과 프로젝트 등록은 `~/.noteption/`에서 관리합니다. AI 에이전트와 함께 사용할 때 전달되는 문맥과 외부 처리는 사용하는 호스트·모델 제공자의 설정을 따릅니다.

### 앱이 모든 대화를 자동으로 기억하나요?

모든 대화를 그대로 수집하는 방식은 아닙니다. 연결된 프로젝트의 문서를 읽고, 스킬과 요청에 따라 작업·결정·이슈 등 필요한 내용을 기록합니다. 중요한 결과는 저장된 문서에서 확인할 수 있습니다.

### 이미 연결한 프로젝트를 다시 설정해야 하나요?

아니요. 기존 프로젝트 등록을 재사용합니다. 저장 위치 설정 변경과 기존 문서 이동은 별개의 작업입니다.

### 플러그인과 MCP는 어떻게 다른가요?

플러그인은 프로젝트 지식을 읽고 기록하는 작업 흐름을 제공합니다. MCP는 선택한 프로젝트의 원문을 읽는 도구 인터페이스이며, 현재 읽기 전용입니다. MCP 설정만으로 기록 작성이나 프로젝트 연결이 실행되지는 않습니다.

## 피드백과 참여

사용 중 발견한 오류나 기능 제안은 [GitHub Issues](https://github.com/littleduck1219/noteption/issues)에 남겨주세요. 사용 환경, 재현 순서, 기대한 동작과 실제 동작을 적고 스크린샷을 첨부하면 확인에 도움이 됩니다. 로그와 화면의 개인 경로·비밀 값은 가린 뒤 공유해주세요.

## 개발 및 검증

저장소 루트에서 실행합니다.

```bash
npm test
npm --prefix desktop run test:ui
npm run desktop:test
npm --prefix desktop run build
npm run pack:dry-run
```

`npm run desktop:test`와 `npm run desktop:build`는 Apple Silicon macOS 및 Linux x64/arm64에서 사용할 수 있습니다. `npm run check`는 로컬 저장소 설정 조회와 연결 dry-run을 포함하므로 설정된 환경에서 사용합니다.

- [배포 준비 상태](docs/releases/2026-12-15-readiness.md)
- [상세 사용법·설정·탐색 참고](README.reference.md)
- [썸네일](docs/brand/readme-hero.png) · [투명 배경 아이콘](docs/brand/noteption-mark.png)

현재 패키지 라이선스 표기는 `UNLICENSED`입니다.

## Linux 앱 (프리뷰)

[Releases](https://github.com/littleduck1219/noteption/releases)에서 x86_64용 `.deb` 또는 `.AppImage`를 받습니다. Ubuntu 22.04 CI에서 테스트·패키징·가상 화면 기동 검사를 실행하며, 모든 배포판의 전체 GUI 검증을 뜻하지는 않습니다.

```bash
sudo apt install ./noteption_*.deb
# AppImage는 실행 권한을 부여합니다. 환경에 따라 libfuse2가 필요합니다.
chmod +x noteption_*.AppImage
./noteption_*.AppImage
```

소스 개발에는 Node.js 22 이상, Rust stable과 Linux 시스템 의존성이 필요합니다.

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
npm ci
npm --prefix desktop ci
npm run desktop:dev
npm run desktop:test
npm run desktop:build
```

패키지 위치: `desktop/src-tauri/target/release/bundle/{deb,appimage}/`. Obsidian 설정은 `$XDG_CONFIG_HOME/obsidian/obsidian.json`, 미설정 시 `~/.config/obsidian/obsidian.json`에서 확인합니다. Flatpak 등 별도 설정 경로는 앱에서 볼트를 직접 선택하세요. 볼트 동기화와 현재 기기의 소스 연결은 별개이며, `~/.noteption/projects.json`의 소스 경로는 각 기기에서 관리합니다.
