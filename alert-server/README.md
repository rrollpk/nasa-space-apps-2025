## Alert Server

FastAPI micro‑servicio para suscripciones y envío de alertas por email.

### 1. Variables de entorno / .env

Puedes copiar `.env.example` a `.env` y rellenar:

```
ALERT_SMTP_HOST=smtp.servidor.com
ALERT_SMTP_PORT=587
ALERT_SMTP_USER=usuario@example.com
ALERT_SMTP_PASS=contraseña_o_app_password
ALERT_FROM=usuario@example.com
ALERT_SMTP_SECURE=starttls   # starttls | ssl | none
ALERT_ADMIN_TOKEN=tokenOpcional123
# ALERT_DEV=1  # descomentar para modo desarrollo (NO envía correos)
```

Si `ALERT_DEV` está definido, se guarda la suscripción pero NO se envía correo real.

### 2. Instalación

```
pip install -r requirements.txt
```

### 3. Ejecución

```
uvicorn main:app --reload --port 8000
```

Con `.env` presente las variables se cargan automáticamente (usa python-dotenv).

### 4. Endpoints

| Método | Ruta        | Body ejemplo                               | Descripción |
|--------|-------------|--------------------------------------------|-------------|
| POST   | /subscribe  | `{ "email": "user@example.com" }`         | Suscribe y envía email de confirmación |
| GET    | /health     | —                                          | Estado y número de suscriptores |
| POST   | /trigger    | `{ "subject":"Alerta", "body":"Texto"}` | Envía alerta a todos (requiere `X-Admin-Token` si se definió `ALERT_ADMIN_TOKEN`) |

### 5. Enviar alerta manual (curl)

```
curl -X POST http://localhost:8000/trigger \
  -H "Content-Type: application/json" \
  -H "X-Admin-Token: tokenOpcional123" \
  -d '{"subject":"Prueba","body":"Esto es una prueba"}'
```

### 6. PowerShell (ejemplo set variables sesión actual)

```powershell
$env:ALERT_SMTP_HOST="smtp.gmail.com"
$env:ALERT_SMTP_PORT="587"
$env:ALERT_SMTP_USER="tu_usuario@gmail.com"
$env:ALERT_SMTP_PASS="app_password"
$env:ALERT_FROM="tu_usuario@gmail.com"
$env:ALERT_SMTP_SECURE="starttls"
$env:ALERT_ADMIN_TOKEN="tokenOpcional123"
uvicorn main:app --reload --port 8000
```

### 7. Errores comunes

| Mensaje | Causa | Solución |
|---------|-------|----------|
| Missing SMTP env vars | Falta alguna variable obligatoria | Completar .env / export variables |
| Saved but failed to send email | Credenciales o puerto incorrecto | Revisar host, puerto, modo TLS |
| 401 Invalid admin token | Token no coincide | Ajustar `X-Admin-Token` o variable |
| 400 No subscribers to notify | Aún no hay suscriptores | Llamar antes a `/subscribe` |

### 8. Desarrollo

Define `ALERT_DEV=1` para probar flujo sin enviar correos reales.

