use crate::{
    projects::{self, Change, Project},
    storage::{self, Storage},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    hash::{Hash, Hasher},
    path::{Path, PathBuf},
};
type Result<T> = std::result::Result<T, String>;
const MAX_BYTES: usize = 1_048_576;
const MAX_ENTRIES: usize = 5000;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocKey {
    pub kind: String,
    pub project_id: Option<String>,
    pub relative: String,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub key: DocKey,
    pub title: String,
    pub path: String,
    pub project_name: Option<String>,
    pub project_ids: Vec<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub documents: Vec<Entry>,
    pub projects: Vec<Project>,
    pub warnings: Vec<String>,
    pub context_token: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub key: DocKey,
    pub title: String,
    pub path: String,
    pub content: String,
    pub token: Option<String>,
    pub context_token: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Links {
    pub project_ids: Vec<String>,
    pub token: String,
    pub context_token: String,
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Relations {
    version: u8,
    links: BTreeMap<String, Vec<String>>,
}
struct Context {
    storage: Option<Storage>,
    projects: Vec<Project>,
    token: String,
}

fn digest(value: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    value.hash(&mut h);
    format!("{:016x}", h.finish())
}
fn read_text(path: &Path) -> Result<Option<String>> {
    match fs::metadata(path) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
        Ok(m) if !m.is_file() || m.len() > MAX_BYTES as u64 => {
            return Err(format!(
                "일반 파일이 아니거나 1 MiB를 초과합니다: {}",
                path.display()
            ))
        }
        _ => (),
    }
    fs::read_to_string(path)
        .map(Some)
        .map_err(|e| format!("UTF-8 문서를 읽을 수 없습니다: {}: {e}", path.display()))
}
fn context(config: &Path, registry: &Path) -> Result<Context> {
    let snapshot = storage::read_config(config)?;
    let raw = read_text(registry)?.unwrap_or_default();
    Ok(Context {
        storage: storage::saved_storage(&snapshot.value)?,
        projects: projects::list(registry)?,
        token: digest(&format!("{}:{raw}", snapshot.token)),
    })
}
fn relative(value: &str) -> Result<()> {
    if value.is_empty()
        || Path::new(value).is_absolute()
        || value.contains('\\')
        || value.split('/').any(|s| s.is_empty() || s.starts_with('.'))
        || !value.to_lowercase().ends_with(".md")
    {
        return Err("숨김 경로나 상위 경로가 없는 Markdown 상대 경로를 사용하세요.".into());
    }
    Ok(())
}
fn strict_root(root: &str) -> Result<PathBuf> {
    let p = PathBuf::from(root);
    if !p.is_absolute() || !p.is_dir() || p.canonicalize().map_err(|e| e.to_string())? != p {
        return Err("저장된 루트 폴더가 이동되었거나 심볼릭 링크로 바뀌었습니다.".into());
    }
    Ok(p)
}
fn no_symlinks(root: &Path, path: &Path) -> Result<()> {
    let relative = path.strip_prefix(root).map_err(|e| e.to_string())?;
    let mut current = root.to_path_buf();
    for part in relative.components() {
        current.push(part);
        match fs::symlink_metadata(&current) {
            Ok(m) if m.file_type().is_symlink() => {
                return Err("문서 경로의 심볼릭 링크는 따라가지 않습니다.".into())
            }
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => (),
        }
    }
    Ok(())
}
fn base(
    ctx: &Context,
    kind: &str,
    project_id: Option<&str>,
) -> Result<(PathBuf, PathBuf, Option<String>)> {
    match kind {
        "wiki" => {
            let project = ctx
                .projects
                .iter()
                .find(|p| Some(p.id.as_str()) == project_id)
                .ok_or("등록된 프로젝트를 선택하세요.")?;
            let boundary = strict_root(&project.storage_root)?;
            let wiki = PathBuf::from(&project.wiki_root);
            let rel = wiki
                .strip_prefix(&boundary)
                .map_err(|_| "위키가 등록된 저장소 밖에 있습니다.")?
                .to_string_lossy();
            let wiki = storage::checked_path(&boundary, &rel)?;
            no_symlinks(&boundary, &wiki)?;
            Ok((boundary, wiki, Some(project.name.clone())))
        }
        "cheatsheet" => {
            let storage = ctx
                .storage
                .as_ref()
                .ok_or("연결 설정에서 저장소를 먼저 저장하세요.")?;
            let (boundary, root) = if Path::new(&storage.cheatsheets_root).is_absolute() {
                let external = strict_root(&storage.cheatsheets_root)?;
                (external.clone(), external)
            } else {
                let boundary = strict_root(&storage.root)?;
                let root = storage::checked_path(&boundary, &storage.cheatsheets_root)?;
                (boundary, root)
            };
            no_symlinks(&boundary, &root)?;
            Ok((boundary, root, None))
        }
        _ => Err("지원하지 않는 문서 종류입니다.".into()),
    }
}
fn resolve(ctx: &Context, key: &DocKey) -> Result<(PathBuf, PathBuf)> {
    relative(&key.relative)?;
    if key.kind == "cheatsheet" && key.project_id.is_some() {
        return Err("공용 치트시트에는 프로젝트 경로를 지정하지 않습니다.".into());
    }
    let (boundary, root, _) = base(ctx, &key.kind, key.project_id.as_deref())?;
    let path = root.join(&key.relative);
    let rel = path
        .strip_prefix(&boundary)
        .map_err(|e| e.to_string())?
        .to_string_lossy();
    storage::checked_path(&boundary, &rel)?;
    no_symlinks(&boundary, &path)?;
    Ok((boundary, path))
}
fn title(content: &str, path: &Path) -> String {
    content
        .lines()
        .find_map(|s| s.strip_prefix("# ").map(str::trim))
        .filter(|s| !s.is_empty())
        .map(String::from)
        .unwrap_or_else(|| {
            path.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        })
}
fn relations(ctx: &Context) -> Result<(PathBuf, Option<String>, Relations)> {
    let storage = ctx.storage.as_ref().ok_or("저장소 설정이 필요합니다.")?;
    let root = strict_root(&storage.root)?;
    let path = storage::checked_path(&root, ".noteption/cheatsheet-links.json")?;
    no_symlinks(&root, &path)?;
    let raw = read_text(&path)?;
    let relations = match &raw {
        None => Relations {
            version: 1,
            links: BTreeMap::new(),
        },
        Some(s) => serde_json::from_str::<Relations>(s)
            .map_err(|e| format!("치트시트 연결 파일 오류: {e}"))?,
    };
    if relations.version != 1 {
        return Err("지원하지 않는 치트시트 연결 버전입니다.".into());
    }
    Ok((path, raw, relations))
}
fn relation_key(ctx: &Context, key: &DocKey) -> Result<String> {
    if key.kind != "cheatsheet" {
        return Err("프로젝트 연결은 공용 치트시트에서 관리합니다.".into());
    }
    let (boundary, path) = resolve(ctx, key)?;
    if ctx
        .storage
        .as_ref()
        .is_some_and(|s| Path::new(&s.cheatsheets_root).is_absolute())
    {
        return Ok(format!("external:{}", path.to_string_lossy()));
    }
    Ok(path
        .strip_prefix(boundary)
        .map_err(|e| e.to_string())?
        .components()
        .collect::<PathBuf>()
        .to_string_lossy()
        .into_owned())
}
fn snapshot_token(raw: &Option<String>) -> String {
    match raw {
        None => "absent".into(),
        Some(s) => digest(s),
    }
}

pub fn open_document(config: &Path, registry: &Path, key: &DocKey) -> Result<Document> {
    let ctx = context(config, registry)?;
    let (_, path) = resolve(&ctx, key)?;
    let content =
        read_text(&path)?.ok_or("문서가 이동되거나 삭제되었습니다. 목록을 새로고침하세요.")?;
    Ok(Document {
        key: key.clone(),
        title: title(&content, &path),
        path: path.to_string_lossy().into_owned(),
        token: Some(digest(&content)),
        content,
        context_token: ctx.token,
    })
}
pub fn create_document(
    config: &Path,
    registry: &Path,
    kind: &str,
    project_id: Option<&str>,
    name: &str,
) -> Result<Document> {
    create_document_in_language(config, registry, kind, project_id, name, "ko")
}
pub fn create_document_in_language(config: &Path, registry: &Path, kind: &str, project_id: Option<&str>, name: &str, language: &str) -> Result<Document> {
    let name = name.trim();
    if name.is_empty()
        || name.chars().count() > 100
        || name.contains(['\n', '\r', '\0', '/', '\\', '[', ']', '|', '`'])
        || name.starts_with('.')
    {
        return Err("문서 제목은 100자 이내이며 경로·줄바꿈 문자를 사용할 수 없습니다.".into());
    }
    let key = DocKey {
        kind: kind.into(),
        project_id: if kind == "wiki" {
            project_id.map(String::from)
        } else {
            None
        },
        relative: format!("📘 {name}.md"),
    };
    let ctx = context(config, registry)?;
    let (_, path) = resolve(&ctx, &key)?;
    if read_text(&path)?.is_some() {
        return Err(
            "같은 이름의 문서가 있습니다. 기존 문서를 열거나 다른 제목을 사용하세요.".into(),
        );
    }
    let body = if language == "en" && kind == "cheatsheet" {
        "\n## Purpose\n\n\n## Formula and procedure\n\n\n## Conditions and cautions\n\n\n## Sources\n\n"
    } else if language == "en" {
        "\n## Content\n\n\n## References\n\n"
    } else if kind == "cheatsheet" {
        "\n## 목적\n\n\n## 공식과 절차\n\n\n## 적용 조건과 주의점\n\n\n## 출처\n\n"
    } else {
        "\n## 내용\n\n\n## 참고\n\n"
    };
    let content = format!(
        "---\ntitle: {}\ntags: [{}]\n---\n# {name}\n{body}",
        serde_json::to_string(name).map_err(|e| e.to_string())?,
        kind
    );
    Ok(Document {
        key,
        title: name.into(),
        path: path.to_string_lossy().into_owned(),
        content,
        token: None,
        context_token: ctx.token,
    })
}
pub fn save_document(
    config: &Path,
    registry: &Path,
    key: &DocKey,
    content: &str,
    expected: Option<&str>,
    context_token: &str,
) -> Result<Document> {
    if content.len() > MAX_BYTES || content.contains('\0') {
        return Err("문서는 NUL 없는 UTF-8 텍스트, 최대 1 MiB여야 합니다.".into());
    }
    let ctx = context(config, registry)?;
    if ctx.token != context_token {
        return Err("저장소나 프로젝트 설정이 변경되었습니다. 문서를 다시 열어 확인하세요.".into());
    }
    let (_, path) = resolve(&ctx, key)?;
    let before = read_text(&path)?;
    if before.as_deref().map(digest).as_deref() != expected {
        return Err(
            "외부에서 문서가 변경되었습니다. 현재 편집 내용을 복사한 뒤 다시 열어 비교하세요."
                .into(),
        );
    }
    if context(config, registry)?.token != ctx.token {
        return Err("설정이 변경되어 저장을 중단했습니다.".into());
    }
    resolve(&ctx, key)?;
    projects::write_change(&Change {
        path: path.to_string_lossy().into_owned(),
        action: if before.is_none() { "create" } else { "update" }.into(),
        before,
        after: content.into(),
        area: "document".into(),
    })?;
    open_document(config, registry, key)
}

pub fn read_links(config: &Path, registry: &Path, key: &DocKey) -> Result<Links> {
    let ctx = context(config, registry)?;
    let (_, path) = resolve(&ctx, key)?;
    if read_text(&path)?.is_none() {
        return Err("문서를 먼저 저장하세요.".into());
    }
    let key = relation_key(&ctx, key)?;
    let (_, raw, relations) = relations(&ctx)?;
    Ok(Links {
        project_ids: relations.links.get(&key).cloned().unwrap_or_default(),
        token: snapshot_token(&raw),
        context_token: ctx.token,
    })
}
pub fn save_links(
    config: &Path,
    registry: &Path,
    key: &DocKey,
    mut ids: Vec<String>,
    expected: &str,
    context_token: &str,
) -> Result<Links> {
    let ctx = context(config, registry)?;
    if ctx.token != context_token {
        return Err(
            "프로젝트 목록이나 저장소가 변경되었습니다. 연결 정보를 다시 불러오세요.".into(),
        );
    }
    let (_, note) = resolve(&ctx, key)?;
    if read_text(&note)?.is_none() {
        return Err("문서를 먼저 저장하세요.".into());
    }
    if ids
        .iter()
        .any(|id| !ctx.projects.iter().any(|p| p.id == *id))
    {
        return Err("등록되지 않은 프로젝트가 포함되어 있습니다.".into());
    }
    let link_key = relation_key(&ctx, key)?;
    let (path, before, mut relations) = relations(&ctx)?;
    if snapshot_token(&before) != expected {
        return Err("다른 곳에서 프로젝트 연결을 변경했습니다. 다시 불러온 뒤 저장하세요.".into());
    }
    ids.sort();
    ids.dedup();
    if ids.is_empty() {
        relations.links.remove(&link_key);
    } else {
        relations.links.insert(link_key, ids);
    }
    let after = format!(
        "{}\n",
        serde_json::to_string_pretty(&relations).map_err(|e| e.to_string())?
    );
    if after.len() > MAX_BYTES {
        return Err("연결 정보가 1 MiB 한도를 초과해 저장하지 않았습니다.".into());
    }
    if context(config, registry)?.token != ctx.token {
        return Err("설정이 변경되었습니다.".into());
    }
    resolve(&ctx, key)?;
    projects::write_change(&Change {
        path: path.to_string_lossy().into_owned(),
        action: "update".into(),
        before,
        after,
        area: "registry".into(),
    })?;
    read_links(config, registry, key)
}

struct Scanner<'a> {
    ctx: &'a Context,
    query: String,
    documents: Vec<Entry>,
    warnings: Vec<String>,
    visited: usize,
    relations: BTreeMap<String, Vec<String>>,
    filter: Option<&'a str>,
}
impl Scanner<'_> {
    fn walk(
        &mut self,
        boundary: &Path,
        base: &Path,
        dir: &Path,
        kind: &str,
        project_id: Option<&str>,
        project_name: &Option<String>,
        depth: usize,
    ) -> Result<()> {
        if depth > 32 {
            self.warnings
                .push(format!("하위 폴더 깊이 제한: {}", dir.display()));
            return Ok(());
        }
        let entries = match fs::read_dir(dir) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => {
                self.warnings
                    .push(format!("폴더 읽기 실패: {}: {e}", dir.display()));
                return Ok(());
            }
        };
        for entry in entries {
            self.visited += 1;
            if self.visited > MAX_ENTRIES {
                return Ok(());
            }
            let entry = match entry {
                Ok(e) => e,
                Err(e) => {
                    self.warnings.push(e.to_string());
                    continue;
                }
            };
            let path = entry.path();
            if entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            let kind_meta = match entry.file_type() {
                Ok(t) => t,
                Err(e) => {
                    self.warnings.push(e.to_string());
                    continue;
                }
            };
            if kind_meta.is_symlink() {
                self.warnings
                    .push(format!("심볼릭 링크 생략: {}", path.display()));
                continue;
            }
            if kind_meta.is_dir() {
                self.walk(
                    boundary,
                    base,
                    &path,
                    kind,
                    project_id,
                    project_name,
                    depth + 1,
                )?;
                continue;
            }
            if !path
                .extension()
                .is_some_and(|e| e.to_string_lossy().eq_ignore_ascii_case("md"))
            {
                continue;
            }
            let rel = path
                .strip_prefix(base)
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .into_owned();
            let key = DocKey {
                kind: kind.into(),
                project_id: project_id.map(String::from),
                relative: rel,
            };
            if let Err(e) = resolve(self.ctx, &key) {
                self.warnings.push(e);
                continue;
            }
            let content = match read_text(&path) {
                Ok(Some(s)) => s,
                Ok(None) => continue,
                Err(e) => {
                    self.warnings.push(e);
                    continue;
                }
            };
            let title = title(&content, &path);
            if !format!("{title} {} {content}", key.relative)
                .to_lowercase()
                .contains(&self.query)
            {
                continue;
            }
            let project_ids = if kind == "cheatsheet" {
                self.relations
                    .get(&relation_key(self.ctx, &key)?)
                    .cloned()
                    .unwrap_or_default()
            } else {
                vec![]
            };
            if kind == "cheatsheet"
                && self
                    .filter
                    .is_some_and(|id| !project_ids.iter().any(|p| p == id))
            {
                continue;
            }
            self.documents.push(Entry {
                key,
                title,
                path: path.to_string_lossy().into_owned(),
                project_name: project_name.clone(),
                project_ids,
            });
        }
        Ok(())
    }
}
pub fn list_documents(
    config: &Path,
    registry: &Path,
    kind: &str,
    project_id: Option<&str>,
    query: &str,
) -> Result<Catalog> {
    if query.len() > 1024 {
        return Err("검색어가 너무 깁니다.".into());
    }
    let ctx = context(config, registry)?;
    if !["wiki", "cheatsheet"].contains(&kind) {
        return Err("지원하지 않는 문서 종류입니다.".into());
    }
    let mut relation_warnings = vec![];
    let relation_map = if kind == "cheatsheet" {
        match relations(&ctx) {
            Ok((_, _, r)) => r.links,
            Err(e) => {
                relation_warnings.push(e);
                BTreeMap::new()
            }
        }
    } else {
        BTreeMap::new()
    };
    let mut scanner = Scanner {
        ctx: &ctx,
        query: query.to_lowercase(),
        documents: vec![],
        warnings: relation_warnings,
        visited: 0,
        relations: relation_map,
        filter: project_id,
    };
    if kind == "wiki" {
        for p in &ctx.projects {
            if project_id.is_some_and(|id| id != p.id) {
                continue;
            }
            match base(&ctx, kind, Some(&p.id)) {
                Ok((boundary, root, name)) => {
                    scanner.walk(&boundary, &root, &root, kind, Some(&p.id), &name, 0)?
                }
                Err(e) => scanner.warnings.push(format!("{}: {e}", p.name)),
            }
        }
    } else {
        let (boundary, root, name) = base(&ctx, kind, None)?;
        scanner.walk(&boundary, &root, &root, kind, None, &name, 0)?;
    }
    if scanner.visited > MAX_ENTRIES {
        scanner
            .warnings
            .push("탐색 항목이 5,000개를 넘어 일부만 표시했습니다.".into());
    }
    scanner.documents.sort_by(|a, b| a.title.cmp(&b.title));
    Ok(Catalog {
        documents: scanner.documents,
        projects: ctx.projects.clone(),
        warnings: scanner.warnings,
        context_token: ctx.token,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{projects, storage};
    use std::fs;
    use tempfile::TempDir;
    fn fixture() -> (TempDir, PathBuf, PathBuf, projects::Project) {
        let t = tempfile::tempdir().unwrap();
        let store = t.path().join("store");
        let repo = t.path().join("repo");
        fs::create_dir(&store).unwrap();
        fs::create_dir(&repo).unwrap();
        let config = t.path().join("config/config.json");
        let registry = config.with_file_name("projects.json");
        let storage = storage::default_storage(&store, "directory");
        storage::save_config(
            &config,
            storage.clone(),
            &storage::read_config(&config).unwrap().token,
        )
        .unwrap();
        let plan =
            projects::preview(&storage, &repo, "Example", "example", &config, &registry).unwrap();
        assert!(projects::apply(&plan).success);
        (t, config, registry, plan.project)
    }
    #[test]
    fn localized_new_drafts_preserve_titles_and_do_not_write_files() {
        let (_t, config, registry, project) = fixture();
        let english = create_document_in_language(&config, &registry, "wiki", Some(&project.id), "프로젝트", "en").unwrap();
        assert!(english.content.contains("# 프로젝트"));
        assert!(english.content.contains("## Content"));
        assert!(!english.content.contains("## 내용"));
        assert!(english.token.is_none());
        assert!(!Path::new(&english.path).exists());
        let korean = create_document_in_language(&config, &registry, "wiki", Some(&project.id), "프로젝트", "ko").unwrap();
        assert!(korean.content.contains("## 내용"));
        let sheet = create_document_in_language(&config, &registry, "cheatsheet", None, "Formula", "en").unwrap();
        assert!(sheet.content.contains("## Purpose"));
    }
    #[test]
    fn absolute_internal_folder_keeps_existing_cheatsheet_relationships() {
        let (_t, c, r, p) = fixture();
        let draft = create_document(&c, &r, "cheatsheet", None, "Shared formula").unwrap();
        let saved =
            save_document(&c, &r, &draft.key, "# Shared", None, &draft.context_token).unwrap();
        let links = read_links(&c, &r, &saved.key).unwrap();
        save_links(
            &c,
            &r,
            &saved.key,
            vec![p.id.clone()],
            &links.token,
            &links.context_token,
        )
        .unwrap();
        let mut config: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&c).unwrap()).unwrap();
        let inside = Path::new(config["storage"]["root"].as_str().unwrap()).join("Cheatsheets");
        config["storage"]["cheatsheetsSeparate"] = serde_json::json!(true);
        config["storage"]["cheatsheetsRoot"] = serde_json::json!(inside);
        fs::write(&c, serde_json::to_string(&config).unwrap()).unwrap();
        assert_eq!(
            read_links(&c, &r, &saved.key).unwrap().project_ids,
            vec![p.id]
        );
    }
    #[test]
    fn external_cheatsheet_folder_keeps_writes_and_relations_scoped() {
        let (_t, c, r, p) = fixture();
        let outside = tempfile::tempdir().unwrap();
        let mut config: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&c).unwrap()).unwrap();
        config["storage"]["cheatsheetsSeparate"] = serde_json::json!(true);
        config["storage"]["cheatsheetsRoot"] = serde_json::json!(outside.path());
        fs::write(&c, serde_json::to_string(&config).unwrap()).unwrap();
        let draft = create_document(&c, &r, "cheatsheet", None, "External formula").unwrap();
        let saved =
            save_document(&c, &r, &draft.key, "# Formula", None, &draft.context_token).unwrap();
        assert!(Path::new(&saved.path).starts_with(outside.path().canonicalize().unwrap()));
        let links = read_links(&c, &r, &saved.key).unwrap();
        save_links(
            &c,
            &r,
            &saved.key,
            vec![p.id.clone()],
            &links.token,
            &links.context_token,
        )
        .unwrap();
        assert_eq!(
            list_documents(&c, &r, "cheatsheet", Some(&p.id), "Formula")
                .unwrap()
                .documents
                .len(),
            1
        );
        let relation_file = Path::new(&p.storage_root).join(".noteption/cheatsheet-links.json");
        let relations: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(relation_file).unwrap()).unwrap();
        assert!(relations["links"]
            .get(format!("external:{}", saved.path))
            .is_some());
        let bad = DocKey {
            relative: "../escape.md".into(),
            ..saved.key
        };
        assert!(open_document(&c, &r, &bad).is_err());
    }
    #[test]
    fn wiki_search_edit_preserves_raw_frontmatter_and_conflicts() {
        let (_t, c, r, p) = fixture();
        let catalog = list_documents(&c, &r, "wiki", Some(&p.id), "Runbook").unwrap();
        assert!(!catalog.documents.is_empty());
        let key = DocKey {
            kind: "wiki".into(),
            project_id: Some(p.id),
            relative: "90 Operations/📗 example Runbook.md".into(),
        };
        let document = open_document(&c, &r, &key).unwrap();
        let content = format!("{}\n## Learned\nneedle-unique\n", document.content);
        let saved = save_document(
            &c,
            &r,
            &key,
            &content,
            document.token.as_deref(),
            &document.context_token,
        )
        .unwrap();
        assert!(saved.content.starts_with("---\n"));
        assert_eq!(
            list_documents(&c, &r, "wiki", None, "needle-unique")
                .unwrap()
                .documents
                .len(),
            1
        );
        fs::write(&saved.path, "external update\n").unwrap();
        assert!(save_document(
            &c,
            &r,
            &key,
            "clobber",
            saved.token.as_deref(),
            &saved.context_token
        )
        .is_err());
        assert_eq!(fs::read_to_string(saved.path).unwrap(), "external update\n");
    }
    #[test]
    fn create_is_a_draft_and_existing_path_is_never_overwritten() {
        let (_t, c, r, p) = fixture();
        let draft = create_document(&c, &r, "cheatsheet", None, "Loop formula").unwrap();
        assert!(draft.token.is_none());
        assert!(!Path::new(&draft.path).exists());
        let saved = save_document(
            &c,
            &r,
            &draft.key,
            "# Loop formula\n\nF = x / y",
            None,
            &draft.context_token,
        )
        .unwrap();
        assert!(open_document(&c, &r, &saved.key)
            .unwrap()
            .content
            .contains("F = x / y"));
        assert!(create_document(&c, &r, "cheatsheet", None, "Loop formula").is_err());
        assert!(
            save_document(&c, &r, &draft.key, "overwrite", None, &draft.context_token).is_err()
        );
        let wiki = create_document(&c, &r, "wiki", Some(&p.id), "Practice").unwrap();
        assert!(!Path::new(&wiki.path).exists());
        save_document(&c, &r, &wiki.key, &wiki.content, None, &wiki.context_token).unwrap();
        assert_eq!(
            list_documents(&c, &r, "wiki", Some(&p.id), "Practice")
                .unwrap()
                .documents
                .len(),
            1
        );
    }
    #[test]
    fn single_source_links_are_filtered_and_conflict_checked() {
        let (_t, c, r, p) = fixture();
        let other_repo = Path::new(&p.project_path).with_file_name("other");
        fs::create_dir(&other_repo).unwrap();
        let storage = storage::saved_storage(&storage::read_config(&c).unwrap().value)
            .unwrap()
            .unwrap();
        let other = projects::preview(&storage, &other_repo, "Other", "other", &c, &r).unwrap();
        assert!(projects::apply(&other).success);
        let draft = create_document(&c, &r, "cheatsheet", None, "Loop").unwrap();
        let saved = save_document(
            &c,
            &r,
            &draft.key,
            &draft.content,
            None,
            &draft.context_token,
        )
        .unwrap();
        let links = read_links(&c, &r, &saved.key).unwrap();
        let updated = save_links(
            &c,
            &r,
            &saved.key,
            vec![p.id.clone(), other.project.id.clone(), p.id.clone()],
            &links.token,
            &links.context_token,
        )
        .unwrap();
        assert_eq!(updated.project_ids.len(), 2);
        assert!(updated.project_ids.contains(&p.id));
        assert_eq!(
            list_documents(&c, &r, "cheatsheet", Some(&other.project.id), "")
                .unwrap()
                .documents
                .len(),
            1
        );
        assert_eq!(
            list_documents(&c, &r, "cheatsheet", Some(&p.id), "")
                .unwrap()
                .documents
                .len(),
            1
        );
        assert!(save_links(
            &c,
            &r,
            &saved.key,
            vec![],
            &links.token,
            &links.context_token
        )
        .is_err());
        assert!(save_links(
            &c,
            &r,
            &saved.key,
            vec!["unknown".into()],
            &updated.token,
            &updated.context_token
        )
        .is_err());
    }
    #[test]
    fn context_change_and_unsafe_keys_are_rejected() {
        let (_t, c, r, p) = fixture();
        for relative in [
            "../secret.md",
            "/tmp/secret.md",
            ".hidden.md",
            "package.json",
        ] {
            let key = DocKey {
                kind: "wiki".into(),
                project_id: Some(p.id.clone()),
                relative: relative.into(),
            };
            assert!(open_document(&c, &r, &key).is_err());
        }
        let draft = create_document(&c, &r, "cheatsheet", None, "Loop").unwrap();
        fs::write(&c, "{}").unwrap();
        assert!(save_document(
            &c,
            &r,
            &draft.key,
            &draft.content,
            None,
            &draft.context_token
        )
        .is_err());
        assert!(!Path::new(&draft.path).exists());
    }
    #[test]
    fn corrupt_relations_do_not_hide_documents_or_get_overwritten() {
        let (_t, c, r, _) = fixture();
        let draft = create_document(&c, &r, "cheatsheet", None, "Loop").unwrap();
        let note = save_document(
            &c,
            &r,
            &draft.key,
            &draft.content,
            None,
            &draft.context_token,
        )
        .unwrap();
        let root = storage::saved_storage(&storage::read_config(&c).unwrap().value)
            .unwrap()
            .unwrap()
            .root;
        let file = Path::new(&root).join(".noteption/cheatsheet-links.json");
        fs::create_dir(file.parent().unwrap()).unwrap();
        fs::write(&file, "invalid").unwrap();
        let catalog = list_documents(&c, &r, "cheatsheet", None, "").unwrap();
        assert_eq!(catalog.documents.len(), 1);
        assert!(!catalog.warnings.is_empty());
        assert!(read_links(&c, &r, &note.key).is_err());
        assert!(save_links(&c, &r, &note.key, vec![], "absent", &note.context_token).is_err());
        assert_eq!(fs::read_to_string(file).unwrap(), "invalid");
    }
    #[test]
    fn oversized_relation_update_never_replaces_readable_metadata() {
        let (_t, c, r, p) = fixture();
        let draft = create_document(&c, &r, "cheatsheet", None, "Loop").unwrap();
        let note = save_document(
            &c,
            &r,
            &draft.key,
            &draft.content,
            None,
            &draft.context_token,
        )
        .unwrap();
        let root = storage::saved_storage(&storage::read_config(&c).unwrap().value)
            .unwrap()
            .unwrap()
            .root;
        let file = Path::new(&root).join(".noteption/cheatsheet-links.json");
        fs::create_dir(file.parent().unwrap()).unwrap();
        let mut data = Relations {
            version: 1,
            links: BTreeMap::new(),
        };
        data.links.insert("x".repeat(MAX_BYTES - 60), vec![]);
        let original = serde_json::to_string(&data).unwrap();
        assert!(original.len() < MAX_BYTES);
        fs::write(&file, &original).unwrap();
        let links = read_links(&c, &r, &note.key).unwrap();
        assert!(save_links(
            &c,
            &r,
            &note.key,
            vec![p.id],
            &links.token,
            &links.context_token
        )
        .is_err());
        assert_eq!(fs::read_to_string(file).unwrap(), original);
    }

    #[test]
    fn oversized_and_non_utf8_notes_are_reported_not_silently_lost() {
        let (_t, c, r, p) = fixture();
        fs::write(
            Path::new(&p.wiki_root).join("large.md"),
            "x".repeat(MAX_BYTES + 1),
        )
        .unwrap();
        fs::write(Path::new(&p.wiki_root).join("binary.md"), [0xff, 0xfe]).unwrap();
        let catalog = list_documents(&c, &r, "wiki", Some(&p.id), "").unwrap();
        assert_eq!(catalog.documents.len(), 13);
        assert_eq!(catalog.warnings.len(), 2);
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_not_followed_and_private_note_permissions_survive() {
        use std::os::unix::fs::PermissionsExt;
        let (_t, c, r, p) = fixture();
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("secret.md"), "secret").unwrap();
        std::os::unix::fs::symlink(outside.path(), Path::new(&p.wiki_root).join("outside"))
            .unwrap();
        let key = DocKey {
            kind: "wiki".into(),
            project_id: Some(p.id.clone()),
            relative: "outside/secret.md".into(),
        };
        assert!(open_document(&c, &r, &key).is_err());
        assert!(list_documents(&c, &r, "wiki", None, "secret")
            .unwrap()
            .documents
            .is_empty());
        let key = DocKey {
            kind: "wiki".into(),
            project_id: Some(p.id),
            relative: "📒 example.md".into(),
        };
        let doc = open_document(&c, &r, &key).unwrap();
        fs::set_permissions(&doc.path, fs::Permissions::from_mode(0o600)).unwrap();
        let saved = save_document(
            &c,
            &r,
            &key,
            &format!("{}\nupdate", doc.content),
            doc.token.as_deref(),
            &doc.context_token,
        )
        .unwrap();
        assert_eq!(
            fs::metadata(saved.path).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
}
