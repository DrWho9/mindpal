const AUDIO_EXT = /\.(mp3|ogg|wav|m4a|webm|mp4)$/i;

function isSafeAudioUrl(url) {
  if (typeof url !== "string" || !url) return false;
  if (!AUDIO_EXT.test(url)) return false;
  return (
    url.startsWith("/mindpal/audio/") ||
    url.startsWith("https://drwho9.github.io/mindpal/audio/") ||
    url.startsWith("/mindpal/videos/maddy/") ||
    url.startsWith("https://drwho9.github.io/mindpal/videos/maddy/")
  );
}

export function mergeTtsAudioCatalog(catalog, discovered = []) {
  const base = catalog && typeof catalog === "object" ? catalog : {};
  const entries = [];
  const seen = new Set();
  for (const row of [...(base.entries || []), ...discovered]) {
    if (!row || !row.id || !isSafeAudioUrl(row.url)) continue;
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const entry = { id: String(row.id), url: String(row.url) };
    if (row.reads) entry.reads = String(row.reads);
    entries.push(entry);
  }
  return {
    version: 1,
    phase: 1,
    kind: "neural_prerendered",
    base: typeof base.base === "string" ? base.base : "/mindpal/audio/phase1/",
    entries,
  };
}

/** Short mark of the words a recording reads. Spacing doesn't count; every other character does. */
export function spokenMark(text) {
  let mark = 0x811c9dc5;
  for (const char of String(text || "").replace(/\s+/g, " ").trim()) {
    mark = Math.imul(mark ^ char.codePointAt(0), 0x01000193) >>> 0;
  }
  return mark.toString(16).padStart(8, "0");
}

/** A recorded verse has three cuts: "full", "no-prayer" and "verse". Ask for the one the page shows. */
export function verseListenId(entry, cut) {
  if (!entry?.id) return "";
  return cut === "full" ? entry.id : `${entry.id}--${cut}`;
}

/**
 * Phase-1 Neural / pre-rendered DayStart files only — catalog ids, never guessed 404s.
 * A row that says what it reads plays only over those words.
 */
export function prerenderedAudioUrl(catalog, id, text) {
  if (!id || !catalog) return null;
  const hit = (catalog.entries || []).find((row) => row && row.id === id);
  if (!hit || !isSafeAudioUrl(hit.url)) return null;
  if (hit.reads && hit.reads !== spokenMark(text)) return null;
  return hit.url;
}

export async function playAudioUrl(url, deps = {}) {
  if (!isSafeAudioUrl(url)) return false;
  const Ctor = deps.Audio || (typeof Audio !== "undefined" ? Audio : null);
  if (!Ctor) return false;
  const audio = new Ctor(url);
  const signal = deps.signal;
  if (signal?.aborted) return false;
  const stop = () => {
    try {
      audio.pause();
      audio.removeAttribute?.("src");
    } catch {
      /* ignore */
    }
  };
  if (signal) signal.addEventListener("abort", stop, { once: true });
  try {
    const ended = new Promise((resolve, reject) => {
      audio.addEventListener("ended", () => resolve(true), { once: true });
      audio.addEventListener("error", () => reject(new Error("audio-error")), {
        once: true,
      });
    });
    const played = audio.play?.();
    if (played && typeof played.then === "function") await played;
    if (signal?.aborted) {
      stop();
      return false;
    }
    await ended;
    return true;
  } catch {
    stop();
    return false;
  }
}

export function unwrapListenInput(input) {
  if (input && typeof input === "object") {
    return {
      id: typeof input.id === "string" ? input.id : "",
      text: String(input.text || ""),
    };
  }
  return { id: "", text: String(input || "") };
}
