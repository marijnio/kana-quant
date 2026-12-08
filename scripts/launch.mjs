#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

process.chdir(REPO_ROOT);

const LAUNCHER_DIR = path.join(REPO_ROOT, "data", ".launcher");
const STATE_FILE = path.join(LAUNCHER_DIR, "server.json");
const LOG_FILE = path.join(LAUNCHER_DIR, "kana.log");
const LOCK_FILE = path.join(LAUNCHER_DIR, "starting.lock");
const NEXT_BIN = path.join(REPO_ROOT, "node_modules", "next", "dist", "bin", "next");
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const LOCK_STALE_MS = 5 * 60 * 1000;

function printHelp() {
  console.log(`Kana Quant Launcher

Usage:
  node scripts/launch.mjs [options]

Options:
  --dev             Start in development mode (next dev) instead of production (next start)
  --rebuild         Force a fresh production build (stops running instance first if needed)
  --detach          Start Kana in the background, open the browser, and exit
  --stop            Stop the running Kana server
  --status          Show whether Kana is currently running
  --no-open         Do not automatically open the browser
  --port <number>   Preferred port (default: KANA_PORT, PORT, or 3000)
  -h, --help        Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    dev: false,
    rebuild: false,
    detach: false,
    stop: false,
    status: false,
    noOpen: false,
    help: false,
    port: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dev") {
      opts.dev = true;
    } else if (arg === "--rebuild") {
      opts.rebuild = true;
    } else if (arg === "--detach") {
      opts.detach = true;
    } else if (arg === "--stop") {
      opts.stop = true;
    } else if (arg === "--status") {
      opts.status = true;
    } else if (arg === "--no-open") {
      opts.noOpen = true;
    } else if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--port") {
      const next = argv[i + 1];
      if (!next || !/^\d+$/.test(next)) {
        throw new Error(`Invalid value for --port: ${next ?? "(missing)"}`);
      }
      opts.port = Number.parseInt(next, 10);
      i += 1;
    } else if (arg.startsWith("--port=")) {
      const val = arg.slice("--port=".length);
      if (!/^\d+$/.test(val)) {
        throw new Error(`Invalid value for --port: ${val}`);
      }
      opts.port = Number.parseInt(val, 10);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (opts.port !== null && (opts.port < 1 || opts.port > 65535)) {
    throw new Error(`Port must be between 1 and 65535 (got ${opts.port})`);
  }

  return opts;
}

function getPreferredPort(overridePort) {
  if (overridePort !== null) return overridePort;
  const raw = process.env.KANA_PORT || process.env.PORT || "3000";
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 65535 ? parsed : 3000;
}

function ensureLauncherDir() {
  fs.mkdirSync(LAUNCHER_DIR, { recursive: true });
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function removeFileSafe(filePath) {
  try {
    fs.rmSync(filePath, { force: true });
  } catch {
    // Ignore cleanup errors
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkNodeVersion() {
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  if (!Number.isFinite(major) || major < 18) {
    console.error(
      `[kana] Node.js 22+ is required (found v${process.versions.node}). Please install Node.js 22 LTS from https://nodejs.org.`
    );
    process.exit(1);
  }
  if (major < 20) {
    console.warn(
      `[kana] Warning: Node.js 22+ is recommended (found v${process.versions.node}).`
    );
  } else if (major < 22) {
    console.warn(
      `[kana] Note: Node.js 22+ is recommended (found v${process.versions.node}).`
    );
  }
}

function bootstrapEnvLocal() {
  const envPath = path.join(REPO_ROOT, ".env.local");
  const examplePath = path.join(REPO_ROOT, ".env.local.example");

  if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envPath);
    console.log(
      "[kana] Created .env.local from .env.local.example — add your GEMINI_API_KEY in .env.local to enable Kana AI reviews."
    );
    return;
  }

  try {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      if (content.includes("your_gemini_api_key_here")) {
        console.log(
          "[kana] Tip: .env.local still has the placeholder GEMINI_API_KEY. Update it whenever you're ready to run Kana reviews."
        );
      }
    }
  } catch {
    // Non-blocking tip
  }
}

