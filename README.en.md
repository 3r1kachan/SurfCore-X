# ⚠️ Development Version Notice: SurfCore-X is still under development

> [!WARNING]
> **The `app` branch of this repository is currently a development build (`3.0.0`), not a stable release.** Features, APIs, configuration and packaging may still change. Please use it for testing and evaluation only, and wait for an official stable release for daily use.

# SurfCore-X

> **A Modular QQ Fish-Raising Terminal Built on SurfCore.**

[简体中文](README.md) ｜ [Changelog](CHANGELOG.md) ｜ [Module System](docs/guides/MODULES.md) ｜ [Data & Config](docs/guides/DATA-AND-CONFIG.md) ｜ [Documentation Index](docs/README.md)

SurfCore-X is an unofficial fork of [SurfCore](https://github.com/Mieksido/surfcore) (MIT). Starting with 3.0.0, the primary form is a **standalone Windows desktop application**: Electron opens the console while an in-process host handles configuration, QQ bridging, modules and personalization. You do not need to install DSH first.

| Item | Value |
| --- | --- |
| Version | `3.0.0` |
| Form | Windows x64 portable desktop app (Electron 45.8.2 + bundled Node 22 runtime) |
| License | MIT (see [LICENSE](LICENSE)) |
| Default branch | `app` (standalone desktop app, still in development) |
| Previous plugin branch | `plugin` (DSH plugin version, no longer maintained; kept for history) |

---

## What's in 3.0.0

- **Standalone desktop console**: `SurfCore-X.exe` starts as a single instance with its own embedded host and in-app browser views. No DSH plugin installation is required.
- **Four top-level tabs**: Home / Persona / QQ Bridge / Settings. Home holds the dashboard, quick toggles and draggable cards; Persona manages characters and purpose; Settings holds feature settings, module configuration and personalization.
- **Built-in LLBot v9.0.13 base**: New configurations use the `llbot` backend by default. The portable package bundles the LLBot CLI and the host can start, stop and restart it, open its WebUI, show logs, and only stop instances it owns.
- **Personalization**: Light / dark / follow-system modes; `minimal`, `acrylic` and `liquid` material presets; custom theme and accent colors; animation intensity 0–100%; grid snapping 24–240 px and section insets 1–300%. Appearance and layout persist across restarts.
- **Tidal X branding**: New header mark, favicon, application icons and `SurfCore-X.exe` icon (7-frame ICO).
- **Modular architecture**: The core keeps only QQ messaging, identity, sessions, configuration and route guards. Voice, Bilibili, memory and QQ extras are removable modules; each module can provide config forms, routes, tools, events and scheduled tasks.
- **QQ Bridge page**: Lifecycle management for built-in LLBot, plugin installation and login guidance, and log access; optional SnowLuma and external OneBot 11 backends are also supported.
- **Experimental content**: The `minecraft` module is a personal/experimental module with known bugs. It is disabled by default and is not guaranteed to work; see "Modules" below.

---

## Quick Start (Portable Package)

> The GitHub Release currently publishes source tags only and **does not attach a portable package**. Build one locally using "Build the Portable Package" below, or obtain a prebuilt folder from the maintainer.

1. Extract the whole `SurfCore-X-3.0.0-win-x64` folder (do not run it from inside the archive preview).
2. Double-click `SurfCore-X.exe` (or `SurfCore-X.bat`). On first launch it copies `config.example.json` to `config.json` and creates empty configuration/state directories.
3. Open the **QQ Bridge** tab:
   - New installs default to **built-in LLBot**, which the host starts automatically. Click **Open WebUI** to enter the LLBot management page.
   - Install and enable the **OneBot 11** or **NT Protocol** plugin from LLBot's plugin marketplace (they are not bundled with this app).
   - Complete QQ login in the **official QQ client**, then enter the Auth Token as required by the plugin. This app does not fake login and does not fill in verification codes.
   - Configure allowed groups and private chats in the plugin/configuration, save, and restart QQ Bridge when prompted.
4. Use the quick toggles on the Home page to enable/disable modules; fill in character and purpose in **Persona**; adjust colors, materials and animation in **Settings → Personalization**; manage modules in **Settings → Module Configuration**.

All data lives under `resources/app/` inside the current folder (`config.json`, `state/`, `roles/`, `characters/`, etc.); copy the whole folder to move to another computer.

> Closing the window exits the desktop console. A QQ Bridge process that was already started may continue running in the background; stop it from the UI if you want everything to stop.

---

## QQ Backends

| Backend | Description |
| --- | --- |
| `llbot` (default) | Uses the bundled LLBot v9.0.13 CLI base, managed by the host. Data is under `state/llbot/data`, logs under `state/llbot/logs/`. OneBot 11 / NT Protocol plugins must be installed from LLBot's WebUI. |
| `legacy-snowluma` | Optional SnowLuma-compatible backend. SnowLuma must be installed locally and is not bundled. Only processes started by this app are managed. Existing configs using this backend are not migrated automatically. |
| `external-onebot` | Connects to a self-hosted OneBot 11 service; failures include error codes and next-step hints. |
| `mock` | Offline development/testing only; never connects to real QQ. |

Default new-install configuration:

```json
{
  "qq": {
    "backend": "llbot",
    "enabled": true,
    "llbot": {
      "autoStart": true,
      "webuiPort": 3080
    }
  }
}
```

- `qq.llbot.webuiPort` defaults to `3080`; if occupied, up to 20 following ports are probed automatically.
- To disable automatic startup, set `qq.llbot.autoStart` to `false` in `config.json`; set the environment variable `SURFCORE_SKIP_AUTOSTART=1` to skip automatic startup for all backends.
- After switching backends in the QQ Bridge tab and saving, restart QQ Bridge for the change to take effect.
- Credentials stay in local files; the UI and logs redact secrets. Never upload `config.json` or `state/` to a public repository.

---

## Tabs and Personalization

- **Home**: Dashboard cards, service status, quick toggles. Cards can be dragged, resized, hidden and snapped to a grid.
- **Persona**: Manages characters/roles and long-term purpose. Data is stored under `roles/`, `characters/` and related locations in the data directory.
- **QQ Bridge**: Shows backend-specific panels — built-in LLBot lifecycle, SnowLuma management, or external OneBot notices — plus logs, plugins and login guidance.
- **Settings**: Feature settings (including module configuration) and personalization:
  - Color mode: follow system / light / dark;
  - Material presets: `minimal` / `acrylic` / `liquid`;
  - Custom theme color and accent color;
  - Animation intensity 0–100% (default 65; levels off/low/medium/high/max; animations stop when the system requests reduced motion);
  - Grid size 24–240 px and section insets 1–300%.

Appearance and layout are saved in `state/desktop-ui-state.json`, with local storage as a fallback. Changing appearance does not overwrite existing layouts.

---

## Modules

Built-in modules live in `plugins/SurfCore-X/modules/builtin/`. They can be enabled or disabled (built-in modules cannot be deleted from the source tree):

| Module | Default | Purpose |
| --- | --- | --- |
| `voice` | On | QQ TTS and voice library, character/frequency limits (requires a local TTS engine) |
| `bili` | On | Bilibili search, subtitles, video summaries, dynamics, comments/live danmaku, watch history |
| `memory` | On | Long-term impressions, lightweight memory, memory-card export and cleanup |
| `qq-extra` | On | QQ Moments, group management (mute/kick/card/join requests), profiles and friends |
| `minecraft` | Off | **Personal/experimental module**: Minecraft status and control; known bugs, not guaranteed to work; requires extra `mc-mcp` and a game server |

Modules can declare configuration forms and page sections in `manifest.json`, register routes via `ctx.route`, tools via `ctx.registerTool`, event subscriptions, scheduled tasks via `ctx.every`, and be installed/uninstalled or hot-reloaded by directory. When a module is disabled, its routes and tools are rejected by guards with structured errors instead of failing silently.

> [!NOTE]
> `minecraft` is personal experimental content from the author with known bugs. It is present in the source tree, disabled by default, and not covered by any promise of stable functionality. Other modules may also be affected by local services, account login or upstream API changes; the UI tries to report the reason and next step.

Install third-party modules from **Settings → Module Configuration → Install from directory** (choose a folder containing `manifest.json`). See [Module System](docs/guides/MODULES.md) for details.

---

## Run from Source

Requirements: Windows 10/11 x64, Node.js **22.13+** (x64), npm.

```bash
git clone -b app https://github.com/3r1kachan/SurfCore-X.git
cd SurfCore-X
npm install
cd desktop
npm install
npm start
```

`npm start` builds the renderer bundle (`desktop/scripts/build-renderer.mjs`) and launches Electron. Use `npm run start:only` to launch Electron with an already-built bundle.

Root `npm install` installs host and module dependencies; `@snowluma/sdk` and `@snowluma/mcp` are optional dependencies, so a failed optional install does not block the desktop app. `desktop/npm install` downloads Electron 45.8.2 and esbuild.

---

## Build the Portable Package

Run from the repository root:

```bash
npm install
cd desktop && npm install && cd ..
# Prepare the bundled Node runtime: download Node 22 win-x64 zip and extract it flat into desktop/runtime/node/
node scripts/build-portable.mjs
```

The build script:

1. Builds the `desktop/renderer` bundle;
2. Verifies the Electron runtime, bundled Node, branding icons and the built-in LLBot base;
3. Copies application payload into `dist/portable/SurfCore-X-3.0.0-win-x64/` using an allowlist;
4. Writes the icon into `SurfCore-X.exe` (`scripts/patch-exe-icon.mjs`, 7-frame verification);
5. Creates `dist/SurfCore-X-3.0.0-win-x64.zip`.

The portable package does **not** include personal `config.json`, `state/` (chat/bridge data), `characters/`, `memory/`, logs or LLBot runtime data; those are created only on the user's machine.

---

## Tests

```bash
npm run test:audit         # Full script audit
npm run test:regressions   # Regression suite
npm run test:version       # Version consistency (root package / plugin package / README / CHANGELOG)
```

At the end of 3.0.0, the full audit reported **124/124 scripts passed** (exit 0). Desktop-related suites include `test-desktop-llbot`, `test-qqbridge-llbot-ui`, `test-desktop-appearance`, `test-desktop-ui-state`, `test-renderer-grid-snap`, `test-desktop-qqbridge-shell`, etc. Unverified areas (real Electron clicks, real QQ login/messaging, real LLBot plugin operation) are stated in the release notes.

---

## Branches and Releases

- **`app` (default branch)**: 3.0.0 standalone desktop app and modular host, still under development.
- **`plugin`**: Previous DSH plugin version, no longer updated or maintained; kept for history. Use `app` for current work.
- **`v3.0.0` Release**: Source tag for 3.0.0 (source-only, no attachments). See [Releases](https://github.com/3r1kachan/SurfCore-X/releases/tag/v3.0.0).
- Attribution: This project is an unofficial fork of SurfCore (MIT). The bundled LLBot v9.0.13 CLI base is licensed under GPL-2.0 (see `desktop/vendor/llbot/LICENSE` and `desktop/vendor/llbot/README.md`). Other third-party components follow their respective licenses.

---

## Documentation

- [Changelog](CHANGELOG.md)
- [Documentation Index](docs/README.md)
- [Module System](docs/guides/MODULES.md)
- [Data & Config](docs/guides/DATA-AND-CONFIG.md)
- [Known Issues & Troubleshooting](docs/PITFALLS.md)
- [Cases and Design Notes](docs/cases/)

> The `app` branch is still under development. If documentation differs from the UI, follow the actual UI prompts and `CHANGELOG.md`, and please report issues.
