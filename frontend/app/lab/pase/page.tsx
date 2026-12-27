import type { Metadata } from "next";
import LabPase from "./LabPase";

// Laboratorio del pase de bienvenida: la tarjeta de sellos en todos sus
// estados, sin jugar 7 días. No está enlazado desde ningún lado y no se indexa.
export const metadata: Metadata = {
  title: "Frontle · laboratorio pase de bienvenida",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LabPase />;
}
