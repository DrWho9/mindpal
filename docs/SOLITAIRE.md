# Solitaire (MIN-07)

Klondike solitaire as a page in MindPal, with a card on Explore. **It is ON** (`src/cards/switch.js`). OFF adds nothing to the app.

- **The game** is MP-02's. `rules.mjs` is its file, byte for byte. `ui.mjs` is its file without the last three lines, which started a small program of its own to work without internet. MindPal already does that, so there is only one.
- **The page** (`src/patches/cards.inject.js`, `cards.css`) carries MP-02's buttons and wording, headed "Solitaire" instead of "Klondike practice". The words are stand-ins, for the owner to change. They promise nothing about health.
- **The pressed place says the answer** (IN10-794). Move to shows Moved or Choose a legal move on the button itself for four seconds; a chosen card has its ring; Draw shows its new number. The same words are on one line that stays just under the top bar while the board scrolls. The pressed place stays under the finger, and after a key it's brought whole into sight.
- **One press is one press** (IN10-795). A held Enter counts once, and so do two taps on one button within 0.4 of a second, on Draw too. For 0.7 of a second after a good move or a question, a second press on that place does nothing.
- **A game isn't thrown away by a slip.** New deal asks once if a card has been drawn or moved: Keep playing, or Deal again. Cards per draw counts from the next deal. End session ends at once, as before. "End this game?", "Keep playing", "Deal again" and "From the next deal." are new stand-in words.
- The page does all of this. The game's own two files are unchanged.
- **Back to Explore pressed twice opens nothing** (IN10-1122). For a second and a half after the press, a tap on that same place does nothing to the card that is there by then. Any other place, a key, the bars at the top and bottom, and every way to help answer at once.
- **It keeps nothing.** Leaving the page ends the game. There is no score, streak or timer.
- **The build** joins it in six places and stops if any of them has moved.

Checks: `node --test tests/cards.test.js`, and `MINDPAL_CHROME=<a Chrome> node --test tests/cards/browser.test.mjs`, which builds one throwaway copy with it on and one with it off.
