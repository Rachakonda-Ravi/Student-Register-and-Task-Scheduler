import { readMessage } from "./message.js";
export function pasteSchedule({ d, show, modal, h, change }) {
  const byId = new Map(d.students.map((s) => [s.id, s.name]));
  function paste(text = "") {
    show(
      "Paste WhatsApp message",
      `<label>Numbered schedule<textarea required rows="8" name="message" maxlength="150000" placeholder="1. Ananya&#10;2. Lakshmi, Divya&#10;3. Ananya">${h(text)}</textarea></label><small>Use one task per line. Repeat a number or use commas to share a task. Matching ignores spaces and periods. The pasted message stays on this device.</small>`,
      "Check names",
      ({ message }) => {
        const data = readMessage(message, d.students, d.tasks.length);
        if (data.errors.length)
          throw Error(
            "Outside the task list: " +
              data.errors.slice(0, 10).join(", ") +
              ". Correct the numbers first.",
          );
        if (!data.rows.length)
          throw Error(
            "No numbered tasks found. Start each line with a task number.",
          );
        review(message, data);
      },
    );
    modal.dataset.panel = "paste";
  }
  function review(message, { rows, header }) {
    const parts = [];
    const list = rows
      .map(
        ({ n, entries }) =>
          `<li><strong>${n} · ${h(d.tasks[n - 1].name)}</strong>${
            entries
              .map((entry) => {
                const i = parts.push(entry) - 1;
                return `<div class="match" data-part="${i}"><span>${h(entry.value)}</span>${entry.id ? `<button type="button" data-match="${i}" title="Change match">✓ ${h(byId.get(entry.id))}</button>` : "<span></span>"}</div>`;
              })
              .join("") || "<small>Vacant</small>"
          }</li>`,
      )
      .join("");
    show(
      "Check assignments",
      `<button type="button" id="repaste">‹ Edit message</button>
 <p>Saving replaces the whole draft. Missing numbers become vacant. Students see changes only after you publish.</p>
 <label>Schedule heading (optional)<textarea name="event" maxlength="1000" rows="2">${h(header)}</textarea></label>
 <p>Remove private details from the heading and extra lines before sharing.</p>
 <div class="matchSummary" role="status"></div><ul class="matches">${list}</ul>`,
      "Save draft",
      async ({ event }) => {
        const items = [];
        for (const { n, entries } of rows) {
          const ids = [],
            lines = [];
          for (const entry of entries) {
            if (!entry.id) {
              modal
                .querySelector(
                  '[data-part="' + parts.indexOf(entry) + '"] select',
                )
                .focus();
              throw Error("Choose a student or skip this line.");
            }
            if (entry.id === "skip") continue;
            if (entry.id === "line") lines.push(entry.value);
            else if (!ids.includes(entry.id)) ids.push(entry.id);
          }
          if (lines.length && !ids.length)
            throw Error("Task " + n + " needs a student before an extra line.");
          if (ids.length) items.push({ n, ids, line: lines.join("\n") });
        }
        if (!items.length)
          throw Error("Select at least one registered student.");
        await change(
          "import",
          { items, event: event.trim() },
          "Draft saved. Review before publishing.",
        );
      },
    );
    modal.dataset.panel = "matches";
    const summary = modal.querySelector(".matchSummary");
    function update() {
      const unresolved = parts.filter((x) => !x.id).length;
      const filled = rows.filter((r) =>
        r.entries.some((x) => byId.has(x.id)),
      ).length;
      summary.textContent =
        filled +
        " assigned · " +
        (d.tasks.length - filled) +
        " vacant · " +
        unresolved +
        " to check";
    }
    function picker(i, focus) {
      const entry = parts[i],
        el = modal.querySelector('[data-part="' + i + '"]');
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Match " + entry.value);
      select.add(
        new Option(
          entry.ambiguous ? "Several matches – choose" : "Choose a student",
          "",
        ),
      );
      select.add(new Option("Skip this line", "skip"));
      if (entry.extra) select.add(new Option("Keep as extra line", "line"));
      d.students.forEach((s, index) =>
        select.add(new Option(s.name + " · " + (index + 1), s.id)),
      );
      select.value = entry.id;
      function mark() {
        el.classList.toggle("unresolved", !entry.id);
        update();
      }
      select.onchange = () => {
        entry.id = select.value;
        mark();
      };
      el.lastElementChild.replaceWith(select);
      el.classList.toggle("unresolved", !entry.id);
      if (focus) select.focus();
    }
    modal.querySelector("#repaste").onclick = () => paste(message);
    modal
      .querySelectorAll("[data-match]")
      .forEach(
        (b) => (b.onclick = () => picker(Number(b.dataset.match), true)),
      );
    parts.forEach((x, i) => {
      if (!x.id) picker(i, false);
    });
    update();
  }
  paste();
}
