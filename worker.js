import { advance, reconcile } from "./session.js";
const minute = 60000,
  dayMs = 86400000;
const enc = new TextEncoder();
const id = () => crypto.randomUUID();
const check = (ok, msg = "Invalid request", status = 400) => {
  if (!ok) throw Response.json({ error: msg }, { status });
};
const clean = (x, n = 100) => {
  check(
    typeof x === "string" && x.trim() && x.length <= n,
    "Enter a valid name",
  );
  return x.trim();
};
const time = (x) => {
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(x), "Check the time");
  return x;
};
export function day(now, cutoff) {
  const [h, m] = cutoff.split(":").map(Number);
  return Math.floor((now + (330 - h * 60 - m) * minute) / dayMs);
}
export async function hash(password, salt = id()) {
  check(typeof password === "string" && password.length <= 256);
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(salt),
      iterations: 100000,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return salt + ":" + btoa(String.fromCharCode(...new Uint8Array(bits)));
}
function query(db) {
  return (sql, ...args) => db.prepare(sql).bind(...args);
}
// One atomic update consumes the pending marker and clears every checkbox.

export function initial(personal = false) {
  return {
    title: personal
      ? "Sriman Narayaniyam"
      : "Student Register and Task Scheduler",
    capacity: 100,
    personal,
    cutoff: "19:00",
    at: "00:00",
    attendance: false,
    contacts: true,
    guest: true,
    students: [],
    tasks: personal
      ? Array.from({ length: 100 }, (_, i) => ({
          id: id(),
          name: "Dasakam " + (i + 1),
          ids: [],
        }))
      : [],
    published: null,
    pending: null,
    total: 0,
    cycle: 0,
    ac: 0,
    reminder: Date.now() + 30 * dayMs,
  };
}
export function rollover(d, now) {
  const c = day(now, d.cutoff),
    ac = day(now, d.at);
  if (c > d.cycle) {
    d.tasks.forEach((t) => {
      t.ids = [];
      delete t.secondLine;
    });
    d.published = null;
    delete d.readings;
    delete d.progress;
    delete d.publishedIds;
    delete d.event;
    delete d.draftEvent;
    d.cycle = c;
  }
  if (ac > d.ac) {
    if (d.pending) {
      d.total++;
      for (const u of d.students) if (d.pending.includes(u.id)) u.count++;
    }
    d.pending = null;
    d.ac = ac;
  }
}
const stale = () =>
  check(false, "Another change was saved. Reload and try again.", 409);
