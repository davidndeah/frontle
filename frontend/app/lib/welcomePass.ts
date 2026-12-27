// ============================================================
//  Frontle — Pase de bienvenida 🎟️ (tarjeta de 8 sellos)
//
//  Reglas (las cumple el servidor, migración 0040; esto es solo para pintar):
//   · Sello 0 "Bienvenida": puesto desde el inicio (progreso regalado).
//   · Sellos 1–7: un día distinto con reto diario terminado, dentro de 14
//     días desde el primero. No hace falta que sean seguidos.
//   · Premios: día 1 → 3 🪙, días 2–6 → 5 🪙, día 7 → 15 🪙.
//   · Solo para quien jugó su primer reto desde PASS_START.
// ============================================================

import { dateSeed } from "./game";

export const PASS_START = 20261220;
export const PASS_DAYS = 7;
export const PASS_WINDOW_DAYS = 14;

/** Monedas del sello del día n (1..7). */
export function passReward(n: number): number {
  return n === 1 ? 3 : n === PASS_DAYS ? 15 : 5;
}

export interface PassInfo {
  /** Días con reto terminado dentro del pase (0..7). */
  stamps: number;
  /** YYYYMMDD del primer reto (null si aún no jugó ninguno). */
  firstDay: number | null;
  /** Último día (YYYYMMDD) en que aún se puede sellar. */
  expiresDay: number | null;
  /** Hoy ya puso su sello. */
  stampedToday: boolean;
}

/** Respuesta del servidor al terminar el reto (función game, `pass`). */
export interface PassResult {
  eligible: boolean;
  stamps?: number;
  coins?: number;
  first_day?: number;
  expires_day?: number;
}

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function addDays(day: number, n: number): number {
  const s = String(day);
  const d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8))));
  d.setUTCDate(d.getUTCDate() + n);
  return dateSeed(d);
}

/** Estado del pase a partir de los días con marca del jugador. */
export function passFromDays(days: number[], today = dateSeed()): PassInfo | null {
  if (days.length === 0) return { stamps: 0, firstDay: null, expiresDay: null, stampedToday: false };
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const first = sorted[0];
  if (first < PASS_START) return null; // veterano: no tiene pase
  const expires = addDays(first, PASS_WINDOW_DAYS - 1);
  const inWindow = sorted.filter((d) => d <= expires);
  const stamps = Math.min(PASS_DAYS, inWindow.length);
  // Vencido sin completar: ya no se enseña.
  if (today > expires && stamps < PASS_DAYS) return null;
  return { stamps, firstDay: first, expiresDay: expires, stampedToday: inWindow.includes(today) };
}

/** Lee los días con marca del jugador y arma su pase. null = no aplica / sin dato. */
export async function getPassInfo(playerId: string): Promise<PassInfo | null> {
  if (!playerId || !SUPA_URL || !SUPA_KEY) return null;
  try {
    const r = await fetch(
      `${SUPA_URL}/rest/v1/scores?player_id=eq.${encodeURIComponent(playerId.toLowerCase())}&select=day&order=day.asc&limit=200`,
      { headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` } }
    );
    if (!r.ok) return null;
    const j = await r.json();
    if (!Array.isArray(j)) return null;
    return passFromDays((j as { day: number }[]).map((x) => Number(x.day)).filter(Boolean));
  } catch {
    return null;
  }
}

/** Días que le quedan para sellar (incluido hoy). */
export function passDaysLeft(p: PassInfo, today = dateSeed()): number {
  if (!p.expiresDay) return PASS_WINDOW_DAYS;
  let n = 0;
  for (let d = today; d <= p.expiresDay && n < PASS_WINDOW_DAYS + 1; d = addDays(d, 1)) n++;
  return n;
}
