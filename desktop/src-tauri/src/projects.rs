use crate::storage::{self, Storage};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    hash::{Hash, Hasher},
    io::{Read, Write},
    path::{Path, PathBuf},
};

type Result<T> = std::result::Result<T, String>;
const MAX_NOTE_BYTES: u64 = 1_048_576;
const RUNBOOK_REVIEW: &str = "<!-- NOTEPTION_RUNBOOK_REVIEW_REQUIRED -->";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub project_path: String,
    pub wiki_root: String,
    pub storage_root: String,
    #[serde(default)]
    pub central: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_status: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub source_path_hints: Vec<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectStatus {
    pub project: Project,
    pub missing: Vec<String>,
    pub documents_available: bool,
    pub local_source_state: String,
    pub runbook_needs_review: bool,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub path: String,
    pub action: String,
    pub before: Option<String>,
    pub after: String,
    pub area: String,
}
#[derive(Clone)]
struct Guard {
    path: PathBuf,
    boundary: PathBuf,
    before: Option<String>,
    digest: Option<String>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub id: String,
    pub project: Project,
    pub changes: Vec<Change>,
    pub warnings: Vec<String>,
    #[serde(skip)]
    guards: Vec<Guard>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub success: bool,
    pub message: String,
    pub written: Vec<String>,
    pub failed_path: Option<String>,
    pub project: Project,
    pub runbook_needs_review: bool,
}

fn text(path: &Path) -> Result<Option<String>> {
    match fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
        Ok(m) if !m.is_file() || m.len() > MAX_NOTE_BYTES => {
            return Err(format!(
                "파일이 아니거나 1 MiB를 초과합니다: {}",
                path.display()
            ))
        }
        _ => (),
    }
    fs::read_to_string(path)
        .map(Some)
        .map_err(|e| format!("문서를 읽을 수 없습니다: {}: {e}", path.display()))
}
fn guarded(root: &Path, relative: &str) -> Result<Guard> {
    let path = storage::checked_path(root, relative)?;
    Ok(Guard {
        before: text(&path)?,
        digest: None,
        path,
        boundary: root.to_path_buf(),
    })
}
fn fingerprint(file: &Path) -> Result<String> {
    let mut input = match fs::File::open(file) {
        Ok(file) => file,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok("absent".into()),
        Err(e) => return Err(e.to_string()),
    };
    if !input.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("근거 파일이 일반 파일이 아닙니다.".into());
    }
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    let mut bytes = [0u8; 65536];
    loop {
        let count = input.read(&mut bytes).map_err(|e| e.to_string())?;
        if count == 0 {
            break;
        }
        hash.write(&bytes[..count]);
    }
    Ok(format!("{:016x}", hash.finish()))
}
fn evidence_guard(root: &Path, relative: &str) -> Result<Guard> {
    let path = storage::checked_path(root, relative)?;
    Ok(Guard {
        digest: Some(fingerprint(&path)?),
        before: None,
        path,
        boundary: root.to_path_buf(),
    })
}
fn matches_snapshot(g: &Guard) -> Result<()> {
    if g.boundary.canonicalize().map_err(|e| e.to_string())? != g.boundary {
        return Err("루트 경로가 변경되었습니다.".into());
    }
    let relative = g
        .path
        .strip_prefix(&g.boundary)
        .map_err(|e| e.to_string())?
        .to_string_lossy();
    storage::checked_path(&g.boundary, &relative)?;
    let changed = match &g.digest {
        Some(expected) => fingerprint(&g.path)? != *expected,
        None => text(&g.path)? != g.before,
    };
    if changed {
        return Err(format!(
            "미리보기 이후 파일이 변경되었습니다. 다시 미리보기를 생성하세요: {}",
            g.path.display()
        ));
    }
    Ok(())
}
fn add_change(plan: &mut Plan, guard: Guard, after: String, area: &str, preserve: bool) {
    let after = if preserve {
        guard.before.clone().unwrap_or(after)
    } else {
        after
    };
    let action = if guard.before.as_ref() == Some(&after) {
        "preserve"
    } else if guard.before.is_some() {
        "update"
    } else {
        "create"
    };
    plan.changes.push(Change {
        path: guard.path.to_string_lossy().into_owned(),
        action: action.into(),
        before: guard.before.clone(),
        after,
        area: area.into(),
    });
    plan.guards.push(guard);
}
fn hash(value: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    value.hash(&mut h);
    format!("{:016x}", h.finish())
}
fn render(template: &str, project: &Project, storage: &Storage) -> String {
    template
        .replace("__WIKI_ROOT__", &project.wiki_root)
        .replace("__PROJECT_PATH__", &project.project_path)
        .replace("__PROJECT_NAME__", &project.name)
        .replace("__PROJECTS_ROOT__", &storage.projects_root)
        .replace("__SLUG__", &project.slug)
        .replace(
            "__DATE__",
            &time::OffsetDateTime::now_utc().date().to_string(),
        )
}
fn relation(content: String, storage: &Storage, is_root: bool) -> String {
    if !storage.atlas["enabled"].as_bool().unwrap_or(false) {
        return content;
    }
    let property = storage.atlas["property"].as_str().unwrap_or("Atlas");
    let content = content.replacen("\nparent:", &format!("\n{property}:"), 1);
    if is_root {
        let parent = format!(
            "[[{}]]",
            storage.atlas["projectConnector"]
                .as_str()
                .unwrap_or_default()
        );
        content.replacen(
            "\n\ntype:",
            &format!("\n{property}: {}\ntype:", json!(parent)),
            1,
        )
    } else {
        content
    }
}
fn managed_pointer(before: &str, block: &str, tool: &str) -> Result<String> {
    let start = format!("<!-- NOTEPTION_POINTER:{}:START -->", tool.to_uppercase());
    let end = format!("<!-- NOTEPTION_POINTER:{}:END -->", tool.to_uppercase());
    match (before.find(&start), before.find(&end)) {
        (Some(a), Some(b)) if b >= a => Ok(format!(
            "{}{}{}",
            &before[..a],
            block.trim_end(),
            &before[b + end.len()..]
        )),
        (None, None) => Ok(format!(
            "{}{}{}",
            before.trim_end(),
            if before.trim().is_empty() { "" } else { "\n\n" },
            block
        )),
        _ => Err("개인 포인터의 관리 블록이 손상되었습니다. 기존 파일을 확인하세요.".into()),
    }
}

