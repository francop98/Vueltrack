/* =========================================================
   Vueltrack — Retiro o Entrega
   Un solo selector grande, igual en todas las pantallas:
   Retiro (azul, flecha hacia arriba: se sube al vehículo)
   Entrega (verde, flecha hacia abajo: se baja del vehículo)
   ========================================================= */
import { esc } from './ui.js';

const CLAVE = 'vueltrack_tipo';

export const FLECHAS = {
  retiro:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  entrega:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>'
};

export const nombreTipo = (tipo) => (tipo === 'entrega' ? 'Entrega' : 'Retiro');
export const tipoValido = (tipo) => (tipo === 'entrega' ? 'entrega' : 'retiro');

/* Último tipo elegido en Armar (se recuerda en este celular) */
export function tipoRecordado() {
  try {
    return tipoValido(localStorage.getItem(CLAVE));
  } catch (e) {
    return 'retiro';
  }
}

function recordarTipo(tipo) {
  try {
    localStorage.setItem(CLAVE, tipo);
  } catch (e) {
    /* sin almacenamiento: no pasa nada */
  }
}

/* Selector grande de dos botones */
export function htmlTipo(id, tipo = 'retiro', titulo = '') {
  const actual = tipoValido(tipo);
  return `
    <div class="campo">
      ${titulo ? `<span class="etiqueta-campo">${esc(titulo)}</span>` : ''}
      <div class="selector-tipo" id="${esc(id)}" role="group" aria-label="Retiro o entrega">
        ${['retiro', 'entrega']
          .map(
            (t) =>
              `<button type="button" class="tipo-${t} ${t === actual ? 'activo' : ''}" data-tipo="${t}" aria-pressed="${t === actual}">${FLECHAS[t]}${nombreTipo(t)}</button>`
          )
          .join('')}
      </div>
    </div>`;
}

/**
 * Conecta el selector. Devuelve una función que da el tipo elegido.
 * recordar: guarda la elección para la próxima vez (Armar).
 */
export function conectarTipo(raiz, id, { tipo = 'retiro', alCambiar = null, recordar = false } = {}) {
  let actual = tipoValido(tipo);
  const caja = raiz.querySelector(`#${id}`);
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (!b) return;
    actual = b.dataset.tipo;
    caja.querySelectorAll('[data-tipo]').forEach((x) => {
      x.classList.toggle('activo', x === b);
      x.setAttribute('aria-pressed', x === b);
    });
    if (recordar) recordarTipo(actual);
    if (alCambiar) alCambiar(actual);
  });
  return () => actual;
}

/* Etiqueta de color para listas (tocable si se pasa dataAttr) */
export function etiquetaTipo(p, dataAttr = '') {
  const t = tipoValido(p.tipo);
  const contenido = `${FLECHAS[t]}${nombreTipo(t)}`;
  if (!dataAttr) return `<span class="etiqueta-tipo tipo-${t}">${contenido}</span>`;
  return `<button type="button" class="etiqueta-tipo tipo-${t}" ${dataAttr}="${esc(p.id)}" aria-label="${nombreTipo(t)} de ${esc(p.nombre)}. Tocá para cambiar a ${t === 'retiro' ? 'entrega' : 'retiro'}">${contenido}</button>`;
}
