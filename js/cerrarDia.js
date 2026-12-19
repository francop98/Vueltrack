/* =========================================================
   Vueltrack — cerrar el día
   - Lo que quedó sin hacer se pasa a otro día (mañana, por defecto)
     con un toque: todo junto o tildando.
   - Resumen del día listo para mandar por WhatsApp: cuántos destinos
     hizo cada fletero, cuáles no se pudieron y por qué, y qué pasó a otro día.
   ========================================================= */
import { fleterosDelEquipo } from './datos.js';
import { paradaHecha } from './vuelta.js';
import { reprogramar } from './estados.js';
import { esc, abrirHoja, aviso, fechaLarga, sumarDias, linkWhatsApp, botonCargando } from './ui.js';
import { ICONO_WHATSAPP } from './navegar.js';

/* Próximo día hábil (salta el domingo) */
function proximoDia(fecha) {
  const siguiente = sumarDias(fecha, 1);
  const d = new Date(`${siguiente}T12:00:00`);
  return d.getDay() === 0 ? sumarDias(siguiente, 1) : siguiente;
}

export function textoResumenDia({ equipo, fecha, vuelta, pasadas = [], aFecha = '' }) {
  const paradas = (vuelta && vuelta.paradas) || [];
  const fleteros = fleterosDelEquipo(equipo);
  const nombre = (uid) => (fleteros.find((f) => f.uid === uid) || {}).nombre || 'Sin fletero';
  const uids = [...new Set(paradas.map((p) => p.fleteroUid || ''))];
  const lineas = [`Resumen del ${fechaLarga(fecha).toLowerCase()}`, ''];
  let total = 0;
  let hechosTotal = 0;
  uids.forEach((uid) => {
    const suyas = paradas.filter((p) => (p.fleteroUid || '') === uid);
    const hechos = suyas.filter((p) => p.estado === 'entregado');
    const noSe = suyas.filter((p) => ['noEstaba', 'rechazado'].includes(p.estado));
    const quedan = suyas.filter((p) => !paradaHecha(p) && !pasadas.includes(p.id));
    const movidas = suyas.filter((p) => pasadas.includes(p.id) || p.estado === 'reprogramado');
    const retiros = hechos.filter((p) => p.tipo === 'retiro').length;
    const entregas = hechos.length - retiros;
    total += suyas.length;
    hechosTotal += hechos.length;
    const detalle = [retiros ? `${retiros} ${retiros === 1 ? 'retiro' : 'retiros'}` : '', entregas ? `${entregas} ${entregas === 1 ? 'entrega' : 'entregas'}` : ''].filter(Boolean).join(', ');
    lineas.push(`*${nombre(uid)}*: ${hechos.length} de ${suyas.length} hechos${detalle ? ` (${detalle})` : ''}`);
    noSe.forEach((p) => lineas.push(`  ✗ ${p.nombre}${p.motivo ? `: ${p.motivo}` : ''}`));
    movidas.forEach((p) => lineas.push(`  → ${p.nombre}: pasa a ${p.reprogramadaA ? fechaLarga(p.reprogramadaA).toLowerCase() : aFecha ? fechaLarga(aFecha).toLowerCase() : 'otro día'}`));
    quedan.forEach((p) => lineas.push(`  … ${p.nombre}: sin hacer`));
  });
  lineas.splice(1, 0, `${hechosTotal} de ${total} destinos hechos`);
  return lineas.join('\n');
}