async function checkKanaHealth(port, timeoutMs = 1200) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.ok === true && data.app === "kana-quant") {
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

async function findRunningKana(preferredPort, { scanFallback = false } = {}) {
  const state = readJsonSafe(STATE_FILE);
  if (state && Number.isInteger(state.port)) {
    const health = await checkKanaHealth(state.port, 1200);
    if (health) {
      return {
        port: state.port,
        pid: Number.isInteger(state.pid) ? state.pid : health.pid,
        healthPid: health.pid ?? null,
        mode: state.mode || "start",
        startedAt: state.startedAt || null,
        fromStateFile: true,
      };
    }
    removeFileSafe(STATE_FILE);
  }

  const maxOffset = scanFallback ? 10 : 0;
  for (let offset = 0; offset <= maxOffset; offset += 1) {
    const port = preferredPort + offset;
    if (port > 65535) break;
    const health = await checkKanaHealth(port, offset === 0 ? 1200 : 400);
    if (health) {
      return {
        port,
        pid: health.pid ?? null,
        healthPid: health.pid ?? null,
        mode: "external",
        startedAt: null,
        fromStateFile: false,
      };
    }
  }

  return null;
}

function killPidTreeWindows(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
    stdio: "ignore",
    windowsHide: true,
  });
}

function signalPosixPidOrGroup(pid, signal) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    process.kill(-pid, signal);
    return;
  } catch {
    // Not a process group leader; fall back to direct PID
  }
  try {
    process.kill(pid, signal);
  } catch {
    // Already exited
  }
}

async function stopRunningKana(preferredPort) {
  const state = readJsonSafe(STATE_FILE);
  const running = await findRunningKana(preferredPort, { scanFallback: true });

  const pids = new Set();
  if (state?.pid && Number.isInteger(state.pid)) pids.add(state.pid);
  if (state?.healthPid && Number.isInteger(state.healthPid)) pids.add(state.healthPid);
  if (running?.pid && Number.isInteger(running.pid)) pids.add(running.pid);
  if (running?.healthPid && Number.isInteger(running.healthPid)) pids.add(running.healthPid);

  if (pids.size === 0) {
    removeFileSafe(STATE_FILE);
    removeFileSafe(LOCK_FILE);
    return false;
  }

  if (process.platform === "win32") {
    for (const pid of pids) {
      killPidTreeWindows(pid);
    }
  } else {
    for (const pid of pids) {
      signalPosixPidOrGroup(pid, "SIGTERM");
    }

    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const anyAlive = [...pids].some((pid) => isPidAlive(pid));
      if (!anyAlive) break;
      await sleep(100);
    }

    for (const pid of pids) {
      if (isPidAlive(pid)) {
        signalPosixPidOrGroup(pid, "SIGKILL");
      }
    }
  }

  removeFileSafe(STATE_FILE);
  removeFileSafe(LOCK_FILE);
  return true;
}

function openBrowser(url) {
  try {
    if (process.platform === "darwin") {
      const child = spawn("open", [url], { stdio: "ignore", detached: true });
      child.unref();
    } else if (process.platform === "win32") {
      const child = spawn("cmd.exe", ["/c", "start", "", url], {
        stdio: "ignore",
        detached: true,
        windowsHide: true,
      });
      child.unref();
    } else {
      const child = spawn("xdg-open", [url], { stdio: "ignore", detached: true });
      child.unref();
    }
  } catch (err) {
    console.warn(`[kana] Could not open browser automatically: ${err?.message || err}`);
  }
}

function postMacNotification(message, title = "Kana") {
  if (process.platform !== "darwin") return;
  try {
    const safeMsg = message.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const safeTitle = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const child = spawn(
      "osascript",
      ["-e", `display notification "${safeMsg}" with title "${safeTitle}"`],
      { stdio: "ignore", detached: true }
    );
    child.unref();
  } catch {
    // Best-effort notification
  }
}

