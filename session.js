// Positions reference the published snapshot, never an in-progress draft.
export function advance(d, action, index, check) {
  const tasks = d.published;
  check(tasks?.length, "Publish a schedule first.");
  if (action === "begin") {
    check(!d.progress, "Already started.", 409);
    d.progress = { current: 0, done: [] };
    d.publishedIds ??= tasks.map((row, i) =>
      d.tasks[i]?.name === row.name ? d.tasks[i].id : null,
    );
    return;
  }
  const p = d.progress;
  check(
    p && Number.isInteger(index) && index >= 0 && index < tasks.length,
    "Choose a published task.",
  );
  const done = new Set(p.done);
  if (action === "restore") {
    check(done.delete(index), "That task is not complete.", 409);
    p.current = index;
  } else {
    check(!done.has(index), "That task is already complete.", 409);
    if (action === "current") p.current = index;
    else {
      check(
        index === p.current,
        "Only the current task can be completed.",
        409,
      );
      done.add(index);
      p.current = tasks.findIndex((_, i) => !done.has(i));
    }
  }
  p.done = [...done];
}
export function reconcile(d) {
  const ids = d.tasks.map((t) => t.id);
  if (d.progress) {
    const old = d.publishedIds;
    const done = new Set(d.progress.done.map((i) => old[i]).filter(Boolean));
    let current = ids.indexOf(old[d.progress.current]);
    if (current < 0) current = ids.findIndex((id) => !done.has(id));
    d.progress = {
      current,
      done: ids.flatMap((id, i) => (done.has(id) ? [i] : [])),
    };
  }
  d.publishedIds = ids;
}
