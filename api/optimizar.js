/* =========================================================
   POST /api/optimizar
   Ordena la vuelta con OpenRouteService (motor VROOM).
   Cuerpo:
     base       {lat, lng}       punto de salida del equipo
     bases      {uid: {lat,lng}} punto de salida propio de cada fletero (opcional)
     volver     boolean          termina en el punto de salida
     demora     minutos por parada
     salida     segundos desde las 00:00
     vehiculos  [uid]            fleteros que salen
     paradas    [{id, lat, lng, urgente, desde, hasta (segundos|null), vehiculo,
                  tipo ("entrega"|"retiro"), entregaId (si es retiro), bultos}]
     capacidades {uid: bultos} opcional
     pausa      {desde, hasta (segundos), minutos} opcional
     modo       "grupos" (cada parada ya tiene fletero) | "parejo"
     orden      "optimo" (recorrido más conveniente) | "cerca" (de la más cercana
                a la más lejana) | "lejos" (al revés) | "cierre" (por horario de cierre)
     desde      {lat, lng} opcional: arranca desde acá (ej. ubicación actual)
                en vez del punto de salida
   Respuesta:
     rutas      [{vehiculo, paradas:[{id, llegada}], distancia, duracion, fin, geometria}]
     sinAsignar [id]
   Límites del plan gratis: 50 ubicaciones y 3 vehículos por pedido.
   ========================================================= */
import { verificarUsuario, pedirORS, pedirOSRM, responder } from './_comun.js';

const MAX_PARADAS_POR_PEDIDO = 48;
const ORDENES = ['optimo', 'cerca', 'lejos', 'cierre', 'manual'];
const MAX_VEHICULOS_POR_PEDIDO = 3;
const FIN_DEL_DIA = 86399;
const VENTANA_URGENTE = 90 * 60;

function validar(cuerpo) {
  const { base, paradas, vehiculos } = cuerpo || {};
  if (!base || !Number.isFinite(base.lat) || !Number.isFinite(base.lng)) return 'base';
  if (!Array.isArray(paradas) || !paradas.length) return 'paradas';
  if (!Array.isArray(vehiculos) || !vehiculos.length) return 'vehiculos';
  if (paradas.some((p) => !Number.isFinite(p.lat) || !Number.isFinite(p.lng) || !p.id)) return 'paradas';
  return null;
}

const SIN_LIMITE = 100000;

function ventana(p) {
  const desde = Number.isFinite(p.desde) ? Math.max(0, p.desde) : 0;
  const hasta = Number.isFinite(p.hasta) ? p.hasta : FIN_DEL_DIA;
  return { desde, hasta };
}

/* Retiros con su entrega en la misma vuelta: van como "envío" (primero se retira, después se entrega) */
function armarPares(paradas) {
  const indice = new Map(paradas.map((p, i) => [p.id, i]));
  const pares = [];
  const enPar = new Set();
  paradas.forEach((p, i) => {
    if (p.tipo !== 'retiro' || !p.entregaId || !indice.has(p.entregaId)) return;
    const j = indice.get(p.entregaId);
    if (enPar.has(i) || enPar.has(j) || i === j) return;
    pares.push([i, j]);
    enPar.add(i);
    enPar.add(j);
  });
  return { pares, enPar };
}

function pasoDe(p, i, demora, salida, conUrgentes) {
  // Cada parada puede traer su propia demora (la que la app aprendió de ese cliente)
  const minutos = Number.isFinite(p.demora) && p.demora > 0 ? p.demora : demora;
  const paso = { id: i + 1, location: [p.lng, p.lat], service: Math.round(Math.max(0, minutos) * 60) };
  let { desde, hasta } = ventana(p);
  if (conUrgentes && p.urgente) hasta = Math.min(hasta, salida + VENTANA_URGENTE);
  if (desde > 0 || hasta < FIN_DEL_DIA) paso.time_windows = [[Math.min(desde, Math.max(0, hasta)), Math.max(0, hasta)]];
  return paso;
}

