// "Armar los textos con otra IA": lee la respuesta y la separa en título, bajada, categoría y texto.
const llano = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Etiqueta al principio de la línea, con o sin tilde, negrita, numeral, viñeta o número adelante.
const ETIQUETA = /^[\s>#*_•\-]*(?:\d+[.)]\s*)?[*_]*\s*(AVISO|T[IÍ]TULO(?:\s+(?:DE\s+(?:LA\s+)?)?PLACA)?|BAJADA|CATEGOR[IÍ]A|COPY)\s*[*_]*\s*[:：]\s*[*_]*\s*(.*)$/i;
const clave = (e) => { const x = llano(e); return x.startsWith('titulo') ? 'titulo' : x; };
const vacio = (t) => /^(?:[-–—.]*|n\/?a|ningun[ao]|sin bajada|\(?vac[ií][ao]\)?|no corresponde)$/i.test(t.trim());
const sinComillas = (t) => t.trim().replace(/^[\[“”"«'‘]+(?=.*[\]“”"»'’]$)|(?<=^[\[“”"«'‘].*)[\]“”"»'’]+$/g, '').trim();

const SOLO_TAGS = /^\s*(?:hashtags?\s*:\s*)?(?:#[\p{L}\p{N}_]+[\s,.]*)+$/iu;

// "LAMINA 2 TITULO: ..." y "LAMINA 2 TEXTO: ...", o "LAMINA 2" con TITULO y TEXTO en las líneas de abajo.
const LAMINA = /^[\s>#*_•\-]*L[ÁA]MINA\s*(\d+)\s*[*_]*\s*[-–—:.)]?\s*[*_]*\s*(?:(T[IÍ]TULO|TEXTO)\s*[*_]*\s*[:：]\s*[*_]*\s*(.*))?$/i;
const PARTE = /^[\s>#*_•\-]*(T[IÍ]TULO|TEXTO)\s*[*_]*\s*[:：]\s*[*_]*\s*(.*)$/i;
function sacarLaminas(t) {
  const mapa = new Map(), resto = []; let cual = null, parte = null;
  for (const linea of t.split('\n')) {
    const m = LAMINA.exec(linea), s = !m && cual && PARTE.exec(linea);
    if (m) { cual = +m[1]; if (!mapa.has(cual)) mapa.set(cual, { titulo: [], texto: [] }); parte = null; if (!m[2]) continue; }
    if (m || s) { parte = /^te/i.test((m ? m[2] : s[1])) ? 'texto' : 'titulo'; mapa.get(cual)[parte] = [m ? m[3] : s[2]]; continue; }
    if (cual && ETIQUETA.test(linea)) cual = parte = null;
    if (cual && parte) mapa.get(cual)[parte].push(linea); else resto.push(linea);
  }
  const claro = (l) => sinComillas(l.join(' ').replace(/\*+/g, '').replace(/\s+/g, ' ')).trim();
  const laminas = [...mapa.values()].map((l) => ({ titulo: claro(l.titulo).replace(/\.$/, ''), texto: claro(l.texto) })).filter((l) => l.titulo || l.texto);
  return { laminas, resto: resto.join('\n') };
}

export function repartir(crudo, { categorias = [], resalta = false } = {}) {
  let t = String(crudo || '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\u00a0/g, ' ');
  // Si la respuesta viene en un bloque de código, lo de afuera es charla. El aviso puede haber quedado afuera.
  const bloque = [...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]).find((b) => b.split('\n').some((l) => ETIQUETA.test(l)));
  if (bloque) { const antes = t.slice(0, t.indexOf('```')).split('\n').find((l) => /^[\s>*_#]*AVISO\s*[*_]*\s*:/i.test(l)); t = (antes ? antes + '\n' : '') + bloque; }
  t = t.replace(/^\s*```.*$/gm, '');
  const { laminas, resto } = sacarLaminas(t); t = resto;
  const partes = {}; let actual = null;
  for (const linea of t.split('\n')) {
    const m = ETIQUETA.exec(linea), k = m && clave(m[1]);
    // Dentro del texto largo, solo corta una etiqueta en mayúsculas: "Título: algo" puede ser parte de la nota.
    const vale = k && (actual !== 'copy' || (m[1] === m[1].toUpperCase() && k !== 'aviso' && k !== 'copy'));
    if (vale) { if (k in partes && partes[k].join('').trim()) break; partes[k] = [m[2]]; actual = k; }
    else if (actual) partes[actual].push(linea);
  }
  const r = laminas.length ? { laminas } : {}, una = (k) => (partes[k] || []).map((l) => l.trim()).filter(Boolean);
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
    // Lo que la IA agrega después de los hashtags (un aviso, "¿querés otra versión?") no es parte de la publicación.
    let ult = -1; l.forEach((x, n) => { if (SOLO_TAGS.test(x)) ult = n; });
    if (ult >= 0 && ult < l.length - 1) {
      const extra = l.slice(ult + 1).join(' ').replace(/\s+/g, ' ').trim(); l = l.slice(0, ult + 1);
      if (/^AVISO\s*:/i.test(extra)) r.aviso = [r.aviso, extra.replace(/^AVISO\s*:\s*/i, '')].filter(Boolean).join(' '); else if (extra) r.sobra = extra;
    }
    // Los hashtags del final van a su casillero.
    const tags = [];
    while (l.length && SOLO_TAGS.test(l.at(-1))) { tags.unshift(...l.pop().match(/#[\p{L}\p{N}_]+/gu)); while (l.length && !l.at(-1).trim()) l.pop(); }
    const x = l.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (x) r.copy = x;
    if (tags.length) { const vistos = new Set(); r.tags = tags.filter((g) => !vistos.has(g.toLowerCase()) && vistos.add(g.toLowerCase())).join(' '); }
  }
  return r;
}

// Junta el texto con los hashtags sin repetir ninguno, aunque el texto ya los traiga al final.
export function unirCopy(cuerpo, tags) {
  const l = String(cuerpo || '').trim().split('\n'), delTexto = [];
  while (l.length && (!l.at(-1).trim() || SOLO_TAGS.test(l.at(-1)))) delTexto.unshift(...(l.pop().match(/#[\p{L}\p{N}_]+/gu) || []));
  const vistos = new Set(), todos = [...delTexto, ...String(tags || '').trim().split(/\s+/)].filter((x) => { const k = x.toLowerCase(); return x && !vistos.has(k) && vistos.add(k); });
  return [l.join('\n').trim(), todos.join(' ')].filter(Boolean).join('\n\n');
}
// ¿Pegaron la respuesta entera de la IA en el casillero del texto?
export const esRespuestaIA = (t) => /^[\s>#*_-]*(?:T[IÍ]TULO\s+(?:DE\s+(?:LA\s+)?)?PLACA|COPY|L[ÁA]MINA\s*\d+(?:\s+(?:T[IÍ]TULO|TEXTO))?)\s*[*_]*\s*:/m.test(String(t || ''));

// Repaso antes de publicar. Son avisos: ayudan a no olvidar un dato, nunca frenan.
const DIA = /(?<!\p{L})(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?|\d{1,2}\/\d{1,2}|\d{1,2}(?:°|º)? de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre))(?!\p{L})/iu;
const HORA = /(?<!\p{L})\d{1,2}(?:[:.]\d{2})?\s*(?:hs?|horas)(?!\p{L})|(?<!\d)\d{1,2}[:.]\d{2}(?!\d)|(?<!\p{L})(?:a las|desde las|a partir de las|de) \d{1,2}(?: a | y )/iu;
const LUGAR = /(?<!\p{L})(?:calles?|avenida|av\.|barrios?|plaza|esquina|ruta|manzana|escuela|colegio|hospital|club|centro|cic|estadio|sal[oó]n|n\.?º|localidad|facultad|universidad|teatro|parque|predio|sede|municipalidad|capilla|parroquia|iglesia|terminal|complejo|polideportivo|biblioteca|museo|anfiteatro)(?!\p{L})/iu;
const CONTACTO = /\d[\d\s-]{5,}\d|(?<!\d)(?:911|147|107|100)(?!\d)|@\w/;
export function revisarDatos(p) {
  const historia = p.formato === 'historia', a = [];
  const copy = historia ? '' : p.copy || '', cuerpo = copy.replace(/#[\p{L}\p{N}_]+/gu, '').trim();
  const t = [p.titulo, p.bajada, copy, ...(p.laminas || []).flatMap((l) => [l.titulo, l.texto])].filter(Boolean).join('\n').replace(/\*/g, '');
  if (!historia && !cuerpo) a.push('No tiene texto que acompañe: salen solo los hashtags.');
  if (/^\s*(?:AVISO|T[IÍ]TULO PLACA|BAJADA|CATEGOR[IÍ]A|COPY)\s*:/m.test(copy)) a.push('Quedaron etiquetas de la otra IA en el texto (AVISO, COPY, TITULO PLACA). Sacalas.');
  if (/(?<!\p{L})(?:undefined|null|NaN)(?!\p{L})|\[[^\]\n]{3,}\]|\bX{3,}\b/u.test(t)) a.push('Quedó un espacio sin completar en el texto.');
  const falta = [];
  if (/(?<!\p{L})(?:se busca a|buscan a|b[uú]squeda de|desaparecid[oa]s?|paradero)(?!\p{L})/iu.test(t)) {
    if (!/\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+/u.test([p.titulo, ...cuerpo.split('\n').slice(1)].join('\n'))) falta.push('nombre y apellido');
    if (!/\d{1,2} años/i.test(t)) falta.push('la edad');
    if (!DIA.test(t)) falta.push('desde cuándo falta');
    if (!LUGAR.test(t)) falta.push('dónde la vieron por última vez');
    if (!CONTACTO.test(t)) falta.push('el teléfono para avisar');
    if (falta.length) a.push(`Es una búsqueda y no encontramos: ${falta.join(', ')}.`);
  } else if (/(?<!\p{L})(?:vacun|jornada|inscri|turnos?(?!\p{L})|cortes? de|feria(?!do)|curso|taller|festival|beca|convocatoria|operativo|charla|funci[oó]n|misas?(?!\p{L}))/iu.test(t)) {
    if (!DIA.test(t)) falta.push('qué día es');
    if (!HORA.test(t)) falta.push('a qué hora');
    if (!LUGAR.test(t)) falta.push('dónde es');
    if (falta.length) a.push(`No encontramos ${falta.join(', ')}.${historia ? ' La historia no lleva texto: si hace falta, ponelo en el título.' : ''}`);
  }
  if (/(?<!\p{L})(?:hoy|ayer|esta noche|(?<!(?:la|a la|de|por la|esta) )mañana)(?!\p{L})/iu.test(t)) a.push('Dice “hoy”, “ayer” o “mañana”: mejor poné la fecha.');
  return a;
}
