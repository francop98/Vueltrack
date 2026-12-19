/* =========================================================
   Vueltrack — sumar un fletero en el día y pasarle destinos
   Desde Inicio, para cuando "de la nada" sale otro fletero:
   1) Sumar fletero: uno del equipo que hoy no salía, o uno nuevo.
   2) Tocando un fletero de "Salen hoy": pasarle destinos o "No sale hoy"
      (sus pendientes se reparten entre los demás).
   3) Pasar varios: se tildan los destinos pendientes de los demás
      y se le pasan todos juntos. La app ya tilda los que le quedan
      por zona. Si la vuelta estaba ordenada, se recalcula la ruta
      del que recibe y la de los que le pasaron destinos.
   ========================================================= */
import { guardarVuelta, obtenerVuelta, fleterosDelEquipo, agregarFleteroSinApp, actualizarEquipo, actualizarMiembro, parchearParadas, diferencias } from './datos.js';
import { crearBuscador, htmlBuscador } from './buscador.js';
import { paradaHecha } from './vuelta.js';
import { activosDelDia, redistribuirPorZona, asignarPendientes } from './asignar.js';
import { puedeLlevar, motivoNoLleva, editarQueLleva } from './cargas.js';
import { reordenarFletero, mensajeError } from './ordenar.js';
import { etiquetaTipo } from './tipoParada.js';
import { esc, abrirHoja, aviso, confirmar, botonCargando, fechaISO, horaAhora } from './ui.js';

// Los fleteros "solo por un día" cuentan únicamente ese día
const delDia = (equipo, fecha) => fleterosDelEquipo(equipo).filter((f) => !f.temporal || f.temporal === fecha);

/* ---------- 1. Sumar fletero ----------
   Se elige uno del equipo o se carga uno nuevo, y se dice de dónde y a qué hora sale hoy.
   - Sale desde: queda guardado como su punto de salida (para hoy y los próximos días).
   - Hora: solo para la vuelta de ese día (vuelta.salidaDe[uid]). */
