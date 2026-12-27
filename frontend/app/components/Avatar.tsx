"use client";

// ============================================================
//  Frontle — Foto de perfil (un "Bordy de viaje")
//  Dibuja la cabeza de Bordy en SVG en línea con el color y el accesorio de
//  su ficha (lib/avatars.ts). Mismas formas gruesas en todas para que se lean
//  a 24 px en el ranking; los detalles finos solo se notan en grande.
// ============================================================

import { useId } from "react";
import { getAvatar, type AvatarDef } from "../lib/avatars";

const DEEP = "#0d0420";

// Color de la sonrisa: morado de Bordy sobre cuerpo oscuro, otro tono donde
// el morado no se vería.
const SMILE: Record<string, string> = {
  lavanda: "#fde68a", menta: "#99f6e4", coral: "#fecdd3", cielo: "#bfdbfe", limon: "#713f12",
  astronauta: "#334155", oro: "#713f12", galaxia: "#f0abfc", neon: "#ec4899", diamante: "#0e7490",
};

// Expresión de las fotos que solo se ganan (las compradas sonríen normal).
type Cara = "normal" | "risa" | "feroz" | "feliz";
const CARA: Record<string, Cara> = { crown: "risa", flame: "feroz", traveler: "feliz" };

// ¿Color oscuro? (para que las cejas se vean también sobre cabezas oscuras)
function oscuro(hex: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90;
}

// Ojo con dos brillos (uno grande y uno chico): le da vida a la mirada.
function Ojo({ cx, cy }: { cx: number; cy: number }) {
  return (
    <>
      <circle cx={cx} cy={cy} r="3.6" fill={DEEP} />
      <circle cx={cx - 1.2} cy={cy - 1.3} r="1.25" fill="#fff" />
      <circle cx={cx + 1.3} cy={cy + 1} r="0.6" fill="#fff" />
    </>
  );
}

// Accesorios que tapan la antena.
const SIN_ANTENA = new Set(["safari", "aviator", "beanie", "sailor", "vueltiao", "astronaut", "crown"]);

function Rayos({ color }: { color: string }) {
  return (
    <g fill={color}>
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="M50 50 L46 -10 L54 -10 Z" transform={`rotate(${i * 30} 50 50)`} />
      ))}
    </g>
  );
}

function Destello({ x, y, s = 1, color = "#fcff52" }: { x: number; y: number; s?: number; color?: string }) {
  return (
    <path
      d="M0 -5 C0.8 -1 1 -0.8 5 0 C1 0.8 0.8 1 0 5 C-0.8 1 -1 0.8 -5 0 C-1 -0.8 -0.8 -1 0 -5 Z"
      transform={`translate(${x} ${y}) scale(${s})`}
      fill={color}
    />
  );
}

