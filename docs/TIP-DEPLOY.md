# Tip-deploy checklist (Pages cache)

**Never clear site data on a phone someone uses.** Their wins, photos, diary and settings are kept only in that browser. "Clear site data", "Clear storage", or removing MindPal's data deletes them for good, and nothing can bring them back.

The first load after a GitHub Pages tip deploy can still show the previous version, because the old service-worker shell answers first (seen after #31 Feelings and #36 Reflect tip-fix). The new shell takes over by itself and reloads the page once. Nothing kept on the phone is touched.

## After deploy

1. Confirm tip `index.html` / `sw.js` point at the **new** hashed JS, not the last tip hash.
2. On the device that smokes tip: open MindPal, wait for it to reload, then close it fully and open it again. If the old version is still there, open `https://<host>/mindpal/?cb=<new>` (this branch: `?cb=shell-v8`).
3. View-source / Network: the script must be the new `assets/index-….js`. If the previous hash is still there, wait a few minutes (Pages caches for a short time) and repeat step 2. On a test device only, DevTools > Application > Service workers > **Unregister** also drops the old shell and leaves storage alone.
4. Check that wins saved before the deploy are still there.

## Service worker prefix

Bump the Workbox precache prefix when tip hashes change so old shells are not reused. Tip `d6acf3d` ships `mindpal-shell-v7`. This candidate prepares **`mindpal-shell-v8`** and `?cb=shell-v8`. It is not deployed.
