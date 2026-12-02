import { useCallback, useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, Pencil, Plus, Trash2, X } from "lucide-react";
import api, { errMsg, money } from "../api.js";

const blank = (kind = "asset") => ({ kind, name: "", category: kind === "asset" ? "Fixed deposit" : "Credit card", value: "", note: "" });
const inp = "w-full border border-slate-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-400 bg-white text-sm";
const monthLabel = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });

function Groups({ data, tone, onEdit, onDelete }) {
  if (!data.groups.length) return <p className="text-slate-400 text-sm">Nothing here yet.</p>;
  return (
    <div className="space-y-4">
      {data.groups.map((g) => (
        <div key={g.label}>
          <div className="flex justify-between text-sm font-semibold"><span>{g.label}</span><span className={tone}>{money(g.total)}</span></div>
          <ul className="mt-1 divide-y divide-slate-100 text-sm">
            {g.items.map((it, i) => (
              <li key={it.id || i} className="py-1.5 flex justify-between items-center gap-2">
                <span className="min-w-0 truncate text-slate-600">{it.name}{it.sub ? <span className="text-xs text-slate-400"> · {it.sub}</span> : null}</span>
                <span className="flex items-center gap-2 shrink-0">{money(it.value)}
                  {it.manual && <><button onClick={() => onEdit(it)} className="text-slate-300 hover:text-blue-600" title="Edit"><Pencil size={13} /></button><button onClick={() => onDelete(it)} className="text-slate-300 hover:text-red-600" title="Delete"><Trash2 size={13} /></button></>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function NetWorth() {
  const [d, setD] = useState(null);
  const [form, setForm] = useState(blank());
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => { api.get("/networth").then((r) => setD(r.data.data)).catch((e) => setError(errMsg(e))); }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn) => {
    setError(""); setMsg("");
    try { const r = await fn(); setMsg(r.data.message); load(); return true; } catch (e) { setError(errMsg(e)); return false; }
  };
  const submit = async (e) => {
    e.preventDefault(); setSaving(true);
    if (await run(() => (editId ? api.put(`/networth/item/${editId}`, form) : api.post("/networth/item", form)))) { setForm(blank(form.kind)); setEditId(null); }
    setSaving(false);
  };
  const edit = (it) => {
    const kind = d.liabilities.groups.some((g) => g.items.some((x) => x.id === it.id)) ? "liability" : "asset";
    setEditId(it.id); setForm({ kind, name: it.name, category: it.category, value: it.value, note: it.sub || "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const remove = (it) => window.confirm(`Delete "${it.name}"?`) && run(() => api.delete(`/networth/item/${it.id}`));

  const cats = d ? d.categories[form.kind] : [];
  const ch = d?.changeFromLastMonth;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Net Worth</h1>
        <p className="text-sm text-slate-500">What you own minus what you owe. Wallets, loans and debts come from the rest of the app; add things like FDs, gold or credit card dues yourself.</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm flex justify-between"><span>{error}</span><button onClick={() => setError("")}><X size={14} /></button></div>}
      {msg && <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-sm flex justify-between"><span>{msg}</span><button onClick={() => setMsg("")}><X size={14} /></button></div>}
      {!d && !error && <p className="text-slate-500">Loading...</p>}

      {d && (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 sm:col-span-1">
              <p className="text-xs text-slate-500">Net worth</p>
              <p className={`text-3xl font-bold ${d.netWorth < 0 ? "text-red-600" : "text-slate-900"}`}>{money(d.netWorth)}</p>
              {ch !== null && <p className={`text-xs mt-1 flex items-center gap-0.5 ${ch >= 0 ? "text-emerald-600" : "text-red-600"}`}>{ch >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{money(Math.abs(ch))} {ch >= 0 ? "more" : "less"} than last month</p>}
            </div>
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100"><p className="text-xs text-slate-500">Total assets</p><p className="text-xl font-bold text-emerald-600">{money(d.assets.total)}</p></div>
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100"><p className="text-xs text-slate-500">Total liabilities</p><p className="text-xl font-bold text-red-600">{money(d.liabilities.total)}</p></div>
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
            <h2 className="font-semibold mb-1">Trend</h2>
            {d.trend.length < 2 ? <p className="text-slate-400 text-sm">The trend builds up month by month as you open this page. Come back next month to see how your net worth changes.</p> : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={d.trend.map((t) => ({ ...t, label: monthLabel(t.month) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => money(v)} />
                  <Area type="monotone" dataKey="netWorth" name="Net worth" stroke="#10b981" fill="#10b98133" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <form onSubmit={submit} className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
            <h2 className="font-semibold">{editId ? "Edit item" : "Add an asset or liability"}</h2>
            <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-sm">
              {[["asset", "Asset (I own)"], ["liability", "Liability (I owe)"]].map(([v, l]) => (
                <button type="button" key={v} disabled={!!editId} onClick={() => setForm(blank(v))} className={`px-3 py-1.5 ${form.kind === v ? "bg-emerald-600 text-white" : "bg-white text-slate-600"} disabled:opacity-60`}>{l}</button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input required placeholder="Name (e.g. SBI FD)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp} />
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inp}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
              <input required type="number" min="0" step="0.01" placeholder="Current value (₹)" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className={inp} />
              <input placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inp} />
            </div>
            <div className="flex gap-2">
              <button disabled={saving} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg disabled:opacity-60"><Plus size={16} /> {editId ? "Save changes" : "Add"}</button>
              {editId && <button type="button" onClick={() => { setEditId(null); setForm(blank()); }} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>}
            </div>
            <p className="text-xs text-slate-400">Update the value whenever it changes (for example once a month). You enter these values yourself, the app does not look up market prices.</p>
          </form>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100"><h2 className="font-semibold mb-3">Assets</h2><Groups data={d.assets} tone="text-emerald-600" onEdit={edit} onDelete={remove} /></div>
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100"><h2 className="font-semibold mb-3">Liabilities</h2><Groups data={d.liabilities} tone="text-red-600" onEdit={edit} onDelete={remove} /></div>
          </div>

          {d.goalsSaved > 0 && <p className="text-xs text-slate-500">Your savings goals hold {money(d.goalsSaved)} in total. It is not added above, because goals are tracked separately and that money may already be in your wallets or FDs. Add it as an asset if it is extra.</p>}
        </>
      )}
    </div>
  );
}
