// The first few scrolls break the logo's triangle. Every diamond is cut into
// irregular pieces that fly out from one point of impact, and scrolling back
// up puts them together again. The pieces are drawn on a canvas that sits
// between the squares and the letters, so the logo itself is never redrawn.

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const emblem = document.querySelector("#emblem");
const papers = emblem.querySelector(".fan");
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d");
canvas.setAttribute("aria-hidden", "true");
emblem.querySelector(".letters").before(canvas);

const SIZE = 1000; // the logo's own units
const MARGIN = 0.6; // how far the canvas reaches past the logo on each side, as a share of its width
const IMPACT = [470, 430];

// The same break every time, so scrolling up and down feels like one object.
let seed = 11;
const random = (from, to) => {
  seed = (seed * 16807) % 2147483647;
  return from + (to - from) * (seed / 2147483647);
};

const pieces = [];
for (const diamond of emblem.querySelectorAll(".shards path")) {
  const corners = [...diamond.getAttribute("d").matchAll(/([-\d.]+) ([-\d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])]);
  const weights = corners.map(() => random(0.6, 1.7));
  const total = weights.reduce((a, b) => a + b);
  const hub = [0, 1].map((axis) => corners.reduce((sum, corner, i) => sum + corner[axis] * weights[i], 0) / total);
  corners.forEach((corner, i) => {
    const points = [corner, corners[(i + 1) % corners.length], hub];
    const middle = [0, 1].map((axis) => (points[0][axis] + points[1][axis] + points[2][axis]) / 3);
    const angle = Math.atan2(middle[1] - IMPACT[1], middle[0] - IMPACT[0]) + random(-0.45, 0.45);
    const reach = random(280, 820);
    pieces.push({
      color: diamond.style.fill,
      middle,
      points: points.map(([x, y]) => [x - middle[0], y - middle[1]]),
      flight: [Math.cos(angle) * reach, Math.sin(angle) * reach],
      turn: random(1, 5.5) * (random(0, 1) < 0.5 ? -1 : 1),
      depth: random(-0.75, 0.7), // pieces that grow come toward the reader
    });
  });
}

let scale = 0; // canvas pixels per logo unit
const measure = () => {
  const width = emblem.offsetWidth * (1 + 2 * MARGIN) * Math.min(devicePixelRatio, 1.5);
  canvas.width = canvas.height = Math.round(width);
  scale = width / (SIZE * (1 + 2 * MARGIN));
};

const draw = (burst) => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (burst === 0 || burst === 1) return;
  ctx.setTransform(scale, 0, 0, scale, SIZE * MARGIN * scale, SIZE * MARGIN * scale);

  // A ring runs out from the impact.
  ctx.globalAlpha = Math.min(1, burst * 10) * (1 - burst) ** 2 * 0.5;
  ctx.strokeStyle = getComputedStyle(emblem).color;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(...IMPACT, 50 + 620 * burst, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.86 * Math.min(1, (1 - burst) * 2.4);
  for (const { color, middle, points, flight, turn, depth } of pieces) {
    const x = middle[0] + flight[0] * burst;
    const y = middle[1] + flight[1] * burst + 170 * burst * burst;
    const size = 1 + depth * burst;
    const cos = Math.cos(turn * burst) * size;
    const sin = Math.sin(turn * burst) * size;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [px, py] of points) ctx.lineTo(x + px * cos - py * sin, y + px * sin + py * cos);
    ctx.fill();
  }
};

let burst = 0; // 0 is whole, 1 is gone
let frame = 0;
const step = () => {
  frame = 0;
  const goal = reducedMotion.matches ? 0 : Math.min(1, Math.max(0, scrollY - 8) / Math.min(innerHeight * 0.62, 560));
  if (goal === burst) return;
  burst = Math.abs(goal - burst) < 0.002 ? goal : burst + (goal - burst) * 0.18;
  if (!scale) measure();
  draw(burst);
  papers.style.rotate = `${(burst * 80).toFixed(2)}deg`;
  emblem.classList.toggle("broken", burst > 0);
  request();
};
const request = () => { frame ||= requestAnimationFrame(step); };
addEventListener("scroll", request, { passive: true });
new ResizeObserver(() => {
  if (!scale) return;
  measure();
  draw(burst);
}).observe(emblem);
request();
