/** The built styles without the look's later pieces, so their tests hold whether the last build had them on or off. */
import { addBarTopStyles } from "../src/bar-tops/build-step.mjs";
import { addDiaryLookStyles } from "../src/diary-look/build-step.mjs";

export const added = { bars: addBarTopStyles("", { on: true }), diary: addDiaryLookStyles("", { on: true }) };

export function bareStyles(css) {
  return Object.values(added).reduce((rest, piece) => {
    const times = rest.split(piece).length - 1;
    if (times > 1) throw new Error("a piece of the look is in the styles twice");
    return rest.replace(piece, () => "");
  }, css);
}