function prepareLogFile() {
  ensureLauncherDir();
  try {
    if (fs.existsSync(LOG_FILE)) {
      const stat = fs.statSync(LOG_FILE);
      if (stat.size > MAX_LOG_BYTES) {
        fs.truncateSync(LOG_FILE, 0);
      }
    }
  } catch {
    // Ignore rotation errors
  }
}

function appendLogLine(line) {
  try {
    ensureLauncherDir();
    fs.appendFileSync(LOG_FILE, `${line}\n`, "utf8");
  } catch {
    // Ignore log errors
  }
}

function readLogTail(maxLines = 25) {
  try {
    if (!fs.existsSync(LOG_FILE)) return "";
    const lines = fs.readFileSync(LOG_FILE, "utf8").trim().split(/\r?\n/);
    return lines.slice(-maxLines).join("\n");
  } catch {
    return "";
  }
}

function runCommandLogged(command, args, { detachLog, label }) {
  if (!detachLog) {
    const res = spawnSync(command, args, {
      cwd: REPO_ROOT,
      stdio: "inherit",
      windowsHide: true,
    });
    if (res.error) {
      throw res.error;
    }
    if (res.status !== 0) {
      throw new Error(`${label} failed with exit code ${res.status ?? 1}.`);
    }
    return;
  }

  prepareLogFile();
  appendLogLine(`\n=== [${new Date().toISOString()}] ${label} ===`);
  const logFd = fs.openSync(LOG_FILE, "a");
  try {
    const res = spawnSync(command, args, {
      cwd: REPO_ROOT,
      stdio: ["ignore", logFd, logFd],
      windowsHide: true,
    });
    if (res.error) {
      throw res.error;
    }
    if (res.status !== 0) {
      throw new Error(
        `${label} failed with exit code ${res.status ?? 1}. See ${LOG_FILE} for details.`
      );
    }
  } finally {
    fs.closeSync(logFd);
  }
}

function ensureDependencies({ detachLog }) {
  if (fs.existsSync(NEXT_BIN)) return;
  console.log("[kana] Installing dependencies (npm install)...");
  if (detachLog) {
    postMacNotification("Installing Kana dependencies (first-time setup)...");
  }
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  runCommandLogged(npmCmd, ["install"], {
    detachLog,
    label: "npm install",
  });
}

function getLatestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;

  let latest = stat.mtimeMs;
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".DS_Store" || entry.name === "node_modules") continue;
    const full = path.join(targetPath, entry.name);
    const childMtime = entry.isDirectory()
      ? getLatestMtimeMs(full)
      : fs.statSync(full).mtimeMs;
    if (childMtime > latest) latest = childMtime;
  }
  return latest;
}

function needsProductionBuild(forceRebuild) {
  if (forceRebuild) return true;

  const requiredArtifacts = [
    path.join(REPO_ROOT, ".next", "BUILD_ID"),
    path.join(REPO_ROOT, ".next", "routes-manifest.json"),
    path.join(REPO_ROOT, ".next", "prerender-manifest.json"),
  ];
  for (const artifact of requiredArtifacts) {
    if (!fs.existsSync(artifact)) return true;
  }

  const buildMtime = fs.statSync(requiredArtifacts[0]).mtimeMs;
  const trackedInputs = [
    "package.json",
    "package-lock.json",
    "next.config.ts",
    "next.config.mjs",
    "tsconfig.json",
    "postcss.config.mjs",
    "app",
    "components",
    "lib",
    "public",
  ];

  for (const rel of trackedInputs) {
    const full = path.join(REPO_ROOT, rel);
    if (getLatestMtimeMs(full) > buildMtime) {
      return true;
    }
  }

  return false;
}

