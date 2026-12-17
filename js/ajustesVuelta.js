/* =========================================================
   Vueltrack — ajustes de la vuelta (se tocan poco, viven en Equipo)
   - Vuelvo al punto de salida
   - Demora por parada
   - Pausa de la jornada (almuerzo)
   ========================================================= */
import { actualizarEquipo } from './datos.js';
import { esc, abrirHoja, aviso } from './ui.js';

const DEMORAS = [2, 3, 5, 8, 10, 15, 20, 30];

export function textoPausa(a) {
  return a.pausa && a.pausa.desde && Number(a.pausa.minutos) > 0 ? `${a.pausa.minutos} min, entre ${a.pausa.desde} y ${a.pausa.hasta}` : 'Sin pausa';
}

export function htmlAjustesVuelta(equipo) {
  const a = equipo.ajustes || {};
  return `
    <label class="fila interruptor" for="aj-volver">
      <span>Vuelvo al punto de salida</span>
      <input type="checkbox" id="aj-volver" ${a.volver !== false ? 'checked' : ''}>
    </label>
    <label class="fila" for="aj-demora">
      <span>Demora por parada</span>
      <select id="aj-demora" class="input input-hora">
        ${DEMORAS.map((m) => `<option value="${m}" ${Number(a.demora ?? 5) === m ? 'selected' : ''}>${m} min</option>`).join('')}
      </select>
    </label>
    <button type="button" class="fila" id="aj-pausa">
      <span>Pausa (almuerzo)</span>
      <strong id="aj-txt-pausa">${esc(textoPausa(a))}</strong>
    </button>`;
}

export function conectarAjustesVuelta(raiz, obtenerEquipo) {
  raiz.querySelector('#aj-volver').addEventListener('change', (e) => actualizarEquipo(obtenerEquipo().id, { 'ajustes.volver': e.target.checked }));
  raiz.querySelector('#aj-demora').addEventListener('change', (e) => actualizarEquipo(obtenerEquipo().id, { 'ajustes.demora': Number(e.target.value) }));
  raiz.querySelector('#aj-pausa').addEventListener('click', () => elegirPausa(obtenerEquipo()));
}

/* Repinta los valores (cuando cambia el equipo) sin perder lo que se está tocando */
export function pintarAjustesVuelta(raiz, equipo) {
  const a = equipo.ajustes || {};
  const volver = raiz.querySelector('#aj-volver');
  const demora = raiz.querySelector('#aj-demora');
  if (volver) volver.checked = a.volver !== false;
  if (demora && document.activeElement !== demora) demora.value = String(a.demora ?? 5);
  const pausa = raiz.querySelector('#aj-txt-pausa');
  if (pausa) pausa.textContent = textoPausa(a);
}

export function elegirPausa(equipo) {
  const actual = (equipo.ajustes || {}).pausa || { desde: '13:00', hasta: '14:30', minutos: 30 };
  const hoja = abrirHoja({
    titulo: 'Pausa de la jornada',
    html: `
      <p class="texto-tenue">Se suma al recorrido para que las horas de llegada sean reales. Se toma en algún momento dentro de ese horario.</p>
      <div class="grilla-2 siempre">
        <div class="campo"><label for="pa-desde">Entre las</label><input type="time" id="pa-desde" value="${esc(actual.desde || '13:00')}"></div>
        <div class="campo"><label for="pa-hasta">Y las</label><input type="time" id="pa-hasta" value="${esc(actual.hasta || '14:30')}"></div>
      </div>
      <div class="campo">
        <label for="pa-min">Duración</label>
        <select id="pa-min" class="input">
          ${[15, 20, 30, 45, 60, 90].map((m) => `<option value="${m}" ${Number(actual.minutos) === m ? 'selected' : ''}>${m} min</option>`).join('')}
        </select>
      </div>
      <button type="button" class="btn btn-primario" id="pa-guardar">Guardar pausa</button>
      <button type="button" class="btn" id="pa-quitar">Sin pausa</button>`
  });
  hoja.el.querySelector('#pa-guardar').addEventListener('click', async () => {
    const desde = hoja.el.querySelector('#pa-desde').value;
    const hasta = hoja.el.querySelector('#pa-hasta').value;
    if (!desde || !hasta || desde > hasta) {
      aviso('Revisá el horario de la pausa');
      return;
    }
    await actualizarEquipo(equipo.id, { 'ajustes.pausa': { desde, hasta, minutos: Number(hoja.el.querySelector('#pa-min').value) } });
    hoja.cerrar();
    aviso('Pausa guardada. Se aplica al ordenar la vuelta.');
  });
  hoja.el.querySelector('#pa-quitar').addEventListener('click', async () => {
    await actualizarEquipo(equipo.id, { 'ajustes.pausa': null });
    hoja.cerrar();
    aviso('Sin pausa');
  });
}
