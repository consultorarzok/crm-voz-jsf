// Página de un diario: arma el editor, guarda solo y conecta con "publicar" y "mis piezas".
import { $, $$, h, api, subir, memoria, alPedirClave, armarClave, hayFicha, SinRed, Falla } from './base.js?v=fbb8af94';
import { crearMesa } from './mesa.js?v=fbb8af94';
import { crearHoja } from './publicar.js?v=fbb8af94';
import { crearPiezas } from './piezas.js?v=fbb8af94';
import { repartir, unirCopy, revisarDatos, esRespuestaIA } from './textos.js?v=fbb8af94';

const DIARIO = document.documentElement.dataset.diario, NOMBRE = document.documentElement.dataset.nombre;
const LIENZO = { feed: [1080, 1350], cuadrada: [1080, 1080], historia: [1080, 1920], reel: [1080, 1920] };
const FOTOS = /\.(jpe?g|png|webp|heic|heif)$/i, VIDEOS = /\.(mp4|mov|m4v)$/i, MB = 1e6;
const TOPE_COPY = 2200, largo = (t) => [...t].length;

let datos = memoria.leer('inicio:' + DIARIO) || { id: DIARIO, nombre: NOMBRE, tags: '', opciones: { categorias: [], disenos: {}, usaBajada: false, maxTitulo: 0 } };
let E = nuevo();                 // lo que se está editando
let turnoSubida = null;          // para cancelar la subida en curso

function nuevo() {
  return {
    p: { diario: DIARIO, tipo: 'placa', formato: 'feed', archivo: null, categoria: '', titulo: '', bajada: '', diseno: '', encuadre: { x: 0.5, y: 0.5, zoom: 1 }, texto: { dx: 0, dy: 0, escala: 1 }, marca: true, tituloSiempre: false, musica: false, copy: '' },
    modo: 'diseno', forma: 'feed', cuerpo: '', avisoIA: '', tags: datos.tags || '', redes: ['fb', 'ig'], arch: null, foco: null, version: 0,
  };
}
const vacia = () => !E.p.archivo && !E.p.titulo.trim() && !E.p.bajada.trim() && !E.cuerpo.trim();
const esVideo = (e = E) => e.arch?.clase === 'video';
const conPlaca = (e = E) => e.modo === 'diseno';
// Hay algo para mostrar: un archivo o, si es placa, al menos el título.
const hayQueVer = () => !!E.p.archivo || (conPlaca() && !!E.p.titulo.trim());

// ---------- Clave ----------
alPedirClave(() => new Promise((listo) => {
  const d = $('#d-clave'), nota = $('#dc-nota');
  $('#dc-titulo').textContent = hayFicha() ? 'Poné la clave de nuevo para seguir' : 'Poné la clave para entrar';
  nota.hidden = vacia(); nota.textContent = 'Lo que escribiste sigue acá y no se pierde.';
  d.oncancel = (e) => e.preventDefault();
  // Algunos navegadores cierran igual con un segundo Escape: se vuelve a abrir.
  let entro = false; d.onclose = () => { if (!entro) d.showModal(); };
  armarClave(() => { entro = true; d.close(); listo(); });
  if (!d.open) d.showModal();
  $('#clave').focus();
}));

function preguntar(texto, si) {
  return new Promise((r) => {
    const d = $('#d-seguro'); let v = false;
    $('#ds-texto').textContent = texto; $('#ds-si').textContent = si;
    $('#ds-si').onclick = () => { v = true; d.close(); }; $('#ds-no').onclick = () => d.close();
    d.onclose = () => r(v); d.showModal(); $('#ds-no').focus();
  });
}

