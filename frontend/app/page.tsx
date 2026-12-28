"use client";

import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { getCountry } from "./lib/countries";
import {
  dailyChallenge,
  dailyChallenges,
  dateSeed,
  tryGuess,
  nextHintCountry,
  msUntilNextDailyUTC,
  connectsThroughKnown,
  shortestPath,
  DIFFICULTIES,
  type PlayState,
  type Status,
  type Difficulty,
} from "./lib/game";
import {
  detectLocale,
  saveLocale,
  savedLocale,
  localeForCountry,
  countryName,
  regionName,
  resolveLocalized,
  suggestLocalized,
  t,
  LOCALES,
  LOCALE_LABELS,
  DEFAULT_LOCALE,
  type Locale,
} from "./lib/i18n";
import { hasMiniPayPhone } from "./lib/phone";
import { isServerDay, startServerGame, finishServerGame, RETURN_BONUS_COINS, type Pause, type ReturnBonus } from "./lib/serverGame";
import { DUEL_XP, listDuels, takeDuelCodeFromUrl } from "./lib/duels";
import Nieve from "./components/Nieve";
import SplashNavidad from "./components/SplashNavidad";
import GraciasPopup, { graciasSeen } from "./components/GraciasPopup";
import WelcomePassCard from "./components/WelcomePassCard";
import { getPassInfo, passDaysLeft, PASS_DAYS, type PassInfo } from "./lib/welcomePass";
import { setNavidad, inNavidadWindow } from "./lib/season";
import { useNavidad } from "./lib/useNavidad";
import { resolvePlayerCountry, saveCountry, savedCountry, PICKABLE_CODES } from "./lib/playerCountry";
import { getDailyBoard, EMPTY_BOARD, getMyLevelsOn, getNameStatus, type NameStatus, submitScore, getIpCountry, shortId, formatTime, getMyWinDays, getMyScore, getAlias, setAlias, getNamesFor, getMyDailyStanding, getScoreDays, type ScoreEntry, type DailyStanding, type DailyBoard } from "./lib/ranking";
import { isMiniPay, ADD_CASH_URL } from "./lib/minipay";
import { SUPPORT_MAILTO, SUPPORT_TELEGRAM_URL, SUPPORT_X_URL } from "./lib/support";
import { SITE_HOST } from "./lib/site";
import { signalMiniAppReady } from "./lib/farcaster";
import GlobeLoader, { withMinDelay } from "./components/GlobeLoader";
import TxOverlay from "./components/TxOverlay";
import { Podium, RankRow, RANK_GRID, PlayerAvatar, type LeaderEntry } from "./components/Leaderboard";
import Avatar from "./components/Avatar";
import { useShownAvatar } from "./lib/avatarChoices";
import type { ShopTab } from "./components/CoinShop";
import LevelSelect, { LEVEL_META } from "./components/LevelSelect";
import { clearModeCoachSeen } from "./lib/onboarding";
import NavIcon from "./components/NavIcons";
import PrecisionStars from "./components/PrecisionStars";
import { POINTS_PER_SOLVE } from "./lib/progress";
import type { Square } from "./lib/scoreCard";
import type { QuizMode } from "./lib/quiz";
import { REGIONS, REGION_IDS } from "./lib/regions";
import { RUSH_XP_PER_GAME } from "./lib/flagRush";
import { REGION_OUTLINES, REGION_OUTLINE_BOX } from "./lib/regionOutlines";
import { COUNTRY_OUTLINES } from "./lib/countryOutlines";
import { sfxGood, sfxLateral, sfxFar, sfxInvalid, sfxWin, sfxHint, isSfxMuted, toggleSfx } from "./lib/sfx";
import { startMusic, stopMusic, isMusicMuted, toggleMusic } from "./lib/music";
// viem (~248 KB) fuera del bundle inicial. Nada del camino de pagos hace falta
// para pintar el tablero, y era el bloque grande que quedaba: con él dentro, la
// hidratación tardaba 2840 ms y el LCP se iba detrás (PageSpeed móvil 55).
// `lib/coins` entra por la puerta de atrás — importa `payments` —, así que
// también se carga tarde o no serviría de nada.
//
// Los tipos van con `import type`: se borran al compilar y no arrastran el
// módulo. `import()` cachea, así que llamar al loader N veces pide el chunk una
// sola vez. Y como el efecto del pot llama a `getDailyPot` al montar, el módulo
// queda caliente mucho antes de que nadie compre una pista: se difiere fuera
// del arranque, no se deja para el último momento.
const loadPayments = () => import("./lib/payments");
const loadCoins = () => import("./lib/coins");
// `onCoinsChanged` sí es estático: vive en `coinsBus`, un módulo hoja sin
// imports, así que no arrastra nada. Solo el saldo y el reintento de crédito
// (que hablan con Supabase y con la cadena) van diferidos.
// (el import va arriba, con el resto)
// Liga v2 (Fase 1): XP por resolver + identidad de la liga (wallet o anónimo).
import { ensureSecret } from "./lib/secret";
import { bindXpIdentity, getWeeklyStanding, fmtWeekClose, msToWeekClose, XP, type WeeklyStanding } from "./lib/xp";
// Racha real (v2 Fase 3): la deriva el servidor; el cliente no puede inflarla.
import { syncStreak } from "./lib/streak";
import { winMood, greenGuessMood } from "./lib/streakMood";
// Pago real on-chain (viem → contrato FrontleGame en Celo). Devuelve true solo si se confirmó.
import type { ClaimablePrize, ClaimResult, LastCycle, PayResult, WeeklyPrize } from "./lib/payments";
import { onCoinsChanged, notifyCoinsChanged } from "./lib/coinsBus";
import { PRIVY_ENABLED, requestLogout } from "./lib/privy";
import { EmailLoginButton } from "./components/PrivyLogin";
import Sheet from "./components/Sheet";
import Bordy, { useBordyMood } from "./components/Bordy";
import Icon3D, { Ico } from "./components/icons/Icon3D";
import { useEstetica, limpiarEmojis } from "./lib/estetica";
import FeaturedZone from "./components/FeaturedZone";
import FlagRushHero from "./components/FlagRushHero";
import { STATUS_COLORS, savedTheme, applyTheme, type Theme } from "./lib/theme";

const PRICES = { hintInitial: 0.05, hintNext: 0.05, hintAll: 0.1, retry: 0.1, extraLevel: 0.1 };

// Tutorial visto. Un solo flag para el recorrido completo (modal + coachmarks):
// antes había dos y podían quedar en estados incoherentes — p. ej. ver el modal
// para siempre porque nunca marcaste su checkbox, pero no volver a ver nunca los
// coachmarks porque esos se marcaban solos.
const TUTORIAL_KEY = "frontle-tutorial-visto";

// El SDK de Privy (~1.27 MB) sale del bundle inicial. `ssr: false` porque solo
// existe en cliente. Ojo: se monta únicamente DESPUÉS de comprobar si estamos
// en MiniPay — montarlo antes descargaría el chunk igual, aunque luego se
// desmontara, que es justo lo que queremos evitar allí.
const PrivyGate = dynamic(() => import("./components/PrivyGate"), { ssr: false });

// Todo lo que vive detrás de una pestaña, un modo o un overlay sale del bundle
// inicial. Antes entraba entero en el primer render: quien abría el reto diario
// se descargaba también el quiz, las regiones, la práctica, la tienda y los
// logros sin haberlos tocado (PageSpeed: 983 KiB de JS sin usar, LCP 16,5 s).
// El tope de MiniPay son 2 MB por ruta, así que esto es cumplimiento, no solo
// velocidad. Cada uno de estos ya se renderiza bajo condición, así que su chunk
// se pide justo cuando el jugador entra — nunca antes.
//
// Ojo al añadir uno nuevo: si el JSX no está gateado por una condición, el
// `dynamic()` no ahorra nada (el chunk se pide igual en el primer render).
const WorldMap = dynamic(() => import("./components/WorldMap"), { ssr: false });
const RegionGame = dynamic(() => import("./components/RegionGame"), { ssr: false });
const CountryQuizGame = dynamic(() => import("./components/CountryQuizGame"), { ssr: false });
const FlagRushGame = dynamic(() => import("./components/FlagRushGame"), { ssr: false });
const FlagRushPips = dynamic(() => import("./components/FlagRushPips"), { ssr: false });
const PracticeGame = dynamic(() => import("./components/PracticeGame"), { ssr: false });
const DuelsGame = dynamic(() => import("./components/DuelsGame"), { ssr: false });
const RegionMapPreview = dynamic(() => import("./components/RegionMapPreview"), { ssr: false });
const Achievements = dynamic(() => import("./components/Achievements"), { ssr: false });
const StreakCard = dynamic(() => import("./components/StreakCard"), { ssr: false });
const WeeklyLeague = dynamic(() => import("./components/WeeklyLeague"), { ssr: false });
const ScoreCard = dynamic(() => import("./components/ScoreCard"), { ssr: false });
const Coachmarks = dynamic(() => import("./components/Coachmarks"), { ssr: false });
// BordyTutorial arrastra `lib/tutorialMap` (~72 KB de trazados) y solo se ve en
// la primera partida.
const BordyTutorial = dynamic(() => import("./components/BordyTutorial"), { ssr: false });
// Entrada al reto (globo + banderas): solo se descarga al empezar una partida.
const ChallengeIntro = dynamic(() => import("./components/ChallengeIntro"), { ssr: false });
const CoinShop = dynamic(() => import("./components/CoinShop"), { ssr: false });
const CoinShopCard = dynamic(() => import("./components/CoinShop").then((m) => m.CoinShopCard), { ssr: false });
const VideoCodeCard = dynamic(() => import("./components/VideoCodeCard"), { ssr: false });

// Reparto base del pot por nivel (los 3 con ganador), igual que _computeShares
// del contrato. Si algún nivel queda vacío, su parte sube al inmediato superior
// (hasta 100% para un único ganador), así que este % es el mínimo del nivel.
const BASE_SHARE: Record<Difficulty, number> = { easy: 15, medium: 35, hard: 50 };

// Inicio (reto diario + cierres) · Modos (todo lo gratis + aprender) · Ranking · Perfil.
type Tab = "jugar" | "modos" | "ranking" | "perfil";

// Arte animado de las fichas del Home: banderas en "Adivina la bandera",
// contornos con sus departamentos/estados en "Regiones". Las DOS recorren
// REGION_IDS con el mismo reloj (David: "que vaya timeada con la de
// banderas"), así que la bandera de Colombia se ve exactamente cuando la
// otra ficha dibuja los departamentos de Colombia — se leen como un par.
// Una sola fuente de verdad: si mañana entra una séptima región, las dos
// fichas la recogen solas y siguen en fase.
//
// La duración vive en globals.css (.art-cycle); aquí solo se reparte el
// desfase entre capas. Derivado del número de capas, no hardcodeado a -2s,
// justo para que añadir una región no descuadre el ciclo.
const ART_CYCLE_S = 12;
const artDelay = (i: number, n: number) => `${(-i * ART_CYCLE_S) / n}s`;

// Bandera como imagen (Windows no renderiza emojis de bandera en escritorio)
function Flag({ code, size = 32 }: { code: string; size?: number }) {
  if (!code) return <span style={{ fontSize: size * 0.8 }}>🏳️</span>;
  return (
    <img
      src={`https://flagcdn.com/${code.toLowerCase()}.svg`}
      alt=""
      style={{ width: size, height: "auto", borderRadius: 3, display: "inline-block" }}
      loading="lazy"
    />
  );
}

