//! In-app update downloader, verifier, and installer launcher.

use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use tauri::AppHandle;
use uuid::Uuid;

const ALLOWED_PREFIX: &str = "https://github.com/ciagnij/codex-switcher/releases/download/";

fn to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
    }
    out
}

/// Download a release installer to temp, verify size/SHA-256 when provided,
/// launch the installer, and exit the running app so it can be replaced.
#[tauri::command]
pub async fn download_and_run_update(
    app: AppHandle,
    url: String,
    expected_size: Option<u64>,
    expected_sha256: Option<String>,
) -> Result<(), String> {
    if !url.starts_with(ALLOWED_PREFIX) {
        return Err("Refusing to download update from unexpected host".to_string());
    }

    let client = reqwest::Client::builder()
        .user_agent("codex-switcher-updater")
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("Download failed with HTTP {}", response.status()));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Failed reading update payload: {e}"))?;

    if let Some(expected) = expected_size {
        if expected > 0 && bytes.len() as u64 != expected {
            return Err(format!(
                "Update size mismatch (expected {expected} bytes, got {})",
                bytes.len()
            ));
        }
    }

    if let Some(raw_expected) = expected_sha256 {
        let normalized = raw_expected
            .trim()
            .strip_prefix("sha256:")
            .unwrap_or(raw_expected.trim())
            .to_ascii_lowercase();
        if !normalized.is_empty() {
            let mut hasher = Sha256::new();
            hasher.update(&bytes);
            let actual = to_hex(&hasher.finalize());
            if actual != normalized {
                return Err("Update SHA-256 verification failed".to_string());
            }
        }
    }

    let dest: PathBuf = std::env::temp_dir().join(format!("codex-switcher-setup-{}.exe", Uuid::new_v4()));
    fs::write(&dest, &bytes).map_err(|e| format!("Failed saving installer: {e}"))?;

    Command::new(&dest)
        .spawn()
        .map_err(|e| format!("Failed launching installer: {e}"))?;

    // Give the IPC reply a brief moment to return before exiting.
    let app_handle = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        app_handle.exit(0);
    });

    Ok(())
}