// ---------- Guardado ----------
let relojGuardar = 0, cola = Promise.resolve(), pendiente = false;
const aviso = (t) => { $('#guardado').textContent = t; };
const copyFinal = (e = E) => (e.p.formato === 'historia' ? '' : unirCopy(e.cuerpo, e.tags));
function pieza(e = E) {
  const p = structuredClone(e.p);
  p.tipo = esVideo(e) ? 'video' : conPlaca(e) ? 'placa' : 'lista';
  p.marca = conPlaca(e); p.copy = copyFinal(e);
  p.musica = p.formato === 'reel' && !esVideo(e) && e.p.musica;
  return p;
}
function guardarAca() {
  if (vacia() && !E.p.id) return memoria.borrar('borrador:' + DIARIO);
  memoria.guardar('borrador:' + DIARIO, { ...E, arch: E.arch && { ...E.arch, local: undefined } });
}
function cambio({ previa = true, ya = false } = {}) {
  E.version++; pendiente = true; guardarAca();
  if (previa) mesa.pedir(ya);
  clearTimeout(relojGuardar);
  if (!vacia() || E.p.id) relojGuardar = setTimeout(() => guardar().catch(() => {}), 1500);
}
// Los guardados van de a uno: así nunca se crean dos borradores de la misma pieza.
function guardar() {
  clearTimeout(relojGuardar);
  const quien = E;
  const tarea = cola.then(async () => {
    const version = quien.version;
    if (quien === E) aviso('Guardando');
    try {
      const { pieza: g } = await api('/piezas', { metodo: 'POST', cuerpo: { pieza: pieza(quien) } });
      quien.p.id = g.id;
      if (quien === E) { guardarAca(); if (quien.version === version) { pendiente = false; aviso('Borrador guardado'); } }
      return g;
    } catch (e) {
      if (e.codigo === 404 && quien.p.id && /publicación/.test(e.message)) quien.p.id = undefined;   // la borraron desde otro lado: se guarda como nueva
      if (quien === E) aviso(e instanceof SinRed ? 'Guardado en este equipo. Se sube cuando vuelva la conexión.' : e.message);
      throw e;
    }
  });
  cola = tarea.catch(() => {});
  return tarea;
}
const conexion = () => { $('#sin-conexion').hidden = navigator.onLine; };
addEventListener('online', () => { conexion(); if (pendiente && !vacia()) guardar().catch(() => {}); if (cargado) mesa.pedir(true); else iniciar(); });
addEventListener('offline', conexion);

// ---------- Pantalla ----------
const BOTON = { feed: `Publicar en el feed de ${NOMBRE}`, cuadrada: `Publicar en el feed de ${NOMBRE}`, historia: `Publicar la historia de ${NOMBRE}`, reel: `Publicar el Reel de ${NOMBRE}` };
const marcar = (nombre, valor) => { for (const i of $$(`[name="${nombre}"]`)) i.checked = i.type === 'checkbox' ? valor.includes(i.value) : i.value === valor; };

function fichas(caja, nombre, lista, actual, alElegir) {
  const firma = JSON.stringify(lista);
  if (caja.dataset.firma !== firma) {
    caja.dataset.firma = firma;
    caja.replaceChildren(...lista.map(({ id, texto }) => h('label', {}, h('input', { type: 'radio', name: nombre, value: id, onchange: () => alElegir(id) }), h('span', {}, texto))));
  }
  for (const i of $$('input', caja)) i.checked = i.value === actual;
}
function cuentas() {
  const m = datos.opciones.maxTitulo || 0, n = largo(E.p.titulo), c = $('#titulo-cuenta');
  c.textContent = m ? `${n} de ${m}` : n ? `${n} letras` : ''; c.classList.toggle('pasada', !!m && n > m);
  const mb = datos.opciones.maxBajada || 0, nb = largo(E.p.bajada), cb = $('#bajada-cuenta');
  cb.textContent = mb ? `${nb} de ${mb}` : ''; cb.classList.toggle('pasada', !!mb && nb > mb);
  const k = largo(copyFinal()), cc = $('#copy-cuenta');
  cc.textContent = `${k} de ${TOPE_COPY}`; cc.classList.toggle('pasada', k > TOPE_COPY);
}
function pintar() {
  const { p } = E, o = datos.opciones, historia = p.formato === 'historia', reel = p.formato === 'reel', video = esVideo();
  marcar('destino', p.formato === 'cuadrada' ? 'feed' : p.formato); marcar('forma', E.forma); marcar('modo', E.modo); marcar('red', E.redes);
  $('#grupo-forma').hidden = historia || reel;
  $('#lienzo').dataset.formato = p.formato;
  $('#datos-placa').hidden = !conPlaca();
  $('#titulo-rotulo').textContent = video ? 'Título sobre el video' : 'Título de la placa';
  $('#campo-bajada').hidden = !o.usaBajada || video;
  $('#campo-categoria').hidden = !o.categorias.length;
  $('#op-siempre').hidden = !video; $('#siempre').checked = !!p.tituloSiempre;
  const disenos = o.disenos[p.formato] || o.disenos.feed || [];
  if (o.categorias.length && !o.categorias.some((c) => c.n === p.categoria)) p.categoria = o.categorias[0].n;
  if (disenos.length && !disenos.some((d) => d.id === p.diseno)) p.diseno = disenos[0].id;
  $('#campo-diseno').hidden = disenos.length < 2 || video;
  fichas($('#categorias'), 'categoria', o.categorias.map((c) => ({ id: c.n, texto: c.n })), p.categoria, (v) => { E.p.categoria = v; cambio({ ya: true }); });
  fichas($('#disenos'), 'diseno', disenos.map((d) => ({ id: d.id, texto: d.nombre })), p.diseno, (v) => { E.p.diseno = v; cambio({ ya: true }); });
  for (const [id, v] of [['titulo', p.titulo], ['bajada', p.bajada], ['copy', E.cuerpo], ['hashtags', E.tags]]) if ($('#' + id).value !== v) $('#' + id).value = v;
  $('#campo-resaltar').hidden = !o.resalta || video;
  $('#campo-copy').hidden = historia; $('#nota-historia').hidden = !historia;
  $('#op-musica').hidden = $('#nota-reel').hidden = !reel || video;
  $('#musica').checked = p.musica;
  $('#publicar').textContent = BOTON[p.formato]; $('#editor').classList.toggle('con-algo', hayQueVer());
  cuentas(); mesa.pintar();
}
const mesa = crearMesa({ estado: () => E, pieza, esVideo, conPlaca, hayQueVer, cambio, guardar, lienzo: () => LIENZO[E.p.formato] });

