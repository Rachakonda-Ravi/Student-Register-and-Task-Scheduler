import { progressPanel, controls, compact } from "./progress.js";
let manage = false;
import { studentPanel, bindDirectory } from "./student.js";
const directoryState = { query: "", group: "tasks" };
import { pasteSchedule } from "./paste.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  h = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;"),
  num = (i) => String(i + 1).padStart(2, "0");
let expires = 0,
  d = {},
  view = "login",
  free = false,
  vac = false,
  chosen = "",
  old = "",
  undo = [],
  term = "",
  marks = new Set(),
  busy = false,
  timer,
  toast,
  tab = "people",
  last = "",
  handler;
const btn = (a, label, id = "", cls = "") =>
  `<button type="button" class="${cls}" data-a="${a}" data-id="${id}">${label}</button>`;
const input = (name, label, value = "", type = "text", extra = "") =>
  `<label>${label}<input name="${name}" type="${type}" value="${h(value)}" ${extra}></label>`;
const tick = (n, l, v) =>
  `<label class="tick"><input type="checkbox" name="${n}" ${v ? "checked" : ""}>${l}</label>`;
const select = (n, l, list, v) =>
  `<label>${l}<select name="${n}">${list.map((x) => `<option ${x === v ? "selected" : ""}>${x}</option>`).join("")}</select></label>`;
function note(msg) {
  clearTimeout(toast);
  $("#note").textContent = msg;
  toast = setTimeout(() => ($("#note").textContent = ""), 4000);
}
async function api(action, obj = {}) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...obj }),
  });
  const x = await res.json();
  if (!res.ok) {
    if (res.status === 409) {
      modal.close();
      undo = [];
      chosen = old = "";
      await refresh();
    }
    if (res.status === 401 && action !== "login") await login();
    throw Error(x.error);
  }
  return x;
}
function show(title, body, save, callback) {
  handler = callback;
  modal.dataset.panel =
    title === "Settings"
      ? "settings"
      : title === "Accessibility"
        ? "access"
        : "";
  modal.innerHTML = `<form><div class="line"><h2>${h(title)}</h2>${btn("close", "×", "", "close")}</div><section>${body}</section><footer><small role="alert"></small>${save ? `<button class="primary">${save}</button>` : btn("close", "Close")}</footer></form>`;
  modal.querySelector(".close").setAttribute("aria-label", "Close dialog");
  if (!modal.open) modal.showModal();
  modal.querySelector("section").scrollTop = 0;
}
function prefs() {
  const theme = localStorage.theme || "System";
  document.documentElement.dataset.theme =
    theme === "System"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "Dark"
        : "Light"
      : theme;
  document.documentElement.dataset.size = localStorage.size || "Extra large";
}
prefs();
matchMedia("(prefers-color-scheme: dark)").onchange = prefs;
const access = btn(
  "access",
  '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="4" r="2"/><path d="M3 7Q12 10 21 7M12 9V14L7 22M12 14L17 22"/></svg>',
).replace("<button", '<button aria-label="Accessibility"');
const head = (nav) =>
  `<header><div class="line"><strong><b>ॐ</b> ${h(document.documentElement.dataset.site || d.title)}</strong><nav>${nav}${access}</nav></div></header>`;
