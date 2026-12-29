# The new look of Today, piece 1

ON since 29 December 2026. `src/today-look/switch.js` holds the one switch. If it is turned off, the build gives the same script, styles, page and offline list as without it, byte for byte.

| | |
|---|---|
| **Joins the app** | `src/today-look/build-step.mjs`, called four times from `scripts/build.mjs` |
| **The top of Today** | `src/patches/today-look.inject.js` |
| **The sky** | `src/today-look/sky.js` |
| **Styles** | `src/patches/today-look.css`, counted only while Today is open (`.mp-look-29` on the page) |
| **Fonts** | `fonts/`, Newsreader and Figtree, SIL Open Font Licence, from our own address, kept for use without internet only while the look is on |

## What it does

- One sky behind Today. Before the first step the sun is under the horizon. Each finished step of Individual Growth lifts it; a skipped step says so and the sun doesn't stop there. In the evening there is a moon, no line of steps and no main button.
- One main button opens the next step through the list that is already there. For a moment after it, a second tap in the same place presses nothing in Today's panels. The bars and **Need support?** never wait.
- Every panel, word and control of Today is still there, in its order. Two lines are new: **Start my morning** (then **Next: the verse**, **Next: a short read**, **Next: one win**) and **Your morning is done**.
- It only reads the finished steps. It writes nothing to the phone.

## What it leaves alone

The help box, 000, Lifeline, **Need support?**, the bars, every other page, sheets and dialogs. The two bars let the page show through, so the look gives them back the colour they stand on today.

## Words can always be read

Light words: the sky under them is held at a brightness where they reach 4.5. After the fourth step, in the light setting, it is full daylight and the words are dark. They change once, on the way, together with the sky.

## When it is turned on

1. Set `TODAY_LOOK_ON = true`, then `npm run build`.
2. If somebody has changed Today's greeting or the growth card's first lines, the build stops and says which. Bring the change into `build-step.mjs` and `today-look.inject.js`.
3. Run `node --test tests/today-look/look.test.mjs` while it is still off: it turns the look on in a throwaway copy.

Not tried yet: a real phone, Safari, a screen reader.
