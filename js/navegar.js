/* =========================================================
   Vueltrack — navegar y mandar por WhatsApp
   - "Buscar en Maps": pregunta con qué app abrir (Google Maps, Waze
     o Mapas de Apple). Se puede dejar una app predeterminada en este
     celular, y cambiarla en Mi perfil.
   - Mandar un destino o el recorrido de un fletero por WhatsApp.
   ========================================================= */
import { ICONOS, esc, abrirHoja, aviso, linkGoogleMaps, linkGoogleMapsVuelta, linkWaze, linkWhatsApp, horaDeSegundos, PARADAS_POR_TRAMO } from './ui.js';
import { textoHorario } from './vuelta.js';
import { textoBultos } from './cargas.js';

const CLAVE = 'vueltrack_app_mapas';

export const ICONO_WHATSAPP =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4A8.4 8.4 0 1 1 20 11.6z"/><path d="M9 8.6c.2 2.6 3.7 6.1 6.3 6.4l1.2-1.4-2-1-1 .9c-1-.4-2.6-2-3-3l.9-1-1-2z"/></svg>';

export const APPS_MAPAS = {
  google: { nombre: 'Google Maps', detalle: 'La más usada. Tránsito en vivo y varias paradas en un recorrido', link: (p) => linkGoogleMaps(p.lat, p.lng) },
  waze: { nombre: 'Waze', detalle: 'Avisos de tránsito, controles y cortes en tiempo real', link: (p) => linkWaze(p.lat, p.lng) },
  apple: { nombre: 'Mapas de Apple', detalle: 'Viene en el iPhone. No anda en Android', link: (p) => `https://maps.apple.com/?daddr=${p.lat},${p.lng}&dirflg=d` }
};

export function appMapas() {
  try {
    const app = localStorage.getItem(CLAVE);
    return APPS_MAPAS[app] ? app : '';
  } catch (e) {
    return '';
  }
}

export function guardarAppMapas(app) {
  try {
    if (app && APPS_MAPAS[app]) localStorage.setItem(CLAVE, app);
    else localStorage.removeItem(CLAVE);
  } catch (e) {
    /* sin almacenamiento */
  }
}

/* Botón "Buscar en Maps": con app elegida abre directo; si no, pregunta */
export function htmlBotonMaps(p, clase = 'btn') {
  const app = appMapas();
  const href = app ? APPS_MAPAS[app].link(p) : '#';
  return `<a class="${clase}" href="${esc(href)}" ${app ? 'target="_blank" rel="noopener"' : ''} data-maps data-lat="${esc(p.lat)}" data-lng="${esc(p.lng)}">${ICONOS.navegar}Buscar en Maps</a>`;
}

/* Un solo escuchador por pantalla: los botones [data-maps] sin app elegida abren la pregunta */
let conectado = false;
export function conectarMaps() {
  if (conectado) return;
  conectado = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-maps]');
    if (!b || appMapas()) return;
    e.preventDefault();
    elegirApp({ lat: Number(b.dataset.lat), lng: Number(b.dataset.lng) });
  });
}

/* Hoja: ¿con qué app? (con la opción de dejarla para siempre) */
function elegirApp(p) {
  const hoja = abrirHoja({
    titulo: '¿Con qué app?',
    html: `
      <div class="seccion">${Object.entries(APPS_MAPAS)
        .map(
          ([clave, a]) => `
        <a class="opcion-lista" href="${esc(a.link(p))}" target="_blank" rel="noopener" data-app="${clave}">
          ${ICONOS.navegar}<span><strong>${esc(a.nombre)}</strong><span>${esc(a.detalle)}</span></span>
        </a>`
        )
        .join('')}</div>
      <label class="interruptor tarjeta" for="app-siempre">
        <span><strong>Abrir siempre con esta app</strong><br><span class="texto-tenue">Se puede cambiar en Mi perfil.</span></span>
        <input type="checkbox" id="app-siempre" checked>
      </label>`
  });
  hoja.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-app]');
    if (!a) return;
    if (hoja.el.querySelector('#app-siempre').checked) {
      guardarAppMapas(a.dataset.app);
      aviso(`Desde ahora se abre con ${APPS_MAPAS[a.dataset.app].nombre}`);
    }
    // El link se abre solo (target _blank); la hoja se cierra después
    setTimeout(hoja.cerrar, 100);
  });
}

