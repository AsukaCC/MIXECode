use axum::{
    extract::OriginalUri,
    http::{header, HeaderMap, StatusCode},
    routing::get,
    Router,
};
use keyring::{Entry, Error as KeyringError};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{ipc::CapabilityBuilder, App, Manager, State, Url};
use tokio::{net::TcpListener, sync::oneshot, time::timeout};

const REDIRECT: &str = "http://127.0.0.1:34339/clerk/callback";
const TIMEOUT: Duration = Duration::from_secs(300);

pub struct Account {
    key: String,
    pending: Mutex<Option<Pending>>,
}

struct Pending {
    nonce: String,
    chinese: bool,
    expires: std::time::Instant,
}

pub fn install(app: &App, origin: &str) -> Result<String, super::Error> {
    let key = super::nonce()?;
    app.add_capability(
        CapabilityBuilder::new("desktop-account")
            .local(false)
            .webview("main")
            .remote(format!("{origin}/*"))
            .permission("allow-account-read")
            .permission("allow-account-write")
            .permission("allow-account-redirect")
            .permission("allow-account-open"),
    )?;
    let script = include_str!("account.js")
        .replace("__ORIGIN__", origin)
        .replace("__KEY__", &key);
    app.manage(Account {
        key,
        pending: Mutex::default(),
    });
    Ok(script)
}

impl Account {
    fn authorize(&self, key: &str) -> Result<(), &'static str> {
        if self.key == key {
            Ok(())
        } else {
            Err("Account bridge unavailable")
        }
    }
}

fn entry() -> Result<Entry, &'static str> {
    Entry::new("com.mixecode.desktop", "clerk-native-client")
        .map_err(|_| "Account storage unavailable")
}

#[tauri::command(async)]
pub fn account_read(
    account: State<'_, Account>,
    key: String,
) -> Result<Option<String>, &'static str> {
    account.authorize(&key)?;
    match entry()?.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(KeyringError::NoEntry) => Ok(None),
        Err(_) => Err("Could not read account storage"),
    }
}

#[tauri::command(async)]
pub fn account_write(
    account: State<'_, Account>,
    key: String,
    token: Option<String>,
) -> Result<(), &'static str> {
    account.authorize(&key)?;
    match token {
        Some(token) if !token.is_empty() && token.len() <= 16_384 => entry()?.set_password(&token),
        Some(_) => return Err("Invalid account token"),
        None => match entry()?.delete_credential() {
            Err(KeyringError::NoEntry) => Ok(()),
            result => result,
        },
    }
    .map_err(|_| "Could not update account storage")
}

#[tauri::command]
pub fn account_redirect(
    account: State<'_, Account>,
    key: String,
    locale: Option<String>,
) -> Result<String, &'static str> {
    account.authorize(&key)?;
    let chinese = locale.as_deref() == Some("zh");
    let nonce = super::nonce().map_err(|_| {
        if chinese { "无法开始登录。" } else { "Could not start sign-in" }
    })?;
    let redirect = format!("{REDIRECT}?attempt={nonce}");
    *account.pending.lock().unwrap() = Some(Pending {
        nonce,
        chinese,
        expires: std::time::Instant::now() + TIMEOUT,
    });
    Ok(redirect)
}

#[tauri::command]
pub async fn account_open(
    account: State<'_, Account>,
    key: String,
    url: String,
    locale: Option<String>,
) -> Result<String, &'static str> {
    account.authorize(&key)?;
    let localized = |chinese| move |en: &'static str, zh: &'static str| if chinese { zh } else { en };
    let text = localized(locale.as_deref() == Some("zh"));
    let url = Url::parse(&url).map_err(|_| text("Invalid sign-in URL", "登录地址无效。"))?;
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || !matches!(
            (url.host_str(), url.path()),
            (Some("github.com"), "/login/oauth/authorize")
                | (
                    Some("accounts.google.com"),
                    "/o/oauth2/v2/auth" | "/o/oauth2/auth"
                )
        )
    {
        return Err(text("Unsupported sign-in provider", "不支持此登录方式。"));
    }
    let pending = account.pending.lock().unwrap().take()
        .ok_or(text("Sign-in expired. Start again.", "登录已过期，请重新登录。"))?;
    let text = localized(pending.chinese);
    if pending.expires <= std::time::Instant::now() {
        return Err(text("Sign-in expired. Start again.", "登录已过期，请重新登录。"));
    }
    let listener = TcpListener::bind("127.0.0.1:34339")
        .await
        .map_err(|_| text("Sign-in callback port is busy", "登录回调端口已被占用。"))?;
    let (send, receive) = oneshot::channel();
    let send = Arc::new(Mutex::new(Some(send)));
    let route = get(move |OriginalUri(uri): OriginalUri, headers: HeaderMap| {
        let send = send.clone();
        let nonce = pending.nonce.clone();
        async move {
            let mut callback = Url::parse(REDIRECT).unwrap();
            callback.set_query(uri.query());
            let mut attempts = callback.query_pairs().filter(|(k, _)| k == "attempt");
            let valid = matches!(attempts.next(), Some((_, ref value)) if value == nonce.as_str())
                && attempts.next().is_none();
            if headers.get(header::HOST).and_then(|v| v.to_str().ok()) != Some("127.0.0.1:34339")
                || !valid
            {
                return (
                    StatusCode::BAD_REQUEST,
                    [(header::CACHE_CONTROL, "no-store")],
                    text("Invalid sign-in callback.", "登录回调无效。"),
                );
            }
            if let Some(send) = send.lock().unwrap().take() {
                let _ = send.send(callback.to_string());
            }
            (
                StatusCode::OK,
                [(header::CACHE_CONTROL, "no-store")],
                text("Return to MIXE Code to finish signing in.", "请返回 MIXE Code 完成登录。"),
            )
        }
    });
    let (shutdown, stopped) = oneshot::channel::<()>();
    let router = Router::new().route("/clerk/callback", route);
    tauri::async_runtime::spawn(async move {
        let _ = axum::serve(listener, router)
            .with_graceful_shutdown(async {
                let _ = stopped.await;
            })
            .await;
    });
    tauri::async_runtime::spawn_blocking(move || webbrowser::open(url.as_str()))
        .await
        .map_err(|_| text("Browser launcher unavailable", "无法启动浏览器。"))?
        .map_err(|_| text("Could not open sign-in in the browser", "无法在浏览器中打开登录页面。"))?;
    let result = timeout(TIMEOUT, receive)
        .await
        .map_err(|_| text("Sign-in timed out", "登录超时，请重试。"))?
        .map_err(|_| text("Sign-in cancelled", "登录已取消。"));
    drop(shutdown);
    result
}
