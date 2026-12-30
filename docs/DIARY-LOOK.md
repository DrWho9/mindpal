# My diary and win sheets · Piece 5

This change is ON, by `src/diary-look/switch.js`. To take it out, set that to false together with the one line of its test that says it is ON, then build. It adds CSS to the existing diary panels, note editor, saved notes and the Tonight and Other days sheets. It leaves the live controls and text in place. No app JavaScript, data handling, requests, fonts, build list or menu changes are included.

## In the build

`scripts/build.mjs` adds Today's styles first, then the bars and titles, then the diary and win pages. `scripts/verify.mjs` stops a build in which a piece doesn't match its switch. The tests take the look's later pieces out of the built styles first (`tests/look-base.mjs`), so they hold with either switch.

## Builder tests

Use the existing Node, playwright-core and Chromium, with IP networking disabled. Set `MINDPAL_CHROME` to the path of an existing Chromium executable or use the browser already configured for Playwright. The test uses a made-up local profile with a fresh in-memory password for each run. It intercepts the page requests and fulfills them from the checkout, returning the static site's 404 for the Companion status probe. Service workers are blocked.

```
node --test tests/diary-look.test.js tests/diary-look/pages.test.mjs tests/daily-wins.test.js tests/win-photos.test.js tests/help-page.test.js
```

The browser comparison uses the current checked-in assets. It serves original, default OFF and test-only ON CSS with the same page and script. It compares screenshots for OFF, controls, words, help placement and reachability, session and persistent browser storage, and request lists. Layout checks cover 280, 320, 390, 768, 844 and 1280 pixels, light and dark preferences, landscape and a doubled root size. These are scoped builder tests. No integrated build or device approval is implied.

## Independent check requested

Lane 3 on the Crabby account, or another available checker on a different account who built none of the pages, should compare both states with the final fonts and the joined build. Check small screens, keyboard and screen-reader focus, kept versus session notes, unsaved edits, photo wins, Help and the unchanged words around privacy and loss of data. Refer sensitive lines to John. Keep the public source and switches unchanged.
