/* =========================================================
   Vueltrack — Inicio: la vuelta de hoy
   Saludo y avisos arriba; después la próxima parada
   y la lista de paradas (lo que antes era la pantalla Hoy).
   ========================================================= */
import { iniciarPantalla } from './sesion.js';
import { escucharVuelta, fleterosDelEquipo, escucharClientes, escucharUbicaciones, obtenerVuelta, cambiarParada } from './datos.js';
import { fijosPendientes, htmlBotonFijos, cargarFijos, ocultarFijos } from './fijos.js';
import { gruposDeVuelta, resumen, paradasSinOrdenar, textoHorario, paradaHecha, paradaDesdeCliente, copiaParaOtroDia } from './vuelta.js';
import { conectarAviso, textoResultado, marcarHecho, marcarEstado, htmlBotonesHecho, htmlNoSePudo, elegirNoEntregado } from './estados.js';
import { htmlBotonMaps, htmlBotonDestinoWhatsApp, htmlBotonRecorrido, conectarMaps } from './navegar.js';
import { compartirSiCorresponde, puedeCompartir, estaCompartiendo, cambiarCompartir, ubicacionesRecientes, haceCuanto } from './enVivo.js';
import { reordenarFletero, mensajeError, nombreOrden, ORDENES, ordenarYGuardar, horaDeSalida } from './ordenar.js';
import { elegirOrden } from './salida.js';
import { abrirAgregarDestino, sumarDestinos } from './agregarDestino.js';
import { abrirCerrarDia } from './cerrarDia.js';
import { aprenderDemoras } from './demoras.js';
import { borrarDestino, preguntarBorrar, abrirAccionesDestino } from './accionesParada.js';
import { etiquetaTipo } from './tipoParada.js';
import { puedeLlevar, motivoNoLleva } from './cargas.js';
import { crearMapa, pintarVuelta, pintarFleteros } from './mapa.js';
import { decodificarPolilinea } from './rutas.js';
import { abrirSumarFletero, abrirPasarVarios, abrirOpcionesFletero } from './sumarFletero.js';
import { activosDelDia } from './asignar.js';
import { miUbicacion } from './rutas.js';
import { abrirGuia, guiaVista } from './guia.js';
import { instalarApp, sePuedeInstalar } from './instalar.js';
import { elegirZona } from './zona.js';
import { alertasDelVehiculo, kmRecorridosDesde, tieneService } from './mantenimiento.js';
import {
  ICONOS,
  esc,
  fechaISO,
  fechaLarga,
  sumarDias,
  diaSemana,
  segundosDeHora,
  botonCargando,
  abrirHoja,
  confirmar,
  formatoKm,
  formatoDuracion,
  horaDeSegundos,
  segundosAhora,
  linkGoogleMaps,
  linkWaze,
  linkTel,
  linkGoogleMapsVuelta,
  linkWhatsApp,
  PARADAS_POR_TRAMO,
  aviso
} from './ui.js';

const $ = (id) => document.getElementById(id);
const ICONO_RELOJ =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const ICONO_MAS_OPCIONES =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
// Día que se está viendo (con ‹ › se pasa a otro: mañana, ayer…)
const HOY = fechaISO();
let fecha = new URLSearchParams(location.search).get('fecha') || HOY;
// Quién puede marcar: quien organiza o el fletero de esa parada
const puedoMarcar = (p) => ctx.organizador || p.fleteroUid === ctx.user.uid;
// Fila deslizada que muestra sus acciones
let abierta = null;
let ctx;
let vuelta = null;
let filtro = null;
// Clientes del equipo y fijos del día (los usan los atajos y el botón de fijos)
let clientesEquipo = [];
let fijosHoy = [];
// Mapa desplegable de Inicio
let gruposMapa = [];
let mapaInicio = null;
let leaflet = null;
conectarMaps();

pintarDia();

ctx = await iniciarPantalla({
  pagina: 'inicio',
  alCambiarEquipo: (nuevo) => {
    ctx = nuevo;
    pintar();
  }
});

filtro = ctx.organizador ? 'todos' : ctx.user.uid;

/* ---------- Compartir ubicación ----------
   El fletero de un equipo la comparte sola mientras tiene destinos hoy (y la app abierta),
   con este aviso a la vista para poder cortarla. Quien organiza la ve en el mapa de Inicio. */
function pintarCompartir() {
  const caja = $('compartir');
  const tengoHoy = fecha === HOY && ((vuelta && vuelta.paradas) || []).some((p) => p.fleteroUid === ctx.user.uid && !paradaHecha(p));
  const ver = puedeCompartir(ctx) && tengoHoy;
  caja.classList.toggle('oculto', !ver);
  if (!ver) return;
  $('compartir-check').checked = estaCompartiendo();
  // Arranca sola (si no la cortó); se publica cada 2 min o al moverse 200 m
  compartirSiCorresponde(ctx);
  $('compartir').querySelector('strong').textContent = estaCompartiendo() ? 'Compartiendo tu ubicación con el equipo' : 'No estás compartiendo tu ubicación';
}
$('compartir-check').addEventListener('change', async (e) => {
  await cambiarCompartir(ctx, e.target.checked);
  pintarCompartir();
  aviso(e.target.checked ? 'El equipo ve dónde estás mientras tengas la app abierta' : 'Dejaste de compartir tu ubicación');
});

/* ---------- El día que se ve ---------- */
let cortarVuelta = null;
function suscribir() {
  if (cortarVuelta) cortarVuelta();
  cortarVuelta = escucharVuelta(ctx.equipo.id, fecha, (v) => {
    vuelta = conCambiosLocales(v);
    pintar();
    pintarFijos();
    // La app aprende cuánto se tarda en cada cliente (lo hace quien organiza)
    if (ctx.organizador && fecha === HOY) aprenderDemoras({ equipo: ctx.equipo, fecha, vuelta, clientes: clientesEquipo });
  });
}
suscribir();

function pintarDia() {
  const etiqueta = fecha === HOY ? 'Hoy' : fecha === sumarDias(HOY, 1) ? 'Mañana' : fecha === sumarDias(HOY, -1) ? 'Ayer' : '';
  $('fecha').textContent = etiqueta ? `${etiqueta} · ${fechaLarga(fecha)}` : fechaLarga(fecha);
  $('dia-hoy').classList.toggle('oculto', fecha === HOY);
}

function irADia(nueva) {
  fecha = nueva;
  vuelta = null;
  filtro = ctx.organizador ? 'todos' : ctx.user.uid;
  if (mapaInicio) $('plegable-mapa').open = false;
  history.replaceState(null, '', fecha === HOY ? '/' : `/?fecha=${fecha}`);
  pintarDia();
  $('cargando').classList.remove('oculto');
  suscribir();
}
$('dia-ant').addEventListener('click', () => irADia(sumarDias(fecha, -1)));
$('dia-sig').addEventListener('click', () => irADia(sumarDias(fecha, 1)));
$('dia-hoy').addEventListener('click', () => irADia(HOY));

/* ---------- Destinos fijos del día (quien organiza): un toque ---------- */
function pintarFijos() {
  fijosHoy = ctx.organizador && ctx.equipo.modo === 'equipo' ? fijosPendientes({ equipo: ctx.equipo, clientes: clientesEquipo, vuelta, fecha }) : [];
  $('caja-fijos').innerHTML = htmlBotonFijos(ctx.equipo, fijosHoy);
  $('caja-fijos').classList.toggle('oculto', !fijosHoy.length);
}
if (ctx.organizador) {
  escucharClientes(ctx.equipo.id, (lista) => {
    clientesEquipo = lista;
    pintarFijos();
  });
}
$('caja-fijos').addEventListener('click', (e) => {
  if (e.target.closest('[data-ocultar-fijos]')) {
    ocultarFijos({ equipo: ctx.equipo, fecha, fijos: fijosHoy });
    return;
  }
  if (!e.target.closest('[data-cargar-fijos]')) return;
  cargarFijos({ equipo: ctx.equipo, fecha, vuelta, fijos: fijosHoy });
});

