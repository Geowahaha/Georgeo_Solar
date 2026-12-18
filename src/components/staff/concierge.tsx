"use client";

import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";

type Msg = { role: "user" | "assistant"; content: string };

const SITE_PATH = /(\/(?:subsidy|market|installers|partner\/join)\b)/g;

/** Turn the site paths the concierge mentions into links. Everything else stays plain text. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(SITE_PATH).map((part, i) =>
        i % 2 === 1 ? (
          <Link key={i} href={part} className="font-medium text-amber-300 underline underline-offset-2">
            {part}
          </Link>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function sessionId(): string {
  try {
    const key = "jd-concierge";
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** Floating chat with the AI concierge (bottom right on public pages). */
export function Concierge() {
  const t = useTranslations("Market.staff.concierge");
  const locale = useLocale();
  // The quote builder has its own sticky bar at the bottom: sit above it and stay compact.
  const lifted = usePathname().startsWith("/subsidy");
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, open]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  async function ask(question: string) {
    const q = question.trim().slice(0, 800);
    if (!q || busy) return;
    const history: Msg[] = [...messages, { role: "user", content: q }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    const show = (content: string) => setMessages([...history, { role: "assistant", content }]);
    try {
      const res = await fetch("/api/staff/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId(), locale, messages: history }),
      });
      if (!res.body || (!res.ok && res.status !== 429)) throw new Error(String(res.status));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        show(answer);
      }
      if (!answer.trim()) show(t("error"));
    } catch {
      show(t("error"));
    } finally {
      setBusy(false);
    }
  }

  const chips = [t("chip1"), t("chip2"), t("chip3"), t("chip4")];

  return (
    <div className="print:hidden">
      {open && (
        <section
          role="dialog"
          aria-label={t("title")}
          className="fixed inset-x-3 bottom-3 z-[70] flex max-h-[min(640px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-3xl border border-white/10 bg-neutral-950/95 shadow-2xl shadow-black/60 backdrop-blur-xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[390px]"
        >
          <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-sm font-semibold text-black/80">
              S
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{t("title")}</p>
              <p className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {t("subtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("close")}
              className="rounded-full p-2 text-neutral-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            <p className="max-w-[88%] rounded-2xl rounded-tl-md bg-white/[0.07] px-3.5 py-2.5 text-sm leading-relaxed text-neutral-100">
              {t("greeting")}
            </p>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => ask(c)}
                    className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-neutral-200 hover:border-amber-300/60 hover:text-white"
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <p key={i} className="ml-auto max-w-[88%] rounded-2xl rounded-tr-md bg-amber-400 px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-black">
                  {m.content}
                </p>
              ) : (
                <p key={i} className="max-w-[88%] rounded-2xl rounded-tl-md bg-white/[0.07] px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-neutral-100">
                  {m.content ? (
                    <Rich text={m.content} />
                  ) : (
                    <span className="inline-flex gap-1" aria-label={t("typing")}>
                      <span className="concierge-dot" />
                      <span className="concierge-dot [animation-delay:0.15s]" />
                      <span className="concierge-dot [animation-delay:0.3s]" />
                    </span>
                  )}
                </p>
              ),
            )}
          </div>

          <div className="border-t border-white/10 p-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask(draft);
              }}
              className="flex items-center gap-2 rounded-full border border-white/15 bg-black/60 py-1 pr-1 pl-4 focus-within:border-amber-300/70"
            >
              <input
                ref={input}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={800}
                placeholder={t("placeholder")}
                aria-label={t("placeholder")}
                className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-neutral-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !draft.trim()}
                aria-label={t("send")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-amber-400 text-black hover:bg-amber-300 disabled:opacity-40"
              >
                <SendHorizontal className="h-4 w-4" />
              </button>
            </form>
            <div className="mt-2 flex items-center justify-between gap-3 px-1">
              <p className="text-[10px] text-neutral-500">{t("disclaimer")}</p>
              <Link href="/subsidy" className="shrink-0 text-[11px] font-medium text-amber-300 hover:underline">
                {t("cta")} →
              </Link>
            </div>
          </div>
        </section>
      )}

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("open")}
          className={`fixed right-4 z-[70] inline-flex items-center gap-2 rounded-full bg-amber-400 text-sm font-semibold text-black shadow-xl shadow-amber-500/25 hover:bg-amber-300 sm:right-5 ${
            lifted ? "bottom-24 p-3" : "bottom-4 py-3 pr-5 pl-4 sm:bottom-5"
          }`}
        >
          <MessageCircle className="h-5 w-5" />
          {lifted ? null : t("open")}
        </button>
      )}
    </div>
  );
}
