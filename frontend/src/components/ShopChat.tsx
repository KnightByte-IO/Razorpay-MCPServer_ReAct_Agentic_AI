import { useEffect, useRef, useState } from "react";
import { Send, Loader2 } from "lucide-react";

export type ChatMsg = { role: "user" | "assistant"; text: string };

const STARTERS = [
  "Restock my kitchen for a week",
  "3 kitchen things and 1 gadget",
  "What’s a good cheap kettle?",
];

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
}

export function ShopChat({ messages, busy, disabled, onSend }: Props) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  const send = (text?: string) => {
    const value = (text ?? draft).trim();
    if (!value || busy || disabled) return;
    setDraft("");
    onSend(value);
  };

  return (
    <div className="relative flex min-h-[28rem] flex-1 flex-col overflow-hidden rounded-[32px] border border-blue-400/20 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.28),transparent_55%),linear-gradient(180deg,#071525,rgba(7,17,31,0.92))]">
      <div className="px-6 pb-2 pt-6">
        <p className="text-[11px] uppercase tracking-[0.28em] text-blue-300/70">Northwind counter</p>
        <h2 className="mt-1 font-display text-4xl text-blue-50 md:text-5xl">Talk. I’ll fetch.</h2>
        <p className="mt-2 max-w-md text-sm text-blue-200/65">
          One helper. Ask, haggle the list, then pay from the ticket on the right. Nothing leaves the purse without you.
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2 pt-4">
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={busy || disabled}
                onClick={() => send(s)}
                className="rounded-full border border-blue-400/25 bg-blue-500/10 px-3 py-1.5 text-left text-xs text-blue-100 hover:bg-blue-500/20"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={`${m.role}-${i}`} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={
                m.role === "user"
                  ? "max-w-[85%] rounded-3xl rounded-br-md bg-blue-500 px-4 py-2.5 text-sm text-white"
                  : "max-w-[85%] rounded-3xl rounded-bl-md border border-white/10 bg-white/5 px-4 py-2.5 text-sm leading-relaxed text-blue-50"
              }
            >
              {m.text}
            </div>
          </div>
        ))}
        {busy && <p className="text-xs text-blue-400">Listening…</p>}
        <div ref={endRef} />
      </div>

      <div className="p-4">
        <div className="flex items-center gap-2 rounded-full border border-blue-400/30 bg-blue-950/80 px-2 py-2 pl-4 shadow-inner">
          <input
            value={draft}
            disabled={busy || disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="Tell the counter what you need…"
            className="flex-1 bg-transparent text-sm text-blue-50 placeholder:text-blue-400/45 focus:outline-none"
          />
          <button
            type="button"
            disabled={busy || disabled || !draft.trim()}
            onClick={() => send()}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500 text-white disabled:opacity-40"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
}
