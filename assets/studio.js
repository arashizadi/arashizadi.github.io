// The audio view: a step sequencer whose sounds are routed by a patch bay.
// Cables are real connections, so a sound with no cable is silent.

import { EFFECTS, SOUNDS, createLoop, pitch } from "./audio.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SVG = "http://www.w3.org/2000/svg";
const make = (tag, attributes, parent) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
};

/* Patch bay */

const rack = $("#rack");
const svg = $("#cables");
const wiring = $("#wiring");
$("#patch").hidden = false;
const from = new Map($$("[data-from]", rack).map((jack) => [jack.dataset.from, jack]));
const to = new Map($$("[data-to]", rack).map((jack) => [jack.dataset.to, jack]));
const nameOf = (jack) => jack.textContent.trim();
const colorOf = (sound) => from.get(sound).style.getPropertyValue("--plug");

const center = (jack) => {
  const socket = $("i", jack);
  return [socket.offsetLeft + socket.offsetWidth / 2, socket.offsetTop + socket.offsetHeight / 2];
};
const curve = ([x1, y1], [x2, y2], slack = 1, lean = 0) => {
  const dx = x2 - x1;
  const drop = y2 - y1;
  // A cable with nowhere to go sideways bows out a little instead of hanging dead straight.
  const bow = (Math.abs(dx) < 30 ? 16 * slack : 0) + lean;
  return [
    [x1, y1],
    [x1 + dx * 0.05 + bow, y1 + drop * 0.62 + 28 * slack],
    [x2 - dx * 0.22 + bow, y2 - drop * 0.16 + 12 * slack],
    [x2, y2],
  ];
};
const pointAt = ([a, b, c, d], t) => [0, 1].map((k) =>
  (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t ** 2 * c[k] + t ** 3 * d[k]);

const createCable = (sound, effect) => {
  const group = make("g", {}, svg);
  const color = colorOf(sound);
  const lines = [
    make("path", { class: "shade", transform: "translate(3 6)" }, group),
    make("path", { class: "wire", style: `stroke:${color}` }, group),
    make("path", { class: "shine", transform: "translate(-1 -1)" }, group),
  ];
  const plugs = [0, 1].map(() => make("circle", { r: 14.5, style: `fill:${color}`, stroke: "rgb(0 0 0 / 0.4)", "stroke-width": 1.5 }, group));
  // Slack and lean are springs: slack pulls to 1, lean to 0.
  return { sound, effect, group, lines, plugs, slack: reducedMotion.matches ? 1 : 2.4, slackSpeed: 0, lean: 0, leanSpeed: 0 };
};
const place = (cable, start, end) => {
  const [a, b, c, d] = cable.points = curve(start, end, cable.slack, cable.lean);
  cable.rest = curve(start, end);
  for (const line of cable.lines) line.setAttribute("d", `M${a}C${b} ${c} ${d}`);
  [start, end].forEach(([x, y], i) => {
    cable.plugs[i].setAttribute("cx", x);
    cable.plugs[i].setAttribute("cy", y);
  });
};

const cables = new Map(); // "sound>effect" -> cable
const drawCables = () => {
  for (const cable of cables.values()) place(cable, center(from.get(cable.sound)), center(to.get(cable.effect)));
  if (near) badge.setAttribute("transform", `translate(${pointAt(near.points, 0.5)})`);
};

// The cable under the pointer shows a badge, and a click on it takes the cable out.
const badge = make("g", { class: "cut" });
make("circle", { r: 17 }, badge);
make("use", { href: "/assets/icons.svg#unplug", class: "ic", x: -10, y: -10, width: 20, height: 20 }, badge);
let near = null;
const point = (cable) => {
  if (cable === near) return;
  near?.group.classList.remove("near");
  near = cable;
  rack.classList.toggle("cutting", near !== null);
  if (!near) return badge.remove();
  near.group.classList.add("near");
  svg.append(badge);
  drawCables();
};
const cableAt = ([x, y], reach) => {
  let found = null;
  for (const cable of cables.values()) {
    for (let t = 0.08; t < 0.93; t += 1 / 64) {
      // Measured where the cable hangs at rest, so a swinging one is still easy to hit.
      const [cx, cy] = pointAt(cable.rest, t);
      const distance = Math.hypot(cx - x, cy - y);
      if (distance < reach) [found, reach] = [cable, distance];
    }
  }
  return found;
};

let frame = 0;
let last = 0;
const tick = (now) => {
  const seconds = Math.min((now - last) / 1000, 0.05);
  last = now;
  let moving = false;
  for (const cable of cables.values()) {
    for (let left = seconds; left > 0; left -= 1 / 120) {
      const dt = Math.min(left, 1 / 120);
      cable.slackSpeed += (-190 * (cable.slack - 1) - 9 * cable.slackSpeed) * dt;
      cable.slack += cable.slackSpeed * dt;
      cable.leanSpeed += (-170 * cable.lean - 7 * cable.leanSpeed) * dt;
      cable.lean += cable.leanSpeed * dt;
    }
    if (Math.abs(cable.slack - 1) + Math.abs(cable.slackSpeed) / 20 > 0.004 || Math.abs(cable.lean) + Math.abs(cable.leanSpeed) / 20 > 0.1) moving = true;
    else Object.assign(cable, { slack: 1, slackSpeed: 0, lean: 0, leanSpeed: 0 });
  }
  drawCables();
  frame = moving ? requestAnimationFrame(tick) : 0;
};
const wake = () => {
  if (frame || reducedMotion.matches) return;
  last = performance.now();
  frame = requestAnimationFrame(tick);
};

const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const routesOf = (sound) => EFFECTS.filter((effect) => cables.has(`${sound}>${effect}`));
const tell = (sound) => {
  const routes = routesOf(sound).map((effect) => nameOf(to.get(effect)));
  wiring.textContent = routes.length
    ? `${nameOf(from.get(sound))} goes to ${list(routes)}.`
    : `${nameOf(from.get(sound))} is unplugged, so it is silent.`;
};
const refresh = () => {
  for (const [sound, jack] of from) jack.classList.toggle("on", routesOf(sound).length > 0);
  for (const [effect, jack] of to) jack.classList.toggle("on", SOUNDS.some((sound) => cables.has(`${sound}>${effect}`)));
  loop.patch(cables.keys());
  drawCables();
  wake();
};
const connect = (sound, effect) => {
  const id = `${sound}>${effect}`;
  if (cables.has(id)) return;
  cables.set(id, createCable(sound, effect));
  refresh();
};
const disconnect = (sound, effect) => {
  const id = `${sound}>${effect}`;
  if (near && near === cables.get(id)) point(null);
  cables.get(id)?.group.remove();
  cables.delete(id);
  refresh();
};

// Without dragging: pick a sound, then switch effects on and off for it.
let picked = null;
const pick = (sound) => {
  picked = picked === sound ? null : sound;
  for (const [name, jack] of from) jack.setAttribute("aria-pressed", String(name === picked));
  for (const cable of cables.values()) cable.group.classList.toggle("dim", picked !== null && cable.sound !== picked);
  if (picked) wiring.textContent = `Now pick an effect for ${nameOf(from.get(picked))}.`;
};

let drag = null;
let justDragged = false;
for (const [sound, jack] of from) {
  jack.addEventListener("click", () => { if (!justDragged) pick(sound); });
  jack.addEventListener("pointerdown", (event) => {
    justDragged = false;
    if (event.pointerType === "touch" || event.button !== 0) return;
    drag = { sound, x: event.clientX, y: event.clientY, cable: null };
  });
}
for (const [effect, jack] of to) {
  jack.addEventListener("click", () => {
    if (!picked) {
      const sounds = SOUNDS.filter((sound) => cables.has(`${sound}>${effect}`)).map((sound) => nameOf(from.get(sound)));
      wiring.textContent = sounds.length ? `${nameOf(jack)} receives ${list(sounds)}.` : `Nothing reaches ${nameOf(jack)} yet. Pick a sound first.`;
      return;
    }
    if (cables.has(`${picked}>${effect}`)) disconnect(picked, effect); else connect(picked, effect);
    tell(picked);
  });
  // The plug at this end can be pulled out, and dropped on another effect or nowhere.
  jack.addEventListener("pointerdown", (event) => {
    justDragged = false;
    if (event.pointerType === "touch" || event.button !== 0) return;
    const sounds = [...cables.values()].filter((cable) => cable.effect === effect).map((cable) => cable.sound);
    const sound = sounds.includes(picked) ? picked : sounds.at(-1);
    if (sound) drag = { sound, effect, x: event.clientX, y: event.clientY, cable: null };
  });
}
const toRack = (event) => {
  const box = rack.getBoundingClientRect();
  return [(event.clientX - box.left) * rack.offsetWidth / box.width, (event.clientY - box.top) * rack.offsetHeight / box.height];
};
addEventListener("pointermove", (event) => {
  if (!drag) return;
  if (!drag.cable) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
    point(null);
    if (drag.effect) disconnect(drag.sound, drag.effect);
    drag.cable = createCable(drag.sound, null);
    drag.cable.slack = 1;
    rack.classList.add("dragging");
    rack.style.setProperty("--drag", colorOf(drag.sound));
    for (const jack of to.values()) jack.classList.add("can");
  }
  place(drag.cable, center(from.get(drag.sound)), toRack(event));
});
const drop = (event) => {
  if (!drag) return;
  const { sound, effect, cable } = drag;
  drag = null;
  if (!cable) return;
  justDragged = true;
  setTimeout(() => { justDragged = false; }, 0);
  cable.group.remove();
  rack.classList.remove("dragging");
  for (const jack of to.values()) jack.classList.remove("can");
  const target = event.type === "pointerup" ? document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-to]")?.dataset.to : effect;
  if (target) connect(sound, target);
  if (target || effect) tell(sound);
};
addEventListener("pointerup", drop);
addEventListener("pointercancel", drop);