export function abrirSumarFletero({ ctx, fecha, vuelta, alSumar }) {
  const equipo = ctx.equipo;
  const salen = activosDelDia(vuelta, delDia(equipo, fecha));
  const uidsSalen = new Set(salen.map((f) => f.uid));
  const libres = delDia(equipo, fecha).filter((f) => !uidsSalen.has(f.uid));
  const solo = equipo.modo === 'solo';
  let elegido = null; // uid de un fletero del equipo; null = uno nuevo
  let baseNueva = null; // { direccion, lat, lng } si se eligió otro punto de salida

  const hoja = abrirHoja({
    titulo: 'Sumar fletero hoy',
    html: `
      ${
        libres.length
          ? `<span class="etiqueta-campo">De tu equipo</span>
        <div class="chips" id="sf-libres">${libres
          .map(
            (f) =>
              `<button type="button" class="chip" data-uid="${esc(f.uid)}" aria-pressed="false"><i class="punto" style="background:${esc(f.color)}"></i>${esc(f.nombre)}${f.externo ? ' (sin app)' : ''}</button>`
          )
          .join('')}<button type="button" class="chip punteado activo" data-uid="" aria-pressed="true">+ Uno nuevo</button></div>`
          : ''
      }
      <div class="seccion" id="sf-nuevo">
        ${
          solo
            ? `<div class="campo"><label for="sf-equipo">Nombre de tu equipo o empresa</label>
          <input id="sf-equipo" placeholder="Ej.: Transportes del Sur">
          <span class="texto-tenue">Al sumar fleteros pasás a trabajar en equipo.</span></div>`
            : ''
        }
        <div class="grilla-2 siempre">
          <div class="campo"><label for="sf-nombre">Nombre</label><input id="sf-nombre" placeholder="Nombre del fletero" autocomplete="off"></div>
          <div class="campo"><label for="sf-tel">Celular (opcional)</label><input id="sf-tel" type="tel" inputmode="tel" placeholder="Celular"></div>
        </div>
        <label class="interruptor tarjeta" for="sf-frecuente">
          <span><strong>Fletero frecuente</strong><br><span class="texto-tenue">Queda guardado para los próximos días. Si no, es solo por hoy.</span></span>
          <input type="checkbox" id="sf-frecuente">
        </label>
      </div>
      <div class="tarjeta seccion">
        ${htmlBuscador('sf-base', 'Sale desde', 'Dirección o lugar de salida')}
        <span class="texto-tenue" id="sf-base-actual"></span>
        <div class="campo"><label for="sf-hora">Hora de salida</label>
          <span class="fila-boton"><input type="time" id="sf-hora" class="input input-hora" value="${fecha === fechaISO() ? horaAhora() : (equipo.ajustes && equipo.ajustes.salida) || '08:00'}"><button type="button" class="chip" id="sf-ahora">Ahora</button></span>
        </div>
      </div>
      <button type="button" class="btn btn-primario" id="sf-sumar">Sumar y elegir sus destinos</button>`
  });
  const el = hoja.el;
  let listo = false;

  // Punto de salida actual del elegido (o el del equipo)
  const pintarBase = () => {
    const m = elegido && equipo.miembros && equipo.miembros[elegido];
    const actual = baseNueva || (m && m.base) || null;
    el.querySelector('#sf-base-actual').textContent = baseNueva
      ? ''
      : actual
        ? `Ahora: ${actual.direccion}. Buscá otra si hoy sale de otro lado.`
        : `Si no elegís, sale del punto del equipo${equipo.base ? ` (${equipo.base.direccion})` : ''}.`;
  };
  crearBuscador(el.querySelector('#sf-base'), {
    foco: () => equipo.base,
    alElegir: (r) => {
      baseNueva = { direccion: r.nombre ? [r.nombre, r.direccion].filter(Boolean).join(' · ') : r.direccion, lat: r.lat, lng: r.lng };
      el.querySelector('#sf-base').value = baseNueva.direccion;
      pintarBase();
    }
  });
  pintarBase();
  el.querySelector('#sf-ahora').addEventListener('click', () => {
    el.querySelector('#sf-hora').value = horaAhora();
  });

  const caja = el.querySelector('#sf-libres');
  if (caja) {
    caja.addEventListener('click', (e) => {
      const b = e.target.closest('[data-uid]');
      if (!b) return;
      elegido = b.dataset.uid || null;
      caja.querySelectorAll('[data-uid]').forEach((x) => {
        x.classList.toggle('activo', x === b);
        x.setAttribute('aria-pressed', x === b);
      });
      el.querySelector('#sf-nuevo').classList.toggle('oculto', !!elegido);
      pintarBase();
    });
  }

  const sumar = async (uid, nombre) => {
    const hora = el.querySelector('#sf-hora').value;
    if (baseNueva) await actualizarMiembro(equipo.id, uid, { base: baseNueva });
    // Sale hoy junto con los que ya salían, a su hora
    const uids = [...new Set([...salen.map((f) => f.uid), uid])];
    const cambios = { activos: uids };
    if (hora) cambios.salidaDe = { ...((vuelta && vuelta.salidaDe) || {}), [uid]: hora };
    await guardarVuelta(equipo.id, fecha, cambios);
    hoja.cerrar();
    aviso(`${nombre} sale hoy${hora ? ` a las ${hora}` : ''}`);
    if (alSumar) alSumar(uid);
  };

  el.querySelector('#sf-sumar').addEventListener('click', async () => {
    if (listo) return;
    if (elegido) {
      listo = true;
      const f = libres.find((x) => x.uid === elegido);
      try {
        await sumar(f.uid, f.nombre);
      } catch (err) {
        listo = false;
        aviso('No se pudo sumar. Revisá la conexión.');
      }
      return;
    }
    const nombre = el.querySelector('#sf-nombre').value.trim();
    if (!nombre) {
      aviso(libres.length ? 'Elegí uno del equipo o escribí el nombre del nuevo' : 'Escribí el nombre del fletero');
      el.querySelector('#sf-nombre').focus();
      return;
    }
    if (solo && !el.querySelector('#sf-equipo').value.trim()) {
      aviso('Escribí el nombre de tu equipo o empresa');
      el.querySelector('#sf-equipo').focus();
      return;
    }
    listo = true;
    try {
      if (solo) {
        const nombreEquipo = el.querySelector('#sf-equipo').value.trim();
        await actualizarEquipo(equipo.id, { modo: 'equipo', nombre: nombreEquipo });
        equipo.modo = 'equipo';
        equipo.nombre = nombreEquipo;
      }
      const uid = await agregarFleteroSinApp(equipo, {
        nombre,
        telefono: el.querySelector('#sf-tel').value.trim(),
        frecuente: el.querySelector('#sf-frecuente').checked,
        fecha
      });
      await sumar(uid, nombre);
    } catch (err) {
      listo = false;
      aviso('No se pudo sumar. Revisá la conexión.');
    }
  });
}

