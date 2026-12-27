import type { Metadata } from "next";
import LabAvatares from "./LabAvatares";

// Laboratorio de las fotos de perfil (Bordys de viaje): toda la colección en
// grande, en el tamaño del ranking y en filas de ranking de ejemplo. No está
// enlazado desde ningún lado y no se indexa.
export const metadata: Metadata = {
  title: "Frontle · laboratorio fotos de perfil",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <LabAvatares />;
}
