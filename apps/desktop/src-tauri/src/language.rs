use std::{fs, io::ErrorKind, path::PathBuf};
use tauri::{ipc::CapabilityBuilder, App, Manager, State};

pub struct LanguageStore {
    path: PathBuf,
    key: String,
}

pub fn install(app: &App, origin: &str) -> Result<String, super::Error> {
    app.add_capability(
        CapabilityBuilder::new("desktop-language")
            .local(false)
            .webview("main")
            .remote(format!("{origin}/*"))
            .permission("allow-language-read")
            .permission("allow-language-write"),
    )?;
    let key = super::nonce()?;
    let script = format!(r#"(() => {{
        if (window !== window.top || location.origin !== "{origin}") return;
        if (!/^\/(?:$|pair\/?$|welcome\/?$|settings(?:\/|$)|threads\/|draft\/|projects\/|new\/?$)/.test(location.pathname)) return;
        Object.defineProperty(window, "__T3_TAURI_LANGUAGE__", {{ value: Object.freeze({{
            read: () => window.__TAURI_INTERNALS__.invoke("language_read", {{ key: "{key}" }}),
            write: language => window.__TAURI_INTERNALS__.invoke("language_write", {{ language, key: "{key}" }})
        }}) }});
    }})();"#);
    let config = app.path().config_dir()?.join("mixecode");
    fs::create_dir_all(&config)?;
    app.manage(LanguageStore {
        path: config.join("language"),
        key,
    });
    Ok(script)
}

fn valid(language: &str) -> bool {
    !language.is_empty()
        && language.len() <= 35
        && language.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

#[tauri::command]
pub fn language_read(
    store: State<'_, LanguageStore>,
    key: String,
) -> Result<Option<String>, &'static str> {
    if key != store.key {
        return Err("Language storage unavailable");
    }
    match fs::read_to_string(&store.path) {
        Ok(language) => Ok(valid(&language).then_some(language)),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Could not read language preference"),
    }
}

#[tauri::command]
pub fn language_write(
    store: State<'_, LanguageStore>,
    key: String,
    language: String,
) -> Result<(), &'static str> {
    if key != store.key || !valid(&language) {
        return Err("Invalid language preference");
    }
    let temporary = store.path.with_extension(&store.key);
    fs::write(&temporary, language).and_then(|_| fs::rename(&temporary, &store.path))
        .map_err(|_| "Could not save language preference")
}
