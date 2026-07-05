import "dotenv/config";
import { getPgPool } from "../services/postgres.js";
import { consumeAssistantQuota } from "../services/usageQuota.js";

const pool = getPgPool();
if (!pool) {
  console.error("No DATABASE_URL");
  process.exit(1);
}

const cols = await pool.query(
  `select column_name, data_type from information_schema.columns
   where table_schema='public' and table_name='assistant_usage_daily'
   order by ordinal_position`,
);
const cnt = await pool.query("select count(*)::int as n from public.assistant_usage_daily");
const pol = await pool.query("select count(*)::int as n from pg_policies where tablename='assistant_usage_daily'");

console.log(JSON.stringify({ columns: cols.rows, rowCount: cnt.rows[0].n, policyCount: pol.rows[0].n }, null, 2));

// Use a random test user id — must exist in auth.users for FK if schema has FK
// The auto-create in usageQuota doesn't have FK; user's SQL schema might have FK
const testUser = "22222222-2222-2222-2222-222222222222";
process.env.ASSISTANT_DAILY_QUOTA = "2";
try {
  const r1 = await consumeAssistantQuota(testUser);
  const r2 = await consumeAssistantQuota(testUser);
  const r3 = await consumeAssistantQuota(testUser);
  console.log(
    JSON.stringify(
      { quotaTest: [r1, r2, r3].map((r) => ({ allowed: r.allowed, used: r.used, limit: r.limit })) },
      null,
      2,
    ),
  );
  // cleanup test rows
  await pool.query("delete from public.assistant_usage_daily where user_id = $1", [testUser]);
} catch (e) {
  console.error("quota test error:", e.message);
}

await pool.end();
