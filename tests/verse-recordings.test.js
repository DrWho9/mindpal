import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { mergeTtsAudioCatalog, prerenderedAudioUrl, spokenMark, verseListenId } from "../src/tts/audio.js";
import { createListenController } from "../src/tts/listen-player.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const listed = JSON.parse(read("src/data/tts-audio.json"));
const catalog = mergeTtsAudioCatalog(listed);

/** The app's own verse list, read from the baseline the build starts from. */
function appObject(opening) {
  const source = read("vendor/daystart-8f78bb0/index-BiA2yEms.js");
  const start = source.indexOf(opening);
  assert.ok(start >= 0, `${opening} is in the baseline`);
  const from = source.indexOf("{", start);
  let depth = 0;
  let quote = "";
  for (let i = from; i < source.length; i += 1) {
    const c = source[i];
    if (quote) {
      if (c === "\\") i += 1;
      else if (c === quote) quote = "";
    } else if (c === "`" || c === '"' || c === "'") quote = c;
    else if (c === "{") depth += 1;
    else if (c === "}") {
      depth -= 1;
      if (!depth) return JSON.parse(JSON.stringify(runInNewContext(`(${source.slice(from, i + 1)})`)));
    }
  }
  throw new Error(`${opening} never closes`);
}

const verses = appObject("Ft={pack_id:");
const prayer = appObject("Pt={version:").entries.default.prayer.text;
const christian = verses.entries.filter((item) => item.lane === "christian");
const others = [verses.default, ...verses.entries.filter((item) => item.lane !== "christian")];

/** The words each page hands to Listen, in the page's own order. */
function pageWords(entry) {
  const noPrayer = [
    entry.verse.reference,
    entry.verse.text,
    entry.reflection,
    entry.practice?.text ? `1-min practice. ${entry.practice.text}` : "",
  ].filter(Boolean);
  return {
    full: [...noPrayer, `Prayer. ${prayer}`].join("\n\n"),
    "no-prayer": noPrayer.join("\n\n"),
    verse: `${entry.verse.reference}. ${entry.verse.text}`,
  };
}

const CUTS = ["full", "no-prayer", "verse"];

describe("the six recorded Bible mornings", () => {
  it("lists three cuts of each Christian verse, and nothing else", () => {
    assert.equal(christian.length, 6);
    assert.deepEqual(
      catalog.entries.map((row) => row.id).sort(),
      christian.flatMap((item) => [item.id, `${item.id}--no-prayer`, `${item.id}--verse`]).sort(),
    );
    for (const row of catalog.entries) {
      assert.equal(row.url, `/mindpal/audio/phase1/${row.id}.mp3`);
      assert.match(row.reads, /^[0-9a-f]{8}$/);
    }
  });

  it("plays the cut that matches the words on the page", () => {
    for (const entry of christian) {
      const words = pageWords(entry);
      for (const cut of CUTS) {
        const id = verseListenId(entry, cut);
        assert.equal(
          prerenderedAudioUrl(catalog, id, words[cut]),
          `/mindpal/audio/phase1/${id}.mp3`,
          `${id} no longer reads what the page shows: record it again, or take it off the list`,
        );
      }
    }
  });

  it("never plays over other words: another cut, another verse, or a changed line", () => {
    for (const entry of christian) {
      for (const cut of CUTS) {
        const id = verseListenId(entry, cut);
        for (const other of christian) {
          const words = pageWords(other);
          for (const shown of CUTS) {
            if (other === entry && shown === cut) continue;
            assert.equal(prerenderedAudioUrl(catalog, id, words[shown]), null);
          }
        }
        assert.equal(prerenderedAudioUrl(catalog, id, `${pageWords(entry)[cut]} Amen.`), null);
        assert.equal(prerenderedAudioUrl(catalog, id), null, "no words, no recording");
      }
    }
  });

  it("gives no other tradition, and not the default verse, a recording", () => {
    assert.ok(others.length > 6);
    for (const entry of others) {
      const words = pageWords(entry);
      for (const cut of CUTS) {
        assert.equal(prerenderedAudioUrl(catalog, verseListenId(entry, cut), words[cut]), null);
      }
    }
  });

  it("forgives a difference in spacing only", () => {
    assert.equal(spokenMark(" Peace  I leave\n\nwith you. "), spokenMark("Peace I leave with you."));
    assert.notEqual(spokenMark("Peace I leave with you."), spokenMark("Peace I leave with you"));
  });
});

