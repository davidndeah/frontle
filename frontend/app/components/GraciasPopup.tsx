"use client";

// ============================================================
//  Frontle — Popup de agradecimiento (una sola vez por dispositivo)
//  Pasamos los 10.000 jugadores (antes 8.000): se le agradece al jugador, se recuerda que
//  hay premios cada semana y se le invita a seguirnos en X y YouTube.
//  Quién lo muestra y cuándo lo decide page.tsx (solo en Inicio, sin otra
//  hoja abierta y con el tutorial ya visto); aquí solo se pinta y se marca.
// ============================================================

import type { t } from "../lib/i18n";
import { SUPPORT_X_URL } from "../lib/support";
import { YOUTUBE_URL } from "../lib/videoCode";
import Sheet from "./Sheet";

/** Cambiar la clave vuelve a mostrar el popup a todos (p. ej. en otro hito). */
export const GRACIAS_KEY = "frontle-gracias-10k";

export function graciasSeen(): boolean {
  try {
    return localStorage.getItem(GRACIAS_KEY) === "1";
  } catch {
    return true;
  }
}

export default function GraciasPopup({ tr, onClose }: { tr: ReturnType<typeof t>; onClose: () => void }) {
  const g = tr.gracias;
  function close() {
    try { localStorage.setItem(GRACIAS_KEY, "1"); } catch {}
    onClose();
  }
  return (
    <Sheet onClose={close} title={g.title} className="pop-in">
      <div className="flex flex-col gap-3 pb-2 text-center">
        <p className="text-sm text-neutral-200">{g.body}</p>
        <p className="text-sm font-bold text-gold">{g.prizes}</p>
        <p className="text-xs text-neutral-400">{g.follow}</p>
        <div className="grid grid-cols-2 gap-2">
          <a
            href={SUPPORT_X_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="brutal-sm brutal-press flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-black px-3 py-2 text-xs font-bold text-white"
          >
            <span aria-hidden="true" className="text-base leading-none">𝕏</span>
            {g.x}
          </a>
          <a
            href={YOUTUBE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="brutal-sm brutal-press flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white"
          >
            <span aria-hidden="true" className="text-base leading-none">▶</span>
            {g.youtube}
          </a>
        </div>
        <button
          onClick={close}
          className="brutal-sm brutal-press min-h-[44px] rounded-lg bg-gold px-3 py-2 text-sm font-bold text-surface"
        >
          {g.close}
        </button>
      </div>
    </Sheet>
  );
}
