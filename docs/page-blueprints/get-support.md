# Get support

| | |
|---|---|
| **Route** | `#Get support` |
| **Nav** | Footer “Help is always available”, Companion / Reflect / hubs “Need support” |
| **Sources** | Vendor `$i` |

## Purpose

Human crisis and support links. MindPal does not monitor or call anyone.

## Expected UX

- Australia: 000, Lifeline 13 11 14, plus a country selector for other listed lines.
- For Australia the page opens with two buttons, Call 000 then Lifeline 13 11 14, whole on the screen and above “Where are you?”. They repeat the page's own words; every other word stays where it was.
- Neither button, nor any call or text lower down, opens under the place just pressed to get here while there is room. On a small screen with large letters the two are drawn closer together, and the screen may be moved off the bar on top, to make room. On a small phone turned on its side with large letters, both go beside the place just pressed, one above the other. Where there is still no room, being seen comes first. No press is ignored and there is no timer.
- Copy: not monitored; in immediate danger call emergency services.

## Enter / Send / search

None. Links are `tel:` / `https:`.

## Acceptance tests

- Route mounts (not a dead hash).
- 000 and Lifeline are whole on the screen at 320 by 300 up to 844 by 390, with letters doubled, and after turning (`tests/smoke/help-page.test.js`).
- Help CTAs from Companion / Reflect / hubs land here.

## Known gaps

- Not a counselling service. Line list is a static vendor set.
