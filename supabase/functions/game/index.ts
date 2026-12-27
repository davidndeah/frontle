// ============================================================
//  Frontle — Edge Function "game": el reto diario corre en el servidor
//
//  Acciones (POST JSON, con la clave pública como el resto de la app):
//
//   · {action:"preview"}
//       Lo que el inicio enseña ANTES de jugar, sin revelar países: por
//       nivel, cuántos intermedios pide y el continente de origen/destino.
//
//   · {action:"start", player, level, paymentTx?}
//       Abre (o retoma) la partida del jugador en ese nivel y le revela el
//       reto. La hora de inicio la fija el SERVIDOR. Reglas:
//         - partida abierta en ese nivel → se retoma (mismo inicio);
//         - primer nivel del día → gratis;
//         - otro nivel o un reintento → exige `paymentTx`: un USDT.transfer
//           de ESA wallet a la tesorería de al menos 0.10, de las últimas 2 h
//           y no usado antes.
//
//   · {action:"finish", sessionId, chain, pauses?, countryCode?, name?}
//       Revalida la cadena contra el grafo (misma regla que el cliente),
//       calcula el tiempo con su reloj (fin − inicio − pausas − entrada
//       animada, ver INTRO_MS) y escribe la
//       marca en `scores`. Rechaza < 2 s (igual que el check scores_min_time).
//       `pauses` = [{tx, ms}]: el reloj se para mientras se confirma el pago
//       de una pista; solo se descuenta si `tx` es un pago real de esa wallet
//       hecho DURANTE la partida, y como mucho PAUSE_MAX_MS por pago.
//
//       Al cerrar también otorga el XP del diario (nivel, estrellas, sin
//       pistas, racha e hito de racha). `usedHints` lo declara el cliente; una
//       pausa por pista pagada lo fuerza a true.
//
//   · {action:"xp_start", player, source} → {roundId | null, remaining}
//   · {action:"xp_finish", roundId, proof?} → {xp, remaining}
//       Rondas de los modos libres (quiz_flag, quiz_outline, practice,
//       region): XP solo dentro del tope diario y con un tiempo mínimo entre
//       abrir y cerrar. Práctica manda {start, end, chain} y se revalida.
//       Ver la migración 0025.
//
//   · {action:"duel_*", player, secret, …}
//       Duelos 1 contra 1 (migración 0033). Ver duels.ts.
//
//   · {action:"claim_secret" | "recover_secret", …}
//       Identidad del dispositivo (el secret de gasto). Ver identity.ts.
//
//   · {action:"video_code", player, secret, code} → {coins} | {error}
//       Canje del código que sale en los videos de YouTube (migración 0037).
//
//   · {action:"rush_status" | "rush_start" | "rush_answer", …}
//       Flag Rush: 10 banderas por ventana de 8 h (migración 0034). Ver rush.ts.
//
//  El reto sale de crypto.getRandomValues: ya no hay semilla pública con la
//  que conocerlo de antemano. Ver _shared/engine.ts y la migración 0023.
// ============================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createPublicClient, http, parseAbiItem, decodeEventLog } from "https://esm.sh/viem@2.21.0";
import { celo } from "https://esm.sh/viem@2.21.0/chains";
import data from "../_shared/engine-data.json" with { type: "json" };
import { makeEngine, LEVELS, type Level, type EngineData } from "../_shared/engine.ts";
import { makeDuels } from "./duels.ts";
import flagsData from "../_shared/flags-data.json" with { type: "json" };
import type { Flag } from "./rush-core.ts";
import { flagcdnImages, makeRush, supabaseStore } from "./rush.ts";
import { makeIdentity, sha256Hex, type ProofTx } from "./identity.ts";

const E = makeEngine(data as EngineData);

