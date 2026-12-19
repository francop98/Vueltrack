/* =========================================================
   Vueltrack — acciones rápidas sobre un destino (desde Inicio)
   Tocando un destino se abre una sola hoja con todo:
   - Entregado / Retirado y No se pudo
   - GPS: Google Maps, Waze, Llamar
   - Reasignar a otro fletero, Pasar a otro día y Borrar (quien organiza)
   ========================================================= */
import { cambiarParada, guardarVuelta, obtenerVuelta, fleterosDelEquipo } from './datos.js';
import { parchearParadas, diferencias } from './datos.js';
import { paradaHecha } from './vuelta.js';
import { activosDelDia } from './asignar.js';
import { puedeLlevar, motivoNoLleva, textoBultos, textoMinimo } from './cargas.js';
import { reprogramar, htmlBotonesHecho, htmlNoSePudo, elegirNoEntregado } from './estados.js';
import { htmlBotonMaps, textoDestino, ICONO_WHATSAPP } from './navegar.js';
import { reordenarFletero, mensajeError } from './ordenar.js';
import { ordenConInsercion } from './agregarDestino.js';
import { editarParada } from './editarParada.js';
import { anotarQuitados } from './fijos.js';
import { ICONOS, esc, abrirHoja, aviso, confirmar, fechaISO, fechaLarga, sumarDias, linkTel, linkWhatsApp, horaDeSegundos } from './ui.js';
import { textoHorario } from './vuelta.js';

/* ---------- Hoja con todas las acciones de un destino ----------
   alHecho(id, realizado) y alBorrar(id) los maneja Inicio (para sacarlo de la lista al instante) */
export function abrirAccionesDestino({ ctx, fecha, vuelta, parada: p, puedeMarcar, puedeGestionar, alHecho, alBorrar }) {
  const f = fleterosDelEquipo(ctx.equipo).find((x) => x.uid === p.fleteroUid);
  const resumen = [
    p.tipo === 'retiro' ? 'Retiro' : 'Entrega',
    p.guia ? `Guía ${p.guia}` : '',
    p.contacto ? `Contacto: ${p.contacto}` : '',
    p.llegada != null ? `llegás ${horaDeSegundos(p.llegada)}` : '',
    textoHorario(p),
    textoBultos(p),
    textoMinimo(p.vehiculoMinimo),
    f && fleterosDelEquipo(ctx.equipo).length > 1 ? f.nombre : ''
  ].filter(Boolean);
  const reasignar = puedeGestionar && hayAQuienReasignar(ctx, vuelta, fecha);
  const hoja = abrirHoja({
    titulo: p.nombre,
    html: `
      <div class="resumen-destino">
        <span>${esc(p.direccion)}</span>
        <span class="texto-tenue">${esc(resumen.join(' · '))}</span>
        ${p.nota ? `<span class="nota-destino">${esc(p.nota)}</span>` : ''}
      </div>
      ${puedeMarcar ? htmlBotonesHecho(p) : ''}
      ${puedeMarcar ? htmlNoSePudo(p) : ''}
      ${puedeGestionar ? `<button type="button" class="btn btn-contorno" data-a="editar">${ICONOS.lapiz}Editar datos</button>` : ''}
      <div class="acciones-destino">
        ${htmlBotonMaps(p, 'accion-destino').replace('Buscar en Maps', '<span>Maps</span>')}
        <a class="accion-destino" href="${esc(linkWhatsApp(f && f.uid !== ctx.user.uid ? f.telefono || '' : '', textoDestino(p)))}" target="_blank" rel="noopener">${ICONO_WHATSAPP}<span>WhatsApp</span></a>
        ${p.telefono ? `<a class="accion-destino" href="${linkTel(p.telefono)}">${ICONOS.telefono}<span>Llamar</span></a>` : ''}
        ${reasignar ? `<button type="button" class="accion-destino" data-a="reasignar">${ICONOS.equipo}<span>Reasignar</span></button>` : ''}
        ${puedeGestionar ? `<button type="button" class="accion-destino" data-a="otro-dia">${ICONOS.historial}<span>Otro día</span></button>` : ''}
        ${puedeGestionar && p.fleteroUid ? `<button type="button" class="accion-destino ${p.primero ? 'activo' : ''}" data-a="primero">${ICONO_PRIMERO}<span>${p.primero ? 'Ya no va primero' : 'Va primero'}</span></button>` : ''}
        ${puedeGestionar ? `<button type="button" class="accion-destino peligro" data-a="borrar">${ICONOS.basura}<span>Borrar</span></button>` : ''}
      </div>
      <a class="link centrado-texto" href="/pages/parada.html?id=${encodeURIComponent(p.id)}">Ver todo el detalle (foto, firma, editar)</a>`
  });
  hoja.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-accion], [data-a]');
    if (!b) return;
    const accion = b.dataset.accion || b.dataset.a;
    hoja.cerrar();
    if (accion === 'entregado' || accion === 'retirado') alHecho(p.id, accion);
    else if (accion === 'no') elegirNoEntregado(ctx, fecha, vuelta, p);
    else if (accion === 'editar') editarDestino({ ctx, fecha, vuelta, parada: p });
    else if (accion === 'reasignar') reasignarDestino({ ctx, fecha, vuelta, parada: p });
    else if (accion === 'primero') fijarPrimero({ ctx, fecha, vuelta, parada: p });
    else if (accion === 'otro-dia') reprogramarDestino({ ctx, fecha, vuelta, parada: p });
    else if (accion === 'borrar') alBorrar(p.id);
  });
}

