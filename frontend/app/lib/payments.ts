// ============================================================
//  Frontle — Pagos on-chain (Celo / MiniPay)
//  Implementa `requestPayment` que el juego ya tiene cableado.
//  Pistas y reintentos se pagan con UN `USDT.transfer` a la tesorería,
//  etiquetado al final del calldata (ver DAILY_TAG). `credit-coins` lo
//  reenvía al pot del día de FrontleGame, igual que hacían antes
//  payAttempt() / buyHint(0|1|2) — que siguen en el contrato, sin uso.
//  Devuelve "success" SOLO si la transacción se confirmó on-chain.
// ============================================================

import { rememberDailyPayment, reportDailyPayment } from "./dailyPayments";
import { attribution } from "./attribution";
import {
  createWalletClient,
  createPublicClient,
  custom,
  http,
  defineChain,
  parseUnits,
  parseEther,
  formatUnits,
  type Address,
} from "viem";
import { celo } from "viem/chains";
import type { Difficulty } from "./game";

// Índice on-chain de cada nivel (FrontleGame v2: LEVEL_EASY=0/MEDIUM=1/HARD=2).
const LEVEL_INDEX: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

// --- Configuración de red / contrato (Celo Mainnet) --------------------
const CHAIN_ID: number = 42220; // Celo Mainnet
// FrontleGame v2 (niveles) — Celo Mainnet, desplegado 2026-07-05.
// ABI por (día,nivel): winnerOf/prize/claimed/claim. (v1 ganador único: 0x7Ea1…Fa09).
const GAME_ADDRESS: Address = "0xaDcA9A707F394509C8aA906B89B93cb222f2BeBE";
// FrontleGame v1 (ganador único, sin niveles). Ya no recibe pagos, pero
// conserva el historial de premios; /stats lo suma. El ganador se llevaba
// pot(día) entero, por eso el v1 no tiene `prize`.
const GAME_V1_ADDRESS: Address = "0x7Ea1EEB96Caf0b07E47354c349b8FdFC75B2Fa09";
// Día UTC en que se desplegó el v1 (2026-06-17): inicio del historial.
const FIRST_DAY = 20621;
const TOKEN_ADDRESS: Address = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e"; // USDT (USD₮)
const TOKEN_DECIMALS = 6; // USDT usa 6 decimales

// Contrato del pot semanal (liga v2). Se declara AQUÍ, con las otras
// direcciones, y no junto a la compra de monedas: CONTRACT_INFO lo lee al
// inicializar el módulo, y declararlo después lo dejaría en zona muerta.
const WEEKLY_ADDRESS = (process.env.NEXT_PUBLIC_WEEKLY_ADDRESS ?? "") as `0x${string}` | "";

// feeCurrency (CIP-64): adapter de USDT → el usuario paga el "network fee" en USDT
// y nunca ve "gas" ni CELO (requisito MiniPay). Para USDT/USDC se usa el ADAPTER, no el token.
const FEE_CURRENCY: Address | undefined = "0x0e2a3e05bc9a16f5292a6170456a710cb89c6f72";


// Reutiliza los serializers/formatters de Celo (soportan feeCurrency) apuntando a Sepolia.
const celoSepolia = defineChain({
  ...celo,
  id: 11142220,
  name: "Celo Sepolia",
  rpcUrls: { default: { http: ["https://forno.celo-sepolia.celo-testnet.org"] } },
});

const ACTIVE_CHAIN = CHAIN_ID === 42220 ? celo : celoSepolia;

