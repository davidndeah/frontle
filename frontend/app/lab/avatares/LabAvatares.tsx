"use client";

import Avatar from "../../components/Avatar";
import { AVATARS, type AvatarTier } from "../../lib/avatars";
import AvatarShop from "../../components/AvatarShop";
import { t } from "../../lib/i18n";
import { CoinShopCard } from "../../components/CoinShop";
import { PlayerAvatar } from "../../components/Leaderboard";

// Nombres provisionales (solo para el lab; los de la tienda irán en i18n).
const NOMBRE: Record<string, string> = {
  clasico: "Clásico", lavanda: "Lavanda", menta: "Menta", coral: "Coral", cielo: "Cielo", limon: "Limón",
  explorador: "Explorador", aviador: "Aviador", montanista: "Montañista", marinero: "Marinero", vueltiao: "Vueltiao",
  astronauta: "Astronauta", oro: "Oro", galaxia: "Galaxia", neon: "Neón", diamante: "Diamante",
  viajero: "Viajero", fuego: "Fuego", campeon: "Campeón",
};
const GRUPO: { tier: AvatarTier; title: string }[] = [
  { tier: "free", title: "Gratis" },
  { tier: "coins", title: "Con monedas" },
  { tier: "paid", title: "Premium · pago directo" },
  { tier: "earned", title: "Solo se ganan" },
];
const EARN: Record<string, string> = { pass: "Pase completo", streak30: "Racha de 30", champion: "Campeón semanal" };

const RANKING = [
  ["campeon", "Ada", "4 · 0:41"], ["oro", "kwame_77", "4 · 0:52"], ["vueltiao", "Lucía", "5 · 0:38"],
  ["astronauta", "Zola", "5 · 1:02"], ["clasico", "0x3f…9a1c", "6 · 0:57"], ["fuego", "Nneka", "6 · 1:10"],
];

export default function LabAvatares() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[360px] flex-col gap-5 bg-base px-4 py-6">
      <h1 className="font-display text-2xl font-black text-white">Bordys de viaje · lab</h1>

      {/* Tarjeta de la tienda del perfil. */}
      <CoinShopCard tr={t("es")} balance={45} onOpen={() => {}} />

      {/* Foto "de nacimiento": wallets sin foto elegida, cada una con la suya. */}
      <section className="panel flex flex-wrap gap-2 rounded-2xl p-3">
        {Array.from({ length: 12 }, (_, i) => `0x${(i * 7919 + 1234567).toString(16).padStart(40, "a")}`).map((w) => (
          <PlayerAvatar key={w} id={w} size={40} />
        ))}
      </section>

      {/* Pestaña Fotos de la tienda tal cual (sin wallet: nada propio). */}
      <section className="panel rounded-2xl p-3">
        <AvatarShop tr={t("es")} balance={45} onGoCoins={() => {}} />
      </section>

      {GRUPO.map((g) => (
        <section key={g.tier} className="flex flex-col gap-2">
          <h2 className="text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">{g.title}</h2>
          <div className="grid grid-cols-3 gap-3">
            {AVATARS.filter((a) => a.tier === g.tier).map((a) => (
              <div key={a.id} className="panel flex flex-col items-center gap-1 rounded-xl p-2">
                <Avatar id={a.id} size={84} />
                <span className="text-xs font-bold text-white">{NOMBRE[a.id]}</span>
                <span className="text-[10px] font-semibold text-gold">
                  {a.tier === "free" ? "Gratis" : a.tier === "coins" ? `${a.price} 🪙` : a.tier === "paid" ? `$${a.price!.toFixed(2)}` : EARN[a.earn!]}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-2">
        <h2 className="text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">Tamaño ranking (40 y 24 px)</h2>
        <div className="flex flex-wrap gap-1.5">{AVATARS.map((a) => <Avatar key={a.id} id={a.id} size={40} />)}</div>
        <div className="flex flex-wrap gap-1">{AVATARS.map((a) => <Avatar key={a.id} id={a.id} size={24} />)}</div>
      </section>

      <section className="panel flex flex-col overflow-hidden rounded-xl">
        <h2 className="px-3 pt-3 pb-1 text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">Ranking de ejemplo</h2>
        {RANKING.map(([id, name, stat], i) => (
          <div key={id} className="flex items-center gap-2.5 border-t border-white/5 px-3 py-2">
            <span className="w-5 text-center font-mono text-xs font-bold text-neutral-400">{i + 1}</span>
            <Avatar id={id} size={30} />
            <span className="flex-1 truncate text-sm font-bold text-white">{name}</span>
            <span className="font-mono text-xs text-neutral-300">{stat}</span>
          </div>
        ))}
      </section>
    </main>
  );
}
