use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs,
    hash::{Hash, Hasher},
    io::Write,
    path::{Component, Path, PathBuf},
};

type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Storage {
    pub version: u8,
    pub root: String,
    pub kind: String,
    pub projects_root: String,
    pub cheatsheets_root: String,
    pub atlas: Value,
    #[serde(default)]
    pub content_root: String,
    #[serde(default = "default_index_enabled")]
    pub index_enabled: bool,
    #[serde(default)]
    pub index_path: String,
    #[serde(default)]
    pub cheatsheets_separate: Option<bool>,
}

#[derive(Clone, Serialize)]
pub struct Candidate {
    pub path: String,
    pub name: String,
    pub available: bool,
    pub source: String,
}

pub struct Snapshot {
    pub value: Value,
    pub token: String,
}

fn default_index_enabled() -> bool {
    true
}

pub fn default_storage(root: &Path, kind: &str) -> Storage {
    Storage {
        version: 1,
        root: root.to_string_lossy().into_owned(),
        kind: kind.into(),
        projects_root: "Projects".into(),
        cheatsheets_root: "Cheatsheets".into(),
        atlas: json!({"enabled":false}),
        content_root: ".".into(),
        index_enabled: true,
        index_path: String::new(),
        cheatsheets_separate: None,
    }
}

pub fn checked_path(root: &Path, relative: &str) -> Result<PathBuf> {
    let p = Path::new(relative);
    if relative.trim().is_empty()
        || p.is_absolute()
        || relative.split(['/', '\\']).any(|part| part == "..")
        || p.components().any(|c| matches!(c, Component::ParentDir))
    {
        return Err(format!(
            "저장 위치는 상위 경로(..) 없는 상대 경로여야 합니다: {relative}"
        ));
    }
    let target = root.join(p);
    // Canonicalize the nearest existing ancestor, including broken symlink detection.
    let mut ancestor = target.as_path();
    loop {
        match fs::symlink_metadata(ancestor) {
            Ok(_) => break,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                ancestor = ancestor.parent().ok_or("유효하지 않은 저장 경로입니다.")?;
            }
            Err(e) => return Err(e.to_string()),
        }
    }
    let real = ancestor
        .canonicalize()
        .map_err(|e| format!("경로를 확인할 수 없습니다: {e}"))?;
    if !real.starts_with(root) || real == root && target == root {
        return Err("저장 경로가 루트 밖으로 나갑니다.".into());
    }
    if ancestor != target && !real.is_dir() {
        return Err("중간 경로가 폴더가 아닙니다.".into());
    }
    Ok(target)
}