function mostrar(id, si) {
  $(id).classList.toggle('oculto', !si);
}

function pintar() {
  $('cargando').classList.add('oculto');
  pintarCabecera();
  pintarCompartir();
  const fleteros = fleterosDelEquipo(ctx.equipo);
  const todos = gruposDeVuelta(vuelta, fleteros);
  const gestiono = puedoGestionar();
  // El perfil elegido tiene que seguir saliendo ese día
  if (ctx.organizador && filtro !== 'todos' && !salenDelDia().some((f) => f.uid === filtro) && !todos.some((g) => g.uid === filtro)) filtro = 'todos';

  const grupos = filtro === 'todos' ? todos : todos.filter((g) => g.uid === filtro);
  const propia = filtro === ctx.user.uid || (!ctx.organizador && ctx.fletero);
  const cual = fecha === HOY ? 'de hoy' : `del ${fechaLarga(fecha).toLowerCase()}`;
  const fPerfil = filtro !== 'todos' ? fleteroDe(filtro) : null;
  $('titulo').textContent = fPerfil && !propia ? `La vuelta de ${fPerfil.nombre} ${cual}` : propia || todos.length <= 1 ? `Tu vuelta ${cual}` : `La vuelta ${cual}`;

  // Arriba: agregar, quiénes salen (pestañas por fletero), avisos y "Ordenar y salir"
  mostrar('btn-agregar-destino', gestiono);
  mostrar('acciones-fleteros', gestiono && ctx.equipo.modo === 'equipo');
  pintarSalenHoy(todos);
  pintarAvisosNoPudo();
  pintarOrdenar();

  if (!grupos.length) {
    pintarVacio(fPerfil);
    return;
  }

  mostrar('vacio', false);
  mostrar('stats', true);
  mostrar('bloque-lista', true);
  mostrar('plegable-mapa', grupos.some((g) => g.paradas.some((p) => Number.isFinite(p.lat))));
  gruposMapa = grupos;
  if ($('plegable-mapa').open) pintarMapaInicio(false);

  const r = resumen(grupos);
  $('st-paradas').textContent = r.hechas ? `${r.hechas}/${r.paradas}` : r.paradas;
  $('st-km').textContent = formatoKm(r.distancia);
  $('st-tiempo').textContent = formatoDuracion(r.duracion);
  $('st-fin').textContent = r.fin != null ? horaDeSegundos(r.fin) : '—';

  pintarProxima(grupos);
  pintarListas(grupos);
  pintarHechas(grupos);
  // Cerrar el día: quien organiza, cuando queda algo pendiente
  mostrar('btn-cerrar-dia', gestiono && todos.some((g) => g.paradas.some((p) => !p.hecha)));
  guardarFoto();
}

$('btn-cerrar-dia').addEventListener('click', () => abrirCerrarDia({ ctx, fecha, vuelta }));

/* ---------- Aviso cuando un fletero marca "Todavía no se pudo" ----------
   Arriba de todo, en naranja, para reasignarlo o pasarlo de día en el momento.
   Se puede descartar (queda descartado en este celular). */
function vistosNoPudo() {
  try {
    return new Set(JSON.parse(localStorage.getItem(`vueltrack_nopudo_${fecha}`) || '[]'));
  } catch (e) {
    return new Set();
  }
}
function pintarAvisosNoPudo() {
  const caja = $('avisos-no-pudo');
  if (!ctx.organizador) {
    caja.classList.add('oculto');
    return;
  }
  const vistos = vistosNoPudo();
  const lista = ((vuelta && vuelta.paradas) || []).filter(
    (p) =>
      !vistos.has(p.id) &&
      p.marcadoPor &&
      p.marcadoPor !== ctx.user.uid &&
      (['noEstaba', 'rechazado'].includes(p.estado) || (p.estado === 'pendiente' && p.motivo))
  );
  caja.classList.toggle('oculto', !lista.length);
  caja.innerHTML = lista
    .map((p) => {
      const f = fleteroDe(p.fleteroUid);
      const sigue = p.estado === 'pendiente';
      return `
      <div class="aviso-no-pudo">
        <button type="button" class="enlace-plano titulo-bloque" data-ver-nopudo="${esc(p.id)}">
          <strong>⚠ ${esc(f ? f.nombre : 'Un fletero')} no pudo ${p.tipo === 'retiro' ? 'retirar' : 'entregar'} en ${esc(p.nombre)}</strong>
          <span class="texto-tenue">${esc([p.motivo, sigue ? 'lo intenta más tarde' : 'quedó sin hacer'].filter(Boolean).join(' · '))}. Tocá para reasignarlo o pasarlo de día.</span>
        </button>
        <button type="button" class="btn-icono sin-borde" data-cerrar-nopudo="${esc(p.id)}" aria-label="Ocultar aviso">${ICONOS.cruz}</button>
      </div>`;
    })
    .join('');
}
$('avisos-no-pudo').addEventListener('click', (e) => {
  const ver = e.target.closest('[data-ver-nopudo]');
  const cerrar = e.target.closest('[data-cerrar-nopudo]');
  const id = (ver && ver.dataset.verNopudo) || (cerrar && cerrar.dataset.cerrarNopudo);
  if (!id) return;
  const vistos = vistosNoPudo();
  vistos.add(id);
  try {
    localStorage.setItem(`vueltrack_nopudo_${fecha}`, JSON.stringify([...vistos]));
  } catch (err) {
    /* sin almacenamiento */
  }
  pintarAvisosNoPudo();
  if (ver) abrirDestino(id);
});

/* Fleteros que salen ese día (los "solo por un día" cuentan solo ese día) */
function salenDelDia() {
  return activosDelDia(vuelta, fleterosDelEquipo(ctx.equipo).filter((f) => !f.temporal || f.temporal === fecha));
}

function pintarVacio(fPerfil) {
  ['stats', 'proxima', 'bloque-lista', 'bloque-hechas', 'btn-cerrar-dia'].forEach((id) => mostrar(id, false));
  mostrar('plegable-mapa', false);
  mostrar('vacio', true);
  const sinFletero = paradasSinOrdenar(vuelta).length;
  if (fPerfil) {
    $('vacio-titulo').textContent = `${fPerfil.nombre} todavía no tiene destinos ${fecha === HOY ? 'hoy' : 'ese día'}`;
    $('vacio-texto').textContent = 'Agregale destinos con “Agregar destino” o pasale de los demás.';
  } else if (puedoGestionar()) {
    $('vacio-titulo').textContent = sinFletero
      ? `Hay ${sinFletero} ${sinFletero === 1 ? 'destino' : 'destinos'} sin fletero`
      : fecha === HOY
        ? 'Arranquemos la vuelta de hoy'
        : `Todavía no hay vuelta para el ${fechaLarga(fecha).toLowerCase()}`;
    $('vacio-texto').textContent = sinFletero ? 'Tocá “Ordenar y salir” y se reparten.' : 'Agregá destinos o usá un atajo.';
  } else {
    $('vacio-titulo').textContent = 'Todavía no tenés paradas para este día';
    $('vacio-texto').textContent = 'Cuando el organizador reparta la vuelta, te aparece acá.';
  }
  pintarAtajos(fPerfil);
  guardarFoto();
}

