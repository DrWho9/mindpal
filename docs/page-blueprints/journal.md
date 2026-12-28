# Journal (My diary)

| | |
|---|---|
| **Route** | `#My diary` |
| **Nav** | Bottom tab; hub “Write this in Journal” |
| **Sources** | Vendor diary `Yi` + wins panel; IndexedDB `mindpal-private-diary-v1` |

## Purpose

Private notes on this device. Optional “Talk to diary” is a **server** feature.

## Expected UX

- Session vs device storage modes.
- Save / edit / delete notes. A line right above **Save note** says, before anything is written, that notes go when MindPal closes or reloads unless **Save on this device** is chosen. Once chosen, it says how to see them after opening MindPal again, because the page always opens on **Session only**.
- When notes are kept on this device, the storage card says how many while the page is on **Session only**, and **Open my kept notes** opens them. A key goes to the list; a finger's press never moves the page, so the card says where they are. They are only counted until then. If they can't be checked, it says so. With none, it says nothing.
- **Search diary** filters the list as you type.
- Prefill from hubs (`C(prompt)` then navigate).
- Daily wins panel above the diary.

## Enter / Send / search

Search: `onChange` only. Diary AI form submit hits `/api/diary/respond` **only** with consent — dead on github.io.

## Acceptance tests

- Search narrows visible notes.
- Hub prefill appears in the composer.
- Without a diary API, the AI toggle must not pretend a model answered.

## Known gaps

- Diary AI requires a companion/diary base. Static Pages: local notes only.
