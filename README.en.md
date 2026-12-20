# ⚠️ Development Version Notice: SurfCore-X is still under development

> [!WARNING]
> **This `app` branch is a development build (`3.0.0`), not a stable release.** Features, APIs, configuration and packaging may still change. Please use it for testing and evaluation only; wait for an official stable release for production use.

# SurfCore-X — A Modular QQ Fish-Raising Terminal Built on SurfCore

> **基于SurfCore开发的模块化QQ养鱼终端。** (A modular QQ fish-raising terminal built on SurfCore.)

> ℹ️ This English page is a **condensed overview**. The full, code-level documentation
> (architecture, every module, voice / pet / Bilibili subsystems, configuration and state files,
> capability boundaries) is written in Chinese under [`docs/guides/`](docs/guides/) —
> start with [`ARCHITECTURE.md`](docs/guides/ARCHITECTURE.md).

> SurfCore-X is now a standalone desktop application (Electron) built on the SurfCore module system, with an integrated LLBot host and an optional SnowLuma backend. See the `app` branch documentation for the current architecture and setup. The archived DSH plugin edition lives on the `plugin` branch and is no longer maintained.

> ⚠️ **Current release `0.1.0` (SurfCore-X merged edition; it carries the bridge code of qq-bridge `v0.2.0-r4`), verified on DSH `0.2.1-rc.2`** (run `npm run verify:adaptation` to re-check item by item against your own DSH). It uses the persistent local signing key to **mint the session Cookie offline**, slash RPC endpoints and the `/api/remote.mux` event stream — a protocol generation introduced in DSH `0.1.2-alpha.1`, incompatible with the older dot-endpoint protocol. Reading the launch token out of the old guard logs has not worked since DSH 0.1.7 (the token is generated per process and never written to disk). Agent presets are `@deepseek-ai/dsh-agent-preset` Cordis rows since DSH 0.1.7 (the `~/.dsh/.agent-presets/` directory mechanism is gone). On **DSH `0.1.1-rc.2` or earlier**, use tag [`v0.1.0`](https://github.com/Derpyu520/qq-bridge/releases/tag/v0.1.0); for **DSH 0.1.5-rc.1** use [`v0.1.5`](https://github.com/Derpyu520/qq-bridge/releases/tag/v0.1.5); for **DSH 0.1.7-rc.2** use [`v0.1.7`](https://github.com/Derpyu520/qq-bridge/releases/tag/v0.1.7).
>
> **r4 highlights**: sticker/animated-emoji pipeline (CDN first, `emoji_id` fallback, multi-address DNS failover), web search now reuses DSH's own DeepSeek search backend (Bing only as fallback), `qq_wait_for_messages` long-polling past the 300 s undici timeout, plus fixes for the mode-switch rollback, permanent "busy" turns, missing self-identity injection and a full-project audit. Details: [Release v0.2.0-r4](https://github.com/Derpyu520/qq-bridge/releases/tag/v0.2.0-r4).
>
> The default branch `app` **is** the current standalone desktop application version — a plain `git clone` gets it, no branch switching needed. The archived DSH plugin edition is on the `plugin` branch (no longer maintained).

For the detailed Chinese guide, start with **[docs/guides/ARCHITECTURE.md](docs/guides/ARCHITECTURE.md)**
(the 2026-10 code-level documentation set: architecture, every module, voice / pet / Bilibili subsystems,
configuration & state files, capability boundaries).
The documentation index (one line per doc, with "still current?" notes) is **[docs/README.md](docs/README.md)**;
the repository/folder and script-naming conventions are in **[docs/FOLDER_MAP.md](docs/FOLDER_MAP.md)**.

## Architecture

```
QQ messages ──► SnowLuma (OneBot v11 WS) ──► qq-bridge ──► DSH Web API (127.0.0.1:3080/api)
                                                    ▲                      │
                                                    └── agent replies / questions / approvals ┘
```

- **QQ side**: `@snowluma/sdk` provides the OneBot v11 WebSocket client.
- **DSH side**: adapted for DSH 0.1.2+ and **re-verified on 0.2.0-rc.2** — session Cookie minted from the persistent local signing key, `/api/<namespace>/<method>` slash RPC, and `/api/remote.mux` + `session/follow` event stream (the pending queue is read from `value.projections[<id>].values.inbox`, with the unary `session/projections` RPC as the primary path). The per-session model is pinned by the bridge via `session.selectModel` from `config.json`'s `dsh.model` (default `deepseek-flash` = DeepSeek-V41-Flash, multimodal).
- **Agent tools**: three bundled MCP servers expose a restricted QQ toolset (`qq_status`, `qq_list_groups`, `qq_get_group_history`, `qq_send_group_message`, `qq_reply`, etc.), a read-only host probe (`snowluma_status` only), and a read-only `web_search` / `web_fetch` pair with SSRF protection.
  ⚠️ **`start_snowluma` / `stop_snowluma` (and `snowluma.allowProcessControl`) were removed in v0.1.5**: SnowLuma EULA §5.4 requires prior written permission to deploy its proprietary native components through automated scripts. This program only probes, never deploys — installing, starting and scanning SnowLuma is always up to you. See [LICENSE](LICENSE) and [RULES.md](RULES.md).
- **Console**: a local web console at `http://127.0.0.1:3100`, organised into nine task-based pages (Overview, Sessions & Approvals, Persona, Social v2, Social v1, Usage & Cost, Access & Security, Operations, Tool Reference) with cross-page feature search and a **light / dark theme** (one-click toggle in the header; follows the OS preference until you choose), for mode switching, role management, whitelist/admin settings, memory, stickers and more. The Persona page manages roles (view/edit/rename/duplicate/delete the prompt of each persona), shows and edits both prompt layers separately — the **simulation prompt** built into the preset (tool/behaviour protocol; synced to DSH, restart required) and the **persona prompt** (`roles/*.md`; applied immediately) — and sets the **DSH reasoning effort** (`max` by default, `high`/`low` selectable). The **Usage & Cost** page shows real-time token consumption and its price in CNY, broken down per group/friend and per conversation turn (see [docs/guides/TOKEN_USAGE_CONSOLE.md](docs/guides/TOKEN_USAGE_CONSOLE.md)).

## Features

- Bridges QQ group/private messages to DSH agent sessions.
- Social simulation mode ("simulated group friend") with idle/active/probing/exiting states.
- Space-based message splitting for more natural multi-message replies.
- Whitelist/blacklist access control, fail-closed by default.
- Sensitive text audit prevents paths/credentials from being sent to QQ.
- MCP tools for reading group history/members, sending messages, replying with quotes, and (in `reserved2`) full simulated-group-friend tooling.
- Lightweight memory system for active topics, pending thoughts and member impressions.
- **Memory cards (the character's long-term memory)**: two cards sharing one document family — the **decayed card** (`memory-card.*`) is the only one loaded into prompts (owner + emotional memories stay vivid, unimportant ones fade one level per day), while the **full archive** (`memory-card-full.*`) keeps every memory permanently vivid and is never injected; it exists for on-demand search/recall via the settings page or `/api/memory-card/full`. Capacity alerts at 80/90/100% with one-click compression apply to the decayed card only; the full archive has a soft cap and is never auto-deleted. Rules and configuration: [docs/guides/MEMORY_CARD.md](docs/guides/MEMORY_CARD.md).
- **Character personas (multi-character)**: each character is a directory bundle (`~/.dsh/surfcore/characters/<id>/`) with its persona card, decayed/full memory cards, Bilibili behavior ledgers, and snapshots. The settings page can create/load/save/restore/delete characters; loading another character snapshots the old one, stops and restarts the QQ bridge and Bilibili scheduler with fresh sessions, and switches the current pointer with an epoch. Twelve autosave slots (before-switch + 180/90/60/30/15/10/7/5/3/2/1 days); today's actions under the old character never count toward the new one and are never replayed. See [docs/guides/CHARACTER_PERSONA.md](docs/guides/CHARACTER_PERSONA.md).
- Sticker library integration with AI-friendly sticker usage.
- **SurfCore-X plugin**: one settings window for QQ + Bilibili, two-way redacted memory, identity alignment, and the merged "fish school" protection (see below).
- **Fish-school protection**: QQ groups suppress autonomous participation when the recent window is dominated by other fish bots; Bilibili comments skip new top-level comments when too many fish are present, gather into a fish thread instead, and like fish comments within a low daily cap. Both sides are configurable and can be disabled independently.

## Requirements

- Node.js >= 22.13
- Running DeepSeek Harness Web (default `http://127.0.0.1:3080`)
- Running SnowLuma with OneBot v11 WebSocket and HTTP API enabled

## Quick Start

```bash
npm install        # @snowluma/sdk / @snowluma/mcp are optional dependencies
npm run patch:snowluma   # only needed when the legacy SnowLuma backend is installed
```

Copy `config.example.json` to `config.json`, then edit:

```bash
cp config.example.json config.json
```

Key settings:

| Field | Description |
| --- | --- |
| `dsh.baseUrl` | DSH Web API URL, default `http://127.0.0.1:3080` |
| `dsh.authToken` | DSH launch token (a process-launch credential). **Normally leave this empty**: with no token the bridge mints the session cookie offline from the persistent signing key in `~/.dsh/.credentials.yaml`, which depends on no per-process state (since DSH 0.1.7 the launch token lives only in memory — the one in the old logs belongs to a previous process and only yields a 401). A value here is honoured first if you set one |
| `dsh.authHeader` / `dsh.authPrefix` | Legacy fields kept for compatibility; the current path uses Cookie auth and does not send this header |
| `snowluma.wsUrl` | SnowLuma OneBot **WebSocket** URL (e.g. `ws://127.0.0.1:3001`) |
| `snowluma.accessToken` | OneBot access token, leave empty if not configured |
| `snowluma.httpUrl` | OneBot **HTTP API** URL (e.g. `http://127.0.0.1:3000`); do not point this at the WebSocket port or you will get HTTP 426 |
| `ownerQQ` | Administrator QQ (highest privilege) |
| `allow.private` / `allow.groups` | Whitelist of QQ/group IDs |
| `deny.users` | Person blacklist (QQ IDs): messages from these users are ignored in **every** group and in private chat (not stored, not fed to the agent, no wake-up, pokes ignored). Beats `allow.*` and `allowAllWhenEmpty` |
| `deny.private` / `deny.groups` | Conversation blacklist (QQ/group IDs), takes precedence over the whitelist |
| `consolePort` | Local console port, default `3100` |
| `agent.enabled` | Default `false`. When `true`, the QQ bridge calls an OpenAI-compatible `/chat/completions` endpoint directly through `src/agent/provider.js` instead of going through DSH |
| `agent.baseUrl` / `agent.chatUrl` | Endpoint for the direct LLM mode. Empty values fall back to `dsh.*` / the default `https://api.deepseek.com`; a `baseUrl` containing `/anthropic` is rejected. `chatUrl` empty = `baseUrl` + `/chat/completions` |
| `agent.apiKeyEnv` / `agent.apiKey` | The key is read from the named env var (`DEEPSEEK_API_KEY` by default); a non-empty `apiKey` takes precedence. `SURFCORE_AGENT_BASE_URL` overrides an empty `agent.baseUrl` |
| `agent.model` / `agent.reasoningEffort` / `agent.provider` | Empty values fall back to `dsh.*` (or the built-in default model `deepseek-chat`) |
| `qq.backend` | New installs: `llbot` (bundled LLBot CLI). Also `legacy-snowluma` (optional SnowLuma compatibility), `external-onebot` (your own OneBot backend), `mock` (tests) |
| `qq.enabled` | `true` in `config.example.json`; only an explicit `false` disables the QQ runtime (older configs without `qq` behave as enabled) |
| `qq.llbot` | Built-in mode needs only `autoStart` (default `true`) and `webuiPort` (default `3080`, 20 ports are probed). Optional external overrides: `installDir`, `dataDir`, `httpUrl`, `wsUrl`, `accessToken`, `httpToken`, `wsToken`, `instance`, `uin`. Explicit fields win over `LLBOT_*` env vars, then common data directories are discovered; no token is ever echoed back (`tokenConfigured` only) |

Both `agent` and `qq` blocks are optional: older `config.json` files keep compatible defaults (`agent.enabled=false`, `qq.backend="legacy-snowluma"`, `qq.enabled` treated as enabled unless explicitly `false`). On the desktop app the default `qq.llbot.dataDir` is `<data root>/state/llbot/data`. The portable build ships `src/agent/`, `src/qq-runtime/` (when present), `dsh/agent-presets/`, the local MCP entry scripts (`src/mcp-*.js`) and their dependencies (`@modelcontextprotocol/sdk`, `zod`, `js-yaml`), plus the bundled LLBot v9.0.13 CLI and branding assets, and fails the build if any required piece is missing.

### Desktop app (3.0.0)

The Electron desktop shell (`desktop/`) starts an in-process host and opens a window with four tabs: **Home** (dashboard), **Persona** (Character / Purpose, placed between Home and QQ Bridge), **QQ Bridge**, and **Settings** (the previous settings page without Character / Purpose / Companion). The top-left brand mark is the new "Tidal X / 潮汐 X" logo (`desktop/branding/`, also embedded into `SurfCore-X.exe`). The dashboard polls `GET /dsh-surfcore/api/dashboard` every 5 seconds and shows core API info (version/mode, local or DSH agent config with a masked API key, MCP servers, ports, desktop state), QQ login/bridge/account state, groups and private chats with recent messages, and admin/owner tags. The module quick switches (Pills) moved from Settings to the top of Home. Cards can be dragged and resized on a grid (default 80 px, adjustable 24–240 px under Settings → Personalization; snapped on release); the layout is saved both server-side via `GET/POST /dsh-surfcore/api/desktop/ui-state` (`state/desktop-ui-state.json`) and in `localStorage`, surviving restarts and port changes. Group mute/unmute, kick/leave, admin and join events raise a modal notice; acknowledging it writes `state/dashboard-notices-ack.json`. Modules add dashboard cards via manifest `app.sections` or `ctx.dashboard.register(...)`.

The **QQ Bridge** tab contains both the built-in LLBot panel (default for new installs) and the SnowLuma public-HTTP-API shell (optional compatibility backend). The SnowLuma side keeps: overview, account config, process control, logs, debug actions, system settings, updates/backup and an embedded official WebUI (`WebContentsView`, not an iframe; strict origin allowlist). API calls go through `/dsh-surfcore/api/snowluma/*`; the admin token stays in host memory only. Lifecycle calls go through `/dsh-surfcore/api/desktop/snowluma/{status,start,stop,restart}` (single-flight, only stops owned processes, structured `code/error/hint` on failure). SnowLuma startup is skipped by default when the effective backend is `llbot`; it can still be used explicitly via `snowluma.autoStart:true` or by selecting the SnowLuma backend. State lives in `state/snowluma-desktop.json`; on exit only the instance launched by this app is stopped. SnowLuma is proprietary and is neither bundled nor redistributed (EULA §5.4).

**Built-in LLBot v9.0.13 (2026-12-20, default new-install backend)**: the portable package bundles the LLBot v9.0.13 CLI under `resources/app/vendor/llbot/cli` (GPL-2.0, `LICENSE` and `README.md` included; no runtime `data/` or `logs/`). The host manager `desktop/host/llbot.mjs` auto-starts/stops/restarts the bundled CLI (owned processes only, PID and command-line verified; data in `<data root>/state/llbot/data`, state in `state/llbot-desktop.json`, logs in `state/llbot/logs/host-llbot.log`, WebUI port tries 3080 plus the next 20 ports). API: `GET /dsh-surfcore/api/desktop/llbot/status|logs` and `POST /dsh-surfcore/api/desktop/llbot/{start,stop,restart}` (same-origin, structured `code/error/hint`, HTTP 409 on failure). Disable auto-start with `qq.llbot.autoStart:false` (or `SURFCORE_SKIP_AUTOSTART=1`). The QQ Bridge panel shows the built-in instance state, start/stop/restart/open-WebUI controls, and real plugin/login/Auth-Token guidance. **The OneBot 11 and NT Protocol plugins are not bundled**: install and enable them from the WebUI plugin market after first start; log in to QQ in the official QQ client and provide an Auth Token as required by the plugin (no fake login). The LLBot capability allowlist has 37 actions; QZone×6 and custom-face writes×2 are explicitly disabled. `GET/POST /dsh-surfcore/api/qq-backend` and `/qq-backend/test` remain for optional external connection settings and read-only tests. Existing `config.json` files using `legacy-snowluma` are not migrated automatically; SnowLuma stays as an optional compatibility backend.

**Visual personalization (2026-12-20)**: Settings → Personalization adds light / dark / follow-system modes, instant preview of Minimal, Acrylic and Liquid Glass presets, save / undo unsaved changes / reset to default, custom Theme / Accent colors via native color pickers (`#RRGGBB`, with "follow style" to inherit preset colors), and a theme-switch transition (radial wash + rotating orb + diagonal sheen + expanding ring + 520 ms color/border/shadow transitions, disabled under `prefers-reduced-motion`). An "Animation intensity" slider (0–100%, default 65; bands Off / Low / Medium / High / Extreme) scales motion power and speed across entry, hover, card and theme transitions (`data-sc-motion`; 0 disables animations), with a "Preview theme transition" button. It also offers adjustable grid size (24–240 px) and per-section edge insets (1–300%, default 10%; each side is grid × percent ÷ 100, capped on small cards). Modules can contribute validated appearance tokens via `api.dashboard.register({ kind: 'appearance', ... })` (desktop modules can use `window.surfcoreAppearance.register(moduleId, payload)`); invalid tokens surface as issues. Appearance is stored as an independent `appearance` v1 object plus `appearanceSavedAt` in `state/desktop-ui-state.json`, merged atomically with layout fields; `localStorage` is only a same-origin fallback and corrupt state is never overwritten.

**Zero-prerequisite Native QQ (W1 / Phase 0 complete, 2026-12-20)**: the master roadmap, 80-item contract/acceptance spec, protocol design, 10-section QQ Bridge UI design and direct-protocol evidence are in `docs/plans/qq-native-*.md` and `docs/reviews/qq-direct-protocol-evidence.md`. W1/Phase 0 shipped: `src/qq-runtime/contract.js` (v1 contract, 58 error codes, 52 action metadata entries, config schema, `isQQEnabled`/`qqDisabledResult`), a real `qq.enabled` gate (only explicit `false` disables), `@snowluma/sdk`/`@snowluma/mcp` moved to optionalDependencies with `npm run patch:snowluma`, core three-state capability gating and evidence-TTL health, `server.js` read-only GETs / minimal `/health` / separate adminToken, offline `src/qq-runtime/native/*` + `src/qq-native/worker/*` worker/supervisor/IPC scaffolds, DPAPI credential store (not wired into session yet), policy send-ledger/rate-limit/retry (not wired yet), login state machine and QR contract, codec encode/decode, cleanroom/journey skeletons (12 pending), and the native empty-state QQ Bridge panel. `qq.backend='native'` currently resolves only to an offline stub that is always `healthy:false`/`online:false`; the default backend remains `legacy-snowluma`, no real QQ/network is touched, and real direct protocol work still requires the D1 user decision and the G2 licence/signature gate — see `docs/cases/2026-12-20-qq-native-w1.md`.

Start:

```bash
npm start
```

Or double-click `start.bat` on Windows (guard mode with auto-restart).

## DSH Setup on Another Device

The bridge and console can run without extra DSH setup, but the two DSH chat presets (`qq-chat` and `qq-chat-v2`) and the MCP servers must be installed into DSH once per machine:

```bash
node scripts/setup-dsh.mjs
```

This installs:

- the two `@deepseek-ai/dsh-agent-preset` rows (`qq-chat`, `qq-chat-v2`) plus the shared `qq-tool-restrict` safety guard, all inside the `surfcore` bundle
- MCP entries in `~/.dsh/profiles/web/cordis.patch.yml`
- only `surfcore` in the profile `package.json` (`bundles` + `link:` dependency)
- Default DSH mode set to `reserved2` (second-generation simulation), with a local `state/mode.json` fallback

Then restart DSH. See [docs/guides/DSH_SETUP.md](docs/guides/DSH_SETUP.md) for details.

## Security Notes

- `config.json` and `state/` are **never committed**; the repository only ships `config.example.json`. Both are ACL-hardened to the owner / SYSTEM / Administrators (`npm run harden-acl`).
- MCP send tools enforce whitelist checks and reject CQ-code injection.
- Local paths, credentials, tokens and other sensitive patterns are filtered by the audit layer.
- Simulation sessions get **no local execution tools at all**: the preset's `qq-tool-restrict` row hides them from the tool schema at registration time and a runtime allowlist rejects anything outside the QQ MCP namespaces (`npm run scan:tool-names` re-checks that list against the installed DSH).
- The console uses a generated token when none is configured.

## Repository Layout

```
surfcore/
  config.example.json   # sanitized config template (real config.json is not in repo)
  docs/
    README.md           # documentation index (one line per doc + "still current?" notes)
    FOLDER_MAP.md       # folder layout and scripts/ naming conventions
    guides/             # user/operator facing + code-level docs: ARCHITECTURE, MODULE-*, SUBSYSTEM-*, DATA-AND-CONFIG, BOUNDARIES, DSH_SETUP, ...
    design/             # design & planning docs
    research/           # investigation notes
    audits/             # review / optimisation reports
    legacy/             # archived docs that were superseded
  dsh/agent-presets/    # qq-chat / qq-chat-v2 DSH agent preset templates
  plugins/surfcore  # DSH bundle: generates the qq-chat / qq-chat-v2 preset patch rows + the shared tool guard
  plugins/surfcore       # merged DSH plugin: SurfCore-X settings window + QQ/Bilibili memory/alignment
  src/                  # bridge core and MCP servers
  public/
    console.html        # local web console
  roles/                # persona cards
  assets/               # images (the intro video ships as a release asset, not in the repo)
  scripts/              # tests and helper scripts
  state/                # runtime data (not in repo)
```

## Testing

`npm run test:audit` runs isolated regression tests without production credentials, DSH, or QQ messages. For what is covered and what is still red, see [docs/RISK_REGISTER.md](docs/RISK_REGISTER.md) and [docs/PITFALLS.md](docs/PITFALLS.md) (Chinese).

After upgrading, legacy QQ session mappings without permission metadata are recreated once. Mode or preset changes also retire the old mapping and recreate the session on the next message; DSH history is retained.

```bash
npm run self-test       # DSH-side link test, no QQ/SnowLuma required
npm run test-md
npm run test-wait
npm run test-vision
npm run test-forward
npm run test-stickers
```

## Compliance

SnowLuma is an independent third-party project and is not affiliated with Tencent/QQ. This project is for learning and technical research only; please follow the relevant terms and the QQ User Agreement.
