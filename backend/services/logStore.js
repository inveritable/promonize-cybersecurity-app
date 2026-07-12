import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDirectory = path.resolve(__dirname, "../data");
const storagePath = path.join(dataDirectory, "activity-log.json");
const defaultStore = {
  scans: [],
  assistant: [],
};

async function ensureStore() {
  await mkdir(dataDirectory, { recursive: true });

  try {
    const existing = await readFile(storagePath, "utf8");
    const parsed = JSON.parse(existing);
    return {
      scans: Array.isArray(parsed?.scans) ? parsed.scans : [],
      assistant: Array.isArray(parsed?.assistant) ? parsed.assistant : [],
    };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      await writeStore(defaultStore);
      return { ...defaultStore };
    }

    console.error("Failed to read activity log store:", error);
    return { ...defaultStore };
  }
}

async function writeStore(store) {
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(storagePath, JSON.stringify(store, null, 2), "utf8");
}

function clampCollection(items, limit = 100) {
  return items.slice(0, limit);
}

export async function recordScanActivity(entry) {
  const store = await ensureStore();
  const savedEntry = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  };

  store.scans = clampCollection([savedEntry, ...store.scans], 100);
  await writeStore(store);
  return savedEntry;
}

export async function recordAssistantActivity(entry) {
  const store = await ensureStore();
  const savedEntry = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ...entry,
  };

  store.assistant = clampCollection([savedEntry, ...store.assistant], 100);
  await writeStore(store);
  return savedEntry;
}

export async function listRecentScanActivity(limit = 50) {
  const store = await ensureStore();
  return store.scans.slice(0, Math.max(1, Math.min(100, limit)));
}

export async function removeScanActivity(id) {
  const store = await ensureStore();
  const nextScans = store.scans.filter((entry) => entry.id !== id);
  const removed = nextScans.length !== store.scans.length;
  store.scans = nextScans;
  await writeStore(store);
  return removed;
}

export async function clearScanActivity() {
  const store = await ensureStore();
  store.scans = [];
  await writeStore(store);
}
