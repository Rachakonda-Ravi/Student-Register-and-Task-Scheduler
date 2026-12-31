# Student Register and Task Scheduler

A shared register and a daily task schedule for recurring activities. Teachers prepare a draft and publish it when ready. Visitors can leave the password blank to read the published assignments. The starter has an empty register, an empty task list and attendance turned off.

[Sign in](docs/desktop.png) · [Phone](docs/phone.png) · [Prepare a schedule](docs/draft.png) · [MIT licence](LICENSE)

## Install a separate copy

Use Node.js 24 and Wrangler 4. Run commands in this folder. No frontend build is required. Use a new D1 database and a unique Worker name for each installation.

1. Run `node --test`. Run `npx wrangler@4 login` and `npx wrangler@4 whoami` before deploying.
2. Create a database with `npx wrangler@4 d1 create scheduler`. Substitute your new database name throughout. Copy wrangler.example.json to wrangler.jsonc. Set the unique Worker name, database name and database ID. Keep the binding DB.
3. Run `node setup.mjs` once. For a devotional schedule with 100 Dasakams instead, use `node setup.mjs --narayaniyam` in a fresh installation. Move the two generated passwords from initial.secret.txt into a password manager. Never publish that file, initial.local.sql, wrangler.jsonc or database exports.
4. For a local trial, run `npx wrangler@4 d1 execute scheduler --local --file initial.local.sql` then `npx wrangler@4 dev --local`. Use localhost and fictional records. Stop and restart the server to check persistence.
5. For production use fresh credentials in a separate checkout. Initialise the new empty remote database with `npx wrangler@4 d1 execute scheduler --remote --file initial.local.sql`. Run `npx wrangler@4 deploy`. Remove setup secrets after securing the passwords. Never run setup against an existing installation.
6. Sign in as administrator. Configure the title and access before entering personal information. Open Register to add students, then Schedule to add tasks. Bulk entry accepts one name per line or comma-separated names. For individual names with commas use the single student form.

## Find your assignments

Leave the password empty and log in. The **Tasks** view lists each task and everyone assigned to it. Switch to **Students** for names in alphabetical order and all their assignments in schedule order. The devotional preset labels tasks **Dasakams**. Existing deployments can set the Worker variable `TASK_LABEL` to `Dasakams`.

Search by full or partial name in either view. Search ignores spaces, periods and case and preserves the query when switching views. It does not transliterate across scripts. Search runs locally on the published list. Unassigned register entries and private contact information are excluded. Use distinct display names for people who would otherwise share a name.

## Paste a WhatsApp schedule

Open **Prepare Schedule → Paste WhatsApp**. Paste a numbered message using the current task order. A date or introduction before the first task becomes an editable heading. For example:

```text
31-12-2026 Morning session
1. Example A
2. Example B, Example C
3. Example A
Extra reading by Example A
```

Choose **Check names**. The browser compares register names without case, spacing or period differences. Repeat a task number or separate names with commas to share a task. Repeat a student on different tasks as needed. Select a matched name to change it. Unknown or ambiguous names require a choice or an explicit skip. Unnumbered lines after a task can also be kept as additional text. Check the heading and extra text for private information before saving. Import never adds register entries.

**Save draft** replaces the entire shared draft. Missing numbers become vacant. The previous publication remains visible until **Review & publish → Publish**. Cancel before saving to leave the draft untouched. No WhatsApp account access or external matching service is required.

## Daily use

- The administrator manages students, phone numbers, addresses, tasks, ordering and settings. Capacity starts at 100 students and can increase to 200. The general starter has no fixed task count. The optional Narayaniyam preset starts with 100 editable tasks. Only an explicit deployment variable `TASK_LIMIT` restricts task count. The starter has no such variable. The record size safeguard still applies. Phone and address are optional. Select a name in the register to view a contact card.
- Teachers can view contact cards by default. Turn off teacher contact access in Settings to restrict them to administrators. Each role shares a password. This does not provide individual accountability. Use long distinct passwords despite the four-character minimum. Changing a password signs out all staff.
- In Prepare Schedule, select a name to fill the earliest vacancy. Repeat a name to assign several tasks. Select an occupied task to add another student, replace a single student or remove one. Removing the last name leaves a vacancy. Use the free student and vacant task filters to see outstanding work. Undo reverses recent assignment edits in the current session.
- Draft changes save to the server. A conflicting save reloads current data. Reapply your change. Review and publish to make a snapshot visible in task order. Vacancies remain visible. Republish after any corrections, including renaming or deleting a student. Until then, previous published names stay visible.
- **Passwordless access is public.** Anyone with the URL can read the published task descriptions and assigned names. Use suitable display names and keep private details out of task text. Disable student access to restrict the site to staff. Public responses exclude contact details, drafts, register and attendance.
- A scheduled check runs every minute and requests also check for overdue resets. The 19:00 IST schedule reset clears drafts and published assignments, retaining tasks and students. No schedule history is maintained. Student screens check for changes every 15 seconds.
- Optional attendance uses a separate 00:00 IST cutoff. Each submission replaces the pending selection. Only submitted sessions increment totals. The monthly reminder never deletes data. Schedule reset clears assignments, soft also clears attendance, hard also removes students and complete also removes tasks. Manual resets cannot be undone.
- Theme and text preferences stay in the browser across logout. Use the half-circle button on the login page for an opaque high-contrast panel. Accessibility includes logout. Replace public/sign-in-portrait.webp and public/sign-in-landscape.webp independently for the full-screen background. Replace public/dashboard-portrait.webp and public/dashboard-landscape.webp for the banners. The included illustrations are AI-generated interpretations of Udupi.
- The bounded register and schedule share a versioned D1 record, with separate temporary session and rate-limit tables. Updates use an atomic revision check. The serialized record has a 1.8 MB safeguard for unusually large groups or names. Keep a private backup before migrations. Restrict provider access to trusted operators. No automated restore is provided.

Adapted from [Attendance Tracker](https://github.com/Rachakonda-Ravi/Attendance-Tracker). See LICENSE for attribution.

## Sharing and home-screen icons

The public folder includes an SVG favicon, PNG icons, a web app manifest and a preview image. Set a custom display name and absolute link preview URL by adding a build command to your private Wrangler configuration, for example `"build": { "command": "node brand.mjs https://example.org My Register" }`. Set `assets.directory` to `./.site` for that build. Keep ASSETS as the binding. The default public folder works without the custom build. Installed shortcuts and messaging apps can cache earlier names and images.

## Follow a session

Publish the schedule, then select **Begin session** (or **Begin Parayanam**). Staff can check only the current row. A check finishes the entire task, including all its readers. **Make current** selects a different unfinished task. After a completion, the earliest remaining task becomes current. Unassigned items remain in the sequence.

**Undo completion** restores the latest check. Expand **Completed** to restore any earlier item, even after the celebration. Restoring an item makes it current. Students see read-only progress in both views. The schedule checks for updates every ten seconds while open. Draft changes stay private. Republishing keeps progress for surviving task IDs. The daily reset removes assignments and progress without removing the register.
