/** Puts the new look of Today into the app, only while its switch is on. OFF hands back exactly what it was given. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { TODAY_LOOK_ON } from "./switch.js";

const source = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8").trim();
const plain = (rel) => source(rel).replace(/^export /gm, "");
const FONTS = ["fonts/newsreader-latin.woff2", "fonts/figtree-latin.woff2"];

/** Today's greeting as it stands. If it changes, this stops the build, so nobody loses a line of it by mistake. */
const GREETING = `(0,A.jsxs)(\`header\`,{className:\`today-greeting\`,children:[
      (0,A.jsx)(\`p\`,{className:\`eyebrow\`,children:\`TODAY\`}),
      (0,A.jsx)(\`p\`,{className:\`mp-civil-date\`,children:mpCalendar.formatCivilDate()}),
      p?(0,A.jsx)(\`p\`,{className:\`muted mp-coptic-date\`,children:mpCalendar.formatCopticLabel()}):null,
      (0,A.jsx)(\`h1\`,{children:c?\`Good \${l}, \${c}.\`:\`Good \${l}.\`}),
      (0,A.jsx)(\`p\`,{className:\`lede mp-hub-flow\`,children:mpTodaySteps.HUB_FLOW_LINE})
    ]})`;

export function addTodayLook(app, { on = TODAY_LOOK_ON } = {}) {
  if (!on) return app;
  const runtime = `var mpSky29=(function(){\n${plain("./sky.js")}\nreturn{sunAt,STEP_X,skyFor,cssSky,createSky};\n})();\n${source("../patches/today-look.inject.js")}\n`;
  const places = [
    ["code", "function Rr({name:e,", (at) => `${runtime}${at}`],
    ["greeting", GREETING, () => "(0,A.jsx)(mpLook29Top,{name:c})"],
    ["open a step", "let S=mpIndividualGrowth.nextGrowthStep(n);", (at) => `${at}mpLook29Open=F;`],
  ];
  return places.reduce((next, [label, at, put]) => {
    const found = next.split(at).length - 1;
    if (found !== 1) throw new Error(`New look of Today, ${label}: expected 1 place to join, found ${found}`);
    return next.replace(at, () => put(at));
  }, app);
}

export function addTodayLookStyles(css, { on = TODAY_LOOK_ON } = {}) {
  return on ? `${css}\n${source("../patches/today-look.css")}\n` : css;
}

/** The two fonts are kept for use without internet only while the look is on, so nobody downloads them for nothing. */
export function addTodayLookFonts(sw, { on = TODAY_LOOK_ON } = {}) {
  if (!on) return sw;
  const at = "e.precacheAndRoute([";
  if (sw.split(at).length !== 2) throw new Error("New look of Today, fonts: the offline list is not where it was");
  const missing = FONTS.filter((rel) => !sw.includes(rel)).map((rel) => {
    const revision = createHash("md5").update(readFileSync(new URL(`../../${rel}`, import.meta.url))).digest("hex");
    return `{url:"${rel}",revision:"${revision}"},`;
  });
  return sw.replace(at, () => at + missing.join(""));
}
