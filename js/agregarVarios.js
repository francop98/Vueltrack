/* =========================================================
   Vueltrack — agregar desde Inicio (con la vuelta ya en la calle)
   "Agregar destino" abre un menú:
     - Un destino (búsqueda o un cliente, con todos sus datos)
     - Varios clientes de una (tildando)
     - Pegar varias direcciones (de un WhatsApp, un Excel o un correo)
   Los destinos nuevos se asignan al fletero que corresponde (habitual,
   zona, vehículo y carga) y, si la vuelta ya estaba ordenada, entran en
   su ruta donde menos desvío agregan.
   ========================================================= */
import { escucharClientes, fleterosDelEquipo } from './datos.js';
import { paradaNueva, paradaDesdeCliente, paradaHecha } from './vuelta.js';
import { activosDelDia, asignarPendientes } from './asignar.js';
import { abrirAgregarDestino, insertarEnRutas } from './agregarDestino.js';
import { buscarDirecciones } from './rutas.js';
import { htmlTipo, conectarTipo } from './tipoParada.js';
import { ICONOS, esc, abrirHoja, aviso, botonCargando, ordenarAlfa } from './ui.js';

const ICONO_LISTA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>';

/* Menú de "Agregar destino" */
export function abrirMenuAgregar({ ctx, fecha, vuelta }) {
  const hoja = abrirHoja({
    titulo: 'Agregar',
    html: `
      <button type="button" class="opcion-lista" data-op="uno">${ICONOS.pin}<span><strong>Un destino</strong><span>Una dirección, un comercio o un cliente, con todos sus datos</span></span></button>
      <button type="button" class="opcion-lista" data-op="clientes">${ICONOS.clientes}<span><strong>Varios clientes</strong><span>Tildás los que van y se suman todos juntos</span></span></button>
      <button type="button" class="opcion-lista" data-op="pegar">${ICONO_LISTA}<span><strong>Pegar varias direcciones</strong><span>Copiadas de un WhatsApp, un Excel o un correo</span></span></button>`
  });
  hoja.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-op]');
    if (!b) return;
    hoja.cerrar();
    if (b.dataset.op === 'uno') abrirAgregarDestino({ ctx, fecha, vuelta });
    else if (b.dataset.op === 'clientes') abrirVariosClientes({ ctx, fecha, vuelta });
    else abrirPegar({ ctx, fecha, vuelta });
  });
}

/* Suma destinos nuevos: les asigna fletero y los mete en las rutas */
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

/* ---------- Varios clientes ---------- */
export function abrirVariosClientes({ ctx, fecha, vuelta }) {
  let clientes = [];
  const elegidos = new Set();
  const pendientes = new Set(((vuelta && vuelta.paradas) || []).filter((p) => !paradaHecha(p)).map((p) => p.clienteId).filter(Boolean));
  let cortar = null;
  const hoja = abrirHoja({
    titulo: 'Varios clientes',
    html: `
      ${htmlTipo('vc-tipo', 'retiro', '¿Qué son?')}
      <div class="campo"><label for="vc-buscar" class="solo-lector">Buscar cliente</label><input id="vc-buscar" placeholder="Buscar por nombre o dirección" autocomplete="off"></div>
      <div class="lista lista-clientes-hoja" id="vc-lista"><p class="texto-tenue">Cargando clientes…</p></div>
      <button type="button" class="btn btn-primario" id="vc-agregar" disabled>Elegí uno o más clientes</button>`,
    alCerrar: () => cortar && cortar()
  });
  const el = hoja.el;
  const tipo = conectarTipo(el, 'vc-tipo', { tipo: 'retiro' });
  const normal = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pintar = () => {
    const q = normal(el.querySelector('#vc-buscar').value.trim());
    const visibles = clientes.filter((c) => !q || normal(c.nombre).includes(q) || normal(c.direccion).includes(q));
    el.querySelector('#vc-lista').innerHTML = !clientes.length
      ? '<p class="texto-tenue">Todavía no cargaste clientes. Se cargan en la sección Clientes.</p>'
      : visibles
          .map(
            (c) => `
        <label class="fila casilla-fila" for="vc-${esc(c.id)}">
          <input type="checkbox" id="vc-${esc(c.id)}" data-id="${esc(c.id)}" ${elegidos.has(c.id) ? 'checked' : ''}>
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto">${esc(String(c.nombre).toUpperCase())}</span>
            <span class="fila-detalle">${pendientes.has(c.id) ? 'Ya está en la vuelta · ' : ''}${esc(c.direccion)}</span>
          </span>
        </label>`
          )
          .join('') || '<p class="texto-tenue">No hay clientes con ese nombre.</p>';
  };
  const pintarBoton = () => {
    const b = el.querySelector('#vc-agregar');
    b.disabled = !elegidos.size;
    b.textContent = elegidos.size ? `Sumar ${elegidos.size} ${elegidos.size === 1 ? 'cliente' : 'clientes'} a la vuelta` : 'Elegí uno o más clientes';
  };
  cortar = escucharClientes(ctx.equipo.id, (lista) => {
    clientes = ordenarAlfa(lista);
    pintar();
  });
  el.querySelector('#vc-buscar').addEventListener('input', pintar);
  el.querySelector('#vc-lista').addEventListener('change', (e) => {
    const c = e.target.closest('[data-id]');
    if (!c) return;
    if (c.checked) elegidos.add(c.dataset.id);
    else elegidos.delete(c.dataset.id);
    pintarBoton();
  });
  let sumando = false;
  el.querySelector('#vc-agregar').addEventListener('click', async () => {
    if (sumando || !elegidos.size) return;
    sumando = true;
    const nuevas = clientes.filter((c) => elegidos.has(c.id)).map((c) => ({ ...paradaDesdeCliente(c), tipo: tipo() }));
    hoja.cerrar();
    await sumarDestinos({ ctx, fecha, vuelta, nuevas });
  });
}

