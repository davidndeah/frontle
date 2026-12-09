// ============================================================
//  Frontle — País del jugador (la bandera del perfil y del ranking)
//  Antes salía solo de la IP. Dentro de MiniPay el tráfico pasa a menudo por
//  servidores de Opera, así que cientos de jugadores de Kenia, Nigeria o
//  Ghana aparecían con 🇳🇱 (o 🇸🇬 / 🇷🇴). Orden ahora:
//    1. el país que el jugador eligió a mano en Perfil,
//    2. la IP, salvo que caiga en un país de proxy y la zona horaria del
//       teléfono (que el proxy no cambia) diga otro,
//    3. la zona horaria sola, si la IP no respondió.
// ============================================================

import { COUNTRIES } from "./countries";
import { ISLANDS } from "./islands";

const KEY = "frontle_country";

// Países donde Opera tiene los servidores por los que sale el tráfico.
const PROXY_COUNTRIES = new Set(["NL", "SG", "RO", "NO", "DE"]);

// Códigos ISO que se pueden elegir: los del grafo y las islas.
export const PICKABLE_CODES: string[] = Array.from(
  new Set([...Object.values(COUNTRIES).map((c) => c.code), ...ISLANDS.map((i) => i.code)].filter((c) => /^[A-Z]{2}$/.test(c))),
);

export function savedCountry(): string {
  try {
    const v = localStorage.getItem(KEY) ?? "";
    return /^[A-Z]{2}$/.test(v) ? v : "";
  } catch {
    return "";
  }
}

// "" borra la elección y vuelve a la detección automática.
export function saveCountry(code: string): void {
  try {
    if (/^[A-Z]{2}$/.test(code)) localStorage.setItem(KEY, code);
    else localStorage.removeItem(KEY);
  } catch {}
}

// Zona horaria IANA → país. Solo las que importan: los mercados de MiniPay y
// los países que ya juegan. Una zona que no está aquí no adivina nada.
const TZ_COUNTRY: Record<string, string> = {
  // África
  "Africa/Lagos": "NG", "Africa/Nairobi": "KE", "Africa/Accra": "GH", "Africa/Johannesburg": "ZA",
  "Africa/Kampala": "UG", "Africa/Dar_es_Salaam": "TZ", "Africa/Kigali": "RW", "Africa/Lusaka": "ZM",
  "Africa/Blantyre": "MW", "Africa/Harare": "ZW", "Africa/Maputo": "MZ", "Africa/Addis_Ababa": "ET",
  "Africa/Douala": "CM", "Africa/Abidjan": "CI", "Africa/Dakar": "SN", "Africa/Cairo": "EG",
  "Africa/Casablanca": "MA", "Africa/Algiers": "DZ", "Africa/Tunis": "TN", "Africa/Kinshasa": "CD",
  "Africa/Lubumbashi": "CD", "Africa/Brazzaville": "CG", "Africa/Luanda": "AO", "Africa/Gaborone": "BW",
  "Africa/Windhoek": "NA", "Africa/Lome": "TG", "Africa/Porto-Novo": "BJ", "Africa/Ouagadougou": "BF",
  "Africa/Bamako": "ML", "Africa/Niamey": "NE", "Africa/Conakry": "GN", "Africa/Freetown": "SL",
  "Africa/Monrovia": "LR", "Africa/Banjul": "GM", "Africa/Khartoum": "SD", "Africa/Juba": "SS",
  "Africa/Mogadishu": "SO", "Africa/Bujumbura": "BI", "Africa/Libreville": "GA", "Africa/Ndjamena": "TD",
  "Africa/Bangui": "CF", "Africa/Maseru": "LS", "Africa/Mbabane": "SZ", "Indian/Antananarivo": "MG",
  "Indian/Mauritius": "MU",
  // Asia
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Jakarta": "ID", "Asia/Makassar": "ID",
  "Asia/Jayapura": "ID", "Asia/Pontianak": "ID", "Asia/Manila": "PH", "Asia/Kuala_Lumpur": "MY",
  "Asia/Kuching": "MY", "Asia/Singapore": "SG", "Asia/Ho_Chi_Minh": "VN", "Asia/Saigon": "VN",
  "Asia/Bangkok": "TH", "Asia/Karachi": "PK", "Asia/Dhaka": "BD", "Asia/Kathmandu": "NP",
  "Asia/Colombo": "LK", "Asia/Dubai": "AE", "Asia/Riyadh": "SA", "Asia/Tokyo": "JP", "Asia/Seoul": "KR",
  "Asia/Shanghai": "CN", "Asia/Hong_Kong": "HK", "Asia/Istanbul": "TR", "Europe/Istanbul": "TR",
  // América
  "America/Bogota": "CO", "America/Mexico_City": "MX", "America/Lima": "PE", "America/Sao_Paulo": "BR",
  "America/Argentina/Buenos_Aires": "AR", "America/Buenos_Aires": "AR", "America/Santiago": "CL",
  "America/Caracas": "VE", "America/Guayaquil": "EC", "America/La_Paz": "BO", "America/Asuncion": "PY",
  "America/Montevideo": "UY", "America/Panama": "PA", "America/Costa_Rica": "CR", "America/Guatemala": "GT",
  "America/El_Salvador": "SV", "America/Tegucigalpa": "HN", "America/Managua": "NI",
  "America/Santo_Domingo": "DO", "America/Havana": "CU", "America/Port-au-Prince": "HT",
  // Europa (para no "corregir" a quien de verdad está en un país de proxy)
  "Europe/Amsterdam": "NL", "Europe/Bucharest": "RO", "Europe/Oslo": "NO", "Europe/Berlin": "DE",
  "Europe/London": "GB", "Europe/Madrid": "ES", "Europe/Paris": "FR", "Europe/Lisbon": "PT",
  "Europe/Rome": "IT",
};

export function timezoneCountry(): string {
  try {
    return TZ_COUNTRY[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? "";
  } catch {
    return "";
  }
}

// País que se muestra y se manda con la partida.
export function resolvePlayerCountry(ip: string): string {
  const manual = savedCountry();
  if (manual) return manual;
  const tz = timezoneCountry();
  if (ip && !(PROXY_COUNTRIES.has(ip) && tz && tz !== ip)) return ip;
  return tz || ip;
}
