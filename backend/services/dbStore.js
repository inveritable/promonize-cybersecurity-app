import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDirectory = path.resolve(__dirname, "../data");
const storagePath = path.join(dataDirectory, "app-db.json");

const defaultStore = {
  users: [],
  scan_history: [],
  phishing_domains: [],
  reported_numbers: [],
  scam_patterns: [],
  user_reports: [],
  assistant_activity: [],
  shield_events: [],
};

async function ensureStore() {
  await mkdir(dataDirectory, { recursive: true });
  try {
    const existing = await readFile(storagePath, "utf8");
    const parsed = JSON.parse(existing);
    return {
      ...defaultStore,
      ...parsed,
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      scan_history: Array.isArray(parsed?.scan_history) ? parsed.scan_history : [],
      phishing_domains: Array.isArray(parsed?.phishing_domains) ? parsed.phishing_domains : [],
      reported_numbers: Array.isArray(parsed?.reported_numbers) ? parsed.reported_numbers : [],
      scam_patterns: Array.isArray(parsed?.scam_patterns) ? parsed.scam_patterns : [],
      user_reports: Array.isArray(parsed?.user_reports) ? parsed.user_reports : [],
      assistant_activity: Array.isArray(parsed?.assistant_activity) ? parsed.assistant_activity : [],
      shield_events: Array.isArray(parsed?.shield_events) ? parsed.shield_events : [],
    };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      await writeStore(defaultStore);
      return structuredClone(defaultStore);
    }
    console.error("Failed to read app db store:", error);
    return structuredClone(defaultStore);
  }
}

async function writeStore(store) {
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(storagePath, JSON.stringify(store, null, 2), "utf8");
}

function clamp(items, limit = 500) {
  return items.slice(0, limit);
}

function nowIso() {
  return new Date().toISOString();
}

export async function insertScanHistory(entry) {
  const store = await ensureStore();
  const saved = {
    id: crypto.randomUUID(),
    created_at: nowIso(),
    ...entry,
  };
  store.scan_history = clamp([saved, ...store.scan_history], 1000);
  await writeStore(store);
  return saved;
}

export async function listScanHistory(limit = 50, userId = null) {
  const store = await ensureStore();
  const bounded = Math.max(1, Math.min(200, Number(limit) || 50));
  let items = store.scan_history;
  if (userId) {
    items = items.filter((item) => item.user_id === userId);
  }
  return items.slice(0, bounded);
}

export async function deleteScanHistoryItem(id, userId = null) {
  const store = await ensureStore();
  const before = store.scan_history.length;
  store.scan_history = store.scan_history.filter((item) => {
    if (item.id !== id) return true;
    if (userId && item.user_id !== userId) return true;
    return false;
  });
  const removed = store.scan_history.length !== before;
  await writeStore(store);
  return removed;
}

export async function clearScanHistory(userId = null) {
  const store = await ensureStore();
  if (userId) {
    store.scan_history = store.scan_history.filter((item) => item.user_id !== userId);
  } else {
    store.scan_history = [];
  }
  await writeStore(store);
}

export async function insertAssistantActivity(entry) {
  const store = await ensureStore();
  const saved = {
    id: crypto.randomUUID(),
    created_at: nowIso(),
    ...entry,
  };
  store.assistant_activity = clamp([saved, ...store.assistant_activity], 1000);
  await writeStore(store);
  return saved;
}

export async function upsertReportedNumber(phoneE164, severity = "suspicious") {
  const store = await ensureStore();
  const existing = store.reported_numbers.find((item) => item.phone_e164 === phoneE164);
  if (existing) {
    existing.report_count = Number(existing.report_count || 0) + 1;
    existing.severity = severity === "dangerous" ? "dangerous" : existing.severity;
    existing.last_reported_at = nowIso();
  } else {
    store.reported_numbers.push({
      id: crypto.randomUUID(),
      phone_e164: phoneE164,
      report_count: 1,
      severity: severity === "dangerous" ? "dangerous" : "suspicious",
      last_reported_at: nowIso(),
    });
  }
  await writeStore(store);
}

export async function insertUserReport(entry) {
  const store = await ensureStore();
  const saved = {
    id: crypto.randomUUID(),
    created_at: nowIso(),
    ...entry,
  };
  store.user_reports = clamp([saved, ...store.user_reports], 1000);
  await writeStore(store);
  return saved;
}

export async function findDomainReputation(domain) {
  const store = await ensureStore();
  return store.phishing_domains.find((item) => item.domain === domain && item.is_active !== false) || null;
}

export async function findNumberReputation(phoneE164) {
  const store = await ensureStore();
  return store.reported_numbers.find((item) => item.phone_e164 === phoneE164) || null;
}

export async function insertShieldEvent(entry) {
  const store = await ensureStore();
  const saved = {
    id: crypto.randomUUID(),
    created_at: nowIso(),
    ...entry,
  };
  store.shield_events = clamp([saved, ...store.shield_events], 1000);
  await writeStore(store);
  return saved;
}

export async function insertShieldEvents(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const store = await ensureStore();
  const saved = entries.map((entry) => ({
    id: crypto.randomUUID(),
    created_at: nowIso(),
    ...entry,
  }));
  store.shield_events = clamp([...saved.reverse(), ...store.shield_events], 1000);
  await writeStore(store);
  return saved;
}

export async function listShieldEvents(limit = 50, userId = null) {
  const store = await ensureStore();
  const bounded = Math.max(1, Math.min(200, Number(limit) || 50));
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let rows = store.shield_events.filter((row) => {
    const created = Date.parse(row.created_at || row.createdAt || "");
    if (Number.isFinite(created) && created < weekAgo) return false;
    if (userId && row.user_id !== userId) return false;
    return true;
  });
  return rows.slice(0, bounded);
}