// ---------- Archivos ----------
const errorMesa = (t) => { $('#error-mesa').textContent = t || ''; };
async function tomar(f) {
  if (!f) return;
  errorMesa(''); $('#falta').textContent = '';
  const video = f.type.startsWith('video/') || VIDEOS.test(f.name), foto = f.type.startsWith('image/') || FOTOS.test(f.name);
  if (!video && !foto) return errorMesa('Ese archivo no es una foto ni un video. Sirven fotos JPG, PNG, WEBP o HEIC y videos MP4 o MOV.');
  const tope = video ? 300 : 30;
  if (f.size > tope * MB) return errorMesa(`${video ? 'El video' : 'La foto'} pesa ${Math.ceil(f.size / MB)} MB y el máximo es ${tope} MB.`);
  if (!f.size) return errorMesa('Ese archivo está vacío. Elegí otro.');
  turnoSubida?.abort();
  const turno = turnoSubida = new AbortController(), quien = E;
  const caja = $('#subiendo'), barra = $('#subiendo-barra'), texto = $('#subiendo-texto'), que = video ? 'el video' : 'la foto';
  caja.hidden = false; barra.value = 0; texto.textContent = `Subiendo ${que}`; mesa.pintar();
  try {
    const a = await subir(f, { senal: turno.signal, avance: (v, corte) => {
      if (turno !== turnoSubida) return;
      barra.value = v * 100;
      texto.textContent = corte ? 'Se cortó la conexión. Sigue sola cuando vuelva.' : v >= 1 ? `Revisando ${que}` : `Subiendo ${que}: ${Math.floor(v * 100)} %`;
    } });
    if (turno !== turnoSubida || quien !== E) return;
    mesa.soltarLocal();
    E.arch = { id: a.id, clase: a.clase, ancho: a.ancho, alto: a.alto, duracion: a.duracion, miniatura: a.miniatura, local: a.clase === 'video' ? URL.createObjectURL(f) : null };
    E.p.archivo = a.id; mesa.foto();
    E.foco = Number.isFinite(a.foco?.x) && Number.isFinite(a.foco?.y) ? { x: a.foco.x, y: a.foco.y } : null;
    E.p.encuadre = { x: E.foco?.x ?? 0.5, y: E.foco?.y ?? 0.5, zoom: 1 };
    turnoSubida = null; caja.hidden = true;
    pintar(); cambio({ ya: true });
  } catch (e) {
    if (turno !== turnoSubida) return;
    turnoSubida = null; caja.hidden = true; mesa.pintar();
    if (e.name !== 'AbortError') errorMesa(e.message);
  }
}
$('#quitar-archivo').onclick = () => {
  mesa.soltarLocal(); E.arch = null; E.p.archivo = null; E.foco = null; E.p.encuadre = { x: 0.5, y: 0.5, zoom: 1 };
  pintar(); cambio({ ya: true });
};
for (const id of ['elegir', 'cambiar-archivo']) $('#' + id).onclick = () => $('#archivo').click();
$('#sacar').onclick = () => $('#camara').click();
$('#cancelar-subida').onclick = () => { const t = turnoSubida; turnoSubida = null; t?.abort(); $('#subiendo').hidden = true; mesa.pintar(); };
for (const i of [$('#archivo'), $('#camara')]) i.onchange = () => { const f = i.files[0]; tomar(f).finally(() => {}); i.value = ''; };
let encima = 0;
const traeArchivo = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
const sueltaAca = (si) => $('#lienzo').classList.toggle('arrastrando-archivo', si);
addEventListener('dragenter', (e) => { if (traeArchivo(e)) { encima++; sueltaAca(true); } });
addEventListener('dragleave', (e) => { if (traeArchivo(e) && --encima <= 0) { encima = 0; sueltaAca(false); } });
addEventListener('dragover', (e) => { if (traeArchivo(e)) e.preventDefault(); });
addEventListener('drop', (e) => { if (!traeArchivo(e)) return; e.preventDefault(); encima = 0; sueltaAca(false); if (!$('dialog[open]') && !$('#v-crear').hidden) tomar(e.dataTransfer.files[0]); });

