// h("div.a.b", {onclick, ...}, child, child)
export function h(spec, props, ...kids) {
  const [tag, ...cls] = spec.split(".");
  const el = document.createElement(tag || "div");
  if (cls.length) el.className = cls.join(" ");
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
/* The few icons, drawn on one 16-unit grid with one weight of line. */
const ICONS = {
  close: "M4 4l8 8M12 4l-8 8", back: "M10 3.5L5.500 8l4.500 4.500", next: "M6 3.500L10.500 8L6 12.500",
  first: "M12 3.500L7.500 8l4.500 4.500M4 3.500v9", last: "M4 3.500L8.500 8L4 12.500M12 3.500v9",
  check: "M3.500 8.500l3 3l6-7", arrow: "M3 8h10M9 4l4 4l-4 4", dot: "M8 8h.01",
  star: "M8 2.500l1.700 3.600l3.900.5l-2.900 2.700l.8 3.900L8 11.300l-3.500 1.900l.8-3.900l-2.900-2.700l3.900-.5z",
};
export function icon(name) {
  const el = h("span.icon.i-" + name, { "aria-hidden": "true" });
  el.innerHTML = `<svg viewBox="0 0 16 16"><path d="${ICONS[name]}"/></svg>`;
  return el;
}
// Rebuild a container only when what it shows has changed.
export function fill(el, key, build) {
  key = JSON.stringify(key);
  if (el._key === key) return;
  el._key = key;
  el.replaceChildren(...[build()].flat().filter(Boolean));
}
