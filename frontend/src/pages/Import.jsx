import { useEffect, useRef, useState } from "react";
import { Download, FileUp, X } from "lucide-react";
import { Link } from "react-router-dom";
import api, { errMsg, money } from "../api.js";

const FIELDS = [["date", "Date"], ["description", "Description"], ["amount", "Amount (one column)"], ["debit", "Debit / Withdrawal"], ["credit", "Credit / Deposit"], ["type", "Type (Dr/Cr)"], ["category", "Category"]];
const sel = "border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-sm w-full";
const fmt = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const SAMPLE = "Date,Description,Amount\n05/11/2026,Swiggy lunch,-250\n01/11/2026,Salary,50000\n13/11/2026,Uber to office,-180\n";
const BADGE = { ok: "bg-emerald-50 text-emerald-700", duplicate: "bg-amber-50 text-amber-700", invalid: "bg-red-50 text-red-700" };

export default function Import() {
  const [fileName, setFileName] = useState("");
  const [text, setText] = useState("");
  const [mapping, setMapping] = useState(null);       // null = let the server guess
  const [dateOrder, setDateOrder] = useState("auto");
  const [positiveMeans, setPositiveMeans] = useState("income");
  const [walletId, setWalletId] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [wallets, setWallets] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => { api.get("/wallet/get").then((r) => setWallets(r.data.data.wallets)).catch(() => {}); }, []);

  const payload = () => ({ text, ...(mapping ? { mapping } : {}), ...(dateOrder !== "auto" ? { dateOrder } : {}), positiveMeans });

  // re-run the preview whenever the file or an option changes
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => {
      setError(""); setBusy(true);
      api.post("/import/preview", payload())
        .then((r) => setData(r.data.data))
        .catch((e) => { setData(null); setError(errMsg(e)); })
        .finally(() => setBusy(false));
    }, 300);
    return () => clearTimeout(t);
  }, [text, mapping, dateOrder, positiveMeans]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDone(null); setError("");
    if (file.size > 1000000) { setError("That file is larger than 1 MB. Split it into smaller files."); return; }
    if (/\.xlsx?$/i.test(file.name)) { setError("This is an Excel file. In Excel choose File > Save As > CSV (Comma delimited), then pick that file."); return; }
    try { const t = await file.text(); setFileName(file.name); setMapping(null); setDateOrder("auto"); setData(null); setText(t); }
    catch { setError("Couldn't read that file."); }
  };

  const commit = async () => {
    setBusy(true); setError("");
    try {
      const r = await api.post("/import/commit", { ...payload(), walletId, skipDuplicates });
      setDone(r.data); setText(""); setData(null); setFileName("");
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "sample-import.csv"; a.click(); URL.revokeObjectURL(url);
  };

  const m = data ? mapping || data.mapping : null;
  const toImport = data ? data.summary.ok + (skipDuplicates ? 0 : data.summary.duplicates) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Import from CSV</h1>
        <p className="text-sm text-slate-500">Bring in a bank statement or old records. You check everything in a preview before anything is saved, and rows you already have are skipped.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm flex justify-between"><span>{error}</span><button onClick={() => setError("")}><X size={14} /></button></div>}
      {done && (
        <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl text-sm space-y-1">
          <p className="font-semibold">{done.message}</p>
          {(done.data.duplicatesSkipped > 0 || done.data.invalidSkipped > 0) && <p>Skipped: {done.data.duplicatesSkipped} already in your records, {done.data.invalidSkipped} with problems.</p>}
          <p><Link to="/expense" className="underline">View expenses</Link> · <Link to="/income" className="underline">View income</Link> (you can fix categories in bulk there)</p>
        </div>
      )}

      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
        <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={pickFile} />
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => fileRef.current?.click()} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg text-sm"><FileUp size={16} /> Choose CSV file</button>
          {fileName && <span className="text-sm text-slate-600">{fileName}</span>}
          <button onClick={downloadSample} className="flex items-center gap-1 text-xs text-slate-500 hover:text-emerald-700"><Download size={14} /> Sample file</button>
        </div>
        <p className="text-xs text-slate-400">The file needs a header row with a date and an amount (or separate debit and credit columns). Up to 2000 rows and 1 MB at a time. The file is read in your browser and its text is sent to your own account's server for the preview.</p>
      </div>

      {busy && !data && text && <p className="text-slate-500 text-sm">Reading the file...</p>}

      {data && (
        <>
          {data.error && <div className="bg-amber-50 text-amber-800 p-3 rounded-lg text-sm">{data.error}</div>}

          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
            <h2 className="font-semibold">1. Check the columns</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {FIELDS.map(([key, label]) => (
                <div key={key}><p className="text-xs text-slate-500 mb-1">{label}</p>
                  <select value={m[key] ?? -1} onChange={(e) => setMapping({ ...m, [key]: Number(e.target.value) })} className={sel}>
                    <option value={-1}>(none)</option>
                    {data.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </select></div>
              ))}
              <div><p className="text-xs text-slate-500 mb-1">Date format</p>
                <select value={dateOrder} onChange={(e) => setDateOrder(e.target.value)} className={sel}>
                  <option value="auto">Auto ({data.dateOrder === "MDY" ? "MM/DD/YYYY" : "DD/MM/YYYY"})</option><option value="DMY">DD/MM/YYYY</option><option value="MDY">MM/DD/YYYY</option>
                </select></div>
              <div className="sm:col-span-2"><p className="text-xs text-slate-500 mb-1">In a single Amount column, positive numbers are</p>
                <select value={positiveMeans} onChange={(e) => setPositiveMeans(e.target.value)} className={sel}>
                  <option value="income">Income (normal bank statements)</option><option value="expense">Expenses (credit card statements)</option>
                </select></div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
            <h2 className="font-semibold">2. Preview</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2 py-1 rounded-full bg-slate-100">{data.summary.total} rows</span>
              <span className={`px-2 py-1 rounded-full ${BADGE.ok}`}>{data.summary.ok} new</span>
              {data.summary.duplicates > 0 && <span className={`px-2 py-1 rounded-full ${BADGE.duplicate}`}>{data.summary.duplicates} already exist</span>}
              {data.summary.invalid > 0 && <span className={`px-2 py-1 rounded-full ${BADGE.invalid}`}>{data.summary.invalid} have problems</span>}
              <span className="px-2 py-1 rounded-full bg-emerald-50 text-emerald-700">Income {money(data.summary.income)}</span>
              <span className="px-2 py-1 rounded-full bg-red-50 text-red-700">Expenses {money(data.summary.expense)}</span>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-100 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0"><tr>{["Line", "Date", "Description", "Category", "Amount", "Status"].map((h) => <th key={h} className="px-2 py-2 text-left font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.line} className={`border-t border-slate-100 ${r.status !== "ok" ? "text-slate-400" : ""}`}>
                      <td className="px-2 py-1.5">{r.line}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{r.date ? fmt(r.date) : "-"}</td>
                      <td className="px-2 py-1.5 max-w-[220px] truncate">{r.description || "-"}</td>
                      <td className="px-2 py-1.5">{r.status === "invalid" ? "-" : r.category}</td>
                      <td className={`px-2 py-1.5 whitespace-nowrap ${r.kind === "income" ? "text-emerald-600" : r.kind === "expense" ? "text-red-600" : ""}`}>{r.kind ? `${r.kind === "income" ? "+" : "-"}${money(r.amount)}` : "-"}</td>
                      <td className="px-2 py-1.5"><span className={`px-2 py-0.5 rounded-full ${BADGE[r.status]}`} title={r.reason}>{r.status === "ok" ? "New" : r.status === "duplicate" ? "Exists" : r.reason}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.summary.total > data.rows.length && <p className="text-xs text-slate-400">Showing the first {data.rows.length} rows. All {data.summary.total} are imported.</p>}
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
            <h2 className="font-semibold">3. Import</h2>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2"><span className="text-slate-500">Wallet</span>
                <select value={walletId} onChange={(e) => setWalletId(e.target.value)} className={`${sel} !w-44`}><option value="">No wallet</option>{wallets.map((w) => <option key={w._id} value={w._id}>{w.name}</option>)}</select></label>
              <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} /> Skip rows I already have</label>
            </div>
            <button onClick={commit} disabled={busy || toImport === 0} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-5 py-2 rounded-lg text-sm disabled:opacity-50">{busy ? "Working..." : `Import ${toImport} transaction${toImport === 1 ? "" : "s"}`}</button>
            <p className="text-xs text-slate-400">Wallet balances change only if you pick a wallet. Rows with problems are never imported.</p>
          </div>
        </>
      )}
    </div>
  );
}
