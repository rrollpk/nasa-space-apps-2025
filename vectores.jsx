// Función para añadir vectores de PM2.5 a tu mapa existente
function addPM25VectorLayer(map, data) {
  const vectorLayer = L.layerGroup();
  
  // Función para obtener color según PM2.5
  function getPM25Color(value) {
    if (value < 5) return '#00e400';      // Bueno
    if (value < 10) return '#ffff00';     // Moderado
    if (value < 15) return '#ff7e00';     // Insalubre para sensibles
    if (value < 25) return '#ff0000';     // Insalubre
    if (value < 35) return '#8f3f97';     // Muy insalubre
    return '#7e0023';                     // Peligroso
  }
  
  // Procesar cada ubicación
  data.forEach(location => {
    const coords = location.coords;
    const hourlyData = location.open_meteo.hourly;
    const times = hourlyData.time;
    const pm25Values = hourlyData.pm2_5;
    
    // Crear vectores entre horas consecutivas
    for (let i = 0; i < times.length - 1; i++) {
      const currentPM25 = pm25Values[i];
      const nextPM25 = pm25Values[i + 1];
      const avgPM25 = (currentPM25 + nextPM25) / 2;
      
      // Calcular cambio en PM2.5
      const deltaPM25 = nextPM25 - currentPM25;
      
      // El vector apunta en dirección al cambio
      // Escalar el offset basado en el cambio (ajusta el factor según necesites)
      const scaleFactor = 0.01; // Ajusta esto para cambiar la longitud de las flechas
      const latOffset = deltaPM25 * scaleFactor;
      const lonOffset = deltaPM25 * scaleFactor * 0.5; // Componente horizontal
      
      const startPoint = [coords.lat, coords.lon];
      const endPoint = [coords.lat + latOffset, coords.lon + lonOffset];
      
      // Color basado en el promedio de PM2.5
      const color = getPM25Color(avgPM25);
      
      // Crear línea del vector
      const arrow = L.polyline([startPoint, endPoint], {
        color: color,
        weight: 3,
        opacity: 0.7
      });
      
      // Añadir punta de flecha
      const arrowHead = L.polylineDecorator(arrow, {
        patterns: [
          {
            offset: '100%',
            repeat: 0,
            symbol: L.Symbol.arrowHead({
              pixelSize: 10,
              polygon: false,
              pathOptions: {
                stroke: true,
                weight: 3,
                color: color,
                opacity: 0.7
              }
            })
          }
        ]
      });
      
      // Tooltip con información
      arrow.bindTooltip(`
        <strong>${location.poblacion}</strong><br>
        ${times[i]} → ${times[i + 1]}<br>
        PM2.5: ${currentPM25.toFixed(1)} → ${nextPM25.toFixed(1)} μg/m³<br>
        Δ: ${deltaPM25 > 0 ? '+' : ''}${deltaPM25.toFixed(1)}
      `);
      
      arrow.addTo(vectorLayer);
      arrowHead.addTo(vectorLayer);
    }
    
    // Añadir marcador en la posición base
    const avgPM25 = pm25Values.reduce((a, b) => a + b, 0) / pm25Values.length;
    L.circleMarker([coords.lat, coords.lon], {
      radius: 6,
      fillColor: getPM25Color(avgPM25),
      color: '#fff',
      weight: 2,
      opacity: 1,
      fillOpacity: 0.8
    })
    .bindPopup(`
      <strong>${location.poblacion}</strong><br>
      PM2.5 promedio: ${avgPM25.toFixed(1)} μg/m³
    `)
    .addTo(vectorLayer);
  });
  
  vectorLayer.addTo(map);
  return vectorLayer;
}

// Leyenda de colores PM2.5
function addPM25Legend(map) {
  const legend = L.control({ position: 'bottomright' });
  
  legend.onAdd = function() {
    const div = L.DomUtil.create('div', 'info legend');
    const grades = [0, 5, 10, 15, 25, 35];
    const labels = ['Bueno', 'Moderado', 'Insalubre (S)', 'Insalubre', 'Muy Insalubre', 'Peligroso'];
    const colors = ['#00e400', '#ffff00', '#ff7e00', '#ff0000', '#8f3f97', '#7e0023'];
    
    div.innerHTML = '<h4>PM2.5 (μg/m³)</h4>';
    
    for (let i = 0; i < grades.length; i++) {
      div.innerHTML +=
        '<i style="background:' + colors[i] + '; width: 18px; height: 18px; display: inline-block; margin-right: 8px;"></i> ' +
        grades[i] + (grades[i + 1] ? '–' + grades[i + 1] + '<br>' : '+');
    }
    
    div.style.background = 'white';
    div.style.padding = '10px';
    div.style.borderRadius = '5px';
    div.style.boxShadow = '0 0 15px rgba(0,0,0,0.2)';
    
    return div;
  };
  
  legend.addTo(map);
  return legend;
}

// USO:
// Asumiendo que ya tienes tu mapa: const map = L.map('map')...
// Y tu array de datos: const jsonData = [...]

// const vectorLayer = addPM25VectorLayer(map, jsonData);
// const legend = addPM25Legend(map);

// Para remover la capa:
// map.removeLayer(vectorLayer);