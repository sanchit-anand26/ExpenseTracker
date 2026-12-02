// CSV import: parsing, column detection, date/amount cleaning. Pure functions, no database.
const EXPENSE_CATEGORIES = ["Food", "Transport", "Rent", "Shopping", "Bills", "Health", "Entertainment", "Education", "Other"];
const INCOME_CATEGORIES = ["Salary", "Freelance", "Business", "Investments", "Gift", "Other"];
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MAX_ROWS = 2000;

// ---------- CSV text -> rows of cells ----------
function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 8);
  let best = ",", bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = lines.map((l) => { let n = 0, q = false; for (const c of l) { if (c === '"') q = !q; else if (c === d && !q) n++; } return n; });
    const score = counts.every((c) => c === counts[0]) ? counts[0] * 2 : Math.min(...counts); // same count on every line is a strong sign
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

function parseCSV(input) {
  const text = String(input || "").replace(/^\uFEFF/, "");
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [], field = "", inQuotes = false;
  let line = 1, rowStart = 1;   // real line number in the file, so errors can say "line 12"
  const endRow = () => {
    row.push(field); field = "";
    if (row.some((x) => x.trim() !== "")) { Object.defineProperty(row, "line", { value: rowStart, enumerable: false }); rows.push(row); }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; }
      else { if (c === "\n") line++; field += c; }
    } else if (c === '"' && field === "") inQuotes = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; endRow(); line++; rowStart = line; }
    else field += c;
  }
  if (field !== "" || row.length) endRow();
  return rows.map((r) => { const t = r.map((x) => x.trim()); Object.defineProperty(t, "line", { value: r.line, enumerable: false }); return t; });
}

// bank files often have account details above the real header, so look for the row that has a date AND an amount-like column
function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    if (rows[i].some((c) => /date|posted/i.test(c)) && rows[i].some((c) => /amount|amt|debit|credit|withdraw|deposit|\bdr\b|\bcr\b/i.test(c))) return i;
  }
  return 0;
}

function guessMapping(headers) {
  const used = new Set();
  const find = (re, skip = []) => { const i = headers.findIndex((h, idx) => re.test(h) && !used.has(idx) && !skip.some((s) => s.test(h))); if (i >= 0) used.add(i); return i; };
  let date = find(/date/i, [/value/i]);          // prefer the transaction date over the "value date"
  if (date < 0) date = find(/date|posted/i);
  const debit = find(/debit|withdraw|\bdr\b|paid out|money out/i);
  const credit = find(/credit|deposit|\bcr\b|paid in|money in/i);
  const type = find(/^(txn |transaction )?type$|dr\s*\/\s*cr|cr\s*\/\s*dr/i);
  const category = find(/categor/i);
  const description = find(/desc|narrat|particular|detail|remark|merchant|payee|memo|note|reference/i);
  const amount = debit >= 0 || credit >= 0 ? -1 : find(/amount|amt/i);
  return { date, description, amount, debit, credit, type, category };
}

// ---------- cell cleaning ----------
function parseAmount(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  let neg = false, hint = null;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/₹|rs\.?|inr/gi, "");
  const m = s.match(/\b(dr|cr)\b\.?\s*$/i);
  if (m) { hint = m[1].toLowerCase(); s = s.replace(/\b(dr|cr)\b\.?\s*$/i, ""); }
  s = s.replace(/[,\s]/g, "");
  if (/^[-\u2212]/.test(s)) { neg = true; s = s.slice(1); } else if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith("+")) s = s.slice(1);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return { value: parseFloat(s), neg, hint };
}

function validIso(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}
const fullYear = (y) => (y < 100 ? 2000 + y : y);

function parseDate(raw, order = "DMY") {
  const s = String(raw ?? "").trim().replace(/[T\s]\d{1,2}:\d{2}(:\d{2})?(\s?[AP]M)?(Z|[+-]\d{2}:?\d{2})?$/i, "").trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return validIso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) return order === "MDY" ? validIso(fullYear(+m[3]), +m[1], +m[2]) : validIso(fullYear(+m[3]), +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([A-Za-z]{3,9})[\s\-/.,]+(\d{2,4})$/))) { const mon = MONTHS[m[2].slice(0, 3).toLowerCase()]; return mon ? validIso(fullYear(+m[3]), mon, +m[1]) : null; }
  if ((m = s.match(/^([A-Za-z]{3,9})[\s\-/.]+(\d{1,2})(?:st|nd|rd|th)?[\s,\-/.]+(\d{2,4})$/))) { const mon = MONTHS[m[1].slice(0, 3).toLowerCase()]; return mon ? validIso(fullYear(+m[3]), mon, +m[2]) : null; }
  return null;
}