describe("a recording is fetched when it is tapped", () => {
  function fakeAudioClass(made) {
    return function FakeAudio(url) {
      this.src = url || "";
      this.paused = true;
      this.play = () => Promise.resolve();
      this.pause = () => {};
      this.addEventListener = () => {};
      this.removeEventListener = () => {};
      made.push(this);
    };
  }

  it("sets no loading before the address is there", () => {
    const made = [];
    const entry = christian[0];
    const ctrl = createListenController(
      { id: verseListenId(entry, "verse"), text: pageWords(entry).verse },
      { catalog, Audio: fakeAudioClass(made) },
    );
    assert.equal(ctrl.kind, "audio");
    assert.equal(made.length, 1);
    assert.equal(made[0].preload, "none");
    assert.equal(made[0].src, `/mindpal/audio/phase1/${entry.id}--verse.mp3`);
  });

  it("keeps the phone's own voice when the words have no recording", () => {
    const made = [];
    const entry = christian[0];
    const ctrl = createListenController(
      { id: entry.id, text: pageWords(entry).verse },
      { catalog, Audio: fakeAudioClass(made), speechSynthesis: null, Utterance: null },
    );
    assert.equal(ctrl.kind, "speech");
    assert.equal(made.length, 0);
  });

  it("the line stands under the times for every recorded file, before anything is played, and not for the phone's own voice", () => {
    const player = read("src/patches/listen-player.inject.js");
    const line = "kind===`audio`?(0,A.jsx)(`p`,{className:`muted mp-listen-voice`,children:`Read by an AI voice.`}):null";
    assert.equal(player.split(line).length, 2);
    assert.ok(player.indexOf("className:`mp-listen-times`") < player.indexOf(line));
    const made = [], entry = christian[0], seen = [];
    const ctrl = createListenController(
      { id: verseListenId(entry, "verse"), text: pageWords(entry).verse },
      { catalog, Audio: fakeAudioClass(made), speechSynthesis: null, Utterance: null },
    );
    ctrl.subscribe((snap) => seen.push([snap.kind, snap.playing]));
    assert.deepEqual(seen, [["audio", false]]);
  });

  it("puts no recording in the offline store", () => {
    assert.ok(!read("sw.js").includes("audio/phase1"));
  });
});

describe("each verse page asks for its own cut", () => {
  const ux = read("src/patches/owner-ux.inject.js");
  const build = read("scripts/build.mjs");

  it("Today's verse follows the prayer on the page", () => {
    assert.ok(ux.includes("mpListenPlayer,{id:mpReadings.verseListenId(n,a?.prayer?.text?`full`:`no-prayer`),text:d,label:`Verse`}"));
    assert.ok(build.includes("mpListenPlayer,{id:mpReadings.verseListenId(e,n?.prayer?.text?`full`:`no-prayer`),text:c,label:`Verse`}"));
  });

  it("Growth and the team ritual ask for the verse alone", () => {
    assert.ok(ux.includes("id:mpReadings.verseListenId(N,`verse`)||`growth-verse`"));
    assert.ok(ux.includes("id:mpReadings.verseListenId(N,`verse`)||`ritual-verse`"));
    assert.ok(!/mpListenPlayer,\{id:N\.id/.test(ux));
  });

  it("the build puts the list where the player looks for it", () => {
    assert.ok(read("src/tts/listen-player.js").includes("globalThis.mpTtsAudio"));
    assert.ok(build.includes("globalThis.mpTtsAudio=mpTtsAudio;"));
  });

  it("the runtime hands the pages what they call", () => {
    assert.match(build, /return\{PACK_A_ID[^}]*\bverseListenId\b/);
  });
});