rack.addEventListener("click", (event) => {
  if (justDragged || event.target.closest(".jack")) return;
  const cable = cableAt(toRack(event), event.pointerType === "mouse" ? 14 : 24);
  if (!cable) return;
  disconnect(cable.sound, cable.effect);
  tell(cable.sound);
});
$("#unplug").addEventListener("click", () => {
  for (const { sound, effect } of [...cables.values()]) disconnect(sound, effect);
  wiring.textContent = "Every cable is out, so nothing makes a sound. Connect one to start again.";
});
rack.addEventListener("pointerleave", () => point(null));

// Cables swing when the pointer brushes past them.
rack.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || drag?.cable) return;
  const [x, y] = toRack(event);
  point(event.target.closest(".jack") ? null : cableAt([x, y], 14));
  if (reducedMotion.matches || !(event.movementX || event.movementY)) return;
  for (const cable of cables.values()) {
    if (![0.2, 0.35, 0.5, 0.65, 0.8].some((t) => { const [cx, cy] = pointAt(cable.points, t); return Math.hypot(cx - x, cy - y) < 22; })) continue;
    cable.leanSpeed += Math.max(-30, Math.min(30, event.movementX)) * 9;
    cable.slackSpeed += Math.max(-30, Math.min(30, event.movementY)) * 0.12;
    wake();
  }
});