async function login() {
  clearInterval(timer);
  modal.close();
  view = "login";
  manage = false;
  directoryState.query = "";
  directoryState.group = "tasks";
  d = await api("brand");
  undo = [];
  marks.clear();
  term = chosen = old = "";
  free = vac = false;
  document.title = document.documentElement.dataset.site || d.title;
  main.innerHTML = `<header><div class="line"><strong><b>ॐ</b> ${h(document.documentElement.dataset.site || d.title)}</strong><button type="button" data-a="contrast" aria-label="High contrast" title="High contrast" aria-pressed="${localStorage.theme === "Contrast"}">◐</button></div></header><div class="entry"><article class="login"><form><b>ॐ</b><h1>Sign in</h1>${input("password", "Password", "", "password", 'autocomplete="current-password" maxlength="256" minlength="4"')}<button type="button" data-a="show">Show password</button><button class="primary">Log in</button>${d.guest ? "<p>Students can leave the password blank.</p>" : ""}<small role="alert"></small></form></article></div>`;
}
async function guest() {
  const x = await api("public");
  if (view !== "guest") return;
  if (JSON.stringify(x) !== last) {
    d = x;
    last = JSON.stringify(x);
    render();
  }
}
async function refresh(poll = false) {
  const x = await api("read", poll ? { known: d.rev } : {});
  if (x.unchanged) return;
  if (x.rev !== d.rev) {
    undo = [];
    chosen = old = "";
  }
  d = x;
  expires = x.expires;
  d.students.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, {
      sensitivity: "base",
      numeric: true,
    }),
  );
  marks = new Set(d.pending || []);
  document.title = document.documentElement.dataset.site || d.title;
  render();
}
async function change(a, p = {}, msg = "Saved") {
  const x = await api(a, { rev: d.rev, ...p });
  modal.close();
  if (["password", "revoke"].includes(a)) {
    await login();
    note("Sign in again");
    return;
  }
  if (["assign", "undo", "clear", "publish"].includes(a)) {
    d.rev = x.rev;
    if (a === "assign" || a === "undo") {
      const t = d.tasks.find((t) => t.id === p.id);
      if (a === "assign") {
        undo.push({ id: t.id, ids: [...t.ids] });
        if (p.old)
          t.ids.splice(
            t.ids.indexOf(p.old),
            1,
            ...(p.student ? [p.student] : []),
          );
        else t.ids.push(p.student);
      } else {
        undo.pop();
        t.ids = p.ids;
      }
    } else if (a === "clear") {
      undo = [];
      d.draftEvent = "";
      d.tasks.forEach((t) => {
        t.ids = [];
        delete t.secondLine;
      });
    } else {
      view = "schedule";
      undo = [];
      return refresh();
    }
    chosen = old = "";
    render();
  } else await refresh();
  if (msg) note(msg);
}
const names = (t) =>
  t.names ||
  t.ids.map((id) =>
    id === "reading" ? t.secondLine : d.students.find((u) => u.id === id)?.name,
  );

const rows = (tasks, action) =>
  tasks
    .map(
      (t, i) =>
        `<li ${vac && action === "pick" && t.ids.length ? "hidden" : ""}><${action ? 'button type="button" data-a="' + action + '" data-id="' + t.id + '"' : "div"} class="row ${chosen === t.id ? "active" : ""}"><span class="no">${num(i)}</span><strong>${h(t.name)}</strong><span class="${names(t).length ? "" : "muted"}">${names(t).map(h).join("<br>") || "Unassigned"}</span></${action ? "button" : "div"}></li>`,
    )
    .join("");
const search = () =>
  `<input type="search" aria-label="Search students" placeholder="Search students…" value="${h(term)}">`;
const next = () =>
  d.tasks.find((t) => t.id === chosen) || d.tasks.find((t) => !t.ids.length);
