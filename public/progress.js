export function progressPanel(d, staff, h) {
  const tasks = d.published,
    p = d.progress,
    chant = d.dasakams;
  if (!tasks?.length) return "";
  if (!p)
    return (
      '<section class="ready"><strong>' +
      (chant ? "Ready for Parayanam" : "Ready to begin") +
      "</strong>" +
      (staff
        ? '<button class="primary" data-a="begin">' +
          (chant ? "Begin Parayanam" : "Begin session") +
          "</button>"
        : "<span>Waiting for the teacher</span>") +
      "</section>"
    );
  const done = new Set(p.done),
    next = tasks.findIndex((_, i) => !done.has(i) && i !== p.current);
  const now = tasks[p.current];
  const people = (t) => h(t.names.join(" · ") || "Unassigned");
  const previous = p.done.at(-1);
  return `<div class="anchor"></div><section class="now ${now ? "" : "celebrate"}" aria-live="polite">
 ${
   now
     ? `<div class="current"><small>${chant ? "Currently chanting" : "Current task"}</small><h2>${h(now.name)}</h2><strong>${people(now)}</strong></div>
 ${next >= 0 ? `<div class="next">Up next · ${h(tasks[next].name)} · ${people(tasks[next])}</div>` : ""}`
     : `<h2>${chant ? "పారాయణం సంపూర్ణం · Parayanam completed" : "Session completed"}</h2>${chant ? "<div>శ్రీ కృష్ణార్పణమస్తు</div>" : ""}<div class="petals" aria-hidden="true">${"<i></i>".repeat(7)}</div>`
 }
 <div class="meter"><progress aria-label="Tasks completed" max="${tasks.length}" value="${done.size}"></progress> ${done.size} of ${tasks.length} completed</div>
 </section>${staff && previous !== undefined ? `<div class="undoLine"><button data-a="restore" data-id="${previous}">Undo completion · ${h(tasks[previous].name)}</button></div>` : ""}`;
}
export function controls(d, h) {
  const p = d.progress,
    done = new Set(p.done);
  function row(t, i) {
    const active = p.current === i,
      finished = done.has(i);
    return `<li class="sessionRow ${active ? "activeTask" : ""}">
 <label class="checkTask"><input type="checkbox" ${active || finished ? "" : "disabled"} ${finished ? "checked" : ""} data-complete="${i}" aria-label="${finished ? "Restore" : "Complete"} ${h(t.name)}"></label>
 <div><strong>${h(t.name)}</strong><div>${h(t.names.join(" · ") || "Unassigned")}</div></div>
 ${active ? "<span>Current</span>" : `<button data-a="${finished ? "restore" : "current"}" data-id="${i}">${finished ? "Restore" : "Make current"}</button>`}</li>`;
  }
  const pending = d.published
    .map((t, i) => (done.has(i) || i === p.current ? "" : row(t, i)))
    .join("");
  return `${p.current >= 0 ? `<ul class="sessionlist">${row(d.published[p.current], p.current)}${pending}</ul>` : ""}
 ${done.size ? `<details class="completed"><summary>Completed ${d.dasakams ? "Dasakams" : "tasks"} (${done.size})</summary><p>Restore an item to make it current again.</p><ul>${d.published.map((t, i) => (done.has(i) ? row(t, i) : "")).join("")}</ul></details>` : ""}`;
}
let observer;
export function compact() {
  observer?.disconnect();
  const anchor = document.querySelector(".anchor"),
    bar = document.querySelector(".now");
  if (anchor && bar) {
    observer = new IntersectionObserver(([e]) =>
      bar.classList.toggle("compact", e.boundingClientRect.top < 0),
    );
    observer.observe(anchor);
  }
}
