fn main() {
    let commands = &[
        "language_read",
        "language_write",
        "account_read",
        "account_write",
        "account_redirect",
        "account_open",
    ];
    let manifest = tauri_build::AppManifest::new().commands(commands);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Could not build desktop permissions");
}
