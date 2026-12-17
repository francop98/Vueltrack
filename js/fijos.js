/* =========================================================
   Vueltrack — destinos fijos de cada fletero
   Clientes a los que un fletero va siempre (todos los días o los
   días marcados). Se cargan con un toque en la vuelta del día, ya
   asignados a quien los hace; a mano solo se suman los que no son fijos.

   cliente.fleteroFijo   uid del fletero que lo hace siempre ('' = no es fijo)
   cliente.tipoFijo      'entrega' o 'retiro'
   cliente.dias          días de la semana (vacío = todos los días)
   ========================================================= */
import { paradaDesdeCliente } from './vuelta.js';
import { fleterosDelEquipo, guardarVuelta } from './datos.js';
import { insertarEnRutas } from './agregarDestino.js';
import { fechaDesdeISO, esc, aviso } from './ui.js';

/* Fijos que tocan ese día y todavía no están en la vuelta */
export function fijosPendientes({ equipo, clientes, vuelta, fecha }) {
  const dia = fechaDesdeISO(fecha).getDay();
  const fleteros = new Set(fleterosDelEquipo(equipo).map((f) => f.uid));
  const yaEstan = new Set(((vuelta && vuelta.paradas) || []).map((p) => p.clienteId).filter(Boolean));
  return clientes.filter(
    (c) =>
      c.fleteroFijo &&
      fleteros.has(c.fleteroFijo) &&
      (!(c.dias || []).length || c.dias.includes(dia)) &&
      !yaEstan.has(c.id) &&
      Number.isFinite(c.lat)
  );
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
  <span class="texto-tenue centrado-texto">${esc(textoFijos(equipo, fijos))}</span>`;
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
