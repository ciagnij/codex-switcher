# Codex Switcher

Switch between your Codex accounts on Windows and check how much quota each account has left. The dashboard shows session and weekly limits, reset times, and the active account.

**[Download for Windows x64](https://github.com/ciagnij/codex-switcher/releases/latest/download/Codex-Switcher-Windows-x64.exe)** · [Release notes and checksums](https://github.com/ciagnij/codex-switcher/releases)

## Get started

1. Run `Codex-Switcher-Windows-x64.exe`. No installer is needed. The executable is unsigned and requires the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
2. Select **Add account** → **ChatGPT Login** → **Generate Login Link** and finish signing in through your browser. Repeat for each account.
3. Save your work in Codex, then select **Switch** on the account you want to use. If Codex is running, the app may ask to close it before switching.

Closing the window keeps the app in the system tray. To exit, open the tray menu and select **Quit**. To update, quit the app and replace the executable with the latest download.

## Account data

Switching replaces the active login in `%USERPROFILE%\.codex\auth.json`. If you set `CODEX_HOME`, the app uses `auth.json` in that directory instead. If Codex still shows the previous account, restart Codex and check that both apps use the same directory.

Saved accounts and settings stay in `%USERPROFILE%\.codex-switcher-afterglow`. **Keep this folder and any exported backups private.** They contain reusable credentials. Hiding names and emails only changes what appears on screen.

## Build from source

On Windows, install Node.js 24, pnpm 11, Rust with the MSVC toolchain, Visual Studio C++ Build Tools, the Windows SDK, and WebView2. From the repository root, run the following in PowerShell.

```powershell
pnpm install --frozen-lockfile
pnpm tauri:win build --no-bundle
```

The executable is written to `src-tauri\target\release\codex-switcher.exe`.

## License

Based on [Lampese/codex-switcher](https://github.com/Lampese/codex-switcher) under the [MIT license](LICENSE). The [artwork by Sky-Freedom](https://www.zerochan.net/3092740) is separate from the software license.
