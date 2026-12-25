//! Register this Doodle instance in the configuration shared by Mistral Vibe
//! clients (the Vibe CLI and Vibe Desktop both read ~/.vibe/config.toml).
//! This only installs the MCP URL; Vibe owns OAuth and its credentials.
use crate::config_file;
use std::path::{Path, PathBuf};
use tauri::{Manager, WebviewWindow};
use toml_edit::{value, Array, ArrayOfTables, DocumentMut, Item, Table, TableLike, Value};

/// What older apps named the connection.
const FORMER_NAME: &str = "doop";

const STATIC_AUTH_KEYS: [&str; 4] = ["headers", "api_key_env", "api_key_header", "api_key_format"];

fn config_path(home: &Path, override_home: Option<PathBuf>) -> Result<PathBuf, String> {
    let directory = match override_home {
        Some(path) if !path.as_os_str().is_empty() => {
            if !path.is_absolute() || !path.is_dir() {
                return Err("VIBE_HOME must point to an existing absolute directory.".into());
            }
            path
        }
        _ => home.join(".vibe"),
    };
    Ok(directory.join("config.toml"))
}

fn conflict() -> String {
    "Vibe already has a different doodle connection. Rename or remove it in Vibe's MCP settings, then try again. Your settings were not changed.".into()
}

fn oauth_auth() -> Item {
    let mut auth = Table::new();
    auth["type"] = value("oauth");
    auth["scopes"] = value(Array::new());
    value(auth.into_inline_table())
}

/// One Vibe server, explicitly configured for browser sign-in. Vibe treats
/// entries without auth as static and refuses `/mcp login` for them.
fn server_entry(url: &str) -> Table {
    let mut entry = Table::new();
    entry["name"] = value("doodle");
    entry["transport"] = value("http");
    entry["url"] = value(url);
    entry["auth"] = oauth_auth();
    entry
}

/// Keep an existing OAuth connection intact. A matching entry written by an
/// older Doodle lacked auth entirely; repair that only when it has no declared
/// credentials. Explicit static auth, disabled entries and other transports
/// remain the person's decision rather than being silently overwritten.
fn ensure_oauth(entry: &mut dyn TableLike, url: &str) -> Result<bool, String> {
    if entry.get("url").and_then(Item::as_str) != Some(url)
        || !matches!(
            entry.get("transport").and_then(Item::as_str),
            Some("http" | "streamable-http")
        )
        || entry.contains_key("command")
        || entry.contains_key("args")
        || entry
            .get("disabled")
            .is_some_and(|disabled| disabled.as_bool() != Some(false))
        || STATIC_AUTH_KEYS.iter().any(|key| entry.contains_key(key))
    {
        return Err(conflict());
    }
    if let Some(auth) = entry.get("auth") {
        let auth = auth.as_table_like().ok_or_else(conflict)?;
        if auth.get("type").and_then(Item::as_str) != Some("oauth")
            || !auth
                .get("scopes")
                .and_then(Item::as_array)
                .is_some_and(|scopes| scopes.iter().all(Value::is_str))
            || STATIC_AUTH_KEYS.iter().any(|key| auth.contains_key(key))
            || (auth.contains_key("client_id") && auth.contains_key("client_metadata_url"))
        {
            return Err(conflict());
        }
        return Ok(false);
    }
    entry.insert("auth", oauth_auth());
    Ok(true)
}

/// The entry an older app wrote for this same server takes the present name,
/// or goes when the present one is there already.
fn adopt_former(servers: &mut Item, url: &str) {
    let named = |entry: &dyn TableLike, name: &str| {
        entry.get("name").and_then(Item::as_str) == Some(name)
    };
    let former = |entry: &dyn TableLike| {
        named(entry, FORMER_NAME) && entry.get("url").and_then(Item::as_str) == Some(url)
    };
    match servers {
        Item::ArrayOfTables(list) => {
            if list.iter().any(|entry| named(entry, "doodle")) {
                list.retain(|entry| !former(entry));
            } else if let Some(entry) = list.iter_mut().find(|entry| former(*entry)) {
                entry["name"] = value("doodle");
            }
        }
        Item::Value(Value::Array(list)) => {
            let table = |entry: &Value, test: &dyn Fn(&dyn TableLike) -> bool| {
                entry.as_inline_table().is_some_and(|entry| test(entry))
            };
            if list.iter().any(|entry| table(entry, &|entry| named(entry, "doodle"))) {
                list.retain(|entry| !table(entry, &former));
            } else if let Some(entry) = list.iter_mut().find(|entry| table(entry, &former)) {
                if let Some(entry) = entry.as_inline_table_mut() {
                    entry.insert("name", "doodle".into());
                }
            }
        }
        _ => {}
    }
}

