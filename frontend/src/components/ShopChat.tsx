import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, MessageSquare, Send } from "lucide-react";

export type ChatMsg = { role: "user" | "assistant"; text: string };

const STARTERS = [
  "Restock my kitchen for a week",
  "Cheap kettle under 1000",
  "3 kitchen essentials",
];

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string) => void;
  compact?: boolean;
}

export function ShopChat({ messages, busy, disabled, onSend }: Props) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const send = (text?: string) => {
    const value = (text ?? draft).trim();
    if (!value || busy || disabled) return;
    setDraft("");
    onSend(value);
  };

  return (
    <div className="nw-fade-up flex max-h-[min(26rem,48vh)] min-h-[17rem] flex-col overflow-hidden rounded-xl border border-nw-line/80 bg-nw-surface shadow-sm">
      <div className="flex items-center gap-3 border-b border-nw-line/80 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-nw-soft text-nw-brand">
          <MessageSquare size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-nw-ink">Shopping assistant</p>
          <p className="text-[12px] text-nw-muted">Describe what you need — stays within budget</p>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-wide text-nw-muted">Suggestions</p>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy || disabled}
                  onClick={() => send(s)}
                  className="rounded-lg border border-nw-line bg-nw-bg/50 px-3 py-1.5 text-left text-[12px] font-medium text-nw-ink transition hover:border-nw-brand hover:bg-nw-surface disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={`${m.role}-${i}`}
            className={m.role === "user" ? "flex justify-end gap-2" : "flex justify-start gap-2"}
          >
            {m.role === "assistant" && (
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-nw-accentSoft text-nw-accent">
                <Bot size={14} />
              </span>
            )}
            <div
              className={
                m.role === "user"
                  ? "max-w-[82%] rounded-xl rounded-br-sm bg-nw-brand px-3.5 py-2 text-[13px] leading-relaxed text-white"
                  : "max-w-[82%] rounded-xl rounded-bl-sm border border-nw-line/80 bg-nw-bg/40 px-3.5 py-2 text-[13px] leading-relaxed text-nw-ink"
              }
            >
              {m.text}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-[12px] text-nw-muted">
            <Loader2 size={13} className="animate-spin text-nw-brand" />
            Finding products…
          </div>
        )}
      </div>

      <div className="border-t border-nw-line/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <input
            value={draft}
            disabled={busy || disabled}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="Ask for products…"
            className="min-w-0 flex-1 rounded-lg border border-nw-line/80 bg-nw-bg/40 px-3 py-2 text-[13px] text-nw-ink placeholder:text-nw-muted focus:border-nw-brand focus:outline-none focus:ring-2 focus:ring-nw-brand/15 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={busy || disabled || !draft.trim()}
            onClick={() => send()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-nw-brand text-white transition hover:bg-nw-brandDark disabled:cursor-not-allowed disabled:bg-nw-line disabled:text-nw-muted"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
