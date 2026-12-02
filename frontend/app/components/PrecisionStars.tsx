"use client";

// Estrellas por precisión en la win card (GAM-1): las ganadas caen una a una
// (stagger vía animation-delay) y la tercera destella con el prisma cuando la
// ruta es óptima. Las no ganadas quedan apagadas — el patrón de 3 slots hace
// legible cuánto faltó, no solo cuánto se logró.
import { useEstetica } from "../lib/estetica";
import { Stars } from "./icons/Icon3D";

export default function PrecisionStars({ count, label }: { count: 1 | 2 | 3; label: string }) {
  const { nueva } = useEstetica();
  // Estética nueva: las estrellas 3D que se clavan una tras otra (las mismas
  // del resultado de Adivina el país), sin el emoji.
  if (nueva) {
    return (
      <div className="flex items-center justify-center mt-3" role="img" aria-label={label}>
        <Stars n={count} />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center gap-1.5 mt-3" role="img" aria-label={label}>
      {[0, 1, 2].map((i) => {
        const earned = i < count;
        return (
          <span
            key={i}
            aria-hidden
            className={`text-3xl ${
              earned
                ? `star-pop${count === 3 && i === 2 ? " star-prism" : ""}`
                : "opacity-25 grayscale"
            }`}
            style={earned ? { animationDelay: `${i * 0.15}s` } : undefined}
          >
            ⭐
          </span>
        );
      })}
    </div>
  );
}
