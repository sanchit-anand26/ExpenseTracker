import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, X } from "lucide-react";
import api, { errMsg, money } from "../api.js";
import { compressImage } from "../imageUtil.js";

export default function ReceiptModal({ kind, tx, hasReceipt, onClose, onChanged }) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [has, setHas] = useState(hasReceipt);
  const fileRef = useRef(null);

  // load the picture (it needs the login token, so it is fetched as a blob instead of a plain <img src>)
  useEffect(() => {
    if (!has) { setUrl(null); return; }
    let cancelled = false, objectUrl = null;
    setLoading(true); setError("");
    api.get(`/receipt/${kind}/${tx._id}`, { responseType: "blob" })
      .then((r) => { if (cancelled) return; objectUrl = URL.createObjectURL(r.data); setUrl(objectUrl); })
      .catch((e) => !cancelled && setError(errMsg(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [kind, tx._id, has, version]);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true); setError("");
    try {
      const image = await compressImage(file);
      await api.post(`/receipt/${kind}/${tx._id}`, { image });
      setHas(true); setVersion((v) => v + 1); onChanged();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!window.confirm("Remove this receipt?")) return;
    setBusy(true); setError("");
    try { await api.delete(`/receipt/${kind}/${tx._id}`); setHas(false); onChanged(); } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50" onClick={onClose}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0"><h2 className="font-bold">Receipt</h2><p className="text-sm text-slate-500 truncate">{tx.description} · {money(tx.amount)}</p></div>
          <button onClick={onClose}><X size={20} /></button>
        </div>

        {error && <div className="bg-red-50 text-red-700 p-2 rounded-lg text-sm">{error}</div>}
        {loading && <p className="text-sm text-slate-500">Loading...</p>}
        {url && <img src={url} alt="Receipt" className="w-full rounded-lg border border-slate-200" />}
        {!has && !busy && <p className="text-sm text-slate-400">No receipt attached yet. Take a photo of the bill or choose one from your gallery.</p>}
        {busy && <p className="text-sm text-slate-500">Working...</p>}

        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        <div className="flex gap-2">
          <button disabled={busy} onClick={() => fileRef.current?.click()} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-60"><ImagePlus size={16} /> {has ? "Replace photo" : "Add photo"}</button>
          {has && <button disabled={busy} onClick={remove} className="flex items-center gap-1 border border-slate-300 text-red-600 px-4 py-2 rounded-lg text-sm disabled:opacity-60"><Trash2 size={16} /> Remove</button>}
        </div>
        <p className="text-xs text-slate-400">The photo is shrunk on your device first (about 1280 px, under 500 KB) and saved privately to your account.</p>
      </div>
    </div>
  );
}
