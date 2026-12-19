/* =========================================================
   Vueltrack — sumar un destino a una vuelta ya armada (desde Inicio)
   1) Se busca la dirección o el cliente.
   2) La app sugiere el fletero (zona + lo que lleva) y se puede cambiar.
   3) Si la vuelta ya estaba ordenada, el destino entra en el lugar
      que menos desvío agrega y se recalculan los horarios de ese fletero.
   ========================================================= */
import { crearBuscador, htmlBuscador } from './buscador.js';
import { escucharClientes, guardarVuelta, fleterosDelEquipo, obtenerVuelta, cambiarParada } from './datos.js';
import { paradaNueva, paradaDesdeCliente, paradaHecha } from './vuelta.js';
import { activosDelDia, sugerirFletero, asignarPendientes } from './asignar.js';
import { selectorBultos, puedeLlevar, motivoNoLleva, htmlMinimo, conectarMinimo } from './cargas.js';
import { reordenarFletero, mensajeError, baseDeFletero } from './ordenar.js';
import { htmlTipo, conectarTipo, nombreTipo } from './tipoParada.js';
import { ICONOS, esc, abrirHoja, aviso, confirmar, ordenarAlfa } from './ui.js';

function km(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/* Posición (dentro de las pendientes del fletero) que menos desvío agrega */
export function mejorLugar(nueva, pendientes, inicio, fin) {
  if (!Number.isFinite(nueva.lat) || !pendientes.length) return pendientes.length;
  const puntos = [inicio, ...pendientes, fin];
  let mejor = { i: pendientes.length, costo: Infinity };
  for (let i = 0; i < puntos.length - 1; i++) {
    const a = puntos[i];
    const b = puntos[i + 1];
    if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) continue;
    const costo = km(a, nueva) + km(nueva, b) - km(a, b);
    if (costo < mejor.costo) mejor = { i, costo };
  }
  return mejor.i;
}

/* Orden del fletero con la parada metida donde menos desvío agrega (ids, hechas primero) */
export function ordenConInsercion(equipo, vuelta, parada, uid) {
  const suyas = (vuelta.paradas || [])
    .filter((p) => p.fleteroUid === uid && p.id !== parada.id)
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const hechas = suyas.filter(paradaHecha);
  const pendientes = suyas.filter((p) => !paradaHecha(p));
  const base = baseDeFletero(equipo, uid);
  const inicio = hechas.length ? hechas[hechas.length - 1] : base;
  const fin = (equipo.ajustes || {}).volver === false ? null : base;
  const lugar = mejorLugar(parada, pendientes, inicio, fin);
  return [...hechas, ...pendientes.slice(0, lugar), parada, ...pendientes.slice(lugar)].map((p) => p.id);
}

/**
 * Suma destinos a una vuelta (ya con su fletero asignado en fleteroUid).
 * Si la vuelta estaba ordenada, cada uno entra en la ruta de su fletero donde
 * menos desvío agrega: el orden queda guardado al instante (aunque no haya
 * servicio de mapas) y después se recalculan los horarios de cada fletero tocado.
 * Devuelve { ordenada, posiciones: {id: número}, error }.
 */
