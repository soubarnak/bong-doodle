//! Register this Doodle instance in the configuration shared by Codex clients.
//! This only installs the MCP URL; Codex owns OAuth and its credentials.
use crate::config_file;
use std::path::{Path, PathBuf};
use tauri::{Manager, WebviewWindow};
use toml_edit::{value, DocumentMut, Item, Table};

/// What older apps named the connection.
const FORMER_NAME: &str = "doop";


fn config_path(home: &Path, override_home: Option<PathBuf>) -> Result<PathBuf, String> {
    let directory = match override_home {
        Some(path) if !path.as_os_str().is_empty() => {
            if !path.is_absolute() || !path.is_dir() {
                return Err("CODEX_HOME must point to an existing absolute directory.".into());
            }
            path
        }
        _ => home.join(".codex"),
    };
    Ok(directory.join("config.toml"))
}

fn edit_config(text: &str, url: &str) -> Result<String, String> {
    // Parse errors can quote lines containing credentials. Keep them local,
    // and return only an actionable message to the hosted page.
    let mut document = text.parse::<DocumentMut>().map_err(|_| {
        "Your Codex config is not valid TOML. Fix it in Codex settings, then try again.".to_string()
    })?;
    if document.get("mcp_servers").is_none() {
        let mut servers = Table::new();
        servers.set_implicit(true);
        document["mcp_servers"] = Item::Table(servers);
    }
    let inline = document["mcp_servers"].as_inline_table().is_some();
    let servers = document["mcp_servers"].as_table_like_mut().ok_or(
        "The mcp_servers setting in your Codex config must be a table. Fix it in Codex settings, then try again.",
    )?;
    // The entry an older app wrote for this same server takes the present name,
    // with its credentials and tool policies.
    if servers
        .get(FORMER_NAME)
        .and_then(Item::as_table_like)
        .is_some_and(|former| former.get("url").and_then(Item::as_str) == Some(url))
    {
        let former = servers.remove(FORMER_NAME);
        if let (Some(former), None) = (former, servers.get("doodle")) {
            servers.insert("doodle", former);
        }
    }
    if let Some(existing) = servers.get_mut("doodle") {
        let connection = existing.as_table_like_mut().ok_or(
            "The doodle entry in your Codex config is not a server. Rename or remove it in Codex settings, then try again.",
        )?;
        if connection.get("url").and_then(Item::as_str) != Some(url)
            || connection.contains_key("command")
            || connection.contains_key("args")
        {
            return Err("Codex already has a different doodle connection. Rename or remove it in Codex settings, then try again. Your settings were not changed.".into());
        }
        // Keep existing credentials, tool policies and custom timeouts.
        if connection.get("enabled").and_then(Item::as_bool) == Some(false) {
            connection.insert("enabled", value(true));
        }
    } else {
        // Inline mcp_servers tables need an inline value; ordinary tables can
        // have the readable [mcp_servers.doodle] child table.
        if inline {
            let mut entry = toml_edit::InlineTable::new();
            entry.insert("url", url.into());
            servers.insert("doodle", Item::Value(entry.into()));
        } else {
            let mut entry = Table::new();
            entry["url"] = value(url);
            servers.insert("doodle", Item::Table(entry));
        }
    }
    Ok(document.to_string())
}

fn install_at(path: &Path, url: &str) -> Result<(), String> {
    config_file::change(path, "Codex", |text| edit_config(text, url))
}