pub fn list(registry: &Path) -> Result<Vec<Project>> {
    let Some(content) = text(registry)? else {
        return Ok(vec![]);
    };
    let projects: Vec<Project> =
        serde_json::from_str(&content).map_err(|e| format!("프로젝트 목록 오류: {e}"))?;
    Ok(projects)
}
fn templates() -> Value {
    serde_json::from_str(include_str!("../project-templates.json"))
        .expect("build-time templates must be valid")
}

pub fn statuses(registry: &Path) -> Result<Vec<ProjectStatus>> {
    list(registry)?
        .into_iter()
        .map(|project| {
            let wiki = Path::new(&project.wiki_root);
            let mut missing = vec![];
            // Registration is local to this device. Historical hints never authorize source access.
            let source = Path::new(&project.project_path);
            let local_source_state = if project.project_path.is_empty() {
                "unbound"
            } else if source.is_absolute() && source.is_dir() && fs::read_dir(source).is_ok() {
                "accessible"
            } else {
                "unavailable"
            }.to_string();
            let documents_available = wiki.is_dir() && fs::read_dir(wiki).is_ok();
            for note in templates()["templates"].as_array().unwrap() {
                let relative = note["relative"]
                    .as_str()
                    .unwrap()
                    .replace("__SLUG__", &project.slug);
                if project.central && relative.starts_with("90 Operations/Issues/00 Issue Rules/") {
                    continue;
                }
                if !wiki.join(&relative).is_file() {
                    missing.push(relative);
                }
            }
            if !project.central
                && !Path::new(&project.project_path)
                    .join(".noteption/CODEX.md")
                    .is_file()
            {
                missing.push(".noteption/CODEX.md".into());
            }
            let runbook = wiki.join(format!("90 Operations/📗 {} Runbook.md", project.slug));
            let review = text(&runbook)
                .ok()
                .flatten()
                .map(|s| {
                    s.contains(RUNBOOK_REVIEW)
                        || s.lines().any(|line| {
                            let line = line.trim();
                            line.starts_with("미확인 —")
                                || line.starts_with("Unverified")
                                || line.starts_with('-')
                                    && (line.contains(": 미확인")
                                        || line.contains(": Unverified")
                                        || line.starts_with("- 미확인"))
                        })
                })
                .unwrap_or(true);
            Ok(ProjectStatus {
                project,
                missing,
                documents_available,
                local_source_state,
                runbook_needs_review: review,
            })
        })
        .collect()
}