function ensureProductionBuild({ forceRebuild, detachLog }) {
  if (!needsProductionBuild(forceRebuild)) return;
  console.log("[kana] Building production bundle...");
  if (detachLog) {
    postMacNotification("Building Kana (one-time or after code update)...");
  }
  runCommandLogged(process.execPath, [NEXT_BIN, "build"], {
    detachLog,
    label: "next build",
  });
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "127.0.0.1", port }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function selectPortOrExisting(preferredPort, allowReuse) {
  for (let offset = 0; offset <= 20; offset += 1) {
    const port = preferredPort + offset;
    if (port > 65535) break;

    if (allowReuse) {
      const health = await checkKanaHealth(port, 400);
      if (health) {
        return { port, existingHealth: health };
      }
    }

    const free = await isPortAvailable(port);
    if (free) {
      return { port, existingHealth: null };
    }
  }

  throw new Error(
    `No available port found in range ${preferredPort}-${Math.min(65535, preferredPort + 20)}.`
  );
}

async function acquireStartupLock(preferredPort) {
  ensureLauncherDir();

  const existing = readJsonSafe(LOCK_FILE);
  if (existing && Number.isInteger(existing.pid) && existing.pid !== process.pid) {
    const ageMs = Date.now() - (existing.startedAtMs || 0);
    if (isPidAlive(existing.pid) && ageMs >= 0 && ageMs < LOCK_STALE_MS) {
      console.log("[kana] Another Kana launch is already in progress; waiting...");
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const running = await findRunningKana(preferredPort, { scanFallback: true });
        if (running) {
          return { acquired: false, running };
        }
        const currentLock = readJsonSafe(LOCK_FILE);
        if (!currentLock || !isPidAlive(currentLock.pid)) {
          break;
        }
        await sleep(300);
      }
    }
  }

  fs.writeFileSync(
    LOCK_FILE,
    JSON.stringify({ pid: process.pid, startedAtMs: Date.now() }),
    "utf8"
  );
  return { acquired: true, running: null };
}

