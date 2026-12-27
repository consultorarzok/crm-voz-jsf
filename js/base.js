// Lo común: sesión, pedidos al servidor, guardado en el equipo y armado de elementos.
export const CRM = window.CRM;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Arma un elemento. Los textos entran siempre como texto, nunca como HTML.
export function h(etiqueta, props = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.flat().filter((x) => x != null && x !== false));
  return e;
}
export function icono(n) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use');
  s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', 'iconos.svg#' + n);
  s.append(u); return s;
}
// Solo direcciones web comunes: nunca javascript: ni nada raro.
export const direccion = (u) => { if (!u) return null; try { const x = new URL(u, CRM.api + '/'); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

// Los tres sitios comparten dirección: todo lleva el nombre del espacio.
const pre = `crm:${CRM.espacio}:`;
export const memoria = {
  leer(k) { try { return JSON.parse(localStorage.getItem(pre + k)); } catch { return null; } },
  guardar(k, v) { try { localStorage.setItem(pre + k, JSON.stringify(v)); return true; } catch { return false; } },
  borrar(k) { try { localStorage.removeItem(pre + k); } catch { /* sin permiso */ } },
};
let ficha = memoria.leer('sesion');
export const hayFicha = () => !!ficha;
export const salir = () => { ficha = null; memoria.borrar('sesion'); };

export class SinRed extends Error { constructor() { super('No pudimos comunicarnos con el servidor. Probá de nuevo en unos segundos.'); } }
export class Falla extends Error { constructor(m, codigo, datos) { super(m); this.codigo = codigo; this.datos = datos || {}; } }

let clavePendiente = null, abrirClave = null;
export const alPedirClave = (f) => { abrirClave = f; };
function pedirClave(vieja) {
  if (vieja !== ficha && ficha) return Promise.resolve();      // otro pedido ya renovó la sesión
  if (!clavePendiente) clavePendiente = abrirClave().finally(() => { clavePendiente = null; });
  return clavePendiente;
}

export async function entrar(clave) {
  const r = await crudo('/entrar', { metodo: 'POST', cuerpo: { espacio: CRM.espacio, clave }, sinFicha: true });
  ficha = r.token; memoria.guardar('sesion', ficha);
}

async function crudo(ruta, { metodo = 'GET', cuerpo, binario, senal, imagen, sinFicha, limite = 58000 } = {}) {
  const cabeceras = {};
  if (!sinFicha) cabeceras.Authorization = 'Bearer ' + ficha;
  if (cuerpo) cabeceras['Content-Type'] = 'application/json';
  if (binario) cabeceras['Content-Type'] = 'application/octet-stream';
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), limite);
  const cortar = () => corte.abort();
  if (senal) { if (senal.aborted) corte.abort(); senal.addEventListener('abort', cortar); }
  try {
    const r = await fetch(CRM.api + ruta, { method: metodo, headers: cabeceras, body: cuerpo ? JSON.stringify(cuerpo) : binario, signal: corte.signal, cache: 'no-store' });
    if (r.ok) return imagen ? await r.blob() : await r.json();
    const j = await r.json().catch(() => ({}));
    throw new Falla(j.error || (r.status >= 500 ? 'El servidor no pudo responder. Probá de nuevo en un minuto.' : 'No se pudo hacer. Probá de nuevo.'), r.status, j);
  } catch (e) {
    if (e instanceof Falla) throw e;
    if (senal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    throw new SinRed();
  } finally { clearTimeout(reloj); senal?.removeEventListener('abort', cortar); }
}

export async function api(ruta, op = {}) {
  for (;;) {
    const usada = ficha;
    if (!usada) { await pedirClave(usada); continue; }
    try { return await crudo(ruta, op); }
    catch (e) { if (e.codigo !== 401) throw e; await pedirClave(usada); }
  }
}

// ¿Hay internet de verdad? Algunos celulares dicen que no cuando sí hay: lo que vale es que conteste el servidor.
export const hayInternet = () => fetch(CRM.api + '/salud', { cache: 'no-store', signal: AbortSignal.timeout?.(8000) }).then(() => true, () => false);

// El celular puede no dejar leer un archivo (está en la nube, se borró, cambió). Para el navegador es igual a un corte de internet: se lee antes, así se distingue.
async function leer(trozo, que) {
  for (let i = 0; ; i++) {
    try { return await trozo.arrayBuffer(); }
    catch { if (i >= 2) throw new Falla(`El celular no nos deja leer ${que}. Si está en la nube (Google Fotos, Drive), abrilo y descargalo primero, y volvé a elegirlo.`); await esperar(500); }
  }
}

// Subida en partes: si se corta, sigue desde donde quedó.
export async function subir(archivo, { senal, avance }) {
  const nombre = archivo.name || 'foto.jpg', que = 'ese archivo';
  if (archivo.size <= 31457280) archivo = new Blob([await leer(archivo, que)]);   // las fotos, enteras a memoria: ya no dependen del celular
  let inicio;
  for (let i = 0; !inicio; i++) {      // al volver de la galería la conexión puede estar dormida: se insiste
    if (senal.aborted) throw new DOMException('Cancelado', 'AbortError');
    try { inicio = await api('/archivo/iniciar', { metodo: 'POST', cuerpo: { nombre, bytes: archivo.size }, senal, limite: 20000 }); }
    catch (e) { if ((!(e instanceof SinRed) && !(e.codigo >= 500)) || i >= 4) throw e; await esperar(1000 * (i + 1)); }
  }
  const { subida, parte } = inicio;
  let desde = 0, fallas = 0, tamano = parte || 4194304;
  while (desde < archivo.size) {
    try {
      const trozo = await leer(archivo.slice(desde, desde + tamano), que);
      desde = await enviarParte(`/archivo/parte?subida=${encodeURIComponent(subida)}&desde=${desde}`, trozo, senal, (n) => avance(Math.min(1, (desde + n) / archivo.size)));
      fallas = 0; avance(desde / archivo.size);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      if (e.codigo === 409 && Number.isFinite(e.datos.recibido) && fallas++ < 8) { await esperar(400 * fallas); desde = e.datos.recibido; continue; }
      if (e.codigo === 401) { await pedirClave(e.ficha); continue; }
      if (!(e instanceof SinRed) && !(e.codigo >= 500)) throw e;
      if (++fallas > 8) throw new Falla('Se cortó la conexión y no se pudo terminar de subir. Probá de nuevo.');
      tamano = Math.max(262144, Math.floor(tamano / 2));       // con internet lenta, pedazos más chicos
      avance(desde / archivo.size, true);
      await esperar(Math.min(1000 * 2 ** (fallas - 1), 15000));
      if (senal.aborted) throw new DOMException('Cancelado', 'AbortError');
      try { desde = (await api('/archivo/estado?subida=' + encodeURIComponent(subida), { senal })).recibido; }
      catch (x) { if (x.name === 'AbortError' || (x instanceof Falla && x.codigo < 500)) throw x; }
    }
  }
  avance(1);
  for (let i = 0; ; i++) {
    try { return await api('/archivo/terminar', { metodo: 'POST', cuerpo: { subida }, senal }); }
    catch (e) { const revisando = e.codigo === 409 && e.datos?.revisando; if ((!(e instanceof SinRed) && !revisando) || i >= 100) throw e; await esperar(3000); if (senal.aborted) throw new DOMException('Cancelado', 'AbortError'); }
  }
}
// XMLHttpRequest porque es lo único que informa el avance real de lo enviado.
function enviarParte(ruta, trozo, senal, alAvanzar) {
  return new Promise((bien, mal) => {
    const x = new XMLHttpRequest(), usada = ficha, cortar = () => x.abort();
    const fin = (f, v) => { senal.removeEventListener('abort', cortar); f(v); };
    x.open('POST', CRM.api + ruta); x.timeout = 58000;
    x.setRequestHeader('Authorization', 'Bearer ' + usada);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => alAvanzar(e.loaded);
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch { /* sin detalle */ }
      if (x.status === 200) return fin(bien, j.recibido);
      const e = new Falla(j.error || 'No se pudo subir el archivo.', x.status, j); e.ficha = usada; fin(mal, e);
    };
    x.onerror = x.ontimeout = () => fin(mal, new SinRed());
    x.onabort = () => fin(mal, new DOMException('Cancelado', 'AbortError'));
    if (senal.aborted) return fin(mal, new DOMException('Cancelado', 'AbortError'));
    senal.addEventListener('abort', cortar);
    x.send(trozo);
  });
}

