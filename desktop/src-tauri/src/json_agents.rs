//! One-click setup for the coding agents that keep their MCP servers in a JSON
//! file. Which agents, files and fields is shared with the web app and the
//! editor extension: shared/agentSetup.json. This only adds the server's
//! address; each agent signs in through the browser by itself.
use crate::config_file;
use serde::Deserialize;
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::path::Path;
use tauri::{Manager, WebviewWindow};

const NAME: &str = "doodle";
/// What older apps named the connection.
const FORMER_NAME: &str = "doop";

#[derive(Deserialize)]
struct Agent {
    name: String,
    file: String,
    installed: Vec<String>,
    section: Vec<String>,
    nested: Option<String>,
    address: String,
    #[serde(default)]
    fields: Map<String, Value>,
}

fn agents() -> BTreeMap<String, Agent> {
    serde_json::from_str(include_str!("../../../shared/agentSetup.json"))
        .expect("shared/agentSetup.json is a table of agents")
}

fn not_a_list(app: &str) -> String {
    format!("{app}'s settings file is not laid out as expected, so it was left as it is.")
}

fn edit(agent: &Agent, text: &str, url: &str) -> Result<String, String> {
    let app = &agent.name;
    // Some of these files allow comments, which rewriting would lose. The parser's
    // own message can quote the file, so it is not passed on.
    let mut config: Value = if text.trim().is_empty() {
        Value::Object(Map::new())
    } else {
        serde_json::from_str(text).map_err(|_| {
            format!("{app}'s settings file has comments or a mistake in it, so it was left as it is. Add the entry by hand.")
        })?
    };
    let mut path = agent.section.clone();
    if let Some(nested) = &agent.nested {
        let list = path.iter().try_fold(&config, |at, name| at.get(name));
        if list.and_then(|list| list.get(nested)).is_some_and(Value::is_object) {
            path.push(nested.clone());
        }
    }
    let mut servers = config.as_object_mut().ok_or_else(|| not_a_list(app))?;
    for name in path {
        servers = servers
            .entry(name)
            .or_insert_with(|| Value::Object(Map::new()))
            .as_object_mut()
            .ok_or_else(|| not_a_list(app))?;
    }
    let same_server = |entry: &Value| entry.get(&agent.address).and_then(Value::as_str) == Some(url);
    // An entry with this address already may hold a sign-in of its own.
    if servers.get(NAME).is_some_and(same_server) {
        if servers.get(FORMER_NAME).is_some_and(same_server) {
            servers.shift_remove(FORMER_NAME);
        } else {
            return Ok(text.into());
        }
    } else {
        if servers.get(FORMER_NAME).is_some_and(same_server) {
            servers.shift_remove(FORMER_NAME);
        }
        let mut entry = agent.fields.clone();
        entry.insert(agent.address.clone(), url.into());
        servers.insert(NAME.into(), Value::Object(entry));
    }
    serde_json::to_string_pretty(&config)
        .map(|text| text + "\n")
        .map_err(|_| not_a_list(app))
}

/// The agents this app can set up, for the page's `window.__DOODLE_AGENT_SETUP__`:
/// each id, and whether the agent appears to be on this computer.
pub fn offered(home: &Path) -> String {
    let found: BTreeMap<String, bool> = agents()
        .into_iter()
        .map(|(id, agent)| {
            let here = agent.installed.iter().any(|path| home.join(path).exists());
            (id, here)
        })
        .collect();
    serde_json::to_string(&found).unwrap_or_else(|_| "{}".into())
}

#[tauri::command]
pub async fn agent_add_mcp(window: WebviewWindow, agent: String) -> Result<(), String> {
    let agent = agents()
        .remove(&agent)
        .ok_or("Doodle can't set up this agent. Update the app or use the manual steps.")?;
    let page = window
        .url()
        .map_err(|_| "Could not read the current Doodle server.")?;
    let url = config_file::mcp_url(page, &agent.name)?;
    let home = window
        .path()
        .home_dir()
        .map_err(|_| "Could not find your home directory.")?;
    tauri::async_runtime::spawn_blocking(move || {
        config_file::change(&home.join(&agent.file), &agent.name, |text| {
            edit(&agent, text, &url)
        })
    })
    .await
    .map_err(|_| "The setup could not finish. Please try again.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const URL: &str = "https://doodle.bongbetic.com/mcp";

    fn after(id: &str, before: &str) -> Value {
        let text = edit(&agents()[id], before, URL).unwrap();
        assert_eq!(edit(&agents()[id], &text, URL).unwrap(), text, "a second run changes nothing");
        serde_json::from_str(&text).unwrap()
    }

    #[test]
    fn writes_each_agent_its_own_way() {
        assert_eq!(
            after("antigravity", ""),
            json!({ "mcpServers": { "doodle": { "serverUrl": URL } } })
        );
        assert_eq!(
            after("gemini", "{}"),
            json!({ "mcpServers": { "doodle": { "httpUrl": URL } } })
        );
        assert_eq!(
            after("opencode", ""),
            json!({ "mcp": { "doodle": { "type": "remote", "url": URL } } })
        );
        assert_eq!(
            after("opencode", r#"{ "mcp": { "servers": {} } }"#),
            json!({ "mcp": { "servers": { "doodle": { "type": "remote", "url": URL } } } })
        );
    }

    #[test]
    fn keeps_everything_else_and_its_order() {
        let before = r#"{ "theme": "dark", "mcpServers": { "zeta": { "command": "z" }, "alpha": { "command": "a" } }, "after": 1 }"#;
        let text = edit(&agents()["cursor"], before, URL).unwrap();
        let at = |part: &str| text.find(part).unwrap();
        assert!(at("theme") < at("zeta") && at("zeta") < at("alpha"));
        assert!(at("alpha") < at("doodle") && at("doodle") < at("after"));
    }

    #[test]
    fn replaces_the_former_entry_for_this_server_only() {
        let before = json!({ "mcpServers": { (FORMER_NAME): { "url": URL } } }).to_string();
        assert_eq!(after("kiro", &before), json!({ "mcpServers": { "doodle": { "url": URL } } }));
        let other = json!({ "mcpServers": { (FORMER_NAME): { "url": "https://other.example/mcp" } } });
        assert_eq!(after("kiro", &other.to_string())["mcpServers"][FORMER_NAME], other["mcpServers"][FORMER_NAME]);
    }

    #[test]
    fn leaves_a_working_entry_and_a_file_it_cannot_read() {
        let signed_in = json!({ "mcpServers": { "doodle": { "url": URL, "headers": { "Authorization": "x" } } } });
        assert_eq!(after("cursor", &signed_in.to_string()), signed_in);
        for before in ["// mine\n{}", "[]", r#"{ "mcpServers": [] }"#] {
            assert!(edit(&agents()["cursor"], before, URL).is_err(), "{before}");
        }
    }

    #[test]
    fn says_which_agents_are_here() {
        let home = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(home.path().join(".kiro")).unwrap();
        let found: Value = serde_json::from_str(&offered(home.path())).unwrap();
        assert_eq!(found["kiro"], json!(true));
        assert_eq!(found["cursor"], json!(false));
    }
}
