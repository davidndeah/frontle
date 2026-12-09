// ============================================================
//  Frontle — Código de los videos de YouTube 🎬 → 5 🪙
//
//  Cada video enseña un código; el jugador lo escribe en el perfil y gana
//  monedas. Las reglas las pone el servidor (migración 0037 + acción
//  "video_code" de la función `game`): un código una sola vez por jugador,
//  un canje por día UTC, tope de intentos fallidos.
// ============================================================

import { localSecret, ensureSecret } from "./secret";
import { xpPlayerId } from "./xp";
import { notifyCoinsChanged } from "./coinsBus";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Monedas por canje (igual que coin_shape en 0037). */
export const VIDEO_CODE_COINS = 5;
/** Canal de YouTube donde salen los códigos. */
export const YOUTUBE_URL = process.env.NEXT_PUBLIC_YOUTUBE_URL || "https://www.youtube.com/@FrontleEarth";

export type VideoCodeResult =
  | "ok"
  | "bad_code"
  | "used_code"
  | "already_today"
  | "too_many"
  | "blocked"
  | "identity"
  | "no_player"
  | "network";

const KNOWN: VideoCodeResult[] = ["ok", "bad_code", "used_code", "already_today", "too_many", "blocked", "identity"];

/** Lo mismo que hace el servidor: mayúsculas, sin espacios ni guiones. */
export function cleanVideoCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export async function claimVideoCode(raw: string): Promise<VideoCodeResult> {
  const code = cleanVideoCode(raw);
  if (code.length < 4) return "bad_code";
  const player = xpPlayerId();
  if (!player) return "no_player";
  if (!SUPA_URL || !SUPA_KEY) return "network";
  if (!(await ensureSecret())) return "identity";
  try {
    const r = await fetch(`${SUPA_URL}/functions/v1/game`, {
      method: "POST",
      headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "video_code", player, secret: localSecret(), code }),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (j?.ok) {
      notifyCoinsChanged();
      return "ok";
    }
    const e = String(j?.error ?? "network") as VideoCodeResult;
    return KNOWN.includes(e) ? e : "network";
  } catch {
    return "network";
  }
}
