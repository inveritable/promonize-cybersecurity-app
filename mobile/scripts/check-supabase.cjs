#!/usr/bin/env node
/**
 * Verifies Supabase env vars and that the project URL is reachable.
 * Usage: node scripts/check-supabase.cjs
 */
const fs = require("fs");
const path = require("path");
const dns = require("dns/promises");

const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const url =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";
const key =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function main() {
  if (!url || !key) {
    fail(
      "Missing Supabase env vars. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env",
    );
  }

  let hostname;
  try {
    hostname = new URL(url).hostname;
  } catch {
    fail(`Invalid EXPO_PUBLIC_SUPABASE_URL: ${url}`);
  }

  console.log(`Checking DNS for ${hostname}...`);
  try {
    await dns.lookup(hostname);
    console.log("DNS: OK");
  } catch (error) {
    fail(
      `${hostname} does not resolve (${error.code || error.message}). ` +
        "The Supabase project may be deleted, paused, or the URL is wrong. " +
        "Open https://supabase.com/dashboard, confirm the project exists, and copy Settings → API → Project URL.",
    );
  }

  const healthUrl = `${url.replace(/\/$/, "")}/auth/v1/health`;
  console.log(`Checking ${healthUrl}...`);
  const response = await fetch(healthUrl, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    fail(`Auth health returned HTTP ${response.status}. Check your anon/publishable key.`);
  }

  console.log("Auth health: OK");
  console.log("Supabase connection looks good. Restart Expo if you changed .env recently: npx expo start --clear");
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
