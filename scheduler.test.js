import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker, { hash, initial, rollover, day } from "./worker.js";
test("IST schedule and attendance have independent boundaries", () => {
  const t = Date.parse("2026-12-31T13:30:00Z"),
    d = initial(true);
  assert.equal(d.tasks.length, 100);
  assert.equal(initial().tasks.length, 0);
  rollover(d, t - 1);
  d.tasks[0].ids = ["a"];
  d.students = [{ id: "a", count: 0 }];
  d.pending = ["a"];
  d.published = [1];
  rollover(d, t);
  assert.equal(d.published, null);
  assert.deepEqual(d.tasks[0].ids, []);
  assert.equal(d.total, 0);
  rollover(d, t + 5 * 3600000);
  rollover(d, t + 5 * 3600000);
  assert.equal(d.total, 1);
  assert.equal(d.students[0].count, 1);
  assert.equal(d.pending, null);
  rollover(d, t + 86400000 * 5);
  assert.equal(d.total, 1);
});
test("roles, contacts, concurrency, assignments, capacity, publishing, resets and credentials", async () => {
  const db = new DatabaseSync(":memory:");
  const schema = readFileSync("schema.sql", "utf8");
  db.exec(schema);
  db.exec(schema);
  const pass = crypto.randomUUID(),
    other = crypto.randomUUID(),
    data = initial();
  rollover(data, Date.now());
  db.prepare("insert into settings(id,admin,teacher,data) values(1,?,?,?)").run(
    await hash(pass),
    await hash(other),
    JSON.stringify(data),
  );
  const DB = {
    prepare(sql) {
      const p = db.prepare(sql);
      return {
        bind(...args) {
          return {
            first: () => p.get(...args),
            run: () => ({ meta: p.run(...args) }),
          };
        },
      };
    },
    batch: (items) => items.map((i) => i.run()),
  };
  const url = "https://example.org",
    cookies = {};
  let rev = 0;
  async function call(role, action, body = {}, status = 200) {
    const r = await worker.fetch(
      new Request(url + "/api", {
        method: "POST",
        headers: {
          origin: url,
          "content-type": "application/json",
          cookie: cookies[role] || "",
        },
        body: JSON.stringify({ action, rev, ...body }),
      }),
      { DB },
    );
    const x = await r.json();
    assert.equal(r.status, status, action + " " + x.error);
    if (r.headers.has("set-cookie"))
      cookies[role] = r.headers.get("set-cookie").split(";")[0];
    if (x.rev !== undefined) rev = x.rev;
    return x;
  }
  const admin = (...args) => call("a", ...args),
    teacher = (...args) => call("t", ...args),
    pub = () => call("g", "public");
  await call("g", "read", {}, 401);
  await admin("login", { password: pass });
  await teacher("login", { password: other });
  await teacher("student", { admin: true, name: "X" }, 403);
  await admin("student", { name: "A", phone: "private", address: "secret" });
  await admin("bulk", { names: "B, C" });
  await admin("tasks", { names: "1,2,3" });
  let s = await teacher("read");
  assert.equal(s.students[0].phone, "private");
  const [a, b, c] = s.students.map((u) => u.id),
    id = s.tasks[0].id;
  await teacher("assign", { id, student: a });
  await teacher("assign", { id, student: b, rev: s.rev }, 409);
  await teacher("assign", { id, student: b });
  await teacher("assign", { id, student: b }, 400);
  await teacher("assign", { id: s.tasks[1].id, student: a });
  assert.equal((await pub()).published, null);
  await teacher("publish");
  const visible = await pub();
  assert.deepEqual(
    visible.published.map((t) => t.names),
    [["A", "B"], ["A"], []],
  );
  assert.doesNotMatch(
    JSON.stringify(visible),
    /private|secret|phone|address|students/,
  );
  await teacher("assign", { id, old: b, student: c });
  await teacher("assign", { id, old: a });
  assert.deepEqual(await pub(), visible);
  await teacher("publish");
  assert.deepEqual((await pub()).published[0].names, ["C"]);
  const beforeImport = await pub();
  const upload = {
    event: "Tomorrow",
    items: [
      { n: 1, ids: [a, b] },
      { n: 2, ids: [a], line: "Extra reading" },
    ],
  };
  await call("g", "import", upload, 401);
  await teacher(
    "import",
    {
      items: [
        { n: 1, ids: [a] },
        { n: 1, ids: [b] },
      ],
    },
    400,
  );
  await teacher("import", { items: [{ n: 1, ids: ["missing"] }] }, 400);
  await teacher("import", upload);
  assert.deepEqual(await pub(), beforeImport);
  await teacher("publish");
  assert.equal((await pub()).event, "Tomorrow");
  assert.deepEqual(
    (await pub()).published.map((t) => t.names),
    [["A", "B"], ["A", "Extra reading"], []],
  );
  await call("g", "begin", {}, 401);
  await teacher("begin");
  const running = await pub();
  assert.equal(running.progress.current, 0);
  await teacher("finish", { index: 1 }, 409);
  const previous = rev;
  await teacher("finish", { index: 0 });
  await admin("finish", { index: 0, rev: previous }, 409);
  await admin("current", { index: 2 });
  await admin("finish", { index: 2 });
  assert.equal((await pub()).progress.current, 1);
  await teacher("finish", { index: 1 });
  assert.equal((await pub()).progress.current, -1);
  await teacher("restore", { index: 0 });
  assert.deepEqual((await pub()).progress, { current: 0, done: [2, 1] });
  await admin("move", { id, to: 3 });
  await teacher("publish");
  assert.equal((await pub()).progress.current, 2);
  await teacher("restore", { index: 0 });
  assert.equal((await pub()).progress.current, 0);
  const opts = {
    capacity: 200,
    title: "Example",
    at: "00:00",
    cutoff: "19:00",
    attendance: true,
    guest: true,
    contacts: false,
    timeout: 120,
  };
  await admin("settings", opts);
  assert.equal((await teacher("read")).students[0].phone, undefined);
  await admin("bulk", {
    names: Array.from({ length: 197 }, (_, i) => "Name " + i).join(","),
  });
  await admin("student", { name: "Overflow" }, 400);
  await admin("tasks", { names: Array(97).fill("Lesson").join(",") });
  await admin("tasks", { names: "Another lesson" });
  assert.equal((await teacher("read")).tasks.length, 101);
  await teacher("submit", { ids: [a] });
  await teacher("submit", { ids: [b] });
  assert.deepEqual((await admin("read")).pending, [b]);
  for (const mode of ["schedule", "soft", "hard", "complete"]) {
    await admin("reset", { mode, word: "RESET" });
    s = await teacher("read");
    assert.equal(s.published, null);
    assert.equal(s.progress, undefined);
    assert.equal(s.tasks.length, mode === "complete" ? 0 : 101);
    assert.equal(
      s.students.length,
      ["hard", "complete"].includes(mode) ? 0 : 200,
    );
    assert.equal(!!s.pending, mode === "schedule");
  }
  await admin("password", { role: "admin", value: "abc" }, 400);
  await admin("password", { role: "teacher", value: crypto.randomUUID() });
  await teacher("read", {}, 401);
  await worker.scheduled({}, { DB });
  for (let i = 0; i < 13; i++)
    await call("g", "login", { password: "wrong" }, i < 12 ? 401 : 429);
});