#[tauri::command]
pub async fn codex_add_mcp(window: WebviewWindow) -> Result<(), String> {
    let url = config_file::mcp_url(
        window
            .url()
            .map_err(|_| "Could not read the current Doodle server.")?,
        "Codex",
    )?;
    let home = window
        .path()
        .home_dir()
        .map_err(|_| "Could not find your home directory.")?;
    let path = config_path(&home, std::env::var_os("CODEX_HOME").map(PathBuf::from))?;
    tauri::async_runtime::spawn_blocking(move || install_at(&path, &url))
        .await
        .map_err(|_| "Codex setup could not finish. Please try again.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const URL: &str = "https://doodle.bongbetic.com/mcp";

    #[test]
    fn preserves_settings_comments_and_other_servers_and_is_idempotent() {
        let before = "# My settings\nmodel = 'example'\n\n[mcp_servers.paper]\ncommand = '/path/paper' # keep me\nargs = ['mcp']\n";
        let after = edit_config(before, URL).unwrap();
        assert!(after.starts_with(before));
        assert_eq!(
            after.parse::<DocumentMut>().unwrap()["mcp_servers"]["doodle"]["url"].as_str(),
            Some(URL)
        );
        assert_eq!(edit_config(&after, URL).unwrap(), after);
    }

    #[test]
    fn renames_the_former_entry_for_the_same_server() {
        let former = "[mcp_servers.doop]\nurl = 'https://doodle.bongbetic.com/mcp'\nbearer_token_env_var = 'TOKEN'\n\n[mcp_servers.paper]\ncommand = 'paper'\n";
        let after = edit_config(former, URL).unwrap();
        let parsed = after.parse::<DocumentMut>().unwrap();
        assert!(parsed["mcp_servers"].get("doop").is_none());
        assert_eq!(parsed["mcp_servers"]["doodle"]["bearer_token_env_var"].as_str(), Some("TOKEN"));
        assert_eq!(parsed["mcp_servers"]["paper"]["command"].as_str(), Some("paper"));

        // both present: the present one stays as it is
        let both = format!("{former}\n[mcp_servers.doodle]\nurl = '{URL}'\nstartup_timeout_sec = 9\n");
        let parsed = edit_config(&both, URL).unwrap().parse::<DocumentMut>().unwrap();
        assert!(parsed["mcp_servers"].get("doop").is_none());
        assert_eq!(parsed["mcp_servers"]["doodle"]["startup_timeout_sec"].as_integer(), Some(9));

        // another server's entry is somebody else's connection
        let other = "[mcp_servers.doop]\nurl = 'https://elsewhere.example/mcp'\n";
        assert!(edit_config(other, URL).unwrap().starts_with(other));
    }

    #[test]
    fn keeps_existing_credentials_and_enables_same_server() {
        let before = "[mcp_servers.doodle]\nurl = 'https://doodle.bongbetic.com/mcp'\nenabled = false\nbearer_token_env_var = 'DOODLE_TOKEN'\n";
        let after = edit_config(before, URL).unwrap();
        let parsed = after.parse::<DocumentMut>().unwrap();
        assert_eq!(
            parsed["mcp_servers"]["doodle"]["enabled"].as_bool(),
            Some(true)
        );
        assert_eq!(
            parsed["mcp_servers"]["doodle"]["bearer_token_env_var"].as_str(),
            Some("DOODLE_TOKEN")
        );
    }

    #[test]
    fn rejects_invalid_or_conflicting_config_without_exposing_contents() {
        for text in [
            "secret = invalid-secret",
            "mcp_servers = 3",
            "[mcp_servers]\ndoodle = 3",
            "[mcp_servers.doodle]\ncommand = 'something'",
            "[mcp_servers.doodle]\nurl = 'https://other.example/mcp'",
            "[mcp_servers.doodle]\nurl = 'https://doodle.bongbetic.com/mcp'\ncommand = 'something'",
        ] {
            let error = edit_config(text, URL).unwrap_err();
            assert!(!error.contains("invalid-secret"));
            assert!(!error.contains("something"));
        }
    }

    #[test]
    fn supports_inline_and_empty_tables() {
        for text in [
            "",
            "# comment only\n",
            "mcp_servers = {}\n",
            "mcp_servers = { paper = { command = 'paper' } }\n",
        ] {
            let after = edit_config(text, URL).unwrap();
            assert_eq!(
                after.parse::<DocumentMut>().unwrap()["mcp_servers"]["doodle"]["url"].as_str(),
                Some(URL)
            );
            assert_eq!(edit_config(&after, URL).unwrap(), after);
        }
    }

    #[test]
    fn honors_codex_home_and_rejects_invalid_overrides() {
        let home = tempfile::tempdir().unwrap();
        assert_eq!(
            config_path(home.path(), None).unwrap(),
            home.path().join(".codex/config.toml")
        );
        assert_eq!(
            config_path(home.path(), Some(home.path().to_path_buf())).unwrap(),
            home.path().join("config.toml")
        );
        assert!(config_path(home.path(), Some(PathBuf::from("relative"))).is_err());
        assert!(config_path(home.path(), Some(home.path().join("missing"))).is_err());
    }

    #[test]
    fn writes_atomically_and_leaves_conflicting_files_untouched() {
        let home = tempfile::tempdir().unwrap();
        let path = home.path().join(".codex/config.toml");
        install_at(&path, URL).unwrap();
        let installed = fs::read_to_string(&path).unwrap();
        install_at(&path, URL).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), installed);
        assert!(install_at(&path, "https://another.example/mcp").is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), installed);
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn preserves_symlinks_and_private_permissions() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let directory = tempfile::tempdir().unwrap();
        let target = directory.path().join("actual.toml");
        let link = directory.path().join("config.toml");
        fs::write(&target, "# My config\n").unwrap();
        fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
        symlink(&target, &link).unwrap();
        install_at(&link, URL).unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert!(fs::read_to_string(&target).unwrap().contains(URL));
        assert_eq!(
            fs::metadata(&target).unwrap().permissions().mode() & 0o777,
            0o600
        );
        let new_path = directory.path().join("new.toml");
        install_at(&new_path, URL).unwrap();
        assert_eq!(
            fs::metadata(&new_path).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
}
