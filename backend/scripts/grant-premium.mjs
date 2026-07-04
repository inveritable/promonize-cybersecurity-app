#!/usr/bin/env node
/**
 * Grant premium entitlement to a user by email (dev/admin use).
 * Usage: node scripts/grant-premium.mjs <email>
 */
import "dotenv/config";
import { getPgPool } from "../services/postgres.js";
import { upsertEntitlement } from "../services/entitlementStore.js";

const email = process.argv[2]?.trim();
if (!email) {
  console.error("Usage: node scripts/grant-premium.mjs <email>");
  process.exit(1);
}

const pool = getPgPool();
if (!pool) {
  console.error("DATABASE_URL is not configured");
  process.exit(1);
}

try {
  const userRes = await pool.query(
    "select id, email from auth.users where lower(email) = lower($1::text) limit 1",
    [email],
  );
  if (!userRes.rows.length) {
    console.error(`User not found: ${email}`);
    process.exit(1);
  }

  const { id: userId, email: foundEmail } = userRes.rows[0];
  const periodEnd = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  await upsertEntitlement({
    userId,
    plan: "premium",
    incidentProtection: false,
    premiumTrialEndsAt: null,
    status: "active",
    currentPeriodEndsAt: periodEnd,
    provider: "manual",
    providerCustomerId: "dev-grant",
  });

  const verify = await pool.query(
    "select user_id, plan, status, current_period_ends_at from public.entitlements where user_id = $1",
    [userId],
  );

  console.log(
    JSON.stringify(
      { email: foundEmail, userId, entitlement: verify.rows[0] },
      null,
      2,
    ),
  );
} finally {
  await pool.end();
}
