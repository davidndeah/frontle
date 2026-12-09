"use client";

// ============================================================
//  Frontle — Tarjeta "Código de video" (perfil) 🎬 → 5 🪙
//  El jugador escribe el código que sale en un video de YouTube y gana
//  monedas. Las reglas las aplica el servidor (lib/videoCode.ts).
// ============================================================

import { useState } from "react";
import type { t } from "../lib/i18n";
import { VIDEO_CODE_COINS, YOUTUBE_URL, claimVideoCode, cleanVideoCode, type VideoCodeResult } from "../lib/videoCode";

export default function VideoCodeCard({ tr }: { tr: ReturnType<typeof t> }) {
  const v = tr.videoCode;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const text = (r: VideoCodeResult) => (r === "ok" ? v.ok(VIDEO_CODE_COINS) : v[r]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || cleanVideoCode(code).length < 4) return;
    setBusy(true);
    setMsg(null);
    const r = await claimVideoCode(code);
    setBusy(false);
    setMsg({ text: text(r), ok: r === "ok" });
    if (r === "ok") setCode("");
  }

  return (
    <section className="brutal rounded-2xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="text-3xl" aria-hidden>🎬</span>
        <div className="flex-1 min-w-0">
          <div className="font-display font-bold text-white text-lg leading-tight">{v.title}</div>
          <div className="text-xs text-neutral-300">{v.sub(VIDEO_CODE_COINS)}</div>
        </div>
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(cleanVideoCode(e.target.value))}
          placeholder={v.placeholder}
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-label={v.title}
          className="flex-1 min-w-0 rounded-lg bg-base border border-lavender/40 px-3 py-2 text-sm font-bold tracking-widest text-white uppercase outline-none focus:border-gold/70"
        />
        <button
          type="submit"
          disabled={busy || cleanVideoCode(code).length < 4}
          className="brutal-sm brutal-press rounded-lg bg-gold px-4 py-2 text-xs font-bold text-surface flex-none disabled:opacity-50"
        >
          {busy ? "…" : v.claim}
        </button>
      </form>
      {msg && (
        <p role="status" className={`text-xs ${msg.ok ? "text-emerald-400" : "text-rose-400"}`}>
          {msg.text}
        </p>
      )}
      {YOUTUBE_URL && (
        <a
          href={YOUTUBE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-bold text-gold underline underline-offset-2 self-start"
        >
          ▶ {v.watch}
        </a>
      )}
    </section>
  );
}