/* Un pedido a VROOM con uno o más vehículos */
async function resolver({ base, desde, volver, demora, salida, paradas, vehiculos, parejo, capacidades = {}, pausa = null, conUrgentes = true, noLleva = {}, bases = {} }) {
  // Tipos de carga (solo al repartir entre varios): cada parada pide sus cargas
  // y cada vehículo tiene todas menos las que ese fletero no lleva
  const tipos = parejo ? [...new Set(paradas.flatMap((p) => (Array.isArray(p.cargas) ? p.cargas : [])))] : [];
  const idTipo = new Map(tipos.map((t, i) => [t, i + 1]));
  const pide = (p) => (Array.isArray(p.cargas) ? p.cargas.map((t) => idTipo.get(t)).filter(Boolean) : []);
  const inicio = desde ? [desde.lng, desde.lat] : [base.lng, base.lat];
  const fin = [base.lng, base.lat];
  const cupo = Math.ceil(paradas.length / vehiculos.length);
  const { pares, enPar } = armarPares(paradas);
  const bultos = (p) => Math.max(0, Math.round(Number(p.bultos) || 0));

  // Dos medidas: [cantidad de paradas (para repartir parejo), bultos (capacidad del vehículo)]
  const jobs = [];
  paradas.forEach((p, i) => {
    if (enPar.has(i)) return;
    const job = pasoDe(p, i, demora, salida, conUrgentes);
    if (conUrgentes && p.urgente) job.priority = 100;
    if (tipos.length && pide(p).length) job.skills = pide(p);
    const carga = [parejo ? 1 : 0, bultos(p)];
    if (p.tipo === 'retiro') job.pickup = carga;
    else job.delivery = carga;
    jobs.push(job);
  });

  const shipments = pares.map(([i, j]) => {
    const envio = {
      amount: [parejo ? 1 : 0, bultos(paradas[i]) || bultos(paradas[j])],
      pickup: pasoDe(paradas[i], i, demora, salida, conUrgentes),
      delivery: pasoDe(paradas[j], j, demora, salida, conUrgentes)
    };
    if (conUrgentes && (paradas[i].urgente || paradas[j].urgente)) envio.priority = 100;
    const habilidad = [...new Set([...pide(paradas[i]), ...pide(paradas[j])])];
    if (tipos.length && habilidad.length) envio.skills = habilidad;
    return envio;
  });

  const vehicles = vehiculos.map((uid, i) => {
    // Cada fletero puede salir (y volver) de su propio punto
    const suya = bases[uid];
    const v = {
      id: i + 1,
      profile: 'driving-car',
      start: desde || !suya ? inicio : [suya.lng, suya.lat],
      time_window: [salida, FIN_DEL_DIA],
      capacity: [parejo ? cupo : SIN_LIMITE, Number(capacidades[uid]) > 0 ? Math.round(capacidades[uid]) : SIN_LIMITE]
    };
    if (volver) v.end = suya ? [suya.lng, suya.lat] : fin;
    if (tipos.length) {
      const no = Array.isArray(noLleva[uid]) ? noLleva[uid] : [];
      v.skills = tipos.filter((t) => !no.includes(t)).map((t) => idTipo.get(t));
    }
    if (pausa && pausa.hasta > salida && pausa.minutos > 0) {
      v.breaks = [{ id: 1, time_windows: [[Math.max(pausa.desde, salida), pausa.hasta]], service: Math.round(pausa.minutos * 60) }];
    }
    return v;
  });

  const cuerpo = { jobs, vehicles, options: { g: true } };
  if (shipments.length) cuerpo.shipments = shipments;
  const datos = await pedirORS('/vroom/v0', { method: 'POST', body: cuerpo, tiempo: 7000 });

  const idDePaso = (s) => s.id ?? s.job;

  // Si las urgentes no entraron en la primera hora y media, se reintenta sin esa exigencia
  if (conUrgentes && paradas.some((p) => p.urgente) && (datos.unassigned || []).length) {
    const urgenteSinLugar = (datos.unassigned || []).some((u) => paradas[idDePaso(u) - 1] && paradas[idDePaso(u) - 1].urgente);
    if (urgenteSinLugar) {
      return resolver({ base, desde, volver, demora, salida, paradas, vehiculos, parejo, capacidades, pausa, conUrgentes: false, noLleva, bases });
    }
  }

  const TIPOS_PARADA = ['job', 'pickup', 'delivery'];
  const rutas = (datos.routes || []).map((r) => {
    const pasos = r.steps || [];
    const deParadas = pasos.filter((s) => TIPOS_PARADA.includes(s.type));
    const ultimo = pasos[pasos.length - 1];
    let fin = ultimo ? ultimo.arrival : salida;
    if (ultimo && TIPOS_PARADA.includes(ultimo.type)) fin += (ultimo.waiting_time || 0) + (ultimo.service || 0);
    const arranque = pasos[0] ? pasos[0].arrival : salida;
    return {
      vehiculo: vehiculos[r.vehicle - 1],
      paradas: deParadas.map((s) => ({ id: paradas[idDePaso(s) - 1].id, llegada: s.arrival + (s.waiting_time || 0) })),
      distancia: r.distance ?? null,
      duracion: fin - arranque,
      fin,
      geometria: r.geometry || ''
    };
  });

  const sinAsignar = [...new Set((datos.unassigned || []).map((u) => paradas[idDePaso(u) - 1] && paradas[idDePaso(u) - 1].id).filter(Boolean))];
  return { rutas, sinAsignar };
}

