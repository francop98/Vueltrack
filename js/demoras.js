/* =========================================================
   Vueltrack — la app aprende cuánto se tarda en cada cliente
   Cuando un fletero marca hecho un destino de un cliente, se estima
   cuánto estuvo ahí:
     tiempo real entre las dos marcas − tiempo de manejo estimado entre
     esos dos destinos (llegada estimada de uno a otro − su demora).
   Se guardan las últimas 8 en el cliente y, con 3 o más, se usa el
   valor del medio (mediana) como su demora propia al ordenar.
   Corre en el celular de quien organiza (el que puede editar clientes),
   con Inicio abierto. Cada destino se cuenta una sola vez.
   ========================================================= */
import { guardarCliente } from './datos.js';
import { segundosDeHora } from './ui.js';

const CLAVE = 'vueltrack_demoras_vistas';
const MIN = 1;
const MAX = 90;

function vistas() {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE) || '[]'));
  } catch (e) {
    return new Set();
  }
}
function guardarVistas(set) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...set].slice(-400)));
  } catch (e) {
    /* sin almacenamiento */
  }
}

export function mediana(lista) {
  const v = [...lista].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/* Revisa los hechos del día y actualiza la demora de cada cliente que corresponda */
export function aprenderDemoras({ equipo, fecha, vuelta, clientes }) {
  if (!vuelta || !Array.isArray(vuelta.paradas) || !clientes.length) return;
  const yaVistas = vistas();
  const demoraEquipo = Number((equipo.ajustes || {}).demora ?? 5);
  const porFletero = {};
  vuelta.paradas
    .filter((p) => p.estado === 'entregado' && p.horaEstado && p.llegada != null && p.fleteroUid)
    .forEach((p) => (porFletero[p.fleteroUid] = porFletero[p.fleteroUid] || []).push(p));
  const nuevas = {};
  Object.values(porFletero).forEach((lista) => {
    lista.sort((a, b) => segundosDeHora(a.horaEstado) - segundosDeHora(b.horaEstado));
    for (let i = 1; i < lista.length; i++) {
      const p = lista[i];
      const clave = `${fecha}:${p.id}`;
      if (!p.clienteId || yaVistas.has(clave)) continue;
      yaVistas.add(clave);
      const prev = lista[i - 1];
      const real = segundosDeHora(p.horaEstado) - segundosDeHora(prev.horaEstado);
      if (real <= 0 || real > 3 * 3600) continue;
      const demoraPrev = Number.isFinite(prev.demora) && prev.demora > 0 ? prev.demora : demoraEquipo;
      const manejo = p.llegada - prev.llegada - demoraPrev * 60;
      if (manejo < 0) continue;
      const minutos = Math.round((real - manejo) / 60);
      if (minutos < MIN || minutos > MAX) continue;
      (nuevas[p.clienteId] = nuevas[p.clienteId] || []).push(minutos);
    }
  });
  guardarVistas(yaVistas);
  Object.entries(nuevas).forEach(([id, valores]) => {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    const demoras = [...(Array.isArray(c.demoras) ? c.demoras : []), ...valores].slice(-8);
    const cambios = { id, demoras };
    if (demoras.length >= 3) cambios.demora = mediana(demoras);
    guardarCliente(equipo.id, cambios).catch(() => {});
  });
}