/* ---------- 2. Pasar varios destinos a un fletero ---------- */
export function abrirPasarVarios({ ctx, fecha, vuelta, hacia = null, nombreNuevo = '' }) {
  const equipo = ctx.equipo;
  const fleteros = delDia(equipo, fecha);
  let salen = activosDelDia(vuelta, fleteros);
  // El que se acaba de sumar puede no estar todavía en la vuelta que tenemos en memoria
  if (hacia && !salen.some((f) => f.uid === hacia)) {
    const f = fleteros.find((x) => x.uid === hacia);
    if (f) salen = [...salen, f];
  }
  if (salen.length < 2) {
    aviso('Primero sumá otro fletero');
    return;
  }
  let destino = hacia || salen[0].uid;
  const elegidos = new Set();
  const pendientes = () => ((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p) && p.fleteroUid !== destino);

  // Sugerencia: los que le tocarían por zona si se dividiera de nuevo entre todos los que salen
  const sugerir = () => {
    elegidos.clear();
    const repartidas = redistribuirPorZona((vuelta && vuelta.paradas) || [], salen, vuelta);
    const nuevoDuenio = new Map(repartidas.map((p) => [p.id, p.fleteroUid]));
    pendientes().forEach((p) => {
      if (nuevoDuenio.get(p.id) === destino) elegidos.add(p.id);
    });
  };

  const fDestino = () => salen.find((f) => f.uid === destino);
  const hoja = abrirHoja({
    titulo: nombreNuevo ? `¿Qué se lleva ${nombreNuevo}?` : 'Pasar destinos a otro fletero',
    html: `
      <div class="campo"><span class="etiqueta-campo">Pasar a</span><div class="chips" id="pv-destino"></div></div>
      <div class="fila-titulo">
        <span class="texto-tenue" id="pv-ayuda"></span>
        <button type="button" class="link" id="pv-ninguno">Destildar todo</button>
      </div>
      <div class="seccion" id="pv-lista"></div>
      <button type="button" class="btn btn-primario btn-grande" id="pv-pasar"></button>`
  });
  const el = hoja.el;

  const pintar = () => {
    el.querySelector('#pv-destino').innerHTML = salen
      .map(
        (f) =>
          `<button type="button" class="chip ${f.uid === destino ? 'activo' : ''}" data-destino="${esc(f.uid)}" aria-pressed="${f.uid === destino}"><i class="punto" style="background:${esc(f.color)}"></i>${esc(f.nombre)}</button>`
      )
      .join('');
    const lista = pendientes();
    const porFletero = salen.filter((f) => f.uid !== destino).map((f) => ({ f, paradas: lista.filter((p) => p.fleteroUid === f.uid).sort((a, b) => (a.orden || 0) - (b.orden || 0)) }));
    const sinFletero = lista.filter((p) => !salen.some((f) => f.uid === p.fleteroUid));
    if (sinFletero.length) porFletero.push({ f: { nombre: 'Sin fletero', color: 'var(--tenue)' }, paradas: sinFletero });
    const destinoF = fDestino();
    el.querySelector('#pv-lista').innerHTML =
      porFletero
        .filter((g) => g.paradas.length)
        .map(
          (g) => `
        <span class="letra-grupo"><i class="punto" style="background:${esc(g.f.color)}"></i> ${esc(g.f.nombre)} · ${g.paradas.length} pendientes</span>
        <div class="lista">${g.paradas
          .map((p) => {
            const apto = !destinoF || puedeLlevar(p, destinoF, vuelta);
            return `
          <label class="fila casilla-fila" for="pv-${esc(p.id)}">
            <input type="checkbox" id="pv-${esc(p.id)}" data-id="${esc(p.id)}" ${elegidos.has(p.id) ? 'checked' : ''}>
            <span class="fila-cuerpo">
              <span class="fila-titulo-texto">${esc(p.nombre)}</span>
              <span class="fila-detalle">${esc(p.direccion)}${apto ? '' : ` · <span class="aviso-carga">${esc(motivoNoLleva(p, destinoF, vuelta))}</span>`}</span>
            </span>
            ${etiquetaTipo(p)}
          </label>`;
          })
          .join('')}</div>`
        )
        .join('') || '<p class="texto-tenue">Los demás no tienen destinos pendientes. Lo que agregues con "Agregar destino" se lo podés asignar.</p>';
    el.querySelector('#pv-ayuda').textContent = lista.length ? 'Ya tildamos los que le quedan por zona. Cambiá lo que quieras.' : '';
    el.querySelector('#pv-ninguno').classList.toggle('oculto', !elegidos.size);
    pintarBoton();
  };
  const pintarBoton = () => {
    const b = el.querySelector('#pv-pasar');
    const f = fDestino();
    b.textContent = elegidos.size
      ? `Pasar ${elegidos.size} ${elegidos.size === 1 ? 'destino' : 'destinos'} a ${f ? f.nombre : ''}`
      : nombreNuevo
        ? `Listo, sale sin destinos por ahora`
        : 'Tildá los destinos a pasar';
    b.disabled = !elegidos.size && !nombreNuevo;
  };

  el.querySelector('#pv-destino').addEventListener('click', (e) => {
    const b = e.target.closest('[data-destino]');
    if (!b) return;
    destino = b.dataset.destino;
    sugerir();
    pintar();
  });
  el.querySelector('#pv-lista').addEventListener('change', (e) => {
    const c = e.target.closest('[data-id]');
    if (!c) return;
    if (c.checked) elegidos.add(c.dataset.id);
    else elegidos.delete(c.dataset.id);
    el.querySelector('#pv-ninguno').classList.toggle('oculto', !elegidos.size);
    pintarBoton();
  });
  el.querySelector('#pv-ninguno').addEventListener('click', () => {
    elegidos.clear();
    pintar();
  });

  let pasando = false;
  el.querySelector('#pv-pasar').addEventListener('click', async (e) => {
    if (pasando) return;
    if (!elegidos.size) {
      hoja.cerrar();
      return;
    }
    const f = fDestino();
    const noPuede = pendientes().filter((p) => elegidos.has(p.id) && f && !puedeLlevar(p, f, vuelta));
    if (noPuede.length) {
      const ok = await confirmar({
        titulo: `${f.nombre} no puede llevar ${noPuede.length === 1 ? noPuede[0].nombre : `${noPuede.length} de los destinos`}`,
        texto: `${motivoNoLleva(noPuede[0], f, vuelta)}. ¿Se los pasás igual?`,
        aceptar: 'Pasar igual'
      });
      if (!ok) return;
    }
    pasando = true;
    const boton = e.currentTarget;
    const original = boton.innerHTML;
    botonCargando(boton, true);
    try {
      await pasarDestinos({ equipo, fecha, vuelta, ids: [...elegidos], uid: destino, fijos: new Set(noPuede.map((p) => p.id)) });
      hoja.cerrar();
    } catch (err) {
      pasando = false;
      botonCargando(boton, false, original);
      aviso('No se pudo pasar. Revisá la conexión.');
    }
  });

  sugerir();
  pintar();
}

