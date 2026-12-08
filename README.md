<div align="center">
  <img src="public/kana/kana-sidebar-hero.png" alt="Kana — Local AI Trading Execution Coach" width="560" />

  <h1>Kana (<code>kana-quant</code>)</h1>

  <p>
    <strong>Local-first, screenshot-driven trading journal and student-coached execution desk.</strong><br />
    Capture charts straight from TradingView, track position sizing and 1R risk in SQLite, and review every setup with <strong>Kana</strong>—our student-analyst mascot inspired by <em>The Manga Guide to Statistics</em> who critiques trade location, volume, Anchored VWAP structure, and execution discipline against your local trading book library.
  </p>
</div>

---

## Screenshots

### Execution Desk, Watchlist & Chart Composer
<p>
  <img src="docs/screenshots/workspace-overview.png" alt="Kana execution desk workspace overview showing sidebar watchlist, position risk bar, chart composer, and timeline" width="100%" />
</p>
<em>Watchlist with cached TradingView ticker logos, position &amp; 1R risk header, one-keystroke chart paste composer, and chronological execution timeline.</em>

### Structured Kana Review Card
<p>
  <img src="docs/screenshots/kana-review-card.png" alt="Structured Kana review card showing mood portrait, coach warning, key levels, trend and AVWAP analysis, volume and VSA read, if/then plan, and study note" width="100%" />
</p>
<em>Multimodal Gemini review anchored to your chart screenshot, key levels, prior log continuity, and book library—with follow-up Q&amp;A chat, PNG card export, and outcome tagging.</em>

---

## Features

- **One-Keystroke Chart Capture:** Copy a chart in TradingView Pro and press `Cmd+V` / `Ctrl+V` anywhere in Kana (or drag-and-drop / browse PNG, JPG, or WebP).
- **Multimodal Gemini Analysis:** Choose `Fast` (`gemini-4-hydrogen`) for quick daily check-ins or `Deep` (`gemini-4-neon`) for full structured reviews across Market Structure, Anchored VWAP, Volume Profile, and Volume Spread Analysis (VSA), with continuity across your last 3 logs.
- **Expressive Kana Mood Portraits:** Visual feedback shifts dynamically across `Sharp & Ready`, `Taking Notes`, `Skeptical`, `Wide-Eyed Warning`, and `Thinking` states.
- **Follow-Up Chat Drawer (`LogChatDrawer`):** Ask multi-turn follow-up questions on any logged setup, grounded in the original chart image, your live position state, and matched book sections.
- **Position & 1R Risk Tracking:** Organize tickers by `Watching`, `Long`, `Short`, or `Closed` with auto-cached TradingView ticker logos, shares, entry price, entry date, hard stop-loss, stop distance `%`, and `1R` dollar risk.
- **Local Trading Book Library:** Automatically resolves markdown trading books from `./sources` or `./books` (configurable via `KANA_BOOKS_DIR`), with an in-app **Book Library** browser and section-level prompt context.
- **Outcome Tagging, PNG Export & Cost Tracking:** Tag `Win`, `Loss`, `Breakeven`, or `Passed` with R-multiple and post-trade notes, copy or download high-DPI shareable PNG review cards (`lib/log-card-image.ts`), and inspect per-log Gemini token and estimated USD cost (`lib/pricing.ts`).
- **Full `.zip` Backup & PWA Support:** Export and validate-restore your entire SQLite database, screenshots, and cached logos (`BackupRestoreModal`), or install Kana as a standalone desktop/mobile web app (`app/manifest.ts`).

## Prerequisites

- Node.js 22+
- A Google Gemini API key (`GEMINI_API_KEY`)

## Setup

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.local.example .env.local
   ```

   Edit `.env.local` and set your `GEMINI_API_KEY`.

   Optional environment variables:
   - `KANA_BOOKS_DIR`: Override the local markdown book library path (defaults to `./sources`, falling back to `./books`).
   - `KANA_DATA_DIR`: Override the SQLite database and media directory (defaults to `./data`).

3. **Start Kana:**

   ```bash
   npm run launch
   ```

   Or open [http://localhost:3000](http://localhost:3000) after starting.

## Quick Launch (macOS & Windows)

- **Native App / Start Menu Shortcut (Recommended):**

  ```bash
  npm run install-shortcut
  ```

  - **macOS:** Creates `~/Applications/Kana.app` with the Kana icon so you can launch from **Spotlight** (`Cmd+Space` -> `Kana`), Finder, or drag it into your **Dock** (pass `-- --desktop` to also symlink `~/Desktop/Kana.app`).
  - **Windows:** Creates **Start Menu** and **Desktop** `Kana` shortcuts with the Kana icon that start Kana silently without a console window (pass `-- --no-desktop` for Start Menu only).
  - Remove anytime with `npm run uninstall-shortcut`.

- **Double-Click Launchers (Repo Root):**
  - **macOS:** Double-click `Launch Kana.command` (on first run, right-click -> **Open** if Gatekeeper prompts).
  - **Windows:** Double-click `Launch Kana.bat`.

- **CLI Commands:**
  - `npm run launch` — Smart production launcher (auto-installs dependencies if missing, auto-builds when source files change, reuses an already-running Kana instance, falls back to the next free port if `3000` is busy, and opens your browser).
  - `npm run launch:dev` — Same launcher in `next dev` mode.
  - `npm run launch -- --rebuild` — Force a fresh production rebuild before starting.
  - `npm run status` / `npm run stop` — Check or stop a running background Kana instance.

## Daily Workflow

1. **Manage your watchlist:** Add tickers (`Watching`, `Long`, `Short`, `Closed`) and set shares, entry price, entry date, and hard stop-loss to track stop distance and `1R` risk.
2. **Capture a chart:** Copy a chart in TradingView Pro and press **`Cmd+V` / `Ctrl+V`** anywhere in Kana (or drag-and-drop / select an image).
3. **Log your pre-trade thesis:** Write your read and choose `Fast` (`gemini-4-hydrogen`) or `Deep` (`gemini-4-neon`), then click **Log & Ask Kana**.
4. **Review & drill down:** Inspect Kana's structured review (`Key Levels`, `Trend & AVWAP`, `Volume & VSA`, `Continuity Update`, `If / Then Plan`, `Study Note`, `Coach Warning`), open **Ask Kana** for follow-up chat, or click **Copy Image** to export the card as a PNG.
5. **Close the feedback loop:** Tag outcomes (`Win`, `Loss`, `Breakeven`, `Passed`), record your `R-multiple`, and add post-trade notes on each card.

## Storage & Architecture

- **SQLite Database:** `./data/journal.db` (WAL mode, auto-initialized on startup with `stocks`, `log_entries`, and `log_chat_messages` tables)
- **Media Storage:**
  - `./data/screenshots/` — Chart screenshots served via `GET /api/screenshots/[filename]`
  - `./data/logos/` — Cached TradingView SVG ticker logos served via `GET /api/logos/[ticker]`
- **API Routes:**
  - `GET/POST /api/stocks`
  - `GET/PATCH/DELETE /api/stocks/[id]`
  - `GET/POST /api/stocks/[id]/logs`
  - `PATCH/DELETE /api/logs/[id]`
  - `GET/POST /api/logs/[id]/chat`
  - `GET /api/screenshots/[filename]`
  - `GET /api/logos/[ticker]`
  - `GET /api/books`
  - `GET /api/backup`
  - `POST /api/backup/restore`

## Verification Commands

```bash
npm run typecheck
npm run build
```