/* Sequencer */

const STEPS = 16;
const ROWS = [
  ["High C", "lead", (instrument, when) => instrument.note("lead", pitch(6), when, 0.26, 0.4)],
  ["High A", "lead", (instrument, when) => instrument.note("lead", pitch(5), when, 0.26, 0.4)],
  ["Low G", "bass", (instrument, when) => instrument.note("bass", pitch(4), when, 0.26, 0.4)],
  ["Low E", "bass", (instrument, when) => instrument.note("bass", pitch(3), when, 0.26, 0.4)],
  ["Low A", "bass", (instrument, when) => instrument.note("bass", pitch(0), when, 0.28, 0.5)],
  ["Hat", "hat", (instrument, when) => instrument.hat(when)],
  ["Snare", "snare", (instrument, when) => instrument.snare(when)],
  ["Kick", "kick", (instrument, when) => instrument.kick(when)],
];
const BEAT = [
  "......x.........",
  "...x......x...x.",
  ".....x......x...",
  "..x.....x.......",
  "x......x...x....",
  "x.x.x.x.x.x.x.xx",
  "....x.......x...",
  "x......x..x.....",
];
const grid = $("#pads");
const pads = ROWS.map(([name, sound], row) => {
  const label = document.createElement("div");
  label.className = "row";
  label.append($("svg", from.get(sound)).cloneNode(true), Object.assign(document.createElement("span"), { textContent: name }));
  grid.append(label);
  return Array.from({ length: STEPS }, (_, step) => {
    const pad = document.createElement("button");
    pad.type = "button";
    pad.className = step % 4 === 0 ? "pad beat" : "pad";
    pad.style.setProperty("--c", colorOf(sound));
    pad.setAttribute("aria-label", `${name}, step ${step + 1}`);
    pad.setAttribute("aria-pressed", String(BEAT[row][step] === "x"));
    pad.tabIndex = row === 0 && step === 0 ? 0 : -1;
    pad.dataset.at = `${row},${step}`;
    grid.append(pad);
    return pad;
  });
});
const isOn = (pad) => pad.getAttribute("aria-pressed") === "true";
const set = (pad, on) => pad.setAttribute("aria-pressed", String(on));

