import os
import json
import time
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
import smtplib
from email.message import EmailMessage
from typing import List, Optional
import traceback
import sys

try:
    # Optional .env loading
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass

app = FastAPI()

# Allow CORS for local development (adjust origins for production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SUBS_FILE = os.path.join(os.path.dirname(__file__), 'subscriptions.json')

class SubscribeRequest(BaseModel):
    email: EmailStr
    municipio: str | None = None

class TriggerRequest(BaseModel):
    subject: str
    body: str

class CalimaCheckRequest(BaseModel):
    """Request body for automatic calima (dust) alert check.
    Either send max_pm25 directly or a list of values (pm25_values) from which
    the server will compute the max.
    Optional metadata: top_municipio (string) to include in email.
    """
    max_pm25: float | None = Field(default=None, description="Pre-computed maximum PM2.5 concentration")
    pm25_values: list[float] | None = Field(default=None, description="List of PM2.5 values to evaluate")
    top_municipio: str | None = Field(default=None, description="Municipality with highest value (optional)")
    predicted: bool | None = Field(default=None, description="If True, indicates forecast rather than observed")


def load_subscriptions():
    subs_raw = []
    if os.path.exists(SUBS_FILE):
        with open(SUBS_FILE, 'r', encoding='utf-8') as f:
            try:
                subs_raw = json.load(f)
            except Exception:
                subs_raw = []
    subs_norm = []
    if isinstance(subs_raw, list):
        for item in subs_raw:
            if isinstance(item, str):
                subs_norm.append({'email': item, 'municipio': None})
            elif isinstance(item, dict) and 'email' in item:
                subs_norm.append({'email': item['email'], 'municipio': item.get('municipio')})
    return subs_norm

def save_subscriptions(subs: list[dict]):
    with open(SUBS_FILE, 'w', encoding='utf-8') as f:
        json.dump(subs, f, indent=2)

def save_subscription(email: str, municipio: str | None):
    subs = load_subscriptions()
    found = False
    for s in subs:
        if s['email'].lower() == email.lower():
            # Update municipio if newly provided
            if municipio:
                s['municipio'] = municipio
            found = True
            break
    if not found:
        subs.append({'email': email, 'municipio': municipio})
    save_subscriptions(subs)


def _smtp_config():
    host = os.getenv('ALERT_SMTP_HOST')
    port = int(os.getenv('ALERT_SMTP_PORT', '587'))
    user = os.getenv('ALERT_SMTP_USER')
    password = os.getenv('ALERT_SMTP_PASS')
    from_addr = os.getenv('ALERT_FROM')
    secure_mode = os.getenv('ALERT_SMTP_SECURE', 'starttls').lower()  # starttls | ssl | none
    missing = [k for k,v in {
        'ALERT_SMTP_HOST':host,
        'ALERT_SMTP_USER':user,
        'ALERT_SMTP_PASS':password,
        'ALERT_FROM':from_addr
    }.items() if not v]
    if missing:
        raise RuntimeError(f"Missing SMTP env vars: {', '.join(missing)}")
    return host, port, user, password, from_addr, secure_mode