pub fn validate_storage(mut storage: Storage) -> Result<Storage> {
    if storage.version != 1 {
        return Err("지원하지 않는 저장소 설정 버전입니다.".into());
    }
    if !["directory", "obsidian"].contains(&storage.kind.as_str()) {
        return Err("저장소 유형을 확인하세요.".into());
    }
    let root = Path::new(&storage.root)
        .canonicalize()
        .map_err(|e| format!("저장소를 열 수 없습니다: {e}"))?;
    if !root.is_dir() {
        return Err("저장소 위치는 폴더여야 합니다.".into());
    }
    if storage.content_root.is_empty() {
        storage.content_root = Path::new(&storage.projects_root)
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .unwrap_or(Path::new("."))
            .to_string_lossy()
            .into_owned();
    }
    if storage.content_root != "." {
        let folder = checked_path(&root, &storage.content_root)?;
        if folder.exists() && !folder.is_dir() {
            return Err("문서 기본 위치는 폴더여야 합니다.".into());
        }
    }
    let inside = |name: &str| {
        if storage.content_root == "." {
            name.to_string()
        } else {
            format!("{}/{name}", storage.content_root)
        }
    };
    let sibling = inside("Cheatsheets");
    let separate = storage
        .cheatsheets_separate
        .unwrap_or(storage.cheatsheets_root != sibling);
    storage.cheatsheets_separate = Some(separate);
    if !separate {
        storage.cheatsheets_root = sibling;
    }
    if Path::new(&storage.cheatsheets_root).is_absolute() {
        let folder = Path::new(&storage.cheatsheets_root)
            .canonicalize()
            .map_err(|e| format!("치트시트 폴더를 열 수 없습니다: {e}"))?;
        if !folder.is_dir() || folder == root {
            return Err("별도 치트시트 폴더를 선택하세요.".into());
        }
        storage.cheatsheets_root = folder
            .strip_prefix(&root)
            .unwrap_or(&folder)
            .to_string_lossy()
            .into_owned();
    }
    for (field, relative) in [("projects", &storage.projects_root), ("cheatsheets", &storage.cheatsheets_root)] {
        if field == "cheatsheets" && Path::new(relative).is_absolute() {
            continue;
        }
        let folder = checked_path(&root, relative)?;
        if folder == root || folder.exists() && !folder.is_dir() {
            return Err("문서 저장 위치는 루트 아래 폴더여야 합니다.".into());
        }
        if folder.exists() && folder.canonicalize().map_err(|e| e.to_string())? == root {
            return Err("문서 저장 위치는 루트 자체일 수 없습니다.".into());
        }
    }
    if storage.index_path.is_empty() {
        storage.index_path = inside("Indexes/📕 Projects.md");
    }
    let index = checked_path(&root, &storage.index_path)?;
    if !storage.index_path.to_lowercase().ends_with(".md") || index.exists() && !index.is_file() {
        return Err("프로젝트 인덱스는 Markdown 파일이어야 합니다.".into());
    }
    let enabled = storage
        .atlas
        .get("enabled")
        .and_then(Value::as_bool)
        .ok_or("Atlas enabled 값은 boolean이어야 합니다.")?;
    storage.atlas = if enabled {
        let property = storage
            .atlas
            .get("property")
            .and_then(Value::as_str)
            .unwrap_or("Atlas");
        let mut chars = property.chars();
        if !chars.next().is_some_and(|c| c.is_ascii_alphabetic())
            || !chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
            || ["title", "tags", "type", "created", "modified"].contains(&property)
        {
            return Err("Atlas 분류 속성 이름을 확인하세요.".into());
        }
        let connector = storage
            .atlas
            .get("projectConnector")
            .and_then(Value::as_str)
            .ok_or("상위 인덱스 문서명이 필요합니다.")?;
        if connector.trim().is_empty()
            || connector.contains(['\n', '\r', '/', '\\', '[', ']', '"', '|'])
        {
            return Err("상위 인덱스 문서명을 확인하세요.".into());
        }
        let folder = storage
            .atlas
            .get("connectorFolder")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .ok_or("인덱스 폴더가 필요합니다.")?;
        checked_path(&root, &format!("{folder}/{connector}.md"))?;
        json!({"enabled":true,"property":property,"projectConnector":connector,"connectorFolder":folder})
    } else {
        json!({"enabled":false})
    };
    storage.root = root.to_string_lossy().into_owned();
    Ok(storage)
}

pub fn validate_storage_for_save(storage: Storage) -> Result<Storage> {
    if storage.content_root.trim().is_empty() {
        return Err("문서 기본 폴더를 입력하세요".into());
    }
    validate_storage(storage)
}

#[derive(Debug, PartialEq, Serialize)]
pub struct LayoutInspection {
    pub content: &'static str,
    pub projects: &'static str,
    pub cheatsheets: &'static str,
    pub index: &'static str,
}

fn path_status(path: &Path, directory: bool) -> &'static str {
    match fs::metadata(path) {
        Ok(metadata) if (directory && metadata.is_dir()) || (!directory && metadata.is_file()) => "exists",
        Ok(_) => "unavailable",
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => "missing",
        Err(_) => "unavailable",
    }
}

// Callers authorize the validated root and any external cheatsheet folder first.
pub fn inspect_layout(storage: &Storage) -> LayoutInspection {
    let root = Path::new(&storage.root);
    LayoutInspection {
        content: path_status(&root.join(&storage.content_root), true),
        projects: path_status(&root.join(&storage.projects_root), true),
        cheatsheets: path_status(&root.join(&storage.cheatsheets_root), true),
        index: path_status(&root.join(&storage.index_path), false),
    }
}

pub fn read_config(file: &Path) -> Result<Snapshot> {
    let bytes = match fs::read(file) {
        Ok(data) => Some(data),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(format!("설정 파일을 읽을 수 없습니다: {e}")),
    };
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    bytes.hash(&mut hasher);
    let value = match &bytes {
        Some(data) => serde_json::from_slice(data).map_err(|e| format!("설정 JSON 오류: {e}"))?,
        None => json!({}),
    };
    if !value.is_object() {
        return Err("설정 파일은 JSON 객체여야 합니다.".into());
    }
    Ok(Snapshot {
        value,
        token: format!("{:016x}", hasher.finish()),
    })
}

