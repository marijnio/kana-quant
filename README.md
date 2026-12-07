# Kana (`kana-quant`)

Local-first screenshot-driven trading journal and student-coached execution desk. Capture charts straight from TradingView Pro, track position sizing and hard invalidation levels in SQLite, and review setups with **Kana** using the Gemini API and your local trading book library.

## Prerequisites

- Node.js 22+ (tested on Node v26.13.1)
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

   > By default, Kana resolves your local markdown book library from `./sources` and falls back to `./books` (or `KANA_BOOKS_DIR` if set in `.env.local`).

3. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Daily Workflow

1. **Add tickers** in the left watchlist (`Watching`, `Long`, `Short`, `Closed`) and set your planned or active shares, entry price, and hard stop-loss.
2. **Copy a chart in TradingView Pro** and press **`Cmd+V` / `Ctrl+V`** anywhere in Kana (or drag-and-drop / select a file).
3. **Write your pre-trade thesis** and pick a model:
   - `Fast (gemini-4-hydrogen)` for quick daily check-ins
   - `Deep (gemini-4-neon)` for deeper multimodal reviews
4. **Submit (`Log & Ask Kana`)** — Kana reads your position snapshot, up to the last 3 logs for continuity, and relevant book outlines, then saves the structured review to SQLite.
5. **Tag outcomes later** (`Win`, `Loss`, `Breakeven`, `Passed`, `R-multiple`, and post-trade notes) directly on each timeline card.

## Storage & Architecture

- **SQLite Database:** `./data/journal.db` (auto-initialized on startup with `stocks` and `log_entries` tables)
- **Chart Screenshots:** `./data/screenshots/` (served locally via `GET /api/screenshots/[filename]`)
- **API Routes:**
  - `GET/POST /api/stocks`
  - `GET/PATCH/DELETE /api/stocks/[id]`
  - `GET/POST /api/stocks/[id]/logs`
  - `PATCH/DELETE /api/logs/[id]`
  - `GET /api/screenshots/[filename]`
  - `GET /api/books`
  - `GET /api/backup`
  - `POST /api/backup/restore`

## Verification Commands

```bash
npm run typecheck
npm run build
```
