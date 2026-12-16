# Hub origin deploy-gate fix

## Before (production `main`, 2026-12-16)

Hub path rewrites to Vercel so `Host` is `mycallhelper.vercel.app` while `Origin` is `https://www.antiscamtools.tech` → `403 forbidden`.

See `before-curl.txt` (hub **403**, direct Vercel **200**).

## After

Local: `tests/28` **trusted hub Origin passes gate when Host is dev server**.

Vercel preview: re-run hub `Origin` + Vercel `Host` POST (PM/reviewer) after deploy — expect non-403 with valid session token.