// The backend view: a request moves through the services while its trace and
// logs are written. All timings are invented, in milliseconds.

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SVG = "http://www.w3.org/2000/svg";

const nodes = $("#nodes");
const spansList = $("#spans");
const logsList = $("#logs");
const verdict = $("#verdict");
const slow = $("#slow-db");
const buttons = $$("[data-send]");

// Each step: where the work happens, what it is, how long it takes, and how deep it nests.
// `db` steps stretch when the database is slow. `later` steps run after the client has its answer.
const REQUESTS = {
  read: {
    title: "GET /records/42",
    answer: "200 OK",
    path: ["client", "api", "service", "db", "service", "api", "client"],
    steps: [
      { at: "api", name: "check token", ms: 8 },
      { at: "service", name: "load record", ms: 6 },
      { at: "db", name: "SELECT by key", ms: 14, db: true, depth: 1 },
      { at: "service", name: "shape response", ms: 7 },
    ],
  },
  event: {
    title: "POST /events",
    answer: "202 Accepted",
    path: ["client", "api", "service", "db", "service", "queue", "worker", "db"],
    steps: [
      { at: "api", name: "check token", ms: 8 },
      { at: "service", name: "validate event", ms: 6 },
      { at: "db", name: "INSERT event", ms: 12, db: true, depth: 1 },
      { at: "queue", name: "publish", ms: 5, depth: 1 },
      { at: "worker", name: "handle event", ms: 11, later: true },
      { at: "db", name: "UPDATE record", ms: 13, db: true, depth: 1, later: true },
    ],
  },
  job: {
    title: "POST /exports",
    answer: "202 Accepted",
    path: ["client", "api", "queue", "worker", "db", "worker"],
    steps: [
      { at: "api", name: "check token", ms: 8 },
      { at: "queue", name: "enqueue job", ms: 5, depth: 1 },
      { at: "worker", name: "start job", ms: 9, later: true },
      { at: "db", name: "SELECT in batches", ms: 26, db: true, depth: 1, later: true },
      { at: "worker", name: "write file", ms: 18, later: true },
    ],
  },
};
const LINKS = [["client", "api"], ["api", "service"], ["service", "db"], ["service", "queue"], ["api", "queue"], ["queue", "worker"], ["worker", "db"]];

/* The map: links are measured from the boxes, so they follow any layout */

const make = (tag, attributes, parent) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
};
const map = make("svg", { class: "wires", "aria-hidden": "true" });
const board = document.createElement("div");
board.className = "board";
nodes.before(board);
board.append(map, nodes);
const boxes = new Map($$("[data-node]", nodes).map((node) => [node.dataset.node, node]));
const wires = new Map(LINKS.map(([from, to]) => [`${from}>${to}`, make("path", {}, map)]));
const packet = make("g", { class: "packet" }, map);
make("circle", { r: 15 }, packet);
make("circle", { r: 7 }, packet);
const center = (name) => {
  const icon = $("i", boxes.get(name));
  return [icon.offsetLeft + icon.offsetWidth / 2, icon.offsetTop + icon.offsetHeight / 2];
};
const layout = () => {
  for (const [from, to] of LINKS) {
    const [x1, y1] = center(from);
    const [x2, y2] = center(to);
    // Worker to database passes under the queue between them.
    const under = from === "worker" && to === "db";
    const foot = Math.max(...["worker", "queue", "db"].map((name) => boxes.get(name).offsetTop + boxes.get(name).offsetHeight));
    const drop = (foot + 12 - y1) / 0.75; // where the curve's control points sit for it to clear the labels
    wires.get(`${from}>${to}`).setAttribute("d", under
      ? `M${x1} ${y1}C${x1 - 10} ${y1 + drop} ${x2 + 10} ${y2 + drop} ${x2} ${y2}`
      : from === "service" && to === "queue"
        // Down the gap between the columns, so it never runs behind a label.
        ? `M${x1} ${y1}H${(x1 + x2) / 2 + 14}q-14 0 -14 14V${y2 - 14}q0 14 -14 14H${x2}`
        : `M${x1} ${y1}L${x2} ${y2}`);
  }
};
new ResizeObserver(layout).observe(nodes);
layout();

/* Playing a request */

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let run = 0;
let current = null;

const plan = (request) => {
  let clock = 2;
  const steps = request.steps.map((step) => {
    const ms = step.db && slow.getAttribute("aria-pressed") === "true" ? step.ms * 14 : step.ms;
    const placed = { ...step, ms, start: clock };
    clock += ms + 1;
    return placed;
  });
  const answered = steps.filter((step) => !step.later).at(-1);
  return { steps, total: clock, reply: answered.start + answered.ms + 1 };
};