export default function Frontle() {
  // Arranca en el default global (inglés) para que el primer render (SSR +
  // hidratación) sea consistente; el idioma real se resuelve en un efecto.
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  // Estado de audio (música de fondo + efectos), reflejo de localStorage.
  const [musicMuted, setMusicMuted] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  // Nivel activo (fácil/medio/difícil). Cada nivel es un reto y ranking aparte.
  const [level, setLevel] = useState<Difficulty>("easy");
  const [state, setState] = useState<PlayState>(() => ({
    challenge: dailyChallenge(dateSeed(), "easy"),
    chain: [],
    solved: false,
  }));
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showNextSil, setShowNextSil] = useState(false);
  const [showAllSil, setShowAllSil] = useState(false);
  // Pista de letra: cuántas letras lleva destapadas y de qué país. Va por
  // país para que solo se conserve mientras el siguiente país sea el mismo.
  const [letterHint, setLetterHint] = useState<{ country: string; n: number } | null>(null);
  // Sube con cada pista comprada: reinicia la animación de "aquí cambió".
  const [hintFlash, setHintFlash] = useState<{ n: number; kind: "initial" | "next" | "all" } | null>(null);
  // Placeholder del MISMO ancho que "07:08:43", no cadena vacía. Este span es
  // el elemento LCP de la home (PageSpeed lo señala por su clase). Arrancando
  // en "" el HTML prerenderizado pinta solo "🕒 Cierra en " y el texto no
  // alcanza su tamaño final hasta que hidrata — Lighthouse lo contaba como
  // "retraso de renderizado de elementos: 3780 ms" y el LCP se iba con él.
  // Con el hueco ya reservado, el elemento llega a su tamaño definitivo en el
  // primer pintado y luego solo cambia de dígitos. Tiene que ser hidratación-
  // estable (nada de calcular la hora aquí): la página es estática y el valor
  // del build llegaría rancio al navegador.
  const [countdown, setCountdown] = useState("--:--:--");
  const [best, setBest] = useState<number | null>(null);
  const [pot, setPot] = useState<number | null>(null);
  // Moneda de VISUALIZACIÓN (el token real siempre es USDT; esto solo convierte
  // los montos mostrados, para los usuarios de Colombia).
  const [hasWallet, setHasWallet] = useState(true); // optimista hasta confirmar que no hay wallet

  // Cronómetro / fases
  const [started, setStarted] = useState(false);
  // Responder solo se habilita a los MIN_SUBMIT_MS de empezar: la base
  // rechaza marcas de menos de 2 s (check scores_min_time, migración 0020),
  // así nadie resuelve "demasiado rápido" y pierde la marca en silencio.
  const [armed, setArmed] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startRef = useRef(0);
  // Tiempo acumulado en pausa (pagos de pistas): la confirmación on-chain
  // tarda segundos y no es tiempo de juego. Se descuenta del cronómetro y se
  // persiste junto a startMs para que un refresh no lo pierda.
  const pausedMsRef = useRef(0);
  // Pago en curso (pista o reintento): deshabilita los botones de compra y
  // muestra "procesando" — con la wallet embebida la tx tarda varios segundos
  // y sin feedback el usuario re-clickeaba o creía que no funcionó.
  const [paying, setPaying] = useState<null | "retry" | "initial" | "next" | "all">(null);
  const [payError, setPayError] = useState<string | null>(null); // error visible en la WinCard
  // El fallo fue por saldo insuficiente. MiniPay exige mandar a recargar en vez
  // de dejar al usuario contra un error sin salida.
  const [payLow, setPayLow] = useState(false);
  // Saldo de la wallet activa. `celo` NUNCA se muestra: MiniPay prohíbe exhibir
  // el token, y la app solo lo usa internamente para el pre-chequeo de la
  // wallet embebida (ver payments.ts). Se guarda por eso, no para pintarlo.
  const [balances, setBalances] = useState<{ usdt: number; celo: number } | null>(null);
  // ¿Estamos dentro de MiniPay? Se resuelve en un efecto y no en el render
  // porque `window` no existe en el servidor y provocaría hidratación distinta.
  // `mpChecked` distingue "todavía no lo sé" de "no lo estamos": sin esa
  // distinción, PrivyGate se montaría en el primer render y bajaría su chunk
  // dentro de MiniPay antes de que pudiéramos desmontarlo.
  const [inMiniPay, setInMiniPay] = useState(false);
  const [mpChecked, setMpChecked] = useState(false);

  // Ranking
  // País del jugador (bandera del perfil y de sus marcas): el elegido a mano
  // o, si no, el detectado (IP corregida con la zona horaria, ver playerCountry).
  const [ipCountry, setIpCountry] = useState("");
  const rawIpRef = useRef("");
  const [countryManual, setCountryManual] = useState(false);
  const navidad = useNavidad();
  // Top del día + mi puesto + total, resuelto en la base (daily_board).
  const [board, setBoard] = useState<DailyBoard>(EMPTY_BOARD);
  // Arranca en true: al montar ya hay una consulta en curso, y sin esto la
  // tabla decía "aún no hay marcas" durante la carga — afirmaba vacío lo que
  // solo estaba pendiente.
  const [rankingLoading, setRankingLoading] = useState(true);
  const [myId, setMyId] = useState("");
  // Mi foto de perfil elegida (null = sin elegir: bandera de siempre).
  const myAvatar = useShownAvatar(myId);
  // ¿La identidad actual vino del login por correo? Solo esas sesiones se
  // pueden cerrar: la wallet de MiniPay o de una extensión la inyecta el
  // navegador, y ofrecer "cerrar sesión" ahí sería un botón que no hace nada.
  const [viaEmail, setViaEmail] = useState(false);

  // Cierre del reto diario: XP otorgado y las dos posiciones que la pantalla
  // de victoria muestra. Se llena DESPUÉS de mandar la marca y el XP, para que
  // los puestos ya cuenten esta partida. `loading` mientras se resuelve.
  const [winStats, setWinStats] = useState<{
    loading: boolean;
    xp: number;
    weekly: WeeklyStanding | null;
    daily: DailyStanding | null;
  } | null>(null);

  // Premios reclamables (días ganados aún no cobrados)
  const [prizes, setPrizes] = useState<ClaimablePrize[]>([]);
  // Premios de la liga semanal aún no cobrados, y los cobrados en esta sesión
  // (claves `w${semana}-${puesto}`, para no chocar con las del diario). Si un
  // nodo atrasado los vuelve a ofrecer, el contrato contesta "already" y la
  // fila pasa igual a "Reclamado".
  const [weeklyPrizes, setWeeklyPrizes] = useState<WeeklyPrize[]>([]);
  const [weeklyClaimed, setWeeklyClaimed] = useState<WeeklyPrize[]>([]);
  // Popup de premios sin reclamar: una vez por carga de la app y por wallet
  // (la ref guarda para qué wallet ya salió), no en cada recarga de premios.
  const [prizePopupOpen, setPrizePopupOpen] = useState(false);
  const prizePopupShownFor = useRef<string | null>(null);
  // Popup de agradecimiento por los 10.000 jugadores (una vez por dispositivo).
  const [graciasOpen, setGraciasOpen] = useState(false);
  // Bono de regreso (0039): lo que respondió el servidor al cerrar el reto de
  // hoy, y los días con marca del jugador (para anunciarlo en Inicio).
  const [returnBonus, setReturnBonus] = useState<ReturnBonus>(null);
  const [scoreDays, setScoreDays] = useState<number[] | null>(null);
  // Pase de bienvenida (0040): estado de la tarjeta y el sello recién puesto.
  const [pass, setPass] = useState<PassInfo | null>(null);
  const [passJust, setPassJust] = useState<{ coins: number } | null>(null);
  // Ganadores del último día cerrado + sus nombres de perfil, para el Ranking.
  const [cycle, setCycle] = useState<LastCycle | null>(null);
  const [winnerNames, setWinnerNames] = useState<Record<string, string>>({});
  // `${día}-${nivel}` recién reclamado: dispara la animación de celebración.
  const [justClaimed, setJustClaimed] = useState<string | null>(null);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  // Resultado del último reclamo. Va aparte de `message` porque ese solo se
  // pinta bajo el input del juego: un reclamo fallido desde Perfil o el popup
  // no enseñaba nada y el jugador veía un botón muerto.
  const [claimNotice, setClaimNotice] = useState<{ text: string; ok: boolean } | null>(null);
  // Premios que ESTE dispositivo vio confirmados (recibo on-chain), por
  // `${día}-${nivel}`. Mandan sobre las lecturas del contrato: el RPC público
  // reparte entre nodos y uno atrasado un par de bloques sigue diciendo
  // `claimed=false` justo después del cobro — el botón "Reclamar" volvía a
  // salir hasta recargar varias veces. Se guarda en localStorage por wallet
  // para que tampoco reaparezca al recargar.
  const [claimedRows, setClaimedRows] = useState<ClaimablePrize[]>([]);
  const claimedKeysRef = useRef<Set<string>>(new Set());
  // Bono de bienvenida recién otorgado (monto en USDT) → aviso de Bordy.
  const [bonus, setBonus] = useState<string | null>(null);

  // Navegación (app shell) + sheet de wallet
  const [tab, setTab] = useState<Tab>("jugar");
  // Sub-tab dentro de Ranking: el reto diario y la liga semanal son dos
  // competencias distintas (una por marca/tiempo, otra por XP), separadas.
  const [rankTab, setRankTab] = useState<"daily" | "weekly">("daily");
  // Pot de la liga semanal, para su tarjeta en Ranking. Se lee al entrar a la
  // pestaña: payments va en chunk aparte y no se baja antes de hacer falta.
  const [weeklyPot, setWeeklyPot] = useState<number | null>(null);
  // Tienda de monedas: sheet compartido (Home + Perfil) y saldo cacheado.
  const [shopOpen, setShopOpen] = useState(false);
  // Pestaña con la que se abre la tienda (el perfil la abre en Fotos).
  const [shopTab, setShopTab] = useState<ShopTab>("coins");
  const [coinBalance, setCoinBalance] = useState<number | null>(null);
  const refreshCoins = useCallback(() => {
    void loadCoins().then((m) => m.retryPendingCredit().then(() => m.getCoinBalance().then(setCoinBalance))).catch(() => {});
  }, []);
  // Pistas/reintentos pagados cuyo aviso al servidor no llegó (app cerrada,
  // sin red): se reintenta al abrir para que su dinero llegue al pot del día.
  useEffect(() => {
    void import("./lib/dailyPayments").then((m) => m.retryDailyPayments()).catch(() => {});
  }, []);
  const [walletOpen, setWalletOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Menú de Bordy (lo que abre el FAB) + su estado de ánimo reactivo.
  const [bordyMenu, setBordyMenu] = useState(false);
  const [bordyMood, reactBordy] = useBordyMood();
  // Modo Regiones activo (id de región: "co", "us"…) — null = modo mundial
  const [regionMode, setRegionMode] = useState<string | null>(null);
  // País elegido en el desplegable del selector de Regiones (antes de jugar).
  const [regionPick, setRegionPick] = useState<string>(REGION_IDS[0]);
  // UX-4: tarjetas de modo colapsadas; al tocar una se despliega su selector
  // (nivel para el reto diario, país+mapa para regiones) y se cierra la otra.
  const [modeOpen, setModeOpen] = useState<"daily" | "regions" | null>(null);
  // Modos quiz: adivina la bandera / el contorno (null = ninguno activo).
  const [quizMode, setQuizMode] = useState<QuizMode | null>(null);
  // Flag Rush (reemplaza a "Adivina la bandera" en Modos). El quiz de bandera
  // sigue en el código pero ya no tiene ficha; ver FlagRushGame.
  const [rushOn, setRushOn] = useState(false);
  // Modo práctica activo (dentro de la pestaña Aprender).
  const [practiceOn, setPracticeOn] = useState(false);
  // Modo Duelos activo (en Jugar). `duelCode`: código que llegó por link
  // (?duelo=), aún sin reclamar. `duelArrival`: se entró por un duelo, así
  // que el nombre y el teléfono se piden después y no tapan el reto.
  const [duelOn, setDuelOn] = useState(false);
  const [duelCode, setDuelCode] = useState<string | null>(null);
  const [duelArrival, setDuelArrival] = useState(false);
  const duelArrivalRef = useRef(false);
  const [duelsPending, setDuelsPending] = useState(0);
  // Quién te retó (el duelo pendiente más reciente), para el aviso de Inicio.
  const [duelFrom, setDuelFrom] = useState<string | null>(null);
  // Señal para pedirle a un modo que reproduzca su recorrido (coachmarks).
  // Es un nonce: al incrementarlo, el componente del modo activo lo detecta y
  // muestra su tutorial. Lo dispara el menú de Bordy según el modo en curso.
  const [coachSignal, setCoachSignal] = useState(0);
  // Nombre de perfil (alias): local + viaja con cada score al ranking
  const [alias, setAliasState] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  useEffect(() => setAliasState(getAlias()), []);
  // Le avisa al cliente de Farcaster que la app ya está lista para mostrarse,
  // así suelta el splash screen. El SDK se importa dinámicamente y solo si el
  // entorno puede ser un Mini App (ver lib/farcaster.ts): estático metía
  // ~525 KB en el JS inicial de esta ruta, dentro de MiniPay donde no sirve.
  useEffect(() => {
    void signalMiniAppReady();
  }, []);
  // Prompt de nombre al registrarse: si hay identidad y aún no eligió nombre,
  // se le pide una vez (así el ranking muestra nombres, no wallets).
  const [nameModal, setNameModal] = useState(false);
  // Nombre vigente en la base (migración 0022: un cambio cada 7 días). Manda
  // sobre el alias local: si la wallet ya tiene nombre, se adopta aquí y no
  // se vuelve a pedir.
  const [nameStatus, setNameStatus] = useState<NameStatus | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  useEffect(() => {
    setNameStatus(null);
    if (!myId) return;
    let alive = true;
    getNameStatus(myId).then((st) => {
      if (!alive || !st) return;
      setNameStatus(st);
      setAlias(st.name);
      setAliasState(st.name);
      setNameModal(false);
    });
    return () => { alive = false; };
  }, [myId]);
  // null si el nombre se puede guardar; si no, el texto de por qué no.
  function nameBlocked(next: string): string | null {
    const clean = next.trim();
    if (!nameStatus || !clean || clean === nameStatus.name) return null;
    if (nameStatus.nextChangeAt.getTime() <= Date.now()) return null;
    return tr.nameLock.locked(nameStatus.nextChangeAt.toLocaleDateString(locale, { day: "numeric", month: "long" }));
  }
  // Teléfono verificado en MiniPay (lib/phone.ts): sin él, en MiniPay no se
  // juega el reto diario ni se compite en la liga. Se pide al entrar y otra
  // vez al intentar jugar. null = aún no se sabe o la red falló: no bloquea
  // (los cierres lo vuelven a comprobar antes de pagar).
  const [phoneOk, setPhoneOk] = useState<boolean | null>(null);
  const [phoneModal, setPhoneModal] = useState(false);
  const [phoneChecking, setPhoneChecking] = useState(false);
  const [phoneStill, setPhoneStill] = useState(false);
  useEffect(() => {
    setPhoneOk(null);
    if (!myId || !inMiniPay) return;
    let alive = true;
    hasMiniPayPhone(myId).then((ok) => {
      if (!alive) return;
      setPhoneOk(ok);
      // Por un duelo no se pide el teléfono al cargar: se pide al entrar al
      // reto diario (phoneBlocked sigue bloqueándolo), que es donde importa.
      if (ok === false && !duelArrivalRef.current) setPhoneModal(true);
    });
    return () => { alive = false; };
  }, [myId, inMiniPay]);
  const phoneBlocked = inMiniPay && phoneOk === false;
  async function recheckPhone() {
    if (!myId || phoneChecking) return;
    setPhoneChecking(true);
    setPhoneStill(false);
    const ok = await hasMiniPayPhone(myId);
    setPhoneChecking(false);
    setPhoneOk(ok);
    if (ok === false) setPhoneStill(true);
    else setPhoneModal(false);
  }
  useEffect(() => {
    let asked = "1";
    try { asked = localStorage.getItem("frontle-name-asked") ?? "0"; } catch {}
    // Quien llega por un duelo juega primero: el nombre se le pide al terminar.
    if (myId && !getAlias() && asked !== "1" && !duelArrival) {
      setNameDraft("");
      setNameModal(true);
    }
  }, [myId, duelArrival]);
  // Segunda mitad del tutorial: los coachmarks sobre el juego real. El juego
  // se muestra en "modo previo" (países ocultos, cronómetro congelado)
  // mientras Bordy explica; el reloj arranca SOLO al terminar → nadie gana
  // ventaja por leer.
  //
  // Antes esto era un tutorial APARTE del modal, y salían los dos seguidos en
  // la primera partida repitiendo lo mismo. Ahora es un solo recorrido: el
  // modal enseña la mecánica y el semáforo con el tablero de ejemplo, y aquí
  // se señalan las dos cosas que solo tienen sentido sobre la pantalla real
  // (el panel de pistas y el cronómetro). Un único flag para los dos tramos.
  const [coaching, setCoaching] = useState(false);
  function coachSeen(): boolean {
    try {
      if (localStorage.getItem(TUTORIAL_KEY) === "1") return true;
      // "No volver a mostrar" vale para TODO el recorrido, coachmarks incluidos.
      if (localStorage.getItem("frontle-tutorial-hide") === "1") return true;
      // Migración: a quien ya vio el tutorial viejo COMPLETO (modal marcado
      // como "no mostrar" + coachmarks) no se le vuelve a mostrar nada.
      return localStorage.getItem("frontle-coach-hints") === "1";
    } catch {
      return true;
    }
  }
  // Sin cuenta el reto diario no se puede jugar (el servidor abre la partida
  // con la identidad). Antes enterGame/startGame volvían en silencio y el
  // jugador terminaba el tutorial de vuelta en Inicio sin saber por qué. Ahora
  // se abre el sheet de cuenta con el motivo y la salida a Práctica. Dentro de
  // MiniPay la cuenta llega sola: ahí no se pide nada.
  const [walletReason, setWalletReason] = useState<null | "daily">(null);
  function askAccount(): boolean {
    if (myId) return false;
    if (!inMiniPay) { setWalletReason("daily"); setWalletOpen(true); }
    return true;
  }
  async function enterGame() {
    if (askAccount()) return;
    if (phoneBlocked) {
      setPhoneStill(false);
      return setPhoneModal(true);
    }
    // El tutorial (también el de Aprender) acaba aquí: mismo control de nivel
    // extra que el botón Jugar, para que no sea un atajo para no pagar.
    if (!state.solved && !(await levelAllowed())) return;
    if (coachSeen()) startGame();
    else setCoaching(true);
  }
  // Overlay pre-juego: el tutorial completo. Quien marcó "no volver a
  // mostrar" no lo ve: entra directo al reto.
  const [overlay, setOverlay] = useState<null | "full">(null);
  // Desde dónde se abrió el tutorial completo. "daily": botón Jugar del reto
  // (al terminar se entra al reto, como siempre). "learn": botón "Ver tutorial
  // completo" de Modos o "Aprender" del menú de Bordy. Antes los dos acababan
  // en enterGame() sin cambiar de pestaña: desde Modos el "¡A jugar!" dejaba
  // al jugador en Modos y, con cuenta, arrancaba el reto diario a escondidas
  // con el reloj corriendo (lo vio un beta tester al buscar Regiones).
  const [overlayFrom, setOverlayFrom] = useState<"daily" | "learn">("daily");
  const openTutorial = (from: "daily" | "learn") => { setOverlayFrom(from); setOverlay("full"); };
  // Entrada al reto (globo + banderas). Solo en partida recién abierta, nunca
  // al retomar una empezada.
  const [intro, setIntro] = useState(false);
  // Momento (epoch ms) en que arranca el reloj y debe cerrarse la entrada;
  // null = entrada libre, que se puede saltar.
  const [introEndAt, setIntroEndAt] = useState<number | null>(null);
  // ---- Un nivel gratis al día; los demás se pagan; máximo 2 ganados ----
  // El primer nivel que el jugador empieza cada día es gratis (el que elija).
  // Cualquier otro nivel cuesta PRICES.extraLevel antes de empezar. Y como
  // nadie cobra más de 2 niveles el mismo día (close-day), a quien ya va 1º
  // en otros 2 no se le deja empezar el tercero: se le avisa.
  const [levelGate, setLevelGate] = useState<null | { kind: "pay"; used: Difficulty[] } | { kind: "cap" }>(null);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateLow, setGateLow] = useState(false);
  // Nivel "tocado" hoy en este dispositivo: partida guardada (aunque se haya
  // reintentado) o desbloqueo pagado.
  function levelTouched(lv: Difficulty): boolean {
    try {
      return localStorage.getItem(`frontle-game-${day}-${lv}`) !== null || localStorage.getItem(`frontle-unlock-${day}-${lv}`) === "1";
    } catch {
      return false;
    }
  }
  function showPregame() {
    let hide = false;
    try { hide = localStorage.getItem("frontle-tutorial-hide") === "1"; } catch {}
    if (hide) void enterGame();
    else openTutorial("daily");
  }
  async function openPregame() {
    // Reto de hoy ya resuelto (volvió del Home tras ganar): directo a la
    // pantalla de victoria, sin tutorial ni cuenta regresiva.
    if (state.solved) {
      setStarted(true);
      return;
    }
    if (phoneBlocked) {
      setPhoneStill(false);
      return setPhoneModal(true);
    }
    if (await levelAllowed()) showPregame();
  }
  // true si puede empezar el nivel activo sin más; si no, abre el popup que
  // toca (pagar el nivel extra o el tope de 2) y devuelve false.
  async function levelAllowed(): Promise<boolean> {
    if (gateBusy) return false;
    if (!myId || levelTouched(level)) return true;
    setGateBusy(true);
    try {
      const server = await getMyLevelsOn(day, myId);
      if (server.includes(level)) return true;
      const used = DIFFICULTIES.filter((lv) => lv !== level && (levelTouched(lv) || server.includes(lv)));
      if (used.length === 0) return true; // su intento gratis del día
      const boards = await Promise.all(
        DIFFICULTIES.filter((lv) => lv !== level).map((lv) => getDailyBoard(day, lv, myId, 1))
      );
      const leading = boards.filter((b) => b.me?.rank === 1).length;
      setGateError(null);
      setGateLow(false);
      setLevelGate(leading >= 2 ? { kind: "cap" } : { kind: "pay", used });
      return false;
    } finally {
      setGateBusy(false);
    }
  }
  async function payExtraLevel() {
    if (paying || gateBusy) return;
    setGateBusy(true);
    setGateError(null);
    setGateLow(false);
    let res: PayResult = "error";
    try {
      res = await (await loadPayments()).requestPayment(PRICES.extraLevel, "nivel extra del reto diario");
    } catch {
      res = "error";
    } finally {
      setGateBusy(false);
    }
    if (res !== "success") {
      setGateError(payFailText(res, PRICES.extraLevel));
      setGateLow(res === "no_funds" || res === "no_gas");
      return;
    }
    try { localStorage.setItem(`frontle-unlock-${day}-${level}`, "1"); } catch {}
    const extraTx = (await loadPayments().catch(() => null))?.lastPaymentHash();
    if (extraTx) try { localStorage.setItem(`frontle-paytx-${day}-${level}`, extraTx); } catch {}
    void loadPayments().then((m) => m.getDailyPot()).then((p) => p !== null && setPot(p)).catch(() => {}); // el pago subió el pot
    setLevelGate(null);
    showPregame();
  }
  const [daysPlayed, setDaysPlayed] = useState(0);
  // Hito de racha (GAM-2): celebra SOLO al llegar a 3 y 7 días, y solo cuando
  // la racha sube dentro de la sesión (no en la carga inicial, que va de 0 al
  // valor guardado; los cambios de tab tampoco disparan porque n no cambia).
  const [milestone, setMilestone] = useState<number | null>(null);
  const [streakBump, setStreakBump] = useState(false);
  const prevDaysRef = useRef(0);
  const daysReadyRef = useRef(false);
  // ---- "Cómo se juega" del Home (HOME-COMPACTO) ----
  // MiniPay: al abrir la app nadie entendía qué es Frontle. Los tres pasos
  // salen ABIERTOS para quien nunca resolvió un reto y plegados para quien sí
  // — el veterano no paga con altura una explicación que ya no necesita. Quién
  // es quién lo decide el efecto de aquí abajo, que es el que ya barre
  // localStorage contando días jugados.
  //
  // Arranca en `true` a propósito: la página se prerenderiza y leer
  // localStorage en el render rompería la hidratación (ver la nota del
  // countdown más arriba), así que el primer pintado tiene que elegir un
  // bando. Elige el del recién llegado, que es a quien esto va dirigido.
  const [howToOpen, setHowToOpen] = useState(true);
  function toggleHowTo() {
    const next = !howToOpen;
    setHowToOpen(next);
    try { localStorage.setItem("frontle-howto", next ? "open" : "closed"); } catch {}
  }
  useEffect(() => {
    try {
      let n = 0;
      for (let i = 0; i < localStorage.length; i++) {
        if (localStorage.key(i)?.startsWith("frontle-best-")) n++;
      }
      prevDaysRef.current = n;
      daysReadyRef.current = true;
      setDaysPlayed(n);
      // Los tres pasos de "cómo se juega" del Home se deciden aquí mismo: la
      // señal es este mismo `n` (¿ya resolvió algún reto?) y el barrido de
      // localStorage ya está hecho. La elección manual manda sobre él — quien
      // los plegó no quiere volver a verlos aunque aún no haya ganado un día.
      const manual = localStorage.getItem("frontle-howto");
      setHowToOpen(manual ? manual === "open" : n === 0);
    } catch {}
  }, [best, tab]);

  // Racha REAL (días consecutivos), derivada en el servidor: `daysPlayed`
  // cuenta días jugados en total, que no es lo mismo. `sync_streak` además
  // consume los congeladores comprados por los días que faltaron.
  const [streak, setStreak] = useState(0);
  const prevStreakRef = useRef(0);
  const streakReadyRef = useRef(false);
  useEffect(() => {
    let alive = true;
    syncStreak().then((s) => {
      if (!alive) return;
      // Solo celebra/paga si la racha SUBE dentro de la sesión: al cargar va
      // de 0 al valor real, y una racha estancada en 7 no debe re-pagar XP.
      // Y solo si sube UN día: el primer sync puede correr antes de fijar la
      // identidad (myId vacío → 0) y el siguiente salta de 0 a la racha real;
      // eso re-pagaba el hito de 7 el día después de alcanzarlo.
      if (streakReadyRef.current && s === prevStreakRef.current + 1) {
        setStreakBump(true);
        // El XP del hito lo otorga el servidor al cerrar el diario (`game`).
        if (s === 3 || s === 7 || s === 30 || s === 100) setMilestone(s);
      }
      prevStreakRef.current = s;
      streakReadyRef.current = true;
      setStreak(s);
    });
    return () => { alive = false; };
  }, [best, tab, myId]);
  useEffect(() => {
    if (milestone === null) return;
    const id = setTimeout(() => setMilestone(null), 4500);
    return () => clearTimeout(id);
  }, [milestone]);

  // Victoria recién ganada (GAM-4): habilita el confeti prisma de la win card
  // solo en el momento de resolver, no al restaurar una partida resuelta.
  const [justWon, setJustWon] = useState(false);
  useEffect(() => {
    if (!justWon) return;
    const id = setTimeout(() => setJustWon(false), 2000);
    return () => clearTimeout(id);
  }, [justWon]);

  // Cada pestaña empieza arriba: sin esto se heredaba el scroll de la anterior
  // (bajar en Inicio y abrir Modos dejaba el título fuera de pantalla).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // Partida en curso: Bordy se aparta y el tutorial no debe interrumpir.
  const jugando = tab === "jugar" && started && !state.solved;

  const inputRef = useRef<HTMLInputElement>(null);
  // ---- Modo escribir (celular) ----
  // Con el teclado abierto, el menú de abajo y Bordy subían pegados al
  // teclado, las sugerencias se abrían hacia abajo (debajo del teclado) y el
  // campo, que vive bajo el mapa, arrastraba el mapa fuera de la pantalla.
  // Mientras el campo tiene el foco en una pantalla táctil: se esconden menú
  // y Bordy, el campo queda fijo justo encima del teclado, las sugerencias se
  // abren hacia arriba y la página sube para dejar el reloj y el mapa a la
  // vista. `kbInset` es lo que tapa el teclado (visualViewport): en Android
  // con resizes-content vale 0 porque la página ya se encoge; en iPhone, que
  // no se encoge, es la altura del teclado.
  const [typing, setTyping] = useState(false);
  const [kbInset, setKbInset] = useState(0);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onInputFocus = () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    setTyping(true);
    // Espera a que el teclado termine de subir antes de acomodar la página.
    setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("game-timer")?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }, 280);
  };
  // El blur llega antes que el foco siguiente: una pausa corta evita que todo
  // salte si el foco vuelve enseguida (p. ej. al elegir una sugerencia).
  const onInputBlur = () => {
    blurTimer.current = setTimeout(() => setTyping(false), 120);
  };
  useEffect(() => {
    const root = document.documentElement;
    if (!typing) return;
    root.dataset.escribiendo = "1";
    const vv = window.visualViewport;
    // En Android, cerrar el teclado con "atrás" NO quita el foco del campo: el
    // modo escribir se quedaba puesto (barra fija y el hueco de 62vh), y las
    // pistas quedaban muy abajo. Si el visor vuelve a su alto de antes del
    // teclado tras haber bajado, el teclado se cerró: soltar el foco.
    const alto0 = vv?.height ?? window.innerHeight;
    let bajo = false;
    const update = () => {
      if (!vv) return;
      setKbInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
      if (vv.height < alto0 - 150) bajo = true;
      else if (bajo && vv.height > alto0 - 60) inputRef.current?.blur();
    };
    const raf = requestAnimationFrame(update);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      delete root.dataset.escribiendo;
    };
  }, [typing]);
  // Tocar una sugerencia o el OK no debe quitarle el foco al campo: si el
  // teclado se cierra en mitad del toque, la barra se mueve y el toque se pierde.
  const keepFocus = (e: { preventDefault: () => void }) => { if (typing) e.preventDefault(); };
  const challenge = state.challenge;
  // Estética nueva (prueba local): textos sin emojis; los iconos van en el JSX.
  const { nueva, destacado } = useEstetica();
  const tr = nueva ? limpiarEmojis(t(locale)) : t(locale);
  // Los montos se muestran siempre en USDT, el token real del juego.
  const fmt = (usdt: number) => `${usdt.toFixed(2)} USDT`;
  const cn = (canonical: string) => countryName(canonical, locale);
  const day = dateSeed();
  const bestKey = `frontle-best-${day}-${level}`;
  const gameKey = `frontle-game-${day}-${level}`;
  // Monto que se lleva el ganador del nivel activo (parte base del pot del día).
  const levelPot = pot !== null ? (pot * BASE_SHARE[level]) / 100 : null;
  // Los 3 retos del día (uno por nivel), solo para leer `.optimal` — el hero
  // del reto (REDISEÑO-HOME) muestra cuántos países hacen falta en CADA
  // nivel aunque el reto siga sellado. Es la misma llamada pura y barata
  // que ya hace `dailyChallenge` para el nivel activo (BFS + reintentos
  // acotados, sin red); memoizada por día para no repetirla en cada render.
  const challengesByLevel = useMemo(() => dailyChallenges(day), [day]);

  // Frase de Bordy sin racha (David: "agregar más diálogos"): rota entre
  // bordyNoStreak + bordyQuips. bordyNoStreak NO entra al pool (streak>0
  // ya lo reemplaza aparte arriba; aquí solo se elige la línea para
  // cuando streak===0, momento en el que no hay ningún número real que
  // perder por variar el texto). El índice se deriva del día + el nivel
  // elegido: cambia solo, sin estado nuevo, y de paso Bordy "reacciona"
  // un poco al tocar una dificultad — más vida en el sitio.
  const bordyQuipPool = [tr.dailyHero.bordyNoStreak, ...tr.dailyHero.bordyQuips];
  const bordyQuip = bordyQuipPool[(day + DIFFICULTIES.indexOf(level)) % bordyQuipPool.length];

  // ---- Reto diario en el servidor (lib/serverGame.ts, migración 0023) ----
  // Desde SERVER_GAME_FROM el reto es secreto: origen y destino llegan al
  // abrir la partida, y la marca la escribe el servidor con su reloj.
  const serverDay = isServerDay(day);
  const sessionRef = useRef<string | null>(null);
  const challengeRef = useRef<{ start: string; end: string; optimal: number } | null>(null);
  const pausesRef = useRef<Pause[]>([]);
  const solvedChainRef = useRef<string[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  // Persiste la partida del día para que al refrescar NO se pueda volver a
  // jugar gratis (el estado se restaura: en curso o resuelta).
  function saveGame(g: { started: boolean; solved: boolean; chain: PlayState["chain"]; finalMs?: number }) {
    try {
      localStorage.setItem(
        gameKey,
        JSON.stringify({
          started: g.started, startMs: startRef.current, pausedMs: pausedMsRef.current, chain: g.chain, solved: g.solved, finalMs: g.finalMs ?? null,
          // Reto en el servidor: la partida recuerda su sesión, su reto y las
          // pausas pagadas (un refresh no debe perderlos).
          sessionId: sessionRef.current, challenge: challengeRef.current, pauses: pausesRef.current,
        })
      );
    } catch {}
  }

  // Duelo por link (?duelo=CÓDIGO): abre Duelos con ese duelo. El código se
  // lee una vez y se borra solo ese parámetro de la URL (lib/duels.ts).
  useEffect(() => {
    const code = takeDuelCodeFromUrl();
    if (!code) return;
    duelArrivalRef.current = true;
    setDuelArrival(true);
    setDuelCode(code);
    setTab("modos");
    setDuelOn(true);
  }, []);

  // Duelos pendientes: aviso en Inicio, globo en la pestaña Modos y número
  // en la ficha del modo. Se vuelve a pedir al regresar a la app (el reto
  // pudo llegar mientras estaba en segundo plano).
  useEffect(() => {
    if (!myId || duelOn) return;
    let alive = true;
    bindXpIdentity(myId); // este efecto corre antes que el que liga la identidad
    const load = () =>
      listDuels().then((r) => {
        if (!alive || !r.ok) return;
        const mine = r.data.duels.filter((d) => d.role === "rival" && (d.status === "open" || d.status === "started"));
        setDuelsPending(mine.length);
        setDuelFrom(mine[0]?.opponentName ?? null); // listDuels ya viene del más nuevo al más viejo
      });
    void load();
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [myId, duelOn]);

  // Reset de desarrollo: /?reset=1 limpia la partida del día y el tutorial
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.has("reset")) {
        const d = dateSeed();
        for (const lv of ["easy", "medium", "hard"]) {
          localStorage.removeItem(`frontle-game-${d}-${lv}`);
          localStorage.removeItem(`frontle-best-${d}-${lv}`);
        }
        localStorage.removeItem("frontle-tutorial-hide");
        localStorage.removeItem("frontle-coach-hints");
        localStorage.removeItem("frontle-name-asked");
        window.location.replace("/");
      }
    } catch {}
  }, []);

  useEffect(() => setLocale(detectLocale()), []);
  // Refleja el idioma real en <html lang> (SEO, lectores de pantalla, y evita
  // que el navegador ofrezca "traducir del español" a quien ya lo ve en inglés).
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  // Cambio manual de idioma: aplica y persiste la preferencia del usuario.
  const changeLocale = useCallback((l: Locale) => {
    setLocale(l);
    saveLocale(l);
  }, []);

  // Audio: reflejar el mute persistido y arrancar la música al primer gesto
  // del usuario (los navegadores bloquean el autoplay hasta que hay interacción).
  useEffect(() => {
    setMusicMuted(isMusicMuted());
    setSfxMuted(isSfxMuted());
    const kick = () => {
      startMusic();
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
    };
    window.addEventListener("pointerdown", kick);
    window.addEventListener("keydown", kick);
    return () => {
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
      stopMusic();
    };
  }, []);

  // Toggles de audio para los botones de mute.
  const onToggleMusic = useCallback(() => setMusicMuted(toggleMusic()), []);
  const onToggleSfx = useCallback(() => setSfxMuted(toggleSfx()), []);

  // Tema de color (default / premium). El layout ya lo fijó en <html> antes de
  // pintar; aquí solo lo leemos para reflejar el estado del control y lo
  // cambiamos cuando el usuario elige.
  const [theme, setThemeState] = useState<Theme>("default");
  useEffect(() => setThemeState(savedTheme()), []);
  const onChangeTheme = useCallback((t: Theme) => { applyTheme(t); setThemeState(t); }, []);
  useEffect(() => {
    setInMiniPay(isMiniPay());
    setMpChecked(true);
    // Si estamos aquí es que este navegador ya está en el juego. La cookie
    // saca a `/` del matcher de proxy.ts, así que las siguientes visitas se
    // sirven sin pasar por el edge — dentro de MiniPay, que es donde se mide
    // el LCP, eso es un salto menos en cada carga.
    document.cookie = "frontle-jugar=1; path=/; max-age=31536000; samesite=lax";
  }, []);

  // Al conectar, la wallet pasa a ser la identidad de la liga semanal — el
  // XP anterior del id anónimo queda en ese id (la fusión llega en Fase 2).
  useEffect(() => {
    if (myId) {
      bindXpIdentity(myId);
      // Identidad del dispositivo (lib/secret.ts): se registra apenas se
      // conoce la wallet, no recién al gastar, para que nadie la registre
      // antes que su dueño. En segundo plano y sin aviso: si ya es de otro
      // dispositivo, la recuperación se ofrece donde hace falta.
      void ensureSecret();
      refreshCoins();
    } else {
      // Sin identidad no hay saldo que consultar, pero el contador SÍ debe
      // verse: escondiéndolo, el jugador nuevo —justo al que hay que
      // convertir— nunca descubría que existen las monedas.
      setCoinBalance(0);
    }
  }, [myId, refreshCoins]);

  // El saldo se gasta desde dentro de los modos y de la tarjeta de racha, que
  // no conocen este contador. Ellos avisan por el bus y aquí se relee.
  useEffect(() => onCoinsChanged(refreshCoins), [refreshCoins]);

  // Privy solo tiene sentido fuera de MiniPay: allí el wallet ya viene
  // inyectado y el SDK sería más de un megabyte de código muerto.
  const privyActive = PRIVY_ENABLED && mpChecked && !inMiniPay;
  useEffect(() => {
    setCountryManual(!!savedCountry());
    getIpCountry().then((ip) => {
      rawIpRef.current = ip;
      const cc = resolvePlayerCountry(ip);
      setIpCountry(cc);
      // Idioma por REGIÓN: el país de conexión decide el idioma cuando el
      // usuario no eligió uno a mano (orden: manual → geo → navegador → en).
      if (!savedLocale()) {
        const geo = localeForCountry(cc);
        if (geo) setLocale(geo);
      }
    });
  }, []);

  // Cargar el nivel (y reaccionar al cambio de nivel/día): reto de ese nivel,
  // su partida guardada, su mejor marca y su ranking. Cada nivel es un juego
  // independiente con persistencia propia (clave por día+nivel).
  useEffect(() => {
    let challengeForLevel = dailyChallenge(day, level);
    sessionRef.current = null;
    challengeRef.current = null;
    pausesRef.current = [];
    solvedChainRef.current = null;
    setStartError(null);
    try {
      const saved = JSON.parse(localStorage.getItem(`frontle-game-${day}-${level}`) || "null");
      if (saved?.challenge?.start && saved?.challenge?.end) {
        const c = saved.challenge as { start: string; end: string; optimal: number };
        challengeForLevel = { start: c.start, end: c.end, optimal: c.optimal, path: shortestPath(c.start, c.end) ?? [], level };
        challengeRef.current = c;
        sessionRef.current = saved.sessionId ?? null;
        pausesRef.current = Array.isArray(saved.pauses) ? saved.pauses : [];
      }
    } catch {}
    let started = false;
    let chain: PlayState["chain"] = [];
    let solved = false;
    let elapsed = 0;
    try {
      const raw = localStorage.getItem(`frontle-game-${day}-${level}`);
      if (raw) {
        const g = JSON.parse(raw);
        if (g?.started) {
          started = true;
          chain = g.chain ?? [];
          solved = !!g.solved;
          // Auto-reparación: una versión previa pisaba solved:true al volver a
          // entrar tras ganar. La cadena manda: si ya conecta origen y destino,
          // la partida está resuelta; se corrige también en localStorage.
          if (!solved && chain.length > 0) {
            const known = new Set<string>([challengeForLevel.start, challengeForLevel.end, ...chain.map((c) => c.country)]);
            if (connectsThroughKnown(challengeForLevel.start, challengeForLevel.end, known)) {
              solved = true;
              try { localStorage.setItem(`frontle-game-${day}-${level}`, JSON.stringify({ ...g, solved: true })); } catch {}
            }
          }
          startRef.current = g.startMs || Date.now();
          pausedMsRef.current = g.pausedMs || 0;
          elapsed = solved ? g.finalMs ?? 0 : Math.max(0, Date.now() - (g.startMs || Date.now()) - pausedMsRef.current);
        }
      }
    } catch {}
    if (!started) { startRef.current = 0; pausedMsRef.current = 0; }
    setState({ challenge: challengeForLevel, chain, solved });
    setStarted(started);
    setElapsedMs(elapsed);
    // limpiar UI transitoria del nivel anterior
    setInput("");
    setSuggestions([]);
    setMessage(null);
    setPayError(null);
    setShowNextSil(false);
    setShowAllSil(false);
    setLetterHint(null);
    setHintFlash(null);
    // mejor marca del nivel
    let b: number | null = null;
    try {
      const s = localStorage.getItem(`frontle-best-${day}-${level}`);
      if (s) b = parseInt(s, 10);
    } catch {}
    setBest(b);
    // Ranking del nivel. `alive` descarta la respuesta de un nivel que el
    // jugador ya abandonó: sin el guard, cambiar rápido de nivel podía dejar
    // pintada la tabla del anterior si su consulta volvía después.
    let alive = true;
    setRankingLoading(true);
    withMinDelay(getDailyBoard(day, level, myId, RANK_TOP))
      .then((b) => {
        if (!alive) return;
        setBoard(b);
        setRankingLoading(false);
      })
      // `getDailyBoard` ya traga sus errores, pero el loader no puede quedarse
      // girando para siempre si eso cambia: apagarlo enseña el estado vacío,
      // que al menos es un final.
      .catch(() => alive && setRankingLoading(false));
    return () => {
      alive = false;
    };
    // `myId`: el puesto propio depende de quién mira; al resolverse la wallet
    // hay que volver a pedirlo.
  }, [day, level, myId]);

  useEffect(() => {
    setSuggestions(input.length >= 2 ? suggestLocalized(input, locale) : []);
  }, [input, locale]);

  // Cronómetro en vivo mientras se juega. Durante un pago (`paying`) el
  // intervalo se detiene: el reloj queda congelado en pantalla y al terminar
  // el pago retoma descontando la pausa acumulada (sin salto hacia atrás).
  useEffect(() => {
    if (!started || state.solved || paying) return;
    const id = setInterval(() => setElapsedMs(Math.max(0, Date.now() - startRef.current - pausedMsRef.current)), 250);
    return () => clearInterval(id);
  }, [started, state.solved, paying]);

  // Partida auto-reparada: el finalMs local se perdió al corromperse, pero la
  // marca real quedó en el ranking al ganar. Recuperarla y re-persistirla.
  // (Un tiempo 0 real es imposible — resolver toma al menos segundos.)
  useEffect(() => {
    if (!started || !state.solved || elapsedMs !== 0 || !myId) return;
    let alive = true;
    getMyScore(day, level, myId).then((mine) => {
      if (!alive || !mine || !(mine.timeMs > 0)) return;
      setElapsedMs(mine.timeMs);
      try {
        const raw = localStorage.getItem(gameKey);
        if (raw) localStorage.setItem(gameKey, JSON.stringify({ ...JSON.parse(raw), finalMs: mine.timeMs }));
      } catch {}
    });
    return () => { alive = false; };
  }, [started, state.solved, elapsedMs, myId, day, level, gameKey]);

  // Saldo de la wallet: se carga al abrir el Perfil (y se refresca al volver).
  useEffect(() => {
    if (tab !== "perfil" || !myId) return;
    let alive = true;
    void loadPayments().then((m) => m.getWalletBalances()).then((b) => { if (alive) setBalances(b); }).catch(() => {});
    return () => { alive = false; };
  }, [tab, myId]);

  // Premio (pot) del día: cargar al inicio y refrescar cada 30s para reflejar pagos de otros.
  useEffect(() => {
    let alive = true;
    // `.catch` silencioso en todas estas: son lecturas de pantalla y ya
    // degradaban a "sin dato" si fallaba la red. Lo nuevo es que el `import()`
    // también puede fallar, y una promesa rechazada sin capturar sale por
    // consola (Lighthouse lo penaliza en Prácticas recomendadas).
    const refresh = () => loadPayments().then((m) => m.getDailyPot()).then((p) => { if (alive && p !== null) setPot(p); }).catch(() => {});
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // Pot de la liga semanal: mientras se mira Ranking o Inicio, que es donde
  // se enseña. Mismo refresco que el diario.
  useEffect(() => {
    if (tab !== "ranking" && tab !== "jugar") return;
    let alive = true;
    const refresh = () => loadPayments().then((m) => m.getWeeklyPot()).then((p) => { if (alive && p !== null) setWeeklyPot(p); }).catch(() => {});
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, [tab]);

  // ¿Hay wallet inyectada (MiniPay / extensión)? Reintenta porque puede
  // inyectarse con un pequeño retraso. Si la hay, captura la dirección SIN
  // prompt (en MiniPay ya está conectada) → es la IDENTIDAD del jugador en el
  // ranking y lo que el contrato necesita para pagarle el premio.
  // Si tras unos intentos no aparece, marcamos que no hay wallet.
  useEffect(() => {
    let tries = 0;
    const check = async () => {
      if (typeof window !== "undefined" && (window as unknown as { ethereum?: unknown }).ethereum) {
        setHasWallet(true);
        const addr = await loadPayments().then((m) => m.getWalletAddress()).catch(() => null);
        if (addr) setMyId(addr);
        return;
      }
      if (++tries < 4) setTimeout(check, 1000);
      else setHasWallet(false);
    };
    check();
  }, []);

  // Cuenta regresiva al próximo reto diario
  useEffect(() => {
    const tick = () => {
      const ms = msUntilNextDailyUTC();
      const p = (n: number) => String(n).padStart(2, "0");
      setCountdown(
        `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))}`
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Premios reclamables: días que la wallet ganó (tabla `winners`) y que el
  // contrato confirma como cobrables (rolled && winner==yo && !claimed).
  const loadPrizes = useCallback(async (addr: string) => {
    setWeeklyClaimed([]);
    if (!addr) {
      setWeeklyPrizes([]);
      return setPrizes([]);
    }
    const entries = await getMyWinDays(addr);
    try {
      const pay = await loadPayments();
      const [claimable, weekly] = await Promise.all([pay.getClaimablePrizes(entries, addr), pay.getClaimableWeeklyPrizes(addr)]);
      // Lo ya cobrado en este dispositivo no vuelve aunque el nodo vaya atrasado.
      setPrizes(claimable.filter((p) => !claimedKeysRef.current.has(`${p.day}-${p.level}`)));
      setWeeklyPrizes(weekly);
    } catch {
      setPrizes([]); // sin el chunk no se puede saber qué es cobrable
      setWeeklyPrizes([]);
    }
  }, []);

  // Sin `myId` (nunca entró, o cerró sesión) `loadPrizes` vacía la lista: los
  // premios de la cuenta anterior no pueden quedar en pantalla. Los cobrados
  // se cargan ANTES, porque `loadPrizes` los usa para filtrar.
  useEffect(() => {
    const rows = readClaimed(myId);
    claimedKeysRef.current = new Set(rows.map((p) => `${p.day}-${p.level}`));
    setClaimedRows(rows);
    loadPrizes(myId);
  }, [myId, loadPrizes]);

  // Al entrar con premios pendientes, se ofrecen en un popup para cobrarlos
  // ahí mismo. Nunca a mitad de partida ni encima del aviso del bono: espera a
  // que el jugador esté libre.
  useEffect(() => {
    if (!myId || started || bonus || prizePopupShownFor.current === myId) return;
    if (prizes.length + weeklyPrizes.length === 0) return;
    prizePopupShownFor.current = myId;
    setPrizePopupOpen(true);
  }, [myId, started, bonus, prizes.length, weeklyPrizes.length]);

  // Agradecimiento por los 10.000 jugadores: una sola vez, solo a quien ya
  // conoce el juego (tutorial visto), en Inicio y sin nada más encima. Espera
  // unos segundos para no pisar el splash ni el popup de premios, y si en ese
  // rato se abre otra cosa, se deja para la próxima vez que esté libre.
  const libreParaGracias =
    tab === "jugar" && !started && !intro && !overlay && !coaching && !bonus &&
    !prizePopupOpen && !nameModal && !phoneModal && !shopOpen && !walletOpen &&
    !settingsOpen && !bordyMenu && !levelGate && !modeOpen && !regionMode &&
    !quizMode && !rushOn && !practiceOn && !duelOn && !duelArrival && claimingKey === null;
  useEffect(() => {
    if (!libreParaGracias || graciasSeen() || !coachSeen()) return;
    const id = setTimeout(() => setGraciasOpen(true), 3000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libreParaGracias]);

  // Días con marca del jugador: decide qué anuncia Inicio. Primer reto →
  // "juégalo hoy y vuelve mañana"; volvió al día siguiente → "hoy ganas el
  // bono". Sin dato del servidor, el primer reto se deduce del dispositivo.
  useEffect(() => {
    if (!myId) return;
    let vivo = true;
    void getScoreDays(myId).then((d) => vivo && d && setScoreDays(d));
    void getPassInfo(myId).then((p) => vivo && setPass(p));
    return () => { vivo = false; };
  }, [myId]);
  const firstTimer = scoreDays ? scoreDays.length === 0 : daysPlayed === 0;
  const returnToday =
    !!scoreDays && scoreDays.length === 1 && scoreDays[0] === dateSeed(new Date(Date.now() - 86_400_000));
  const playedToday =
    state.solved || scoreDays?.[0] === day || (["easy", "medium", "hard"] as Difficulty[]).some((lv) => levelTouched(lv));

  // Tarjeta del pase en Inicio: la del jugador, o la vacía (solo el sello de
  // bienvenida) para quien aún no tiene marca. Completa, solo el día que se
  // completó.
  const passCard: PassInfo | null =
    pass ?? (firstTimer ? { stamps: 0, firstDay: null, expiresDay: null, stampedToday: false } : null);
  const showPassHome = !!passCard && !(passCard.stamps >= PASS_DAYS && !passCard.stampedToday);

  // El Ranking también lee `claimed` del contrato: mismo parche que en Perfil.
  const cycleView = useMemo(() => {
    if (!cycle) return null;
    const keys = new Set(claimedRows.map((p) => `${p.day}-${p.level}`));
    return {
      ...cycle,
      winners: cycle.winners.map((w) => (keys.has(`${cycle.day}-${w.level}`) ? { ...w, claimed: true } : w)),
    };
  }, [cycle, claimedRows]);

  // Ganadores del último día CERRADO (tab Ranking). El contrato es la fuente de
  // verdad, así que también dice si cada premio ya se reclamó.
  const loadCycle = useCallback(async () => {
    let c: LastCycle | null = null;
    try {
      c = await (await loadPayments()).getLastCycleWinners();
    } catch {
      return; // se deja el ciclo anterior en pantalla en vez de vaciarlo
    }
    setCycle(c);
    if (c) setWinnerNames(await getNamesFor(c.winners.map((w) => w.winner)));
  }, []);

  useEffect(() => { loadCycle(); }, [loadCycle]);

  async function handleClaim(day: number, lv: Difficulty) {
    const key = `${day}-${lv}`;
    setClaimingKey(key);
    setClaimNotice(null);
    // El `finally` es obligatorio ahora que hay un `import()` de por medio: si
    // el chunk no baja, sin él el botón se quedaría en "reclamando…" para
    // siempre y el jugador no podría reintentar su premio.
    let res: ClaimResult = "error";
    try {
      res = await (await loadPayments()).claimPrize(day, lv);
    } catch {
      res = "error";
    } finally {
      setClaimingKey(null);
    }
    if (res === "error" || res === "no_gas") {
      setClaimNotice({ text: res === "no_gas" ? tr.prizeClaimNoGas : tr.prizeClaimError, ok: false });
      return;
    }

    // Cobrado (o ya lo estaba): la fila pasa YA a "Reclamado", sin esperar a
    // que el RPC se ponga al día. Sale de `prizes` y entra en `claimedRows`,
    // que la sigue mostrando, bloqueada, en el mismo sitio.
    const row = prizes.find((p) => `${p.day}-${p.level}` === key) ?? { day, level: lv, amount: 0 };
    claimedKeysRef.current.add(key);
    const rows = [...claimedRows.filter((p) => `${p.day}-${p.level}` !== key), row];
    setClaimedRows(rows);
    writeClaimed(myId, rows);
    setPrizes((ps) => ps.filter((p) => `${p.day}-${p.level}` !== key));

    if (res === "ok") {
      setClaimNotice({ text: tr.prizeClaimedMsg, ok: true });
      sfxWin();
      setJustClaimed(key);
      setTimeout(() => setJustClaimed(null), 1200);
    }
    loadCycle();
  }

  // Mismo flujo que handleClaim, para un premio de la liga semanal.
  async function handleClaimWeekly(week: number, place: number) {
    const key = `w${week}-${place}`;
    setClaimingKey(key);
    setClaimNotice(null);
    let res: ClaimResult = "error";
    try {
      res = await (await loadPayments()).claimWeeklyPrize(week, place);
    } catch {
      res = "error";
    } finally {
      setClaimingKey(null);
    }
    if (res === "error" || res === "no_gas") {
      setClaimNotice({ text: res === "no_gas" ? tr.prizeClaimNoGas : tr.prizeClaimError, ok: false });
      return;
    }
    const row = weeklyPrizes.find((p) => p.week === week && p.place === place) ?? { week, place, amount: 0 };
    setWeeklyPrizes((ps) => ps.filter((p) => !(p.week === week && p.place === place)));
    setWeeklyClaimed((ps) => [...ps.filter((p) => !(p.week === week && p.place === place)), row]);
    if (res === "ok") {
      setClaimNotice({ text: tr.prizeClaimedMsg, ok: true });
      sfxWin();
      setJustClaimed(key);
      setTimeout(() => setJustClaimed(null), 1200);
    }
  }

  const statusByCountry = useMemo(() => {
    const m: Record<string, Status> = { [challenge.start]: "start", [challenge.end]: "end" };
    for (const item of state.chain) m[item.country] = item.quality;
    return m;
  }, [challenge, state.chain]);

  const nextHint = useMemo(() => nextHintCountry(state), [state]);

  async function startGame() {
    // Gate de identidad: fuera de MiniPay no se juega sin wallet/correo. En
    // MiniPay `myId` se auto-setea al cargar, así que esto no añade fricción.
    if (askAccount()) return;
    // Partida ya resuelta hoy: volver a la pantalla de victoria SIN reiniciar
    // el reloj ni tocar la partida guardada — pisarla con solved:false aquí
    // dejaba el día como "en curso" con la cadena ya ganadora.
    if (state.solved) {
      setStarted(true);
      return;
    }
    if (serverDay) {
      // El servidor abre (o retoma) la partida y revela el reto. Un nivel
      // extra o un reintento viajan con su pago (hash guardado al pagar).
      if (starting) return;
      setStarting(true);
      setStartError(null);
      const payKey = `frontle-paytx-${day}-${level}`;
      let payTx: string | null = null;
      try { payTx = localStorage.getItem(payKey); } catch {}
      let r = await startServerGame(myId, level, payTx);
      // Pago recién confirmado que el servidor aún no ve (o se cortó la red):
      // reintentar con el MISMO hash. Antes se tiraba y se volvía a cobrar.
      for (let i = 0; payTx && !r.ok && (r.error === "tx_not_found" || r.error === "network") && i < 3; i++) {
        await new Promise((res) => setTimeout(res, 2000));
        r = await startServerGame(myId, level, payTx);
      }
      setStarting(false);
      if (!r.ok) {
        if (payTx && (r.error === "tx_not_found" || r.error === "network")) {
          // El pago sigue guardado: al tocar Jugar otra vez se reintenta con
          // él (vale 2 h). Nunca se vuelve a mostrar el cobro por esto.
          setStartError(tr.serverGame.payPending);
        } else if (r.error === "payment_required" || r.error === "payment_used" || r.error.startsWith("tx_")) {
          try { localStorage.removeItem(payKey); } catch {}
          setGateError(null);
          setGateLow(false);
          setLevelGate({ kind: "pay", used: DIFFICULTIES.filter((lv) => lv === level || levelTouched(lv)) });
        } else {
          setStartError(tr.serverGame.startError);
        }
        return;
      }
      try { localStorage.removeItem(payKey); } catch {}
      const g = r.game;
      sessionRef.current = g.sessionId;
      challengeRef.current = g.challenge;
      pausesRef.current = [];
      solvedChainRef.current = null;
      setState({
        challenge: { ...g.challenge, path: shortestPath(g.challenge.start, g.challenge.end) ?? [], level },
        chain: [],
        solved: false,
      });
      // Retomar: el reloj sigue desde lo que el servidor ya contó. En partida
      // nueva arranca al acabar la entrada animada (el servidor no la cuenta):
      // hasta entonces `startRef` queda en el futuro y el reloj marca 0.
      startRef.current = Date.now() - g.elapsedMs + g.introLeftMs;
      pausedMsRef.current = 0;
      setElapsedMs(g.elapsedMs);
      setStarted(true);
      saveGame({ started: true, solved: false, chain: [] });
      // El foco (y el teclado) llega al acabar la entrada animada, no antes:
      // así el globo se ve entero. Sin entrada (partida retomada), al momento.
      if (g.introLeftMs >= 1500) {
        // Termina justo cuando arranca el reloj, y no se puede saltar: así
        // nadie gana tiempo por tocar antes.
        setIntroEndAt(startRef.current);
        setIntro(true);
      } else if (g.introLeftMs === 0 && g.elapsedMs < 1500) {
        // Servidor que aún cuenta desde que abre la partida: entrada saltable.
        setIntroEndAt(null);
        setIntro(true);
      } else {
        focusInput();
      }
      return;
    }
    startRef.current = Date.now();
    pausedMsRef.current = 0;
    setElapsedMs(0);
    setStarted(true);
    saveGame({ started: true, solved: false, chain: state.chain });
    setIntroEndAt(null);
    setIntro(true);
  }

  // Abre el teclado en el campo del reto. Con retardo: el <input> se monta en
  // el mismo render que activa la partida. En Android (MiniPay) el foco por
  // código sí abre el teclado porque el jugador ya tocó "Jugar".
  function focusInput() {
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function submitCountry(value: string) {
    if (state.solved || !started) return;
    // Partida empezada antes de que se supiera que no tiene teléfono verificado.
    if (phoneBlocked) {
      setPhoneStill(false);
      return setPhoneModal(true);
    }
    if (Date.now() - startRef.current - pausedMsRef.current < MIN_SUBMIT_MS) return;
    const canonical = resolveLocalized(value);
    const result = tryGuess(state, value, canonical);
    setMessage({
      text: tr.feedback(result.reason, {
        country: result.country ? cn(result.country) : undefined,
        end: cn(challenge.end),
        quality: result.quality,
        input: result.input,
      }),
      ok: result.ok,
    });
    // SFX según el resultado del intento
    if (!result.ok) sfxInvalid();
    else if (result.solved) sfxWin();
    else if (result.quality === "green") sfxGood();
    else if (result.quality === "yellow") sfxLateral();
    else if (result.quality === "red") sfxFar();
    // Bordy reacciona con el mismo criterio que el semáforo, para que
    // sonido, color de la ficha y mascota digan todos lo mismo.
    if (!result.ok) reactBordy("fallo");
    else if (result.solved) reactBordy(winMood(streak));
    else if (result.quality === "green") reactBordy(greenGuessMood(state.chain[state.chain.length - 1]?.quality));
    else if (result.quality === "yellow") reactBordy("desvio");
    else if (result.quality === "red") reactBordy("fallo");
    if (result.ok && result.country && result.quality) {
      const newChain = [...state.chain, { country: result.country, quality: result.quality }];
      const solved = result.solved;
      setState((prev) => ({ ...prev, chain: newChain, solved }));
      setShowNextSil(false);
      const finalMs = solved ? Math.max(0, Date.now() - startRef.current - pausedMsRef.current) : undefined;
      if (solved) solvedChainRef.current = newChain.map((c) => c.country);
      saveGame({ started: true, solved, chain: newChain, finalMs });
      if (solved) {
        setElapsedMs(finalMs!);
        // El confeti solo acompaña la victoria recién ganada, no la pantalla
        // resuelta al volver (restaurada o por cambio de tab).
        setJustWon(true);
        const score = newChain.length;
        if (best === null || score < best) {
          setBest(score);
          try { localStorage.setItem(bestKey, String(score)); } catch {}
        }
        // Liga v2: XP por nivel + estrellas + sin pistas + racha del día; lo
        // otorga el servidor al cerrar la partida, idempotente por (día, nivel).
        void closeDaily(score, finalMs!, letterHint !== null || showNextSil || showAllSil);
      }
    }
    setInput("");
    setSuggestions([]);
    inputRef.current?.focus();
  }

  // Arma el envío a los MIN_SUBMIT_MS de juego (descontando pausas). Cubre
  // también la partida restaurada tras un refresh: si ya pasó, arma al momento.
  useEffect(() => {
    if (!started || state.solved) {
      setArmed(false);
      return;
    }
    const left = MIN_SUBMIT_MS - (Date.now() - startRef.current - pausedMsRef.current);
    if (left <= 0) {
      setArmed(true);
      return;
    }
    setArmed(false);
    const id = setTimeout(() => setArmed(true), left);
    return () => clearTimeout(id);
  }, [started, state.solved]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Enter antes de los 2 s: no hace nada (el texto se queda en el campo).
    if (!armed) return;
    if (input.trim()) submitCountry(input);
  }

  // Envía la marca al ranking usando la DIRECCIÓN como identidad.
  function pushScore(addr: string, score: number, timeMs: number) {
    // Reto en el servidor: la marca la escribe `game` (finish) tras revalidar
    // la cadena y medir el tiempo con su reloj. El tiempo que se enseña pasa a
    // ser el del servidor, el mismo que verá el ranking.
    if (sessionRef.current) {
      const chain = solvedChainRef.current ?? state.chain.map((c) => c.country);
      return finishServerGame(sessionRef.current, chain, pausesRef.current, ipCountry, alias || undefined, usedHintsRef.current).then((r) => {
        finishXpRef.current = r.ok ? r.xp : 0;
        if (r.ok) {
          setReturnBonus(r.returnBonus);
          if (r.returnBonus === "granted") notifyCoinsChanged();
          if (r.pass?.eligible && typeof r.pass.stamps === "number") {
            const coins = Number(r.pass.coins) || 0;
            setPass({ stamps: r.pass.stamps, firstDay: r.pass.first_day ?? null, expiresDay: r.pass.expires_day ?? null, stampedToday: true });
            setPassJust({ coins });
            if (coins > 0) notifyCoinsChanged();
          }
          void getScoreDays(addr).then((d) => d && setScoreDays(d));
          setElapsedMs(r.timeMs);
          try {
            const raw = localStorage.getItem(gameKey);
            if (raw) localStorage.setItem(gameKey, JSON.stringify({ ...JSON.parse(raw), finalMs: r.timeMs }));
          } catch {}
        } else {
          setMessage({ text: tr.serverGame.finishError, ok: false });
        }
        return getDailyBoard(day, level, addr, RANK_TOP).then(setBoard);
      });
    }
    // Un tiempo 0 es imposible (resolver toma segundos): venía de partidas
    // auto-reparadas sin finalMs y contaminaba el ranking. No enviar.
    if (!(timeMs > 0)) return Promise.resolve();
    return submitScore({ day, countries: score, timeMs, countryCode: ipCountry, playerId: addr, level, name: alias || undefined })
      .then(() => getDailyBoard(day, level, addr, RANK_TOP).then(setBoard));
  }

  // Al resolver: si hay wallet (MiniPay), entra al ranking sin fricción.
  // Si no hay dirección aún, NO envía — el navegador verá el botón "Conectar".
  // Devuelve la dirección con la que se compitió (vacía si no hubo).
  async function enterRanking(score: number, timeMs: number): Promise<string> {
    // El try envuelve el `import()` además de la llamada: si el chunk no baja,
    // se comporta igual que "no hay dirección" y el jugador no entra al ranking,
    // en vez de romper el fin de partida con una excepción.
    const addr = myId || (await loadPayments().then((m) => m.getWalletAddress()).catch(() => "")) || "";
    if (!addr) return "";
    setMyId(addr);
    await pushScore(addr, score, timeMs);
    return addr;
  }

  // Cierre del reto diario, en orden: mandar la marca → otorgar el XP → leer
  // las dos posiciones. El orden importa: si se leyeran antes, el puesto del
  // día no incluiría esta marca y el de la liga no incluiría este XP, así que
  // la pantalla mostraría números viejos justo en el momento que más pesan.
  const usedHintsRef = useRef(false);
  const finishXpRef = useRef(0);
  async function closeDaily(score: number, timeMs: number, usedHints: boolean) {
    setWinStats({ loading: true, xp: 0, weekly: null, daily: null });
    setReturnBonus(null);
    setPassJust(null);
    try {
      // El XP lo otorga el servidor al cerrar la partida (`finish`): aquí solo
      // se lee lo que devolvió (estrellas incluidas, calculadas con la cadena).
      usedHintsRef.current = usedHints;
      finishXpRef.current = 0;
      const addr = await enterRanking(score, timeMs);
      const xp = finishXpRef.current;
      const [weekly, daily] = await Promise.all([
        getWeeklyStanding(),
        addr ? getMyDailyStanding(day, level, addr) : Promise.resolve(null),
      ]);
      setWinStats({ loading: false, xp, weekly, daily });
    } catch {
      // Ni el XP ni el ranking pueden romper la victoria: se cae al estado sin
      // datos y la win card simplemente no muestra el bloque.
      setWinStats(null);
    }
  }

  // Relectura sin otorgar XP: la victoria restaurada (recargar la página con
  // el reto ya resuelto) y el caso de conectar la billetera DESPUÉS de ganar.
  const refreshWinStats = useCallback(async (addr: string) => {
    if (!addr) return;
    setWinStats({ loading: true, xp: 0, weekly: null, daily: null });
    const [weekly, daily] = await Promise.all([
      getWeeklyStanding(),
      getMyDailyStanding(day, level, addr),
    ]);
    setWinStats({ loading: false, xp: 0, weekly, daily });
  }, [day, level]);

  // Victoria restaurada: al recargar con el reto ya resuelto no pasa por
  // `closeDaily`, así que el bloque se llena aquí (solo lectura, sin XP).
  useEffect(() => {
    if (state.solved && myId && winStats === null) void refreshWinStats(myId);
  }, [state.solved, myId, winStats, refreshWinStats]);

  // Navegador: el jugador conecta su wallet (abre prompt) para entrar al ranking.
  async function connectForRanking() {
    const addr = await loadPayments().then((m) => m.connectWallet()).catch(() => null);
    if (!addr) return;
    setHasWallet(true);
    setMyId(addr);
    if (state.solved) {
      await pushScore(addr, state.chain.length, elapsedMs);
      // Ya hay identidad: recién ahora existen puestos que mostrar.
      await refreshWinStats(addr);
    }
  }

  // Correo (Privy): PrivyIdentityBridge nos entrega la dirección de la wallet
  // embebida cuando Privy la crea. La tratamos igual que una wallet conectada.
  async function handlePrivyIdentity(addr: string) {
    if (!addr) return;
    setHasWallet(true);
    setMyId(addr);
    setViaEmail(true);
    if (state.solved) await pushScore(addr, state.chain.length, elapsedMs);
  }

  // Cerrar la sesión de correo. Privy borra su estado persistido (por eso el
  // usuario no vuelve a aparecer logueado al recargar); aquí soltamos lo que
  // era de esa cuenta: identidad, alias y premios ya cargados.
  //
  // El id anónimo del navegador (`frontle-player-id`) NO se toca: es del
  // dispositivo, no de la cuenta, y las partidas guardadas del día siguen
  // siendo válidas para quien entre después en este mismo navegador.
  function handleLogout() {
    requestLogout();
    setMyId("");
    setViaEmail(false);
    setAlias("");
    setAliasState("");
    setBalances(null);
    // Que el siguiente en entrar reciba el prompt de nombre en vez de heredar
    // el "ya se lo preguntamos" de la cuenta que se acaba de ir.
    try { localStorage.removeItem("frontle-name-asked"); } catch {}
    setWalletOpen(false);
  }

  // ¿El pago falló porque no alcanzaba el saldo? (ni para el precio, ni para
  // la comisión de red). Es el caso que dispara el deeplink de recarga.
  const isLowBalance = (res: PayResult) => res === "no_funds" || res === "no_gas";

  // Mensaje según el motivo del fallo (cancelado / sin saldo / otro).
  function payFailText(res: PayResult, price: number): string {
    if (res === "cancelled") return tr.payCancelled;
    if (res === "no_funds") return tr.payNoFunds(fmt(price));
    if (res === "no_gas") return tr.payNoGas;
    return tr.payFailed;
  }

  async function retry() {
    if (paying) return;
    setPaying("retry");
    setPayError(null);
    setPayLow(false);
    let res: PayResult = "error";
    try {
      res = await (await loadPayments()).requestPayment(PRICES.retry, "reintento del reto diario");
    } catch {
      res = "error"; // el chunk de pagos no bajó — ver la nota en buyHint
    } finally {
      setPaying(null);
    }
    if (res !== "success") {
      setPayError(payFailText(res, PRICES.retry));
      setPayLow(isLowBalance(res));
      return;
    }
    void loadPayments().then((m) => m.getDailyPot()).then((p) => p !== null && setPot(p)).catch(() => {}); // el pago subió el pot
    // El servidor abre la nueva partida solo con este pago (ver startGame).
    const retryTx = (await loadPayments().catch(() => null))?.lastPaymentHash();
    if (retryTx) try { localStorage.setItem(`frontle-paytx-${day}-${level}`, retryTx); } catch {}
    sessionRef.current = null;
    pausesRef.current = [];
    solvedChainRef.current = null;
    setState((prev) => ({ challenge: prev.challenge, chain: [], solved: false }));
    setMessage(null);
    setInput("");
    setSuggestions([]);
    setShowNextSil(false);
    setShowAllSil(false);
    setLetterHint(null);
    setHintFlash(null);
    setStarted(false); // vuelve a la pantalla de Play (cronómetro se reinicia al jugar)
    setElapsedMs(0);
    pausedMsRef.current = 0;
    setWinStats(null); // el reintento recalcula puestos al volver a resolver
    saveGame({ started: false, solved: false, chain: [] });
  }

  async function buyHint(kind: "initial" | "next" | "all") {
    if (paying) return;
    const price = kind === "all" ? PRICES.hintAll : kind === "initial" ? PRICES.hintInitial : PRICES.hintNext;
    setPaying(kind);
    setMessage({ text: tr.paying, ok: true });
    // La compra pausa el cronómetro. El overlay tapa el tablero mientras
    // tanto: sin él, iniciar un pago sería tiempo de análisis gratis.
    const pauseStart = Date.now();
    let res: PayResult = "error";
    try {
      res = await (await loadPayments()).requestPayment(price, `pista: ${kind}`);
    } catch {
      // `requestPayment` nunca lanza (captura dentro y devuelve PayResult), pero
      // el `import()` de delante sí puede si el chunk no baja. Sin este catch la
      // excepción se saltaba el `if (res !== "success")` de abajo y el jugador se
      // quedaba con "pagando…" fijo, sin mensaje y sin el desvío a recargar.
      res = "error";
    } finally {
      pausedMsRef.current += Date.now() - pauseStart;
      // Persistir la pausa: un refresh a mitad de partida no debe perderla.
      saveGame({ started: true, solved: false, chain: state.chain });
      setPaying(null);
    }
    if (res !== "success") {
      setMessage({ text: payFailText(res, price), ok: false });
      setPayLow(isLowBalance(res));
      return;
    }
    // Reto en el servidor: la pausa solo se descuenta con el pago que la causó.
    const hintTx = (await loadPayments().catch(() => null))?.lastPaymentHash();
    if (hintTx && sessionRef.current) {
      pausesRef.current = [...pausesRef.current, { tx: hintTx, ms: Date.now() - pauseStart }];
      saveGame({ started: true, solved: false, chain: state.chain });
    }
    setMessage(null);
    void loadPayments().then((m) => m.getDailyPot()).then((p) => p !== null && setPot(p)).catch(() => {}); // el pago subió el pot
    // Cada compra destapa una letra más del MISMO país; si el siguiente país
    // cambió, la cuenta empieza de nuevo.
    if (kind === "initial" && nextHint) {
      setLetterHint((prev) => (prev && prev.country === nextHint ? { country: nextHint, n: prev.n + 1 } : { country: nextHint, n: 1 }));
    }
    if (kind === "next") setShowNextSil(true);
    if (kind === "all") setShowAllSil(true);
    sfxHint();
    // Lo comprado se pinta arriba (letras) o en el mapa (siluetas): subir hasta
    // ahí y hacerlo brillar, para que el cambio se vea sin buscarlo.
    setHintFlash((f) => ({ n: (f?.n ?? 0) + 1, kind }));
    setTimeout(() => {
      const el = document.getElementById(kind === "initial" ? "letter-hint" : "game-map");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView({ block: kind === "initial" ? "start" : "center", behavior: reduce ? "auto" : "smooth" });
    }, 80);
    // Pedir una pista es el momento exacto de "estoy pensando" — el mood
    // existía en el rig (cabeza ladeada, ojos que barren) pero nadie lo
    // disparaba nunca, ni siquiera aquí en el desafío diario.
    reactBordy("pensando");
  }

  const startC = getCountry(challenge.start)!;
  const endC = getCountry(challenge.end)!;
  const guessCount = state.chain.length;
  const silhouettes = showNextSil && nextHint ? [nextHint] : [];
  // Pista de letra (ahorcado): las letras del siguiente país, destapadas de
  // izquierda a derecha. Espacios y signos se ven siempre; no cuentan.
  const hintChars = nextHint ? Array.from(cn(nextHint).toLocaleUpperCase(locale)) : [];
  const isLetter = (ch: string) => ch.toLocaleLowerCase(locale) !== ch.toLocaleUpperCase(locale);
  const hintLetters = hintChars.filter(isLetter).length;
  const lettersShown = letterHint && letterHint.country === nextHint ? Math.min(letterHint.n, hintLetters) : 0;
  const panel = "panel";

  return (
    <main className="relative min-h-dvh bg-ambient text-white flex flex-col items-center overflow-hidden">
      {/* Modo navidad (1-dic → 10-ene): nieve detrás del contenido. */}
      <Nieve />
      {/* Splash de 2 s al entrar (solo en temporada, una vez por sesión). */}
      <SplashNavidad greeting={tr.navidad.splash} />
      {/* Privy: provider + puente de la wallet embebida + oyente del login.
          Sin UI, cargado aparte, y nunca dentro de MiniPay. */}
      {privyActive && (
        <PrivyGate onIdentity={handlePrivyIdentity} onWelcomeBonus={(a) => setBonus(a)} />
      )}

      {/* Header fijo: logo + racha + monedas + ajustes + wallet */}
      <header className="app-header fixed top-0 inset-x-0 z-30 flex items-center gap-1 px-2.5 bg-base/85 backdrop-blur-md border-b border-lavender/15">
        {/* En navegador el logo vuelve a la landing. Va a `/inicio` y no a `/`:
            tras pulsar Jugar queda la cookie `frontle-jugar` y el proxy ya no
            reescribe `/`, así que `/` devolvería al juego. En MiniPay no hay
            landing (regla del listing): ahí el logo sigue siendo texto. */}
        {mpChecked && !inMiniPay ? (
          <a href="/inicio" className="font-display text-lg font-bold tracking-tight prism-text shrink-0">FRONTLE</a>
        ) : (
          <span className="font-display text-lg font-bold tracking-tight prism-text shrink-0">FRONTLE</span>
        )}
        <div className="flex-1" />
        {/* El premio del día ya NO va en la barra: vive en el tab Ranking. */}
        {/* Racha: solo si la tiene (≥1). Indicador, no botón. */}
        {streak > 0 && (
          <span className="shrink-0 flex items-center gap-0.5 rounded-full bg-white/5 border border-lavender/25 px-2 py-1 text-[11px] font-bold text-white whitespace-nowrap" aria-label={`${streak} ${tr.home.streak}`}>
            <Ico name="streak" emoji="🔥" size={15} className="ico-flicker" /><span className="tabular-nums">{streak}</span>
          </span>
        )}
        {/* Monedas: tap → abre la tienda. Solo cuando hay identidad (saldo cargado). */}
        {coinBalance !== null && (
          <button
            onClick={() => setShopOpen(true)}
            aria-label={tr.coins.shop}
            className="hit-44 shrink-0 flex items-center gap-0.5 rounded-full bg-gold/12 border border-gold/35 px-2 py-1 text-[11px] font-bold text-gold whitespace-nowrap active:scale-95 transition"
          >
            <Ico name="coin" emoji="🪙" size={15} /><span className="tabular-nums">{coinBalance}</span>
          </button>
        )}
        {/* Un solo botón de ajustes agrupa idioma + audio (música y efectos):
            a 360px no caben 3 controles sueltos de 44px, y así los efectos
            (que solo vivían en Perfil) quedan también a un tap del header. */}
        <button
          onClick={() => setSettingsOpen(true)}
          aria-label={tr.a11y.settings}
          className="shrink-0 w-11 h-11 flex items-center justify-center rounded-full bg-white/5 border border-lavender/25 text-base active:scale-90 transition"
        >
          <Ico name="gear" emoji="⚙️" size={22} />
        </button>
        {/* A 360px (el mínimo de MiniPay) la cabecera va justa: el resto de piezas
            son shrink-0 y es este chip el que cede, truncando el alias. Sin esto
            el chip se salía del viewport y aplastaba el botón de ajustes. */}
        <button
          onClick={() => setWalletOpen(true)}
          className="min-w-0 min-h-11 truncate rounded-full bg-white/5 border border-lavender/25 px-2.5 text-xs font-semibold text-white active:scale-95 transition"
        >
          {alias || (myId ? shortId(myId) : tr.walletSheet.signIn)}
        </button>
      </header>

      {/* Contenido del tab activo. El key={tab} remonta el contenedor al
          cambiar de tab para que el contenido entre con fade + slide corto
          (los hijos ya se desmontan por el render condicional por tab). */}
      <div key={tab} className={`app-content tab-fade relative z-10 w-full max-w-md flex flex-col gap-4 px-4 ${!overlay && !(tab === "jugar" && !started) ? "con-fab" : ""}`}>
        {/* Modo Regiones activo: pantalla autocontenida (gratis, sin pot) */}
        {/* Modo Duelos activo: pantalla autocontenida (gratis, sin pot) */}
        {tab === "modos" && duelOn && (
          <DuelsGame
            locale={locale}
            playerId={myId}
            onExit={() => { setDuelOn(false); setDuelCode(null); }}
            reactBordy={reactBordy}
            initialCode={duelCode}
            onCodeConsumed={() => setDuelCode(null)}
            onAskName={() => { setNameDraft(""); setNameModal(true); }}
            onSignIn={inMiniPay ? undefined : () => setWalletOpen(true)}
          />
        )}

        {tab === "modos" && !duelOn && regionMode && (
          <RegionGame regionId={regionMode} locale={locale} onExit={() => setRegionMode(null)} reactBordy={reactBordy} coachSignal={coachSignal} dailyStreak={streak} />
        )}

        {/* Modo quiz activo (bandera/contorno): pantalla autocontenida */}
        {tab === "modos" && !duelOn && !regionMode && quizMode && (
          <CountryQuizGame mode={quizMode} locale={locale} onExit={() => setQuizMode(null)} reactBordy={reactBordy} coachSignal={coachSignal} dailyStreak={streak} />
        )}

        {/* Flag Rush: pantalla autocontenida, como el quiz */}
        {tab === "modos" && !duelOn && !regionMode && !quizMode && rushOn && (
          <FlagRushGame locale={locale} onExit={() => setRushOn(false)} reactBordy={reactBordy} />
        )}

        {tab === "jugar" && (
          <>
        {/* Bordy anfitrión (REDISEÑO-HOME): presenta el reto con la racha en
            su propia frase, arriba del todo — reemplaza el viejo strip
            racha+nivel. Mockup: docs/design/home-v4.html §1-2.
            Ahora también abre el menú de Bordy (David: "quitemos a bordy
            del home, el de la esquina inferior derecha, ya que lo
            agregamos en el cartel del reto diario") — el FAB flotante
            queda oculto exactamente mientras este bloque está en pantalla
            (ver más abajo), así que este es el único Bordy del Home y
            necesita hacer su trabajo: saludar Y abrir tutorial/tienda/
            perfil/soporte. Por eso varias de sus frases invitan a
            tocarlo. */}
        {!started && (
          <div className="est-stagger flex flex-col gap-2 pt-2">
            {/* Bordy y su burbuja son DOS botones hermanos, no uno anidado
                dentro del otro (HTML inválido) — los dos abren el mismo menú,
                así que para el jugador se comporta igual que antes. */}
            <div className="flex items-start gap-2.5">
              <button
                type="button"
                onClick={() => setBordyMenu(true)}
                aria-label={tr.bordyMenu.open}
                className="flex-none active:scale-95 transition"
              >
                <Bordy mood="idle" float className="w-[58px] h-[68px]" imgClassName="drop-shadow-xl" />
              </button>
              {/* Lo que dice Bordy depende de a quién le habla: a quien nunca
                  resolvió un reto, QUÉ ES Frontle; a quien ya juega, su saludo
                  de siempre. Así la explicación no le cuesta altura al
                  veterano — es el mismo bloque diciendo otra cosa. */}
              <button
                type="button"
                onClick={() => setBordyMenu(true)}
                aria-label={tr.bordyMenu.open}
                className="bordy-bubble brutal-sm flex-1 rounded-2xl bg-surface px-3.5 py-2.5 text-left text-[13px] leading-snug text-neutral-100 active:scale-[0.98] transition"
              >
                {daysPlayed === 0
                  ? tr.homeIntro.whatIs
                  : streak > 0 ? tr.dailyHero.bordyStreak(streak) : navidad ? tr.navidad.greeting : bordyQuip}
              </button>
            </div>

            {/* Los tres pasos. Es el RESUMEN, no el tutorial: el recorrido
                completo con tablero animado sigue siendo BordyTutorial.
                Solo para quien nunca resolvió un reto: el veterano los tiene
                en la pestaña Modos (sección Aprender) y aquí no le ocupan. */}
            {daysPlayed === 0 && (
            <div className="panel overflow-hidden">
              <button
                type="button"
                onClick={toggleHowTo}
                aria-expanded={howToOpen}
                className="flex min-h-11 w-full items-center gap-2 px-3.5 py-2.5 text-left font-display text-[13px] font-semibold text-white"
              >
                <Ico name="compass" emoji="🧭" size={18} /> {tr.homeIntro.howTitle}
                <span aria-hidden className={`ml-auto text-xs text-lavender transition-transform ${howToOpen ? "rotate-90" : ""}`}>▸</span>
              </button>
              {howToOpen && (
                <ol className="flex flex-col gap-2 px-3.5 pb-3">
                  {tr.homeIntro.steps.map((paso, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-xs leading-snug text-neutral-300">
                      <span className="est-num flex h-5 w-5 flex-none items-center justify-center rounded-md bg-gold font-display text-[11px] font-bold text-deep">{i + 1}</span>
                      <span>{paso}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            )}
          </div>
        )}

        {/* ---- Pre-juego: hero del reto diario + modos gratis (REDISEÑO-HOME) ----
            Colapsa lo que antes eran 3 pantallas (modos → nivel → reto) en
            una sola: el hero YA es el selector de nivel — tocar una
            dificultad no navega a otra vista, solo cambia `level` (el mismo
            cambio que ya disparaba dailyChallenge/ranking/mejor marca por
            nivel, sin tocar esa lógica). El reto queda sellado (cartas "?")
            hasta pulsar Jugar. Mockup: docs/design/home-v4.html. */}
        {!started && (
          <div className="est-stagger flex flex-col gap-3">
            {/* Te retaron a un duelo: el aviso va arriba de todo, porque Inicio
                es por donde entra casi todo el mundo (y Flag Rush se abre desde
                aquí sin pasar por la lista de Modos). Abre Duelos en Pendientes. */}
            {duelsPending > 0 && (
              <button
                onClick={() => { setTab("modos"); setDuelOn(true); }}
                className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex items-stretch text-left"
              >
                <span className="w-[64px] shrink-0 flex items-center justify-center text-3xl" style={{ background: "linear-gradient(160deg, #3b1d5e, #1e0f33)" }} aria-hidden>
                  ⚔️
                </span>
                <span className="flex-1 min-w-0 flex flex-col justify-center gap-0.5 px-3 py-2.5">
                  <span className="font-display font-bold text-white text-sm leading-tight">{tr.duels.inboxTitle(duelFrom, duelsPending)}</span>
                  <span className="text-[11px] text-neutral-300">{tr.duels.inboxSub}</span>
                </span>
                <span className="self-center mr-3 shrink-0 rounded-xl bg-gold px-3 py-1.5 text-xs font-black text-surface">{tr.duels.inboxCta}</span>
              </button>
            )}
            {/* Zona destacada: el reto del día y Flag Rush, los dos modos que
                más se juegan. Apilados o en carrusel según la prueba. */}
            <FeaturedZone label={tr.hub.featured} mode={firstTimer ? "apilado" : destacado} slideLabels={firstTimer ? [tr.daily] : [tr.daily, tr.rush.title]}>
            {/* Héroe: violeta de marca sólido, neo-brutalista */}
            <div className={`brutal h-full rounded-2xl bg-[#6c2bd9] p-4 relative overflow-hidden ${firstTimer || returnToday ? "reto-brillo" : ""}`}>
              {/* Jugador nuevo o que vuelve al día siguiente: el reto se anuncia
                  con su gancho (bono de regreso, 0039) antes que todo lo demás. */}
              {(firstTimer || returnToday) && (
                <p className="reto-cinta mb-2.5 inline-block rounded-lg bg-gold px-2.5 py-1 font-display text-[13px] font-black text-deep">
                  {firstTimer ? tr.retorno.heroNew : tr.retorno.heroReturn(RETURN_BONUS_COINS)}
                </p>
              )}
              {/* Título + reloj: el reto del día es LA acción de esta pantalla,
                  así que el cierre va arriba, vivo, y no perdido en una fila. */}
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-black leading-tight text-white">{tr.daily}</h2>
                <span
                  className="flex flex-none items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1 font-mono text-xs font-bold text-white tabular-nums"
                  aria-label={tr.dailyHero.closesIn(countdown)}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
                  {countdown}
                </span>
              </div>

              {/* El reto sigue sellado aquí: los dos países se descubren al
                  entrar, con el globo de ChallengeIntro. */}

              {/* Los dos premios en juego, protagonistas: el del día (lo que le
                  toca a cada nivel va abajo, en su botón) y el de la semana, que
                  se gana sumando partidas. Tocar el semanal abre la liga. */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-black/25 px-2 py-3 text-center">
                  <span className="block text-[11px] font-bold uppercase leading-tight tracking-wider text-white/75">{tr.dailyHero.potLabel}</span>
                  <span className="est-pot block font-display text-[26px] font-black leading-none text-gold tabular-nums mt-1.5">{pot !== null ? pot.toFixed(2) : "···"}</span>
                  <span className="block text-[10px] font-bold text-white/60 mt-1">USDT</span>
                </div>
                <button
                  type="button"
                  onClick={() => { setRankTab("weekly"); setTab("ranking"); }}
                  className="rounded-xl bg-black/25 px-2 py-3 text-center active:scale-[0.98] transition"
                >
                  <span className="block text-[11px] font-bold uppercase leading-tight tracking-wider text-white/75">{tr.dailyHero.weekPotLabel}</span>
                  <span className="est-pot block font-display text-[26px] font-black leading-none text-gold tabular-nums mt-1.5">{weeklyPot !== null ? weeklyPot.toFixed(2) : "···"}</span>
                  <span className="block text-[10px] font-bold text-white/60 mt-1">USDT</span>
                </button>
              </div>

              {/* Dificultad: cada botón con su propio pot — elegir nivel es elegir premio */}
              <div className="mt-2.5 flex gap-1.5">
                {(["easy", "medium", "hard"] as Difficulty[]).map((lv) => {
                  const META: Record<Difficulty, { icon: string; name: "sprout" | "bolt" | "skull" }> = { easy: { icon: "🌱", name: "sprout" }, medium: { icon: "⚡", name: "bolt" }, hard: { icon: "💀", name: "skull" } };
                  const on = level === lv;
                  const lvPot = pot !== null ? (pot * BASE_SHARE[lv]) / 100 : null;
                  return (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setLevel(lv)}
                      aria-pressed={on}
                      className={`brutal-shadow brutal-press flex-1 rounded-xl border-2 py-1.5 text-center font-display transition ${
                        on ? "bg-gold text-deep" : "bg-black/25 text-white"
                      }`}
                      style={{ borderColor: on ? "var(--deep)" : "rgba(13,4,32,0.5)" }}
                    >
                      <span className="block text-[13px] font-semibold leading-tight"><Ico name={META[lv].name} emoji={META[lv].icon} size={15} /> {tr.levels[lv]}</span>
                      <span className="block font-mono text-xs font-bold tabular-nums">{lvPot !== null ? fmt(lvPot) : "···"}</span>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={openPregame}
                disabled={starting}
                className={`brutal brutal-press mt-3 w-full rounded-xl bg-gold py-3.5 font-display text-lg font-black text-deep ${starting ? "animate-pulse" : ""} ${(firstTimer || returnToday) && !starting ? "reto-cta text-xl" : ""}`}
              >
                {starting ? <Ico name="hourglass" emoji="⏳" size={24} className="ico-float" /> : firstTimer ? tr.retorno.playFirst : tr.play}
              </button>
              {firstTimer && !starting && (
                <p className="mt-2 text-center text-xs font-bold text-white">{tr.retorno.heroNewHook(RETURN_BONUS_COINS)}</p>
              )}
              {startError && <p className="mt-1.5 text-center text-[11px] text-rose-300">{startError}</p>}
              {/* Zero-click connect: dentro de MiniPay la wallet llega sola vía el
                  auto-connect del mount; enseñar "Conectar" ahí está prohibido,
                  incluso en el instante en que `myId` aún no se resolvió. */}
              {!myId && ((hasWallet && !inMiniPay) || privyActive) && (
                <div className="mt-2 flex flex-col items-center gap-2">
                  {/* Antes decía "Para el ranking y las pistas", como si la cuenta fuera
                      opcional; sin ella el reto no se puede jugar. */}
                  <p className="text-center text-[11px] text-white/80">{tr.walletSheet.needDailyShort}</p>
                  <div className="flex items-center gap-2">
                    {hasWallet && !inMiniPay && (
                      <button
                        onClick={connectForRanking}
                        className="brutal-sm brutal-press rounded-xl bg-[#34d399] px-4 py-2 text-xs font-bold text-[#053b27]"
                      >
                        {tr.connectWallet}
                      </button>
                    )}
                    {privyActive && (
                      <EmailLoginButton
                        label={tr.emailLogin}
                        className="brutal-sm brutal-press rounded-xl bg-[#38bdf8] px-4 py-2 text-xs font-bold text-[#082f49]"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
            {/* El nuevo ve solo el reto: Flag Rush aparece desde su segundo día. */}
            {!firstTimer && <FlagRushHero tr={tr} locale={locale} onPlay={() => { setTab("modos"); setRushOn(true); }} />}
            </FeaturedZone>

            {/* Pase de bienvenida: la tarjeta de sellos, justo debajo del reto. */}
            {showPassHome && passCard && <WelcomePassCard tr={tr} pass={passCard} daysLeft={passDaysLeft(passCard)} />}

            {/* Cierre de los rankings: los dos relojes que mueven la competencia,
                cada uno con su premio. Tocar una fila abre ese ranking. */}
            <section className="panel overflow-hidden">
              <h3 className="est-cardtitle px-3.5 pt-3 pb-1 text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">
                {tr.hub.closings}
              </h3>
              {(["daily", "weekly"] as const).map((rt) => {
                // El reloj semanal sale de Date.now(): hasta que el efecto del
                // countdown corre no se pinta, para no romper la hidratación.
                const clock = rt === "daily" ? countdown : countdown === "--:--:--" ? "···" : fmtWeekClose(msToWeekClose());
                return (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => { setRankTab(rt); setTab("ranking"); }}
                    className={`flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-white/5 transition ${rt === "weekly" ? "border-t border-lavender/15" : ""}`}
                  >
                    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-white/5 text-xl" aria-hidden>
                      {rt === "daily" ? <Ico name="calendar" emoji="📅" size={28} /> : <Ico name="trophy" emoji="⚡" size={28} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-display text-sm font-bold leading-tight text-white">
                        {rt === "daily" ? tr.hub.dailyRanking : tr.hub.weeklyLeague}
                        {rt === "daily" && board.me && (
                          <span className="rounded-full bg-gold/15 px-1.5 py-0.5 text-[11px] font-bold text-gold tabular-nums">#{board.me.rank}</span>
                        )}
                      </span>
                      <span className="block font-mono text-[11px] text-neutral-300 tabular-nums"><Ico name="clock" emoji="🕒" size={12} /> {tr.dailyHero.closesIn(clock)}</span>
                    </span>
                    {/* Cada cierre con su premio. */}
                    <span className="flex-none text-right">
                      <span className="block text-[11px] uppercase tracking-wider text-neutral-400">{rt === "daily" ? tr.rankTabs.dailyPrize : tr.rankTabs.weeklyPrize}</span>
                      <span className="block font-display text-base font-black leading-tight text-gold tabular-nums">
                        {(rt === "daily" ? pot : weeklyPot) !== null ? fmt((rt === "daily" ? pot : weeklyPot)!) : "···"}
                      </span>
                    </span>
                    <span aria-hidden className="flex-none text-lg text-lavender">›</span>
                  </button>
                );
              })}
            </section>

            {/* Los demás modos viven en su propia pestaña: aquí solo la puerta. */}
            <button
              type="button"
              onClick={() => setTab("modos")}
              className="panel flex items-center gap-3 px-3.5 py-3 text-left active:scale-[0.98] transition"
            >
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-white/5 text-xl" aria-hidden><Ico name="modes" emoji="🎮" size={28} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-sm font-bold leading-tight text-white">{tr.hub.modesTitle}</span>
                <span className="block truncate text-[11px] text-neutral-300">{tr.hub.modesSub}</span>
              </span>
              <span aria-hidden className="flex-none text-lg text-lavender">›</span>
            </button>
          </div>
        )}

        {/* Recordatorio del reto MIENTRAS se juega (ya no está sellado: el
            hero pre-juego, que sí lo sella, desaparece al iniciar). */}
        {started && (
        <section className={`${panel} p-3`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 flex flex-col items-center text-center">
              <Flag code={startC.code} size={46} />
              <div className="text-sm font-semibold mt-1 text-cyan-300">{cn(challenge.start)}</div>
            </div>
            <div className="text-2xl text-neutral-400">→</div>
            <div className="flex-1 flex flex-col items-center text-center">
              <Flag code={endC.code} size={46} />
              <div className="text-sm font-semibold mt-1 text-fuchsia-300">{cn(challenge.end)}</div>
            </div>
          </div>
          <p className="text-center text-xs text-neutral-300 mt-2">
            {tr.optimal(challenge.optimal)}
            {levelPot !== null && <span className="text-amber-300/80"> · {tr.levelPrize(fmt(levelPot))}</span>}
          </p>
        </section>
        )}

        {/* Cronómetro (visible al jugar; congelado en 00:00 durante el coach) */}
        {(started || coaching) && (
          <p className="text-center -my-2">
            <span id="game-timer" className="inline-block text-lg font-mono font-bold bg-surface/60 border border-lavender/20 rounded-full px-4 py-1 tabular-nums">
              🕒 {formatTime(coaching ? 0 : elapsedMs)}
            </span>
          </p>
        )}

        {/* Pista de letra comprada: arriba, antes del mapa, para que se vea sin
            buscarla. Tipo ahorcado: cada compra destapa una letra más. */}
        {started && !state.solved && lettersShown > 0 && (
          <div id="letter-hint" className="brutal-sm relative scroll-mt-3 rounded-2xl bg-surface px-3 py-2.5 text-center" role="status" aria-label={`${tr.challenge.letterTitle}: ${hintChars.map((ch, k) => (!isLetter(ch) || hintChars.slice(0, k + 1).filter(isLetter).length <= lettersShown ? ch : "_")).join(" ")}`}>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gold">🔤 {tr.challenge.letterTitle}</p>
            <div className="mt-1.5 flex flex-wrap items-end justify-center gap-1" aria-hidden>
              {hintChars.map((ch, k) => {
                if (ch === " ") return <span key={k} className="w-2.5" />;
                if (!isLetter(ch)) return <span key={k} className="pb-1 font-display text-lg font-black text-white">{ch}</span>;
                const order = hintChars.slice(0, k + 1).filter(isLetter).length;
                const open = order <= lettersShown;
                return (
                  <span
                    key={`${k}-${open}`}
                    className={`flex h-9 w-7 items-center justify-center rounded-md border-2 font-display text-lg font-black ${
                      open ? "letter-flip border-deep bg-gold text-deep" : "border-lavender/35 bg-black/25 text-transparent"
                    }`}
                  >
                    {open ? ch : "·"}
                  </span>
                );
              })}
            </div>
            {hintFlash?.kind === "initial" && (
              <span key={hintFlash.n} aria-hidden className="hint-flash pointer-events-none absolute inset-0 rounded-2xl" />
            )}
          </div>
        )}

        {/* Pago en curso. Antes solo cubría las PISTAS (`started && !solved`),
            así que el reintento —que se compra desde la pantalla de victoria,
            con el reto ya resuelto— se quedaba sin aviso: solo el ⏳ del
            botón. Ahora tapa cualquier pago del reto.
            El bloque del cronómetro sigue siendo exclusivo de la partida en
            curso: ahí tapar el tablero es parte del trato (con el mapa a la
            vista, la espera sería análisis gratis) y hay que mostrar que el
            reloj quedó en pausa. Resuelto ya no hay reloj que pausar. */}
        {paying !== null && (
          <TxOverlay label={tr.paying} note={started && !state.solved ? tr.payTimerPaused : undefined}>
            {started && !state.solved && (
              <span className="text-lg font-mono font-bold tabular-nums text-white">
                ⏸️ 🕒 {formatTime(elapsedMs)}
              </span>
            )}
          </TxOverlay>
        )}

        {/* Mapa de la partida. El botón de Jugar ya no vive aquí — está en
            el hero, arriba (REDISEÑO-HOME). Durante el coach: mapa vacío
            (sin países) para no dar ventaja. */}
        {(started || coaching) && (
          <div id="game-map" className="relative rounded-2xl">
          <WorldMap
            statusByCountry={coaching ? {} : statusByCountry}
            loadingLabel={tr.loadingMap}
            silhouettes={coaching ? [] : silhouettes}
            showAllOutlines={!coaching && showAllSil}
            resetKey={`${challenge.start}->${challenge.end}`}
            controls={tr.a11y}
          />
          {hintFlash && hintFlash.kind !== "initial" && (
            <span key={hintFlash.n} aria-hidden className="hint-flash pointer-events-none absolute inset-0 z-10 rounded-2xl" />
          )}
          </div>
        )}

        {/* Juego (solo al jugar) */}
        {(started || coaching) && (
          <>
            <div className="flex items-center justify-center -mt-2">
              <div className="flex items-center gap-3 text-[11px] text-white bg-surface/70 backdrop-blur-sm rounded-full px-3 py-1.5 border border-lavender/20">
                <Legend color={STATUS_COLORS.start} label={tr.legend.origin} />
                <Legend color={STATUS_COLORS.end} label={tr.legend.destination} />
                <Legend color={STATUS_COLORS.green} label={tr.legend.good} />
                <Legend color={STATUS_COLORS.yellow} label={tr.legend.lateral} />
                <Legend color={STATUS_COLORS.red} label={tr.legend.far} />
              </div>
            </div>

            {/* Chips de la ruta: ocultos durante el coach (no revelar el reto) */}
            {!coaching && (
              <section className="flex flex-wrap justify-center gap-2">
                <CountryChip code={startC.code} name={cn(challenge.start)} kind="start" />
                {state.chain.map((item) => (
                  <CountryChip key={item.country} code={getCountry(item.country)!.code} name={cn(item.country)} kind={item.quality} />
                ))}
                <CountryChip code={endC.code} name={cn(challenge.end)} kind="end" />
              </section>
            )}

            {state.solved ? (
              <WinCard
                tr={tr}
                confetti={justWon}
                guesses={guessCount}
                optimal={challenge.optimal}
                timeMs={elapsedMs}
                chain={[challenge.start, ...state.chain.map((c) => c.country), challenge.end]}
                squares={["start", ...state.chain.map((c) => c.quality), "end"]}
                levelLabel={tr.levels[level]}
                onRetry={retry}
                retryPrice={PRICES.retry}
                retryBusy={paying === "retry"}
                payError={payError}
                showDeposit={payLow && inMiniPay}
                onHome={() => { setStarted(false); setPayError(null); setPayLow(false); }}
                hasWallet={hasWallet}
                inRanking={!!myId}
                inMiniPay={inMiniPay}
                onConnect={connectForRanking}
                winStats={winStats}
                returnBonus={returnBonus}
                passSlot={passJust && pass ? (
                  <WelcomePassCard tr={tr} pass={pass} justStamped coinsEarned={passJust.coins} daysLeft={passDaysLeft(pass)} />
                ) : null}
                panel={panel}
                fmt={fmt}
              />
            ) : (
              <section className="relative flex flex-col gap-3">
                <div
                  className={typing ? "fixed inset-x-0 z-40 border-t-2 border-deep bg-base/95 px-4 pb-2 pt-2 backdrop-blur-md" : "relative"}
                  style={typing ? { bottom: kbInset } : undefined}
                >
                <div className={typing ? "relative mx-auto flex max-w-md flex-col gap-2" : "contents"}>
                {typing && message && (
                  <p className={`text-center text-sm ${message.ok ? "text-emerald-400" : "text-rose-400"}`} role="status">{message.text}</p>
                )}
                <form id="game-input" onSubmit={handleSubmit} className="flex gap-2">
                  <input
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onFocus={onInputFocus}
                    onBlur={onInputBlur}
                    placeholder={tr.placeholder}
                    autoComplete="off"
                    autoCapitalize="off"
                    enterKeyHint="send"
                    className="flex-1 rounded-xl bg-base border border-lavender/30 px-4 py-3 text-base text-white outline-none focus:border-gold/70 transition"
                  />
                  <button type="submit" disabled={!armed} onPointerDown={keepFocus} onMouseDown={keepFocus} className="brutal-sm brutal-press rounded-xl bg-gold px-5 py-3 font-bold text-surface disabled:opacity-40 transition-opacity">OK</button>
                </form>

                {suggestions.length > 0 && (
                  <ul className={`absolute z-20 w-full rounded-xl bg-surface border border-lavender/30 overflow-hidden shadow-2xl ${typing ? "bottom-full mb-2" : "top-14"}`}>
                    {/* Con el teclado abierto, 3 como máximo: más taparía el mapa. */}
                    {(typing ? suggestions.slice(0, 3) : suggestions).map((s) => (
                      <li key={s}>
                        {/* Antes de los 2 s la sugerencia solo rellena el campo (se puede ir
                            armando la respuesta); después la envía como siempre. */}
                        <button
                          type="button"
                          onPointerDown={keepFocus}
                          onMouseDown={keepFocus}
                          onClick={() => {
                            if (armed) return submitCountry(s);
                            setInput(cn(s));
                            setSuggestions([]);
                            inputRef.current?.focus();
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-white/10 flex items-center gap-2"
                        >
                          <Flag code={getCountry(s)!.code} size={22} />
                          <span>{cn(s)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                </div>
                </div>

                {!typing && message && (
                  <p className={`text-center text-sm ${message.ok ? "text-emerald-400" : "text-rose-400"}`}>{message.text}</p>
                )}

                {/* Pista impagable por saldo: salida a la pantalla de recarga */}
                {payLow && inMiniPay && (
                  <div className="flex flex-col">
                    <DepositButton label={tr.deposit} />
                    <p className="text-[10px] text-neutral-400 text-center mt-1.5">{tr.usdtOnly}</p>
                  </div>
                )}

                <div id="hints-panel" className={`${panel} p-3`}>
                  <p className="text-[10px] uppercase tracking-widest text-neutral-300 mb-2 text-center">{tr.hintsTitle}</p>
                  {/* Tres fichas iguales: icono, nombre corto y precio. La de
                      letra se puede comprar varias veces (una letra cada vez)
                      hasta destapar el nombre entero. */}
                  {/* La letra comprada, también aquí junto a los botones: así
                      se ve sin tener que subir. */}
                  {lettersShown > 0 && (
                    <div
                      key={`mini-${lettersShown}`}
                      className="hint-flash mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-black/25 px-2 py-1.5"
                      aria-hidden
                    >
                      <span className="text-sm">🔤</span>
                      <span className="font-display text-base font-black tracking-[0.18em] text-gold">
                        {hintChars.map((ch, k) => (ch === " " ? "\u2003" : !isLetter(ch) || hintChars.slice(0, k + 1).filter(isLetter).length <= lettersShown ? ch : "_")).join("")}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    <HintButton icon="🔤" active={hintLetters > 0 && lettersShown >= hintLetters} busy={paying === "initial"} locked={paying !== null && paying !== "initial"} onClick={() => buyHint("initial")} label={lettersShown > 0 ? tr.challenge.hintLetterMore : tr.challenge.hintLetter} title={tr.hintInitial} price={PRICES.hintInitial} fmt={fmt} />
                    <HintButton icon="🗺️" active={showNextSil} busy={paying === "next"} locked={paying !== null && paying !== "next"} onClick={() => buyHint("next")} label={tr.challenge.hintNext} title={tr.hintSilhouetteNext} price={PRICES.hintNext} fmt={fmt} />
                    <HintButton icon="🌍" active={showAllSil} busy={paying === "all"} locked={paying !== null && paying !== "all"} onClick={() => buyHint("all")} label={tr.challenge.hintAll} title={tr.hintSilhouetteAll} price={PRICES.hintAll} fmt={fmt} />
                  </div>
                  {!hasWallet && (
                    <p className="text-center text-xs text-amber-300/90 mt-2">{tr.noWallet}</p>
                  )}
                </div>

                <p className="text-center text-xs text-neutral-300">{tr.used(guessCount)} · {tr.free}</p>

                {/* Aire para que, con el teclado abierto, la página pueda subir
                    hasta dejar el reloj y el mapa arriba. Va AL FINAL: antes iba
                    encima de las pistas y las empujaba media pantalla abajo. */}
                {typing && <div aria-hidden style={{ height: "62vh" }} />}
              </section>
            )}
          </>
        )}

          </>
        )}

        {/* ---------- TAB RANKING ---------- */}
        {tab === "ranking" && (
          <>
            {/* Diario vs Semanal como dos tarjetas con su premio, no un
                segmented control: con el selector pequeño muchos jugadores no
                se enteraban de que existía la liga semanal. El premio total
                en grande es a la vez el gancho y la pestaña. */}
            <div role="tablist" className="grid grid-cols-2 gap-2">
              {(["daily", "weekly"] as const).map((rt) => {
                const active = rankTab === rt;
                const amount = rt === "daily" ? pot : weeklyPot;
                return (
                  <button
                    key={rt}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRankTab(rt)}
                    className={`brutal-sm brutal-press flex flex-col items-start rounded-xl px-3 py-2.5 text-left transition ${
                      active ? "bg-gold text-surface" : "bg-surface text-white"
                    }`}
                  >
                    <span className={`font-display text-sm font-bold ${active ? "" : "text-lavender"}`}>
                      {rt === "daily" ? `📅 ${tr.rankTabs.daily}` : `⚡ ${tr.rankTabs.weekly}`}
                    </span>
                    <span className={`text-[10px] uppercase tracking-wider ${active ? "text-surface/70" : "text-neutral-400"}`}>
                      {rt === "daily" ? tr.rankTabs.dailyPrize : tr.rankTabs.weeklyPrize}
                    </span>
                    <span className={`font-display text-xl font-black leading-tight tabular-nums ${active ? "" : "text-gold"}`}>
                      {amount !== null ? fmt(amount) : "···"}
                    </span>
                    <span className={`font-mono text-[11px] tabular-nums ${active ? "text-surface/80" : "text-neutral-300"}`}>
                      🕒 {rt === "daily" ? countdown : fmtWeekClose(msToWeekClose())}
                    </span>
                  </button>
                );
              })}
            </div>

            {rankTab === "daily" && (
              <>
                {levelPot !== null && (
                  <div className="panel p-3">
                    <span className="text-sm font-bold text-amber-300">{tr.levelPrize(fmt(levelPot))}</span>
                  </div>
                )}
                {/* Selector de nivel: cada nivel tiene su ranking */}
                <LevelSelect tr={tr} level={level} onChange={setLevel} />
                <RankingCard tr={tr} board={board} loading={rankingLoading} best={best} panel={panel} myId={myId} alias={alias} levelLabel={tr.levels[level]} />
                {/* Ganadores del ciclo cerrado. Informativa: se reclama en Perfil */}
                <WinnersCard
                  tr={tr}
                  locale={locale}
                  cycle={cycleView}
                  names={winnerNames}
                  myId={myId}
                  onGoToProfile={() => setTab("perfil")}
                  panel={panel}
                  fmt={fmt}
                />
                <p className="text-center text-[11px] text-neutral-400">{tr.nextChallenge(countdown)}</p>
              </>
            )}

            {rankTab === "weekly" && (
              <WeeklyLeague tr={tr} fmt={fmt} onConnect={hasWallet && !inMiniPay ? connectForRanking : undefined} />
            )}
          </>
        )}

        {/* ---------- TAB PERFIL ---------- */}
        {tab === "perfil" && (
          <>
            <section className="panel p-4 flex items-center gap-3">
              {/* Foto de perfil: toca para cambiarla (tienda en Fotos). Todos
                  tienen una: la elegida o la gratis "de nacimiento". Sin
                  wallet todavía, la bandera de siempre. */}
              <button
                onClick={() => { setShopTab("photos"); setShopOpen(true); }}
                aria-label={tr.tienda.tapToChange}
                className="relative flex-none active:scale-95 transition"
              >
                {myAvatar ? (
                  <Avatar id={myAvatar} size={48} />
                ) : (
                  <span className="w-12 h-12 rounded-xl bg-base border border-lavender/30 flex items-center justify-center overflow-hidden">
                    {ipCountry ? <Flag code={ipCountry} size={30} /> : <span className="text-xl">👤</span>}
                  </span>
                )}
                <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-deep bg-gold text-[10px]" aria-hidden>🤖</span>
              </button>
              <div className="flex-1 min-w-0">
                {editingName ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const why = nameBlocked(nameDraft);
                      if (why) return setNameError(why);
                      setNameError(null);
                      // Cambio aceptado: el plazo de 7 días arranca ya (la base lo
                      // fija al llegar la próxima marca, que es casi lo mismo).
                      const clean = nameDraft.trim();
                      if (nameStatus && clean && clean !== nameStatus.name) {
                        setNameStatus({ name: clean, nextChangeAt: new Date(Date.now() + 7 * 86_400_000) });
                      }
                      setAlias(nameDraft);
                      setAliasState(getAlias());
                      setEditingName(false);
                    }}
                    className="flex flex-wrap gap-1.5"
                  >
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      maxLength={16}
                      autoFocus
                      placeholder={tr.namePlaceholder}
                      className="w-full min-w-0 rounded-lg bg-base border border-lavender/40 px-2 py-1 text-sm text-white outline-none focus:border-gold/70"
                    />
                    <button type="submit" className="brutal-sm brutal-press rounded-lg bg-gold text-surface font-bold text-xs px-2.5">OK</button>
                    <p className={`basis-full text-[10px] ${nameError ? "text-rose-400" : "text-neutral-400"}`}>{nameError ?? tr.nameLock.rule}</p>
                  </form>
                ) : (
                  <button
                    onClick={() => { setNameDraft(alias); setNameError(null); setEditingName(true); }}
                    className="font-bold text-white truncate flex items-center gap-1.5 active:scale-95 transition"
                  >
                    <span className="truncate">{alias || (myId ? shortId(myId) : tr.profileGuest)}</span>
                    <span className="text-xs opacity-60 flex-none">✏️</span>
                  </button>
                )}
                <div className="text-[11px] text-neutral-400 truncate">
                  {myId ? shortId(myId) : tr.profileConnectHint}
                </div>
              </div>
              {/* Igual que en el sheet: nunca "Conectar" dentro de MiniPay. */}
              {!myId && hasWallet && !inMiniPay && (
                <button onClick={connectForRanking} className="brutal-sm brutal-press rounded-lg bg-[#34d399] px-3 py-1.5 text-xs font-bold text-[#053b27]">
                  {tr.connectWallet}
                </button>
              )}
            </section>
            {myId && balances && (
              <WalletCard tr={tr} address={myId} usdt={balances.usdt} fmt={fmt} showAddress={!inMiniPay} />
            )}
            <div className="grid grid-cols-3 gap-2">
              <StatCard v={daysPlayed} k={tr.statDays} color="var(--gold)" />
              <StatCard v={best ?? "—"} k={tr.statBestToday} color="#22d3ee" />
              <StatCard v={prizes.length + weeklyPrizes.length} k={tr.statPrizes} color="#e879f9" />
            </div>
            {/* Tienda de monedas: entrada desde el perfil */}
            <CoinShopCard tr={tr} balance={coinBalance} onOpen={(k) => { setShopTab(k); setShopOpen(true); }} />
            {/* Código de los videos de YouTube → monedas gratis */}
            <VideoCodeCard tr={tr} />
            {/* Racha v2: congelar / recuperar con monedas */}
            <StreakCard tr={tr} onStreak={setStreak} />
            <Achievements tr={tr} playerId={myId || undefined} />
            {(prizes.length > 0 || claimedRows.length > 0 || weeklyPrizes.length > 0 || weeklyClaimed.length > 0) && (
              <PrizesCard tr={tr} prizes={prizes} claimed={claimedRows} weekly={weeklyPrizes} weeklyClaimed={weeklyClaimed} claimingKey={claimingKey} notice={claimNotice} justClaimed={justClaimed} onClaim={handleClaim} onClaimWeekly={handleClaimWeekly} panel={panel} fmt={fmt} />
            )}
            {/* Mi país: la detección por IP falla dentro de MiniPay (proxies de
                Opera), así que el jugador puede fijar su bandera a mano. */}
            <section className="panel p-4 flex items-center justify-between gap-3">
              <span className="text-sm text-neutral-100 flex items-center gap-2">
                {ipCountry ? <Flag code={ipCountry} size={18} /> : <span>🏳️</span>}{tr.myCountry}
              </span>
              <CountrySelect
                value={countryManual ? ipCountry : ""}
                autoLabel={`${tr.countryAuto}${!countryManual && ipCountry ? ` · ${regionName(ipCountry, locale)}` : ""}`}
                locale={locale}
                onChange={(code) => {
                  saveCountry(code);
                  setCountryManual(!!code);
                  setIpCountry(code || resolvePlayerCountry(rawIpRef.current));
                }}
              />
            </section>
            {/* Modo navidad: se apaga solo el 11-ene; aquí, para quien no lo quiera.
                Fuera de la temporada el interruptor ni aparece. */}
            {inNavidadWindow() && (
            <section className="panel p-4 flex flex-col gap-1">
              <AudioToggle label={tr.navidad.toggle} icon="🎄" on={navidad} onToggle={() => setNavidad(!navidad)} />
              <p className="text-[11px] text-neutral-400">{tr.navidad.hint}</p>
            </section>
            )}
            {/* Ajuste de idioma (además del selector rápido del header) */}
            <section className="panel p-4 flex items-center justify-between gap-3">
              <span className="text-sm text-neutral-100 flex items-center gap-2">
                <span>🌐</span>{tr.language}
              </span>
              <LanguageSelect locale={locale} onChange={changeLocale} />
            </section>
            {/* Ajustes de audio: música de fondo y efectos, mute independiente */}
            <section className="panel p-4 flex flex-col gap-3">
              <span className="text-sm text-neutral-100 flex items-center gap-2">
                <span>🔊</span>{tr.audio}
              </span>
              <AudioToggle label={tr.music} icon="🎵" on={!musicMuted} onToggle={onToggleMusic} />
              <AudioToggle label={tr.effects} icon="✨" on={!sfxMuted} onToggle={onToggleSfx} />
            </section>
            {/* Enlaces exigidos por el listado de MiniPay, alcanzables desde
                dentro de la app. Soporte va al correo y a Telegram: el DM de X
                no cuenta como canal válido. */}
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[11px] text-neutral-400 mt-1">
              <a href="/terms" className="underline">{tr.legalTerms}</a>
              <a href="/privacy" className="underline">{tr.legalPrivacy}</a>
              <a href="/stats" className="underline">{tr.stats.title}</a>
              <a href={SUPPORT_MAILTO} className="underline">{tr.legalSupport}</a>
              <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="underline">Telegram</a>
            </div>
            {/* Redes sociales (separadas de los enlaces legales) */}
            <div className="flex justify-center">
              <a
                href={SUPPORT_X_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X"
                className="w-9 h-9 rounded-full bg-white/5 border border-lavender/25 flex items-center justify-center text-base text-white active:scale-90 transition"
              >
                𝕏
              </a>
            </div>
            {/* neutral-500 medía ~3.8:1 sobre el fondo violeta (falla AA 4.5:1
                para texto normal). neutral-400 pasa con ~7:1. */}
            <footer className="text-center text-[11px] text-neutral-400">
              {tr.footer}
              <span className="block mt-1">{tr.footerDisclaimer}</span>
            </footer>
          </>
        )}

        {/* ---------- TAB APRENDER ---------- */}
        {tab === "modos" && !duelOn && !regionMode && !quizMode && !rushOn && practiceOn && (
          <PracticeGame
            locale={locale}
            onExit={() => setPracticeOn(false)}
            reactBordy={reactBordy}
            coachSignal={coachSignal}
            dailyStreak={streak}
            onDuel={() => { setPracticeOn(false); setDuelOn(true); }}
          />
        )}

        {tab === "modos" && !duelOn && !regionMode && !quizMode && !rushOn && !practiceOn && (
          <div className="flex flex-col gap-3 pt-2">
            <h2 className="font-display text-2xl font-black leading-tight text-white">{tr.hub.modesTitle}</h2>
            {/* Reto de hoy sin jugar: va primero, también aquí. Quien no juega el
                reto su primer día casi nunca vuelve (3,8 % al día siguiente
                frente a 16 %, nov–dic 2026). */}
            {!playedToday && (
              <button
                onClick={() => { setTab("jugar"); void openPregame(); }}
                className="reto-brillo brutal brutal-press flex items-center gap-3 rounded-2xl bg-[#6c2bd9] px-3.5 py-3 text-left"
              >
                <span className="text-3xl" aria-hidden>🌍</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display text-sm font-black leading-tight text-white">{tr.retorno.nudgeTitle}</span>
                  <span className="text-[11px] text-white/80">
                    {firstTimer ? tr.retorno.heroNewHook(RETURN_BONUS_COINS) : returnToday ? tr.retorno.heroReturn(RETURN_BONUS_COINS) : tr.retorno.nudgeSub}
                  </span>
                </span>
                <span className="reto-cta shrink-0 rounded-xl bg-gold px-3 py-1.5 text-xs font-black text-deep">{tr.retorno.nudgeCta}</span>
              </button>
            )}
            {/* Modos gratis: título arriba de TODO lo gratis, incluida
                Regiones (David: "el botón de regiones no quedó bajo el
                título de gana experiencia" — corregido, antes quedaba
                arriba del título por error). */}
            <h3 className="est-eyebrow -mb-1.5 mt-1 text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">
              {tr.dailyHero.freeTitle} <span className="text-lavender/80 font-normal">· {tr.dailyHero.freeSub}</span>
            </h3>

            {/* Rejilla 2x2, arte por delante del texto (REDISEÑO-HOME —
                herencia de la dirección "Mazo"). Regiones entra aquí como una
                ficha más (David: "el modo regiones está con el UI antiguo,
                debería ser un card cuadrado pequeño"); su desplegable de
                país + mapa se abre DEBAJO de la rejilla, a ancho completo,
                que es donde sí cabe. */}
            {/* Duelos (1 contra 1): ficha ancha arriba de la rejilla, con el
                número de retos que te esperan. */}
            <button
              onClick={() => setDuelOn(true)}
              className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex items-stretch text-left relative"
            >
              <span className="w-[84px] shrink-0 flex items-center justify-center text-4xl" style={{ background: "linear-gradient(160deg, #3b1d5e, #1e0f33)" }} aria-hidden>
                ⚔️
              </span>
              <span className="flex-1 flex flex-col justify-center gap-1 px-3 py-2.5">
                <span className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-white text-base leading-tight">{tr.duels.title}</span>
                  <XpTag text={tr.dailyHero.xpBadge(DUEL_XP.win)} />
                </span>
                <span className="text-[11px] text-neutral-300">{tr.duels.cardSub(duelsPending)}</span>
              </span>
              {duelsPending > 0 ? (
                <span className="absolute top-2 right-2 min-w-[22px] h-[22px] rounded-full bg-gold px-1.5 text-xs font-black text-surface flex items-center justify-center">{duelsPending}</span>
              ) : (
                <span className="est-sticker absolute top-1.5 right-1.5 rounded-full border border-[#22c55e]/50 bg-black/55 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#86efac]">{tr.modes.new}</span>
              )}
            </button>

            <div className="est-stagger grid grid-cols-2 gap-2.5">
              <button
                onClick={() => {
                  const open = modeOpen !== "regions";
                  setModeOpen(open ? "regions" : null);
                  // El panel se abre debajo de la rejilla, casi siempre fuera de
                  // la pantalla: sin bajar hasta él parecía que la ficha no
                  // hacía nada.
                  if (open) setTimeout(() => {
                    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    document.getElementById("regions-panel")?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
                  }, 60);
                }}
                aria-expanded={modeOpen === "regions"}
                className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex flex-col text-left relative"
              >
                {/* Contornos de los países con TODAS sus fronteras internas
                    de departamentos/estados, en ciclo y en fase con la ficha
                    de banderas. Cada <svg> lleva w/h explícitos: es un
                    elemento reemplazado, así que el `position:absolute` de
                    .art-cycle sin medidas lo dejaría en su tamaño intrínseco.
                    70px (y no 84) para que el fotograma de salida —scale 1.14
                    + rotate 5°, que agranda la caja— no se recorte mientras
                    todavía se ve. */}
                <span className="art-cycle relative h-[84px] flex items-center justify-center overflow-hidden" style={{ background: "linear-gradient(160deg, #4a1d10, #2a0f08)" }}>
                  {REGION_IDS.map((rid, i) => (
                    <svg
                      key={rid}
                      viewBox={`0 0 ${REGION_OUTLINE_BOX} ${REGION_OUTLINE_BOX}`}
                      className="h-[70px] w-[70px]"
                      aria-hidden="true"
                      style={{ animationDelay: artDelay(i, REGION_IDS.length) }}
                    >
                      <path
                        d={REGION_OUTLINES[rid]}
                        fill="rgba(255,255,255,0.09)"
                        stroke="var(--gold)"
                        strokeWidth={0.9}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  ))}
                </span>
                <span className="est-sticker absolute top-1.5 right-1.5 rounded-full border border-[#22c55e]/50 bg-black/55 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#86efac]">{tr.modes.new}</span>
                <span className="flex items-center gap-1.5 px-2.5 py-2 bg-surface">
                  <span className="flex-1 font-display font-bold text-white text-sm leading-tight truncate">{tr.modes.regionsTitle}</span>
                  <XpTag text={tr.dailyHero.xpBadge(XP.region)} />
                </span>
              </button>
              {/* Flag Rush ocupa la ficha de "Adivina la bandera": mismo arte (las
                  banderas en ciclo y en fase con Regiones), nombre nuevo y los 3
                  puntos de las ventanas del día arriba a la derecha. */}
              <button
                onClick={() => setRushOn(true)}
                className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex flex-col text-left relative"
              >
                {/* `relative`: las capas del ciclo son absolutas y se apilan
                    contra esta caja. `overflow-hidden`: el fotograma de salida
                    escala a 1.14 y no debe asomarse por los bordes. */}
                <span className="art-cycle relative h-[84px] flex items-center justify-center overflow-hidden" style={{ background: "linear-gradient(160deg, #0e3b52, #0a2536)" }}>
                  {REGION_IDS.map((code, i) => (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      key={code}
                      src={`https://flagcdn.com/${code}.svg`}
                      alt=""
                      className="w-[88px] rounded-[3px] border border-white/15 shadow-lg"
                      style={{ animationDelay: artDelay(i, REGION_IDS.length) }}
                    />
                  ))}
                </span>
                <span className="flex items-center gap-1.5 px-2.5 py-2 bg-surface">
                  <span className="flex-1 font-display font-bold text-white text-sm leading-tight truncate">{tr.rush.title}</span>
                  <XpTag text={tr.dailyHero.xpBadge(RUSH_XP_PER_GAME)} />
                </span>
                <FlagRushPips />
              </button>
              <button
                onClick={() => setQuizMode("outline")}
                className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex flex-col text-left relative"
              >
                {/* Siluetas del mundo, en fase con las otras dos fichas. Sin
                    fronteras internas y rellenas: en este modo lo único que
                    se ve del país es su contorno, así que el arte ES el modo.
                    Mismo tamaño y motivo del 70px que en Regiones. */}
                <span className="art-cycle relative h-[84px] flex items-center justify-center overflow-hidden" style={{ background: "linear-gradient(160deg, #123d24, #0b2415)" }}>
                  {COUNTRY_OUTLINES.map(([name, d], i) => (
                    <svg
                      key={name}
                      viewBox={`0 0 ${REGION_OUTLINE_BOX} ${REGION_OUTLINE_BOX}`}
                      className="h-[70px] w-[70px]"
                      aria-hidden="true"
                      style={{ animationDelay: artDelay(i, COUNTRY_OUTLINES.length) }}
                    >
                      <path
                        d={d}
                        fill="rgba(134,239,172,0.30)"
                        stroke="#86efac"
                        strokeWidth={1}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  ))}
                </span>
                <span className="flex items-center gap-1.5 px-2.5 py-2 bg-surface">
                  <span className="flex-1 font-display font-bold text-white text-sm leading-tight truncate">{tr.quiz.outlineTitle}</span>
                  <XpTag text={tr.dailyHero.xpBadge(XP.quiz)} />
                </span>
              </button>
              {/* Modo práctica también accesible desde Jugar (vive en Aprender) */}
              <button
                onClick={() => setPracticeOn(true)}
                className="brutal brutal-press rounded-2xl bg-surface overflow-hidden flex flex-col text-left relative"
              >
                {/* Práctica es el modo de aprender, así que aquí el arte no es
                    un mapa: es el propio Bordy graduado, flotando. No entra en
                    el ciclo de 12s de las otras tres — no hay nada que ciclar,
                    y su flote y el balanceo de la borla ya tienen su ritmo.
                    Fondo GRANATE, no morado (David: "cambia el fondo de bordy,
                    esta color morado y no resalta tanto"): el morado anterior
                    era literalmente la misma familia de color que sus propios
                    brazos/orejas (--bordy-purple #a855f7) y su cuerpo casi
                    negro — Bordy se fundía con su propio fondo. El granate
                    está a ~70° de distancia de hue del morado (y de las otras
                    tres fichas: naranja/azul/verde), así que separa por color,
                    no solo por luminancia — que es justo lo que fallaba antes
                    (el contraste numérico contra el morado sí pasaba, 4:1, pero
                    "morado sobre morado" se lee igual de fundido aunque el
                    número pase en teoría). El birrete/dorado no pierde nada:
                    12.6:1 / 16.8:1 contra este fondo (antes 14.8/17.6). */}
                <span className="h-[84px] flex items-center justify-center overflow-hidden" style={{ background: "linear-gradient(160deg, #5a1030, #2e0819)" }}>
                  <Bordy mood="idle" float graduado className="w-[68px] h-[80px]" imgClassName="drop-shadow-xl" alt="" />
                </span>
                <span className="flex items-center gap-1.5 px-2.5 py-2 bg-surface">
                  <span className="flex-1 font-display font-bold text-white text-sm leading-tight truncate">{tr.practiceMode}</span>
                  <XpTag text={tr.dailyHero.xpBadge(XP.practice)} />
                </span>
              </button>
            </div>

            {/* Expansión de Regiones (UX-4: colapsada por defecto). Vive fuera
                de la rejilla, a ancho completo: el desplegable de país + el
                mapa + el botón no caben en una ficha compacta. */}
            {modeOpen === "regions" && (
              <div id="regions-panel" className="brutal scroll-mt-20 scroll-mb-28 rounded-2xl bg-surface p-4 flex flex-col gap-3">
                <p className="text-xs text-neutral-300">{tr.modes.regionsSub}</p>
                {/* Desplegable de país */}
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/flags/national/${regionPick}.webp`}
                    alt=""
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-6 h-4 object-cover rounded-sm border border-white/20"
                  />
                  <select
                    value={regionPick}
                    onChange={(e) => setRegionPick(e.target.value)}
                    aria-label={tr.a11y.country}
                    className="est-input w-full appearance-none rounded-xl border border-lavender/25 bg-base/70 pl-11 pr-8 py-2.5 text-sm font-display font-semibold text-white outline-none focus:border-gold/50"
                  >
                    {REGION_IDS.map((rid) => (
                      <option key={rid} value={rid} style={{ background: "var(--surface)", color: "#fff" }}>{REGIONS[rid].flag} {REGIONS[rid].title}</option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-neutral-300 text-xs">▾</span>
                </div>
                {/* Mapa del país elegido */}
                <RegionMapPreview regionId={regionPick} loadingLabel={tr.loadingMap} />
                <button
                  onClick={() => setRegionMode(regionPick)}
                  className="brutal-sm brutal-press flex items-center justify-center gap-2 rounded-xl bg-gold text-surface font-display font-black py-2.5"
                >
                  {nueva ? null : "▶ "}{tr.modes.play(REGIONS[regionPick].title)}
                </button>
                <p className="text-[11px] text-neutral-400 text-center">{tr.modes.moreCountries}</p>
              </div>
            )}

            {/* Aprender: el resumen de tres pasos y el tutorial completo. Antes
                era una pestaña propia; ahora cierra la de Modos. */}
            <h3 className="est-eyebrow -mb-1.5 mt-2 text-[11px] font-display font-semibold uppercase tracking-[0.14em] text-neutral-400">
              {tr.hub.learnTitle}
            </h3>
            <section className="panel p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                {nueva ? (
                  <Bordy mood="idle" className="h-16 w-14 flex-none" imgClassName="drop-shadow-xl" alt="" />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src="/bordy-m2.webp" alt="" className="h-16 w-14 flex-none object-contain bordy-float-sm drop-shadow-xl" />
                )}
                <p className="font-display text-base font-bold leading-tight text-white">{tr.homeIntro.howTitle}</p>
              </div>
              <ol className="flex flex-col gap-2">
                {tr.homeIntro.steps.map((paso, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs leading-snug text-neutral-300">
                    <span className="est-num flex h-5 w-5 flex-none items-center justify-center rounded-md bg-gold font-display text-[11px] font-bold text-deep">{i + 1}</span>
                    <span>{paso}</span>
                  </li>
                ))}
              </ol>
              <button
                onClick={() => openTutorial("learn")}
                className="brutal-sm brutal-press w-full rounded-xl bg-gold px-6 py-2.5 font-display font-black text-surface"
              >
                <Ico name="sparkles" emoji="✨" size={18} /> {tr.fullTutorial}
              </button>
            </section>
          </div>
        )}
      </div>

      {/* Bordy de esquina (mascota persistente; abre el tutorial completo).
          Oculto durante la partida activa para no tapar el input/OK, Y
          oculto en el Home pre-juego (David: "quitemos a bordy del home,
          el de la esquina inferior derecha, ya que lo agregamos en el
          cartel del reto diario") — ese es exactamente el momento en que
          el Bordy-anfitrión de arriba está en pantalla y YA abre este
          mismo menú al tocarlo, así que tener los dos sería redundante.
          Sigue apareciendo durante la partida (sus reacciones en vivo no
          las da nadie más) y en Ranking/Perfil/Aprender. */}
      {/* Bordy flotante. Durante la partida SÍ se queda: es justo cuando tiene
          algo que decir con su reacción. Para no estorbar mientras se escribe
          se encoge a la mitad y baja la opacidad — PERO solo mientras está en
          reposo. En cuanto reacciona vuelve a tamaño completo: a 40x48 px sus
          brazos miden ~7 px y los ojos ~3 px, así que la expresión del rig era
          literalmente invisible justo en el momento que importa. `transition-all`
          hace que el cambio se lea como que se acerca a opinar. */}
      {!overlay && !(tab === "jugar" && !started) && (!typing || bordyMood !== "idle") && (
        <button
          onClick={() => setBordyMenu(true)}
          aria-label={tr.bordyMenu.open}
          className={nueva
            // Estética nueva: siempre la caja grande y se escala con transform
            // (ver .est-fab); width/height recalculaba el layout cada cuadro.
            ? `bordy-fab est-fab fixed right-2 z-30 w-[96px] h-[114px] ${jugando && bordyMood === "idle" ? "opacity-65" : ""}`
            : `bordy-fab fixed right-2 z-30 active:scale-90 transition-all ${
            bordyMood !== "idle"
              ? "w-[96px] h-[114px]" // reaccionando: crece para que la cara se lea
              : jugando
                ? "w-[40px] h-[48px] opacity-65" // escribiendo: fuera del camino
                : "w-[64px] h-[76px]"
          }`}
          // Escribiendo, Bordy solo aparece para reaccionar y se apoya sobre la
          // barra del campo (el menú está escondido).
          style={{
            ...(nueva ? { transform: `scale(${bordyMood !== "idle" ? 1 : jugando ? 40 / 96 : 64 / 96})` } : {}),
            ...(typing ? { bottom: kbInset + 76 } : {}),
          }}
        >
          <Bordy mood={bordyMood} className="w-full h-full" imgClassName="drop-shadow-xl" />
        </button>
      )}

      {/* Aviso de Bordy: bono de bienvenida recién otorgado */}
      {bonus && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div className="panel flex items-start gap-3 max-w-sm w-full p-3 border-gold/40 shadow-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/bordy-m2.webp" alt="Bordy" className="w-12 h-14 object-contain shrink-0 bordy-talk" />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-white leading-snug">{tr.welcomeBonus(fmt(Number(bonus)))}</p>
              <button
                onClick={() => setBonus(null)}
                className="brutal-sm brutal-press mt-2 rounded-lg bg-gold px-3 py-1.5 text-xs font-bold text-surface"
              >
                {tr.bonusDismiss}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-nav */}
      {/* Burbuja de hito de racha (GAM-2): aparece sobre la nav en el momento
          real del hito (al resolver), se va sola o con un toque. */}
      {milestone !== null && (
        <div
          role="status"
          onClick={() => setMilestone(null)}
          className="milestone-toast panel fixed inset-x-4 z-40 flex items-center gap-3 px-4 py-3 cursor-pointer"
        >
          <img src="/bordy-m2.webp" alt="Bordy" className="w-12 h-14 object-contain bordy-talk" />
          <p className="flex-1 font-display font-bold text-lg leading-tight prism-text">
            {tr.home.milestone(milestone)}
          </p>
        </div>
      )}
      {!typing && <TabBar tr={tr} tab={tab} onTab={setTab} playPending={!state.solved} duelsPending={duelsPending} streak={streak} />}

      {/* Overlays pre-juego */}
      {overlay === "full" && (
        <BordyTutorial
          tr={tr}
          locale={locale}
          onDone={(completo) => {
            setOverlay(null);
            // Saltar el tutorial salta TODO el onboarding. Antes, quien le daba
            // a "saltar" se topaba enseguida con los coachmarks — se sentía
            // como que la app le colaba un segundo tutorial después de haber
            // dicho explícitamente que no quería el primero.
            if (!completo) {
              try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch {}
            }
            if (started) return;
            // Desde Modos, "Saltar" solo cierra: no pidió jugar.
            if (overlayFrom === "learn" && !completo) return;
            // "¡A jugar!" lleva siempre al reto, en su pestaña.
            setTab("jugar");
            void enterGame();
          }}
        />
      )}
      {/* Entrada al reto: el globo ubica los dos países. El reloj arranca
          cuando termina (`introEndAt`); el servidor descuenta ese tramo. */}
      {intro && started && !state.solved && tab === "jugar" && (
        <ChallengeIntro
          start={challenge.start}
          end={challenge.end}
          startCode={startC.code}
          endCode={endC.code}
          startLabel={cn(challenge.start)}
          endLabel={cn(challenge.end)}
          roleStart={tr.legend.origin}
          roleEnd={tr.legend.destination}
          title={tr.daily}
          sub={tr.optimal(challenge.optimal)}
          go={tr.go}
          skip={tr.challenge.skipIntro}
          endAt={introEndAt}
          onDone={() => {
            setIntro(false);
            // El reloj ya corre: sin esto había que tocar el campo para
            // escribir (reportado por soporte el 20-nov).
            focusInput();
          }}
        />
      )}

      {/* Wallet sheet */}
      {walletOpen && (
        <WalletSheet
          onClose={() => { setWalletOpen(false); setWalletReason(null); }}
          reason={walletReason}
          onPractice={() => { setWalletOpen(false); setWalletReason(null); setTab("modos"); setPracticeOn(true); }}
          myId={myId}
          alias={alias}
          hasWallet={hasWallet}
          inMiniPay={inMiniPay}
          emailLogin={privyActive}
          onConnect={connectForRanking}
          canSignOut={viaEmail}
          onSignOut={handleLogout}
          tr={tr}
        />
      )}

      {/* Settings sheet: idioma + música + efectos, todo detrás del ⚙️ */}
      {settingsOpen && (
        <SettingsSheet
          onClose={() => setSettingsOpen(false)}
          locale={locale}
          onChangeLocale={changeLocale}
          musicMuted={musicMuted}
          onToggleMusic={onToggleMusic}
          sfxMuted={sfxMuted}
          onToggleSfx={onToggleSfx}
          theme={theme}
          onChangeTheme={onChangeTheme}
          tr={tr}
        />
      )}

      {/* Premios sin reclamar al entrar: la misma tarjeta del Perfil, así se
          cobran aquí sin ir a buscarlos. Los cobrados quedan en "Reclamado". */}
      {prizePopupOpen && (
        <Sheet onClose={() => setPrizePopupOpen(false)} title={tr.prizePopup.title} className="pop-in">
          {(() => {
            const pending = prizes.length + weeklyPrizes.length;
            const total = [...prizes, ...weeklyPrizes].reduce((acc, p) => acc + p.amount, 0);
            return (
              <div className="flex flex-col gap-3">
                {pending > 0 && <p className="text-sm text-neutral-200">{tr.prizePopup.sub(fmt(total))}</p>}
                <PrizesCard tr={tr} prizes={prizes} claimed={claimedRows} weekly={weeklyPrizes} weeklyClaimed={weeklyClaimed} claimingKey={claimingKey} notice={claimNotice} justClaimed={justClaimed} onClaim={handleClaim} onClaimWeekly={handleClaimWeekly} panel={panel} fmt={fmt} />
                <button
                  onClick={() => setPrizePopupOpen(false)}
                  disabled={claimingKey !== null}
                  className="brutal-sm brutal-press rounded-lg bg-surface px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  {pending > 0 ? tr.prizePopup.later : tr.prizePopup.done}
                </button>
              </div>
            );
          })()}
        </Sheet>
      )}

      {/* Agradecimiento por los 10.000 jugadores + redes (una sola vez). */}
      {graciasOpen && <GraciasPopup tr={tr} onClose={() => setGraciasOpen(false)} />}

      {/* Reclamo de premio en curso. Va aquí, fuera de las pestañas, porque es
          la única transacción que se lanza desde Perfil y antes solo cambiaba
          el texto del propio botón — con la billetera de correo, que firma sin
          enseñar nada, eso era indistinguible de un botón muerto. */}
      {claimingKey !== null && <TxOverlay label={tr.prizeClaiming} note={tr.txKeepOpen} />}

      {/* Tienda de monedas (compartida por Home, Perfil y el menú de Bordy).
          Al cerrar refresca el saldo por si hubo compra. */}
      {/* Gateado por `shopOpen` además del prop `open`: con el import dinámico,
          montarlo siempre pediría el chunk en el primer render aunque el modal
          devolviera null. La tienda reinicia su estado al abrir, así que
          desmontarla al cerrar no pierde nada. */}
      {shopOpen && (
        <CoinShop tr={tr} open={shopOpen} initialTab={shopTab} onClose={() => { setShopOpen(false); setShopTab("coins"); refreshCoins(); }} />
      )}

      {/* Menú de Bordy (FAB): reusa la tienda real de arriba, no una propia. */}
      {bordyMenu && (
        <BordyMenuSheet
          onClose={() => setBordyMenu(false)}
          // Modo en curso: el menú de Bordy usa esto para decidir si reproduce
          // el tutorial de ESTE modo o muestra la lista para elegir cuál aprender.
          currentMode={
            tab === "modos"
              ? duelOn ? null
                : regionMode ? "region"
                : rushOn ? null
                : quizMode === "flag" ? "flag"
                : quizMode === "outline" ? "outline"
                : practiceOn ? "practice"
                : null
              : tab === "jugar" && started ? "daily"
              : null
          }
          // Reproducir el tutorial del modo activo. El diario tiene su propio
          // modal; los demás muestran sus coachmarks vía la señal.
          onReplayTutorial={(m) => {
            if (m === "daily") openTutorial("daily");
            else setCoachSignal((n) => n + 1);
          }}
          // Elegir un modo para aprenderlo desde la pantalla de inicio: borra
          // la marca de "ya visto" de ese modo y navega. Al entrar, el modo
          // muestra su recorrido solo (como si fuera la primera vez), sin
          // forzarlo desde fuera. El diario tiene su propio modal.
          onLearn={(m) => {
            if (m === "daily") { openTutorial("learn"); return; }
            if (m === "flag" || m === "outline") clearModeCoachSeen(m);
            else if (m === "practice") clearModeCoachSeen("practice");
            else if (m === "region") clearModeCoachSeen("region");
            // Todos los modos viven en la pestaña Modos; se apaga cualquier
            // otro que estuviera abierto para que se monte el elegido.
            setTab("modos");
            setRegionMode(null); setQuizMode(null); setPracticeOn(false); setRushOn(false);
            // "Bandera" ahora abre Flag Rush (su ficha reemplazó al quiz).
            if (m === "flag") setRushOn(true);
            else if (m === "outline") setQuizMode("outline");
            else if (m === "practice") setPracticeOn(true);
            // Región necesita un país además del modo: sin esto, `onLearn`
            // solo cambiaba de pestaña (si ya estabas en "jugar", ni eso) y
            // el tutorial nunca llegaba a dispararse porque RegionGame no
            // se llegaba a montar.
            else if (m === "region") setRegionMode(regionPick);
          }}
          onProfile={() => setTab("perfil")}
          onSettings={() => setSettingsOpen(true)}
          onShop={() => setShopOpen(true)}
          tr={tr}
        />
      )}

      {/* Prompt de nombre al registrarse */}
      {phoneModal && phoneBlocked && (
        <PhoneRequired
          tr={tr}
          checking={phoneChecking}
          still={phoneStill}
          onRecheck={recheckPhone}
          onClose={() => setPhoneModal(false)}
        />
      )}

      {/* Nivel extra del día: el primero es gratis, los demás se pagan */}
      {levelGate?.kind === "pay" && (
        <Sheet
          onClose={() => !gateBusy && setLevelGate(null)}
          label={tr.levelGate.title(tr.levels[level])}
          z={66}
          className="pop-in"
          title={<h3 className="font-display font-bold text-white text-lg leading-tight mb-2">{tr.levelGate.title(tr.levels[level])}</h3>}
        >
          <p className="text-sm text-neutral-200 leading-relaxed">
            {tr.levelGate.body(levelGate.used.map((lv) => tr.levels[lv]).join(", "), tr.levels[level], fmt(PRICES.extraLevel))}
          </p>
          {gateError && <p className="text-center text-sm text-rose-400 mt-3">{gateError}</p>}
          {gateLow && inMiniPay && <div className="mt-2"><DepositButton label={tr.deposit} /></div>}
          <button
            onClick={payExtraLevel}
            disabled={gateBusy}
            className={`btn-3d font-display font-bold text-base px-6 py-3 w-full mt-4 ${gateBusy ? "animate-pulse" : ""}`}
          >
            {gateBusy ? <>⏳ {tr.paying}</> : tr.levelGate.pay(fmt(PRICES.extraLevel))}
          </button>
          <button
            onClick={() => !gateBusy && setLevelGate(null)}
            className="block mx-auto mt-3 text-[11px] text-neutral-400 underline active:scale-95 transition"
          >
            {tr.levelGate.cancel}
          </button>
        </Sheet>
      )}

      {/* Tope de 2 niveles ganados al día */}
      {levelGate?.kind === "cap" && (
        <Sheet
          onClose={() => setLevelGate(null)}
          label={tr.levelGate.capTitle}
          z={66}
          className="pop-in"
          title={
            <div className="flex items-center gap-3 mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/bordy-m2.webp" alt="Bordy" className="w-12 h-14 object-contain flex-none bordy-float-sm" />
              <h3 className="font-display font-bold text-white text-lg leading-tight">{tr.levelGate.capTitle}</h3>
            </div>
          }
        >
          <p className="text-sm text-neutral-200 leading-relaxed">{tr.levelGate.capBody}</p>
          <button onClick={() => setLevelGate(null)} className="btn-3d font-display font-bold text-base px-6 py-3 w-full mt-4">
            {tr.levelGate.capOk}
          </button>
        </Sheet>
      )}

      {nameModal && (
        <NamePrompt
          tr={tr}
          initial={alias}
          onSave={(name) => {
            setAlias(name);
            setAliasState(getAlias());
            try { localStorage.setItem("frontle-name-asked", "1"); } catch {}
            setNameModal(false);
          }}
          onSkip={() => {
            try { localStorage.setItem("frontle-name-asked", "1"); } catch {}
            setNameModal(false);
          }}
        />
      )}

      {/* Coachmarks de las pistas (1ª partida): el juego está en modo previo
          (reto oculto, reloj en 00:00); al terminar arranca la partida real */}
      {coaching && (
        <Coachmarks
          steps={[
            // Solo lo que gana con señalarse en la pantalla real. El paso
            // del input se eliminó: el modal ya explicó que se escriben
            // países vecinos, y repetirlo era la redundancia más obvia
            // entre los dos tutoriales.
            { target: "hints-panel", text: tr.coachSteps[0] },
            { target: "game-timer", text: tr.coachSteps[1] },
          ]}
          labels={{ skip: tr.coachSkip, next: tr.tutNext, done: tr.coachDone }}
          // El contador continúa desde el modal (5 pasos) en vez de reiniciar
          // en 1/2: es el mismo recorrido, y reiniciarlo lo hacía parecer un
          // segundo tutorial.
          offset={5}
          total={7}
          onDone={() => {
            try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch {}
            setCoaching(false);
            startGame();
          }}
        />
      )}
    </main>
  );
}

// Botón de recarga. MiniPay pide que un saldo insuficiente lleve a su pantalla
// de depósito y no a un error sin salida. Solo tiene sentido dentro de MiniPay:
// fuera, el deeplink no resuelve a nada.
function DepositButton({ label }: { label: string }) {
  return (
    <a
      href={ADD_CASH_URL}
      className="brutal-sm brutal-press rounded-xl bg-[#34d399] px-6 py-3 text-center font-bold text-[#053b27] inline-block"
    >
      ↓ {label}
    </a>
  );
}

// Tarjeta de saldo (perfil). Muestra el stablecoin en la moneda elegida.
//
// Dos cosas que MiniPay prohíbe y que por eso NO aparecen aquí dentro:
//   · El token CELO: la comisión de red se paga con el stablecoin (CIP-64) y
//     MiniPay lo oculta al usuario.
//   · La dirección 0x cruda como identidad. Se sigue mostrando FUERA de
//     MiniPay porque el usuario de correo no tiene otra forma de recargar su
//     wallet embebida; dentro de MiniPay el propio wallet ya la provee.
function WalletCard({
  tr,
  address,
  usdt,
  fmt,
  showAddress,
}: {
  tr: ReturnType<typeof t>;
  address: string;
  usdt: number;
  fmt: (u: number) => string;
  showAddress: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="panel p-4">
      <p className="text-[10px] uppercase tracking-widest text-neutral-300 mb-2">{tr.walletBalanceTitle}</p>
      <span className="text-2xl font-black text-white">{fmt(usdt)}</span>
      {showAddress && (
        <button
          onClick={() => {
            navigator.clipboard?.writeText(address);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="brutal-sm brutal-press mt-2 w-full truncate rounded-lg bg-base px-2 py-1.5 text-[11px] font-mono text-neutral-300"
          title={address}
        >
          {copied ? tr.addressCopied : `${address} 📋`}
        </button>
      )}
    </section>
  );
}

// Tarjeta de estadística (perfil)
function StatCard({ v, k, color }: { v: number | string; k: string; color: string }) {
  return (
    <div className="panel p-3 text-center">
      <div className="text-2xl font-black tabular-nums" style={{ color }}>{v}</div>
      <div className="text-[10px] text-neutral-400 mt-0.5">{k}</div>
    </div>
  );
}

// Bottom-nav de 4 tabs
// Insignia de XP de las fichas de Modos. En la estética nueva es un sticker
// con el rayo 3D, como las etiquetas del landing.
function XpTag({ text }: { text: string }) {
  const { nueva } = useEstetica();
  if (!nueva) return <span className="shrink-0 text-[11px] font-bold text-gold">{text}</span>;
  return (
    // Pegado en la esquina del arte: al lado del nombre lo cortaba
    // ("Adivina…", "Modo pr…").
    <span className="est-xp absolute left-1.5 top-1.5 z-10">
      <Icon3D name="xp" size={12} />
      {text}
    </span>
  );
}

// Estética nueva: el icono 3D de cada pestaña.
const NAV_3D = { jugar: "globe", modos: "modes", ranking: "podium", perfil: "bordy" } as const;

function TabBar({
  tr,
  tab,
  onTab,
  playPending,
  duelsPending,
  streak,
}: {
  tr: ReturnType<typeof t>;
  tab: Tab;
  onTab: (t: Tab) => void;
  playPending: boolean;
  duelsPending: number;
  streak: number;
}) {
  const { nueva } = useEstetica();
  // El pop solo se dispara al tocar un tab, no al cargar la página.
  const booted = useRef(false);
  useEffect(() => {
    booted.current = true;
  }, []);
  const items: { id: Tab; label: string }[] = [
    { id: "jugar", label: tr.tabs.jugar },
    { id: "modos", label: tr.tabs.modos },
    { id: "ranking", label: tr.tabs.ranking },
    { id: "perfil", label: tr.tabs.perfil },
  ];
  return (
    <nav className="app-nav fixed bottom-0 inset-x-0 z-30 flex bg-base/85 backdrop-blur-md border-t border-lavender/15">
      {items.map((it) => {
        const on = tab === it.id;
        return (
          <button
            key={it.id}
            onClick={() => onTab(it.id)}
            aria-current={on ? "page" : undefined}
            className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] transition active:scale-95 ${
              on ? "text-white" : "text-neutral-400"
            }`}
          >
            {on && <span aria-hidden className="tab-glow" />}
            <span
              className={`tab-icon relative ${
                on ? `tab-icon-on${booted.current ? " tab-pop" : ""}` : "opacity-60"
              }`}
            >
              {nueva ? (
                <Icon3D
                  name={NAV_3D[it.id]}
                  size={26}
                  className={on && booted.current ? "ico-hop" : ""}
                />
              ) : (
                <NavIcon name={it.id} />
              )}
            </span>
            {it.label}
            {it.id === "jugar" && playPending && (
              <>
                <span aria-hidden className="tab-dot" />
                <span className="sr-only">{tr.home.pendingToday}</span>
              </>
            )}
            {it.id === "modos" && duelsPending > 0 && (
              <span className="tab-count" aria-label={tr.duels.inboxTab(duelsPending)}>
                {duelsPending > 9 ? "9+" : duelsPending}
              </span>
            )}
            {it.id === "perfil" && streak >= 2 && (
              <span className="tab-streak" aria-label={`${streak} ${tr.home.streak}`}>
                <Ico name="streak" emoji="🔥" size={11} />{streak}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

// Sheet de wallet (identidad / conexión)
function WalletSheet({
  onClose,
  reason = null,
  onPractice,
  myId,
  alias,
  hasWallet,
  inMiniPay,
  emailLogin,
  onConnect,
  canSignOut,
  onSignOut,
  tr,
}: {
  onClose: () => void;
  /** Por qué se abrió: "daily" = intentó jugar el reto sin cuenta. */
  reason?: null | "daily";
  onPractice?: () => void;
  myId: string;
  alias: string;
  hasWallet: boolean;
  inMiniPay: boolean;
  emailLogin: boolean;
  onConnect: () => void;
  canSignOut: boolean;
  onSignOut: () => void;
  tr: ReturnType<typeof t>;
}) {
  return (
    <Sheet onClose={onClose} title={tr.walletSheet.title}>
      {myId ? (
        <div className="panel p-4">
          <div className="text-[11px] text-neutral-400">{tr.walletSheet.connectedAs}</div>
          {/* Nunca la dirección 0x cruda: alias primero, y si no hay, la
              forma truncada, que MiniPay solo admite como pista secundaria. */}
          <div className="text-white text-sm mt-0.5 break-all">
            {alias || <span className="font-mono">{shortId(myId)}</span>}
          </div>
          {/* Salir solo se ofrece si la sesión vino del correo. Con la wallet
              de MiniPay o de una extensión no hay nada que cerrar: la
              inyecta el navegador y seguiría ahí al recargar. */}
          {canSignOut && (
            <div className="mt-4">
              <button
                onClick={onSignOut}
                className="brutal-sm brutal-press w-full rounded-xl bg-[#fda4af] px-4 py-2.5 text-sm font-bold text-[#4c0519]"
              >
                {tr.walletSheet.signOut}
              </button>
              <p className="mt-2 text-center text-[11px] text-neutral-400">
                {tr.walletSheet.signOutHint}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {reason === "daily" && (
            <p className="mb-1 text-center text-sm text-neutral-200">{tr.walletSheet.needDaily}</p>
          )}
          {/* Zero-click connect: dentro de MiniPay la wallet ya está
              conectada, así que enseñar "Conectar" está prohibido. */}
          {hasWallet && !inMiniPay && (
            <button onClick={() => { onConnect(); onClose(); }} className="brutal-sm brutal-press rounded-2xl bg-[#34d399] px-6 py-3 font-bold text-[#053b27]">
              {tr.connectWallet}
            </button>
          )}
          {emailLogin && (
            <EmailLoginButton onBeforeLogin={onClose} label={tr.emailLogin} className="brutal-sm brutal-press rounded-2xl bg-[#38bdf8] px-6 py-3 font-bold text-[#082f49]" />
          )}
          {reason === "daily" && onPractice ? (
            <button onClick={onPractice} className="brutal-sm brutal-press rounded-2xl bg-surface px-6 py-3 font-bold text-white">
              {tr.walletSheet.practiceInstead}
            </button>
          ) : (
            <p className="text-center text-[11px] text-neutral-400">{tr.connectBenefit}</p>
          )}
        </div>
      )}
    </Sheet>
  );
}

// Menú de Bordy: lo que abre el FAB. Antes iba directo al tutorial, que era
// un solo destino para el elemento más visible de la pantalla. Ahora es la
// puerta a lo que el jugador podría querer — todo ya existía, aquí solo se
// junta en un sitio donde se encuentre. "Tienda" reusa el `CoinShop` real
// (Santiago, plan v2 §5) por `onShop`, no una implementación propia.
type LearnMode = "daily" | "region" | "flag" | "outline" | "practice";
function BordyMenuSheet({
  onClose,
  currentMode,
  onReplayTutorial,
  onLearn,
  onProfile,
  onSettings,
  onShop,
  tr,
}: {
  onClose: () => void;
  /** Modo que se está jugando ahora, o null si se está en el inicio. */
  currentMode: LearnMode | null;
  onReplayTutorial: (m: LearnMode) => void;
  onLearn: (m: LearnMode) => void;
  onProfile: () => void;
  onSettings: () => void;
  onShop: () => void;
  tr: ReturnType<typeof t>;
}) {
  // Nombre legible de cada modo, para el título del tutorial y la lista.
  const MODE_NAME: Record<LearnMode, string> = {
    daily: tr.modes.dailyTitle,
    region: tr.modes.regionsTitle,
    flag: tr.quiz.flagTitle,
    outline: tr.quiz.outlineTitle,
    practice: tr.practiceMode,
  };
  const MODE_ICON: Record<LearnMode, string> = {
    daily: "🌍", region: "🗺️", flag: "🏳️", outline: "🗺️", practice: "🎓",
  };
  const learnList: LearnMode[] = ["daily", "region", "flag", "outline", "practice"];
  const items: { icon: string; label: string; hint: string; onClick: () => void }[] = [
    { icon: "🪙", label: tr.bordyMenu.shop, hint: tr.bordyMenu.shopHint, onClick: onShop },
    { icon: "👤", label: tr.bordyMenu.profile, hint: tr.bordyMenu.profileHint, onClick: onProfile },
    { icon: "⚙️", label: tr.bordyMenu.settings, hint: tr.bordyMenu.settingsHint, onClick: onSettings },
  ];
  return (
    <Sheet
      onClose={onClose}
      label={tr.bordyMenu.title}
      title={
        <div className="flex items-center gap-3 mb-4">
          <Bordy mood="idle" className="w-12 h-14 flex-none" />
          <div>
            <h3 className="font-display font-bold text-white text-lg leading-tight">{tr.bordyMenu.title}</h3>
            <p className="text-xs text-neutral-300">{tr.bordyMenu.sub}</p>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-2">
        {/* Tutorial CONTEXTUAL: si se está jugando un modo, Bordy ofrece el
            tutorial de ESE modo; si se está en el inicio, deja elegir cuál
            aprender de una lista. */}
        {currentMode ? (
          <button
            onClick={() => { onReplayTutorial(currentMode); onClose(); }}
            className="panel brutal-sm brutal-press flex items-center gap-3 p-3 text-left rounded-xl border border-gold/30"
          >
            <span className="text-2xl w-8 text-center flex-none">🎓</span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-white text-sm leading-tight">{tr.bordyMenu.replayTutorial}</span>
              <span className="block text-[11px] text-neutral-400">{MODE_NAME[currentMode]}</span>
            </span>
            <span className="text-gold text-xl flex-none">→</span>
          </button>
        ) : (
          <div className="panel p-3 rounded-xl flex flex-col gap-2">
            <span className="text-[11px] uppercase tracking-[0.14em] text-neutral-400 flex items-center gap-1.5">
              🎓 {tr.bordyMenu.learnTitle}
            </span>
            <div className="grid grid-cols-1 gap-1.5">
              {learnList.map((m) => (
                <button
                  key={m}
                  onClick={() => { onLearn(m); onClose(); }}
                  className="brutal-sm brutal-press flex items-center gap-3 p-2.5 text-left rounded-lg bg-surface/60"
                >
                  <span className="text-xl w-7 text-center flex-none">{MODE_ICON[m]}</span>
                  <span className="flex-1 min-w-0 font-semibold text-white text-sm leading-tight">{MODE_NAME[m]}</span>
                  <span className="text-gold text-lg flex-none">→</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {items.map((it) => (
          <button
            key={it.label}
            onClick={() => { it.onClick(); onClose(); }}
            className="panel brutal-sm brutal-press flex items-center gap-3 p-3 text-left rounded-xl"
          >
            <span className="text-2xl w-8 text-center flex-none">{it.icon}</span>
            <span className="flex-1 min-w-0">
              <span className="block font-bold text-white text-sm leading-tight">{it.label}</span>
              <span className="block text-[11px] text-neutral-400">{it.hint}</span>
            </span>
            <span className="text-gold text-xl flex-none">→</span>
          </button>
        ))}
        <a
          href={SUPPORT_MAILTO}
          onClick={onClose}
          className="panel brutal-sm brutal-press flex items-center gap-3 p-3 text-left rounded-xl"
        >
          <span className="text-2xl w-8 text-center flex-none">💬</span>
          <span className="flex-1 min-w-0">
            <span className="block font-bold text-white text-sm leading-tight">{tr.bordyMenu.support}</span>
            <span className="block text-[11px] text-neutral-400">{tr.bordyMenu.supportHint}</span>
          </span>
          <span className="text-gold text-xl flex-none">→</span>
        </a>
      </div>
    </Sheet>
  );
}

// Sheet de ajustes: agrupa idioma + música + efectos detrás del ⚙️ del header
// (a 360px no caben como controles sueltos; ver comentario en el header).
function SettingsSheet({
  onClose,
  locale,
  onChangeLocale,
  musicMuted,
  onToggleMusic,
  sfxMuted,
  onToggleSfx,
  theme,
  onChangeTheme,
  tr,
}: {
  onClose: () => void;
  locale: Locale;
  onChangeLocale: (l: Locale) => void;
  musicMuted: boolean;
  onToggleMusic: () => void;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  theme: Theme;
  onChangeTheme: (t: Theme) => void;
  tr: ReturnType<typeof t>;
}) {
  return (
    <Sheet onClose={onClose} title={tr.settingsSheet.title}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-neutral-200 flex items-center gap-2">
            <span>🌐</span>{tr.settingsSheet.language}
          </span>
          <LanguageSelect locale={locale} onChange={onChangeLocale} />
        </div>
        {/* Tema de color: segmentado de 2 opciones. El activo usa el propio oro
            del tema (que cambia con él), así el control se ve dentro de su tema. */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-neutral-200 flex items-center gap-2">
            <span>🎨</span>{tr.settingsSheet.theme}
          </span>
          <div className="flex gap-1.5">
            {(["default", "premium"] as Theme[]).map((th) => (
              <button
                key={th}
                onClick={() => onChangeTheme(th)}
                aria-pressed={theme === th}
                className={`brutal-sm brutal-press rounded-lg px-3 py-1.5 text-xs font-bold ${
                  theme === th ? "bg-gold text-surface" : "bg-surface text-neutral-300"
                }`}
              >
                {tr.settingsSheet.themes[th]}
              </button>
            ))}
          </div>
        </div>
        <AudioToggle label={tr.music} icon="🎵" on={!musicMuted} onToggle={onToggleMusic} />
        <AudioToggle label={tr.effects} icon="✨" on={!sfxMuted} onToggle={onToggleSfx} />
      </div>
    </Sheet>
  );
}

// Botón de "volver" del flujo pre-juego
// Modal de elección de nombre al registrarse (pendiente i18n como los coachmarks)
// Teléfono sin verificar en MiniPay: explica por qué y deja volver a
// comprobar tras verificarlo (MiniPay no tiene deeplink a esa pantalla).
function PhoneRequired({
  tr, checking, still, onRecheck, onClose,
}: {
  tr: ReturnType<typeof t>;
  checking: boolean;
  still: boolean;
  onRecheck: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      onClose={onClose}
      label={tr.phone.title}
      z={66}
      className="pop-in"
      title={
        <div className="flex items-center gap-3 mb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bordy-m2.webp" alt="Bordy" className="w-12 h-14 object-contain flex-none bordy-float-sm" />
          <h3 className="font-display font-bold text-white text-lg leading-tight">📱 {tr.phone.title}</h3>
        </div>
      }
    >
      <p className="text-sm text-neutral-200 leading-relaxed">{tr.phone.body}</p>
      <p className="text-sm text-gold mt-2 leading-relaxed">{tr.phone.how}</p>
      {still && <p className="text-center text-sm text-rose-400 mt-3">{tr.phone.still}</p>}
      <button
        onClick={onRecheck}
        disabled={checking}
        className={`btn-3d font-display font-bold text-base px-6 py-3 w-full mt-4 ${checking ? "animate-pulse" : ""}`}
      >
        {checking ? tr.phone.checking : tr.phone.recheck}
      </button>
      <button onClick={onClose} className="block mx-auto mt-3 text-[11px] text-neutral-400 underline active:scale-95 transition">
        {tr.phone.close}
      </button>
    </Sheet>
  );
}

function NamePrompt({
  tr,
  initial,
  onSave,
  onSkip,
}: {
  tr: ReturnType<typeof t>;
  initial: string;
  onSave: (name: string) => void;
  onSkip: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const clean = draft.trim();
  return (
    // z alto: puede convivir con otros overlays y debe quedar encima.
    <Sheet
      onClose={onSkip}
      label={tr.name.title}
      z={65}
      className="pop-in"
      title={
        <div className="flex items-center gap-3 mb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/bordy-m2.webp" alt="Bordy" className="w-12 h-14 object-contain flex-none bordy-float-sm" />
          <div>
            <h3 className="font-display font-bold text-white text-lg leading-tight">{tr.name.title}</h3>
            <p className="text-xs text-neutral-300">{tr.name.sub}</p>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); if (clean) onSave(clean); }} className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={16}
          autoFocus
          placeholder={tr.namePlaceholder}
          className="flex-1 rounded-xl bg-base border border-lavender/40 px-4 py-3 text-base text-white outline-none focus:border-gold/70"
        />
        <button type="submit" disabled={!clean} className="btn-3d font-display font-bold text-base px-6 disabled:opacity-40">
          {tr.name.save}
        </button>
      </form>
      <button onClick={onSkip} className="block mx-auto mt-3 text-[11px] text-neutral-400 underline active:scale-95 transition">
        {tr.name.skip}
      </button>
    </Sheet>
  );
}


function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

// Ficha de pista: icono grande, nombre corto y precio. `title` es el nombre
// largo, para lectores de pantalla.
function HintButton({ icon, active, busy, locked, onClick, label, title, price, fmt }: { icon: string; active: boolean; busy: boolean; locked: boolean; onClick: () => void; label: string; title: string; price: number; fmt: (usdt: number) => string }) {
  return (
    <button
      onClick={onClick}
      disabled={active || busy || locked}
      aria-label={`${title} · ${fmt(price)}`}
      className={`brutal-sm brutal-press flex min-w-0 flex-col items-center gap-1 rounded-xl px-1.5 py-2.5 text-center ${
        active ? "bg-amber-300 text-surface" : busy ? "bg-surface text-white animate-pulse" : `bg-surface text-white ${locked ? "opacity-50" : ""}`
      }`}
    >
      <span className="text-2xl leading-none" aria-hidden>{active ? "✅" : busy ? "⏳" : icon}</span>
      <span className="font-display text-[11px] font-bold leading-tight">{label}</span>
      {!active && <span className="font-mono text-[11px] font-bold tabular-nums text-gold">{fmt(price)}</span>}
    </button>
  );
}

// Selector de idioma. `compact` = versión de header (solo el globo 🌐);
// sin `compact` = versión con etiqueta para el tab Perfil. Los 4 idiomas
// (es/en/fr/pt) ya están traducidos en STRINGS.
function LanguageSelect({ locale, onChange, compact }: { locale: Locale; onChange: (l: Locale) => void; compact?: boolean }) {
  return (
    <div className="relative inline-flex shrink-0 items-center">
      <span className="pointer-events-none absolute left-2 text-xs">🌐</span>
      <select
        value={locale}
        onChange={(e) => onChange(e.target.value as Locale)}
        aria-label="Language"
        className={
          compact
            ? "appearance-none h-11 rounded-full bg-white/5 border border-lavender/25 pl-5 pr-1.5 text-xs font-semibold text-white outline-none focus:border-gold/50 active:scale-95 transition"
            : "appearance-none rounded-md border border-lavender/25 bg-surface/70 pl-7 pr-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-gold/50"
        }
      >
        {/* Colores explícitos en cada option: el popup nativo hereda fondo
            claro en algunos navegadores y el texto blanco quedaba ilegible. */}
        {LOCALES.map((l) => (
          <option key={l} value={l} style={{ background: "var(--surface)", color: "#fff" }}>{compact ? l.toUpperCase() : LOCALE_LABELS[l]}</option>
        ))}
      </select>
    </div>
  );
}

// Selector de país: todos los del juego, ordenados por su nombre en el idioma
// actual (Intl.DisplayNames, nunca traducidos a mano). "" = automático.
function CountrySelect({ value, autoLabel, locale, onChange }: { value: string; autoLabel: string; locale: Locale; onChange: (code: string) => void }) {
  const options = useMemo(
    () => PICKABLE_CODES.map((c) => ({ c, n: regionName(c, locale) })).sort((a, b) => a.n.localeCompare(b.n, locale)),
    [locale],
  );
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Country"
      className="appearance-none min-w-0 max-w-[55%] truncate rounded-md border border-lavender/25 bg-surface/70 px-3 py-1.5 text-xs font-semibold text-white outline-none focus:border-gold/50"
    >
      <option value="" style={{ background: "var(--surface)", color: "#fff" }}>{autoLabel}</option>
      {options.map(({ c, n }) => (
        <option key={c} value={c} style={{ background: "var(--surface)", color: "#fff" }}>{n}</option>
      ))}
    </select>
  );
}

// Interruptor de audio (música / efectos) estilo switch, con estado on/off.
function AudioToggle({ label, icon, on, onToggle }: { label: string; icon: string; on: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-neutral-200 flex items-center gap-2">
        <span>{icon}</span>{label}
      </span>
      <button
        onClick={onToggle}
        role="switch"
        aria-checked={on}
        aria-label={label}
        className={`relative w-12 h-7 rounded-full border transition ${on ? "bg-gold/80 border-gold" : "bg-base border-lavender/30"}`}
      >
        <span className={`absolute top-1 w-5 h-5 rounded-full transition-all ${on ? "left-6 bg-surface" : "left-1 bg-neutral-400"}`} />
      </button>
    </div>
  );
}

// Selector de nivel: control segmentado Fácil / Medio / Difícil. Cambiar de
// nivel carga el reto y el ranking de ese nivel (cada uno es independiente).
// LevelSelect se movió a ./components/LevelSelect para compartirlo con las
// pantallas previas de Bandera/Contorno y Práctica.

type ChipKind = Status;
function CountryChip({ code, name, kind }: { code: string; name: string; kind: ChipKind }) {
  const styles: Record<ChipKind, string> = {
    start: "border-cyan-400/50 text-cyan-100",
    end: "border-fuchsia-400/50 text-fuchsia-100",
    green: "border-emerald-400/50 text-emerald-100",
    yellow: "border-yellow-400/50 text-yellow-100",
    red: "border-rose-400/50 text-rose-100",
  };
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl border bg-surface/55 backdrop-blur-sm px-3 py-2 min-w-[84px] ${styles[kind]}`}>
      <Flag code={code} size={30} />
      <span className="text-[11px] font-medium mt-1 text-center leading-tight">{name}</span>
    </div>
  );
}

// Ganadores del último día cerrado, una card por nivel. Es INFORMATIVA:
// el reclamo vive en un solo sitio, el Perfil, para que el jugador no tenga
// que buscarlo en dos pantallas. Si el ganador eres tú y aún no lo cobraste,
// esta tarjeta te lleva allí.
//
// Mismo lenguaje que "Ganadores de la semana pasada" de la liga: card
// neo-brutalista, avatar, borde dorado para el ganador y bloque dorado
// sólido si eres tú. En vez de puesto, cada fila lleva la identidad de su
// nivel (icono + color de LevelSelect), y van de mayor a menor premio.
//
// El estado "Reclamado" sale de `claimed` del CONTRATO, nunca de un estado
// local: así sigue diciendo la verdad tras recargar o si cobraste desde otro
// dispositivo.
const WINNER_LEVEL_ORDER: Difficulty[] = ["hard", "medium", "easy"];

function WinnersCard({
  tr,
  locale,
  cycle,
  names,
  myId,
  onGoToProfile,
  panel,
  fmt,
}: {
  tr: ReturnType<typeof t>;
  locale: Locale;
  cycle: LastCycle | null;
  names: Record<string, string>;
  myId: string;
  onGoToProfile: () => void;
  panel: string;
  fmt: (usdt: number) => string;
}) {
  if (!cycle) {
    return (
      <section className={`${panel} p-3`}>
        <h3 className="text-center font-display text-sm font-bold text-white mb-1">🏆 {tr.winnersTitle}</h3>
        <p className="text-sm text-neutral-300 text-center py-2">{tr.winnersEmpty}</p>
      </section>
    );
  }

  const me = myId.toLowerCase();
  // `cycle.day` es el índice del CONTRATO (días desde el epoch), no el
  // YYYYMMDD de Supabase: se pinta como fecha, que es lo que el jugador
  // reconoce. En UTC, que es el reloj del juego.
  const fecha = new Date(cycle.day * 86_400_000).toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const winners = [...cycle.winners].sort(
    (a, b) => WINNER_LEVEL_ORDER.indexOf(a.level) - WINNER_LEVEL_ORDER.indexOf(b.level)
  );

  return (
    <section className={`${panel} p-3 flex flex-col gap-1.5`}>
      <div className="flex items-baseline justify-between gap-2 mb-0.5">
        <h3 className="font-display text-sm font-bold text-white">🏆 {tr.winnersTitle}</h3>
        <span className="text-[11px] text-neutral-400 tabular-nums">{fecha}</span>
      </div>

      <ol className="flex flex-col gap-1.5">
        {winners.map((w) => {
          const meta = LEVEL_META[w.level];
          const mine = !!w.winner && w.winner === me;
          const label = w.winner ? names[w.winner] || `${tr.anonPlayer} ${shortId(w.winner)}` : tr.noWinner;

          return (
            <li
              key={`${cycle.day}-${w.level}`}
              className={`brutal-sm grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-lg px-2 py-2 ${
                mine
                  ? "bg-gold text-surface"
                  : w.winner
                    ? "bg-gold/15 text-neutral-100 ring-2 ring-gold"
                    : "bg-surface text-neutral-400"
              }`}
            >
              {w.winner ? (
                <PlayerAvatar id={w.winner} label={label} size={30} />
              ) : (
                <span aria-hidden className="grid h-[30px] w-[30px] place-items-center rounded-full border-2 border-dashed border-lavender/30 text-xs">
                  —
                </span>
              )}

              <span className="flex min-w-0 flex-col leading-tight">
                {/* El color del nivel solo sobre fondo oscuro: en la fila
                    propia (bloque dorado) no tendría contraste. */}
                <span
                  className="text-[10px] font-bold uppercase tracking-wider"
                  style={mine ? undefined : { color: meta.color }}
                >
                  {meta.icon} {tr.levels[w.level]}
                </span>
                <span className="truncate text-sm font-semibold" title={label}>
                  {mine ? tr.liga.youNamed(label) : label}
                </span>
              </span>

              <span className="flex flex-col items-end gap-1 leading-tight">
                {w.winner ? (
                  <span className={`font-mono text-sm font-bold tabular-nums ${mine ? "text-surface" : "text-amber-300"}`}>
                    {fmt(w.amount)}
                  </span>
                ) : (
                  <span className="font-mono text-xs tabular-nums">—</span>
                )}

                {w.winner && w.claimed && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      mine ? "bg-surface/15 text-surface" : "bg-emerald-400/10 text-emerald-300"
                    }`}
                  >
                    ✓ {tr.prizeClaimedLabel}
                  </span>
                )}

                {mine && !w.claimed && (
                  <button
                    onClick={onGoToProfile}
                    className="brutal-sm brutal-press rounded-md bg-surface px-2 py-0.5 text-[10px] font-bold text-gold"
                  >
                    {tr.claimInProfile}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// Premios cobrados desde este dispositivo, por wallet (ver `claimedRows`).
// Se quedan 3 días de contrato: de sobra para que cualquier nodo se ponga al
// día, y poco para que la tarjeta no acumule filas viejas de "Reclamado".
const CLAIMED_KEEP_DAYS = 3;
const contractToday = () => Math.floor(Date.now() / 86_400_000);

function readClaimed(addr: string): ClaimablePrize[] {
  if (!addr) return [];
  try {
    const raw = localStorage.getItem(`frontle-claimed-${addr.toLowerCase()}`);
    const rows = raw ? (JSON.parse(raw) as ClaimablePrize[]) : [];
    return rows.filter((p) => p.day >= contractToday() - CLAIMED_KEEP_DAYS);
  } catch {
    return [];
  }
}

function writeClaimed(addr: string, rows: ClaimablePrize[]) {
  if (!addr) return;
  try { localStorage.setItem(`frontle-claimed-${addr.toLowerCase()}`, JSON.stringify(rows)); } catch {}
}

// El ÚNICO sitio donde se reclama. Lista todos los (día, nivel) que el
// contrato diario confirma cobrables, no solo los del último ciclo, y los
// (semana, puesto) de la liga semanal.
function PrizesCard({
  tr,
  prizes,
  claimed,
  weekly,
  weeklyClaimed,
  claimingKey,
  notice,
  justClaimed,
  onClaim,
  onClaimWeekly,
  panel,
  fmt,
}: {
  tr: ReturnType<typeof t>;
  prizes: ClaimablePrize[];
  claimed: ClaimablePrize[];
  weekly: WeeklyPrize[];
  weeklyClaimed: WeeklyPrize[];
  claimingKey: string | null;
  notice: { text: string; ok: boolean } | null;
  justClaimed: string | null;
  onClaim: (day: number, level: Difficulty) => void;
  onClaimWeekly: (week: number, place: number) => void;
  panel: string;
  fmt: (usdt: number) => string;
}) {
  // Diario y semanal comparten fila: cambian la clave, la etiqueta y a qué
  // contrato va el reclamo.
  type Row = { key: string; amount: number; tag: string; claim: () => void };
  const daily = (p: ClaimablePrize): Row => ({
    key: `${p.day}-${p.level}`,
    amount: p.amount,
    tag: tr.levels[p.level],
    claim: () => onClaim(p.day, p.level),
  });
  const week = (p: WeeklyPrize): Row => ({
    key: `w${p.week}-${p.place}`,
    amount: p.amount,
    tag: tr.weeklyPrizeTag(p.place),
    claim: () => onClaimWeekly(p.week, p.place),
  });
  const pending = [...prizes.map(daily), ...weekly.map(week)];
  const done = [...claimed.map(daily), ...weeklyClaimed.map(week)];

  return (
    <section className={`${panel} p-3`}>
      <p className="text-[10px] uppercase tracking-widest text-amber-300 mb-2 text-center">{tr.prizesTitle}</p>
      <ul className="flex flex-col gap-2">
        {pending.map((p) => (
          <li
            key={p.key}
            className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2"
          >
            <span className="text-sm text-amber-100">
              {tr.prizeRow(fmt(p.amount))} <span className="text-amber-300/80">· {p.tag}</span>
            </span>
            <button
              onClick={p.claim}
              disabled={claimingKey !== null}
              className="brutal-sm brutal-press rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-bold text-surface disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {claimingKey === p.key ? tr.prizeClaiming : tr.prizeClaim}
            </button>
          </li>
        ))}
        {/* Ya cobrados: quedan a la vista con el botón bloqueado en
            "Reclamado", para que el jugador vea que se hizo. */}
        {done.map((p) => {
          const celebrating = justClaimed === p.key;
          return (
            <li
              key={`done-${p.key}`}
              className={`relative overflow-hidden flex items-center justify-between gap-3 rounded-lg border border-emerald-400/30 bg-emerald-400/5 px-3 py-2 ${
                celebrating ? "claim-flash" : ""
              }`}
            >
              {celebrating &&
                ["-18px", "0px", "16px", "30px"].map((dx, i) => (
                  <span
                    key={dx}
                    className="claim-spark right-6 bottom-2 text-sm"
                    style={{ ["--dx" as string]: dx, animationDelay: `${i * 70}ms` }}
                    aria-hidden="true"
                  >
                    ✨
                  </span>
                ))}
              <span className="text-sm text-neutral-200">
                {p.amount > 0 ? tr.prizeRow(fmt(p.amount)) : tr.prizesTitle}{" "}
                <span className="text-neutral-400">· {p.tag}</span>
              </span>
              <button
                disabled
                className="rounded-lg border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-300 cursor-default"
              >
                ✓ {tr.prizeClaimedLabel}
              </button>
            </li>
          );
        })}
      </ul>
      {notice && (
        <p role="status" className={`mt-2 text-center text-sm ${notice.ok ? "text-emerald-400" : "text-rose-400"}`}>{notice.text}</p>
      )}
    </section>
  );
}

// Traduce una marca del día al modelo común del leaderboard. Compartida por
// la tabla completa (RankingCard, pestaña Ranking) y por el asomo del Home
// del podio: las dos tienen que identificar al jugador igual.
function scoreToEntry(r: ScoreEntry, tr: ReturnType<typeof t>, myId: string): LeaderEntry {
  const mine = !!myId && r.playerId === myId;
  // El nombre manda. Quien jugó antes de que existiera el perfil no tiene
  // ninguno: se le identifica con la etiqueta genérica y la dirección
  // truncada, que MiniPay solo admite como pista secundaria, nunca como
  // identidad principal.
  const name = r.name || `${tr.anonPlayer} ${shortId(r.playerId)}`;
  return {
    id: r.playerId,
    label: mine ? tr.liga.youNamed(name) : name,
    mine,
    // La bandera es del país de la IP, no del jugador: se queda como
    // adorno junto al nombre, igual que estaba en la tabla anterior.
    badge: <Flag code={r.countryCode} size={18} />,
    stat: (
      <>
        {r.countries} <span className="text-[10px] opacity-70">{tr.colRoute}</span>
      </>
    ),
    sub: formatTime(r.timeMs),
  };
}

// Filas que enseña la tabla diaria (podio incluido). Más abajo solo la propia.
const RANK_TOP = 20;
// Tiempo mínimo para poder responder en el reto diario (= scores_min_time).
const MIN_SUBMIT_MS = 2000;

function RankingCard({
  tr,
  board,
  loading,
  best,
  panel,
  myId,
  alias,
  levelLabel,
}: {
  tr: ReturnType<typeof t>;
  board: DailyBoard;
  loading: boolean;
  best: number | null;
  panel: string;
  myId: string;
  alias: string;
  levelLabel: string;
}) {
  const toEntry = (r: ScoreEntry) => scoreToEntry(r, tr, myId);

  // Se enseña el top y, si el jugador queda más abajo, su fila al final con
  // su puesto real — para que sepa dónde está sin recorrer cientos de filas.
  // El puesto lo calcula la base: el cliente ya no baja la tabla entera.
  const podium = board.top.slice(0, 3).map(toEntry);
  const restRows = board.top.slice(3, RANK_TOP).map(toEntry);
  const mineOut = board.me && board.me.rank > RANK_TOP ? board.me : null;

  return (
    <section className={`${panel} p-3`}>
      <p className="text-[10px] uppercase tracking-widest text-neutral-300 mb-2 text-center">
        🏆 {tr.rankingTitle} · {levelLabel}
        {!loading && board.players > 0 && <> · {tr.rankTabs.players(board.players)}</>}
      </p>
      {loading ? (
        <GlobeLoader label={tr.rankingLoading} size="sm" className="py-3" />
      ) : board.players === 0 ? (
        <p className="text-sm text-neutral-300 text-center py-2">{tr.rankingEmpty}</p>
      ) : (
        <>
          {/* Mismo lenguaje que la liga semanal: podio para los 3 primeros y
              cards del 4.º en adelante. Lo que cambia es la métrica — aquí no
              hay un número de puntos sino DOS datos, países y tiempo, que es
              el desempate. Van como stat y sub. */}
          {/* Solo el #1 de cada nivel cobra el diario: el podio de 3 se leía
              como "los tres ganan" (así es en la liga semanal). */}
          <p className="mb-1 rounded-lg border border-gold/30 bg-gold/10 px-2 py-1 text-center text-[11px] font-semibold text-gold">
            {tr.dailyPrizeRule}
          </p>
          <Podium items={podium} prizeLabel={tr.podiumPrize} />
          {restRows.length > 0 && (
            <div className="mt-2 flex flex-col gap-1.5">
              <div className={`${RANK_GRID} px-2 text-[10px] uppercase tracking-widest text-neutral-400`}>
                <span>#</span>
                <span>{tr.colPlayer}</span>
                <span className="text-right">{tr.colRoute} · {tr.colTime}</span>
              </div>
              <ol className="flex flex-col gap-1.5">
                {restRows.map((entry, i) => (
                  <RankRow key={entry.id} pos={i + 4} entry={entry} />
                ))}
              </ol>
            </div>
          )}
          {mineOut && (
            <div className="mt-1.5 flex flex-col gap-1.5">
              {/* Marca el salto: sin esto, un 30.º pegado al 20.º se lee como 21.º */}
              <p className="text-center text-xs leading-none text-neutral-500" aria-hidden>
                ···
              </p>
              <ol>
                <RankRow pos={mineOut.rank} entry={toEntry(mineOut.entry)} />
              </ol>
            </div>
          )}
        </>
      )}
      <p className="text-[11px] text-neutral-400 mt-2 text-center">
        {/* Mismo criterio que la tabla: nombre, o etiqueta + dirección. */}
        {myId ? `${alias || `${tr.anonPlayer} ${shortId(myId)}`} · ` : ""}
        {best !== null ? `${tr.bestToday(best)} · ` : ""}{tr.rankingNote}
      </p>
    </section>
  );
}

function WinCard({
  tr,
  confetti,
  guesses,
  optimal,
  timeMs,
  chain,
  squares,
  levelLabel,
  onRetry,
  retryPrice,
  retryBusy,
  payError,
  showDeposit,
  onHome,
  hasWallet,
  inRanking,
  inMiniPay,
  onConnect,
  winStats,
  returnBonus,
  passSlot,
  panel,
  fmt,
}: {
  tr: ReturnType<typeof t>;
  confetti: boolean;
  guesses: number;
  optimal: number;
  timeMs: number;
  chain: string[];
  squares: Square[];
  levelLabel: string;
  onRetry: () => void;
  retryPrice: number;
  retryBusy: boolean;
  payError: string | null;
  showDeposit: boolean;
  onHome: () => void;
  hasWallet: boolean;
  inRanking: boolean;
  inMiniPay: boolean;
  onConnect: () => void;
  winStats: {
    loading: boolean;
    xp: number;
    weekly: WeeklyStanding | null;
    daily: DailyStanding | null;
  } | null;
  returnBonus: ReturnBonus;
  /** Tarjeta del pase con el sello de hoy recién puesto (0040). */
  passSlot: React.ReactNode;
  panel: string;
  fmt: (usdt: number) => string;
}) {
  const perfect = guesses <= optimal;
  const stars: 1 | 2 | 3 = perfect ? 3 : guesses <= optimal + 1 ? 2 : 1;

  // Texto que acompaña a la imagen — spoiler-free (sin las banderas de la ruta).
  const shareText = `🌍 Frontle · ${tr.modes.dailyTitle}\n${tr.winText(guesses, optimal, perfect)} · ${formatTime(timeMs)}\n${SITE_HOST}`;

  // Piezas de confeti del gradiente prisma: dispersión determinista por índice
  // (nada aleatorio en render — consistencia SSR/cliente).
  // En modo navidad el confeti va en rojo, blanco, verde y oro.
  const navidad = useNavidad();
  const PRISM = navidad ? ["#ef4444", "#ffffff", "#22c55e", "#fcff52"] : ["#c084fc", "#a855f7", "#ffffff", "#fcff52"];
  const pieces = confetti && perfect ? Array.from({ length: 14 }, (_, i) => i) : [];

  return (
    <section className={`${panel} relative overflow-hidden p-5 text-center`}>
      {pieces.length > 0 && (
        <div aria-hidden className="absolute inset-0 pointer-events-none">
          {pieces.map((i) => (
            <span
              key={i}
              className="confetti-piece"
              style={{
                background: PRISM[i % PRISM.length],
                left: `${8 + ((i * 37) % 84)}%`,
                ["--dx" as string]: `${((i % 7) - 3) * 16}px`,
                ["--rot" as string]: `${180 + ((i * 53) % 180)}deg`,
                animationDelay: `${(i % 5) * 0.07}s`,
              }}
            />
          ))}
        </div>
      )}
      {/* El prisma se reserva para la celebración: solo la ruta óptima lo luce. */}
      <div className={`text-3xl font-black ${perfect ? "prism-text" : "text-white"}`}>{perfect ? tr.winPerfect : tr.winNormal}</div>
      <PrecisionStars count={stars} label={tr.starsLabel(stars)} />
      <p className="text-neutral-200 mt-2">{tr.winText(guesses, optimal, perfect)}</p>
      <p className="text-neutral-300 mt-1 font-mono">⏱️ {tr.timeLabel}: {formatTime(timeMs)}</p>
      {/* Puntos Frontle (GAM-5): se ganan por resolver, aunque no ganes el
          pot. El total vive en Perfil (vista player_progress). */}
      <p className="pop-in mt-2 inline-block rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-semibold text-gold">
        ✨ {tr.points.earned(POINTS_PER_SOLVE)}
      </p>
      {/* Pase de bienvenida: el sello de hoy cae aquí, recién ganado. */}
      {passSlot && <div className="mt-3 text-left">{passSlot}</div>}
      {/* Bono de regreso (0039): el primer día se promete, el segundo se paga. */}
      {!passSlot && returnBonus && (
        <div className={`pop-in brutal-sm mt-3 rounded-xl px-4 py-3 ${returnBonus === "granted" ? "bg-gold text-deep" : "reto-brillo bg-[#6c2bd9] text-white"}`}>
          <p className="font-display text-lg font-black leading-tight">
            {returnBonus === "granted" ? tr.retorno.grantedTitle(RETURN_BONUS_COINS) : tr.retorno.tomorrowTitle(RETURN_BONUS_COINS)}
          </p>
          <p className={`mt-1 text-xs ${returnBonus === "granted" ? "text-deep/80" : "text-white/85"}`}>
            {returnBonus === "granted" ? tr.retorno.grantedSub : tr.retorno.tomorrowSub}
          </p>
        </div>
      )}
      {/* Liga v2: qué le dejó esta victoria — XP de la semana y los dos puestos
          que el jugador puede mover (liga semanal y ranking de hoy). */}
      {winStats && (
        <div className="pop-in mt-3 rounded-xl border border-lavender/25 bg-base px-4 py-3">
          {winStats.loading ? (
            <GlobeLoader label={tr.xpWin.loading} size="sm" className="py-2" />
          ) : (
            <>
              {winStats.xp > 0 ? (
                <p className="text-center font-display text-3xl font-black text-gold">
                  {tr.xpWin.gained(winStats.xp)}
                </p>
              ) : (
                // Sin XP nuevo no es un fallo: el reintento del mismo nivel ya
                // cobró su XP. Decirlo evita que parezca que se perdió algo.
                <p className="text-center text-xs text-neutral-400">{tr.xpWin.alreadyEarned}</p>
              )}
              {winStats.weekly || winStats.daily ? (
                <dl className="mt-3 flex flex-col gap-1.5">
                  {winStats.weekly && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-xs text-neutral-300">🏆 {tr.xpWin.weeklyLabel}</dt>
                      <dd className="text-right">
                        <span className="font-display text-base font-bold text-white">
                          {tr.xpWin.position(winStats.weekly.rank, winStats.weekly.players)}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-amber-200">
                          {tr.xpWin.total(winStats.weekly.xp)}
                        </span>
                      </dd>
                    </div>
                  )}
                  {winStats.daily && (
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <dt className="text-xs text-neutral-300">📅 {tr.xpWin.dailyLabel}</dt>
                      <dd className="font-display text-base font-bold text-white">
                        {tr.xpWin.position(winStats.daily.rank, winStats.daily.players)}
                      </dd>
                      {/* El puesto es en vivo: recién terminado se puede ir 2.º
                          de 8 y cerrar 41.º. Y solo el #1 cobra. */}
                      <dd
                        className={`mt-0.5 basis-full text-[11px] leading-snug ${
                          winStats.daily.rank === 1 ? "text-gold" : "text-neutral-400"
                        }`}
                      >
                        {winStats.daily.rank === 1 ? tr.xpWin.dailyLeading : tr.xpWin.dailyProvisional}
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="mt-2 text-center text-[11px] text-neutral-400">{tr.xpWin.needWallet}</p>
              )}
            </>
          )}
        </div>
      )}
      <div className="mt-4">
        <ScoreCard
          data={{
            modeLabel: `${tr.modes.dailyTitle} · ${levelLabel}`,
            dateLabel: new Date().toLocaleDateString(),
            stars,
            squares,
            stats: [tr.winText(guesses, optimal, perfect), formatTime(timeMs)],
          }}
          shareText={shareText}
          label={tr.share}
          copiedLabel={tr.copied}
        />
      </div>
      <div className="flex flex-col gap-2 mt-4">
        {/* Siempre disponible: aun con marca perfecta se puede reintentar para mejorar el TIEMPO (desempate del ranking). */}
        <button
          onClick={onRetry}
          disabled={retryBusy}
          className={`brutal-sm brutal-press rounded-xl bg-surface px-6 py-3 font-bold text-white ${retryBusy ? "animate-pulse" : ""}`}
        >
          {retryBusy ? <>⏳ {tr.paying}</> : <>{tr.retry} <span className="opacity-70 text-sm">· {fmt(retryPrice)}</span></>}
        </button>
        {payError && <p className="text-xs text-rose-400">{payError}</p>}
        {showDeposit && (
          <div className="flex flex-col">
            <DepositButton label={tr.deposit} />
            <p className="text-[10px] text-neutral-400 text-center mt-1.5">{tr.usdtOnly}</p>
          </div>
        )}
        {/* Volver a la selección de nivel: jugar otro nivel (o revisar este). */}
        <button onClick={onHome} className="brutal-sm brutal-press rounded-xl bg-surface px-6 py-3 font-bold text-[#c4b5fd]">
          🎮 {tr.chooseLevel}
        </button>
        {/* Igual que en el sheet y el perfil: nunca "Conectar" dentro de
            MiniPay. Aquí `inRanking` ya es falso solo si el auto-connect
            del mount falló, pero ese camino degradado tampoco puede
            enseñar el botón. */}
        {!inRanking && hasWallet && !inMiniPay && (
          <button onClick={onConnect} className="brutal-sm brutal-press rounded-xl bg-[#34d399] px-6 py-3 font-bold text-[#053b27]">
            {tr.connectToRank}
          </button>
        )}
      </div>
      {!hasWallet && (
        <p className="text-xs text-amber-300/90 mt-3">{tr.noWallet}</p>
      )}
      <p className="text-xs text-neutral-300 mt-3">{tr.comeback}</p>
    </section>
  );
}
