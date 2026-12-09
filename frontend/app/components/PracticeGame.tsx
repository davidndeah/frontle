"use client";

// ============================================================
//  PracticeGame — modo práctica (pestaña Aprender).
//  Juego mundial infinito, SIN premios ni pot: retos aleatorios uno
//  tras otro. Ayuda a aprender: contornos de TODOS los países visibles
//  y pistas GRATIS y progresivas (silueta → inicial → nombre). No hay
//  cronómetro competitivo ni ranking; es puro entrenamiento.
// ============================================================

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  randomChallenge,
  tryGuess,
  nextHintCountry,
  type PlayState,
  type Status,
  type Difficulty,
} from "../lib/game";
import { getCountry } from "../lib/countries";
import { countryName, resolveLocalized, suggestLocalized, type Locale } from "../lib/i18n";
import type { ReactNode } from "react";
import { useTr } from "../lib/useTr";
import { useEstetica } from "../lib/estetica";
import { Ico, BackChip } from "./icons/Icon3D";
import { formatTime } from "../lib/ranking";
import WorldMap from "./WorldMap";
import ScoreCard from "./ScoreCard";
import PrecisionStars from "./PrecisionStars";
import { sfxGood, sfxLateral, sfxFar, sfxInvalid, sfxWin } from "../lib/sfx";
import type { BordyMood } from "./Bordy";
import Coachmarks from "./Coachmarks";
import LevelSelect from "./LevelSelect";
import { markModeCoachSeen, modeCoachSeen } from "../lib/onboarding";
import { winMood, greenGuessMood } from "../lib/streakMood";
import { awardPracticeSolve, beginXpRound, buyXpRound, freeRoundsLeft, hasLeagueIdentity, paidXpRoundsLeft, ROUND_XP } from "../lib/xp";
import { COIN_COSTS, spendCoins } from "../lib/coins";
import CoinShop from "./CoinShop";
import CoinSpendNotice, { routeSpendFailure, type SpendIssue } from "./CoinSpendNotice";
import XpGainPopup, { useXpWin } from "./XpGainPopup";
import GlobeLoader from "./GlobeLoader";
import { SITE_HOST } from "../lib/site";

// Bandera de país (SVG de flagcdn), igual que el juego principal.
function CFlag({ name, size = 28 }: { name: string; size?: number }) {
  const c = getCountry(name);
  if (!c) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`https://flagcdn.com/${c.code.toLowerCase()}.svg`} alt="" style={{ width: size, height: "auto", borderRadius: 3 }} />;
}

const CHIP: Record<Status, string> = {
  start: "border-cyan-400/50 text-cyan-100",
  end: "border-fuchsia-400/50 text-fuchsia-100",
  green: "border-emerald-400/50 text-emerald-100",
  yellow: "border-yellow-400/50 text-yellow-100",
  red: "border-rose-400/50 text-rose-100",
};