// --- ABIs mínimos -------------------------------------------------------
const gameAbi = [
  { type: "function", name: "payAttempt", inputs: [], outputs: [], stateMutability: "nonpayable" },
  {
    type: "function",
    name: "buyHint",
    inputs: [{ name: "hintType", type: "uint8" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  { type: "function", name: "currentDay", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  {
    type: "function",
    name: "pot",
    inputs: [{ name: "day", type: "uint256" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "winnerOf",
    inputs: [
      { name: "day", type: "uint256" },
      { name: "level", type: "uint8" },
    ],
    outputs: [{ type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "prize",
    inputs: [
      { name: "day", type: "uint256" },
      { name: "level", type: "uint8" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "rolled",
    inputs: [{ name: "day", type: "uint256" }],
    outputs: [{ type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claimed",
    inputs: [
      { name: "day", type: "uint256" },
      { name: "level", type: "uint8" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claim",
    inputs: [
      { name: "day", type: "uint256" },
      { name: "level", type: "uint8" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  // Comisión de plataforma acumulada (el 20%). No es dinero de los jugadores.
  { type: "function", name: "protocolAccrued", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
] as const;

// ABI mínimo del v1, solo para las lecturas del histórico de /stats.
// Ojo: `pot(día)` ES el premio del ganador (no hay `prize` ni niveles).
const gameV1Abi = [
  { type: "function", name: "pot", inputs: [{ name: "day", type: "uint256" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "rolled", inputs: [{ name: "day", type: "uint256" }], outputs: [{ type: "bool" }], stateMutability: "view" },
  { type: "function", name: "protocolAccrued", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
] as const;

const erc20Abi = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "transfer",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
] as const;

// --- Mapeo reason → qué se paga -------------------------------------------
type Action = { fn: "payAttempt" } | { fn: "buyHint"; hintType: number };

// Etiqueta de los pagos del juego diario: "FRTL" + 1 byte de propósito, al
// final del calldata del transfer. El token ignora los bytes sobrantes; el
// servidor la lee para no confundir una pista de 0.05 con 5 monedas del
// mismo monto. Va firmada por el jugador, nadie más puede ponerla o quitarla.
// Debe coincidir con DAILY_TAG / DAILY_PURPOSES en supabase/functions/credit-coins.
const DAILY_TAG = "0x4652544c";
function dailySuffix(action: Action): `0x${string}` {
  const purpose = action.fn === "payAttempt" ? 1 : 2 + action.hintType; // 01 · 02..04
  return `${DAILY_TAG}${purpose.toString(16).padStart(2, "0")}`;
}

function resolveAction(reason: string): Action | null {
  // Reintento y nivel extra son el mismo pago (0.10 al pot del día).
  if (reason === "reintento del reto diario" || reason === "nivel extra del reto diario") return { fn: "payAttempt" };
  if (reason.startsWith("pista:")) {
    const kind = reason.slice("pista:".length).trim();
    const hintType = kind === "initial" ? 0 : kind === "next" ? 1 : kind === "all" ? 2 : -1;
    return hintType < 0 ? null : { fn: "buyHint", hintType };
  }
  return null;
}

// --- Provider de wallet embebida (Privy / login por correo) -------------
// Cuando el jugador entra por CORREO, Privy le crea una wallet embebida en
// Celo. `page.tsx` captura su provider EIP-1193 y lo registra aquí. Así
// `getProvider()` puede caer a esta wallet cuando NO hay window.ethereum
// (ni MiniPay ni extensión), sin tocar el resto de payments.ts.
let embeddedProvider: unknown | undefined;

// Envuelve el provider de Privy para que hable el método legacy que entiende:
// viem/algunas rutas piden `wallet_sendTransaction` (EIP-5792) pero la wallet
// embebida solo implementa `eth_sendTransaction`. El Proxy traduce el nombre;
// misma firma, mismo flujo. Idempotente ante provider nulo.
export function setEmbeddedProvider(raw: unknown | undefined): void {
  if (!raw) {
    embeddedProvider = undefined;
    return;
  }
  const target = raw as {
    request: (args: { method: string; params?: unknown }) => Promise<unknown>;
  };
  embeddedProvider = new Proxy(target, {
    get(t, prop, receiver) {
      if (prop === "request") {
        return (args: { method: string; params?: unknown }) => {
          if (args?.method === "wallet_sendTransaction") {
            return t.request({ method: "eth_sendTransaction", params: args.params });
          }
          return t.request(args);
        };
      }
      return Reflect.get(t, prop, receiver);
    },
  });
}

// Provider activo + si es la wallet embebida. La embebida tiene PRIORIDAD:
// si Privy la creó, el usuario se identificó por CORREO y su identidad de
// ranking es esa dirección — enrutar el pago a una extensión instalada
// (otra dirección) rompería identidad y premio. En MiniPay nunca hay
// embeddedProvider, así que ahí sigue mandando window.ethereum.
type ActiveProvider = { provider: unknown; embedded: boolean };

function getProvider(): ActiveProvider | undefined {
  if (embeddedProvider) return { provider: embeddedProvider, embedded: true };
  if (typeof window !== "undefined") {
    const injected = (window as unknown as { ethereum?: unknown }).ethereum;
    if (injected) return { provider: injected, embedded: false };
  }
  return undefined;
}

// ¿Hay wallet con la que firmar? La tienda lo consulta ANTES de ofrecer la
// compra: sin proveedor, purchaseCoinPack devuelve un "error" genérico y el
// jugador ve "intenta de nuevo" cuando lo que le falta es conectar.
export function hasWalletProvider(): boolean {
  return getProvider() !== undefined;
}

// La wallet embebida de Privy solo firma tx estándar (legacy/eip1559...):
// una tx CIP-64 (type 0x7b, la que genera viem al incluir feeCurrency) lanza
// "Unsupported transaction type". Para ella se omite feeCurrency y el gas se
// paga en CELO (el bono de bienvenida incluye un poco de CELO para esto).
function feeOptsFor(embedded: boolean): { feeCurrency?: Address } {
  return FEE_CURRENCY && !embedded ? { feeCurrency: FEE_CURRENCY } : {};
}

// --- Identidad: dirección de la wallet ---------------------------------
// La dirección es la IDENTIDAD del jugador en el ranking: es lo que el
// contrato necesita para pagar el premio (rollDay/claim). En MiniPay la wallet
// ya está conectada → getAddresses la entrega SIN abrir prompt.
export async function getWalletAddress(): Promise<string | null> {
  const active = getProvider();
  if (!active) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport: custom(active.provider as any) });
    const [account] = await walletClient.getAddresses();
    return account ? account.toLowerCase() : null;
  } catch {
    return null;
  }
}

// Solicita conexión de wallet (ABRE prompt). Para navegador con extensión:
// "Conecta tu wallet para entrar al ranking".
export async function connectWallet(): Promise<string | null> {
  const active = getProvider();
  if (!active) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport: custom(active.provider as any) });
    let [account] = await walletClient.getAddresses();
    if (!account) [account] = await walletClient.requestAddresses();
    return account ? account.toLowerCase() : null;
  } catch {
    return null;
  }
}

// --- Lectura: premio (pot) del día actual ------------------------------
// No requiere wallet: lee directo del RPC. Devuelve el monto en USDT (number) o null.
// Pagos ya hechos que esperan su tanda de reenvío al pot (credit-coins los
// manda cada 4 h, migración 0018). Se suman al pot on-chain para que el
// premio que se enseña sea el real: sin esto, un jugador pagaba una pista y
// no veía crecer el premio hasta la siguiente tanda. 0 si Supabase falla:
// mejor quedarse corto que inventar.
const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function getPendingPot(target: "daily" | "weekly"): Promise<bigint> {
  if (!SUPA_URL || !SUPA_KEY) return BigInt(0);
  try {
    const r = await fetch(`${SUPA_URL}/rest/v1/pot_pending?target=eq.${target}&select=amount_wei`, {
      headers: { apikey: SUPA_KEY, Authorization: `Bearer ${SUPA_KEY}` },
    });
    const j = await r.json();
    const v = Array.isArray(j) ? j[0]?.amount_wei : null;
    return v != null ? BigInt(String(v)) : BigInt(0);
  } catch {
    return BigInt(0);
  }
}

export async function getDailyPot(): Promise<number | null> {
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const day = await publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "currentDay" });
    const [amount, pending] = await Promise.all([
      publicClient.readContract({
        address: GAME_ADDRESS,
        abi: gameAbi,
        functionName: "pot",
        args: [day],
      }),
      getPendingPot("daily"),
    ]);
    return Number(formatUnits(amount + pending, TOKEN_DECIMALS));
  } catch (err) {
    console.error("[pago] no se pudo leer el pot:", err);
    return null;
  }
}

// --- Lectura: datos públicos para /stats -------------------------------
// Todo sale del contrato vía RPC público: sin wallet, sin backend, sin claves.
// Es la página de transparencia que pide el listing de MiniPay.

// Datos fijos del despliegue, para enlazar al explorador.
//
// `verified` refleja el estado REAL en el explorador. Ambos verificados el
// 2026-07-09 (el v2 estaba sin verificar hasta ese día) en Blockscout y
// Celoscan, con solc 0.8.28 y optimizer 200. Es requisito de listado en
// MiniPay y de elegibilidad en Proof of Ship: si se despliega un v3, nace en
// `false` hasta que se verifique.
const explorerUrl = ACTIVE_CHAIN.blockExplorers.default.url;
export const CONTRACT_INFO = {
  address: GAME_ADDRESS,
  addressV1: GAME_V1_ADDRESS,
  token: "USDT",
  chainId: CHAIN_ID,
  chainName: ACTIVE_CHAIN.name,
  explorer: `${explorerUrl}/address/${GAME_ADDRESS}`,
  explorerV1: `${explorerUrl}/address/${GAME_V1_ADDRESS}`,
  verifiedV2: true,
  verifiedV1: true,
  // Contrato del pot semanal (liga v2). Custodia dinero de jugadores, así que
  // tiene que aparecer en la página de transparencia como los otros dos.
  // Vacío = sin desplegar/configurar: entonces no se anuncia.
  addressWeekly: WEEKLY_ADDRESS,
  explorerWeekly: WEEKLY_ADDRESS ? `${explorerUrl}/address/${WEEKLY_ADDRESS}` : "",
  verifiedWeekly: true,
  // El token con el que se juega. Va aquí para que ninguna página pública
  // tenga que volver a escribir la dirección a mano: la landing la enseña
  // junto a los tres contratos y una copia suelta acabaría desfasada.
  tokenAddress: TOKEN_ADDRESS,
  explorerToken: `${explorerUrl}/address/${TOKEN_ADDRESS}`,
} as const;

export interface PublicStats {
  day: number; // índice del día UTC en curso
  potToday: number; // premio acumulado hoy (USDT)
  prizesPaid: number; // premios asignados en TODOS los días cerrados, v1 + v2
  daysClosed: number; // días cerrados desde FIRST_DAY, v1 + v2
  playerFunds: number; // USDT de los jugadores (pot de hoy + premios sin reclamar)
  protocolFees: number; // comisión de plataforma acumulada — NO es de los jugadores
  // Liga semanal (FrontleWeekly). En 0 si el contrato no está configurado.
  weeklyPot: number; // pot de la semana en curso
  weeklyPrizes: number; // premios asignados en todas las semanas cerradas
  weeksClosed: number;
}

// Historial on-chain de la liga semanal: pot en curso, premios asignados en
// las semanas ya cerradas, recaudo y saldo. Todo en ceros si el contrato no
// está configurado, para que /stats siga funcionando sin él.
async function getWeeklyChainStats(): Promise<{
  pot: bigint;
  prizes: bigint;
  weeksClosed: number;
  accrued: bigint;
  balance: bigint;
}> {
  const cero = BigInt(0);
  const vacio = { pot: cero, prizes: cero, weeksClosed: 0, accrued: cero, balance: cero };
  if (!WEEKLY_ADDRESS) return vacio;
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const [weekRaw, accrued, balance] = await publicClient.multicall({
      allowFailure: false,
      contracts: [
        { address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "currentWeek" },
        { address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "protocolAccrued" },
        { address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [WEEKLY_ADDRESS] },
      ],
    });

    const past: bigint[] = [];
    for (let w = FIRST_WEEK; w < Number(weekRaw); w++) past.push(BigInt(w));

    const rolled = past.length
      ? await publicClient.multicall({
          allowFailure: false,
          contracts: past.map(
            (w) => ({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "rolled", args: [w] }) as const
          ),
        })
      : [];
    const closed = past.filter((_, i) => rolled[i]);

    // Un premio por puesto del podio (1º, 2º, 3º) en cada semana cerrada.
    const prizeList = closed.length
      ? await publicClient.multicall({
          allowFailure: false,
          contracts: closed.flatMap((w) =>
            [1, 2, 3].map(
              (p) => ({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "prize", args: [w, p] }) as const
            )
          ),
        })
      : [];

    const pot = await publicClient.readContract({
      address: WEEKLY_ADDRESS,
      abi: weeklyAbi,
      functionName: "pot",
      args: [weekRaw],
    });

    return {
      pot,
      prizes: prizeList.reduce((acc, p) => acc + p, BigInt(0)),
      weeksClosed: closed.length,
      accrued,
      balance,
    };
  } catch (err) {
    console.error("[stats] no se pudo leer el contrato semanal:", err);
    return vacio;
  }
}

// Lee el histórico completo de ambos contratos (v1 + v2) desde FIRST_DAY.
// Usa multicall para agrupar las lecturas en pocas llamadas al RPC.
//
// Cuidado con los saldos: balanceOf incluye la comisión de plataforma
// acumulada (`protocolAccrued`). Restarla es lo que hace que "fondos de los
// jugadores" signifique lo que dice.
export async function getPublicStats(): Promise<PublicStats | null> {
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });

    // 1) Día actual, comisión acumulada y saldo de cada contrato.
    const [dayRaw, accruedV1, accruedV2, balV1, balV2] = await publicClient.multicall({
      allowFailure: false,
      contracts: [
        { address: GAME_ADDRESS, abi: gameAbi, functionName: "currentDay" },
        { address: GAME_V1_ADDRESS, abi: gameV1Abi, functionName: "protocolAccrued" },
        { address: GAME_ADDRESS, abi: gameAbi, functionName: "protocolAccrued" },
        { address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [GAME_V1_ADDRESS] },
        { address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [GAME_ADDRESS] },
      ],
    });
    const day = Number(dayRaw);

    // 2) ¿Qué días están cerrados? Se pregunta a los dos contratos por cada
    //    día pasado; un día puede estar cerrado en uno y no en el otro.
    //    Un multicall por contrato: `multicall` exige un solo ABI por lote.
    const past: bigint[] = [];
    for (let d = FIRST_DAY; d < day; d++) past.push(BigInt(d));

    const [rolledV1, rolledV2] = await Promise.all([
      publicClient.multicall({
        allowFailure: false,
        contracts: past.map((d) => ({ address: GAME_V1_ADDRESS, abi: gameV1Abi, functionName: "rolled", args: [d] }) as const),
      }),
      publicClient.multicall({
        allowFailure: false,
        contracts: past.map((d) => ({ address: GAME_ADDRESS, abi: gameAbi, functionName: "rolled", args: [d] }) as const),
      }),
    ]);
    const closedV1 = past.filter((_, i) => rolledV1[i]);
    const closedV2 = past.filter((_, i) => rolledV2[i]);

    // 3) Premios de cada día cerrado. En el v1 el ganador se lleva pot(día);
    //    en el v2 hay un premio por nivel.
    const [potToday, potsV1, prizesV2, pendDaily, pendWeekly] = await Promise.all([
      publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "pot", args: [dayRaw] }),
      publicClient.multicall({
        allowFailure: false,
        contracts: closedV1.map((d) => ({ address: GAME_V1_ADDRESS, abi: gameV1Abi, functionName: "pot", args: [d] }) as const),
      }),
      publicClient.multicall({
        allowFailure: false,
        contracts: closedV2.flatMap((d) =>
          [0, 1, 2].map((lv) => ({ address: GAME_ADDRESS, abi: gameAbi, functionName: "prize", args: [d, lv] }) as const),
        ),
      }),
      getPendingPot("daily"),
      getPendingPot("weekly"),
    ]);

    // Se suma en bigint y se formatea una sola vez: sumar floats arrastra error.
    const prizesPaid = [...potsV1, ...prizesV2].reduce((acc, p) => acc + p, BigInt(0));

    // Días cerrados distintos entre ambos contratos (no se cuenta dos veces).
    const daysClosed = new Set([...closedV1, ...closedV2].map(Number)).size;

    // 4) Liga semanal. Mismo tratamiento que el diario: su saldo también
    //    incluye el recaudo, así que se resta antes de llamarlo "de los
    //    jugadores". Sin contrato configurado queda todo en cero y la sección
    //    simplemente no tiene nada que contar.
    const weekly = await getWeeklyChainStats();

    const protocolFees = accruedV1 + accruedV2 + weekly.accrued;
    const playerFunds = balV1 + balV2 + weekly.balance - protocolFees;
    const usdt = (v: bigint) => Number(formatUnits(v, TOKEN_DECIMALS));

    return {
      day,
      // Mismas cifras que el juego: on-chain + lo que espera su tanda.
      potToday: usdt(potToday + pendDaily),
      prizesPaid: usdt(prizesPaid),
      daysClosed,
      playerFunds: usdt(playerFunds),
      protocolFees: usdt(protocolFees),
      weeklyPot: usdt(weekly.pot + pendWeekly),
      weeklyPrizes: usdt(weekly.prizes),
      weeksClosed: weekly.weeksClosed,
    };
  } catch (err) {
    console.error("[stats] no se pudieron leer los datos del contrato:", err);
    return null;
  }
}

// --- Ganadores del ciclo anterior --------------------------------------
// Para el tab Ranking: quién ganó cada nivel del último día cerrado, cuánto,
// y si ya lo reclamó. Solo lectura: no necesita wallet.

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export interface DayWinner {
  level: Difficulty;
  winner: string; // "" si ese nivel no tuvo ganador
  amount: number; // USDT
  claimed: boolean;
}

export interface LastCycle {
  day: number;
  winners: DayWinner[];
}

// Busca hacia atrás el último día CERRADO. No se asume `currentDay - 1`: si el
// cron de cierre se retrasa, ese día aún no está `rolled` y la sección saldría
// vacía sin que nada esté roto.
export async function getLastCycleWinners(lookback = 7): Promise<LastCycle | null> {
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const game = { address: GAME_ADDRESS, abi: gameAbi } as const;

    const today = Number(await publicClient.readContract({ ...game, functionName: "currentDay" }));
    const candidates: bigint[] = [];
    for (let d = today - 1; d >= Math.max(FIRST_DAY, today - lookback); d--) candidates.push(BigInt(d));
    if (candidates.length === 0) return null;

    const rolled = await publicClient.multicall({
      allowFailure: false,
      contracts: candidates.map((d) => ({ ...game, functionName: "rolled", args: [d] }) as const),
    });
    const idx = rolled.findIndex(Boolean);
    if (idx === -1) return null;
    const day = candidates[idx];

    const levels: Difficulty[] = ["easy", "medium", "hard"];
    const reads = await publicClient.multicall({
      allowFailure: false,
      contracts: levels.flatMap((lv) => [
        { ...game, functionName: "winnerOf", args: [day, LEVEL_INDEX[lv]] } as const,
        { ...game, functionName: "prize", args: [day, LEVEL_INDEX[lv]] } as const,
        { ...game, functionName: "claimed", args: [day, LEVEL_INDEX[lv]] } as const,
      ]),
    });

    const winners: DayWinner[] = levels.map((level, i) => {
      const winner = reads[i * 3] as string;
      const amount = reads[i * 3 + 1] as bigint;
      const claimed = reads[i * 3 + 2] as boolean;
      return {
        level,
        winner: winner.toLowerCase() === ZERO_ADDRESS ? "" : winner.toLowerCase(),
        amount: Number(formatUnits(amount, TOKEN_DECIMALS)),
        claimed,
      };
    });

    return { day: Number(day), winners };
  } catch (err) {
    console.error("[premios] no se pudieron leer los ganadores del ciclo:", err);
    return null;
  }
}

// --- Premios: (día, nivel) reclamables y reclamo ------------------------
// El contrato es la fuente de verdad. Recibe los (día, nivel) candidatos (de la
// tabla `winners` de Supabase) y deja SOLO los que la wallet puede cobrar ahora:
// rolled && winnerOf(día,nivel) == yo && !claimed(día,nivel). Devuelve el monto
// del premio de ESE nivel (prize[día][nivel]), no el pot entero.
export interface ClaimableEntry {
  day: number;
  level: Difficulty;
}

export interface ClaimablePrize {
  day: number;
  level: Difficulty;
  amount: number; // en USDT
}

export async function getClaimablePrizes(entries: ClaimableEntry[], address: string): Promise<ClaimablePrize[]> {
  if (!address || entries.length === 0) return [];
  const me = address.toLowerCase();
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const out: ClaimablePrize[] = [];
    for (const { day, level } of entries) {
      const d = BigInt(day);
      const lv = LEVEL_INDEX[level];
      const [rolled, winner, claimed] = await Promise.all([
        publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "rolled", args: [d] }),
        publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "winnerOf", args: [d, lv] }),
        publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "claimed", args: [d, lv] }),
      ]);
      if (!rolled || claimed) continue;
      if (String(winner).toLowerCase() !== me) continue;
      const amount = await publicClient.readContract({ address: GAME_ADDRESS, abi: gameAbi, functionName: "prize", args: [d, lv] });
      out.push({ day, level, amount: Number(formatUnits(amount, TOKEN_DECIMALS)) });
    }
    return out;
  } catch (err) {
    console.error("[premio] no se pudieron leer los (día,nivel) reclamables:", err);
    return [];
  }
}