// ---------- Campos ----------
for (const i of $$('[name=destino]')) i.onchange = () => { E.p.formato = i.value === 'feed' ? E.forma : i.value; pintar(); cambio({ ya: true }); };
for (const i of $$('[name=forma]')) i.onchange = () => { E.forma = E.p.formato = i.value; pintar(); cambio({ ya: true }); };
for (const i of $$('[name=modo]')) i.onchange = () => { E.modo = i.value; pintar(); cambio({ ya: true }); };
for (const i of $$('[name=red]')) i.onchange = () => { E.redes = $$('[name=red]:checked').map((x) => x.value); $('#falta').textContent = ''; guardarAca(); };
const enUnaLinea = (t) => t.replace(/\s*\n\s*/g, ' ');
$('#titulo').oninput = (e) => { E.p.titulo = enUnaLinea(e.target.value); cuentas(); $('#editor').classList.toggle('con-algo', hayQueVer()); mesa.pintar(); cambio(); };
$('#bajada').oninput = (e) => { E.p.bajada = enUnaLinea(e.target.value); cuentas(); cambio(); };
$('#copy').oninput = (e) => { E.cuerpo = e.target.value; cuentas(); cambio({ previa: false }); };
// Si pegan acá la respuesta entera de la IA, la repartimos en los casilleros.
$('#copy').onpaste = (e) => {
  const t = e.clipboardData?.getData('text/plain') || ''; if (!esRespuestaIA(t)) return;
  e.preventDefault(); $('#respuesta').value = t; $('#repartir').click();
};
$('#hashtags').oninput = (e) => { E.tags = e.target.value; cuentas(); cambio({ previa: false }); };
$('#musica').onchange = (e) => { E.p.musica = e.target.checked; cambio(); };
$('#siempre').onchange = (e) => { E.p.tituloSiempre = e.target.checked; cambio(); };
// Entre asteriscos, la palabra sale en el color del diario.
$('#resaltar').onclick = () => {
  const t = $('#titulo'), v = t.value; let a = t.selectionStart, b = t.selectionEnd;
  if (!v.trim()) return t.focus();
  if (a === b) { while (a > 0 && /\S/.test(v[a - 1])) a--; while (b < v.length && /\S/.test(v[b])) b++; }
  while (a < b && /\s/.test(v[a])) a++; while (b > a && /\s/.test(v[b - 1])) b--;
  const trozo = v.slice(a, b); if (!trozo) return t.focus();
  t.setRangeText(/^\*[^*]+\*$/.test(trozo) ? trozo.slice(1, -1) : `*${trozo.replaceAll('*', '')}*`, a, b, 'select');
  t.focus(); t.dispatchEvent(new Event('input'));
};
// Pasa la primera línea a mayúsculas. Otro toque la deja como estaba.
let original = null;
$('#mayusculas').onclick = () => {
  const c = $('#copy');
  if (!c.value.trim() && E.p.titulo.trim()) c.value = E.p.titulo.trim().replaceAll('*', '') + '\n\n';
  const lineas = c.value.split('\n'), i = lineas.findIndex((l) => l.trim());
  if (i < 0) return c.focus();
  const arriba = lineas[i].toLocaleUpperCase('es-AR');
  if (lineas[i] !== arriba) { original = lineas[i]; lineas[i] = arriba; } else if (original?.toLocaleUpperCase('es-AR') === arriba) lineas[i] = original;
  c.value = lineas.join('\n'); c.dispatchEvent(new Event('input'));
};

