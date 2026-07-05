#!/usr/bin/env node
/**
 * Verify Promonize Supabase SQL schemas are deployed.
 * Usage: node scripts/check-supabase-schemas.mjs
 */
import "dotenv/config";
import { getPgPool } from "../services/postgres.js";

const REQUIRED_TABLES = [
  "scan_history",
  "entitlements",
  "households",
  "household_members",
  "assistant_usage_daily",
];

const REQUIRED_FUNCTIONS = [
  "get_effective_entitlement",
  "ensure_household",
  "join_household",
  "leave_household",
  "remove_household_member",
  "get_household",
  "has_active_family",
  "handle_new_user_entitlement",
];

async function tableExists(client, name) {
  const result = await client.query(
    `select exists (
       select 1 from information_schema.tables
       where table_schema = 'public' and table_name = $1
     ) as ok`,
    [name],
  );
  return result.rows[0]?.ok === true;
}

async function functionExists(client, name) {
  const result = await client.query(
    `select exists (
       select 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = $1
     ) as ok`,
    [name],
  );
  return result.rows[0]?.ok === true;
}

async function rlsEnabled(client, table) {
  const result = await client.query(
    `select c.relrowsecurity as rls
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = $1`,
    [table],
  );
  return result.rows[0]?.rls === true;
}

async function main() {
  const pool = getPgPool();
  if (!pool) {
    console.error("DATABASE_URL is not configured");
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    const report = { tables: {}, functions: {}, rls: {}, ok: true };

    for (const table of REQUIRED_TABLES) {
      const exists = await tableExists(client, table);
      report.tables[table] = exists;
      if (!exists) report.ok = false;
      if (exists) {
        report.rls[table] = await rlsEnabled(client, table);
      }
    }

    for (const fn of REQUIRED_FUNCTIONS) {
      const exists = await functionExists(client, fn);
      report.functions[fn] = exists;
      if (!exists) report.ok = false;
    }

    // Smoke-test RPC reachable via PostgREST naming (function exists is enough).
    const entCount = await client.query("select count(*)::int as n from public.entitlements");
    report.sample = { entitlements_rows: entCount.rows[0]?.n ?? 0 };

    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  } finally {
    client.release();
    await pool.end();
  }
}

void main();