/* ---------- Orden elegido por el usuario (cercanía u horario de cierre) ---------- */

function distanciaKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/* Recorre siempre a la parada más cercana a la anterior */
function porCercania(paradas, desde) {
  const quedan = [...paradas];
  const orden = [];
  let actual = desde;
  while (quedan.length) {
    let mejor = 0;
    quedan.forEach((p, i) => {
      if (distanciaKm(actual, p) < distanciaKm(actual, quedan[mejor])) mejor = i;
    });
    actual = quedan.splice(mejor, 1)[0];
    orden.push(actual);
  }
  return orden;
}

function ordenarFijo(paradas, orden, base, inicio) {
  // A mano: se respeta el orden en que llegan (solo se cuida que el retiro vaya antes que su entrega)
  if (orden === 'manual') return retiroAntesQueEntrega(paradas);
  const urgentes = paradas.filter((p) => p.urgente);
  const resto = paradas.filter((p) => !p.urgente);
  const deBase = (p) => distanciaKm(base, p);
  let lista;
  if (orden === 'cerca') lista = [...resto].sort((a, b) => deBase(a) - deBase(b));
  else if (orden === 'lejos') lista = [...resto].sort((a, b) => deBase(b) - deBase(a));
  else {
    // Por horario de cierre: primero las que cierran antes; las que no tienen horario, al final por cercanía
    const conHorario = resto.filter((p) => Number.isFinite(p.hasta)).sort((a, b) => a.hasta - b.hasta || deBase(a) - deBase(b));
    const sinHorario = resto.filter((p) => !Number.isFinite(p.hasta));
    const ultima = conHorario.length ? conHorario[conHorario.length - 1] : inicio;
    lista = [...conHorario, ...porCercania(sinHorario, ultima)];
  }
  // Las urgentes siempre van primero
  return retiroAntesQueEntrega([...porCercania(urgentes, inicio), ...lista]);
}

/* Si una entrega quedó antes que su retiro, pasa a ir justo después del retiro */
function retiroAntesQueEntrega(lista) {
  const resultado = [...lista];
  resultado
    .filter((p) => p.tipo === 'retiro' && p.entregaId)
    .forEach((retiro) => {
      const iR = resultado.indexOf(retiro);
      const iE = resultado.findIndex((p) => p.id === retiro.entregaId);
      if (iE >= 0 && iE < iR) {
        const [entrega] = resultado.splice(iE, 1);
        resultado.splice(resultado.indexOf(retiro) + 1, 0, entrega);
      }
    });
  return resultado;
}

