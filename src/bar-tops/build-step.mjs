import { readFileSync } from "node:fs";
import { BAR_TOPS_ON } from "./switch.js";

/** Append after Today's styles, before hashing the CSS. No change to HTML, JS or precache. */
export function addBarTopStyles(css, { on = BAR_TOPS_ON } = {}) {
  if (on !== true) return css;
  const styles = readFileSync(new URL("./bar-tops.css", import.meta.url), "utf8").trim();
  return css + "\n" + styles + "\n";
}
