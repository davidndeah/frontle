"use client";

// ============================================================
//  Frontle — Pestaña "Fotos" de la tienda (Bordys de viaje, migración 0041)
//  Rejilla por grupos. Cada foto muestra su estado: en uso, usar (gratis o ya
//  tuya), comprar (monedas o pago directo) o bloqueada con cómo se gana. Al
//  tocar una se abre su ficha abajo con la vista grande y el botón.
// ============================================================

import { useEffect, useState } from "react";
import type { t } from "../lib/i18n";
import Avatar from "./Avatar";
import { AVATARS, type AvatarDef, type AvatarTier } from "../lib/avatars";
import {
  buyAvatarPaid,
  buyAvatarWithCoins,
  chooseAvatar,
  getAvatarStatus,
  retryPendingAvatars,
  type AvatarStatus,
} from "../lib/avatarShop";
import { hasWalletProvider, type PurchaseStep } from "../lib/payments";

const GROUPS: AvatarTier[] = ["free", "coins", "paid", "earned"];

export default function AvatarShop({
  tr,
  balance,
  onGoCoins,
}: {
  tr: ReturnType<typeof t>;
  balance: number | null;
  /** Lleva a la pestaña Monedas cuando no alcanza. */
  onGoCoins: () => void;
}) {
  const ts = tr.tienda;
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [sel, setSel] = useState<AvatarDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<PurchaseStep | "crediting">("checking");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    void retryPendingAvatars().then(() => getAvatarStatus()).then((s) => {
      if (!alive) return;
      setStatus(s);
      setSel(AVATARS.find((a) => a.id === s.current) ?? AVATARS[0]);
    });
    return () => {
      alive = false;
    };
  }, []);

  const owns = (a: AvatarDef) => a.tier === "free" || Boolean(status?.owned.includes(a.id));
  const current = status?.current ?? null;

  async function refresh() {
    setStatus(await getAvatarStatus());
  }

  async function act(a: AvatarDef) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      if (owns(a)) {
        const r = await chooseAvatar(a.id);
        setMsg(r === "ok" ? { text: ts.chosen, ok: true } : { text: r === "identity" ? ts.identity : tr.coins.failed, ok: false });
      } else if (a.tier === "coins") {
        const r = await buyAvatarWithCoins(a.id);
        if (r === "ok") setMsg({ text: ts.bought, ok: true });
        else if (r === "insufficient") setMsg({ text: ts.noCoins, ok: false });
        else if (r === "owned") setMsg({ text: ts.owned, ok: true });
        else setMsg({ text: r === "identity" ? ts.identity : tr.coins.failed, ok: false });
      } else if (a.tier === "paid") {
        setStep("checking");
        const r = await buyAvatarPaid(a, setStep);
        if (r === "ok") setMsg({ text: ts.bought, ok: true });
        else if (r === "pending") setMsg({ text: ts.pending, ok: true });
        else if (r === "cancelled") setMsg({ text: tr.payCancelled, ok: false });
        else if (r === "no_funds") setMsg({ text: tr.coins.noFunds, ok: false });
        else if (r === "no_gas") setMsg({ text: tr.payNoGas, ok: false });
        else setMsg({ text: tr.coins.failed, ok: false });
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    const r = await chooseAvatar(null);
    setMsg(r === "ok" ? { text: ts.chosen, ok: true } : { text: ts.identity, ok: false });
    await refresh();
    setBusy(false);
  }

  const priceLabel = (a: AvatarDef) =>
    a.tier === "free" ? ts.free
    : a.tier === "coins" ? `${a.price} 🪙`
    : a.tier === "paid" ? `${a.price!.toFixed(2)} USDT`
    : ts.locked;

  // Ficha de la foto elegida en la rejilla.
  const ficha = sel && (() => {
    const mine = owns(sel);
    const inUse = current === sel.id;
    const lockedEarn = sel.tier === "earned" && !mine;
    const cantPay = sel.tier === "paid" && !mine && !hasWalletProvider();
    const short = sel.tier === "coins" && !mine && balance !== null && balance < (sel.price ?? 0);
    const label = inUse ? ts.inUse
      : mine ? ts.use
      : sel.tier === "coins" ? `${tr.coins.buy} · ${sel.price} 🪙`
      : sel.tier === "paid" ? `${tr.coins.buy} · ${sel.price!.toFixed(2)} USDT`
      : ts.locked;
    return (
      <div className="brutal rounded-2xl bg-surface p-3 flex items-center gap-3">
        <Avatar id={sel.id} size={76} title={ts.names[sel.id]} />
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="font-display font-bold text-white leading-tight">{ts.names[sel.id]}</div>
          {lockedEarn && <div className="text-[11px] text-amber-200">🔒 {ts.earn[sel.earn!]}</div>}
          {sel.tier === "paid" && !mine && <div className="text-[10px] text-neutral-400">{ts.paidNote}</div>}
          {!lockedEarn && (
            <button
              onClick={() => (short ? onGoCoins() : act(sel))}
              disabled={busy || inUse || cantPay || status === null}
              className={`brutal-sm brutal-press self-start rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-60 ${
                inUse ? "bg-lavender text-surface" : "bg-gold text-surface"
              } ${busy ? "animate-pulse" : ""}`}
            >
              {short ? `${tr.coins.buy} 🪙` : label}
            </button>
          )}
          {short && <div className="text-[10px] text-rose-300">{ts.noCoins}</div>}
        </div>
      </div>
    );
  })();

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-neutral-400">{ts.photosSub}</p>
      {ficha}
      {busy && sel?.tier === "paid" && (
        <p role="status" className="text-center text-xs text-amber-100">{tr.coins.steps[step]}</p>
      )}
      {msg && <p className={`text-center text-sm ${msg.ok ? "text-emerald-400" : "text-rose-400"}`}>{msg.text}</p>}

      {GROUPS.map((g) => (
        <section key={g} className="flex flex-col gap-1.5">
          <h4 className="text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">{ts.groups[g]}</h4>
          <div className="grid grid-cols-4 gap-2">
            {AVATARS.filter((a) => a.tier === g).map((a) => {
              const mine = owns(a);
              const active = sel?.id === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => { setSel(a); setMsg(null); }}
                  aria-pressed={active}
                  aria-label={ts.names[a.id]}
                  className={`relative flex flex-col items-center gap-0.5 rounded-xl border-2 p-1.5 transition active:scale-95 ${
                    active ? "border-gold bg-gold/10" : "border-transparent bg-base/60"
                  }`}
                >
                  <span className={a.tier === "earned" && !mine ? "opacity-45 grayscale" : ""}>
                    <Avatar id={a.id} size={52} />
                  </span>
                  {current === a.id && (
                    <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-gold text-[9px] font-black text-surface" aria-hidden>✓</span>
                  )}
                  <span className="text-[10px] font-semibold text-gold leading-tight">
                    {mine && a.tier !== "free" ? "✓" : a.tier === "earned" ? "🔒" : priceLabel(a)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {current && (
        <button onClick={reset} disabled={busy} className="self-center text-[11px] text-neutral-400 underline underline-offset-2">
          {ts.reset}
        </button>
      )}
    </div>
  );
}
