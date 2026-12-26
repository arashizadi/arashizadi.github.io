// Scroll-linked pieces: the cable that leaves the name and travels down the
// page, the career playhead, and the section marker in the navigation.

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SVG = "http://www.w3.org/2000/svg";

const now = new Date();
const today = now.getFullYear() + (now.getMonth() + now.getDate() / 31) / 12;
const START = 2012;
const SPAN = 15.1;
$("#clip-now").style.setProperty("--b", Math.min(today, START + SPAN));

const pageTop = (node) => {
  let top = 0;
  for (let step = node; step; step = step.offsetParent) top += step.offsetTop;
  return top;
};

/* The cable */

const trunk = $("#trunk");
const make = (tag, attributes, parent = trunk) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent.append(node);
  return node;
};
const lines = [make("path", { class: "shade", transform: "translate(3 5)" }), make("path", { class: "wire" }), make("path", { class: "shine", transform: "translate(-1.5 -1)" })];
const nodes = make("g", {});
const plug = make("g", {});
make("rect", { x: -6, y: -9, width: 26, height: 18, rx: 5, fill: "#f4c64f", stroke: "rgb(0 0 0 / 0.35)", "stroke-width": 1.5 }, plug);
make("rect", { x: 20, y: -5, width: 15, height: 10, rx: 2, fill: "#c3cdd3", stroke: "rgb(0 0 0 / 0.35)", "stroke-width": 1 }, plug);
make("path", { d: "M2 -5V5M8 -5V5M14 -5V5", stroke: "rgb(0 0 0 / 0.35)", "stroke-width": 2 }, plug);

const dock = $("#dock");
const bar = $("#bar");
const opening = $("#top");
const bands = $$("main > .band");
let pageHeight = 0;
let openingEnd = 0; // where the opening screen has scrolled past the bar
let track = null; // samples along the cable: [{ length, x, y }]
let shown = 0;
let bandInset = 18; // distance from the page edge to the cable

const build = () => {
  const width = document.documentElement.clientWidth;
  const gutter = parseFloat(getComputedStyle(bands[0]).paddingLeft);
  const inset = gutter - Math.min(gutter * 0.62, 46);
  const sides = [inset, width - inset];
  bandInset = inset;
  const cloud = $("#cloud");
  const emblem = $("#emblem");

  trunk.style.height = `${document.body.offsetHeight}px`;
  nodes.replaceChildren();
  const stops = [];
  // The cable hangs from the last letter of the name, at this point of the 1000-unit logo.
  let x = emblem.getBoundingClientRect().left + emblem.offsetWidth * 0.7201;
  let y = pageTop(emblem) + emblem.offsetHeight * 0.6488;
  let d = `M${x} ${y}`;
  // Always travels downward, so scroll position maps to exactly one point on the cable.
  const swing = (toX, toY) => {
    const drop = toY - y;
    d += `C${x} ${y + drop * 0.72} ${toX} ${toY - drop * 0.72} ${toX} ${toY}`;
    [x, y] = [toX, toY];
  };

  // Off to the side before any text, then behind the platform view and out of its foot.
  swing(sides[0], pageTop(emblem) + emblem.offsetHeight);
  y = pageTop(cloud) + 30;
  d += `V${y}`;
  if (cloud.offsetLeft > inset) swing(cloud.offsetLeft + 40, y + 110);
  y = pageTop(cloud) + cloud.offsetHeight - 10;
  d += `V${y}`;

  bands.forEach((band, index) => {
    const side = sides[index % 2];
    const heading = $("h2", band);
    const pad = parseFloat(getComputedStyle(band).paddingBottom);
    swing(side, pageTop(heading) + heading.offsetHeight / 2);
    stops.push({ y, node: make("circle", { class: "node", cx: x, cy: y, r: Math.min(11, inset * 0.6) }, nodes) });
    y = pageTop(band) + band.offsetHeight - pad;
    d += `V${y}`;
  });
  const size = dock.offsetWidth;
  const box = dock.getBoundingClientRect();
  swing(box.left + size / 2, box.top + scrollY + size * 0.18);

  for (const line of lines) line.setAttribute("d", d);
  const total = lines[1].getTotalLength();
  const samples = [];
  for (let i = 0; i <= 1000; i++) {
    const at = lines[1].getPointAtLength(total * i / 1000);
    samples.push({ length: total * i / 1000, x: at.x, y: at.y });
  }
  for (const line of lines) line.style.strokeDasharray = `${total} ${total + 40}`;
  track = { samples, total, stops };
  // Positions are measured here, once per layout, so scrolling never has to ask for them.
  for (const entry of roles) Object.assign(entry, { top: pageTop(entry.role), height: entry.role.offsetHeight });
  for (const entry of links) entry.top = pageTop(entry.section);
  pageHeight = document.documentElement.scrollHeight;
  openingEnd = opening.offsetHeight - bar.offsetHeight;
  painted = -1;
};

