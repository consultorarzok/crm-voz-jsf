import { $, armarClave, hayFicha, salir } from './base.js?v=622e6207';

function mostrar() {
  const adentro = hayFicha();
  document.body.classList.toggle('adentro', adentro);
  $('#f-clave').hidden = adentro; $('#salir').hidden = !adentro;
  $('#titulo-entrada').textContent = adentro ? '¿En qué diario publicás?' : 'Publicar en tus diarios';
  for (const a of document.querySelectorAll('#diarios a')) a.tabIndex = adentro ? 0 : -1;
}
armarClave(() => { mostrar(); $('#diarios a').focus(); });
$('#salir').onclick = () => { salir(); mostrar(); $('#clave').focus(); };
mostrar();