const USDT = "0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e";
const TREASURY = "0x54e83c8d7b7a77cbf0a2842c1a82d51be8814dd0";
const EXTRA_PRICE = 100_000n; // 0.10 USDT (6 dec)
const PAYMENT_MAX_AGE_S = 2 * 3600;
// Espera del recibo de un pago recién confirmado (ver verifyPayment).
const RECEIPT_TRIES = 6;
const RECEIPT_WAIT_MS = 1000;
const MIN_TIME_MS = 2000;
const MAX_SESSIONS_PER_DAY = 40;
const HINT_MIN_PRICE = 50_000n; // 0.05 USDT: la pista más barata
const PAUSE_MAX_MS = 90_000;
// Entrada animada del reto (el globo): desde INTRO_FROM el reloj arranca
// INTRO_MS después de abrir la partida, que es lo que dura la animación más
// el viaje de la respuesta. Es fijo e igual para todos —no lo declara el
// cliente—, así que no se puede inflar. Empieza en un día entero para que
// todas las marcas de un mismo día se midan igual.
const INTRO_FROM = 20261117;
const INTRO_MS = 4500;
const introMs = (day: number) => (day >= INTRO_FROM ? INTRO_MS : 0);
// XP del reto diario (mismos valores que el check xp_shape de 0008).
const XP_DAILY: Record<Level, number> = { easy: 10, medium: 20, hard: 30 };
const STREAK_MILESTONES = [7, 30, 100];
// Modos libres: tope diario de rondas con XP, XP por ronda y tiempo mínimo
// de una ronda real (medido con el reloj del servidor).
const XP_ROUNDS: Record<string, { cap: number; xp: number; minMs: number }> = {
  quiz_flag: { cap: 5, xp: 2, minMs: 1500 },
  quiz_outline: { cap: 5, xp: 2, minMs: 1500 },
  practice: { cap: 3, xp: 5, minMs: 3000 },
  region: { cap: 1, xp: 10, minMs: 5000 },
};
const XP_ROUNDS_PER_DAY = 200; // rondas abiertas por jugador y día (anti-spam)
// Rondas pagadas con monedas que también dan XP, por modo y día, una vez
// agotado el tope gratis (0028). Pasado esto se juega pagando, sin XP.
const XP_PAID_ROUNDS = 3;
// Monedas por canjear el código de un video (mismo valor que coin_shape, 0037).
const VIDEO_CODE_COINS = 5;
const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // El navegador reusa el preflight del `start` para el `finish`: sin esto, el
  // envío de la cadena pagaba un viaje de ida y vuelta extra con el reloj andando.
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

function utcDay(d = new Date()): number {
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

function rand(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const chain = createPublicClient({ chain: celo, transport: http(Deno.env.get("CELO_RPC_URL") || "https://forno.celo.org") });

// Reto del (día, nivel): lo crea la primera petición; las demás leen el mismo.
async function getChallenge(day: number, level: Level) {
  const sel = () =>
    supabase.from("daily_challenges").select("start_country, end_country, optimal").eq("day", day).eq("level", level).maybeSingle();
  let { data: row, error } = await sel();
  if (error) throw error;
  if (!row) {
    const c = E.generate(level, rand);
    const ins = await supabase
      .from("daily_challenges")
      .upsert(
        { day, level, start_country: c.start, end_country: c.end, optimal: c.optimal, path: c.path },
        { onConflict: "day,level", ignoreDuplicates: true },
      );
    if (ins.error) throw ins.error;
    ({ data: row, error } = await sel());
    if (error || !row) throw error ?? new Error("reto no disponible");
  }
  return { start: row.start_country as string, end: row.end_country as string, optimal: row.optimal as number };
}

// ¿`tx` es un pago de `player` a la tesorería por al menos `minValue`, hecho
// después de `notBeforeS` (segundos unix)? null = válido; si no, el motivo.
async function verifyPayment(tx: string, player: string, minValue: bigint, notBeforeS: number): Promise<string | null> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return "bad_tx";
  // El cliente llama apenas MiniPay confirma, y Forno va tras un balanceador:
  // el nodo que nos atiende puede no tener aún el recibo (~1 s después del
  // bloque). Antes eso salía como tx_not_found, el cliente tiraba el pago y
  // cobraba otra vez. Reintentar unos segundos antes de rendirse.
  let receipt: Awaited<ReturnType<typeof chain.getTransactionReceipt>> | null = null;
  let block: Awaited<ReturnType<typeof chain.getBlock>> | null = null;
  for (let i = 0; i < RECEIPT_TRIES && !block; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, RECEIPT_WAIT_MS));
    try {
      receipt = await chain.getTransactionReceipt({ hash: tx as `0x${string}` });
      block = await chain.getBlock({ blockNumber: receipt.blockNumber });
    } catch { /* todavía no está: otro intento */ }
  }
  if (!receipt || !block) return "tx_not_found";
  try {
    if (receipt.status !== "success") return "tx_failed";
    if (Number(block.timestamp) < notBeforeS) return "tx_too_old";
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== USDT) continue;
      try {
        const ev = decodeEventLog({ abi: [transferEvent], data: log.data, topics: log.topics });
        const { from, to, value } = ev.args as { from: string; to: string; value: bigint };
        if (from.toLowerCase() === player && to.toLowerCase() === TREASURY && value >= minValue) return null;
      } catch { /* otro evento */ }
    }
    return "tx_not_a_payment";
  } catch {
    return "tx_not_a_payment";
  }
}

