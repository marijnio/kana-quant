#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const LAUNCHER_DIR = path.join(REPO_ROOT, "data", ".launcher");
const PNG_512_PATH = path.join(REPO_ROOT, "public", "icons", "icon-512.png");
const PNG_192_PATH = path.join(REPO_ROOT, "public", "icons", "icon-192.png");

function printHelp() {
  console.log(`Kana Shortcut Installer

Usage:
  node scripts/install-shortcut.mjs [options]

Options:
  --uninstall         Remove installed Kana shortcut(s) and helper files
  --desktop           (macOS) Also place a Kana.app symlink on ~/Desktop
  --no-desktop        (Windows) Create Start Menu shortcut only (skip Desktop)
  --dir <path>        (macOS) Target Applications folder (default: ~/Applications)
  --write-ico <path>  Generate Windows .ico file to <path> and exit
  -h, --help          Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    uninstall: false,
    desktop: false,
    noDesktop: false,
    dir: null,
    writeIco: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--uninstall") {
      opts.uninstall = true;
    } else if (arg === "--desktop") {
      opts.desktop = true;
    } else if (arg === "--no-desktop") {
      opts.noDesktop = true;
    } else if (arg === "--dir") {
      const next = argv[i + 1];
      if (!next) throw new Error("Missing value for --dir");
      opts.dir = path.resolve(next);
      i += 1;
    } else if (arg.startsWith("--dir=")) {
      opts.dir = path.resolve(arg.slice("--dir=".length));
    } else if (arg === "--write-ico") {
      const next = argv[i + 1];
      if (!next) throw new Error("Missing value for --write-ico");
      opts.writeIco = path.resolve(next);
      i += 1;
    } else if (arg.startsWith("--write-ico=")) {
      opts.writeIco = path.resolve(arg.slice("--write-ico=".length));
    } else if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function shSingleQuote(str) {
  return `'${str.replace(/'/g, "'\\''")}'`;
}

function vbsEscape(str) {
  return str.replace(/"/g, '""');
}

function psSingleQuote(str) {
  return `'${str.replace(/'/g, "''")}'`;
}

/**
 * Builds a single-entry PNG-compressed Windows .ico from a PNG file.
 * Reads actual width and height from the PNG IHDR chunk.
 */
function buildWindowsIco(pngPath, outPath) {
  const png = fs.readFileSync(pngPath);
  const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error(`Invalid PNG file: ${pngPath}`);
  }

  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const icoWidth = width >= 256 ? 0 : width;
  const icoHeight = height >= 256 ? 0 : height;

  const header = Buffer.alloc(22);
  // ICONDIR (6 bytes)
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = icon
  header.writeUInt16LE(1, 4); // image count
  // ICONDIRENTRY (16 bytes)
  header.writeUInt8(icoWidth, 6);
  header.writeUInt8(icoHeight, 7);
  header.writeUInt8(0, 8); // color palette count
  header.writeUInt8(0, 9); // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14); // image data size
  header.writeUInt32LE(22, 18); // offset of image data

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([header, png]));
}