/* Mueve los destinos y, si la vuelta estaba ordenada, recalcula las rutas tocadas */
async function pasarDestinos({ equipo, fecha, vuelta, ids, uid, fijos }) {
  const mover = new Set(ids);
  // Un retiro y su entrega viajan juntos
  (vuelta.paradas || []).forEach((p) => {
    if (paradaHecha(p)) return;
    if (mover.has(p.id) && p.entregaId) mover.add(p.entregaId);
    if (p.entregaId && mover.has(p.entregaId)) mover.add(p.id);
  });
  const anteriores = new Set();
  const paradas = (vuelta.paradas || []).map((p) => {
    if (!mover.has(p.id) || paradaHecha(p)) return p;
    if (p.fleteroUid && p.fleteroUid !== uid) anteriores.add(p.fleteroUid);
    const movida = { ...p, fleteroUid: uid, llegada: null };
    if (fijos.has(p.id)) movida.fleteroFijo = true;
    else delete movida.fleteroFijo;
    return movida;
  });
  const nombre = (fleterosDelEquipo(equipo).find((f) => f.uid === uid) || {}).nombre || 'el fletero';
  const activos = [...new Set([...((vuelta.activos && vuelta.activos.length ? vuelta.activos : activosDelDia(vuelta, delDia(equipo, fecha)).map((f) => f.uid))), uid])];
  await parchearParadas(equipo.id, fecha, diferencias(vuelta.paradas, paradas));
  await guardarVuelta(equipo.id, fecha, { activos });
  if (!vuelta.ordenada) {
    aviso(`${mover.size === 1 ? '1 destino pasó' : `${mover.size} destinos pasaron`} a ${nombre}`);
    return;
  }
  aviso(`Pasaron a ${nombre}. Recalculando las rutas…`);
  try {
    // El que recibe: el orden más conveniente desde donde está ahora
    let actual = (await obtenerVuelta(equipo.id, fecha)) || { ...vuelta, paradas };
    await reordenarFletero({ equipo, fecha, vuelta: actual, uid, orden: (equipo.ajustes || {}).orden || 'optimo' });
    // Los que pasaron destinos: mismo orden, sin esos destinos
    for (const otro of anteriores) {
      actual = await obtenerVuelta(equipo.id, fecha);
      if (!actual) break;
      const orden = (actual.paradas || [])
        .filter((p) => p.fleteroUid === otro)
        .sort((a, b) => (a.orden || 0) - (b.orden || 0))
        .map((p) => p.id);
      await reordenarFletero({ equipo, fecha, vuelta: actual, uid: otro, orden: 'manual', ordenManual: orden });
    }
    aviso(`Listo: ${nombre} tiene su vuelta ordenada`);
  } catch (err) {
    aviso(`Los destinos ya pasaron a ${nombre}, pero no se pudieron recalcular los horarios. ${mensajeError(err)}`);
  }
}

