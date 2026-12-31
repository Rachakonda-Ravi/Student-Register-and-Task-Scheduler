import { cpSync, readFileSync, writeFileSync } from "node:fs";
const origin = new URL(process.argv[2]).origin;
const name = process.argv.slice(3).join(" ");
if (!name || /[<>&"]/.test(name) || !origin.startsWith("https://"))
  throw Error("Specify an HTTPS site and plain display name");
cpSync("public", ".site", { recursive: true });
const page = readFileSync("public/index.html", "utf8");
const old = page.match(/<title>([^<]+)<\/title>/)[1];
writeFileSync(
  ".site/index.html",
  page
    .replaceAll(old, name)
    .replace("<html ", '<html data-site="' + name + '" ')
    .replace('content="/preview.jpg"', 'content="' + origin + '/preview.jpg"')
    .replace(
      "</head>",
      '<meta property="og:url" content="' + origin + '/"></head>',
    ),
);
const manifest = JSON.parse(readFileSync("public/manifest.webmanifest"));
writeFileSync(
  ".site/manifest.webmanifest",
  JSON.stringify({ ...manifest, name, short_name: name }, null, 2),
);
