#!/usr/bin/env node
/**
 * Simplifica el GeoJSON de municipios para uso en el frontend.
 * Requisitos: npm i @turf/turf
 * Uso:
 *   node scripts/simplify-municipios.js --input old/spain_Municipality_level_3.geojson --output website/public/data/municipios.geojson --tolerance 0.005 --highQuality
 * Parámetros:
 *   --input       Ruta de entrada (GeoJSON grande)
 *   --output      Ruta destino
 *   --tolerance   Tolerancia simplificación en grados (0.001 ~ detalle alto, 0.01 ~ muy general)
 *   --highQuality Usa algoritmo más preciso (más lento) si se indica
 *   --minArea     Filtra polígonos muy pequeños (área en m²) (ej: 200000)
 *   --precision   Redondea coordenadas a N decimales (por defecto 5)
 */

const fs = require('fs');
const path = require('path');
const turf = require('@turf/turf');

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].replace(/^--/, '');
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      opts[key] = val;
    }
  }
  return opts;
}

(async function main(){
  const { input, output, tolerance = '0.005', highQuality=false, minArea='0', precision='5' } = parseArgs();
  if (!input || !output) {
    console.error('Faltan --input y/o --output');
    process.exit(1);
  }
  const inPath = path.resolve(input);
  const outPath = path.resolve(output);
  if (!fs.existsSync(inPath)) {
    console.error('No existe archivo de entrada:', inPath);
    process.exit(1);
  }
  console.log('Leyendo', inPath);
  const raw = fs.readFileSync(inPath, 'utf-8');
  let geojson;
  try { geojson = JSON.parse(raw); } catch(e) { console.error('GeoJSON inválido'); process.exit(1); }

  if (geojson.type !== 'FeatureCollection') {
    console.error('Se espera FeatureCollection en entrada');
    process.exit(1);
  }

  const tol = parseFloat(tolerance);
  const minA = parseFloat(minArea);
  const prec = parseInt(precision,10);

  const feats = [];
  let removedSmall = 0;
  let originalVertices = 0;
  let simplifiedVertices = 0;

  for (const f of geojson.features) {
    if (!f.geometry) continue;
    // Contar vértices originales
    originalVertices += countVertices(f.geometry);
    let g = f.geometry;

    try {
      // Simplificar (usa Douglas-Peucker en grados)
      const simplified = turf.simplify({ type:'Feature', geometry:g, properties:{} }, { tolerance: tol, highQuality: !!highQuality, mutate: false });
      g = simplified.geometry;

      // Filtrar polígonos muy pequeños (en MultiPolygon iterar partes)
      if (minA > 0) {
        const area = turf.area({ type:'Feature', geometry:g });
        if (area < minA) { removedSmall++; continue; }
      }

      // Redondear coordenadas
      g = roundGeometry(g, prec);
      simplifiedVertices += countVertices(g);
      feats.push({ type:'Feature', properties: f.properties || {}, geometry:g });
    } catch(err) {
      console.warn('Error simplificando feature, se deja original', err.message);
      feats.push(f);
    }
  }

  const out = { type:'FeatureCollection', name: geojson.name || 'municipios', features: feats };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out));
  const originalSize = Buffer.byteLength(raw);
  const newSize = Buffer.byteLength(JSON.stringify(out));
  console.log('--- Resumen ---');
  console.log('Features originales:', geojson.features.length);
  console.log('Features finales   :', feats.length, '(removidos pequeños:', removedSmall + ')');
  console.log('Vertices originales:', originalVertices);
  console.log('Vertices simplificados:', simplifiedVertices);
  console.log('Reducción vertices :', ((1 - simplifiedVertices / originalVertices) * 100).toFixed(2) + '%');
  console.log('Tamaño original    :', (originalSize/1024/1024).toFixed(2),'MB');
  console.log('Tamaño nuevo       :', (newSize/1024/1024).toFixed(2),'MB');
  console.log('Reducción tamaño   :', ((1 - newSize / originalSize) * 100).toFixed(2) + '%');
  console.log('Salida escrita en  :', outPath);
})();

function countVertices(geometry) {
  if (!geometry) return 0;
  const { type, coordinates } = geometry;
  if (type === 'Polygon') return coordinates.reduce((a,r)=>a+r.length,0);
  if (type === 'MultiPolygon') return coordinates.reduce((a,p)=> a + p.reduce((b,r)=>b+r.length,0),0);
  if (type === 'MultiLineString') return coordinates.reduce((a,r)=>a+r.length,0);
  if (type === 'LineString') return coordinates.length;
  if (type === 'Point') return 1;
  if (type === 'MultiPoint') return coordinates.length;
  return 0;
}

function roundGeometry(geometry, precision) {
  const factor = Math.pow(10, precision);
  const roundCoord = (c) => Math.round(c * factor)/factor;
  function roundCoords(coords) {
    if (typeof coords[0] === 'number') {
      return [ roundCoord(coords[0]), roundCoord(coords[1]) ];
    }
    return coords.map(roundCoords);
  }
  return { ...geometry, coordinates: roundCoords(geometry.coordinates) };
}
