// Everything drawn for the diner besides the pieces, as SVG: chrome, enamel, vinyl and
// neon, shaded like the pieces and lit from the upper left. No outlines and no flat clip art.
const stops = (s) => s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("");
const lin = (id, s, more = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${more}>${stops(s)}</linearGradient>`;
const rad = (id, s, more = "") => `<radialGradient id="${id}" ${more}>${stops(s)}</radialGradient>`;
const svg = (view, body, more = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" aria-hidden="true" ${more}>${body}</svg>`;
const CHROME = [[0, "#8b969e"], [.1, "#eef2f5"], [.3, "#fff"], [.46, "#b9c3ca"], [.52, "#6f7a83"], [.6, "#a7b1b9"], [.85, "#eef2f5"], [1, "#88939c"]];

// ---- the name in neon, bent from one tube per letter -------------------------------------
const TUBES = ["M14 40C4 18 26 5 50 6C74 7 82 22 74 36C68 47 52 52 38 52C62 49 84 57 81 77C78 97 54 104 35 101C22 99 12 93 8 84M41 10C36 38 34 70 30 100",
  "M98 58C95 70 93 80 95 89C98 101 109 101 116 93C122 86 125 72 127 58C124 74 122 84 124 92C127 102 136 100 143 92",
  "M176 66C170 55 155 56 149 68C143 80 145 98 156 99C167 100 173 86 177 60C174 84 172 106 168 122C163 143 146 147 142 136C139 125 156 113 180 99",
  "M180 99C198 88 213 52 214 26C214 8 203 7 199 24C195 46 194 76 192 100M193 86C198 68 207 57 216 58C226 60 221 76 220 88C219 101 228 101 236 93",
  "M262 60C249 54 238 66 238 80C238 94 245 101 254 100C265 98 270 84 268 72C266 61 258 58 254 64C258 73 268 75 281 66",
  "M286 58C283 70 281 80 283 89C286 101 297 101 304 93C310 86 313 72 315 58C312 74 310 84 312 92C315 101 323 99 330 92",
  "M330 92C340 82 346 68 349 55C349 68 362 77 360 89C358 101 342 103 335 96", "M360 92C378 88 401 76 399 64C397 54 384 55 379 68C373 85 378 100 391 100C402 100 411 93 420 82"];
// w: how thick the glass is, thicker for small signs.
export const neon = (w = 7) => svg("-4 -4 446 158", `<g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(20 0) skewX(-11)">` +
  TUBES.map((d, i) => `<g class="tube t${i}"><path d="${d}" stroke="var(--tube)" stroke-width="${w}"/><path d="${d}" stroke="var(--tube-in)" stroke-width="${w * .56}"/><path d="${d}" stroke="var(--tube-core)" stroke-width="${w * .26}"/></g>`).join("") + "</g>", 'class="neon"');

// ---- on the boards ------------------------------------------------------------------------
// The blade's middle is at 36,36, so the square and the blade share a centre.
export const SPATULA = svg("0 0 230 72", `<defs>${lin("spb", [[0, "#fff"], [.28, "#dfe5e9"], [.5, "#9aa5ad"], [.56, "#c6ced4"], [1, "#f7f9fa"]], 'x1="0" y1="0" x2=".35" y2="1"')}${lin("spr", CHROME)}${lin("sph", [[0, "#8d120c"], [.18, "#e8483a"], [.34, "#ff8a78"], [.5, "#cf2a20"], [1, "#6d0d08"]])}</defs>
  <g opacity=".3" transform="translate(3 6)"><path d="M10 9L58 14C66 15 72 26 82 31H136V41H82C72 46 66 57 58 58L10 63C7 63 5 61 5 58V14C5 11 7 9 10 9Z"/><rect x="132" y="25" width="92" height="22" rx="11"/></g>
  <path d="M80 31.500H140V40.500H80Z" fill="url(#spr)"/><path fill-rule="evenodd" d="M10 8L58 13C66 14 72 27 84 31V41C72 45 66 58 58 59L10 64C6.500 64 5 62 5 59V13C5 10 6.500 8 10 8ZM17 20.500C14.500 20.500 14.500 25.500 17 25.500L50 26.500C53 26.500 53 23 50 22.500ZM17 33.500C14.500 33.500 14.500 38.500 17 38.500H53C56 38.500 56 33.500 53 33.500ZM17 46.500C14.500 46.500 14.500 51.500 17 51.500L50 49.500C53 49 53 45.500 50 45.500Z" fill="url(#spb)" stroke="#4e575e" stroke-width="1"/>
  <path d="M7 12V60" stroke="#fff" stroke-width="1.600" fill="none"/><path d="M130 36C130 29 135 25 143 25.500L212 27C222 27.500 226 31 226 36S222 44.500 212 45L143 46.500C135 47 130 43 130 36Z" fill="url(#sph)" stroke="#4a0a07" stroke-width="1"/><circle cx="150" cy="36" r="2.600" fill="#f3e2b8"/><circle cx="190" cy="36" r="2.600" fill="#f3e2b8"/><circle cx="216" cy="36" r="3.200" fill="#2a0805"/>`);
export const RING = svg("0 0 100 100", `<g fill="none" stroke="#5a2c10" stroke-linecap="round"><path d="M50 11C73 10 90 28 89 51C88 74 71 90 49 89C27 88 10 71 11 49C12 28 28 12 50 11Z" stroke-width="2" opacity=".5"/><path d="M27 82C12 72 7 52 15 34C22 19 36 11 52 11.500" stroke-width="5" opacity=".42"/><path d="M80 24C92 40 92 62 78 76" stroke-width="3.600" opacity=".36"/><path d="M50 17C70 17 83 31 83 50C83 70 69 83 50 83C31 83 17 69 17 50C17 31 31 17 50 17Z" stroke-width="1" opacity=".35"/></g><circle cx="94" cy="86" r="2.400" fill="#5a2c10" opacity=".4"/>`);
// The burner under a king in check: a coil, red hot.
export const COIL = (() => {
  let d = "";
  for (let i = 0; i <= 130; i++) { const a = i / 130 * Math.PI * 2 * 3.6, r = 7 + i / 130 * 33; d += `${i ? "L" : "M"}${(50 + Math.cos(a) * r).toFixed(1)} ${(50 + Math.sin(a) * r).toFixed(1)}`; }
  const s = (c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return svg("0 0 100 100", `<defs>${rad("pan", [[0, "#fff0a6"], [.55, "#ffc34a"], [1, "#ff8d1c"]])}${lin("rim", CHROME, 'x2="1" y2="1"')}</defs><path d="M0 0H100V100H0Z" fill="#2a1416"/><circle cx="50" cy="50" r="48" fill="url(#rim)"/><circle cx="50" cy="50" r="44" fill="url(#pan)"/>${s("#c22d0c", 7)}${s("#ff6a1c", 5)}${s("#ffe08a", 1.8)}`);
})();
export const BELL = svg("0 0 60 46", `<defs>${lin("bd", [[0, "#7f8a93"], [.16, "#e6ebee"], [.32, "#fff"], [.5, "#aab4bc"], [.62, "#6d7881"], [.85, "#dfe5e9"], [1, "#7f8a93"]], 'x2="1" y2="0"')}</defs>
  <g><path d="M27.500 4C27.500 1.500 32.500 1.500 32.500 4V11H27.500Z" fill="#c9d0d5"/><path d="M24 2.500C24 .500 36 .500 36 2.500V5H24Z" fill="#f4f6f8"/></g><g style="transform-origin:30px 38px"><path d="M6 35C6 19 17 9.500 30 9.500S54 19 54 35Z" fill="url(#bd)"/><path d="M13 30C14 22 19 16 26 14.500" stroke="#fff" stroke-width="2.600" stroke-linecap="round" fill="none"/></g><path d="M2 36.500H58V41C58 43.500 56 45 53 45H7C4 45 2 43.500 2 41Z" fill="#cf2a20"/><path d="M3 37.500H57V39H3Z" fill="#ff8d7c"/>`);

// ---- paper coasters: everyone's picture is their own initial. The bots' have a cog's edge.
const edge = (n, r, dip, square) => {
  let d = "";
  for (let i = 0; i < n; i++) {
    const p = (k, q) => { const a = (i + k) / n * Math.PI * 2 - Math.PI / 2; return `${(50 + Math.cos(a) * q).toFixed(1)} ${(50 + Math.sin(a) * q).toFixed(1)}`; };
    d += square ? `${i ? "L" : "M"}${p(0, dip)}L${p(.12, r)}L${p(.5, r)}L${p(.62, dip)}` : `${i ? "" : "M" + p(0, dip)}Q${p(.5, r)} ${p(1, dip)}`;
  }
  return d + "Z";
};
const SCALLOP = edge(22, 53, 45.500), COG = edge(12, 49, 42, true);
const PAPERS = [["#cf2a20", "#fff6e6"], ["#231a1c", "#ffd27a"], ["#fff6e6", "#cf2a20"], ["#f0b23e", "#231a1c"], ["#8f1a13", "#fff6e6"], ["#231a1c", "#fff6e6"], ["#fff6e6", "#231a1c"]];
export function coaster(name, bot) {
  let n = 0;
  for (const c of name) n = (n * 31 + c.codePointAt(0)) >>> 0;
  const [paper, print] = bot ? ["#cdd5da", "#2b3136"] : PAPERS[n % PAPERS.length], letter = ([...name.trim()][0] || "?").toUpperCase().replace(/[<>&"]/g, (c) => `&#${c.codePointAt(0)};`);
  return svg("0 0 100 100", `<path d="${bot ? COG : SCALLOP}" fill="${paper}"/><circle cx="50" cy="50" r="37" fill="none" stroke="${print}" stroke-width="1.600"/><circle cx="50" cy="50" r="33.500" fill="none" stroke="${print}" stroke-width="3.400"/><text x="50" y="68" text-anchor="middle" font-size="50" fill="${print}" style="font-family:var(--display)">${letter}</text>`);
}

// ---- Chef Gambit: the counter knight in a paper hat, minding the window ---------------------
export const cook = () => `<div class="ck"><div class="it wN"></div>${svg("0 0 100 100", `<defs>${lin("ht", [[0, "#fff"], [.6, "#f3eee6"], [1, "#cfc6bc"]], 'x2="1" y2=".6"')}</defs><g class="ck-hat"><path d="M27 19.500L33 -5C42 -10 57 -8 64 1L63 25C54 15.500 39 12 27 19.500Z" fill="url(#ht)" stroke="#2a1c1e" stroke-width="2.200" stroke-linejoin="round"/><path d="M28.500 14.500C41 7.500 55 9.500 63.500 19" fill="none" stroke="#cf2a20" stroke-width="3.400"/><path d="M33 -5C40 -2 53 0 64 1" fill="none" stroke="#b9aea4" stroke-width="1.400"/></g><g class="ck-sweat"><path d="M55 32C58 37 59 39.500 57 41.500S51.500 40.500 52.500 37.500Z" fill="#a9dcf0" stroke="#3a7f9c" stroke-width=".800"/></g>`)}</div>`;

// ---- the jukebox -----------------------------------------------------------------------------
export const jukebox = () => {
  const arch = (x, y) => `M${x} 232V96C${x} ${y + 30} ${x + 38} ${y} 100 ${y}S${200 - x} ${y + 30} ${200 - x} 96V232`;
  const bubbles = [[26, 0], [26, 1.3], [26, 2.4], [174, .6], [174, 1.8], [174, 3]].map(([x, t], i) => `<circle class="jk-bub" style="animation-delay:${-t}s" cx="${x}" cy="222" r="${1.5 + i % 3 * .5}" fill="#fff" opacity=".9"/>`).join("");
  return svg("0 0 200 240", `<defs>${lin("jw", [[0, "#5e140d"], [.2, "#b2352a"], [.5, "#7a1b13"], [.8, "#a62d22"], [1, "#450c07"]], 'x2="1" y2="0"')}${lin("jt", [[0, "#ffe9a8"], [.35, "#ffb32e"], [.7, "#ff6a1f"], [1, "#d9261a"]])}${lin("jg", [[0, "#ffd9d0"], [.4, "#ff5a48"], [1, "#a5140d"]])}${lin("jc", CHROME, 'x2="1" y2="0"')}${lin("jv", CHROME)}${rad("jr", [[0, "#ffedc0"], [.6, "#f5b34c"], [1, "#7a3411"]], 'cx=".5" cy=".9" r="1"')}${rad("jd", [[0, "#3b3335"], [1, "#0c0809"]])}</defs>
    <path d="${arch(8, 6)}Z" fill="url(#jw)"/><path d="${arch(8, 6)}" fill="none" stroke="url(#jc)" stroke-width="5"/>
    <path class="jk-tube" d="${arch(26, 24)}" fill="none" stroke="url(#jt)" stroke-width="15"/><path d="${arch(22.500, 20.500)}" fill="none" stroke="#fff" stroke-width="2" opacity=".55"/>${bubbles}
    <path d="${arch(37, 35)}" fill="none" stroke="url(#jc)" stroke-width="3.500"/><path class="jk-tube two" d="${arch(45, 43)}" fill="none" stroke="url(#jg)" stroke-width="9"/>
    <path d="M54 124V99C54 72 74 55 100 55S146 72 146 99V124Z" fill="url(#jr)"/>
    <g class="jk-disc"><circle cx="100" cy="98" r="28" fill="url(#jd)"/><g fill="none" stroke="#8a7d80" stroke-width=".600" opacity=".6"><circle cx="100" cy="98" r="24.500"/><circle cx="100" cy="98" r="20.500"/><circle cx="100" cy="98" r="16.500"/></g><path d="M100 98L120 78A28 28 0 0 1 127 91Z" fill="#fff" opacity=".12"/><path d="M100 98L80 118A28 28 0 0 1 73 105Z" fill="#fff" opacity=".12"/><circle cx="100" cy="98" r="10" fill="#cf2a20"/><path d="M92 98A8 8 0 0 1 108 98" fill="none" stroke="#fff6e6" stroke-width="1.400"/><circle cx="100" cy="98" r="1.700" fill="#fff"/></g>
    <path d="M139 68L121 88L115 92" stroke="url(#jv)" stroke-width="3.400" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="140" cy="67" r="4.500" fill="url(#jv)"/>
    <path d="M52 122H148V136H52Z" fill="url(#jv)"/>${[58, 68, 78, 88, 98, 108, 118, 128, 138].map((x) => `<rect x="${x}" y="125.500" width="6.500" height="7" rx="1.500" fill="#fff8e6"/>`).join("")}
    <path d="M54 142H146V226H54Z" fill="#26100d"/>${Array.from({ length: 11 }, (_, i) => `<rect x="${56 + i * 8.200}" y="142" width="5.200" height="84" fill="url(#jc)"/>`).join("")}<path d="M100 152C112 152 124 166 124 184S112 216 100 216S76 202 76 184S88 152 100 152Z" fill="url(#jw)" stroke="url(#jv)" stroke-width="3"/><path d="M100 166L104.700 178.200L117.800 178.900L107.600 187.100L111 199.800L100 192.600L89 199.800L92.400 187.100L82.200 178.900L95.300 178.200Z" fill="url(#jt)"/>`);
};

// ---- inside, seen through the front window at night --------------------------------------------
export const interior = () => {
  const lamp = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-1 -200H1V-24H-1Z" fill="#3a1d16"/><path d="M-46 14L-150 330H150L46 14Z" fill="url(#beam)"/><path d="M-7 -28H7V-18H-7Z" fill="url(#lc)"/><path d="M-46 14C-44 -8 -22 -20 0 -20S44 -8 46 14Z" fill="url(#shade)"/><path d="M-36 4C-32 -6 -20 -13 -8 -14" stroke="#ffb3a5" stroke-width="3" stroke-linecap="round" fill="none" opacity=".8"/><ellipse cy="14" rx="46" ry="7" fill="#fff6d0"/></g>`;
  const booth = (x, w) => { const n = Math.round(w / 26); return `<g transform="translate(${x} 322)"><rect y="6" width="${w}" height="240" rx="26" fill="#7c130d"/>${Array.from({ length: n }, (_, i) => `<rect x="${i * w / n + 1}" y="10" width="${w / n - 2}" height="220" rx="${w / n / 2}" fill="url(#vinyl)"/>`).join("")}<rect x="-6" width="${w + 12}" height="26" rx="13" fill="url(#roll)"/><path d="M4 28H${w - 4}" stroke="#fff6e6" stroke-width="3" opacity=".85"/></g>`; };
  const stool = (x) => `<g transform="translate(${x} 452)"><rect x="-7" y="22" width="14" height="80" fill="url(#lc)"/><ellipse cy="104" rx="30" ry="7" fill="url(#lc)"/><rect x="-36" y="8" width="72" height="16" rx="4" fill="url(#lc)"/><path d="M-36 -4C-36 -14 36 -14 36 -4V10H-36Z" fill="url(#roll)"/></g>`;
  let tiles = "";
  for (let i = 0; i < 40; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) tiles += `M${i * 20} ${404 + j * 20}h20v20h-20z`;
  return svg("0 0 800 540", `<defs>${rad("wall", [[0, "#ffdf9a"], [.5, "#eda85a"], [1, "#9c4a25"]], 'cx=".5" cy=".42" r=".75"')}<linearGradient id="beam" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".5"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient>
    ${lin("shade", [[0, "#e23c2d"], [.6, "#b01c14"], [1, "#7c100a"]])}${lin("vinyl", [[0, "#8a140d"], [.35, "#e14536"], [.6, "#bd2419"], [1, "#6e0d08"]], 'x2="1" y2="0"')}${lin("roll", [[0, "#f3695a"], [.35, "#cf2a20"], [1, "#74100a"]])}${lin("lc", CHROME, 'x2="1" y2="0"')}${lin("floor", [[0, "#6b2a1c"], [1, "#2a0f0b"]])}</defs>
    <path d="M0 0H800V540H0Z" fill="url(#wall)"/><path d="M0 404H800V464H0Z" fill="#fff0d2"/><path d="${tiles}" fill="#2b1613"/><path d="M0 392H800V404H0Z" fill="#cf2a20"/><path d="M0 390H800V393H0Z" fill="#fff6e6"/><path d="M0 464H800V540H0Z" fill="url(#floor)"/>
    ${lamp(110, 92, 1.1)}${lamp(690, 92, 1.1)}${lamp(400, 40, 1.3)}${booth(-70, 236)}${booth(636, 236)}${stool(222)}${stool(578)}`, 'preserveAspectRatio="xMidYMid slice"');
};