function writeServerState(state) {
  ensureLauncherDir();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

async function startDetached({ port, mode, noOpen }) {
  prepareLogFile();
  appendLogLine(
    `\n=== [${new Date().toISOString()}] Starting Kana (${mode}) on http://localhost:${port} ===`
  );
  const logFd = fs.openSync(LOG_FILE, "a");

  let child;
  try {
    child = spawn(
      process.execPath,
      [NEXT_BIN, mode, "-H", "127.0.0.1", "-p", String(port)],
      {
        cwd: REPO_ROOT,
        detached: true,
        stdio: ["ignore", logFd, logFd],
        windowsHide: true,
      }
    );
    child.unref();
  } finally {
    fs.closeSync(logFd);
  }

  const deadline = Date.now() + 30_000;
  let health = null;
  while (Date.now() < deadline) {
    if (!isPidAlive(child.pid)) {
      const tail = readLogTail(25);
      throw new Error(
        `Kana server exited prematurely.\n${tail ? `Recent log output:\n${tail}` : `Check ${LOG_FILE}`}`
      );
    }
    health = await checkKanaHealth(port, 500);
    if (health) break;
    await sleep(250);
  }

  if (!health) {
    const tail = readLogTail(25);
    throw new Error(
      `Timed out waiting for Kana to respond on http://localhost:${port}.\n${
        tail ? `Recent log output:\n${tail}` : `Check ${LOG_FILE}`
      }`
    );
  }

  writeServerState({
    pid: child.pid,
    healthPid: health.pid ?? child.pid,
    port,
    mode,
    startedAt: new Date().toISOString(),
  });
  removeFileSafe(LOCK_FILE);

  const url = `http://localhost:${port}`;
  console.log(`[kana] Running at ${url} (PID ${child.pid}, mode: ${mode})`);
  console.log(`[kana] Logs: ${LOG_FILE}`);

  if (!noOpen) {
    openBrowser(url);
  }
}

async function startForeground({ port, mode, noOpen }) {
  const child = spawn(
    process.execPath,
    [NEXT_BIN, mode, "-H", "127.0.0.1", "-p", String(port)],
    {
      cwd: REPO_ROOT,
      stdio: "inherit",
      windowsHide: true,
    }
  );

  const cleanupState = () => {
    const state = readJsonSafe(STATE_FILE);
    if (state && state.pid === child.pid) {
      removeFileSafe(STATE_FILE);
    }
    removeFileSafe(LOCK_FILE);
  };

  let stopping = false;
  const forwardSignal = (sig) => {
    if (stopping) return;
    stopping = true;
    cleanupState();
    try {
      child.kill(sig);
    } catch {
      // Child already gone
    }
  };

  process.on("SIGINT", () => forwardSignal("SIGINT"));
  process.on("SIGTERM", () => forwardSignal("SIGTERM"));

  const childExitPromise = new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      cleanupState();
      if (typeof code === "number") resolve(code);
      else if (signal) resolve(1);
      else resolve(0);
    });
    child.once("error", (err) => {
      cleanupState();
      console.error(`[kana] Failed to start Next.js: ${err.message}`);
      resolve(1);
    });
  });

  // Poll health in parallel while child runs
  (async () => {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline && !stopping) {
      if (!isPidAlive(child.pid)) return;
      const health = await checkKanaHealth(port, 500);
      if (health) {
        writeServerState({
          pid: child.pid,
          healthPid: health.pid ?? child.pid,
          port,
          mode,
          startedAt: new Date().toISOString(),
        });
        removeFileSafe(LOCK_FILE);

        const url = `http://localhost:${port}`;
        console.log(`\n[kana] Kana is running at ${url} — Press Ctrl+C to stop.\n`);
        if (!noOpen) {
          openBrowser(url);
        }
        return;
      }
      await sleep(250);
    }
  })();

  const exitCode = await childExitPromise;
  process.exit(exitCode);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  checkNodeVersion();
  const preferredPort = getPreferredPort(opts.port);

  if (opts.status) {
    const running = await findRunningKana(preferredPort, { scanFallback: true });
    if (running) {
      console.log(
        `Kana is running at http://localhost:${running.port} (PID ${running.pid}, mode: ${running.mode})`
      );
      process.exit(0);
    }
    console.log("Kana is not running.");
    process.exit(1);
  }

  if (opts.stop) {
    const stopped = await stopRunningKana(preferredPort);
    if (stopped) {
      console.log("Stopped Kana server.");
    } else {
      console.log("Kana is not running.");
    }
    return;
  }

  bootstrapEnvLocal();

  if (opts.rebuild) {
    const existing = await findRunningKana(preferredPort, { scanFallback: true });
    if (existing) {
      console.log("[kana] Stopping running Kana instance before rebuilding...");
      await stopRunningKana(preferredPort);
    }
  } else {
    const existing = await findRunningKana(preferredPort, { scanFallback: true });
    if (existing) {
      const url = `http://localhost:${existing.port}`;
      console.log(
        `[kana] Kana is already running at ${url} (PID ${existing.pid}, mode: ${existing.mode}).`
      );
      if (!opts.noOpen) {
        openBrowser(url);
      }
      return;
    }
  }

  const lock = await acquireStartupLock(preferredPort);
  if (!lock.acquired && lock.running) {
    const url = `http://localhost:${lock.running.port}`;
    console.log(`[kana] Kana is now running at ${url}.`);
    if (!opts.noOpen) {
      openBrowser(url);
    }
    return;
  }

  try {
    ensureDependencies({ detachLog: opts.detach });

    if (!opts.dev) {
      ensureProductionBuild({
        forceRebuild: opts.rebuild,
        detachLog: opts.detach,
      });
    }

    const { port, existingHealth } = await selectPortOrExisting(
      preferredPort,
      !opts.rebuild
    );

    if (existingHealth) {
      const url = `http://localhost:${port}`;
      console.log(`[kana] Kana is already running at ${url}.`);
      removeFileSafe(LOCK_FILE);
      if (!opts.noOpen) {
        openBrowser(url);
      }
      return;
    }

    const mode = opts.dev ? "dev" : "start";
    if (opts.detach) {
      await startDetached({ port, mode, noOpen: opts.noOpen });
    } else {
      await startForeground({ port, mode, noOpen: opts.noOpen });
    }
  } catch (err) {
    removeFileSafe(LOCK_FILE);
    throw err;
  }
}

main().catch((err) => {
  removeFileSafe(LOCK_FILE);
  console.error(`[kana] Error: ${err?.message || err}`);
  process.exit(1);
});
