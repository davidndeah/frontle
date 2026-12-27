"use client";

// ============================================================
//  Frontle v2 — Tienda de monedas 🪙 (Fase 2, PLAN-FRONTLE-V2 §5)
//  Sheet con el saldo y los 3 paquetes. La compra es un transfer de USDT
//  (requiere wallet); la acreditación la verifica el servidor. Se abre
//  desde los modos de la liga cuando una pista no alcanza, o a demanda.
//
//  Tres pestañas: Monedas (lo de siempre), Racha (StreakCard: congelar y
//  reparar) y Fotos (AvatarShop, fotos de perfil, migración 0041).
// ============================================================

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { t } from "../lib/i18n";
import {
  COIN_PACKS,
  COIN_UNITS,
  buyCoinPack,
  getCoinBalance,
  retryPendingCredit,
  type BuyStep,
  type CoinLot,
  onCoinsChanged,
} from "../lib/coins";
import { hasLeagueIdentity } from "../lib/xp";
import { getWeeklyMinPurchase, hasWalletProvider } from "../lib/payments";
import { PRIVY_ENABLED } from "../lib/privy";
import { EmailLoginButton } from "./PrivyLogin";
import Sheet from "./Sheet";

const StreakCard = dynamic(() => import("./StreakCard"), { ssr: false });
const AvatarShop = dynamic(() => import("./AvatarShop"), { ssr: false });

export type ShopTab = "coins" | "streak" | "photos";

