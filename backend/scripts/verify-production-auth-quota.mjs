#!/usr/bin/env node
/**
 * Smoke-test production API auth + assistant quota wiring.
 * Usage: node scripts/verify-production-auth-quota.mjs [baseUrl]
 */
const base = (process.argv[2] || process.env.EXPO_PUBLIC_API_BASE_URL || "https://api.promonize.com").replace(/\/$/, "");
const ua = "PromonizeHealthCheck/1.0";

async function probe(label, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": ua, ...(init.headers || {}) },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 200);
  }
  return { label, status: res.status, body };
}

const results = [];

results.push(await probe("health/db", `${base}/health/db`));
results.push(
  await probe("chat no auth", `${base}/scan/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "hello" }),
  }),
);
results.push(
  await probe("assistant no auth", `${base}/scan/assistant`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "why?", scan: { id: "x", verdict: "Safe", riskPercentage: 10 } }),
  }),
);
results.push(
  await probe("scan text no auth", `${base}/scan/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "test message" }),
  }),
);

const report = {
  base,
  checks: results,
  authConfigured:
    results.some((r) => r.label.includes("no auth") && r.status === 401) ||
    results.some((r) => r.label.includes("no auth") && r.body?.error === "Authentication required"),
  healthOk: results.find((r) => r.label === "health/db")?.status === 200,
};

console.log(JSON.stringify(report, null, 2));
process.exit(report.authConfigured && report.healthOk ? 0 : 1);