async function current(db, now) {
  const q = query(db);
  for (let i = 0; i < 4; i++) {
    const s = await q("SELECT * FROM settings").first();
    check(s, "Owner setup required", 503);
    const d = JSON.parse(s.data);
    if (day(now, d.cutoff) <= d.cycle && day(now, d.at) <= d.ac)
      return { s, d };
    rollover(d, now);
    await q(
      "UPDATE settings SET data=?,rev=rev+1 WHERE rev=?",
      JSON.stringify(d),
      s.rev,
    ).run();
  }
  stale();
}
const snapshot = (d) => {
  const names = new Map(d.students.map((u) => [u.id, u.name]));
  return d.tasks.map((t) => ({
    name: t.name,
    names: t.ids.map((x) => (x === "reading" ? t.secondLine : names.get(x))),
  }));
};
async function api(req, env) {
  const db = env.DB,
    q = query(db),
    now = Date.now();
  check(
    req.method === "POST" &&
      req.headers.get("Origin") === new URL(req.url).origin &&
      req.headers.get("content-type") === "application/json",
    "Invalid origin",
    403,
  );
  check(
    Number(req.headers.get("content-length")) <= 150000,
    "Request too large",
    413,
  );
  const b = await req.json(),
    a = b.action;
  const { s, d } = await current(db, now);
  if (a === "brand") return Response.json({ title: d.title, guest: d.guest });
  if (a === "public") {
    check(d.guest, "Student access disabled", 403);
    return Response.json({
      title: d.title,
      progress: d.progress,
      dasakams: d.personal === true || env.TASK_LABEL === "Dasakams",
      published:
        d.published?.map((row, i) => {
          // Legacy snapshots predate the optional reading position.
          const reading = d.readings
            ? d.readings[i]
            : row.names.indexOf(d.tasks[i]?.secondLine);
          return reading >= 0 && reading < row.names.length
            ? { ...row, reading }
            : row;
        }) ?? null,
      ...(d.published && d.event ? { event: d.event } : {}),
      cycle: d.cycle,
      cutoff: d.cutoff,
    });
  }
  const cookie =
    (req.headers.get("Cookie") || "").match(
      /(?:^|; )__Host-register=([a-f0-9-]+)/,
    )?.[1] || "";
  const reply = (token = "", age = 0) =>
    Response.json(
      { ok: true },
      {
        headers: {
          "Set-Cookie":
            "__Host-register=" +
            token +
            "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" +
            age,
        },
      },
    );
  if (a === "logout") {
    await q("DELETE FROM sessions WHERE token=?", cookie).run();
    return reply();
  }
  if (a === "login") {
    check(
      typeof b.password === "string" && b.password.length >= 4,
      "Use at least four characters",
    );
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const attempt = await q(
      `INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET
 n=CASE WHEN expires<=? THEN 1 ELSE n+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n`,
      ip,
      now + 5 * minute,
      now,
      now,
    ).first();
    check(
      attempt.n <= 12,
      "Too many attempts. Try again in five minutes.",
      429,
    );
    const [admin, teacher] = await Promise.all(
      [s.admin, s.teacher].map((x) => hash(b.password, x.split(":")[0])),
    );
    const role =
      admin === s.admin ? "admin" : teacher === s.teacher ? "teacher" : null;
    check(role, "Incorrect password", 401);
    const token = id();
    await db.batch([
      q("DELETE FROM attempts WHERE ip=?", ip),
      q(
        "INSERT INTO sessions VALUES(?,?,?,?)",
        token,
        role,
        now + s.timeout * minute,
        s.epoch,
      ),
    ]);
    return reply(token, s.timeout * 60);
  }
  const session = await q(
    "SELECT role,expires FROM sessions WHERE token=? AND expires>? AND epoch=?",
    cookie,
    now,
    s.epoch,
  ).first();
  check(session, "Please sign in again.", 401);
  const admin = session.role === "admin";

  if (a === "read") {
    if (b.known === s.rev) return Response.json({ unchanged: true });
    if (!admin)
      for (const u of d.students) {
        if (!d.contacts) {
          delete u.phone;
          delete u.address;
        }
      }
    return Response.json({
      ...d,
      dasakams: d.personal === true || env.TASK_LABEL === "Dasakams",
      admin,
      expires: session.expires,
      rev: s.rev,
      timeout: s.timeout,
    });
  }
  if (b.rev !== s.rev) stale();
  if (
    ![
      "begin",
      "finish",
      "restore",
      "current",
      "import",
      "assign",
      "undo",
      "clear",
      "publish",
      "submit",
    ].includes(a)
  )
    check(admin, "Administrator only", 403);
  const task = d.tasks.find((t) => t.id === b.id),
    student = d.students.find((u) => u.id === b.id);
  const optional = (v, n) => (v ? clean(v, n) : "");
  switch (a) {
    case "begin":
    case "finish":
    case "current":
    case "restore":
      advance(d, a, b.index, check);
      break;
    case "student": {
      const data = {
        name: clean(b.name),
        phone: optional(b.phone, 40),
        address: optional(b.address, 400),
      };
      if (b.id) {
        check(student);
        Object.assign(student, data);
      } else {
        check(d.students.length < d.capacity, "Register full");
        d.students.push({ ...data, id: id(), count: 0 });
      }
      break;
    }
    case "bulk":
    case "tasks": {
      const names = clean(b.names, 30000)
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean);
      const people = a === "bulk",
        list = people ? d.students : d.tasks;
      check(
        names.length &&
          list.length + names.length <=
            (people ? d.capacity : Number(env.TASK_LIMIT || Infinity)),
        "Check the number of entries",
      );
      for (const n of names)
        list.push({
          id: id(),
          name: clean(n, people ? 100 : 200),
          ...(people ? { count: 0 } : { ids: [] }),
        });
      break;
    }
    case "remove":
      check(student);
      d.students = d.students.filter((u) => u !== student);
      for (const t of d.tasks) t.ids = t.ids.filter((x) => x !== b.id);
      if (d.pending) d.pending = d.pending.filter((x) => x !== b.id);
      break;
    case "task":
      check(task);
      task.name = clean(b.name, 200);
      break;
    case "move": {
      check(task);
      const i = d.tasks.indexOf(task),
        j = Number(b.to) - 1;
      check(Number.isInteger(j) && d.tasks[j]);
      d.tasks.splice(i, 1);
      d.tasks.splice(j, 0, task);
      break;
    }
    case "delete":
      check(task);
      d.tasks = d.tasks.filter((t) => t !== task);
      break;
    case "import": {
      check(
        Array.isArray(b.items) &&
          b.items.length > 0 &&
          b.items.length <= d.tasks.length,
        "Check the selected tasks",
      );
      const roster = new Set(d.students.map((u) => u.id)),
        seen = new Set();
      d.draftEvent = optional(b.event, 1000);
      d.tasks.forEach((t) => {
        t.ids = [];
        delete t.secondLine;
      });
      for (const row of b.items) {
        check(
          Number.isInteger(row.n) &&
            row.n >= 1 &&
            row.n <= d.tasks.length &&
            !seen.has(row.n),
          "Check task numbers",
        );
        seen.add(row.n);
        check(
          Array.isArray(row.ids) &&
            row.ids.length > 0 &&
            row.ids.every((id) => roster.has(id)) &&
            new Set(row.ids).size === row.ids.length,
          "Check student matches",
        );
        const t = d.tasks[row.n - 1];
        t.ids = row.ids;
        if (row.line) {
          t.secondLine = clean(row.line, 1000);
          t.ids.push("reading");
        }
      }
      break;
    }
    case "assign": {
      check(task);
      if (b.old) {
        check(task.ids.includes(b.old));
        const index = task.ids.indexOf(b.old);
        task.ids.splice(index, 1);
        if (b.student) task.ids.splice(index, 0, b.student);
      } else task.ids.push(b.student);
      check(!b.student || d.students.some((u) => u.id === b.student));
      check(
        task.ids.every((x) => x) && new Set(task.ids).size === task.ids.length,
        "Already assigned to this task",
      );
      break;
    }
    case "undo":
      check(
        task &&
          Array.isArray(b.ids) &&
          new Set(b.ids).size === b.ids.length &&
          b.ids.every(
            (x) =>
              (x === "reading" && task.secondLine) ||
              d.students.some((u) => u.id === x),
          ),
      );
      task.ids = b.ids;
      break;
    case "clear":
      d.draftEvent = "";
      d.tasks.forEach((t) => {
        t.ids = [];
        delete t.secondLine;
      });
      break;
    case "publish":
      check(d.tasks.length, "Add tasks first");
      reconcile(d);
      d.published = snapshot(d);
      d.readings = d.tasks.map((t) => t.ids.indexOf("reading"));
      d.event = d.draftEvent ?? d.event ?? "";
      delete d.draftEvent;
      break;
    case "submit":
      check(
        d.attendance &&
          Array.isArray(b.ids) &&
          b.ids.every((x) => d.students.some((u) => u.id === x)),
      );
      d.pending = [...new Set(b.ids)];
      break;
    case "settings":
      check(
        Number.isInteger(b.capacity) &&
          b.capacity >= Math.max(100, d.students.length) &&
          b.capacity <= 200,
        "Choose a capacity from 100 to 200 that fits the register",
      );
      check(Number.isInteger(b.timeout) && b.timeout >= 5 && b.timeout <= 1440);
      check(
        !d.pending || (b.at === d.at && b.attendance),
        "Wait until pending attendance is counted",
      );
      Object.assign(d, {
        title: clean(b.title),
        capacity: b.capacity,
        cutoff: time(b.cutoff),
        at: time(b.at),
        attendance: !!b.attendance,
        contacts: !!b.contacts,
        guest: !!b.guest,
      });
      s.timeout = b.timeout;
      d.cycle = day(now, d.cutoff);
      d.ac = day(now, d.at);
      break;
    case "password": {
      check(
        ["admin", "teacher"].includes(b.role) &&
          typeof b.value === "string" &&
          b.value.trim().length >= 4,
        "Use at least four characters",
      );
      const other = s[b.role === "admin" ? "teacher" : "admin"];
      check(
        (await hash(b.value, other.split(":")[0])) !== other,
        "Use different passwords",
      );
      s[b.role] = await hash(b.value);
      s.epoch++;
      break;
    }
    case "revoke":
      s.epoch++;
      break;
    case "snooze":
      d.reminder = now + 30 * dayMs;
      break;
    case "reset":
      check(
        b.word === "RESET" &&
          ["schedule", "soft", "hard", "complete"].includes(b.mode),
        "Type RESET",
      );
      d.published = null;
      delete d.readings;
      delete d.progress;
      delete d.publishedIds;
      delete d.event;
      delete d.draftEvent;
      d.tasks.forEach((t) => {
        t.ids = [];
        delete t.secondLine;
      });
      if (b.mode !== "schedule") {
        d.total = 0;
        d.pending = null;
        d.students.forEach((u) => (u.count = 0));
        d.reminder = now + 30 * dayMs;
      }
      if (["hard", "complete"].includes(b.mode)) d.students = [];
      if (b.mode === "complete") d.tasks = [];
      break;
    default:
      check(false);
  }
  const data = JSON.stringify(d);
  check(
    enc.encode(data).length < 1800000,
    "Schedule too large. Reduce group sizes.",
  );
  const result = await q(
    "UPDATE settings SET data=?,admin=?,teacher=?,epoch=?,timeout=?,rev=rev+1 WHERE rev=?",
    data,
    s.admin,
    s.teacher,
    s.epoch,
    s.timeout,
    s.rev,
  ).run();
  if (!result.meta.changes) stale();
  return Response.json({ rev: s.rev + 1 });
}
export default {
  async fetch(req, env) {
    let response;
    try {
      check(new URL(req.url).pathname === "/api", "Not found", 404);
      response = await api(req, env);
    } catch (e) {
      response =
        e instanceof Response
          ? e
          : Response.json(
              { error: "Save could not be confirmed. Reload to check." },
              { status: 503 },
            );
    }
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  },
  async scheduled(event, env) {
    const now = Date.now(),
      q = query(env.DB);
    await current(env.DB, now);
    if (new Date(now).getUTCMinutes() === 0)
      await env.DB.batch([
        q("DELETE FROM sessions WHERE expires<=?", now),
        q("DELETE FROM attempts WHERE expires<=?", now),
      ]);
  },
};