// ---------- Textos con otra IA ----------
// El prompt se trae antes del toque: el iPhone solo deja copiar en el momento exacto en que se toca.
let prompt = '', previoReparto = null;
const hoyEs = () => 'HOY ES ' + new Intl.DateTimeFormat('es-AR', { dateStyle: 'full', timeZone: 'America/Argentina/Jujuy' }).format(new Date()) + '. Usá esta fecha solo para saber si algo ya pasó.\n\n';
const conNoticia = () => (prompt ? hoyEs() + prompt : '') + ($('#noticia').value.trim() ? '\n' + $('#noticia').value.trim() + '\n' : '');
async function traerPrompt() {
  const b = $('#copiar-prompt');
  try { prompt = String((await api('/prompt?diario=' + DIARIO)).prompt || '').trimEnd(); $('#prompt').value = conNoticia(); $('#prompt-aviso').textContent = ''; }
  catch (e) { $('#prompt-aviso').textContent = e.message; }
  b.disabled = false; b.textContent = prompt ? `Copiar prompt de ${NOMBRE}` : 'Probar de nuevo';
}
$('#noticia').oninput = () => { $('#prompt').value = conNoticia(); $('#prompt-aviso').textContent = ''; };
$('#copiar-prompt').onclick = () => {
  if (!prompt) return traerPrompt();
  const t = conNoticia(), bien = () => { $('#prompt-aviso').textContent = $('#noticia').value.trim() ? 'Copiado con tu noticia. Pegalo en la otra IA.' : 'Copiado. Pegalo en la otra IA y agregá tu noticia al final.'; };
  const planB = () => {
    const c = $('#prompt'); $('#ver-prompt').open = true; c.value = t; c.focus(); c.setSelectionRange(0, t.length);
    let copio = false; try { copio = document.execCommand('copy'); } catch { /* no deja */ }
    if (copio) bien(); else $('#prompt-aviso').textContent = 'Este navegador no deja copiar solo. El texto ya está seleccionado: mantenelo apretado y elegí Copiar.';
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(t).then(bien, planB); else planB();
};
const juntar = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l.at(-1) : l[0] || '');
function mostrarReparto(texto, avisoIA = '') {
  $('#reparto').hidden = !texto && !avisoIA; $('#reparto-texto').textContent = texto; $('#deshacer').hidden = !previoReparto;
  $('#reparto-aviso').textContent = avisoIA && `La IA avisa: ${avisoIA}`; $('#reparto-aviso').hidden = !avisoIA;
}
$('#repartir').onclick = async () => {
  const c = $('#respuesta'), err = $('#reparto-error'), o = datos.opciones; err.textContent = '';
  if (!c.value.trim()) { err.textContent = 'Primero pegá la respuesta de la IA.'; return c.focus(); }
  const r = repartir(c.value, { categorias: o.categorias.map((x) => x.n), resalta: !!o.resalta }), quien = E;
  const trae = ['titulo', 'bajada', 'categoria', 'copy'].some((k) => r[k]);
  if (!trae) { mostrarReparto('', r.aviso); err.textContent = 'No encontramos los textos. La respuesta tiene que traer TITULO PLACA, CATEGORIA y COPY, como pide el prompt.'; return; }
  const pisa = (r.titulo && E.p.titulo.trim() && r.titulo !== E.p.titulo) || (r.bajada && E.p.bajada.trim() && r.bajada !== E.p.bajada) || (r.copy && E.cuerpo.trim() && r.copy !== E.cuerpo);
  if (pisa && !(await preguntar('Ya hay textos escritos. ¿Los cambiamos por los de la IA?', 'Sí, cambiarlos'))) return;
  if (quien !== E) return;
  previoReparto = { titulo: E.p.titulo, bajada: E.p.bajada, categoria: E.p.categoria, cuerpo: E.cuerpo, tags: E.tags, avisoIA: E.avisoIA, respuesta: c.value };
  const puso = [], falto = [], conBajada = o.usaBajada && !esVideo();
  if (r.titulo) { E.p.titulo = r.titulo; puso.push('el título'); } else falto.push('el título');
  if (conBajada) { if (r.bajada !== undefined) { E.p.bajada = r.bajada; if (r.bajada) puso.push('la bajada'); } else falto.push('la bajada'); }
  if (r.categoria) { E.p.categoria = r.categoria; puso.push('la categoría'); } else if (o.categorias.length && !r.categoriaRara) falto.push('la categoría');
  if (r.copy) { E.cuerpo = r.copy; puso.push('el texto que acompaña'); } else falto.push('el texto que acompaña');
  E.avisoIA = r.aviso || '';
  if (r.tags) E.tags = r.tags;      // los que trajo la IA ya incluyen los del diario; si no trajo, quedan los de siempre
  c.value = ''; $('#ayudante').open = false;
  mostrarReparto(`Listo: pusimos ${juntar(puso)}.${falto.length ? ` No vino ${juntar(falto)}.` : ''}${r.categoriaRara ? ` La categoría “${r.categoriaRara}” no está en este diario: elegila vos.` : ''}${r.sobra ? ` Sacamos esto del final: “${r.sobra.slice(0, 120)}”.` : ''} Revisalos antes de publicar.`, r.aviso);
  pintar(); cambio({ ya: true }); $('#reparto').scrollIntoView({ block: 'nearest' });
};
$('#deshacer').onclick = () => {
  const v = previoReparto; if (!v) return; previoReparto = null;
  E.p.titulo = v.titulo; E.p.bajada = v.bajada; E.p.categoria = v.categoria; E.cuerpo = v.cuerpo; E.tags = v.tags; E.avisoIA = v.avisoIA || '';
  $('#respuesta').value = v.respuesta; mostrarReparto('Volvieron los textos de antes.'); pintar(); cambio({ ya: true });
};