export default function Avatar({
  id,
  size = 40,
  className = "",
  title,
}: {
  id: string | null | undefined;
  size?: number;
  className?: string;
  /** Texto accesible; sin él la foto es decorativa. */
  title?: string;
}) {
  const a: AvatarDef = getAvatar(id);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ref = (n: string) => `${n}${uid}`;
  const extra = a.extra;
  const neon = extra === "neon";
  const headFill =
    extra === "gold" ? `url(#${ref("oro")})`
    : extra === "galaxy" ? `url(#${ref("gal")})`
    : extra === "diamond" ? `url(#${ref("dia")})`
    : a.body;
  const lineHead = neon ? "#22d3ee" : DEEP;
  const smile = SMILE[a.id] ?? "#a855f7";
  const cara: Cara = CARA[extra ?? ""] ?? "normal";
  const vol = `url(#${ref("vol")})`;
  const ceja = neon ? "#22d3ee" : extra === "galaxy" || oscuro(a.body) ? "#c4b5fd" : DEEP;

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <clipPath id={ref("c")}>
          <circle cx="50" cy="50" r="47.5" />
        </clipPath>
        <linearGradient id={ref("v")} x1="0" x2="1" y1="0" y2="0">
          {extra === "galaxy" ? (
            <>
              <stop offset="0" stopColor="#818cf8" />
              <stop offset="1" stopColor="#f0abfc" />
            </>
          ) : neon ? (
            <>
              <stop offset="0" stopColor="#22d3ee" />
              <stop offset="1" stopColor="#ec4899" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#8ee6d9" />
              <stop offset="0.35" stopColor="#b9e48a" />
              <stop offset="0.65" stopColor="#f5e27a" />
              <stop offset="1" stopColor="#f6b8e4" />
            </>
          )}
        </linearGradient>
        <linearGradient id={ref("oro")} x1="0" x2="0.4" y1="0" y2="1">
          <stop offset="0" stopColor="#fef08a" />
          <stop offset="0.5" stopColor="#eab308" />
          <stop offset="1" stopColor="#a16207" />
        </linearGradient>
        <radialGradient id={ref("gal")} cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#4338ca" />
          <stop offset="0.6" stopColor="#1e1b4b" />
          <stop offset="1" stopColor="#0b0420" />
        </radialGradient>
        <linearGradient id={ref("dia")} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#ecfeff" />
          <stop offset="0.5" stopColor="#67e8f9" />
          <stop offset="1" stopColor="#0891b2" />
        </linearGradient>
        <radialGradient id={ref("fx")} cx="0.5" cy="0.15" r="0.9">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#7c2d12" />
        </radialGradient>
        {/* Volumen: luz arriba a la izquierda, sombra abajo a la derecha */}
        <radialGradient id={ref("vol")} cx="0.34" cy="0.22" r="0.95">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
        <clipPath id={ref("h")}>
          <ellipse cx="50" cy="57" rx="30" ry="25" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${ref("c")})`}>
        {/* Fondo */}
        <rect width="100" height="100" fill={extra === "flame" ? `url(#${ref("fx")})` : a.bg} />
        {extra === "gold" && <Rayos color="#4c1d95" />}
        {extra === "crown" && <Rayos color="#5b21b6" />}
        {extra === "galaxy" &&
          [[14, 20, 1.2], [80, 16, 0.9], [88, 44, 1.1], [10, 60, 0.8], [26, 84, 1], [84, 78, 0.9], [62, 10, 0.7]].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fill="#fff" opacity={0.85} />
          ))}
        {extra === "traveler" && <circle cx="50" cy="50" r="40" fill="none" stroke="#d97706" strokeWidth="1.5" strokeDasharray="2 3" opacity="0.5" />}

        {/* Hombros */}
        <ellipse cx="50" cy="104" rx="31" ry="20" fill={headFill} stroke={lineHead} strokeWidth="2.5" />
        {!neon && <ellipse cx="50" cy="104" rx="29.8" ry="18.8" fill={vol} />}
        {extra === "sailor" && <path d="M27 91 L50 99 L73 91" fill="none" stroke="#1e3a8a" strokeWidth="3.5" strokeLinejoin="round" />}
        {extra === "astronaut" && <rect x="25" y="85" width="50" height="10" rx="5" fill="#cbd5e1" stroke={DEEP} strokeWidth="2" />}
        {extra === "traveler" && (
          <>
            <rect x="33" y="84" width="6" height="18" rx="3" fill="#b45309" stroke={DEEP} strokeWidth="1.5" />
            <rect x="61" y="84" width="6" height="18" rx="3" fill="#b45309" stroke={DEEP} strokeWidth="1.5" />
            <circle cx="50" cy="93" r="5.5" fill="#fcff52" stroke={DEEP} strokeWidth="1.8" />
            <path d="M47.5 93 L49.4 95 L52.8 91" fill="none" stroke={DEEP} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}

        {/* Antena (o llama) */}
        {!SIN_ANTENA.has(extra ?? "") && (
          <>
            <line x1="50" y1="33" x2="50" y2={extra === "flame" ? 27 : 21} stroke={neon ? "#22d3ee" : DEEP} strokeWidth="3" strokeLinecap="round" />
            {extra === "flame" ? (
              <>
                <path d="M50 4 C57 11 61 15 59 22 C58 27 54 29 50 29 C46 29 42 27 41 22 C39 15 44 11 50 4 Z" fill="#f97316" stroke={DEEP} strokeWidth="2" />
                <path d="M50 13 C54 17 55 20 54 23 C53 25.5 51.5 26.5 50 26.5 C48.5 26.5 47 25.5 46 23 C45 20 46.5 17 50 13 Z" fill="#fde047" />
              </>
            ) : (
              <circle cx="50" cy="17" r="5.5" fill={a.led} stroke={neon ? "#22d3ee" : DEEP} strokeWidth="2" />
            )}
          </>
        )}

        {/* Orejas */}
        <ellipse cx="20" cy="57" rx="5.5" ry="9" fill={a.ear} stroke={lineHead} strokeWidth="2" />
        <ellipse cx="80" cy="57" rx="5.5" ry="9" fill={a.ear} stroke={lineHead} strokeWidth="2" />
        {!neon && (
          <>
            <ellipse cx="20" cy="57" rx="4.5" ry="8" fill={vol} />
            <ellipse cx="80" cy="57" rx="4.5" ry="8" fill={vol} />
          </>
        )}

        {/* Cabeza */}
        {neon && <ellipse cx="50" cy="57" rx="30" ry="25" fill="none" stroke="#22d3ee" strokeWidth="7" opacity="0.3" />}
        <ellipse cx="50" cy="57" rx="30" ry="25" fill={headFill} stroke={lineHead} strokeWidth="2.5" />
        {extra === "diamond" && (
          <g clipPath={`url(#${ref("h")})`} fill="none" stroke="#ecfeff" strokeWidth="1.2" opacity="0.9">
            <path d="M20 50 L36 32 L50 44 L64 32 L80 50 M36 32 L42 82 M64 32 L58 82 M50 44 L50 82" />
            <path d="M36 32 L50 32 L64 32" />
          </g>
        )}
        {extra === "galaxy" &&
          [[34, 40], [66, 42], [58, 74], [40, 76], [72, 66]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill="#fff" />)}
        {!neon && <ellipse cx="50" cy="57" rx="28.8" ry="23.8" fill={vol} />}
        {!neon && <ellipse cx="37" cy="42" rx="8" ry="3.6" fill="#fff" opacity="0.3" transform="rotate(-22 37 42)" />}

        {/* Cejas: dan la expresión (los sombreros bajos las tapan) */}
        {cara === "feroz" ? (
          <g stroke={ceja} strokeWidth="2.4" strokeLinecap="round">
            <path d="M35 39.5 L45 43.5" />
            <path d="M65 39.5 L55 43.5" />
          </g>
        ) : (
          <g fill="none" stroke={ceja} strokeWidth="2.2" strokeLinecap="round" opacity={cara === "normal" ? 0.8 : 1}>
            <path d={cara === "normal" ? "M36.5 42.5 Q41 40 45.5 42.5" : "M36 41.5 Q41 37.5 46 41.5"} />
            <path d={cara === "normal" ? "M54.5 42.5 Q59 40 63.5 42.5" : "M54 41.5 Q59 37.5 64 41.5"} />
          </g>
        )}

        {/* Sombreros que van entre la cabeza y el visor */}
        {extra === "beanie" && (
          <>
            <path d="M21 50 C21 27 35 20 50 20 C65 20 79 27 79 50 Z" fill="#ef4444" stroke={DEEP} strokeWidth="2.5" />
            <path d="M26 33 L32 29 L38 33 L44 29 L50 33 L56 29 L62 33 L68 29 L74 33" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
            <rect x="20" y="40" width="60" height="9" rx="4.5" fill="#b91c1c" stroke={DEEP} strokeWidth="2.5" />
            <circle cx="50" cy="16" r="7" fill="#fff" stroke={DEEP} strokeWidth="2.5" />
          </>
        )}
        {extra === "aviator" && (
          <>
            <path d="M21 56 C21 31 34 25 50 25 C66 25 79 31 79 56 C71 46 61 42 50 42 C39 42 29 46 21 56 Z" fill="#8b5a2b" stroke={DEEP} strokeWidth="2.5" />
            <ellipse cx="20" cy="58" rx="6" ry="10" fill="#8b5a2b" stroke={DEEP} strokeWidth="2" />
            <ellipse cx="80" cy="58" rx="6" ry="10" fill="#8b5a2b" stroke={DEEP} strokeWidth="2" />
            <rect x="24" y="31" width="52" height="5" rx="2.5" fill="#5b3a1a" />
            <circle cx="40" cy="33.5" r="6.5" fill="#a5f3fc" stroke="#ca8a04" strokeWidth="3" />
            <circle cx="60" cy="33.5" r="6.5" fill="#a5f3fc" stroke="#ca8a04" strokeWidth="3" />
          </>
        )}

        {/* Visor, ojos y sonrisa: la cara de Bordy */}
        <rect x="27" y="46" width="46" height="17" rx="8.5" fill={`url(#${ref("v")})`} stroke={neon ? "#ec4899" : DEEP} strokeWidth="1.6" />
        {cara === "feliz" ? (
          <g fill="none" stroke={DEEP} strokeWidth="2.6" strokeLinecap="round">
            <path d="M37.5 56 Q41 51.5 44.5 56" />
            <path d="M55.5 56 Q59 51.5 62.5 56" />
          </g>
        ) : (
          <>
            <Ojo cx={41} cy={54.5} />
            <Ojo cx={59} cy={54.5} />
          </>
        )}
        {cara === "risa" ? (
          <>
            {/* Boca abierta riéndose, con dientes y lengua */}
            <path d="M42 66.5 L58 66.5 Q58 77 50 77 Q42 77 42 66.5 Z" fill="#3b0a1e" stroke={DEEP} strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M44 67.4 L56 67.4 L55.6 69.6 Q50 70.6 44.4 69.6 Z" fill="#fff" />
            <path d="M45.5 74.5 Q50 70.5 54.5 74.5 Q50 77 45.5 74.5 Z" fill="#f472b6" />
          </>
        ) : cara === "feroz" ? (
          // Sonrisa decidida: media luna blanca de dientes apretados
          <path d="M43 67.5 L57 67.5 Q55.5 74.5 50 74.5 Q44.5 74.5 43 67.5 Z" fill="#fff" stroke="#fdba74" strokeWidth="1.6" strokeLinejoin="round" />
        ) : (
          <path d="M45 69 Q50 73.5 55 69" fill="none" stroke={smile} strokeWidth="2.6" strokeLinecap="round" />
        )}

        {/* Sombreros por encima de la cabeza */}
        {extra === "safari" && (
          <>
            <ellipse cx="50" cy="37" rx="33" ry="6.5" fill="#c9a26b" stroke={DEEP} strokeWidth="2.5" />
            <path d="M31 37 C31 22 40 17 50 17 C60 17 69 22 69 37 Z" fill="#d6b47c" stroke={DEEP} strokeWidth="2.5" />
            <rect x="31.5" y="29" width="37" height="5.5" fill="#7c5a2e" />
          </>
        )}
        {extra === "sailor" && (
          <>
            <path d="M30 36 C30 25 40 21 50 21 C60 21 70 25 70 36 Z" fill="#fff" stroke={DEEP} strokeWidth="2.5" />
            <rect x="28" y="33" width="44" height="8" rx="3" fill="#1e3a8a" stroke={DEEP} strokeWidth="2" />
            <circle cx="50" cy="37" r="2.4" fill="#fcff52" />
          </>
        )}
        {extra === "vueltiao" && (
          <>
            <ellipse cx="50" cy="38" rx="37" ry="7.5" fill="#fef3c7" stroke={DEEP} strokeWidth="2.5" />
            <ellipse cx="50" cy="38" rx="30" ry="5" fill="none" stroke="#1c1917" strokeWidth="1.6" strokeDasharray="3 2" />
            <path d="M36 38 C36 26 42 19 50 19 C58 19 64 26 64 38 Z" fill="#fef3c7" stroke={DEEP} strokeWidth="2.5" />
            <path d="M38 26 L41 24 L44 26 L47 24 L50 26 L53 24 L56 26 L59 24 L62 26 M37 32 L40 30 L43 32 L46 30 L49 32 L52 30 L55 32 L58 30 L61 32 L63 31" fill="none" stroke="#1c1917" strokeWidth="1.5" strokeLinejoin="round" />
          </>
        )}
        {extra === "crown" && (
          <>
            <path d="M29 35 L29 20 L39 28 L50 14 L61 28 L71 20 L71 35 Z" fill="#fcff52" stroke={DEEP} strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="39" cy="31" r="2.3" fill="#ec4899" />
            <circle cx="50" cy="30" r="2.6" fill="#22d3ee" />
            <circle cx="61" cy="31" r="2.3" fill="#ec4899" />
          </>
        )}
        {extra === "astronaut" && (
          <>
            <circle cx="50" cy="56" r="36" fill="#bae6fd" fillOpacity="0.2" stroke="#e2e8f0" strokeWidth="4" />
            <path d="M27 46 A25 25 0 0 1 42 29" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          </>
        )}
        {(extra === "gold" || extra === "diamond") && (
          <>
            <Destello x={80} y={24} s={1.3} color={extra === "gold" ? "#fcff52" : "#ecfeff"} />
            <Destello x={19} y={30} s={0.9} color={extra === "gold" ? "#fcff52" : "#ecfeff"} />
          </>
        )}
      </g>
      {/* Borde de sticker: aro blanco por fuera y línea oscura por dentro, para
          que la foto se despegue del fondo oscuro del ranking (fuera del recorte). */}
      <circle cx="50" cy="50" r="47.5" fill="none" stroke={extra === "gold" || extra === "crown" ? "#fcff52" : "#fff"} strokeWidth="4" />
      <circle cx="50" cy="50" r="45.3" fill="none" stroke={DEEP} strokeWidth="1.2" opacity="0.6" />
    </svg>
  );
}