// El ganador reclama su parte de un (día, nivel).
//   ok      → la tx de claim se confirmó on-chain
//   already → el contrato dice que ya estaba cobrado (p. ej. desde otro
//             dispositivo, o una lectura vieja dejó el botón a la vista):
//             para la UI es lo mismo que "Reclamado", no un error
//   no_gas  → (embebida) sin CELO para la comisión de red: sin este chequeo
//             la wallet de Privy se quedaba colgada y el botón cargando
//   error   → cancelado o falló
export type ClaimResult = "ok" | "already" | "no_gas" | "error";
export async function claimPrize(day: number, level: Difficulty): Promise<ClaimResult> {
  return claimOn(GAME_ADDRESS, BigInt(day), LEVEL_INDEX[level]);
}

// El diario (día, nivel) y el semanal (semana, puesto) exponen la misma firma
// claim/claimed(uint256, uint8): un solo ABI y un solo flujo para los dos.
const claimAbi = [
  {
    type: "function",
    name: "claim",
    inputs: [{ type: "uint256" }, { type: "uint8" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimed",
    inputs: [{ type: "uint256" }, { type: "uint8" }],
    outputs: [{ type: "bool" }],
    stateMutability: "view",
  },
] as const;

async function claimOn(contract: Address, period: bigint, slot: number): Promise<ClaimResult> {
  const active = getProvider();
  if (!active) return "error";
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transport = custom(active.provider as any);
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport }).extend(attribution());
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });

    let [account] = await walletClient.getAddresses();
    if (!account) [account] = await walletClient.requestAddresses();
    if (!account) return "error";

    // Antes de abrir el popup de la wallet: si ya está cobrado, la tx
    // revertiría con AlreadyClaimed y el jugador vería un fallo sin sentido.
    const already = await publicClient.readContract({
      address: contract,
      abi: claimAbi,
      functionName: "claimed",
      args: [period, slot],
    });
    if (already) return "already";

    if (active.embedded) {
      // Mismo umbral que requestPayment: la embebida paga la red en CELO y el
      // nodo exige saldo >= gas × ~2× baseFee antes de aceptar la tx.
      const gasBal = await publicClient.getBalance({ address: account });
      if (gasBal < parseEther("0.02")) return "no_gas";
    }

    const walletChainId = await walletClient.getChainId();
    if (walletChainId !== ACTIVE_CHAIN.id) {
      try {
        await walletClient.switchChain({ id: ACTIVE_CHAIN.id });
      } catch (switchErr) {
        const code = (switchErr as { code?: number }).code;
        if (code === 4902 || /Unrecognized chain|not been added/i.test(String((switchErr as Error)?.message))) {
          await walletClient.addChain({ chain: ACTIVE_CHAIN });
          await walletClient.switchChain({ id: ACTIVE_CHAIN.id });
        } else {
          throw switchErr;
        }
      }
    }

    const feeOpts = feeOptsFor(active.embedded);
    const hash = await walletClient.writeContract({
      account,
      chain: ACTIVE_CHAIN,
      address: contract,
      abi: claimAbi,
      functionName: "claim",
      args: [period, slot],
      ...feeOpts,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    return receipt.status === "success" ? "ok" : "error";
  } catch (err) {
    console.error("[premio] reclamo falló o cancelado:", err);
    if (active.embedded && /insufficient funds|gas required exceeds allowance|exceeds the balance/i.test(String((err as Error)?.message ?? ""))) {
      return "no_gas";
    }
    return "error";
  }
}

