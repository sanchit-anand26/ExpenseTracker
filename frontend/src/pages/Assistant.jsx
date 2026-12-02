import { useEffect, useRef, useState } from "react";
import { Bot, Send, ShieldAlert } from "lucide-react";
import api, { errMsg } from "../api.js";

const SUGGESTIONS = [
  "Is mahine sabse zyada paisa kahan kharch hua?",
  "Mera kharcha pichle mahine se kitna zyada ya kam hai?",
  "Can I afford a ₹5,000 purchase this month?",
  "Which of my budgets are close to the limit?",
  "Mujhe kisse paise lene hain?",
];

export default function Assistant() {
  const [enabled, setEnabled] = useState(null);
  const [messages, setMessages] = useState([]);   // kept only on this page, not saved anywhere
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  useEffect(() => { api.get("/assistant/status").then((r) => setEnabled(r.data.data.enabled)).catch((e) => { setEnabled(false); setError(errMsg(e)); }); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  const ask = async (q) => {
    const question = (q ?? text).trim();
    if (question.length < 2 || busy) return;
    setError(""); setText(""); setBusy(true);
    const history = messages.slice(-6);
    setMessages((m) => [...m, { role: "user", content: question }]);
    try {
      const { data } = await api.post("/assistant/ask", { question, history });
      setMessages((m) => [...m, { role: "assistant", content: data.data.answer }]);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (enabled === null) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Bot size={24} className="text-emerald-600" /> AI Assistant</h1>
        <p className="text-sm text-slate-500">Ask questions about your own money in English, Hindi or Hinglish.</p>
      </div>

      {!enabled ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm space-y-2">
          <p className="font-semibold text-amber-800">The assistant isn't turned on yet</p>
          <p className="text-amber-900">It needs a Claude API key on the server (never in the browser):</p>
          <ol className="list-decimal ml-5 text-amber-900 space-y-1">
            <li>Create a key at console.anthropic.com (API usage is paid per use).</li>
            <li>Open <code className="bg-white px-1 rounded">backend/.env</code> and add <code className="bg-white px-1 rounded">ANTHROPIC_API_KEY=your_key</code>.</li>
            <li>On Render, add the same variable under Environment, then redeploy.</li>
            <li>Restart the backend.</li>
          </ol>
          {error && <p className="text-red-700">{error}</p>}
        </div>
      ) : (
        <>
          <div className="flex gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-600">
            <ShieldAlert size={16} className="shrink-0 text-slate-400 mt-0.5" />
            <p>To answer, a summary of your data (this and last month's totals, budgets, wallets, goals, debts, loans and your 15 latest transactions) is sent to Claude together with your question. Answers can contain mistakes, so double-check anything important. This is not professional financial advice.</p>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 min-h-[320px] max-h-[55vh] overflow-y-auto space-y-3">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-sm text-slate-500">Try asking:</p>
                <div className="flex flex-wrap gap-2">{SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)} className="text-xs border border-slate-300 rounded-full px-3 py-1.5 hover:bg-slate-50 text-left">{s}</button>)}</div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-800"}`}>{m.content}</div>
              </div>
            ))}
            {busy && <div className="flex justify-start"><div className="bg-slate-100 text-slate-500 rounded-2xl px-4 py-2 text-sm">Thinking...</div></div>}
            <div ref={endRef} />
          </div>

          {error && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm">{error}</div>}

          <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder="Ask about your spending, budgets, goals..." className="flex-1 border border-slate-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-emerald-400 bg-white text-sm" />
            <button disabled={busy || text.trim().length < 2} className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-50"><Send size={16} /> Ask</button>
          </form>
          {messages.length > 0 && <button onClick={() => { setMessages([]); setError(""); }} className="text-xs text-slate-500 hover:text-slate-800">Clear chat</button>}
        </>
      )}
    </div>
  );
}
