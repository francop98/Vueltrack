/* =========================================================
   Vueltrack — guía para quienes recién empiezan
   Se muestra sola la primera vez y queda en el menú.
   ========================================================= */
import { guardarUsuario } from './datos.js';
import { ICONOS, esc } from './ui.js';

const CLAVE = 'vueltrack_guia_vista';

function pasos(ctx) {
  const lista = [];
  const enEquipo = ctx.equipo.modo !== 'solo';
  const n = () => `${lista.length + 1}. `;
  if (ctx.organizador) {
    lista.push({
      icono: ICONOS.armar,
      titulo: `${n()}Prepará la salida`,
      texto:
        'Una vez por día, en Preparar: elegí Retiro o Entrega, cargá direcciones o tus clientes (los fijos se cargan con un toque), elegí quiénes salen y tocá “¡Vamos!”. También sirve para dejar listo otro día.'
    });
    lista.push({
      icono: ICONOS.equipo,
      titulo: `${n()}Ajustes de la vuelta`,
      texto:
        'En Equipo, “Cómo se calcula la vuelta”: si volvés al punto de salida, la demora por parada y la pausa del almuerzo. Valen para todos los días y se usan al ordenar o recalcular.'
    });
    lista.push({
      icono: ICONOS.inicio,
      titulo: `${n()}El resto del día, desde Inicio`,
      texto: `“Agregar destino”: elegís Retiro o Entrega y buscás el cliente por nombre o una dirección; con “Elegir de mis clientes” tildás uno o varios. Cada destino entra en la ruta de su fletero.${
        enEquipo
          ? ' En “Salen hoy” sumás un fletero y, tocándolo, le pasás destinos, cambiás su hora y punto de salida, su vehículo y carga de hoy, o lo sacás. Lo que el fletero asignado no puede llevar se marca en rojo.'
          : ''
      }`
    });
  }
  lista.push(
    {
      icono: ICONOS.navegar,
      titulo: `${n()}Salí a la calle`,
      texto:
        '“Toda la vuelta” abre el recorrido en Google Maps. En cada destino, “Buscar en Maps” te pregunta con qué app abrir (Google Maps, Waze o Mapas de Apple) y la podés dejar fija; se cambia en Mi perfil. También podés mandar un destino o el recorrido por WhatsApp.'
    },
    {
      icono: ICONOS.check,
      titulo: `${n()}Marcá cada destino`,
      texto:
        'Tocá Entregado o Retirado. Si no se pudo, contá qué pasó y elegí: más tarde hoy, otro fletero, otro día o dejarlo así. Podés sacar una foto o pedir la firma como comprobante.'
    }
  );
  if (ctx.fletero) {
    lista.push({
      icono: ICONOS.auto,
      titulo: `${n()}Tu vehículo al día`,
      texto: 'Cargá tu vehículo en el menú y te avisamos cuando se acerque la VTV, el seguro, la patente o el service.'
    });
  }
  lista.push({
    icono: ICONOS.menu,
    titulo: 'El menú',
    texto:
      'En el celular, con ☰ arriba a la izquierda; en la compu, a la izquierda de la pantalla. Ahí están Fleteros, Tipos de bultos, Equipo, tus datos, seguridad, esta guía y cómo escribirnos.'
  });
  return lista;
}

export function guiaVista(ctx) {
  try {
    if (localStorage.getItem(CLAVE) === 'si') return true;
  } catch (e) {
    /* sin almacenamiento */
  }
  return !!(ctx.usuario && ctx.usuario.guiaVista);
}

async function marcarVista(ctx) {
  try {
    localStorage.setItem(CLAVE, 'si');
  } catch (e) {
    /* sin almacenamiento */
  }
  if (!ctx.usuario.guiaVista) {
    ctx.usuario.guiaVista = true;
    await guardarUsuario(ctx.user.uid, { guiaVista: true }).catch(() => {});
  }
}

export function abrirGuia(ctx) {
  const lista = pasos(ctx);
  let actual = 0;
  const velo = document.createElement('div');
  velo.className = 'velo centrado';
  velo.innerHTML = `<div class="dialogo guia" role="dialog" aria-modal="true" aria-labelledby="guia-titulo"></div>`;
  const caja = velo.querySelector('.guia');

  const cerrar = async () => {
    velo.remove();
    await marcarVista(ctx);
  };

  function pintar() {
    const p = lista[actual];
    const ultimo = actual === lista.length - 1;
    caja.innerHTML = `
      <span class="guia-icono">${p.icono}</span>
      <h2 id="guia-titulo">${esc(p.titulo)}</h2>
      <p>${esc(p.texto)}</p>
      <div class="guia-puntos" aria-hidden="true">${lista.map((_, i) => `<span class="${i === actual ? 'activo' : ''}"></span>`).join('')}</div>
      <div class="botonera">
        ${actual > 0 ? '<button type="button" class="btn" data-g="atras">Anterior</button>' : '<button type="button" class="btn" data-g="saltar">Saltar</button>'}
        <button type="button" class="btn btn-primario" data-g="${ultimo ? 'fin' : 'siguiente'}">${ultimo ? 'Empezar' : 'Siguiente'}</button>
      </div>
      <span class="texto-tenue centrado-texto">${actual + 1} de ${lista.length}</span>`;
    caja.querySelector('[data-g="siguiente"], [data-g="fin"]').focus();
  }

  velo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const g = b.dataset.g;
    if (g === 'siguiente') actual++;
    if (g === 'atras') actual--;
    if (g === 'saltar' || g === 'fin') {
      cerrar();
      return;
    }
    pintar();
  });

  document.body.appendChild(velo);
  pintar();
}
