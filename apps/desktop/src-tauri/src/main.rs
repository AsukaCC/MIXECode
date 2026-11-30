#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod account;
mod language;
mod process;

use hmac::{Hmac, Mac};
use process::Sidecar;
use rand::{rngs::OsRng, RngCore};
use sha2::Sha256;
use std::{
    env, fs,
    io::{self, Read, Write},
    net::TcpListener,
    path::Path,
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

type Error = Box<dyn std::error::Error>;
type Backend = Arc<Mutex<Option<Sidecar>>>;

fn nonce() -> Result<String, Error> {
    let mut bytes = [0; 32];
    OsRng
        .try_fill_bytes(&mut bytes)
        .map_err(|_| io::Error::other("OS random source unavailable"))?;
    Ok(hex::encode(bytes))
}

fn mac(secret: &str, message: &str) -> Hmac<Sha256> {
    let mut mac =
        Hmac::<Sha256>::new_from_slice(secret.as_bytes()).expect("HMAC accepts arbitrary keys");
    mac.update(message.as_bytes());
    mac
}

fn wait_ready(sidecar: &mut Sidecar, origin: &Url, secret: &str) -> Result<(), Error> {
    let http = reqwest::blocking::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(1))
        .build()?;
    let until = Instant::now() + Duration::from_secs(60);
    while Instant::now() < until {
        if let Some(status) = sidecar.status()? {
            return Err(format!("Local server exited during startup ({status})").into());
        }
        let challenge = nonce()?;
        let mut url = origin.join("/.well-known/t3/desktop-readiness")?;
        url.query_pairs_mut().append_pair("challenge", &challenge);
        if let Ok(response) = http.get(url).send() {
            if response.status() == reqwest::StatusCode::OK {
                let mut proof = Vec::new();
                response.take(65).read_to_end(&mut proof)?;
                if proof.len() == 64
                    && hex::decode(proof).is_ok_and(|tag| {
                        mac(secret, &format!("t3-desktop-readiness:{challenge}"))
                            .verify_slice(&tag)
                            .is_ok()
                    })
                {
                    return Ok(());
                }
                return Err("Local server readiness proof was rejected".into());
            }
        }
        thread::sleep(Duration::from_millis(120));
    }
    Err("Timed out waiting for the local server".into())
}

fn launch(payload: &Path, home: &Path) -> Result<(Sidecar, Url), Error> {
    fs::create_dir_all(home)?;
    let node = payload.join(if cfg!(windows) { "node.exe" } else { "node" });
    let dist = payload.join("apps/server/dist");
    if !dist.join("client/index.html").is_file() {
        return Err("Packaged web UI is missing".into());
    }
    let port = TcpListener::bind(("127.0.0.1", 0))?.local_addr()?.port();
    let origin = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
    let bootstrap = nonce()?;
    let readiness = nonce()?;
    let window = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() / (12 * 3600);
    let token = hex::encode(
        mac(&bootstrap, &format!("t3-desktop-bootstrap:{window}"))
            .finalize()
            .into_bytes(),
    );
    let mut cmd = Command::new(node);
    cmd.arg(dist.join("bin.mjs"))
        .args(["--bootstrap-fd", "0", "--base-dir"])
        .arg(home)
        .current_dir(home)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for (key, _) in env::vars_os() {
        let name = key.to_string_lossy().to_ascii_uppercase();
        if name.starts_with("T3CODE_")
            || name.starts_with("VITE_")
            || matches!(
                name.as_str(),
                "NODE_OPTIONS" | "NODE_PATH" | "NODE_CHANNEL_FD" | "NODE_ENV"
            )
        {
            cmd.env_remove(key);
        }
    }
    cmd.env("NODE_ENV", "production").env("T3CODE_HOME", home);
    let mut sidecar = Sidecar::spawn(&mut cmd)?;
    {
        let mut stdin = sidecar
            .child
            .stdin
            .take()
            .ok_or("Missing server bootstrap pipe")?;
        serde_json::to_writer(
            &mut stdin,
            &serde_json::json!({
                "mode": "desktop", "noBrowser": true, "port": port, "host": "127.0.0.1",
                "desktopBootstrapSecret": bootstrap, "desktopBootstrapToken": token,
                "desktopReadinessSecret": readiness, "tailscaleServeEnabled": false, "tailscaleServePort": 443
            }),
        )?;
        stdin.write_all(b"\n")?;
    }
    wait_ready(&mut sidecar, &origin, &readiness)?;
    // The /pair route requires explicit confirmation. The root consumes the host credential at startup.
    let mut pair = origin;
    pair.set_fragment(Some(&format!("token={token}")));
    Ok((sidecar, pair))
}

fn main() {
    let backend: Backend = Arc::default();
    let owned = backend.clone();
    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            language::language_read,
            language::language_write,
            account::account_read,
            account::account_write,
            account::account_redirect,
            account::account_open
        ])
        .setup(move |app| {
            let home = app.path().local_data_dir()?.join("mixecode").join("server");
            let (sidecar, pair) = launch(&app.path().resource_dir()?.join("payload"), &home)?;
            let origin = pair.origin();
            let account_bridge = account::install(app, &origin.ascii_serialization())?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(pair))
                .initialization_script(account_bridge)
                .initialization_script(language::install(app, &origin.ascii_serialization())?)
                .title("MIXE Code")
                .inner_size(1200., 800.)
                .on_navigation(move |url| url.origin() == origin)
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()
                .map_err(|_| io::Error::other("Could not open the local web UI"))?;
            *owned.lock().unwrap() = Some(sidecar);
            let backend = owned.clone();
            let handle = app.handle().clone();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_millis(250));
                {
                    let mut guard = backend.lock().unwrap();
                    let Some(child) = guard.as_mut() else { return };
                    if matches!(child.status(), Ok(None)) {
                        continue;
                    }
                }
                handle.exit(1);
                return;
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Could not initialize MIXE Code desktop");
    app.run(move |_, event| {
        if matches!(event, RunEvent::Exit) {
            drop(backend.lock().unwrap().take());
        }
    });
}