/* ---------- Editar (por si algo se cargó mal al armar) ----------
   Guarda sobre la vuelta ya armada sin desarmar el orden. */
export function editarDestino({ ctx, fecha, vuelta, parada: p }) {
  editarParada({
    parada: p,
    equipo: ctx.equipo,
    ordenada: !!(vuelta && vuelta.ordenada),
    otras: (vuelta && vuelta.paradas) || [],
    guardar: (cambios) =>
      cambiarParada(ctx.equipo.id, fecha, p.id, (lista, i) => {
        if (i >= 0) lista[i] = { ...lista[i], ...cambios };
        return lista;
      }),
    quitar: async () => {
      await cambiarParada(ctx.equipo.id, fecha, p.id, (lista) =>
        lista.filter((x) => x.id !== p.id).map((x) => (x.entregaId === p.id ? { ...x, entregaId: null } : x))
      );
      anotarQuitados(ctx.equipo.id, fecha, [p]);
    }
  });
}

/* ---------- "Va primero": sí o sí el primero de la vuelta de su fletero ---------- */
const ICONO_PRIMERO =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';

export async function fijarPrimero({ ctx, fecha, vuelta, parada: p }) {
  const poner = !p.primero;
  try {
    // Uno solo por fletero: al fijar este, se suelta el que estaba
    await cambiarParada(ctx.equipo.id, fecha, p.id, (lista) =>
      lista.map((x) => (x.id === p.id ? { ...x, primero: poner } : x.fleteroUid === p.fleteroUid && x.primero && poner ? { ...x, primero: false } : x))
    );
    if (!poner || !(vuelta && vuelta.ordenada)) {
      aviso(poner ? `${p.nombre} va primero` : `${p.nombre} ya no está fijo adelante`);
      return;
    }
    aviso(`${p.nombre} va primero. Recalculando la vuelta…`);
    const actual = await obtenerVuelta(ctx.equipo.id, fecha);
    await reordenarFletero({ equipo: ctx.equipo, fecha, vuelta: actual, uid: p.fleteroUid, orden: (ctx.equipo.ajustes || {}).orden || 'optimo' });
    aviso(`Listo: ${p.nombre} es el primero`);
  } catch (e) {
    aviso(`No se pudo. ${mensajeError(e)}`);
  }
}

/* ---------- Borrar ---------- */

export async function preguntarBorrar(p) {
  return confirmar({
    titulo: `¿Borrar ${p.nombre}?`,
    texto: 'Se saca de la vuelta de hoy. No se puede deshacer.',
    aceptar: 'Borrar',
    peligro: true
  });
}

export async function borrarDestino({ ctx, fecha, parada: p, sinPreguntar = false, sinAviso = false }) {
  if (!sinPreguntar && !(await preguntarBorrar(p))) return false;
  try {
    await cambiarParada(ctx.equipo.id, fecha, p.id, (lista) =>
      lista.filter((x) => x.id !== p.id).map((x) => (x.entregaId === p.id ? { ...x, entregaId: null } : x))
    );
    anotarQuitados(ctx.equipo.id, fecha, [p]);
    if (!sinAviso) aviso(`${p.nombre} se borró de la vuelta`);
    return true;
  } catch (err) {
    aviso('No se pudo borrar. Revisá la conexión.');
    return false;
  }
}

/* ---------- Pasar a otro día ---------- */

export function reprogramarDestino({ ctx, fecha, vuelta, parada: p }) {
  const manana = sumarDias(fecha || fechaISO(), 1);
  const pasado = sumarDias(fecha || fechaISO(), 2);
  const hoja = abrirHoja({
    titulo: `Pasar ${p.nombre} a otro día`,
    html: `
      <div class="grilla-2 siempre">
        <button type="button" class="btn" data-dia="${manana}">Mañana</button>
        <button type="button" class="btn" data-dia="${pasado}">Pasado mañana</button>
      </div>
      <div class="campo"><label for="rp-fecha">Otro día</label><input type="date" id="rp-fecha" class="input" min="${manana}" value="${manana}"></div>
      <div class="campo"><label for="rp-motivo">Motivo (opcional)</label><input id="rp-motivo" placeholder="Ej.: el cliente pidió cambiar el día" autocomplete="off"></div>
      <button type="button" class="btn btn-primario btn-grande" id="rp-pasar">Pasar al día elegido</button>`
  });
  const el = hoja.el;
  let listo = false;
  const pasar = async (dia) => {
    if (listo || !dia) return;
    listo = true;
    hoja.cerrar();
    try {
      await reprogramar(ctx, fecha, vuelta, p, dia, el.querySelector('#rp-motivo').value.trim());
      aviso(`${p.nombre} pasó al ${fechaLarga(dia).toLowerCase()}`);
    } catch (err) {
      aviso('No se pudo pasar a otro día. Revisá la conexión.');
    }
  };
  el.querySelectorAll('[data-dia]').forEach((b) => b.addEventListener('click', () => pasar(b.dataset.dia)));
  el.querySelector('#rp-pasar').addEventListener('click', () => pasar(el.querySelector('#rp-fecha').value));
}

