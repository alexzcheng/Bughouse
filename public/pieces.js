/* The set. Every piece but the knight is turned on a lathe, so each is drawn as one: half a
   profile, mirrored, built up from the same foot, rings and stem. Only the heads differ, and
   the heights step down evenly from king to pawn. Units: a 100 by 100 square, centre line x = 50. */
const n = (v) => +v.toFixed(2), GIRTH = 1.16;
// half: [[x, y], [x1, y1, x2, y2, x, y] | [x, y], ...] from the top of the right side to the bottom.
function turned(half) {
  half = half.map((p) => p.map((v, i) => i % 2 ? v : v * GIRTH));
  let d = "", [x, y] = half[0];
  d = `M${n(50 + x)} ${y}`;
  const back = [];
  for (const s of half.slice(1)) {
    if (s.length === 6) { d += `C${n(50 + s[0])} ${s[1]} ${n(50 + s[2])} ${s[3]} ${n(50 + s[4])} ${s[5]}`; back.unshift(`C${n(50 - s[2])} ${s[3]} ${n(50 - s[0])} ${s[1]} ${n(50 - x)} ${y}`); }
    else { d += `L${n(50 + s[0])} ${s[1]}`; back.unshift(`L${n(50 - x)} ${y}`); }
    [x, y] = s.slice(-2);
  }
  return `${d}L${n(50 - x)} ${y}${back.join("")}Z`;
}
const ring = (y, h, w) => turned([[w - h * .5, y], [w + h * .17, y, w + h * .17, y + h, w - h * .5, y + h]]);
const stem = (y, w, to, foot) => turned([[w, y], [w, y + (to - y) * .55, foot * .62, to - (to - y) * .2, foot, to]]);
const ball = (y, r, x = r * 1.05 / GIRTH) => turned([[0, y - r], [x * .552, y - r, x, y - r * .552, x, y], [x, y + r * .552, x * .552, y + r, 0, y + r]]);
const foot = (w) => [ring(77, 6.5, w - 3), turned([[w - 2.5, 83.5], [w - .5, 83.5, w + .5, 85.5, w + .5, 87.5], [w + .5, 91], [0, 91]])];

const KNIGHT = "M30.500 78C30.500 69 38 63.500 43 57.500C45.200 54.800 46 52 45.300 48.800C41.500 52.300 37 53.800 33 54.800C31 58.600 27.600 60.600 23.800 59.500C19.200 58.200 16.600 54.600 17.500 50.400C18.500 46 23.600 42.200 26.200 36.500C28.200 31.800 29.900 27.600 34.500 24C34 19.500 34.900 14.500 37.600 9.500C41.200 11.800 44 15 45.500 18.800C60 20 72 32 73.600 50C74.600 61 72.600 70 70.500 78Z";
const SET = {
  P: { parts: [stem(51, 6.5, 78, 14.5), ball(36.500, 12.6), ring(48.5, 5, 12.5), ...foot(20)] },
  R: { parts: [stem(38, 11, 78, 16.5), turned([[0, 19.500], [4.6, 19.500], [4.6, 26], [10.4, 26], [10.4, 19.500], [18, 19.500], [18, 30.500], [18, 35.5, 15, 37.5, 11.5, 39]]), ring(38, 5, 15), ...foot(22)] },
  B: { parts: [stem(51, 6.5, 78, 15.5), ball(12.800, 3.6), turned([[0, 16], [8, 21, 14, 30, 13, 38.500], [12.500, 42.500, 9.500, 45, 8, 46.500]]), ring(45.5, 5, 13.5), ring(50.5, 3.6, 9.5), ...foot(21)], cut: "M53.500 33L61 23.500" },
  Q: { parts: [stem(48, 7, 78, 17), ball(10.500, 3.8), turned([[0, 14.200], [6, 14.200, 9.500, 18, 11, 25]]), turned([[0, 18.500], [3.300, 27], [7, 18], [10.300, 26], [14, 16.800], [15.200, 24], [20.500, 14.500], [17.500, 27, 12, 34, 9, 42]]), ring(41.5, 5, 14), ring(46.5, 3.6, 10), ...foot(23)] },
  K: { parts: [stem(49, 7.500, 78, 17.500), "M47.300 20L47.900 13.400L41.800 14.100L41.800 7.300L47.900 8L46.900 2.300L53.100 2.300L52.100 8L58.200 7.300L58.200 14.100L52.100 13.400L52.700 20Z", turned([[0, 18.500], [8, 18.500, 14, 20.500, 15.500, 24.500], [15, 32, 11, 37, 9.500, 43]]), ring(42.5, 5, 14.5), ring(47.5, 3.6, 10.5), ...foot(23.5)], cut: "M33.500 27.500C43 30 57 30 66.500 27.500" },
  N: { parts: [KNIGHT, ...foot(21)], cut: "M46.500 20.500C57.500 26 64 38 62.500 52C61.700 59 59.300 65 57 71M51.500 33C54.200 37.500 55 42.500 54 48", eye: "M32.200 35.600C33.600 32.800 36.600 32 39 33.200C38 36 35 37.200 32.200 35.600ZM22.300 50.300C23.600 49.200 25 49.600 25.400 51C24.300 52 22.800 51.800 22.300 50.300Z" },
};
// Boxwood and ebony. The seams between parts are dark on the one and light on the other.
const WOOD = {
  w: { light: "#fffaf0", body: "#f6ead2", shade: "#d9c19a", edge: "#33261b", seam: "#6b513a" },
  b: { light: "#665b55", body: "#393130", shade: "#1b1615", edge: "#120e0d", seam: "#8f8178" },
};
export function pieceSVG(color, type) {
  const c = WOOD[color], { parts, cut, eye } = SET[type];
  const outline = parts.map((d) => `<path d="${d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g"><stop stop-color="${c.body}"/><stop offset=".3" stop-color="${c.light}"/><stop offset=".55" stop-color="${c.body}"/><stop offset="1" stop-color="${c.shade}"/></linearGradient></defs>`
    + `<g fill="none" stroke="${c.edge}" stroke-width="4.400" stroke-linejoin="round">${outline}</g>`
    + `<g fill="url(#g)" stroke="${c.seam}" stroke-width="1.100" stroke-linejoin="round">${outline}</g>`
    + (cut ? `<path d="${cut}" fill="none" stroke="${c.seam}" stroke-width="1.900" stroke-linecap="round"/>` : "")
    + (eye ? `<path d="${eye}" fill="${color === "w" ? c.edge : "#d8cabb"}"/>` : "") + "</svg>";
}
// One rule per piece, so the browser decodes each drawing once.
export function installPieces() {
  const style = document.createElement("style");
  style.textContent = ["w", "b"].flatMap((c) => Object.keys(SET).map((t) => `.pc.${c}${t}{background-image:url("data:image/svg+xml,${encodeURIComponent(pieceSVG(c, t))}")}`)).join("\n");
  document.head.append(style);
}
export const pieceClass = (ch) => (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
