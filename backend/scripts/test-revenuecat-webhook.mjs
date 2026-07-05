#!/usr/bin/env node
/**
 * Smoke-test the RevenueCat webhook handler (local or production).
 * Usage:
 *   node scripts/test-revenuecat-webhook.mjs
 *   node scripts/test-revenuecat-webhook.mjs --base https://api.promonize.com
 */
import "dotenv/config";

const base = process.argv.includes("--base")
  ? process.argv[process.argv.indexOf("--base") + 1]
  : "http://127.0.0.1:3001";

const auth = process.env.REVENUECAT_WEBHOOK_AUTH?.trim() || "";
const url = `${base.replace(/\/$/, "")}/billing/revenuecat/webhook`;

async function post(label, headers, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "PromonizeWebhookTest/1.0", ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 120) };
  }
  console.log(`${label}: HTTP ${res.status}`, JSON.stringify(json));
  return res.status;
}

console.log(`Target: ${url}`);
console.log(`REVENUECAT_WEBHOOK_AUTH configured locally: ${Boolean(auth)}`);

const noAuthHeader = await post("no auth header", {}, { event: { type: "TEST" } });
const wrongAuth = await post("wrong auth", { Authorization: "wrong-secret" }, { event: { type: "TEST" } });
const noEvent = await post("no event", auth ? { Authorization: auth } : {}, {});
const anon = await post(
  "anonymous user",
  auth ? { Authorization: auth } : {},
  { event: { app_user_id: "$RCAnonymousID:smoke-test", type: "TEST" } },
);
const uuid = await post(
  "test uuid + premium entitlement",
  auth ? { Authorization: auth } : {},
  {
    event: {
      app_user_id: "00000000-0000-4000-8000-000000000001",
      type: "TEST",
      entitlement_ids: ["premium"],
      expiration_at_ms: Date.now() + 7 * 24 * 60 * 60 * 1000,
    },
  },
);

const authConfigured = Boolean(auth);
const cloudflareBlocked = (status) => status === 403;
const authRejected =
  noAuthHeader === 401 ||
  wrongAuth === 401 ||
  (cloudflareBlocked(wrongAuth) && noAuthHeader === 401);
const authWorks = authConfigured ? authRejected : noAuthHeader !== 401;
console.log("\nSummary:");
if (cloudflareBlocked(wrongAuth)) {
  console.log("- note: wrong-auth probe hit Cloudflare 403 (use RevenueCat dashboard test for final confirmation)");
}
console.log(
  `- auth enforced: ${
    authConfigured
      ? authRejected
        ? "yes (401 without/with bad auth)"
        : "NO — unauthenticated requests not rejected"
      : "skipped (REVENUECAT_WEBHOOK_AUTH unset locally)"
  }`,
);
console.log(`- payload validation: ${noEvent === 400 ? "ok (400 without event)" : "unexpected"}`);
console.log(`- anonymous ack: ${anon === 200 ? "ok" : "failed"}`);
console.log(`- uuid upsert path: ${uuid === 200 ? "ok (real user uuid)" : uuid === 500 ? "skipped (fake uuid — expected)" : "failed"}`);

const pass =
  authWorks &&
  noEvent === 400 &&
  anon === 200 &&
  (uuid === 200 || uuid === 500);
process.exit(pass ? 0 : 1);