export async function insertarEnRutas({ equipo, fecha, vuelta, nuevas }) {
  // Se suman sobre la vuelta como está AHORA en la base (no sobre la copia de la pantalla):
  // si se agregan dos destinos seguidos, o se está recalculando una ruta, no se pisa ninguno
  const sumar = (lista) => [...lista, ...nuevas.filter((n) => !lista.some((p) => p.id === n.id))];
  if (!(vuelta && vuelta.ordenada)) {
    try {
      await cambiarParada(equipo.id, fecha, null, sumar);
      return { ordenada: false, posiciones: {} };
    } catch (e) {
      if (e && e.message === 'sin-vuelta') {
        // Primer destino del día: se crea la vuelta
        try {
          await guardarVuelta(equipo.id, fecha, { paradas: sumar((vuelta && vuelta.paradas) || []) });
          return { ordenada: false, posiciones: {} };
        } catch (e2) {
          /* sigue abajo */
        }
      }
      return { ordenada: false, posiciones: {}, error: 'No se pudo agregar. Revisá la conexión.' };
    }
  }
  // Orden nuevo de cada fletero, metiendo los destinos de a uno (calculado sobre lo último guardado)
  const ordenes = new Map();
  let estadoFinal = null;
  const insertar = (lista) => {
    let estado = { ...vuelta, paradas: sumar(lista) };
    ordenes.clear();
    nuevas.forEach((n) => {
      const ids = ordenConInsercion(equipo, estado, n, n.fleteroUid);
      ordenes.set(n.fleteroUid, ids);
      const pos = new Map(ids.map((id, i) => [id, i + 1]));
      estado = { ...estado, paradas: estado.paradas.map((p) => (pos.has(p.id) && p.fleteroUid === n.fleteroUid ? { ...p, orden: pos.get(p.id) } : p)) };
    });
    estadoFinal = estado;
    return estado.paradas;
  };
  try {
    // El orden queda guardado ya; los horarios se recalculan después
    await cambiarParada(equipo.id, fecha, null, insertar);
    await guardarVuelta(equipo.id, fecha, { ordenada: true });
  } catch (e) {
    return { ordenada: true, posiciones: {}, error: 'No se pudo agregar. Revisá la conexión.' };
  }
  const posiciones = {};
  nuevas.forEach((n) => {
    posiciones[n.id] = (ordenes.get(n.fleteroUid) || []).indexOf(n.id) + 1;
  });
  aviso('Recalculando horarios…');
  let error = '';
  for (const [uid, ordenManual] of ordenes) {
    try {
      const actual = (await obtenerVuelta(equipo.id, fecha).catch(() => null)) || estadoFinal;
      await reordenarFletero({ equipo, fecha, vuelta: actual, uid, orden: 'manual', ordenManual });
    } catch (e) {
      error = `Quedó en su lugar de la ruta, pero no se pudieron recalcular los horarios. ${mensajeError(e)}`;
    }
  }
  return { ordenada: true, posiciones, error };
}

/* ¿Ya hay un destino pendiente igual? (mismo cliente, o a menos de 40 m) */
export function repetidoEnVuelta(vuelta, nuevo) {
  const pendientes = ((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p));
  return (
    pendientes.find((p) => nuevo.clienteId && p.clienteId === nuevo.clienteId) ||
    pendientes.find(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(nuevo.lat) &&
        Math.abs(p.lat - nuevo.lat) < 0.00036 &&
        Math.abs(p.lng - nuevo.lng) < 0.00045
    ) ||
    null
  );
}

/* Suma varios destinos de una: les asigna fletero (habitual, zona, vehículo
   y carga) y, si la vuelta ya estaba ordenada, los mete en las rutas */
export async function sumarDestinos({ ctx, fecha, vuelta, nuevas }) {
  const equipo = ctx.equipo;
  const salen = activosDelDia(vuelta, fleterosDelEquipo(equipo).filter((f) => !f.temporal || f.temporal === fecha));
  const actuales = (vuelta && vuelta.paradas) || [];
  let conFletero;
  if (salen.length > 1) {
    const ids = new Set(nuevas.map((p) => p.id));
    conFletero = asignarPendientes([...actuales, ...nuevas], salen, vuelta).paradas.filter((p) => ids.has(p.id));
  } else {
    const uid = (salen[0] && salen[0].uid) || ctx.user.uid;
    conFletero = nuevas.map((p) => ({ ...p, fleteroUid: uid }));
  }
  const r = await insertarEnRutas({ equipo, fecha, vuelta: { ...(vuelta || {}), paradas: actuales }, nuevas: conFletero });
  if (r.error) aviso(r.error);
  else aviso(`${conFletero.length === 1 ? 'Se sumó 1 destino' : `Se sumaron ${conFletero.length} destinos`}${r.ordenada ? ', cada uno en la ruta de su fletero' : ''}`);
}

