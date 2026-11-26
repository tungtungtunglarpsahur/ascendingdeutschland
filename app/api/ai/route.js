/* KI-Endpunkt für die App (GET = Status, POST = Analyse/Coach).
   Der Client schickt Gemini-Format ({ contents, json, model }) – hier wird es über das Vercel AI Gateway
   an das Modell weitergereicht. Auf Vercel braucht das keinen API-Key (OIDC-Token des Projekts).
   Fallback: GEMINI_API_KEY als Umgebungsvariable. */
import { getVercelOidcToken } from '@vercel/oidc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODEL = process.env.AI_MODEL || 'anthropic/claude-sonnet-5';
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const MAX_BODY = 9_000_000;
const MAX_IMAGES = 2;
const hits = new Map();

async function gatewayToken() {
  if (process.env.AI_GATEWAY_API_KEY) return process.env.AI_GATEWAY_API_KEY;
  try { return await getVercelOidcToken(); } catch (e) { return null; }
}
function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.get('host'); } catch (e) { return false; }
}
function rateLimited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 60_000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 12;
}
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

/* Gemini contents → OpenAI-kompatible messages (Text + bis zu 2 Bilder) */
function toMessages(contents, asJson) {
  const messages = [];
  if (asJson) messages.push({ role: 'system', content: 'Antworte ausschließlich mit gültigem JSON, ohne Markdown und ohne Text davor oder danach.' });
  let images = 0;
  for (const c of contents) {
    const role = c && c.role === 'model' ? 'assistant' : 'user', parts = [];
    for (const p of (c && c.parts) || []) {
      if (p && typeof p.text === 'string') parts.push({ type: 'text', text: p.text.slice(0, 60000) });
      else if (p && p.inline_data && images < MAX_IMAGES && /^image\/(jpeg|png|webp)$/.test(p.inline_data.mime_type || '') && typeof p.inline_data.data === 'string') {
        images++; parts.push({ type: 'image_url', image_url: { url: 'data:' + p.inline_data.mime_type + ';base64,' + p.inline_data.data } });
      }
    }
    if (!parts.length) continue;
    messages.push(role === 'assistant' ? { role, content: parts.map(x => x.text || '').join('\n') } : { role, content: parts });
  }
  return messages;
}

export async function GET() {
  const token = await gatewayToken();
  if (token) return json({ ok: true, provider: 'gateway', model: MODEL });
  if (process.env.GEMINI_API_KEY) return json({ ok: true, provider: 'gemini', model: GEMINI_MODEL });
  return json({ ok: false }, 503);
}

export async function POST(req) {
  if (!sameOrigin(req)) return json({ error: 'Fremde Herkunft' }, 403);
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) return json({ error: 'Zu viele Anfragen – kurz warten.' }, 429);
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json({ error: 'Anfrage zu groß' }, 413);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: 'Ungültiges JSON' }, 400); }
  const contents = Array.isArray(body && body.contents) ? body.contents.slice(-30) : null;
  if (!contents || !contents.length) return json({ error: 'Keine Inhalte' }, 400);
  const asJson = !!body.json;

  const token = await gatewayToken();
  if (token) {
    const messages = toMessages(contents, asJson);
    if (!messages.length) return json({ error: 'Keine Inhalte' }, 400);
    let r;
    try {
      r = await fetch(GATEWAY, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, messages, temperature: 0.5, max_tokens: 4000 }) });
    } catch (e) { return json({ error: 'KI nicht erreichbar' }, 502); }
    if (!r.ok) {
      const text = (await r.text().catch(() => '')).slice(0, 300);
      return json({ error: text || 'KI-Fehler' }, r.status === 429 ? 429 : r.status === 401 || r.status === 402 || r.status === 403 ? 503 : 502);
    }
    const d = await r.json().catch(() => null), msg = d && d.choices && d.choices[0] && d.choices[0].message, content = msg && msg.content;
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(p => p.text || '').join('') : '';
    return text ? json({ text }) : json({ error: 'Leere Antwort' }, 502);
  }

  if (process.env.GEMINI_API_KEY) {
    const model = /^gemini-[\w.-]+$/.test(String(body.model || '')) && process.env.GEMINI_ALLOW_CLIENT_MODEL ? body.model : GEMINI_MODEL;
    let r;
    try {
      r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents, generationConfig: Object.assign({ temperature: 0.5 }, asJson ? { responseMimeType: 'application/json' } : {}) })
      });
    } catch (e) { return json({ error: 'KI nicht erreichbar' }, 502); }
    if (!r.ok) return json({ error: (await r.text().catch(() => '')).slice(0, 300) }, r.status === 429 ? 429 : 502);
    const d = await r.json().catch(() => null);
    const text = ((((d && d.candidates) || [])[0] || {}).content || {}).parts;
    return json({ text: (text || []).map(p => p.text || '').join('') });
  }
  return json({ error: 'Keine KI konfiguriert' }, 503);
}