$('#empezar').onclick = async () => {
  if (vacia()) return limpiar();
  if (!(await preguntar('¿Empezar una pieza nueva? La de ahora queda en tus borradores.', 'Sí, empezar de nuevo'))) return;
  try { await guardar(); } catch { return errorMesa('No se pudo guardar el borrador. Probá de nuevo cuando haya conexión.'); }
  limpiar();
};
function limpiar() {
  turnoSubida?.abort(); turnoSubida = null; $('#subiendo').hidden = true; clearTimeout(relojGuardar);
  mesa.soltarLocal(); E = nuevo(); pendiente = false; memoria.borrar('borrador:' + DIARIO); aviso(''); errorMesa(''); $('#falta').textContent = '';
  previoReparto = null; mostrarReparto(''); for (const id of ['noticia', 'respuesta']) $('#' + id).value = ''; $('#prompt').value = conNoticia(); $('#prompt-aviso').textContent = $('#reparto-error').textContent = '';
  pintar(); scrollTo(0, 0);
}
// Abre una pieza guardada en el editor.
async function abrir(g, { formato, redes } = {}) {
  if (pendiente && !vacia() && E.p.id !== g.id) await guardar().catch(() => {});
  limpiar();
  const { p } = E; if (redes?.length) E.redes = [...redes];
  for (const k of Object.keys(p)) if (g[k] !== undefined && g[k] !== null) p[k] = structuredClone(g[k]);
  p.id = g.id; p.diario = DIARIO; if (formato) p.formato = formato;
  E.modo = g.tipo === 'lista' || (g.tipo === 'video' && g.marca === false) ? 'lista' : 'diseno';
  E.forma = p.formato === 'cuadrada' ? 'cuadrada' : 'feed';
  // Los hashtags son las últimas líneas que solo tienen #palabras.
  const m = /(?:^|\n)\s*((?:#[\p{L}\p{N}_]+\s*)+)$/u.exec(p.copy);
  E.cuerpo = m ? p.copy.slice(0, m.index).trim() : p.copy;
  E.tags = m ? m[1].trim() : p.copy.trim() ? '' : datos.tags || '';
  E.arch = g.archivo ? { id: g.archivo, clase: g.tipo === 'video' ? 'video' : 'foto', miniatura: g.miniatura } : null;
  if (location.hash !== '#crear') location.hash = '#crear';
  vista(); pintar();
  if (formato) { p.texto = { dx: 0, dy: 0, escala: 1 }; cambio({ ya: true }); } else { guardarAca(); mesa.pedir(true); aviso('Borrador guardado'); }
  if (redes?.length === 1) $('#falta').textContent = `La anterior ya salió en ${redes[0] === 'ig' ? 'Facebook' : 'Instagram'}: dejamos marcada solo ${redes[0] === 'ig' ? 'Instagram' : 'Facebook'}.`;
}

// ---------- Publicar ----------
const hoja = crearHoja({ DIARIO, NOMBRE, datos: () => datos, abrir, alSalir: (id) => { if (E.p.id === id) limpiar(); }, alTerminar: () => { if (!$('#v-piezas').hidden) piezas.cargar(); } });
$('#editor').onsubmit = async (ev) => {
  ev.preventDefault();
  if (hoja.abierta()) return;
  const falta = (t, donde) => { $('#falta').textContent = t; if (donde) { donde.focus({ preventScroll: true }); donde.scrollIntoView({ block: 'center' }); } };
  falta('');
  const n = largo(copyFinal());
  if (turnoSubida) return falta('Esperá a que termine de subir el archivo.');
  if (!hayQueVer()) return falta(conPlaca() ? 'Falta la foto o el video.' : 'Falta la foto o el video que ya tenés listo.', $('#elegir'));
  if (conPlaca() && !esVideo() && !E.p.titulo.trim()) return falta('Falta el título de la placa.', $('#titulo'));
  if (!E.redes.length) return falta('Elegí al menos una red: Facebook o Instagram.', $('[name=red]'));
  if (n > TOPE_COPY) return falta(`El texto que acompaña se pasa por ${n - TOPE_COPY} letras. El máximo es ${TOPE_COPY}.`, $('#copy'));
  const lista = pieza();
  await hoja.confirmar({ pieza: lista, redes: [...E.redes], imagen: mesa.imagen(), guardar, avisos: [E.avisoIA && `La IA avisó: ${E.avisoIA}`, ...revisarDatos({ ...lista, titulo: conPlaca() ? lista.titulo : '', bajada: conPlaca() ? lista.bajada : '' })].filter(Boolean) });
};

// ---------- Vistas ----------
const piezas = crearPiezas({ DIARIO, NOMBRE, datos: () => datos, abrir, hoja, preguntar, alBorrar: (id) => { if (E.p.id === id) limpiar(); } });
function vista() {
  const p = location.hash === '#piezas';
  $('#v-crear').hidden = p; $('#v-piezas').hidden = !p;
  for (const [id, si] of [['ir-crear', !p], ['ir-piezas', p]]) si ? $('#' + id).setAttribute('aria-current', 'page') : $('#' + id).removeAttribute('aria-current');
  if (p && cargado) (pendiente && !vacia() ? guardar().catch(() => {}) : Promise.resolve()).then(piezas.cargar);
}
addEventListener('hashchange', () => { if (/^(#piezas|#crear)?$/.test(location.hash)) { vista(); scrollTo(0, 0); } });

const dd = $('#d-diarios');
for (const a of $$('#d-diarios a')) if (a.dataset.diario === DIARIO) { a.setAttribute('aria-current', 'page'); a.lastChild.append(h('small', {}, 'Estás acá')); a.onclick = (e) => { e.preventDefault(); dd.close(); }; }
$('#cambiar-diario').onclick = () => dd.showModal();
$('#dd-cerrar').onclick = () => dd.close();
dd.onclick = (e) => { if (e.target === dd) dd.close(); };

// ---------- Arranque ----------
let cargado = false, iniciando = false;
async function iniciar() {
  if (cargado || iniciando) return; iniciando = true;
  try {
    const r = await api('/inicio');
    $('#ensayo').hidden = !r.ensayo;
    const d = r.diarios.find((x) => x.id === DIARIO);
    if (!d) throw new Falla(`Con esta clave no se puede publicar en ${NOMBRE}.`);
    const primera = !datos.tags; datos = d; memoria.guardar('inicio:' + DIARIO, d);
    if (primera && !E.tags) E.tags = d.tags || '';
    cargado = true; errorMesa(''); pintar(); mesa.pedir(true); if (location.hash === '#piezas') vista(); hoja.retomar(); traerPrompt();
  } catch (e) { errorMesa(e.message); if (e instanceof SinRed || e.codigo >= 500) setTimeout(iniciar, 10000); }
  finally { iniciando = false; }
}
const local = memoria.leer('borrador:' + DIARIO);
if (local?.p?.diario === DIARIO) { E = { ...nuevo(), ...local, p: { ...nuevo().p, ...local.p } }; aviso('Seguís donde dejaste'); }
conexion(); vista(); pintar(); iniciar();