/* ---------- Orden propio (si el optimizador de OpenRouteService no responde) ----------
   La más cercana a la anterior y después se mejora cruzando tramos (2-opt).
   Las urgentes van primero y cada retiro antes que su entrega. */
function largoRecorrido(lista, inicio, fin, costo) {
  let total = 0;
  let anterior = inicio;
  lista.forEach((p) => {
    total += costo(anterior, p);
    anterior = p;
  });
  if (fin) total += costo(anterior, fin);
  return total;
}

function cercaniaCon(paradas, desde, costo) {
  const quedan = [...paradas];
  const orden = [];
  let actual = desde;
  while (quedan.length) {
    let mejor = 0;
    quedan.forEach((p, i) => {
      if (costo(actual, p) < costo(actual, quedan[mejor])) mejor = i;
    });
    actual = quedan.splice(mejor, 1)[0];
    orden.push(actual);
  }
  return orden;
}

function ordenLocal(paradas, inicio, fin, costo) {
  const urgentes = cercaniaCon(paradas.filter((p) => p.urgente), inicio, costo);
  const desde = urgentes.length ? urgentes[urgentes.length - 1] : inicio;
  let resto = cercaniaCon(paradas.filter((p) => !p.urgente), desde, costo);
  // 2-opt: da vuelta un tramo si así el recorrido queda más corto
  let mejoro = true;
  let vueltas = 0;
  while (mejoro && vueltas < 50) {
    mejoro = false;
    vueltas++;
    for (let a = 0; a < resto.length - 1; a++) {
      for (let b = a + 1; b < resto.length; b++) {
        const prueba = [...resto.slice(0, a), ...resto.slice(a, b + 1).reverse(), ...resto.slice(b + 1)];
        if (largoRecorrido(prueba, desde, fin, costo) + 0.5 < largoRecorrido(resto, desde, fin, costo)) {
          resto = prueba;
          mejoro = true;
        }
      }
    }
  }
  return retiroAntesQueEntrega([...urgentes, ...resto]);
}

/* Tiempos reales por calle entre todos los puntos (matriz de OpenRouteService).
   Si no responde, se estima: línea recta × 1,35 a 28 km/h. */
const segundosEstimados = (a, b) => ((distanciaKm(a, b) * 1.35) / 28) * 3600;
const clavePunto = (p) => `${Number(p.lat).toFixed(6)},${Number(p.lng).toFixed(6)}`;

async function medirTiempos(puntos) {
  const unicos = [];
  const indice = new Map();
  puntos.forEach((p) => {
    const k = clavePunto(p);
    if (!indice.has(k)) {
      indice.set(k, unicos.length);
      unicos.push(p);
    }
  });
  let tiempos = null;
  let metros = null;
  let fuente = 'estimado';
  if (unicos.length >= 2 && unicos.length <= 99) {
    // 1) OSRM (gratis, sin clave)
    try {
      const datos = await pedirOSRM('table', unicos, { annotations: 'duration,distance' }, 6000);
      if (Array.isArray(datos.durations)) {
        tiempos = datos.durations;
        metros = datos.distances || null;
        fuente = 'osrm';
      }
    } catch (e) {
      tiempos = null;
    }
    // 2) Matriz de OpenRouteService (si no está caído)
    if (!tiempos && unicos.length <= 59) {
      try {
        const datos = await pedirORS('/openrouteservice/v2/matrix/driving-car', {
          method: 'POST',
          body: { locations: unicos.map((p) => [p.lng, p.lat]), metrics: ['duration', 'distance'] },
          tiempo: 4000
        });
        if (Array.isArray(datos.durations)) {
          tiempos = datos.durations;
          metros = datos.distances || null;
          fuente = 'ors';
        }
      } catch (e) {
        tiempos = null;
      }
    }
  }
  const pos = (p) => indice.get(clavePunto(p));
  const costo = (a, b) => {
    const t = tiempos && tiempos[pos(a)] ? tiempos[pos(a)][pos(b)] : null;
    return Number.isFinite(t) ? t : segundosEstimados(a, b);
  };
  const distancia = (a, b) => {
    const m = metros && metros[pos(a)] ? metros[pos(a)][pos(b)] : null;
    return Number.isFinite(m) ? m : distanciaKm(a, b) * 1350;
  };
  return { costo, distancia, porCalle: !!tiempos, fuente };
}