fn runbook(plan: &mut Plan, repo: &Path) -> Result<String> {
    let mut evidence = Vec::new();
    for name in [
        "package.json",
        "package-lock.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "Cargo.toml",
        "go.mod",
        "requirements.txt",
        "pyproject.toml",
        "pom.xml",
        "README.md",
        "compose.yaml",
        "compose.yml",
        "docker-compose.yml",
        "docker-compose.yaml",
        "Dockerfile",
    ] {
        let guard = if name == "package.json" {
            guarded(repo, name)?
        } else {
            evidence_guard(repo, name)?
        };
        if guard.before.is_some()
            || guard
                .digest
                .as_deref()
                .is_some_and(|value| value != "absent")
        {
            evidence.push(name);
        }
        plan.guards.push(guard);
    }
    let node = plan
        .guards
        .iter()
        .find(|g| g.path == repo.join("package.json"))
        .and_then(|g| g.before.as_ref());
    let mut warnings = Vec::new();
    let package: Option<Value> = node.and_then(|s| match serde_json::from_str(s) {
        Ok(v) => Some(v),
        Err(_) => {
            warnings.push(
                "package.json을 해석하지 못했습니다. Runbook에 명령을 추측하지 않았습니다.".into(),
            );
            None
        }
    });
    let manager = if evidence.contains(&"pnpm-lock.yaml") {
        "pnpm"
    } else if evidence.contains(&"yarn.lock") {
        "yarn"
    } else {
        "npm"
    };
    let install = if package.is_some() {
        if manager == "npm" && evidence.contains(&"package-lock.json") {
            "npm ci".into()
        } else {
            format!("{manager} install")
        }
    } else {
        "미확인 — 프로젝트 안내 문서에서 확인하세요.".into()
    };
    let command = |names: &[&str]| -> String {
        names
            .iter()
            .find(|name| {
                package
                    .as_ref()
                    .and_then(|v| v.get("scripts"))
                    .and_then(|v| v.get(**name))
                    .and_then(Value::as_str)
                    .is_some()
            })
            .map(|name| format!("{manager} run {name}"))
            .unwrap_or("미확인 — 설정 파일에서 확인되지 않았습니다.".into())
    };
    let services: Vec<_> = evidence
        .iter()
        .filter(|n| n.contains("compose") || **n == "Dockerfile")
        .copied()
        .collect();
    // Environment file names only: secret values are never read into generated notes.
    let env_files: Vec<_> = [".env", ".env.local", ".env.example"]
        .into_iter()
        .filter(|name| repo.join(name).is_file())
        .collect();
    plan.warnings.extend(warnings);
    Ok(format!("# {} Runbook\n\n{RUNBOOK_REVIEW}\n\n이 문서는 실제 파일에서 확인한 정보만 기록한 초안입니다. 미확인 항목을 검토하기 전에는 위키 초기화가 완전히 끝난 것으로 간주하지 않습니다.\n\n## Environment\n\n- Repo: `{}`\n- 확인한 파일: {}\n- Runtime: {}\n- Package Manager: {}\n\n## First-Time Setup\n\n```sh\n{install}\n```\n\n## Local Development\n\n```sh\n{}\n```\n\n## Documentation Or Operating Workflow\n\n- README.md 또는 프로젝트 안내 문서를 기준으로 작성·발행·운영 절차를 확인하세요.\n- 비소프트웨어 프로젝트의 작업·발행 흐름: 미확인.\n\n## Build\n\n```sh\n{}\n```\n\n## Test And Quality\n\n```sh\n{}\n```\n\n## Database\n\n- 사용 여부·종류·마이그레이션: 미확인.\n\n## Docker And Required Services\n\n- 관련 파일: {}\n- 필수 서비스 및 기동 순서: 미확인.\n\n## Ports\n\n- 미확인 — 실제 실행 설정을 확인하세요.\n\n## Required Environment Files\n\n- 존재하는 파일명: {}\n- 필수 여부와 변수 목록: 미확인. 비밀 값은 복사하지 않았습니다.\n\n## Review\n\n항목을 실제 근거로 채운 뒤 상단의 Runbook 검토 필요 주석을 제거하세요. 기존 사람이 작성한 Runbook은 연결 과정에서 덮어쓰지 않습니다.\n", plan.project.slug, plan.project.project_path, if evidence.is_empty() { "미확인".into() } else { evidence.join(", ") }, if package.is_some() { "Node.js (package.json 확인)" } else { "미확인" }, if package.is_some() { manager } else { "미확인" }, command(&["dev","start"]), command(&["build"]), command(&["test"]), if services.is_empty() { "미확인".into() } else { services.join(", ") }, if env_files.is_empty() { "미확인".into() } else { env_files.join(", ") }))
}

