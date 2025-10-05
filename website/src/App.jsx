import { useState, useEffect, useRef } from "react";
import MapView from "./components/MapView";
import Filters from "./components/Filters";

export default function App() {
  console.log('[App] Loaded build version stamp:', 'tabs-v2-demo-sim');
  const [data, setData] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [selectedMunicipio, setSelectedMunicipio] = useState("");
  const [municipiosListado, setMunicipiosListado] = useState([]);
  const [activeTab, setActiveTab] = useState("map"); // 👈 controla el tab activo
  const [alertHealth, setAlertHealth] = useState({ status: 'unknown', subscriptions: 0, lastError: null });
  const healthTimerRef = useRef(null);
  const [showSubscribe, setShowSubscribe] = useState(false);
  const [subMunicipio, setSubMunicipio] = useState(() => window.localStorage.getItem('subscription_municipio') || '');
  const [subEmail, setSubEmail] = useState('');
  const [subLoading, setSubLoading] = useState(false);
  const [subMunicipioQuery, setSubMunicipioQuery] = useState('');
  const [subMunicipioOpen, setSubMunicipioOpen] = useState(false);
  const municipiosForSelect = municipiosListado.length ? municipiosListado : Array.from(new Set(data.map(d=>d.municipio).filter(Boolean))).sort();

  // Cargar datos (estaba mal antes usando useState en vez de useEffect, por eso no se veían partículas)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        // Primero intentar dataset grande con series para animación
        const big = await fetch('/data/spain.json');
        if (big.ok) {
          const bigJson = await big.json();
          if (!cancelled && Array.isArray(bigJson) && bigJson.length) {
            setData(bigJson);
            setFiltered(bigJson);
            return; // listo
          }
        }
      } catch(_) { /* ignorar y caer a mock */ }
      try {
        const resp = await fetch('/data/mock.json');
        if (!resp.ok) return;
        const json = await resp.json();
        if (!cancelled && Array.isArray(json)) {
          setData(json);
          setFiltered(json);
        }
      } catch(e) {
        console.warn('[App] Error cargando datos mock:', e);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  // Poll alert server health every 20s
  useEffect(() => {
    const base = (process.env.REACT_APP_ALERT_BASE_URL || 'http://localhost:8000').replace(/\/$/, '');
    let cancelled = false;
    async function poll() {
      try {
        const res = await fetch(base + '/health', { cache: 'no-store' });
        if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
        const j = await res.json();
        if (!cancelled) setAlertHealth({ status: 'ok', subscriptions: j.subscriptions ?? 0, lastError: null });
      } catch (e) {
        if (!cancelled) setAlertHealth(h => ({ ...h, status: 'down', lastError: e.message }));
      } finally {
        if (!cancelled) healthTimerRef.current = setTimeout(poll, 20000);
      }
    }
    poll();
    return () => { cancelled = true; if (healthTimerRef.current) clearTimeout(healthTimerRef.current); };
  }, []);

  const handleFilter = (municipio) => {
    setSelectedMunicipio(municipio || "");
    if (!municipio) setFiltered(data);
    else setFiltered(data.filter((d) => d.municipio === municipio));
  };

  const mapTab = (
    <div className="w-full">
      <MapView
        data={filtered}
        focusMunicipio={selectedMunicipio}
        onMunicipioSelect={(name) => {
          setSelectedMunicipio(name);
          if (!name) {
            setFiltered(data);
          } else {
            setFiltered(data.filter(d => d.municipio === name));
          }
        }}
        onMunicipiosList={(names) => {
          if (Array.isArray(names) && names.length) {
            setMunicipiosListado(names);
          }
        }}
      />
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 flex flex-col">
      <div className="container mx-auto p-4 max-w-4xl w-full">
        {/* Título principal arriba */}
  <h1 className="text-3xl font-extrabold mb-6 text-blue-900 drop-shadow">Haze Guard Visualizator</h1>
        {/* Barra combinada: alert status + subscribe (izq) / filtro municipios (der) */}
        <div className="flex flex-col md:flex-row md:items-center gap-4 mb-6">
          <div className="flex items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] ${alertHealth.status==='ok' ? 'bg-green-100 border-green-400 text-green-700' : alertHealth.status==='down' ? 'bg-red-100 border-red-400 text-red-700' : 'bg-gray-100 border-gray-300 text-gray-600'}`}> 
              <span className={`w-2 h-2 rounded-full ${alertHealth.status==='ok' ? 'bg-green-500 animate-pulse' : alertHealth.status==='down' ? 'bg-red-500' : 'bg-gray-400'}`}></span>
              {alertHealth.status==='ok' ? `AlertSrv OK (${alertHealth.subscriptions})` : alertHealth.status==='down' ? 'AlertSrv DOWN' : 'AlertSrv ...'}
            </span>
            {alertHealth.lastError && (
              <button
                onClick={() => alert('Último error health: ' + alertHealth.lastError)}
                className="text-red-600 underline"
              >info</button>
            )}
          </div>
          <div className="flex gap-3 relative">
            <button
              onClick={() => setShowSubscribe(s => !s)}
              className="bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-4 rounded-full shadow-md"
            >
              {showSubscribe ? 'Close' : 'Set Alerts'}
            </button>
            {showSubscribe && (
              <div className="absolute z-[9999] top-full mt-2 left-0 w-80 bg-white border border-red-300 rounded-lg shadow-xl p-4 text-sm animate-fade-in">
                <h3 className="font-semibold text-red-600 mb-2">Subscribe to Calima Alerts</h3>
                <div className="mb-2">
                  <span className="text-gray-700 text-xs font-medium">Municipality (focus area)</span>
                  <div className="mt-1 relative">
                    <input
                      type="text"
                      value={subMunicipioQuery || subMunicipio}
                      placeholder={subMunicipio ? subMunicipio : 'Type to search...'}
                      onChange={e => { setSubMunicipioQuery(e.target.value); setSubMunicipioOpen(true); }}
                      onFocus={() => setSubMunicipioOpen(true)}
                      className="w-full border rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-red-400 pr-7"
                    />
                    { (subMunicipio || subMunicipioQuery) && (
                      <button
                        type="button"
                        onClick={() => { setSubMunicipio(''); setSubMunicipioQuery(''); window.localStorage.removeItem('subscription_municipio'); }}
                        className="absolute right-1 top-1 text-gray-400 hover:text-gray-600 text-xs px-1"
                      >✕</button>
                    )}
                    {subMunicipioOpen && (
                      <ul className="absolute z-[10000] left-0 right-0 max-h-56 overflow-auto bg-white border border-red-300 rounded-md shadow-lg mt-1 text-xs divide-y divide-gray-100">
                        {(() => {
                          const q = (subMunicipioQuery || '').toLowerCase();
                          const list = municipiosForSelect.filter(m => !q || m.toLowerCase().includes(q)).slice(0,300);
                          if (!list.length) return <li className="px-2 py-1 text-gray-400">No matches</li>;
                          return list.map(m => (
                            <li
                              key={m}
                              onMouseDown={e => { e.preventDefault(); setSubMunicipio(m); setSubMunicipioQuery(''); window.localStorage.setItem('subscription_municipio', m); setSubMunicipioOpen(false); }}
                              className={`px-2 py-1 cursor-pointer hover:bg-red-50 ${m===subMunicipio ? 'bg-red-100 font-semibold' : ''}`}
                            >{m}</li>
                          ));
                        })()}
                      </ul>
                    )}
                  </div>
                  {subMunicipio && <p className="mt-1 text-[10px] text-green-700">Selected: {subMunicipio}</p>}
                </div>
                <label className="block mb-3">
                  <span className="text-gray-700 text-xs font-medium">Email</span>
                  <input
                    type="email"
                    value={subEmail}
                    onChange={e => setSubEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full border rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </label>
                <div className="flex items-center justify-between gap-2">
                  <button
                    disabled={!subEmail || subLoading}
                    onClick={async () => {
                      if (!subEmail) return;
                      if (alertHealth.status !== 'ok') {
                        const proceed = window.confirm('Alert server not healthy ('+alertHealth.status+'). Attempt anyway?');
                        if (!proceed) return;
                      }
                      setSubLoading(true);
                      try {
                        const base = process.env.REACT_APP_ALERT_BASE_URL || 'http://localhost:8000';
                        const url = base.replace(/\/$/, '') + '/subscribe';
                        const res = await fetch(url, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email: subEmail, municipio: subMunicipio || null })
                        });
                        const json = await res.json().catch(()=>({}));
                        if (!res.ok) {
                          alert('Failed to subscribe: ' + (json.detail || res.status + ' ' + res.statusText));
                        } else {
                          alert('Subscribed! Calima alerts will target '+ (subMunicipio || 'your region') +'.');
                          setShowSubscribe(false);
                          setSubEmail('');
                        }
                      } catch (e) {
                        console.error('[Alert Subscribe] error', e);
                        alert('Network error: ' + e.message);
                      } finally {
                        setSubLoading(false);
                      }
                    }}
                    className={`flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold py-1.5 px-3 rounded ${(!subEmail || subLoading) ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    {subLoading ? 'Saving...' : 'Subscribe'}
                  </button>
                  <button
                    onClick={() => setShowSubscribe(false)}
                    className="px-3 py-1.5 rounded border text-gray-600 hover:bg-gray-100"
                  >Cancel</button>
                </div>
                <p className="mt-2 text-[10px] text-gray-500 leading-snug">We will email you if a forecasted PM2.5 calima &gt; 50 μg/m³ is detected in the next 24h for the selected municipality.</p>
              </div>
            )}
          </div>
          <div className="md:ml-auto md:flex md:justify-end">
            <Filters
              onChange={handleFilter}
              municipios={municipiosForSelect}
              value={selectedMunicipio}
            />
          </div>
          {/* Botón de disparo está en el tab Demo */}
    </div>

      {/* Filtro movido a barra combinada arriba */}

      {/* Barra de tabs */}
      <div className="flex gap-2 mb-6">
        <button
          className={`flex-1 py-2 rounded-t-lg transition-all duration-200 shadow-sm text-lg font-semibold focus:outline-none 
            ${activeTab === "map" ? "bg-white text-blue-700 border-b-4 border-blue-500" : "bg-blue-100 text-blue-500 hover:bg-white"}`}
          onClick={() => setActiveTab("map")}
        >
          Map
        </button>
        <button
          className={`flex-1 py-2 rounded-t-lg transition-all duration-200 shadow-sm text-lg font-semibold focus:outline-none 
            ${activeTab === "ai" ? "bg-white text-blue-700 border-b-4 border-blue-500" : "bg-blue-100 text-blue-500 hover:bg-white"}`}
          onClick={() => setActiveTab("ai")}
        >
          Demo
        </button>
      </div>
          

      {/* Contenido de cada tab */}
      <div className="bg-white rounded-b-lg shadow p-6 min-h-[350px]">
        {activeTab === "map" && mapTab}
        {activeTab === "ai" && (
          <div className="flex flex-col gap-4 items-center justify-start h-full">
            <div className="text-center max-w-xl">
              <h2 className="text-2xl font-bold mb-2 text-blue-700">Demo</h2>
              <p className="text-gray-600 mb-4">Herramientas de prueba para el sistema de alertas y futura simulación / IA.</p>
            </div>
            <button
              onClick={async () => {
                const subject = prompt('Alert subject', 'Air Quality Alert');
                if (!subject) return;
                const body = prompt('Alert body', 'PM2.5 levels exceed threshold');
                if (!body) return;
                if (alertHealth.status !== 'ok') {
                  const proceed = window.confirm('El servidor de alertas parece no estar disponible. ¿Forzar trigger?');
                  if (!proceed) return;
                }
                try {
                  const base = process.env.REACT_APP_ALERT_BASE_URL || 'http://localhost:8000';
                  const url = base.replace(/\/$/, '') + '/trigger';
                  const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': (window.localStorage.getItem('ALERT_ADMIN_TOKEN')||'') },
                    body: JSON.stringify({ subject, body })
                  });
                  const json = await res.json().catch(()=>({}));
                  if (!res.ok) {
                    alert('Failed trigger ('+url+'): ' + (json.detail || res.status + ' ' + res.statusText));
                  } else {
                    alert('Alert sent (or simulated in dev): ' + JSON.stringify(json));
                  }
                } catch (e) {
                  console.error('[Alert Trigger] Network/Fetch error', e);
                  alert('Trigger error: ' + e.message + '\nCheck server running at REACT_APP_ALERT_BASE_URL');
                }
              }}
              className="bg-orange-500 hover:bg-orange-600 text-white font-semibold py-2 px-5 rounded-full shadow-md"
            >
              Disparar Alerta
            </button>
            <button
              onClick={async () => {
                const base = process.env.REACT_APP_ALERT_BASE_URL || 'http://localhost:8000';
                const municipioDefault = window.localStorage.getItem('subscription_municipio') || (selectedMunicipio || '');
                let municipio = municipioDefault;
                if (!municipio) {
                  municipio = prompt('Municipio para simular calima (se usará para filtrar suscriptores)') || '';
                }
                if (!municipio) {
                  alert('Municipio requerido para la simulación.');
                  return;
                }
                const valStr = prompt('Valor PM2.5 simulado (≥50 dispara)', '80');
                if (!valStr) return;
                const value = parseFloat(valStr);
                if (isNaN(value)) {
                  alert('Número inválido.');
                  return;
                }
                try {
                  const url = base.replace(/\/$/, '') + '/calima/check';
                  const res = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': (window.localStorage.getItem('ALERT_ADMIN_TOKEN')||'') },
                    body: JSON.stringify({ max_pm25: value, top_municipio: municipio, predicted: true })
                  });
                  const json = await res.json().catch(()=>({}));
                  if (!res.ok) {
                    alert('Fallo simulación ('+url+'): ' + (json.detail || res.status + ' ' + res.statusText));
                  } else {
                    alert('Simulación calima respuesta: ' + JSON.stringify(json));
                  }
                } catch (e) {
                  console.error('[Calima Sim] error', e);
                  alert('Error simulación: ' + e.message);
                }
              }}
              className="bg-purple-600 hover:bg-purple-700 text-white font-semibold py-2 px-5 rounded-full shadow-md"
            >
              Simular Calima (24h)
            </button>
          </div>
        )}
      </div>
    </div>
    </div>
  );
}