/* Reparto propio entre varios fleteros: por sectores alrededor del punto de salida,
   parejo en cantidad, respetando lo que no lleva cada uno */
function repartoLocal(paradas, vehiculos, base, noLleva) {
  const angulo = (p) => Math.atan2(p.lat - base.lat, p.lng - base.lng);
  const orden = [...paradas].sort((a, b) => angulo(a) - angulo(b));
  const cupo = Math.ceil(orden.length / vehiculos.length);
  const grupos = new Map(vehiculos.map((v) => [v, []]));
  orden.forEach((p, i) => {
    let v = vehiculos[Math.min(vehiculos.length - 1, Math.floor(i / cupo))];
    const noPuede = (uid) => (p.cargas || []).some((c) => (noLleva[uid] || []).includes(c));
    if (noPuede(v)) v = vehiculos.find((x) => !noPuede(x)) || v;
    grupos.get(v).push(p);
  });
  // Cada entrega va con el fletero de su retiro
  const deQuien = new Map();
  grupos.forEach((lista, v) => lista.forEach((p) => deQuien.set(p.id, v)));
  paradas.forEach((p) => {
    if (p.tipo !== 'retiro' || !p.entregaId || !deQuien.has(p.entregaId)) return;
    const vR = deQuien.get(p.id);
    const vE = deQuien.get(p.entregaId);
    if (vR === vE) return;
    const entrega = grupos.get(vE).find((x) => x.id === p.entregaId);
    grupos.set(vE, grupos.get(vE).filter((x) => x.id !== p.entregaId));
    grupos.get(vR).push(entrega);
  });
  return grupos;
}

/* Recorrido en un orden ya decidido: trazado y tiempos de OpenRouteService;
   si no responde, se estiman (distancia en línea recta × 1,35 a 28 km/h) */
