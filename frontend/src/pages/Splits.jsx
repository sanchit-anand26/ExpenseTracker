import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Plus, Trash2, UserPlus, X } from "lucide-react";
import api, { errMsg, money } from "../api.js";
import { EXPENSE_CATEGORIES } from "../constants.js";

const pad = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const blank = () => ({ description: "", total: "", date: today(), paidBy: "You", names: ["You", ""], mode: "equal", custom: {}, category: "Food", addExpense: true });
const inp = "w-full border border-slate-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-400 bg-white text-sm";
const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// equal split in paise so the shares always add up exactly (extra paise go to the first people)
const equalShares = (total, n) => {
  const cents = Math.round(Number(total) * 100);
  if (!(cents > 0) || n < 1) return Array(n).fill(0);
  const base = Math.floor(cents / n), extra = cents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
};

export default function Splits() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(blank());
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [row, setRow] = useState(null);        // "splitId|name" whose payment box is open
  const [amount, setAmount] = useState("");

  const load = useCallback(() => { api.get("/split/get").then((r) => setData(r.data.data)).catch((e) => setError(errMsg(e))); }, []);
  useEffect(() => { load(); }, [load]);

  const names = form.names.map((n) => n.trim());
  const filled = names.filter(Boolean);
  const shares = form.mode === "equal" ? equalShares(form.total, filled.length) : filled.map((n) => Number(form.custom[n]) || 0);
  const assigned = shares.reduce((a, b) => a + b, 0);
  const diff = Math.round((Number(form.total || 0) - assigned) * 100) / 100;
  const shareOf = (n) => shares[filled.indexOf(n)] ?? 0;

  const setName = (i, v) => setForm((f) => { const n = [...f.names]; const old = n[i]; n[i] = v; const c = { ...f.custom }; if (old && c[old] !== undefined) { c[v] = c[old]; delete c[old]; } return { ...f, names: n, custom: c, paidBy: f.paidBy === old ? (v.trim() || "You") : f.paidBy }; });
  const addPerson = () => setForm((f) => ({ ...f, names: [...f.names, ""] }));
  const removePerson = (i) => setForm((f) => ({ ...f, names: f.names.filter((_, x) => x !== i), paidBy: f.paidBy === f.names[i] ? "You" : f.paidBy }));

  const submit = async (e) => {
    e.preventDefault(); setError(""); setMsg("");
    if (filled.length < 2) { setError("Add at least 2 people"); return; }
    if (new Set(filled.map((n) => n.toLowerCase())).size !== filled.length) { setError("Each name must be different"); return; }
    if (form.mode === "custom" && Math.abs(diff) > 0.01) { setError(`Shares are off by ${money(Math.abs(diff))}. They must add up to the total.`); return; }
    setSaving(true);
    try {
      const r = await api.post("/split/add", {
        description: form.description, total: form.total, date: form.date, paidBy: form.paidBy,
        participants: filled.map((n, i) => ({ name: n, share: shares[i] })), addExpense: form.addExpense, category: form.category,
      });
      setMsg(r.data.message); setForm(blank()); load();
    } catch (err) { setError(errMsg(err)); } finally { setSaving(false); }
  };

  const settle = async (split, name, amt) => {
    setError(""); setMsg("");
    try { const r = await api.post(`/split/${split._id}/settle`, { name, amount: amt }); setMsg(r.data.message); setRow(null); setAmount(""); load(); }
    catch (err) { setError(errMsg(err)); }
  };
  const remove = async (s) => {
    if (!window.confirm(`Delete "${s.description}"?${s.hasExpense ? " Your share added to expenses will be removed too." : ""}`)) return;
    try { const r = await api.delete(`/split/delete/${s._id}`); setMsg(r.data.message); load(); } catch (err) { setError(errMsg(err)); }
  };

  const sum = data?.summary;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Split Expense</h1>
        <p className="text-sm text-slate-500">Divide a bill between friends and keep track of who has paid back. Only your own share is added to your expenses.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm flex justify-between"><span>{error}</span><button onClick={() => setError("")}><X size={14} /></button></div>}
      {msg && <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-sm flex justify-between"><span>{msg}</span><button onClick={() => setMsg("")}><X size={14} /></button></div>}

      {sum && (
        <div className="grid sm:grid-cols-3 gap-4">
          {[["You are owed", money(sum.youAreOwed), "text-emerald-600"], ["You owe", money(sum.youOwe), "text-red-600"], ["Net", money(sum.net), sum.net < 0 ? "text-red-600" : "text-blue-600"]].map(([l, v, c]) => (
            <div key={l} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100"><p className="text-xs text-slate-500">{l}</p><p className={`text-xl font-bold ${c}`}>{v}</p></div>
          ))}
        </div>
      )}

      {data?.people.length > 0 && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
          <h2 className="font-semibold mb-3">By person</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {data.people.map((p) => <li key={p.name} className="py-2 flex justify-between"><span>{p.name}</span><span className={p.net >= 0 ? "text-emerald-600 font-medium" : "text-red-600 font-medium"}>{p.net > 0 ? `owes you ${money(p.net)}` : p.net < 0 ? `you owe ${money(-p.net)}` : "Even"}</span></li>)}
          </ul>
        </div>
      )}

      <form onSubmit={submit} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
        <h2 className="font-semibold">New split</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <input required placeholder="What was it for? (e.g. Dinner)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inp} />
          <input required type="number" min="0.01" step="0.01" placeholder="Total amount (₹)" value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} className={inp} />
          <input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inp} />
        </div>

        <div>
          <p className="text-sm font-medium mb-2">People</p>
          <div className="space-y-2">
            {form.names.map((n, i) => (
              <div key={i} className="flex items-center gap-2">
                <input disabled={i === 0} value={n} onChange={(e) => setName(i, e.target.value)} placeholder={`Friend ${i}`} className={`${inp} !w-48`} />
                {form.mode === "custom" && n.trim() && <input type="number" min="0" step="0.01" placeholder="Share" value={form.custom[n.trim()] ?? ""} onChange={(e) => setForm({ ...form, custom: { ...form.custom, [n.trim()]: e.target.value } })} className={`${inp} !w-28`} />}
                {form.mode === "equal" && n.trim() && <span className="text-sm text-slate-500">{money(shareOf(n.trim()))}</span>}
                {i > 1 && <button type="button" onClick={() => removePerson(i)} className="text-slate-400 hover:text-red-600"><X size={16} /></button>}
              </div>
            ))}
          </div>
          <button type="button" onClick={addPerson} className="mt-2 text-xs text-emerald-700 font-medium flex items-center gap-1"><UserPlus size={14} /> Add person</button>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <div><p className="text-xs text-slate-500 mb-1">Who paid the bill?</p>
            <select value={form.paidBy} onChange={(e) => setForm({ ...form, paidBy: e.target.value })} className={inp}>{filled.map((n) => <option key={n}>{n}</option>)}</select></div>
          <div><p className="text-xs text-slate-500 mb-1">How to split</p>
            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-sm">{[["equal", "Equally"], ["custom", "Custom amounts"]].map(([v, l]) => <button type="button" key={v} onClick={() => setForm({ ...form, mode: v })} className={`px-3 py-2 ${form.mode === v ? "bg-emerald-600 text-white" : "bg-white text-slate-600"}`}>{l}</button>)}</div></div>
          {form.mode === "custom" && <p className={`text-sm ${Math.abs(diff) > 0.01 ? "text-red-600" : "text-emerald-600"}`}>{Math.abs(diff) > 0.01 ? `${money(Math.abs(diff))} ${diff > 0 ? "left to assign" : "too much"}` : "Shares add up ✓"}</p>}
        </div>

        {filled.some((n) => same(n, "You")) && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2 text-slate-600"><input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={form.addExpense} onChange={(e) => setForm({ ...form, addExpense: e.target.checked })} /> Add my share ({money(shareOf("You"))}) to my expenses</label>
            {form.addExpense && <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={`${inp} !w-40`}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}
          </div>
        )}

        <button disabled={saving} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg disabled:opacity-60"><Plus size={16} /> Save split</button>
      </form>

      {!data && !error && <p className="text-slate-500">Loading...</p>}
      {data && data.splits.length === 0 && <p className="text-slate-400 text-sm">No splits yet.</p>}

      <div className="grid md:grid-cols-2 gap-4">
        {data?.splits.map((s) => (
          <div key={s._id} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
            <div className="flex justify-between items-start gap-2">
              <div><p className="font-semibold flex items-center gap-1">{s.settled && <CheckCircle2 size={16} className="text-emerald-600" />}{s.description}</p>
                <p className="text-xs text-slate-500">{fmt(s.date)} · {money(s.total)} paid by {s.paidBy}</p></div>
              <button onClick={() => remove(s)} className="text-slate-400 hover:text-red-600" title="Delete"><Trash2 size={15} /></button>
            </div>
            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {s.people.map((p) => {
                const key = `${s._id}|${p.name}`;
                return (
                  <li key={p.name} className="py-2">
                    <div className="flex justify-between items-center gap-2">
                      <span>{p.name} <span className="text-xs text-slate-400">· share {money(p.share)}</span></span>
                      {p.isPayer ? <span className="text-xs text-slate-400">paid the bill</span>
                        : p.remaining > 0 ? <span className="flex items-center gap-2"><span className="text-red-600 text-xs">owes {money(p.remaining)}</span><button onClick={() => { setRow(row === key ? null : key); setAmount(String(p.remaining)); }} className="text-xs text-emerald-700 font-medium">{row === key ? "Close" : "Record payment"}</button></span>
                        : <span className="text-xs text-emerald-600">paid back ✓</span>}
                    </div>
                    {row === key && (
                      <div className="mt-2 flex gap-2"><input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${inp} !w-32`} />
                        <button onClick={() => settle(s, p.name, Number(amount))} className="bg-emerald-600 text-white rounded-lg px-3 py-2 text-sm">Save</button></div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
