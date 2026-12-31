import { initial, hash, rollover } from "./worker.js";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
if (existsSync("initial.secret.txt") || existsSync("initial.local.sql"))
  throw Error("Setup files already exist");
const d = initial(process.argv.includes("--narayaniyam"));
rollover(d, Date.now());
const passwords = {
  admin: randomBytes(12).toString("hex"),
  teacher: randomBytes(12).toString("hex"),
};
writeFileSync("initial.secret.txt", JSON.stringify(passwords, null, 2), {
  flag: "wx",
  mode: 0o600,
});
writeFileSync(
  "initial.local.sql",
  readFileSync("schema.sql", "utf8") +
    "\nINSERT INTO settings(id,admin,teacher,data) VALUES(1,'" +
    (await hash(passwords.admin)) +
    "','" +
    (await hash(passwords.teacher)) +
    "','" +
    JSON.stringify(d).replaceAll("'", "''") +
    "');",
  { flag: "wx" },
);