export function abrirCerrarDia({ ctx, fecha, vuelta }) {
  const paradas = (vuelta && vuelta.paradas) || [];
  const pendientes = paradas.filter((p) => !paradaHecha(p));
  const fleteros = fleterosDelEquipo(ctx.equipo);
  const nombre = (uid) => (fleteros.find((f) => f.uid === uid) || {}).nombre || 'Sin fletero';
  const elegidos = new Set(pendientes.map((p) => p.id));
  const destino = proximoDia(fecha);
  const hoja = abrirHoja({
    titulo: 'Cerrar el día',
    html: `
      ${
        pendientes.length
          ? `<p class="texto-tenue">Quedaron ${pendientes.length} ${pendientes.length === 1 ? 'destino' : 'destinos'} sin hacer. Pasalos a otro día para no perderlos.</p>
      <div class="lista lista-clientes-hoja">${pendientes
        .map(
          (p) => `
        <label class="fila casilla-fila" for="cd-${esc(p.id)}">
          <input type="checkbox" id="cd-${esc(p.id)}" data-id="${esc(p.id)}" checked>
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto">${esc(p.nombre)}</span>
            <span class="fila-detalle">${esc([p.tipo === 'retiro' ? 'Retiro' : 'Entrega', nombre(p.fleteroUid), p.motivo].filter(Boolean).join(' · '))}</span>
          </span>
        </label>`
        )
        .join('')}</div>
      <div class="campo">
        <label for="cd-fecha">Pasarlos al</label>
        <input type="date" id="cd-fecha" class="input" value="${destino}" min="${sumarDias(fecha, 1)}">
      </div>
      <button type="button" class="btn btn-primario" id="cd-pasar"></button>`
          : '<p class="texto-tenue">No quedó nada pendiente. ¡Buen día!</p>'
      }
      <a class="btn btn-contorno" id="cd-resumen" target="_blank" rel="noopener">${ICONO_WHATSAPP}Mandar el resumen del día por WhatsApp</a>`
  });
  const el = hoja.el;
  const pasadas = [];
  const pintarResumen = () => {
    const aFecha = el.querySelector('#cd-fecha') ? el.querySelector('#cd-fecha').value : '';
    el.querySelector('#cd-resumen').href = linkWhatsApp('', textoResumenDia({ equipo: ctx.equipo, fecha, vuelta, pasadas, aFecha }));
  };
  const pintarBoton = () => {
    const b = el.querySelector('#cd-pasar');
    if (!b) return;
    const n = elegidos.size;
    const dia = el.querySelector('#cd-fecha').value;
    b.disabled = !n;
    b.textContent = n ? `Pasar ${n} al ${fechaLarga(dia).toLowerCase()}` : 'Tildá los que pasan';
  };
  pintarResumen();
  pintarBoton();
  if (!pendientes.length) return hoja;
  el.querySelector('.lista').addEventListener('change', (e) => {
    const c = e.target.closest('[data-id]');
    if (!c) return;
    if (c.checked) elegidos.add(c.dataset.id);
    else elegidos.delete(c.dataset.id);
    pintarBoton();
  });
  el.querySelector('#cd-fecha').addEventListener('change', () => {
    pintarBoton();
    pintarResumen();
  });
  let pasando = false;
  el.querySelector('#cd-pasar').addEventListener('click', async (e) => {
    if (pasando || !elegidos.size) return;
    pasando = true;
    const boton = e.currentTarget;
    const original = boton.innerHTML;
    botonCargando(boton, true);
    const dia = el.querySelector('#cd-fecha').value || destino;
    const hechos = new Set();
    let fallas = 0;
    for (const p of pendientes) {
      if (!elegidos.has(p.id) || hechos.has(p.id)) continue;
      try {
        await reprogramar(ctx, fecha, vuelta, p, dia, p.motivo || 'Quedó pendiente');
        hechos.add(p.id);
        // Su retiro o su entrega viajan con él: no se pasan dos veces
        paradas.forEach((x) => {
          if (x.entregaId === p.id || p.entregaId === x.id) hechos.add(x.id);
        });
      } catch (err) {
        fallas++;
      }
    }
    pasadas.push(...hechos);
    botonCargando(boton, false, original);
    boton.classList.add('oculto');
    el.querySelectorAll('.casilla-fila input').forEach((i) => {
      i.disabled = true;
    });
    pintarResumen();
    aviso(fallas ? `Se pasaron ${hechos.size}; ${fallas} no se pudieron. Revisá la conexión.` : `Listo: ${hechos.size} pasaron al ${fechaLarga(dia).toLowerCase()}`);
  });
  return hoja;
}
