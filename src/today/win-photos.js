/**
 * Win of the day with photos: add a win, look back tonight, look back at other days.
 * Everything stays in this browser's own storage. Nothing is uploaded.
 *
 * New wins (words and photo together) go in IndexedDB. Words saved before this, and words added
 * from Evening, Growth and Journal, stay in mindpal.dailyWins.v1 and are shown alongside.
 *
 * The page rules (CSP) do not allow blob: pictures, so photos are drawn from data: URLs.
 */
export const WIN_PHOTOS_DB = "mindpal-daily-win-photos-v1";
const EVENING_ENDS = 4; // before 4 am, "tonight" can still mean the day that has just ended
const LONG_SIDE = 1600;
const THUMB_SIDE = 320;
const DAYS_AT_ONCE = 30;

export const winsText = (n) => `${n} ${n === 1 ? "win" : "wins"}`;
export const dayFromKey = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const dayName = (key, now = new Date()) =>
  dayFromKey(key).toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(dayFromKey(key).getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
export const clockOf = (date) =>
  `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")} ${date.getHours() < 12 ? "am" : "pm"}`;
export const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Tells MindPal's own update (registerSW.js) that a win's changed words aren't saved. A real leaving, or a call from the help page, is never asked about. */
export function guardWords(root, half) {
  root.addEventListener("beforeunload", (event) => { if (half.size && !event.isTrusted) event.preventDefault(); });
}

/** Photos and their words, kept together in one record, so one can't be saved without the other. */
export function createPhotoStore(factory = globalThis.indexedDB) {
  let opening;
  const open = () =>
    (opening ??= new Promise((done, fail) => {
      const ask = factory.open(WIN_PHOTOS_DB, 1);
      ask.onupgradeneeded = () => {
        ask.result.createObjectStore("wins", { keyPath: "id" }).createIndex("day", "day");
        ask.result.createObjectStore("draft");
      };
      ask.onsuccess = () => {
        const db = ask.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        db.onclose = () => {
          opening = undefined;
        };
        done(db);
      };
      ask.onerror = () => fail(ask.error);
      ask.onblocked = () => fail(new Error("blocked"));
    }).catch((error) => {
      opening = undefined;
      throw error;
    }));
  // Settles only when the phone says the whole change is kept, never on the request alone.
  const run = async (name, mode, work) => {
    const db = await open();
    return new Promise((done, fail) => {
      const change = db.transaction(name, mode, { durability: "strict" });
      const asked = work(change.objectStore([name].flat()[0]), change);
      change.oncomplete = () => done(asked?.result);
      change.onabort = change.onerror = () => fail(change.error ?? new Error("not kept"));
    });
  };
  return {
    // The win goes in and its draft goes out in one step, so it can't come back as a second copy.
    add: (win) => run(["wins", "draft"], "readwrite", (s, all) => { s.add(win); all.objectStore("draft").delete("now"); }),
    list: (day) => run("wins", "readonly", (s) => (day ? s.index("day").getAll(day) : s.getAll())),
    change: async (id, text) => {
      const win = await run("wins", "readonly", (s) => s.get(id));
      if (!win) throw new Error("gone");
      await run("wins", "readwrite", (s) => s.put({ ...win, text }));
    },
    remove: (id) => run("wins", "readwrite", (s) => s.delete(id)),
    /** The latest day before `day` with a win here, or null. Reads the days only, never the photos. */
    dayBefore: async (day) => (await run("wins", "readonly", (s) => s.index("day").openKeyCursor(globalThis.IDBKeyRange.upperBound(day, true), "prev")))?.key ?? null,
    getDraft: () => run("draft", "readonly", (s) => s.get("now")),
    setDraft: (value) => run("draft", "readwrite", (s) => s.put(value, "now")),
    clearDraft: () => run("draft", "readwrite", (s) => s.delete("now")),
  };
}

/** Words from mindpal.dailyWins.v1 in the same shape as wins with photos. */
export function wordWins(store, day) {
  return Object.entries(store.days)
    .filter(([key]) => !day || key === day)
    .flatMap(([key, list]) =>
      list.map((item) => {
        const at = new Date(item.at);
        const known = !Number.isNaN(at.getTime());
        return { id: item.id, day: key, at: known ? at.getTime() : dayFromKey(key).getTime(), clock: known ? clockOf(at) : "", text: item.text, photo: null, wordsOnly: true };
      }),
    );
}

export function createWinPhotos({ wins, keyOf, root = globalThis, store = createPhotoStore(root.indexedDB) }) {
  const doc = root.document;
  const CHANGED = "mindpal-wins-change";
  const announce = () => root.dispatchEvent(new root.Event(CHANGED));
  const today = () => keyOf(new Date());
  const yesterday = () => {
    const d = dayFromKey(today());
    d.setDate(d.getDate() - 1);
    return keyOf(d);
  };

  /** Every win for a day, or every win. Throws when either place can't be read. */
  async function list(day) {
    if (!wins.winsReadable()) throw new Error("words unreadable");
    const all = [...(await store.list(day)), ...wordWins(wins.loadWinsStore(), day)];
    return all.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  }
  /** The last day before today with a win: yesterday if it has one. Null when there is none. Throws when either place can't be read. */
  async function lastDay() {
    if (!wins.winsReadable()) throw new Error("words unreadable");
    const { days } = wins.loadWinsStore();
    const words = Object.keys(days).filter((key) => key < today() && days[key].length);
    const day = [...words, await store.dayBefore(today())].filter(Boolean).sort().pop();
    if (!day) return null;
    const found = await list(day);
    const pic = found.find((win) => win.photo);
    return { day, words: `${day === yesterday() ? "Yesterday" : dayName(day)}: ${winsText(found.length)}`, pic: pic ? await asData(pic.thumb ?? pic.photo).catch(() => "") : "" };
  }
  async function change(win, text) {
    if (!win.wordsOnly) await store.change(win.id, text);
    else if (!wins.changeWin(win.id, win.day, text)) throw new Error("not kept");
    announce();
  }
  async function remove(win) {
    if (!win.wordsOnly) await store.remove(win.id);
    else if (!wins.dropWin(win.id, win.day)) throw new Error("not kept");
    announce();
  }

  const make = (tag, props = {}, ...kids) => {
    const el = Object.assign(doc.createElement(tag), props);
    el.append(...kids);
    return el;
  };
  const say = (el, text) => {
    el.textContent = text;
    el.hidden = !text;
  };
  const asData = (blob) =>
    new Promise((done, fail) => {
      const reader = new root.FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  const picture = (blob, alt) => {
    const img = make("img", { alt, decoding: "async" });
    asData(blob).then((src) => { img.src = src; }, () => { img.alt = "This photo couldn't be opened"; });
    return img;
  };

  /* ---------- Photo: drawn again at a smaller size, which leaves place and phone details behind ---------- */
  async function draw(bitmap, side) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = make("canvas", { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("no picture");
    return blob;
  }
  async function shrink(file) {
    const bitmap = await root.createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      return { photo: await draw(bitmap, LONG_SIDE), thumb: await draw(bitmap, THUMB_SIDE) };
    } finally {
      bitmap.close();
    }
  }

  let lastAt = 0;
  const stamp = (now) => (lastAt = Math.max(now.getTime(), lastAt + 1)); // two in the same instant keep their order

  /* ---------- Add a win ---------- */
  function mountAdd(host) {
    const $ = (name) => host.querySelector(`[data-w="${name}"]`);
    host.innerHTML = `
<form class="mp-wotd" novalidate>
  <div data-w="preview" hidden>
    <img data-w="preview-img" alt="The photo you chose">
    <div class="mp-wotd-row"><button type="button" class="secondary" data-w="swap" aria-label="Change photo">Change</button><button type="button" class="secondary" data-w="unpick" aria-label="Remove photo">Remove</button></div>
  </div>
  <div class="mp-wotd-picks" data-w="picks">
    <label class="mp-wotd-pick"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.6"/></svg>Take a photo<input type="file" data-w="camera" accept="image/*" capture="environment"></label>
    <label class="mp-wotd-pick mp-wotd-second"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m4 17 5-5 4 4 3-3 4 4"/><circle cx="16" cy="9" r="1.4"/></svg>Choose a photo<input type="file" data-w="gallery" accept="image/*"></label>
  </div>
  <p data-w="photo-say" role="status" hidden></p>
  <label for="mp-win-winOfDay">What was the win?</label>
  <textarea id="mp-win-winOfDay" data-w="words" autocomplete="off"></textarea>
  <p class="mp-wotd-bad" data-w="bad" role="alert" hidden></p>
  <button type="submit" class="primary mp-wotd-save" data-w="save">Save</button>
  <p class="mp-wotd-saved" data-w="saved" role="status" hidden></p>
  <p class="muted">Kept on this phone only. Clearing Chrome's data or MindPal's data removes your wins and photos.</p>
  <p class="muted" data-w="keep" hidden></p>
  <div class="mp-wotd-row"><button type="button" class="secondary" data-w="tonight">Tonight</button><button type="button" class="secondary" data-w="days">Other days</button></div>
</form>`;
    const box = $("words");
    let gone = false;
    let photo = null;
    let photoTurn = 0;
    let photoBusy = null;
    let saving = false;
    let touched = false;

    async function showPhoto(next) {
      photo = next;
      $("preview").hidden = !next;
      $("picks").hidden = !!next;
      $("preview-img").removeAttribute("src");
      if (!next) return;
      const src = await asData(next.photo).catch(() => "");
      if (photo === next && src) $("preview-img").src = src;
    }
    // An unfinished win is kept too: MindPal reloads itself after an update.
    let draftTimer;
    let draftWork = Promise.resolve();
    function keepDraft(now) {
      touched = true;
      root.clearTimeout(draftTimer);
      const go = () => {
        const held = { text: box.value, photo };
        draftWork = draftWork.then(() => (held.text.trim() || held.photo ? store.setDraft(held) : store.clearDraft())).catch(() => {});
      };
      if (now) go();
      else draftTimer = root.setTimeout(go, 150);
    }
    const flush = () => { if (touched && !saving) keepDraft(true); };
    root.addEventListener("pagehide", flush);
    store.getDraft().then((draft) => {
      if (gone || touched || !draft) return;
      box.value = draft.text;
      showPhoto(draft.photo);
    }, () => bad("This browser won't let MindPal keep photos, so nothing can be saved here. Open MindPal in Chrome, not in a private tab."));

    function picked(input) {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      const turn = ++photoTurn;
      say($("saved"), "");
      say($("photo-say"), "Getting your photo ready…");
      photoBusy = shrink(file).then((made) => {
        if (turn !== photoTurn) return true;
        showPhoto(made);
        say($("photo-say"), "");
        keepDraft(true);
        return true;
      }, () => {
        if (turn !== photoTurn) return true;
        say($("photo-say"), photo ? "That photo couldn't be opened, so the one above is still here. Try another." : "That photo couldn't be opened. Try another, or save the words on their own.");
        return false;
      }).finally(() => { if (turn === photoTurn) photoBusy = null; });
    }
    $("camera").onchange = $("gallery").onchange = (event) => picked(event.target);
    $("swap").onclick = () => { $("picks").hidden = false; $("camera").focus(); };
    $("unpick").onclick = () => {
      photoTurn += 1;
      photoBusy = null;
      showPhoto(null);
      say($("photo-say"), "");
      keepDraft(true);
      $("camera").focus();
    };
    box.oninput = () => { say($("saved"), ""); keepDraft(); };
    // "Saved. That's 1 win today." is only true on its own day. It goes at midnight, or on coming back after it, and the card counts again.
    let savedOn = null;
    let midnight;
    function newDay() {
      root.clearTimeout(midnight);
      if (!savedOn || $("saved").hidden || doc.hidden) return;
      const now = new Date();
      if (keyOf(now) === savedOn) midnight = root.setTimeout(newDay, Math.max(1000, new Date(now).setHours(24, 0, 1, 0) - now));
      else {
        say($("saved"), "");
        announce();
      }
    }
    doc.addEventListener("visibilitychange", newDay);
    root.addEventListener("focus", newDay);

    function bad(text) {
      say($("bad"), text);
      $("bad").scrollIntoView({ block: "nearest" });
    }

    const lockPhotos = (on) => { for (const name of ["camera", "gallery", "swap", "unpick"]) $(name).disabled = on; };
    async function save() {
      if (saving) return;
      saving = true;
      lockPhotos(true);
      $("save").disabled = true;
      $("save").textContent = "Saving…";
      say($("bad"), "");
      say($("saved"), "");
      let kept = false;
      let again = false;
      try {
        // A photo that fails while Save waits is said first: a win never quietly loses its photo.
        // One more can arrive while Save waits, from a photo chooser that was already open, so it waits until none is on its way.
        while (photoBusy) if ((await photoBusy) === false) { bad("Nothing is saved yet, because the photo couldn't be opened. Try another photo, or press Save again to keep the rest."); return; }
        const text = box.value.trim();
        const held = photo;
        if (!text && !held) { bad("Add a photo or a few words first."); return; }
        const now = new Date();
        const id = `win-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
        box.readOnly = true;
        root.clearTimeout(draftTimer);
        await draftWork;
        await store.add({ id, day: keyOf(now), clock: clockOf(now), at: stamp(now), text, photo: held?.photo ?? null, thumb: held?.thumb ?? null });
        kept = true;
        box.value = "";
        showPhoto(null);
        say($("photo-say"), "");
        announce();
        const count = await list(keyOf(now)).then((all) => ` That's ${winsText(all.length)} today.`, () => "");
        // Pressed just before midnight and kept just after it: saved, but not a win of today.
        savedOn = keyOf(new Date());
        say($("saved"), savedOn === keyOf(now) ? `Saved.${count}` : "Saved.");
        newDay();
        $("saved").scrollIntoView({ block: "nearest" });
        askToKeep();
      } catch {
        again = !kept;
        if (!kept) bad("Not saved. What you entered is still here. If this keeps happening, your phone may be out of space.");
      } finally {
        saving = false;
        lockPhotos(false);
        box.readOnly = false;
        $("save").disabled = false;
        $("save").textContent = again ? "Try again" : "Save";
      }
    }
    async function askToKeep() {
      let safe = false;
      try { safe = (await root.navigator.storage.persisted()) || (await root.navigator.storage.persist()); } catch { /* older browser */ }
      say($("keep"), safe ? "Chrome has agreed not to clear them by itself." : "Chrome hasn't promised to keep them if your phone runs out of space. Use Save a copy in Other days now and then.");
    }
    host.firstElementChild.onsubmit = (event) => { event.preventDefault(); save(); };
    $("tonight").onclick = () => openLook("tonight");
    $("days").onclick = () => openLook("days");

    return () => {
      flush();
      if (look?.forHelp) look.forHelp = false;
      else half.clear();
      gone = true;
      root.removeEventListener("pagehide", flush);
      root.clearTimeout(midnight);
      doc.removeEventListener("visibilitychange", newDay);
      root.removeEventListener("focus", newDay);
      host.replaceChildren();
    };
  }

  /* ---------- Looking back: one full-screen sheet. The phone's Back button steps out of it. ---------- */
  let look = null;
  /** Words that were changed and not saved, by win. Only in this page's memory, and only while Today stays open. */
  const half = new Map();
  const place = () => root.history.state?.mpWins ?? null;
  const go = (next, replace) => {
    const depth = (place()?.depth ?? 0) + (replace ? 0 : 1);
    root.history[replace ? "replaceState" : "pushState"]({ ...root.history.state, mpWins: { ...next, depth } }, "");
    show();
  };
  function openLook(view, day) {
    if (!look) look = buildLook();
    look.opener = doc.activeElement;
    look.drawn = "";
    // After a reload the last place is still in the history, but its sheet is gone: this one takes its place.
    go(day ? { view, day } : { view }, !look.sheet.open && !!place());
  }
  const support = () => doc.querySelector(".top-help");
  /** The build opens this sheet as an ordinary box, so the page behind it is put out of reach here: no key, press or screen reader finds it. Only Need support? stays on. */
  function hideBehind(on) {
    if (on) {
      for (let el = support() ?? look.sheet; el && el !== doc.body; el = el.parentElement) {
        look.hid.push(...[...el.parentElement.children].filter((other) => other !== el && other !== look.sheet && !other.inert));
      }
    }
    for (const el of look.hid) el.inert = on;
    if (!on) look.hid = [];
  }
  /** One step at a time: a second press before the first has happened would leave Today. */
  function step(back) {
    if (look.stepping) return;
    look.stepping = true;
    root.history.go(back);
  }
  /** Escape and Close. Words that were changed and not saved are never thrown away without asking. */
  function leave(back) {
    const box = [...look.sheet.querySelectorAll(".mp-look-edit textarea")].find((el) => el.value !== el.closest("li").querySelector(".mp-look-text").textContent);
    if (!box || !look.full.hidden) return step(back);
    look.asked = { back, box };
    look.page.inert = true;
    look.ask.hidden = false;
    look.ask.querySelector("button").focus({ preventScroll: true });
  }
  /** Need support? opens at once, with no question first. This sheet goes, and half-written words are kept for later. */
  function onHelp(event) {
    if (!look.sheet.open || !support()?.contains(event.target)) return;
    look.forHelp = true;
    root.setTimeout(show); // MindPal changes the page first
  }
  function goOnWriting(byKey) {
    const { box } = look.asked;
    look.ask.hidden = true;
    look.page.inert = false;
    (box.isConnected && !box.hidden ? box : look.title).focus({ preventScroll: true });
    if (byKey) box.scrollIntoView({ block: "center" }); // a finger's press never moves the page
  }
  /**
   * One hold of Enter is one press. Its repeats go nowhere once the first has moved the keyboard, and never press a button again.
   * Inside the words they still make new lines. Without a hold that began on the sheet or opened it, nothing here is touched.
   */
  function oneHold(event) {
    if (!event.repeat) look.held = { on: event.target, here: look.sheet.contains(event.target) };
    else if ((look.sheet.open || look.held?.here) && (event.target !== look.held?.on || event.target.tagName === "BUTTON")) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function onKey(event) {
    if (event.key === "Enter") oneHold(event);
    if (!look.sheet.open || event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (look.ask.hidden) leave(-1);
      else goOnWriting(true);
    } else if (event.key === "Tab") {
      look.sheet.style.scrollPaddingTop = `${look.page.firstElementChild.offsetHeight + 8}px`; // never under the sheet's own top bar
      // Past the last button comes Need support?, then the first, and the other way round.
      const stops = [...look.sheet.querySelectorAll("button, textarea")].filter((el) => !el.disabled && el.getClientRects().length && !el.closest("[inert]"));
      const here = doc.activeElement;
      const help = support();
      const more = event.shiftKey ? 2 : 4; // DOCUMENT_POSITION_PRECEDING, _FOLLOWING
      if (look.sheet.contains(here) && stops.some((el) => here.compareDocumentPosition(el) & more)) return;
      event.preventDefault();
      (help && here !== help ? help : stops.at(event.shiftKey ? -1 : 0))?.focus();
    }
  }
  function show() {
    const at = place();
    if (!look) return;
    look.stepping = false;
    look.ask.hidden = true;
    look.page.inert = false;
    if (!at) {
      if (look.sheet.open) {
        look.leaving = true;
        look.sheet.close();
        look.body.replaceChildren();
        look.drawn = "";
        // MindPal sends the keyboard to the top of the page after every step back. This comes after that, so it ends on what opened the sheet.
        const opener = look.opener?.isConnected ? look.opener : doc.querySelector("main");
        root.requestAnimationFrame(() => {
          if (look.sheet.open) return;
          hideBehind(false);
          opener?.focus({ preventScroll: true });
        });
      }
      return;
    }
    if (!look.sheet.open) {
      look.sheet.showModal();
      hideBehind(true);
    }
    const key = `${at.view} ${at.day ?? ""}`;
    const filled = !!at.photo && !!look.full.firstElementChild; // never a full screen with no picture in it
    look.full.hidden = !filled;
    look.page.inert = filled;
    if (!filled && look.photoFrom) {
      look.photoFrom.focus();
      look.photoFrom = null;
    }
    if (look.drawn !== key) {
      look.drawn = key;
      if (at.view === "days") drawDays();
      else drawDay(at.day);
    }
  }
  function buildLook() {
    const title = make("h1", { tabIndex: -1 });
    const body = make("div");
    const tab = (view, label) => make("button", { type: "button", textContent: label, onclick: () => { if (place()?.view !== view) go({ view }, true); } });
    const tabs = { tonight: tab("tonight", "Tonight"), days: tab("days", "Other days") };
    const shut = make("button", { type: "button", textContent: "Close", onclick: () => leave(-(place()?.depth ?? 1)) });
    const page = make("div", { className: "mp-look-page" }, make("nav", { className: "mp-look-top" }, tabs.tonight, tabs.days, shut), title, body);
    page.firstElementChild.setAttribute("aria-label", "Your wins");
    const full = make("button", { type: "button", className: "mp-look-full", hidden: true, onclick: () => step(-1) });
    full.setAttribute("aria-label", "Close photo");
    const ask = make("div", { className: "mp-look-ask", hidden: true }, make("p", { textContent: "The words you changed aren't saved." }), make("div", { className: "mp-wotd-row" },
      make("button", { type: "button", className: "mp-look-main", textContent: "Go on writing", onclick: (event) => goOnWriting(event.detail === 0) }),
      make("button", { type: "button", textContent: "Leave without them", onclick: () => {
        for (const el of look.sheet.querySelectorAll(".mp-look-edit textarea")) half.delete(el.dataset.win);
        step(look.asked.back);
      } })));
    ask.setAttribute("role", "alertdialog");
    ask.setAttribute("aria-label", "The words you changed aren't saved.");
    ask.style.cssText = "position:fixed;inset:auto 0 0;z-index:2;max-height:calc(100% - var(--mp-bar));overflow:auto;padding:16px 16px max(16px,env(safe-area-inset-bottom));background:#1a2620;border-top:1.5px solid #2b382f";
    ask.firstElementChild.style.fontSize = "1rem"; // grows with the letters
    const sheet = make("dialog", { className: "mp-look" }, page, full, ask);
    sheet.setAttribute("aria-label", "Your wins");
    // Escape on a computer, the phone's own Back on Android: both step back once. Escape works wherever the keyboard is.
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("click", onHelp, true);
    sheet.addEventListener("cancel", (event) => { event.preventDefault(); leave(-1); });
    sheet.addEventListener("close", () => {
      if (!look.leaving) hideBehind(false);
      if (!look.leaving && place()) root.history.go(-place().depth);
      look.leaving = false;
    });
    doc.body.append(sheet);
    root.addEventListener("popstate", show);
    guardWords(root, half);
    return { sheet, page, title, body, tabs, full, ask, asked: null, held: null, hid: [], stepping: false, drawn: "", turn: 0, opener: null, photoFrom: null, leaving: false, forHelp: false };
  }
  const setTabs = (view) => {
    for (const [name, button] of Object.entries(look.tabs)) {
      if (name === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
  };
  const CANT_OPEN = "Your wins couldn't be opened just now. Nothing has been removed. Close MindPal and open it again.";
  const note = (text, bad) => {
    const p = make("p", { className: bad ? "mp-look-bad" : "mp-look-soft", textContent: text });
    if (bad) p.setAttribute("role", "alert");
    return p;
  };

  function winItem(win) {
    const item = make("li");
    const name = () => win.text || `Photo from ${win.clock}`;
    // A screen reader hears these, so they say the words as they are now.
    const nameButtons = () => {
      item.querySelector(".mp-look-photo")?.setAttribute("aria-label", `Fill the screen: ${name()}`);
      edit.setAttribute("aria-label", `Change: ${name()}`);
    };
    if (win.photo) {
      const img = picture(win.photo, win.text ? "" : name());
      const open = make("button", { type: "button", className: "mp-look-photo", onclick: () => {
        look.photoFrom = open;
        look.full.replaceChildren(make("img", { alt: name(), src: img.src }));
        go({ ...place(), photo: true });
        look.full.focus();
      } }, img);
      item.append(open);
    }
    const text = make("p", { className: "mp-look-text", textContent: win.text, hidden: !win.text });
    const edit = make("button", { type: "button", className: "mp-look-quiet", textContent: "Change" });
    const foot = make("div", { className: "mp-look-foot" }, make("time", { textContent: win.clock }), edit);
    item.append(text, foot);
    nameButtons();
    edit.onclick = () => {
      const box = make("textarea", { value: half.get(win.id) ?? win.text });
      box.dataset.win = win.id;
      box.oninput = () => { if (box.value === win.text) half.delete(win.id); else half.set(win.id, box.value); };
      if (win.wordsOnly) box.maxLength = wins.WIN_TEXT_MAX;
      box.setAttribute("aria-label", "Words for this win");
      const wrong = note("", true);
      wrong.hidden = true;
      const button = (label, main) => make("button", { type: "button", textContent: label, className: main ? "mp-look-main" : "" });
      const keep = button("Save words", true);
      const back = button("Go back");
      const drop = button("Remove this win");
      const row = make("div", { className: "mp-wotd-row" }, keep, back, drop);
      const panel = make("div", { className: "mp-look-edit" }, box, wrong, row);
      const busy = (on) => { for (const b of panel.querySelectorAll("button")) b.disabled = on; };
      const fail = (line) => { say(wrong, line); busy(false); };
      const close = () => { half.delete(win.id); panel.remove(); foot.hidden = false; text.hidden = !win.text; edit.focus(); };
      text.hidden = foot.hidden = true;
      item.append(panel);
      box.focus();
      back.onclick = close;
      keep.onclick = async () => {
        const words = box.value.trim();
        if (!words && !win.photo) return fail("A win needs a few words or a photo. To take it away, press Remove this win.");
        busy(true);
        say(wrong, "");
        try { await change(win, words); } catch { return fail("Not saved. Your words are still here. Try again."); }
        win.text = words;
        text.textContent = words;
        nameButtons(); // before the keyboard is back on Change
        close();
      };
      drop.onclick = () => {
        const yes = button("Yes, remove it", true);
        const no = button("Keep it");
        const ask = make("div", {}, make("p", { textContent: win.photo ? "Remove this win and its photo? You can't get it back." : "Remove this win? You can't get it back." }), make("div", { className: "mp-wotd-row" }, yes, no));
        box.hidden = row.hidden = true;
        say(wrong, "");
        panel.prepend(ask);
        no.focus();
        const undo = () => { ask.remove(); box.hidden = row.hidden = false; };
        no.onclick = () => { undo(); drop.focus(); };
        yes.onclick = async () => {
          yes.disabled = no.disabled = true;
          try { await remove(win); } catch { undo(); return fail("Not removed. Try again."); }
          half.delete(win.id);
          await drawDay(place()?.day);
          look.title.focus();
        };
      };
    };
    return item;
  }

  async function drawDay(asked) {
    const turn = ++look.turn;
    let day = asked || today();
    let found = [];
    let late = false;
    let failed = false;
    try {
      found = await list(day);
      // In bed after midnight, the day being looked back on is the one that has just ended.
      if (!asked && !found.length && new Date().getHours() < EVENING_ENDS) {
        const before = await list(yesterday());
        if (before.length) { day = yesterday(); found = before; late = true; }
      }
    } catch { failed = true; }
    if (turn !== look.turn) return;
    setTabs(asked ? "days" : "tonight");
    look.title.textContent = asked ? dayName(day) : "Tonight";
    const parts = [];
    if (!asked) parts.push(note(late ? `${dayName(day)}. It's past midnight.` : dayName(day)));
    if (failed) parts.push(note(CANT_OPEN, true));
    else if (found.length) parts.push(make("ul", { className: "mp-look-wins" }, ...found.map(winItem)), make("p", { className: "mp-look-end", textContent: "That was your day." }));
    else parts.push(make("p", { textContent: asked ? "No wins left on this day." : "No wins saved yet today. Small ones count." }));
    look.body.replaceChildren(...parts);
    look.sheet.scrollTop = 0;
    look.title.focus({ preventScroll: true });
  }

  async function drawDays() {
    const turn = ++look.turn;
    let all = [];
    let failed = false;
    try { all = await list(); } catch { failed = true; }
    if (turn !== look.turn) return;
    setTabs("days");
    look.title.textContent = "Other days";
    const days = new Map();
    for (const win of all) if (win.day !== today()) days.set(win.day, [...(days.get(win.day) ?? []), win]);
    const waiting = [...days].sort((a, b) => (a[0] < b[0] ? 1 : -1));
    const listing = make("ul", { className: "mp-look-days" });
    const more = make("button", { type: "button", textContent: "Show earlier days" });
    more.onclick = (event) => {
      const added = waiting.splice(0, DAYS_AT_ONCE).map(([day, mine]) => {
        const pics = mine.filter((win) => win.photo);
        const words = mine.filter((win) => win.text).map((win) => win.text).join(". ");
        const open = make("button", { type: "button", onclick: () => go({ view: "day", day }) }, make("strong", { textContent: dayName(day) }), make("span", { className: "mp-look-soft", textContent: winsText(mine.length) }));
        if (pics.length) open.append(make("span", { className: "mp-look-thumbs" }, ...pics.slice(0, 4).map((win) => picture(win.thumb ?? win.photo, ""))));
        else if (words) open.append(make("span", { className: "mp-look-words", textContent: words }));
        return make("li", {}, open);
      });
      listing.append(...added);
      more.hidden = !waiting.length;
      if (event) added[0]?.firstElementChild.focus();
    };
    more.onclick();
    const parts = failed ? [note(CANT_OPEN, true)] : days.size ? [listing, more] : [make("p", { textContent: "Earlier days will be here from tomorrow." })];
    if (all.length) parts.push(copyPart());
    look.body.replaceChildren(...parts);
    look.sheet.scrollTop = 0;
    look.title.focus({ preventScroll: true });
  }

  /* ---------- A copy to keep ---------- */
  function copyPart() {
    const line = note("Puts all your wins and photos in one file on this phone, to read or print. Anyone who has the file can open it. MindPal can't load it back in.");
    line.setAttribute("role", "status");
    const press = make("button", { type: "button", textContent: "Save a copy" });
    press.onclick = async () => {
      press.disabled = true;
      line.textContent = "Putting your copy together…";
      try {
        const file = await copyFile(await list());
        const url = root.URL.createObjectURL(file);
        const link = make("a", { href: url, download: `my-wins-${today()}.html` });
        link.click();
        root.setTimeout(() => root.URL.revokeObjectURL(url), 60000);
        line.textContent = "Your copy is on its way to this phone's Downloads. Open it there to check it.";
      } catch {
        line.textContent = "The copy couldn't be made. Your wins are still here.";
      }
      press.disabled = false;
    };
    return make("div", { className: "mp-look-copy" }, press, line);
  }
  async function copyFile(all) {
    const type = { type: "text/html" };
    const parts = ['<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>My wins</title><style>body{max-width:620px;margin:auto;padding:20px 16px;background:#f7f8f2;color:#22332a;font:18px/1.5 system-ui,sans-serif}h1,h2{font-family:Georgia,serif;font-weight:500}img{width:100%;border-radius:14px}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 2px}small{color:#55604f}article{margin-bottom:30px}</style><h1>My wins</h1>'];
    let day = "";
    for (const win of all.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.at - b.at))) {
      if (win.day !== day) parts.push(`<h2>${escapeHtml(dayName((day = win.day)))}</h2>`);
      // One Blob per win, so months of photos don't all sit in memory as text.
      parts.push(new root.Blob([`<article>${win.photo ? `<img alt="" src="${await asData(win.photo)}">` : ""}${win.text ? `<p>${escapeHtml(win.text)}</p>` : ""}<small>${escapeHtml(win.clock)}</small></article>`], type));
    }
    return new root.Blob(parts, type);
  }

  return { list, lastDay, mountAdd, openLook, asData };
}
