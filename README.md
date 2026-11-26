# Ascending Germany

3D-Gesichtsscan im Browser: 478 Messpunkte, Tiefenanalyse mit 4 Säulen (Harmonie, Kantigkeit, Dimorphismus, Merkmale) und 90+ Messwerten, Profil-Analyse mit 14 Punkten, Plan, Übungen mit 3D-Kopf und KI-Coach.

Die Gesichtserkennung läuft komplett auf dem Gerät. Fotos verlassen das Handy nur, wenn die KI-Bewertung eingeschaltet ist – dann gehen sie an `/api/ai` und von dort an das Modell, ohne gespeichert zu werden.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `public/index.html` | Die komplette App (UI, Gesichts-Engine, Tiefenanalyse, 3D) |
| `public/models/` | Modelle für Gesichtserkennung, Iris und den 3D-Kopf |
| `public/vendor/` | Gesichts-KI (Human) und QR-Code-Bibliothek, selbst gehostet |
| `public/sw.js`, `public/manifest.webmanifest`, `public/icons/` | Installierbar als App auf dem Homescreen, offline nutzbar |
| `app/api/ai/route.js` | KI-Endpunkt (Vercel AI Gateway, Region Frankfurt) |
| `next.config.mjs` | Auslieferung, Caching, Sicherheits-Header |

## Auf Vercel

1. Repository in Vercel importieren (Framework: Next.js wird automatisch erkannt).
2. Im Vercel-Dashboard unter **AI Gateway** das Gateway für das Team aktivieren. Auf Vercel braucht es keinen API-Key – die Route nutzt das OIDC-Token des Projekts.
3. Optional unter *Settings → Environment Variables*:
   - `AI_MODEL` – Modell über das Gateway, Standard `anthropic/claude-sonnet-5`
   - `GEMINI_API_KEY` – Alternative ohne Gateway

Ohne KI läuft die App trotzdem: Dann bewertet sie nur über die Geometrie und die Bildanalyse.

## Lokal

```bash
npm install
npm run dev
```

Für die KI lokal `AI_GATEWAY_API_KEY` in `.env.local` setzen (siehe `.env.example`).

## Datenschutz (Hinweis, keine Rechtsberatung)

Gesichtsfotos sind biometrische Daten (DSGVO Art. 9). Vor einem öffentlichen Start braucht es eine ausdrückliche Einwilligung für die KI-Bewertung, Datenschutzerklärung und Impressum. Unter 16 Jahren ist in Deutschland die Einwilligung der Eltern nötig.