// --- Lectura: saldos de la wallet activa (USDT + CELO) ------------------
// Para el Perfil: el usuario de CORREO no tiene otra vista de su wallet
// embebida (el de MiniPay ve su saldo en la app). Devuelve null sin wallet.
export async function getWalletBalances(): Promise<{ usdt: number; celo: number } | null> {
  const active = getProvider();
  if (!active) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport: custom(active.provider as any) });
    const [account] = await walletClient.getAddresses();
    if (!account) return null;
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const [usdt, celo] = await Promise.all([
      publicClient.readContract({ address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [account] }),
      publicClient.getBalance({ address: account }),
    ]);
    return { usdt: Number(formatUnits(usdt, TOKEN_DECIMALS)), celo: Number(formatUnits(celo, 18)) };
  } catch (err) {
    console.error("[saldo] no se pudo leer:", err);
    return null;
  }
}


// --- Pago ---------------------------------------------------------------
// Resultado tipado para que la UI pueda dar el mensaje correcto:
//   success   → confirmado on-chain
//   cancelled → el usuario rechazó la firma en su wallet
//   no_funds  → USDT insuficiente para el precio de la compra
//   no_gas    → (embebida) sin CELO para la comisión de red
//   error     → cualquier otro fallo (red, contrato, etc.)
export type PayResult = "success" | "cancelled" | "no_funds" | "no_gas" | "error";

