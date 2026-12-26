// The platform view. Choosing a tool sends a server unit to every project that
// used it, so each project becomes a visible stack. The tag lists on each
// project in index.html are the only record of what was used where.
// ?tools=go,kubernetes opens the page with those tools in place.

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SVG = "http://www.w3.org/2000/svg";
const COLORS = ["#f4c64f", "#ef6a63", "#83c8f2", "#86d6b0", "#f59a55", "#f3a6bd", "#b9adf2", "#cfdf73"];
const DEFAULT = ["go", "terraform", "github-actions", "kubernetes", "iam"];

const cloud = $("#cloud");
const status = $("#bay-status");
const tiles = new Map($$(".tile", cloud).map((tile) => [tile.dataset.tool, tile]));
const sites = new Map($$(".site", cloud).map((site) => [site.hash.slice(1), {
  link: site,
  units: $(".units", site),
  face: $(".face", site),
  shown: [], // tools whose unit has landed
}]));
const uses = new Map([...tiles.keys()].map((tool) => [tool, []]));
for (const project of $$("[data-patch]")) {
  for (const tag of $$(".tags [data-tool]", project)) uses.get(tag.dataset.tool)?.push(project.dataset.patch);
}
const nameOf = (node) => node.textContent.trim();
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const colors = new Map(); // tool -> color, in the order they were added

/* Drawing: isometric units on a 120 x 150 pad whose floor is centered on (60, 108) */

const make = (tag, attributes, parent) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
};
const unit = (tool, height) => {
  const group = make("g", { class: "unit", "data-unit": tool, style: `--c:${colors.get(tool) ?? "#fff"}` });
  make("path", { class: "left", d: `M12 0L60 28V${28 + height}L12 ${height}Z` }, group);
  make("path", { class: "right", d: `M108 0L60 28V${28 + height}L108 ${height}Z` }, group);
  make("path", { class: "top", d: "M60 -28L108 0L60 28L12 0Z" }, group);
  if (height > 7) {
    make("path", { class: "vent", d: `M18 ${height / 2 + 3.5}L42 ${height / 2 + 17.5}` }, group);
    make("path", { class: "led", d: `M97 ${height / 2 + 6.4}l-.1 .1M90 ${height / 2 + 10.5}l-.1 .1` }, group);
  }
  return group;
};
const FLOOR = 106;
const draw = (site, landed) => {
  const count = site.shown.length;
  const height = count ? Math.min(15, 66 / count) : 0;
  site.units.replaceChildren(...site.shown.map((tool, level) => {
    const group = unit(tool, height - 1.5);
    group.style.setProperty("--y", `${FLOOR - (level + 1) * height}px`);
    if (tool === landed && !reducedMotion.matches) group.classList.add("landed");
    return group;
  }));
  site.face.style.setProperty("--y", `${FLOOR - count * height + (count ? 0 : 2)}px`);
  site.link.classList.toggle("on", count > 0);
};

/* State */

const url = () => {
  const link = new URL(location.href);
  link.hash = "";
  link.search = `?tools=${[...colors.keys(), ...waiting].join(",")}`;
  return link.href;
};
const presets = $$("[data-preset]");
const describe = () => {
  const reached = new Set([...colors.keys()].flatMap((tool) => uses.get(tool)));
  status.textContent = colors.size
    ? `${plural(colors.size, "tool")} across ${reached.size} of ${sites.size} projects and roles`
    : "No tools picked yet";
};
const refresh = () => {
  for (const [tool, tile] of tiles) {
    tile.setAttribute("aria-pressed", String(colors.has(tool)));
    tile.style.setProperty("--plug", colors.get(tool) ?? "");
  }
  for (const tag of $$(".tags [data-tool]")) {
    tag.classList.toggle("on", colors.has(tag.dataset.tool));
    tag.style.setProperty("--plug", colors.get(tag.dataset.tool) ?? "");
  }
  for (const preset of presets) {
    const wanted = preset.dataset.preset.split(",");
    preset.setAttribute("aria-pressed", String(wanted.length === colors.size && wanted.every((tool) => colors.has(tool))));
  }
  for (const id of ["roll-out", "copy-patch", "remove-all"]) document.getElementById(id).disabled = colors.size === 0;
};