/* ---------- Opciones de un fletero que sale hoy ---------- */
export function abrirOpcionesFletero({ ctx, fecha, vuelta, uid }) {
  const equipo = ctx.equipo;
  const salen = activosDelDia(vuelta, delDia(equipo, fecha));
  const f = salen.find((x) => x.uid === uid) || delDia(equipo, fecha).find((x) => x.uid === uid);
  if (!f) return;
  const pendientes = ((vuelta && vuelta.paradas) || []).filter((p) => p.fleteroUid === uid && !paradaHecha(p));
  const otros = salen.filter((x) => x.uid !== uid);
  const hoja = abrirHoja({
    titulo: f.nombre,
    html: `
      <p class="texto-tenue">${pendientes.length ? `Le ${pendientes.length === 1 ? 'queda 1 destino' : `quedan ${pendientes.length} destinos`} hoy.` : 'No tiene destinos pendientes hoy.'}</p>
      ${otros.length ? '<button type="button" class="opcion-lista" data-op="pasar"><span><strong>Pasarle destinos</strong><span>Tildás los de los demás que se lleva</span></span></button>' : ''}
      <button type="button" class="opcion-lista" data-op="salida"><span><strong>Hora y punto de salida</strong><span>${esc(textoSalida(equipo, vuelta, uid))}</span></span></button>
      <button type="button" class="opcion-lista" data-op="carga"><span><strong>Vehículo y carga de hoy</strong><span>En qué sale y qué mercadería no lleva</span></span></button>
      <button type="button" class="btn btn-peligro" data-op="sacar">No sale hoy</button>
      <span class="texto-tenue">${
        pendientes.length && otros.length
          ? 'Sus destinos pendientes se reparten por zona entre los demás. Lo que ya hizo queda en el historial.'
          : 'Se saca de la vuelta de hoy. No se borra del equipo.'
      }</span>`
  });
  hoja.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-op]');
    if (!b) return;
    if (b.dataset.op === 'pasar') {
      hoja.cerrar();
      abrirPasarVarios({ ctx, fecha, vuelta, hacia: uid });
      return;
    }
    if (b.dataset.op === 'salida') {
      hoja.cerrar();
      editarSalida({ ctx, fecha, vuelta, fletero: f });
      return;
    }
    if (b.dataset.op === 'carga') {
      hoja.cerrar();
      editarCargaDelDia({ equipo, fecha, vuelta, fletero: f });
      return;
    }
    if (!otros.length) {
      aviso('Es el único que sale hoy: primero sumá a otro para que se lleve sus destinos');
      return;
    }
    const ok = await confirmar({
      titulo: `¿${f.nombre} no sale hoy?`,
      texto: pendientes.length ? `Sus ${pendientes.length} destinos pendientes pasan a ${otros.map((x) => x.nombre).join(' y ')}.` : 'Se saca de la vuelta de hoy.',
      aceptar: 'No sale hoy'
    });
    if (!ok) return;
    hoja.cerrar();
    try {
      await sacarDelDia({ equipo, fecha, vuelta, uid, otros, nombre: f.nombre });
    } catch (err) {
      aviso('No se pudo sacar. Revisá la conexión.');
    }
  });
}

