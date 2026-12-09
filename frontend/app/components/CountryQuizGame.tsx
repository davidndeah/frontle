"use client";

// ============================================================
//  CountryQuizGame — modos "Adivina la bandera" y "Adivina el contorno".
//  Un solo componente parametrizado por `mode` (PLAN-MODOS-QUIZ.md §2):
//  se muestra el estímulo (bandera grande o silueta) y el jugador escribe
//  el país; la escalera de pistas (culturales + derivadas) se revela de a
//  una y cada pista resta estrellas. Endless: al acertar, "otra ronda".
// ============================================================

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { type Difficulty } from "../lib/game";
import { countryName, type Locale } from "../lib/i18n";
import { useTr } from "../lib/useTr";
import { Ico, BackChip, Stars } from "./icons/Icon3D";
import { quizCountryInfo, randomQuizCountry, resolveQuizCountry, suggestQuizCountries, quizHints, type QuizMode } from "../lib/quiz";
import CountryOutline from "./CountryOutline";
import { sfxGood, sfxInvalid, sfxWin } from "../lib/sfx";
import { awardQuizCorrect, beginXpRound, buyXpRound, freeRoundsLeft, hasLeagueIdentity, paidXpRoundsLeft, quizSource, ROUND_XP } from "../lib/xp";
import { COIN_COSTS, spendCoins } from "../lib/coins";
import CoinShop from "./CoinShop";
import CoinSpendNotice, { routeSpendFailure, type SpendIssue } from "./CoinSpendNotice";
import XpGainPopup, { useXpWin } from "./XpGainPopup";
import ScoreCard from "./ScoreCard";
import type { BordyMood } from "./Bordy";
import Coachmarks from "./Coachmarks";
import LevelSelect from "./LevelSelect";
import { markModeCoachSeen, modeCoachSeen } from "../lib/onboarding";
import { winMood } from "../lib/streakMood";
import { SITE_HOST } from "../lib/site";

function BigFlag({ name }: { name: string }) {
  const c = quizCountryInfo(name);
  // Si flagcdn no carga (red del usuario, CDN caído), cae al emoji en vez
  // del icono de imagen rota — la ronda sigue siendo jugable.
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [name]);
  if (!c) return null;
  return (
    <div className="w-full rounded-2xl overflow-hidden bg-panel border border-lavender/20 flex items-center justify-center py-6">
      {failed ? (
        <span className="text-[96px] leading-none drop-shadow-2xl" aria-hidden>{c.flag}</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://flagcdn.com/${c.code.toLowerCase()}.svg`}
          alt=""
          onError={() => setFailed(true)}
          className="w-[70%] max-w-[260px] rounded shadow-2xl"
        />
      )}
    </div>
  );
}

