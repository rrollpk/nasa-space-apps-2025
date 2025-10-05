#!/usr/bin/env node
/**
 * Script para Windows/Node que:
 * 1. Comprueba si el backend (FastAPI) responde en http://127.0.0.1:8000/health
 * 2. Si no responde, lanza uvicorn usando el intérprete del venv (website/.venv)
 * 3. Espera a que /health devuelva 200
 * 4. Lanza el frontend (react-scripts start)
 *
 * Notas:
 * - Se asume que ya existe website/.venv con dependencias instaladas.
 * - Para simplificar, sólo soporta puerto 8000 (personalizar si hace falta).
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

const BACKEND_URL = 'http://127.0.0.1:8000/health';
const VENV_PY = path.join(__dirname, '..', '.venv', 'Scripts', 'python.exe');
let backendStartedByMe = false;

function checkHealth(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(BACKEND_URL, (res) => {
      if (res.statusCode === 200) {
        res.resume();
        resolve(true);
      } else {
        res.resume();
        resolve(false);
      }
    });
    req.on('error', () => resolve(false));
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(false); });
  });
}

async function waitForHealth(retries = 20, delay = 500) {
  for (let i = 0; i < retries; i++) {
    if (await checkHealth()) return true;
    await new Promise(r => setTimeout(r, delay));
  }
  return false;
}

async function ensureBackend() {
  const healthy = await checkHealth();
  if (healthy) {
    console.log('[dev:auto] Backend ya está arriba.');
    return;
  }
  console.log('[dev:auto] Backend no responde, arrancando uvicorn...');
  backendStartedByMe = true;
  // Lanzamos con ALERT_DEV=1 para no enviar emails reales
  const env = { ...process.env, ALERT_DEV: '1' };
  const backendProc = spawn(VENV_PY, ['-m', 'uvicorn', 'alert-server.main:app', '--host', '127.0.0.1', '--port', '8000'], {
    cwd: path.join(__dirname, '..', '..'), // raíz del repo
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  backendProc.stdout.on('data', d => {
    const line = d.toString();
    if (line.includes('Uvicorn running')) console.log('[dev:auto] Backend en marcha.');
    process.stdout.write('[backend] ' + line);
  });
  backendProc.stderr.on('data', d => process.stderr.write('[backend-err] ' + d.toString()));
  backendProc.on('exit', (code) => {
    if (backendStartedByMe) console.log('[dev:auto] Backend salió con código', code);
  });
  const ok = await waitForHealth();
  if (!ok) {
    console.error('[dev:auto] No se pudo verificar /health tras iniciar backend. Abortando.');
    process.exit(1);
  }
}

async function startFrontend() {
  console.log('[dev:auto] Iniciando frontend...');
  const env = { ...process.env };
  const projectRoot = path.join(__dirname, '..');
  const isWin = process.platform === 'win32';
  // Usar npm run start para mayor compatibilidad en Windows (shell requerido)
  const cmd = isWin ? 'npm.cmd' : 'npm';
  const args = ['run', 'start'];
  console.log('[dev:auto] Ejecutando:', cmd, args.join(' '));
  const fe = spawn(cmd, args, {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
    shell: false
  });
  fe.on('error', (err) => {
    console.error('[dev:auto] Error lanzando frontend:', err.message);
  });
  fe.on('exit', (code) => {
    console.log('[dev:auto] Frontend terminó con código', code);
    process.exit(code || 0);
  });
}

(async () => {
  try {
    await ensureBackend();
    await startFrontend();
  } catch (e) {
    console.error('[dev:auto] Error general:', e);
    process.exit(1);
  }
})();