/* Inicio vacío con atajos: los que les toca ese día, repetir una vuelta y pasarle destinos */
function pintarAtajos(fPerfil) {
  const caja = $('vacio-atajos');
  if (!puedoGestionar()) {
    caja.classList.add('oculto');
    return;
  }
  const dia = diaSemana(fecha);
  const enVuelta = new Set(((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p)).map((p) => p.clienteId).filter(Boolean));
  const tocan = clientesEquipo.filter((c) => (c.dias || []).includes(dia) && !enVuelta.has(c.id) && !(c.fleteroFijo && fijoYaOfrecido(c)));
  const botones = [];
  if (fPerfil && salenDelDia().length > 1)
    botones.push(`<button type="button" class="opcion-lista" data-atajo="pasar"><span><strong>Pasarle destinos</strong><span>Tildás los de los demás que se lleva ${esc(fPerfil.nombre)}</span></span></button>`);
  if (!fPerfil && tocan.length)
    botones.push(
      `<button type="button" class="opcion-lista" data-atajo="tocan"><span><strong>${tocan.length === 1 ? `Sumar a ${esc(tocan[0].nombre)}` : `Sumar los ${tocan.length} que les toca`}</strong><span>Clientes que tienen marcado este día de la semana</span></span></button>`
    );
  if (!fPerfil)
    botones.push(
      `<button type="button" class="opcion-lista" data-atajo="repetir"><span><strong>Repetir una vuelta anterior</strong><span>Copia los destinos de otro día (por ejemplo, el mismo día de la semana pasada)</span></span></button>`
    );
  caja.innerHTML = botones.join('');
  caja.classList.toggle('oculto', !botones.length);
}
// Los fijos con fletero habitual ya se ofrecen en el botón de fijos
function fijoYaOfrecido(c) {
  return fijosHoy.some((x) => x.id === c.id);
}

$('vacio-atajos').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-atajo]');
  if (!b) return;
  if (b.dataset.atajo === 'pasar') abrirPasarVarios({ ctx, fecha, vuelta, hacia: filtro });
  else if (b.dataset.atajo === 'repetir') repetirVuelta();
  else if (b.dataset.atajo === 'tocan') {
    const dia = diaSemana(fecha);
    const enVuelta = new Set(((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p)).map((p) => p.clienteId).filter(Boolean));
    const tocan = clientesEquipo.filter((c) => (c.dias || []).includes(dia) && !enVuelta.has(c.id) && !(c.fleteroFijo && fijoYaOfrecido(c)));
    b.disabled = true;
    await sumarDestinos({ ctx, fecha, vuelta, nuevas: tocan.map((c) => ({ ...paradaDesdeCliente(c), tipo: c.tipoFijo === 'entrega' ? 'entrega' : 'retiro' })) });
  }
});

/* Repetir una vuelta anterior (copia los destinos de otro día, pendientes) */
function repetirVuelta() {
  const sugerida = sumarDias(fecha, -7);
  const hoja = abrirHoja({
    titulo: 'Repetir una vuelta anterior',
    html: `
      <p class="texto-tenue">Copia los destinos de otro día a este, todos pendientes y cada uno con su fletero.</p>
      <div class="campo">
        <label for="rp-fecha">Día a copiar</label>
        <input type="date" id="rp-fecha" class="input" value="${sugerida}" max="${sumarDias(fecha, -1)}">
      </div>
      <div class="chips">
        <button type="button" class="chip" data-dias="-1">Ayer</button>
        <button type="button" class="chip" data-dias="-7">Mismo día, semana pasada</button>
      </div>
      <span class="texto-tenue" id="rp-info"></span>
      <button type="button" class="btn btn-primario" id="rp-copiar" disabled>Copiar destinos</button>`
  });
  const el = hoja.el;
  let origen = null;
  const revisar = async () => {
    const dia = el.querySelector('#rp-fecha').value;
    origen = dia ? await obtenerVuelta(ctx.equipo.id, dia).catch(() => null) : null;
    const n = origen && origen.paradas ? origen.paradas.length : 0;
    el.querySelector('#rp-info').textContent = n ? `${fechaLarga(dia)}: ${n} ${n === 1 ? 'destino' : 'destinos'}` : 'Ese día no tiene destinos cargados.';
    el.querySelector('#rp-copiar').disabled = !n;
  };
  el.querySelector('#rp-fecha').addEventListener('change', revisar);
  el.querySelectorAll('[data-dias]').forEach((b) =>
    b.addEventListener('click', () => {
      el.querySelector('#rp-fecha').value = sumarDias(fecha, Number(b.dataset.dias));
      revisar();
    })
  );
  revisar();
  el.querySelector('#rp-copiar').addEventListener('click', async () => {
    if (!origen) return;
    const yaEstan = new Set(((vuelta && vuelta.paradas) || []).map((p) => p.clienteId).filter(Boolean));
    const lista = origen.paradas.filter((p) => !p.clienteId || !yaEstan.has(p.clienteId));
    const nuevosIds = new Map();
    const copias = lista.map((p) => {
      const c = copiaParaOtroDia(p);
      delete c.reprogramadaDe;
      nuevosIds.set(p.id, c.id);
      return c;
    });
    copias.forEach((c) => {
      c.entregaId = c.entregaId && nuevosIds.has(c.entregaId) ? nuevosIds.get(c.entregaId) : null;
    });
    hoja.cerrar();
    await sumarDestinos({ ctx, fecha, vuelta, nuevas: copias });
  });
}

/* "Ordenar y salir": con destinos sin ordenar (o sin fletero), un botón grande */
function pintarOrdenar() {
  const pend = ((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p));
  const sinFletero = pend.filter((p) => !p.fleteroUid).length;
  const ver = puedoGestionar() && pend.length > 0 && (!(vuelta && vuelta.ordenada) || sinFletero > 0);
  mostrar('aviso-ordenar', ver);
  if (!ver) return;
  const varios = salenDelDia().length > 1;
  $('ordenar-titulo').textContent = sinFletero ? `${sinFletero} ${sinFletero === 1 ? 'destino' : 'destinos'} sin fletero` : 'La vuelta todavía no está ordenada';
  $('ordenar-texto').textContent = varios
    ? `Sigue a repartir entre los ${salenDelDia().length} que salen y ordenar la vuelta de cada uno.`
    : 'Se ordena el recorrido y se calculan las horas de llegada.';
}

$('btn-ordenar-salir').addEventListener('click', async () => {
  if (!ctx.equipo.base) {
    aviso('Primero elegí desde dónde salen, en Equipo → Punto de salida');
    return;
  }
  const salen = salenDelDia();
  if (salen.length > 1) {
    location.href = `/pages/repartir.html?fecha=${fecha}`;
    return;
  }
  const uid = salen.length ? salen[0].uid : ctx.user.uid;
  const boton = $('btn-ordenar-salir');
  const original = boton.innerHTML;
  botonCargando(boton, true);
  try {
    const lista = ((vuelta && vuelta.paradas) || []).map((p) => (paradaHecha(p) ? p : { ...p, fleteroUid: uid }));
    const { sinAsignar, llegaTarde, aproximado } = await ordenarYGuardar({
      equipo: ctx.equipo,
      fecha,
      paradas: lista,
      vehiculos: [uid],
      modo: 'grupos',
      salida: horaDeSalida(vuelta, ctx.equipo, fecha),
      orden: (ctx.equipo.ajustes || {}).orden || 'optimo',
      vuelta
    });
    if (sinAsignar) aviso(`${sinAsignar} destinos no entran en el horario o en la capacidad del vehículo. Revisá horarios y bultos.`);
    else if (llegaTarde) aviso(`Con este orden, ${llegaTarde} destinos llegan después de su horario de cierre.`);
    else if (aproximado === 'estimado') aviso('Los servicios de mapas no respondieron: el orden y los horarios son aproximados.');
    else aviso('¡Listo! Vuelta ordenada');
  } catch (e) {
    aviso(mensajeError(e));
  } finally {
    botonCargando(boton, false, original);
  }
});

function uidParaProxima(grupos) {
  if (filtro !== 'todos') return filtro;
  // Quien organiza no queda "primero": solo se muestra la suya si es el único que sale
  if (!ctx.organizador && grupos.some((g) => g.uid === ctx.user.uid)) return ctx.user.uid;
  return grupos.length === 1 ? grupos[0].uid : null;
}