function generateMacIcns(pngPath, outIcnsPath) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kana-iconset-"));
  const iconsetDir = path.join(tempRoot, "Kana.iconset");
  fs.mkdirSync(iconsetDir, { recursive: true });

  const specs = [
    [16, "icon_16x16.png"],
    [32, "icon_16x16@2x.png"],
    [32, "icon_32x32.png"],
    [64, "icon_32x32@2x.png"],
    [128, "icon_128x128.png"],
    [256, "icon_128x128@2x.png"],
    [256, "icon_256x256.png"],
    [512, "icon_256x256@2x.png"],
    [512, "icon_512x512.png"],
  ];

  try {
    for (const [size, filename] of specs) {
      const dest = path.join(iconsetDir, filename);
      const res = spawnSync(
        "/usr/bin/sips",
        ["-z", String(size), String(size), pngPath, "--out", dest],
        { stdio: "pipe" }
      );
      if (res.status !== 0) {
        throw new Error(
          `sips failed generating ${filename}: ${res.stderr?.toString() || res.status}`
        );
      }
    }

    const iconutilRes = spawnSync(
      "/usr/bin/iconutil",
      ["-c", "icns", iconsetDir, "-o", outIcnsPath],
      { stdio: "pipe" }
    );
    if (iconutilRes.status !== 0) {
      throw new Error(
        `iconutil failed: ${iconutilRes.stderr?.toString() || iconutilRes.status}`
      );
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function readPackageVersion() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")
    );
    return pkg.version || "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function installMacShortcut(opts) {
  const targetDir = opts.dir || path.join(os.homedir(), "Applications");
  const appPath = path.join(targetDir, "Kana.app");
  const desktopLinkPath = path.join(os.homedir(), "Desktop", "Kana.app");

  if (opts.uninstall) {
    if (fs.existsSync(appPath)) {
      fs.rmSync(appPath, { recursive: true, force: true });
      console.log(`[kana] Removed ${appPath}`);
    } else {
      console.log(`[kana] No app bundle found at ${appPath}`);
    }

    try {
      const stat = fs.lstatSync(desktopLinkPath);
      if (stat.isSymbolicLink()) {
        const target = fs.readlinkSync(desktopLinkPath);
        if (path.resolve(path.dirname(desktopLinkPath), target) === appPath) {
          fs.unlinkSync(desktopLinkPath);
          console.log(`[kana] Removed Desktop symlink ${desktopLinkPath}`);
        }
      }
    } catch {
      // No Desktop symlink
    }
    return;
  }

  const contentsDir = path.join(appPath, "Contents");
  const macOsDir = path.join(contentsDir, "MacOS");
  const resourcesDir = path.join(contentsDir, "Resources");

  fs.mkdirSync(macOsDir, { recursive: true });
  fs.mkdirSync(resourcesDir, { recursive: true });

  const icnsPath = path.join(resourcesDir, "AppIcon.icns");
  generateMacIcns(PNG_512_PATH, icnsPath);

  const version = readPackageVersion();
  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Kana</string>
  <key>CFBundleDisplayName</key>
  <string>Kana</string>
  <key>CFBundleIdentifier</key>
  <string>com.kana-quant.launcher</string>
  <key>CFBundleVersion</key>
  <string>${version}</string>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>Kana</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`;
  fs.writeFileSync(path.join(contentsDir, "Info.plist"), infoPlist, "utf8");

  const execScript = `#!/bin/bash
set -u

REPO_ROOT=${shSingleQuote(REPO_ROOT)}
PINNED_NODE=${shSingleQuote(process.execPath)}

show_alert() {
  local msg="$1"
  /usr/bin/osascript -e "display alert \\"Kana Launcher\\" message \\"$msg\\" as critical" >/dev/null 2>&1 || true
}

resolve_node() {
  if [ -n "$PINNED_NODE" ] && [ -x "$PINNED_NODE" ]; then
    printf '%s' "$PINNED_NODE"
    return 0
  fi

  local candidate=""
  for dir in /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME/.fnm/current/bin" "$HOME/.asdf/shims" "$HOME/.local/share/mise/shims"; do
    if [ -x "$dir/node" ]; then
      printf '%s' "$dir/node"
      return 0
    fi
  done

  if [ -d "$HOME/.nvm/versions/node" ]; then
    local nvm_latest
    nvm_latest=$(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V | tail -n 1)
    if [ -n "$nvm_latest" ] && [ -x "$nvm_latest/node" ]; then
      printf '%s' "$nvm_latest/node"
      return 0
    fi
  fi

  candidate=$(command -v node 2>/dev/null || true)
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then
    printf '%s' "$candidate"
    return 0
  fi

  return 1
}

if [ ! -f "$REPO_ROOT/scripts/launch.mjs" ]; then
  show_alert "Could not find Kana workspace at $REPO_ROOT."
  exit 1
fi

NODE_BIN=$(resolve_node || true)
if [ -z "$NODE_BIN" ]; then
  show_alert "Node.js 22+ was not found. Please install Node.js from https://nodejs.org and re-run npm run install-shortcut."
  exit 1
fi

NODE_DIR=$(dirname "$NODE_BIN")
export PATH="$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:$PATH"

OUTPUT=$("$NODE_BIN" "$REPO_ROOT/scripts/launch.mjs" --detach 2>&1)
STATUS=$?
if [ $STATUS -ne 0 ]; then
  show_alert "Failed to start Kana. Check data/.launcher/kana.log for details."
  exit $STATUS
fi
`;

  const execPath = path.join(macOsDir, "Kana");
  fs.writeFileSync(execPath, execScript, { encoding: "utf8", mode: 0o755 });
  fs.chmodSync(execPath, 0o755);

  spawnSync("/usr/bin/touch", [appPath], { stdio: "ignore" });

  console.log(`[kana] Installed macOS app bundle: ${appPath}`);
  console.log(
    "[kana] You can now launch Kana from Spotlight (Cmd+Space -> Kana), Finder, or drag it into your Dock."
  );

  if (opts.desktop) {
    try {
      if (fs.existsSync(desktopLinkPath) || fs.lstatSync(desktopLinkPath)) {
        fs.rmSync(desktopLinkPath, { recursive: true, force: true });
      }
    } catch {
      // Does not exist
    }
    fs.symlinkSync(appPath, desktopLinkPath);
    console.log(`[kana] Created Desktop symlink: ${desktopLinkPath}`);
  }
}

function getWindowsShortcutPaths() {
  const appData =
    process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  const userProfile = process.env.USERPROFILE || os.homedir();
  const startMenuShortcut = path.join(
    appData,
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Kana.lnk"
  );
  const desktopShortcut = path.join(userProfile, "Desktop", "Kana.lnk");
  return { startMenuShortcut, desktopShortcut };
}

function installWindowsShortcut(opts) {
  const icoPath = path.join(LAUNCHER_DIR, "kana.ico");
  const vbsPath = path.join(LAUNCHER_DIR, "launch-kana-silent.vbs");
  const { startMenuShortcut, desktopShortcut } = getWindowsShortcutPaths();

  if (opts.uninstall) {
    for (const file of [startMenuShortcut, desktopShortcut, vbsPath, icoPath]) {
      if (fs.existsSync(file)) {
        fs.rmSync(file, { force: true });
        console.log(`[kana] Removed ${file}`);
      }
    }
    return;
  }

  fs.mkdirSync(LAUNCHER_DIR, { recursive: true });
  buildWindowsIco(PNG_192_PATH, icoPath);

  const launchScriptPath = path.join(REPO_ROOT, "scripts", "launch.mjs");
  const logRelHint = "data\\.launcher\\kana.log";
  const vbsLines = [
    'Option Explicit',
    'Dim shell, fso, pinnedNode, nodeCmd, cmd, exitCode',
    'Set shell = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    `shell.CurrentDirectory = "${vbsEscape(REPO_ROOT)}"`,
    `pinnedNode = "${vbsEscape(process.execPath)}"`,
    'If fso.FileExists(pinnedNode) Then',
    '  nodeCmd = """" & pinnedNode & """"',
    'Else',
    '  nodeCmd = "node"',
    'End If',
    `cmd = nodeCmd & " ""${vbsEscape(launchScriptPath)}"" --detach"`,
    'exitCode = shell.Run(cmd, 0, True)',
    'If exitCode <> 0 Then',
    `  MsgBox "Failed to start Kana (exit code " & exitCode & ")." & vbCrLf & vbCrLf & "Check ${logRelHint} for details, or run Launch Kana.bat to see console output.", vbCritical, "Kana Launcher"`,
    'End If',
    'WScript.Quit exitCode',
    '',
  ];
  fs.writeFileSync(vbsPath, vbsLines.join("\r\n"), "utf8");

  const targets = [startMenuShortcut];
  if (!opts.noDesktop) {
    targets.push(desktopShortcut);
  }

  const psCommands = [
    "$WshShell = New-Object -ComObject WScript.Shell",
    ...targets.flatMap((lnkPath) => [
      `$Shortcut = $WshShell.CreateShortcut(${psSingleQuote(lnkPath)})`,
      '$Shortcut.TargetPath = "wscript.exe"',
      `$Shortcut.Arguments = ${psSingleQuote(`//nologo "${vbsPath}"`)}`,
      `$Shortcut.WorkingDirectory = ${psSingleQuote(REPO_ROOT)}`,
      `$Shortcut.IconLocation = ${psSingleQuote(`${icoPath},0`)}`,
      '$Shortcut.Description = "Launch Kana — Local AI Trading Execution Coach"',
      "$Shortcut.Save()",
    ]),
  ].join("; ");

  const psRes = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", psCommands],
    { stdio: "pipe", windowsHide: true }
  );

  if (psRes.status !== 0) {
    const errText =
      psRes.stderr?.toString().trim() ||
      psRes.stdout?.toString().trim() ||
      `exit code ${psRes.status}`;
    throw new Error(`Failed to create Windows shortcuts: ${errText}`);
  }

  console.log(`[kana] Installed Start Menu shortcut: ${startMenuShortcut}`);
  if (!opts.noDesktop) {
    console.log(`[kana] Installed Desktop shortcut: ${desktopShortcut}`);
  }
  console.log(
    "[kana] You can now launch Kana from the Start Menu, Desktop, or pin it to your Taskbar."
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.writeIco) {
    buildWindowsIco(PNG_192_PATH, opts.writeIco);
    console.log(`[kana] Wrote Windows icon: ${opts.writeIco}`);
    return;
  }

  if (process.platform === "darwin") {
    installMacShortcut(opts);
  } else if (process.platform === "win32") {
    installWindowsShortcut(opts);
  } else {
    throw new Error(
      `Native shortcuts are supported on macOS and Windows (detected: ${process.platform}). Run "npm run launch" directly on this platform.`
    );
  }
}

try {
  main();
} catch (err) {
  console.error(`[kana] Error: ${err?.message || err}`);
  process.exit(1);
}