/* Para Mi perfil: cambiar la app predeterminada */
export function htmlAjusteMaps() {
  const app = appMapas();
  return `
    <label class="fila" for="app-mapas">
      <span class="fila-cuerpo"><span class="fila-titulo-texto">App para navegar</span>
      <span class="fila-detalle">En este celular</span></span>
      <select id="app-mapas" class="input input-hora">
        <option value="" ${app ? '' : 'selected'}>Preguntar siempre</option>
        ${Object.entries(APPS_MAPAS)
          .map(([clave, a]) => `<option value="${clave}" ${app === clave ? 'selected' : ''}>${esc(a.nombre)}</option>`)
          .join('')}
      </select>
    </label>`;
}

/* ---------- WhatsApp ---------- */

/* Texto con los datos de un destino */
export function textoDestino(p) {
  const lineas = [
    `${p.tipo === 'retiro' ? 'RETIRO' : 'ENTREGA'}: ${p.nombre}`,
    p.nombre !== p.direccion ? p.direccion : '',
    textoHorario(p) ? `Horario: ${textoHorario(p)}` : '',
    p.guia ? `Guía/remito: ${p.guia}` : '',
    textoBultos(p) ? `Bultos: ${textoBultos(p)}` : '',
    p.contacto ? `Contacto: ${p.contacto}` : '',
    p.telefono ? `Tel.: ${p.telefono}` : '',
    p.urgente ? 'URGENTE' : '',
    p.nota ? `Nota: ${p.nota}` : '',
    Number.isFinite(p.lat) ? `Cómo llegar: ${linkGoogleMaps(p.lat, p.lng)}` : ''
  ];
  return lineas.filter(Boolean).join('\n');
}

/* Botón "Mandar este destino por WhatsApp" (al fletero, si tiene celular; si no, se elige el contacto) */
export function htmlBotonDestinoWhatsApp(p, telefono = '', clase = 'btn') {
  return `<a class="${clase}" href="${esc(linkWhatsApp(telefono, textoDestino(p)))}" target="_blank" rel="noopener">${ICONO_WHATSAPP}Mandar este destino por WhatsApp</a>`;
}

/* Recorrido de un fletero: las paradas pendientes en orden y los links de Google Maps */
export function linkRecorrido(fletero, pendientes) {
  const lineas = pendientes.map((p, i) => {
    const extra = [p.llegada != null ? `aprox. ${horaDeSegundos(p.llegada)}` : '', textoHorario(p), p.tipo === 'retiro' ? 'RETIRO' : 'ENTREGA', p.guia ? `guía ${p.guia}` : '', p.nota]
      .filter(Boolean)
      .join(' · ');
    return `${i + 1}. ${p.nombre}${p.nombre !== p.direccion ? ` – ${p.direccion}` : ''}${extra ? ` (${extra})` : ''}${p.telefono ? ` · Tel. ${p.telefono}` : ''}`;
  });
  const tramos = [];
  for (let i = 0; i < pendientes.length; i += PARADAS_POR_TRAMO) tramos.push(linkGoogleMapsVuelta(pendientes.slice(i, i + PARADAS_POR_TRAMO)));
  const nombre = String((fletero && fletero.nombre) || '').split(' ')[0];
  const texto = [
    `${nombre ? `Hola ${nombre}! ` : ''}Tu vuelta de hoy (${pendientes.length} ${pendientes.length === 1 ? 'parada' : 'paradas'}):`,
    '',
    ...lineas,
    '',
    tramos.length === 1 ? `Recorrido en Google Maps: ${tramos[0]}` : tramos.map((t, i) => `Recorrido ${i + 1}: ${t}`).join('\n')
  ].join('\n');
  return linkWhatsApp((fletero && fletero.telefono) || '', texto);
}

/* Botón del recorrido: "Mandarle el recorrido a Lucas por WhatsApp" (o "Mandar el recorrido…" si es el propio) */
export function htmlBotonRecorrido(fletero, pendientes, esPropio, clase = 'btn btn-contorno') {
  if (!pendientes.length) return '';
  const texto = esPropio || !fletero ? 'Mandar el recorrido por WhatsApp' : `Mandarle el recorrido a ${String(fletero.nombre).split(' ')[0]} por WhatsApp`;
  return `<a class="${clase}" href="${esc(linkRecorrido(fletero, pendientes))}" target="_blank" rel="noopener">${ICONO_WHATSAPP}${esc(texto)}</a>`;
}