/* Viendo a todos con varios fleteros: la próxima parada de cada uno (nadie "termina" por sumar a otro) */
function htmlProximasDeTodos(grupos) {
  return `
    <span class="acento">Próxima de cada uno</span>
    <div class="lista proximas-todos">${grupos
      .map((g) => {
        const p = g.paradas.find((x) => x.actual);
        const quedan = g.paradas.filter((x) => !x.hecha).length;
        return `
        <button type="button" class="fila" data-ver-fletero="${esc(g.uid)}">
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto"><i class="punto" style="background:${esc(g.color)}"></i> ${esc(g.nombre)} · ${quedan} ${quedan === 1 ? 'queda' : 'quedan'}</span>
            <span class="fila-detalle">${p ? `${p.llegada != null ? `${horaDeSegundos(p.llegada)} · ` : ''}${esc(p.nombre)}` : 'Hizo todos sus destinos'}</span>
          </span>
          ${p ? etiquetaCierre(p) : `<span class="etiqueta etiqueta-verde">listo</span>`}
        </button>`;
      })
      .join('')}</div>`;
}

function pintarProxima(grupos) {
  const caja = $('proxima');
  const uid = uidParaProxima(grupos);
  const grupo = grupos.find((g) => g.uid === uid);
  if (!grupo) {
    const varios = grupos.length > 1 && grupos.some((g) => g.paradas.some((x) => !x.hecha));
    caja.classList.toggle('oculto', !varios);
    if (varios) caja.innerHTML = htmlProximasDeTodos(grupos);
    return;
  }
  caja.classList.remove('oculto');
  const p = grupo.paradas.find((x) => x.actual);
  if (!p) {
    caja.innerHTML = `
      <span class="acento">Vuelta terminada</span>
      <strong id="proxima-nombre">Listo, ${esc(grupo.nombre)}: no quedan paradas pendientes.</strong>`;
    return;
  }
  const pendientes = grupo.paradas.filter((x) => !x.hecha);
  const faltan = p.llegada != null ? Math.max(0, Math.round((p.llegada - segundosAhora()) / 60)) : null;
  const esMia = grupo.uid === ctx.user.uid;
  caja.innerHTML = `
    <a class="fila-titulo enlace-plano" href="/pages/parada.html?id=${encodeURIComponent(p.id)}">
      <div class="titulo-bloque">
        <span class="acento">Próxima parada · ${p.numero} de ${grupo.paradas.length}${grupos.length > 1 && filtro === 'todos' ? ` · ${esc(grupo.nombre)}` : ''}</span>
        <strong id="proxima-nombre" class="subtitulo">${esc(p.nombre)}</strong>
        <span class="tenue">${p.tipo === 'retiro' ? 'Retiro' : 'Entrega'} · ${esc(p.direccion)}</span>
        ${etiquetaCierre(p)}
      </div>
      <div class="titulo-bloque">
        <strong class="subtitulo">${horaDeSegundos(p.llegada)}</strong>
        <span class="tenue">${faltan != null ? (faltan ? `en ${faltan} min` : 'ahora') : ''}</span>
      </div>
    </a>
    <div class="botonera-destino">
      ${htmlBotonMaps(p, 'btn btn-oscuro')}
      ${htmlBotonDestinoWhatsApp(p, esMia ? '' : (fleteroDe(grupo.uid) || {}).telefono || '', 'btn btn-oscuro')}
    </div>
    ${
      puedoMarcar(p)
        ? `${htmlBotonesHecho(p, '').replace(/data-accion=/g, `data-parada="${esc(p.id)}" data-accion=`)}${htmlNoSePudo(p, `data-parada="${esc(p.id)}"`)}`
        : ''
    }
    ${esMia ? `<a class="btn btn-oscuro" href="/pages/manejo.html">${ICONOS.auto}Modo manejo</a>` : ''}
`;
}

/* Quien organiza ve en rojo los destinos que el fletero asignado no puede llevar
   (vehículo o mercadería), para pasárselos a otro */
function problemaDe(p) {
  if (!ctx.organizador || p.hecha || paradaHecha(p)) return '';
  const f = fleteroDe(p.fleteroUid);
  if (!f || puedeLlevar(p, f, vuelta)) return '';
  return `${f.nombre}: ${motivoNoLleva(p, f, vuelta)}. Tocalo y elegí Reasignar.`;
}

/* Hora de cierre bien visible: normal, naranja (llega con menos de 30 min) o roja (llega tarde) */
function etiquetaCierre(p) {
  if (!p.hasta) return p.desde ? `<span class="etiqueta etiqueta-cierre">Desde ${esc(p.desde)}</span>` : '';
  let clase = '';
  let texto = `Cierra ${p.hasta}`;
  if (p.llegada != null && !p.hecha && !paradaHecha(p)) {
    const margen = segundosDeHora(p.hasta) - p.llegada;
    if (margen < 0) {
      clase = 'cierre-tarde';
      texto = `Cierra ${p.hasta} · llega tarde`;
    } else if (margen < 30 * 60) clase = 'cierre-justo';
  }
  return `<span class="etiqueta etiqueta-cierre ${clase}">${ICONO_RELOJ}${esc(texto)}</span>`;
}

function filaParada(p) {
  const horario = p.hasta ? (p.desde ? `desde ${p.desde}` : '') : textoHorario(p);
  const resumen = [p.llegada != null ? horaDeSegundos(p.llegada) : '', p.direccion, horario].filter(Boolean).join(' · ');
  const etiquetas = [
    etiquetaTipo(p),
    p.hasta ? etiquetaCierre(p) : '',
    p.primero ? '<span class="etiqueta etiqueta-acento">va primero</span>' : '',
    p.guia ? `<span class="etiqueta etiqueta-guia">Guía ${esc(p.guia)}</span>` : '',
    p.urgente ? '<span class="etiqueta etiqueta-acento">urgente</span>' : ''
  ].join('');
  const frente = `
    <div class="fila fila-destino ${p.actual ? 'actual' : ''} ${problemaDe(p) ? 'fila-conflicto' : ''} ${deslizable(p) ? 'fila-frente' : ''}" data-fila="${esc(p.id)}">
      <button type="button" class="fila enlace-plano sin-padding" data-abrir="${esc(p.id)}" aria-label="Opciones de ${esc(p.nombre)}">
        <span class="numero ${p.tipo === 'retiro' ? 'retiro' : 'entrega'}">${p.numero}</span>
        <span class="fila-cuerpo">
          <span class="fila-titulo-texto">${esc(p.nombre)}</span>
          <span class="fila-detalle">${esc(resumen)}</span>
          <span class="fila-etiquetas">${etiquetas}</span>
          ${problemaDe(p) ? `<span class="texto-conflicto">⚠ ${esc(problemaDe(p))}</span>` : ''}
        </span>
      </button>
      ${
        puedoMarcar(p)
          ? `<button type="button" class="btn-tilde" data-hecho="${esc(p.id)}" aria-label="Marcar ${esc(p.nombre)} como ${p.tipo === 'retiro' ? 'retirado' : 'entregado'}">${ICONOS.check}</button>`
          : ''
      }
    </div>`;
  if (!deslizable(p)) return frente;
  // Deslizando a la izquierda aparece Borrar
  return `
    <div class="fila-deslizable" data-desliza="${esc(p.id)}">
      <div class="fila-acciones">
        <button type="button" class="accion-fila accion-borrar" data-borrar="${esc(p.id)}">${ICONOS.basura}<span>Borrar</span></button>
      </div>
      ${frente}
    </div>`;
}

/* Gestionar (borrar, reasignar, otro día): quien organiza o el independiente, no el fletero de equipo */
const puedoGestionar = () => !ctx.fleteroDeEquipo && (ctx.organizador || ctx.equipo.modo === 'solo');
function deslizable(p) {
  return !p.hecha && puedoGestionar();
}

/* ---------- Cambios que se ven al instante ----------
   Al tocar el tilde o borrar, la fila sale de la lista en el momento, sin esperar
   a que confirme el servidor. Si llega una versión vieja de la vuelta mientras
   tanto, el cambio se sigue mostrando hasta que el servidor lo confirme. */
const cambiosLocales = new Map();

