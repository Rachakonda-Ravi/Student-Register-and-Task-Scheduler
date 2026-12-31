// Only published rows are used to build the student directory.
export const searchKey = (text) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s.\u200b-\u200f\ufeff]/gu, "");
export function studentRows(tasks, query = "") {
  const groups = new Map(),
    q = searchKey(query);
  for (const task of tasks) {
    const unique = new Set(task.names.filter((_, i) => i !== task.reading));
    for (const name of unique) {
      if (!searchKey(name).includes(q)) continue;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(task.name);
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
export function bindDirectory(root, tasks, h, state) {
  const input = root.querySelector("#lookup"),
    erase = root.querySelector("#erase"),
    table = root.querySelector("table");
  input.value = state.query;
  const buttons = [...root.querySelectorAll("[data-group]")];
  const taskLabel = buttons[0].textContent;
  function draw() {
    const students = state.group === "students",
      q = searchKey(state.query);
    for (const b of buttons)
      b.setAttribute("aria-pressed", String(b.dataset.group === state.group));
    erase.hidden = !state.query;
    const rows = students
      ? studentRows(tasks, state.query)
      : tasks
          .filter(
            (t) =>
              !q ||
              t.names.some(
                (name, i) => i !== t.reading && searchKey(name).includes(q),
              ),
          )
          .map((t) => [t.name, t.names]);
    const labels = students ? ["Student", taskLabel] : [taskLabel, "Students"];
    table.hidden = !rows.length;
    table.tHead.innerHTML =
      "<tr>" +
      labels.map((label) => '<th scope="col">' + label + "</th>").join("") +
      "</tr>";
    table.tBodies[0].innerHTML = rows
      .map(
        ([title, items]) =>
          `<tr><th scope="row">${h(title)}</th><td>${items.length ? items.map((item) => `<span>${h(item)}</span>`).join("") : "<em>Unassigned</em>"}</td></tr>`,
      )
      .join("");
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