export function abrirAgregarDestino({ ctx, fecha, vuelta, fleteroUid = null }) {
  const equipo = ctx.equipo;
  const fleteros = fleterosDelEquipo(equipo).filter((f) => !f.temporal || f.temporal === fecha);
  const activos = activosDelDia(vuelta, fleteros);
  const varios = activos.length > 1;
  let clientes = [];
  let elegido = null; // parada armada a partir de lo buscado
  // Desde el perfil de un fletero: va directo a él
  let uidElegido = fleteroUid && activos.some((f) => f.uid === fleteroUid) ? fleteroUid : null;
  let fleteroAMano = !!uidElegido;
  let bultosElegidos = () => ({ bultos: 1, bultosDetalle: [], cargas: [] });
  let minimoElegido = () => (elegido && elegido.vehiculoMinimo) || '';
  let cortar = null;

  const hoja = abrirHoja({
    titulo: 'Agregar destino',
    html: `
      ${htmlTipo('ad-tipo', 'retiro', '¿Qué es?')}
      ${htmlBuscador('ad-dir', 'Buscar', 'Nombre o dirección del cliente')}
      <button type="button" class="btn btn-contorno" id="ad-ver-clientes">${ICONOS.clientes}Elegir de mis clientes</button>
      <div class="seccion oculto" id="ad-clientes">
        <div class="campo"><label for="ad-filtro" class="solo-lector">Filtrar clientes</label><input id="ad-filtro" placeholder="Filtrar por nombre o dirección" autocomplete="off"></div>
        <span class="texto-tenue">Tildá uno o varios.</span>
        <div class="lista lista-clientes-hoja" id="ad-lista-clientes"></div>
        <button type="button" class="btn btn-primario oculto" id="ad-clientes-seguir"></button>
      </div>
      <div id="ad-paso2" class="seccion">
        <div class="campo"><label for="ad-nombre">Nombre</label><input id="ad-nombre" placeholder="Nombre del destino" autocomplete="off"></div>
        <div class="grilla-2 siempre">
          <div class="campo"><label for="ad-desde">Recibe desde</label><input id="ad-desde" type="time" class="input"></div>
          <div class="campo"><label for="ad-hasta">Cierra (tope)</label><input id="ad-hasta" type="time" class="input"></div>
        </div>
        <div id="ad-cargas" class="seccion"></div>
        <div class="datos-extra">
          <span class="etiqueta-campo" id="ad-titulo-datos">Datos del retiro (opcional)</span>
          <div class="campo"><label for="ad-guia">N° de guía o remito</label><input id="ad-guia" inputmode="text" placeholder="Ej.: 0001-00012345" autocomplete="off"></div>
          <div class="grilla-2 siempre">
            <div class="campo"><label for="ad-contacto">Contacto</label><input id="ad-contacto" placeholder="Quién recibe" autocomplete="off"></div>
            <div class="campo"><label for="ad-tel">Teléfono</label><input id="ad-tel" type="tel" inputmode="tel" placeholder="Celular" autocomplete="off"></div>
          </div>
          <div class="campo"><label for="ad-nota">Nota para el fletero</label><textarea id="ad-nota" rows="2" placeholder="Ej.: tocar timbre en portón, pedir por Juan"></textarea></div>
          <label class="interruptor tarjeta" for="ad-urgente"><span class="etiqueta-campo">Urgente (va primero)</span><input type="checkbox" id="ad-urgente"></label>
        </div>
        <div class="campo ${varios ? '' : 'oculto'}"><span class="etiqueta-campo">Fletero</span>
          <div class="chips" id="ad-fleteros"></div>
          <span class="texto-tenue" id="ad-sugerido"></span>
        </div>
        <button type="button" class="btn btn-primario btn-grande" id="ad-agregar">Agregar retiro</button>
      </div>`,
    alCerrar: () => cortar && cortar()
  });
  const el = hoja.el;
  cortar = escucharClientes(equipo.id, (lista) => {
    clientes = ordenarAlfa(lista);
    if (!el.querySelector('#ad-clientes').classList.contains('oculto')) pintarClientes();
  });
  const pintarTextosTipo = (t) => {
    const n = nombreTipo(t).toLowerCase();
    el.querySelector('#ad-titulo-datos').textContent = `Datos ${t === 'entrega' ? 'de la' : 'del'} ${n} (opcional)`;
    el.querySelector('#ad-agregar').textContent = `Agregar ${n}`;
  };
  const tipoElegido = conectarTipo(el, 'ad-tipo', {
    tipo: 'retiro',
    alCambiar: (t) => {
      pintarTextosTipo(t);
      if (typeof pintarSeguir === 'function' && tildados.size) pintarSeguir();
    }
  });

  const pintarFleteros = () => {
    if (!varios) return;
    const prueba = { ...(elegido || {}), ...bultosElegidos(), vehiculoMinimo: minimoElegido() };
    el.querySelector('#ad-fleteros').innerHTML = activos
      .map((f) => {
        const apto = puedeLlevar(prueba, f, vuelta);
        const activo = f.uid === uidElegido;
        return `<button type="button" class="chip ${activo ? 'activo' : ''} ${apto ? '' : 'tachado'}" data-uid="${esc(f.uid)}" aria-pressed="${activo}"><i class="punto" style="background:${esc(f.color)}"></i>${esc(f.nombre)}</button>`;
      })
      .join('');
  };

  const sugerir = () => {
    if (!elegido) {
      pintarFleteros();
      return;
    }
    const prueba = { ...elegido, ...bultosElegidos(), vehiculoMinimo: minimoElegido() };
    // Si ya se eligió el fletero a mano, se respeta
    if (!fleteroAMano) uidElegido = sugerirFletero(prueba, (vuelta && vuelta.paradas) || [], activos, vuelta);
    const f = activos.find((x) => x.uid === uidElegido);
    const alguno = activos.some((x) => puedeLlevar(prueba, x, vuelta));
    el.querySelector('#ad-sugerido').textContent = !alguno
      ? 'Ninguno de los que salen puede llevar estos bultos o necesita otro vehículo. Elegí a mano o cambiá su vehículo de hoy tocándolo en “Salen hoy”.'
      : f && prueba.fleteroHabitual === f.uid
        ? `Sugerido: ${f.nombre}, es su fletero habitual.`
        : f
          ? `Sugerido: ${f.nombre}, por la zona, su vehículo y la mercadería que lleva.`
          : '';
    pintarFleteros();
  };

  /* Completa los datos con lo del destino elegido (sin pisar lo que ya se escribió a mano) */
  const poner = (id, valor) => {
    const campo = el.querySelector(id);
    if (!campo.value.trim() || campo.dataset.auto === '1') {
      campo.value = valor || '';
      campo.dataset.auto = '1';
    }
  };
  ['#ad-nombre', '#ad-desde', '#ad-hasta', '#ad-tel', '#ad-contacto', '#ad-nota'].forEach((id) =>
    el.querySelector(id).addEventListener('input', (e) => {
      e.target.dataset.auto = '';
    })
  );
  const pintarCargas = (base) => {
    // Bultos con su mercadería (y vehículo que necesita): con eso se sugiere el fletero
    const enEquipo = equipo.modo === 'equipo';
    const sel = selectorBultos(equipo, base, { id: 'ad-b', titulo: 'Tipo de bulto', conCantidad: true });
    el.querySelector('#ad-cargas').innerHTML = sel.html + (enEquipo ? htmlMinimo('ad-minimo', base.vehiculoMinimo) : '');
    bultosElegidos = sel.conectar(el.querySelector('#ad-cargas'), () => setTimeout(sugerir, 0));
    if (enEquipo) {
      minimoElegido = conectarMinimo(el.querySelector('#ad-cargas'), 'ad-minimo', base.vehiculoMinimo);
      el.querySelector('#ad-minimo').addEventListener('click', () => setTimeout(sugerir, 0));
    }
  };
  const mostrarPaso2 = () => {
    poner('#ad-nombre', elegido.nombre);
    poner('#ad-desde', elegido.desde);
    poner('#ad-hasta', elegido.hasta);
    poner('#ad-tel', elegido.telefono);
    poner('#ad-contacto', elegido.contacto);
    poner('#ad-nota', elegido.nota);
    pintarCargas(elegido);
    sugerir();
  };
  // La pantalla completa se ve desde el principio; los datos se completan al elegir el destino
  pintarCargas(paradaNueva({ cargas: [] }));
  pintarFleteros();

  crearBuscador(el.querySelector('#ad-dir'), {
    foco: () => equipo.base,
    clientes: () => clientes,
    alElegir: (r) => {
      if (r.tipo === 'cliente') {
        const c = clientes.find((x) => x.id === r.clienteId);
        if (!c) return;
        elegido = paradaDesdeCliente(c);
      } else {
        elegido = paradaNueva({ nombre: r.nombre || r.direccion, direccion: r.direccion || r.nombre, lat: r.lat, lng: r.lng, cargas: [] });
      }
      el.querySelector('#ad-dir').value = elegido.direccion;
      el.querySelector('#ad-clientes').classList.add('oculto');
      mostrarPaso2();
    }
  });

  /* "Elegir de mis clientes": se tildan uno o varios.
     Uno → se completan sus datos abajo (guía, nota, fletero…).
     Varios → se suman todos juntos, cada uno con sus datos de cliente. */
  const normal = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const yaPendientes = new Set(((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p)).map((p) => p.clienteId).filter(Boolean));
  const tildados = new Set();
  function pintarClientes() {
    const q = normal(el.querySelector('#ad-filtro').value.trim());
    const visibles = clientes.filter((c) => !q || normal(c.nombre).includes(q) || normal(c.direccion).includes(q));
    el.querySelector('#ad-lista-clientes').innerHTML = !clientes.length
      ? '<p class="texto-tenue">Todavía no cargaste clientes. Se cargan en la sección Clientes.</p>'
      : visibles
          .map(
            (c) => `
        <label class="fila casilla-fila" for="adc-${esc(c.id)}">
          <input type="checkbox" id="adc-${esc(c.id)}" data-cliente="${esc(c.id)}" ${tildados.has(c.id) ? 'checked' : ''}>
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto">${esc(String(c.nombre).toUpperCase())}</span>
            <span class="fila-detalle">${yaPendientes.has(c.id) ? 'Ya está en la vuelta · ' : ''}${esc(c.direccion)}</span>
          </span>
        </label>`
          )
          .join('') || '<p class="texto-tenue">No hay clientes con ese nombre.</p>';
  }
  function pintarSeguir() {
    const b = el.querySelector('#ad-clientes-seguir');
    const n = tildados.size;
    b.classList.toggle('oculto', !n);
    const tipo = nombreTipo(tipoElegido()).toLowerCase();
    if (n === 1) {
      const c = clientes.find((x) => tildados.has(x.id));
      b.textContent = `Seguir con ${c ? String(c.nombre).toUpperCase() : 'el cliente'}`;
    } else b.textContent = `Sumar ${n} clientes como ${tipo} a la vuelta`;
  }
  el.querySelector('#ad-ver-clientes').addEventListener('click', () => {
    const panel = el.querySelector('#ad-clientes');
    const abrir = panel.classList.contains('oculto');
    panel.classList.toggle('oculto', !abrir);
    if (abrir) {
      pintarClientes();
      el.querySelector('#ad-filtro').focus();
    }
  });
  el.querySelector('#ad-filtro').addEventListener('input', pintarClientes);
  el.querySelector('#ad-lista-clientes').addEventListener('change', (e) => {
    const c = e.target.closest('[data-cliente]');
    if (!c) return;
    if (c.checked) tildados.add(c.dataset.cliente);
    else tildados.delete(c.dataset.cliente);
    pintarSeguir();
  });
  let sumandoVarios = false;
  el.querySelector('#ad-clientes-seguir').addEventListener('click', async () => {
    const elegidos = clientes.filter((x) => tildados.has(x.id));
    if (!elegidos.length) return;
    if (elegidos.length === 1) {
      elegido = paradaDesdeCliente(elegidos[0]);
      el.querySelector('#ad-dir').value = elegido.direccion;
      el.querySelector('#ad-clientes').classList.add('oculto');
      el.querySelector('#ad-ver-clientes').classList.add('oculto');
      mostrarPaso2();
      el.querySelector('#ad-nombre').scrollIntoView({ block: 'center' });
      return;
    }
    if (sumandoVarios) return;
    const yaEstan = elegidos.filter((c) => repetidoEnVuelta(vuelta, paradaDesdeCliente(c)));
    if (yaEstan.length) {
      const ok = await confirmar({
        titulo: yaEstan.length === 1 ? `${yaEstan[0].nombre} ya está en la vuelta` : `${yaEstan.length} ya están en la vuelta`,
        texto: `${yaEstan.map((c) => c.nombre).join(', ')}. ¿Los agregás igual?`,
        aceptar: 'Agregar igual'
      });
      if (!ok) return;
    }
    sumandoVarios = true;
    const nuevas = elegidos.map((c) => ({ ...paradaDesdeCliente(c), tipo: tipoElegido() }));
    hoja.cerrar();
    await sumarDestinos({ ctx, fecha, vuelta, nuevas });
  });

  el.querySelector('#ad-fleteros').addEventListener('click', (e) => {
    const b = e.target.closest('[data-uid]');
    if (!b) return;
    uidElegido = b.dataset.uid;
    fleteroAMano = true;
    pintarFleteros();
  });

  let agregando = false;
  el.querySelector('#ad-agregar').addEventListener('click', async () => {
    if (agregando) return;
    if (!elegido) {
      aviso('Primero buscá el cliente o la dirección');
      el.querySelector('#ad-dir').focus();
      return;
    }
    const desde = el.querySelector('#ad-desde').value;
    const hasta = el.querySelector('#ad-hasta').value;
    if (desde && hasta && desde >= hasta) {
      aviso('El horario “desde” tiene que ser antes que el de cierre');
      return;
    }
    // Destino repetido: el mismo cliente (o la misma dirección) ya pendiente en la vuelta
    const repetido = repetidoEnVuelta(vuelta, elegido);
    if (repetido) {
      const deQuien = (fleterosDelEquipo(equipo).find((x) => x.uid === repetido.fleteroUid) || {}).nombre;
      const ok = await confirmar({
        titulo: `${repetido.nombre} ya está en la vuelta`,
        texto: `Está pendiente${deQuien ? ` en la vuelta de ${deQuien}` : ''} como ${repetido.tipo === 'entrega' ? 'entrega' : 'retiro'}. ¿Lo agregás igual?`,
        aceptar: 'Agregar igual'
      });
      if (!ok) return;
    }
    const uid = uidElegido || (activos[0] && activos[0].uid) || ctx.user.uid;
    const f = activos.find((x) => x.uid === uid);
    const nueva = {
      ...elegido,
      nombre: el.querySelector('#ad-nombre').value.trim() || elegido.direccion,
      tipo: tipoElegido(),
      desde,
      hasta,
      guia: el.querySelector('#ad-guia').value.trim(),
      contacto: el.querySelector('#ad-contacto').value.trim(),
      telefono: el.querySelector('#ad-tel').value.trim(),
      nota: el.querySelector('#ad-nota').value.trim(),
      urgente: el.querySelector('#ad-urgente').checked,
      ...bultosElegidos(),
      vehiculoMinimo: minimoElegido(),
      fleteroUid: uid
    };
    if (f && !puedeLlevar(nueva, f, vuelta)) {
      const ok = await confirmar({
        titulo: `${f.nombre}: ${motivoNoLleva(nueva, f, vuelta)}`,
        texto: '¿Se lo asignás igual?',
        aceptar: 'Asignar igual'
      });
      if (!ok) return;
      nueva.fleteroFijo = true;
    }
    agregando = true;
    hoja.cerrar();

    const r = await insertarEnRutas({ equipo, fecha, vuelta, nuevas: [nueva] });
    if (r.error) aviso(r.error);
    else aviso(r.ordenada ? `${nueva.nombre} quedó en la parada ${r.posiciones[nueva.id]}${f && varios ? ` de ${f.nombre}` : ''}` : `${nueva.nombre} sumado a la vuelta`);
  });

  el.querySelector('#ad-dir').focus();
}
