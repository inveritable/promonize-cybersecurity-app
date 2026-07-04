/**
 * Runs `adb reverse` for Metro / Expo ports using the SDK copy of adb,
 * so dev works when platform-tools is not on PATH (common on Windows).
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function sdkRoot() {
  if (process.env.ANDROID_HOME) return process.env.ANDROID_HOME;
  if (process.env.ANDROID_SDK_ROOT) return process.env.ANDROID_SDK_ROOT;
  const local = process.env.LOCALAPPDATA;
  if (local) return path.join(local, "Android", "Sdk");
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, "AppData", "Local", "Android", "Sdk");
  }
  return null;
}

function adbExecutable() {
  const root = sdkRoot();
  if (!root) {
    console.error("adb-reverse: Set ANDROID_HOME or ANDROID_SDK_ROOT, or install the Android SDK.");
    process.exit(1);
  }
  const name = process.platform === "win32" ? "adb.exe" : "adb";
  const adb = path.join(root, "platform-tools", name);
  if (!fs.existsSync(adb)) {
    console.error(`adb-reverse: adb not found at ${adb}`);
    process.exit(1);
  }
  return adb;
}

function listDeviceSerials(adb) {
  const r = spawnSync(adb, ["devices"], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout || "adb devices failed");
    process.exit(r.status || 1);
  }
  const lines = (r.stdout || "").split(/\r?\n/).slice(1);
  const serials = [];
  for (const line of lines) {
    const m = line.trim().match(/^(\S+)\s+device\s*$/);
    if (m) serials.push(m[1]);
  }
  return serials;
}

function main() {
  const adb = adbExecutable();
  const serials = listDeviceSerials(adb);
  if (serials.length === 0) {
    console.warn("adb-reverse: No Android device/emulator connected; skipping reverse.");
    process.exit(0);
  }

  const forwards = [
    ["tcp:8081", "tcp:8081"],
    ["tcp:19000", "tcp:19000"],
    ["tcp:19001", "tcp:19001"],
  ];

  for (const serial of serials) {
    for (const [remote, local] of forwards) {
      const args = ["-s", serial, "reverse", remote, local];
      const r = spawnSync(adb, args, { stdio: "inherit" });
      if (r.status !== 0) {
        process.exit(r.status || 1);
      }
    }
  }
  console.log(`adb-reverse: OK (${serials.join(", ")})`);
}

main();