const centerIn = (node) => {
  const box = node.getBoundingClientRect();
  const frame = cloud.getBoundingClientRect();
  const scale = cloud.offsetWidth / frame.width;
  return [(box.left + box.width / 2 - frame.left) * scale, (box.top + box.height / 2 - frame.top) * scale];
};
const flyer = (tool) => {
  const svg = make("svg", { class: "flyer", viewBox: "0 -30 120 74", "aria-hidden": "true" });
  svg.append(unit(tool, 13));
  cloud.append(svg);
  return svg;
};
const land = (tool, id) => {
  const site = sites.get(id);
  if (!colors.has(tool) || site.shown.includes(tool)) return;
  site.shown.push(tool);
  draw(site, tool);
};
const send = (tool, from) => {
  uses.get(tool).forEach((id, index) => {
    if (reducedMotion.matches || document.hidden) return land(tool, id);
    const start = from ?? centerIn($("i", tiles.get(tool)));
    const end = centerIn($(".iso", sites.get(id).link));
    const svg = flyer(tool);
    const at = ([x, y], scale) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
    const peak = [(start[0] + end[0]) / 2, Math.min(start[1], end[1]) - 70];
    svg.animate(
      [{ transform: at(start, 0.35), opacity: 0.4 }, { transform: at(peak, 0.95), opacity: 1, offset: 0.5, easing: "ease-in" }, { transform: at(end, 1) }],
      { duration: 620, delay: index * 90, easing: "ease-out", fill: "both" },
    ).finished.catch(() => {}).then(() => { svg.remove(); land(tool, id); });
  });
};
const add = (tool, from) => {
  if (colors.has(tool)) return;
  const taken = new Set(colors.values());
  colors.set(tool, COLORS.find((color) => !taken.has(color)) ?? COLORS[colors.size % COLORS.length]);
  send(tool, from);
};
const remove = (tool) => {
  colors.delete(tool);
  for (const site of sites.values()) {
    if (!site.shown.includes(tool)) continue;
    site.shown = site.shown.filter((other) => other !== tool);
    draw(site);
  }
};

// Tools chosen by the address or by default arrive one by one when the view is reached.
let waiting = [];
let arrival = 0;
const arriveNow = () => {
  clearInterval(arrival);
  watch?.disconnect();
  waiting.splice(0).forEach((tool) => add(tool));
};
const commit = () => {
  refresh();
  describe();
  history.replaceState(null, "", url());
};

export const tools = [...tiles].map(([id, tile]) => ({
  id,
  name: nameOf(tile),
  projects: uses.get(id).length,
  get on() { return colors.has(id) || waiting.includes(id); },
}));
export const toggleTool = (tool) => {
  arriveNow();
  if (colors.has(tool)) remove(tool); else add(tool);
  commit();
};
export const currentUrl = url;

/* Rolling out: one stack at a time, the way a deployment replaces its pods */

let rolling = 0;
const badge = document.createElement("span");
badge.className = "progress";
badge.setAttribute("aria-hidden", "true");
status.after(badge);
$("#roll-out").addEventListener("click", async () => {
  arriveNow();
  const run = ++rolling;
  const targets = [...sites.values()].filter((site) => [...colors.keys()].some((tool) => uses.get(tool).includes(site.link.hash.slice(1))));
  for (const site of sites.values()) site.link.classList.remove("rolling", "done");
  status.hidden = true;
  for (const [index, site] of targets.entries()) {
    badge.textContent = `Rolling out to ${nameOf(site.link)}, ${index + 1} of ${targets.length}`;
    site.link.classList.add("rolling");
    await new Promise((next) => setTimeout(next, reducedMotion.matches ? 120 : 420));
    if (run !== rolling) return;
    site.link.classList.remove("rolling");
    site.link.classList.add("done");
  }
  badge.textContent = "";
  status.hidden = false;
  status.textContent = `Rolled out to ${targets.length} of ${targets.length}, one at a time, with the rest still serving`;
  setTimeout(() => { if (run === rolling) for (const site of targets) site.link.classList.remove("done"); }, 2600);
});

/* Hovering or focusing either side shows its matches on the other */