// Inserta eventos de XP ignorando los ya otorgados (misma PK). Devuelve el
// XP realmente nuevo.
async function grantXp(player: string, day: number, events: { source: string; level?: string; seq?: number; xp: number }[]) {
  if (events.length === 0) return 0;
  const { data, error } = await supabase
    .from("xp_events")
    .upsert(
      events.map((e) => ({ player_id: player, day, source: e.source, level: e.level ?? "-", seq: e.seq ?? 1, xp: e.xp })),
      { onConflict: "player_id,day,source,level,seq", ignoreDuplicates: true },
    )
    .select("xp");
  if (error) throw error;
  return (data ?? []).reduce((s, r) => s + Number(r.xp), 0);
}

const handleDuel = makeDuels(supabase, E, rand);

function isoDay(day: number): string {
  const s = String(day);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

// XP del reto diario resuelto: nivel + estrellas + sin pistas + racha del día
// y, si la racha que termina hoy acaba de llegar a 7/30/100, su hito.
async function grantDailyXp(player: string, day: number, level: Level, countries: number, optimal: number, usedHints: boolean) {
  const ev: { source: string; level?: string; xp: number }[] = [
    { source: "daily", level, xp: XP_DAILY[level] },
    { source: "streak_day", xp: 5 },
  ];
  if (countries <= optimal) ev.push({ source: "stars", level, xp: 10 });
  else if (countries === optimal + 1) ev.push({ source: "stars", level, xp: 5 });
  if (!usedHints) ev.push({ source: "nohints", level, xp: 5 });
  const { data: run } = await supabase.rpc("streak_run_ending", { p_player: player, p_end: isoDay(day) });
  if (STREAK_MILESTONES.includes(Number(run))) ev.push({ source: "streak_milestone", level: String(run), xp: 20 });
  return grantXp(player, day, ev);
}

const handleRush = makeRush({
  store: supabaseStore(supabase),
  flags: (flagsData as { flags: Flag[] }).flags,
  rand,
  image: flagcdnImages(),
});

const handleIdentity = makeIdentity({
  usdt: USDT,
  treasury: TREASURY,
  store: {
    async secretHash(player) {
      const { data, error } = await supabase.from("player_secrets").select("secret_hash").eq("player_id", player).maybeSingle();
      if (error) throw error;
      return (data?.secret_hash as string | undefined) ?? null;
    },
    async insertSecret(player, hash) {
      const { error } = await supabase
        .from("player_secrets")
        .upsert({ player_id: player, secret_hash: hash }, { onConflict: "player_id", ignoreDuplicates: true });
      if (error) throw error;
    },
    async setSecret(player, hash) {
      const { error } = await supabase
        .from("player_secrets")
        .upsert({ player_id: player, secret_hash: hash, updated_at: new Date().toISOString() }, { onConflict: "player_id" });
      if (error) throw error;
    },
    async claimsFromIp(ipHash, sinceIso) {
      const { count, error } = await supabase
        .from("secret_claims")
        .select("*", { count: "exact", head: true })
        .eq("ip_hash", ipHash)
        .gte("created_at", sinceIso);
      if (error) throw error;
      return count ?? 0;
    },
    async logClaim(ipHash, player) {
      const { error } = await supabase.from("secret_claims").insert({ ip_hash: ipHash, player_id: player });
      if (error) throw error;
    },
    async useProof(tx, player) {
      const { error } = await supabase.from("secret_proofs").insert({ tx, player_id: player });
      if (!error) return true;
      if (String(error.code) === "23505") return false;
      throw error;
    },
  },
  async readTx(hash): Promise<ProofTx | null> {
    try {
      const h = hash as `0x${string}`;
      const [tx, receipt] = await Promise.all([chain.getTransaction({ hash: h }), chain.getTransactionReceipt({ hash: h })]);
      const block = await chain.getBlock({ blockNumber: receipt.blockNumber });
      return { from: tx.from, to: tx.to ?? null, input: tx.input, success: receipt.status === "success", timestampS: Number(block.timestamp) };
    } catch {
      return null;
    }
  },
});

// IP del cliente, resumida: solo sirve para el tope de registros de secret.
async function ipHashOf(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
  return (await sha256Hex(`frontle-ip:${ip}`)).slice(0, 32);
}

Deno.serve(async (req) => {
  // El reloj del reto se para cuando LLEGA el envío, no cuando termina de
  // procesarse: las consultas y la verificación de pagos de pistas (hasta
  // varios segundos si el RPC va lento) no son tiempo del jugador.
  const arrivedMs = Date.now();
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");

    if (action === "preview") {
      const day = utcDay();
      const levels: Record<string, unknown> = {};
      for (const lv of LEVELS) {
        const c = await getChallenge(day, lv);
        levels[lv] = { optimal: c.optimal, startContinent: E.continentOf(c.start), endContinent: E.continentOf(c.end) };
      }
      return json({ ok: true, day, levels });
    }

    if (action === "start") {
      const player = String(body.player ?? "").toLowerCase();
      const level = String(body.level ?? "") as Level;
      if (!/^0x[0-9a-f]{40}$/.test(player)) return json({ ok: false, error: "bad_player" }, 400);
      if (!LEVELS.includes(level)) return json({ ok: false, error: "bad_level" }, 400);
      const day = utcDay();

      const { data: sessions, error } = await supabase
        .from("game_sessions")
        .select("id, level, started_at, finished_at")
        .eq("player_id", player)
        .eq("day", day)
        .order("started_at", { ascending: true });
      if (error) throw error;
      const challenge = await getChallenge(day, level);
      const reveal = (id: string, startedAt: string) =>
        json({ ok: true, sessionId: id, day, level, challenge, startedAt, serverNow: new Date().toISOString(), introMs: introMs(day) });

      const open = (sessions ?? []).find((s) => s.level === level && !s.finished_at);
      if (open) return reveal(open.id, open.started_at);
      if ((sessions ?? []).length >= MAX_SESSIONS_PER_DAY) return json({ ok: false, error: "too_many_sessions" }, 429);

      // Gratis solo la primera partida del día; el resto (otro nivel o
      // reintento) necesita un pago propio y sin usar.
      const needsPayment = (sessions ?? []).length > 0;
      let paidTx: string | null = null;
      if (needsPayment) {
        const tx = String(body.paymentTx ?? "").toLowerCase();
        if (!tx) return json({ ok: false, error: "payment_required" }, 402);
        const why = await verifyPayment(tx, player, EXTRA_PRICE, Date.now() / 1000 - PAYMENT_MAX_AGE_S);
        if (why) return json({ ok: false, error: why }, 402);
        paidTx = tx;
      }
      const { data: created, error: insErr } = await supabase
        .from("game_sessions")
        .insert({ player_id: player, day, level, paid_tx: paidTx })
        .select("id, started_at")
        .single();
      if (insErr) {
        // unique(paid_tx): ese pago ya habilitó otra partida.
        if (String(insErr.code) === "23505") return json({ ok: false, error: "payment_used" }, 402);
        throw insErr;
      }
      return reveal(created.id, created.started_at);
    }

    if (action === "finish") {
      const id = String(body.sessionId ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_session" }, 400);
      const { data: s, error } = await supabase
        .from("game_sessions")
        .select("id, player_id, day, level, started_at, finished_at, countries, time_ms")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!s) return json({ ok: false, error: "bad_session" }, 404);
      // Idempotente: reenviar el cierre devuelve el mismo resultado.
      if (s.finished_at) return json({ ok: true, countries: s.countries, timeMs: s.time_ms, already: true });

      const c = await getChallenge(s.day, s.level as Level);
      const chainIn: string[] = Array.isArray(body.chain) ? body.chain.map(String) : [];
      const r = E.replay(c.start, c.end, chainIn);
      if (!r.ok) return json({ ok: false, error: r.reason }, 422);
      // Pausas por pago de pistas: solo pagos reales de esta wallet hechos
      // durante la partida, cada uno una vez y con tope.
      const startedMs = new Date(s.started_at).getTime();
      let pausedMs = 0;
      const seenTx = new Set<string>();
      for (const p of Array.isArray(body.pauses) ? body.pauses.slice(0, 5) : []) {
        const tx = String(p?.tx ?? "").toLowerCase();
        const ms = Math.max(0, Math.min(Number(p?.ms) || 0, PAUSE_MAX_MS));
        if (!tx || seenTx.has(tx) || ms === 0) continue;
        seenTx.add(tx);
        if (!(await verifyPayment(tx, s.player_id, HINT_MIN_PRICE, startedMs / 1000 - 5))) pausedMs += ms;
      }
      const timeMs = arrivedMs - startedMs - pausedMs - introMs(s.day);
      if (timeMs < MIN_TIME_MS) return json({ ok: false, error: "too_fast" }, 422);

      // Cerrar primero (si dos cierres llegan a la vez, solo uno escribe).
      const { data: closed, error: upErr } = await supabase
        .from("game_sessions")
        .update({ finished_at: new Date().toISOString(), chain: chainIn, countries: r.countries, time_ms: timeMs })
        .eq("id", id)
        .is("finished_at", null)
        .select("id");
      if (upErr) throw upErr;
      if (!closed || closed.length === 0) return json({ ok: true, countries: r.countries, timeMs, already: true });

      const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 16) : null;
      const cc = typeof body.countryCode === "string" && /^[A-Z]{2}$/.test(body.countryCode) ? body.countryCode : "";
      const { error: scErr } = await supabase.from("scores").insert({
        day: s.day,
        countries: r.countries,
        time_ms: timeMs,
        country_code: cc,
        player_id: s.player_id,
        level: s.level,
        name,
      });
      if (scErr) throw scErr;
      // XP del diario: aquí y no en el cliente. Una pista pagada (pausa
      // enviada) cuenta como pista aunque el cliente diga lo contrario.
      const usedHints = body.usedHints === true || seenTx.size > 0;
      let xp = 0;
      try {
        xp = await grantDailyXp(s.player_id, s.day, s.level as Level, r.countries, c.optimal, usedHints);
      } catch (e) {
        console.error("[game] XP del diario:", e); // la marca ya está; el XP no la tumba
      }
      // Bono de regreso (migración 0039): +5 🪙 a quien vuelve al día
      // siguiente de su primer reto. 'tomorrow' = primer día: el cliente le
      // promete el bono. Igual que el XP, un fallo aquí no tumba la marca.
      // Pase de bienvenida (0040): el cliente que lo conoce manda pass:true y
      // recibe el sello en vez del bono de regreso (el sello 2 ya lo incluye).
      // Un cliente sin pase (main) sigue con el bono de regreso.
      let returnBonus = "no";
      let pass: unknown = null;
      try {
        if (body.pass === true) {
          const { data: ps, error: psErr } = await supabase.rpc("grant_pass_stamp", { p_player: s.player_id, p_day: s.day });
          if (psErr) throw psErr;
          pass = ps ?? null;
        } else {
          const { data: rb, error: rbErr } = await supabase.rpc("grant_return_bonus", { p_player: s.player_id, p_day: s.day });
          if (rbErr) throw rbErr;
          returnBonus = String(rb ?? "no");
        }
      } catch (e) {
        console.error("[game] bono de regreso / pase:", e);
      }
      return json({ ok: true, countries: r.countries, timeMs, optimal: c.optimal, xp, returnBonus, pass });
    }

    if (action === "xp_start") {
      // Abre una ronda de un modo libre. Gratis mientras quede tope gratis.
      // Con `paid: true` (y el tope gratis agotado) cobra la ronda con monedas
      // y esa ronda también da XP, hasta XP_PAID_ROUNDS por modo y día (0028).
      // Sin cupo de ninguno de los dos, no hay ronda: se juega sin XP.
      const player = String(body.player ?? "").toLowerCase();
      const source = String(body.source ?? "");
      const paid = body.paid === true;
      if (!/^0x[0-9a-f]{40}$/.test(player)) return json({ ok: false, error: "bad_player" }, 400);
      const cfg = XP_ROUNDS[source];
      if (!cfg) return json({ ok: false, error: "bad_source" }, 400);
      const day = utcDay();
      const { count: got } = await supabase
        .from("xp_events")
        .select("seq", { count: "exact", head: true })
        .eq("player_id", player).eq("day", day).eq("source", source);
      const used = got ?? 0;
      const remaining = Math.max(0, cfg.cap - used);
      if (!paid && remaining === 0) return json({ ok: true, roundId: null, remaining: 0, used });
      if (paid && remaining > 0) return json({ ok: false, error: "free_left", remaining, used });
      if (paid && used >= cfg.cap + XP_PAID_ROUNDS) return json({ ok: false, error: "paid_exhausted", remaining: 0, used });
      const { count: opened } = await supabase
        .from("xp_rounds")
        .select("id", { count: "exact", head: true })
        .eq("player_id", player).eq("day", day);
      if ((opened ?? 0) >= XP_ROUNDS_PER_DAY) return json({ ok: false, error: "too_many_rounds" }, 429);
      const { data: round, error: rErr } = await supabase
        .from("xp_rounds")
        .insert({ player_id: player, day, source, paid })
        .select("id")
        .single();
      if (rErr) throw rErr;
      if (paid) {
        // Mismo cobro que la app (identidad por secreto, precio fijo en el
        // servidor, saldo nunca negativo). Si falla, la ronda no existe.
        const { error: sErr } = await supabase.rpc("spend_coins", {
          p_player: player,
          p_secret: String(body.secret ?? ""),
          p_kind: "spend_attempt",
          p_ref: `xp:${round.id}`,
        });
        if (sErr) {
          await supabase.from("xp_rounds").delete().eq("id", round.id);
          if (sErr.code === "P0001") return json({ ok: false, error: "insufficient" }, 402);
          if (sErr.code === "P0002") return json({ ok: false, error: "identity" }, 403);
          throw sErr;
        }
      }
      return json({ ok: true, roundId: round.id, remaining, used });
    }

    if (action === "xp_finish") {
      // Cierra la ronda y otorga su XP si pasó el tiempo mínimo y queda cupo.
      // Práctica: además la cadena tiene que resolver el reto que se jugó.
      const id = String(body.roundId ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_round" }, 400);
      const { data: rd, error: rdErr } = await supabase
        .from("xp_rounds")
        .select("id, player_id, day, source, paid, started_at, finished_at")
        .eq("id", id)
        .maybeSingle();
      if (rdErr) throw rdErr;
      if (!rd || rd.finished_at) return json({ ok: false, error: "bad_round" }, 404);
      const cfg = XP_ROUNDS[rd.source];
      if (Date.now() - new Date(rd.started_at).getTime() < cfg.minMs) return json({ ok: false, error: "too_fast" }, 422);
      if (rd.source === "practice") {
        const p = body.proof ?? {};
        const start = String(p.start ?? ""), end = String(p.end ?? "");
        const path = E.shortestPath(start, end); // null si algún país no existe
        if (!path || path.length < 3) return json({ ok: false, error: "bad_challenge" }, 422);
        const rp = E.replay(start, end, Array.isArray(p.chain) ? p.chain.map(String) : []);
        if (!rp.ok) return json({ ok: false, error: rp.reason }, 422);
      }
      const { data: closed } = await supabase
        .from("xp_rounds")
        .update({ finished_at: new Date().toISOString() })
        .eq("id", id)
        .is("finished_at", null)
        .select("id");
      if (!closed || closed.length === 0) return json({ ok: false, error: "bad_round" }, 404);
      // Siguiente seq libre del día; si dos rondas cierran a la vez, la que
      // choque con la PK prueba el siguiente. Una ronda gratis solo llega al
      // tope gratis; una pagada, hasta el tope gratis + XP_PAID_ROUNDS.
      const limit = rd.paid ? cfg.cap + XP_PAID_ROUNDS : cfg.cap;
      for (let attempt = 0; attempt < 3; attempt++) {
        const { count: got } = await supabase
          .from("xp_events")
          .select("seq", { count: "exact", head: true })
          .eq("player_id", rd.player_id).eq("day", rd.day).eq("source", rd.source);
        const seq = (got ?? 0) + 1;
        if (seq > limit) return json({ ok: true, xp: 0, remaining: 0, used: got ?? 0 });
        const xp = await grantXp(rd.player_id, rd.day, [{ source: rd.source, seq, xp: cfg.xp }]);
        if (xp > 0) return json({ ok: true, xp, remaining: Math.max(0, cfg.cap - seq), used: seq });
      }
      return json({ ok: true, xp: 0, remaining: 0 });
    }

    if (action === "video_code") {
      // Código de un video de YouTube → 5 🪙. Todas las reglas (una vez por
      // código, una por día, tope de fallos, sanciones) viven en la función
      // SQL claim_video_code de la migración 0037; aquí solo se traduce.
      const { data: status, error: vErr } = await supabase.rpc("claim_video_code", {
        p_player: String(body.player ?? "").toLowerCase(),
        p_secret: String(body.secret ?? ""),
        p_code: String(body.code ?? "").slice(0, 40),
      });
      if (vErr) throw vErr;
      if (status === "ok") return json({ ok: true, coins: VIDEO_CODE_COINS });
      return json({ ok: false, error: String(status) }, status === "identity" ? 403 : 422);
    }

    const identity = await handleIdentity(action, body, await ipHashOf(req));
    if (identity) return json(identity.body, identity.status);

    const rush = await handleRush(action, body);
    if (rush) return json(rush.body, rush.status);

    const duel = await handleDuel(action, body);
    if (duel) return json(duel.body, duel.status);

    return json({ ok: false, error: "bad_action" }, 400);
  } catch (err) {
    return json({ ok: false, error: String((err as Error)?.message ?? err) }, 500);
  }
});