function conCambiosLocales(v) {
  if (!v || !cambiosLocales.size) return v;
  const ahora = Date.now();
  let paradas = v.paradas || [];
  cambiosLocales.forEach((c, id) => {
    const servidor = paradas.find((x) => x.id === id);
    const confirmado = c.borrar ? !servidor : servidor && servidor.estado === c.datos.estado;
    if (confirmado || ahora > c.vence) {
      cambiosLocales.delete(id);
      return;
    }
    paradas = c.borrar ? paradas.filter((x) => x.id !== id) : paradas.map((x) => (x.id === id ? { ...x, ...c.datos } : x));
  });
  return { ...v, paradas };
}

function aplicarLocal(id, cambio) {
  cambiosLocales.set(id, { ...cambio, vence: Date.now() + 20000 });
  vuelta = conCambiosLocales(vuelta);
}

/* La fila se pinta de verde (o rojo) y se va; después se repinta todo */
function animarSalida(id, clase, despues) {
  const fila = document.querySelector(`#listas [data-fila="${CSS.escape(id)}"]`);
  const caja = fila && (fila.closest('.fila-deslizable') || fila);
  if (!caja) {
    despues();
    return;
  }
  caja.classList.add(clase);
  setTimeout(() => {
    caja.classList.add('saliendo');
    setTimeout(despues, 220);
  }, 260);
}

/* Marcar hecha con un toque (con "Deshacer" por si fue sin querer) */
async function marcarRapido(id, realizado) {
  const p = ((vuelta && vuelta.paradas) || []).find((x) => x.id === id);
  if (!p || paradaHecha(p)) return;
  const que = realizado || (p.tipo === 'retiro' ? 'retirado' : 'entregado');
  if (navigator.vibrate) navigator.vibrate(40);
  const hora = horaDeSegundos(segundosAhora());
  animarSalida(id, 'marcada', () => {
    aplicarLocal(id, { datos: { estado: 'entregado', realizado: que, horaEstado: hora, marcadoPor: ctx.user.uid } });
    pintar();
  });
  aviso(`${p.nombre}: ${que}`, {
    accion: 'Deshacer',
    alTocar: () => {
      aplicarLocal(id, { datos: { estado: 'pendiente', realizado: '', horaEstado: '' } });
      pintar();
      marcarEstado(ctx, fecha, id, 'pendiente', { motivo: '', realizado: '', horaEstado: '' }).catch(() => {});
    }
  });
  try {
    await marcarHecho(ctx, fecha, id, que);
  } catch (err) {
    console.error('No se pudo marcar', err);
    cambiosLocales.delete(id);
    aviso(err && err.code === 'permission-denied' ? 'No tenés permiso para marcar esta parada.' : 'No se pudo guardar. Revisá la conexión y probá de nuevo.');
    pintar();
  }
}

async function borrarRapido(id, preguntar = true) {
  const p = ((vuelta && vuelta.paradas) || []).find((x) => x.id === id);
  if (!p) return;
  if (preguntar && !(await preguntarBorrar(p))) {
    cerrarAbierta();
    return;
  }
  animarSalida(id, 'borrada', () => {
    aplicarLocal(id, { borrar: true });
    pintar();
  });
  const ok = await borrarDestino({ ctx, fecha, parada: p, sinPreguntar: true, sinAviso: true });
  if (!ok) {
    cambiosLocales.delete(id);
    pintar();
    return;
  }
  // "Deshacer": vuelve a la vuelta tal cual estaba (en su lugar)
  aviso(`${p.nombre} se borró de la vuelta`, {
    accion: 'Deshacer',
    alTocar: async () => {
      cambiosLocales.delete(id);
      try {
        await cambiarParada(ctx.equipo.id, fecha, null, (lista) => (lista.some((x) => x.id === p.id) ? lista : [...lista, p]));
        aviso(`${p.nombre} volvió a la vuelta`);
      } catch (e) {
        aviso('No se pudo deshacer. Revisá la conexión.');
      }
    }
  });
}

function abrirDestino(id) {
  const p = ((vuelta && vuelta.paradas) || []).find((x) => x.id === id);
  if (!p) return;
  abrirAccionesDestino({
    ctx,
    fecha,
    vuelta,
    parada: p,
    puedeMarcar: puedoMarcar(p) && !paradaHecha(p),
    puedeGestionar: puedoGestionar() && !paradaHecha(p),
    alHecho: (pid, que) => marcarRapido(pid, que),
    alBorrar: (pid) => borrarRapido(pid, true)
  });
}

/* ---------- Deslizar una fila a la izquierda (Borrar) ---------- */
function cerrarAbierta() {
  if (!abierta) return;
  const frente = abierta.querySelector('.fila-frente');
  if (frente) frente.style.transform = '';
  abierta.classList.remove('abierta');
  abierta = null;
}

(function conectarDeslizar() {
  const cont = $('listas');
  let fila = null;
  let x0 = 0;
  let y0 = 0;
  let dx = 0;
  let base = 0;
  let movio = false;
  let horizontal = null;
  const ancho = () => (fila ? fila.querySelector('.fila-acciones').offsetWidth : 0);

  cont.addEventListener('pointerdown', (e) => {
    const f = e.target.closest('.fila-deslizable');
    movio = false;
    if (!f || e.target.closest('.fila-acciones')) return;
    if (abierta && abierta !== f) cerrarAbierta();
    fila = f;
    x0 = e.clientX;
    y0 = e.clientY;
    dx = 0;
    base = f.classList.contains('abierta') ? -ancho() : 0;
    horizontal = null;
  });
  cont.addEventListener('pointermove', (e) => {
    if (!fila) return;
    const mx = e.clientX - x0;
    const my = e.clientY - y0;
    if (horizontal === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) horizontal = Math.abs(mx) > Math.abs(my);
    if (!horizontal) return;
    movio = true;
    fila.classList.add('deslizando');
    dx = Math.max(-ancho() - 30, Math.min(0, base + mx));
    const frente = fila.querySelector('.fila-frente');
    frente.style.transition = 'none';
    frente.style.transform = `translateX(${dx}px)`;
  });
  const soltar = () => {
    if (!fila) return;
    const frente = fila.querySelector('.fila-frente');
    frente.style.transition = '';
    fila.classList.remove('deslizando');
    if (movio) {
      if (dx < -ancho() / 2) {
        frente.style.transform = `translateX(${-ancho()}px)`;
        fila.classList.add('abierta');
        abierta = fila;
      } else {
        frente.style.transform = '';
        fila.classList.remove('abierta');
        if (abierta === fila) abierta = null;
      }
    }
    fila = null;
  };
  cont.addEventListener('pointerup', soltar);
  cont.addEventListener('pointercancel', soltar);
  // Si se deslizó, el toque no abre nada; con la fila abierta, tocarla la cierra
  cont.addEventListener(
    'click',
    (e) => {
      if (movio) {
        e.preventDefault();
        e.stopPropagation();
        movio = false;
        return;
      }
      const f = e.target.closest('.fila-deslizable');
      if (f && f.classList.contains('abierta') && !e.target.closest('.fila-acciones')) {
        e.preventDefault();
        e.stopPropagation();
        cerrarAbierta();
      }
    },
    true
  );
  document.addEventListener('pointerdown', (e) => {
    if (abierta && !abierta.contains(e.target)) cerrarAbierta();
  });
})();

$('listas').addEventListener('click', (e) => {
  const tilde = e.target.closest('[data-hecho]');
  if (tilde) {
    tilde.disabled = true;
    marcarRapido(tilde.dataset.hecho);
    return;
  }
  const borrar = e.target.closest('[data-borrar]');
  if (borrar) {
    borrarRapido(borrar.dataset.borrar, true);
    return;
  }
  const abrir = e.target.closest('[data-abrir]');
  if (abrir) abrirDestino(abrir.dataset.abrir);
});