// One tab stop; arrow keys move between pads.
grid.addEventListener("focusin", (event) => {
  if (!event.target.matches(".pad")) return;
  for (const pad of pads.flat()) pad.tabIndex = pad === event.target ? 0 : -1;
});
grid.addEventListener("keydown", (event) => {
  const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[event.key];
  if (!move || !event.target.dataset.at) return;
  event.preventDefault();
  const [row, step] = event.target.dataset.at.split(",").map(Number);
  pads[(row + move[0] + ROWS.length) % ROWS.length][(step + move[1] + STEPS) % STEPS].focus();
});

// A mouse can paint across pads; touch and keyboard use the click.
let brush = null;
grid.addEventListener("pointerdown", (event) => {
  const pad = event.target.closest(".pad");
  if (!pad || event.pointerType !== "mouse" || event.button !== 0) return;
  brush = !isOn(pad);
  set(pad, brush);
});
grid.addEventListener("pointerover", (event) => {
  const pad = event.target.closest(".pad");
  if (pad && brush !== null) set(pad, brush);
});
addEventListener("pointerup", () => { brush = null; });
grid.addEventListener("click", (event) => {
  const pad = event.target.closest(".pad");
  if (pad && event.pointerType !== "mouse") set(pad, !isOn(pad));
});

const tempo = $("#tempo");
tempo.addEventListener("input", () => { $("#bpm").textContent = tempo.value; });

// 48,000 Hz is what most devices use. A higher rate is more work for the same sound.
const rate = $("#rate");
rate.addEventListener("change", () => loop.setRate(Number(rate.value)));

let lit = [];
const loop = createLoop({
  rate: Number(rate.value),
  steps: STEPS,
  stepSeconds: () => 60 / Number(tempo.value) / 4,
  sound(instrument, step, when) {
    ROWS.forEach(([, , play], row) => { if (isOn(pads[row][step])) play(instrument, when); });
  },
  show(step) {
    for (const node of lit) node.classList.remove("now", "hit");
    lit = [];
    if (step === null) return;
    const mark = (node, name) => { node.classList.add(name); lit.push(node); };
    const heard = new Set();
    pads.forEach((row, index) => {
      mark(row[step], "now");
      if (isOn(row[step])) heard.add(ROWS[index][1]);
    });
    for (const cable of cables.values()) {
      if (!heard.has(cable.sound)) continue;
      mark(cable.group, "hit");
      mark(to.get(cable.effect), "hit");
      cable.slackSpeed += 5;
    }
    for (const sound of heard) mark(from.get(sound), "hit");
    wake();
  },
  changed(on, hertz) {
    if (on && hertz !== Number(rate.value)) { // matching the device, or the browser refused the rate
      rate.value = "0";
      rate.selectedOptions[0].textContent = `My device: ${hertz.toLocaleString("en-US")} Hz`;
    }
    const button = $("#beat-play");
    button.setAttribute("aria-pressed", String(on));
    $("span", button).textContent = on ? "Stop" : "Play";
  },
});
$("#beat-play").addEventListener("click", () => loop.toggle());
$("#beat-clear").addEventListener("click", () => { for (const pad of pads.flat()) set(pad, false); });
$("#beat-shuffle").addEventListener("click", () => {
  const odds = [0.06, 0.12, 0.14, 0.14, 0.18];
  pads.forEach((row, index) => row.forEach((pad, step) => {
    if (index < 5) set(pad, Math.random() < odds[index]);
    else if (index === 5) set(pad, step % 2 === 0 || Math.random() < 0.2);
    else if (index === 6) set(pad, step % 8 === 4 || Math.random() < 0.05);
    else set(pad, step === 0 || Math.random() < 0.18);
  }));
});
$("#deck").hidden = false;

for (const [sound, effect] of [["lead", "echo"], ["bass", "filter"], ["hat", "dry"], ["snare", "reverb"], ["kick", "dry"]]) connect(sound, effect);
new ResizeObserver(drawCables).observe(rack);
document.fonts?.ready.then(drawCables);
