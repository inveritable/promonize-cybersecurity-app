import { getPgPool } from "./postgres.js";

const DEFAULT_DAILY_LIMIT = 50;
const memoryUsage = new Map();
let tableEnsured = false;

function isQuotaDisabled() {
  return process.env.ASSISTANT_QUOTA_DISABLED === "true";
}

export function getAssistantDailyLimit() {
  const raw = Number(process.env.ASSISTANT_DAILY_QUOTA);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_DAILY_LIMIT;
}

export function utcUsageDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function nextUtcMidnightIso(from = new Date()) {
  const next = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + 1));
  return next.toISOString();
}

async function ensureUsageTable(pool) {
  if (tableEnsured) return;
  await pool.query(`
    create table if not exists public.assistant_usage_daily (
      user_id uuid not null,
      usage_date date not null default ((now() at time zone 'utc')::date),
      message_count integer not null default 0 check (message_count >= 0),
      primary key (user_id, usage_date)
    )
  `);
  tableEnsured = true;
}

function consumeInMemory(userId, limit) {
  const dateKey = utcUsageDateKey();
  const key = `${userId}:${dateKey}`;
  const used = memoryUsage.get(key) ?? 0;
  if (used >= limit) {
    return { allowed: false, used, limit, resetsAt: nextUtcMidnightIso() };
  }
  const nextUsed = used + 1;
  memoryUsage.set(key, nextUsed);
  return { allowed: true, used: nextUsed, limit, resetsAt: nextUtcMidnightIso() };
}

async function consumeInPostgres(pool, userId, limit) {
  await ensureUsageTable(pool);
  const result = await pool.query(
    `
      insert into public.assistant_usage_daily (user_id, usage_date, message_count)
      values ($1, (now() at time zone 'utc')::date, 1)
      on conflict (user_id, usage_date)
      do update set message_count = public.assistant_usage_daily.message_count + 1
      where public.assistant_usage_daily.message_count < $2
      returning message_count
    `,
    [userId, limit],
  );

  if (result.rowCount > 0) {
    return {
      allowed: true,
      used: result.rows[0].message_count,
      limit,
      resetsAt: nextUtcMidnightIso(),
    };
  }

  const current = await pool.query(
    `
      select message_count
      from public.assistant_usage_daily
      where user_id = $1 and usage_date = (now() at time zone 'utc')::date
    `,
    [userId],
  );
  const used = Number(current.rows[0]?.message_count ?? limit);
  return { allowed: false, used, limit, resetsAt: nextUtcMidnightIso() };
}

/**
 * Atomically consume one assistant message for the user (UTC day).
 * Returns { allowed, used, limit, resetsAt }.
 */
export async function consumeAssistantQuota(userId) {
  const limit = getAssistantDailyLimit();
  if (isQuotaDisabled()) {
    return { allowed: true, used: 0, limit, resetsAt: nextUtcMidnightIso(), disabled: true };
  }
  if (!userId) {
    return { allowed: true, used: 0, limit, resetsAt: nextUtcMidnightIso(), skipped: true };
  }

  const pool = getPgPool();
  if (pool) {
    try {
      return await consumeInPostgres(pool, userId, limit);
    } catch (error) {
      console.error("Assistant quota Postgres error; falling back to memory:", error);
    }
  }

  return consumeInMemory(userId, limit);
}