function uidDeLaLista(grupos) {
  if (grupos.length !== 1) return null;
  const uid = grupos[0].uid;
  return ctx.organizador || uid === ctx.user.uid ? uid : null;
}

$('btn-agregar-destino').addEventListener('click', () => {
  // En el perfil de un fletero, lo que se agrega va directo a él
  abrirAgregarDestino({ ctx, fecha, vuelta, fleteroUid: filtro !== 'todos' ? filtro : null });
});

/* "Salen hoy": pestañas por fletero (Todos · Daniel · Martín · + Sumar).
   Tocando un fletero se entra a su perfil: su vuelta, su próxima, su mapa y sus números;
   lo que se agrega ahí va directo a él. Sus opciones, en el botón ⋯ */
function pintarSalenHoy(todos) {
  const salen = salenDelDia();
  const quedan = new Map(todos.map((g) => [g.uid, g.paradas.filter((p) => !p.hecha).length]));
  $('salen-titulo').textContent = fecha === HOY ? 'Salen hoy' : 'Salen ese día';
  const pestaña = (uid, contenido, etiqueta) =>
    `<button type="button" class="chip chip-fletero-hoy ${filtro === uid ? 'activo' : ''}" role="tab" aria-selected="${filtro === uid}" data-perfil="${esc(uid)}" aria-label="${esc(etiqueta)}">${contenido}</button>`;
  $('chips-salen-hoy').innerHTML =
    (salen.length > 1 ? pestaña('todos', 'Todos', 'Ver la vuelta de todos') : '') +
    salen
      .map((f) =>
        pestaña(
          f.uid,
          `<i class="punto" style="background:${esc(f.color)}"></i>${esc(f.nombre)}<span class="chip-cuenta">${quedan.get(f.uid) || 0}</span>`,
          `Ver la vuelta de ${f.nombre}`
        )
      )
      .join('') +
    '<button type="button" class="chip punteado chip-sumar" id="btn-sumar-fletero"><span aria-hidden="true">+</span> Sumar fletero</button>';
  mostrar('btn-pasar-varios', salen.length > 1);
  pintarPerfil();
}

/* Barra del perfil elegido: quién es, de dónde y a qué hora sale, y ⋯ con sus opciones */
function pintarPerfil() {
  const caja = $('perfil-fletero');
  const f = filtro !== 'todos' ? fleteroDe(filtro) : null;
  caja.classList.toggle('oculto', !f || !ctx.organizador);
  if (!f) return;
  const m = (ctx.equipo.miembros && ctx.equipo.miembros[f.uid]) || {};
  const hora = vuelta && vuelta.salidaDe && vuelta.salidaDe[f.uid];
  const desde = (m.base && m.base.direccion) || (ctx.equipo.base ? ctx.equipo.base.direccion : '');
  caja.style.setProperty('--color-fletero', f.color);
  caja.innerHTML = `
    <span class="perfil-punto" aria-hidden="true"></span>
    <span class="titulo-bloque">
      <strong>${esc(f.nombre)}</strong>
      <span class="texto-tenue">${esc([hora ? `Sale ${hora}` : '', desde ? `desde ${desde}` : ''].filter(Boolean).join(' '))}</span>
    </span>
    <button type="button" class="btn-icono" id="btn-perfil-opciones" aria-label="Opciones de ${esc(f.nombre)}">${ICONO_MAS_OPCIONES}</button>`;
}

$('acciones-fleteros').addEventListener('click', (e) => {
  if (e.target.closest('#btn-sumar-fletero')) {
    sumarFleteroHoy();
    return;
  }
  if (e.target.closest('#btn-perfil-opciones')) {
    abrirOpcionesFletero({ ctx, fecha, vuelta, uid: filtro });
    return;
  }
  const b = e.target.closest('[data-perfil]');
  if (!b) return;
  // Tocar el perfil que ya está abierto vuelve a "Todos"
  filtro = b.dataset.perfil === filtro && salenDelDia().length > 1 ? 'todos' : b.dataset.perfil;
  pintar();
});

function sumarFleteroHoy() {
  abrirSumarFletero({
    ctx,
    fecha,
    vuelta,
    alSumar: async (uid) => {
      // Un fletero nuevo tarda un instante en aparecer en el equipo
      for (let i = 0; i < 20 && !(ctx.equipo.miembros || {})[uid]; i++) await new Promise((r) => setTimeout(r, 150));
      const f = fleterosDelEquipo(ctx.equipo).find((x) => x.uid === uid);
      filtro = uid;
      pintar();
      abrirPasarVarios({ ctx, fecha, vuelta, hacia: uid, nombreNuevo: f ? f.nombre : 'el nuevo fletero' });
    }
  });
}

$('btn-pasar-varios').addEventListener('click', () => {
  // Si se está mirando la vuelta de un fletero, se le pasan destinos a él
  abrirPasarVarios({ ctx, fecha, vuelta, hacia: filtro && filtro !== 'todos' ? filtro : null });
});

$('btn-reordenar').addEventListener('click', () => {
  const fleteros = fleterosDelEquipo(ctx.equipo);
  const todos = gruposDeVuelta(vuelta, fleteros);
  const grupos = filtro === 'todos' ? todos : todos.filter((g) => g.uid === filtro);
  const uid = uidDeLaLista(grupos);
  if (!uid) return;
  const hoja = elegirOrden({
    titulo: 'Reordenar la vuelta',
    actual: (vuelta && vuelta.orden) || 'optimo',
    ordenes: ORDENES,
    extra: `<button type="button" class="opcion-lista" id="btn-a-mano">${ICONOS.arrastrar}<span><strong>A mano, arrastrando</strong><span>Vos elegís el orden y se recalculan los horarios</span></span></button>
      <label class="interruptor tarjeta" for="desde-aca"><span><strong>Arrancar desde donde estoy</strong><br><span class="texto-tenue">Usa la ubicación actual del celular</span></span><input type="checkbox" id="desde-aca" checked></label>`,
    alElegir: async (orden, el) => {
      const desdeAca = el.querySelector('#desde-aca').checked;
      aviso('Reordenando…');
      try {
        let desde = null;
        if (desdeAca) desde = await miUbicacion().catch(() => null);
        const r = await reordenarFletero({ equipo: ctx.equipo, fecha, vuelta, uid, orden, desde });
        if (r.llegaTarde) aviso(`Listo. Con este orden, ${r.llegaTarde} paradas llegan después de su horario de cierre.`);
        else aviso(`Listo: ${nombreOrden(orden)}${desdeAca && !desde ? ' (sin tu ubicación, desde el punto de salida)' : ''}`);
      } catch (e) {
        aviso(mensajeError(e));
      }
    }
  });
  hoja.el.querySelector('#btn-a-mano').addEventListener('click', () => {
    hoja.cerrar();
    empezarArrastre(uid);
  });
  return hoja;
});

/* ---------- Ordenar a mano, arrastrando ---------- */

let arrastre = null; // { uid } mientras se está ordenando a mano