const lengthAt = (y) => {
  const { samples, total } = track;
  if (y <= samples[0].y) return 0;
  if (y >= samples.at(-1).y) return total;
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (samples[middle].y < y) low = middle; else high = middle;
  }
  const [a, b] = [samples[low], samples[high]];
  return a.length + (b.length - a.length) * (y - a.y) / (b.y - a.y || 1);
};

// Reading the samples is much cheaper than asking the browser to measure the path every frame.
const pointAt = (length) => {
  const { samples, total } = track;
  const place = Math.min(1, Math.max(0, length / total)) * (samples.length - 1);
  const a = samples[Math.floor(place)];
  const b = samples[Math.ceil(place)];
  const t = place % 1;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
};

let painted = -1;
const paintCable = (length) => {
  if (length === painted) return;
  painted = length;
  for (const line of lines) line.style.strokeDashoffset = track.total - length;
  const tip = pointAt(length);
  const back = pointAt(Math.max(0, length - 12));
  const angle = length < 12 ? 90 : Math.atan2(tip.y - back.y, tip.x - back.x) * 180 / Math.PI;
  plug.setAttribute("transform", `translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${Math.min(1, bandInset / 18)})`);
  const arrived = length >= track.total - 2;
  plug.style.display = arrived || length === 0 ? "none" : "";
  dock.classList.toggle("lit", arrived);
  for (const stop of track.stops) stop.node.classList.toggle("lit", tip.y >= stop.y - 1);
};

/* The career playhead: time runs backward as the roles scroll past */

const roles = $$(".roles > li").map((role) => ({
  role,
  clip: $(`.clip[href="#${role.id}"]`),
  from: Number(role.dataset.from),
  to: role.dataset.to === "now" ? today : Number(role.dataset.to),
}));
const playhead = $("#playhead");
const strip = $("#strip");
let heard = null;
const movePlayhead = () => {
  const line = strip.getBoundingClientRect().bottom + 70 + scrollY;
  let current = roles[0];
  let time = roles[0].to;
  for (const entry of roles) {
    if (entry.top > line) break;
    current = entry;
    time = entry.to - (entry.to - entry.from) * Math.min(1, (line - entry.top) / entry.height);
  }
  if (time === heard) return;
  heard = time;
  playhead.style.setProperty("--a", time);
  for (const entry of roles) entry.clip.classList.toggle("current", entry === current);
};

/* The section being read */

const links = $$(".bar nav a").map((link) => ({ link, section: document.getElementById(link.hash.slice(1)) }));
let marked;
const markSection = () => {
  const atEnd = innerHeight + scrollY >= pageHeight - 4;
  let current = atEnd ? links.at(-1) : null;
  if (!atEnd) for (const entry of links) if (entry.top - scrollY < innerHeight / 2) current = entry;
  if (current === marked) return;
  marked = current;
  for (const entry of links) {
    if (entry === current) entry.link.setAttribute("aria-current", "true");
    else entry.link.removeAttribute("aria-current");
  }
};

/* One frame loop for all of it, running only while something is moving */

let frame = 0;
let released = reducedMotion.matches || scrollY > 40;
const release = () => { released = true; request(); };
let writing = setTimeout(release, 3600); // once the name has been written
// Replaying the logo pulls the cable back in until the name is there again.
$("#emblem").addEventListener("click", () => {
  if (reducedMotion.matches || scrollY > 40) return;
  released = false;
  request();
  clearTimeout(writing);
  writing = setTimeout(release, 3600);
});
const update = () => {
  frame = 0;
  const progress = Math.min(1, scrollY / Math.max(1, pageHeight - innerHeight));
  const goal = reducedMotion.matches ? track.total : released ? lengthAt(scrollY + innerHeight * (0.94 - 0.38 * Math.min(1, scrollY / innerHeight) + 0.4 * progress ** 3)) : 0;
  shown = reducedMotion.matches || Math.abs(goal - shown) < 0.6 ? goal : shown + (goal - shown) * 0.2;
  paintCable(shown);
  if (shown !== goal) request();
};
const request = () => { frame ||= requestAnimationFrame(update); };
const onScroll = () => {
  if (scrollY > 40) released = true;
  bar.classList.toggle("quiet", scrollY < openingEnd);
  movePlayhead();
  markSection();
  request();
};

let pending = 0;
const rebuild = () => {
  clearTimeout(pending);
  pending = setTimeout(() => { build(); onScroll(); }, 60);
};
build();
onScroll();
bar.classList.add("ready");
addEventListener("scroll", onScroll, { passive: true });
new ResizeObserver(rebuild).observe(document.body);
document.fonts?.ready.then(rebuild);

/* Signals run only in panels that are on screen */
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) target.classList.toggle("live", isIntersecting);
}, { threshold: 0.25 });
for (const panel of $$(".panel")) watch.observe(panel);