fn project_index(before: &str, link: &str) -> Result<String> {
    let start = "<!-- NOTEPTION_PROJECT_INDEX:START -->";
    let end = "<!-- NOTEPTION_PROJECT_INDEX:END -->";
    if before.matches(start).count() != before.matches(end).count()
        || before.matches(start).count() > 1
    {
        return Err("프로젝트 인덱스 관리 블록이 손상되었습니다.".into());
    }
    if before.contains(link)
        && before
            .find(start)
            .zip(before.find(end))
            .is_none_or(|(a, b)| a <= b)
    {
        return Ok(before.into());
    }
    match (before.find(start), before.find(end)) {
        (Some(a), Some(b)) if b >= a => Ok(format!("{}- {link}\n{}", &before[..b], &before[b..])),
        (None, None) => Ok(format!(
            "{}\n\n{start}\n- {link}\n{end}\n",
            before.trim_end()
        )),
        _ => Err("프로젝트 인덱스 관리 블록이 손상되었습니다. 기존 내용을 확인하세요.".into()),
    }
}

pub fn preview(
    storage: &Storage,
    repo: &Path,
    name: &str,
    slug: &str,
    config: &Path,
    registry: &Path,
) -> Result<Plan> {
    let storage = storage::validate_storage(storage.clone())?;
    let repo = repo.canonicalize().map_err(|e| e.to_string())?;
    if !repo.is_dir()
        || repo == Path::new(&storage.root)
        || name.trim().is_empty()
        || name.len() > 160
        || name.contains(['\n', '\r', '\0'])
    {
        return Err("프로젝트 이름과 폴더를 확인하세요.".into());
    }
    if slug.is_empty()
        || slug.len() > 100
        || !slug.chars().all(|c| {
            c.is_ascii_alphanumeric() || ('가'..='힣').contains(&c) || c == '-' || c == '_'
        })
        || slug.starts_with(['-', '_'])
    {
        return Err("프로젝트 ID는 영문·숫자·한글·하이픈·밑줄만 사용할 수 있습니다.".into());
    }
    let wiki = storage::checked_path(
        Path::new(&storage.root),
        &format!("{}/{slug}", storage.projects_root),
    )?;
    if wiki.starts_with(&repo) || repo.starts_with(&wiki) {
        return Err("프로젝트 폴더와 위키 폴더는 서로 포함되지 않아야 합니다.".into());
    }
    let mut projects = list(registry)?;
    let existing = projects
        .iter()
        .find(|p| p.project_path == repo.to_string_lossy());
    let project = Project {
        id: existing
            .map(|p| p.id.clone())
            .unwrap_or_else(|| format!("project-{}", hash(&repo.to_string_lossy()))),
        name: name.trim().into(),
        slug: slug.into(),
        project_path: repo.to_string_lossy().into_owned(),
        wiki_root: wiki.to_string_lossy().into_owned(),
        storage_root: storage.root.clone(),
        central: existing.is_some_and(|p| p.central),
        source_status: existing.and_then(|p| p.source_status.clone()),
        source_path_hints: existing.map(|p| p.source_path_hints.clone()).unwrap_or_default(),
    };
    if projects
        .iter()
        .any(|p| p.wiki_root == project.wiki_root && p.project_path != project.project_path)
    {
        return Err("이 프로젝트 ID의 위키가 다른 프로젝트에 연결되어 있습니다.".into());
    }
    if let Some(existing) = projects
        .iter()
        .find(|p| p.project_path == project.project_path)
    {
        if existing.wiki_root != project.wiki_root {
            return Err("이미 연결된 프로젝트입니다. 기존 연결의 위키 위치를 사용하세요.".into());
        }
    }
    let root_note = wiki.join(format!("📒 {slug}.md"));
    if wiki.exists()
        && !fs::read_dir(&wiki)
            .map_err(|e| e.to_string())?
            .next()
            .is_none()
    {
        let owner = text(&root_note)?.unwrap_or_default();
        if !projects
            .iter()
            .any(|p| p.project_path == project.project_path && p.wiki_root == project.wiki_root)
            && !owner.contains(&format!("`{}`", project.project_path))
        {
            return Err(
                "기존 위키의 프로젝트 소유 관계를 확인할 수 없습니다. 다른 ID를 사용하세요.".into(),
            );
        }
    }
    let mut plan = Plan {
        id: format!(
            "{}-{}",
            project.id,
            time::OffsetDateTime::now_utc().unix_timestamp_nanos()
        ),
        project,
        changes: vec![],
        warnings: vec!["연결 후 Runbook의 미확인 항목을 검토해야 합니다.".into()],
        guards: vec![],
    };
    let config_parent = config
        .parent()
        .ok_or("설정 경로 오류")?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    plan.guards.push(guarded(
        &config_parent,
        &config.file_name().unwrap().to_string_lossy(),
    )?);
    let runbook_text = runbook(&mut plan, &repo)?;
    for item in templates()["templates"].as_array().unwrap() {
        let relative = render(item["relative"].as_str().unwrap(), &plan.project, &storage);
        if plan.project.central && relative.starts_with("90 Operations/Issues/00 Issue Rules/") {
            continue;
        }
        let guard = guarded(
            Path::new(&storage.root),
            &format!("{}/{slug}/{relative}", storage.projects_root),
        )?;
        let content = if relative.ends_with(" Runbook.md") {
            let parent = format!("[[📕 {slug} Operations]]");
            let key = if storage.atlas["enabled"].as_bool().unwrap_or(false) {
                storage.atlas["property"].as_str().unwrap_or("Atlas")
            } else {
                "parent"
            };
            format!("---\ntitle: 📗 {slug} Runbook\n{key}: {}\ntags: [project, runbook]\n---\n{runbook_text}",json!(parent))
        } else {
            relation(
                render(item["content"].as_str().unwrap(), &plan.project, &storage),
                &storage,
                relative == format!("📒 {slug}.md"),
            )
        };
        add_change(&mut plan, guard, content, "wiki", true);
    }
    if !plan.project.central {
        for item in templates()["pointers"].as_array().unwrap() {
            let tool = item["tool"].as_str().unwrap();
            let guard = guarded(&repo, &format!(".noteption/{}.md", tool.to_uppercase()))?;
            let block = render(item["content"].as_str().unwrap(), &plan.project, &storage);
            let after = managed_pointer(guard.before.as_deref().unwrap_or(""), &block, tool)?;
            add_change(&mut plan, guard, after, "project", false);
        }
        let guard = guarded(&repo, ".gitignore")?;
        let before = guard.before.as_deref().unwrap_or("");
        let after = if before.lines().any(|line| line == "/.noteption/") {
            before.into()
        } else {
            format!(
                "{}{}# Personal AI wiki pointers\n/.noteption/\n",
                before,
                if before.is_empty() || before.ends_with('\n') {
                    ""
                } else {
                    "\n"
                }
            )
        };
        add_change(&mut plan, guard, after, "project", false);
    }
    if storage.index_enabled {
        let index = guarded(Path::new(&storage.root), &storage.index_path)?;
        if index.path.starts_with(&wiki) {
            return Err("프로젝트 목록 인덱스는 프로젝트 위키 밖에 두세요.".into());
        }
        let link = format!("[[{}/{slug}/📒 {slug}|📒 {slug}]]", storage.projects_root);
        let before = index
            .before
            .clone()
            .unwrap_or_else(|| "# Projects\n".into());
        let after = project_index(&before, &link)?;
        add_change(&mut plan, index, after, "index", false);
    }
    if storage.index_enabled && storage.atlas["enabled"].as_bool().unwrap_or(false) {
        let relative = format!(
            "{}/{}.md",
            storage.atlas["connectorFolder"].as_str().unwrap(),
            storage.atlas["projectConnector"].as_str().unwrap()
        );
        let guard = guarded(Path::new(&storage.root), &relative)?;
        if relative == storage.index_path { /* already managed above */
        } else if let Some(before) = &guard.before {
            let link = format!("[[{}/{slug}/📒 {slug}|📒 {slug}]]", storage.projects_root);
            let after = if before.contains(&link) {
                before.clone()
            } else {
                format!("{}\n- {link}\n", before.trim_end())
            };
            add_change(&mut plan, guard, after, "index", false);
        } else {
            plan.warnings
                .push("상위 인덱스 파일이 없어 링크 추가를 생략합니다.".into());
            plan.guards.push(guard);
        }
    }
    projects.retain(|p| p.id != plan.project.id);
    projects.push(plan.project.clone());
    projects.sort_by(|a, b| a.id.cmp(&b.id));
    let guard = guarded(
        &config_parent,
        &registry.file_name().unwrap().to_string_lossy(),
    )?;
    let after = format!(
        "{}\n",
        serde_json::to_string_pretty(&projects).map_err(|e| e.to_string())?
    );
    add_change(&mut plan, guard, after, "registry", false);
    // Ensure preflight covers every destination before returning an actionable plan.
    for g in &plan.guards {
        matches_snapshot(g)?;
    }
    Ok(plan)
}