/* Saca a un fletero de la vuelta del día: sus pendientes van a los demás (por zona) */
async function sacarDelDia({ equipo, fecha, vuelta, uid, otros, nombre }) {
  const base = ((vuelta && vuelta.paradas) || []).map((p) => {
    if (p.fleteroUid !== uid || paradaHecha(p)) return p;
    const libre = { ...p, fleteroUid: null, llegada: null };
    delete libre.fleteroFijo;
    return libre;
  });
  const { paradas } = otros.length ? asignarPendientes(base, otros, vuelta) : { paradas: base };
  const reciben = new Set(paradas.filter((p, i) => base[i].fleteroUid === null && p.fleteroUid).map((p) => p.fleteroUid));
  await parchearParadas(equipo.id, fecha, diferencias((vuelta && vuelta.paradas) || [], paradas));
  await guardarVuelta(equipo.id, fecha, { activos: otros.map((x) => x.uid) });
  if (!reciben.size || !vuelta.ordenada) {
    aviso(`${nombre} no sale hoy${reciben.size ? '. Sus destinos pasaron a los demás' : ''}`);
    return;
  }
  aviso(`${nombre} no sale hoy. Recalculando las rutas…`);
  try {
    for (const otro of reciben) {
      const actual = await obtenerVuelta(equipo.id, fecha);
      if (!actual) break;
      await reordenarFletero({ equipo, fecha, vuelta: actual, uid: otro, orden: (equipo.ajustes || {}).orden || 'optimo' });
    }
    aviso('Listo: rutas recalculadas');
  } catch (err) {
    aviso(`Los destinos ya pasaron, pero no se pudieron recalcular los horarios. ${mensajeError(err)}`);
  }
}

/* Texto corto: "Sale 14:30 desde Don Bosco 1200" */
function textoSalida(equipo, vuelta, uid) {
  const m = (equipo.miembros && equipo.miembros[uid]) || {};
  const hora = vuelta && vuelta.salidaDe && vuelta.salidaDe[uid];
  const desde = (m.base && m.base.direccion) || (equipo.base && `${equipo.base.direccion} (el del equipo)`) || 'sin punto de salida';
  return `${hora ? `Sale ${hora} desde ` : 'Sale desde '}${desde}`;
}

