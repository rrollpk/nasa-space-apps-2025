#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

function analyze(file){
  const p = path.resolve(process.cwd(), file);
  if(!fs.existsSync(p)) { console.log(file+': NO EXISTE'); return; }
  const stat = fs.statSync(p);
  if(stat.size === 0){ console.log(file+': tamaño 0 bytes (VACIO)'); return; }
  try{
    const raw = fs.readFileSync(p,'utf-8');
    const gj = JSON.parse(raw);
    if(gj.type !== 'FeatureCollection'){ console.log(file+': tipo='+gj.type+' (no FeatureCollection)'); return; }
    console.log(file+': features='+ (Array.isArray(gj.features)?gj.features.length:'(features no es array)') + ', size=' + (stat.size/1024/1024).toFixed(2)+'MB');
  }catch(e){
    console.log(file+': ERROR parseando JSON -> '+e.message);
  }
}

['./public/data/municipalities.geojson','./public/data/municipalities.json','./public/data/municipios-simplified.geojson','./public/data/municipios.geojson'].forEach(analyze);
