// Original piece set, drawn on a 100x100 grid. Each piece is a list of shapes;
// every shape is painted in shade first, then again in the base colour nudged
// up-left and clipped to itself, which gives a soft lit edge without gradients.
const BASE = "M23 89V85C23 79 28 76 34 76H66C72 76 77 79 77 85V89C77 91 76 92 74 92H26C24 92 23 91 23 89Z";
const SHAPES = {
  P: ["M43 48H57C57 60 62 69 70 78H30C38 69 43 60 43 48Z",
      "M50 16A15.5 15.5 0 1 1 49.9 16Z",
      "M37 45H63C66 45 67 47 67 49S66 53 63 53H37C34 53 33 51 33 49S34 45 37 45Z", BASE],
  R: ["M36 42H64L68 78H32Z",
      "M27 17C27 15 28 14 30 14H37C39 14 40 15 40 17V22H45V17C45 15 46 14 48 14H52C54 14 55 15 55 17V22H60V17C60 15 61 14 63 14H70C72 14 73 15 73 17V35C73 40 70 43 65 43H35C30 43 27 40 27 35Z",
      BASE],
  B: ["M42 62H58C58 70 62 74 68 78H32C38 74 42 70 42 62Z",
      "M50 8A6.5 6.5 0 1 1 49.9 8Z",
      "M50 18C62 27 70 38 70 48C70 56 65 61 59 63H41C35 61 30 56 30 48C30 38 38 27 50 18Z",
      "M37 59H63C66 59 67 61 67 63S66 67 63 67H37C34 67 33 65 33 63S34 59 37 59Z", BASE],
  N: ["M71 78H30C29 66 37 59 45 52C47 50 46 48 43 49C38 51 35 52 32 56C29 60 24 61 20 58C15 55 15 50 17 46C20 39 25 33 28 27C29 22 29 16 31 11C32 9 34 9 36 11L43 18C64 17 77 34 76 56C76 65 74 71 71 78Z",
      BASE],
  Q: ["M15 35L30 78H70L85 35L68 52L64 26L50 49L36 26L32 52Z",
      "M15 27A6 6 0 1 1 14.9 27Z", "M35 16A6 6 0 1 1 34.9 16Z", "M65 16A6 6 0 1 1 64.9 16Z",
      "M85 27A6 6 0 1 1 84.9 27Z", BASE],
  K: ["M46 7C46 6 47 5 48 5H52C53 5 54 6 54 7V12H59C60 12 61 13 61 14V18C61 19 60 20 59 20H54V32H46V20H41C40 20 39 19 39 18V14C39 13 40 12 41 12H46Z",
      "M50 36C55 26 67 24 76 29C87 35 88 48 81 59C77 66 72 71 70 78H30C28 71 23 66 19 59C12 48 13 35 24 29C33 24 45 26 50 36Z",
      BASE],
};
// Inner marks: [path, width]; stroked in the detail colour.
const MARKS = {
  P: [], R: [["M37 43H63", 2.5]], B: [["M50 32V48M42.5 40H57.5", 4]],
  N: [["M58 28C66 35 69 45 68 58", 3.2]],
  Q: [["M31 68C43 64 57 64 69 68", 3]],
  K: [["M50 37V62", 3], ["M31 68C43 64 57 64 69 68", 3]],
};
const INK = {
  w: { fill: "#fbfaf8", shade: "#d3cfc9", line: "#55514d", mark: "#a5a09a", eye: "#55514d" },
  b: { fill: "#605d5a", shade: "#474441", line: "#262422", mark: "#8f8b87", eye: "#e4e1dd" },
};

export function pieceSVG(color, type) {
  const c = INK[color];
  let clips = "", body = "";
  SHAPES[type].forEach((d, i) => {
    clips += `<clipPath id="c${i}"><path d="${d}"/></clipPath>`;
    body += `<path d="${d}" fill="${c.shade}"/>` +
      `<g clip-path="url(#c${i})"><path d="${d}" fill="${c.fill}" transform="translate(-5 -2)"/></g>` +
      `<path d="${d}" fill="none" stroke="${c.line}" stroke-width="3.2" stroke-linejoin="round"/>`;
  });
  for (const [d, w] of MARKS[type])
    body += `<path d="${d}" fill="none" stroke="${c.mark}" stroke-width="${w}" stroke-linecap="round"/>`;
  if (type === "N") body += `<circle cx="39" cy="31" r="3.1" fill="${c.eye}"/><circle cx="23" cy="51" r="1.9" fill="${c.eye}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${clips}</defs>${body}</svg>`;
}

// Expose every piece as a CSS class: .pc.wN, .pc.bQ, ...
export function installPieces() {
  let css = "";
  for (const color of "wb") for (const type of "PNBRQK")
    css += `.pc.${color}${type}{background-image:url("data:image/svg+xml,${encodeURIComponent(pieceSVG(color, type))}")}\n`;
  const el = document.createElement("style");
  el.textContent = css;
  document.head.append(el);
}
// 'N' -> 'wN', 'n' -> 'bN'
export const pieceClass = (ch) => (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
