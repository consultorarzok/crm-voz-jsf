// La hoja de publicar: confirmar, seguir el avance y mostrar cómo salió en cada red.
import { $, h, icono, api, seguir, armarFinal, memoria, direccion, SinRed } from './base.js?v=1d7fa5a6';

export const RED = { fb: 'Facebook', ig: 'Instagram' };
const COMO = { feed: 'como publicación', cuadrada: 'como publicación', historia: 'como historia', reel: 'como Reel', carrusel: 'como carrusel' };
export const perfil = (d, r) => direccion(r === 'fb' ? d.fbLink || '' : 'https://www.instagram.com/' + encodeURIComponent(d.igUsuario || '') + '/');
export const enlace = (url, texto) => { const u = direccion(url || ''); return u && h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, texto, icono('afuera')); };
const unir = (l) => l.map((r) => RED[r]).join(' e ');

// Cuando la red no confirmó si salió: se pregunta a la persona, con el perfil a mano para mirar.
export function duda(pieza, red, datos, alResolver) {
  const err = h('p', { class: 'error', role: 'alert' });
  const contestar = async (salio, b) => {
    err.textContent = ''; const bs = [...b.parentNode.children]; for (const x of bs) x.disabled = true;
    try { alResolver((await api('/piezas/resolver', { metodo: 'POST', cuerpo: { id: pieza.id, red, salio } })).pieza); }
    catch (e) { err.textContent = e.message; for (const x of bs) x.disabled = false; }
  };
  return h('div', { class: 'duda' }, h('b', {}, `¿Salió en ${RED[red]}?`),
    h('p', {}, `${RED[red]} no nos confirmó. Miralo en el perfil antes de contestar, así no sale repetida. Nosotros también lo seguimos revisando.`),
    enlace(perfil(datos, red), 'Abrir el perfil'),
    h('div', { class: 'duda-botones' },
      h('button', { type: 'button', class: 'boton suave', onclick: (e) => contestar(true, e.currentTarget) }, 'Sí, salió'),
      h('button', { type: 'button', class: 'boton suave', onclick: (e) => contestar(false, e.currentTarget) }, 'No salió')), err);
}

