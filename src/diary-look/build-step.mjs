import { readFileSync } from "node:fs";
import { DIARY_LOOK_ON } from "./switch.js";

/** Lane 1 can apply this after addTodayLookStyles, before hashing the CSS. */
export function addDiaryLookStyles(css, { on = DIARY_LOOK_ON } = {}) {
  if (on !== true) return css;
  return css + "\n" + readFileSync(new URL("./pages.css", import.meta.url), "utf8");
}
