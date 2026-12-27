// ============================================================
//  Frontle — Fotos de perfil: los "Bordys de viaje" 🤖
//
//  Toda la colección es la cabeza de Bordy (mismo visor arcoíris, misma
//  sonrisa) con otro color o un accesorio de viajero: una línea propia que
//  se reconoce a 24 px en el ranking. Se dibujan en SVG en línea
//  (components/Avatar.tsx): sin imágenes que descargar, y MiniPay solo
//  acepta SVG o WebP.
//
//  Cuatro grupos:
//   · free   — de todos desde el inicio.
//   · coins  — se compran con monedas.
//   · paid   — pago directo en stablecoin (100 % para la plataforma; no van
//              al bote).
//   · earned — no se venden: se ganan (pase completo, racha de 30, campeón
//              semanal). Son las de más estatus justamente por eso.
//  Nada al azar: cada foto se ve y se obtiene tal cual (sin sobres).
// ============================================================

export type AvatarTier = "free" | "coins" | "paid" | "earned";

export interface AvatarDef {
  id: string;
  tier: AvatarTier;
  /** Monedas (coins) o USD en stablecoin (paid). Solo para mostrar: el precio
   *  que vale es el de `avatar_catalog` (migración 0041), y deben coincidir. */
  price?: number;
  /** Byte de la etiqueta del pago directo (paid), = avatar_catalog.slot. */
  slot?: number;
  /** Cómo se gana (earned). */
  earn?: "pass" | "streak30" | "champion";
  /** Colores: fondo del círculo, cuerpo, orejas, luz de la antena. */
  bg: string;
  body: string;
  ear: string;
  led: string;
  /** Accesorio que se dibuja encima. */
  extra?:
    | "safari" | "aviator" | "beanie" | "astronaut" | "sailor" | "vueltiao"
    | "gold" | "galaxy" | "neon" | "diamond"
    | "traveler" | "flame" | "crown";
}

export const AVATARS: AvatarDef[] = [
  // ---- Gratis: Bordy en seis colores ----
  { id: "clasico", tier: "free", bg: "#6c2bd9", body: "#12102b", ear: "#8b5cf6", led: "#fcff52" },
  { id: "lavanda", tier: "free", bg: "#c4b5fd", body: "#7c3aed", ear: "#4c1d95", led: "#fcff52" },
  { id: "menta", tier: "free", bg: "#a7f3d0", body: "#0f766e", ear: "#134e4a", led: "#fde68a" },
  { id: "coral", tier: "free", bg: "#fecdd3", body: "#e11d48", ear: "#881337", led: "#fef08a" },
  { id: "cielo", tier: "free", bg: "#bae6fd", body: "#1d4ed8", ear: "#1e3a8a", led: "#fde047" },
  { id: "limon", tier: "free", bg: "#fef9c3", body: "#ca8a04", ear: "#713f12", led: "#ffffff" },

  // ---- Monedas: accesorios de viajero ----
  { id: "explorador", tier: "coins", price: 40, bg: "#fde68a", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "safari" },
  { id: "aviador", tier: "coins", price: 40, bg: "#bfdbfe", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "aviator" },
  { id: "montanista", tier: "coins", price: 50, bg: "#e0f2fe", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "beanie" },
  { id: "marinero", tier: "coins", price: 50, bg: "#93c5fd", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "sailor" },
  { id: "vueltiao", tier: "coins", price: 60, bg: "#fed7aa", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "vueltiao" },
  { id: "astronauta", tier: "coins", price: 80, bg: "#1e1b4b", body: "#f1f5f9", ear: "#94a3b8", led: "#38bdf8", extra: "astronaut" },

  // ---- Pago directo: ediciones premium ----
  { id: "oro", tier: "paid", price: 0.5, slot: 1, bg: "#2e1065", body: "#eab308", ear: "#a16207", led: "#ffffff", extra: "gold" },
  { id: "galaxia", tier: "paid", price: 0.5, slot: 2, bg: "#020617", body: "#1e1b4b", ear: "#6d28d9", led: "#f0abfc", extra: "galaxy" },
  { id: "neon", tier: "paid", price: 0.35, slot: 3, bg: "#0a0a0a", body: "#0a0a0a", ear: "#ec4899", led: "#22d3ee", extra: "neon" },
  { id: "diamante", tier: "paid", price: 0.75, slot: 4, bg: "#0c4a6e", body: "#a5f3fc", ear: "#0891b2", led: "#ffffff", extra: "diamond" },

  // ---- Ganadas: no se venden ----
  { id: "viajero", tier: "earned", earn: "pass", bg: "#fdeec8", body: "#12102b", ear: "#8b5cf6", led: "#fcff52", extra: "traveler" },
  { id: "fuego", tier: "earned", earn: "streak30", bg: "#7c2d12", body: "#12102b", ear: "#f97316", led: "#fb923c", extra: "flame" },
  { id: "campeon", tier: "earned", earn: "champion", bg: "#4c1d95", body: "#12102b", ear: "#fcff52", led: "#fcff52", extra: "crown" },
];

export const DEFAULT_AVATAR = "clasico";

const FREE_IDS = AVATARS.filter((a) => a.tier === "free").map((a) => a.id);

/** Foto gratis "de nacimiento" de cada jugador: al azar pero fija (hash del
 *  id), así todos tienen foto desde el primer día y siempre la misma, en su
 *  teléfono y en el de los demás, sin guardar nada en la base. */
export function defaultAvatarFor(id: string | null | undefined): string {
  const key = (id ?? "").toLowerCase();
  if (!key) return DEFAULT_AVATAR;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return FREE_IDS[(h >>> 0) % FREE_IDS.length];
}

export function getAvatar(id: string | null | undefined): AvatarDef {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0];
}
