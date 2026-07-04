/**
 * Runs `expo run:android` with a sensible JAVA_HOME when unset (Gradle needs a JDK).
 * Android Studio installs a JBR; many editors spawn shells without JAVA_HOME.
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const mobileRoot = path.join(__dirname, "..");

function javaBin(home) {
  return path.join(home, "bin", process.platform === "win32" ? "java.exe" : "java");
}

function isValidJavaHome(home) {
  return Boolean(home && fs.existsSync(javaBin(home)));
}

function tryResolveJavaHome() {
  if (isValidJavaHome(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }

  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pfx86 = process.env["ProgramFiles(x86)"] || "";
    const local = process.env.LOCALAPPDATA || "";
    const candidates = [
      path.join(pf, "Android", "Android Studio", "jbr"),
      path.join(pfx86, "Android", "Android Studio", "jbr"),
      path.join(local, "Programs", "Android", "Android Studio", "jbr"),
    ];
    for (const c of candidates) {
      if (isValidJavaHome(c)) return c;
    }
  }

  if (process.platform === "darwin") {
    const candidates = [
      "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
      "/Applications/Android Studio.app/Contents/jbr",
    ];
    for (const c of candidates) {
      if (isValidJavaHome(c)) return c;
    }
  }

  return null;
}

const resolved = tryResolveJavaHome();
if (!resolved) {
  console.error(
    "JAVA_HOME is not set (or invalid) and no Android Studio JBR was found.\n" +
      "Install Android Studio or JDK 17+, then set JAVA_HOME to the JDK root (folder that contains bin/java).",
  );
  process.exit(1);
}

if (process.env.JAVA_HOME !== resolved) {
  process.env.JAVA_HOME = resolved;
  console.log(`Using JAVA_HOME=${resolved}`);
}

const r = spawnSync("npx expo run:android", {
  stdio: "inherit",
  cwd: mobileRoot,
  env: process.env,
  shell: true,
});

process.exit(r.status === null ? 1 : r.status);