function editor() {
  const t = next(),
    available = d.tasks.filter((x) => !x.ids.length).length,
    assigned = new Map(d.students.map((u) => [u.id, []]));
  d.tasks.forEach((x, i) =>
    x.ids.forEach((s) => assigned.get(s)?.push(num(i))),
  );
  return `<div class="editor ${tab}"><div class="line">${btn("back", "‹ Schedule")}${btn("paste", "Paste WhatsApp")}${btn("undo", "Undo")}</div>
<div class="target"><strong>${t ? (old ? "Replace student" : chosen ? "Add student" : "Next") + " · " + num(d.tasks.indexOf(t)) + " " + h(t.name) : "All tasks filled"}</strong>${chosen ? btn("cancel", "Cancel") : ""}</div>
<div class="line filters">${btn("free", d.students.filter((u) => !assigned.get(u.id).length).length + " free students", "", free ? "primary" : "")}${btn("vac", available + " vacant tasks", "", vac ? "primary" : "")}</div>
<div class="panels"><section><div class="line"><h2>Students</h2>${btn("all", "Show all")}</div>${search()}<ul class="list">${d.students
    .map((u) => {
      const nums = assigned.get(u.id);
      return `<li data-search="${h(u.name)}" ${free && nums.length ? "hidden" : ""}><button data-a="give" data-id="${u.id}" class="line" ${!t || t.ids.includes(u.id) ? "disabled" : ""}>${h(u.name)}<small>${nums.join(", ") || "Free"}</small></button></li>`;
    })
    .join("")}</ul></section>
<section><div class="line"><h2>Tasks</h2>${btn("allTasks", "Show all")}</div><ul>${rows(d.tasks, "pick")}</ul></section></div>
<div class="line bottom">${btn("tabs", tab === "people" ? "Tasks" : "Students")}${btn("clear", "Clear")}${btn("review", "Review & publish", "", "primary")}</div></div>`;
}
function register() {
  return `<div class="line tools"><strong>${d.students.length} / ${d.capacity} students</strong>${d.admin ? btn("new", "Add student") + btn("bulk", "Bulk add") : ""}</div>${search()}
${d.attendance ? `<div class="line tools">Sessions ${d.total} · <span id="count"></span>${btn("select", "Select all")}${btn("none", "Clear")}</div>` : ""}
<ul class="list">${d.students.map((u, i) => `<li data-search="${h(u.name)}"><div class="line"><button class="person" data-a="card" data-id="${u.id}"><span class="no">${num(i)}</span> ${h(u.name)}</button>${d.attendance ? `<label class="tick">${u.count}/${d.total}<input type="checkbox" aria-label="Mark ${h(u.name)} present" value="${u.id}" ${marks.has(u.id) ? "checked" : ""}></label>` : "›"}</div></li>`).join("")}</ul>
${d.attendance ? btn("submit", d.pending ? "Update attendance" : "Submit attendance", "", "primary bottom") : ""}`;
}
function render() {
  const expanded = $(".completed")?.open;
  const searching = document.activeElement?.id === "lookup";
  const pos = [...document.querySelectorAll(".panels section")].map(
      (x) => x.scrollTop,
    ),
    focus = document.activeElement?.dataset.id;
  if (view === "edit") main.innerHTML = editor();
  else {
    const g = view === "guest",
      reg = view === "register",
      title = d.attendance ? "Attendance" : "Student Register",
      list = g ? d.published : d.tasks;
    const running = !g && d.progress && !manage;
    main.innerHTML =
      head(
        g
          ? ""
          : btn(
              "switch",
              reg ? "Schedule" : d.attendance ? "Attendance" : "Register",
            ) + (d.admin ? btn("settings", "Settings") : ""),
      ) +
      `<div class="wrap"><div class="hero"><div><small>${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", weekday: "long" })}${g ? "" : d.admin ? " · Administrator" : " · Teacher"}</small><h1>${reg ? title : "Schedule"}</h1>${g ? "" : reg ? btn("refresh", "Refresh") : btn("prepare", "Prepare Schedule")}</div></div>
${
  reg
    ? register()
    : `${progressPanel(d, !g, h)}${!g && d.progress ? btn("manage", manage ? "Return to live schedule" : "View or edit task list") : ""}${
        running
          ? controls(d, h)
          : `${g ? "" : `<div class="line tools"><strong>${!d.published ? "Unpublished" : (d.draftEvent ?? d.event ?? "") === (d.event ?? "") && JSON.stringify(d.published) === JSON.stringify(d.tasks.map((t) => ({ name: t.name, names: names(t) }))) ? "Published" : "Draft · changes unpublished"}</strong>${d.admin ? btn("tasks", "Add tasks") : ""}</div>`}
${(d.draftEvent ?? d.event) ? `<p class="event">${h(d.draftEvent ?? d.event)}</p>` : ""}${list?.length ? (g ? studentPanel(d.dasakams) : `<ul class="schedule">${rows(list, !g && d.admin ? "task" : "")}</ul>`) : `<p>${g ? "The schedule has not yet been published." : "No tasks yet."}</p>`}`
      }`
}</div>`;
  }
  document
    .querySelectorAll(".panels section")
    .forEach((x, i) => (x.scrollTop = pos[i] || 0));
  if (view === "guest" && $(".directory")) {
    bindDirectory($(".directory"), d.published, h, directoryState, d.progress);
    if (searching) $("#lookup").focus({ preventScroll: true });
  }
  compact();
  if (expanded && $(".completed")) $(".completed").open = true;
  if (focus)
    document
      .querySelector('[data-id="' + CSS.escape(focus) + '"]')
      ?.focus({ preventScroll: true });
  filter();
  count();
}
function filter() {
  document
    .querySelectorAll("[data-search]")
    .forEach((x) =>
      x.classList.toggle(
        "hide",
        !x.dataset.search.toLowerCase().includes(term.toLowerCase()),
      ),
    );
}
function count() {
  if ($("#count"))
    $("#count").textContent =
      marks.size + " present · " + (d.students.length - marks.size) + " absent";
}
document.oninput = (e) => {
  const x = e.target;
  if (x.type === "search" && x.id !== "lookup") {
    term = x.value;
    filter();
  }
  if (x.matches("main input[type=checkbox]")) {
    x.checked ? marks.add(x.value) : marks.delete(x.value);
    count();
  }
};