// ¿El error es un rechazo del usuario? (viem lo envuelve; recorrer los cause)
function isUserRejection(err: unknown): boolean {
  let e = err as { code?: number; name?: string; message?: string; cause?: unknown } | undefined;
  while (e) {
    if (e.code === 4001 || e.name === "UserRejectedRequestError" || /user rejected|user denied/i.test(String(e.message ?? ""))) {
      return true;
    }
    e = e.cause as typeof e;
  }
  return false;
}

// Hash del último pago confirmado de `requestPayment`. El reto diario lo
// manda al servidor (función `game`) como prueba de pago de un nivel extra,
// un reintento o una pista (la pausa del reloj solo cuenta con pago real).
let lastHash: `0x${string}` | null = null;
export function lastPaymentHash(): `0x${string}` | null {
  return lastHash;
}

export async function requestPayment(amountUSDm: number, reason: string): Promise<PayResult> {
  lastHash = null;
  const active = getProvider();
  if (!active) {
    console.warn("[pago] No hay wallet (window.ethereum ni embebida). ¿Abierto fuera de MiniPay?");
    return "error";
  }
  const action = resolveAction(reason);
  if (!action) {
    console.error("[pago] reason no reconocido:", reason);
    return "error";
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transport = custom(active.provider as any);
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport }).extend(attribution());
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });

    // Auto-connect: en MiniPay getAddresses ya devuelve la cuenta sin prompt.
    let [account] = await walletClient.getAddresses();
    if (!account) [account] = await walletClient.requestAddresses();
    if (!account) return "error";

    // Asegurar que la wallet está en la red correcta (Rabby en desktop puede estar
    // en Mainnet). En MiniPay normalmente ya coincide y esto se salta.
    const walletChainId = await walletClient.getChainId();
    if (walletChainId !== ACTIVE_CHAIN.id) {
      try {
        await walletClient.switchChain({ id: ACTIVE_CHAIN.id });
      } catch (switchErr) {
        const code = (switchErr as { code?: number }).code;
        // 4902 = la red no está agregada en la wallet → agregarla y reintentar
        if (code === 4902 || /Unrecognized chain|not been added/i.test(String((switchErr as Error)?.message))) {
          await walletClient.addChain({ chain: ACTIVE_CHAIN });
          await walletClient.switchChain({ id: ACTIVE_CHAIN.id });
        } else {
          throw switchErr;
        }
      }
    }

    const feeWei = parseUnits(String(amountUSDm), TOKEN_DECIMALS);
    const feeOpts = feeOptsFor(active.embedded);

    // Pre-chequeo de fondos: mejor un mensaje claro ANTES que una tx fallida.
    const usdtBal = await publicClient.readContract({
      address: TOKEN_ADDRESS,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [account],
    });
    if (usdtBal < feeWei) return "no_funds";
    if (active.embedded) {
      // La embebida paga gas en CELO: bajo ~0.02 ni un transfer pasa la
      // validación del nodo (exige saldo >= gas × ~2× baseFee).
      const gasBal = await publicClient.getBalance({ address: account });
      if (gasBal < parseEther("0.02")) return "no_gas";
    }

    // Pago: UN transfer a la tesorería, sin approve (una sola confirmación).
    const hash = await walletClient.writeContract({
      account,
      chain: ACTIVE_CHAIN,
      address: TOKEN_ADDRESS,
      abi: erc20Abi,
      functionName: "transfer",
      args: [COIN_TREASURY, feeWei],
      dataSuffix: dailySuffix(action),
      ...feeOpts,
    });
    // El dinero ya salió: el hash se guarda antes de esperar nada, para que
    // el reenvío al pot se pueda reintentar aunque esta espera se caiga.
    rememberDailyPayment(hash);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") return "error";
    void reportDailyPayment(hash); // reenvío al pot del día, en segundo plano
    lastHash = hash;
    return "success";
  } catch (err) {
    console.error("[pago] falló o cancelado:", err);
    if (isUserRejection(err)) return "cancelled";
    // El pre-chequeo es best-effort: si el gas fluctuó y aun así no alcanzó,
    // clasificar el fallo residual como falta de fondos/gas.
    if (/insufficient funds|gas required exceeds allowance|exceeds the balance/i.test(String((err as Error)?.message ?? ""))) {
      return active.embedded ? "no_gas" : "no_funds";
    }
    return "error";
  }
}

