# MindPal new look, piece 3

The bar and page headings use CSS only. The switch in `src/bar-tops/switch.js` is ON. To take the styles out, set it to false together with the test that says it is ON, then build. There is no application script, storage key, new control, font file or external address. The existing desktop sidebar, Today greeting, sign-in, support screen and dialog titles keep their own styles. The five existing mobile tabs can wrap as whole controls at large text sizes.

## In the build

`scripts/build.mjs` adds Today's styles first, then the bars and titles, then the diary and win pages. `scripts/verify.mjs` stops a build in which a piece doesn't match its switch. The tests take the look's later pieces out of the built styles first (`tests/look-base.mjs`), so they hold with either switch.

## Local checks

Run `node --test tests/bar-tops.test.js tests/bar-tops/look.test.mjs` from the repository root with networking disabled, the existing Playwright Core dependency and Chromium. Set `MINDPAL_CHROME` to an existing browser executable or use the Chromium executable already available to Playwright. A missing executable fails the suite. Each run creates an ephemeral test login inside a fresh browser context. The tests use a made-up profile, fulfill requests from the checked-out assets, block service workers and compare the existing page with the added stylesheet. They neither perform a build nor verify an installed offline cache.

The original page can extend horizontally at 280 and 320 pixels with doubled root text. The layout tests cover the tab targets and the Explore title, not overflow in other page content. Check real phones, the final fonts, Safari, assistive technology, keyboard focus and safety flows independently before integration is accepted.