// Tarjeta de entrada a la tienda (Home y Perfil). Muestra el saldo y abre el
// sheet. `balance === null` = aún cargando o sin wallet: se enseña la pista.
// Entrada a la tienda desde el perfil: botón grande "Ver tienda" y accesos
// directos a cada pestaña (monedas · fotos · congelador de racha).
export function CoinShopCard({
  tr,
  balance,
  onOpen,
}: {
  tr: ReturnType<typeof t>;
  balance: number | null;
  onOpen: (tab: ShopTab) => void;
}) {
  const ts = tr.tienda;
  const accesos: { tab: ShopTab; icon: string; label: string }[] = [
    { tab: "coins", icon: "🪙", label: ts.tabs.coins },
    { tab: "photos", icon: "🤖", label: ts.tabs.photos },
    { tab: "streak", icon: "🧊", label: ts.tabs.streak },
  ];
  return (
    <section className="brutal rounded-2xl bg-surface p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="text-3xl" aria-hidden>🛍️</span>
        <div className="flex-1 min-w-0">
          <div className="font-display font-bold text-white text-lg leading-tight">{ts.title}</div>
          <div className="text-xs text-neutral-300 truncate">
            {balance === null ? tr.coins.shopSub : tr.coins.balance(balance)}
          </div>
        </div>
        <button
          onClick={() => onOpen("coins")}
          className="brutal-sm brutal-press rounded-lg bg-gold px-4 py-2 text-xs font-bold text-surface flex-none"
        >
          {ts.open}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {accesos.map((x) => (
          <button
            key={x.tab}
            onClick={() => onOpen(x.tab)}
            className="flex flex-col items-center gap-0.5 rounded-xl border border-lavender/25 bg-base/60 py-2 active:scale-95 transition"
          >
            <span className="text-xl" aria-hidden>{x.icon}</span>
            <span className="text-[11px] font-bold text-white">{x.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export default function CoinShop({
  tr,
  open,
  onClose,
  z = 75,
  initialTab = "coins",
}: {
  tr: ReturnType<typeof t>;
  open: boolean;
  onClose: () => void;
  /** Pestaña con la que se abre (p. ej. "photos" desde el perfil). */
  initialTab?: ShopTab;
  /** z del overlay. Por defecto por ENCIMA del resto de diálogos (nombre 65,
   *  XP 70): la tienda casi siempre se abre desde otro, nunca debajo. */
  z?: number;
}) {
  const [balance, setBalance] = useState<number | null>(null);
  // Lote en curso, identificado por su nº de monedas (único entre packs y sueltos).
  const [buying, setBuying] = useState<number | null>(null);
  // Fase de la compra en curso. La billetera de correo (Privy) firma sin abrir
  // ninguna pantalla propia, así que sin esto la primera compra —dos
  // transacciones, hasta un minuto— se ve igual que un botón que no responde.
  const [step, setStep] = useState<BuyStep>("checking");
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [minUsdt, setMinUsdt] = useState<number | null>(null);
  // ¿Se puede firmar? Se resuelve al abrir, no en el render inicial: en el
  // servidor no hay `window` y fuera de MiniPay la wallet embebida de Privy
  // aparece después del login.
  const [canBuy, setCanBuy] = useState(true);
  const [tab, setTab] = useState<ShopTab>(initialTab);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setTab(initialTab);
    setCanBuy(hasWalletProvider());
    retryPendingCredit().then(() => getCoinBalance().then(setBalance));
  }, [open, initialTab]);

  // Gastos hechos en otras pestañas (racha, fotos) bajan el saldo de arriba.
  useEffect(() => {
    if (!open) return;
    return onCoinsChanged(() => void getCoinBalance().then(setBalance));
  }, [open]);

  // Mínimo del contrato: por debajo, la compra revertiría. Se consulta una vez
  // al abrir para poder desactivar los lotes que no llegan, en vez de dejar
  // que el jugador firme una transacción condenada a fallar.
  useEffect(() => {
    if (!open) return;
    void getWeeklyMinPurchase().then(setMinUsdt);
  }, [open]);

  if (!open) return null;

  // Sin contrato configurado (minUsdt null) se usa el camino interino, que no
  // tiene mínimo: entonces todo lote es comprable.
  const comprable = (lot: CoinLot) => minUsdt === null || lot.usdt >= minUsdt;

  async function buy(lot: CoinLot) {
    if (buying !== null) return;
    setBuying(lot.coins);
    setStep("checking");
    setMsg(null);
    const { res, coins } = await buyCoinPack(lot, setStep);
    setBuying(null);
    if (res === "success") {
      setMsg({ text: tr.coins.bought(coins ?? lot.coins), ok: true });
      setBalance(await getCoinBalance());
    } else if (res === "credit_pending") {
      setMsg({ text: tr.coins.pending, ok: true });
    } else if (res === "cancelled") {
      setMsg({ text: tr.payCancelled, ok: false });
    } else if (res === "no_funds") {
      setMsg({ text: tr.coins.noFunds, ok: false });
    } else if (res === "no_gas") {
      setMsg({ text: tr.payNoGas, ok: false });
    } else {
      setMsg({ text: tr.coins.failed, ok: false });
    }
  }

  // Sin wallet no hay compra posible: antes se ofrecían los paquetes igual y
  // el intento moría en un "no se pudo completar, intenta de nuevo" que ni
  // era cierto ni ofrecía salida. Ahora se dice qué falta y se ofrece entrar.
  const needWallet = (
    <div className="flex flex-col items-center gap-3 py-5 text-center">
      <span className="text-4xl" aria-hidden>🔌</span>
      <p className="max-w-xs text-sm text-neutral-200">{tr.coins.needWallet}</p>
      {PRIVY_ENABLED && (
        <EmailLoginButton
          onBeforeLogin={onClose}
          label={tr.emailLogin}
          className="brutal-sm brutal-press rounded-2xl bg-[#38bdf8] px-6 py-3 font-bold text-[#082f49]"
        />
      )}
    </div>
  );

  const TABS: { id: ShopTab; label: string; icon: string }[] = [
    { id: "coins", label: tr.tienda.tabs.coins, icon: "🪙" },
    { id: "streak", label: tr.tienda.tabs.streak, icon: "🔥" },
    { id: "photos", label: tr.tienda.tabs.photos, icon: "🤖" },
  ];

  return (
    <Sheet
      onClose={onClose}
      label={tr.coins.shop}
      z={z}
      title={
        <div className="flex items-baseline justify-between gap-2 mb-1">
          <h3 className="text-white font-bold text-base">🛍️ {tr.tienda.title}</h3>
          <span className="text-sm font-mono tabular-nums text-amber-200">
            {balance === null ? "…" : tr.coins.balance(balance)}
          </span>
        </div>
      }
    >
      <div role="tablist" className="mb-3 grid grid-cols-3 gap-1.5">
        {TABS.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={`brutal-sm brutal-press rounded-lg py-1.5 text-xs font-bold ${
              tab === x.id ? "bg-gold text-surface" : "bg-surface text-neutral-200"
            }`}
          >
            <span aria-hidden>{x.icon}</span> {x.label}
          </button>
        ))}
      </div>

      {tab === "streak" && <StreakCard tr={tr} />}
      {tab === "photos" && (hasLeagueIdentity()
        ? <AvatarShop tr={tr} balance={balance} onGoCoins={() => setTab("coins")} />
        : needWallet)}
      {tab === "coins" && !canBuy && (
        <>
          <p className="text-[11px] text-neutral-400">{tr.coins.blurb}</p>
          {needWallet}
        </>
      )}
      {tab === "coins" && canBuy && (<>
      <p className="text-[11px] text-neutral-400 mb-3">{tr.coins.blurb}</p>

      <div className="flex flex-col gap-2">
        {COIN_PACKS.map((p) => (
          <button
            key={p.coins}
            onClick={() => buy(p)}
            disabled={buying !== null || !comprable(p)}
            className={`brutal-sm brutal-press rounded-xl bg-gold px-4 py-3 font-bold text-surface flex items-center justify-between ${
              buying === p.coins ? "animate-pulse" : buying !== null || !comprable(p) ? "opacity-50" : ""
            }`}
          >
            <span>🪙 {p.coins}</span>
            <span className="font-mono text-sm">{p.usdt.toFixed(2)} USDT</span>
          </button>
        ))}
      </div>

      {/* Compra suelta: para quien solo necesita una pista y no un paquete. */}
      <p className="mt-4 mb-2 text-[11px] uppercase tracking-widest text-neutral-300">{tr.coins.units}</p>
      <div className="grid grid-cols-4 gap-2">
        {COIN_UNITS.map((u) => (
          <button
            key={u.coins}
            onClick={() => buy(u)}
            disabled={buying !== null || !comprable(u)}
            className={`brutal-sm brutal-press rounded-xl border border-gold/40 bg-gold/10 px-2 py-2 text-center ${
              buying === u.coins ? "animate-pulse" : buying !== null || !comprable(u) ? "opacity-40" : ""
            }`}
          >
            <span className="block font-bold text-amber-200">🪙 {u.coins}</span>
            <span className="block font-mono text-[10px] text-neutral-300">{u.usdt.toFixed(2)}</span>
          </button>
        ))}
      </div>
      {/* Solo si el mínimo del contrato deja algún lote fuera. */}
      {COIN_UNITS.some((u) => !comprable(u)) && (
        <p className="mt-2 text-[11px] text-neutral-400">{tr.coins.minNote((minUsdt ?? 0).toFixed(2))}</p>
      )}

      {/* Progreso de la compra. Es lo único que ve el jugador que entró por
          correo: su billetera firma en silencio y la primera compra son dos
          transacciones. Antes solo latía el botón y parecía que no pasaba nada,
          así que se tocaba una y otra vez. */}
      {buying !== null && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-3 py-3"
        >
          <span
            className="h-4 w-4 flex-none animate-spin rounded-full border-2 border-gold border-t-transparent"
            aria-hidden
          />
          <span className="min-w-0">
            <span className="block text-sm font-bold text-amber-100">{tr.coins.steps[step]}</span>
            <span className="block text-[11px] text-neutral-300">{tr.coins.stepNote}</span>
          </span>
        </div>
      )}

      {msg && (
        <p className={`text-center text-sm mt-3 ${msg.ok ? "text-emerald-400" : "text-rose-400"}`}>{msg.text}</p>
      )}
      </>)}
    </Sheet>
  );
}
