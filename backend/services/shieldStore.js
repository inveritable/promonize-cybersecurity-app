import { getPgPool } from "./postgres.js";
import { insertShieldEvent, insertShieldEvents, listShieldEvents } from "./dbStore.js";

export async function storeShieldEvents(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const pool = getPgPool();
  if (!pool) return insertShieldEvents(entries);

  const client = await pool.connect();
  try {
    await client.query("begin");
    const saved = [];
    for (const entry of entries) {
      const result = await client.query(
        `insert into public.shield_events (user_id, event_type, payload, risk_score, severity, summary, source)
         values ($1, $2, $3::jsonb, $4, $5, $6, $7)
         returning id, created_at, user_id, event_type, payload, risk_score, severity, summary, source`,
        [
          entry.user_id || null,
          entry.type || "unknown",
          JSON.stringify(entry.payload || {}),
          Number.isFinite(Number(entry.risk_score)) ? Number(entry.risk_score) : 0,
          entry.severity || "safe",
          entry.summary || "",
          entry.source || "mobile_shield",
        ],
      );
      saved.push(result.rows[0]);
    }
    await client.query("commit");
    return saved;
  } catch (error) {
    await client.query("rollback");
    console.error("Failed to insert shield events into postgres, fallback to local store:", error);
    return insertShieldEvents(entries);
  } finally {
    client.release();
  }
}

export async function storeShieldEvent(entry) {
  const rows = await storeShieldEvents([entry]);
  if (rows.length > 0) return rows[0];
  return insertShieldEvent(entry);
}

export async function readShieldEvents(limit = 50, userId = null) {
  const pool = getPgPool();
  if (!pool) return listShieldEvents(limit, userId);
  try {
    const capped = Math.max(1, Math.min(200, Number(limit) || 50));
    const result = userId
      ? await pool.query(
          `select id, created_at, user_id, event_type, payload, risk_score, severity, summary, source
           from public.shield_events
           where user_id = $1
             and created_at > now() - interval '7 days'
           order by created_at desc
           limit $2`,
          [userId, capped],
        )
      : await pool.query(
          `select id, created_at, user_id, event_type, payload, risk_score, severity, summary, source
           from public.shield_events
           where created_at > now() - interval '7 days'
           order by created_at desc
           limit $1`,
          [capped],
        );
    return result.rows;
  } catch (error) {
    console.error("Failed to query shield events from postgres, fallback to local store:", error);
    return listShieldEvents(limit, userId);
  }
}
