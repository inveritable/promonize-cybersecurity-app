#!/usr/bin/env node
/**
 * Verify RevenueCat env vars and webhook route readiness.
 * Usage: node scripts/check-revenuecat-config.mjs
 */
import "dotenv/config";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const mobileEnvPath = resolve(__dirname, "../../mobile/.env");

function readMobileEnv(key) {
  if (!existsSync(mobileEnvPath)) return "";
  const text = readFileSync(mobileEnvPath, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() === key) {
      return trimmed.slice(eq + 1).trim();
    }
  }
  return "";
}

const report = {
  backend: {
    REVENUECAT_SECRET_API_KEY: Boolean(process.env.REVENUECAT_SECRET_API_KEY?.trim()),
    REVENUECAT_WEBHOOK_AUTH: Boolean(process.env.REVENUECAT_WEBHOOK_AUTH?.trim()),
    DATABASE_URL: Boolean(process.env.DATABASE_URL?.trim()),
  },
  mobile: {
    EXPO_PUBLIC_REVENUECAT_ANDROID_KEY: Boolean(readMobileEnv("EXPO_PUBLIC_REVENUECAT_ANDROID_KEY")),
    EXPO_PUBLIC_REVENUECAT_IOS_KEY: Boolean(readMobileEnv("EXPO_PUBLIC_REVENUECAT_IOS_KEY")),
    EXPO_PUBLIC_ALLOW_SIMULATED_BILLING: readMobileEnv("EXPO_PUBLIC_ALLOW_SIMULATED_BILLING") === "true",
  },
  ready: false,
  notes: [],
};

if (!report.backend.DATABASE_URL) {
  report.notes.push("DATABASE_URL required for webhook → entitlements upsert");
}
if (!report.mobile.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY && !report.mobile.EXPO_PUBLIC_ALLOW_SIMULATED_BILLING) {
  report.notes.push("Add EXPO_PUBLIC_REVENUECAT_ANDROID_KEY (test_…) or EXPO_PUBLIC_ALLOW_SIMULATED_BILLING=true for dev");
}
if (!report.backend.REVENUECAT_WEBHOOK_AUTH) {
  report.notes.push("Set REVENUECAT_WEBHOOK_AUTH and match Authorization header in RevenueCat webhook");
}
if (!report.backend.REVENUECAT_SECRET_API_KEY) {
  report.notes.push("REVENUECAT_SECRET_API_KEY optional but recommended for authoritative subscriber fetch");
}

report.ready =
  report.backend.DATABASE_URL &&
  report.mobile.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY &&
  report.backend.REVENUECAT_WEBHOOK_AUTH;

console.log(JSON.stringify(report, null, 2));
process.exit(report.ready ? 0 : 1);