async function rutaConOrden({ inicio, fin, volver, demora, salida, ordenadas, vehiculo, pausa = null, estimar = false, medidas = null }) {
  const puntos = [inicio, ...ordenadas];
  if (volver) puntos.push(fin);
  if (puntos.length < 2) puntos.push(inicio);

  let tramos = null;
  let distancia = null;
  let geometria = '';
  if (!estimar) {
    // 1) Trazado por calle con OSRM (gratis, sin clave)
    try {
      const datos = await pedirOSRM('route', puntos, { overview: 'full', geometries: 'polyline' }, 4500);
      const ruta = (datos.routes || [])[0];
      if (ruta) {
        tramos = (ruta.legs || []).map((t) => t.duration);
        distancia = ruta.distance ?? null;
        geometria = ruta.geometry || '';
      }
    } catch (e) {
      tramos = null;
    }
    // 2) Trazado de OpenRouteService (si no está caído)
    if (!tramos) {
      try {
        const datos = await pedirORS('/openrouteservice/v2/directions/driving-car/json', {
          method: 'POST',
          body: { coordinates: puntos.map((p) => [p.lng, p.lat]), instructions: false },
          tiempo: 4000
        });
        const ruta = (datos.routes || [])[0];
        if (ruta) {
          tramos = (ruta.segments || []).map((t) => t.duration);
          distancia = ruta.summary ? ruta.summary.distance : null;
          geometria = ruta.geometry || '';
        }
      } catch (e) {
        tramos = null;
      }
    }
  }
  const aproximado = !tramos;
  if (!tramos) {
    // Sin trazado: tiempos de la matriz (por calle) o estimados
    tramos = [];
    let metros = 0;
    for (let i = 0; i < puntos.length - 1; i++) {
      metros += medidas ? medidas.distancia(puntos[i], puntos[i + 1]) : distanciaKm(puntos[i], puntos[i + 1]) * 1350;
      tramos.push(medidas ? medidas.costo(puntos[i], puntos[i + 1]) : segundosEstimados(puntos[i], puntos[i + 1]));
    }
    distancia = Math.round(metros);
  }

  let t = salida;
  let pausaHecha = !pausa || !(pausa.minutos > 0) || pausa.hasta <= salida;
  const tomarPausa = () => {
    if (!pausaHecha && t >= pausa.desde) {
      t += pausa.minutos * 60;
      pausaHecha = true;
    }
  };
  const lista = ordenadas.map((p, i) => {
    tomarPausa();
    t += tramos[i] || 0;
    // Si llega antes de que abra, espera
    if (Number.isFinite(p.desde) && t < p.desde) t = p.desde;
    const llegada = Math.round(t);
    t += Math.max(0, Number.isFinite(p.demora) && p.demora > 0 ? p.demora : demora) * 60;
    return { id: p.id, llegada };
  });
  tomarPausa();
  if (volver && tramos[ordenadas.length]) t += tramos[ordenadas.length];

  const tarde = ordenadas.filter((p, i) => Number.isFinite(p.hasta) && lista[i].llegada > p.hasta).map((p) => p.id);
  return {
    ruta: { vehiculo, paradas: lista, distancia, duracion: Math.round(t - salida), fin: Math.round(t), geometria },
    llegaTarde: tarde,
    aproximado: aproximado && !(medidas && medidas.porCalle)
  };
}

/* Ruta en un orden elegido por el usuario (cercanía, horario de cierre, a mano) */
async function rutaFija({ base, desde, volver, demora, salida, paradas, vehiculo, orden, pausa = null }) {
  const inicio = desde || base;
  const ordenadas = ordenarFijo(paradas, orden, base, inicio);
  return rutaConOrden({ inicio, fin: base, volver, demora, salida, ordenadas, vehiculo, pausa });
}

/* Todo el cálculo sin el optimizador de OpenRouteService */
async function resolverLocal({ base, baseDe, desde, volver, demora, salida, paradas, vehiculos, parejo, orden, pausa, noLleva, inicioEnSegundos, medidasPromesa = null }) {
  let grupos;
  if (parejo) {
    grupos = repartoLocal(paradas, vehiculos, base, noLleva);
  } else {
    grupos = new Map();
    paradas.forEach((p) => {
      const v = vehiculos.includes(String(p.vehiculo)) ? String(p.vehiculo) : vehiculos[0];
      if (!grupos.has(v)) grupos.set(v, []);
      grupos.get(v).push(p);
    });
  }
  // Si ya se usó mucho tiempo esperando, no se vuelve a preguntar: todo estimado
  const puntos = [...paradas, ...vehiculos.map((v) => baseDe(v)), ...(desde ? [desde] : [])];
  const medidas = await (medidasPromesa || medirTiempos(puntos));
  const estimar = Date.now() - inicioEnSegundos > 13000;
  const pedidos = [...grupos.entries()]
    .filter(([, suyas]) => suyas.length)
    .map(([vehiculo, suyas]) => {
      const b = baseDe(vehiculo);
      const inicio = desde || b;
      const ordenadas = orden === 'optimo' ? ordenLocal(suyas, inicio, volver ? b : null, medidas.costo) : ordenarFijo(suyas, orden, b, inicio);
      return rutaConOrden({ inicio, fin: b, volver, demora, salida, ordenadas, vehiculo, pausa, estimar, medidas });
    });
  const hechos = await Promise.all(pedidos);
  return {
    rutas: hechos.map((h) => h.ruta),
    sinAsignar: [],
    llegaTarde: hechos.flatMap((h) => h.llegaTarde),
    aproximado: true,
    porCalle: medidas.porCalle,
    fuente: medidas.fuente,
    trazadoAproximado: hechos.some((h) => h.aproximado)
  };
}

