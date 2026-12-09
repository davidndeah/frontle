"use client";

// Separado de season.ts a propósito: layout.tsx (componente de servidor)
// importa SEASON_INIT_SCRIPT de allí y no puede arrastrar hooks de React.
import { useEffect, useState } from "react";

// Hook: lee el atributo que dejó el script del <head> (false en SSR).
export function useNavidad(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(document.documentElement.dataset.season === "navidad");
    read();
    window.addEventListener("frontle-season", read);
    return () => window.removeEventListener("frontle-season", read);
  }, []);
  return on;
}
