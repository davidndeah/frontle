// ============================================================
//  Frontle — Temporadas (hoy: modo navidad)
//  Se enciende solo del 1-dic al 10-ene (fecha local del jugador) y se apaga
//  solo: no hace falta desplegar nada para quitarlo. Encima de las fechas:
//    · el jugador puede apagarlo en Perfil (localStorage "off"),
//    · ?navidad=1 / ?navidad=0 en la URL lo fuerza, para probar fuera de fecha.
//  El atributo <html data-season="navidad"> se pone ANTES de pintar
//  (SEASON_INIT_SCRIPT en layout), igual que el tema, así el CSS no destella.
// ============================================================

export const SEASON_KEY = "frontle_navidad"; // "on" | "off" | ausente (= por fecha)
export const SPLASH_KEY = "frontle_splash_navidad";
export const SPLASH_MS = 2000;

// Mes 11 = diciembre (0-indexado). Del 1-dic al 10-ene, ambos incluidos.
export function inNavidadWindow(d = new Date()): boolean {
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 10);
}

// Misma lógica que isNavidad(), en una línea para el <head>. Si cambias una,
// cambia la otra. ?navidad=1|0 queda guardado para que sobreviva la navegación.
export const SEASON_INIT_SCRIPT =
  `try{var q=new URLSearchParams(location.search).get('navidad');` +
  `if(q==='1')localStorage.setItem('${SEASON_KEY}','on');else if(q==='0')localStorage.setItem('${SEASON_KEY}','off');` +
  `var p=localStorage.getItem('${SEASON_KEY}'),d=new Date(),w=d.getMonth()===11||(d.getMonth()===0&&d.getDate()<=10);` +
  `if(p==='on'||(p!=='off'&&w)){document.documentElement.dataset.season='navidad';` +
  // Splash de 2 s: una vez por sesión (SplashNavidad marca la sesión al verse).
  `if(!sessionStorage.getItem('${SPLASH_KEY}'))document.documentElement.dataset.splash='1'}}catch(e){}`;

export function isNavidad(): boolean {
  try {
    const p = localStorage.getItem(SEASON_KEY);
    if (p === "on") return true;
    if (p === "off") return false;
  } catch {}
  return inNavidadWindow();
}

// Encender/apagar desde Perfil. Volver a "encendido" dentro de la ventana
// borra la preferencia, para que el 11-ene se apague solo aunque la hayan tocado.
export function setNavidad(on: boolean): void {
  try {
    if (on && inNavidadWindow()) localStorage.removeItem(SEASON_KEY);
    else localStorage.setItem(SEASON_KEY, on ? "on" : "off");
  } catch {}
  if (on) document.documentElement.dataset.season = "navidad";
  else delete document.documentElement.dataset.season;
  window.dispatchEvent(new Event("frontle-season"));
}
