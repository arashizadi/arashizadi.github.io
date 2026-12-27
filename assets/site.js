// Entry point. The page is complete without scripts; everything here adds to it.

import "./backend.js";
import { currentUrl, toggleTool, tools } from "./platform.js";
import "./scroll.js";
import "./shatter.js";
import "./studio.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const icon = (name) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ic");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `/assets/icons.svg#${name}`);
  svg.append(use);
  return svg;
};

/* Theme: follows the system until the visitor chooses. */

const themeButton = $("#theme");
const system = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? "dark" : "light")) === "dark";
const syncTheme = () => themeButton.setAttribute("aria-pressed", String(isDark()));
const switchTheme = () => {
  const next = isDark() ? "light" : "dark";
  const apply = () => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* storage blocked: applies to this visit only */ }
    syncTheme();
  };
  if (!document.startViewTransition || reducedMotion.matches) return apply();
  const box = themeButton.getBoundingClientRect();
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 520, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" },
    );
  }, () => { /* transition skipped: the theme is already applied */ });
};
themeButton.addEventListener("click", switchTheme);
system.addEventListener("change", syncTheme);
themeButton.hidden = false;
syncTheme();

/* Copying: the label confirms, then returns. */

const writeClipboard = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and embedded views without clipboard permission
    const field = document.createElement("textarea");
    field.value = text;
    field.style.cssText = "position:fixed;top:0;opacity:0";
    document.body.append(field);
    field.select();
    const copied = document.execCommand("copy");
    field.remove();
    return copied;
  }
};
const copy = async (button, text) => {
  const label = $("span", button);
  button.dataset.label ??= label.textContent;
  label.textContent = await writeClipboard(text) ? "Copied" : "Copy failed";
  clearTimeout(button.timer);
  button.timer = setTimeout(() => { label.textContent = button.dataset.label; }, 2000);
};
const MAIL = "thisisarash@proton.me";
$("#copy-mail").hidden = false;
$("#copy-mail").addEventListener("click", (event) => copy(event.currentTarget, MAIL));
$("#copy-patch").addEventListener("click", (event) => {
  const button = event.currentTarget;
  // Phones get their own share sheet; everything else copies.
  if (navigator.share && matchMedia("(pointer: coarse)").matches) navigator.share({ title: document.title, url: currentUrl() }).catch(() => {});
  else copy(button, currentUrl());
});

/* Release race: ten hours pass in eight seconds. */
{
  const race = $("#race");
  const button = $("#race-go");
  button.hidden = reducedMotion.matches;
  let finish = 0;
  button.addEventListener("click", () => {
    clearTimeout(finish);
    race.classList.remove("running");
    void race.offsetWidth; // restart the animation
    race.classList.add("running");
    $("span", button).textContent = "One hour every 0.8 seconds";
    finish = setTimeout(() => {
      race.classList.remove("running");
      $("span", button).textContent = "Race again";
    }, 8100);
  });
}

/* Availability zones: one can be off at a time, as in the drill. */
{
  const zones = $("#zones");
  const cards = $$("li", zones);
  const feeds = $$(".feeds g", zones);
  const report = $(".report", zones);
  const names = ["A", "B", "C"];
  let down = -1;
  cards.forEach((card, index) => {
    const button = $("button", card);
    button.setAttribute("aria-label", `Shut down zone ${names[index]}`);
    button.addEventListener("click", () => {
      down = down === index ? -1 : index;
      cards.forEach((other, i) => {
        const off = i === down;
        other.classList.toggle("down", off);
        feeds[i].classList.toggle("down", off);
        feeds[i].classList.toggle("more-load", down !== -1 && !off);
        $("button", other).setAttribute("aria-pressed", String(off));
        $("button span", other).textContent = off ? "Restore" : "Shut down";
        $("button", other).setAttribute("aria-label", `${off ? "Restore" : "Shut down"} zone ${names[i]}`);
      });
      const left = names.filter((_, i) => i !== down);
      report.textContent = down === -1
        ? "All three zones are serving traffic."
        : `Zone ${names[down]} is off. Traffic keeps flowing through zones ${left.join(" and ")}.`;
    });
  });
}