// Sigue un trabajo del servidor hasta que termina. Aguanta cortes de conexión.
export async function seguir(id, alAvanzar, { senal } = {}) {
  for (let espera = 700; ; ) {
    if (senal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    try {
      const t = await api('/trabajo?id=' + encodeURIComponent(id), { senal });
      if (t.estado !== 'en_curso') return t;
      alAvanzar(t.paso, t); espera = 1000;
    } catch (e) {
      if (!(e instanceof SinRed) && !(e.codigo >= 500)) throw e;
      alAvanzar('Se cortó la conexión. Cuando vuelva te mostramos cómo salió.'); espera = 3000;
    }
    await esperar(espera);
  }
}

// Arma el archivo final. Si justo había otro armado con la versión anterior, espera y lo vuelve a pedir.
export async function armarFinal(id, alAvanzar) {
  for (let i = 0; i < 4; i++) {
    const { trabajo } = await api('/preparar', { metodo: 'POST', cuerpo: { id } });
    const t = await seguir(trabajo, (x) => { if (x) alAvanzar(x); });
    if (t.estado === 'error') throw new Falla(t.paso || 'No se pudo armar el archivo final. Probá de nuevo.');
    if (t.pieza?.final?.url) return t.pieza;
  }
  throw new Falla('No se pudo armar el archivo final. Probá de nuevo.');
}

// Formulario de clave, igual en la entrada y dentro de cada diario.
export function armarClave(alEntrar) {
  const f = $('#f-clave'), i = $('#clave'), b = $('#entrar'), err = $('#clave-error'), ver = $('#ver-clave');
  ver.onclick = () => { const v = i.type === 'password'; i.type = v ? 'text' : 'password'; ver.textContent = v ? 'Ocultar' : 'Mostrar'; ver.setAttribute('aria-pressed', v); };
  f.onsubmit = async (ev) => {
    ev.preventDefault(); if (b.disabled) return;
    err.textContent = '';
    if (!i.value.trim()) { err.textContent = 'Escribí la clave.'; i.focus(); return; }
    b.disabled = true; b.textContent = 'Entrando';
    try { await entrar(i.value.trim()); i.value = ''; alEntrar(); }
    catch (e) { err.textContent = e.codigo === 401 ? (e.datos.error || 'La clave no es correcta.') : e.message; i.select(); }
    finally { b.disabled = false; b.textContent = 'Entrar'; }
  };
}
