# Codex Switcher Kawaii

A local Windows x64 build based on [Lampese/codex-switcher](https://github.com/Lampese/codex-switcher/tree/b888c83), version 0.2.26. This fork has manual updates and a separate local collection of accounts.

## First launch

Run `Codex-Switcher-Kawaii.exe` on Windows with the Microsoft Edge WebView2 runtime. The executable is unsigned. Choose **Add account** to sign in or import your own account. The preview uses sample data. If a switch needs to close Codex, save your work first. Closing the window normally leaves the app running in the system tray. Select **Quit** there to stop it.

- Open the sliders at the upper right for **Settings**. The fixed pink background matches the supplied artwork at `#FFEAEF`. Astolfo is always visible. Close previous versions through their system tray menus before starting this one.
- The eye hides account names and emails on the dashboard. The chart icon on a card opens detailed usage. Search appears with two or more accounts.
- This build shares the previous Afterglow account files under `%USERPROFILE%\.codex-switcher-afterglow`. Keep this folder private. It contains credentials. The original switcher and this app both change the same live Codex login when switching. Avoid running both switchers at once.
- Keep your account backups private. The app does not delegate login sessions. Sign-in, quota updates, warm-ups and using Codex itself require network access.

## Source and build

The source archive includes the supplied unmodified [Rider of Black by Sky-Freedom](https://www.zerochan.net/3092740). The artwork is separate from the software license. Check artwork permissions before redistribution. The archive includes the upstream MIT license, dependency notices and the original project notes in README-upstream.md. Upstream downloads, updater and storage instructions apply to the original build.

On Windows, install Node.js 24 or newer, pnpm 11, Rust with the MSVC toolchain, Visual Studio C++ Build Tools, Windows SDK and WebView2. In the extracted project run

```powershell
pnpm install --frozen-lockfile
pnpm test
cargo test --release --locked --manifest-path src-tauri/Cargo.toml --lib
pnpm tauri:win build --no-bundle
```

The desktop binary is written to `src-tauri/target/release/codex-switcher.exe`. No separate server is needed.

## Kitten icon

The original transparent PNG is included in src-tauri/icons/icon-source.png. The desktop icons were built with Tauri. The artwork was generated with the built-in imagegen tool using the following prompt.

Create one polished, extremely readable kawaii desktop application icon for an account switcher with a soft pink theme. Square image, transparent outside the silhouette. An adorable, simple chibi pink kitten face with two pointy cat ears, a tiny bent tuft of hair, glossy dark plum oval eyes with a bright white sparkle in each, a tiny w-shaped happy smile, cream muzzle and two coral blush cheeks. A single bold dark plum bow clipped to the ear on the viewer's right, with a bright pink heart center. Neat thick deep aubergine outline around the whole silhouette, with a narrow milk white sticker edge so it also reads on dark backgrounds. Strong graphic flat vector-style artwork, a small number of simple shapes, bubblegum pink and peach, extremely clear at 32 x 32 pixels. Symmetrical front-facing centered kitten head only. Fills 94% of the square canvas, all edges visible and fully within the frame. No lettering, no typography, no watermark, no frame, no other objects, no pedestal and no background.

## Verification

The supplied executable launched and responded on Windows. The source passed 111 Rust tests and 42 JavaScript tests. Three Rust tests were ignored and one Linux-only JavaScript test was skipped. Browser checks used simulated accounts with old theme and artwork preferences set. Live OAuth, account switching and closing real Codex sessions were not exercised.

SHA-256 of the supplied Windows executable

`e8d1f1e4f756d2599e3b923da5d55b43add245cc105b5499c2ef1e67f51284dd`
