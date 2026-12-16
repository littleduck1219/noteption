#[cfg(all(target_os = "macos", not(target_arch = "aarch64")))]
compile_error!("Desktop supports Apple Silicon macOS only.");
pub mod documents;
pub mod projects;
pub mod storage;

use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::Mutex,
};
use storage::{Candidate, Storage};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

type Result<T> = std::result::Result<T, String>;
#[derive(Default)]
struct Connections {
    allowed: Mutex<HashMap<String, String>>,
    save_lock: Mutex<()>,
    projects: Mutex<HashSet<String>>,
    pending: Mutex<Option<projects::Plan>>,
    editor_dirty: Mutex<bool>,
    language: Mutex<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Connection {
    candidates: Vec<Candidate>,
    warnings: Vec<String>,
    storage: Option<Storage>,
    config_token: String,
    error: Option<String>,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Saved {
    storage: Storage,
    config_token: String,
}

fn is_korean(state: &Connections) -> bool {
    state.language.lock().map(|language| language.as_str() == "ko").unwrap_or(false)
}
#[tauri::command]
fn set_ui_language(language: String, app: tauri::AppHandle, state: State<'_, Connections>) -> Result<()> {
    if language != "en" && language != "ko" { return Err("Unsupported language".into()); }
    *state.language.lock().map_err(|e| e.to_string())? = language.clone();
    if let Some(item) = app.menu().and_then(|menu| menu.get("guarded-quit")) {
        if let Some(item) = item.as_menuitem() {
            item.set_text(if language == "ko" { "noteption 종료" } else { "Quit noteption" }).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
fn home() -> Result<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or("홈 디렉터리를 찾을 수 없습니다.".into())
}
fn config_file() -> Result<PathBuf> {
    Ok(home()?.join(".noteption/config.json"))
}
fn authorize(state: &Connections, candidate: &Candidate) -> Result<()> {
    if candidate.available {
        state.allowed.lock().map_err(|e| e.to_string())?.insert(
            candidate.path.clone(),
            if candidate.source == "obsidian" {
                "obsidian"
            } else {
                "directory"
            }
            .into(),
        );
    }
    Ok(())
}

fn obsidian_registry() -> Result<PathBuf> {
    let home = home()?;
    #[cfg(target_os = "macos")]
    return Ok(home.join("Library/Application Support/obsidian/obsidian.json"));
    #[cfg(target_os = "linux")]
    {
        let config = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from).filter(|p| p.is_absolute())
            .unwrap_or_else(|| home.join(".config"));
        Ok(config.join("obsidian/obsidian.json"))
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    Err("Unsupported desktop platform".into())
}

#[tauri::command]
fn load_connection(state: State<'_, Connections>) -> Result<Connection> {
    let (mut candidates, mut warnings) =
        storage::detect_vaults(&obsidian_registry()?);
    let mut error = None;
    let mut saved = None;
    let mut token = String::new();
    match storage::read_config(&config_file()?) {
        Ok(snapshot) => {
            token = snapshot.token;
            match storage::saved_storage(&snapshot.value) { Ok(value) => saved = value, Err(e) => warnings.push(e) }
            if let Some(root) = snapshot.value.pointer("/storage/root").or_else(|| snapshot.value.get("vault")).and_then(serde_json::Value::as_str) {
                let item = storage::candidate(Path::new(root), "saved");
                if !candidates.iter().any(|c| c.path == item.path) { candidates.push(item); }
            }
        }
        Err(e) => error = Some(format!("{e} 기존 파일을 보호하기 위해 저장을 중단했습니다. 설정 파일을 수정한 후 새로고침하세요.")),
    }
    if let Some(storage) = &saved {
        if Path::new(&storage.cheatsheets_root).is_absolute() {
            authorize(
                &state,
                &storage::candidate(Path::new(&storage.cheatsheets_root), "saved-cheatsheet"),
            )?;
        }
    }
    for item in &candidates {
        authorize(&state, item)?;
    }
    Ok(Connection {
        candidates,
        warnings,
        storage: saved,
        config_token: token,
        error,
    })
}

#[tauri::command]
async fn choose_folder(
    app: tauri::AppHandle,
    state: State<'_, Connections>,
) -> Result<Option<Candidate>> {
    let korean = is_korean(&state);
    let selection = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(if korean {"지식을 저장할 폴더 선택"} else {"Choose a knowledge storage folder"})
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(selection) = selection else {
        return Ok(None);
    };
    let root = selection.into_path().map_err(|e| e.to_string())?;
    let source = if root.join(".obsidian").is_dir() {
        "obsidian"
    } else {
        "manual"
    };
    let item = storage::candidate(&root, source);
    authorize(&state, &item)?;
    Ok(Some(item))
}

#[tauri::command]
fn inspect_storage(root: String, state: State<'_, Connections>) -> Result<Storage> {
    let kind = state
        .allowed
        .lock()
        .map_err(|e| e.to_string())?
        .get(&root)
        .cloned()
        .ok_or("먼저 목록이나 폴더 선택으로 저장소를 선택하세요.")?;
    let snapshot = storage::read_config(&config_file()?)?;
    if let Ok(Some(saved)) = storage::saved_storage(&snapshot.value) {
        if saved.root == root {
            return Ok(saved);
        }
    }
    // Existing layout is imported only when present, not inferred from folder names.
    if Path::new(&root).join("noteption/noteption.json").exists() {
        return storage::legacy_storage(Path::new(&root), "noteption");
    }
    storage::validate_storage(storage::default_storage(Path::new(&root), &kind))
}

fn check_cheatsheet_root(storage: &Storage, allowed: &HashMap<String, String>) -> Result<()> {
    if Path::new(&storage.cheatsheets_root).is_absolute()
        && !allowed.contains_key(&storage.cheatsheets_root)
    {
        return Err("별도 치트시트 위치는 폴더 선택 창으로 지정하세요.".into());
    }
    Ok(())
}

#[tauri::command]
fn inspect_layout(storage: Storage, state: State<'_, Connections>) -> Result<storage::LayoutInspection> {
    let allowed = state.allowed.lock().map_err(|e| e.to_string())?;
    if !allowed.contains_key(&storage.root) {
        return Err("선택하지 않은 저장소입니다.".into());
    }
    let storage = storage::validate_storage_for_save(storage)?;
    // Recheck canonical root so an altered symlink cannot expand selection authorization.
    if !allowed.contains_key(&storage.root) {
        return Err("선택하지 않은 저장소입니다.".into());
    }
    check_cheatsheet_root(&storage, &allowed)?;
    Ok(storage::inspect_layout(&storage))
}

#[tauri::command]
fn save_connection(
    storage: Storage,
    config_token: String,
    state: State<'_, Connections>,
) -> Result<Saved> {
    let _guard = state.save_lock.lock().map_err(|e| e.to_string())?;
    if !state
        .allowed
        .lock()
        .map_err(|e| e.to_string())?
        .contains_key(&storage.root)
    {
        return Err("선택하지 않은 저장소입니다.".into());
    }
    let storage = storage::validate_storage_for_save(storage)?;
    {
        let allowed = state.allowed.lock().map_err(|e| e.to_string())?;
        check_cheatsheet_root(&storage, &allowed)?;
    }
    let token = storage::save_config(&config_file()?, storage.clone(), &config_token)?;
    Ok(Saved {
        storage,
        config_token: token,
    })
}

fn registry_file() -> Result<PathBuf> {
    Ok(home()?.join(".noteption/projects.json"))
}

#[tauri::command]
fn list_projects(state: State<'_, Connections>) -> Result<Vec<projects::ProjectStatus>> {
    let statuses = projects::statuses(&registry_file()?)?;
    let mut authorized = state.projects.lock().map_err(|e| e.to_string())?;
    for status in &statuses {
        let root = Path::new(&status.project.project_path);
        if root.is_dir() && root.canonicalize().ok().as_deref() == Some(root) {
            authorized.insert(status.project.project_path.clone());
        }
    }
    Ok(statuses)
}

#[tauri::command]
async fn choose_project(
    app: tauri::AppHandle,
    state: State<'_, Connections>,
) -> Result<Option<Candidate>> {
    let korean = is_korean(&state);
    let selection = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(if korean {"연결할 프로젝트 폴더 선택"} else {"Choose a project folder to connect"})
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(selection) = selection else {
        return Ok(None);
    };
    let item = storage::candidate(
        &selection.into_path().map_err(|e| e.to_string())?,
        "project",
    );
    if !item.available {
        return Err("프로젝트 폴더를 열 수 없습니다.".into());
    }
    if Path::new(&item.path) == home()?.canonicalize().map_err(|e| e.to_string())? {
        return Err("홈 폴더 전체를 프로젝트로 연결할 수 없습니다.".into());
    }
    state
        .projects
        .lock()
        .map_err(|e| e.to_string())?
        .insert(item.path.clone());
    Ok(Some(item))
}

#[tauri::command]
fn preview_project(
    root: String,
    name: String,
    slug: String,
    state: State<'_, Connections>,
) -> Result<projects::Plan> {
    if !state
        .projects
        .lock()
        .map_err(|e| e.to_string())?
        .contains(&root)
    {
        return Err("먼저 프로젝트 폴더를 선택하세요.".into());
    }
    let config = storage::read_config(&config_file()?)?;
    let storage =
        storage::saved_storage(&config.value)?.ok_or("연결 설정에서 저장소를 먼저 저장하세요.")?;
    let plan = projects::preview(
        &storage,
        Path::new(&root),
        &name,
        &slug,
        &config_file()?,
        &registry_file()?,
    )?;
    *state.pending.lock().map_err(|e| e.to_string())? = Some(plan.clone());
    Ok(plan)
}

#[tauri::command]
fn apply_project(plan_id: String, state: State<'_, Connections>) -> Result<projects::Report> {
    let _lock = state.save_lock.lock().map_err(|e| e.to_string())?;
    let mut pending = state.pending.lock().map_err(|e| e.to_string())?;
    if pending.as_ref().map(|p| &p.id) != Some(&plan_id) {
        return Err("미리보기가 만료되었습니다. 다시 생성하세요.".into());
    }
    let plan = pending.take().unwrap();
    Ok(projects::apply(&plan))
}

#[tauri::command]
async fn list_documents(
    kind: String,
    project_id: Option<String>,
    query: String,
) -> Result<documents::Catalog> {
    let config = config_file()?;
    let registry = registry_file()?;
    tauri::async_runtime::spawn_blocking(move || {
        documents::list_documents(&config, &registry, &kind, project_id.as_deref(), &query)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
fn open_document(key: documents::DocKey) -> Result<documents::Document> {
    documents::open_document(&config_file()?, &registry_file()?, &key)
}
#[tauri::command]
fn create_document(
    kind: String,
    project_id: Option<String>,
    title: String,
    state: State<'_, Connections>,
) -> Result<documents::Document> {
    documents::create_document_in_language(
        &config_file()?,
        &registry_file()?,
        &kind,
        project_id.as_deref(),
        &title,
        if is_korean(&state) { "ko" } else { "en" },
    )
}
#[tauri::command]
fn save_document(
    key: documents::DocKey,
    content: String,
    token: Option<String>,
    context_token: String,
    state: State<'_, Connections>,
) -> Result<documents::Document> {
    let _guard = state.save_lock.lock().map_err(|e| e.to_string())?;
    documents::save_document(
        &config_file()?,
        &registry_file()?,
        &key,
        &content,
        token.as_deref(),
        &context_token,
    )
}
#[tauri::command]
fn read_links(key: documents::DocKey) -> Result<documents::Links> {
    documents::read_links(&config_file()?, &registry_file()?, &key)
}
#[tauri::command]
fn save_links(
    key: documents::DocKey,
    project_ids: Vec<String>,
    token: String,
    context_token: String,
    state: State<'_, Connections>,
) -> Result<documents::Links> {
    let _guard = state.save_lock.lock().map_err(|e| e.to_string())?;
    documents::save_links(
        &config_file()?,
        &registry_file()?,
        &key,
        project_ids,
        &token,
        &context_token,
    )
}
#[tauri::command]
fn set_editor_dirty(dirty: bool, state: State<'_, Connections>) -> Result<()> {
    *state.editor_dirty.lock().map_err(|e| e.to_string())? = dirty;
    Ok(())
}
#[tauri::command]
fn discard_and_quit(app: tauri::AppHandle, state: State<'_, Connections>) -> Result<()> {
    *state.editor_dirty.lock().map_err(|e| e.to_string())? = false;
    app.exit(0);
    Ok(())
}
fn has_unsaved(app: &tauri::AppHandle) -> bool {
    app.state::<Connections>()
        .editor_dirty
        .lock()
        .map(|d| *d)
        .unwrap_or(true)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Connections::default())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
            // Native macOS Quit bypasses ExitRequested; route Cmd+Q through the edit guard.
            let menu = tauri::menu::Menu::default(app.handle())?;
            let items = menu.items()?;
            let app_menu = items
                .first()
                .and_then(|item| item.as_submenu())
                .ok_or("Missing application menu")?;
            let position = app_menu
                .items()?
                .len()
                .checked_sub(1)
                .ok_or("Missing Quit item")?;
            app_menu.remove_at(position)?;
            let quit = tauri::menu::MenuItem::with_id(
                app,
                "guarded-quit",
                "Quit noteption",
                true,
                Some("CmdOrCtrl+Q"),
            )?;
            app_menu.insert(&quit, position)?;
            app.set_menu(menu)?;
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            if event.id().as_ref() == "guarded-quit" {
                if has_unsaved(app) {
                    let _ = app.emit("request-editor-close", ());
                } else {
                    app.exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_ui_language,
            load_connection,
            choose_folder,
            inspect_storage,
            inspect_layout,
            save_connection,
            list_projects,
            choose_project,
            preview_project,
            apply_project,
            list_documents,
            open_document,
            create_document,
            save_document,
            read_links,
            save_links,
            set_editor_dirty,
            discard_and_quit
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if has_unsaved(window.app_handle()) {
                    api.prevent_close();
                    let _ = window.emit("request-editor-close", ());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("Could not start desktop app")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if has_unsaved(app) {
                    api.prevent_exit();
                    let _ = app.emit("request-editor-close", ());
                }
            }
        });
}

#[cfg(test)]
mod selection_tests {
    use super::*;
    #[test]
    fn obsidian_registry_matches_platform() {
        let path = obsidian_registry().unwrap();
        assert!(path.is_absolute());
        #[cfg(target_os = "macos")]
        assert!(path.ends_with("Library/Application Support/obsidian/obsidian.json"));
        #[cfg(target_os = "linux")]
        assert!(path.ends_with("obsidian/obsidian.json"));
    }
    #[test]
    fn external_cheatsheets_need_their_own_selected_folder() {
        let store = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let mut storage = storage::default_storage(store.path(), "directory");
        storage.cheatsheets_root = outside
            .path()
            .canonicalize()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        storage.cheatsheets_separate = Some(true);
        let mut allowed = HashMap::new();
        allowed.insert(storage.root.clone(), "directory".into());
        assert!(check_cheatsheet_root(&storage, &allowed).is_err());
        allowed.insert(storage.cheatsheets_root.clone(), "directory".into());
        assert!(check_cheatsheet_root(&storage, &allowed).is_ok());
    }
}
