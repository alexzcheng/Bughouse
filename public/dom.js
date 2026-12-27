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
// Rebuild a container only when what it shows has changed.
export function fill(el, key, build) {
  key = JSON.stringify(key);
  if (el._key === key) return;
  el._key = key;
  el.replaceChildren(...[build()].flat().filter(Boolean));
}
