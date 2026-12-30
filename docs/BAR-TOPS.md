# MindPal new look, piece 3

The bar and page headings use CSS only. The switch in `src/bar-tops/switch.js` is ON. To take the styles out, set it to false together with the one line of its test that says it is ON, then build. There is no application script, storage key, new control, font file or external address. The existing desktop sidebar, Today greeting, sign-in, support screen and dialog titles keep their own styles. The five existing mobile tabs stay in one row. A name that no longer fits at large text sizes is shortened on screen.

## Short screens

All of it is for screens at least 500px high, the same limit the help box in `src/patches/reflect-chat.inject.js` uses. On a shorter one, such as a phone on its side or with the keyboard open, the original bar and titles stay, so that Send and the help box have all the room they had. There the bar only begins beside the sidebar, which lay over its first tab. On higher screens it is one row inside the space of the original bar, at every size of letters: its top edge is 60px from the bottom, the original's 61px, and with doubled letters it is still lower. The room under each page is the original's and is not changed here.

After any change here, run `tests/smoke/help-in-view.test.js` and `tests/smoke/help-page.test.js` on the built app in Chrome as well. They send a made-up message at every size, upright and on its side.

## In the build

`scripts/build.mjs` adds Today's styles first, then the bars and titles, then the diary and win pages. `scripts/verify.mjs` stops a build in which a piece doesn't match its switch. The tests take the look's later pieces out of the built styles first (`tests/look-base.mjs`), so they hold with either switch.

## Local checks

Run `node --test tests/bar-tops.test.js tests/bar-tops/look.test.mjs` from the repository root with networking disabled, the existing Playwright Core dependency and Chromium. Set `MINDPAL_CHROME` to an existing browser executable or use the Chromium executable already available to Playwright. A missing executable fails the suite. Each run creates an ephemeral test login inside a fresh browser context. The tests use a made-up profile, fulfill requests from the checked-out assets, block service workers and compare the existing page with the added stylesheet. They neither perform a build nor verify an installed offline cache.

The original page can extend horizontally at 280 and 320 pixels with doubled root text. The layout tests cover the tab targets and the Explore title, not overflow in other page content. Check real phones, the final fonts, Safari, assistive technology, keyboard focus and safety flows independently before integration is accepted.