function empezarArrastre(uid) {
  arrastre = { uid };
  pintar();
  $('bloque-lista').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function htmlArrastre(grupo) {
  const pendientes = grupo.paradas.filter((p) => !p.hecha);
  return `
    <div class="tarjeta arrastre-ayuda">
      <span class="texto-tenue">Mantené apretado <strong>${ICONOS.arrastrar}</strong> y arrastrá cada parada al lugar que quieras.</span>
      <div class="grilla-2 siempre">
        <button type="button" class="btn" id="arrastre-cancelar">Cancelar</button>
        <button type="button" class="btn btn-primario" id="arrastre-guardar">Guardar orden</button>
      </div>
    </div>
    <div class="lista" id="lista-arrastre">
      ${pendientes
        .map(
          (p, i) => `
        <div class="fila fila-arrastre" data-id="${esc(p.id)}">
          <span class="numero ${p.tipo === 'retiro' ? 'retiro' : 'entrega'}">${i + 1}</span>
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto">${esc(p.nombre)}</span>
            <span class="fila-detalle">${esc(p.direccion)}</span>
          </span>
          <button type="button" class="asa" aria-label="Mover ${esc(p.nombre)}">${ICONOS.arrastrar}</button>
        </div>`
        )
        .join('')}
    </div>`;
}

function renumerar(lista) {
  lista.querySelectorAll('.fila-arrastre .numero').forEach((n, i) => {
    n.textContent = i + 1;
  });
}

/* Arrastre con el dedo (o el mouse): la fila se mueve al pasar por encima de otra */
function activarArrastre(lista) {
  const contenedor = document.querySelector('.app');
  let fila = null;
  lista.addEventListener('pointerdown', (e) => {
    const asa = e.target.closest('.asa');
    if (!asa) return;
    e.preventDefault();
    fila = asa.closest('.fila-arrastre');
    fila.classList.add('arrastrando');
    asa.setPointerCapture(e.pointerId);
  });
  lista.addEventListener('pointermove', (e) => {
    if (!fila) return;
    // Desplaza la pantalla si el dedo llega a los bordes
    if (e.clientY < 110) contenedor.scrollTop -= 10;
    else if (e.clientY > window.innerHeight - 140) contenedor.scrollTop += 10;
    const debajo = document.elementFromPoint(e.clientX, e.clientY);
    const otra = debajo && debajo.closest('.fila-arrastre');
    if (!otra || otra === fila || otra.parentNode !== lista) return;
    const caja = otra.getBoundingClientRect();
    const despues = e.clientY > caja.top + caja.height / 2;
    lista.insertBefore(fila, despues ? otra.nextSibling : otra);
    renumerar(lista);
  });
  const soltar = () => {
    if (!fila) return;
    fila.classList.remove('arrastrando');
    fila = null;
  };
  lista.addEventListener('pointerup', soltar);
  lista.addEventListener('pointercancel', soltar);
}

function conectarArrastre() {
  const lista = $('lista-arrastre');
  if (!lista) return;
  activarArrastre(lista);
  $('arrastre-cancelar').addEventListener('click', () => {
    arrastre = null;
    pintar();
  });
  $('arrastre-guardar').addEventListener('click', async (e) => {
    const boton = e.currentTarget;
    const ids = [...lista.querySelectorAll('.fila-arrastre')].map((f) => f.dataset.id);
    boton.disabled = true;
    aviso('Calculando horarios en ese orden…');
    try {
      const r = await reordenarFletero({ equipo: ctx.equipo, fecha, vuelta, uid: arrastre.uid, orden: 'manual', ordenManual: ids, desde: null });
      arrastre = null;
      aviso(r.llegaTarde ? `Guardado. Con este orden, ${r.llegaTarde} paradas llegan después de su horario.` : 'Orden guardado');
      pintar();
    } catch (err) {
      boton.disabled = false;
      aviso(mensajeError(err));
    }
  });
}



function pintarListas(grupos) {
  abierta = null;
  if (arrastre) {
    const grupo = grupos.find((g) => g.uid === arrastre.uid);
    // Mientras se arrastra, un cambio de la vuelta no desarma lo que se está ordenando
    if (grupo && $('lista-arrastre')) return;
    if (grupo) {
      $('btn-reordenar').classList.add('oculto');
      $('btn-agregar-destino').classList.add('oculto');
      $('acciones-fleteros').classList.add('oculto');
      $('lista-titulo').textContent = 'Ordenar a mano';
      $('listas').innerHTML = htmlArrastre(grupo);
      conectarArrastre();
      return;
    }
    arrastre = null;
  }
  // Reordenar: lo hace quien organiza o el fletero independiente, no el fletero de equipo
  $('btn-reordenar').classList.toggle('oculto', !uidDeLaLista(grupos) || ctx.fleteroDeEquipo);
  $('lista-titulo').textContent = grupos.length === 1 ? `Paradas de ${grupos[0].uid === ctx.user.uid ? 'tu vuelta' : grupos[0].nombre}` : 'Paradas por fletero';
  const externos = new Set(fleterosDelEquipo(ctx.equipo).filter((f) => f.externo).map((f) => f.uid));
  $('listas').innerHTML = grupos
    .map(
      (g) => `
      ${grupos.length > 1 ? `<span class="letra-grupo"><i class="punto" style="background:${esc(g.color)}"></i> ${esc(g.nombre)}</span>` : ''}
      ${botonesVuelta(g)}
      ${listaDelGrupo(g)}`
    )
    .join('');
}

/* Solo las pendientes: al marcarlas hechas pasan a "Hechas hoy", más abajo */
/* Debajo de Reordenar / Editar vuelta: "Toda la vuelta" y el recorrido por WhatsApp de cada fletero */
function botonesVuelta(g) {
  const pendientes = g.paradas.filter((p) => !p.hecha);
  if (!pendientes.length) return '';
  const propia = g.uid === ctx.user.uid;
  return `
    <div class="botonera-vuelta">
      <a class="btn btn-primario" href="${linkGoogleMapsVuelta(pendientes)}" target="_blank" rel="noopener">${ICONOS.navegar}Toda la vuelta${
        pendientes.length > PARADAS_POR_TRAMO ? ` (${PARADAS_POR_TRAMO} de ${pendientes.length})` : ''
      }</a>
      ${ctx.organizador && !propia ? htmlBotonRecorrido(fleteroDe(g.uid), pendientes, false, 'btn btn-contorno') : ''}
    </div>
    ${
      pendientes.length > PARADAS_POR_TRAMO
        ? `<span class="tenue texto-chico">Google Maps navega hasta ${PARADAS_POR_TRAMO} paradas por vez. Al terminar ese tramo, volvé a tocar “Toda la vuelta”.</span>`
        : ''
    }`;
}

function listaDelGrupo(g) {
  const pendientes = g.paradas.filter((p) => !p.hecha);
  return pendientes.length
    ? `<div class="lista">${pendientes.map(filaParada).join('')}</div>`
    : '<p class="texto-tenue">No quedan paradas pendientes.</p>';
}

/* Hechas hoy: lo que ya salió de la ruta, lo último arriba, en verde */
function pintarHechas(grupos) {
  const varios = grupos.length > 1;
  const hechas = grupos
    .flatMap((g) => g.paradas.filter((p) => p.hecha).map((p) => ({ ...p, quien: g.nombre })))
    .sort((a, b) => String(b.horaEstado || '').localeCompare(String(a.horaEstado || '')));
  mostrar('bloque-hechas', hechas.length > 0);
  $('hechas-titulo').textContent = `Hechas hoy · ${hechas.length}`;
  $('lista-hechas').innerHTML = hechas
    .map((p) => {
      const bien = p.estado === 'entregado';
      return `
      <a class="fila fila-hecha ${bien ? '' : 'fila-no-hecha'} enlace-plano" href="/pages/parada.html?id=${encodeURIComponent(p.id)}">
        <span class="numero">${bien ? ICONOS.check : '!'}</span>
        <span class="fila-cuerpo">
          <span class="fila-titulo-texto">${esc(p.nombre)}</span>
          <span class="fila-detalle">${esc([textoResultado(p), varios ? p.quien : '', p.direccion].filter(Boolean).join(' · '))}</span>
        </span>
      </a>`;
    })
    .join('');
}

$('proxima').addEventListener('click', (e) => {
  const ver = e.target.closest('[data-ver-fletero]');
  if (ver) {
    filtro = ver.dataset.verFletero;
    pintar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const no = e.target.closest('[data-accion="no"]');
  if (no && no.dataset.parada) {
    const p = ((vuelta && vuelta.paradas) || []).find((x) => x.id === no.dataset.parada);
    if (p) elegirNoEntregado(ctx, fecha, vuelta, p);
    return;
  }
  const b = e.target.closest('[data-accion="entregado"], [data-accion="retirado"]');
  if (!b || !b.dataset.parada) return;
  b.disabled = true;
  marcarRapido(b.dataset.parada, b.dataset.accion);
});

function fleteroDe(uid) {
  return fleterosDelEquipo(ctx.equipo).find((x) => x.uid === uid) || null;
}

/* =========================================================
   Extras del Inicio: guía, instalar, zona y vencimientos
   ========================================================= */

/* Guía la primera vez (o si se pidió desde el onboarding) */
if (new URLSearchParams(location.search).get('guia') === '1' || !guiaVista(ctx)) {
  history.replaceState(null, '', '/');
  setTimeout(() => abrirGuia(ctx), 400);
}

function pintarInstalar() {
  let oculto = false;
  try {
    oculto = localStorage.getItem('vueltrack_aviso_instalar') === 'no';
  } catch (e) {
    oculto = false;
  }
  $('aviso-instalar').classList.toggle('oculto', oculto || !sePuedeInstalar());
}
pintarInstalar();
document.addEventListener('vueltrack:instalada', pintarInstalar);
$('btn-instalar').addEventListener('click', instalarApp);
$('btn-instalar-cerrar').addEventListener('click', () => {
  try {
    localStorage.setItem('vueltrack_aviso_instalar', 'no');
  } catch (e) {
    /* sin almacenamiento */
  }
  pintarInstalar();
});

$('aviso-zona').addEventListener('click', () => elegirZona(ctx.equipo));

/* Foto de la pantalla para abrir al instante la próxima vez (se reemplaza al cargar) */
let relojFoto = null;
/* ---------- Mapa desplegable (cerrado de entrada) ----------
   Leaflet se carga recién la primera vez que se abre, así Inicio sigue rápido. */
function cargarLeaflet() {
  if (typeof L !== 'undefined') return Promise.resolve();
  if (leaflet) return leaflet;
  // El estilo del mapa ya viene en la página; acá solo falta el código
  leaflet = new Promise((resolver, rechazar) => {
    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = resolver;
    js.onerror = () => {
      leaflet = null;
      rechazar(new Error('leaflet'));
    };
    document.head.appendChild(js);
  });
  return leaflet;
}

/* En el mapa solo quedan los pendientes, numerados de nuevo (1, 2, 3…) en el orden
   en que se van a hacer, y el recorrido arranca desde el último hecho */
function gruposParaMapa(grupos) {
  return grupos.map((g) => {
    const hechas = g.paradas.filter((p) => p.hecha);
    const pendientes = g.paradas.filter((p) => !p.hecha).map((p, i) => ({ ...p, numero: i + 1 }));
    let linea = decodificarPolilinea(g.geometria);
    if (!pendientes.length) linea = [];
    else if (hechas.length && linea.length) {
      const ultima = hechas[hechas.length - 1];
      if (Number.isFinite(ultima.lat)) {
        let mejor = 0;
        let menor = Infinity;
        linea.forEach(([lat, lng], i) => {
          const d = (lat - ultima.lat) ** 2 + (lng - ultima.lng) ** 2;
          if (d < menor) {
            menor = d;
            mejor = i;
          }
        });
        linea = linea.slice(mejor);
      }
    }
    return { ...g, paradas: pendientes, linea };
  });
}

async function pintarMapaInicio(ajustar = true) {
  try {
    await cargarLeaflet();
  } catch (e) {
    aviso('No se pudo cargar el mapa. Revisá la conexión.');
    return;
  }
  const primera = !mapaInicio;
  // Se crea recién con el desplegable abierto y ya dibujado (si no, el mapa toma un tamaño equivocado)
  if (!mapaInicio) {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    mapaInicio = crearMapa($('mapa-inicio'), { centro: ctx.equipo.base || undefined });
  }
  mapaInicio.invalidateSize();
  pintarVuelta(mapaInicio, {
    base: ctx.equipo.base,
    grupos: gruposParaMapa(gruposMapa),
    ajustar: ajustar || primera,
    alTocarParada: (p) => abrirDestino(p.id)
  });
  $('leyenda-inicio').innerHTML =
    gruposMapa.length > 1
      ? gruposMapa.map((g) => `<span><i class="punto" style="background:${esc(g.color)}"></i>${esc(g.nombre)} · ${g.paradas.filter((p) => !p.hecha).length}</span>`).join('')
      : '';
  pintarEnVivo();
  setTimeout(() => mapaInicio && mapaInicio.invalidateSize(), 60);
}

/* ---------- Dónde está cada fletero (los que usan la app y comparten) ---------- */
let ubicaciones = [];
function pintarEnVivo() {
  if (!mapaInicio || typeof L === 'undefined') return;
  const enPerfil = filtro !== 'todos' ? filtro : null;
  const visibles =
    fecha === HOY
      ? ubicaciones
          .filter((u) => !enPerfil || u.uid === enPerfil)
          .map((u) => {
            const f = fleteroDe(u.uid);
            return { ...u, color: f ? f.color : '#475569', nombre: f ? f.nombre : u.nombre, detalle: haceCuanto(u.ts) };
          })
      : [];
  pintarFleteros(mapaInicio, visibles);
  const vivo = visibles.map((u) => `<span><i class="punto punto-vivo" style="background:${esc(u.color)}"></i>${esc(u.nombre)} · ${esc(u.detalle)}</span>`).join('');
  const caja = $('leyenda-inicio');
  caja.querySelectorAll('.en-vivo').forEach((x) => x.remove());
  if (vivo) caja.insertAdjacentHTML('beforeend', `<span class="en-vivo">${vivo}</span>`);
}
if (ctx.organizador && ctx.equipo.modo === 'equipo') {
  escucharUbicaciones(ctx.equipo.id, (lista) => {
    ubicaciones = ubicacionesRecientes(lista).filter((u) => u.uid !== ctx.user.uid);
    pintarEnVivo();
  });
}

$('plegable-mapa').addEventListener('toggle', () => {
  if ($('plegable-mapa').open) pintarMapaInicio(true);
});

function guardarFoto() {
  clearTimeout(relojFoto);
  relojFoto = setTimeout(() => {
    try {
      const main = $('principal');
      main.classList.remove('desde-foto');
      // La foto se guarda con el mapa cerrado y vacío (el mapa no se puede restaurar desde HTML)
      const copia = main.cloneNode(true);
      const plegable = copia.querySelector('#plegable-mapa');
      if (plegable) {
        plegable.removeAttribute('open');
        const lienzo = plegable.querySelector('#mapa-inicio');
        lienzo.className = 'mapa-lienzo';
        lienzo.removeAttribute('style');
        lienzo.innerHTML = '';
        plegable.querySelector('#leyenda-inicio').innerHTML = '';
      }
      localStorage.setItem('vueltrack_inicio', JSON.stringify({ v: main.dataset.version, fecha, uid: ctx.user.uid, html: copia.innerHTML }));
    } catch (e) {
      /* sin almacenamiento */
    }
  }, 600);
}

function pintarCabecera() {
  window.dispatchEvent(new Event('vueltrack:listo'));
  $('principal').classList.remove('desde-foto');
  $('aviso-zona').classList.toggle('oculto', !ctx.organizador || !!ctx.equipo.zona);
  const nombre = (ctx.yo.nombre || '').split(' ')[0];
  $('saludo').textContent = nombre ? `Hola, ${nombre}` : 'Hola';
  pintarAlertas();
}

/* Vencimientos y service del vehículo */
let kmService = null;
async function pintarAlertas() {
  const caja = $('alertas');
  const gasto = ctx.yo.gasto;
  if (!ctx.fletero || !gasto) {
    caja.classList.add('oculto');
    return;
  }
  if (tieneService(gasto) && kmService === null) {
    kmService = await kmRecorridosDesde(ctx.equipo.id, ctx.user.uid, gasto.service.tableroFecha);
  }
  const alertas = alertasDelVehiculo(gasto, kmService || 0);
  caja.classList.toggle('oculto', !alertas.length);
  caja.innerHTML = alertas
    .map((a) => `<span class="alerta ${a.nivel}">${ICONOS.auto}<span>${esc(a.texto)}</span></span>`)
    .join('');
}
