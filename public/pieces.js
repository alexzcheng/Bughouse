// The counter set: every piece is something off a diner counter whose outline already
// is that chess piece. Pawns are shakers (white has the salt, black the pepper), rooks
// boxes of fries, bishops squeeze bottles, queens sundaes and kings coffee urns; the
// knight is the chrome horse off the hood of the car outside. Drawn on a 100x100 grid
// and lit from the upper left. PLAIN, further down, is the standard set.

// Left half of a turned shape, top middle to bottom middle -> the whole outline.
function turn(half) {
  const [m, ...segs] = half.match(/[MLC][^MLC]*/g).map((s) => [s[0], s.slice(1).trim().split(/[\s,]+/).map(Number)]);
  let at = m[1], out = `M${at}`, back = "";
  for (const [c, n] of segs) {
    out += c + n.join(" ");
    const pts = [at]; for (let i = 0; i < n.length; i += 2) pts.push([n[i], n[i + 1]]);
    at = pts.at(-1);
    back = c + pts.slice(0, -1).reverse().map(([x, y]) => `${100 - x} ${y}`).join(" ") + back;
  }
  return out + `L${100 - at[0]} ${at[1]}` + back + "Z";
}
const stops = (list) => list.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("");
// glaze: porcelain or black enamel; metal: chrome, or smoked chrome; trim: the pinstripes.
const SIDES = {
  w: {
    line: "#2a1c1e", seam: "#9d938d", dim: "#c9c0b9", hi: "#fff", trim: "#cf2a20", hole: "#59636b", fry: ["#ffe9ad", "#f7d383", "#d9a94e"], cream: "#fffaf0", sauce: "#cf2a20",
    glaze: [[0, "#bdb3ac"], [.1, "#ece7e0"], [.28, "#fff"], [.52, "#f8f4ee"], [.8, "#d2c9c1"], [.93, "#b1a69f"], [1, "#d6cec7"]],
    metal: [[0, "#79848c"], [.12, "#dde4e9"], [.27, "#fff"], [.43, "#c0c9d0"], [.5, "#75808a"], [.57, "#a9b4bc"], [.82, "#f1f4f6"], [1, "#89949c"]],
    glass: [[0, "#aab7bd"], [.12, "#e3ebee"], [.28, "#fff"], [.55, "#dde6ea"], [.9, "#a5b2b8"], [1, "#d5dee2"]],
  },
  b: {
    line: "#0a0607", seam: "#050304", dim: "#54484a", hi: "#c9bcbe", trim: "#e3a63a", hole: "#000", fry: ["#6b5a47", "#4a3d31", "#241c17"], cream: "#4b3a34", sauce: "#e3a63a",
    glaze: [[0, "#0d090a"], [.1, "#2b2325"], [.26, "#7d7173"], [.38, "#3d3335"], [.6, "#231b1d"], [.9, "#0b0708"], [1, "#372d2f"]],
    metal: [[0, "#15171a"], [.12, "#535c63"], [.26, "#c3ccd2"], [.36, "#66717a"], [.5, "#1b1e21"], [.6, "#2d3338"], [.82, "#6f7a83"], [1, "#1f2327"]],
    glass: [[0, "#1c1718"], [.12, "#4a3f41"], [.27, "#96898b"], [.4, "#554a4c"], [.65, "#332a2c"], [.92, "#171112"], [1, "#4a4042"]],
  },
};
const FOOT = turn("M50 87L25 86.500C22 88 20 90.500 20 93C20 96 23 97 27 97.400C36 98.400 43 98.600 50 98.600");
const TIER = turn("M50 79L32 79C29 81.500 25.500 84 25 87.500C33 90.500 42 91 50 91");
// Every part is [fill, path]; the outline goes round them all together, seams inside stay thin.
const SET = {
  P: (c) => ({
    parts: [["metal", FOOT], ["glaze", TIER], ["glass", turn("M50 44L38 44C38 57 34.500 69 30 80C38 83.500 44 84 50 84")],
      ["metal", turn("M50 21C40.500 21 35 27.500 34.500 38C40 41 45 41.500 50 41.500")], ["metal", turn("M50 38.500L33.500 37.500C31.300 38 31.300 43.500 33.500 44.200C40 46.800 45 47 50 47")]],
    over: fill("glaze", turn("M50 59.500C45 59.500 40 59 36.500 58C35 66 32.500 73.500 30 80C38 83.500 44 84 50 84")) + line("M43.500 47C43 60 41 72 38.500 82M56.500 47C57 60 59 72 61.500 82", c.dim, 1.1) +
      [[50, 26], [43.500, 29.500], [56.500, 29.500], [46.500, 34], [53.500, 34]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.700" ry="1.350" fill="${c.hole}"/>`).join(""),
  }),
  R: (c) => {
    const fry = (x, y, w, back) => [back ? "fryb" : "fry", `M${x} ${y + 2.500}L${x + 2.500} ${y}H${x + w}V54H${x}Z`];
    return {
      parts: [["metal", FOOT], ["glaze", TIER], fry(37, 25, 10, 1), fry(53.500, 25, 10, 1), fry(25.500, 14, 13), fry(43.500, 11, 13), fry(61.500, 14, 13), ["glaze", turn("M50 47.500C40 47.500 31 44 24.500 36L30.500 80C38 83.500 44 84 50 84")]],
      over: [25.500, 43.500, 61.500].map((x, i) => { const y = [14, 11, 14][i]; return `<path d="M${x + 1} ${y + 3}L${x + 3} ${y + 1}H${x + 12}L${x + 10} ${y + 3.500}H${x + 1}Z" fill="${c.fry[0]}"/><path d="M${x + 10} ${y + 3.500}L${x + 12.200} ${y + 1}V46L${x + 10} 48Z" fill="${c.fry[2]}"/>`; }).join("") +
        `<clipPath id="bx"><path d="${turn("M50 47.500C40 47.500 31 44 24.500 36L30.500 80C38 83.500 44 84 50 84")}"/></clipPath><g clip-path="url(#bx)">${line("M50 45V86M41.500 44L43 86M58.500 44L57 86M33.500 40L36.500 86M66.500 40L63.500 86", c.trim, 2.6)}</g>` +
        line("M26 38.500C32.500 45.500 40.500 49.700 50 49.700S67.500 45.500 74 38.500", c.hi, 1.4),
    };
  },
  N: (c) => ({
    parts: [["metal", FOOT], ["glaze", TIER],
      ["fin", "M66 45C77 47.500 86 57 88.500 71C81.500 65.500 75 64 68.500 66C69.500 59 68.500 51.500 66 45Z"], ["fin", "M58 28C70.500 27 83 35 90 49C81.500 45.500 73.500 45 66.500 48C65 40.500 62 34 58 28Z"], ["fin", "M45 15.500C57 9 73.500 13.500 84.500 26.500C75 25 66 26 59.500 31C56 24.500 51 19 45 15.500Z"],
      ["coat", "M46 7.500C48.500 11.500 49.500 14.500 52 17.500C64 24 72.500 39 72 57C71.700 67 70.500 74 69.500 80C62 84 40 84 31.500 80C31.500 70.500 37 65 42.500 60C46.500 56.500 48 53.500 47.500 50.500C43.500 54 38.500 55.800 33.500 56.500C31 60.500 27 63.500 22.500 62.300C17 61 13.500 57 14 52C15 46.500 21 42 25 34C27 29.500 29 25.500 33.500 22C34.500 16 39 10.500 46 7.500Z"]],
    over: `<clipPath id="nk"><path d="M46 7.500C48.500 11.500 49.500 14.500 52 17.500C64 24 72.500 39 72 57C71.700 67 70.500 74 69.500 80C62 84 40 84 31.500 80C31.500 70.500 37 65 42.500 60C46.500 56.500 48 53.500 47.500 50.500C43.500 54 38.500 55.800 33.500 56.500C31 60.500 27 63.500 22.500 62.300C17 61 13.500 57 14 52C15 46.500 21 42 25 34C27 29.500 29 25.500 33.500 22C34.500 16 39 10.500 46 7.500Z"/></clipPath>
      <g clip-path="url(#nk)"><path d="M52 17C61 34 63 58 52 84H76V20Z" fill="${c.line}" opacity=".13"/>${line("M40.500 19C46 28 47.500 40 47 51M25.500 33.500C31.500 38 36 45.500 36.500 56", c.trim, 2.7)}</g><circle cx="46.500" cy="37.500" r="3" fill="${c.trim}" stroke="${c.line}" stroke-width="1"/>` +
      line("M41.500 14.500C40.500 17 40 19.500 40.500 22", c.seam, 1.5) + line("M17.500 57C20 58.300 23.500 58 26 56", c.line, 1.5) + `<path d="M32 32.500C34.500 29.300 39 29.300 41 32C38.500 35 34.500 35.300 32 32.500Z" fill="${c.line}"/><circle cx="35.700" cy="31.300" r="1.200" fill="#fff"/><ellipse cx="19.300" cy="50.500" rx="1.700" ry="1.200" fill="${c.line}" transform="rotate(-40 19.300 50.500)"/>`,
  }),
  B: (c) => ({
    parts: [["metal", FOOT], ["glaze", TIER], ["glaze", turn("M50 57L39.500 57C39.500 67 36 74 31 80C38 83.500 44 84 50 84")],
      ["glaze", turn("M50 13L48 13C46 22 34 31.500 32.500 45C32.300 49.500 34 52.500 36.500 54.500C42 57 46 57.300 50 57.300")], ["sauce", "M50 3.500C52.500 7.500 54.800 9.800 54.800 12.600A4.800 4.800 0 0 1 45.200 12.600C45.200 9.800 47.500 7.500 50 3.500Z"],
      ["metal", turn("M50 54L36 53C33 53.500 33 59.500 36 60.300C41 62.500 46 62.800 50 62.800")]],
    over: line("M54.500 24.500C58 30 60.500 34.500 61.500 40.500", c.line, 3.4) + line("M55.700 24.300C59.200 29.800 61.700 34.300 62.800 40.300", c.hi, 1) + line("M36.200 74.500C40 76.300 45 77 50 77S60 76.300 63.800 74.500M34.800 77.300C39 79.300 44.500 80 50 80S61 79.300 65.200 77.300", c.trim, 1.5),
  }),
  Q: (c) => ({
    parts: [["metal", FOOT], ["glaze", TIER], ["cream", "M20 38C13.500 32 12 24 14.500 16.500C21 18.500 25.500 22.500 28 27.500C27.500 20 29.500 13 34.500 7.500C39.500 11 42.800 15.500 44.500 20.500H55.500C57.200 15.500 60.500 11 65.500 7.500C70.500 13 72.500 20 72 27.500C74.500 22.500 79 18.500 85.500 16.500C88 24 86.500 32 80 38C70 45 30 45 20 38Z"],
      ["glass", turn("M50 41C38 41 27 39.500 18.500 36C19.500 52 29 62 41 67C44 69 44.500 71.500 43 74C40.500 77 36 79 32 80.500C39 83.500 44 84 50 84")], ["cherry", "M50 9.500A7.600 7.600 0 1 1 49.900 9.500Z"]],
    over: line("M31 41C33 52 38.500 60.500 45 66.500M42 42.500C43 53 45.500 61 48 67M69 41C67 52 61.500 60.500 55 66.500M58 42.500C57 53 54.500 61 52 67", c.dim, 1.2) + line("M19.500 39.500C28 42.700 38.500 44.200 50 44.200S72 42.700 80.500 39.500", c.trim, 1.7) + line("M50.500 10C51 6 53.500 3.500 57 2.500", c.line, 1.8) + `<ellipse cx="47.300" cy="14.300" rx="2" ry="1.500" fill="#fff" opacity=".9"/>` +
      line("M21 31C19 28 18 25 18 21.500M35.500 29C33.500 24 33.800 18.500 35.800 13.500M64.500 29C66.500 24 66.200 18.500 64.200 13.500M79 31C81 28 82 25 82 21.500", c.dim, 1.6),
  }),
  K: (c) => ({
    parts: [["metal", FOOT], ["glaze", TIER], ["ear", "M29 47C17 44.500 15 62.500 29.500 64.500"], ["ear", "M71 47C83 44.500 85 62.500 70.500 64.500"],
      ["glaze", turn("M50 40L28.500 40C24.500 52 25.500 67 33.500 80C39 83.500 44 84 50 84")], ["metal", turn("M50 2.500L47 2.500C46 2.500 45.700 3 45.700 4L45.700 8.500L41 8.500C40 8.500 39.700 9 39.700 10L39.700 14C39.700 15 40 15.500 41 15.500L45.700 15.500L45.700 25L50 25")],
      ["metal", turn("M50 22.500C38 22.500 31.500 28.500 30 38C37 41 43.500 41.500 50 41.500")], ["metal", turn("M50 38.500L28.500 37C25.800 37.500 25.800 43 28.500 43.800C36 46.300 43 46.700 50 46.700")]],
    over: line("M26.800 52C34 54.500 42 55.200 50 55.200S66 54.500 73.200 52M26.900 55.500C34 58 42 58.700 50 58.700S66 58 73.100 55.500", c.trim, 1.7) +
      `<path d="M47 67H53V73.500L51.500 77.500H48.500L47 73.500Z" fill="url(#metal)" stroke="${c.line}" stroke-width="1.300"/><path d="M44 63.500H56V67H44Z" fill="${c.trim}" stroke="${c.line}" stroke-width="1.200" stroke-linejoin="round"/>`,
  }),
};
const line = (d, color, w) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (id, d) => `<path d="${d}" fill="url(#${id})"/>`;

function counterSVG(color, type) {
  const c = SIDES[color], { parts, over } = SET[type](c), rim = color === "w" ? 4.8 : 4.4, ear = (d, col, w) => line(d, col, w);
  const across = (id, s, more = 'x2="1" y2="0"') => `<linearGradient id="${id}" ${more}>${stops(s)}</linearGradient>`;
  const defs = across("glaze", c.glaze) + across("metal", c.metal) + across("glass", c.glass) + across("fry", [[0, c.fry[1]], [1, c.fry[1]]]) + across("fryb", [[0, c.fry[2]], [1, c.fry[2]]]) +
    across("fin", [[0, c.metal[2][1]], [.4, c.metal[3][1]], [.62, c.metal[4][1]], [.8, c.metal[6][1]], [1, c.metal[0][1]]], 'x1=".3" y1="0" x2=".7" y2="1"') +
    across("coat", color === "w" ? [[0, "#fff"], [.45, "#fbf7f1"], [.8, "#ddd4cc"], [1, "#b9aea7"]] : [[0, "#85787a"], [.22, "#564a4c"], [.5, "#2f2628"], [1, "#0f0b0c"]], 'x1=".15" y1=".1" x2=".95" y2=".85"') +
    across("cream", color === "w" ? [[0, "#fff"], [.6, "#fff6e4"], [1, "#e2cfae"]] : [[0, "#8b6e60"], [.5, "#5a4238"], [1, "#2b1d18"]], 'x2=".6" y2="1"') +
    `<radialGradient id="cherry" cx=".36" cy=".32" r=".75">${stops([[0, "#ff7a68"], [.4, "#dd2a1f"], [1, "#7d0d0a"]])}</radialGradient><radialGradient id="sauce" cx=".4" cy=".5" r=".7">${stops(color === "w" ? [[0, "#ff6a58"], [.5, "#cf2a20"], [1, "#8d120d"]] : [[0, "#ffd98a"], [.5, "#e3a63a"], [1, "#96600f"]])}</radialGradient>`;
  let under = "", body = "";
  for (const [f, d] of parts) {
    if (f === "ear") { under += ear(d, c.line, 4.4 + rim); body += ear(d, c.metal[4][1], 4.4) + ear(d, c.metal[2][1], 1.6); continue; }
    under += `<path d="${d}" fill="${c.line}" stroke="${c.line}" stroke-width="${rim}" stroke-linejoin="round"/>`;
    body += `<path d="${d}" fill="url(#${f})" stroke="${c.seam}" stroke-width=".9" stroke-linejoin="round"/>`;
  }
  // The pinstripes round the foot, on every piece.
  const foot = line("M27.500 84.500C34.500 87.200 42 87.800 50 87.800S65.500 87.200 72.500 84.500", c.trim, 1.6);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs>${under}${body}${foot}${over}</svg>`;
}

// ---- the standard set -----------------------------------------------------------
const BASE = "M23 89V85C23 79 28 76 34 76H66C72 76 77 79 77 85V89C77 91 76 92 74 92H26C24 92 23 91 23 89Z";
const PLAIN = {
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
const INKS = {
  diner: { w: { fill: "#fffefa", shade: "#d8cebf", line: "#1d1416", mark: "#a3968c", eye: "#1d1416" }, b: { fill: "#352b2e", shade: "#191213", line: "#0b0708", mark: "#b3a7a9", eye: "#fffefa" } },
  classic: { w: { fill: "#fbfaf8", shade: "#d3cfc9", line: "#55514d", mark: "#a5a09a", eye: "#55514d" }, b: { fill: "#605d5a", shade: "#474441", line: "#262422", mark: "#8f8b87", eye: "#e4e1dd" } },
};
const ink = (color) => (INKS[document.documentElement.dataset.theme] || INKS.diner)[color];


function plainSVG(color, type) {
  const c = ink(color);
  let clips = "", body = "";
  PLAIN[type].forEach((d, i) => {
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

// Colours are fixed in this file rather than read from the stylesheet: Safari can run this
// before the stylesheet has loaded, and pieces with no colour all come out black.
export const pieceSVG = (color, type, standard) => (standard ? plainSVG : counterSVG)(color, type);

// Expose every piece as a CSS class: .pc.wN, .pc.bQ, ...
const sheet = document.createElement("style");
export function installPieces(standard = false) {
  let css = "";
  for (const color of "wb") for (const type of "PNBRQK")
    css += `.pc.${color}${type}{background-image:url("data:image/svg+xml,${encodeURIComponent(pieceSVG(color, type, standard).replace(/\s+/g, " "))}")}\n`;
  // The same objects used as props around the page, whichever set is on the boards.
  for (const t of ["wK", "wQ", "wR", "wB", "wN", "wP", "bP"]) css += `.it.${t}{background-image:url("data:image/svg+xml,${encodeURIComponent(counterSVG(t[0], t[1]).replace(/\s+/g, " "))}")}\n`;
  sheet.textContent = css;
  document.head.append(sheet);
}
// 'N' -> 'wN', 'n' -> 'bN'
export const pieceClass = (ch) => (ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase();