const spotlight = (node, enter) => {
  const leave = () => cloud.classList.remove("focused") ?? $$(".match", cloud).forEach((match) => match.classList.remove("match"));
  const show = () => { leave(); cloud.classList.add("focused"); enter().forEach((match) => match.classList.add("match")); };
  node.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse" && !drag) show(); });
  node.addEventListener("pointerleave", leave);
  node.addEventListener("focus", () => { if (node.matches(":focus-visible")) show(); });
  node.addEventListener("blur", leave);
};
for (const [tool, tile] of tiles) spotlight(tile, () => [tile, ...uses.get(tool).map((id) => sites.get(id).link)]);
for (const [id, site] of sites) spotlight(site.link, () => [site.link, ...[...tiles].filter(([tool]) => uses.get(tool).includes(id)).map(([, tile]) => tile)]);

/* Dragging a tool onto a project, with a mouse or pen */

let drag = null;
let justDragged = false;
for (const [tool, tile] of tiles) {
  tile.addEventListener("click", () => { if (!justDragged) toggleTool(tool); });
  tile.addEventListener("pointerdown", (event) => {
    justDragged = false;
    if (event.pointerType === "touch" || event.button !== 0) return;
    drag = { tool, x: event.clientX, y: event.clientY, svg: null };
  });
}
addEventListener("pointermove", (event) => {
  if (!drag) return;
  if (!drag.svg) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
    arriveNow();
    drag.svg = flyer(drag.tool);
    if (!colors.has(drag.tool)) $(".unit", drag.svg).style.setProperty("--c", COLORS.find((color) => ![...colors.values()].includes(color)) ?? COLORS[0]);
    cloud.classList.add("dragging");
    for (const id of uses.get(drag.tool)) sites.get(id).link.classList.add("can");
  }
  const frame = cloud.getBoundingClientRect();
  drag.at = [event.clientX - frame.left, event.clientY - frame.top];
  drag.svg.style.transform = `translate(${drag.at[0]}px, ${drag.at[1]}px) translate(-50%, -50%)`;
});
const drop = (event) => {
  if (!drag) return;
  const { tool, svg, at } = drag;
  drag = null;
  if (!svg) return;
  justDragged = true;
  setTimeout(() => { justDragged = false; }, 0);
  svg.remove();
  cloud.classList.remove("dragging");
  for (const site of sites.values()) site.link.classList.remove("can");
  const target = event.type === "pointerup" && document.elementFromPoint(event.clientX, event.clientY)?.closest(".site");
  if (!target) return;
  if (!uses.get(tool).includes(target.hash.slice(1))) {
    status.textContent = `${nameOf(tiles.get(tool))} was not part of ${nameOf(target)}. The raised pads are the ones that used it.`;
    return;
  }
  add(tool, at);
  commit();
};
addEventListener("pointerup", drop);
addEventListener("pointercancel", drop);

for (const preset of presets) {
  preset.addEventListener("click", () => {
    const active = preset.getAttribute("aria-pressed") === "true";
    const wanted = active ? [] : preset.dataset.preset.split(",");
    arriveNow();
    for (const tool of [...colors.keys()]) if (!wanted.includes(tool)) remove(tool);
    wanted.forEach((tool) => add(tool));
    commit();
  });
}
$("#remove-all").addEventListener("click", () => {
  arriveNow();
  [...colors.keys()].forEach(remove);
  commit();
  tiles.values().next().value.focus({ preventScroll: true });
});

/* Start */

const asked = new URLSearchParams(location.search).get("tools");
waiting = [...new Set(asked === null ? DEFAULT : asked.toLowerCase().split(",").filter((tool) => tiles.has(tool)))];
for (const site of sites.values()) draw(site);
let watch = null;
if (reducedMotion.matches || !waiting.length) {
  arriveNow();
  describe();
} else {
  watch = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    const next = () => {
      if (waiting.length) add(waiting.shift());
      refresh();
      if (waiting.length) return;
      clearInterval(arrival);
      describe();
    };
    next();
    if (waiting.length) arrival = setInterval(next, 420);
  }, { threshold: 0.3 });
  watch.observe(cloud);
}
refresh();
new IntersectionObserver(([entry]) => cloud.classList.toggle("live", entry.isIntersecting)).observe(cloud);
