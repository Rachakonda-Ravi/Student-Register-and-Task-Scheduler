// Only published rows are used to build the student directory.
export const searchKey = (text) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s.\u200b-\u200f\ufeff]/gu, "");
export function studentRows(tasks, query = "", indexed = false) {
  const groups = new Map(),
    q = searchKey(query);
  for (const [index, task] of tasks.entries()) {
    const unique = new Set(task.names.filter((_, i) => i !== task.reading));
    for (const name of unique) {
      if (!searchKey(name).includes(q)) continue;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(indexed ? index : task.name);
    }
  }
  const order = new Intl.Collator(["te", "sa", "en"], { numeric: true });
  return [...groups].sort(([a], [b]) => order.compare(a, b));
}
export function studentPanel(dasakams) {
  const label = dasakams ? "Dasakams" : "Tasks";
  return `<section class="directory" aria-label="Published schedule">
 <div class="browse">
 <div class="modes" role="group" aria-label="Group assignments by">
 <button type="button" data-group="tasks">${label}</button><button type="button" data-group="students">Students</button></div>
 <div class="find"><input id="lookup" type="search" aria-label="Search by student name" enterkeyhint="search" autocomplete="off" placeholder="Search by student name"><button type="button" aria-label="Clear search" id="erase" hidden>×</button></div>
 </div>
 <div id="matches" role="status"></div>
 <table class="schedule" aria-label="Published assignments"><thead></thead><tbody></tbody></table></section>`;
}
export function bindDirectory(root, tasks, h, state, progress) {
  const input = root.querySelector("#lookup"),
    erase = root.querySelector("#erase"),
    table = root.querySelector("table");
  input.value = state.query;
  const buttons = [...root.querySelectorAll("[data-group]")];
  const taskLabel = buttons[0].textContent;
  const done = new Set(progress?.done);
  const label = (i) =>
    done.has(i) ? "✓ Completed" : progress?.current === i ? "Current" : "";
  const status = (i) =>
    label(i) ? '<small class="statusText">' + label(i) + "</small>" : "";
  const completed = document.createElement("details");
  completed.className = "completed";
  table.after(completed);
  function draw() {
    const students = state.group === "students",
      q = searchKey(state.query);
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(b.dataset.group === state.group));
    erase.hidden = !state.query;
    const rows = students
      ? studentRows(tasks, state.query, true)
      : tasks.flatMap((t, i) =>
          !q ||
          t.names.some(
            (name, j) => j !== t.reading && searchKey(name).includes(q),
          )
            ? [[t.name, t.names, i]]
            : [],
        );
    const labels = students ? ["Student", taskLabel] : [taskLabel, "Students"];
    const head =
      "<tr>" +
      labels.map((label) => '<th scope="col">' + label + "</th>").join("") +
      "</tr>";
    const render = ([title, items, i]) =>
      `<tr class="${!students && progress?.current === i ? "activeTask" : ""}"><th scope="row">${h(title)}${students ? "" : status(i)}</th><td>${items.length ? items.map((item) => (students ? `<span>${h(tasks[item].name)}${status(item)}</span>` : `<span>${h(item)}</span>`)).join("") : "<em>Unassigned</em>"}</td></tr>`;
    const pending = students ? rows : rows.filter((r) => !done.has(r[2]));
    table.hidden = !pending.length;
    table.tHead.innerHTML = head;
    table.tBodies[0].innerHTML = pending.map(render).join("");
    const finished = students ? [] : rows.filter((r) => done.has(r[2]));
    completed.hidden = !finished.length;
    completed.innerHTML = finished.length
      ? `<summary>Completed ${taskLabel} (${finished.length})</summary><table><thead>${head}</thead><tbody>${finished.map(render).join("")}</tbody></table>`
      : "";
    if (q) completed.open = true;
    root.querySelector("#matches").textContent = rows.length
      ? q
        ? rows.length +
          " " +
          (students ? "student" : taskLabel.slice(0, -1)) +
          (rows.length === 1 ? "" : "s") +
          " found"
        : ""
      : q
        ? "No matching names. Try a shorter spelling."
        : "No students assigned yet.";
  }
  input.oninput = () => {
    state.query = input.value;
    draw();
  };
  erase.onclick = () => {
    input.value = state.query = "";
    draw();
    input.focus();
  };
  for (const b of buttons)
    b.onclick = () => {
      state.group = b.dataset.group;
      draw();
    };
  draw();
}
