"use client";

// ============================================================
//  Frontle — Nieve del modo navidad
//  Copos de CSS puro (solo transform/opacity, nada de JS por frame), DETRÁS
//  del contenido (z-0; el contenido va en z-10) para que nunca tape el
//  tablero. Posiciones deterministas por índice: SSR y cliente coinciden.
//  Con "reducir movimiento" no se pinta (ver globals.css).
// ============================================================

import { useNavidad } from "../lib/useNavidad";

const COPOS = 22;

export default function Nieve() {
  const on = useNavidad();
  if (!on) return null;
  return (
    <div aria-hidden="true" className="nieve">
      {Array.from({ length: COPOS }, (_, i) => (
        <span
          key={i}
          className="copo"
          style={{
            left: `${(i * 47) % 100}%`,
            ["--s" as string]: `${3 + (i % 4) * 1.5}px`,
            ["--dur" as string]: `${9 + ((i * 7) % 9)}s`,
            ["--delay" as string]: `-${(i * 13) % 17}s`,
            ["--drift" as string]: `${((i % 5) - 2) * 18}px`,
            opacity: 0.35 + (i % 3) * 0.2,
          }}
        />
      ))}
    </div>
  );
}