// --- Compra de monedas 🪙 (v2, PLAN-FRONTLE-V2 §5) ----------------------
// UNA sola firma: `USDT.transfer` a la tesorería (el operador). Antes era
// approve + `FrontleWeekly.buyCoins`, y MiniPay pidió quitar el approve; sin
// signTypedData (permit) ni batching en MiniPay, un transfer directo es la
// única forma de una sola confirmación. `credit-coins` verifica el Transfer,
// acredita las monedas (saldo en la base de datos, no un token) y reenvía el
// monto al pot de la semana con `fundPot` — el 100% sigue yendo al pot.
export const COIN_TREASURY = "0x54E83C8D7B7A77cbf0a2842c1a82d51be8814DD0" as const;

const weeklyAbi = [
  {
    type: "function",
    name: "buyCoins",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  { type: "function", name: "currentWeek", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "pot", inputs: [{ name: "week", type: "uint256" }], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "minPurchase", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "protocolAccrued", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "rolled", inputs: [{ type: "uint256" }], outputs: [{ type: "bool" }], stateMutability: "view" },
  {
    type: "function",
    name: "prize",
    inputs: [{ type: "uint256" }, { type: "uint8" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "winnerOf",
    inputs: [{ type: "uint256" }, { type: "uint8" }],
    outputs: [{ type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claimed",
    inputs: [{ type: "uint256" }, { type: "uint8" }],
    outputs: [{ type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claim",
    inputs: [
      { name: "week", type: "uint256" },
      { name: "place", type: "uint8" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

// Semana UTC en que se desplegó FrontleWeekly (2026-07-20): inicio de su
// historial, igual que FIRST_DAY para el contrato diario.
const FIRST_WEEK = 2951;

// --- Premios de la liga semanal ------------------------------------------
// rollWeek fija winnerOf/prize de cada (semana, puesto) y el ganador cobra con
// claim(semana, puesto). Se recorre el contrato entero (pocas semanas, dos
// multicalls) en vez de la tabla `weekly_winners`: el contrato es la fuente de
// verdad de quién cobra y de qué ya se cobró.
export interface WeeklyPrize {
  week: number;
  place: number; // 1º, 2º o 3º
  amount: number; // en USDT
}

export async function getClaimableWeeklyPrizes(address: string): Promise<WeeklyPrize[]> {
  if (!WEEKLY_ADDRESS || !address) return [];
  const me = address.toLowerCase();
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const current = await publicClient.readContract({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "currentWeek" });
    const slots: { week: bigint; place: number }[] = [];
    for (let w = FIRST_WEEK; w < Number(current); w++) {
      for (const place of [1, 2, 3]) slots.push({ week: BigInt(w), place });
    }
    if (slots.length === 0) return [];

    const winners = await publicClient.multicall({
      allowFailure: false,
      contracts: slots.map(
        (s) => ({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "winnerOf", args: [s.week, s.place] }) as const
      ),
    });
    const mine = slots.filter((_, i) => String(winners[i]).toLowerCase() === me);
    if (mine.length === 0) return [];

    const reads = await publicClient.multicall({
      allowFailure: false,
      contracts: mine.flatMap((s) => [
        { address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "claimed", args: [s.week, s.place] } as const,
        { address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "prize", args: [s.week, s.place] } as const,
      ]),
    });
    return mine
      .map((s, i) => ({ s, claimed: reads[2 * i] as boolean, amount: reads[2 * i + 1] as bigint }))
      .filter((r) => !r.claimed && r.amount > BigInt(0))
      .map((r) => ({ week: Number(r.s.week), place: r.s.place, amount: Number(formatUnits(r.amount, TOKEN_DECIMALS)) }));
  } catch (err) {
    console.error("[premio] no se pudieron leer los premios semanales:", err);
    return [];
  }
}

export async function claimWeeklyPrize(week: number, place: number): Promise<ClaimResult> {
  if (!WEEKLY_ADDRESS) return "error";
  return claimOn(WEEKLY_ADDRESS, BigInt(week), place);
}

// Compra mínima que acepta el contrato (revierte con AmountTooSmall por debajo).
// La tienda la consulta para no ofrecer lotes que la transacción rechazaría.
// null = no hay contrato configurado: se usa el camino interino (transfer
// directo), que no impone mínimo alguno.
export async function getWeeklyMinPurchase(): Promise<number | null> {
  if (!WEEKLY_ADDRESS) return null;
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const min = await publicClient.readContract({
      address: WEEKLY_ADDRESS,
      abi: weeklyAbi,
      functionName: "minPurchase",
    });
    return Number(formatUnits(min, TOKEN_DECIMALS));
  } catch {
    return null;
  }
}

// Fases de la compra, para que la UI pueda decir en qué va. Existen por la
// wallet embebida: Privy firma con `showWalletUIs:false`, así que el jugador
// por correo NO ve ninguna pantalla de la wallet — sin esto, treinta segundos
// de trabajo real se ven exactamente igual que un botón que no hizo nada.
export type PurchaseStep = "checking" | "signing" | "confirming";

// "pending" = el pago YA se emitió pero no se pudo confirmar aquí (timeout,
// RPC caído, el jugador cerró). No es un fallo: la tx sigue su curso y el
// hash queda guardado para acreditarla después.
export type PurchaseResult = PayResult | "pending";

// Techo de espera por receipt. Sin él, un RPC que no contesta deja el botón
// girando para siempre. Al vencer NO se da la compra por perdida: se devuelve
// "pending" con el hash.
const RECEIPT_TIMEOUT = 90_000;

export async function purchaseCoinPack(
  amountUsdt: number,
  opts: {
    onStep?: (step: PurchaseStep) => void;
    /** Se llama en cuanto la tx se emite, ANTES de esperar confirmación. */
    onSent?: (txHash: string) => void;
    /** Etiqueta al final del calldata (p. ej. `avatarSuffix`). Sin ella es una
     *  compra de monedas. */
    dataSuffix?: `0x${string}`;
  } = {}
): Promise<{ res: PurchaseResult; txHash?: string; account?: string }> {
  const { onStep, onSent, dataSuffix } = opts;
  const active = getProvider();
  if (!active) return { res: "error" };
  // Fuera del try: el catch necesita saber si el dinero ya salió.
  let sentHash: `0x${string}` | undefined;
  try {
    onStep?.("checking");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transport = custom(active.provider as any);
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport }).extend(attribution());
    // Celo cierra bloque cada ~1 s; el sondeo por defecto de viem es de 4 s:
    // bajarlo quita hasta ~4 s de espera que no era de la cadena sino del
    // reloj del cliente.
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http(), pollingInterval: 1000 });
    let [account] = await walletClient.getAddresses();
    if (!account) [account] = await walletClient.requestAddresses();
    if (!account) return { res: "error" };

    const wei = parseUnits(String(amountUsdt), TOKEN_DECIMALS);
    const bal = await publicClient.readContract({ address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [account] });
    if (bal < wei) return { res: "no_funds" };
    if (active.embedded) {
      const gasBal = await publicClient.getBalance({ address: account });
      if (gasBal < parseEther("0.02")) return { res: "no_gas" };
    }
    const feeOpts = feeOptsFor(active.embedded);

    onStep?.("signing");
    const hash = await walletClient.writeContract({
      account,
      chain: ACTIVE_CHAIN,
      address: TOKEN_ADDRESS,
      abi: erc20Abi,
      functionName: "transfer",
      args: [COIN_TREASURY, wei],
      ...(dataSuffix ? { dataSuffix } : {}),
      ...feeOpts,
    });
    // A partir de aquí el dinero YA salió: el hash se entrega antes de esperar
    // nada, para que quien llama pueda guardarlo y acreditarlo aunque esta
    // función no llegue a devolver.
    sentHash = hash;
    onSent?.(hash);
    onStep?.("confirming");
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT });
    return receipt.status === "success"
      ? { res: "success", txHash: hash, account: account.toLowerCase() }
      : { res: "error", txHash: hash };
  } catch (err) {
    console.error("[monedas] compra falló o cancelada:", err);
    // Si la tx ya se emitió, el fallo es de ESTA espera, no del pago: darlo
    // por perdido cobraría al jugador sin acreditarle nada.
    if (sentHash) return { res: "pending", txHash: sentHash };
    if (isUserRejection(err)) return { res: "cancelled" };
    if (/insufficient funds|exceeds the balance/i.test(String((err as Error)?.message ?? ""))) {
      return { res: active.embedded ? "no_gas" : "no_funds" };
    }
    return { res: "error" };
  }
}

// --- Foto de perfil premium --------------------------------------------------
// Mismo transfer a la tesorería, con "FRTL" 0x10 <slot> al final: así
// `credit-coins` (kind "avatar") sabe qué foto es y nunca lo acredita como
// monedas. Debe coincidir con AVATAR_PURPOSE de supabase/functions/credit-coins.
const AVATAR_PURPOSE = "10";
export function avatarSuffix(slot: number): `0x${string}` {
  return `${DAILY_TAG}${AVATAR_PURPOSE}${slot.toString(16).padStart(2, "0")}`;
}

// --- Prueba de identidad (recuperar la wallet en este dispositivo) --------
// MiniPay no deja firmar mensajes, así que la prueba de que la wallet es tuya
// es una tx: un transfer de 0 USDT a la tesorería con IDENTITY_TAG y el
// sha256 del secret al final del calldata. Solo cuesta la comisión de red.
// `recover_secret` (supabase/functions/game/identity.ts) la verifica.
// Debe coincidir con IDENTITY_TAG de identity.ts.
const IDENTITY_TAG = "4652544c05";

export type IdentityProofResult = "success" | "cancelled" | "wrong_wallet" | "no_funds" | "no_gas" | "error";

export async function sendIdentityProof(
  player: string,
  secretHashHex: string,
): Promise<{ res: IdentityProofResult; txHash?: string }> {
  const active = getProvider();
  if (!active || !/^[0-9a-f]{64}$/.test(secretHashHex)) return { res: "error" };
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transport = custom(active.provider as any);
    const walletClient = createWalletClient({ chain: ACTIVE_CHAIN, transport }).extend(attribution());
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http(), pollingInterval: 1000 });
    let [account] = await walletClient.getAddresses();
    if (!account) [account] = await walletClient.requestAddresses();
    if (!account) return { res: "error" };
    // La prueba tiene que salir de la wallet que se quiere recuperar.
    if (account.toLowerCase() !== player.toLowerCase()) return { res: "wrong_wallet" };
    const dataSuffix = `0x${IDENTITY_TAG}${secretHashHex}` as const;
    // Embebida: gas y tope de comisión explícitos, para que la wallet no fije
    // los suyos (suele poner ~2× la base) y el nodo pida más saldo del que hace falta.
    let embeddedFees: { gas: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint } | null = null;
    if (active.embedded) {
      // La embebida paga la red en CELO. Aquí NO va el umbral fijo de 0.02
      // de los pagos: un transfer de 0 cuesta ~10 veces menos y ese umbral
      // dejaba sin activar a wallets con saldo de sobra (p. ej. 0.015). El
      // nodo exige saldo >= gasLimit × maxFeePerGas, así que se calcula eso
      // con un margen del 50 % sobre el gas.
      const [gasBal, gas, fees] = await Promise.all([
        publicClient.getBalance({ address: account }),
        publicClient
          .estimateContractGas({ account, address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "transfer", args: [COIN_TREASURY, BigInt(0)], dataSuffix })
          .catch(() => BigInt(120_000)),
        publicClient.estimateFeesPerGas().catch(() => null),
      ]);
      const maxFee = fees?.maxFeePerGas ?? parseUnits("250", 9);
      const tip = fees?.maxPriorityFeePerGas ?? parseUnits("3", 9);
      const gasLimit = (gas * BigInt(3)) / BigInt(2);
      if (gasBal < gasLimit * maxFee) return { res: "no_gas" };
      embeddedFees = { gas: gasLimit, maxFeePerGas: maxFee, maxPriorityFeePerGas: tip < maxFee ? tip : maxFee };
    }
    const hash = await walletClient.writeContract({
      account,
      chain: ACTIVE_CHAIN,
      address: TOKEN_ADDRESS,
      abi: erc20Abi,
      functionName: "transfer",
      args: [COIN_TREASURY, BigInt(0)],
      dataSuffix,
      ...feeOptsFor(active.embedded),
      ...(embeddedFees ?? {}),
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: RECEIPT_TIMEOUT });
    return receipt.status === "success" ? { res: "success", txHash: hash } : { res: "error", txHash: hash };
  } catch (err) {
    console.error("[identidad] prueba falló o cancelada:", err);
    if (isUserRejection(err)) return { res: "cancelled" };
    if (/insufficient funds|exceeds the balance/i.test(String((err as Error)?.message ?? ""))) {
      return { res: active.embedded ? "no_gas" : "no_funds" };
    }
    return { res: "error" };
  }
}

// Reparto del pot semanal entre el podio, igual que `_computeShares` del
// contrato: 50% al 1º, 30% al 2º, 10% al 3º (el 10% restante es recaudo).
// Un puesto vacante NO se redistribuye: rueda al pot de la semana siguiente,
// así que estos porcentajes son exactos, no un mínimo (a diferencia del
// BASE_SHARE del reto diario).
export const WEEKLY_PODIUM_SHARE = [50, 30, 10] as const;

// --- Lectura: pot de la semana en curso (para la UI de la liga) ---------
export async function getWeeklyPot(): Promise<number | null> {
  if (!WEEKLY_ADDRESS) return null;
  try {
    const publicClient = createPublicClient({ chain: ACTIVE_CHAIN, transport: http() });
    const week = await publicClient.readContract({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "currentWeek" });
    const [p, pending] = await Promise.all([
      publicClient.readContract({ address: WEEKLY_ADDRESS, abi: weeklyAbi, functionName: "pot", args: [week] }),
      getPendingPot("weekly"),
    ]);
    return Number(formatUnits(p + pending, TOKEN_DECIMALS));
  } catch {
    return null;
  }
}
