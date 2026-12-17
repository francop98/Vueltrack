/* =========================================================
   Vueltrack — destinos fijos de cada fletero
   Clientes a los que un fletero va siempre (todos los días o los
   días marcados). Se cargan con un toque en la vuelta del día, ya
   asignados a quien los hace; a mano solo se suman los que no son fijos.

   cliente.fleteroFijo   uid del fletero habitual ('' = ninguno)
   cliente.tipoFijo      'entrega' o 'retiro'
   cliente.cuandoFijo    'siempre' (todos los días), 'dias' (los días marcados)
                         o 'pedido' (sin días fijos: solo se asigna a ese
                         fletero cuando lo cargás)
   cliente.dias          días de la semana (para 'dias')
   vuelta.fijosQuitados  clientes fijos que se sacaron de la vuelta de ese día:
                         no se vuelven a ofrecer
   ========================================================= */
import { paradaDesdeCliente } from './vuelta.js';
import { fleterosDelEquipo, guardarVuelta, anotarFijosQuitados } from './datos.js';
import { insertarEnRutas } from './agregarDestino.js';
import { fechaDesdeISO, esc, aviso } from './ui.js';

/* Cuándo va el fletero habitual. Los guardados antes de esta opción:
   con días marcados → esos días; sin días → solo cuando se pide */
export function cuandoVa(c) {
  if (['siempre', 'dias', 'pedido'].includes(c.cuandoFijo)) return c.cuandoFijo;
  return (c.dias || []).length ? 'dias' : 'pedido';
}

/* ¿Le toca ese día? (día de la semana 0-6) */
export function fijoTocaElDia(c, dia) {
  const cuando = cuandoVa(c);
  if (cuando === 'siempre') return true;
  if (cuando === 'dias') return (c.dias || []).includes(dia);
  return false;
}

/* Fijos que tocan ese día, todavía no están en la vuelta y no se sacaron a mano */
export function fijosPendientes({ equipo, clientes, vuelta, fecha }) {
  const dia = fechaDesdeISO(fecha).getDay();
  const fleteros = new Set(fleterosDelEquipo(equipo).map((f) => f.uid));
  const yaEstan = new Set(((vuelta && vuelta.paradas) || []).map((p) => p.clienteId).filter(Boolean));
  const quitados = new Set((vuelta && vuelta.fijosQuitados) || []);
  return clientes.filter(
    (c) =>
      c.fleteroFijo &&
      fleteros.has(c.fleteroFijo) &&
      fijoTocaElDia(c, dia) &&
      !yaEstan.has(c.id) &&
      !quitados.has(c.id) &&
      Number.isFinite(c.lat)
  );
}

/* Al borrar destinos de la vuelta: los que eran de clientes quedan anotados
   para que el botón de fijos no los vuelva a ofrecer ese día */
export function anotarQuitados(equipoId, fecha, paradas) {
  const ids = (paradas || []).map((p) => p && p.clienteId).filter(Boolean);
  return anotarFijosQuitados(equipoId, fecha, ids).catch(() => {});
}

/* Texto del botón: "Cargar los fijos de hoy (8): Lucas 5 · Pedro 3" */
export function textoFijos(equipo, fijos) {
  const porFletero = new Map();
  fijos.forEach((c) => porFletero.set(c.fleteroFijo, (porFletero.get(c.fleteroFijo) || 0) + 1));
  const nombres = fleterosDelEquipo(equipo);
  return [...porFletero.entries()]
    .map(([uid, n]) => `${(nombres.find((f) => f.uid === uid) || {}).nombre || '—'} ${n}`)
    .join(' · ');
}

export function htmlBotonFijos(equipo, fijos) {
  if (!fijos.length) return '';
  return `<button type="button" class="btn btn-grande btn-zona" data-cargar-fijos>
    <span class="mas" aria-hidden="true">+</span>Cargar los fijos de hoy (${fijos.length})
  </button>
  <span class="texto-tenue centrado-texto">${esc(textoFijos(equipo, fijos))} · <button type="button" class="link" data-ocultar-fijos>Hoy no</button></span>`;
}

/* "Hoy no": se dejan de ofrecer los fijos de ese día */
export async function ocultarFijos({ equipo, fecha, fijos }) {
  await anotarFijosQuitados(
    equipo.id,
    fecha,
    fijos.map((c) => c.id)
  ).catch(() => aviso('No se pudo guardar. Revisá la conexión.'));
}

let cargando = false;
export async function cargarFijos({ equipo, fecha, vuelta, fijos }) {
  if (cargando || !fijos.length) return;
  cargando = true;
  try {
    const nuevas = fijos.map((c) => ({ ...paradaDesdeCliente(c), tipo: c.tipoFijo === 'retiro' ? 'retiro' : 'entrega', fleteroUid: c.fleteroFijo, fijo: true }));
    const actuales = (vuelta && vuelta.paradas) || [];
    // Los que salen ese día: los de antes más los que tienen fijos
    const activos = vuelta && Array.isArray(vuelta.activos) ? [...new Set([...vuelta.activos, ...nuevas.map((p) => p.fleteroUid)])] : null;
    const r = await insertarEnRutas({ equipo, fecha, vuelta: { ...(vuelta || {}), paradas: actuales }, nuevas });
    if (activos) await guardarVuelta(equipo.id, fecha, { activos });
    aviso(r.error || `Listo: ${nuevas.length} destinos fijos cargados, cada uno con su fletero`);
  } finally {
    cargando = false;
  }
}
