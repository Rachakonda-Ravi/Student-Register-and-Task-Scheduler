// Formatting, spacing and case can change in transit. Keep initials and accents.
function key(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\s.\u200b-\u200f\ufeff]/gu, "");
}
export function readMessage(text, students, count) {
  const lookup = new Map();
  students.forEach(({ name, id }) => {
    const k = key(name);
    lookup.set(k, lookup.has(k) ? "" : id);
  });
  const header = [],
    rows = new Map(),
    errors = [];
  let current;
  function append(row, value, extra = false) {
    const id = lookup.get(key(value));
    if (id && row.entries.some((x) => x.id === id)) return;
    row.entries.push({ value, id: id || "", extra, ambiguous: id === "" });
  }
  for (const raw of text.split(/\r?\n|\\\s*(?=\d+\s)/)) {
    const line = raw
      .replace(/[\u200e\u200f\ufeff*_~\x60]/gu, "")
      .replace(/\\+\s*$/, "")
      .trim()
      .replace(/^\[[^\]]*\d:\d{2}[^\]]*\]\s*[^:]{1,90}:\s*/, "")
      .replace(/^[•·▪]\s*/u, "")
      .trim();
    if (!line) continue;
    const digits = line.replace(/[౦-౯]/g, (ch) =>
      String(ch.charCodeAt(0) - 0xc66),
    );
    const date = /^\d{1,4}\s*[-./]\s*\d{1,2}\s*[-./]\s*\d{1,4}\b/.test(digits);
    const match =
      !date &&
      digits.match(
        /^(?:(?:dasakam|task)\s*)?(\d+)(?:[.)\]:\-–—]+\s*|\s+[:\-–—]?\s*|$)(.*)$/i,
      );
    if (!match) {
      if (!current) header.push(line);
      else append(current, line, true);
      continue;
    }
    const n = Number(match[1]);
    if (n < 1 || n > count) {
      errors.push(n);
      current = null;
      continue;
    }
    if (!rows.has(n)) rows.set(n, { n, entries: [] });
    current = rows.get(n);
    const value = match[2].trim();
    if (!value) continue;
    const parts = lookup.has(key(value))
      ? [value]
      : value.split(/\s*[,;&+\/|]\s*/u);
    for (const s of parts) if (s.trim()) append(current, s.trim());
  }
  return {
    header: header.join("\n"),
    errors,
    rows: [...rows.values()].sort((a, b) => a.n - b.n),
  };
}
