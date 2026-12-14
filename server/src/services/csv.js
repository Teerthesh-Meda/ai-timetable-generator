export function parseCSV(source) {
  if (typeof source !== "string") throw new Error("CSV content must be a string.");
  source = source.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(field); field = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map((value) => value.trim());
  if (headers.some((value) => !value) || new Set(headers).size !== headers.length) throw new Error("CSV headers must be non-empty and unique.");
  const records = rows.slice(1).map((values, index) => ({
    rowNumber: index + 2,
    values: Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""])),
    fieldCountValid: values.length === headers.length,
  }));
  return { headers, records };
}

const safeCell = (value) => {
  let text = value == null ? "" : Array.isArray(value) ? value.join("|") : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[\s]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};

export function serializeCSV(headers, records) {
  return [headers, ...records.map((record) => headers.map((header) => safeCell(record[header])))].map((row) => row.map((cell) => cell.startsWith('"') ? cell : safeCell(cell)).join(",")).join("\r\n");
}