pub fn saved_storage(config: &Value) -> Result<Option<Storage>> {
    if let Some(value) = config.get("storage") {
        let storage =
            serde_json::from_value(value.clone()).map_err(|e| format!("저장소 설정 오류: {e}"))?;
        return validate_storage(storage).map(Some);
    }
    let Some(vault) = config.get("vault").and_then(Value::as_str) else {
        return Ok(None);
    };
    legacy_storage(
        Path::new(vault),
        config
            .get("settingsFolder")
            .and_then(Value::as_str)
            .unwrap_or("noteption"),
    )
    .map(Some)
}

pub fn legacy_storage(root: &Path, settings_folder: &str) -> Result<Storage> {
    let root = root
        .canonicalize()
        .map_err(|e| format!("기존 저장소 경로를 확인하세요: {e}"))?;
    let file = checked_path(&root, &format!("{settings_folder}/noteption.json"))?;
    let layout = read_config(&file)?.value;
    let mut storage = default_storage(&root, "obsidian");
    storage.content_root.clear();
    storage.projects_root = layout
        .get("projectsRoot")
        .map(|v| v.as_str().ok_or("projectsRoot는 문자열이어야 합니다."))
        .transpose()?
        .unwrap_or("noteption/Projects")
        .into();
    storage.cheatsheets_root = layout
        .get("cheatsheetsRoot")
        .map(|v| v.as_str().ok_or("cheatsheetsRoot는 문자열이어야 합니다."))
        .transpose()?
        .unwrap_or("Cheatsheets")
        .into();
    storage.atlas = layout
        .get("atlas")
        .cloned()
        .unwrap_or(json!({"enabled":false}));
    validate_storage(storage)
}

pub fn save_config(file: &Path, storage: Storage, expected_token: &str) -> Result<String> {
    let storage = validate_storage_for_save(storage)?;
    let mut snapshot = read_config(file)?;
    if snapshot.token != expected_token {
        return Err("다른 프로세스에서 설정을 변경했습니다. 새로고침한 뒤 다시 저장하세요.".into());
    }
    snapshot.value["storage"] = serde_json::to_value(storage).map_err(|e| e.to_string())?;
    let directory = file.parent().ok_or("설정 경로를 확인하세요.")?;
    fs::create_dir_all(directory).map_err(|e| e.to_string())?;
    let temporary = directory.join(format!(".desktop-config-{}.tmp", std::process::id()));
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut output = options
        .open(&temporary)
        .map_err(|e| format!("임시 설정 파일 생성 실패: {e}"))?;
    let result: Result<()> = (|| {
        let data = serde_json::to_vec_pretty(&snapshot.value).map_err(|e| e.to_string())?;
        output
            .write_all(&data)
            .and_then(|_| output.write_all(b"\n"))
            .and_then(|_| output.sync_all())
            .map_err(|e| e.to_string())?;
        // shortcut: CLI writes do not share a lock; add cross-process locking if concurrent saves must be serialized.
        if read_config(file)?.token != expected_token {
            return Err("설정이 변경되었습니다. 새로고침 후 다시 시도하세요.".into());
        }
        fs::rename(&temporary, file).map_err(|e| e.to_string())?;
        Ok(())
    })();
    let _ = fs::remove_file(&temporary);
    result?;
    Ok(read_config(file)?.token)
}

pub fn candidate(root: &Path, source: &str) -> Candidate {
    let normalized = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    Candidate {
        path: normalized.to_string_lossy().into_owned(),
        name: root
            .file_name()
            .unwrap_or(root.as_os_str())
            .to_string_lossy()
            .into_owned(),
        available: normalized.is_dir(),
        source: source.into(),
    }
}

