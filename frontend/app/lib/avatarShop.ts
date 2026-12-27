// ============================================================
//  Frontle — Tienda de fotos de perfil (migración 0041)
//
//  · ESTADO: `avatar_status` → fotos propias (otorga las ganadas) y la elegida.
//  · MONEDAS: `buy_avatar` (precio del catálogo del servidor; el trigger del
//    ledger aborta si no alcanza). Queda elegida al comprarla.
//  · PAGO DIRECTO: transfer a la tesorería con `avatarSuffix(slot)` y luego
//    `credit-coins` kind "avatar" verifica y la entrega. Como con las monedas,
//    el hash pagado se guarda ANTES de esperar nada y se reintenta: nunca se
//    paga sin recibir. Va en su propia lista, nunca en la de monedas (aquella
//    se acredita como monedas).
//  · ELEGIR: `set_avatar` (gratis, comprada o ganada).
//  Todo exige identidad de wallet (las fotos son por wallet, como el ledger).
// ============================================================

import { ensureSecret, localSecret, rpc } from "./secret";
import { xpPlayerId } from "./xp";
import { notifyCoinsChanged } from "./coinsBus";
import { setLocalChoice } from "./avatarChoices";
import type { AvatarDef } from "./avatars";
import type { PurchaseStep } from "./payments";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export interface AvatarStatus {
  owned: string[];
  current: string | null;
}

export async function getAvatarStatus(): Promise<AvatarStatus> {
  const r = await rpc<AvatarStatus>("avatar_status", { p_player: xpPlayerId() });
  if (!r.ok || !r.data) return { owned: [], current: null };
  return { owned: Array.isArray(r.data.owned) ? r.data.owned : [], current: r.data.current ?? null };
}

export type AvatarActionResult = "ok" | "insufficient" | "identity" | "owned" | "error";

function translate(code: string): AvatarActionResult {
  if (code === "P0001") return "insufficient";
  if (code === "P0002") return "identity";
  if (code === "P0004") return "owned";
  return "error";
}

export async function buyAvatarWithCoins(id: string): Promise<AvatarActionResult> {
  if (!(await ensureSecret())) return "identity";
  const r = await rpc<number>("buy_avatar", { p_player: xpPlayerId(), p_secret: localSecret(), p_avatar: id });
  if (!r.ok) return translate(r.code);
  notifyCoinsChanged();
  setLocalChoice(xpPlayerId(), id);
  return "ok";
}

export async function chooseAvatar(id: string | null): Promise<AvatarActionResult> {
  if (!(await ensureSecret())) return "identity";
  const r = await rpc<string | null>("set_avatar", { p_player: xpPlayerId(), p_secret: localSecret(), p_avatar: id });
  if (!r.ok) return translate(r.code);
  setLocalChoice(xpPlayerId(), id);
  return "ok";
}

// --- Pago directo -------------------------------------------------------------

const PENDING_KEY = "frontle-avatar-pending-tx";

function pending(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function savePending(list: string[]) {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-5)));
    else localStorage.removeItem(PENDING_KEY);
  } catch {}
}

// Devuelve el id de la foto entregada, o null si aún no se pudo.
async function deliver(txHash: string): Promise<string | null> {
  if (!SUPA_URL || !SUPA_KEY) return null;
  try {
    const r = await fetch(`${SUPA_URL}/functions/v1/credit-coins`, {
      method: "POST",
      headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ txHash, kind: "avatar" }),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { avatar?: string; player?: string };
    if (j.avatar && j.player) setLocalChoice(j.player, j.avatar);
    return j.avatar ?? null;
  } catch {
    return null;
  }
}

export type PaidAvatarResult = "ok" | "pending" | "cancelled" | "no_funds" | "no_gas" | "error";

export async function buyAvatarPaid(a: AvatarDef, onStep?: (s: PurchaseStep | "crediting") => void): Promise<PaidAvatarResult> {
  if (a.tier !== "paid" || !a.slot || !a.price) return "error";
  const { purchaseCoinPack, avatarSuffix } = await import("./payments");
  const { res, txHash } = await purchaseCoinPack(a.price, {
    onStep,
    dataSuffix: avatarSuffix(a.slot),
    onSent: (h) => savePending([...pending().filter((x) => x !== h), h]),
  });
  if (res === "pending") return "pending";
  if (res !== "success" || !txHash) {
    if (txHash) savePending(pending().filter((x) => x !== txHash));
    return res === "cancelled" || res === "no_funds" || res === "no_gas" ? res : "error";
  }
  onStep?.("crediting");
  // El nodo que lee el servidor puede ir un bloque atrás: unos reintentos.
  for (let i = 0; i < 3; i++) {
    if (await deliver(txHash)) {
      savePending(pending().filter((x) => x !== txHash));
      return "ok";
    }
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
  }
  return "pending";
}

/** Reintenta entregar las fotos pagadas pendientes (al abrir la tienda). */
export async function retryPendingAvatars(): Promise<void> {
  const list = pending();
  if (!list.length) return;
  const left: string[] = [];
  for (const tx of list) if (!(await deliver(tx))) left.push(tx);
  savePending(left);
}