pub(crate) fn write_change(change: &Change) -> Result<()> {
    let file = Path::new(&change.path);
    let dir = file.parent().ok_or("파일 경로 오류")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let temporary = dir.join(format!(
        ".noteption-{}-{}.tmp",
        std::process::id(),
        hash(&change.path)
    ));
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(if change.area == "registry" {
            0o600
        } else {
            0o644
        });
    }
    let mut output = options.open(&temporary).map_err(|e| e.to_string())?;
    let result = (|| -> Result<()> {
        if change.before.is_some() {
            output
                .set_permissions(fs::metadata(file).map_err(|e| e.to_string())?.permissions())
                .map_err(|e| e.to_string())?;
        }
        output
            .write_all(change.after.as_bytes())
            .and_then(|_| output.sync_all())
            .map_err(|e| e.to_string())?;
        if text(file)? != change.before {
            return Err("적용 중 파일이 변경되었습니다.".into());
        }
        if change.before.is_none() {
            fs::hard_link(&temporary, file).map_err(|e| e.to_string())?;
        } else {
            fs::rename(&temporary, file).map_err(|e| e.to_string())?;
        }
        Ok(())
    })();
    let _ = fs::remove_file(&temporary);
    result
}

pub fn apply(plan: &Plan) -> Report {
    let mut report = Report {
        success: false,
        message: String::new(),
        written: vec![],
        failed_path: None,
        project: plan.project.clone(),
        runbook_needs_review: true,
    };
    for guard in &plan.guards {
        if let Err(e) = matches_snapshot(guard) {
            report.message = e;
            report.failed_path = Some(guard.path.to_string_lossy().into_owned());
            return report;
        }
    }
    for change in &plan.changes {
        if change.action == "preserve" {
            continue;
        }
        let guard = plan
            .guards
            .iter()
            .find(|g| g.path == Path::new(&change.path))
            .unwrap();
        if let Err(e) = matches_snapshot(guard).and_then(|_| write_change(change)) {
            report.message=format!("일부 적용에 실패했습니다: {e}. 기록된 파일 목록을 확인하고 새 미리보기로 재시도하세요.");
            report.failed_path = Some(change.path.clone());
            return report;
        }
        report.written.push(change.path.clone());
    }
    report.success = true;
    report.message = "프로젝트 연결을 적용했습니다. Runbook의 미확인 항목을 검토하세요.".into();
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::{default_storage, read_config, save_config};
    use std::fs;
    use tempfile::TempDir;
    fn fixture() -> (TempDir, Storage, PathBuf, PathBuf) {
        let t = tempfile::tempdir().unwrap();
        let root = t.path().join("store");
        let repo = t.path().join("repo");
        fs::create_dir(&root).unwrap();
        fs::create_dir(&repo).unwrap();
        let storage = default_storage(&root.canonicalize().unwrap(), "directory");
        let config = t.path().join("config/config.json");
        let token = read_config(&config).unwrap().token;
        save_config(&config, storage.clone(), &token).unwrap();
        (t, storage, repo.canonicalize().unwrap(), config)
    }
    #[test]
    fn documents_remain_available_without_local_source() {
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&plan).success);
        let mut projects = list(&registry).unwrap();
        projects[0].project_path.clear();
        projects[0].source_path_hints = vec![repo.to_string_lossy().into_owned()];
        fs::write(&registry, serde_json::to_vec(&projects).unwrap()).unwrap();
        let status = statuses(&registry).unwrap();
        assert!(status[0].documents_available);
        assert_eq!(status[0].local_source_state, "unbound");
        assert!(!status[0].missing.contains(&"프로젝트 폴더".to_string()));
    }
    #[test]
    fn source_location_metadata_survives_registry_roundtrip() {
        let value = json!({"id":"remote", "name":"Remote", "slug":"remote", "projectPath":"", "wikiRoot":"/wiki", "storageRoot":"/store", "central":true, "sourceStatus":"unresolved-or-remote", "sourcePathHints":["/home/dev/project"]});
        let project: Project = serde_json::from_value(value.clone()).unwrap();
        assert_eq!(serde_json::to_value(project).unwrap(), value);
        let legacy: Project = serde_json::from_value(json!({"id":"legacy", "name":"Legacy", "slug":"legacy", "projectPath":"/repo", "wikiRoot":"/wiki", "storageRoot":"/store"})).unwrap();
        assert!(legacy.source_path_hints.is_empty());
        assert!(legacy.source_status.is_none());
    }
    #[test]
    fn optional_project_index_preserves_human_content() {
        let (_t, mut store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        store.index_enabled = false;
        save_config(&config, store.clone(), &read_config(&config).unwrap().token).unwrap();
        let first = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(!first.changes.iter().any(|c| c.area == "index"));
        assert!(apply(&first).success);
        assert!(!Path::new(&store.root).join("Indexes").exists());
        store.index_enabled = true;
        save_config(&config, store.clone(), &read_config(&config).unwrap().token).unwrap();
        let index = Path::new(&store.root).join("Indexes/📕 Projects.md");
        fs::create_dir_all(index.parent().unwrap()).unwrap();
        fs::write(&index, "# My index\nHuman text\n").unwrap();
        let next = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&next).success);
        let content = fs::read_to_string(&index).unwrap();
        assert!(content.contains("Human text"));
        assert!(content.contains("Projects/example/📒 example"));
        let again = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&again).success);
        assert_eq!(fs::read_to_string(&index).unwrap(), content);
    }
    #[test]
    fn reconnect_central_registration_preserves_id_and_does_not_create_local_rules() {
        let (_t, store, repo, config) = fixture();
        let registry = config.parent().unwrap().join("projects.json");
        let first = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&first).success);
        let mut value: Value =
            serde_json::from_str(&fs::read_to_string(&registry).unwrap()).unwrap();
        value[0]["central"] = json!(true);
        value[0]["id"] = json!("registered-stable-id");
        fs::write(&registry, serde_json::to_string(&value).unwrap()).unwrap();
        fs::remove_dir_all(repo.join(".noteption")).unwrap();
        fs::remove_dir_all(
            Path::new(&first.project.wiki_root).join("90 Operations/Issues/00 Issue Rules"),
        )
        .unwrap();
        let second = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert_eq!(second.project.id, "registered-stable-id");
        assert!(!second
            .changes
            .iter()
            .any(|c| c.area == "project" || c.path.contains("00 Issue Rules")));
        assert!(apply(&second).success);
        assert_eq!(list(&registry).unwrap().len(), 1);
        assert!(!repo.join(".noteption").exists());
    }
    #[test]
    fn central_registration_reads_wiki_without_repo_pointers_or_rule_notes() {
        let (_t, store, repo, config) = fixture();
        let registry = config.parent().unwrap().join("projects.json");
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&plan).success);
        let mut value: Value =
            serde_json::from_str(&fs::read_to_string(&registry).unwrap()).unwrap();
        value[0]["central"] = json!(true);
        value[0]["projectPath"] = json!("");
        fs::write(&registry, serde_json::to_string(&value).unwrap()).unwrap();
        fs::remove_dir_all(repo.join(".noteption")).unwrap();
        fs::remove_dir_all(
            Path::new(&plan.project.wiki_root).join("90 Operations/Issues/00 Issue Rules"),
        )
        .unwrap();
        assert!(statuses(&registry).unwrap()[0].missing.is_empty());
        assert_eq!(list(&registry).unwrap()[0].id, plan.project.id);
    }
    #[test]
    fn preview_is_read_only_apply_and_reconnect_preserve_human_notes() {
        let (_t, store, repo, config) = fixture();
        fs::write(repo.join("CODEX.md"), "Team instructions\n").unwrap();
        fs::write(
            repo.join("package.json"),
            r#"{"scripts":{"dev":"vite","build":"vite build","test":"node --test"}}"#,
        )
        .unwrap();
        let registry = config.with_file_name("projects.json");
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(!Path::new(&store.root).join("Projects").exists());
        assert!(!repo.join(".noteption").exists());
        let report = apply(&plan);
        assert!(report.success, "{}", report.message);
        assert_eq!(
            fs::read_to_string(repo.join("CODEX.md")).unwrap(),
            "Team instructions\n"
        );
        assert!(repo.join(".noteption/CODEX.md").exists());
        let runbook =
            Path::new(&plan.project.wiki_root).join("90 Operations/📗 example Runbook.md");
        assert!(fs::read_to_string(&runbook)
            .unwrap()
            .contains("npm run dev"));
        fs::write(&runbook, "Human runbook\n").unwrap();
        let second = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&second).success);
        assert_eq!(fs::read_to_string(&runbook).unwrap(), "Human runbook\n");
        assert_eq!(list(&registry).unwrap().len(), 1);
    }
    #[test]
    fn external_change_aborts_before_any_write() {
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        fs::write(repo.join(".gitignore"), "changed\n").unwrap();
        assert!(!apply(&plan).success);
        assert!(!Path::new(&store.root).join("Projects").exists());
        assert!(!registry.exists());
    }
    #[test]
    fn config_source_and_registry_changes_invalidate_preview() {
        for target in ["config", "source", "registry"] {
            let (_t, store, repo, config) = fixture();
            let registry = config.with_file_name("projects.json");
            fs::write(repo.join("package.json"), "{}").unwrap();
            let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
            match target {
                "config" => fs::write(&config, "{}").unwrap(),
                "source" => fs::write(repo.join("package.json"), "{\"scripts\":{}}").unwrap(),
                _ => fs::write(&registry, "[]").unwrap(),
            }
            assert!(!apply(&plan).success);
            assert!(!Path::new(&store.root).join("Projects").exists());
        }
    }
    #[test]
    fn collision_and_unsafe_slug_are_rejected() {
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        assert!(preview(&store, &repo, "Example", "../escape", &config, &registry).is_err());
        let first = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&first).success);
        let other = repo.with_file_name("other");
        fs::create_dir(&other).unwrap();
        assert!(preview(&store, &other, "Other", "example", &config, &registry).is_err());
    }
    #[test]
    fn large_lockfile_is_supported_and_changes_still_invalidate_preview() {
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        fs::write(repo.join("package.json"), r#"{"scripts":{"dev":"vite"}}"#).unwrap();
        fs::write(repo.join("pnpm-lock.yaml"), "x".repeat(1_100_000)).unwrap();
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(plan
            .changes
            .iter()
            .any(|c| c.path.ends_with(" Runbook.md") && c.after.contains("pnpm install")));
        fs::write(repo.join("pnpm-lock.yaml"), "y".repeat(1_100_000)).unwrap();
        assert!(!apply(&plan).success);
        assert!(!Path::new(&store.root).join("Projects").exists());
    }

    #[cfg(unix)]
    #[test]
    fn existing_private_permissions_and_registry_privacy_are_preserved() {
        use std::os::unix::fs::PermissionsExt;
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        fs::write(repo.join(".gitignore"), "node_modules/\n").unwrap();
        fs::set_permissions(repo.join(".gitignore"), fs::Permissions::from_mode(0o600)).unwrap();
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&plan).success);
        assert_eq!(
            fs::metadata(repo.join(".gitignore"))
                .unwrap()
                .permissions()
                .mode()
                & 0o777,
            0o600
        );
        assert_eq!(
            fs::metadata(registry).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }

    #[cfg(unix)]
    #[test]
    fn partial_failure_is_reported_and_fresh_preview_can_retry() {
        use std::os::unix::fs::PermissionsExt;
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        fs::create_dir(repo.join(".noteption")).unwrap();
        fs::set_permissions(repo.join(".noteption"), fs::Permissions::from_mode(0o555)).unwrap();
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        let result = apply(&plan);
        fs::set_permissions(repo.join(".noteption"), fs::Permissions::from_mode(0o755)).unwrap();
        assert!(!result.success);
        assert!(!result.written.is_empty());
        assert!(result.failed_path.is_some());
        assert!(!registry.exists());
        let retry = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&retry).success);
    }
    #[test]
    fn atlas_index_and_statuses_reflect_actual_files() {
        let (_t, mut store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        fs::create_dir(Path::new(&store.root).join("Indexes")).unwrap();
        let index = Path::new(&store.root).join("Indexes/Project Wiki.md");
        fs::write(&index, "# Project Wiki\n").unwrap();
        store.atlas = json!({"enabled":true,"property":"Category","projectConnector":"Project Wiki","connectorFolder":"Indexes"});
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&plan).success);
        let root = Path::new(&plan.project.wiki_root);
        assert!(fs::read_to_string(root.join("📒 example.md"))
            .unwrap()
            .contains("Category: \"[[Project Wiki]]\""));
        assert!(fs::read_to_string(index)
            .unwrap()
            .contains("Projects/example/📒 example"));
        let status = statuses(&registry).unwrap();
        assert!(status[0].missing.is_empty());
        assert!(status[0].runbook_needs_review);
        let reviewed = root.join("90 Operations/📗 example Runbook.md");
        let original = fs::read_to_string(&reviewed).unwrap();
        fs::write(
            &reviewed,
            "# Runbook\n\n미확인 항목은 검토를 끝냈습니다.\n\n- Runtime: Node.js\n",
        )
        .unwrap();
        assert!(!statuses(&registry).unwrap()[0].runbook_needs_review);
        fs::write(&reviewed, original).unwrap();
        assert_eq!(
            fs::read_to_string(root.join("90 Operations/📗 example Runbook.md"))
                .unwrap()
                .matches(RUNBOOK_REVIEW)
                .count(),
            1
        );
        fs::remove_file(root.join("90 Operations/📗 example Runbook.md")).unwrap();
        assert!(statuses(&registry).unwrap()[0]
            .missing
            .iter()
            .any(|s| s.contains("Runbook")));
        let brief =
            fs::read_to_string(root.join("90 Operations/📗 example Session Brief.md")).unwrap();
        assert!(brief.contains(".noteption/CODEX.md"));
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_and_existing_unmanaged_pointer_are_safe() {
        let (_t, store, repo, config) = fixture();
        let registry = config.with_file_name("projects.json");
        let outside = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), repo.join(".noteption")).unwrap();
        assert!(preview(&store, &repo, "Example", "example", &config, &registry).is_err());
        fs::remove_file(repo.join(".noteption")).unwrap();
        fs::create_dir(repo.join(".noteption")).unwrap();
        fs::write(repo.join(".noteption/CODEX.md"), "Personal rules\n").unwrap();
        let plan = preview(&store, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(apply(&plan).success);
        assert!(fs::read_to_string(repo.join(".noteption/CODEX.md"))
            .unwrap()
            .starts_with("Personal rules\n"));
    }
}