import { readMessage } from "./public/message.js";
test("WhatsApp dates, numbering, repeated names, extras and ambiguous entries", () => {
  const people = [
    { id: "1", name: "Sample A" },
    { id: "2", name: "నమూనా పేరు" },
    { id: "3", name: "XYZ" },
    { id: "4", name: "X Y Z" },
  ];
  const x = readMessage(
    "31 -12-26 Morning\n1. Sample A\n2 నమూనాపేరు\n2 Sample A\nExtra reading\n3 XYZ\n101) SampleA, Sample A\n102. Test",
    people,
    101,
  );
  assert.equal(x.header, "31 -12-26 Morning");
  assert.deepEqual(x.errors, [102]);
  assert.deepEqual(
    x.rows.map((r) => r.entries.map((e) => e.id)),
    [["1"], ["2", "1", ""], [""], ["1"]],
  );
  assert(x.rows[1].entries[2].extra);
  assert(x.rows[2].entries[0].ambiguous);
  assert.equal(initial(true).personal, true);
  assert.equal(initial().personal, false);
});

import { studentRows } from "./public/student.js";
test("student grouping preserves task order, script, spacing and shared tasks", () => {
  const rows = [
    { name: "Lesson 2", names: ["A. Rao", "లక్ష్మి దేవి", "श्रीकृष्णः"] },
    { name: "Lesson 1", names: ["A. Rao", "Extra reading"], reading: 1 },
    { name: "Vacant", names: [] },
  ];
  assert.deepEqual(studentRows(rows, "a rao"), [
    ["A. Rao", ["Lesson 2", "Lesson 1"]],
  ]);
  assert.equal(studentRows(rows, "లక్ష్మిదేవి").length, 1);
  assert.equal(studentRows(rows, "कृष्ण").length, 1);
  assert.equal(studentRows(rows, "missing").length, 0);
  assert.equal(studentRows(rows).length, 3);
  assert.equal(studentRows(Array(500).fill(rows[0]))[0][1].length, 500);
});
