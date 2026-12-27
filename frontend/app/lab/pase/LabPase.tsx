"use client";

import { useState } from "react";
import WelcomePassCard from "../../components/WelcomePassCard";
import { LOCALES, t, type Locale } from "../../lib/i18n";
import { passReward, type PassInfo } from "../../lib/welcomePass";

// Estados que importan: sin marca, recién sellado (día 1, 2, 6), sellado sin
// animación, pendiente de hoy y completo.
const CASOS: { label: string; pass: PassInfo; just?: boolean; daysLeft: number }[] = [
  { label: "Nuevo (sin marca)", pass: { stamps: 0, firstDay: null, expiresDay: null, stampedToday: false }, daysLeft: 14 },
  { label: "Día 1 recién sellado", pass: { stamps: 1, firstDay: 1, expiresDay: 1, stampedToday: true }, just: true, daysLeft: 14 },
  { label: "Día 2 recién sellado", pass: { stamps: 2, firstDay: 1, expiresDay: 1, stampedToday: true }, just: true, daysLeft: 13 },
  { label: "Día 4, falta el de hoy", pass: { stamps: 3, firstDay: 1, expiresDay: 1, stampedToday: false }, daysLeft: 9 },
  { label: "Día 6 recién sellado", pass: { stamps: 6, firstDay: 1, expiresDay: 1, stampedToday: true }, just: true, daysLeft: 5 },
  { label: "Completo (día 7)", pass: { stamps: 7, firstDay: 1, expiresDay: 1, stampedToday: true }, just: true, daysLeft: 3 },
];

export default function LabPase() {
  const [locale, setLocale] = useState<Locale>("es");
  const [run, setRun] = useState(0);
  const tr = t(locale);
  // Marco de 360 px: el ancho de un teléfono chico, donde más aprieta la tarjeta.
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[360px] flex-col gap-4 bg-base px-4 py-6">
      <h1 className="font-display text-2xl font-black text-white">Pase de bienvenida · lab</h1>
      <div className="flex flex-wrap gap-2">
        {LOCALES.map((l) => (
          <button
            key={l}
            onClick={() => setLocale(l)}
            className={`brutal-sm rounded-lg px-3 py-1.5 text-xs font-bold ${l === locale ? "bg-gold text-deep" : "bg-surface text-white"}`}
          >
            {l.toUpperCase()}
          </button>
        ))}
        <button onClick={() => setRun((n) => n + 1)} className="brutal-sm ml-auto rounded-lg bg-[#6c2bd9] px-3 py-1.5 text-xs font-bold text-white">
          ↻ Repetir animación
        </button>
      </div>
      {CASOS.map((c) => (
        <div key={`${c.label}-${run}`} className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-neutral-400">{c.label}</p>
          <WelcomePassCard
            tr={tr}
            pass={c.pass}
            justStamped={c.just}
            coinsEarned={c.just ? passReward(c.pass.stamps) : 0}
            daysLeft={c.daysLeft}
          />
        </div>
      ))}
    </main>
  );
}
