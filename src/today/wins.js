import { civilDateKey } from "../calendar/civil.js";

export const WINS_STORAGE_KEY = "mindpal.dailyWins.v1";
export const WIN_TEXT_MAX = 280;

/** Always-on Today control. Not a numbered step and not a STEP_IDS entry. */
export const WIN_OF_THE_DAY_TITLE = "Win of the day";
export const WIN_OF_THE_DAY_EYEBROW = "WIN OF THE DAY";
export const WIN_OF_THE_DAY_LEDE =
  "See today’s wins, or add one now — morning included. Small ones count. You’ll meet them again before sleep.";
export const WIN_OF_THE_DAY_EMPTY =
  "Nothing saved yet today. Add one whenever you like.";

export function emptyWinsDay(date = new Date()) {
  return [];
}

export function normalizeWin(raw, fallbackAt = new Date()) {
  if (!raw || typeof raw !== "object") return null;
  const text = typeof raw.text === "string" ? raw.text.trim().slice(0, WIN_TEXT_MAX) : "";
  if (!text) return null;
  const id =
    typeof raw.id === "string" && raw.id.trim()
      ? raw.id.trim()
      : `win-${fallbackAt.getTime()}`;
  const at =
    typeof raw.at === "string" && raw.at
      ? raw.at
      : fallbackAt.toISOString();
  return { id, text, at };
}

export function emptyWinsStore() {
  return { version: 1, days: {} };
}

export function normalizeWinsStore(raw) {
  const store = emptyWinsStore();
  if (!raw || typeof raw !== "object") return store;
  const days = raw.days && typeof raw.days === "object" ? raw.days : {};
  for (const [key, list] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(list)) continue;
    store.days[key] = list.map((item) => normalizeWin(item)).filter(Boolean);
  }
  return store;
}

export function parseWinsJson(text) {
  if (!text || typeof text !== "string") return emptyWinsStore();
  try {
    return normalizeWinsStore(JSON.parse(text));
  } catch {
    return emptyWinsStore();
  }
}

export function loadWinsStore(storage = globalThis.localStorage) {
  if (!storage) return emptyWinsStore();
  try {
    return parseWinsJson(storage.getItem(WINS_STORAGE_KEY));
  } catch {
    return emptyWinsStore();
  }
}

/** Every day is kept: a win is never dropped for being old. */
export function saveWinsStore(store, storage = globalThis.localStorage) {
  const next = normalizeWinsStore(store);
  if (!storage) return next;
  try {
    storage.setItem(WINS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota */
  }
  return next;
}

/** False when something is stored that can't be read, so it is never written over. */
export function winsReadable(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(WINS_STORAGE_KEY);
    return !raw || typeof JSON.parse(raw)?.days === "object";
  } catch {
    return false;
  }
}

/** Writes, then reads back. True only when the phone really has it. */
function keepWins(store, storage) {
  if (!storage || !winsReadable(storage)) return false;
  const next = saveWinsStore(store, storage);
  try {
    return storage.getItem(WINS_STORAGE_KEY) === JSON.stringify(next);
  } catch {
    return false;
  }
}

export function winsForDate(store, date = new Date()) {
  const key = civilDateKey(date);
  const list = store?.days?.[key];
  return Array.isArray(list) ? list.slice() : [];
}

export function addWin(
  text,
  storage = globalThis.localStorage,
  date = new Date(),
  now = new Date(),
) {
  const item = normalizeWin({ text, at: now.toISOString() }, now);
  const store = loadWinsStore(storage);
  if (!item) return { store, item: null, items: winsForDate(store, date), kept: false };
  item.id = `win-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  const key = civilDateKey(date);
  const before = winsForDate(store, date);
  const items = [...before, item];
  store.days[key] = items;
  const kept = keepWins(store, storage);
  return { store, item, items: kept ? items : before, kept };
}

/** Changes the words of a win saved on `key` (YYYY-MM-DD). True when kept. */
export function changeWin(id, key, text, storage = globalThis.localStorage) {
  const store = loadWinsStore(storage);
  const win = store.days[key]?.find((item) => item.id === id);
  const next = win && normalizeWin({ ...win, text });
  if (!next) return false;
  store.days[key] = store.days[key].map((item) => (item.id === id ? next : item));
  return keepWins(store, storage);
}

/** Removes a win saved on `key` (YYYY-MM-DD). True when kept. */
export function dropWin(id, key, storage = globalThis.localStorage) {
  const store = loadWinsStore(storage);
  if (!store.days[key]) return false;
  store.days[key] = store.days[key].filter((item) => item.id !== id);
  return keepWins(store, storage);
}

export function removeWin(id, storage = globalThis.localStorage, date = new Date()) {
  const store = loadWinsStore(storage);
  const key = civilDateKey(date);
  const items = winsForDate(store, date).filter((item) => item.id !== id);
  store.days[key] = items;
  return { store: saveWinsStore(store, storage), items };
}