fn edit_config(text: &str, url: &str) -> Result<String, String> {
    // Parse errors can quote lines containing credentials. Keep them local,
    // and return only an actionable message to the hosted page.
    let mut document = text.parse::<DocumentMut>().map_err(|_| {
        "Your Vibe config is not valid TOML. Fix it in Vibe's settings, then try again.".to_string()
    })?;
    let invalid_list = || {
        "The mcp_servers setting in your Vibe config must be a list of servers ([[mcp_servers]] or an array of inline tables). Fix it in Vibe's settings, then try again.".to_string()
    };
    if let Some(servers) = document.get_mut("mcp_servers") {
        adopt_former(servers, url);
    }
    match document.get_mut("mcp_servers") {
        None => {
            let mut servers = ArrayOfTables::new();
            servers.push(server_entry(url));
            document["mcp_servers"] = Item::ArrayOfTables(servers);
        }
        Some(Item::ArrayOfTables(servers)) => {
            if servers
                .iter()
                .filter(|entry| entry.get("name").and_then(Item::as_str) == Some("doodle"))
                .count()
                > 1
            {
                return Err(conflict());
            }
            let existing = servers
                .iter()
                .position(|entry| entry.get("name").and_then(Item::as_str) == Some("doodle"));
            if let Some(index) = existing {
                let entry = servers.get_mut(index).unwrap();
                if !ensure_oauth(entry, url)? {
                    return Ok(document.to_string());
                }
            } else {
                servers.push(server_entry(url));
            }
        }
        Some(Item::Value(Value::Array(servers))) => {
            if servers.iter().any(|entry| !entry.is_inline_table()) {
                return Err(invalid_list());
            }
            if servers
                .iter()
                .filter(|entry| {
                    entry
                        .as_inline_table()
                        .and_then(|table| table.get("name"))
                        .and_then(Value::as_str)
                        == Some("doodle")
                })
                .count()
                > 1
            {
                return Err(conflict());
            }
            let existing = servers.iter().position(|entry| {
                entry
                    .as_inline_table()
                    .and_then(|table| table.get("name"))
                    .and_then(Value::as_str)
                    == Some("doodle")
            });
            if let Some(index) = existing {
                let entry = servers
                    .get_mut(index)
                    .unwrap()
                    .as_inline_table_mut()
                    .unwrap();
                if !ensure_oauth(entry, url)? {
                    return Ok(document.to_string());
                }
            } else {
                servers.push(server_entry(url).into_inline_table());
            }
        }
        // A map of named child tables is Codex's format, not a Vibe list.
        Some(_) => return Err(invalid_list()),
    }
    Ok(document.to_string())
}

fn install_at(path: &Path, url: &str) -> Result<(), String> {
    config_file::change(path, "Vibe", |text| edit_config(text, url))
}

