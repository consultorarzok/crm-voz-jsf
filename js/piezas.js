// "Mis piezas": borradores y publicadas de este diario.
import { $, $$, h, icono, api, armarFinal, direccion } from './base.js?v=1d7fa5a6';
import { RED, enlace, duda, listar } from './publicar.js?v=1d7fa5a6';

const FORMATO = { feed: 'Publicación vertical', cuadrada: 'Publicación cuadrada', historia: 'Historia', reel: 'Reel', carrusel: 'Carrusel' };
const hora = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Jujuy' });
const cuando = (v) => { const f = new Date(v); return v && !isNaN(f) ? hora.format(f).replace(',', ' a las') : ''; };

export function crearPiezas(o) {
  const caja = $('#lista-piezas'), error = $('#error-piezas');
  let lista = null, filtro = 'todas', pedido = 0, reloj = 0;

  async function cargar() {
    const yo = ++pedido; clearTimeout(reloj); error.textContent = '';
    if (!lista) { caja.setAttribute('aria-busy', 'true'); caja.replaceChildren(...[1, 2, 3].map(() => h('div', { class: 'espera' }))); }
    try { const l = await listar(o.DIARIO); if (yo !== pedido) return; lista = l; pintar(); }
    catch (e) { if (yo === pedido) { error.textContent = e.message; if (!lista) caja.replaceChildren(h('button', { type: 'button', class: 'boton suave', onclick: cargar }, 'Probar de nuevo')); } }
    finally { if (yo === pedido) caja.removeAttribute('aria-busy'); }
    if (lista?.some((p) => p.trabajo)) reloj = setTimeout(() => { if (!$('#v-piezas').hidden && !$('dialog[open]')) cargar(); }, 6000);
  }
  function pintar() {
    const ver = lista.filter((p) => filtro === 'todas' || (filtro === 'borrador' ? p.estado === 'borrador' : p.estado !== 'borrador'));
    if (ver.length) return caja.replaceChildren(...ver.map(fila));
    caja.replaceChildren(h('div', { class: 'vacio' },
      h('p', {}, filtro === 'publicada' ? `Todavía no publicaste nada en ${o.NOMBRE} desde acá.` : filtro === 'borrador' ? 'No hay borradores. Lo que empieces a crear se guarda solo y aparece acá.' : 'Todavía no hay piezas. Lo que empieces a crear se guarda solo y aparece acá.'),
      h('a', { class: 'boton principal', href: '#crear' }, 'Crear una pieza')));
  }
  function cambiar(p) { lista = lista.map((x) => (x.id === p.id ? { ...x, ...p } : x)); pintar(); }

  function fila(p) {
    const nombre = (p.titulo || (p.copy || '').split('\n').find((l) => l.trim() && !l.startsWith('#')) || 'Sin título').replaceAll('*', '');
    const pub = p.publicado || {}, dud = p.dudoso || {}, errs = p.errores || {}, borrador = p.estado === 'borrador';
    const faltan = ['fb', 'ig'].filter((r) => !pub[r] && !dud[r] && errs[r]);
    const mini = direccion(p.miniatura || (p.final && !/mp4|video/.test(p.final.tipo || '') ? p.final.url : '') || '');
    const err = h('p', { class: 'error', role: 'alert' });
    const accion = (texto, f, clase = 'suave', etiqueta) => h('button', { type: 'button', class: 'boton ' + clase, 'aria-label': `${etiqueta || texto}: ${nombre}`, onclick: async (e) => {
      const b = e.currentTarget; if (b.disabled) return; b.disabled = true; err.textContent = '';
      try { await f(b); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; b.textContent = texto; }
    } }, texto);
    const estado = p.trabajo ? ['En marcha', ''] : p.estado === 'publicada' ? ['Publicada', 'publicada'] : dud.fb || dud.ig ? ['Falta confirmar', 'parcial'] : p.estado === 'parcial' ? [`Salió solo en ${['fb', 'ig'].filter((r) => pub[r]).map((r) => RED[r]).join(' e ')}`, 'parcial'] : faltan.length ? ['No se pudo publicar', 'parcial'] : ['Borrador', ''];
    const fecha = Object.values(pub).map((x) => x?.fecha).filter(Boolean).sort()[0] || p.cambiada || p.creada;
    return h('article', { class: 'pieza' },
      mini ? h('img', { class: 'pieza-foto', src: mini, alt: '', loading: 'lazy' }) : h('div', { class: 'pieza-foto' }, icono('foto')),
      h('div', { class: 'pieza-texto' }, h('h3', {}, nombre),
        h('p', { class: 'pieza-datos' }, FORMATO[p.formato] || '', h('br'), h('span', { class: 'pieza-estado ' + estado[1] }, estado[0]), ' ', cuando(fecha)),
        !p.trabajo && faltan.map((r) => h('p', { class: 'pieza-datos' }, `${RED[r]}: ${errs[r]?.mensaje || errs[r]}`)),
        !p.trabajo && ['fb', 'ig'].filter((r) => dud[r] && !pub[r]).map((r) => duda(p, r, o.datos(), cambiar)), err),
      h('div', { class: 'pieza-acciones' },
        p.trabajo ? accion('Ver cómo va', () => o.hoja.retomarTrabajo(p.trabajo, p, ['fb', 'ig'].filter((r) => !pub[r])), 'principal') : [
          borrador && accion('Seguir editando', () => o.abrir(p), 'principal'),
          !borrador && faltan.length > 0 && accion(`Reintentar en ${faltan.map((r) => RED[r]).join(' e ')}`, () => { o.hoja.publicar(p, faltan); }, 'principal'),
          p.estado === 'publicada' && !dud.fb && !dud.ig && (p.pendientes || []).length === 1 && accion(`Publicar también en ${RED[p.pendientes[0]]}`, () => { o.hoja.confirmar({ pieza: p, redes: p.pendientes, imagen: mini, guardar: async () => p }); }),
          ...['fb', 'ig'].map((r) => { const a = pub[r] && enlace(pub[r].link, `Ver en ${RED[r]}`); if (a) a.className = 'boton suave'; return a; }),
          accion('Duplicar', async () => { const g = (await api('/piezas/duplicar', { metodo: 'POST', cuerpo: { id: p.id } })).pieza; await o.abrir(g, p.estado === 'parcial' && (p.pendientes || []).length === 1 ? { redes: p.pendientes } : {}); }),
          (p.archivo || p.final || p.titulo) && accion('Descargar', (b) => descargar(p, nombre, b)),
          borrador && accion('Borrar', async () => {
            if (!(await o.preguntar(`¿Borrar el borrador “${nombre.slice(0, 80)}”? No se puede recuperar.`, 'Sí, borrar'))) return;
            await api('/piezas/borrar', { metodo: 'POST', cuerpo: { id: p.id } }); lista = lista.filter((x) => x.id !== p.id); o.alBorrar(p.id); pintar();
          }, 'suave', 'Borrar borrador')]));
  }

  async function descargar(p, nombre, b) {
    let f = p.final;
    if (!f?.url) {
      b.textContent = 'Preparando';
      f = (await armarFinal(p.id, () => {})).final;
    }
    b.textContent = 'Descargando';
    const l = f.urls || [f.url];
    for (const [i, x] of l.entries()) await bajar(direccion(x), nombre, l.length > 1 ? `-${i + 1}` : '');
  }
  async function bajar(u, nombre, fin) {
    const ext = /\.mp4(\?|$)/.test(u) ? 'mp4' : 'jpg';
    let r; try { r = await fetch(u); if (!r.ok) throw 0; } catch { throw new Error('No se pudo descargar el archivo. Probá de nuevo.'); }
    const url = URL.createObjectURL(await r.blob());
    const a = h('a', { href: url, download: `${o.DIARIO}-${nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50).replace(/^-|-$/g, '') || 'pieza'}${fin}.${ext}` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  for (const i of $$('[name=filtro]')) i.onchange = () => { filtro = i.value; if (lista) pintar(); };
  return { cargar };
}
