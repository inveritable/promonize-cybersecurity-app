import { Pool } from "pg";

let pool;

function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_POOLER ||
    process.env.DATABASE_URL_DIRECT ||
    ""
  );
}

function buildPool() {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    return null;
  }

  return new Pool({
    connectionString,
    // Supabase uses managed certs; this keeps local/dev setup straightforward.
    ssl: { rejectUnauthorized: false },
  });
}

export function getPgPool() {
  if (pool === undefined) {
    pool = buildPool();
  }
  return pool;
}

export async function checkPostgresHealth() {
  const activePool = getPgPool();
  if (!activePool) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured",
    };
  }

  const startedAt = Date.now();
  const result = await activePool.query("select 1 as ok");
  return {
    ok: result.rows?.[0]?.ok === 1,
    latencyMs: Date.now() - startedAt,
  };
}
