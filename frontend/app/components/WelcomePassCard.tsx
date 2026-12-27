"use client";

// ============================================================
//  Frontle — Tarjeta del pase de bienvenida 🎟️
//  Tarjeta de sellos de papel: 8 casillas, la primera ("¡Hola!") ya viene
//  sellada — progreso regalado (Nunes & Drèze, 2006). Cada día con reto
//  terminado pone un sello de tinta; el recién puesto cae de golpe, deja una
//  onda y suelta sus monedas. La casilla siguiente late para decir "aquí va
//  el de mañana" y la del día 7 es la dorada del premio grande.
//
//  Todo es CSS (transform/opacity) y SVG en línea; nada por frame. Con
//  "reducir movimiento" los sellos aparecen ya puestos.
// ============================================================

import type { t } from "../lib/i18n";
import { PASS_DAYS, passReward, type PassInfo } from "../lib/welcomePass";

// Tinta de cada casilla (0 = bienvenida, 7 = premio grande).
const TINTA = ["#6c2bd9", "#db2777", "#0d9488", "#2563eb", "#ea580c", "#7c3aed", "#059669", "#b45309"];
// Inclinación fija por casilla: parece sellado a mano, sin aleatorio en render.
const GIRO = [-8, 6, -4, 9, -7, 4, -10, 7];

function Sello({ i, label, sub, color, nuevo }: { i: number; label: string; sub: string; color: string; nuevo: boolean }) {
  return (
    <span
      className={`sello-tinta ${nuevo ? "sello-golpe" : ""}`}
      style={{ ["--giro" as string]: `${GIRO[i]}deg`, color }}
      aria-hidden
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray={i === PASS_DAYS ? "0" : "3 2.2"} />
        <circle cx="50" cy="50" r="36" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="2.5" />
        <text x="50" y="47" textAnchor="middle" fontSize={label.length > 5 ? 14 : 19} fontWeight="900" fill="currentColor" fontFamily="inherit">
          {label}
        </text>
        <text x="50" y="68" textAnchor="middle" fontSize="13" fontWeight="800" fill="currentColor" fontFamily="inherit">
          {sub}
        </text>
      </svg>
      {nuevo && <span className="sello-onda" style={{ borderColor: color }} />}
    </span>
  );
}

export default function WelcomePassCard({
  tr,
  pass,
  justStamped = false,
  coinsEarned = 0,
  daysLeft,
}: {
  tr: ReturnType<typeof t>;
  pass: PassInfo;
  /** Se acaba de poner el sello de hoy: se anima el último. */
  justStamped?: boolean;
  /** Monedas que dio ese sello (para la moneda que sube). */
  coinsEarned?: number;
  /** Días que quedan para sellar (incluido hoy). */
  daysLeft: number;
}) {
  const p = tr.pase;
  const filled = 1 + pass.stamps; // la de bienvenida siempre está
  const done = pass.stamps >= PASS_DAYS;
  const total = Array.from({ length: PASS_DAYS }, (_, k) => passReward(k + 1)).reduce((a, b) => a + b, 0);

  return (
    <section className="pase-tarjeta brutal relative overflow-hidden rounded-2xl px-4 pb-4 pt-3.5 text-deep" aria-label={p.title}>
      {/* Perforado del borde izquierdo, como un boleto */}
      <span aria-hidden className="pase-perforado" />
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-[17px] font-black leading-tight">{p.title}</h3>
          <p className="text-[11px] font-semibold text-deep/70">{p.sub(total)}</p>
        </div>
        <span className="flex-none rounded-full bg-deep px-2.5 py-1 font-mono text-[11px] font-bold text-gold tabular-nums">
          {filled}/{PASS_DAYS + 1}
        </span>
      </div>

      <ol className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3">
        {Array.from({ length: PASS_DAYS + 1 }, (_, i) => {
          const sellado = i < filled;
          const nuevo = justStamped && i === filled - 1 && i > 0;
          const siguiente = !done && i === filled;
          const premio = i === PASS_DAYS;
          const reward = i === 0 ? 0 : passReward(i);
          return (
            <li key={i} className="flex flex-col items-center gap-1">
              <span
                className={`pase-casilla relative flex aspect-square w-full max-w-[68px] items-center justify-center rounded-full ${
                  premio ? "pase-casilla-premio" : ""
                } ${siguiente ? "pase-siguiente" : ""}`}
              >
                {sellado ? (
                  <Sello
                    i={i}
                    label={i === 0 ? p.hello : p.dayShort(i)}
                    sub={i === 0 ? "👋" : `+${reward}`}
                    color={TINTA[i]}
                    nuevo={nuevo}
                  />
                ) : (
                  <span className={`text-center font-display font-black leading-none ${premio ? "text-[22px]" : "text-[13px] text-deep/35"}`}>
                    {premio ? "🎁" : p.dayShort(i)}
                  </span>
                )}
                {nuevo && coinsEarned > 0 && (
                  <span className="sello-moneda pointer-events-none absolute -top-2 left-1/2 whitespace-nowrap rounded-full bg-gold px-2 py-0.5 font-display text-xs font-black text-deep">
                    +{coinsEarned} 🪙
                  </span>
                )}
              </span>
              <span className={`text-[10px] font-bold ${premio ? "text-[#b45309]" : "text-deep/55"}`}>
                {i === 0 ? p.gift : `${reward} 🪙`}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="mt-3 rounded-lg bg-deep/[0.06] px-3 py-2 text-center text-xs font-bold">
        {done
          ? p.done
          : pass.stamps === 0
            ? p.firstHint(passReward(1))
            : pass.stampedToday
              ? p.comeBack(passReward(pass.stamps + 1), daysLeft - 1)
              : p.playToday(passReward(pass.stamps + 1), daysLeft)}
      </p>
    </section>
  );
}
