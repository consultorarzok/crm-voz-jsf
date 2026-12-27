// "Armar los textos con otra IA": lee la respuesta y la separa en título, bajada, categoría y texto.
const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Etiqueta al principio de la línea, con o sin tilde, negrita, numeral, viñeta o número adelante.
const ETIQUETA = /^[\s>#*_•\-]*(?:\d+[.)]\s*)?[*_]*\s*(AVISO|T[IÍ]TULO(?:\s+(?:DE\s+(?:LA\s+)?)?PLACA)?|BAJADA|CATEGOR[IÍ]A|COPY)\s*[*_]*\s*[:：]\s*[*_]*\s*(.*)$/i;
const clave = (e) => { const x = llano(e); return x.startsWith('titulo') ? 'titulo' : x; };
const vacio = (t) => /^(?:[-–—.]*|n\/?a|ningun[ao]|sin bajada|\(?vac[ií][ao]\)?|no corresponde)$/i.test(t.trim());
const sinComillas = (t) => t.trim().replace(/^[\[“”"«'‘]+(?=.*[\]“”"»'’]$)|(?<=^[\[“”"«'‘].*)[\]“”"»'’]+$/g, '').trim();

export function repartir(crudo, { categorias = [], resalta = false } = {}) {
  let t = String(crudo || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\u00a0/g, ' ');
  // Si la respuesta viene en un bloque de código, lo de afuera es charla. El aviso puede haber quedado afuera.
  const bloque = [...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]).find((b) => b.split('\n').some((l) => ETIQUETA.test(l)));
  if (bloque) { const antes = t.slice(0, t.indexOf('```')).split('\n').find((l) => /^[\s>*_#]*AVISO\s*[*_]*\s*:/i.test(l)); t = (antes ? antes + '\n' : '') + bloque; }
  t = t.replace(/^\s*```.*$/gm, '');
  const partes = {}; let actual = null;
  for (const linea of t.split('\n')) {
    const m = ETIQUETA.exec(linea), k = m && clave(m[1]);
    // Dentro del texto largo, solo corta una etiqueta en mayúsculas: "Título: algo" puede ser parte de la nota.
    const vale = k && (actual !== 'copy' || (m[1] === m[1].toUpperCase() && k !== 'aviso' && k !== 'copy'));
    if (vale) { if (k in partes && partes[k].join('').trim()) break; partes[k] = [m[2]]; actual = k; }
    else if (actual) partes[actual].push(linea);
  }
  const r = {}, una = (k) => (partes[k] || []).map((l) => l.trim()).filter(Boolean);
  if (partes.aviso) r.aviso = una('aviso').join(' ').replaceAll('*', '');
  if (partes.titulo) {
    let x = sinComillas((una('titulo')[0] || '').replace(/^#+\s+/, '').replace(/^\*\*(.+)\*\*$|^\*\*(.+)$/, '$1$2').replace(/\*\*(.+?)\*\*/g, '*$1*').replace(/\*\*/g, ''));
    if (!resalta || (x.match(/\*/g) || []).length % 2) x = x.replaceAll('*', '');
    if (!vacio(x)) r.titulo = x;
  }
  if (partes.bajada) { const x = sinComillas(una('bajada').join(' ').replace(/\*+/g, '')); r.bajada = vacio(x) ? '' : x; }
  if (partes.categoria) {
    const dicha = sinComillas((una('categoria')[0] || '').replace(/\*+/g, '')), x = llano(dicha);
    const c = x && (categorias.find((n) => llano(n) === x) || categorias.filter((n) => ` ${x} `.includes(` ${llano(n)} `)).sort((a, b) => x.indexOf(llano(a)) - x.indexOf(llano(b)))[0] || categorias.find((n) => ` ${llano(n)} `.includes(` ${x} `)));
    if (c) r.categoria = c; else if (x) r.categoriaRara = dicha;
  }
  if (partes.copy) {
    let l = partes.copy.join('\n').replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/\*\*/g, '').replace(/^#{1,6}\s+/gm, '').replace(/^\s*[-*_]{3,}\s*$/gm, '').split('\n').map((x) => x.trimEnd());
    while (l.length && !l.at(-1).trim()) l.pop();
    // Los hashtags del final van a su casillero.
    const tags = [];
    while (l.length && /^\s*(?:hashtags?\s*:\s*)?(?:#[\p{L}\p{N}_]+[\s,]*)+$/iu.test(l.at(-1))) { tags.unshift(...l.pop().match(/#[\p{L}\p{N}_]+/gu)); while (l.length && !l.at(-1).trim()) l.pop(); }
    const x = l.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (x) r.copy = x;
    if (tags.length) { const vistos = new Set(); r.tags = tags.filter((g) => !vistos.has(g.toLowerCase()) && vistos.add(g.toLowerCase())).join(' '); }
  }
  return r;
}