export default function PracticeGame({
  locale, onExit, reactBordy, coachSignal = 0, dailyStreak = 0, onDuel,
}: {
  locale: Locale; onExit: () => void;
  /** Bordy vive en page.tsx (FAB fijo, global); este modo solo le avisa qué sintió. */
  reactBordy?: (m: BordyMood) => void;
  /** Nonce: cuando cambia, el menú de Bordy pide reproducir el tutorial. */
  coachSignal?: number;
  /** Racha de días jugados (lib/streak.ts): activa, cualquier victoria festeja "racha". */
  dailyStreak?: number;
  /** Atajo a Duelos ("Reta a un amigo"): la entrada principal es el modo, en Jugar. */
  onDuel?: () => void;
}) {
  const tr = useTr(locale);
  const { nueva } = useEstetica();
  const [state, setState] = useState<PlayState | null>(null);
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  // Dificultad elegible (UX-5) + las 3 pistas del reto diario, gratis:
  const [level, setLevel] = useState<Difficulty>("easy");
  // Nivel con el que se generó la ronda EN CURSO (ver el bloque de dificultad).
  const [roundLevel, setRoundLevel] = useState<Difficulty>("easy");
  const [showInitial, setShowInitial] = useState(false);
  const [showNextSil, setShowNextSil] = useState(false);
  const [round, setRound] = useState(0);
  // Rondas ganadas SEGUIDAS en esta sesión (Práctica es repetible vía "otra
  // ronda"): la 1ª es acierto, la 2ª en adelante es racha — ver lib/streakMood.
  const [roundsWon, setRoundsWon] = useState(0);
  const startRef = useRef(0);
  // Tienda de monedas: se abre cuando una pista no alcanza el saldo.
  const [shopOpen, setShopOpen] = useState(false);
  // Gasto fallido que no es falta de saldo (otro dispositivo, red): se explica aparte.
  const [spendIssue, setSpendIssue] = useState<SpendIssue | null>(null);
  async function paidHint(already: boolean, apply: () => void) {
    if (already) return;
    const r = await spendCoins("spend_hint", "practice");
    if (r === "ok") { apply(); reactBordy?.("pensando"); }
    else { const k = routeSpendFailure(r); if (k === "shop") setShopOpen(true); else setSpendIssue(k); }
  }
  // Aviso de XP + puesto en la liga al resolver.
  const { win, celebrate, close: closeWin } = useXpWin();
  // Rondas con XP que quedan hoy; después, la ronda extra se paga.
  const freeLeft = freeRoundsLeft("practice");
  // Tras las gratis, hasta PAID_XP_ROUNDS rondas pagadas que también dan XP.
  const paidLeft = paidXpRoundsLeft("practice");
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  async function playAgain() {
    if (freeLeft > 0) { newRound(); return; }
    if (paidLeft > 0) {
      const b = await buyXpRound("practice");
      if (b === "ok" || b === "free") { newRound(); return; }
      if (b === "insufficient" || b === "identity") { const k = routeSpendFailure(b); if (k === "shop") setShopOpen(true); else setSpendIssue(k); return; }
      refresh();
      return;
    }
    const r = await spendCoins("spend_attempt", "practice");
    if (r === "ok") newRound();
    else { const k = routeSpendFailure(r); if (k === "shop") setShopOpen(true); else setSpendIssue(k); }
  }
  const inputRef = useRef<HTMLInputElement>(null);

  // Reto aleatorio nuevo (arranca en cliente para no romper la hidratación).
  function newRound(lv: Difficulty = level) {
    setRoundLevel(lv);
    setState({ challenge: randomChallenge(lv), chain: [], solved: false });
    setInput("");
    setMessage(null);
    setSuggestions([]);
    setShowInitial(false);
    setShowNextSil(false);
    startRef.current = Date.now();
    setElapsedMs(0);
    setRound((r) => r + 1);
    beginXpRound("practice"); // la ronda (y su reloj) se abre en el servidor
    setTimeout(() => inputRef.current?.focus(), 50);
  }
  // Pantalla previa: se elige la dificultad antes de la primera ronda (como
  // el reto diario). Antes Práctica arrancaba sola al montar, en "fácil".
  const [started, setStarted] = useState(false);
  // Recorrido de bienvenida del modo (1 vez). Se dispara al empezar, no al
  // montar: señala elementos del tablero, que aún no existen en la previa.
  const [coach, setCoach] = useState(false);

  function begin() {
    newRound(level);
    setStarted(true);
    if (!modeCoachSeen("practice")) setCoach(true);
  }

  // Reproducir el tutorial a pedido del menú de Bordy (ver CountryQuizGame).
  const lastSignal = useRef(coachSignal);
  useEffect(() => {
    if (coachSignal !== lastSignal.current) {
      lastSignal.current = coachSignal;
      if (started && state && !state.solved) setCoach(true);
    }
  }, [coachSignal, started, state]);

  useEffect(() => {
    setSuggestions(input.length >= 2 ? suggestLocalized(input, locale) : []);
  }, [input, locale]);

  useEffect(() => {
    if (!state || state.solved) return;
    const id = setInterval(() => setElapsedMs(Date.now() - startRef.current), 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.solved, round]);

  const statusByCountry = useMemo(() => {
    if (!state) return {} as Record<string, Status>;
    const m: Record<string, Status> = { [state.challenge.start]: "start", [state.challenge.end]: "end" };
    for (const c of state.chain) m[c.country] = c.quality;
    return m;
  }, [state]);

  const hintCountry = useMemo(() => (state && (showInitial || showNextSil) ? nextHintCountry(state) : null), [state, showInitial, showNextSil]);

  function submit(value: string) {
    if (!state || state.solved) return;
    const canonical = resolveLocalized(value);
    const res = tryGuess(state, value, canonical);
    const localized = res.country ? countryName(res.country, locale) : "";
    setMessage({
      text: tr.feedback(res.reason, {
        country: localized,
        end: countryName(state.challenge.end, locale),
        quality: res.quality,
        input: res.input,
      }),
      ok: res.ok,
    });
    if (!res.ok) { sfxInvalid(); reactBordy?.("fallo"); }
    else if (res.solved) {
      sfxWin();
      reactBordy?.(winMood(dailyStreak, roundsWon));
      setRoundsWon((n) => n + 1);
    }
    else if (res.quality === "green") { sfxGood(); reactBordy?.(greenGuessMood(state.chain[state.chain.length - 1]?.quality)); }
    else if (res.quality === "yellow") { sfxLateral(); reactBordy?.("desvio"); }
    else if (res.quality === "red") { sfxFar(); reactBordy?.("fallo"); }

    if (res.ok && res.country && res.quality) {
      const chain = [...state.chain, { country: res.country, quality: res.quality }];
      const solved = res.solved;
      setState({ ...state, chain, solved });
      setShowInitial(false);
      setShowNextSil(false);
      if (solved) {
        setElapsedMs(Date.now() - startRef.current);
        // Liga v2: reto de práctica resuelto da XP (tope diario en el servidor).
        // El aviso espera al insert para mostrar el puesto ya actualizado.
        celebrate(awardPracticeSolve({ start: state.challenge.start, end: state.challenge.end, chain: chain.map((c) => c.country) }));
      }
    }
    setInput("");
    setSuggestions([]);
    inputRef.current?.focus();
  }

  // Pantalla previa: elegir dificultad antes de la primera ronda (como el diario).
  if (!started) {
    return (
      <div className="flex flex-col gap-5">
        <button onClick={onExit} className="flex items-center gap-2 text-sm text-neutral-300 active:scale-95 transition w-fit">
          <BackChip />
          <span className="font-display font-semibold"><Ico name="cap" emoji="🎓" size={18} /> {tr.practiceMode}</span>
        </button>
        <section className="panel p-5 flex flex-col items-center gap-4 text-center">
          <span className="text-5xl"><Ico name="cap" emoji="🎓" size={64} className="ico-float" /></span>
          <div>
            <h2 className="font-display text-xl font-bold text-white">{tr.practiceMode}</h2>
            <p className="text-xs text-neutral-300 mt-0.5">{tr.practiceFree}</p>
          </div>
          <LevelSelect tr={tr} level={level} onChange={setLevel} />
          <button onClick={begin} className="btn-3d font-display font-bold text-xl px-12 py-3 mt-1">
            {tr.play}
          </button>
        </section>
      </div>
    );
  }

  if (!state) {
    return <div className="py-10"><GlobeLoader label={tr.loadingMap} /></div>;
  }

  const { challenge } = state;
  const guessCount = state.chain.length;
  const optimal = challenge.optimal;
  const stars: 1 | 2 | 3 = guessCount <= optimal ? 3 : guessCount <= optimal + 1 ? 2 : 1;


  return (
    <div className="flex flex-col gap-4">
      {/* volver + ayuda */}
      <CoinShop tr={tr} open={shopOpen} onClose={() => setShopOpen(false)} />
      <CoinSpendNotice tr={tr} issue={spendIssue} onClose={() => setSpendIssue(null)} />
      <XpGainPopup tr={tr} win={win} onClose={closeWin} />
      <div className="flex items-center justify-between">
        <button onClick={onExit} className="flex items-center gap-2 text-sm text-neutral-300 active:scale-95 transition w-fit">
          <BackChip />
          <span className="font-display font-semibold"><Ico name="cap" emoji="🎓" size={18} /> {tr.practiceMode}</span>
        </button>
        <button
          onClick={() => setCoach(true)}
          aria-label={tr.coachReplay}
          title={tr.coachReplay}
          className="w-8 h-8 rounded-full bg-white/5 border border-lavender/25 text-neutral-300 active:scale-90 transition flex items-center justify-center"
        >
          ?
        </button>
      </div>

      {/* reto */}
      <section className="panel p-4">
        <p className="text-[10px] uppercase tracking-[0.2em] text-neutral-300 text-center mb-3">
          {tr.practiceFree}
        </p>
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 flex flex-col items-center text-center">
            <CFlag name={challenge.start} size={40} />
            <div className="text-sm font-semibold mt-1 text-cyan-300">{countryName(challenge.start, locale)}</div>
          </div>
          <div className="text-2xl text-neutral-400">→</div>
          <div className="flex-1 flex flex-col items-center text-center">
            <CFlag name={challenge.end} size={40} />
            <div className="text-sm font-semibold mt-1 text-fuchsia-300">{countryName(challenge.end, locale)}</div>
          </div>
        </div>
        <p className="text-center text-xs text-neutral-300 mt-3">{tr.optimal(optimal)}</p>
        {/* Dificultad. Mismo arreglo que en el quiz: NO rerollea la ronda en
            curso. Antes hacía newRound(lv), y aunque Práctica sea entrenamiento
            libre también otorga XP (awardPracticeSolve), así que el selector
            servía igual para saltar retos hasta dar con uno fácil. El nivel
            elegido entra en la siguiente ronda. */}
        <div id="practice-level" className="flex flex-col items-center gap-1.5 mt-3">
          <div className="flex justify-center gap-2">
            {(["easy", "medium", "hard"] as Difficulty[]).map((lv) => (
              <button
                key={lv}
                onClick={() => setLevel(lv)}
                className={`brutal-sm brutal-press rounded-lg px-3 py-1.5 text-xs font-semibold ${level === lv ? "bg-gold text-surface" : "bg-surface text-white"}`}
              >
                {tr.levels[lv]}
              </button>
            ))}
          </div>
          {level !== roundLevel && !state.solved && (
            <p className="text-[11px] text-neutral-400"><Ico name="retry" emoji="↻" size={12} /> {tr.quiz.levelNextRound}</p>
          )}
        </div>
      </section>

      {!state.solved && (
        <p className="text-center -my-1">
          <span className="inline-block text-lg font-mono font-bold bg-surface/60 border border-lavender/20 rounded-full px-4 py-1 tabular-nums">
            <Ico name="clock" emoji="🕒" size={16} /> {formatTime(elapsedMs)}
          </span>
        </p>
      )}

      {/* mapa con TODOS los contornos visibles (para aprender). Sigue montado
          bajo el velo mientras el tutorial está abierto, para no revelar el
          reto de fondo antes de que el jugador termine de leerlo. */}
      <div id="practice-map" className="relative">
        <WorldMap
          statusByCountry={statusByCountry}
          loadingLabel={tr.loadingMap}
          silhouettes={showNextSil && hintCountry ? [hintCountry] : []}
          showAllOutlines
          resetKey={`${challenge.start}->${challenge.end}`}
          controls={tr.a11y}
        />
        {coach && (
          <div className="absolute inset-0 rounded-2xl bg-panel flex items-center justify-center">
            <span className="text-6xl opacity-30" aria-hidden><Ico name="globe" emoji="🌍" size={72} /></span>
          </div>
        )}
      </div>

      {/* chips de la ruta */}
      <section className="flex flex-wrap justify-center gap-2">
        <PChip name={countryName(challenge.start, locale)} raw={challenge.start} kind="start" />
        {state.chain.map((c) => (
          <PChip key={c.country} name={countryName(c.country, locale)} raw={c.country} kind={c.quality} />
        ))}
        <PChip name={countryName(challenge.end, locale)} raw={challenge.end} kind="end" />
      </section>

      {state.solved ? (
        <section className="panel p-5 text-center">
          <div className="text-2xl font-black prism-text">{stars === 3 ? tr.winPerfect : tr.winNormal}</div>
          <PrecisionStars count={stars} label={tr.starsLabel(stars)} />
          <p className="text-neutral-200 mt-2">{tr.winText(guessCount, optimal, stars === 3)}</p>
          <div className="mt-4">
            <ScoreCard
              data={{
                modeLabel: tr.practiceMode,
                dateLabel: new Date().toLocaleDateString(locale),
                stars,
                squares: ["start", ...state.chain.map((c) => c.quality), "end"],
                stats: [tr.winText(guessCount, optimal, stars === 3), formatTime(elapsedMs)],
              }}
              shareText={`🌍 Frontle · ${tr.practiceMode}
${"⭐".repeat(stars)}
${SITE_HOST}`}
              label={tr.share}
              copiedLabel={tr.copied}
            />
          </div>
          <div className="flex flex-col gap-2 mt-4">
            <button onClick={() => void playAgain()} className="brutal-sm brutal-press rounded-xl bg-gold px-6 py-3 font-bold text-surface">
              <Ico name="retry" emoji="🔄" size={18} /> {freeLeft > 0 ? tr.practiceNextRound : paidLeft > 0 ? tr.replay.paidXp(COIN_COSTS.spend_attempt, ROUND_XP.practice) : tr.replay.paid(COIN_COSTS.spend_attempt)}
            </button>
            {/* Sin cuenta no hay rondas con XP: "te quedan 3 con XP" era falso. */}
            {hasLeagueIdentity() && (
              <p className="text-[11px] text-neutral-400">
                {freeLeft > 0 ? tr.replay.freeLeft(freeLeft) : paidLeft > 0 ? tr.replay.paidXpLeft(paidLeft) : tr.replay.paidNote}
              </p>
            )}
            {onDuel && (
              <button onClick={onDuel} className="brutal-sm brutal-press rounded-xl bg-[#38bdf8] px-6 py-3 font-bold text-[#082f49]">
                {nueva ? null : "⚔️ "}{tr.duels.practiceCta}
              </button>
            )}
            <button onClick={onExit} className="brutal-sm brutal-press rounded-xl bg-surface px-6 py-3 font-bold text-white">
              {tr.practiceExit}
            </button>
          </div>
        </section>
      ) : (
        <section className="relative flex flex-col gap-3">
          <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) submit(input); }} className="flex gap-2">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tr.placeholder}
              autoComplete="off"
              className="est-input flex-1 rounded-xl bg-base border border-lavender/30 px-4 py-3 text-base text-white outline-none focus:border-gold/70 transition"
            />
            <button type="submit" className="brutal-sm brutal-press rounded-xl bg-gold px-5 py-3 font-bold text-surface">OK</button>
          </form>

          {suggestions.length > 0 && (
            <ul className="absolute z-20 top-14 w-full rounded-xl bg-surface border border-lavender/30 overflow-hidden shadow-2xl">
              {suggestions.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => submit(s)} className="w-full text-left px-4 py-2.5 hover:bg-white/10 flex items-center gap-2">
                    <CFlag name={s} size={22} />
                    <span>{countryName(s, locale)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {message && (
            <p className={`text-center text-sm ${message.ok ? "text-emerald-400" : "text-rose-400"}`}>{message.text}</p>
          )}

          {showInitial && hintCountry && (
            <p className="text-center text-sm text-gold"><Ico name="hint" emoji="💡" size={16} /> {tr.hintNextInitial(countryName(hintCountry, locale).charAt(0))}</p>
          )}

          {/* Pistas de la liga: se pagan con monedas (v2 §5.2). */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <PHintBtn onClick={() => void paidHint(showInitial, () => setShowInitial(true))} active={showInitial} icon={<Ico name="letters" emoji="🔤" size={16} />} label={`${tr.hintInitial} · ${tr.coins.cost(3)}`} />
            <PHintBtn onClick={() => void paidHint(showNextSil, () => setShowNextSil(true))} active={showNextSil} icon={<Ico name="silhouette" emoji="👤" size={16} />} label={`${tr.hintSilhouetteNext} · ${tr.coins.cost(3)}`} />
          </div>
          <p className="text-center text-xs text-neutral-400">{tr.practiceHint} · {tr.used(guessCount)}</p>
        </section>
      )}

      {coach && (
        <Coachmarks
          steps={[
            { target: "practice-map", text: tr.modeCoach.practice[0] },
            { target: "practice-level", text: tr.modeCoach.practice[1] },
          ]}
          labels={{ skip: tr.coachSkip, next: tr.tutNext, done: tr.coachDone }}
          onDone={() => { markModeCoachSeen("practice"); setCoach(false); }}
        />
      )}
    </div>
  );
}

function PChip({ name, raw, kind }: { name: string; raw: string; kind: Status }) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl border bg-surface/55 backdrop-blur-sm px-3 py-2 min-w-[84px] ${CHIP[kind]}`}>
      <CFlag name={raw} size={26} />
      <span className="text-[11px] font-medium mt-1 text-center leading-tight">{name}</span>
    </div>
  );
}

// Botón de pista (gratis) — mismo trío que el reto diario.
function PHintBtn({ onClick, active, label, icon }: { onClick: () => void; active: boolean; label: string; icon: ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={active}
      className="brutal-sm brutal-press rounded-lg bg-surface px-3 py-1.5 text-xs text-white disabled:opacity-50"
    >
      {icon} {label} {active ? <Ico name="check" emoji="✓" size={13} /> : ""}
    </button>
  );
}