/* ---------- Pegar varias direcciones ---------- */
export function abrirPegar({ ctx, fecha, vuelta }) {
  const hoja = abrirHoja({
    titulo: 'Pegar varias direcciones',
    html: `
      ${htmlTipo('pg-tipo', 'retiro', '¿Qué son?')}
      <p class="texto-tenue">Una dirección o lugar por renglón. Podés copiarlas de un WhatsApp, un Excel o un correo.</p>
      <div class="campo">
        <label for="pg-texto">Direcciones</label>
        <textarea id="pg-texto" rows="7" placeholder="Ej.:&#10;Chiclana 765&#10;Alsina 120&#10;Cooperativa Obrera Villa Mitre"></textarea>
      </div>
      <div class="lista oculto" id="pg-resultado"></div>
      <button type="button" class="btn btn-primario" id="pg-buscar">Buscar direcciones</button>
      <button type="button" class="btn btn-primario oculto" id="pg-agregar"></button>`
  });
  const el = hoja.el;
  const tipo = conectarTipo(el, 'pg-tipo', {
    tipo: 'retiro',
    alCambiar: () => pintarAgregar()
  });
  let encontradas = [];
  const pintarAgregar = () => {
    const b = el.querySelector('#pg-agregar');
    b.classList.toggle('oculto', !encontradas.length);
    const n = encontradas.length;
    b.textContent = `Sumar ${n} ${tipo() === 'entrega' ? (n === 1 ? 'entrega' : 'entregas') : n === 1 ? 'retiro' : 'retiros'} a la vuelta`;
  };
  el.querySelector('#pg-buscar').addEventListener('click', async (e) => {
    const boton = e.currentTarget;
    const lineas = el
      .querySelector('#pg-texto')
      .value.split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-•*]+|\d+[.)])\s*/, '').trim())
      .filter((l) => l.length > 2)
      .slice(0, 48);
    if (!lineas.length) {
      aviso('Pegá al menos una dirección');
      return;
    }
    const original = boton.innerHTML;
    botonCargando(boton, true);
    boton.innerHTML = '<span class="girando" aria-hidden="true"></span> Buscando…';
    encontradas = [];
    const filas = [];
    for (const linea of lineas) {
      let r = null;
      try {
        r = (await buscarDirecciones(linea, ctx.equipo.base))[0] || null;
      } catch (err) {
        r = null;
      }
      if (r) encontradas.push({ linea, r });
      filas.push(`
        <div class="fila">
          <span class="numero ${r ? 'ok' : 'no'}">${r ? ICONOS.check : '!'}</span>
          <span class="fila-cuerpo">
            <span class="fila-titulo-texto">${esc(linea)}</span>
            <span class="fila-detalle">${r ? esc(r.direccion || r.nombre) : 'No la encontramos: cargala con "Un destino"'}</span>
          </span>
        </div>`);
      el.querySelector('#pg-resultado').innerHTML = filas.join('');
      el.querySelector('#pg-resultado').classList.remove('oculto');
    }
    botonCargando(boton, false, original);
    pintarAgregar();
  });
  let sumando = false;
  el.querySelector('#pg-agregar').addEventListener('click', async () => {
    if (sumando || !encontradas.length) return;
    sumando = true;
    const nuevas = encontradas.map(({ linea, r }) =>
      paradaNueva({ nombre: r.nombre || linea, direccion: r.direccion || r.nombre || linea, lat: r.lat, lng: r.lng, tipo: tipo() })
    );
    hoja.cerrar();
    await sumarDestinos({ ctx, fecha, vuelta, nuevas });
  });
}