// 05/11/2026 is 5 Nov in India but 11 May in the US. Look at all the dates: a 13+ in the first or second place settles it.
function detectDateOrder(values) {
  for (const v of values) {
    const m = String(v ?? "").trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (!m) continue;
    if (+m[1] > 12) return "DMY";
    if (+m[2] > 12) return "MDY";
  }
  return "DMY";
}

const matchCategory = (kind, name) => (kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).find((c) => c.toLowerCase() === String(name || "").trim().toLowerCase()) || null;
const idx = (n) => (Number.isInteger(n) && n >= 0 ? n : -1);

// ---------- the whole thing ----------
function processCSV(text, opts = {}) {
  const all = parseCSV(text);
  if (all.length < 2) return { error: "The file looks empty. It needs a header row and at least one transaction." };
  const headerIdx = findHeaderRow(all);
  const headers = all[headerIdx];
  const body = all.slice(headerIdx + 1);
  if (body.length > MAX_ROWS) return { error: `That file has ${body.length} rows. Please import at most ${MAX_ROWS} at a time.` };

  const guessed = guessMapping(headers);
  const mapping = { ...guessed, ...Object.fromEntries(Object.entries(opts.mapping || {}).map(([k, v]) => [k, idx(v)])) };
  if (mapping.date < 0) return { error: "I couldn't find a Date column. Choose it from the list below.", headers, mapping, rows: [] };
  if (mapping.amount < 0 && mapping.debit < 0 && mapping.credit < 0) return { error: "I couldn't find an Amount (or Debit/Credit) column. Choose it from the list below.", headers, mapping, rows: [] };

  const order = ["DMY", "MDY"].includes(opts.dateOrder) ? opts.dateOrder : detectDateOrder(body.map((r) => r[mapping.date]));
  const positiveMeans = opts.positiveMeans === "expense" ? "expense" : "income";
  const cell = (r, i) => (i >= 0 ? r[i] ?? "" : "");

  const rows = body.map((r, n) => {
    const out = { line: body[n].line, date: null, description: "", amount: 0, kind: null, categoryRaw: cell(r, mapping.category), status: "ok", reason: "" };
    const bad = (reason) => { out.status = "invalid"; out.reason = reason; return out; };

    out.date = parseDate(cell(r, mapping.date), order);
    if (!out.date) return bad(`Date "${cell(r, mapping.date)}" isn't understood`);
    out.description = (cell(r, mapping.description) || "Imported transaction").replace(/\s+/g, " ").slice(0, 120);

    if (mapping.debit >= 0 || mapping.credit >= 0) {
      const d = parseAmount(cell(r, mapping.debit)), c = parseAmount(cell(r, mapping.credit));
      const dv = d && d.value > 0, cv = c && c.value > 0;
      if (dv && cv) return bad("Both debit and credit have a value");
      if (dv) { out.kind = "expense"; out.amount = d.value; } else if (cv) { out.kind = "income"; out.amount = c.value; } else return bad("No amount");
    } else {
      const a = parseAmount(cell(r, mapping.amount));
      if (!a) return bad(`Amount "${cell(r, mapping.amount)}" isn't a number`);
      if (a.value === 0) return bad("Amount is zero");
      out.amount = a.value;
      const t = cell(r, mapping.type).toLowerCase();
      if (/\b(dr|debit|withdraw\w*|expense|paid|purchase|sent)\b/.test(t)) out.kind = "expense";
      else if (/\b(cr|credit|deposit\w*|income|received|refund)\b/.test(t)) out.kind = "income";
      else if (a.hint === "dr") out.kind = "expense";
      else if (a.hint === "cr") out.kind = "income";
      else out.kind = a.neg ? (positiveMeans === "income" ? "expense" : "income") : positiveMeans;
    }
    out.amount = Math.round(out.amount * 100) / 100;
    return out;
  });

  return { headers, mapping, dateOrder: order, positiveMeans, rows };
}

module.exports = { parseCSV, findHeaderRow, guessMapping, parseAmount, parseDate, detectDateOrder, matchCategory, processCSV, MAX_ROWS, EXPENSE_CATEGORIES, INCOME_CATEGORIES };
