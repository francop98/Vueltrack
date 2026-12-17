/* =========================================================
   GET /api/localidades?nombre=...&provincia=...
   Sugerencias de localidades de Argentina.
   Se prueba en orden y se corta en el primero que encuentra:
     1. Georef (datos.gob.ar, oficial)
     2. Google Places (si está configurado)
     3. Nominatim (OpenStreetMap)
   Así, si Georef está caído o cambia, la búsqueda sigue andando.
   ========================================================= */
import { verificarUsuario, pedirGeoref, pedirNominatim, hayGoogle, pedirGoogle, responder } from './_comun.js';

function nombrePropio(texto) {
  return String(texto || '')
    .toLowerCase()
    .replace(/(^|[\s.(-])([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|Y)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
}

function sinTildes(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/* "Provincia de Buenos Aires" → "Buenos Aires"; "CABA" → nombre completo */
function limpiarProvincia(texto) {
  const p = String(texto || '').replace(/^provincia de(l)?\s+/i, '').trim();
  if (/^(caba|ciudad de buenos aires|autonomous city of buenos aires)$/i.test(p)) return 'Ciudad Autónoma de Buenos Aires';
  return p;
}

function mismaProvincia(a, b) {
  return !b || sinTildes(limpiarProvincia(a)) === sinTildes(limpiarProvincia(b));
}

/* ---------- 1. Georef ---------- */
async function deGeoref(nombre, provincia) {
  const parametros = { nombre, max: '8', campos: 'completo' };
  if (provincia) parametros.provincia = provincia;
  const datos = await pedirGeoref('localidades', parametros);
  return (datos.localidades || [])
    .filter((l) => l.centroide && Number.isFinite(l.centroide.lat) && Number.isFinite(l.centroide.lon))
    .map((l) => ({
      localidad: nombrePropio(l.nombre),
      partido: (l.departamento && l.departamento.nombre) || '',
      provincia: (l.provincia && l.provincia.nombre) || provincia,
      lat: l.centroide.lat,
      lng: l.centroide.lon
    }));
}

/* ---------- 2. Google Places (solo ciudades y pueblos) ---------- */
async function deGoogle(nombre, provincia) {
  const datos = await pedirGoogle('places:searchText', {
    metodo: 'POST',
    cuerpo: {
      textQuery: [nombre, provincia, 'Argentina'].filter(Boolean).join(', '),
      includedType: 'locality',
      strictTypeFiltering: true,
      languageCode: 'es',
      regionCode: 'ar',
      pageSize: 8
    },
    campos: 'places.displayName,places.location,places.addressComponents'
  });
  return (datos.places || [])
    .filter((p) => p.location)
    .map((p) => {
      const comp = p.addressComponents || [];
      const de = (tipo) => (comp.find((c) => (c.types || []).includes(tipo)) || {}).longText || '';
      if (de('country') && de('country') !== 'Argentina') return null;
      return {
        localidad: (p.displayName && p.displayName.text) || de('locality'),
        partido: de('administrative_area_level_2').replace(/^partido de\s+/i, ''),
        provincia: limpiarProvincia(de('administrative_area_level_1')),
        lat: p.location.latitude,
        lng: p.location.longitude
      };
    })
    .filter((l) => l && l.localidad && mismaProvincia(l.provincia, provincia));
}

/* ---------- 3. Nominatim ---------- */
const TIPOS_OSM = ['city', 'town', 'village', 'hamlet', 'suburb', 'municipality'];
async function deNominatim(nombre, provincia) {
  const lista = await pedirNominatim([nombre, provincia].filter(Boolean).join(', '), null);
  return (lista || [])
    .filter((n) => TIPOS_OSM.includes(n.addresstype || n.type))
    .map((n) => {
      const a = n.address || {};
      return {
        localidad: (n.namedetails && n.namedetails.name) || n.name || a.city || a.town || a.village || '',
        partido: (a.county || a.state_district || '').replace(/^partido de\s+/i, ''),
        provincia: limpiarProvincia(a.state || ''),
        lat: Number(n.lat),
        lng: Number(n.lon)
      };
    })
    .filter((l) => l.localidad && Number.isFinite(l.lat) && mismaProvincia(l.provincia, provincia));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return responder(res, 405, { error: 'metodo' });
  const uid = await verificarUsuario(req);
  if (!uid) return responder(res, 401, { error: 'sin-sesion' });

  const nombre = String(req.query.nombre || '').trim().slice(0, 80);
  const provincia = String(req.query.provincia || '').trim().slice(0, 80);
  if (nombre.length < 2) return responder(res, 200, { localidades: [] });

  const intentos = [['georef', deGeoref]];
  if (hayGoogle()) intentos.push(['google', deGoogle]);
  intentos.push(['nominatim', deNominatim]);

  let fallas = 0;
  for (const [fuente, buscar] of intentos) {
    try {
      const vistos = new Set();
      const localidades = (await buscar(nombre, provincia)).filter((l) => {
        const clave = sinTildes(`${l.localidad}|${l.partido}|${l.provincia}`);
        if (vistos.has(clave)) return false;
        vistos.add(clave);
        return true;
      });
      if (localidades.length) {
        console.log('[localidades]', JSON.stringify({ nombre, provincia, fuente, resultados: localidades.length }));
        return responder(res, 200, { localidades, fuente });
      }
      console.log('[localidades] sin resultados en', fuente, JSON.stringify({ nombre, provincia }));
    } catch (e) {
      fallas++;
      console.log('[localidades] falló', fuente, e.message, e.estado || '', JSON.stringify(e.detalle || '').slice(0, 200));
    }
  }
  if (fallas === intentos.length) return responder(res, 502, { error: 'localidades' });
  return responder(res, 200, { localidades: [] });
}
