"use client";

// ============================================================
//  Frontle — Splash de navidad (2 s, una vez por sesión)
//  El logo (globo con la ruta) entra con un rebote, el gorro de Papá Noel
//  le cae encima, el nombre sube con el prisma navideño y nieva un poco.
//
//  Sin destello: el script del <head> pone <html data-splash="1"> antes de
//  pintar (solo en temporada y si esta sesión no lo vio), y el CSS muestra
//  este bloque solo con ese atributo. Aquí solo se marca la sesión y se quita
//  el atributo al terminar. Todo es CSS (transform/opacity); nada por frame.
// ============================================================

import { useEffect } from "react";
import { SPLASH_KEY, SPLASH_MS } from "../lib/season";

export default function SplashNavidad({ greeting }: { greeting: string }) {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.splash !== "1") return;
    try { sessionStorage.setItem(SPLASH_KEY, "1"); } catch {}
    const id = setTimeout(() => { delete root.dataset.splash; }, SPLASH_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="splash-navidad" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          className="splash-copo"
          style={{
            left: `${(i * 53) % 100}%`,
            ["--s" as string]: `${3 + (i % 3) * 2}px`,
            ["--delay" as string]: `${((i * 7) % 10) / 10}s`,
          }}
        />
      ))}
      <div className="splash-logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/splash-logo.webp" alt="" width={160} height={160} className="splash-globo" />
        {/* Gorro: mismas formas que el de Bordy, recortadas a su caja. */}
        <svg className="splash-gorro" viewBox="290 130 870 270">
          <path d="M330 330 C 370 200, 520 140, 680 150 C 840 160, 1000 215, 1070 300 L 1032 322 C 970 268, 950 258, 950 330 Z" fill="#dc2626" />
          <path d="M680 150 C 840 160, 1000 215, 1070 300 L 1048 314 C 990 244, 860 196, 700 182 Z" fill="#b91c1c" />
          <rect x="300" y="300" width="680" height="86" rx="43" fill="#ffffff" />
          <rect x="300" y="352" width="680" height="34" rx="17" fill="#e5e7eb" />
          <circle className="splash-pompon" cx="1088" cy="318" r="54" fill="#ffffff" />
        </svg>
      </div>
      <div className="splash-nombre font-display prism-text">FRONTLE</div>
      <div className="splash-saludo">{greeting}</div>
    </div>
  );
}