/* Detalle corto del error de OpenRouteService, para mostrarlo en la app */
function textoDetalle(e) {
  const d = e.detalle;
  let texto = '';
  if (d && typeof d === 'object') {
    const err = d.error;
    texto = typeof err === 'string' ? err : (err && (err.message || err.code)) || d.message || '';
  }
  return [e.estado ? `ORS ${e.estado}` : e.message, String(texto).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)]
    .filter(Boolean)
    .join(': ');
}

export default async function handler(req, res) {
  const arranque = Date.now();
  if (req.method !== 'POST') return responder(res, 405, { error: 'metodo' });
  const uid = await verificarUsuario(req);
  if (!uid) return responder(res, 401, { error: 'sin-sesion' });

  const cuerpo = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const problema = validar(cuerpo);
  if (problema) return responder(res, 400, { error: `datos-${problema}` });

  const base = cuerpo.base;
  const volver = cuerpo.volver !== false;
  const demora = Number.isFinite(cuerpo.demora) ? cuerpo.demora : 5;
  const salida = Number.isFinite(cuerpo.salida) ? Math.max(0, Math.min(cuerpo.salida, FIN_DEL_DIA - 60)) : 8 * 3600;
  const vehiculos = cuerpo.vehiculos.map(String);
  const paradas = cuerpo.paradas;
  const orden = ORDENES.includes(cuerpo.orden) ? cuerpo.orden : 'optimo';
  const desde =
    cuerpo.desde && Number.isFinite(cuerpo.desde.lat) && Number.isFinite(cuerpo.desde.lng)
      ? { lat: cuerpo.desde.lat, lng: cuerpo.desde.lng }
      : null;
  const capacidades = cuerpo.capacidades && typeof cuerpo.capacidades === 'object' ? cuerpo.capacidades : {};
  const noLleva = cuerpo.noLleva && typeof cuerpo.noLleva === 'object' ? cuerpo.noLleva : {};
  // Punto de salida propio de cada fletero (si no tiene, el del equipo)
  const bases = {};
  if (cuerpo.bases && typeof cuerpo.bases === 'object') {
    Object.entries(cuerpo.bases).forEach(([uid, b]) => {
      if (b && Number.isFinite(b.lat) && Number.isFinite(b.lng)) bases[String(uid)] = { lat: b.lat, lng: b.lng };
    });
  }
  const baseDe = (uid) => bases[String(uid)] || base;
  const pausa =
    cuerpo.pausa && Number.isFinite(cuerpo.pausa.desde) && Number.isFinite(cuerpo.pausa.hasta) && Number(cuerpo.pausa.minutos) > 0
      ? { desde: cuerpo.pausa.desde, hasta: Math.max(cuerpo.pausa.desde, cuerpo.pausa.hasta), minutos: Number(cuerpo.pausa.minutos) }
      : null;

  // La entrega de un retiro la hace el mismo fletero que retira
  const porIdParada = new Map(paradas.map((p) => [p.id, p]));
  paradas.forEach((p) => {
    if (p.tipo === 'retiro' && p.entregaId && porIdParada.has(p.entregaId)) porIdParada.get(p.entregaId).vehiculo = p.vehiculo;
  });

  // Mientras se espera al optimizador, se piden los tiempos por calle por si hace falta el orden propio
  const puntosTodos = [...paradas, ...vehiculos.map((v) => baseDe(v)), ...(desde ? [desde] : [])];
  const medidasPromesa = medirTiempos(puntosTodos);
  medidasPromesa.catch(() => {});

  try {
    const parejo =
      cuerpo.modo === 'parejo' &&
      vehiculos.length > 1 &&
      vehiculos.length <= MAX_VEHICULOS_POR_PEDIDO &&
      paradas.length <= MAX_PARADAS_POR_PEDIDO;

    if (parejo) {
      const r = await resolver({ base, desde, volver, demora, salida, paradas, vehiculos, parejo: true, capacidades, pausa, noLleva, bases });
      if (orden === 'optimo') return responder(res, 200, r);
      // Reparto parejo, pero cada fletero recorre sus paradas en el orden elegido
      const porId = new Map(paradas.map((p) => [p.id, p]));
      const rutas = [];
      const llegaTarde = [];
      for (const ruta of r.rutas) {
        const suyas = ruta.paradas.map((x) => porId.get(x.id)).filter(Boolean);
        if (!suyas.length) continue;
        const fija = await rutaFija({ base: baseDe(ruta.vehiculo), desde, volver, demora, salida, paradas: suyas, vehiculo: ruta.vehiculo, orden, pausa });
        rutas.push(fija.ruta);
        llegaTarde.push(...fija.llegaTarde);
      }
      return responder(res, 200, { rutas, sinAsignar: r.sinAsignar, llegaTarde });
    }

    // Un pedido por fletero con sus paradas
    const porVehiculo = new Map();
    paradas.forEach((p) => {
      const v = vehiculos.includes(String(p.vehiculo)) ? String(p.vehiculo) : vehiculos[0];
      if (!porVehiculo.has(v)) porVehiculo.set(v, []);
      porVehiculo.get(v).push(p);
    });

    const rutas = [];
    const sinAsignar = [];
    const llegaTarde = [];
    for (const [vehiculo, suyas] of porVehiculo) {
      if (suyas.length > MAX_PARADAS_POR_PEDIDO) {
        return responder(res, 400, { error: 'demasiadas-paradas', maximo: MAX_PARADAS_POR_PEDIDO });
      }
      if (orden === 'optimo') {
        const r = await resolver({ base: baseDe(vehiculo), desde, volver, demora, salida, paradas: suyas, vehiculos: [vehiculo], parejo: false, capacidades, pausa });
        rutas.push(...r.rutas);
        sinAsignar.push(...r.sinAsignar);
      } else {
        const fija = await rutaFija({ base: baseDe(vehiculo), desde, volver, demora, salida, paradas: suyas, vehiculo, orden, pausa });
        rutas.push(fija.ruta);
        llegaTarde.push(...fija.llegaTarde);
      }
    }
    return responder(res, 200, { rutas, sinAsignar, llegaTarde });
  } catch (e) {
    console.log('[optimizar] error', e.message, e.estado || '', JSON.stringify(e.detalle || '').slice(0, 300));
    if (e.message === 'falta-ORS_API_KEY') return responder(res, 500, { error: 'falta-clave' });
    // El optimizador de OpenRouteService falló o no respondió: se ordena acá mismo
    if (e.message === 'ors' || e.message === 'sin-ruta') {
      try {
        const parejo = cuerpo.modo === 'parejo' && vehiculos.length > 1;
        const r = await resolverLocal({ base, baseDe, desde, volver, demora, salida, paradas, vehiculos, parejo, orden, pausa, noLleva, inicioEnSegundos: arranque, medidasPromesa });
        return responder(res, 200, { ...r, motivo: textoDetalle(e) });
      } catch (e2) {
        console.log('[optimizar] error en el orden propio', e2.message);
      }
    }
    const limite = e.estado === 429;
    if (limite) return responder(res, 429, { error: 'limite-diario' });
    if (e.estado === 401 || e.estado === 403) return responder(res, 502, { error: 'clave-invalida', detalle: textoDetalle(e) });
    return responder(res, 502, { error: 'optimizacion', detalle: textoDetalle(e) });
  }
}