/* A security finding goes round the loop. Each stop: [step, what happens there, tone]. */
{
  const [SCAN, TICKET, AGENT, RULES, BUILD, ENGINEER, RELEASE, RESCAN] = [0, 1, 2, 3, 4, 5, 6, 7];
  const start = [
    [SCAN, "The weekly scan finds a flaw in one of the services."],
    [TICKET, "The system opens a Jira ticket for that service."],
  ];
  const proposed = [...start,
    [AGENT, "An agent works out where the flaw comes from and proposes a fix."],
    [RULES, "The fix stays within the rules, so it opens for review."],
  ];
  const approved = [
    [ENGINEER, "An engineer reviews the fix and merges it."],
    [RELEASE, "The fix goes out with a release."],
    [RESCAN, "A new scan confirms the flaw is gone. Only now is it marked done.", "good"],
  ];
  const passed = [BUILD, "The build passes, and the fix is tested in an ephemeral environment."];
  const again = [RULES, "The new version is checked against the rules too."];
  const CASES = {
    clean: [...proposed, passed, ...approved],
    build: [...proposed, [BUILD, "The fix breaks the build.", "bad"], [AGENT, "An agent reads the failure and corrects the fix."], again, [BUILD, "This time the build passes."], ...approved],
    change: [...proposed, passed, [ENGINEER, "The engineer asks for a change, in a Slack or GitHub comment."], [AGENT, "The agent revises the fix."], again, passed, ...approved],
    rule: [...start, [AGENT, "An agent proposes a fix that reaches too far."], [RULES, "The rules stop it. Nothing is opened for review.", "bad"]],
    rebuild: [...start,
      [AGENT, "No code change is needed, only a rebuild on updated base image packages."],
      [ENGINEER, "The system asks for permission to make a new patch build, and an engineer says yes."],
      [RELEASE, "The rebuilt service goes out with a release."], approved[2]],
  };
  const hunt = $("#hunt");
  const steps = $$(".loop li", hunt);
  const report = $(".report", hunt);
  const buttons = $$("[data-case]", hunt);
  let timer = 0;
  const visit = (stops, index) => {
    const [at, text, tone] = stops[index];
    // A finding sent back to an earlier step has that part of the loop still ahead of it.
    steps.forEach((step, i) => { step.className = i === at ? `at ${tone ?? ""}` : stops.slice(0, index).some(([seen]) => seen === i) && i < at ? "past" : ""; });
    report.textContent = text;
    if (index + 1 < stops.length) timer = setTimeout(visit, 1100 + text.length * 18, stops, index + 1);
  };
  for (const button of buttons) {
    button.addEventListener("click", () => {
      clearTimeout(timer);
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
      visit(CASES[button.dataset.case], 0);
    });
  }
}

/* The Vimeo player loads only when someone presses play. */
const playTalk = () => {
  const player = document.createElement("iframe");
  player.src = "https://player.vimeo.com/video/1187943347?autoplay=1&dnt=1#t=35m40s";
  player.title = "Arash Izadi: What is Devbox and why you need it?";
  player.allow = "autoplay; fullscreen; picture-in-picture";
  $("#screen").replaceChildren(player);
  player.focus({ preventScroll: true });
};
$("#play").addEventListener("click", (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  playTalk();
});

/* The logo draws itself on arrival, and again when pressed. */
const emblem = $("#emblem");
const replayLogo = () => {
  for (const animation of emblem.getAnimations({ subtree: true })) {
    animation.currentTime = 0; // no play(): that would stop the stylesheet from pausing it off screen
  }
};
emblem.disabled = reducedMotion.matches;
emblem.addEventListener("click", replayLogo);
new IntersectionObserver(([entry]) => emblem.classList.toggle("away", !entry.isIntersecting)).observe(emblem);

/* Bold Commander's site publishes its current version. If that can't be read, the number in the page stays. */
const bcVersion = $("[data-bc-version]");
fetch("/bc/version.json")
  .then((response) => response.json())
  .then(({ version }) => { if (/^\d+\.\d+\.\d+$/.test(version)) bcVersion.textContent = version; })
  .catch(() => {});

