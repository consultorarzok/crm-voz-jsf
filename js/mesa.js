// La mesa de trabajo: vista previa real del servidor, mover la foto o el texto, y el video.
import { $, $$, api, armarFinal, direccion, memoria } from './base.js?v=622e6207';

const tope = (v, a, b) => Math.min(b, Math.max(a, v));

export function crearMesa(o) {
  const img = $('#previa'), video = $('#video'), agarre = $('#agarre'), mapa = $('#mapa'), marco = $('#mapa-marco'), mapaFoto = $('#mapa-foto'), tirador = $('#tirador');
  let que = 'foto', reloj = 0, enVuelo = false, sucia = false, turno = 0, ultimaUrl = null, mostrada = '', armado = null, sinCuadro = null, preparando = false;
  const E = () => o.estado();
  const claveDe = (p) => [p.archivo, p.formato, p.tipo, p.marca, o.lamina()].join('|');

  // ---- Vista previa: espera 300 ms, una sola en camino, y al volver pide la última si hubo cambios ----
  function pedir(ya) {
    if (armado) { armado = null; pintar(); }
    sucia = true; clearTimeout(reloj);
    if (!enVuelo) reloj = setTimeout(traer, ya ? 0 : 300);
  }
  async function traer() {
    if (enVuelo) return;
    if (!o.hayQueVer()) { sucia = false; mostrada = ''; return pintar(); }
    const p = o.pieza(), clave = claveDe(p), mio = turno;
    enVuelo = true; sucia = false;
    try {
      const b = await api('/previa', { metodo: 'POST', cuerpo: { pieza: p, lamina: o.cual() }, imagen: true });
      const url = URL.createObjectURL(b), prueba = new Image(); prueba.src = url; await prueba.decode();
      // Si mientras tanto cambió el archivo o el formato, esta imagen ya no corresponde.
      if (mio !== turno || clave !== claveDe(o.pieza()) || !o.hayQueVer()) URL.revokeObjectURL(url);
      else { const vieja = ultimaUrl; img.src = url; ultimaUrl = url; if (vieja) setTimeout(() => URL.revokeObjectURL(vieja), 5000); mostrada = clave; $('#error-mesa').textContent = ''; pintar(); o.alVer(prueba); }
    } catch (e) {
      if (e.datos?.descartada || mio !== turno) { /* llegó otra más nueva */ }
      else if (p.tipo === 'video' && e.codigo >= 400 && E().arch?.local) { sinCuadro = p.archivo; pintar(); }
      else if (navigator.onLine) $('#error-mesa').textContent = e.codigo ? e.message : 'No se pudo actualizar la vista previa. Lo que escribiste está guardado.';
    } finally { enVuelo = false; if (sucia) { clearTimeout(reloj); reloj = setTimeout(traer, 0); } }
  }

  // ---- Qué se ve ----
  function pintar() {
    const e = E(), subiendo = !$('#subiendo').hidden, ver = o.hayQueVer(), vid = o.esVideo(), f = e.p.formato;
    const src = armado || (vid && sinCuadro === e.p.archivo && e.arch.local) || null;
    if (src && video.dataset.src !== src) { video.dataset.src = src; video.src = src; }
    if (!src && video.dataset.src) { video.pause(); video.removeAttribute('src'); video.load(); delete video.dataset.src; }
    video.hidden = !src;
    img.hidden = !!src || !ver || mostrada !== claveDe(o.pieza());
    img.alt = e.p.titulo ? `Vista previa: ${e.p.titulo}` : 'Vista previa';
    $('#lienzo').classList.toggle('esperando', ver && !src && img.hidden && !subiendo);
    const deTexto = o.deTexto(); $('#soltar').hidden = ver || subiendo || deTexto; $('#lamina-vacia').hidden = ver || subiendo || !deTexto; $('#fila-archivo').hidden = deTexto;
    $('#ajustes').hidden = !ver;
    $('#cambiar-archivo').textContent = !e.p.archivo ? (f === 'carrusel' ? 'Sumar foto' : 'Sumar foto o video') : vid ? 'Cambiar video' : 'Cambiar foto';
    $('#quitar-archivo').hidden = !e.p.archivo;
    const alto = f === 'reel' || f === 'historia', va = $('#ver-armado');
    va.hidden = !(vid || (f === 'reel' && ver)); va.disabled = preparando;
    if (!preparando) va.lastElementChild.textContent = armado ? 'Volver a acomodar' : 'Ver el video terminado';
    const hayFoto = !!e.p.archivo, hayTexto = o.conPlaca() && !!e.p.titulo.trim();
    if (que === 'foto' ? !hayFoto : !hayTexto) que = hayFoto ? 'foto' : 'texto';
    $('#op-foto').hidden = !hayFoto; $('#op-texto').hidden = !hayTexto;
    for (const i of $$('[name=mover]')) i.checked = i.value === que;
    const puede = ver && !src && !subiendo && (hayFoto || hayTexto);
    $('#mover').hidden = !puede; agarre.hidden = !puede || img.hidden;
    $('#ctl-foto').hidden = que !== 'foto'; $('#ctl-texto').hidden = que !== 'texto';
    $('#zoom').value = e.p.encuadre.zoom; $('#letra-valor').textContent = Math.round(e.p.texto.escala * 100) + ' %';
    const dedo = matchMedia('(pointer:coarse)').matches;
    $('#ayuda-mover').textContent = que === 'texto' ? `Arrastrá el texto con el ${dedo ? 'dedo' : 'mouse'} sobre la imagen.`
      : dedo ? 'Arrastrá la foto con el dedo. Con dos dedos la acercás.' : 'Arrastrá la foto con el mouse. Con la rueda la acercás.';
    agarre.setAttribute('aria-label', que === 'texto' ? 'Mover el texto: usá las flechas del teclado' : 'Mover la foto: usá las flechas del teclado, y más o menos para acercar o alejar');
    $('#op-zona').hidden = !alto; $('#zona-segura').hidden = !(alto && $('#ver-zona').checked && !src && !img.hidden);
    const mini = direccion(e.arch?.miniatura || '');
    if (!e.arch?.miniatura) mapaFoto.removeAttribute('src'); else if (mini && mapaFoto.getAttribute('src') !== mini) mapaFoto.src = mini;
  }

  // ---- Mapa chico: la foto entera y el recuadro de lo que se ve ----
  function medidas() {
    const e = E(), a = e.arch?.ancho || mapaFoto.naturalWidth || 1, b = e.arch?.alto || mapaFoto.naturalHeight || 1, [W, H] = o.lienzo();
    const base = (o.conPlaca() && !o.esVideo() ? Math.max : Math.min)(W / a, H / b), z = e.p.encuadre.zoom;
    return { w: a * base * z, h: b * base * z, W, H };
  }
  function pintarMapa() {
    const { x, y } = E().p.encuadre, m = medidas(), an = Math.min(1, m.W / m.w), al = Math.min(1, m.H / m.h);
    Object.assign(marco.style, { width: an * 100 + '%', height: al * 100 + '%', left: (1 - an) * x * 100 + '%', top: (1 - al) * y * 100 + '%' });
  }

  // ---- Mover ----
  const dedos = new Map(); let desde = null, separacion = 0, relojMapa = 0, relojVivo = 0, relojRueda = 0;
  function correr(dx, dy) {
    if (que === 'texto') { const t = E().p.texto; t.dx = Math.round(tope(t.dx + dx, -400, 400)); t.dy = Math.round(tope(t.dy + dy, -400, 400)); return; }
    // El hueco de la foto cambia con cada diseño: con un mínimo de recorrido siempre responde.
    const e = E().p.encuadre, m = medidas(), sobra = Math.abs(dx) > Math.abs(dy) ? m.w - m.W : m.h - m.H;
    if (Math.abs(dx) + Math.abs(dy) > 6 && sobra < 8) $('#ayuda-mover').textContent = 'Para ese lado la foto no tiene más margen. Acercala un poco y vas a poder moverla.';
    e.x = tope(e.x - dx / Math.max(m.w - m.W, m.W * 0.35), 0, 1); e.y = tope(e.y - dy / Math.max(m.h - m.H, m.H * 0.35), 0, 1);
  }
  function acercar(z) { E().p.encuadre.zoom = Math.round(tope(z, 1, 3) * 1000) / 1000; $('#zoom').value = z; }
  function escalar(v) { const t = E().p.texto; t.escala = Math.round(tope(v, 0.6, 1.4) * 1000) / 1000; $('#letra-valor').textContent = Math.round(t.escala * 100) + ' %'; }
  // Mientras se arrastra se pide seguido (siempre de a una); al soltar se guarda.
  function vivo() { if (!relojVivo) relojVivo = setTimeout(() => { relojVivo = 0; pedir(true); }, 60); }
  function verMapa() { if (que !== 'foto' || !mapaFoto.getAttribute('src')) return; mapa.hidden = false; pintarMapa(); clearTimeout(relojMapa); if (!dedos.size) relojMapa = setTimeout(() => { mapa.hidden = true; }, 1200); }

  const lugar = (ev) => { const r = agarre.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top, k: o.lienzo()[0] / r.width }; };
  const distancia = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  function tirar(p) {
    const pon = (id, v) => { for (const [k, n] of Object.entries(v)) $(id).setAttribute(k, n); };
    pon('#tirador-linea', { x1: desde.x, y1: desde.y, x2: p.x, y2: p.y }); pon('#tirador-desde', { cx: desde.x, cy: desde.y }); pon('#tirador-hasta', { cx: p.x, cy: p.y });
  }
  agarre.addEventListener('pointerdown', (ev) => {
    if (ev.button || dedos.size >= 2) return; ev.preventDefault(); agarre.focus({ preventScroll: true }); agarre.setPointerCapture(ev.pointerId);
    const p = lugar(ev); dedos.set(ev.pointerId, p);
    if (dedos.size === 1) { desde = p; tirar(p); tirador.classList.add('activo'); agarre.classList.add('agarrado'); }
    else { separacion = distancia(); tirador.classList.remove('activo'); }
    verMapa();
  });
  agarre.addEventListener('pointermove', (ev) => {
    const antes = dedos.get(ev.pointerId); if (!antes) return;
    const p = lugar(ev); dedos.set(ev.pointerId, p);
    if (dedos.size === 2) {
      const d = distancia(), razon = separacion ? d / separacion : 1; separacion = d;
      if (que === 'foto') acercar(E().p.encuadre.zoom * razon); else escalar(E().p.texto.escala * razon);
    } else { correr((p.x - antes.x) * p.k, (p.y - antes.y) * p.k); tirar(p); }
    verMapa(); vivo();
  });
  const soltar = (ev) => { if (dedos.delete(ev.pointerId) && !dedos.size) { tirador.classList.remove('activo'); agarre.classList.remove('agarrado'); verMapa(); o.cambio({ ya: true }); } };
  agarre.addEventListener('pointerup', soltar); agarre.addEventListener('pointercancel', soltar);
  agarre.addEventListener('wheel', (ev) => {
    if (que !== 'foto') return; ev.preventDefault();
    acercar(E().p.encuadre.zoom * Math.exp(-ev.deltaY * 0.0015)); verMapa(); vivo();
    clearTimeout(relojRueda); relojRueda = setTimeout(() => o.cambio({ ya: true }), 250);
  }, { passive: false });
  agarre.addEventListener('keydown', (ev) => {
    const paso = ev.shiftKey ? 60 : 20, m = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, -paso], ArrowDown: [0, paso] }[ev.key];
    if (m) correr(...m);
    else if (/^[+=-]$/.test(ev.key)) { const d = ev.key === '-' ? -1 : 1; que === 'foto' ? acercar(E().p.encuadre.zoom + d * 0.1) : escalar(E().p.texto.escala + d * 0.05); }
    else return;
    ev.preventDefault(); verMapa(); o.cambio();
  });
  $('#zoom').oninput = (ev) => { acercar(+ev.target.value); verMapa(); vivo(); };
  $('#zoom').onchange = () => o.cambio({ ya: true });
  $('#letra-menos').onclick = () => { escalar(E().p.texto.escala - 0.05); o.cambio(); };
  $('#letra-mas').onclick = () => { escalar(E().p.texto.escala + 0.05); o.cambio(); };
  for (const b of $$('[data-centrar]')) b.onclick = () => {
    if (que === 'foto') { E().p.encuadre = { x: 0.5, y: 0.5, zoom: 1 }; verMapa(); } else E().p.texto = { dx: 0, dy: 0, escala: 1 };
    pintar(); o.cambio({ ya: true });
  };
  for (const i of $$('[name=mover]')) i.onchange = () => { que = i.value; pintar(); };
  $('#ver-zona').checked = !!memoria.leer('zona'); $('#ver-zona').onchange = (ev) => { memoria.guardar('zona', ev.target.checked); pintar(); };

  // ---- Ver el video terminado, sin publicar ----
  $('#ver-armado').onclick = async () => {
    if (armado) { armado = null; return pintar(); }
    const mio = E(), version = mio.version, err = $('#error-mesa'), rot = $('#ver-armado').lastElementChild, sigue = () => mio === E();
    preparando = true; err.textContent = ''; rot.textContent = 'Armando el video'; pintar();
    try {
      const g = await o.guardar();
      const lista = await armarFinal(g.id, (paso) => { if (sigue()) rot.textContent = paso; });
      if (sigue() && version === mio.version) armado = direccion(lista.final.url);
      else if (sigue()) err.textContent = 'Cambiaste algo mientras se armaba el video. Tocá otra vez para verlo.';
    } catch (e) { if (sigue()) err.textContent = e.message; }
    preparando = false; pintar(); if (armado) video.play().catch(() => {});
  };

  return {
    pedir, pintar, foto() { que = 'foto'; }, imagen: () => (img.hidden ? null : img.src),
    soltarLocal() { turno++; armado = null; mostrada = ''; mapa.hidden = true; if (E().arch?.local) URL.revokeObjectURL(E().arch.local); },
  };
}