export function crearHoja(o) {
  const d = $('#d-publicar'), titulo = $('#dp-titulo'), medio = $('#dp-medio'), copy = $('#dp-copy'), destinos = $('#dp-destinos'), paso = $('#dp-paso'), error = $('#dp-error'), acciones = $('#dp-acciones');
  let vez = 0, trabada = false;            // vez: cada apertura invalida a la anterior
  const llave = 'trabajo:' + o.DIARIO;
  d.addEventListener('cancel', (e) => { if (trabada) e.preventDefault(); });
  d.addEventListener('close', () => { if (trabada) { d.showModal(); return; } vez++; medio.replaceChildren(); });
  const boton = (texto, clase, f) => h('button', { type: 'button', class: 'boton ' + clase, onclick: f }, texto);

  function base(pieza, redes) {
    d.classList.remove('salio'); vez++; trabada = false; error.textContent = ''; paso.textContent = ''; acciones.replaceChildren();
    $('#dp-cuenta').textContent = o.datos().igUsuario || o.NOMBRE;
    copy.textContent = pieza.formato === 'historia' ? '' : pieza.copy || ''; copy.scrollTop = 0; $('#dp-revisar').hidden = true;
    destinos.replaceChildren(...redes.map((r) => h('li', {}, h('span', { class: 'punto' }), h('span', {}, h('b', {}, RED[r]), ' ' + COMO[pieza.formato]))));
    if (!d.open) d.showModal();
    return vez;
  }
  function mostrarMedio(pieza, imagen) {
    const u = direccion(pieza?.final?.url || '');
    if (pieza?.final?.urls) {
      const l = pieza.final.urls.map(direccion);
      medio.replaceChildren(h('div', { class: 'muestra-carrusel', tabindex: '0', role: 'group', 'aria-label': 'Las imágenes del carrusel' }, l.map((x, i) => h('img', { src: x, alt: `Imagen ${i + 1} de ${l.length}` }))), h('p', { class: 'muestra-nota' }, `${l.length} imágenes. Deslizá para verlas.`));
    } else if (u) {
      const video = pieza.final.tipo === 'video' || /mp4/.test(pieza.final.tipo || '') || /\.mp4(\?|$)/.test(u);
      medio.replaceChildren(video ? h('video', { src: u, controls: true, playsinline: true, preload: 'metadata', 'aria-label': 'El video final' }) : h('img', { src: u, alt: 'La imagen final' }));
    } else if (imagen) medio.replaceChildren(h('img', { src: imagen, class: 'tenue', alt: '' }));
    else medio.replaceChildren();
  }

  // 1. Confirmar: primero se arma el archivo final, para que se vea exactamente lo que sale.
  async function confirmar({ pieza, redes, imagen, guardar, avisos = [] }) {
    const mia = base(pieza, redes), sigo = () => mia === vez && d.open;
    titulo.textContent = `Vas a publicar en ${o.NOMBRE}`; titulo.focus();
    mostrarMedio(null, imagen);
    $('#dp-revisar').hidden = !avisos.length; $('#dp-revisar-lista').replaceChildren(...avisos.map((x) => h('li', {}, x)));
    const si = boton(avisos.length ? 'Publicar igual' : 'Sí, publicar', 'publicar', () => { if (si.disabled) return; si.disabled = true; publicar(guardada, redes); });
    si.disabled = true;
    acciones.replaceChildren(si, boton('Volver a editar', 'suave', () => d.close()));
    let guardada = null;
    const armar = async () => {
      error.textContent = ''; paso.textContent = 'Preparando la versión final';
      try {
        const g = await guardar();
        const lista = await armarFinal(g.id, (x) => { if (sigo()) paso.textContent = x; });
        if (!sigo()) return;
        guardada = lista; mostrarMedio(guardada, imagen); paso.textContent = [...(lista.final.avisos || []), 'Así va a salir. ¿Publicamos?'].join(' '); si.disabled = false; si.focus();
      } catch (e) {
        if (!sigo()) return;
        paso.textContent = ''; error.textContent = e.message;
        const otra = boton('Probar de nuevo', 'principal', () => { otra.replaceWith(si); armar(); }); si.replaceWith(otra);
      }
    };
    await armar();
  }

  // 2. Publicar. La hoja queda trabada hasta saber cómo salió.
  async function publicar(pieza, redes) {
    const mia = base(pieza, redes); mostrarMedio(pieza);
    titulo.textContent = `Publicando en ${o.NOMBRE}`; andar('Enviando');
    try {
      const { trabajo } = await api('/publicar', { metodo: 'POST', cuerpo: { id: pieza.id, redes } });
      memoria.guardar(llave, { id: trabajo, pieza: pieza.id, redes });
      await mirar(trabajo, pieza, redes, mia);
    } catch (e) { await aclarar(pieza, redes, e, mia); }
  }
  function andar(texto) {
    trabada = true; paso.textContent = texto;
    for (const p of destinos.querySelectorAll('.punto')) p.classList.add('andando');
    acciones.replaceChildren(h('p', { class: 'ayuda' }, 'Si cerrás la página, la publicación sigue igual. Después la ves en Mis piezas.'));
  }
  async function mirar(trabajo, pieza, redes, mia) {
    const t = await seguir(trabajo, (x) => { if (mia === vez && x) paso.textContent = x; });
    memoria.borrar(llave);
    if (mia === vez) resultado(t.pieza || pieza, redes, t.estado === 'error' ? t.paso : '');
  }
  // Si se cortó justo al enviar, se mira qué pasó de verdad antes de ofrecer otro intento.
  async function aclarar(pieza, redes, e, mia) {
    let g = null;
    try { g = (await listar(o.DIARIO)).find((x) => x.id === pieza.id); } catch { /* sigue sin conexión */ }
    if (mia !== vez) return;
    if (g?.trabajo && e instanceof SinRed) { try { return await mirar(g.trabajo, g, redes, mia); } catch (x) { e = x; } }
    memoria.borrar(llave);
    resultado(g || pieza, redes, e.message);
  }

  // 3. Cómo salió.
  function resultado(p, redes, falla) {
    trabada = false; vez++; d.classList.add('salio');
    const pub = p.publicado || {}, errs = p.errores || {}, dud = p.dudoso || {}, datos = o.datos();
    const todas = ['fb', 'ig'].filter((r) => redes.includes(r) || pub[r] || dud[r]);
    const bien = todas.filter((r) => pub[r]), dudosas = todas.filter((r) => !pub[r] && dud[r]), mal = todas.filter((r) => !pub[r] && !dud[r]);
    if (bien.length || dudosas.length) o.alSalir(p.id);     // ya salió: el editor queda libre para otra
    mostrarMedio(p); paso.textContent = '';
    titulo.textContent = !bien.length && !dudosas.length ? 'No se pudo publicar' : mal.length ? `Salió en ${unir(bien.concat(dudosas))}. Falta ${unir(mal)}` : dudosas.length ? 'Hay que confirmar si salió' : `Ya está publicado en ${o.NOMBRE}`;
    if (dudosas.length && mal.length) titulo.textContent = 'Hay que revisar cómo salió';
    const motivo = (r) => errs[r]?.mensaje || (typeof errs[r] === 'string' ? errs[r] : '') || falla || 'No se pudo publicar en esta red.';
    destinos.replaceChildren(...todas.map((r) => {
      if (pub[r]) return h('li', { class: 'ok' }, h('span', { class: 'bien' }, icono('listo')), h('b', {}, `Salió en ${RED[r]}`), h('span', { class: 'detalle' }, enlace(pub[r].link, `Ver en ${RED[r]}`) || enlace(perfil(datos, r), 'Abrir el perfil')));
      if (dud[r]) return h('li', {}, icono('aviso'), duda(p, r, datos, (n) => resultado(n, redes, '')));
      return h('li', {}, h('span', { class: 'mal' }, icono('aviso')), h('b', {}, `No salió en ${RED[r]}`), h('span', { class: 'detalle' }, motivo(r)));
    }));
    error.textContent = '';
    const cerrar = boton(mal.length && !bien.length && !dudosas.length ? 'Volver a editar' : 'Cerrar', 'suave', () => d.close());
    acciones.replaceChildren(...[
      mal.length && boton(bien.length || dudosas.length ? `Reintentar solo en ${unir(mal)}` : 'Probar de nuevo', 'principal', (e) => { e.currentTarget.disabled = true; publicar(p, mal); }),
      bien.length && !mal.length && !dudosas.length && ['feed', 'cuadrada', 'carrusel'].includes(p.formato) && boton('Hacer también la historia', 'principal', (e) => historia(p, e.currentTarget)),
      bien.length && !mal.length && boton('Hacer otra pieza', 'suave', () => { d.close(); location.hash = '#crear'; scrollTo(0, 0); }), cerrar].filter(Boolean));
    titulo.focus(); o.alTerminar();
  }
  async function historia(p, b) {
    b.disabled = true; error.textContent = '';
    try { const g = (await api('/piezas/duplicar', { metodo: 'POST', cuerpo: { id: p.id } })).pieza; d.close(); await o.abrir(g, { formato: 'historia' }); }
    catch (e) { error.textContent = e.message; b.disabled = false; }
  }

  // Vuelve a mostrar una publicación en marcha (al recargar la página o desde Mis piezas).
  async function retomarTrabajo(trabajo, pieza, redes) {
    const mia = base(pieza, redes); mostrarMedio(pieza); titulo.textContent = `Publicando en ${o.NOMBRE}`; andar('Viendo cómo va');
    try { await mirar(trabajo, pieza, redes, mia); } catch (e) { await aclarar(pieza, redes, e, mia); }
  }
  async function retomar() {
    const t = memoria.leer(llave); if (!t) return;
    let g = null; try { g = (await listar(o.DIARIO)).find((x) => x.id === t.pieza); } catch { return; }
    if (!g || d.open) return memoria.borrar(llave);
    if (g.trabajo) return retomarTrabajo(g.trabajo, g, t.redes);
    memoria.borrar(llave); base(g, t.redes); resultado(g, t.redes, 'La publicación se cortó. Probá de nuevo.');
  }
  return { confirmar, publicar, retomar, retomarTrabajo, abierta: () => d.open };
}

export async function listar(diario) {
  const r = await api('/piezas?diario=' + encodeURIComponent(diario));
  return Array.isArray(r) ? r : r.piezas || [];
}