/* Quick search: press / or Ctrl+K. */
{
  const dialog = $("#palette");
  const query = $("#query");
  const list = $("#results");
  const go = (id) => () => {
    location.hash = "";
    location.hash = id;
  };
  const text = (node) => node.textContent.replace(/\s+/g, " ").trim();
  const projects = $$(".site").map((site) => ({
    name: text(site),
    icon: $("use", site).getAttribute("href").split("#")[1],
    hint: "Project or role",
    more: text(document.querySelector(`[data-patch="${site.hash.slice(1)}"]`)),
    run: go(site.hash.slice(1)),
  }));
  const sections = $$(".bar nav a").map((link) => ({ name: link.getAttribute("aria-label") ?? text(link), icon: $("use", link).getAttribute("href").split("#")[1], hint: "Section", run: go(link.hash.slice(1)) }));
  const entries = () => [
    ...sections,
    { name: "Open the Bold Commander site", icon: "panes", hint: "File manager for the terminal", more: "bc project go", run: () => { location.href = "/bc/"; } },
    { name: "Download Bold Commander", icon: "download", hint: `Version ${bcVersion.textContent}`, more: "bc install release", run: () => { location.href = "/bc/#install"; } },
    { name: "Open resume (PDF)", icon: "file", hint: "Action", more: "cv download", run: () => { location.href = "/Arash_Izadi_Resume.pdf"; } },
    { name: "Copy email address", icon: "copy", hint: MAIL, more: "contact", run: () => { go("contact")(); copy($("#copy-mail"), MAIL); } },
    { name: "Open LinkedIn", icon: "linkedin", hint: "Action", run: () => { location.href = "https://linkedin.com/in/arashizadi"; } },
    { name: "Play the Devbox talk", icon: "play", hint: "Action", more: "video vimeo intuit meetup", run: () => { go("talk")(); playTalk(); } },
    { name: "Skills and tools", icon: "sliders", hint: "Section", more: "education degree honors", run: go("skills") },
    { name: "Replay the logo", icon: "play", hint: "Action", more: "animation", run: () => { go("top")(); replayLogo(); } },
    { name: isDark() ? "Switch to light theme" : "Switch to dark theme", icon: "theme", hint: "Action", more: "mode", run: switchTheme },
    ...projects,
    ...tools.map((tool) => ({
      name: `${tool.on ? "Remove" : "Add"} ${tool.name}`,
      tool: tool.id,
      hint: `Used in ${tool.projects} ${tool.projects === 1 ? "place" : "places"}`,
      run: () => { toggleTool(tool.id); go("bay")(); },
    })),
  ];

  let shown = [];
  let active = 0;
  const highlight = (index) => {
    active = index;
    [...list.children].forEach((item, i) => item.setAttribute("aria-selected", String(i === index)));
    const item = list.children[index];
    if (shown.length) query.setAttribute("aria-activedescendant", item.id);
    else query.removeAttribute("aria-activedescendant");
    item?.scrollIntoView({ block: "nearest" });
  };
  const search = () => {
    const words = query.value.toLowerCase().split(/\s+/).filter(Boolean);
    const score = (entry) => {
      const name = entry.name.toLowerCase();
      const all = `${name} ${entry.hint} ${entry.more ?? ""}`.toLowerCase();
      if (!words.every((word) => all.includes(word))) return 0;
      return words.every((word) => name.includes(word)) ? 2 : 1;
    };
    shown = words.length
      ? entries().map((entry) => [score(entry), entry]).filter(([value]) => value).sort((a, b) => b[0] - a[0]).map(([, entry]) => entry)
      : entries();
    list.replaceChildren(...shown.map((entry, index) => {
      const item = document.createElement("li");
      item.id = `result-${index}`;
      item.role = "option";
      const mark = entry.tool ? Object.assign(document.createElement("b"), { className: "logo" }) : icon(entry.icon);
      if (entry.tool) mark.dataset.tool = entry.tool;
      item.append(mark, entry.name, Object.assign(document.createElement("small"), { textContent: entry.hint }));
      return item;
    }));
    if (!shown.length) list.append(Object.assign(document.createElement("li"), { className: "none", textContent: "Nothing matches. Try a tool such as Terraform." }));
    highlight(0);
  };
  const open = () => {
    if (dialog.open) return;
    query.value = "";
    dialog.showModal();
    search();
  };
  const choose = (index) => {
    const entry = shown[index];
    if (!entry) return;
    dialog.close();
    entry.run();
  };

  query.addEventListener("input", search);
  query.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (shown.length) highlight((active + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(active);
    }
  });
  list.addEventListener("click", (event) => {
    const item = event.target.closest("[role=option]");
    if (item) choose([...list.children].indexOf(item));
  });
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  addEventListener("keydown", (event) => {
    const typing = event.target.closest?.("input:not([type=range]), textarea");
    if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      open();
    }
  });
  $("#find").addEventListener("click", open);
  $("#find").hidden = false;
}
