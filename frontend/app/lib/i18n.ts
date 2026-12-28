// ============================================================
//  Frontle — Internacionalización
//  Idiomas de los mercados principales de Celo/MiniPay:
//   ES (Colombia) · EN (Nigeria, Kenia, Ghana, Sudáfrica, Filipinas)
//   PT (Brasil) · FR (África francófona)
//  Los nombres de países se traducen con Intl.DisplayNames (nativo),
//  derivando el código ISO desde la bandera — sin traducir a mano.
// ============================================================

import { COUNTRY_NAMES, getCountry } from "./countries";
import { getIsland } from "./islands";
import { normalize, resolveCountry, type GuessReason } from "./game";

export type Locale = "es" | "en" | "fr" | "pt";
export const LOCALES: Locale[] = ["es", "en", "fr", "pt"];

// Nombres nativos para el selector manual de idioma.
export const LOCALE_LABELS: Record<Locale, string> = {
  es: "Español",
  en: "English",
  fr: "Français",
  pt: "Português",
};

// Idioma por defecto: inglés. Frontle es un producto global (MiniPay),
// así que sin señales del navegador el fallback es inglés, no español.
export const DEFAULT_LOCALE: Locale = "en";
const LOCALE_STORAGE_KEY = "frontle-locale";

// Preferencia manual guardada (o null si no hay / no es válida).
export function savedLocale(): Locale | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const v = localStorage.getItem(LOCALE_STORAGE_KEY);
    return v && (LOCALES as string[]).includes(v) ? (v as Locale) : null;
  } catch {
    return null;
  }
}

// Persiste la elección manual de idioma.
export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {}
}

export function detectLocale(): Locale {
  // 1) La preferencia manual del usuario manda por encima de todo.
  const saved = savedLocale();
  if (saved) return saved;
  // 2) Idioma del navegador; en SSR (sin navigator) o si no lo soportamos, inglés.
  if (typeof navigator === "undefined") return DEFAULT_LOCALE;
  const lang = (navigator.language || DEFAULT_LOCALE).slice(0, 2).toLowerCase();
  return (LOCALES as string[]).includes(lang) ? (lang as Locale) : DEFAULT_LOCALE;
}

// --- Idioma por REGIÓN de conexión (petición de David) ---
// El país (vía IP, ya disponible por getIpCountry) decide el idioma cuando el
// usuario no eligió uno manualmente. Orden final: manual → geo → navegador → en.
const ES_COUNTRIES = "AR BO CL CO CR CU DO EC ES GQ GT HN MX NI PA PE PY SV UY VE".split(" ");
const PT_COUNTRIES = "AO BR CV GW MZ PT ST TL".split(" ");
const FR_COUNTRIES = "BF BJ CD CF CG CI CM FR GA GN HT KM MC MG ML NE SN TD TG".split(" ");
const COUNTRY_LOCALE: Record<string, Locale> = Object.fromEntries([
  ...ES_COUNTRIES.map((c) => [c, "es"]),
  ...PT_COUNTRIES.map((c) => [c, "pt"]),
  ...FR_COUNTRIES.map((c) => [c, "fr"]),
]) as Record<string, Locale>;

// Idioma sugerido para un código de país ISO2 (null si no mapeamos → inglés/navegador).
export function localeForCountry(iso2: string): Locale | null {
  return COUNTRY_LOCALE[iso2?.toUpperCase?.() ?? ""] ?? null;
}

// --- Nombres de país localizados ---
const dnCache: Partial<Record<Locale, Intl.DisplayNames>> = {};
function displayNames(locale: Locale): Intl.DisplayNames | null {
  try {
    if (!dnCache[locale]) {
      dnCache[locale] = new Intl.DisplayNames([locale], { type: "region" });
    }
    return dnCache[locale]!;
  } catch {
    return null;
  }
}

export function countryName(canonical: string, locale: Locale): string {
  // País del grafo o insular (modos quiz) — mismo criterio Intl para ambos.
  const c = getCountry(canonical) ?? getIsland(canonical);
  if (!c) return canonical;
  const dn = displayNames(locale);
  if (!dn) return canonical;
  try {
    const name = dn.of(c.code);
    if (!name || name === c.code) return canonical; // p.ej. XK desconocido
    return name;
  } catch {
    return canonical;
  }
}

// Nombre de país a partir del código ISO alpha-2 (el que guarda `scores`,
// derivado de la IP). Mismo criterio que countryName: nunca se traduce a mano.
export function regionName(code: string, locale: Locale): string {
  const cc = code.toUpperCase();
  const dn = displayNames(locale);
  if (!dn) return cc;
  try {
    return dn.of(cc) || cc;
  } catch {
    return cc;
  }
}