def send_email(to_list: List[str], subject: str, body: str):
    host, port, user, password, from_addr, secure = _smtp_config()
    msg = EmailMessage()
    msg['Subject'] = subject
    msg['From'] = from_addr
    msg['To'] = ', '.join(to_list)
    msg.set_content(body)

    if secure == 'ssl' or port == 465:
        with smtplib.SMTP_SSL(host, port) as server:
            server.login(user, password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(host, port) as server:
            if secure == 'starttls':
                server.starttls()
            server.login(user, password)
            server.send_message(msg)

def send_confirmation_email(to_email: str):
    # Customized confirmation to reflect upcoming calima alert context.
    subject = '#WEATHER ALERT'
    body = (
        'Calima (Saharan dust) is expected to arrive within the next 24 hours.\n'
        'Please stay informed and take necessary precautions.'
    )
    send_email([to_email], subject, body)


# ------------------------------------------------------------
# Calima (Dust / High PM2.5) automatic alert support
# ------------------------------------------------------------
CALIMA_THRESHOLD = float(os.getenv('CALIMA_THRESHOLD', '50'))
CALIMA_COOLDOWN_SECONDS = int(os.getenv('CALIMA_COOLDOWN_SECONDS', '1800'))  # default 30 min
_last_calima_alert_ts: float | None = None

def _calima_should_fire(now: float) -> bool:
    global _last_calima_alert_ts
    if _last_calima_alert_ts is None:
        return True
    return (now - _last_calima_alert_ts) >= CALIMA_COOLDOWN_SECONDS

def _mark_calima_alert(now: float):
    global _last_calima_alert_ts
    _last_calima_alert_ts = now

def send_calima_alert(to_list: list[str], max_value: float, municipio: str | None, predicted: bool | None):
    qualifier = 'Forecast' if predicted else 'Observed'
    subject = f"Dust (Calima) Alert: PM2.5 {max_value:.1f} μg/m³ exceeds {CALIMA_THRESHOLD:.0f}"
    location_line = f"Location: {municipio}" if municipio else ""
    body = (
        f"{qualifier} PM2.5 concentration has exceeded the configured calima threshold.\n\n"
        f"Maximum value: {max_value:.1f} μg/m³\n"
        f"Threshold: {CALIMA_THRESHOLD:.1f} μg/m³\n"
        f"{location_line}\n\n"
        "Recommended actions:\n"
        " - Consider limiting outdoor activities.\n"
        " - Use protective masks if sensitive to particulate matter.\n"
        " - Monitor official health advisories.\n\n"
        "This alert was automatically generated by the Haze Guard system."
    )
    if os.getenv('ALERT_DEV'):
        # In dev mode do not actually send to avoid spamming
        return {"dev": True, "subject": subject, "body": body}
    send_email(to_list, subject, body)
    return {"dev": False, "subject": subject}


@app.post('/subscribe')
async def subscribe(req: SubscribeRequest):
    email = req.email
    municipio = (req.municipio or '').strip() or None
    try:
        save_subscription(email, municipio)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    # If ALERT_DEV is set, skip sending emails (useful for local development)
    if os.getenv('ALERT_DEV'):
        return {"status": "ok", "email": email, "note": "dev mode - email not sent"}

    try:
        send_confirmation_email(email)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Saved but failed to send email: {e}")

    return {"status": "ok", "email": email}


@app.get('/health')
async def health():
    subs = load_subscriptions()
    return {"status":"ok","subscriptions": len(subs)}

@app.post('/trigger')
async def trigger(req: TriggerRequest, x_admin_token: Optional[str] = Header(None)):
    # Simple auth via env token
    required = os.getenv('ALERT_ADMIN_TOKEN')
    if required and x_admin_token != required:
        raise HTTPException(status_code=401, detail='Invalid admin token')
    # Load subscriptions
    subs_dicts = load_subscriptions()
    emails = [s['email'] for s in subs_dicts]
    if not emails:
        raise HTTPException(status_code=400, detail='No subscribers to notify')
    if os.getenv('ALERT_DEV'):
        return {"status":"ok","notified": len(emails), "dev": True}
    try:
        send_email(emails, req.subject, req.body)
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed sending alert: {e}")
    return {"status":"ok","notified": len(emails)}


@app.post('/calima/check')
async def calima_check(req: CalimaCheckRequest, x_admin_token: Optional[str] = Header(None)):
    """Check PM2.5 values and send a dust (calima) alert email if max exceeds threshold.

    Auth: Uses same X-Admin-Token header (optional) as /trigger if ALERT_ADMIN_TOKEN is set.
    Cooldown: Won't send again until CALIMA_COOLDOWN_SECONDS have passed.
    Provide either max_pm25 or pm25_values; if both are provided pm25_values takes precedence.
    """
    required = os.getenv('ALERT_ADMIN_TOKEN')
    if required and x_admin_token != required:
        raise HTTPException(status_code=401, detail='Invalid admin token')

    # Derive max value
    max_value = None
    if req.pm25_values:
        filtered = [v for v in req.pm25_values if isinstance(v, (int, float)) and v is not None]
        if filtered:
            max_value = max(filtered)
    if max_value is None and req.max_pm25 is not None:
        max_value = req.max_pm25
    if max_value is None:
        raise HTTPException(status_code=400, detail='No PM2.5 values provided')

    # Load subscribers
    subs_dicts = load_subscriptions()
    if not subs_dicts:
        return {"status":"no-subscribers", "max_pm25": max_value}

    exceeded = max_value >= CALIMA_THRESHOLD
    now = time.time()
    if not exceeded:
        return {"status":"below-threshold", "max_pm25": max_value, "threshold": CALIMA_THRESHOLD}
    if not _calima_should_fire(now):
        return {"status":"cooldown", "max_pm25": max_value, "threshold": CALIMA_THRESHOLD}

    try:
        target = subs_dicts
        if req.top_municipio:
            tm_norm = req.top_municipio.lower()
            scoped = [s for s in subs_dicts if (s.get('municipio') or '').lower() == tm_norm]
            if scoped:
                target = scoped
        emails = [s['email'] for s in target]
        if not emails:
            return {"status": "no-subscribers-for-municipio", "municipio": req.top_municipio, "max_pm25": max_value}
        send_meta = send_calima_alert(emails, max_value, req.top_municipio, req.predicted)
        _mark_calima_alert(now)
        return {"status":"alert-sent", "notified": len(emails), "scoped": bool(req.top_municipio), "max_pm25": max_value, "threshold": CALIMA_THRESHOLD, **send_meta}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Failed sending calima alert: {e}")


if __name__ == '__main__':
    # Allow: python main.py  [host] [port]
    try:
        import uvicorn  # type: ignore
    except ImportError:
        print('[alert-server] uvicorn not installed. Install with: pip install uvicorn', file=sys.stderr)
        sys.exit(1)
    host = sys.argv[1] if len(sys.argv) > 1 else os.getenv('ALERT_HOST', '0.0.0.0')
    port = int(sys.argv[2]) if len(sys.argv) > 2 else int(os.getenv('ALERT_PORT', '8000'))
    dev = os.getenv('ALERT_DEV')
    if dev:
        print(f'[alert-server] DEV mode ON (emails suppressed). Starting on http://{host}:{port}')
    uvicorn.run('main:app', host=host, port=port, reload=bool(os.getenv('ALERT_RELOAD', '1') == '1'))