/* ---------- Hora y punto de salida de un fletero (hoy) ---------- */
export function editarSalida({ ctx, fecha, vuelta, fletero: f }) {
  const equipo = ctx.equipo;
  const m = (equipo.miembros && equipo.miembros[f.uid]) || {};
  let baseNueva = null;
  const hora = (vuelta && vuelta.salidaDe && vuelta.salidaDe[f.uid]) || (fecha === fechaISO() ? horaAhora() : '');
  const hoja = abrirHoja({
    titulo: `Salida de ${f.nombre}`,
    html: `
      ${htmlBuscador('es-base', 'Sale desde', 'Dirección o lugar de salida')}
      <span class="texto-tenue">Ahora: ${esc((m.base && m.base.direccion) || (equipo.base ? `el punto del equipo (${equipo.base.direccion})` : 'sin cargar'))}.</span>
      ${m.base ? '<button type="button" class="link" id="es-equipo">Que salga del punto del equipo</button>' : ''}
      <div class="campo"><label for="es-hora">Hora de salida (hoy)</label>
        <span class="fila-boton"><input type="time" id="es-hora" class="input input-hora" value="${esc(hora)}"><button type="button" class="chip" id="es-ahora">Ahora</button></span>
      </div>
      <button type="button" class="btn btn-primario" id="es-guardar">Guardar</button>`
  });
  const el = hoja.el;
  let alEquipo = false;
  crearBuscador(el.querySelector('#es-base'), {
    foco: () => equipo.base,
    alElegir: (r) => {
      baseNueva = { direccion: r.nombre ? [r.nombre, r.direccion].filter(Boolean).join(' · ') : r.direccion, lat: r.lat, lng: r.lng };
      el.querySelector('#es-base').value = baseNueva.direccion;
      alEquipo = false;
    }
  });
  const delEquipo = el.querySelector('#es-equipo');
  if (delEquipo)
    delEquipo.addEventListener('click', () => {
      alEquipo = true;
      baseNueva = null;
      el.querySelector('#es-base').value = 'Punto del equipo';
    });
  el.querySelector('#es-ahora').addEventListener('click', () => {
    el.querySelector('#es-hora').value = horaAhora();
  });
  let guardando = false;
  el.querySelector('#es-guardar').addEventListener('click', async () => {
    if (guardando) return;
    guardando = true;
    const nuevaHora = el.querySelector('#es-hora').value;
    try {
      if (baseNueva || alEquipo) await actualizarMiembro(equipo.id, f.uid, { base: alEquipo ? null : baseNueva });
      const cambioHora = nuevaHora && nuevaHora !== ((vuelta && vuelta.salidaDe && vuelta.salidaDe[f.uid]) || '');
      if (cambioHora) await guardarVuelta(equipo.id, fecha, { salidaDe: { ...((vuelta && vuelta.salidaDe) || {}), [f.uid]: nuevaHora } });
      hoja.cerrar();
      const tiene = ((vuelta && vuelta.paradas) || []).some((p) => p.fleteroUid === f.uid && !paradaHecha(p));
      if (!(vuelta && vuelta.ordenada && tiene && (baseNueva || alEquipo || cambioHora))) {
        aviso('Salida guardada');
        return;
      }
      // Recalcula sus horarios con la nueva salida, sin cambiarle el orden
      aviso('Salida guardada. Recalculando sus horarios…');
      await new Promise((r) => setTimeout(r, 300));
      const actual = await obtenerVuelta(equipo.id, fecha);
      const orden = (actual.paradas || [])
        .filter((p) => p.fleteroUid === f.uid)
        .sort((a, b) => (a.orden || 0) - (b.orden || 0))
        .map((p) => p.id);
      await reordenarFletero({ equipo: ctx.equipo, fecha, vuelta: actual, uid: f.uid, orden: 'manual', ordenManual: orden });
      aviso(`Listo: horarios de ${f.nombre} recalculados`);
    } catch (err) {
      guardando = false;
      aviso(`No se pudo guardar del todo. ${mensajeError(err)}`);
    }
  });
}

/* ---------- Vehículo y carga de hoy de un fletero ---------- */
export function editarCargaDelDia({ equipo, fecha, vuelta, fletero: f }) {
  editarQueLleva({
    equipo,
    fleteros: [f],
    vuelta,
    guardar: async (noLleva, habitual, vehiculos) => {
      const delDia = { ...((vuelta && vuelta.noLleva) || {}), ...noLleva };
      const vehiculoDia = { ...((vuelta && vuelta.vehiculoDia) || {}), ...vehiculos };
      await guardarVuelta(equipo.id, fecha, { noLleva: delDia, vehiculoDia });
      if (habitual) {
        const cambios = {};
        Object.entries(noLleva).forEach(([uid, lista]) => {
          cambios[`miembros.${uid}.noLleva`] = lista;
        });
        Object.entries(vehiculos).forEach(([uid, tipo]) => {
          if (tipo) cambios[`miembros.${uid}.gasto.tipo`] = tipo;
        });
        await actualizarEquipo(equipo.id, cambios);
      }
      const vueltaNueva = { ...(vuelta || {}), noLleva: delDia, vehiculoDia };
      const malas = ((vuelta && vuelta.paradas) || []).filter((p) => p.fleteroUid === f.uid && !paradaHecha(p) && !puedeLlevar(p, f, vueltaNueva));
      aviso(
        malas.length
          ? `${malas.length === 1 ? '1 destino de' : `${malas.length} destinos de`} ${f.nombre} ya no ${malas.length === 1 ? 'lo puede' : 'los puede'} llevar: quedan marcados en rojo para pasárselos a otro`
          : 'Guardado'
      );
    }
  });
}