// Bandera emoji desde el código ISO: cada letra → su Regional Indicator.
export function codeToFlag(code: string): string {
  const cc = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return "🏳️";
  return String.fromCodePoint(...[...cc].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

// --- Resolución de input en cualquier idioma ---
// Fábrica: índice normalizado (canónico + los 4 idiomas) sobre CUALQUIER
// lista de nombres. El mundial usa la del grafo; los quiz, la extendida
// con insulares (lib/quiz.ts) — sin tocar el comportamiento del mundial.
export function makeLocalizedResolver(names: readonly string[]): (input: string) => string | null {
  const idx: Record<string, string> = {};
  for (const canonical of names) {
    idx[normalize(canonical)] = canonical;
    for (const loc of LOCALES) {
      idx[normalize(countryName(canonical, loc))] = canonical;
    }
  }
  return (input) => idx[normalize(input)] ?? null;
}

const resolveGraphLocalized = makeLocalizedResolver(COUNTRY_NAMES);

export function resolveLocalized(input: string): string | null {
  return resolveGraphLocalized(input) ?? resolveCountry(input);
}

export function suggestLocalized(
  input: string,
  locale: Locale,
  limit = 6,
  names: readonly string[] = COUNTRY_NAMES
): string[] {
  const q = normalize(input);
  if (!q) return [];
  const starts: string[] = [];
  const contains: string[] = [];
  for (const canonical of names) {
    const loc = normalize(countryName(canonical, locale));
    const canon = normalize(canonical);
    if (loc.startsWith(q) || canon.startsWith(q)) starts.push(canonical);
    else if (loc.includes(q) || canon.includes(q)) contains.push(canonical);
  }
  return [...starts, ...contains].slice(0, limit);
}

// --- Cadenas de UI ---
type Dict = {
  tagline: string;
  daily: string;
  optimal: (n: number) => string;
  legend: { origin: string; destination: string; good: string; lateral: string; far: string };
  placeholder: string;
  used: (n: number) => string;
  free: string;
  loadingMap: string;
  winPerfect: string;
  winNormal: string;
  winText: (guesses: number, optimal: number, perfect: boolean) => string;
  starsLabel: (n: number) => string;
  share: string;
  copied: string;
  comeback: string;
  retry: string;
  paying: string;
  payFailed: string;
  payCancelled: string;
  payNoFunds: (amount: string) => string;
  payNoGas: string;
  // Requisito MiniPay (Graceful Degradation): app mono-stablecoin debe
  // explicar que solo acepta USDT y cómo llegar ahí desde otra stablecoin.
  usdtOnly: string;
  // Overlay del pago de pistas: el cronómetro se pausa durante la confirmación.
  payTimerPaused: string;
  // Nota generica de espera on-chain (overlay de transaccion). Repite el
  // sentido de coins.stepNote a proposito: esa vive en el namespace de la
  // tienda y esto lo usa cualquier transaccion.
  txKeepOpen: string;
  // Liga semanal (v2 Fase 1: ranking de XP en seco, sin premio todavía).
  liga: {
    title: string;
    dry: string;
    empty: string;
    loading: string;
    you: string;
    // Nombre propio marcado: "Sofia (Tu)". Se muestra el nombre y NO solo
    // "Tu": en una tabla de nombres, verse por el propio es lo que la hace
    // legible de un vistazo.
    youNamed: (name: string) => string;
    /** Título del top 10 de la semana cerrada, al final de la liga. */
    lastWeek: string;
    /** Bajo `lastWeek`: con podio registrado / mientras se asigna. */
    lastWeekNote: string;
    lastWeekPending: string;
    /** Regla sobre el reparto y rótulo de la línea de corte tras el 3.º. */
    top3Only: string;
    prizeCut: string;
    closes: (time: string) => string;
    needWallet: string;
    // Premio de la semana. Solo se muestran cuando el pot on-chain existe;
    // si no, sigue mandando `dry` ("los premios llegan pronto").
    prize: (amount: string) => string;
    split: string;
    // Cabecera de la tabla de la liga (del 4.º puesto en adelante).
    colRank: string;
    colPoints: string;
  };
  // Código de los videos de YouTube → monedas (migración 0037).
  videoCode: {
    title: string;
    sub: (n: number) => string;
    placeholder: string;
    claim: string;
    watch: string;
    ok: (n: number) => string;
    bad_code: string;
    used_code: string;
    already_today: string;
    too_many: string;
    blocked: string;
    identity: string;
    no_player: string;
    network: string;
  };
  // Tienda de monedas (v2 Fase 2): pistas y reintentos de los modos de la liga.
  coins: {
    shop: string;
    shopSub: string;
    buy: string;
    blurb: string;
    balance: (n: number) => string;
    bought: (n: number) => string;
    pending: string;
    failed: string;
    noFunds: string;
    cost: (n: number) => string;
    // Compra suelta (1/2/5/10) y aviso del mínimo por transacción.
    units: string;
    minNote: (amount: string) => string;
    // La tienda se puede abrir sin billetera; comprar, no.
    needWallet: string;
    // Progreso de la compra. La billetera de correo firma sin mostrar NADA,
    // así que este es el único aviso de que algo está pasando.
    steps: {
      checking: string;
      signing: string;
      confirming: string;
      crediting: string;
    };
    stepNote: string;
    // Gasto fallido que NO es falta de saldo (ver CoinSpendNotice).
    otherDevice: string;
    spendFailed: string;
  };
  // Aviso de XP al ganar en los modos libres (Regiones, Quiz, Práctica).
  xpWin: {
    title: string;
    loading: string;
    gained: (n: number) => string;
    capped: string;
    rank: (pos: number, players: number) => string;
    total: (xp: number) => string;
    needWallet: string;
    close: string;
    // Bloque de la pantalla de victoria del reto diario: XP ganado, puesto en
    // la liga semanal y puesto en el ranking de hoy.
    weeklyLabel: string;
    dailyLabel: string;
    // Bajo el puesto de hoy: es provisional hasta el cierre y solo el #1 de
    // cada nivel cobra. Sin esto, un 2.º recién terminado cree que ganó.
    dailyLeading: string;
    dailyProvisional: string;
    // Formato corto "#3 de 120", compartido por los dos puestos.
    position: (pos: number, players: number) => string;
    alreadyEarned: string;
  };
  // Volver a jugar en los modos libres: gratis mientras queden rondas con XP,
  // y con monedas a partir de ahí.
  replay: {
    freeLeft: (n: number) => string;
    paid: (coins: number) => string;
    paidNote: string;
    /** Botón de ronda pagada que SÍ da XP (tras agotar las gratis). */
    paidXp: (coins: number, xp: number) => string;
    paidXpLeft: (n: number) => string;
  };
  // Recuperar la wallet en este dispositivo (lib/secret.ts → recoverIdentity).
  identity: {
    recover: string;
    recovering: string;
    done: string;
    hint: string;
    cancelled: string;
    wrongWallet: string;
    noFunds: string;
    failed: string;
  };
  // Tarjeta de racha (v2 Fase 3): congelar y reparar con monedas.
  streakCard: {
    days: string;
    freezeHint: string;
    buyFreeze: string;
    freezeBought: string;
    freezeMax: string;
    repair: (days: number) => string;
    repaired: string;
    notRepairable: string;
    needCoins: string;
    otherDevice: string;
  };
  footer: string;
  footerDisclaimer: string;
  hintsTitle: string;
  hintInitial: string;
  hintSilhouetteNext: string;
  hintSilhouetteAll: string;
  hintNextInitial: (letter: string) => string;
  nextChallenge: (time: string) => string;
  prize: (amount: string) => string;
  levelPrize: (amount: string) => string;
  noWallet: string;
  connectToRank: string;
  connectWallet: string;
  connectBenefit: string;
  connectToPlay: string;
  openInMiniPay: string;
  emailLogin: string;
  welcomeBonus: (amount: string) => string;
  bonusDismiss: string;
  levels: { easy: string; medium: string; hard: string };
  serverGame: { startError: string; finishError: string; payPending: string };
  phone: { title: string; body: string; how: string; recheck: string; checking: string; still: string; close: string };
  nameLock: { rule: string; locked: (date: string) => string };
  levelGate: {
    title: (level: string) => string;
    body: (used: string, level: string, price: string) => string;
    pay: (price: string) => string;
    cancel: string;
    capTitle: string;
    capBody: string;
    capOk: string;
  };
  chooseLevel: string;
  tabs: { jugar: string; modos: string; ranking: string; perfil: string };
  // Inicio y pestaña Modos: cierres de ranking, puerta a los modos y Aprender.
  hub: { featured: string; rushRules: string; rushNext: string; closings: string; dailyRanking: string; weeklyLeague: string; modesTitle: string; modesSub: string; learnTitle: string };
  // Pantalla del reto: entrada con el globo y panel de pistas.
  challenge: { skipIntro: string; hintLetter: string; hintLetterMore: string; hintNext: string; hintAll: string; letterTitle: string };
  profileGuest: string;
  profileConnected: string;
  profileConnectHint: string;
  namePlaceholder: string;
  statDays: string;
  statBestToday: string;
  statPrizes: string;
  walletBalanceTitle: string;
  deposit: string;
  addressCopied: string;
  language: string;
  myCountry: string;
  navidad: { greeting: string; toggle: string; hint: string; splash: string };
  // Popup de agradecimiento (una vez): comunidad + redes.
  gracias: { title: string; body: string; prizes: string; follow: string; x: string; youtube: string; close: string };
  // Tienda (monedas · racha · fotos de perfil, migración 0041).
  tienda: {
    title: string;
    tabs: { coins: string; streak: string; photos: string };
    photosSub: string;
    groups: { free: string; coins: string; paid: string; earned: string };
    names: Record<string, string>;
    earn: { pass: string; streak30: string; champion: string };
    use: string;
    inUse: string;
    locked: string;
    free: string;
    bought: string;
    chosen: string;
    noCoins: string;
    identity: string;
    owned: string;
    pending: string;
    paidNote: string;
    tapToChange: string;
    open: string;
    reset: string;
  };
  // Pase de bienvenida (migración 0040): tarjeta de 8 sellos.
  pase: {
    title: string;
    sub: (total: number) => string;
    hello: string;
    dayShort: (n: number) => string;
    gift: string;
    firstHint: (n: number) => string;
    playToday: (n: number, daysLeft: number) => string;
    comeBack: (n: number, daysLeft: number) => string;
    done: string;
  };
  // Bono de regreso (migración 0039) y el reto diario destacado para el nuevo.
  retorno: {
    tomorrowTitle: (n: number) => string;
    tomorrowSub: string;
    grantedTitle: (n: number) => string;
    grantedSub: string;
    heroNew: string;
    heroNewHook: (n: number) => string;
    heroReturn: (n: number) => string;
    playFirst: string;
    nudgeTitle: string;
    nudgeSub: string;
    nudgeCta: string;
  };
  countryAuto: string;
  audio: string;
  music: string;
  effects: string;
  legalTerms: string;
  legalPrivacy: string;
  legalSupport: string;
  learnBubbles: string[];
  practiceSoon: string;
  practiceMode: string;
  practiceFree: string;
  practiceHint: string;
  practiceNextRound: string;
  practiceExit: string;
  // Duelos 1 contra 1 (lib/duels.ts, components/DuelsGame.tsx)
  duels: {
    title: string;
    cardSub: (pending: number) => string;
    /** Aviso en Inicio: alguien te retó (name null = alias desconocido). */
    inboxTitle: (name: string | null, n: number) => string;
    inboxSub: string;
    inboxCta: string;
    /** Lector de pantalla: globo de la pestaña Modos. */
    inboxTab: (n: number) => string;
    intro: string;
    tabPending: string;
    tabNew: string;
    tabHistory: string;
    noWallet: string;
    identity: string;
    loadError: string;
    retry: string;
    emptyPending: string;
    emptyHistory: string;
    from: (name: string) => string;
    aPlayer: string;
    expiresIn: (time: string) => string;
    waitingFor: (name: string | null) => string;
    play: string;
    resume: string;
    haveCode: string;
    codePlaceholder: string;
    join: string;
    codeErrors: Record<string, string>;
    pickRival: string;
    searchPlaceholder: string;
    recentPlayers: string;
    noPlayers: string;
    anyone: string;
    anyoneSub: string;
    level: string;
    start: string;
    hintPenalty: (seconds: number) => string;
    penalty: (hints: number, seconds: number) => string;
    mark: (countries: number, time: string) => string;
    target: (name: string, mark: string) => string;
    sentTitle: string;
    sentTo: (name: string) => string;
    sentOpen: string;
    codeLabel: string;
    share: string;
    copy: string;
    copied: string;
    shareFailed: string;
    /** Invitación que se comparte. `auto`: el link ya abre el duelo (web);
     *  si no, hay que escribir el código (deeplink de MiniPay, sin parámetros).
     *  Los *asteriscos* son negrita en WhatsApp y Telegram. */
    shareMessage: (o: { mark: string; level: string; code: string; link: string; auto: boolean }) => string;
    copyInvite: string;
    inviteCopied: string;
    previewLabel: string;
    resultWin: string;
    resultLose: string;
    resultTie: string;
    waiting: string;
    noPlay: string;
    winnerTag: string;
    countriesWord: (n: number) => string;
    hintsShort: (n: number) => string;
    summaryTitle: string;
    playedOn: (date: string) => string;
    close: string;
    win: string;
    lose: string;
    tie: string;
    expired: string;
    you: string;
    rival: string;
    rematch: string;
    back: string;
    record: (wins: number, losses: number, name: string) => string;
    askName: string;
    setName: string;
    practiceCta: string;
    genericError: string;
    tooMany: string;
    leftToday: (left: number, max: number) => string;
    noneLeft: string;
    xpRule: (win: number, lose: number, tie: number) => string;
    xpGained: (xp: number) => string;
    noXp: string;
  };
  // Modo Regiones (marco del juego; los nombres de subdivisiones van en idioma local)
  region: {
    challengeOfDay: string;
    timerStarts: string;
    chooseOtherMode: string;
    modeFooter: (title: string) => string;
    // `gender` solo lo usan es/pt/fr para el artículo/contracción correctos
    // ("un"/"una", "del"/"de la"…); en/pt-sin-género lo ignoran.
    placeholder: (noun: string, gender: "m" | "f") => string;
    optimalRoute: (n: number, noun: string) => string;
    winText: (guesses: number, optimal: number, perfect: boolean, noun: string) => string;
    used: (n: number) => string;
    bestToday: (n: number, noun: string) => string;
    hintInitial: (noun: string, gender: "m" | "f") => string;
    hintSilNext: (noun: string, gender: "m" | "f") => string;
    hintSilAll: (nounMany: string, gender: "m" | "f") => string;
    hintNextInitial: (letter: string, noun: string, gender: "m" | "f") => string;
  };
  // Selector de modos (paso "modes" del tab Jugar)
  modes: {
    dailyTitle: string; dailySub: string;
    regionsTitle: string; regionsSub: string; new: string;
    play: (title: string) => string; moreCountries: string;
    moreModesTitle: string; moreModesSub: string;
  };
  a11y: {
    country: string;
    sound: string;
    music: (muted: boolean) => string;
    effects: (muted: boolean) => string;
    zoomIn: string;
    zoomOut: string;
    recenter: string;
    settings: string;
  };
  // Prompt de alias al registrarse
  name: { title: string; sub: string; save: string; skip: string };
  // Cabecera del home (título + strip de gamificación)
  home: { titlePre: string; titleWord: string; streak: string; level: (n: number) => string; milestone: (n: number) => string; pendingToday: string };
  // Home v5 (HOME-COMPACTO): respuesta al feedback de MiniPay — al abrir la
  // app el jugador no entendía qué es Frontle ni qué se esperaba de él. Ver
  // docs/design/home-v5.html.
  homeIntro: {
    // Qué ES Frontle, en boca de Bordy. Ocupa su burbuja SOLO mientras el
    // jugador no haya resuelto ningún reto; después vuelve el saludo de
    // siempre (bordyStreak / bordyQuips), que es lo que le sirve a quien ya
    // sabe jugar. Sustituye a la vieja línea de 10 px dentro del héroe, que
    // nadie leía.
    whatIs: string;
    // Cabecera plegable de los tres pasos.
    howTitle: string;
    // Los tres pasos del reto diario. Exactamente tres: es el resumen, no el
    // tutorial (ese es BordyTutorial, con su tablero animado).
    steps: string[];
    // Pie del asomo del ranking en el home. El título de ese bloque reutiliza
    // rankingTitle, y la etiqueta de la fila propia, liga.youNamed.
    seeAll: string;
  };
  // Home v2 (REDISEÑO-HOME): Bordy anfitrión + héroe del reto sellado + grilla
  // de modos gratis. Ver docs/design/home-v4.html — mockup de referencia.
  dailyHero: {
    bordyStreak: (n: number) => string;
    bordyNoStreak: string;
    // Frases sueltas de Bordy sin racha que hablar — rotan con
    // bordyNoStreak (que sigue existiendo por separado: es la única con
    // información real que perder — "empecemos una racha" — así que no
    // se mete a rotar con las demás como una más). El header con Bordy
    // ahora abre el menú (tutorial/tienda/perfil/soporte), así que varias
    // invitan a tocarlo.
    bordyQuips: string[];
    // (La vieja `howToPlay` — la línea de 10 px dentro del héroe que explicaba
    // la mecánica — vive ahora en homeIntro.whatIs, en la burbuja de Bordy y a
    // tamaño legible. Ver docs/design/home-v5.html.)
    live: string;
    closesIn: (time: string) => string;
    potLabel: string;
    // Premio de la liga semanal, junto al del día en el reto (rótulo corto).
    weekPotLabel: string;
    countryCount: (n: number) => string;
    freeTitle: string;
    freeSub: string;
    xpBadge: (n: number) => string;
  };
  // Puntos Frontle (GAM-5): recompensa por resolver aunque no ganes el pot
  points: { earned: (n: number) => string; total: (n: number) => string };
  // Logros del perfil (GAM-3)
  achievements: {
    title: string;
    unlockedLabel: string;
    lockedLabel: string;
    items: Record<"firstWin" | "optimalRoute" | "twoContinents" | "streak3" | "streak7" | "hardSolved", { title: string; desc: string }>;
  };
  // `signIn` es el chip del header cuando aún no hay wallet ni alias.
  // `signOut` solo se ofrece a las sesiones de correo (Privy): la wallet de
  // MiniPay la inyecta el navegador y la dapp no puede desconectarla.
  walletSheet: { title: string; connectedAs: string; signIn: string; signOut: string; signOutHint: string; needDaily: string; needDailyShort: string; practiceInstead: string };
  // Sheet del header que agrupa idioma + audio (botón ⚙️)
  settingsSheet: { title: string; language: string; theme: string; themes: { default: string; premium: string } };
  // Menú de Bordy (lo que abre el FAB): atajos a lo que ya existe
  bordyMenu: {
    open: string; title: string; sub: string;
    tutorial: string; tutorialHint: string;
    /** Botón para repetir el tutorial del modo que se está jugando. */
    replayTutorial: string;
    /** Encabezado de la lista de modos para aprender (desde el inicio). */
    learnTitle: string;
    shop: string; shopHint: string;
    profile: string; profileHint: string;
    settings: string; settingsHint: string;
    support: string; supportHint: string;
  };
  comingSoon: string;
  // Nombres de continente (pistas de los modos quiz)
  continents: Record<"AF" | "EU" | "AS" | "NA" | "SA" | "OC", string>;
  // Modos quiz (Adivina la bandera / el contorno)
  quiz: {
    flagTitle: string; flagSub: string;
    outlineTitle: string; outlineSub: string;
    whichCountry: string;
    hintBtn: string;
    continentIn: (name: string) => string;
    borders: (n: number) => string;
    island: string;
    initial: (letter: string) => string;
    crossFlag: string; crossOutline: string;
    tries: (n: number) => string;
    wrong: string;
    correct: (name: string) => string;
    /** Aviso al cambiar de nivel a mitad de ronda: no se rerollea el reto. */
    levelNextRound: string;
  };
  // Flag Rush: 10 banderas por ventana de 8 h (supabase/functions/game/rush.ts)
  rush: {
    title: string; sub: string;
    rules: string;
    windows: string;
    windowState: Record<"jugada" | "abierta" | "pendiente" | "pasada", string>;
    xpToday: (x: number, max: number) => string;
    play: string; resume: string;
    playedTitle: string;
    nextIn: (wait: string) => string;
    lessThanMinute: string;
    progress: (n: number, total: number) => string;
    secondsLeft: (s: number) => string;
    timeUp: string;
    right: string;
    wasIt: (name: string) => string;
    score: (c: number, total: number) => string;
    gained: (x: number) => string;
    noXp: string;
    capped: string;
    sanctioned: string;
    practice: string; practiceTag: string; practiceAgain: string;
    practiceNote: string;
    back: string;
    loading: string;
    errNoPlayer: string;
    errIdentity: string;
    errImage: string;
    errNetwork: string;
    retry: string;
    mockBadge: string;
    /** Aviso antes de jugar: salir con una bandera a la vista es fallo. */
    leaveWarning: string;
    /** Lo que se explica al volver tras salir con una bandera a la vista. */
    leftFail: string;
  };
  // Sustantivo localizado por tipo de subdivisión (singular/plural). `gender`
  // ("m"/"f") es el mismo en es/pt/fr para un nounKey dado (cognados
  // románicos: provincia/província/province y región/região/région son
  // femeninas en las tres; departamento/estado son masculinos en las tres) —
  // en inglés no aplica, pero el campo existe igual por consistencia de tipo.
  // Lo usan los templates de `region.*` para elegir artículo/contracción
  // correctos: antes venían fijos en masculino ("un región", "todos los
  // regiones"), que suena mal apenas la subdivisión es femenina.
  subdivisionNoun: Record<"department" | "state" | "province" | "region", { one: string; many: string; gender: "m" | "f" }>;
  tutorialSteps: string[];
  tutNext: string;
  tutPlay: string;
  dontShowAgain: string;
  skipTutorial: string;
  ready: string;
  go: string;
  fullTutorial: string;
  coachSteps: string[];
  coachSkip: string;
  coachDone: string;
  /** Botón de ayuda que reproduce el recorrido del modo. */
  coachReplay: string;
  /** Recorrido corto propio de cada modo (2 pasos), sobre la pantalla real. */
  modeCoach: { region: string[]; practice: string[]; quiz: string[] };
  rankingTitle: string;
  // Sub-tabs del ranking: reto diario (marca+tiempo) vs liga semanal (XP).
  // dailyPrize/weeklyPrize: rótulo del premio en las tarjetas que hacen de
  // pestañas en Ranking. players: total bajo el título de la tabla.
  review: { title: string; body: string; ok: string };
  rankTabs: { daily: string; weekly: string; dailyPrize: string; weeklyPrize: string; players: (n: number) => string };
  bestToday: (n: number) => string;
  noScoreYet: string;
  rankingNote: string;
  // Ranking diario: aviso sobre el podio y etiqueta bajo el #1. El podio de
  // 3 se lee como "los 3 cobran" (así es en la liga semanal), pero en el
  // diario solo cobra el primero de cada nivel.
  dailyPrizeRule: string;
  podiumPrize: string;
  prizesTitle: string;
  prizeRow: (amount: string) => string;
  // Etiqueta de un premio de la liga semanal (en vez del nivel del diario).
  weeklyPrizeTag: (place: number) => string;
  // Popup al entrar con premios sin reclamar.
  prizePopup: { title: string; sub: (total: string) => string; later: string; done: string };
  prizeClaim: string;
  prizeClaiming: string;
  prizeClaimedMsg: string;
  prizeClaimError: string;
  prizeClaimNoGas: string;
  // Ganadores del último día cerrado (tab Ranking)
  winnersTitle: string;
  winnersEmpty: string;
  noWinner: string;
  prizeClaimedLabel: string;
  // El reclamo vive solo en Perfil; desde el Ranking se enlaza allí.
  claimInProfile: string;
  play: string;
  timerHint: string;
  timeLabel: string;
  colPlayer: string;
  colRoute: string;
  colTime: string;
  // Etiqueta para quien jugó antes de que existiera el nombre de perfil.
  // Se muestra junto a la dirección truncada: "Jugador 0df8…a1c3".
  anonPlayer: string;
  rankingEmpty: string;
  rankingLoading: string;
  feedback: (r: GuessReason, ctx: { country?: string; end: string; quality?: string; input: string }) => string;
  stats: {
    back: string;
    title: string;
    subtitle: (chain: string) => string;
    today: string;
    dayNo: (n: number) => string;
    prize: string;
    plays: string;
    players: string;
    community: string;
    since: (date: string) => string;
    daysPlayed: string;
    countries: string;
    activeMonth: string;
    retention: string;
    retentionHint: string;
    noCohort: string;
    onchain: string;
    txTotal: string;
    onchainUsers: string;
    failedRate: string;
    byAction: string;
    partialData: string;
    topCountries: string;
    last30d: string;
    economy: string;
    // Antes decía "contratos v1 + v2": con FrontleWeekly ya son tres, y estas
    // secciones suman los tres.
    allContracts: string;
    // La actividad on-chain también cuenta la tesorería: desde sep-2026 los
    // pagos de jugadores entran ahí, no a los contratos.
    contractsAndTreasury: string;
    prizesPaid: string;
    daysClosed: string;
    playerFunds: string;
    playerFundsHint: string;
    protocolFees: string;
    protocolFeesHint: string;
    // Métricas on-chain que exige el formulario de listado.
    txDay: string;
    txWeek: string;
    txMonth: string;
    volume: string;
    volumeHint: string;
    feesUsd: string;
    feesUsdHint: string;
    // Liga semanal (v2) y monedas: la otra mitad de la economía.
    weeklyTitle: string;
    weeklyThisWeek: string;
    weeklyPot: string;
    weeklyPlayers: string;
    weeklyPrizes: string;
    weeksClosed: string;
    weeklySplit: string;
    coinsTitle: string;
    coinsSold: string;
    coinsSpent: string;
    coinsHolders: string;
    coinsNote: string;
    moneyTitle: string;
    money1: string;
    money2: (pot: string, fee: string) => string;
    money3: string;
    money4: string;
    contractsTitle: string;
    contractInUse: string;
    contractLegacy: string;
    contractWeekly: string;
    contractsNote: string;
    verified: string;
    unverified: string;
    sourceOpen: string;
    supportTitle: string;
    supportNote: string;
    supportEmail: string;
    footerTerms: string;
    footerPrivacy: string;
  };
};

const STRINGS: Record<Locale, Dict> = {
  es: {
    tagline: "Conecta países por sus fronteras",
    daily: "Reto del día",
    optimal: (n) => `Ruta óptima: ${n} países`,
    legend: { origin: "Origen", destination: "Destino", good: "Bien", lateral: "Lateral", far: "Lejos" },
    placeholder: "Escribe un país…",
    used: (n) => `Países usados: ${n}`,
    free: "1ª partida gratis",
    loadingMap: "Cargando mapa…",
    winPerfect: "¡Ruta perfecta! 🏆",
    winNormal: "¡Lo lograste! 🎉",
    winText: (g, o, p) =>
      p ? `Conectaste con ${g} países — la ruta óptima.` : `Conectaste con ${g} países (la óptima era ${o}).`,
    starsLabel: (n) => `${n} de 3 estrellas`,
    share: "Compartir resultado",
    copied: "¡Copiado!",
    comeback: "Vuelve mañana para el siguiente reto 🗓️",
    retry: "Reintentar para mejorar tu marca",
    paying: "Procesando pago…",
    payFailed: "No se pudo completar el pago. Intenta de nuevo.",
    payCancelled: "Pago cancelado.",
    payNoFunds: (a) => `Saldo insuficiente: esta compra cuesta ${a}. Agrega dinero a tu billetera para continuar.`,
    payNoGas: "Tu billetera no tiene saldo para la comisión de red. El saldo de bienvenida ya se agotó; agrega dinero para pagar pistas o reintentos.",
    usdtOnly: "Frontle acepta solo USDT. Si tu saldo está en otra stablecoin (USDC o USDm), cámbialo a USDT en MiniPay primero.",
    payTimerPaused: "El tiempo está en pausa mientras se confirma el pago. Sigue al confirmarse.",
    txKeepOpen: "Puede tardar hasta un minuto. No cierres la app.",
    liga: {
      title: "Liga semanal",
      dry: "Temporada de prueba: suma XP jugando cualquier modo. Los premios llegan pronto.",
      empty: "Nadie ha sumado XP esta semana. ¡Juega cualquier modo y estrena la tabla!",
      loading: "Cargando la liga de la semana…",
      you: "Tú",
      youNamed: (n) => `${n} (Tú)`,
      lastWeek: "Ganadores de la semana pasada",
      lastWeekNote: "Los 3 primeros ganaron premio",
      lastWeekPending: "Asignando los premios del top 3…",
      top3Only: "Solo el top 3 gana premio",
      prizeCut: "Fin de la zona de premio",
      closes: (time) => `Cierra en ${time}`,
      needWallet: "Conecta tu billetera para competir en la liga y cobrar el premio.",
      prize: (a) => `🏆 Premio de la semana: ${a}`,
      split: "Se reparte entre los 3 primeros: 50% · 30% · 10%.",
      colRank: "Puesto",
      colPoints: "Puntos",
    },
    videoCode: {
      title: "Código de video",
      sub: (n) => `Busca el código en nuestros videos de YouTube y gana ${n} 🪙 gratis. Un código al día.`,
      placeholder: "Ej. ANDES26",
      claim: "Canjear",
      watch: "Ver videos",
      ok: (n) => `¡Listo! +${n} 🪙`,
      bad_code: "Ese código no existe o ya venció.",
      used_code: "Ya canjeaste este código.",
      already_today: "Ya canjeaste un código hoy. Vuelve mañana.",
      too_many: "Demasiados intentos hoy. Prueba mañana.",
      blocked: "Esta cuenta no puede canjear códigos por ahora.",
      identity: "No pudimos verificar este dispositivo. Inténtalo más tarde.",
      no_player: "Juega una partida para poder canjear códigos.",
      network: "Sin conexión. Inténtalo de nuevo.",
    },
    coins: {
      shop: "Tienda de monedas",
      shopSub: "Pistas y nuevos intentos para la liga",
      buy: "Comprar",
      blurb: "Las monedas pagan pistas y nuevos intentos en los modos de la liga, al instante y sin esperas. Cada compra hace crecer el premio semanal.",
      balance: (n) => `Tienes ${n} 🪙`,
      bought: (n) => `¡Listo! Se acreditaron ${n} 🪙.`,
      pending: "Pago enviado. Tus monedas se acreditan en cuanto la red confirme.",
      failed: "No se pudo completar la compra. Intenta de nuevo.",
      noFunds: "Saldo insuficiente para este paquete. Agrega dinero y vuelve.",
      cost: (n) => `${n} 🪙`,
      units: "O compra sueltas",
      minNote: (a) => `Las compras de menos de ${a} USDT no están disponibles por ahora.`,
      needWallet: "Necesitas una billetera para comprar monedas. Entra con tu correo y te creamos una.",
      steps: {
        checking: "Revisando tu saldo…",
        signing: "Enviando el pago…",
        confirming: "Confirmando en la red…",
        crediting: "Acreditando tus monedas…",
      },
      stepNote: "Puede tardar hasta un minuto. No cierres la app.",
      otherDevice: "Tus monedas están a salvo, pero tu cuenta está activa en otro dispositivo. Actívala aquí con una confirmación para usarlas.",
      spendFailed: "No pudimos usar tus monedas. Revisa tu conexión e inténtalo de nuevo.",
    },
    xpWin: {
      title: "XP ganado",
      loading: "Calculando tu puesto…",
      gained: (n) => `+${n} XP`,
      capped: "Ya sumaste todo el XP que da este modo hoy. Puedes seguir jugando para practicar: vuelve mañana para más XP.",
      rank: (pos, players) => `Vas #${pos} de ${players} en la liga`,
      total: (xp) => `${xp} XP esta semana`,
      needWallet: "Conecta tu billetera para ganar XP y competir en la liga semanal.",
      close: "Seguir",
      weeklyLabel: "Liga semanal",
      dailyLabel: "Ranking de hoy",
      dailyLeading: "¡Vas primero! Si nadie te supera antes de las 00:00 UTC, el premio del día es tuyo.",
      dailyProvisional: "Puesto provisional hasta las 00:00 UTC. Solo el #1 de cada nivel gana el premio del día.",
      position: (pos, players) => `#${pos} de ${players}`,
      alreadyEarned: "Ya sumaste el XP de este reto hoy.",
    },
    replay: {
      freeLeft: (n) => `Te quedan ${n} con XP hoy`,
      paid: (coins) => `Jugar otra vez · ${coins} 🪙`,
      paidNote: "Ya no suma XP: es solo para practicar.",
      paidXp: (coins, xp) => `Jugar otra vez · ${coins} 🪙 · +${xp} XP`,
      paidXpLeft: (n) => (n === 1 ? "Te queda 1 ronda pagada con XP hoy" : `Te quedan ${n} rondas pagadas con XP hoy`),
    },
    identity: {
      recover: "Activar este dispositivo",
      recovering: "Confirmando…",
      done: "Listo: este dispositivo ya está activo.",
      hint: "Es una confirmación de 0 USDT: solo pagas la comisión de red.",
      cancelled: "Cancelado. Puedes intentarlo cuando quieras.",
      wrongWallet: "Abre Frontle con la misma wallet de tu cuenta.",
      noFunds: "Necesitas un poco de saldo para la comisión de red.",
      failed: "No se pudo activar. Intenta de nuevo.",
    },
    streakCard: {
      days: "días seguidos",
      freezeHint: "Un congelador cubre un día que no puedas jugar y mantiene viva tu racha. Puedes guardar hasta 2.",
      buyFreeze: "Comprar congelador",
      freezeBought: "¡Congelador listo! Se usará solo si faltas un día.",
      freezeMax: "Ya tienes 2 congeladores guardados.",
      repair: (days) => `Recuperar racha de ${days}`,
      repaired: "¡Racha recuperada!",
      notRepairable: "Esa racha ya no se puede recuperar.",
      needCoins: "No te alcanzan las monedas. Consigue más en la tienda.",
      otherDevice: "Tu cuenta está activa en otro dispositivo. Actívala aquí con una confirmación.",
    },
    footer: "Frontle · Juego diario de geografía · Hecho en Colombia",
    footerDisclaimer: "Frontle es operado de forma independiente y no está afiliado a Opera ni a MiniPay.",
    hintsTitle: "Pistas",
    hintInitial: "Inicial del siguiente país",
    hintSilhouetteNext: "Silueta del siguiente país",
    hintSilhouetteAll: "Silueta de todos los países",
    hintNextInitial: (l) => `El siguiente país empieza por «${l}»`,
    nextChallenge: (t) => `Nuevo reto en ${t}`,
    prize: (a) => `🏆 Premio de hoy: ${a}`,
    levelPrize: (a) => `🏅 Premio de este nivel: ${a}`,
    noWallet: "Abre Frontle en MiniPay para pistas y reintentos.",
    connectToRank: "🔗 Conecta tu billetera para entrar al ranking",
    connectWallet: "🔗 Conectar billetera",
    connectBenefit: "Para el ranking y las pistas",
    connectToPlay: "Conéctate para jugar",
    openInMiniPay: "Conéctate con tu billetera o correo para jugar, o abre Frontle desde MiniPay.",
    emailLogin: "✉️ Entrar con correo",
    welcomeBonus: (a) => `¡Hola! Soy Bordy 👋 Te regalé ${a} de bienvenida para pistas o reintentos. ¡A jugar! 🎁`,
    bonusDismiss: "¡Gracias!",
    levels: { easy: "Fácil", medium: "Medio", hard: "Difícil" },
    serverGame: { startError: "No pudimos abrir la partida. Revisa tu conexión e inténtalo de nuevo.", finishError: "No pudimos registrar tu marca en el ranking. Revisa tu conexión.", payPending: "Tu pago está hecho y aún se está confirmando. Toca Jugar de nuevo en unos segundos: no se te cobrará otra vez." },
    phone: {
      title: "Verifica tu número en MiniPay",
      body: "Para jugar el reto diario y competir en la liga semanal necesitas tener tu número de teléfono verificado en MiniPay. Así cada jugador es una persona real y la competencia es justa.",
      how: "Abre tu perfil en MiniPay, verifica tu número de teléfono y vuelve aquí.",
      recheck: "Ya lo verifiqué",
      checking: "Comprobando…",
      still: "Todavía no vemos tu número verificado. Puede tardar unos minutos.",
      close: "Ahora no",
    },
    nameLock: { rule: "Solo puedes cambiar tu nombre una vez cada 7 días.", locked: (d) => `Podrás cambiar tu nombre de nuevo el ${d}.` },
    levelGate: {
      title: (lv) => `Jugar ${lv}`,
      body: (used, lv, price) => `Hoy ya usaste tu intento gratis en ${used}. Jugar ${lv} cuesta ${price}, que van al premio del día.`,
      pay: (price) => `Pagar ${price} y jugar`,
      cancel: "Ahora no",
      capTitle: "Ya vas ganando en 2 niveles",
      capBody: "Cada jugador puede ganar como máximo 2 de los 3 niveles al día, así que no puedes participar en este. ¡Inténtalo de nuevo mañana!",
      capOk: "Entendido",
    },
    chooseLevel: "Elige nivel",
    tabs: { jugar: "Inicio", modos: "Modos", ranking: "Ranking", perfil: "Perfil" },
    hub: { featured: "Destacados", rushRules: "10 banderas · 10 segundos cada una", rushNext: "Próxima ventana", closings: "Cierre de rankings", dailyRanking: "Ranking diario", weeklyLeague: "Liga semanal", modesTitle: "Modos de juego", modesSub: "Regiones, banderas, contornos y práctica", learnTitle: "Aprende a jugar" },
    challenge: { skipIntro: "Toca para empezar ya", hintLetter: "Una letra", hintLetterMore: "Otra letra", hintNext: "Silueta siguiente", hintAll: "Todas las siluetas", letterTitle: "Siguiente país" },
    profileGuest: "Invitado",
    profileConnected: "Conectado",
    profileConnectHint: "Conéctate para el ranking",
    namePlaceholder: "Tu nombre…",
    statDays: "días jugados",
    statBestToday: "mejor hoy",
    statPrizes: "premios",
    walletBalanceTitle: "Saldo de tu billetera",
    deposit: "Agregar dinero",
    addressCopied: "¡Dirección copiada!",
    language: "Idioma",
    myCountry: "Mi país",
    navidad: { greeting: "¡Felices fiestas! 🎄 Frontle se viste de Navidad hasta el 10 de enero. ¿Jugamos el reto de hoy?", splash: "¡Felices fiestas! 🎄", toggle: "Modo navidad", hint: "Nieve y gorro de Bordy hasta el 10 de enero." },
    gracias: { title: "¡Gracias por ser parte de Frontle! 💚", body: "Ya somos más de 10.000 jugadores recorriendo el mapa contigo. Gracias por jugar cada día.", prizes: "🏆 Y seguimos entregando premios todas las semanas.", follow: "Síguenos para enterarte de retos, premios y códigos:", x: "Síguenos en X", youtube: "Míranos en YouTube", close: "¡A jugar!" },
    tienda: {
      title: "Tienda",
      tabs: { coins: "Monedas", streak: "Racha", photos: "Fotos" },
      photosSub: "Tu foto de perfil se ve en los rankings.",
      groups: { free: "Gratis", coins: "Con monedas", paid: "Premium", earned: "Solo se ganan" },
      names: { clasico: "Clásico", lavanda: "Lavanda", menta: "Menta", coral: "Coral", cielo: "Cielo", limon: "Limón", explorador: "Explorador", aviador: "Aviador", montanista: "Montañista", marinero: "Marinero", vueltiao: "Vueltiao", astronauta: "Astronauta", oro: "Oro", galaxia: "Galaxia", neon: "Neón", diamante: "Diamante", viajero: "Viajero", fuego: "Fuego", campeon: "Campeón" },
      earn: { pass: "Completa el pase de bienvenida", streak30: "Llega a una racha de 30 días", champion: "Gana una liga semanal" },
      use: "Usar",
      inUse: "En uso",
      locked: "Bloqueada",
      free: "Gratis",
      bought: "¡Es tuya! Ya se ve en los rankings.",
      chosen: "Foto actualizada.",
      noCoins: "Te faltan monedas. Consíguelas en la pestaña Monedas.",
      identity: "Este dispositivo no está verificado como dueño de tu cuenta.",
      owned: "Esa foto ya es tuya.",
      pending: "Pago recibido: tu foto llegará en unos segundos.",
      paidNote: "Pago único en USDT. No va al bote: apoya a Frontle.",
      tapToChange: "Cambiar foto",
      open: "Ver tienda",
      reset: "Quitar foto",
    },
    pase: {
      title: "🎟️ Pase de bienvenida",
      sub: (t) => `Un sello por cada día que juegues el reto · ${t} 🪙 en total`,
      hello: "¡HOLA!",
      dayShort: (n) => `DÍA ${n}`,
      gift: "Regalo",
      firstHint: (n) => `Juega tu primer reto y pon tu primer sello: +${n} 🪙`,
      playToday: (n, d) => `Juega el reto de hoy y gana tu sello: +${n} 🪙 · te quedan ${d} ${d === 1 ? "día" : "días"}`,
      comeBack: (n, d) => d > 0 ? `¡Sello de hoy puesto! Vuelve mañana por +${n} 🪙 · quedan ${d} ${d === 1 ? "día" : "días"}` : "¡Sello de hoy puesto! Hoy era el último día del pase.",
      done: "🏆 ¡Pase completo! Eres parte de Frontle. Gracias por jugar.",
    },
    retorno: {
      tomorrowTitle: (n) => `🎁 Vuelve mañana y gana ${n} 🪙`,
      tomorrowSub: "Juega el reto de mañana y las monedas son tuyas. Te esperamos.",
      grantedTitle: (n) => `🎉 ¡+${n} 🪙 por volver!`,
      grantedSub: "Gracias por regresar. Úsalas en pistas o reintentos.",
      heroNew: "🎁 Tu primer reto · 1 minuto",
      heroNewHook: (n) => `Juégalo hoy y vuelve mañana: +${n} 🪙 gratis`,
      heroReturn: (n) => `🎁 Hoy ganas +${n} 🪙 por volver. ¡Juega el reto!`,
      playFirst: "▶ Jugar mi primer reto",
      nudgeTitle: "Aún no juegas el reto de hoy",
      nudgeSub: "Es el único modo con premio cada día 🏆",
      nudgeCta: "Jugar",
    },
    countryAuto: "Automático",
    audio: "Audio",
    music: "Música",
    effects: "Efectos",
    legalTerms: "Términos",
    legalPrivacy: "Privacidad",
    legalSupport: "Soporte",
    learnBubbles: [
      "¡Hola! Soy Bordy 👋 Cada día conectas el país de origen con el de destino nombrando países que compartan frontera.",
      "El semáforo te guía: verde vas por la mejor ruta, amarillo te desviaste un poco, rojo te alejaste.",
      "Menos países y menos tiempo = mejor puesto. El mejor del día se lleva el pot 🏆. El primer intento es gratis.",
    ],
    practiceSoon: "Modo práctica (próximamente)",
    practiceMode: "Modo práctica",
    practiceFree: "Práctica libre · sin premios",
    practiceHint: "Pista (gratis)",
    practiceNextRound: "Otra ronda",
    practiceExit: "Salir de práctica",
    duels: {
      title: "Duelos",
      cardSub: (n) => (n > 0 ? `${n} ${n === 1 ? "pendiente" : "pendientes"}` : "1 contra 1"),
      inboxTitle: (name, n) => (n > 1 ? `Tienes ${n} duelos esperándote` : `${name ?? "Alguien"} te retó a un duelo`),
      inboxSub: "Tienes 24 h para responder",
      inboxCta: "Jugar",
      inboxTab: (n) => `${n} ${n === 1 ? "duelo pendiente" : "duelos pendientes"}`,
      intro: "Reta a otro jugador al mismo reto. Gana quien use menos países; si empatan, el más rápido.",
      tabPending: "Pendientes",
      tabNew: "Retar",
      tabHistory: "Historial",
      noWallet: "Para jugar duelos necesitas tu cuenta: abre Frontle en MiniPay o entra con tu correo.",
      identity: "No pudimos confirmar tu cuenta en este dispositivo.",
      loadError: "No se pudo cargar. Revisa tu conexión.",
      retry: "Reintentar",
      emptyPending: "No tienes duelos pendientes. ¡Reta a alguien!",
      emptyHistory: "Aún no has terminado ningún duelo.",
      from: (name) => `${name} te retó`,
      aPlayer: "Un jugador",
      expiresIn: (t) => `Vence en ${t}`,
      waitingFor: (name) => (name ? `Esperando a ${name}` : "Esperando rival"),
      play: "Jugar",
      resume: "Continuar",
      haveCode: "¿Tienes un código?",
      codePlaceholder: "Código de 6 letras",
      join: "Entrar",
      codeErrors: {
        bad_code: "Ese código no existe.",
        expired: "Ese duelo ya venció.",
        taken: "Otro jugador ya aceptó ese duelo.",
        own_duel: "Ese duelo es tuyo: compártelo con un amigo.",
      },
      pickRival: "Elige a tu rival",
      searchPlaceholder: "Busca por alias",
      recentPlayers: "Jugadores recientes",
      noPlayers: "No encontramos a nadie con ese alias.",
      anyone: "Cualquiera con el código",
      anyoneSub: "Lo compartes por WhatsApp o donde quieras",
      level: "Nivel",
      start: "Empezar duelo",
      hintPenalty: (s) => `Cada pista suma ${s} s a tu tiempo.`,
      penalty: (n, s) => `${n} ${n === 1 ? "pista" : "pistas"}: +${n * s} s`,
      mark: (n, t) => `${n} ${n === 1 ? "país" : "países"} · ${t}`,
      target: (name, m) => `Marca de ${name}: ${m}`,
      sentTitle: "¡Duelo enviado!",
      sentTo: (name) => `${name} lo verá en sus Duelos. Tiene 24 h.`,
      sentOpen: "Compártelo para que alguien lo acepte. Vence en 24 h.",
      codeLabel: "Código del duelo",
      share: "Compartir duelo",
      copy: "Copiar",
      copied: "Copiado",
      shareFailed: "No se pudo compartir. Copia el código o el link.",
      shareMessage: ({ mark, level, code, link, auto }) =>
        `⚔️ *¡Te reto a un duelo en Frontle!*

🗺️ Nivel: ${level}
🏁 Mi marca: ${mark}
¿Me ganas? 😏

🔑 Código: *${code}*

` +
        (auto ? `👉 Acepta aquí: ${link}` : `👉 Abre Frontle: ${link}
En Modos → Duelos escribe el código.`),
      copyInvite: "Copiar invitación",
      inviteCopied: "¡Invitación copiada! Pégala en WhatsApp o donde quieras.",
      previewLabel: "Así se verá tu mensaje",
      resultWin: "Ganaste",
      resultLose: "Perdiste",
      resultTie: "Empate",
      waiting: "Esperando…",
      noPlay: "No jugó",
      winnerTag: "Gana",
      countriesWord: (n) => (n === 1 ? "país" : "países"),
      hintsShort: (n) => `${n} ${n === 1 ? "pista" : "pistas"}`,
      summaryTitle: "Resumen del duelo",
      playedOn: (d) => `Jugado el ${d}`,
      close: "Cerrar",
      win: "¡Ganaste el duelo!",
      lose: "Esta vez ganó tu rival",
      tie: "¡Empate!",
      expired: "Venció",
      you: "Tú",
      rival: "Rival",
      rematch: "Revancha",
      back: "Volver a Duelos",
      record: (w, l, name) => `Tú ${w} – ${l} ${name}`,
      askName: "Pon tu nombre para que tus rivales sepan quién les ganó.",
      setName: "Poner nombre",
      practiceCta: "Reta a un amigo",
      genericError: "Algo falló. Intenta de nuevo.",
      tooMany: "Ya hiciste tus 3 duelos de hoy. Vuelve mañana.",
      leftToday: (left, max) => `Te quedan ${left} de ${max} duelos hoy`,
      noneLeft: "Ya hiciste tus duelos de hoy. Mañana tienes más.",
      xpRule: (w, l, t) => `Ganar: +${w} XP · Perder: +${l} XP · Empate: +${t} XP (hasta 3 duelos con XP al día)`,
      xpGained: (xp) => `+${xp} XP`,
      noXp: "Este duelo no sumó XP: ya tenías el tope del día o ya habías sumado contra este rival hoy.",
    },
    region: {
      challengeOfDay: "Reto del día",
      timerStarts: "El cronómetro arranca al pulsar Jugar",
      chooseOtherMode: "Elegir otro modo",
      modeFooter: (t) => `Modo ${t} · gratis · vuelve mañana para un nuevo reto`,
      placeholder: (n, g) => `Escribe ${g === "f" ? "una" : "un"} ${n}…`,
      optimalRoute: (n, noun) => `Ruta óptima: ${n} ${noun}`,
      winText: (g, o, p, noun) => p ? `Conectaste con ${g} ${noun} — la ruta óptima.` : `Conectaste con ${g} ${noun} (la óptima era ${o}).`,
      used: (n) => `Usados: ${n}`,
      bestToday: (n, noun) => `Tu mejor hoy: ${n} ${noun}`,
      hintInitial: (noun, g) => `Inicial de${g === "f" ? " la" : "l"} siguiente ${noun}`,
      hintSilNext: (noun, g) => `Silueta de${g === "f" ? " la" : "l"} siguiente ${noun}`,
      hintSilAll: (nm, g) => `Silueta de ${g === "f" ? "todas las" : "todos los"} ${nm}`,
      hintNextInitial: (l, noun, g) => `${g === "f" ? "La" : "El"} siguiente ${noun} empieza por «${l}»`,
    },
    modes: {
      dailyTitle: "Reto diario", dailySub: "3 niveles · premio real del pot 🏆",
      regionsTitle: "Regiones", regionsSub: "conecta departamentos y estados · gratis", new: "nuevo",
      play: (t) => `Jugar ${t}`, moreCountries: "más países muy pronto…",
      moreModesTitle: "Más modos", moreModesSub: "práctica, duelos y más…",
    },
    a11y: {
      country: "País", sound: "sonido",
      music: (m) => m ? "Activar música" : "Silenciar música",
      effects: (m) => m ? "Activar efectos" : "Silenciar efectos",
      zoomIn: "Acercar", zoomOut: "Alejar", recenter: "Reencuadrar", settings: "Ajustes",
    },
    name: { title: "¡Elige tu nombre!", sub: "Así apareces en el ranking (en vez de tu billetera).", save: "Guardar", skip: "Usar mi billetera" },
    walletSheet: { title: "💰 Tu billetera", connectedAs: "Conectado como", signIn: "👤 Entrar", signOut: "Cerrar sesión", signOutHint: "Podrás volver a entrar con otro correo.", needDaily: "Para jugar el reto diario necesitas una cuenta: así tu partida cuenta para el ranking y el premio del día.", practiceInstead: "Practicar mientras tanto", needDailyShort: "Para jugar el reto necesitas una cuenta" },
    settingsSheet: { title: "⚙️ Ajustes", language: "Idioma", theme: "Tema", themes: { default: "Clásico", premium: "Premium" } },
    bordyMenu: {
      open: "Abrir el menú de Bordy", title: "¿En qué te ayudo?", sub: "Soy Bordy, tu guía",
      tutorial: "Cómo se juega", tutorialHint: "Repasa las reglas conmigo",
      replayTutorial: "Ver cómo se juega", learnTitle: "Aprende un modo",
      shop: "Tienda", shopHint: "Compra monedas para pistas y reintentos",
      profile: "Mi perfil", profileHint: "Nombre, logros y premios",
      settings: "Ajustes", settingsHint: "Idioma, música y efectos",
      support: "Soporte", supportHint: "Escríbenos si algo falla",
    },
    continents: { AF: "África", EU: "Europa", AS: "Asia", NA: "Norteamérica", SA: "Sudamérica", OC: "Oceanía" },
    quiz: {
      flagTitle: "Adivina la bandera", flagSub: "¿de qué país es? · gratis",
      outlineTitle: "Adivina el país", outlineSub: "reconoce el país por su forma · gratis",
      whichCountry: "¿Qué país es?",
      hintBtn: "Pista",
      continentIn: (n) => `Está en ${n}`,
      borders: (n) => `Limita con ${n} ${n === 1 ? "país" : "países"}`,
      island: "No tiene fronteras terrestres",
      initial: (l) => `Empieza por «${l}»`,
      crossFlag: "Su bandera:", crossOutline: "Su contorno:",
      tries: (n) => `Intentos: ${n}`,
      wrong: "No es ese, ¡sigue intentando!",
      correct: (n) => `¡Correcto! Era ${n} 🎉`,
      levelNextRound: "Se aplica en la próxima ronda",
    },
    rush: {
      title: "Flag Rush", sub: "10 banderas · una partida cada 8 horas",
      rules: "10 banderas, 10 segundos cada una. Juegas una vez por ventana y cuentan tus 2 mejores partidas del día.",
      windows: "Ventanas de hoy",
      windowState: { jugada: "jugada", abierta: "abierta", pendiente: "más tarde", pasada: "se pasó" },
      xpToday: (x, max) => `XP de hoy: ${x} de ${max}`,
      play: "Jugar", resume: "Continuar partida",
      playedTitle: "Ya jugaste esta ventana",
      nextIn: (w) => `Próxima ventana en ${w}`,
      lessThanMinute: "menos de 1 min",
      progress: (n, total) => `Bandera ${n} de ${total}`,
      secondsLeft: (sec) => `${sec} s`,
      timeUp: "¡Se acabó el tiempo!",
      right: "¡Bien!",
      wasIt: (n) => `Era ${n}`,
      score: (c, total) => `${c} de ${total}`,
      gained: (x) => `+${x} XP para la liga`,
      noXp: "Con 5 aciertos ya sumas XP.",
      capped: "Ya tienes el máximo de XP de hoy en Flag Rush.",
      sanctioned: "Esta cuenta está en revisión: la partida cuenta, pero no suma XP.",
      practice: "Practicar sin XP", practiceTag: "Práctica · sin XP", practiceAgain: "Otra práctica",
      practiceNote: "Las prácticas no suman XP ni cuentan para la ventana.",
      back: "Volver a los modos",
      loading: "Preparando las banderas…",
      errNoPlayer: "Conecta tu billetera para jugar Flag Rush y sumar XP. Mientras tanto puedes practicar.",
      errIdentity: "Tu cuenta está activa en otro dispositivo. Actívala aquí con una confirmación.",
      errImage: "No cargó la bandera.",
      errNetwork: "No hay conexión con el servidor.",
      retry: "Reintentar",
      mockBadge: "Simulador",
      leaveWarning: "Si sales de la pantalla o bloqueas el celular con una bandera a la vista, esa bandera cuenta como fallo.",
      leftFail: "Saliste con una bandera en pantalla: cuenta como fallo.",
    },
    comingSoon: "coming soon",
    home: { titlePre: "Conecta el", titleWord: "mundo", streak: "racha", level: (n) => `⚡ Nivel ${n}`, milestone: (n) => `¡Racha de ${n} días! Sigue así 🔥`, pendingToday: "Reto de hoy pendiente" },
    homeIntro: {
      whatIs: "Soy Bordy. Frontle es un juego diario de geografía: une dos países cruzando sus vecinos.",
      howTitle: "¿Cómo se juega?",
      steps: [
        "Te damos un país de origen y uno de destino.",
        "Escribe países que compartan frontera, uno por uno, hasta unirlos.",
        "Menos países y menos tiempo = mejor puesto.",
      ],
      seeAll: "Ver todo el ranking",
    },
    dailyHero: {
      bordyStreak: (n) => `Llevas 🔥 ${n} días seguidos. ¡No la rompas hoy!`,
      bordyNoStreak: "¿Jugamos el reto de hoy? Empecemos una racha 🔥",
      bordyQuips: [
        "¿Necesitas ayuda? Toca aquí y te guío 🤖",
        "¿Buscas algo en especial? Toca aquí",
        "Puedes jugar sin conectar nada, ¡dale que dale!",
        "Cada modo te da experiencia. ¡A explorar!",
      ],
      live: "En juego",
      closesIn: (time) => `Cierra en ${time}`,
      potLabel: "Premio del día",
      weekPotLabel: "Premio semanal",
      countryCount: (n) => `${n} países`,
      freeTitle: "Gana experiencia",
      freeSub: "otros modos de juego",
      xpBadge: (n) => `+${n} XP`,
    },
    points: { earned: (n) => `+${n} puntos Frontle`, total: (n) => `${n} puntos` },
    achievements: {
      title: "Logros",
      unlockedLabel: "desbloqueado",
      lockedLabel: "bloqueado",
      items: {
        firstWin: { title: "Primera conexión", desc: "Resuelve tu primer reto" },
        optimalRoute: { title: "Ruta óptima", desc: "Resuelve con la ruta mínima" },
        twoContinents: { title: "Puente continental", desc: "Una ruta que toca 2 continentes" },
        streak3: { title: "Racha de 3", desc: "Juega 3 días" },
        streak7: { title: "Racha de 7", desc: "Juega 7 días" },
        hardSolved: { title: "Nivel experto", desc: "Resuelve el nivel difícil" },
      },
    },
    subdivisionNoun: {
      department: { one: "departamento", many: "departamentos", gender: "m" },
      state: { one: "estado", many: "estados", gender: "m" },
      province: { one: "provincia", many: "provincias", gender: "f" },
      region: { one: "región", many: "regiones", gender: "f" },
    },
    tutorialSteps: [
      "¡Hola! Soy Bordy 👋 Tu misión: conectar el ORIGEN con el DESTINO escribiendo países vecinos. Hoy de ejemplo: Portugal → Alemania.",
      "Verde = ¡vas perfecto! España comparte frontera con Portugal y está en la ruta óptima hacia Alemania.",
      "Amarillo = desvío. Suiza te saca un poco del camino… no es grave, pero gastas países de más.",
      "Rojo = ¡te alejas! Marruecos va en dirección contraria a Alemania. Ojo con el semáforo.",
      "Francia completa la ruta ✅ Cuantos MENOS países uses, mejor puesto. ¡El mejor del día se lleva el pot! Te muestro dos cosas más y arrancamos.",
    ],
    tutNext: "Siguiente →",
    tutPlay: "¡A jugar!",
    dontShowAgain: "No volver a mostrar",
    skipTutorial: "Saltar tutorial",
    ready: "¿Listo?",
    go: "¡YA!",
    fullTutorial: "Ver tutorial completo",
    coachSteps: [
      "💡 ¿Atascado? Aquí compras una pista: la INICIAL del siguiente país, su SILUETA en el mapa, o todas las siluetas. Cuestan centavos y el 80% alimenta el pot del día 🏆",
      "⏱️ Y este es el desempate: a igual número de países, gana el más rápido. Arranca cuando toques ¡Entendido! — el reto sigue oculto, así que nadie gana ventaja 😄",
    ],
    modeCoach: {
      region: [
        "Aquí conectas subdivisiones del mismo país: de la de arriba a la de abajo, vecina por vecina.",
        "Estas pistas cuestan monedas. El reto es diario y gratis: no gastas nada por jugar.",
      ],
      practice: [
        "Entrenamiento libre: retos infinitos, sin premios ni ranking. Los contornos se ven todos, para aprender.",
        "Cambia la dificultad cuando quieras — se aplica en la ronda siguiente, no en la que estás jugando.",
      ],
      quiz: [
        "Mira la imagen y escribe de qué país es. Aquí no hay cadena: es un país por ronda.",
        "Cada pista que abras te resta estrellas, así que intenta primero sin ellas.",
      ],
    },
    coachSkip: "Saltar",
    coachDone: "¡Entendido!",
    coachReplay: "Cómo se juega",
    rankingTitle: "Ranking diario",
    review: { title: "Tu cuenta está en revisión", body: "El equipo de Frontle está revisando la actividad de tu cuenta. Puedes seguir jugando e interactuando con normalidad mientras terminamos la revisión.", ok: "Entendido" },
    rankTabs: { daily: "Diario", weekly: "Semanal", dailyPrize: "Premio de hoy", weeklyPrize: "Premio de la semana", players: (n) => `${n} jugadores` },
    bestToday: (n) => `Tu mejor marca hoy: ${n} países`,
    noScoreYet: "Aún no tienes marca hoy — ¡resuelve el reto!",
    rankingNote: "A igualdad de países, gana quien lo resuelva en menos tiempo. Al cierre (00:00 UTC) el #1 de cada nivel gana el premio y lo reclama desde la app.",
    dailyPrizeRule: "🥇 Solo el #1 de este nivel gana el premio del día. El ranking cierra a las 00:00 UTC.",
    podiumPrize: "🏆 Premio",
    prizesTitle: "🏆 Tus premios",
    prizeRow: (amount) => `Ganaste ${amount}`,
    weeklyPrizeTag: (place) => `Liga semanal · ${place}º`,
    prizePopup: {
      title: "🏆 ¡Tienes premios sin reclamar!",
      sub: (total) => `Te esperan ${total}. Reclámalos y llegan directo a tu wallet.`,
      later: "Más tarde",
      done: "Listo",
    },
    prizeClaim: "Reclamar",
    prizeClaiming: "Reclamando…",
    prizeClaimedMsg: "¡Premio reclamado! 🎉",
    prizeClaimError: "No se pudo reclamar. Intenta de nuevo.",
    prizeClaimNoGas: "Tu billetera no tiene saldo para la comisión de red de este reclamo. Escríbenos a soporte y te ayudamos a cobrar tu premio.",
    winnersTitle: "Ganadores del ciclo anterior",
    winnersEmpty: "Todavía no se ha cerrado ningún ciclo.",
    noWinner: "Sin ganador",
    prizeClaimedLabel: "Reclamado",
    claimInProfile: "Reclamar en Perfil →",
    play: "▶ Jugar",
    timerHint: "El cronómetro arranca al pulsar Jugar",
    timeLabel: "Tiempo",
    colPlayer: "Jugador",
    anonPlayer: "Jugador",
    colRoute: "Ruta",
    colTime: "Tiempo",
    rankingEmpty: "Aún nadie ha resuelto el reto de hoy. ¡Sé el primero!",
    rankingLoading: "Cargando el ranking de hoy…",
    feedback: (r, c) =>
      r === "unknown" ? `No reconozco "${c.input}".`
      : r === "revealed" ? `${c.country} ya está en el mapa.`
      : r === "duplicate" ? `${c.country} ya está en tu ruta.`
      : r === "not_adjacent" ? `${c.country} no limita con ningún país revelado.`
      : c.quality === "green" ? `${c.country} ✓`
      : c.quality === "yellow" ? `${c.country} — vas de lado`
      : `${c.country} — te alejaste`,
    stats: {
      back: "← Volver a Frontle",
      title: "Estadísticas",
      subtitle: (chain) => `Datos leídos en vivo del contrato en ${chain}. Nadie los edita a mano.`,
      today: "Hoy",
      dayNo: (n) => `día #${n} · UTC`,
      prize: "Premio",
      plays: "Partidas",
      players: "Jugadores",
      community: "Comunidad",
      since: (d) => `desde el ${d}`,
      daysPlayed: "Días jugados",
      countries: "Países",
      activeMonth: "Activos del mes",
      retention: "Retención",
      retentionHint: "de cada cohorte que ya tuvo tiempo de volver",
      noCohort: "sin cohorte",
      onchain: "Actividad en la red",
      txTotal: "Transacciones",
      onchainUsers: "Jugadores únicos",
      failedRate: "Fallidas",
      byAction: "Por acción",
      partialData: "Cuenta las transacciones más recientes; el historial completo es mayor.",
      topCountries: "Top países",
      last30d: "últimos 30 días",
      economy: "Economía",
      allContracts: "los tres contratos",
      contractsAndTreasury: "contratos + tesorería",
      prizesPaid: "Premios repartidos",
      daysClosed: "Días cerrados",
      playerFunds: "Fondos de los jugadores",
      playerFundsHint: "premio de hoy + premios sin reclamar",
      protocolFees: "Comisión de plataforma",
      protocolFeesHint: "la acumulada en los contratos, aparte del premio",
      txDay: "24 h",
      txWeek: "7 días",
      txMonth: "30 días",
      volume: "Volumen movido",
      volumeHint: "pagos de jugadores, premios y movimientos de los contratos",
      feesUsd: "Comisiones de red",
      feesUsdHint: "pagadas por los jugadores, estimadas en USD",
      weeklyTitle: "Liga semanal",
      weeklyThisWeek: "esta semana",
      weeklyPot: "Premio de la semana",
      weeklyPlayers: "Compitiendo",
      weeklyPrizes: "Premios repartidos",
      weeksClosed: "Semanas cerradas",
      weeklySplit: "Se reparte 50% · 30% · 10% entre los tres primeros por XP. El XP se gana jugando: no se puede comprar.",
      coinsTitle: "Monedas",
      coinsSold: "Compradas",
      coinsSpent: "Gastadas",
      coinsHolders: "Con saldo",
      coinsNote: "Las monedas pagan pistas y rondas extra. Son saldo de juego, y su compra alimenta el premio semanal.",
      moneyTitle: "A dónde va tu dinero",
      money1: "El primer intento de cada reto diario es gratis. Las pistas y los reintentos son compras opcionales en USDT.",
      money2: (pot, fee) =>
        `De cada pista o reintento, el ${pot} alimenta el premio del día y el ${fee} cubre el mantenimiento de la plataforma. Al cierre del día (UTC) el premio se reparte entre los mejores de cada nivel, y los ganadores lo reclaman desde la app.`,
      money3:
        "Pagas con una sola confirmación a la billetera de tesorería de Frontle. Seis veces al día (la última, 10 minutos antes del cierre) la tesorería envía al contrato inteligente la parte de cada pago que va al premio; lo que pagues después de esa última tanda suma al premio del día siguiente. El 20% de mantenimiento se queda en la tesorería y nunca entra al premio. Cada movimiento queda en el explorador.",
      money4:
        "La liga semanal es una economía aparte: el 100% de cada compra de monedas pasa por la tesorería al premio de la semana, del que la plataforma retiene un 10% al cerrarla. Competir es gratis — el XP se gana jugando y nunca se compra.",
      contractsTitle: "Los contratos",
      contractInUse: "En uso · premio por nivel",
      contractLegacy: "Histórico · ganador único",
      contractWeekly: "En uso · pot de la liga semanal",
      contractsNote:
        "El v1 ya no recibe pagos y sus premios fueron reclamados; las cifras de arriba suman los tres. Puedes auditar cada transacción en el explorador.",
      verified: "verificado",
      unverified: "sin verificar",
      sourceOpen: "Ver el código en GitHub",
      supportTitle: "Soporte",
      supportNote: "¿Algo no funciona? Escríbenos y respondemos.",
      supportEmail: "Correo",
      footerTerms: "Términos",
      footerPrivacy: "Privacidad",
    },
  },
  en: {
    tagline: "Connect countries through borders",
    daily: "Daily challenge",
    optimal: (n) => `Optimal route: ${n} countries`,
    legend: { origin: "Start", destination: "End", good: "Good", lateral: "Lateral", far: "Far" },
    placeholder: "Type a country…",
    used: (n) => `Countries used: ${n}`,
    free: "1st play free",
    loadingMap: "Loading map…",
    winPerfect: "Perfect route! 🏆",
    winNormal: "You did it! 🎉",
    winText: (g, o, p) =>
      p ? `Connected with ${g} countries — the optimal route.` : `Connected with ${g} countries (optimal was ${o}).`,
    starsLabel: (n) => `${n} of 3 stars`,
    share: "Share result",
    copied: "Copied!",
    comeback: "Come back tomorrow for the next challenge 🗓️",
    retry: "Retry to beat your score",
    paying: "Processing payment…",
    payFailed: "Payment didn't go through. Please try again.",
    payCancelled: "Payment cancelled.",
    payNoFunds: (a) => `Insufficient balance: this purchase costs ${a}. Add cash to your wallet to continue.`,
    payNoGas: "Your wallet has no balance left for the network fee. Your welcome balance is used up; add cash to pay for hints or retries.",
    usdtOnly: "Frontle only accepts USDT. If your balance is in another stablecoin (USDC or USDm), swap it to USDT in MiniPay first.",
    payTimerPaused: "The clock is paused while your payment is confirmed. It resumes right after.",
    txKeepOpen: "This can take up to a minute. Please don't close the app.",
    liga: {
      title: "Weekly league",
      dry: "Trial season: earn XP by playing any mode. Prizes are coming soon.",
      empty: "No one has earned XP this week. Play any mode and open the board!",
      loading: "Loading this week's league…",
      you: "You",
      youNamed: (n) => `${n} (You)`,
      lastWeek: "Last week's winners",
      lastWeekNote: "The top 3 won a prize",
      lastWeekPending: "Awarding the top 3 prizes…",
      top3Only: "Only the top 3 win a prize",
      prizeCut: "End of prize zone",
      closes: (time) => `Closes in ${time}`,
      needWallet: "Connect your wallet to compete in the league and collect the prize.",
      prize: (a) => `🏆 This week's prize: ${a}`,
      split: "Split among the top 3: 50% · 30% · 10%.",
      colRank: "Rank",
      colPoints: "Points",
    },
    videoCode: {
      title: "Video code",
      sub: (n) => `Find the code in our YouTube videos and get ${n} 🪙 free. One code per day.`,
      placeholder: "E.g. ANDES26",
      claim: "Redeem",
      watch: "Watch videos",
      ok: (n) => `Done! +${n} 🪙`,
      bad_code: "That code doesn't exist or has expired.",
      used_code: "You already redeemed this code.",
      already_today: "You already redeemed a code today. Come back tomorrow.",
      too_many: "Too many tries today. Try again tomorrow.",
      blocked: "This account can't redeem codes right now.",
      identity: "We couldn't verify this device. Try again later.",
      no_player: "Play a game first to redeem codes.",
      network: "No connection. Try again.",
    },
    coins: {
      shop: "Coin shop",
      shopSub: "Hints and new attempts for the league",
      buy: "Buy",
      blurb: "Coins pay for hints and new attempts in league modes, instantly with no waiting. Every purchase grows the weekly prize.",
      balance: (n) => `You have ${n} 🪙`,
      bought: (n) => `Done! ${n} 🪙 credited.`,
      pending: "Payment sent. Your coins will be credited as soon as the network confirms.",
      failed: "The purchase didn't go through. Please try again.",
      noFunds: "Not enough balance for this pack. Add cash and come back.",
      cost: (n) => `${n} 🪙`,
      units: "Or buy single coins",
      minNote: (a) => `Purchases under ${a} USDT aren't available right now.`,
      needWallet: "You need a wallet to buy coins. Sign in with your email and we'll create one for you.",
      steps: {
        checking: "Checking your balance…",
        signing: "Sending the payment…",
        confirming: "Confirming on the network…",
        crediting: "Crediting your coins…",
      },
      stepNote: "This can take up to a minute. Please don't close the app.",
      otherDevice: "Your coins are safe, but your account is active on another device. Activate it here with one confirmation to use them.",
      spendFailed: "We couldn't use your coins. Check your connection and try again.",
    },
    xpWin: {
      title: "XP earned",
      loading: "Working out your place…",
      gained: (n) => `+${n} XP`,
      capped: "You've earned all the XP this mode gives today. Keep playing to practise: come back tomorrow for more XP.",
      rank: (pos, players) => `You're #${pos} of ${players} in the league`,
      total: (xp) => `${xp} XP this week`,
      needWallet: "Connect your wallet to earn XP and compete in the weekly league.",
      close: "Continue",
      weeklyLabel: "Weekly league",
      dailyLabel: "Today's ranking",
      dailyLeading: "You're in 1st! If nobody beats you before 00:00 UTC, today's prize is yours.",
      dailyProvisional: "Provisional until 00:00 UTC. Only #1 of each level wins today's prize.",
      position: (pos, players) => `#${pos} of ${players}`,
      alreadyEarned: "You've already earned this challenge's XP today.",
    },
    replay: {
      freeLeft: (n) => `${n} left with XP today`,
      paid: (coins) => `Play again · ${coins} 🪙`,
      paidNote: "No XP from here on: practice only.",
      paidXp: (coins, xp) => `Play again · ${coins} 🪙 · +${xp} XP`,
      paidXpLeft: (n) => (n === 1 ? "1 paid round with XP left today" : `${n} paid rounds with XP left today`),
    },
    identity: {
      recover: "Activate this device",
      recovering: "Confirming…",
      done: "Done: this device is now active.",
      hint: "It's a 0 USDT confirmation: you only pay the network fee.",
      cancelled: "Cancelled. You can try again anytime.",
      wrongWallet: "Open Frontle with the same wallet as your account.",
      noFunds: "You need a small balance for the network fee.",
      failed: "Couldn't activate. Try again.",
    },
    streakCard: {
      days: "days in a row",
      freezeHint: "A freeze covers one day you can't play and keeps your streak alive. You can hold up to 2.",
      buyFreeze: "Buy a freeze",
      freezeBought: "Freeze ready! It only kicks in if you miss a day.",
      freezeMax: "You already hold 2 freezes.",
      repair: (days) => `Restore ${days}-day streak`,
      repaired: "Streak restored!",
      notRepairable: "That streak can't be restored anymore.",
      needCoins: "Not enough coins. Get more in the shop.",
      otherDevice: "Your account is active on another device. Activate it here with one confirmation.",
    },
    footer: "Frontle · Daily geography game · Made in Colombia",
    footerDisclaimer: "Frontle is operated independently and is not affiliated with Opera or MiniPay.",
    hintsTitle: "Hints",
    hintInitial: "Next country's initial",
    hintSilhouetteNext: "Next country's silhouette",
    hintSilhouetteAll: "All countries' silhouettes",
    hintNextInitial: (l) => `The next country starts with “${l}”`,
    nextChallenge: (t) => `Next challenge in ${t}`,
    prize: (a) => `🏆 Today's prize: ${a}`,
    levelPrize: (a) => `🏅 This level's prize: ${a}`,
    noWallet: "Open Frontle in MiniPay for hints and retries.",
    connectToRank: "🔗 Connect your wallet to join the ranking",
    connectWallet: "🔗 Connect wallet",
    connectBenefit: "For the ranking and hints",
    connectToPlay: "Sign in to play",
    openInMiniPay: "Connect your wallet or email to play, or open Frontle from MiniPay.",
    emailLogin: "✉️ Sign in with email",
    welcomeBonus: (a) => `Hi! I'm Bordy 👋 Here's ${a} as a welcome gift for hints or retries. Let's play! 🎁`,
    bonusDismiss: "Thanks!",
    levels: { easy: "Easy", medium: "Medium", hard: "Hard" },
    serverGame: { startError: "We couldn't start the game. Check your connection and try again.", finishError: "We couldn't record your score in the ranking. Check your connection.", payPending: "Your payment went through and is still confirming. Tap Play again in a few seconds: you won't be charged again." },
    phone: {
      title: "Verify your number in MiniPay",
      body: "To play the daily challenge and compete in the weekly league you need your phone number verified in MiniPay. That way every player is a real person and the competition is fair.",
      how: "Open your profile in MiniPay, verify your phone number and come back here.",
      recheck: "I've verified it",
      checking: "Checking…",
      still: "We can't see your verified number yet. It may take a few minutes.",
      close: "Not now",
    },
    nameLock: { rule: "You can only change your name once every 7 days.", locked: (d) => `You can change your name again on ${d}.` },
    levelGate: {
      title: (lv) => `Play ${lv}`,
      body: (used, lv, price) => `You already used today's free attempt on ${used}. Playing ${lv} costs ${price}, which goes to today's prize.`,
      pay: (price) => `Pay ${price} and play`,
      cancel: "Not now",
      capTitle: "You're already winning 2 levels",
      capBody: "Each player can win at most 2 of the 3 levels per day, so you can't take part in this one. Try again tomorrow!",
      capOk: "Got it",
    },
    chooseLevel: "Choose level",
    tabs: { jugar: "Home", modos: "Modes", ranking: "Ranking", perfil: "Profile" },
    hub: { featured: "Featured", rushRules: "10 flags · 10 seconds each", rushNext: "Next window", closings: "Rankings close", dailyRanking: "Daily ranking", weeklyLeague: "Weekly league", modesTitle: "Game modes", modesSub: "Regions, flags, outlines and practice", learnTitle: "Learn to play" },
    challenge: { skipIntro: "Tap to start now", hintLetter: "One letter", hintLetterMore: "Another letter", hintNext: "Next outline", hintAll: "All outlines", letterTitle: "Next country" },
    profileGuest: "Guest",
    profileConnected: "Connected",
    profileConnectHint: "Connect to join the ranking",
    namePlaceholder: "Your name…",
    statDays: "days played",
    statBestToday: "best today",
    statPrizes: "prizes",
    walletBalanceTitle: "Your wallet balance",
    deposit: "Add Cash",
    addressCopied: "Address copied!",
    language: "Language",
    myCountry: "My country",
    navidad: { greeting: "Happy holidays! 🎄 Frontle is dressed up for Christmas until January 10. Ready for today's challenge?", splash: "Happy holidays! 🎄", toggle: "Christmas mode", hint: "Snow and Bordy's hat until January 10." },
    gracias: { title: "Thanks for being part of Frontle! 💚", body: "We are now more than 10,000 players exploring the map with you. Thanks for playing every day.", prizes: "🏆 And we keep handing out prizes every week.", follow: "Follow us for challenges, prizes and codes:", x: "Follow us on X", youtube: "Watch us on YouTube", close: "Let's play!" },
    tienda: {
      title: "Shop",
      tabs: { coins: "Coins", streak: "Streak", photos: "Photos" },
      photosSub: "Your profile photo shows up in the rankings.",
      groups: { free: "Free", coins: "With coins", paid: "Premium", earned: "Earned only" },
      names: { clasico: "Classic", lavanda: "Lavender", menta: "Mint", coral: "Coral", cielo: "Sky", limon: "Lemon", explorador: "Explorer", aviador: "Aviator", montanista: "Mountaineer", marinero: "Sailor", vueltiao: "Vueltiao", astronauta: "Astronaut", oro: "Gold", galaxia: "Galaxy", neon: "Neon", diamante: "Diamond", viajero: "Traveler", fuego: "Fire", campeon: "Champion" },
      earn: { pass: "Complete the welcome pass", streak30: "Reach a 30-day streak", champion: "Win a weekly league" },
      use: "Use",
      inUse: "In use",
      locked: "Locked",
      free: "Free",
      bought: "It's yours! It already shows in the rankings.",
      chosen: "Photo updated.",
      noCoins: "Not enough coins. Get some in the Coins tab.",
      identity: "This device isn't verified as the owner of your account.",
      owned: "You already own that photo.",
      pending: "Payment received: your photo will arrive in a few seconds.",
      paidNote: "One-time payment in USDT. It doesn't go to the pot: it supports Frontle.",
      tapToChange: "Change photo",
      open: "Open shop",
      reset: "Remove photo",
    },
    pase: {
      title: "🎟️ Welcome pass",
      sub: (t) => `One stamp for each day you play the challenge · ${t} 🪙 in total`,
      hello: "HELLO!",
      dayShort: (n) => `DAY ${n}`,
      gift: "Gift",
      firstHint: (n) => `Play your first challenge and get your first stamp: +${n} 🪙`,
      playToday: (n, d) => `Play today's challenge to earn your stamp: +${n} 🪙 · ${d} ${d === 1 ? "day" : "days"} left`,
      comeBack: (n, d) => d > 0 ? `Today's stamp is in! Come back tomorrow for +${n} 🪙 · ${d} ${d === 1 ? "day" : "days"} left` : "Today's stamp is in! Today was the pass's last day.",
      done: "🏆 Pass complete! You're part of Frontle. Thanks for playing.",
    },
    retorno: {
      tomorrowTitle: (n) => `🎁 Come back tomorrow and get ${n} 🪙`,
      tomorrowSub: "Play tomorrow's challenge and the coins are yours. See you then.",
      grantedTitle: (n) => `🎉 +${n} 🪙 for coming back!`,
      grantedSub: "Thanks for coming back. Use them on hints or retries.",
      heroNew: "🎁 Your first challenge · 1 minute",
      heroNewHook: (n) => `Play it today, come back tomorrow: +${n} 🪙 free`,
      heroReturn: (n) => `🎁 Today you get +${n} 🪙 for coming back. Play the challenge!`,
      playFirst: "▶ Play my first challenge",
      nudgeTitle: "You haven't played today's challenge",
      nudgeSub: "It's the only mode with a prize every day 🏆",
      nudgeCta: "Play",
    },
    countryAuto: "Automatic",
    audio: "Audio",
    music: "Music",
    effects: "Effects",
    legalTerms: "Terms",
    legalPrivacy: "Privacy",
    legalSupport: "Support",
    learnBubbles: [
      "Hi! I'm Bordy 👋 Every day you connect the start country to the destination by naming countries that share a border.",
      "The traffic light guides you: green means you're on the best route, yellow you drifted a bit, red you went off course.",
      "Fewer countries and less time = higher rank. The day's best takes the pot 🏆. Your first try is free.",
    ],
    practiceSoon: "Practice mode (coming soon)",
    practiceMode: "Practice mode",
    practiceFree: "Free practice · no prizes",
    practiceHint: "Hint (free)",
    practiceNextRound: "Another round",
    practiceExit: "Exit practice",
    duels: {
      title: "Duels",
      cardSub: (n) => (n > 0 ? `${n} pending` : "1 vs 1"),
      inboxTitle: (name, n) => (n > 1 ? `${n} duels are waiting for you` : `${name ?? "Someone"} challenged you to a duel`),
      inboxSub: "You have 24 h to answer",
      inboxCta: "Play",
      inboxTab: (n) => `${n} pending ${n === 1 ? "duel" : "duels"}`,
      intro: "Challenge another player to the same puzzle. Fewest countries wins; on a tie, the fastest.",
      tabPending: "Pending",
      tabNew: "Challenge",
      tabHistory: "History",
      noWallet: "You need your account to play duels: open Frontle in MiniPay or sign in with your email.",
      identity: "We couldn't confirm your account on this device.",
      loadError: "Couldn't load. Check your connection.",
      retry: "Retry",
      emptyPending: "No pending duels. Challenge someone!",
      emptyHistory: "You haven't finished any duels yet.",
      from: (name) => `${name} challenged you`,
      aPlayer: "A player",
      expiresIn: (t) => `Ends in ${t}`,
      waitingFor: (name) => (name ? `Waiting for ${name}` : "Waiting for a rival"),
      play: "Play",
      resume: "Continue",
      haveCode: "Got a code?",
      codePlaceholder: "6-letter code",
      join: "Join",
      codeErrors: {
        bad_code: "That code doesn't exist.",
        expired: "That duel has ended.",
        taken: "Another player already accepted that duel.",
        own_duel: "That's your own duel: share it with a friend.",
      },
      pickRival: "Pick your rival",
      searchPlaceholder: "Search by alias",
      recentPlayers: "Recent players",
      noPlayers: "Nobody found with that alias.",
      anyone: "Anyone with the code",
      anyoneSub: "Share it on WhatsApp or anywhere",
      level: "Level",
      start: "Start duel",
      hintPenalty: (s) => `Each hint adds ${s} s to your time.`,
      penalty: (n, s) => `${n} ${n === 1 ? "hint" : "hints"}: +${n * s} s`,
      mark: (n, t) => `${n} ${n === 1 ? "country" : "countries"} · ${t}`,
      target: (name, m) => `${name}'s score: ${m}`,
      sentTitle: "Duel sent!",
      sentTo: (name) => `${name} will see it in their Duels. They have 24 h.`,
      sentOpen: "Share it so someone accepts it. It ends in 24 h.",
      codeLabel: "Duel code",
      share: "Share duel",
      copy: "Copy",
      copied: "Copied",
      shareFailed: "Couldn't share. Copy the code or the link.",
      shareMessage: ({ mark, level, code, link, auto }) =>
        `⚔️ *I challenge you to a Frontle duel!*

🗺️ Level: ${level}
🏁 My score: ${mark}
Can you beat me? 😏

🔑 Code: *${code}*

` +
        (auto ? `👉 Accept here: ${link}` : `👉 Open Frontle: ${link}
Go to Modes → Duels and enter the code.`),
      copyInvite: "Copy invite",
      inviteCopied: "Invite copied! Paste it in WhatsApp or anywhere you like.",
      previewLabel: "Your message will look like this",
      resultWin: "You won",
      resultLose: "You lost",
      resultTie: "Tie",
      waiting: "Waiting…",
      noPlay: "Didn't play",
      winnerTag: "Wins",
      countriesWord: (n) => (n === 1 ? "country" : "countries"),
      hintsShort: (n) => `${n} ${n === 1 ? "hint" : "hints"}`,
      summaryTitle: "Duel summary",
      playedOn: (d) => `Played on ${d}`,
      close: "Close",
      win: "You won the duel!",
      lose: "Your rival won this time",
      tie: "It's a tie!",
      expired: "Ended",
      you: "You",
      rival: "Rival",
      rematch: "Rematch",
      back: "Back to Duels",
      record: (w, l, name) => `You ${w} – ${l} ${name}`,
      askName: "Add your name so your rivals know who beat them.",
      setName: "Add name",
      practiceCta: "Challenge a friend",
      genericError: "Something went wrong. Try again.",
      tooMany: "You've played your 3 duels today. Come back tomorrow.",
      leftToday: (left, max) => `${left} of ${max} duels left today`,
      noneLeft: "You've played your duels for today. More tomorrow.",
      xpRule: (w, l, t) => `Win: +${w} XP · Lose: +${l} XP · Tie: +${t} XP (up to 3 duels with XP a day)`,
      xpGained: (xp) => `+${xp} XP`,
      noXp: "This duel gave no XP: you'd hit today's cap or already earned XP against this rival today.",
    },
    region: {
      challengeOfDay: "Daily challenge",
      timerStarts: "The timer starts when you tap Play",
      chooseOtherMode: "Choose another mode",
      modeFooter: (t) => `${t} mode · free · come back tomorrow for a new challenge`,
      placeholder: (n) => `Type a ${n}…`, // sin 2º parámetro: género sin efecto en inglés
      optimalRoute: (n, noun) => `Best route: ${n} ${noun}`,
      winText: (g, o, p, noun) => p ? `Connected with ${g} ${noun} — the best route.` : `Connected with ${g} ${noun} (the best was ${o}).`,
      used: (n) => `Used: ${n}`,
      bestToday: (n, noun) => `Your best today: ${n} ${noun}`,
      hintInitial: (noun) => `Next ${noun}'s initial`,
      hintSilNext: (noun) => `Next ${noun}'s silhouette`,
      hintSilAll: (nm) => `All ${nm}' silhouettes`,
      hintNextInitial: (l, noun) => `The next ${noun} starts with “${l}”`,
    },
    modes: {
      dailyTitle: "Daily challenge", dailySub: "3 levels · real prize from the pot 🏆",
      regionsTitle: "Regions", regionsSub: "connect departments and states · free", new: "new",
      play: (t) => `Play ${t}`, moreCountries: "more countries coming soon…",
      moreModesTitle: "More modes", moreModesSub: "practice, duels and more…",
    },
    a11y: {
      country: "Country", sound: "sound",
      music: (m) => m ? "Enable music" : "Mute music",
      effects: (m) => m ? "Enable effects" : "Mute effects",
      zoomIn: "Zoom in", zoomOut: "Zoom out", recenter: "Recenter", settings: "Settings",
    },
    name: { title: "Choose your name!", sub: "This is how you appear in the ranking (instead of your wallet).", save: "Save", skip: "Use my wallet" },
    walletSheet: { title: "💰 Your wallet", connectedAs: "Connected as", signIn: "👤 Sign in", signOut: "Sign out", signOutHint: "You can sign back in with a different email.", needDaily: "To play the daily challenge you need an account, so your game counts for the ranking and today's prize.", practiceInstead: "Practice in the meantime", needDailyShort: "You need an account to play the challenge" },
    settingsSheet: { title: "⚙️ Settings", language: "Language", theme: "Theme", themes: { default: "Classic", premium: "Premium" } },
    bordyMenu: {
      open: "Open Bordy's menu", title: "How can I help?", sub: "I'm Bordy, your guide",
      tutorial: "How to play", tutorialHint: "Go over the rules with me",
      replayTutorial: "See how to play", learnTitle: "Learn a mode",
      shop: "Shop", shopHint: "Buy coins for hints and retries",
      profile: "My profile", profileHint: "Name, achievements and prizes",
      settings: "Settings", settingsHint: "Language, music and effects",
      support: "Support", supportHint: "Write to us if something breaks",
    },
    continents: { AF: "Africa", EU: "Europe", AS: "Asia", NA: "North America", SA: "South America", OC: "Oceania" },
    quiz: {
      flagTitle: "Guess the flag", flagSub: "which country is it? · free",
      outlineTitle: "Guess the country", outlineSub: "recognize the country by its shape · free",
      whichCountry: "Which country is it?",
      hintBtn: "Hint",
      continentIn: (n) => `It's in ${n}`,
      borders: (n) => `Borders ${n} ${n === 1 ? "country" : "countries"}`,
      island: "It has no land borders",
      initial: (l) => `Starts with “${l}”`,
      crossFlag: "Its flag:", crossOutline: "Its outline:",
      tries: (n) => `Tries: ${n}`,
      wrong: "Not that one, keep trying!",
      correct: (n) => `Correct! It was ${n} 🎉`,
      levelNextRound: "Applies to the next round",
    },
    rush: {
      title: "Flag Rush", sub: "10 flags · one game every 8 hours",
      rules: "10 flags, 10 seconds each. You play once per window and your 2 best games of the day count.",
      windows: "Today's windows",
      windowState: { jugada: "played", abierta: "open", pendiente: "later", pasada: "missed" },
      xpToday: (x, max) => `Today's XP: ${x} of ${max}`,
      play: "Play", resume: "Resume game",
      playedTitle: "You already played this window",
      nextIn: (w) => `Next window in ${w}`,
      lessThanMinute: "less than 1 min",
      progress: (n, total) => `Flag ${n} of ${total}`,
      secondsLeft: (sec) => `${sec} s`,
      timeUp: "Time's up!",
      right: "Nice!",
      wasIt: (n) => `It was ${n}`,
      score: (c, total) => `${c} of ${total}`,
      gained: (x) => `+${x} XP for the league`,
      noXp: "Get 5 right to start earning XP.",
      capped: "You already have today's maximum XP in Flag Rush.",
      sanctioned: "This account is under review: the game counts, but it earns no XP.",
      practice: "Practice without XP", practiceTag: "Practice · no XP", practiceAgain: "Practice again",
      practiceNote: "Practice games earn no XP and don't use your window.",
      back: "Back to modes",
      loading: "Getting the flags ready…",
      errNoPlayer: "Connect your wallet to play Flag Rush and earn XP. You can practice meanwhile.",
      errIdentity: "Your account is active on another device. Activate it here with one confirmation.",
      errImage: "The flag didn't load.",
      errNetwork: "Can't reach the server.",
      retry: "Try again",
      mockBadge: "Simulator",
      leaveWarning: "If you leave the screen or lock your phone while a flag is showing, that flag counts as a miss.",
      leftFail: "You left while a flag was showing: it counts as a miss.",
    },
    comingSoon: "coming soon",
    home: { titlePre: "Connect the", titleWord: "world", streak: "streak", level: (n) => `⚡ Level ${n}`, milestone: (n) => `${n}-day streak! Keep it going 🔥`, pendingToday: "Today's challenge pending" },
    homeIntro: {
      whatIs: "I'm Bordy. Frontle is a daily geography game: link two countries by crossing their neighbours.",
      howTitle: "How do you play?",
      steps: [
        "We give you a start country and an end country.",
        "Type countries that share a border, one by one, until they connect.",
        "Fewer countries and less time = a better place.",
      ],
      seeAll: "See the full ranking",
    },
    dailyHero: {
      bordyStreak: (n) => `You're on a 🔥 ${n}-day streak. Don't break it today!`,
      bordyNoStreak: "Ready for today's challenge? Let's start a streak 🔥",
      bordyQuips: [
        "Need help? Tap here and I'll guide you 🤖",
        "Looking for something specific? Tap here",
        "You can play without connecting anything — go for it!",
        "Every mode earns you XP. Go explore!",
      ],
      live: "Live",
      closesIn: (time) => `Closes in ${time}`,
      potLabel: "Today's prize",
      weekPotLabel: "Weekly prize",
      countryCount: (n) => `${n} countries`,
      freeTitle: "Earn experience",
      freeSub: "other game modes",
      xpBadge: (n) => `+${n} XP`,
    },
    points: { earned: (n) => `+${n} Frontle points`, total: (n) => `${n} points` },
    achievements: {
      title: "Achievements",
      unlockedLabel: "unlocked",
      lockedLabel: "locked",
      items: {
        firstWin: { title: "First connection", desc: "Solve your first challenge" },
        optimalRoute: { title: "Optimal route", desc: "Solve with the shortest route" },
        twoContinents: { title: "Continental bridge", desc: "A route touching 2 continents" },
        streak3: { title: "3-day streak", desc: "Play 3 days" },
        streak7: { title: "7-day streak", desc: "Play 7 days" },
        hardSolved: { title: "Expert level", desc: "Solve the hard level" },
      },
    },
    subdivisionNoun: {
      // Género sin efecto en inglés (no hay artículo que concuerde); el
      // campo va igual por consistencia de tipo con es/pt/fr.
      department: { one: "department", many: "departments", gender: "m" },
      state: { one: "state", many: "states", gender: "m" },
      province: { one: "province", many: "provinces", gender: "f" },
      region: { one: "region", many: "regions", gender: "f" },
    },
    tutorialSteps: [
      "Hi! I'm Bordy 👋 Your mission: connect the START with the DESTINATION by typing neighboring countries. Today's example: Portugal → Germany.",
      "Green = perfect! Spain shares a border with Portugal and is on the optimal route to Germany.",
      "Yellow = detour. Switzerland takes you a bit off track… not a big deal, but you spend extra countries.",
      "Red = you're drifting away! Morocco goes in the opposite direction from Germany. Watch the traffic light.",
      "France completes the route ✅ The FEWER countries you use, the higher you rank. The day's best takes the pot! Two more things and we're off.",
    ],
    tutNext: "Next →",
    tutPlay: "Let's play!",
    dontShowAgain: "Don't show this again",
    skipTutorial: "Skip tutorial",
    ready: "Ready?",
    go: "GO!",
    fullTutorial: "See the full tutorial",
    coachSteps: [
      "💡 Stuck? This is where you buy a hint: the next country's INITIAL, its SILHOUETTE on the map, or all the silhouettes. They cost cents and 80% feeds the day's pot 🏆",
      "⏱️ And this is the tiebreaker: with the same number of countries, the fastest wins. It starts when you tap Got it! — the challenge stays hidden, so nobody gets an edge 😄",
    ],
    modeCoach: {
      region: [
        "Here you connect subdivisions within one country: from the top one to the bottom one, neighbor by neighbor.",
        "These hints cost coins. The challenge itself is daily and free: playing costs you nothing.",
      ],
      practice: [
        "Free training: endless challenges, no prizes or ranking. Every outline is visible, so you can learn.",
        "Change the difficulty anytime — it applies to the next round, not the one you're playing.",
      ],
      quiz: [
        "Look at the image and type which country it is. No chain here: one country per round.",
        "Every hint you open costs you stars, so try without them first.",
      ],
    },
    coachSkip: "Skip",
    coachDone: "Got it!",
    coachReplay: "How to play",
    rankingTitle: "Daily ranking",
    review: { title: "Your account is under review", body: "The Frontle team is reviewing your account activity. You can keep playing and interacting as usual while we finish the review.", ok: "Got it" },
    rankTabs: { daily: "Daily", weekly: "Weekly", dailyPrize: "Today's prize", weeklyPrize: "This week's prize", players: (n) => `${n} players` },
    bestToday: (n) => `Your best today: ${n} countries`,
    noScoreYet: "No score yet today — solve the challenge!",
    rankingNote: "On a tie in countries, the fastest time wins. At the close (00:00 UTC) #1 of each level wins the prize and claims it in the app.",
    dailyPrizeRule: "🥇 Only #1 of this level wins today's prize. The ranking closes at 00:00 UTC.",
    podiumPrize: "🏆 Prize",
    prizesTitle: "🏆 Your prizes",
    prizeRow: (amount) => `You won ${amount}`,
    weeklyPrizeTag: (place) => `Weekly league · #${place}`,
    prizePopup: {
      title: "🏆 You have prizes to claim!",
      sub: (total) => `${total} is waiting for you. Claim it and it goes straight to your wallet.`,
      later: "Later",
      done: "Done",
    },
    prizeClaim: "Claim",
    prizeClaiming: "Claiming…",
    prizeClaimedMsg: "Prize claimed! 🎉",
    prizeClaimError: "Couldn't claim. Try again.",
    prizeClaimNoGas: "Your wallet has no balance left for this claim's network fee. Contact support and we'll help you collect your prize.",
    winnersTitle: "Last cycle winners",
    winnersEmpty: "No cycle has closed yet.",
    noWinner: "No winner",
    prizeClaimedLabel: "Claimed",
    claimInProfile: "Claim in Profile →",
    play: "▶ Play",
    timerHint: "The timer starts when you press Play",
    timeLabel: "Time",
    colPlayer: "Player",
    anonPlayer: "Player",
    colRoute: "Route",
    colTime: "Time",
    rankingEmpty: "Nobody has solved today's challenge yet. Be the first!",
    rankingLoading: "Loading today's ranking…",
    feedback: (r, c) =>
      r === "unknown" ? `I don't recognize "${c.input}".`
      : r === "revealed" ? `${c.country} is already on the map.`
      : r === "duplicate" ? `${c.country} is already in your route.`
      : r === "not_adjacent" ? `${c.country} doesn't border any revealed country.`
      : c.quality === "green" ? `${c.country} ✓`
      : c.quality === "yellow" ? `${c.country} — sideways`
      : `${c.country} — you drifted away`,
    stats: {
      back: "← Back to Frontle",
      title: "Stats",
      subtitle: (chain) => `Read live from the contract on ${chain}. Nobody edits these by hand.`,
      today: "Today",
      dayNo: (n) => `day #${n} · UTC`,
      prize: "Prize",
      plays: "Plays",
      players: "Players",
      community: "Community",
      since: (d) => `since ${d}`,
      daysPlayed: "Days played",
      countries: "Countries",
      activeMonth: "Monthly active",
      retention: "Retention",
      retentionHint: "of each cohort that has had time to come back",
      noCohort: "no cohort",
      onchain: "Network activity",
      txTotal: "Transactions",
      onchainUsers: "Unique players",
      failedRate: "Failed",
      byAction: "By action",
      partialData: "Counts the most recent transactions; the full history is larger.",
      topCountries: "Top countries",
      last30d: "last 30 days",
      economy: "Economy",
      allContracts: "all three contracts",
      contractsAndTreasury: "contracts + treasury",
      prizesPaid: "Prizes paid out",
      daysClosed: "Days closed",
      playerFunds: "Player funds",
      playerFundsHint: "today's prize + unclaimed prizes",
      protocolFees: "Platform fee",
      protocolFeesHint: "accrued in the contracts, kept apart from the prize",
      moneyTitle: "Where your money goes",
      txDay: "24 h",
      txWeek: "7 days",
      txMonth: "30 days",
      volume: "Volume moved",
      volumeHint: "player payments, prizes and contract flows",
      feesUsd: "Network fees",
      feesUsdHint: "paid by players, estimated in USD",
      weeklyTitle: "Weekly league",
      weeklyThisWeek: "this week",
      weeklyPot: "This week's prize",
      weeklyPlayers: "Competing",
      weeklyPrizes: "Prizes paid out",
      weeksClosed: "Weeks closed",
      weeklySplit: "Split 50% · 30% · 10% among the top three by XP. XP is earned by playing: it can't be bought.",
      coinsTitle: "Coins",
      coinsSold: "Bought",
      coinsSpent: "Spent",
      coinsHolders: "Holding a balance",
      coinsNote: "Coins pay for hints and extra rounds. They're in-game balance, and buying them feeds the weekly prize.",
      money1: "The first attempt at each daily challenge is free. Hints and retries are optional purchases in USDT.",
      money2: (pot, fee) =>
        `Of every hint or retry, ${pot} feeds the day's prize and ${fee} covers platform upkeep. When the day closes (UTC) the prize is split among the best of each level, and winners claim it from the app.`,
      money3:
        "You pay with a single confirmation to Frontle's treasury wallet. Six times a day (the last one 10 minutes before the close) the treasury sends the prize share of each payment to the smart contract; anything you pay after that last batch adds to the next day's prize. The 20% for upkeep stays in the treasury and never enters the prize. Every movement is on the explorer.",
      money4:
        "The weekly league is a separate economy: 100% of every coin purchase goes through the treasury into that week's prize, of which the platform keeps 10% when the week closes. Competing is free — XP is earned by playing and is never for sale.",
      contractsTitle: "The contracts",
      contractInUse: "In use · prize per level",
      contractLegacy: "Historical · single winner",
      contractWeekly: "In use · weekly league pot",
      contractsNote:
        "v1 no longer takes payments and its prizes were all claimed; the figures above add up all three. You can audit every transaction on the explorer.",
      verified: "verified",
      unverified: "unverified",
      sourceOpen: "See the code on GitHub",
      supportTitle: "Support",
      supportNote: "Something broken? Write to us and we'll answer.",
      supportEmail: "Email",
      footerTerms: "Terms",
      footerPrivacy: "Privacy",
    },
  },
  pt: {
    tagline: "Conecte países pelas fronteiras",
    daily: "Desafio do dia",
    optimal: (n) => `Rota ótima: ${n} países`,
    legend: { origin: "Origem", destination: "Destino", good: "Bom", lateral: "Lateral", far: "Longe" },
    placeholder: "Digite um país…",
    used: (n) => `Países usados: ${n}`,
    free: "1ª partida grátis",
    loadingMap: "Carregando mapa…",
    winPerfect: "Rota perfeita! 🏆",
    winNormal: "Você conseguiu! 🎉",
    winText: (g, o, p) =>
      p ? `Conectou com ${g} países — a rota ótima.` : `Conectou com ${g} países (a ótima era ${o}).`,
    starsLabel: (n) => `${n} de 3 estrelas`,
    share: "Compartilhar resultado",
    copied: "Copiado!",
    comeback: "Volte amanhã para o próximo desafio 🗓️",
    retry: "Tentar de novo para melhorar sua marca",
    paying: "Processando pagamento…",
    payFailed: "O pagamento não foi concluído. Tente de novo.",
    payCancelled: "Pagamento cancelado.",
    payNoFunds: (a) => `Saldo insuficiente: esta compra custa ${a}. Adicione dinheiro à sua carteira para continuar.`,
    payNoGas: "Sua carteira não tem saldo para a taxa de rede. O saldo de boas-vindas acabou; adicione dinheiro para pagar dicas ou novas tentativas.",
    usdtOnly: "O Frontle aceita apenas USDT. Se o seu saldo está em outra stablecoin (USDC ou USDm), troque por USDT no MiniPay primeiro.",
    payTimerPaused: "O tempo fica em pausa enquanto o pagamento é confirmado. Continua logo depois.",
    txKeepOpen: "Pode levar até um minuto. Não feche o app.",
    liga: {
      title: "Liga semanal",
      dry: "Temporada de teste: some XP jogando qualquer modo. Os prêmios chegam em breve.",
      empty: "Ninguém somou XP esta semana. Jogue qualquer modo e inaugure a tabela!",
      loading: "Carregando a liga da semana…",
      you: "Você",
      youNamed: (n) => `${n} (Você)`,
      lastWeek: "Vencedores da semana passada",
      lastWeekNote: "Os 3 primeiros ganharam prêmio",
      lastWeekPending: "Atribuindo os prêmios do top 3…",
      top3Only: "Só o top 3 ganha prêmio",
      prizeCut: "Fim da zona de prêmio",
      closes: (time) => `Fecha em ${time}`,
      needWallet: "Conecte sua carteira para competir na liga e receber o prêmio.",
      prize: (a) => `🏆 Prêmio da semana: ${a}`,
      split: "Dividido entre os 3 primeiros: 50% · 30% · 10%.",
      colRank: "Posição",
      colPoints: "Pontos",
    },
    videoCode: {
      title: "Código do vídeo",
      sub: (n) => `Encontre o código nos nossos vídeos do YouTube e ganhe ${n} 🪙 grátis. Um código por dia.`,
      placeholder: "Ex. ANDES26",
      claim: "Resgatar",
      watch: "Ver vídeos",
      ok: (n) => `Pronto! +${n} 🪙`,
      bad_code: "Esse código não existe ou já expirou.",
      used_code: "Você já resgatou este código.",
      already_today: "Você já resgatou um código hoje. Volte amanhã.",
      too_many: "Tentativas demais hoje. Tente amanhã.",
      blocked: "Esta conta não pode resgatar códigos por enquanto.",
      identity: "Não conseguimos verificar este dispositivo. Tente mais tarde.",
      no_player: "Jogue uma partida para poder resgatar códigos.",
      network: "Sem conexão. Tente de novo.",
    },
    coins: {
      shop: "Loja de moedas",
      shopSub: "Dicas e novas tentativas para a liga",
      buy: "Comprar",
      blurb: "As moedas pagam dicas e novas tentativas nos modos da liga, na hora e sem esperas. Cada compra faz crescer o prêmio semanal.",
      balance: (n) => `Você tem ${n} 🪙`,
      bought: (n) => `Pronto! ${n} 🪙 creditadas.`,
      pending: "Pagamento enviado. Suas moedas serão creditadas assim que a rede confirmar.",
      failed: "A compra não foi concluída. Tente de novo.",
      noFunds: "Saldo insuficiente para este pacote. Adicione dinheiro e volte.",
      cost: (n) => `${n} 🪙`,
      units: "Ou compre avulsas",
      minNote: (a) => `Compras abaixo de ${a} USDT não estão disponíveis por enquanto.`,
      needWallet: "Você precisa de uma carteira para comprar moedas. Entre com seu e-mail e criamos uma para você.",
      steps: {
        checking: "Conferindo seu saldo…",
        signing: "Enviando o pagamento…",
        confirming: "Confirmando na rede…",
        crediting: "Creditando suas moedas…",
      },
      stepNote: "Pode levar até um minuto. Não feche o app.",
      otherDevice: "Suas moedas estão seguras, mas sua conta está ativa em outro dispositivo. Ative-a aqui com uma confirmação para usá-las.",
      spendFailed: "Não conseguimos usar suas moedas. Verifique sua conexão e tente de novo.",
    },
    xpWin: {
      title: "XP ganho",
      loading: "Calculando sua posição…",
      gained: (n) => `+${n} XP`,
      capped: "Você já somou todo o XP que este modo dá hoje. Pode continuar jogando para treinar: volte amanhã para mais XP.",
      rank: (pos, players) => `Você está em #${pos} de ${players} na liga`,
      total: (xp) => `${xp} XP esta semana`,
      needWallet: "Conecte sua carteira para ganhar XP e competir na liga semanal.",
      close: "Continuar",
      weeklyLabel: "Liga semanal",
      dailyLabel: "Ranking de hoje",
      dailyLeading: "Você está em 1º! Se ninguém te superar antes das 00:00 UTC, o prêmio do dia é seu.",
      dailyProvisional: "Posição provisória até as 00:00 UTC. Só o #1 de cada nível ganha o prêmio do dia.",
      position: (pos, players) => `#${pos} de ${players}`,
      alreadyEarned: "Você já somou o XP deste desafio hoje.",
    },
    replay: {
      freeLeft: (n) => `Faltam ${n} com XP hoje`,
      paid: (coins) => `Jogar de novo · ${coins} 🪙`,
      paidNote: "Não soma mais XP: é só para treinar.",
      paidXp: (coins, xp) => `Jogar de novo · ${coins} 🪙 · +${xp} XP`,
      paidXpLeft: (n) => (n === 1 ? "Falta 1 rodada paga com XP hoje" : `Faltam ${n} rodadas pagas com XP hoje`),
    },
    identity: {
      recover: "Ativar este aparelho",
      recovering: "Confirmando…",
      done: "Pronto: este aparelho já está ativo.",
      hint: "É uma confirmação de 0 USDT: você só paga a taxa de rede.",
      cancelled: "Cancelado. Tente quando quiser.",
      wrongWallet: "Abra o Frontle com a mesma carteira da sua conta.",
      noFunds: "Você precisa de um pouco de saldo para a taxa de rede.",
      failed: "Não foi possível ativar. Tente de novo.",
    },
    streakCard: {
      days: "dias seguidos",
      freezeHint: "Um congelador cobre um dia que você não puder jogar e mantém sua sequência viva. Dá para guardar até 2.",
      buyFreeze: "Comprar congelador",
      freezeBought: "Congelador pronto! Só será usado se você faltar um dia.",
      freezeMax: "Você já tem 2 congeladores guardados.",
      repair: (days) => `Recuperar sequência de ${days}`,
      repaired: "Sequência recuperada!",
      notRepairable: "Essa sequência não pode mais ser recuperada.",
      needCoins: "Suas moedas não são suficientes. Consiga mais na loja.",
      otherDevice: "Sua conta está ativa em outro aparelho. Ative aqui com uma confirmação.",
    },
    footer: "Frontle · Jogo diário de geografia · Feito na Colômbia",
    footerDisclaimer: "O Frontle é operado de forma independente e não é afiliado à Opera nem ao MiniPay.",
    hintsTitle: "Dicas",
    hintInitial: "Inicial do próximo país",
    hintSilhouetteNext: "Silhueta do próximo país",
    hintSilhouetteAll: "Silhueta de todos os países",
    hintNextInitial: (l) => `O próximo país começa com “${l}”`,
    nextChallenge: (t) => `Próximo desafio em ${t}`,
    prize: (a) => `🏆 Prêmio de hoje: ${a}`,
    levelPrize: (a) => `🏅 Prêmio deste nível: ${a}`,
    noWallet: "Abra o Frontle no MiniPay para dicas e novas tentativas.",
    connectToRank: "🔗 Conecte sua carteira para entrar no ranking",
    connectWallet: "🔗 Conectar carteira",
    connectBenefit: "Para o ranking e as dicas",
    connectToPlay: "Entre para jogar",
    openInMiniPay: "Conecte sua carteira ou e-mail para jogar, ou abra o Frontle no MiniPay.",
    emailLogin: "✉️ Entrar com e-mail",
    welcomeBonus: (a) => `Oi! Sou o Bordy 👋 Ganhou ${a} de boas-vindas para dicas ou novas tentativas. Bora jogar! 🎁`,
    bonusDismiss: "Obrigado!",
    levels: { easy: "Fácil", medium: "Médio", hard: "Difícil" },
    serverGame: { startError: "Não conseguimos abrir a partida. Verifique sua conexão e tente de novo.", finishError: "Não conseguimos registrar sua marca no ranking. Verifique sua conexão.", payPending: "Seu pagamento foi feito e ainda está sendo confirmado. Toque em Jogar de novo em alguns segundos: você não será cobrado outra vez." },
    phone: {
      title: "Verifique seu número no MiniPay",
      body: "Para jogar o desafio diário e competir na liga semanal você precisa ter seu número de telefone verificado no MiniPay. Assim cada jogador é uma pessoa real e a competição é justa.",
      how: "Abra seu perfil no MiniPay, verifique seu número de telefone e volte aqui.",
      recheck: "Já verifiquei",
      checking: "Verificando…",
      still: "Ainda não vemos seu número verificado. Pode levar alguns minutos.",
      close: "Agora não",
    },
    nameLock: { rule: "Você só pode mudar seu nome uma vez a cada 7 dias.", locked: (d) => `Você poderá mudar seu nome de novo em ${d}.` },
    levelGate: {
      title: (lv) => `Jogar ${lv}`,
      body: (used, lv, price) => `Você já usou sua tentativa grátis de hoje em ${used}. Jogar ${lv} custa ${price}, que vão para o prêmio do dia.`,
      pay: (price) => `Pagar ${price} e jogar`,
      cancel: "Agora não",
      capTitle: "Você já está ganhando em 2 níveis",
      capBody: "Cada jogador pode ganhar no máximo 2 dos 3 níveis por dia, então você não pode participar deste. Tente de novo amanhã!",
      capOk: "Entendi",
    },
    chooseLevel: "Escolha o nível",
    tabs: { jugar: "Início", modos: "Modos", ranking: "Ranking", perfil: "Perfil" },
    hub: { featured: "Destaques", rushRules: "10 bandeiras · 10 segundos cada", rushNext: "Próxima janela", closings: "Fechamento dos rankings", dailyRanking: "Ranking diário", weeklyLeague: "Liga semanal", modesTitle: "Modos de jogo", modesSub: "Regiões, bandeiras, contornos e prática", learnTitle: "Aprenda a jogar" },
    challenge: { skipIntro: "Toque para começar já", hintLetter: "Uma letra", hintLetterMore: "Outra letra", hintNext: "Próxima silhueta", hintAll: "Todas as silhuetas", letterTitle: "Próximo país" },
    profileGuest: "Convidado",
    profileConnected: "Conectado",
    profileConnectHint: "Conecte-se para o ranking",
    namePlaceholder: "Seu nome…",
    statDays: "dias jogados",
    statBestToday: "melhor hoje",
    statPrizes: "prêmios",
    walletBalanceTitle: "Saldo da sua carteira",
    deposit: "Adicionar dinheiro",
    addressCopied: "Endereço copiado!",
    language: "Idioma",
    myCountry: "Meu país",
    navidad: { greeting: "Boas festas! 🎄 O Frontle está vestido de Natal até 10 de janeiro. Bora jogar o desafio de hoje?", splash: "Boas festas! 🎄", toggle: "Modo Natal", hint: "Neve e gorro do Bordy até 10 de janeiro." },
    gracias: { title: "Obrigado por fazer parte do Frontle! 💚", body: "Já somos mais de 10.000 jogadores explorando o mapa com você. Obrigado por jogar todo dia.", prizes: "🏆 E seguimos entregando prêmios toda semana.", follow: "Siga a gente para saber de desafios, prêmios e códigos:", x: "Siga no X", youtube: "Assista no YouTube", close: "Bora jogar!" },
    tienda: {
      title: "Loja",
      tabs: { coins: "Moedas", streak: "Sequência", photos: "Fotos" },
      photosSub: "Sua foto de perfil aparece nos rankings.",
      groups: { free: "Grátis", coins: "Com moedas", paid: "Premium", earned: "Só se ganham" },
      names: { clasico: "Clássico", lavanda: "Lavanda", menta: "Menta", coral: "Coral", cielo: "Céu", limon: "Limão", explorador: "Explorador", aviador: "Aviador", montanista: "Montanhista", marinero: "Marinheiro", vueltiao: "Vueltiao", astronauta: "Astronauta", oro: "Ouro", galaxia: "Galáxia", neon: "Neon", diamante: "Diamante", viajero: "Viajante", fuego: "Fogo", campeon: "Campeão" },
      earn: { pass: "Complete o passe de boas-vindas", streak30: "Chegue a uma sequência de 30 dias", champion: "Vença uma liga semanal" },
      use: "Usar",
      inUse: "Em uso",
      locked: "Bloqueada",
      free: "Grátis",
      bought: "É sua! Já aparece nos rankings.",
      chosen: "Foto atualizada.",
      noCoins: "Faltam moedas. Consiga na aba Moedas.",
      identity: "Este aparelho não está verificado como dono da sua conta.",
      owned: "Essa foto já é sua.",
      pending: "Pagamento recebido: sua foto chega em alguns segundos.",
      paidNote: "Pagamento único em USDT. Não vai para o prêmio: apoia o Frontle.",
      tapToChange: "Trocar foto",
      open: "Ver loja",
      reset: "Remover foto",
    },
    pase: {
      title: "🎟️ Passe de boas-vindas",
      sub: (t) => `Um selo por cada dia que você jogar o desafio · ${t} 🪙 no total`,
      hello: "OLÁ!",
      dayShort: (n) => `DIA ${n}`,
      gift: "Presente",
      firstHint: (n) => `Jogue seu primeiro desafio e ganhe seu primeiro selo: +${n} 🪙`,
      playToday: (n, d) => `Jogue o desafio de hoje e ganhe seu selo: +${n} 🪙 · faltam ${d} ${d === 1 ? "dia" : "dias"}`,
      comeBack: (n, d) => d > 0 ? `Selo de hoje garantido! Volte amanhã por +${n} 🪙 · faltam ${d} ${d === 1 ? "dia" : "dias"}` : "Selo de hoje garantido! Hoje era o último dia do passe.",
      done: "🏆 Passe completo! Você faz parte do Frontle. Obrigado por jogar.",
    },
    retorno: {
      tomorrowTitle: (n) => `🎁 Volte amanhã e ganhe ${n} 🪙`,
      tomorrowSub: "Jogue o desafio de amanhã e as moedas são suas. Te esperamos.",
      grantedTitle: (n) => `🎉 +${n} 🪙 por voltar!`,
      grantedSub: "Obrigado por voltar. Use em dicas ou novas tentativas.",
      heroNew: "🎁 Seu primeiro desafio · 1 minuto",
      heroNewHook: (n) => `Jogue hoje e volte amanhã: +${n} 🪙 grátis`,
      heroReturn: (n) => `🎁 Hoje você ganha +${n} 🪙 por voltar. Jogue o desafio!`,
      playFirst: "▶ Jogar meu primeiro desafio",
      nudgeTitle: "Você ainda não jogou o desafio de hoje",
      nudgeSub: "É o único modo com prêmio todo dia 🏆",
      nudgeCta: "Jogar",
    },
    countryAuto: "Automático",
    audio: "Áudio",
    music: "Música",
    effects: "Efeitos",
    legalTerms: "Termos",
    legalPrivacy: "Privacidade",
    legalSupport: "Suporte",
    learnBubbles: [
      "Olá! Eu sou o Bordy 👋 Cada dia você conecta o país de origem ao de destino nomeando países que compartilham fronteira.",
      "O semáforo te guia: verde você está na melhor rota, amarelo desviou um pouco, vermelho se afastou.",
      "Menos países e menos tempo = melhor posição. O melhor do dia leva o pot 🏆. A primeira tentativa é grátis.",
    ],
    practiceSoon: "Modo prática (em breve)",
    practiceMode: "Modo prática",
    practiceFree: "Prática livre · sem prêmios",
    practiceHint: "Dica (grátis)",
    practiceNextRound: "Outra rodada",
    practiceExit: "Sair da prática",
    duels: {
      title: "Duelos",
      cardSub: (n) => (n > 0 ? `${n} ${n === 1 ? "pendente" : "pendentes"}` : "1 contra 1"),
      inboxTitle: (name, n) => (n > 1 ? `${n} duelos esperando por você` : `${name ?? "Alguém"} te desafiou para um duelo`),
      inboxSub: "Você tem 24 h para responder",
      inboxCta: "Jogar",
      inboxTab: (n) => `${n} ${n === 1 ? "duelo pendente" : "duelos pendentes"}`,
      intro: "Desafie outro jogador no mesmo desafio. Vence quem usar menos países; se empatar, o mais rápido.",
      tabPending: "Pendentes",
      tabNew: "Desafiar",
      tabHistory: "Histórico",
      noWallet: "Para jogar duelos você precisa da sua conta: abra o Frontle no MiniPay ou entre com seu e-mail.",
      identity: "Não conseguimos confirmar sua conta neste dispositivo.",
      loadError: "Não foi possível carregar. Verifique sua conexão.",
      retry: "Tentar de novo",
      emptyPending: "Você não tem duelos pendentes. Desafie alguém!",
      emptyHistory: "Você ainda não terminou nenhum duelo.",
      from: (name) => `${name} desafiou você`,
      aPlayer: "Um jogador",
      expiresIn: (t) => `Vence em ${t}`,
      waitingFor: (name) => (name ? `Esperando ${name}` : "Esperando rival"),
      play: "Jogar",
      resume: "Continuar",
      haveCode: "Tem um código?",
      codePlaceholder: "Código de 6 letras",
      join: "Entrar",
      codeErrors: {
        bad_code: "Esse código não existe.",
        expired: "Esse duelo já venceu.",
        taken: "Outro jogador já aceitou esse duelo.",
        own_duel: "Esse duelo é seu: compartilhe com um amigo.",
      },
      pickRival: "Escolha seu rival",
      searchPlaceholder: "Busque pelo apelido",
      recentPlayers: "Jogadores recentes",
      noPlayers: "Ninguém encontrado com esse apelido.",
      anyone: "Qualquer pessoa com o código",
      anyoneSub: "Compartilhe no WhatsApp ou onde quiser",
      level: "Nível",
      start: "Começar duelo",
      hintPenalty: (s) => `Cada dica soma ${s} s ao seu tempo.`,
      penalty: (n, s) => `${n} ${n === 1 ? "dica" : "dicas"}: +${n * s} s`,
      mark: (n, t) => `${n} ${n === 1 ? "país" : "países"} · ${t}`,
      target: (name, m) => `Marca de ${name}: ${m}`,
      sentTitle: "Duelo enviado!",
      sentTo: (name) => `${name} vai ver nos Duelos. Tem 24 h.`,
      sentOpen: "Compartilhe para alguém aceitar. Vence em 24 h.",
      codeLabel: "Código do duelo",
      share: "Compartilhar duelo",
      copy: "Copiar",
      copied: "Copiado",
      shareFailed: "Não foi possível compartilhar. Copie o código ou o link.",
      shareMessage: ({ mark, level, code, link, auto }) =>
        `⚔️ *Te desafio para um duelo no Frontle!*

🗺️ Nível: ${level}
🏁 Minha marca: ${mark}
Consegue me vencer? 😏

🔑 Código: *${code}*

` +
        (auto ? `👉 Aceite aqui: ${link}` : `👉 Abra o Frontle: ${link}
Em Modos → Duelos digite o código.`),
      copyInvite: "Copiar convite",
      inviteCopied: "Convite copiado! Cole no WhatsApp ou onde quiser.",
      previewLabel: "Sua mensagem vai ficar assim",
      resultWin: "Você venceu",
      resultLose: "Você perdeu",
      resultTie: "Empate",
      waiting: "Aguardando…",
      noPlay: "Não jogou",
      winnerTag: "Vence",
      countriesWord: (n) => (n === 1 ? "país" : "países"),
      hintsShort: (n) => `${n} ${n === 1 ? "dica" : "dicas"}`,
      summaryTitle: "Resumo do duelo",
      playedOn: (d) => `Jogado em ${d}`,
      close: "Fechar",
      win: "Você venceu o duelo!",
      lose: "Desta vez seu rival venceu",
      tie: "Empate!",
      expired: "Venceu",
      you: "Você",
      rival: "Rival",
      rematch: "Revanche",
      back: "Voltar aos Duelos",
      record: (w, l, name) => `Você ${w} – ${l} ${name}`,
      askName: "Coloque seu nome para seus rivais saberem quem os venceu.",
      setName: "Colocar nome",
      practiceCta: "Desafie um amigo",
      genericError: "Algo deu errado. Tente de novo.",
      tooMany: "Você já fez seus 3 duelos de hoje. Volte amanhã.",
      leftToday: (left, max) => `Restam ${left} de ${max} duelos hoje`,
      noneLeft: "Você já fez seus duelos de hoje. Amanhã tem mais.",
      xpRule: (w, l, t) => `Vencer: +${w} XP · Perder: +${l} XP · Empate: +${t} XP (até 3 duelos com XP por dia)`,
      xpGained: (xp) => `+${xp} XP`,
      noXp: "Este duelo não deu XP: você já tinha o limite do dia ou já tinha ganhado XP contra este rival hoje.",
    },
    region: {
      challengeOfDay: "Desafio do dia",
      timerStarts: "O cronômetro começa ao tocar em Jogar",
      chooseOtherMode: "Escolher outro modo",
      modeFooter: (t) => `Modo ${t} · grátis · volte amanhã para um novo desafio`,
      placeholder: (n, g) => `Digite ${g === "f" ? "uma" : "um"} ${n}…`,
      optimalRoute: (n, noun) => `Rota ótima: ${n} ${noun}`,
      winText: (g, o, p, noun) => p ? `Você conectou com ${g} ${noun} — a rota ótima.` : `Você conectou com ${g} ${noun} (a ótima era ${o}).`,
      used: (n) => `Usados: ${n}`,
      bestToday: (n, noun) => `Sua melhor hoje: ${n} ${noun}`,
      hintInitial: (noun, g) => `Inicial d${g === "f" ? "a" : "o"} próxim${g === "f" ? "a" : "o"} ${noun}`,
      hintSilNext: (noun, g) => `Silhueta d${g === "f" ? "a" : "o"} próxim${g === "f" ? "a" : "o"} ${noun}`,
      hintSilAll: (nm, g) => `Silhueta de tod${g === "f" ? "as as" : "os os"} ${nm}`,
      hintNextInitial: (l, noun, g) => `${g === "f" ? "A" : "O"} próxim${g === "f" ? "a" : "o"} ${noun} começa com “${l}”`,
    },
    modes: {
      dailyTitle: "Desafio diário", dailySub: "3 níveis · prêmio real do pot 🏆",
      regionsTitle: "Regiões", regionsSub: "conecte departamentos e estados · grátis", new: "novo",
      play: (t) => `Jogar ${t}`, moreCountries: "mais países em breve…",
      moreModesTitle: "Mais modos", moreModesSub: "prática, duelos e mais…",
    },
    a11y: {
      country: "País", sound: "som",
      music: (m) => m ? "Ativar música" : "Silenciar música",
      effects: (m) => m ? "Ativar efeitos" : "Silenciar efeitos",
      zoomIn: "Aproximar", zoomOut: "Afastar", recenter: "Reenquadrar", settings: "Ajustes",
    },
    name: { title: "Escolha seu nome!", sub: "É assim que você aparece no ranking (em vez da sua carteira).", save: "Salvar", skip: "Usar minha carteira" },
    walletSheet: { title: "💰 Sua carteira", connectedAs: "Conectado como", signIn: "👤 Entrar", signOut: "Sair da conta", signOutHint: "Você poderá entrar de novo com outro e-mail.", needDaily: "Para jogar o desafio diário você precisa de uma conta: assim sua partida conta para o ranking e o prêmio do dia.", practiceInstead: "Praticar enquanto isso", needDailyShort: "Para jogar o desafio você precisa de uma conta" },
    settingsSheet: { title: "⚙️ Ajustes", language: "Idioma", theme: "Tema", themes: { default: "Clássico", premium: "Premium" } },
    bordyMenu: {
      open: "Abrir o menu do Bordy", title: "Como posso ajudar?", sub: "Sou o Bordy, seu guia",
      tutorial: "Como se joga", tutorialHint: "Revise as regras comigo",
      replayTutorial: "Ver como se joga", learnTitle: "Aprenda um modo",
      shop: "Loja", shopHint: "Compre moedas para dicas e novas tentativas",
      profile: "Meu perfil", profileHint: "Nome, conquistas e prêmios",
      settings: "Ajustes", settingsHint: "Idioma, música e efeitos",
      support: "Suporte", supportHint: "Escreva para nós se algo falhar",
    },
    continents: { AF: "África", EU: "Europa", AS: "Ásia", NA: "América do Norte", SA: "América do Sul", OC: "Oceania" },
    quiz: {
      flagTitle: "Adivinhe a bandeira", flagSub: "de que país é? · grátis",
      outlineTitle: "Adivinhe o país", outlineSub: "reconheça o país pela forma · grátis",
      whichCountry: "Que país é?",
      hintBtn: "Dica",
      continentIn: (n) => `Fica na ${n}`,
      borders: (n) => `Faz fronteira com ${n} ${n === 1 ? "país" : "países"}`,
      island: "Não tem fronteiras terrestres",
      initial: (l) => `Começa com “${l}”`,
      crossFlag: "Sua bandeira:", crossOutline: "Seu contorno:",
      tries: (n) => `Tentativas: ${n}`,
      wrong: "Não é esse, continue tentando!",
      correct: (n) => `Correto! Era ${n} 🎉`,
      levelNextRound: "Vale para a próxima rodada",
    },
    rush: {
      title: "Flag Rush", sub: "10 bandeiras · uma partida a cada 8 horas",
      rules: "10 bandeiras, 10 segundos cada. Você joga uma vez por janela e contam suas 2 melhores partidas do dia.",
      windows: "Janelas de hoje",
      windowState: { jugada: "jogada", abierta: "aberta", pendiente: "mais tarde", pasada: "passou" },
      xpToday: (x, max) => `XP de hoje: ${x} de ${max}`,
      play: "Jogar", resume: "Continuar partida",
      playedTitle: "Você já jogou esta janela",
      nextIn: (w) => `Próxima janela em ${w}`,
      lessThanMinute: "menos de 1 min",
      progress: (n, total) => `Bandeira ${n} de ${total}`,
      secondsLeft: (sec) => `${sec} s`,
      timeUp: "Acabou o tempo!",
      right: "Boa!",
      wasIt: (n) => `Era ${n}`,
      score: (c, total) => `${c} de ${total}`,
      gained: (x) => `+${x} XP para a liga`,
      noXp: "Com 5 acertos você já ganha XP.",
      capped: "Você já tem o máximo de XP de hoje no Flag Rush.",
      sanctioned: "Esta conta está em revisão: a partida conta, mas não soma XP.",
      practice: "Praticar sem XP", practiceTag: "Prática · sem XP", practiceAgain: "Outra prática",
      practiceNote: "As práticas não somam XP nem usam a janela.",
      back: "Voltar aos modos",
      loading: "Preparando as bandeiras…",
      errNoPlayer: "Conecte sua carteira para jogar Flag Rush e ganhar XP. Enquanto isso, você pode praticar.",
      errIdentity: "Sua conta está ativa em outro aparelho. Ative aqui com uma confirmação.",
      errImage: "A bandeira não carregou.",
      errNetwork: "Sem conexão com o servidor.",
      retry: "Tentar de novo",
      mockBadge: "Simulador",
      leaveWarning: "Se você sair da tela ou bloquear o celular com uma bandeira à vista, essa bandeira conta como erro.",
      leftFail: "Você saiu com uma bandeira na tela: conta como erro.",
    },
    comingSoon: "em breve",
    home: { titlePre: "Conecte o", titleWord: "mundo", streak: "sequência", level: (n) => `⚡ Nível ${n}`, milestone: (n) => `Sequência de ${n} dias! Continue assim 🔥`, pendingToday: "Desafio de hoje pendente" },
    homeIntro: {
      whatIs: "Sou o Bordy. Frontle é um jogo diário de geografia: uma dois países atravessando os vizinhos deles.",
      howTitle: "Como se joga?",
      steps: [
        "Damos a você um país de origem e um de destino.",
        "Digite países que façam fronteira, um por um, até ligá-los.",
        "Menos países e menos tempo = melhor colocação.",
      ],
      seeAll: "Ver o ranking completo",
    },
    dailyHero: {
      bordyStreak: (n) => `Você está numa sequência de 🔥 ${n} dias. Não quebre hoje!`,
      bordyNoStreak: "Vamos ao desafio de hoje? Comece uma sequência 🔥",
      bordyQuips: [
        "Precisa de ajuda? Toca aqui e eu te guio 🤖",
        "Procurando algo específico? Toca aqui",
        "Você pode jogar sem conectar nada, vai fundo!",
        "Cada modo te dá experiência. Vai explorar!",
      ],
      live: "Em jogo",
      closesIn: (time) => `Fecha em ${time}`,
      potLabel: "Prêmio de hoje",
      weekPotLabel: "Prêmio semanal",
      countryCount: (n) => `${n} países`,
      freeTitle: "Ganhe experiência",
      freeSub: "outros modos de jogo",
      xpBadge: (n) => `+${n} XP`,
    },
    points: { earned: (n) => `+${n} pontos Frontle`, total: (n) => `${n} pontos` },
    achievements: {
      title: "Conquistas",
      unlockedLabel: "desbloqueada",
      lockedLabel: "bloqueada",
      items: {
        firstWin: { title: "Primeira conexão", desc: "Resolva seu primeiro desafio" },
        optimalRoute: { title: "Rota ótima", desc: "Resolva com a rota mínima" },
        twoContinents: { title: "Ponte continental", desc: "Uma rota que toca 2 continentes" },
        streak3: { title: "Sequência de 3", desc: "Jogue 3 dias" },
        streak7: { title: "Sequência de 7", desc: "Jogue 7 dias" },
        hardSolved: { title: "Especialista", desc: "Resolva o nível difícil" },
      },
    },
    subdivisionNoun: {
      department: { one: "departamento", many: "departamentos", gender: "m" },
      state: { one: "estado", many: "estados", gender: "m" },
      province: { one: "província", many: "províncias", gender: "f" },
      region: { one: "região", many: "regiões", gender: "f" },
    },
    tutorialSteps: [
      "Olá! Eu sou o Bordy 👋 Sua missão: conectar a ORIGEM com o DESTINO escrevendo países vizinhos. Exemplo de hoje: Portugal → Alemanha.",
      "Verde = perfeito! A Espanha faz fronteira com Portugal e está na rota ótima para a Alemanha.",
      "Amarelo = desvio. A Suíça te tira um pouco do caminho… não é grave, mas você gasta países a mais.",
      "Vermelho = você está se afastando! O Marrocos vai na direção contrária à Alemanha. Olho no semáforo.",
      "A França completa a rota ✅ Quanto MENOS países você usar, melhor a posição. O melhor do dia leva o pot! Mais duas coisas e começamos.",
    ],
    tutNext: "Próximo →",
    tutPlay: "Vamos jogar!",
    dontShowAgain: "Não mostrar de novo",
    skipTutorial: "Pular tutorial",
    ready: "Pronto?",
    go: "JÁ!",
    fullTutorial: "Ver o tutorial completo",
    coachSteps: [
      "💡 Travou? Aqui você compra uma dica: a INICIAL do próximo país, sua SILHUETA no mapa, ou todas as silhuetas. Custam centavos e 80% alimenta o pot do dia 🏆",
      "⏱️ E este é o desempate: com o mesmo número de países, ganha o mais rápido. Ele começa quando você tocar em Entendi! — o desafio segue oculto, então ninguém ganha vantagem 😄",
    ],
    modeCoach: {
      region: [
        "Aqui você conecta subdivisões do mesmo país: da de cima até a de baixo, vizinha por vizinha.",
        "Estas dicas custam moedas. O desafio é diário e grátis: jogar não custa nada.",
      ],
      practice: [
        "Treino livre: desafios infinitos, sem prêmios nem ranking. Todos os contornos ficam visíveis, para aprender.",
        "Mude a dificuldade quando quiser — vale para a próxima rodada, não para a que você está jogando.",
      ],
      quiz: [
        "Olhe a imagem e escreva de que país é. Aqui não há cadeia: é um país por rodada.",
        "Cada dica que abrir tira estrelas, então tente primeiro sem elas.",
      ],
    },
    coachSkip: "Pular",
    coachDone: "Entendi!",
    coachReplay: "Como se joga",
    rankingTitle: "Ranking diário",
    review: { title: "Sua conta está em análise", body: "A equipe do Frontle está analisando a atividade da sua conta. Você pode continuar jogando e interagindo normalmente enquanto concluímos a análise.", ok: "Entendi" },
    rankTabs: { daily: "Diário", weekly: "Semanal", dailyPrize: "Prêmio de hoje", weeklyPrize: "Prêmio da semana", players: (n) => `${n} jogadores` },
    bestToday: (n) => `Sua melhor marca hoje: ${n} países`,
    noScoreYet: "Ainda sem marca hoje — resolva o desafio!",
    rankingNote: "Em caso de empate em países, vence quem fizer no menor tempo. No fechamento (00:00 UTC) o #1 de cada nível ganha o prêmio e o resgata no app.",
    dailyPrizeRule: "🥇 Só o #1 deste nível ganha o prêmio do dia. O ranking fecha às 00:00 UTC.",
    podiumPrize: "🏆 Prêmio",
    prizesTitle: "🏆 Seus prêmios",
    prizeRow: (amount) => `Você ganhou ${amount}`,
    weeklyPrizeTag: (place) => `Liga semanal · ${place}º`,
    prizePopup: {
      title: "🏆 Você tem prêmios para resgatar!",
      sub: (total) => `${total} esperando por você. Resgate e vai direto para sua carteira.`,
      later: "Mais tarde",
      done: "Pronto",
    },
    prizeClaim: "Resgatar",
    prizeClaiming: "Resgatando…",
    prizeClaimedMsg: "Prêmio resgatado! 🎉",
    prizeClaimError: "Não foi possível resgatar. Tente novamente.",
    prizeClaimNoGas: "Sua carteira não tem saldo para a taxa de rede deste resgate. Fale com o suporte e ajudaremos você a receber seu prêmio.",
    winnersTitle: "Vencedores do ciclo anterior",
    winnersEmpty: "Nenhum ciclo foi encerrado ainda.",
    noWinner: "Sem vencedor",
    prizeClaimedLabel: "Resgatado",
    claimInProfile: "Resgatar no Perfil →",
    play: "▶ Jogar",
    timerHint: "O cronômetro começa ao tocar em Jogar",
    timeLabel: "Tempo",
    colPlayer: "Jogador",
    anonPlayer: "Jogador",
    colRoute: "Rota",
    colTime: "Tempo",
    rankingEmpty: "Ninguém resolveu o desafio de hoje ainda. Seja o primeiro!",
    rankingLoading: "Carregando o ranking de hoje…",
    feedback: (r, c) =>
      r === "unknown" ? `Não reconheço "${c.input}".`
      : r === "revealed" ? `${c.country} já está no mapa.`
      : r === "duplicate" ? `${c.country} já está na sua rota.`
      : r === "not_adjacent" ? `${c.country} não faz fronteira com nenhum país revelado.`
      : c.quality === "green" ? `${c.country} ✓`
      : c.quality === "yellow" ? `${c.country} — de lado`
      : `${c.country} — você se afastou`,
    stats: {
      back: "← Voltar ao Frontle",
      title: "Estatísticas",
      subtitle: (chain) => `Dados lidos ao vivo do contrato na ${chain}. Ninguém os edita à mão.`,
      today: "Hoje",
      dayNo: (n) => `dia #${n} · UTC`,
      prize: "Prêmio",
      plays: "Partidas",
      players: "Jogadores",
      community: "Comunidade",
      since: (d) => `desde ${d}`,
      daysPlayed: "Dias jogados",
      countries: "Países",
      activeMonth: "Ativos do mês",
      retention: "Retenção",
      retentionHint: "de cada coorte que já teve tempo de voltar",
      noCohort: "sem coorte",
      onchain: "Atividade na rede",
      txTotal: "Transações",
      onchainUsers: "Jogadores únicos",
      failedRate: "Falhas",
      byAction: "Por ação",
      partialData: "Conta as transações mais recentes; o histórico completo é maior.",
      topCountries: "Top países",
      last30d: "últimos 30 dias",
      economy: "Economia",
      allContracts: "os três contratos",
      contractsAndTreasury: "contratos + tesouraria",
      prizesPaid: "Prêmios distribuídos",
      daysClosed: "Dias encerrados",
      playerFunds: "Fundos dos jogadores",
      playerFundsHint: "prêmio de hoje + prêmios não resgatados",
      protocolFees: "Taxa da plataforma",
      protocolFeesHint: "a acumulada nos contratos, à parte do prêmio",
      txDay: "24 h",
      txWeek: "7 dias",
      txMonth: "30 dias",
      volume: "Volume movimentado",
      volumeHint: "pagamentos dos jogadores, prêmios e movimentos dos contratos",
      feesUsd: "Taxas de rede",
      feesUsdHint: "pagas pelos jogadores, estimadas em USD",
      weeklyTitle: "Liga semanal",
      weeklyThisWeek: "esta semana",
      weeklyPot: "Prêmio da semana",
      weeklyPlayers: "Competindo",
      weeklyPrizes: "Prêmios distribuídos",
      weeksClosed: "Semanas encerradas",
      weeklySplit: "Dividido 50% · 30% · 10% entre os três primeiros por XP. O XP se ganha jogando: não dá para comprar.",
      coinsTitle: "Moedas",
      coinsSold: "Compradas",
      coinsSpent: "Gastas",
      coinsHolders: "Com saldo",
      coinsNote: "As moedas pagam dicas e rodadas extras. São saldo de jogo, e comprá-las alimenta o prêmio semanal.",
      moneyTitle: "Para onde vai seu dinheiro",
      money1: "A primeira tentativa de cada desafio diário é grátis. Dicas e novas tentativas são compras opcionais em USDT.",
      money2: (pot, fee) =>
        `De cada dica ou nova tentativa, ${pot} alimenta o prêmio do dia e ${fee} cobre a manutenção da plataforma. Ao encerrar o dia (UTC) o prêmio é dividido entre os melhores de cada nível, e os vencedores o resgatam pelo app.`,
      money3:
        "Você paga com uma única confirmação para a carteira de tesouraria do Frontle. Seis vezes por dia (a última, 10 minutos antes do encerramento) a tesouraria envia ao contrato inteligente a parte de cada pagamento que vai para o prêmio; o que você pagar depois dessa última remessa soma ao prêmio do dia seguinte. Os 20% de manutenção ficam na tesouraria e nunca entram no prêmio. Cada movimento fica no explorador.",
      money4:
        "A liga semanal é uma economia à parte: 100% de cada compra de moedas passa pela tesouraria para o prêmio da semana, do qual a plataforma retém 10% ao encerrá-la. Competir é grátis — o XP se ganha jogando e nunca se compra.",
      contractsTitle: "Os contratos",
      contractInUse: "Em uso · prêmio por nível",
      contractLegacy: "Histórico · vencedor único",
      contractWeekly: "Em uso · pot da liga semanal",
      contractsNote:
        "O v1 já não recebe pagamentos e seus prêmios foram resgatados; os números acima somam os três. Você pode auditar cada transação no explorador.",
      verified: "verificado",
      unverified: "não verificado",
      sourceOpen: "Ver o código no GitHub",
      supportTitle: "Suporte",
      supportNote: "Algo não funciona? Escreva para nós e respondemos.",
      supportEmail: "E-mail",
      footerTerms: "Termos",
      footerPrivacy: "Privacidade",
    },
  },
  fr: {
    tagline: "Reliez les pays par leurs frontières",
    daily: "Défi du jour",
    optimal: (n) => `Route optimale : ${n} pays`,
    legend: { origin: "Départ", destination: "Arrivée", good: "Bien", lateral: "Latéral", far: "Loin" },
    placeholder: "Tapez un pays…",
    used: (n) => `Pays utilisés : ${n}`,
    free: "1re partie gratuite",
    loadingMap: "Chargement de la carte…",
    winPerfect: "Route parfaite ! 🏆",
    winNormal: "Réussi ! 🎉",
    winText: (g, o, p) =>
      p ? `Relié avec ${g} pays — la route optimale.` : `Relié avec ${g} pays (l'optimale était ${o}).`,
    starsLabel: (n) => (n === 1 ? "1 étoile sur 3" : `${n} étoiles sur 3`),
    share: "Partager le résultat",
    copied: "Copié !",
    comeback: "Revenez demain pour le prochain défi 🗓️",
    retry: "Réessayer pour battre votre score",
    paying: "Paiement en cours…",
    payFailed: "Le paiement n'a pas abouti. Réessayez.",
    payCancelled: "Paiement annulé.",
    payNoFunds: (a) => `Solde insuffisant : cet achat coûte ${a}. Ajoutez de l'argent à votre portefeuille pour continuer.`,
    payNoGas: "Votre portefeuille n'a plus de solde pour les frais de réseau. Le solde de bienvenue est épuisé ; ajoutez de l'argent pour payer des indices ou des essais.",
    usdtOnly: "Frontle n'accepte que l'USDT. Si votre solde est dans une autre stablecoin (USDC ou USDm), échangez-la contre de l'USDT dans MiniPay d'abord.",
    payTimerPaused: "Le chrono est en pause pendant la confirmation du paiement. Il reprend juste après.",
    txKeepOpen: "Cela peut prendre jusqu'à une minute. Ne fermez pas l'application.",
    liga: {
      title: "Ligue hebdo",
      dry: "Saison d'essai : gagnez de l'XP dans n'importe quel mode. Les prix arrivent bientôt.",
      empty: "Personne n'a gagné d'XP cette semaine. Jouez un mode et ouvrez le classement !",
      loading: "Chargement de la ligue de la semaine…",
      you: "Vous",
      youNamed: (n) => `${n} (Vous)`,
      lastWeek: "Gagnants de la semaine dernière",
      lastWeekNote: "Les 3 premiers ont gagné un prix",
      lastWeekPending: "Attribution des prix du top 3…",
      top3Only: "Seul le top 3 gagne un prix",
      prizeCut: "Fin de la zone de prix",
      closes: (time) => `Se termine dans ${time}`,
      needWallet: "Connectez votre portefeuille pour jouer la ligue et recevoir le prix.",
      prize: (a) => `🏆 Prix de la semaine : ${a}`,
      split: "Réparti entre les 3 premiers : 50 % · 30 % · 10 %.",
      colRank: "Rang",
      colPoints: "Points",
    },
    videoCode: {
      title: "Code vidéo",
      sub: (n) => `Trouve le code dans nos vidéos YouTube et gagne ${n} 🪙 gratuites. Un code par jour.`,
      placeholder: "Ex. ANDES26",
      claim: "Valider",
      watch: "Voir les vidéos",
      ok: (n) => `C'est fait ! +${n} 🪙`,
      bad_code: "Ce code n'existe pas ou a expiré.",
      used_code: "Tu as déjà utilisé ce code.",
      already_today: "Tu as déjà utilisé un code aujourd'hui. Reviens demain.",
      too_many: "Trop d'essais aujourd'hui. Réessaie demain.",
      blocked: "Ce compte ne peut pas utiliser de codes pour l'instant.",
      identity: "Impossible de vérifier cet appareil. Réessaie plus tard.",
      no_player: "Joue une partie pour pouvoir utiliser des codes.",
      network: "Pas de connexion. Réessaie.",
    },
    coins: {
      shop: "Boutique de pièces",
      shopSub: "Indices et nouveaux essais pour la ligue",
      buy: "Acheter",
      blurb: "Les pièces paient les indices et les nouveaux essais des modes de la ligue, instantanément et sans attente. Chaque achat fait grossir le prix hebdomadaire.",
      balance: (n) => `Vous avez ${n} 🪙`,
      bought: (n) => `C'est fait ! ${n} 🪙 créditées.`,
      pending: "Paiement envoyé. Vos pièces arrivent dès que le réseau confirme.",
      failed: "L'achat n'a pas abouti. Réessayez.",
      noFunds: "Solde insuffisant pour ce pack. Ajoutez de l'argent et revenez.",
      cost: (n) => `${n} 🪙`,
      units: "Ou achetez à l'unité",
      minNote: (a) => `Les achats de moins de ${a} USDT ne sont pas disponibles pour l'instant.`,
      needWallet: "Il vous faut un portefeuille pour acheter des pièces. Connectez-vous avec votre e-mail et nous en créons un.",
      steps: {
        checking: "Vérification de votre solde…",
        signing: "Envoi du paiement…",
        confirming: "Confirmation sur le réseau…",
        crediting: "Ajout de vos pièces…",
      },
      stepNote: "Cela peut prendre jusqu'à une minute. Ne fermez pas l'application.",
      otherDevice: "Vos pièces sont en sécurité, mais votre compte est actif sur un autre appareil. Activez-le ici avec une confirmation pour les utiliser.",
      spendFailed: "Impossible d'utiliser vos pièces. Vérifiez votre connexion et réessayez.",
    },
    xpWin: {
      title: "XP gagné",
      loading: "Calcul de votre place…",
      gained: (n) => `+${n} XP`,
      capped: "Vous avez gagné tout l'XP que ce mode donne aujourd'hui. Continuez à jouer pour vous entraîner : revenez demain pour plus d'XP.",
      rank: (pos, players) => `Vous êtes #${pos} sur ${players} dans la ligue`,
      total: (xp) => `${xp} XP cette semaine`,
      needWallet: "Connectez votre portefeuille pour gagner de l'XP et jouer la ligue hebdo.",
      close: "Continuer",
      weeklyLabel: "Ligue hebdo",
      dailyLabel: "Classement du jour",
      dailyLeading: "Vous êtes 1er ! Si personne ne vous dépasse avant 00:00 UTC, le prix du jour est à vous.",
      dailyProvisional: "Place provisoire jusqu'à 00:00 UTC. Seul le #1 de chaque niveau gagne le prix du jour.",
      position: (pos, players) => `#${pos} sur ${players}`,
      alreadyEarned: "Vous avez déjà gagné l'XP de ce défi aujourd'hui.",
    },
    replay: {
      freeLeft: (n) => `Il en reste ${n} avec XP aujourd'hui`,
      paid: (coins) => `Rejouer · ${coins} 🪙`,
      paidNote: "Plus d'XP à partir d'ici : entraînement seulement.",
      paidXp: (coins, xp) => `Rejouer · ${coins} 🪙 · +${xp} XP`,
      paidXpLeft: (n) => (n === 1 ? "Il reste 1 partie payante avec XP aujourd'hui" : `Il reste ${n} parties payantes avec XP aujourd'hui`),
    },
    identity: {
      recover: "Activer cet appareil",
      recovering: "Confirmation…",
      done: "C'est fait : cet appareil est actif.",
      hint: "C'est une confirmation de 0 USDT : vous ne payez que les frais de réseau.",
      cancelled: "Annulé. Vous pouvez réessayer quand vous voulez.",
      wrongWallet: "Ouvrez Frontle avec le même portefeuille que votre compte.",
      noFunds: "Il vous faut un petit solde pour les frais de réseau.",
      failed: "Impossible d'activer. Réessayez.",
    },
    streakCard: {
      days: "jours d'affilée",
      freezeHint: "Un gel couvre un jour où vous ne pouvez pas jouer et garde votre série en vie. Vous pouvez en garder 2.",
      buyFreeze: "Acheter un gel",
      freezeBought: "Gel prêt ! Il ne s'active que si vous manquez un jour.",
      freezeMax: "Vous avez déjà 2 gels en réserve.",
      repair: (days) => `Récupérer la série de ${days}`,
      repaired: "Série récupérée !",
      notRepairable: "Cette série ne peut plus être récupérée.",
      needCoins: "Vos pièces ne suffisent pas. Trouvez-en plus dans la boutique.",
      otherDevice: "Votre compte est actif sur un autre appareil. Activez-le ici avec une confirmation.",
    },
    footer: "Frontle · Jeu de géographie quotidien · Fait en Colombie",
    footerDisclaimer: "Frontle est exploité de manière indépendante et n'est pas affilié à Opera ni à MiniPay.",
    hintsTitle: "Indices",
    hintInitial: "Initiale du pays suivant",
    hintSilhouetteNext: "Silhouette du pays suivant",
    hintSilhouetteAll: "Silhouette de tous les pays",
    hintNextInitial: (l) => `Le pays suivant commence par « ${l} »`,
    nextChallenge: (t) => `Prochain défi dans ${t}`,
    prize: (a) => `🏆 Prix du jour : ${a}`,
    levelPrize: (a) => `🏅 Prix de ce niveau : ${a}`,
    noWallet: "Ouvrez Frontle dans MiniPay pour les indices et les essais.",
    connectToRank: "🔗 Connectez votre portefeuille pour rejoindre le classement",
    connectWallet: "🔗 Connecter portefeuille",
    connectBenefit: "Pour le classement et les indices",
    connectToPlay: "Connecte-toi pour jouer",
    openInMiniPay: "Connecte ton portefeuille ou e-mail pour jouer, ou ouvre Frontle depuis MiniPay.",
    emailLogin: "✉️ Se connecter par e-mail",
    welcomeBonus: (a) => `Salut ! Je suis Bordy 👋 Voici ${a} de bienvenue pour des indices ou des essais. On joue ! 🎁`,
    bonusDismiss: "Merci !",
    levels: { easy: "Facile", medium: "Moyen", hard: "Difficile" },
    serverGame: { startError: "Impossible de lancer la partie. Vérifie ta connexion et réessaie.", finishError: "Impossible d'enregistrer ton score au classement. Vérifie ta connexion.", payPending: "Ton paiement est passé et se confirme encore. Touche Jouer à nouveau dans quelques secondes : il ne te sera pas débité une deuxième fois." },
    phone: {
      title: "Vérifie ton numéro dans MiniPay",
      body: "Pour jouer au défi du jour et participer à la ligue hebdo, ton numéro de téléphone doit être vérifié dans MiniPay. Ainsi chaque joueur est une vraie personne et la compétition est juste.",
      how: "Ouvre ton profil dans MiniPay, vérifie ton numéro de téléphone et reviens ici.",
      recheck: "C'est fait",
      checking: "Vérification…",
      still: "Nous ne voyons pas encore ton numéro vérifié. Cela peut prendre quelques minutes.",
      close: "Pas maintenant",
    },
    nameLock: { rule: "Tu ne peux changer ton nom qu'une fois tous les 7 jours.", locked: (d) => `Tu pourras changer ton nom à nouveau le ${d}.` },
    levelGate: {
      title: (lv) => `Jouer ${lv}`,
      body: (used, lv, price) => `Tu as déjà utilisé ta tentative gratuite du jour en ${used}. Jouer ${lv} coûte ${price}, qui vont au prix du jour.`,
      pay: (price) => `Payer ${price} et jouer`,
      cancel: "Pas maintenant",
      capTitle: "Tu gagnes déjà 2 niveaux",
      capBody: "Chaque joueur peut gagner au maximum 2 des 3 niveaux par jour, tu ne peux donc pas participer à celui-ci. Réessaie demain !",
      capOk: "Compris",
    },
    chooseLevel: "Choisir le niveau",
    tabs: { jugar: "Accueil", modos: "Modes", ranking: "Classement", perfil: "Profil" },
    hub: { featured: "À la une", rushRules: "10 drapeaux · 10 secondes chacun", rushNext: "Prochaine fenêtre", closings: "Clôture des classements", dailyRanking: "Classement du jour", weeklyLeague: "Ligue hebdo", modesTitle: "Modes de jeu", modesSub: "Régions, drapeaux, contours et entraînement", learnTitle: "Apprends à jouer" },
    challenge: { skipIntro: "Touche pour commencer", hintLetter: "Une lettre", hintLetterMore: "Une autre lettre", hintNext: "Silhouette suivante", hintAll: "Toutes les silhouettes", letterTitle: "Pays suivant" },
    profileGuest: "Invité",
    profileConnected: "Connecté",
    profileConnectHint: "Connectez-vous pour le classement",
    namePlaceholder: "Votre nom…",
    statDays: "jours joués",
    statBestToday: "meilleur du jour",
    statPrizes: "prix",
    walletBalanceTitle: "Solde de votre portefeuille",
    deposit: "Ajouter de l'argent",
    addressCopied: "Adresse copiée !",
    language: "Langue",
    myCountry: "Mon pays",
    navidad: { greeting: "Joyeuses fêtes ! 🎄 Frontle se met à l'heure de Noël jusqu'au 10 janvier. On joue le défi du jour ?", splash: "Joyeuses fêtes ! 🎄", toggle: "Mode Noël", hint: "Neige et bonnet de Bordy jusqu'au 10 janvier." },
    gracias: { title: "Merci de faire partie de Frontle ! 💚", body: "Nous sommes déjà plus de 10 000 joueurs à parcourir la carte avec toi. Merci de jouer chaque jour.", prizes: "🏆 Et nous continuons de remettre des prix chaque semaine.", follow: "Suis-nous pour les défis, les prix et les codes :", x: "Suis-nous sur X", youtube: "Regarde-nous sur YouTube", close: "On joue !" },
    tienda: {
      title: "Boutique",
      tabs: { coins: "Pièces", streak: "Série", photos: "Photos" },
      photosSub: "Ta photo de profil apparaît dans les classements.",
      groups: { free: "Gratuites", coins: "Avec des pièces", paid: "Premium", earned: "À gagner" },
      names: { clasico: "Classique", lavanda: "Lavande", menta: "Menthe", coral: "Corail", cielo: "Ciel", limon: "Citron", explorador: "Explorateur", aviador: "Aviateur", montanista: "Alpiniste", marinero: "Marin", vueltiao: "Vueltiao", astronauta: "Astronaute", oro: "Or", galaxia: "Galaxie", neon: "Néon", diamante: "Diamant", viajero: "Voyageur", fuego: "Feu", campeon: "Champion" },
      earn: { pass: "Termine le pass de bienvenue", streak30: "Atteins une série de 30 jours", champion: "Gagne une ligue hebdomadaire" },
      use: "Utiliser",
      inUse: "Utilisée",
      locked: "Verrouillée",
      free: "Gratuite",
      bought: "Elle est à toi ! Elle apparaît déjà dans les classements.",
      chosen: "Photo mise à jour.",
      noCoins: "Pas assez de pièces. Obtiens-en dans l'onglet Pièces.",
      identity: "Cet appareil n'est pas vérifié comme propriétaire de ton compte.",
      owned: "Cette photo est déjà à toi.",
      pending: "Paiement reçu : ta photo arrive dans quelques secondes.",
      paidNote: "Paiement unique en USDT. Il ne va pas à la cagnotte : il soutient Frontle.",
      tapToChange: "Changer de photo",
      open: "Voir la boutique",
      reset: "Retirer la photo",
    },
    pase: {
      title: "🎟️ Pass de bienvenue",
      sub: (t) => `Un tampon pour chaque jour où tu joues le défi · ${t} 🪙 au total`,
      hello: "SALUT !",
      dayShort: (n) => `JOUR ${n}`,
      gift: "Cadeau",
      firstHint: (n) => `Joue ton premier défi et obtiens ton premier tampon : +${n} 🪙`,
      playToday: (n, d) => `Joue le défi du jour pour ton tampon : +${n} 🪙 · il reste ${d} ${d === 1 ? "jour" : "jours"}`,
      comeBack: (n, d) => d > 0 ? `Tampon du jour obtenu ! Reviens demain pour +${n} 🪙 · il reste ${d} ${d === 1 ? "jour" : "jours"}` : "Tampon du jour obtenu ! C'était le dernier jour du pass.",
      done: "🏆 Pass complet ! Tu fais partie de Frontle. Merci de jouer.",
    },
    retorno: {
      tomorrowTitle: (n) => `🎁 Reviens demain et gagne ${n} 🪙`,
      tomorrowSub: "Joue le défi de demain et les pièces sont à toi. À demain !",
      grantedTitle: (n) => `🎉 +${n} 🪙 pour ton retour !`,
      grantedSub: "Merci d'être revenu. Utilise-les pour des indices ou des essais.",
      heroNew: "🎁 Ton premier défi · 1 minute",
      heroNewHook: (n) => `Joue-le aujourd'hui, reviens demain : +${n} 🪙 offertes`,
      heroReturn: (n) => `🎁 Aujourd'hui tu gagnes +${n} 🪙 pour ton retour. Joue le défi !`,
      playFirst: "▶ Jouer mon premier défi",
      nudgeTitle: "Tu n'as pas encore joué le défi du jour",
      nudgeSub: "C'est le seul mode avec un prix chaque jour 🏆",
      nudgeCta: "Jouer",
    },
    countryAuto: "Automatique",
    audio: "Audio",
    music: "Musique",
    effects: "Effets",
    legalTerms: "Conditions",
    legalPrivacy: "Confidentialité",
    legalSupport: "Support",
    learnBubbles: [
      "Salut ! Je suis Bordy 👋 Chaque jour, tu relies le pays de départ au pays d'arrivée en nommant des pays qui partagent une frontière.",
      "Le feu tricolore te guide : vert tu es sur la meilleure route, jaune tu t'es un peu écarté, rouge tu t'éloignes.",
      "Moins de pays et moins de temps = meilleur classement. Le meilleur du jour remporte le pot 🏆. Le premier essai est gratuit.",
    ],
    practiceSoon: "Mode entraînement (bientôt)",
    practiceMode: "Mode entraînement",
    practiceFree: "Entraînement libre · sans prix",
    practiceHint: "Indice (gratuit)",
    practiceNextRound: "Autre manche",
    practiceExit: "Quitter l'entraînement",
    duels: {
      title: "Duels",
      cardSub: (n) => (n > 0 ? `${n} en attente` : "1 contre 1"),
      inboxTitle: (name, n) => (n > 1 ? `${n} duels vous attendent` : `${name ?? "Quelqu'un"} vous a défié en duel`),
      inboxSub: "Vous avez 24 h pour répondre",
      inboxCta: "Jouer",
      inboxTab: (n) => `${n} ${n === 1 ? "duel en attente" : "duels en attente"}`,
      intro: "Défiez un autre joueur sur le même défi. Le moins de pays gagne ; en cas d'égalité, le plus rapide.",
      tabPending: "En attente",
      tabNew: "Défier",
      tabHistory: "Historique",
      noWallet: "Il vous faut votre compte pour jouer en duel : ouvrez Frontle dans MiniPay ou connectez-vous avec votre e-mail.",
      identity: "Impossible de confirmer votre compte sur cet appareil.",
      loadError: "Chargement impossible. Vérifiez votre connexion.",
      retry: "Réessayer",
      emptyPending: "Aucun duel en attente. Défiez quelqu'un !",
      emptyHistory: "Vous n'avez encore terminé aucun duel.",
      from: (name) => `${name} vous a défié`,
      aPlayer: "Un joueur",
      expiresIn: (t) => `Expire dans ${t}`,
      waitingFor: (name) => (name ? `En attente de ${name}` : "En attente d'un rival"),
      play: "Jouer",
      resume: "Continuer",
      haveCode: "Vous avez un code ?",
      codePlaceholder: "Code de 6 lettres",
      join: "Entrer",
      codeErrors: {
        bad_code: "Ce code n'existe pas.",
        expired: "Ce duel a expiré.",
        taken: "Un autre joueur a déjà accepté ce duel.",
        own_duel: "C'est votre duel : partagez-le avec un ami.",
      },
      pickRival: "Choisissez votre rival",
      searchPlaceholder: "Chercher par pseudo",
      recentPlayers: "Joueurs récents",
      noPlayers: "Personne avec ce pseudo.",
      anyone: "N'importe qui avec le code",
      anyoneSub: "Partagez-le sur WhatsApp ou ailleurs",
      level: "Niveau",
      start: "Lancer le duel",
      hintPenalty: (s) => `Chaque indice ajoute ${s} s à votre temps.`,
      penalty: (n, s) => `${n} ${n === 1 ? "indice" : "indices"} : +${n * s} s`,
      mark: (n, t) => `${n} pays · ${t}`,
      target: (name, m) => `Score de ${name} : ${m}`,
      sentTitle: "Duel envoyé !",
      sentTo: (name) => `${name} le verra dans ses Duels. Il reste 24 h.`,
      sentOpen: "Partagez-le pour que quelqu'un l'accepte. Il expire dans 24 h.",
      codeLabel: "Code du duel",
      share: "Partager le duel",
      copy: "Copier",
      copied: "Copié",
      shareFailed: "Partage impossible. Copiez le code ou le lien.",
      shareMessage: ({ mark, level, code, link, auto }) =>
        `⚔️ *Je te défie en duel sur Frontle !*

🗺️ Niveau : ${level}
🏁 Mon score : ${mark}
Tu peux me battre ? 😏

🔑 Code : *${code}*

` +
        (auto ? `👉 Accepte ici : ${link}` : `👉 Ouvre Frontle : ${link}
Dans Modes → Duels, saisis le code.`),
      copyInvite: "Copier l'invitation",
      inviteCopied: "Invitation copiée ! Colle-la dans WhatsApp ou où tu veux.",
      previewLabel: "Ton message ressemblera à ceci",
      resultWin: "Victoire",
      resultLose: "Défaite",
      resultTie: "Égalité",
      waiting: "En attente…",
      noPlay: "N'a pas joué",
      winnerTag: "Gagne",
      countriesWord: () => "pays",
      hintsShort: (n) => `${n} ${n === 1 ? "indice" : "indices"}`,
      summaryTitle: "Résumé du duel",
      playedOn: (d) => `Joué le ${d}`,
      close: "Fermer",
      win: "Vous avez gagné le duel !",
      lose: "Votre rival a gagné cette fois",
      tie: "Égalité !",
      expired: "Expiré",
      you: "Vous",
      rival: "Rival",
      rematch: "Revanche",
      back: "Retour aux Duels",
      record: (w, l, name) => `Vous ${w} – ${l} ${name}`,
      askName: "Ajoutez votre nom pour que vos rivaux sachent qui les a battus.",
      setName: "Ajouter un nom",
      practiceCta: "Défier un ami",
      genericError: "Une erreur est survenue. Réessayez.",
      tooMany: "Vous avez fait vos 3 duels du jour. Revenez demain.",
      leftToday: (left, max) => `Il vous reste ${left} duel${left > 1 ? "s" : ""} sur ${max} aujourd'hui`,
      noneLeft: "Vous avez fait vos duels du jour. D'autres demain.",
      xpRule: (w, l, t) => `Victoire : +${w} XP · Défaite : +${l} XP · Égalité : +${t} XP (jusqu'à 3 duels avec XP par jour)`,
      xpGained: (xp) => `+${xp} XP`,
      noXp: "Ce duel n'a pas rapporté d'XP : vous aviez atteint la limite du jour ou déjà gagné de l'XP contre ce rival aujourd'hui.",
    },
    region: {
      challengeOfDay: "Défi du jour",
      timerStarts: "Le chrono démarre en appuyant sur Jouer",
      chooseOtherMode: "Choisir un autre mode",
      modeFooter: (t) => `Mode ${t} · gratuit · reviens demain pour un nouveau défi`,
      placeholder: (n, g) => `Entrez ${g === "f" ? "une" : "un"} ${n}…`,
      optimalRoute: (n, noun) => `Route optimale : ${n} ${noun}`,
      winText: (g, o, p, noun) => p ? `Vous avez relié avec ${g} ${noun} — la route optimale.` : `Vous avez relié avec ${g} ${noun} (l'optimale était ${o}).`,
      used: (n) => `Utilisés : ${n}`,
      bestToday: (n, noun) => `Votre meilleur aujourd'hui : ${n} ${noun}`,
      hintInitial: (noun, g) => `Initiale ${g === "f" ? "de la prochaine" : "du prochain"} ${noun}`,
      hintSilNext: (noun, g) => `Silhouette ${g === "f" ? "de la prochaine" : "du prochain"} ${noun}`,
      hintSilAll: (nm, g) => `Silhouette de ${g === "f" ? "toutes les" : "tous les"} ${nm}`,
      hintNextInitial: (l, noun, g) => `${g === "f" ? "La prochaine" : "Le prochain"} ${noun} commence par « ${l} »`,
    },
    modes: {
      dailyTitle: "Défi quotidien", dailySub: "3 niveaux · vrai prix de la cagnotte 🏆",
      regionsTitle: "Régions", regionsSub: "reliez départements et états · gratuit", new: "nouveau",
      play: (t) => `Jouer ${t}`, moreCountries: "plus de pays bientôt…",
      moreModesTitle: "Plus de modes", moreModesSub: "entraînement, duels et plus…",
    },
    a11y: {
      country: "Pays", sound: "son",
      music: (m) => m ? "Activer la musique" : "Couper la musique",
      effects: (m) => m ? "Activer les effets" : "Couper les effets",
      zoomIn: "Zoom avant", zoomOut: "Zoom arrière", recenter: "Recadrer", settings: "Réglages",
    },
    name: { title: "Choisis ton nom !", sub: "C'est ainsi que tu apparais dans le classement (au lieu de ton portefeuille).", save: "Enregistrer", skip: "Utiliser mon portefeuille" },
    walletSheet: { title: "💰 Ton portefeuille", connectedAs: "Connecté en tant que", signIn: "👤 Se connecter", signOut: "Se déconnecter", signOutHint: "Tu pourras te reconnecter avec une autre adresse e-mail.", needDaily: "Pour jouer au défi du jour, il te faut un compte : ta partie compte alors pour le classement et le prix du jour.", practiceInstead: "S'entraîner en attendant", needDailyShort: "Il te faut un compte pour jouer au défi" },
    settingsSheet: { title: "⚙️ Réglages", language: "Langue", theme: "Thème", themes: { default: "Classique", premium: "Premium" } },
    bordyMenu: {
      open: "Ouvrir le menu de Bordy", title: "Comment puis-je t'aider ?", sub: "Je suis Bordy, ton guide",
      tutorial: "Comment jouer", tutorialHint: "Revois les règles avec moi",
      replayTutorial: "Voir comment jouer", learnTitle: "Apprends un mode",
      shop: "Boutique", shopHint: "Achète des pièces pour les indices et les reprises",
      profile: "Mon profil", profileHint: "Nom, succès et prix",
      settings: "Réglages", settingsHint: "Langue, musique et effets",
      support: "Assistance", supportHint: "Écris-nous si quelque chose ne va pas",
    },
    continents: { AF: "Afrique", EU: "Europe", AS: "Asie", NA: "Amérique du Nord", SA: "Amérique du Sud", OC: "Océanie" },
    quiz: {
      flagTitle: "Devine le drapeau", flagSub: "de quel pays est-il ? · gratuit",
      outlineTitle: "Devine le pays", outlineSub: "reconnais le pays à sa forme · gratuit",
      whichCountry: "Quel pays est-ce ?",
      hintBtn: "Indice",
      continentIn: (n) => `C'est en ${n}`,
      borders: (n) => `Frontalier de ${n} pays`,
      island: "Sans frontières terrestres",
      initial: (l) => `Commence par « ${l} »`,
      crossFlag: "Son drapeau :", crossOutline: "Son contour :",
      tries: (n) => `Essais : ${n}`,
      wrong: "Ce n'est pas ça, continue !",
      correct: (n) => `Correct ! C'était ${n} 🎉`,
      levelNextRound: "S'applique au tour suivant",
    },
    rush: {
      title: "Flag Rush", sub: "10 drapeaux · une partie toutes les 8 heures",
      rules: "10 drapeaux, 10 secondes chacun. Vous jouez une fois par créneau et vos 2 meilleures parties du jour comptent.",
      windows: "Créneaux du jour",
      windowState: { jugada: "jouée", abierta: "ouverte", pendiente: "plus tard", pasada: "passé" },
      xpToday: (x, max) => `XP du jour : ${x} sur ${max}`,
      play: "Jouer", resume: "Reprendre la partie",
      playedTitle: "Vous avez déjà joué ce créneau",
      nextIn: (w) => `Prochain créneau dans ${w}`,
      lessThanMinute: "moins d'1 min",
      progress: (n, total) => `Drapeau ${n} sur ${total}`,
      secondsLeft: (sec) => `${sec} s`,
      timeUp: "Temps écoulé !",
      right: "Bien joué !",
      wasIt: (n) => `C'était ${n}`,
      score: (c, total) => `${c} sur ${total}`,
      gained: (x) => `+${x} XP pour la ligue`,
      noXp: "Avec 5 bonnes réponses, vous gagnez déjà de l'XP.",
      capped: "Vous avez déjà le maximum d'XP du jour dans Flag Rush.",
      sanctioned: "Ce compte est en cours de vérification : la partie compte, mais ne rapporte pas d'XP.",
      practice: "S'entraîner sans XP", practiceTag: "Entraînement · sans XP", practiceAgain: "Encore un entraînement",
      practiceNote: "Les entraînements ne rapportent pas d'XP et n'utilisent pas votre créneau.",
      back: "Retour aux modes",
      loading: "Préparation des drapeaux…",
      errNoPlayer: "Connectez votre portefeuille pour jouer à Flag Rush et gagner de l'XP. En attendant, vous pouvez vous entraîner.",
      errIdentity: "Votre compte est actif sur un autre appareil. Activez-le ici avec une confirmation.",
      errImage: "Le drapeau n'a pas chargé.",
      errNetwork: "Impossible de joindre le serveur.",
      retry: "Réessayer",
      mockBadge: "Simulateur",
      leaveWarning: "Si vous quittez l'écran ou verrouillez votre téléphone pendant qu'un drapeau est affiché, ce drapeau compte comme une erreur.",
      leftFail: "Vous êtes parti pendant qu'un drapeau était affiché : il compte comme une erreur.",
    },
    comingSoon: "bientôt",
    home: { titlePre: "Relie le", titleWord: "monde", streak: "série", level: (n) => `⚡ Niveau ${n}`, milestone: (n) => `Série de ${n} jours ! Continue 🔥`, pendingToday: "Défi du jour en attente" },
    homeIntro: {
      whatIs: "Je suis Bordy. Frontle est un jeu de géographie quotidien : relie deux pays en traversant leurs voisins.",
      howTitle: "Comment on joue ?",
      steps: [
        "On te donne un pays de départ et un pays d'arrivée.",
        "Écris des pays qui partagent une frontière, un par un, jusqu'à les relier.",
        "Moins de pays et moins de temps = meilleure place.",
      ],
      seeAll: "Voir tout le classement",
    },
    dailyHero: {
      bordyStreak: (n) => `Tu es sur une série de 🔥 ${n} jours. Ne la casse pas aujourd'hui !`,
      bordyNoStreak: "On fait le défi du jour ? Lance une série 🔥",
      bordyQuips: [
        "Besoin d'aide ? Touche ici et je te guide 🤖",
        "Tu cherches quelque chose en particulier ? Touche ici",
        "Tu peux jouer sans rien connecter, vas-y !",
        "Chaque mode te donne de l'XP. Va explorer !",
      ],
      live: "En cours",
      closesIn: (time) => `Ferme dans ${time}`,
      potLabel: "Prix du jour",
      weekPotLabel: "Prix hebdo",
      countryCount: (n) => `${n} pays`,
      freeTitle: "Gagne de l'expérience",
      freeSub: "autres modes de jeu",
      xpBadge: (n) => `+${n} XP`,
    },
    points: { earned: (n) => `+${n} points Frontle`, total: (n) => `${n} points` },
    achievements: {
      title: "Succès",
      unlockedLabel: "débloqué",
      lockedLabel: "verrouillé",
      items: {
        firstWin: { title: "Première connexion", desc: "Résous ton premier défi" },
        optimalRoute: { title: "Route optimale", desc: "Résous avec la route minimale" },
        twoContinents: { title: "Pont continental", desc: "Une route qui touche 2 continents" },
        streak3: { title: "Série de 3", desc: "Joue 3 jours" },
        streak7: { title: "Série de 7", desc: "Joue 7 jours" },
        hardSolved: { title: "Niveau expert", desc: "Résous le niveau difficile" },
      },
    },
    subdivisionNoun: {
      department: { one: "département", many: "départements", gender: "m" },
      state: { one: "état", many: "états", gender: "m" },
      province: { one: "province", many: "provinces", gender: "f" },
      region: { one: "région", many: "régions", gender: "f" },
    },
    tutorialSteps: [
      "Salut ! Je suis Bordy 👋 Ta mission : relier le DÉPART à l'ARRIVÉE en écrivant des pays voisins. Exemple du jour : Portugal → Allemagne.",
      "Vert = parfait ! L'Espagne partage une frontière avec le Portugal et se trouve sur la route optimale vers l'Allemagne.",
      "Jaune = détour. La Suisse t'écarte un peu du chemin… pas grave, mais tu dépenses des pays en plus.",
      "Rouge = tu t'éloignes ! Le Maroc va dans la direction opposée à l'Allemagne. Attention au feu tricolore.",
      "La France complète la route ✅ MOINS tu utilises de pays, meilleur est ton classement. Le meilleur du jour remporte le pot ! Encore deux choses et on y va.",
    ],
    tutNext: "Suivant →",
    tutPlay: "C'est parti !",
    dontShowAgain: "Ne plus afficher",
    skipTutorial: "Passer le tutoriel",
    ready: "Prêt ?",
    go: "GO !",
    fullTutorial: "Voir le tutoriel complet",
    coachSteps: [
      "💡 Bloqué ? C'est ici que tu achètes un indice : l'INITIALE du pays suivant, sa SILHOUETTE sur la carte, ou toutes les silhouettes. Quelques centimes, et 80 % alimentent le pot du jour 🏆",
      "⏱️ Et voici le départage : à nombre de pays égal, le plus rapide gagne. Il démarre quand tu touches Compris ! — le défi reste caché, donc personne n'est avantagé 😄",
    ],
    modeCoach: {
      region: [
        "Ici tu relies des subdivisions d'un même pays : de celle du haut à celle du bas, voisine par voisine.",
        "Ces indices coûtent des pièces. Le défi est quotidien et gratuit : jouer ne te coûte rien.",
      ],
      practice: [
        "Entraînement libre : défis infinis, sans prix ni classement. Tous les contours sont visibles, pour apprendre.",
        "Change la difficulté quand tu veux — elle s'applique au tour suivant, pas à celui en cours.",
      ],
      quiz: [
        "Regarde l'image et écris de quel pays il s'agit. Pas de chaîne ici : un pays par tour.",
        "Chaque indice ouvert te coûte des étoiles, alors essaie d'abord sans.",
      ],
    },
    coachSkip: "Passer",
    coachDone: "Compris !",
    coachReplay: "Comment jouer",
    rankingTitle: "Classement du jour",
    review: { title: "Ton compte est en cours de vérification", body: "L'équipe Frontle vérifie l'activité de ton compte. Tu peux continuer à jouer et à interagir normalement pendant la vérification.", ok: "Compris" },
    rankTabs: { daily: "Quotidien", weekly: "Hebdo", dailyPrize: "Prix du jour", weeklyPrize: "Prix de la semaine", players: (n) => `${n} joueurs` },
    bestToday: (n) => `Votre meilleur score aujourd'hui : ${n} pays`,
    noScoreYet: "Pas encore de score aujourd'hui — résolvez le défi !",
    rankingNote: "À égalité de pays, le temps le plus court gagne. À la clôture (00:00 UTC) le #1 de chaque niveau gagne le prix et le réclame dans l'app.",
    dailyPrizeRule: "🥇 Seul le #1 de ce niveau gagne le prix du jour. Le classement ferme à 00:00 UTC.",
    podiumPrize: "🏆 Prix",
    prizesTitle: "🏆 Vos prix",
    prizeRow: (amount) => `Vous avez gagné ${amount}`,
    weeklyPrizeTag: (place) => `Ligue hebdo · ${place === 1 ? "1er" : `${place}e`}`,
    prizePopup: {
      title: "🏆 Vous avez des prix à réclamer !",
      sub: (total) => `${total} vous attendent. Réclamez-les et ils arrivent directement dans votre portefeuille.`,
      later: "Plus tard",
      done: "Terminé",
    },
    prizeClaim: "Réclamer",
    prizeClaiming: "Réclamation…",
    prizeClaimedMsg: "Prix réclamé ! 🎉",
    prizeClaimError: "Échec de la réclamation. Réessayez.",
    prizeClaimNoGas: "Votre portefeuille n'a plus de solde pour les frais de réseau de cette réclamation. Contactez le support et nous vous aiderons à récupérer votre prix.",
    winnersTitle: "Gagnants du cycle précédent",
    winnersEmpty: "Aucun cycle n'est encore clôturé.",
    noWinner: "Pas de gagnant",
    prizeClaimedLabel: "Réclamé",
    claimInProfile: "Réclamer dans Profil →",
    play: "▶ Jouer",
    timerHint: "Le chrono démarre quand vous appuyez sur Jouer",
    timeLabel: "Temps",
    colPlayer: "Joueur",
    anonPlayer: "Joueur",
    colRoute: "Itinéraire",
    colTime: "Temps",
    rankingEmpty: "Personne n'a encore résolu le défi du jour. Soyez le premier !",
    rankingLoading: "Chargement du classement du jour…",
    feedback: (r, c) =>
      r === "unknown" ? `Je ne reconnais pas "${c.input}".`
      : r === "revealed" ? `${c.country} est déjà sur la carte.`
      : r === "duplicate" ? `${c.country} est déjà dans votre route.`
      : r === "not_adjacent" ? `${c.country} ne touche aucun pays révélé.`
      : c.quality === "green" ? `${c.country} ✓`
      : c.quality === "yellow" ? `${c.country} — de côté`
      : `${c.country} — vous vous êtes éloigné`,
    stats: {
      back: "← Retour à Frontle",
      title: "Statistiques",
      subtitle: (chain) => `Données lues en direct du contrat sur ${chain}. Personne ne les modifie à la main.`,
      today: "Aujourd'hui",
      dayNo: (n) => `jour n°${n} · UTC`,
      prize: "Cagnotte",
      plays: "Parties",
      players: "Joueurs",
      community: "Communauté",
      since: (d) => `depuis le ${d}`,
      daysPlayed: "Jours joués",
      countries: "Pays",
      activeMonth: "Actifs du mois",
      retention: "Rétention",
      retentionHint: "de chaque cohorte ayant eu le temps de revenir",
      noCohort: "pas de cohorte",
      onchain: "Activité réseau",
      txTotal: "Transactions",
      onchainUsers: "Joueurs uniques",
      failedRate: "Échouées",
      byAction: "Par action",
      partialData: "Compte les transactions les plus récentes ; l'historique complet est plus grand.",
      topCountries: "Top pays",
      last30d: "30 derniers jours",
      economy: "Économie",
      allContracts: "les trois contrats",
      contractsAndTreasury: "contrats + trésorerie",
      prizesPaid: "Gains distribués",
      daysClosed: "Jours clôturés",
      playerFunds: "Fonds des joueurs",
      playerFundsHint: "cagnotte du jour + gains non réclamés",
      protocolFees: "Commission de la plateforme",
      protocolFeesHint: "celle accumulée dans les contrats, à part de la cagnotte",
      txDay: "24 h",
      txWeek: "7 jours",
      txMonth: "30 jours",
      volume: "Volume déplacé",
      volumeHint: "paiements des joueurs, gains et mouvements des contrats",
      feesUsd: "Frais de réseau",
      feesUsdHint: "payés par les joueurs, estimés en USD",
      weeklyTitle: "Ligue hebdo",
      weeklyThisWeek: "cette semaine",
      weeklyPot: "Prix de la semaine",
      weeklyPlayers: "En lice",
      weeklyPrizes: "Prix distribués",
      weeksClosed: "Semaines clôturées",
      weeklySplit: "Réparti 50 % · 30 % · 10 % entre les trois premiers à l'XP. L'XP se gagne en jouant : il ne s'achète pas.",
      coinsTitle: "Pièces",
      coinsSold: "Achetées",
      coinsSpent: "Dépensées",
      coinsHolders: "Avec un solde",
      coinsNote: "Les pièces paient les indices et les manches supplémentaires. C'est un solde de jeu, et leur achat alimente le prix hebdomadaire.",
      moneyTitle: "Où va votre argent",
      money1: "Le premier essai de chaque défi quotidien est gratuit. Les indices et les essais supplémentaires sont des achats optionnels en USDT.",
      money2: (pot, fee) =>
        `Sur chaque indice ou essai supplémentaire, ${pot} alimente la cagnotte du jour et ${fee} couvre l'entretien de la plateforme. À la clôture du jour (UTC) la cagnotte est partagée entre les meilleurs de chaque niveau, et les gagnants la réclament depuis l'app.`,
      money3:
        "Vous payez en une seule confirmation au portefeuille de trésorerie de Frontle. Six fois par jour (la dernière, 10 minutes avant la clôture) la trésorerie envoie au contrat intelligent la part de chaque paiement destinée à la cagnotte ; ce que vous payez après ce dernier envoi s'ajoute à la cagnotte du lendemain. Les 20 % d'entretien restent dans la trésorerie et n'entrent jamais dans la cagnotte. Chaque mouvement figure sur l'explorateur.",
      contractsTitle: "Les contrats",
      money4:
        "La ligue hebdo est une économie à part : 100 % de chaque achat de pièces passe par la trésorerie vers le prix de la semaine, dont la plateforme retient 10 % à la clôture. Concourir est gratuit — l'XP se gagne en jouant et ne s'achète jamais.",
      contractInUse: "En service · gain par niveau",
      contractLegacy: "Historique · gagnant unique",
      contractWeekly: "En service · cagnotte de la ligue hebdo",
      contractsNote:
        "Le v1 ne reçoit plus de paiements et ses gains ont tous été réclamés ; les chiffres ci-dessus additionnent les trois. Vous pouvez auditer chaque transaction sur l'explorateur.",
      verified: "vérifié",
      unverified: "non vérifié",
      sourceOpen: "Voir le code sur GitHub",
      supportTitle: "Assistance",
      supportNote: "Un problème ? Écrivez-nous, nous répondons.",
      supportEmail: "E-mail",
      footerTerms: "Conditions",
      footerPrivacy: "Confidentialité",
    },
  },
};

export function t(locale: Locale): Dict {
  return STRINGS[locale] ?? STRINGS.en;
}