const travel = async (from, to, ms, mine) => {
  const forward = wires.get(`${from}>${to}`);
  const wire = forward ?? wires.get(`${to}>${from}`);
  wire.classList.add("busy");
  const length = wire.getTotalLength();
  const t0 = performance.now();
  await new Promise((done) => {
    const step = (now) => {
      if (mine !== run) return done();
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      const eased = t * t * (3 - 2 * t);
      const point = wire.getPointAtLength(length * (forward ? eased : 1 - eased));
      packet.setAttribute("transform", `translate(${point.x} ${point.y})`);
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
  wire.classList.remove("busy");
};

const addSpan = (step, total) => {
  const row = document.createElement("li");
  row.className = step.db ? "is-db" : step.later ? "is-later" : "";
  row.style.cssText = `--from:${step.start / total * 100}%;--size:${step.ms / total * 100}%;--depth:${step.depth ?? 0}`;
  const name = Object.assign(document.createElement("span"), { textContent: `${$("b:not(.logo)", boxes.get(step.at)).textContent}: ${step.name}` });
  const bar = document.createElement("i");
  const time = Object.assign(document.createElement("b"), { textContent: `${step.ms} ms` });
  row.append(name, bar, time);
  spansList.append(row);
  return row;
};
const log = (level, text) => {
  const line = document.createElement("li");
  line.className = level;
  line.append(Object.assign(document.createElement("b"), { textContent: level }), ` ${text}`);
  logsList.append(line);
  while (logsList.children.length > 7) logsList.firstChild.remove();
};
const light = (name) => { for (const [id, box] of boxes) box.classList.toggle("active", id === name); };

const send = async (kind) => {
  const mine = ++run;
  current = kind;
  const request = REQUESTS[kind];
  const { steps, total, reply } = plan(request);
  for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.send === kind));
  for (const wire of wires.values()) wire.classList.remove("busy");
  spansList.replaceChildren();
  logsList.replaceChildren();
  verdict.textContent = "";
  const id = Math.random().toString(16).slice(2, 8);
  log("info", `${request.title} trace=${id}`);

  const worst = steps.reduce((a, b) => (b.ms > a.ms ? b : a));
  const logStep = (step) => log(step.db && step.ms > 100 ? "warn" : "info", `${step.at}: ${step.name} ${step.ms}ms`);
  if (!reducedMotion.matches) {
    nodes.classList.add("running");
    map.classList.add("running");
    const queue = [...steps];
    let replied = false;
    for (let i = 0; i < request.path.length; i++) {
      const here = request.path[i];
      light(here);
      while (queue.length && queue[0].at === here) {
        const step = queue.shift();
        if (step.later && !replied) { replied = true; log("info", `answered ${request.answer} in ${reply}ms`); }
        const row = addSpan(step, total);
        const pace = Math.min(1500, 160 + step.ms * 8);
        $("i", row).animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: pace, easing: "linear" });
        await sleep(pace);
        if (mine !== run) return;
        logStep(step);
      }
      if (i + 1 < request.path.length) await travel(here, request.path[i + 1], 380, mine);
      if (mine !== run) return;
    }
    light(null);
    nodes.classList.remove("running");
    map.classList.remove("running");
    if (!replied) log("info", `answered ${request.answer} in ${reply}ms`);
  } else {
    for (const step of steps) { addSpan(step, total); logStep(step); }
    log("info", `answered ${request.answer} in ${reply}ms`);
  }

  const share = Math.round(worst.ms / total * 100);
  if (worst.ms > 100) {
    [...spansList.children][steps.indexOf(worst)].classList.add("worst");
    boxes.get("db").classList.add("hot");
    verdict.textContent = `${share}% of the time is one database call. That is the root cause, so that is what to fix.`;
  } else {
    boxes.get("db").classList.remove("hot");
    verdict.textContent = steps.some((step) => step.later)
      ? `The client had its answer after ${reply} ms. The rest happened in the background.`
      : `Answered in ${reply} ms. No single step stands out.`;
  }
};
for (const button of buttons) button.addEventListener("click", () => send(button.dataset.send));
slow.addEventListener("click", () => {
  const on = slow.getAttribute("aria-pressed") !== "true";
  slow.setAttribute("aria-pressed", String(on));
  $("span", slow).textContent = on ? "Fix the database" : "Slow the database";
  boxes.get("db").classList.toggle("hot", on);
  send(current ?? "read");
});

// The first request sends itself when the section is reached.
const watch = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  watch.disconnect();
  if (!current) send("read");
}, { threshold: 0.5 });
watch.observe(nodes);
