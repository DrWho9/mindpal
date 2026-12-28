# Today

| | |
|---|---|
| **Route** | `#Today` (home; `mpNav.HOME_ROUTE`) |
| **Nav** | Bottom tab, MindPal brand, `mpGoHome` |
| **Sources** | `src/patches/owner-ux.inject.js` (`Rr` / day bands), `src/today/steps.js`, `src/today/wins.js`, `src/today/team-ritual.js`, `src/data/problem-hubs.json` |

## Purpose

Morning → Day → Night hub. One day’s steps, optional team ritual, Support/Growth chips, Maddy teaser. Not a feelings dump (that button is build-hidden).

## Expected UX

- Greeting + civil date; optional Coptic date if enabled.
- **Win of the day** is the first control after the greeting, above Individual Growth. It is always on. It is not a numbered step, not “Step 0”, and not an entry in `STEP_IDS` / `STEP_META`. Step 1 in that model is still Readings; the hub does not mount a Readings row (the morning band is Individual Growth, whose first numbered row is Step 1 · Settle / breathe).
- The card adds a win: **Take a photo**, **Choose a photo**, typed words, **Save**. Photos are redrawn smaller on the phone, which drops place and phone details. A win can be a photo, words, or both. An unfinished win is kept as a draft, because MindPal reloads itself after an update.
- When an earlier day has wins, one line on the card names the last one, such as **Yesterday: 3 wins**, with one small picture if there is one. A tap opens that day. With none, the card says nothing about it. If they can't be read, it says so. The card looks again when the person comes back, so it is right after midnight by the phone's own clock.
- **Tonight** and **Other days** open a dim full-screen sheet. Back on the phone steps out of it. It fills the screen, so a press on its empty part does nothing and nothing behind it can be pressed. Wins can be changed or removed there. **Save a copy** (Other days) makes one file on the phone.
- While that sheet is open, **Tab** stays in it and a screen reader finds nothing behind it. **Escape** goes one step, as Back does, from anywhere in it, and closing puts the keyboard back on what opened it. If the words of a win were changed and not saved, **Escape** and **Close** ask first. Back, **Tonight** and **Other days** keep them, and they are there when **Change** is pressed again, while Today stays open. Holding **Enter** down is one press.
- New wins from this card are kept in IndexedDB (`mindpal-daily-win-photos-v1`). Words from Evening, Growth and Journal, and everything saved before, stay in `mindpal.dailyWins.v1` and show in the same lists. Nothing is uploaded.
- Words are typed. The card has no Speak button, uses no microphone and points to none (owner's decision, 25 December 2026).
- **Do this next** on the current step. Rows open `#Readings`, `#Focus`, `#Later`, `#Evening`.
- Support (“When it's heavy”) and Growth (“Build strength”) chips expand, then **Open hub** → `#Problem`.
- Faith chip hidden when the local profile is secular.
- Optional **Work team morning ritual** card → `#Team morning`.
- **Open Watch with Maddy** → `#Explore`.
- First-run overlays: faith, then age/gender + two MindPal facts (if the gate did not already collect them).

## Enter / Send / search

No page-level search. **Enter** in `#mp-win-winOfDay` starts a new line; **Save** saves. Evening (`#mp-win-evening`) and Journal still save into the same list, so Night can review what was added in the morning.

## Content sources

`mindpal.todaySteps.v1`, `mindpal.dailyWins.v1`, `mindpal-daily-win-photos-v1`, `mpProblemHubs`, Maddy catalog, faith verse catalog (collapsed).

## Acceptance tests

- Brand from any sheet returns here and closes dialogs.
- Each step row changes hash to the matching lane.
- Win of the day is visible above Individual Growth Step 1 without opening Evening. **Save** keeps the photo and words together.
- Support/Growth **Open hub** sets `mindpal.selectedProblem.v1` and opens `#Problem`.
- Youth teaser and “Help with how I’m feeling” stay unmounted on adult Today.

## Known gaps

- No Live AI on this page.
- The camera from the Android home-screen icon has not been tested on a real phone.
- MindPal cannot load a saved copy back in.
- Wins belong to this browser, not to a MindPal profile: two profiles on one phone see the same wins.
- Any other site served from the same `github.io` address could read this storage.
- Youth teaser is intentionally hidden in adult mode.