/* ---------- Reasignar a otro fletero ---------- */

export function hayAQuienReasignar(ctx, vuelta, fecha) {
  return activosDelDia(vuelta, fleterosDelEquipo(ctx.equipo).filter((f) => !f.temporal || f.temporal === fecha)).length > 1;
}

export function reasignarDestino({ ctx, fecha, vuelta, parada: p }) {
  const activos = activosDelDia(vuelta, fleterosDelEquipo(ctx.equipo).filter((f) => !f.temporal || f.temporal === fecha));
  const hoja = abrirHoja({
    titulo: `¿Quién va a ${p.nombre}?`,
    html: `<div class="lista">${activos
      .map((f) => {
        const cant = (vuelta.paradas || []).filter((x) => x.fleteroUid === f.uid && !paradaHecha(x)).length;
        const apto = puedeLlevar(p, f, vuelta);
        return `
        <button type="button" class="fila" data-uid="${esc(f.uid)}">
          <span class="fila-cuerpo"><span class="fila-titulo-texto"><i class="punto" style="background:${esc(f.color)}"></i> ${esc(f.nombre)}</span>
          <span class="fila-detalle">${cant} pendientes${apto ? '' : ` · <span class="aviso-carga">${esc(motivoNoLleva(p, f, vuelta))}</span>`}</span></span>
          ${p.fleteroUid === f.uid ? ICONOS.check : ''}
        </button>`;
      })
      .join('')}</div>`
  });
  hoja.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-uid]');
    if (!b) return;
    const uid = b.dataset.uid;
    if (uid === p.fleteroUid) {
      hoja.cerrar();
      return;
    }
    const f = activos.find((x) => x.uid === uid);
    const apto = puedeLlevar(p, f, vuelta);
    if (!apto) {
      const ok = await confirmar({
        titulo: `${f.nombre}: ${motivoNoLleva(p, f, vuelta)}`,
        texto: '¿Se la asignás igual?',
        aceptar: 'Asignar igual'
      });
      if (!ok) return;
    }
    hoja.cerrar();
    await moverAFletero({ ctx, fecha, vuelta, parada: p, uid, fijo: !apto, nombre: f.nombre });
  });
}

async function moverAFletero({ ctx, fecha, vuelta, parada: p, uid, fijo, nombre }) {
  const equipo = ctx.equipo;
  const anterior = p.fleteroUid;
  // La entrega de un retiro (y el retiro de una entrega) viajan juntos
  const juntos = new Set([p.id]);
  (vuelta.paradas || []).forEach((x) => {
    if (paradaHecha(x)) return;
    if (p.entregaId && x.id === p.entregaId) juntos.add(x.id);
    if (x.entregaId === p.id) juntos.add(x.id);
  });
  const movida = { ...p, fleteroUid: uid, llegada: null };
  if (fijo) movida.fleteroFijo = true;
  else delete movida.fleteroFijo;
  const paradas = (vuelta.paradas || []).map((x) => {
    if (x.id === p.id) return movida;
    if (juntos.has(x.id)) return { ...x, fleteroUid: uid, llegada: null };
    return x;
  });
  const vueltaNueva = { ...vuelta, paradas };
  try {
    await parchearParadas(equipo.id, fecha, diferencias(vuelta.paradas, paradas));
    if (!vuelta.ordenada) {
      aviso(`${p.nombre} ahora va con ${nombre}`);
      return;
    }
    aviso(`${p.nombre} ahora va con ${nombre}. Recalculando horarios…`);
    // Entra en la ruta del nuevo fletero donde menos desvío agrega
    let ids = ordenConInsercion(equipo, vueltaNueva, movida, uid);
    juntos.forEach((id) => {
      if (id !== p.id && !ids.includes(id)) ids = [...ids, id];
    });
    await reordenarFletero({ equipo, fecha, vuelta: vueltaNueva, uid, orden: 'manual', ordenManual: ids });
    // Y el anterior se recalcula sin esa parada, en el mismo orden
    const actual = await obtenerVuelta(equipo.id, fecha);
    if (actual && anterior && (actual.paradas || []).some((x) => x.fleteroUid === anterior && !paradaHecha(x))) {
      const orden = (actual.paradas || [])
        .filter((x) => x.fleteroUid === anterior)
        .sort((a, b) => (a.orden || 0) - (b.orden || 0))
        .map((x) => x.id);
      await reordenarFletero({ equipo, fecha, vuelta: actual, uid: anterior, orden: 'manual', ordenManual: orden });
    }
    aviso(`${p.nombre} ahora va con ${nombre}`);
  } catch (err) {
    aviso(`Quedó asignada a ${nombre}, pero no se pudieron recalcular los horarios. ${mensajeError(err)}`);
  }
}
