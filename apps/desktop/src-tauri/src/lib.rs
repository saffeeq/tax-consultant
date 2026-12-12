// Tax Consultant desktop app: the web app's screens inside a native window, plus a few things a
// browser cannot do well: save files with a Save dialog, print, and keep automatic backups in Documents.
// Salary and tax data never leave this computer; only sign-in and rule checks go to the server.

use std::fs;
use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const BACKUP_FOLDER: &str = "Tax Consultant Backups";
const BACKUPS_KEPT: usize = 30;

/// A login's own backup folder name: its email, with only safe characters.
fn account_folder(account: &str) -> Result<String, String> {
    let a = account.trim().to_lowercase();
    let ok = !a.is_empty()
        && a.len() <= 200
        && !a.starts_with('.')
        && !a.contains("..")
        && a.chars().all(|c| c.is_ascii_alphanumeric() || "@._+-".contains(c));
    if ok { Ok(a) } else { Err("Not a valid login for the backup folder.".into()) }
}

/// Documents/Tax Consultant Backups/<email>: each login on this computer keeps its own backups.
fn account_dir(app: &AppHandle, account: &str) -> Result<PathBuf, String> {
    let dir = backup_dir(app)?.join(account_folder(account)?);
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    Ok(dir)
}

fn backup_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|e| format!("Cannot find the Documents folder: {e}"))?;
    let dir = base.join(BACKUP_FOLDER);
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create {}: {e}", dir.display()))?;
    Ok(dir)
}

fn is_backup_name(name: &str) -> bool {
    name.starts_with("tax-consultant-auto-")
        && name.ends_with(".json")
        && !name.contains(['/', '\\'])
        && !name.contains("..")
}

/// Ask where to save, then write the file. Returns false if the user cancelled.
#[tauri::command]
async fn save_file(app: AppHandle, file_name: String, data: Vec<u8>) -> Result<bool, String> {
    let mut dialog = app.dialog().file().set_file_name(&file_name);
    if let Ok(docs) = app.path().document_dir() {
        dialog = dialog.set_directory(docs);
    }
    if let Some(ext) = file_name.rsplit('.').next().filter(|e| *e != file_name) {
        dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
    }
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, data).map_err(|e| format!("Could not save {}: {e}", path.display()))?;
    Ok(true)
}

/// Opens the system print dialog for the page (the print styles choose what is printed).
#[tauri::command]
fn print_page(window: WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

/// Writes today's automatic backup (one file per day, replaced during the day) and keeps the newest 30.
#[tauri::command]
fn write_backup(app: AppHandle, json: String, account: String) -> Result<String, String> {
    let dir = account_dir(&app, &account)?;
    let name = format!("tax-consultant-auto-{}.json", chrono::Local::now().format("%Y-%m-%d"));
    let tmp = dir.join(format!("{name}.tmp"));
    fs::write(&tmp, json).map_err(|e| format!("Could not write the backup: {e}"))?;
    fs::rename(&tmp, dir.join(&name)).map_err(|e| format!("Could not write the backup: {e}"))?;

    let mut names: Vec<String> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|n| is_backup_name(n))
        .collect();
    names.sort();
    let extra = names.len().saturating_sub(BACKUPS_KEPT);
    for old in names.iter().take(extra) {
        let _ = fs::remove_file(dir.join(old));
    }
    Ok(dir.display().to_string())
}

#[derive(Serialize)]
struct BackupInfo {
    name: String,
    size: u64,
    modified: String,
}

#[derive(Serialize)]
struct BackupList {
    folder: String,
    files: Vec<BackupInfo>,
}

/// Lists the automatic backups, newest first.
#[tauri::command]
fn list_backups(app: AppHandle, account: String) -> Result<BackupList, String> {
    let dir = account_dir(&app, &account)?;
    let mut files: Vec<BackupInfo> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| {
            let e = e.ok()?;
            let name = e.file_name().into_string().ok()?;
            if !is_backup_name(&name) {
                return None;
            }
            let meta = e.metadata().ok()?;
            let modified: chrono::DateTime<chrono::Utc> = meta.modified().ok()?.into();
            Some(BackupInfo { name, size: meta.len(), modified: modified.to_rfc3339() })
        })
        .collect();
    files.sort_by(|a, b| b.name.cmp(&a.name));
    Ok(BackupList { folder: dir.display().to_string(), files })
}

/// Reads one automatic backup by its file name (only files in the backup folder).
#[tauri::command]
fn read_backup(app: AppHandle, name: String, account: String) -> Result<String, String> {
    if !is_backup_name(&name) {
        return Err("Not a backup file.".into());
    }
    fs::read_to_string(account_dir(&app, &account)?.join(&name)).map_err(|e| format!("Could not read {name}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![save_file, print_page, write_backup, list_backups, read_backup])
        .run(tauri::generate_context!())
        .expect("error while running Tax Consultant");
}

#[cfg(test)]
mod tests {
    use super::{account_folder, is_backup_name};

    #[test]
    fn backup_folder_is_the_login_email() {
        assert_eq!(account_folder("Office.Kozhikode@Example.org").unwrap(), "office.kozhikode@example.org");
        assert!(account_folder("../x@example.org").is_err());
        assert!(account_folder("a/b@example.org").is_err());
        assert!(account_folder("a\\b").is_err());
        assert!(account_folder("").is_err());
        assert!(account_folder(".hidden").is_err());
    }

    #[test]
    fn only_backup_files_can_be_read() {
        assert!(is_backup_name("tax-consultant-auto-2026-12-11.json"));
        assert!(!is_backup_name("../secret.json"));
        assert!(!is_backup_name("tax-consultant-auto-../../x.json"));
        assert!(!is_backup_name("tax-consultant-auto-a/b.json"));
        assert!(!is_backup_name("notes.txt"));
    }
}
