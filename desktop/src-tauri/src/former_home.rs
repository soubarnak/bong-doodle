//! The one-time move of what this app kept under its former bundle id, so the
//! update that renames the app keeps people signed in and on the server they
//! chose. Everything the shell stores sits in folders named after the bundle id
//! (the page's profile, the server choice, the agent settings), so the folders
//! are renamed; nothing in them is rewritten.
//!
//! Runs first in main(), before Tauri or the webview opens a profile. A folder
//! that already exists under the present id is left alone, and so is the former
//! one beside it: the new app has been used, and its data wins.
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub const IDENTIFIER: &str = "com.bongbetic.doodle.desktop";
const FORMER_IDENTIFIER: &str = "design.doop.desktop";
/// Left in a folder that was moved here. On macOS its Chromium profile's
/// cookies are encrypted with a key kept under the former name.
const MARKER: &str = "moved-from-former-app";

pub fn adopt() {
    for base in bases() {
        for suffix in ["", ".binarycookies"] {
            match adopt_in(&base, suffix) {
                Ok(_) => {}
                Err(error) => eprintln!(
                    "Moving the former app's data in {} failed: {error}",
                    base.display()
                ),
            }
        }
    }
}

fn bases() -> Vec<PathBuf> {
    let mut bases: Vec<PathBuf> = [
        dirs::data_dir(),
        dirs::data_local_dir(),
        dirs::config_dir(),
        dirs::cache_dir(),
    ]
    .into_iter()
    .flatten()
    .collect();
    #[cfg(target_os = "macos")]
    if let Some(home) = dirs::home_dir() {
        // where WKWebView keeps a bundle's storage and cookies
        bases.push(home.join("Library/WebKit"));
        bases.push(home.join("Library/HTTPStorages"));
    }
    bases.sort();
    bases.dedup();
    bases
}

/// True when the folder was moved. `rename` keeps it whole or not at all.
fn adopt_in(base: &Path, suffix: &str) -> std::io::Result<bool> {
    let former = base.join(format!("{FORMER_IDENTIFIER}{suffix}"));
    let present = base.join(format!("{IDENTIFIER}{suffix}"));
    if fs::symlink_metadata(&present).is_ok() {
        return Ok(false);
    }
    match fs::rename(&former, &present) {
        Ok(()) => {}
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    }
    if present.is_dir() {
        fs::write(present.join(MARKER), "")?;
    }
    Ok(true)
}

/// The names Chromium's cookie key is kept under in the macOS keychain: the
/// former ones for a profile that came from the former app.
#[cfg(any(test, all(chromium, target_os = "macos")))]
pub fn keychain_names(app_data: &Path) -> (&'static str, &'static str) {
    if app_data.join(MARKER).exists() {
        ("doop Safe Storage", "doop")
    } else {
        ("doodle Safe Storage", "doodle")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn moves_the_former_folder_once_and_keeps_its_cookie_key() {
        let base = tempfile::tempdir().unwrap();
        let former = base.path().join(FORMER_IDENTIFIER);
        let present = base.path().join(IDENTIFIER);
        fs::create_dir_all(former.join("cef")).unwrap();
        fs::write(former.join("cef/Cookies"), "signed in").unwrap();

        assert!(adopt_in(base.path(), "").unwrap());
        assert_eq!(fs::read_to_string(present.join("cef/Cookies")).unwrap(), "signed in");
        assert!(!former.exists());
        assert_eq!(keychain_names(&present).1, "doop");
        assert!(!adopt_in(base.path(), "").unwrap());
    }

    #[test]
    fn leaves_both_folders_when_the_new_app_has_been_used() {
        let base = tempfile::tempdir().unwrap();
        for id in [FORMER_IDENTIFIER, IDENTIFIER] {
            fs::create_dir_all(base.path().join(id)).unwrap();
            fs::write(base.path().join(id).join("server"), id).unwrap();
        }
        assert!(!adopt_in(base.path(), "").unwrap());
        let kept = |id: &str| fs::read_to_string(base.path().join(id).join("server")).unwrap();
        assert_eq!(kept(IDENTIFIER), IDENTIFIER);
        assert_eq!(kept(FORMER_IDENTIFIER), FORMER_IDENTIFIER);
        assert_eq!(keychain_names(&base.path().join(IDENTIFIER)).1, "doodle");
    }

    #[test]
    fn a_first_install_has_nothing_to_move() {
        let base = tempfile::tempdir().unwrap();
        assert!(!adopt_in(base.path(), "").unwrap());
        assert!(!base.path().join(IDENTIFIER).exists());
    }

    #[test]
    fn the_id_is_the_one_both_apps_are_built_with() {
        for config in [
            include_str!("../tauri.conf.json"),
            include_str!("../../src-tauri-chromium/tauri.conf.json"),
        ] {
            let config: serde_json::Value = serde_json::from_str(config).unwrap();
            assert_eq!(config["identifier"], IDENTIFIER);
            // a sign-in or connect link made before the rename still opens the app
            assert_eq!(
                config["plugins"]["deep-link"]["desktop"]["schemes"],
                serde_json::json!(["doodle", "doop"])
            );
        }
    }
}
