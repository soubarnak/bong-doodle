//! Changes one setting in another app's configuration file: codex.rs, vibe.rs and
//! json_agents.rs each say what the change is, this says how a file that isn't
//! ours is written. The person's own file is copied beside it first, and it is
//! replaced in one step or not at all.
use std::ffi::OsString;
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Url;

/// Added to the file's own name for the copy made before each change.
const BACKUP_SUFFIX: &str = ".before-doodle";

static CONFIG_WRITE: Mutex<()> = Mutex::new(());

/// The address agents connect to, from the page the command was called on: a
/// page can't name another server or a local command.
pub fn mcp_url(mut page: Url, app: &str) -> Result<String, String> {
    if !matches!(page.scheme(), "http" | "https")
        || page.host_str().is_none()
        || !page.username().is_empty()
        || page.password().is_some()
    {
        return Err(format!("Open your Doodle server before connecting {app}."));
    }
    page.set_path("/mcp");
    page.set_query(None);
    page.set_fragment(None);
    Ok(page.to_string())
}

fn read(path: &Path, app: &str) -> Result<Option<String>, String> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(format!(
            "Could not read your {app} config. Check its file permissions and try again."
        )),
    }
}

fn backup_path(path: &Path) -> PathBuf {
    let mut name = path.file_name().map_or_else(OsString::new, OsString::from);
    name.push(BACKUP_SUFFIX);
    path.with_file_name(name)
}

/// Writes what `edit` makes of the file's text, which is empty for a file that
/// isn't there yet. Nothing is touched when the edit fails or changes nothing.
pub fn change(
    path: &Path,
    app: &str,
    edit: impl FnOnce(&str) -> Result<String, String>,
) -> Result<(), String> {
    let _lock = CONFIG_WRITE
        .lock()
        .map_err(|_| format!("{app} setup is busy. Try again."))?;
    // Follow an existing dotfile symlink instead of replacing the link itself.
    // Broken links fail closed so they cannot be replaced accidentally.
    let path = match fs::symlink_metadata(path) {
        Ok(_) => fs::canonicalize(path)
            .map_err(|_| format!("Could not resolve your {app} config file."))?,
        Err(error) if error.kind() == ErrorKind::NotFound => path.to_path_buf(),
        Err(_) => return Err(format!("Could not access your {app} config file.")),
    };
    let before = read(&path, app)?;
    let edited = edit(before.as_deref().unwrap_or(""))?;
    if before.as_deref() == Some(&edited) {
        return Ok(());
    }
    let directory = path
        .parent()
        .ok_or_else(|| format!("Could not locate your {app} config directory."))?;
    fs::create_dir_all(directory)
        .map_err(|_| format!("Could not create your {app} config directory."))?;
    let mut temporary = tempfile::NamedTempFile::new_in(directory).map_err(|_| {
        format!("Could not prepare your {app} config. Check its file permissions.")
    })?;
    if before.is_some() {
        let permissions = fs::metadata(&path)
            .map_err(|_| format!("Could not read your {app} config permissions."))?
            .permissions();
        temporary
            .as_file()
            .set_permissions(permissions)
            .map_err(|_| format!("Could not preserve your {app} config permissions."))?;
        // copy() keeps the permissions, so a copy is as private as the original
        fs::copy(&path, backup_path(&path)).map_err(|_| {
            format!("Could not make a copy of your {app} config, so it was not changed.")
        })?;
    }
    temporary
        .write_all(edited.as_bytes())
        .map_err(|_| format!("Could not write your {app} config."))?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|_| format!("Could not save your {app} config."))?;
    if read(&path, app)? != before {
        return Err(format!(
            "Your {app} config changed during setup. Please try again."
        ));
    }
    temporary.persist(&path).map_err(|_| {
        format!("Could not replace your {app} config. Check its file permissions and try again.")
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_a_copy_of_the_file_as_it_was() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("deep/settings.json");
        change(&path, "Test", |text| Ok(format!("{text}one"))).unwrap();
        assert!(!backup_path(&path).exists(), "there was nothing to copy");
        change(&path, "Test", |text| Ok(format!("{text}two"))).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "onetwo");
        assert_eq!(fs::read_to_string(backup_path(&path)).unwrap(), "one");
        assert_eq!(
            backup_path(&path).file_name().unwrap(),
            "settings.json.before-doodle"
        );
    }

    #[test]
    fn leaves_the_file_alone_when_the_edit_fails_or_changes_nothing() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join("settings.json");
        fs::write(&path, "mine").unwrap();
        assert!(change(&path, "Test", |_| Err("no".into())).is_err());
        change(&path, "Test", |text| Ok(text.into())).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "mine");
        assert!(!backup_path(&path).exists());
    }

    #[test]
    fn takes_the_address_from_the_open_page_only() {
        let url = |text: &str| mcp_url(Url::parse(text).unwrap(), "Test");
        assert_eq!(
            url("https://doodle.example.com/c/abc?x=1#y").unwrap(),
            "https://doodle.example.com/mcp"
        );
        assert_eq!(
            url("http://localhost:4301/auth").unwrap(),
            "http://localhost:4301/mcp"
        );
        for refused in [
            "file:///tmp/app",
            "https://user:pass@doodle.example.com",
            "doodle://connect/codex",
        ] {
            assert!(url(refused).is_err(), "{refused}");
        }
    }
}