async function act(a, id) {
  const u = d.students?.find((x) => x.id === id),
    t = d.tasks?.find((x) => x.id === id);
  switch (a) {
    case "manage":
      manage = !manage;
      break;
    case "begin":
      manage = false;
      await change("begin", {}, "");
      document.querySelector(".now")?.scrollIntoView();
      return;
    case "restore":
    case "current":
    case "finish":
      manage = false;
      await change(a, { index: Number(id) }, "");
      document.querySelector(".anchor")?.scrollIntoView();
      return;
    case "contrast": {
      if (localStorage.theme === "Contrast")
        localStorage.theme = localStorage.previousTheme || "System";
      else {
        localStorage.previousTheme = localStorage.theme || "System";
        localStorage.theme = "Contrast";
      }
      prefs();
      document
        .querySelector("[data-a=contrast]")
        .setAttribute(
          "aria-pressed",
          String(localStorage.theme === "Contrast"),
        );
      return;
    }
    case "show": {
      const el = document.querySelector("[name=password]");
      el.type = el.type === "password" ? "text" : "password";
      document.querySelector("[data-a=show]").textContent =
        el.type === "password" ? "Show password" : "Hide password";
      return;
    }
    case "close":
      modal.close();
      return;
    case "logout":
      await api("logout");
      return login();
    case "access":
      return show(
        "Accessibility",
        select(
          "theme",
          "Theme",
          [
            "System",
            "Light",
            "Dark",
            "Ocean",
            "Forest",
            "Violet",
            "Midnight",
            "Contrast",
          ],
          localStorage.theme || "System",
        ) +
          select(
            "size",
            "Text size",
            ["Standard", "Large", "Extra large"],
            localStorage.size || "Extra large",
          ) +
          btn("logout", "Log out"),
        "Save",
        (p) => {
          localStorage.theme = p.theme;
          localStorage.size = p.size;
          prefs();
          modal.close();
        },
      );
    case "switch":
      manage = false;
      view = view === "register" ? "schedule" : "register";
      term = "";
      scrollTo(0, 0);
      return refresh();
    case "refresh":
      return refresh();
    case "paste":
      return pasteSchedule({ d, show, modal, h, change });
    case "prepare":
      manage = false;
      await refresh();
      if (!d.tasks.length || !d.students.length)
        return note("Add students and tasks first");
      view = "edit";
      term = chosen = old = "";
      free = vac = false;
      tab = "people";
      scrollTo(0, 0);
      break;
    case "back":
      view = "schedule";
      return refresh();
    case "tabs":
      tab = tab === "people" ? "tasks" : "people";
      break;
    case "free":
      free = !free;
      tab = "people";
      break;
    case "vac":
      vac = !vac;
      tab = "tasks";
      break;
    case "all":
      free = false;
      term = "";
      break;
    case "allTasks":
      vac = false;
      break;
    case "give":
      if (next())
        return change("assign", { id: next().id, student: id, old }, "");
      return;
    case "undo":
      if (undo.length) return change("undo", undo.at(-1), "Undone");
      return note("Nothing to undo");
    case "cancel":
      chosen = old = "";
      break;
    case "pick":
      if (t.ids.length)
        return show(
          t.name,
          btn("addmore", "Add another student", id, "primary") +
            t.ids
              .map(
                (s, i) =>
                  `<p>${h(names(t)[i])}</p>${btn("replace", "Replace", id + "_" + s)} ${btn("drop", "Remove", id + "_" + s)}`,
              )
              .join(""),
        );
    case "addmore":
    case "replace":
      [chosen, old = ""] = id.split("_");
      term = "";
      free = false;
      tab = "people";
      modal.close();
      break;
    case "drop": {
      const [task, student] = id.split("_");
      return change("assign", { id: task, old: student }, "Removed from draft");
    }
    case "clear":
      return show(
        "Clear this draft?",
        "The published schedule stays visible.",
        "Clear draft",
        () => change("clear"),
      );
    case "review":
      return show(
        "Review schedule",
        `<p class="event">${h(d.draftEvent ?? d.event)}</p><p>${d.tasks.filter((x) => !x.ids.length).length} unassigned tasks will appear as unassigned. Anyone with student access can see assigned names.</p><ul>${rows(d.tasks)}</ul>`,
        "Publish",
        () => change("publish"),
      );
    case "new":
    case "edit":
      return show(
        u ? "Edit student" : "Add student",
        input(
          "name",
          "Student name",
          u?.name,
          "text",
          'required maxlength="100"',
        ) +
          input(
            "phone",
            "Phone (optional)",
            u?.phone,
            "tel",
            'maxlength="40"',
          ) +
          `<label>Address (optional)<textarea name="address" maxlength="400">${h(u?.address)}</textarea></label>`,
        "Save",
        (p) => change("student", { ...p, id }),
      );
    case "bulk":
    case "tasks":
      return show(
        a === "bulk" ? "Add students" : "Add tasks",
        `<label>One per line or separated by commas<textarea rows="6" name="names" required></textarea></label>`,
        "Add",
        (p) => change(a, p),
      );
    case "card":
      return show(
        u.name,
        (d.contacts || d.admin
          ? `<small>Phone</small><p>${h(u.phone || "Not provided")}</p><small>Address</small><p>${h(u.address || "Not provided")}</p>`
          : "") +
          (d.admin
            ? btn("edit", "Edit", id) + " " + btn("remove", "Remove", id)
            : ""),
      );
    case "task":
      return show(
        "Edit task",
        input(
          "name",
          "Description",
          t.name,
          "text",
          'required maxlength="200"',
        ) +
          btn("position", "Move", id) +
          " " +
          btn("delete", "Delete", id),
        "Save",
        (p) => change("task", { id, ...p }),
      );
    case "position":
      return show(
        "Move task",
        input(
          "to",
          "New position",
          d.tasks.indexOf(t) + 1,
          "number",
          'required min="1" max="' + d.tasks.length + '"',
        ),
        "Move",
        (p) => change("move", { id, ...p }),
      );
    case "remove":
    case "delete":
      return show(
        "Remove " + (u || t).name + "?",
        "This also removes related draft assignments. Republish to update the student view.",
        "Remove",
        () => change(a, { id }),
      );
    case "select":
    case "none":
      marks = new Set(a === "select" ? d.students.map((x) => x.id) : []);
      break;
    case "submit":
      return change("submit", { ids: [...marks] }, "Attendance saved");
    case "settings":
      return show(
        "Settings",
        "<fieldset><legend>Register</legend>" +
          input("title", "Application title", d.title, "text", "required") +
          input(
            "capacity",
            "Maximum students (100 to 200)",
            d.capacity,
            "number",
            'min="100" max="200" required',
          ) +
          input(
            "cutoff",
            "Clear the daily schedule at (IST)",
            d.cutoff,
            "time",
            "required",
          ) +
          input(
            "timeout",
            "Sign out after (minutes)",
            d.timeout,
            "number",
            'min="5" max="1440" required',
          ) +
          "</fieldset><fieldset><legend>Access & attendance</legend>" +
          tick(
            "guest",
            "Let anyone see published names without a password",
            d.guest,
          ) +
          tick("contacts", "Teachers can view contact details", d.contacts) +
          tick("attendance", "Track attendance", d.attendance) +
          input("at", "Count attendance at (IST)", d.at, "time", "required") +
          '</fieldset><div class="account">' +
          btn("password", "Change password") +
          btn("revoke", "Sign everyone out") +
          btn("reset", "Reset data") +
          "</div>",
        "Save",
        (p) =>
          change("settings", {
            ...p,
            timeout: +p.timeout,
            capacity: +p.capacity,
          }),
      );
    case "password":
      return show(
        "Change password",
        select("role", "Account", ["teacher", "admin"]) +
          input(
            "value",
            "New password",
            "",
            "password",
            'autocomplete="new-password" minlength="4" required',
          ) +
          "All staff will be signed out.",
        "Change",
        (p) => change("password", p),
      );
    case "revoke":
      return show("Sign out all staff?", "This includes you.", "Sign out", () =>
        change("revoke"),
      );
    case "reset":
      return show(
        "Reset data",
        select("mode", "What should be cleared?", [
          "schedule",
          "soft",
          "hard",
          "complete",
        ]) +
          "Schedule clears progress and assignments. Soft also clears attendance. Hard also deletes students. Complete also deletes tasks." +
          input("word", "Type RESET to confirm"),
        "Reset",
        (p) => change("reset", p),
      );
    case "snooze":
      return change("snooze");
  }
  render();
}
async function guard(fn) {
  if (busy)
    return note(
      "Please wait for the current change to finish, then tap again.",
    );
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  try {
    await fn();
  } catch (e) {
    const out = modal.open
      ? $("dialog small[role=alert]")
      : $("main small[role=alert]");
    if (out) out.textContent = e.message;
    else note(e.message);
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}
document.onclick = (e) => {
  const box = e.target.closest("[data-complete]");
  if (box) {
    e.preventDefault();
    const a = box.checked ? "finish" : "restore";
    guard(() => act(a, box.dataset.complete));
    return;
  }
  const b = e.target.closest("[data-a]");
  if (b) guard(() => act(b.dataset.a, b.dataset.id));
};
document.onsubmit = (e) => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(e.target));
  guard(async () => {
    if (modal.open) return handler(p);
    if (p.password === "") {
      if (!d.guest) throw Error("Enter a staff password");
      view = "guest";
      last = "";
      try {
        await guest();
      } catch (e) {
        await login();
        throw e;
      }
      timer = setInterval(() => {
        if (!busy && view === "guest")
          guard(async () => {
            try {
              await guest();
            } catch {
              await login();
            }
          });
      }, 10000);
    } else {
      await api("login", p);
      view = "schedule";
      await refresh();
      watch();
      if (d.admin && d.attendance && Date.now() > d.reminder)
        show(
          "Monthly reminder",
          "Review attendance totals before resetting them.",
          "Remind in 30 days",
          () => change("snooze"),
        );
    }
  });
};
function watch() {
  let tick = 0;
  clearInterval(timer);
  timer = setInterval(() => {
    if (!busy && view === "schedule" && !modal.open && ++tick % 2 === 0) {
      guard(() => refresh(true));
      return;
    }
    if (!busy && ["edit", "schedule", "register"].includes(view)) {
      if (Date.now() >= expires) {
        guard(login);
        return;
      }
      const cycle = (time) =>
        Math.floor(
          (Date.now() / 60000 +
            330 -
            Number(time.slice(0, 2)) * 60 -
            Number(time.slice(3))) /
            1440,
        );
      if (cycle(d.cutoff) > d.cycle || cycle(d.at) > d.ac) {
        modal.close();
        chosen = old = "";
        guard(() => refresh());
      }
    }
  }, 5000);
}
guard(async () => {
  try {
    view = "schedule";
    await refresh();
    watch();
  } catch {
    if (view !== "login") await login();
  }
});
