# Codex Switcher

Fast multi-account switcher for OpenAI Codex CLI and Desktop, built with **Tauri**, **React**, and **Rust**.

![Codex Switcher](docs/screenshot.png)

---

## Features

- **Instant Account Switching** — Switch between ChatGPT and API key accounts without re-authenticating every time.
- **Single-Account Share Tokens** — Click the share icon on any account card (active or saved) to copy a compact token. Anyone else using Codex Switcher can add that account via **Import Shared Token**.
- **Encrypted Backups (`.meow`)** — Export and restore your full account store as an XChaCha20-Poly1305 encrypted `.meow` backup file. Works offline.
- **Usage & Quota Monitoring** — View 5-hour and weekly usage bars, plan type, subscription expiry, and reset credits at a glance.
- **Auto-Warmup & Auto-Switch** — Optional background warmup and automatic account switching when quota runs low.
- **Auto-Update Prompt** — Checks GitHub Releases in the background and asks before downloading any update.
- **System Tray & Process Detection** — Quick switching from the tray with running Codex process detection and session recovery.

---

## Installation

### Windows
Download the latest **`Codex.Switcher_*_x64-setup.exe`** installer from the [Releases](../../releases/latest) page and run it.

---

## Backup & Sharing

Open the **Personal backups** menu in the top-right toolbar:

| Action | Description |
| --- | --- |
| **Share button** (on each account card) | Copies a single-account share token to your clipboard. Works for every account, not just the active one. |
| **Import Shared Token** | Pastes a shared token and adds the account (existing accounts are preserved). |
| **Export Full Encrypted File** | Saves all accounts into an encrypted `.meow` backup file. |
| **Import Full Encrypted File** | Restores missing accounts from a `.meow` backup file offline. |

> **Security note:** Shared tokens and `.meow` backup files contain live account credentials. Only share tokens with people you trust and keep backup files private.

---

## Development

```bash
# Install dependencies
pnpm install

# Run frontend build check
pnpm build

# Run Rust backend check
cd src-tauri && cargo check

# Build Windows NSIS installer
pnpm tauri build --bundles nsis
```

---

## Local Data

Account data is stored locally in:

```text
%USERPROFILE%\.codex-switcher\
```

Active Codex credentials are synced to `%USERPROFILE%\.codex\auth.json` when switching accounts.

---

## License

MIT
