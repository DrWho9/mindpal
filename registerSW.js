/**
 * MindPal's newest version, by itself. Looks for one when MindPal opens, when it comes back to the front, and once an hour.
 * The page changes over only at a quiet moment: nothing half typed, no help or box open, nothing playing. Until then the page stays as it is.
 */
if ("serviceWorker" in navigator) {
  const shell = navigator.serviceWorker;
  // The version this page belongs to. None the very first time, until it's installed.
  let mine = shell.controller;
  const typed = new Set();
  let ready = false;
  let moving = false;
  let begun = false;
  let choosing = false;
  let picked = false;
  let looked = 0;

  const one = (what) => document.querySelector(what);
  const isFile = (el) => el?.matches?.('input[type="file"]');
  const words = (el) => (el.isContentEditable ? el.textContent : el.value);
  const isWords = (el) => el.isContentEditable || el.matches("textarea, input:not([type=checkbox]):not([type=radio])");

  /** True while a change of version could take something away from the person. When in doubt, it's true. */
  function busy() {
    // Only on Today. A chat, a diary page, a help page or a game is never shut by an update.
    const page = decodeURIComponent(location.hash.slice(1));
    if (page && page !== "Today") return true;
    if (history.state?.mpWins) return true;
    // "You can still reach support.", for somebody under 18: the address says Today, but it's a help page.
    if (one(".onboarding > h2")) return true;
    // The page's own "you'd lose this" question, asked without showing it.
    const ask = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ask);
    if (ask.defaultPrevented) return true;
    for (const el of typed) {
      if (!el.isConnected) typed.delete(el);
      else if (!isWords(el) || words(el)) return true;
    }
    if (choosing || (picked && one('[data-w="preview"]:not([hidden])'))) return true;
    if (one('[data-w="photo-say"]:not([hidden]), [data-w="save"]:disabled')) return true;
    if (one('dialog[open], [role="dialog"], [aria-modal="true"], .urgent-box, [role="alert"]:not([hidden]):not(:empty)')) return true;
    if (one('.mp-listen-play[aria-pressed="true"]')) return true;
    if ([...document.querySelectorAll("audio, video")].some((el) => !el.paused && !el.ended)) return true;
    return !!(window.speechSynthesis?.speaking || window.speechSynthesis?.pending);
  }

  function move() {
    if (mine && shell.controller && shell.controller !== mine) ready = true;
    if (!ready || moving || begun || document.hidden) return;
    try {
      if (busy()) return;
    } catch {
      return;
    }
    moving = true;
    const url = new URL(location.href);
    if (!url.searchParams.has("cb")) {
      url.searchParams.set("cb", "shell-v8");
      location.replace(url.href);
      return;
    }
    location.reload();
  }

  function look() {
    if (document.hidden || Date.now() - looked < 60000) return;
    looked = Date.now();
    shell.getRegistration("/mindpal/").then((reg) => reg?.update()).catch(() => {});
  }

  shell.addEventListener("controllerchange", () => {
    // The first time ever there is no older version to leave, so nothing has to change over.
    if (!mine) mine = shell.controller;
    else move();
  });

  // Once somebody has touched or typed, the change waits until they next come back to MindPal.
  for (const kind of ["pointerdown", "keydown", "input", "click", "wheel"]) {
    window.addEventListener(kind, () => { begun = true; }, { capture: true, passive: true });
  }
  for (const kind of ["input", "change"]) {
    window.addEventListener(kind, (event) => {
      if (isFile(event.target)) {
        choosing = false;
        picked = true;
        // The photo goes on being made ready for a moment, so this visit stays as it is.
        begun = true;
      } else if (event.target?.isConnected) typed.add(event.target);
    }, true);
  }
  // The camera or the photo list hides MindPal, and the photo arrives after it's back.
  window.addEventListener("click", (event) => { if (isFile(event.target)) choosing = true; }, true);
  window.addEventListener("cancel", (event) => { if (isFile(event.target)) choosing = false; }, true);
  // Some browsers don't say that a photo list was shut. A touch on MindPal says it.
  window.addEventListener("pointerdown", () => { choosing = false; }, { capture: true, passive: true });

  function back() {
    if (document.hidden) {
      begun = false;
      return;
    }
    move();
    look();
  }
  document.addEventListener("visibilitychange", back);
  window.addEventListener("pageshow", (event) => { if (event.persisted) back(); });
  setInterval(look, 3600000);

  window.addEventListener("load", () => {
    shell
      .register("/mindpal/sw.js", { scope: "/mindpal/" })
      .then((reg) => {
        looked = Date.now();
        return reg.update();
      })
      .catch(() => {});
  });
}