export default function CountryQuizGame({
  mode, locale, onExit, reactBordy, coachSignal = 0, dailyStreak = 0,
}: {
  mode: QuizMode; locale: Locale; onExit: () => void;
  /** Bordy vive en page.tsx (FAB fijo, global); este modo solo le avisa qué sintió. */
  reactBordy?: (m: BordyMood) => void;
  /** Nonce: cuando cambia, el menú de Bordy pide reproducir el tutorial. */
  coachSignal?: number;
  /** Racha de días jugados (lib/streak.ts): activa, cualquier victoria festeja "racha". */
  dailyStreak?: number;
}) {
  const tr = useTr(locale);
  const [level, setLevel] = useState<Difficulty>("easy");
  // Nivel con el que se generó la ronda EN CURSO. Se separa de `level` porque
  // cambiar el selector ya no rerollea el reto (ver el bloque de dificultad):
  // sirve para avisar que el nivel nuevo entra en la próxima ronda.
  const [roundLevel, setRoundLevel] = useState<Difficulty>("easy");
  const [country, setCountry] = useState<string>(() => randomQuizCountry("easy", undefined, mode));
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [revealed, setRevealed] = useState(0); // nº de pistas mostradas
  const [tries, setTries] = useState(0);
  const [solved, setSolved] = useState(false);
  // Rondas ganadas SEGUIDAS en esta sesión (bandera/contorno son repetibles
  // vía "otra ronda"): la 1ª es acierto, la 2ª en adelante es racha.
  const [roundsWon, setRoundsWon] = useState(0);
  // Tienda de monedas: se abre cuando una pista no alcanza el saldo.
  const [shopOpen, setShopOpen] = useState(false);
  // Gasto fallido que no es falta de saldo (otro dispositivo, red): se explica aparte.
  const [spendIssue, setSpendIssue] = useState<SpendIssue | null>(null);
  async function paidReveal() {
    if (revealed >= hints.length) return;
    const r = await spendCoins("spend_hint", `quiz:${mode}`);
    if (r === "ok") { setRevealed((n) => Math.min(hints.length, n + 1)); reactBordy?.("pensando"); }
    else { const k = routeSpendFailure(r); if (k === "shop") setShopOpen(true); else setSpendIssue(k); }
  }
  // Aviso de XP + puesto en la liga al acertar.
  const { win, celebrate, close: closeWin } = useXpWin();
  // Rondas con XP que quedan hoy. Se recalcula en cada render: `solved` cambia
  // justo después de otorgar, así que el botón ya refleja el cupo consumido.
  const freeLeft = freeRoundsLeft(quizSource(mode));
  const paidLeft = paidXpRoundsLeft(quizSource(mode));
  // Re-render tras una compra rechazada (el cupo local se actualizó).
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  // Volver a jugar: gratis mientras queden rondas con XP; después, hasta
  // PAID_XP_ROUNDS rondas pagadas que también dan XP; después, pagadas sin XP.
  async function playAgain() {
    if (freeLeft > 0) { newRound(); return; }
    if (paidLeft > 0) {
      const b = await buyXpRound(quizSource(mode));
      if (b === "ok" || b === "free") { newRound(); return; }
      if (b === "insufficient" || b === "identity") { const k = routeSpendFailure(b); if (k === "shop") setShopOpen(true); else setSpendIssue(k); return; }
      refresh();
      return;
    }
    const r = await spendCoins("spend_attempt", `quiz:${mode}`);
    if (r === "ok") newRound();
    else { const k = routeSpendFailure(r); if (k === "shop") setShopOpen(true); else setSpendIssue(k); }
  }
  const inputRef = useRef<HTMLInputElement>(null);
  // Pantalla previa: se elige la dificultad ANTES de ver el primer reto, como
  // el reto diario. Antes el modo te metía directo a "fácil" y recién dentro
  // te pedía cambiar de nivel.
  const [started, setStarted] = useState(false);
  // Recorrido de bienvenida del modo (1 vez). Bandera y contorno comparten el
  // TEXTO (mismo loop, solo cambia el estímulo) pero cada uno tiene su propia
  // marca de "ya visto" (`mode`, no un "quiz" genérico): son dos tarjetas
  // separadas en el inicio, y saltar el tutorial de una no debe apagar el de
  // la otra. Se dispara al empezar (no al montar): el recorrido señala
  // elementos del tablero, que no existen en la pantalla de elegir dificultad.
  const [coach, setCoach] = useState(false);

  function begin() {
    newRound(level);
    setStarted(true);
    if (!modeCoachSeen(mode)) setCoach(true);
  }

  // Reproducir el tutorial a pedido del menú de Bordy. El ref evita que
  // re-montar el componente lo dispare: solo cuenta un cambio de la señal
  // mientras ya está montado y en juego.
  const lastSignal = useRef(coachSignal);
  useEffect(() => {
    if (coachSignal !== lastSignal.current) {
      lastSignal.current = coachSignal;
      if (started && !solved) setCoach(true);
    }
  }, [coachSignal, started, solved]);

  const hints = useMemo(
    () =>
      quizHints(country, locale, {
        continentHint: (n) => tr.quiz.continentIn(n),
        bordersHint: (n) => tr.quiz.borders(n),
        islandHint: tr.quiz.island,
        initialHint: (l) => tr.quiz.initial(l),
      }),
    [country, locale, tr]
  );

  useEffect(() => {
    setSuggestions(input.length >= 2 ? suggestQuizCountries(input, locale) : []);
  }, [input, locale]);

  function newRound(lv: Difficulty = level) {
    setRoundLevel(lv);
    setCountry(randomQuizCountry(lv, country, mode));
    setInput("");
    setSuggestions([]);
    setMessage(null);
    setRevealed(0);
    setTries(0);
    setSolved(false);
    beginXpRound(quizSource(mode)); // la ronda (y su reloj) se abre en el servidor
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function submit(value: string) {
    if (solved) return;
    const canonical = resolveQuizCountry(value);
    if (canonical === country) {
      setSolved(true);
      setMessage({ text: tr.quiz.correct(countryName(country, locale)), ok: true });
      sfxWin();
      // Cada ronda ES un reto completo (no hay pasos intermedios como en el
      // mundial): el mood usa winMood (racha si la racha diaria está activa
      // o si ya se ganó otra ronda antes en esta sesión), no un "racha" fijo.
      reactBordy?.(winMood(dailyStreak, roundsWon));
      setRoundsWon((n) => n + 1);
      // Liga v2: acierto de quiz da XP (tope diario en el servidor). El aviso
      // espera al insert para poder mostrar el puesto ya actualizado.
      celebrate(awardQuizCorrect(mode));
    } else {
      setTries((n) => n + 1);
      setMessage({ text: canonical ? tr.quiz.wrong : tr.feedback("unknown", { end: "", input: value }), ok: false });
      if (canonical) sfxInvalid(); else sfxInvalid();
      reactBordy?.("fallo");
    }
    setInput("");
    setSuggestions([]);
    inputRef.current?.focus();
  }

  // Estrellas: sin pistas = 3 · 1–2 pistas = 2 · más = 1
  const stars = solved ? (revealed === 0 ? 3 : revealed <= 2 ? 2 : 1) : 0;
  const title = mode === "flag" ? tr.quiz.flagTitle : tr.quiz.outlineTitle;
  const sub = mode === "flag" ? tr.quiz.flagSub : tr.quiz.outlineSub;

  // Pantalla previa: elegir dificultad antes del primer reto (como el diario).
  if (!started) {
    return (
      <div className="flex flex-col gap-5">
        <button onClick={onExit} className="flex items-center gap-2 text-sm text-neutral-300 active:scale-95 transition w-fit">
          <BackChip />
          <span className="font-display font-semibold">{mode === "flag" ? <Ico name="flag" emoji="🏳️" size={18} /> : <Ico name="map" emoji="🗺️" size={18} />} {title}</span>
        </button>
        <section className="panel p-5 flex flex-col items-center gap-4 text-center">
          <span className="text-5xl">{mode === "flag" ? <Ico name="flag" emoji="🏳️" size={64} className="ico-float" /> : <Ico name="map" emoji="🗺️" size={64} className="ico-float" />}</span>
          <div>
            <h2 className="font-display text-xl font-bold text-white">{title}</h2>
            <p className="text-xs text-neutral-300 mt-0.5">{sub}</p>
          </div>
          <LevelSelect tr={tr} level={level} onChange={setLevel} />
          <button onClick={begin} className="btn-3d font-display font-bold text-xl px-12 py-3 mt-1">
            {tr.play}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* volver + ayuda */}
      <CoinShop tr={tr} open={shopOpen} onClose={() => setShopOpen(false)} />
      <CoinSpendNotice tr={tr} issue={spendIssue} onClose={() => setSpendIssue(null)} />
      <XpGainPopup tr={tr} win={win} onClose={closeWin} />
      <div className="flex items-center justify-between">
        <button onClick={onExit} className="flex items-center gap-2 text-sm text-neutral-300 active:scale-95 transition w-fit">
          <BackChip />
          <span className="font-display font-semibold">{mode === "flag" ? <Ico name="flag" emoji="🏳️" size={18} /> : <Ico name="map" emoji="🗺️" size={18} />} {title}</span>
        </button>
        {/* Ayuda: reproduce el recorrido del modo cuando el jugador quiera,
            sin depender de que sea su primera vez. */}
        <button
          onClick={() => setCoach(true)}
          aria-label={tr.coachReplay}
          title={tr.coachReplay}
          className="w-8 h-8 rounded-full bg-white/5 border border-lavender/25 text-neutral-300 active:scale-90 transition flex items-center justify-center"
        >
          ?
        </button>
      </div>

      {/* Dificultad. NO rerollea la ronda en curso: antes hacía newRound(lv),
          que sorteaba un país nuevo Y reseteaba intentos y pistas a cero. Eso
          convertía el selector en un "saltar reto" infinito y gratis — si no
          te sabías la bandera, cambiabas de nivel hasta que saliera una que sí,
          y la resolvías con 0 intentos (3 estrellas + XP). Como el botón de
          "otra ronda" solo existe tras resolver, este era el único escape.
          Ahora el nivel elegido entra en la SIGUIENTE ronda. */}
      <div className="flex flex-col items-center gap-1.5">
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
        {level !== roundLevel && !solved && (
          <p className="text-[11px] text-neutral-400"><Ico name="retry" emoji="↻" size={12} /> {tr.quiz.levelNextRound}</p>
        )}
      </div>

      {/* estímulo. Sigue montado bajo el velo (mismo tamaño real, así el
          coachmark no reubica nada al cerrarse) para que el tutorial no
          revele la bandera/silueta de la ronda antes de que el jugador
          termine de leer las instrucciones. */}
      <div id="quiz-stimulus" className="relative">
        {mode === "flag" ? <BigFlag name={country} /> : <CountryOutline country={country} loadingLabel={tr.loadingMap} />}
        {coach && (
          <div className="absolute inset-0 rounded-2xl bg-panel flex items-center justify-center">
            <span className="text-6xl opacity-30" aria-hidden>{mode === "flag" ? <Ico name="flag" emoji="🏳️" size={72} /> : <Ico name="map" emoji="🗺️" size={72} />}</span>
          </div>
        )}
      </div>
      <p className="text-center text-sm font-semibold text-white -mt-1">{tr.quiz.whichCountry}</p>

      {/* pistas reveladas */}
      {hints.slice(0, revealed).map((h, i) => (
        <p key={i} className="text-center text-sm text-gold">
          <Ico name="hint" emoji="💡" size={16} /> {h.kind === "continent" ? tr.quiz.continentIn(tr.continents[h.text as keyof typeof tr.continents]) : h.text}
        </p>
      ))}
      {revealed > 0 && hints[revealed - 1]?.kind === "cross" && (
        <div>
          <p className="text-center text-xs text-neutral-300 mb-2">{mode === "flag" ? tr.quiz.crossOutline : tr.quiz.crossFlag}</p>
          {mode === "flag" ? <CountryOutline country={country} loadingLabel={tr.loadingMap} /> : <BigFlag name={country} />}
        </div>
      )}

      {solved ? (
        <section className="panel p-5 text-center">
          <div className="text-2xl font-black prism-text">{tr.winNormal}</div>
          <div className="text-3xl mt-2"><Stars n={stars} /></div>
          <p className="text-neutral-200 mt-2">{tr.quiz.correct(countryName(country, locale))}</p>
          <div className="mt-4">
            <ScoreCard
              data={{
                modeLabel: mode === "flag" ? tr.quiz.flagTitle : tr.quiz.outlineTitle,
                dateLabel: new Date().toLocaleDateString(locale),
                stars,
                stats: [tr.quiz.tries(tries)],
              }}
              shareText={`Frontle · ${mode === "flag" ? tr.quiz.flagTitle : tr.quiz.outlineTitle}
${"⭐".repeat(stars)}
${SITE_HOST}`}
              label={tr.share}
              copiedLabel={tr.copied}
            />
          </div>
          <div className="flex flex-col gap-2 mt-4">
            <button onClick={() => void playAgain()} className="brutal-sm brutal-press rounded-xl bg-gold px-6 py-3 font-bold text-surface">
              <Ico name="retry" emoji="🔄" size={18} /> {freeLeft > 0 ? tr.practiceNextRound : paidLeft > 0 ? tr.replay.paidXp(COIN_COSTS.spend_attempt, ROUND_XP[quizSource(mode)]) : tr.replay.paid(COIN_COSTS.spend_attempt)}
            </button>
            {/* Sin cuenta no hay rondas con XP. */}
            {hasLeagueIdentity() && (
              <p className="text-[11px] text-neutral-400">
                {freeLeft > 0 ? tr.replay.freeLeft(freeLeft) : paidLeft > 0 ? tr.replay.paidXpLeft(paidLeft) : tr.replay.paidNote}
              </p>
            )}
            <button onClick={onExit} className="brutal-sm brutal-press rounded-xl bg-surface px-6 py-3 font-bold text-white">
              {tr.region.chooseOtherMode}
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
                  <button type="button" onClick={() => submit(s)} className="w-full text-left px-4 py-2.5 hover:bg-white/10">
                    {countryName(s, locale)}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {message && (
            <p className={`text-center text-sm ${message.ok ? "text-emerald-400" : "text-rose-400"}`}>{message.text}</p>
          )}

          <div id="quiz-hints" className="flex items-center justify-center gap-3">
            <button
              onClick={() => void paidReveal()}
              disabled={revealed >= hints.length}
              className="brutal-sm brutal-press rounded-lg bg-surface px-4 py-1.5 text-xs text-white disabled:opacity-50"
            >
              <Ico name="hint" emoji="💡" size={16} /> {tr.quiz.hintBtn} ({revealed}/{hints.length}) · {tr.coins.cost(3)}
            </button>
            <span className="text-xs text-neutral-400">{tr.quiz.tries(tries)}</span>
          </div>
        </section>
      )}

      {coach && !solved && (
        <Coachmarks
          steps={[
            { target: "quiz-stimulus", text: tr.modeCoach.quiz[0] },
            { target: "quiz-hints", text: tr.modeCoach.quiz[1] },
          ]}
          labels={{ skip: tr.coachSkip, next: tr.tutNext, done: tr.coachDone }}
          onDone={() => { markModeCoachSeen(mode); setCoach(false); }}
        />
      )}
    </div>
  );
}