pub fn detect_vaults(registry: &Path) -> (Vec<Candidate>, Vec<String>) {
    let snapshot = match read_config(registry) {
        Ok(s) => s,
        Err(e) => {
            return (
                vec![],
                vec![format!(
                    "Obsidian 목록을 읽지 못했습니다. 폴더를 직접 선택할 수 있습니다. {e}"
                )],
            )
        }
    };
    let Some(vaults) = snapshot.value.get("vaults") else {
        return (vec![], vec![]);
    };
    let Some(vaults) = vaults.as_object() else {
        return (
            vec![],
            vec!["Obsidian 볼트 목록 형식을 확인할 수 없습니다. 폴더를 직접 선택하세요.".into()],
        );
    };
    let mut seen = HashSet::new();
    let mut candidates = vec![];
    let mut warnings = vec![];
    for value in vaults.values() {
        if let Some(raw) = value
            .get("path")
            .and_then(Value::as_str)
            .filter(|s| Path::new(s).is_absolute())
        {
            let item = candidate(Path::new(raw), "obsidian");
            if seen.insert(item.path.clone()) {
                candidates.push(item);
            }
        } else {
            warnings.push("등록된 볼트 중 경로를 확인할 수 없는 항목이 있습니다.".into());
        }
    }
    candidates.sort_by(|a, b| a.name.cmp(&b.name));
    (candidates, warnings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn shared_boundary_fixtures_reject_unsafe_save_requests() {
        let cases: Value = serde_json::from_str(include_str!(
            "../../../tests/fixtures/storage-boundary-cases.json"
        )).unwrap();
        let root = tempdir().unwrap();
        let external = tempdir().unwrap();
        for case in cases.as_array().unwrap() {
            let mut input = serde_json::to_value(default_storage(root.path(), "directory")).unwrap();
            for (key, value) in case["input"].as_object().unwrap() {
                input[key] = match value.as_str() {
                    Some(text) => json!(text.replace("$EXTERNAL", external.path().to_str().unwrap())
                        .replace("$ROOT", root.path().to_str().unwrap())),
                    None => value.clone(),
                };
            }
            let result = validate_storage_for_save(serde_json::from_value(input).unwrap());
            assert_eq!(result.is_ok(), case["valid"].as_bool().unwrap(), "{}", case["name"]);
        }
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
    }

    #[test]
    fn blank_legacy_content_loads_but_save_does_not_write() {
        let root = tempdir().unwrap();
        let mut draft = default_storage(root.path(), "directory");
        draft.content_root.clear();
        draft.projects_root = "Notes/Projects".into();
        assert_eq!(validate_storage(draft.clone()).unwrap().content_root, "Notes");
        let config = root.path().join("config.json");
        assert!(save_config(&config, draft, &read_config(&config).unwrap().token)
            .unwrap_err().contains("문서 기본 폴더"));
        assert!(!config.exists());
    }

    #[test]
    fn inspection_reports_actual_paths_without_creating_them() {
        let root = tempdir().unwrap();
        let draft = validate_storage_for_save(default_storage(root.path(), "directory")).unwrap();
        let status = inspect_layout(&draft);
        assert_eq!(status.content, "exists");
        assert_eq!(status.projects, "missing");
        assert_eq!(status.cheatsheets, "missing");
        assert_eq!(status.index, "missing");
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
        fs::create_dir(root.path().join("Projects")).unwrap();
        fs::create_dir_all(root.path().join("Indexes")).unwrap();
        fs::write(root.path().join(&draft.index_path), "# Projects").unwrap();
        assert_eq!(inspect_layout(&draft).projects, "exists");
        assert_eq!(inspect_layout(&draft).index, "exists");
        fs::write(root.path().join("Cheatsheets"), "wrong type").unwrap();
        assert_eq!(inspect_layout(&draft).cheatsheets, "unavailable");
    }

    #[test]
    fn shared_legacy_layout_fixtures_match_cli() {
        let cases: Value = serde_json::from_str(include_str!(
            "../../../tests/fixtures/legacy-layout-cases.json"
        ))
        .unwrap();
        let t = tempdir().unwrap();
        fs::create_dir(t.path().join("Settings")).unwrap();
        for case in cases.as_array().unwrap() {
            fs::write(
                t.path().join("Settings/noteption.json"),
                case["layout"].to_string(),
            )
            .unwrap();
            let storage =
                serde_json::to_value(legacy_storage(t.path(), "Settings").unwrap()).unwrap();
            for (key, expected) in case["expected"].as_object().unwrap() {
                assert_eq!(&storage[key], expected, "{}: {key}", case["name"]);
            }
        }
    }
    #[test]
    fn layout_options_and_external_cheatsheets_are_validated() {
        let t = tempdir().unwrap();
        let external = tempdir().unwrap();
        let mut value = serde_json::to_value(default_storage(t.path(), "directory")).unwrap();
        value["contentRoot"] = json!("Notes");
        value["projectsRoot"] = json!("Notes/Projects");
        value["cheatsheetsSeparate"] = json!(false);
        value["indexEnabled"] = json!(false);
        let result = validate_storage(serde_json::from_value(value.clone()).unwrap()).unwrap();
        assert_eq!(result.cheatsheets_root, "Notes/Cheatsheets");
        assert_eq!(
            serde_json::to_value(&result).unwrap()["indexEnabled"],
            false
        );
        value["cheatsheetsSeparate"] = json!(true);
        value["cheatsheetsRoot"] = json!(external.path());
        let result = validate_storage(serde_json::from_value(value.clone()).unwrap()).unwrap();
        assert_eq!(
            Path::new(&result.cheatsheets_root),
            external.path().canonicalize().unwrap()
        );
        value["contentRoot"] = json!("../escape");
        assert!(validate_storage(serde_json::from_value(value).unwrap()).is_err());
    }
    #[test]
    fn detection_handles_duplicates_missing_and_custom_config_folder() {
        let t = tempdir().unwrap();
        let vault = t.path().join("vault");
        fs::create_dir(&vault).unwrap();
        let registry = t.path().join("obsidian.json");
        fs::write(&registry, json!({"vaults": {"a":{"path":vault},"b":{"path":vault},"c":{"path":t.path().join("moved")}}}).to_string()).unwrap();
        let (candidates, warnings) = detect_vaults(&registry);
        assert_eq!(candidates.len(), 2);
        assert_eq!(candidates.iter().filter(|c| c.available).count(), 1);
        assert!(warnings.is_empty());
        fs::write(&registry, "invalid").unwrap();
        assert!(!detect_vaults(&registry).1.is_empty());
        assert!(detect_vaults(&t.path().join("absent")).0.is_empty());
    }

    #[test]
    fn validation_rejects_escape_reserved_keys_and_files() {
        let t = tempdir().unwrap();
        let mut draft = default_storage(t.path(), "directory");
        assert!(validate_storage(draft.clone()).is_ok());
        draft.projects_root = "../escape".into();
        assert!(validate_storage(draft.clone()).is_err());
        draft.projects_root = "Projects".into();
        draft.atlas = json!({"enabled":true,"property":"tags","projectConnector":"Wiki","connectorFolder":"Index"});
        assert!(validate_storage(draft.clone()).is_err());
        draft.atlas = json!({"enabled":false});
        fs::write(t.path().join("Projects"), "file").unwrap();
        assert!(validate_storage(draft).is_err());
    }

    #[test]
    fn legacy_import_and_conflict_safe_round_trip() {
        let t = tempdir().unwrap();
        let root = t.path().join("vault");
        fs::create_dir_all(root.join("Settings")).unwrap();
        fs::write(
            root.join("Settings/noteption.json"),
            json!({"projectsRoot":"Knowledge/Projects","atlas":{"enabled":false}}).to_string(),
        )
        .unwrap();
        let file = t.path().join("config/config.json");
        fs::create_dir(file.parent().unwrap()).unwrap();
        fs::write(
            &file,
            json!({"vault":root,"settingsFolder":"Settings","extra":42}).to_string(),
        )
        .unwrap();
        let snapshot = read_config(&file).unwrap();
        let storage = saved_storage(&snapshot.value).unwrap().unwrap();
        assert_eq!(storage.projects_root, "Knowledge/Projects");
        assert_eq!(storage.content_root, "Knowledge");
        assert_eq!(storage.cheatsheets_separate, Some(true));
        assert_eq!(storage.index_path, "Knowledge/Indexes/📕 Projects.md");
        let token = save_config(&file, storage.clone(), &snapshot.token).unwrap();
        let read = read_config(&file).unwrap();
        assert_eq!(read.token, token);
        assert_eq!(read.value["extra"], 42);
        assert_eq!(saved_storage(&read.value).unwrap().unwrap(), storage);
        fs::write(&file, "{\"external\":true}").unwrap();
        assert!(save_config(&file, storage, &token).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "{\"external\":true}");
    }

    #[test]
    fn shared_cli_fixtures_match() {
        let cases: Value =
            serde_json::from_str(include_str!("../../../tests/fixtures/storage-cases.json"))
                .unwrap();
        let t = tempdir().unwrap();
        for case in cases.as_array().unwrap() {
            let mut input = case["input"].clone();
            input["root"] = json!(t.path());
            let result = validate_storage(serde_json::from_value(input).unwrap());
            assert_eq!(
                result.is_ok(),
                case["valid"].as_bool().unwrap(),
                "{}",
                case["name"]
            );
            if let Ok(storage) = result {
                assert_eq!(storage.atlas, case["atlas"]);
            }
        }
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_is_rejected() {
        let t = tempdir().unwrap();
        let outside = tempdir().unwrap();
        std::os::unix::fs::symlink(outside.path(), t.path().join("Projects")).unwrap();
        assert!(validate_storage(default_storage(t.path(), "directory")).is_err());
    }
}