#[tauri::command]
pub async fn vibe_add_mcp(window: WebviewWindow) -> Result<(), String> {
    let url = config_file::mcp_url(
        window
            .url()
            .map_err(|_| "Could not read the current Doodle server.")?,
        "Vibe",
    )?;
    let home = window
        .path()
        .home_dir()
        .map_err(|_| "Could not find your home directory.")?;
    let path = config_path(&home, std::env::var_os("VIBE_HOME").map(PathBuf::from))?;
    tauri::async_runtime::spawn_blocking(move || install_at(&path, &url))
        .await
        .map_err(|_| "Vibe setup could not finish. Please try again.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    const URL: &str = "https://doodle.bongbetic.com/mcp";

    #[test]
    fn appends_to_an_empty_or_commented_config_and_is_idempotent() {
        for before in ["", "# My settings\nmodel = 'mistral-large-4'\n"] {
            let after = edit_config(before, URL).unwrap();
            let parsed = after.parse::<DocumentMut>().unwrap();
            let servers = parsed["mcp_servers"].as_array_of_tables().unwrap();
            assert_eq!(servers.len(), 1);
            let entry = servers.iter().next().unwrap();
            assert_eq!(entry["name"].as_str(), Some("doodle"));
            assert_eq!(entry["transport"].as_str(), Some("http"));
            assert_eq!(entry["url"].as_str(), Some(URL));
            assert_eq!(entry["auth"]["type"].as_str(), Some("oauth"));
            assert!(entry["auth"]["scopes"].as_array().unwrap().is_empty());
            assert_eq!(edit_config(&after, URL).unwrap(), after);
        }
    }

    #[test]
    fn renames_the_former_entry_for_the_same_server() {
        let tables = |name: &str| {
            format!("[[mcp_servers]]\nname = '{name}'\ntransport = 'http'\nurl = '{URL}'\nauth = {{ type = 'oauth', scopes = ['a'] }}\n")
        };
        let inline = |name: &str| {
            format!("{{ name = '{name}', transport = 'http', url = '{URL}', auth = {{ type = 'oauth', scopes = ['a'] }} }}")
        };
        for before in [
            tables("doop"),
            tables("doop") + &tables("doodle"),
            format!("mcp_servers = [{}]\n", inline("doop")),
            format!("mcp_servers = [{}, {}]\n", inline("doop"), inline("doodle")),
        ] {
            let after = edit_config(&before, URL).unwrap();
            assert!(!after.contains("doop"), "{after}");
            assert_eq!(after.matches(URL).count(), 1, "{after}");
            assert!(after.contains("scopes = ['a']"), "{after}");
            assert_eq!(edit_config(&after, URL).unwrap(), after);
        }
    }

    #[test]
    fn preserves_other_servers_and_settings() {
        let before = "# My settings\nmodel = 'mistral-large-4'\n\n[[mcp_servers]]\nname = 'linear'\ntransport = 'http'\nurl = 'https://mcp.linear.app/mcp' # keep me\n";
        let after = edit_config(before, URL).unwrap();
        assert!(after.starts_with(before));
        let parsed = after.parse::<DocumentMut>().unwrap();
        let servers = parsed["mcp_servers"].as_array_of_tables().unwrap();
        assert_eq!(servers.len(), 2);
        let mut entries = servers.iter();
        assert_eq!(entries.next().unwrap()["name"].as_str(), Some("linear"));
        assert_eq!(entries.next().unwrap()["url"].as_str(), Some(URL));
    }

    #[test]
    fn preserves_an_existing_oauth_connection_and_repairs_only_missing_auth() {
        let installed =
            "[[mcp_servers]]\nname = 'doodle'\ntransport = 'http'\nurl = 'https://doodle.bongbetic.com/mcp'\n";
        let with_auth = format!("{installed}\n[mcp_servers.auth]\ntype = 'oauth'\nscopes = ['custom-scope']\nclient_id = 'custom-client'\nredirect_port = 49000\n");
        assert_eq!(edit_config(&with_auth, URL).unwrap(), with_auth);
        let repaired = edit_config(installed, URL).unwrap();
        let parsed = repaired.parse::<DocumentMut>().unwrap();
        let server = parsed["mcp_servers"]
            .as_array_of_tables()
            .unwrap()
            .iter()
            .next()
            .unwrap();
        assert_eq!(server["auth"]["type"].as_str(), Some("oauth"));
        assert!(server["auth"]["scopes"].as_array().unwrap().is_empty());
        assert_eq!(edit_config(&repaired, URL).unwrap(), repaired);
    }

    #[test]
    fn refuses_contradictory_existing_settings_without_exposing_contents() {
        let installed =
            "[[mcp_servers]]\nname = 'doodle'\ntransport = 'http'\nurl = 'https://doodle.bongbetic.com/mcp'\n";
        for text in [
            "[[mcp_servers]]\nname = 'doodle'\ntransport = 'http'\nurl = 'https://other.example/mcp'\n".to_string(),
            format!("{installed}command = 'secret-command'\n"),
            format!("{installed}args = ['secret-argument']\n"),
            installed.replace("transport = 'http'", "transport = 'stdio'"),
            format!("{installed}disabled = true\n"),
            format!("{installed}api_key_env = 'SECRET_KEY'\n"),
            format!("{installed}headers = {{Authorization = 'secret-key'}}\n"),
            format!("{installed}[mcp_servers.auth]\ntype = 'static'\napi_key_env = 'SECRET_KEY'\n"),
            format!("{installed}[mcp_servers.auth]\ntype = 'oauth'\nscopes = 'bad'\n"),
            format!("{installed}[mcp_servers.auth]\ntype = 'oauth'\nscopes = []\nheaders = {{Authorization = 'secret-key'}}\n"),
            format!("{installed}[mcp_servers.auth]\ntype = 'oauth'\nscopes = []\nclient_id = 'custom-client'\nclient_metadata_url = 'https://other.example/client.json'\n"),
            format!("{installed}{installed}"),
        ] {
            let error = edit_config(&text, URL).unwrap_err();
            assert!(!error.contains("secret") && !error.contains("SECRET_KEY"));
        }
    }

    #[test]
    fn accepts_empty_and_inline_server_arrays() {
        for before in [
            "mcp_servers = [] # removed the last server\n",
            "mcp_servers = [{name = 'paper', transport = 'http', url = 'https://paper.example/mcp'}] # keep me\n",
        ] {
            let after = edit_config(before, URL).unwrap();
            let parsed = after.parse::<DocumentMut>().unwrap();
            let servers = parsed["mcp_servers"].as_array().unwrap();
            let doodle = servers.iter().filter_map(Value::as_inline_table).find(|entry| entry.get("name").and_then(Value::as_str) == Some("doodle")).unwrap();
            assert_eq!(doodle.get("url").and_then(Value::as_str), Some(URL));
            let auth = doodle.get("auth").and_then(Value::as_inline_table).unwrap();
            assert_eq!(auth.get("type").and_then(Value::as_str), Some("oauth"));
            assert!(auth.get("scopes").and_then(Value::as_array).unwrap().is_empty());
            assert!(after.contains(before.split('#').nth(1).unwrap().trim()));
            if before.contains("paper") {
                assert_eq!(servers.len(), 2);
                assert_eq!(servers.get(0).unwrap().as_inline_table().unwrap().get("name").and_then(Value::as_str), Some("paper"));
            }
            assert_eq!(edit_config(&after, URL).unwrap(), after);
        }
        let before = "mcp_servers = [{name = 'doodle', transport = 'streamable-http', url = 'https://doodle.bongbetic.com/mcp'}]\n";
        let after = edit_config(before, URL).unwrap();
        assert!(after.contains("streamable-http"));
        assert_eq!(edit_config(&after, URL).unwrap(), after);
        let static_auth = before.replace(
            "url =",
            "auth = {type = 'static', api_key_env = 'SECRET_KEY'}, url =",
        );
        assert!(edit_config(&static_auth, URL).is_err());
    }

    #[test]
    fn refuses_named_maps_and_malformed_server_lists() {
        for before in [
            "[mcp_servers.paper]\nurl = 'https://paper.example/mcp'\n",
            "mcp_servers = {}",
            "mcp_servers = 3",
            "mcp_servers = ['not a server']",
        ] {
            assert!(edit_config(before, URL).is_err());
        }
    }

    #[test]
    fn rejects_invalid_config_without_exposing_contents() {
        let error = edit_config("secret = invalid-secret", URL).unwrap_err();
        assert!(!error.contains("invalid-secret"));
    }

    #[test]
    fn honors_vibe_home_and_rejects_invalid_overrides() {
        let home = tempfile::tempdir().unwrap();
        assert_eq!(
            config_path(home.path(), None).unwrap(),
            home.path().join(".vibe/config.toml")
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
        let path = home.path().join(".vibe/config.toml");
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
