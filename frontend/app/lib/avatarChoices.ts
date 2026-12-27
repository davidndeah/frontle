// ============================================================
//  Frontle — Qué foto de perfil eligió cada jugador (para los rankings)
//
//  Módulo hoja y liviano: lo usa `PlayerAvatar` en cada fila de ranking, así
//  que no puede arrastrar viem ni nada pesado. Junta en UNA consulta todas
//  las filas que se pintan a la vez (lote por microtarea) y guarda en caché
//  lo ya pedido. Sin foto elegida, cada jugador lleva su foto gratis "de
//  nacimiento" (defaultAvatarFor): todos tienen foto.
// ============================================================

import { useEffect, useState } from "react";
import { defaultAvatarFor } from "./avatars";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// id (minúsculas) → avatar elegido, o null si no eligió ninguno.
const cache = new Map<string, string | null>();
const listeners = new Map<string, Set<(v: string | null) => void>>();
let queue = new Set<string>();
let scheduled = false;

function emit(id: string, v: string | null) {
  cache.set(id, v);
  listeners.get(id)?.forEach((fn) => fn(v));
}

async function flush() {
  scheduled = false;
  const ids = [...queue];
  queue = new Set();
  if (!ids.length || !SUPA_URL || !SUPA_KEY) return;
  // Trozos de 80 para no pasarse del largo de URL.
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    try {
      const r = await fetch(
        `${SUPA_URL}/rest/v1/player_avatar_choice?player_id=in.(${part.join(",")})&select=player_id,avatar_id`,
        { headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` } }
      );
      const rows = (await r.json()) as { player_id: string; avatar_id: string }[];
      const got = new Map((Array.isArray(rows) ? rows : []).map((x) => [x.player_id, x.avatar_id]));
      part.forEach((id) => emit(id, got.get(id) ?? null));
    } catch {
      // Sin red: foto de nacimiento por ahora (sin guardar en caché, así se
      // reintenta en la próxima carga).
      part.forEach((id) => {
        cache.delete(id);
        listeners.get(id)?.forEach((fn) => fn(null));
      });
    }
  }
}

function request(id: string) {
  if (cache.has(id) || queue.has(id)) return;
  queue.add(id);
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(() => void flush());
  }
}

/** La foto propia cambió (compra o elección): avisar a todas las filas. */
export function setLocalChoice(id: string, avatar: string | null) {
  emit(id.toLowerCase(), avatar);
}

/** Foto que se muestra de `id`: la elegida o, si no eligió, la de nacimiento.
 *  null solo mientras carga (para no parpadear de la gratis a la comprada). */
export function useShownAvatar(id: string | null | undefined): string | null {
  const key = (id ?? "").toLowerCase();
  const valid = /^0x[0-9a-f]{40}$/.test(key);
  const chosen = useAvatarChoice(id);
  const [loaded, setLoaded] = useState(() => cache.has(key));
  useEffect(() => {
    if (!valid || cache.has(key)) {
      setLoaded(true);
      return;
    }
    setLoaded(false);
    const done = () => setLoaded(true);
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(done);
    return () => {
      set!.delete(done);
    };
  }, [key, valid]);
  if (!key) return null;
  if (!valid) return defaultAvatarFor(key);
  return chosen ?? (loaded ? defaultAvatarFor(key) : null);
}

/** Foto elegida por `id`, o null (aún cargando o sin elegir). */
export function useAvatarChoice(id: string | null | undefined): string | null {
  const key = (id ?? "").toLowerCase();
  const valid = /^0x[0-9a-f]{40}$/.test(key);
  const [v, setV] = useState<string | null>(valid ? cache.get(key) ?? null : null);
  useEffect(() => {
    if (!valid) return;
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(setV);
    setV(cache.get(key) ?? null);
    request(key);
    return () => {
      set!.delete(setV);
    };
  }, [key, valid]);
  return valid ? v : null;
}
