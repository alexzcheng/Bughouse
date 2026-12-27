// The kitchen window: Chef Gambit calls out what is happening while you play.
import { cook } from "/art.js";
import { swing } from "/motion.js";
const make = (cls, html = "") => Object.assign(document.createElement("div"), { className: cls, innerHTML: html });
export const kitchen = make("kitchen");
const view = make("k-window", `${cook()}<div class="k-rail"></div><div class="k-sill"><div class="it wB"></div><div class="it wP"></div><div class="it bP"></div></div>`);
const slip = make("k-slip"), line = document.createElement("b");
slip.append(line);
view.append(slip);
kitchen.append(view);

let back;
// mood: "" at rest, "happy" to wave the spatula, "sweat" when things get hot.
export function call(text, mood = "", hold = 5000) {
  line.textContent = text;
  view.className = "k-window"; view.offsetWidth; view.className = "k-window " + mood;
  swing(slip, mood ? 10 : 4, 1000);
  clearTimeout(back);
  if (hold) back = setTimeout(() => { view.className = "k-window"; line.textContent = REST[Math.floor(Math.random() * REST.length)]; }, hold);
}
const REST = ["Grill's hot.", "What'll it be?", "Keep 'em coming.", "Eyes on your board.", "Need something? Holler."];
