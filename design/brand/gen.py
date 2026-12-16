#!/usr/bin/env python3
"""Generates the #60 brand sheet and the #70 hub artboards for the My Call Helper canvas.
All colours come from palette.json, which palette.py computes and checks."""
import json, os, html
from contrast import cr

P = json.load(open('palette.json'))
N, H = P['normal'], P['high']
CVD = json.load(open('cvd.json'))
OUT = 'root/project'
os.makedirs(OUT, exist_ok=True)

FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
         '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800'
         '&amp;family=Newsreader:opsz,wght@6..72,500;6..72,600&amp;display=swap" rel="stylesheet">')
SERIF = "Newsreader, Georgia, 'Times New Roman', serif"
SANS = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"


def mch_mark(size, tile, glyph, radius=12):
    """My Call Helper mark: a speech bubble (someone on your side, talking) holding the
    three-bar sound wave the app already uses, on a rounded tile."""
    return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 48 48" style="display: block; flex: 0 0 auto">'
            f'<rect width="48" height="48" rx="{radius}" fill="{tile}"/>'
            f'<path d="M11 14.5a4.5 4.5 0 0 1 4.5-4.5h17a4.5 4.5 0 0 1 4.5 4.5v12a4.5 4.5 0 0 1-4.5 4.5H21l-6.5 6.2V31a4.5 4.5 0 0 1-3.5-4.4z" fill="{glyph}"/>'
            f'<rect x="18.2" y="17" width="3.2" height="7" rx="1.6" fill="{tile}"/>'
            f'<rect x="22.4" y="14" width="3.2" height="13" rx="1.6" fill="{tile}"/>'
            f'<rect x="26.6" y="17" width="3.2" height="7" rx="1.6" fill="{tile}"/></svg>')


def hub_mark(size, tile, glyph, radius=12):
    """Anti-Scam Tools mark: the same tile with a plain shield, so the family reads as one."""
    return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 48 48" style="display: block; flex: 0 0 auto">'
            f'<rect width="48" height="48" rx="{radius}" fill="{tile}"/>'
            f'<path d="M24 9.5l11.5 4.2v8.6c0 7.6-4.9 12.9-11.5 15.7-6.6-2.8-11.5-8.1-11.5-15.7v-8.6z" fill="{glyph}"/>'
            f'<path d="M24 14.6l7 2.6v5.4c0 4.7-2.9 8.1-7 10.1z" fill="{tile}" opacity="0.28"/></svg>')


def page(title, body, w, h, extra_css=''):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{html.escape(title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONTS}
<style>
body{{margin:0}}
a{{color:{N['brand']}}}a:hover{{color:{N['brand_strong']}}}
button{{font-family:inherit;cursor:pointer}}
{extra_css}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''

# ---------------------------------------------------------------- brand sheet
def swatch(name, token, hexv, role, fg=None, text_ok=True):
    fg = fg or ('#FFFFFF' if cr('#FFFFFF', hexv) > cr('#1A1F2B', hexv) else '#1A1F2B')
    ratio = cr(fg, hexv)
    return (f'<div style="display: flex; flex-direction: column; border-radius: 14px; overflow: hidden; border: 1px solid {N["panel_border"]}; background: #FFFFFF">'
            f'<div style="height: 104px; background: {hexv}; color: {fg}; padding: 12px 16px; box-sizing: border-box; display: flex; align-items: flex-end; font-size: 18px; font-weight: 700">{f"Aa {ratio:.1f}:1" if text_ok else "Not for text"}</div>'
            f'<div style="padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 4px">'
            f'<span style="font-size: 18px; font-weight: 700">{name}</span>'
            f'<span style="font-size: 16px; font-family: ui-monospace, Menlo, monospace">{hexv}</span>'
            f'<span style="font-size: 16px; font-family: ui-monospace, Menlo, monospace; color: {N["muted"]}">--{token}</span>'
            f'<span style="font-size: 16px; color: {N["muted"]}; line-height: 1.35">{role}</span></div></div>')


def brand_sheet():
    ink, muted, brand = N['text'], N['muted'], N['brand']
    sec = lambda t, sub='': (f'<div style="display: flex; flex-direction: column; gap: 8px"><h2 style="margin: 0; font-family: {SERIF}; font-weight: 500; font-size: 40px; line-height: 1.15">{t}</h2>'
                             + (f'<p style="margin: 0; font-size: 20px; color: {muted}; max-width: 980px; line-height: 1.45">{sub}</p>' if sub else '') + '</div>')

    lockup = lambda mark, name, by, size=56, fs=40, tc=ink, bc=muted: (
        f'<div style="display: flex; align-items: center; gap: {size//4}px">{mark}'
        f'<div style="display: flex; flex-direction: column; gap: 2px"><span style="font-family: {SERIF}; font-weight: 500; font-size: {fs}px; line-height: 1.05; color: {tc}; letter-spacing: -0.01em">{name}</span>'
        + (f'<span style="font-size: {max(14, fs*0.42):.0f}px; color: {bc}; font-weight: 500">{by}</span>' if by else '') + '</div></div>')

    tile = lambda bg, inner, border='none': f'<div style="flex: 1 1 0; min-width: 0; border-radius: 16px; background: {bg}; border: {border}; padding: 32px; box-sizing: border-box; display: flex; flex-direction: column; gap: 24px; justify-content: center; min-height: 220px">{inner}</div>'

    logos = (
        '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px">'
        + tile(N['bg'], lockup(mch_mark(72, brand, '#FFFFFF'), 'My Call Helper', 'from Anti-Scam Tools', 72, 44)
               + f'<div style="font-size: 16px; color: {muted}">On the warm page colour</div>', f'1px solid {N["panel_border"]}')
        + tile('#FFFFFF', lockup(hub_mark(72, brand, '#FFFFFF'), 'Anti-Scam Tools', 'Free help to spot scams', 72, 44)
               + f'<div style="font-size: 16px; color: {muted}">The hub: same tile, a shield in place of the speech bubble</div>', f'1px solid {N["panel_border"]}')
        + tile(brand, lockup(mch_mark(72, '#FFFFFF', brand), 'My Call Helper', 'from Anti-Scam Tools', 72, 44, '#FFFFFF', '#FFFFFF')
               + '<div style="font-size: 16px; color: #FFFFFF">Reversed, for the Product Hunt gallery and email header</div>')
        + tile('#FFFFFF', lockup(mch_mark(72, '#000000', '#FFFFFF'), 'My Call Helper', 'from Anti-Scam Tools', 72, 44, '#000000', '#000000')
               + '<div style="font-size: 16px; color: #000000">High contrast: black tile, black text</div>', '3px solid #000000')
        + '</div>')

    sizes = ''.join(
        f'<div style="display: flex; flex-direction: column; align-items: center; gap: 8px">{fn(s, brand, "#FFFFFF", r)}<span style="font-size: 16px; color: {muted}">{s}px</span></div>'
        for fn in (mch_mark, hub_mark) for s, r in ((180, 12), (96, 12), (48, 12), (32, 12), (16, 12)))
    sizes_row = (f'<div style="display: flex; align-items: flex-end; gap: 32px; flex-wrap: wrap; padding: 24px 32px; border-radius: 16px; background: #FFFFFF; border: 1px solid {N["panel_border"]}">{sizes}</div>')

    topbar = (f'<div style="display: flex; align-items: center; justify-content: space-between; height: 60px; padding: 0 24px; background: #FFFFFF; border-bottom: 1px solid {N["panel_border"]}; border-radius: 14px 14px 0 0">'
              f'<div style="display: flex; align-items: center; gap: 12px">{mch_mark(40, brand, "#FFFFFF", 10)}<div style="display: flex; flex-direction: column"><span style="font-size: 18px; font-weight: 700">My Call Helper</span><span style="font-size: 14px; color: {muted}">antiscamtools.tech</span></div></div>'
              f'<div style="display: flex; gap: 8px">' + ''.join(f'<button style="height: 44px; padding: 0 16px; border-radius: 999px; border: 1.5px solid {N["border"]}; background: #FFFFFF; color: {ink}; font-size: 18px; font-weight: 700">{t}</button>' for t in ('Smaller text', 'Bigger text', 'High contrast: Off')) + '</div></div>')

    # Palette
    brand_sw = ''.join([
        swatch('Harbour blue', 'color-brand', N['brand'], 'Brand. Logo tile, primary buttons, links, focus ring.'),
        swatch('Harbour blue, pressed', 'color-brand-strong', N['brand_strong'], 'Pressed and hover state of brand buttons and links.'),
        swatch('Blue mist', 'color-brand-tint', N['brand_tint'], 'Selected row, numbered steps, info panels. Never a warning.'),
        swatch('Ink', 'color-text', N['text'], 'All body text. A blue-black, softer than pure black.'),
        swatch('Slate', 'color-text-muted', N['muted'], 'Secondary text: times, hints, captions.'),
    ])
    ground_sw = ''.join([
        swatch('Warm paper', 'color-bg', N['bg'], 'Page background. Warm, like a notepad, not clinical white.'),
        swatch('White', 'color-surface', N['surface'], 'Cards, top bar, inputs.'),
        swatch('Linen', 'color-tint', N['tint'], 'Quiet panels such as "Good to know".'),
        swatch('Stone outline', 'color-border', N['border'], 'Outlines of buttons and inputs (3.6:1 on the page, above the 3:1 rule for controls).', ink, False),
        swatch('Hairline', 'color-panel-border', N['panel_border'], 'Decorative dividers only, never the only edge of a control.', None, False),
    ])
    status_sw = ''.join([
        swatch('Calm green', 'color-ok', N['ok'], 'ONLY "No warning signs". Outlines and icons, not text.', None, False),
        swatch('Be careful amber', 'color-careful-text', N['careful_text'], 'ONLY "Be careful". Outline and icon, on the pale fill.', None, False),
        swatch('Be careful fill', 'color-careful-bg', N['careful_bg'], 'ONLY "Be careful". Text on it is Ink.'),
        swatch('STOP red', 'color-stop', N['stop'], 'ONLY STOP and "Scam warning". White text on it.'),
    ])
    grid = lambda inner, n: f'<div style="display: grid; grid-template-columns: repeat({n}, minmax(0, 1fr)); gap: 16px">{inner}</div>'

    # Contrast table
    th = f'padding: 10px 12px; text-align: left; font-size: 16px; font-weight: 700; border-bottom: 2px solid {ink}'
    td = f'padding: 8px 12px; font-size: 17px; border-bottom: 1px solid {N["panel_border"]}; vertical-align: middle'

    def chip(fg, bg, r, need):
        ok = r >= need
        return (f'<td style="{td}"><span style="display: inline-flex; align-items: center; gap: 10px"><span style="display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 32px; border-radius: 8px; background: {bg}; color: {fg}; font-weight: 700; border: 1px solid {N["panel_border"]}">Aa</span>'
                f'<span style="font-family: ui-monospace, Menlo, monospace; font-size: 15px">{fg} on {bg}</span></span></td>'
                f'<td style="{td}; font-weight: 700; text-align: right">{r:.2f}:1</td><td style="{td}">{"Pass" if ok else "FAIL"}</td>')
    rows = ''.join(f'<tr><td style="{td}">{r["label"]}</td><td style="{td}">{r["need"]}:1</td>{chip(*r["n"], r["need"])}{chip(*r["h"], r["need"])}</tr>' for r in P['rows'])
    table = (f'<table style="width: 100%; border-collapse: collapse; background: #FFFFFF; border-radius: 14px; overflow: hidden">'
             f'<thead><tr><th style="{th}">Pair</th><th style="{th}">Needs</th><th style="{th}" colspan="3">Normal</th><th style="{th}" colspan="3">High contrast</th></tr></thead><tbody>{rows}</tbody></table>')

    cvd_rows = ''.join(f'<tr><td style="{td}">Harbour blue vs {c["status"]}</td>' + ''.join(f'<td style="{td}; text-align: right">{c[k]}</td>' for k in ('normal', 'protan', 'deutan', 'tritan')) + '</tr>' for c in CVD)
    cvd = (f'<table style="width: 100%; border-collapse: collapse; background: #FFFFFF">'
           f'<thead><tr><th style="{th}">Colour pair (distance, CIE76 ΔE; 2.3 is just noticeable)</th><th style="{th}; text-align: right">Typical vision</th><th style="{th}; text-align: right">Protanopia</th><th style="{th}; text-align: right">Deuteranopia</th><th style="{th}; text-align: right">Tritanopia</th></tr></thead><tbody>{cvd_rows}</tbody></table>')

    # Type
    type_specimen = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px">'
        f'<div style="background: #FFFFFF; border-radius: 16px; padding: 32px; border: 1px solid {N["panel_border"]}; display: flex; flex-direction: column; gap: 12px">'
        f'<span style="font-size: 16px; font-weight: 700; color: {muted}">HEADINGS AND WORDMARK: NEWSREADER 500</span>'
        f'<span style="font-family: {SERIF}; font-weight: 500; font-size: 56px; line-height: 1.1">Welcome to My Call Helper</span>'
        f'<span style="font-size: 18px; color: {muted}; line-height: 1.45">A book-like serif reads warm and familiar, like a letter, not like a bank app. Already loaded by the app (app/layout.tsx), so no new font cost.</span></div>'
        f'<div style="background: #FFFFFF; border-radius: 16px; padding: 32px; border: 1px solid {N["panel_border"]}; display: flex; flex-direction: column; gap: 12px">'
        f'<span style="font-size: 16px; font-weight: 700; color: {muted}">EVERYTHING ELSE: INTER, BODY 22PX</span>'
        f'<span style="font-size: 22px; line-height: 1.35">Put the phone next to this screen and press <b>Start listening</b>. I\'ll write notes as you talk.</span>'
        f'<span style="font-size: 18px; color: {muted}; line-height: 1.45">Notes, buttons and warnings stay in Inter: open shapes, clear numbers (1 l I 0 O), tested at 200%. STOP stays Inter 800.</span></div></div>')

    # Mini re-skin preview: buttons + labels in the new palette
    btn = lambda t, bg, fg, border='none': f'<button style="height: 56px; padding: 0 28px; border-radius: 999px; border: {border}; background: {bg}; color: {fg}; font-size: 20px; font-weight: 700">{t}</button>'
    label = lambda icon, t, style: f'<span style="display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; font-size: 18px; font-weight: 700; {style}">{icon}{t}</span>'
    tick = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg>'
    tri = f'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M12 3l10 18H2z" fill="{N["careful_text"]}"/><path d="M12 10v5" stroke="#FFF3C4" stroke-width="2.4" stroke-linecap="round"/></svg>'
    octa = f'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="#FFFFFF"><path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z"/><path d="M7.5 12h9" stroke="{N["stop"]}" stroke-width="2.8" stroke-linecap="round"/></svg>'
    step = lambda n, t: f'<div style="display: flex; gap: 16px; align-items: flex-start"><span style="flex: 0 0 auto; width: 40px; height: 40px; border-radius: 999px; background: {N["brand_tint"]}; color: {brand}; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 20px">{n}</span><span style="font-size: 22px; line-height: 1.35">{t}</span></div>'
    preview = (
        f'<div style="border-radius: 14px; border: 1px solid {N["panel_border"]}; overflow: hidden; background: {N["bg"]}">{topbar}'
        f'<div style="padding: 32px; display: grid; grid-template-columns: 1.2fr 1fr; gap: 32px">'
        f'<div style="display: flex; flex-direction: column; gap: 20px"><span style="font-family: {SERIF}; font-weight: 500; font-size: 48px; line-height: 1.1">On a phone call?</span>'
        f'{step(1, "Turn on the speaker on your phone.")}{step(2, "Put the phone next to this screen and press <b>Start listening</b>.")}'
        f'<div style="display: flex; gap: 12px; flex-wrap: wrap">{btn("Start listening", brand, "#FFFFFF")}{btn("How to use this", "#FFFFFF", ink, "1.5px solid " + N["border"])}</div>'
        f'<span style="font-size: 20px">Your helper: <b>Sarah</b> <a href="#" style="font-weight: 700">Change</a></span></div>'
        f'<div style="display: flex; flex-direction: column; gap: 12px">'
        f'<span style="font-size: 20px; font-weight: 700; color: {muted}">My calls</span>'
        + ''.join(f'<div style="background: #FFFFFF; border: 1px solid {N["panel_border"]}; border-radius: 14px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px"><span style="font-size: 20px; font-weight: 700">{t}</span><span style="font-size: 18px; color: {muted}">{s}</span><span style="display: flex; gap: 10px; align-items: center">{l}<span style="font-size: 17px; color: {muted}">{when}</span></span></div>'
                  for t, s, l, when in (
                      ('Dr. Patel\'s office', 'Appointment moved to Thursday at 2 pm.', label(tick, 'No warning signs', f'border: 1.5px solid {N["ok"]}; color: {N["ok"]}'), 'Today 11:30 · 6 min'),
                      ('Call about a parcel', 'Asked to pay a fee by text link.', label(tri, 'Be careful', f'background: {N["careful_bg"]}; border: 1.5px solid {N["careful_text"]}; color: {ink}'), 'Yesterday 15:02 · 3 min'),
                      ('Call from "the phone company"', 'Wanted a code read out. I hung up.', label(octa, 'Scam warning', f'background: {N["stop"]}; color: #FFFFFF'), 'Saturday 10:14 · 4 min')))
        + '</div></div></div>')

    tokens_css = f''':root {{
  /* Brand (#60) */
  --color-brand: {N['brand']};          /* Harbour blue: logo tile, primary buttons, links, focus */
  --color-brand-strong: {N['brand_strong']};   /* pressed / hover */
  --color-on-brand: {N['on_brand']};        /* text on brand */
  --color-brand-tint: {N['brand_tint']};     /* numbered steps, selected rows, info panels */
  --color-link: var(--color-brand);
  --color-focus: var(--color-brand);

  /* Ground and text */
  --color-bg: {N['bg']};            /* warm paper */
  --color-surface: {N['surface']};
  --color-text: {N['text']};          /* ink */
  --color-muted: {N['muted']};
  --color-text-muted: {N['muted']};
  --color-tint: {N['tint']};          /* linen */
  --color-border: {N['border']};        /* control outlines, 3.6:1 */
  --color-border-soft: {N['panel_border']};
  --color-panel-border: {N['panel_border']};

  /* Status: reserved, unchanged */
  --color-ok: {N['ok']};
  --color-careful-text: {N['careful_text']};
  --color-careful-bg: {N['careful_bg']};
  --color-stop: {N['stop']};
  --color-stop-text: {N['stop_text']};
}}

[data-contrast="high"] {{
  --color-brand: {H['brand']};
  --color-brand-strong: {H['brand_strong']};
  --color-brand-tint: {H['brand_tint']};
  --color-bg: {H['bg']};
  --color-surface: {H['surface']};
  --color-text: {H['text']};
  --color-muted: {H['muted']};
  --color-text-muted: {H['muted']};
  --color-tint: {H['tint']};
  --color-border: {H['border']};
  --color-border-width: 3px;
  --color-panel-border: {H['panel_border']};
  --color-stop: {H['stop']};
}}'''

    rules = ''.join(f'<li style="margin: 0 0 10px">{r}</li>' for r in (
        'Harbour blue means "this is us" and "press here". It is never used on a status panel, a warning label or STOP.',
        'Green, amber and red mean only "No warning signs", "Be careful" and STOP / "Scam warning". Nothing else on any screen, the hub or the gallery uses them.',
        'Every status still has an icon and a word, so nobody has to tell colours apart (the tritanopia column above is why this matters).',
        'Text is Ink or Slate on paper, white or the tints; white on Harbour blue or STOP red. Every text pair is 7:1 or more in both modes (table above).',
        'Primary action per screen: one Harbour blue button. Everything else is an outlined white button.',
        'No gradients, glass, shadows on text, or emoji. Warmth comes from the paper colour, the serif and plain words.',
    ))

    body = f'''<div style="width: 1440px; box-sizing: border-box; padding: 64px; background: {N['bg']}; color: {ink}; font-family: {SANS}; display: flex; flex-direction: column; gap: 56px">
<header style="display: flex; flex-direction: column; gap: 12px">
<span style="font-size: 18px; font-weight: 700; color: {brand}">#60 · Brand identity · for RT's sign-off</span>
<h1 style="margin: 0; font-family: {SERIF}; font-weight: 500; font-size: 72px; line-height: 1.05; letter-spacing: -0.015em">Calm, warm, on your side.</h1>
<p style="margin: 0; font-size: 22px; line-height: 1.45; max-width: 1040px; color: {muted}">A deep, steady blue that says "someone trustworthy is here", on warm paper instead of clinical white, with a book-like serif for names and headings. Blue is the one hue that can't be mistaken for calm green, Be careful amber or STOP red, so the warning colours keep their meaning.</p>
</header>
{sec('The marks', 'My Call Helper: a speech bubble holding the sound wave the app already uses, so it reads as "someone listening and talking with you", not "audio recorder". Anti-Scam Tools (the hub) shares the tile and swaps in a shield. Both are one colour plus white, so they print in one colour and still read at 16px.')}
{logos}
{sizes_row}
{sec('The palette', 'Token names match app/globals.css, so the builder swaps values, not code.')}
<div style="display: flex; flex-direction: column; gap: 12px"><span style="font-size: 18px; font-weight: 700">Brand and text</span>{grid(brand_sw, 5)}</div>
<div style="display: flex; flex-direction: column; gap: 12px"><span style="font-size: 18px; font-weight: 700">Ground</span>{grid(ground_sw, 5)}</div>
<div style="display: flex; flex-direction: column; gap: 12px"><span style="font-size: 18px; font-weight: 700">Reserved for warnings only (unchanged from the build packet)</span>{grid(status_sw, 4)}</div>
{sec('Contrast, computed', 'WCAG 2.x contrast ratio, computed from the hex values (formula: w3.org/TR/WCAG22/#dfn-contrast-ratio). Text needs 7:1 (build packet §7, WCAG 1.4.6 AAA). Control outlines and the focus ring need 3:1 (WCAG 1.4.11). The same script reproduces the packet\'s own published figures: 16.1, 8.0, 6.1 and 6.7.')}
{table}
{sec('Can people with colour-blindness tell blue from the warning colours?', 'Simulated with the Machado, Oliveira and Fernandes (2009) matrices at full severity, then measured as the distance between colours. Blue stays far from amber and red for every type. Blue and green get closer under tritanopia but stay clearly different. Inherited blue-yellow loss affects fewer than 1 in 10,000 people (MedlinePlus), but it becomes more common with age, so every status also keeps its word and icon.')}
{cvd}
{sec('Type')}
{type_specimen}
{sec('What it looks like on a built screen', 'My calls, redrawn with the new tokens. Only colour changes; sizes, spacing and copy follow the build packet.')}
{preview}
{sec('Tested on the live app: tokens alone are not enough yet', 'Left: the live Welcome screen today. Right: the same page with these tokens injected (Playwright, Dec 16). The page turns warm, but the black buttons, logo tile and numbered steps don\'t change, because 58 colours are typed straight into 11 component files. Issue #71 routes them through the tokens; after that, this palette re-skins every built screen.')}
<img src="/_blob/efabaa861e243647f57f226606466fff" alt="Live Welcome screen before and after injecting the new tokens" style="width: 100%; aspect-ratio: 1180 / 410; border-radius: 14px; border: 1px solid {N['panel_border']}; display: block">
{sec('Where else it lands after sign-off', 'App icon (#24): re-export icon-180, icon-512 and icon-32 from the new mark. Product Hunt (#13): the 240px thumbnail and the seven gallery images use the old black tile and buttons, so they need re-exporting in this palette before launch. Hub (#70): the artboards next to this sheet.')}
{sec('Rules')}
<ul style="margin: 0; padding-left: 28px; font-size: 22px; line-height: 1.4; max-width: 1100px">{rules}</ul>
{sec('Tokens for app/globals.css', 'Replace the colour block in app/globals.css with this. Spacing and type tokens are untouched.')}
<pre style="margin: 0; padding: 32px; border-radius: 16px; background: #FFFFFF; border: 1px solid {N['panel_border']}; font-family: ui-monospace, Menlo, monospace; font-size: 17px; line-height: 1.5; color: {ink}; white-space: pre-wrap">{html.escape(tokens_css)}</pre>
</div>'''
    return body, tokens_css


# ---------------------------------------------------------------- hub
def hub(variant):
    """variant: desktop (1280, normal 100%), phone (360, normal 100%), phonexl (360, 200%, high contrast)."""
    desk = variant == 'desktop'
    hc = variant == 'phonexl'
    C = H if hc else N
    s = 2 if hc else 1              # text scale
    bw = '3px' if hc else '1px'     # border width
    cbw = '3px' if hc else '1.5px'  # control border width
    body_px = 22 * s
    pad = 64 if desk else 16
    W = 1280 if desk else 360
    ink, muted, brand = C['text'], C['muted'], C['brand']
    h1 = 56 if desk else max(body_px, min(body_px * 1.5, 0.13 * W))  # app rule: max(body, min(1.5x, 13vw))
    h2 = 40 if desk else max(body_px, min(body_px * 1.25, 0.13 * W))

    # Top bar: fixed 60px, 18px bold, like the app (packet §3)
    if desk:
        controls = ''.join(f'<button style="height: 44px; padding: 0 16px; border-radius: 999px; border: {cbw} solid {C["border"]}; background: {C["surface"]}; color: {ink}; font-size: 18px; font-weight: 700; white-space: nowrap">{t}</button>' for t in ('Smaller text', 'Bigger text', 'High contrast: ' + ('On' if hc else 'Off')))
    else:
        controls = f'<button aria-label="Text size and contrast" style="width: 52px; height: 48px; border-radius: 999px; border: {cbw} solid {C["border"]}; background: {C["surface"]}; color: {ink}; font-weight: 600; display: flex; align-items: center; justify-content: center"><span aria-hidden="true" style="font-size: 15px">A</span><span aria-hidden="true" style="font-size: 23px">a</span></button>'
    bar = (f'<header style="height: 60px; flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 {32 if desk else 12}px; background: {C["surface"]}; border-bottom: {bw} solid {C["panel_border"]}; box-sizing: border-box">'
           f'<a href="#" aria-label="Anti-Scam Tools, home" style="display: flex; align-items: center; gap: 10px; text-decoration: none; color: {ink}">{hub_mark(40 if desk else 36, brand, "#FFFFFF", 10)}'
           f'<span style="font-family: {SERIF}; font-weight: 600; font-size: {24 if desk else 21}px; letter-spacing: -0.01em; white-space: nowrap">Anti-Scam Tools</span></a>'
           f'<div style="display: flex; gap: 8px">{controls}</div></header>')

    hero = (f'<section style="display: flex; flex-direction: column; gap: {16*s if not desk else 20}px; max-width: {760 if desk else W}px">'
            f'<h1 style="margin: 0; font-family: {SERIF}; font-weight: 500; font-size: {h1:.0f}px; line-height: 1.12; letter-spacing: -0.01em">Free tools that help older people spot scams</h1>'
            f'<p style="margin: 0; font-size: {body_px}px; line-height: 1.4; color: {muted}">For older adults in Canada and the US, and the family and friends who look out for them. Made by a nonprofit.</p></section>')

    facts = ''.join(
        f'<li style="display: flex; gap: 12px; align-items: baseline"><span aria-hidden="true" style="flex: 0 0 auto; width: {10*s}px; height: {10*s}px; border-radius: 999px; background: {brand}; transform: translateY(-{2*s}px)"></span><span>{t}</span></li>'
        for t in ('Free. No account and no login.', 'Notes stay on your device. No recording is kept.', 'Text up to twice as big, and a high-contrast mode.'))

    btn_main = (f'<a href="/mycallhelper" style="display: inline-flex; align-items: center; justify-content: center; gap: 12px; min-height: {64 if not hc else 88}px; padding: 12px {32 if desk else 16}px; border-radius: 999px; background: {brand}; color: {C["on_brand"]}; font-size: {body_px}px; font-weight: 700; text-decoration: none; text-align: center; box-sizing: border-box; {"" if desk else "width: 100%"}">Open My Call Helper'
                + ('' if hc else f'<svg aria-hidden="true" width="{22*s}" height="{22*s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="flex: 0 0 auto"><path d="M5 12h14M13 6l6 6-6 6"/></svg>') + '</a>')
    link_demo = f'<a href="/mycallhelper/demo" style="font-size: {body_px}px; font-weight: 700; color: {brand}; text-underline-offset: 4px; display: inline-flex; align-items: center; min-height: 44px">Try a sample call first</a>'

    card_text = (f'<div style="display: flex; flex-direction: column; gap: {16*s}px; min-width: 0">'
                 f'<div style="display: flex; align-items: center; gap: {16 if desk else 12}px">{mch_mark(72 if desk else 56, brand, "#FFFFFF", 12)}'
                 f'<h2 style="margin: 0; font-family: {SERIF}; font-weight: 500; font-size: {h2:.0f}px; line-height: 1.1">My Call Helper</h2></div>'
                 f'<p style="margin: 0; font-size: {body_px}px; line-height: 1.4"><b>Help on the phone, in big type.</b> Put your call on speaker next to an iPad or laptop and press Start listening. Notes appear in plain words as you talk. If the caller asks for a code, gift cards or control of your screen, a red STOP tells you to hang up, and your helper gets an email.</p>'
                 f'<ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: {8*s}px; font-size: {body_px}px; line-height: 1.35">{facts}</ul>'
                 f'<div style="display: flex; flex-direction: {"row" if desk else "column"}; align-items: {"center" if desk else "stretch"}; gap: {24 if desk else 8}px; margin-top: {8*s}px">{btn_main}{link_demo}</div></div>')

    # Illustration of the listening screen (desktop only): built from the app's own copy
    illus = ''
    if desk:
        illus = (f'<figure aria-hidden="true" style="margin: 0; flex: 0 0 430px; display: flex; flex-direction: column; gap: 12px">'
                 f'<div style="border-radius: 16px; border: 1px solid {C["panel_border"]}; background: {C["bg"]}; overflow: hidden">'
                 f'<div style="height: 48px; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: {C["surface"]}; border-bottom: 1px solid {C["panel_border"]}">{mch_mark(28, brand, "#FFFFFF", 8)}<span style="font-size: 15px; font-weight: 700">Listening to your call</span><span style="flex: 1"></span><span style="font-size: 14px; font-weight: 700; padding: 6px 12px; border-radius: 999px; border: 1.5px solid {C["border"]}">Stop listening</span></div>'
                 f'<div style="padding: 16px; display: flex; flex-direction: column; gap: 12px">'
                 f'<div style="border: 2px solid {C["ok"]}; background: #FFFFFF; border-radius: 12px; padding: 12px 14px; display: flex; gap: 10px; align-items: center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="{C["ok"]}" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg><span style="font-size: 18px; font-weight: 700">No warning signs so far</span></div>'
                 f'<div style="background: #FFFFFF; border-radius: 12px; border: 1px solid {C["panel_border"]}; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; font-size: 17px; line-height: 1.35">'
                 f'<span style="font-size: 14px; font-weight: 700; color: {muted}">NOTES</span>'
                 f'<span>Dr. Patel\'s office called.</span><span>The appointment moved to Thursday at 2 pm.</span><span style="background: {C["brand_tint"]}; border-radius: 8px; padding: 4px 8px; margin: 0 -8px">Bring your health card.</span></div></div></div>'
                 f'<figcaption style="font-size: 18px; color: {muted}">What you see during a call</figcaption></figure>')

    card = (f'<section aria-labelledby="t-mch" style="background: {C["surface"]}; border: {bw} solid {C["panel_border"] if not hc else "#000000"}; border-radius: {20 if desk else 16}px; padding: {40 if desk else (12 if hc else 16)}px; display: flex; gap: 48px; align-items: center">'
            f'{card_text}{illus}</section>')

    tools_head = f'<h2 id="t-mch" style="margin: 0; font-size: {20*s if not desk else 20}px; font-weight: 700; color: {muted}; letter-spacing: 0.02em">OUR TOOLS</h2>'

    # Footer: the existing disclaimer and reporting links, words unchanged
    fl = f'color: {brand}; font-weight: 700; text-underline-offset: 3px'
    def tel(num, href):
        a, b = num[:6], num[6:]   # "1-877-" + "908-3360": only ever breaks between the groups
        return f'<a href="tel:{href}" style="{fl}"><span style="white-space: nowrap">{a}</span><wbr><span style="white-space: nowrap">{b}</span></a>'
    footer = (f'<footer style="background: {C["tint"]}; border-top: {bw} solid {C["panel_border"] if not hc else "#000000"}; padding: {48 if desk else 24}px {pad if not hc else 12}px {56 if desk else 32}px">'
              f'<div style="max-width: 1152px; margin: 0 auto; display: flex; flex-direction: column; gap: {16*s}px; font-size: {(20 if desk else 20)*s}px; line-height: 1.45">'
              f'<h2 style="margin: 0; font-size: {22*s}px; font-weight: 700">If you\'ve lost money</h2>'
              f'<p style="margin: 0">We give general information, not legal or financial advice. If you\'ve lost money, contact your bank, then report it:</p>'
              f'<ul style="margin: 0; padding: 0; list-style: none; display: {"grid" if desk else "flex"}; {"grid-template-columns: 1fr 1fr; " if desk else "flex-direction: column; "}gap: {16*s}px">'
              f'<li style="background: {C["surface"]}; border-radius: 12px; padding: {16 if not hc else 12}px; border: {bw} solid {C["panel_border"] if not hc else "#000000"}"><strong>US:</strong> report at <a href="https://reportfraud.ftc.gov" style="{fl}"><span style="white-space: nowrap">ReportFraud</span><wbr><span style="white-space: nowrap">.ftc.gov</span></a> or call the AARP Fraud Watch helpline at {tel("1-877-908-3360", "+18779083360")}.</li>'
              f'<li style="background: {C["surface"]}; border-radius: 12px; padding: {16 if not hc else 12}px; border: {bw} solid {C["panel_border"] if not hc else "#000000"}"><strong>Canada:</strong> Canadian Anti-Fraud Centre at {tel("1-888-495-8501", "+18884958501")}.</li>'
              f'</ul></div></footer>')

    main = (f'<main style="flex: 1 0 auto; padding: {64 if desk else 24}px {pad if not hc else 12}px {72 if desk else 40}px"><div style="max-width: 1152px; margin: 0 auto; display: flex; flex-direction: column; gap: {48 if desk else 24*s}px">'
            f'{hero}<div style="display: flex; flex-direction: column; gap: 16px">{tools_head}{card}</div></div></main>')

    root_w = f'width: {W}px' if not desk else 'width: 100%; min-width: 360px'
    body = (f'<div data-root style="{root_w}; min-height: 100%; box-sizing: border-box; display: flex; flex-direction: column; background: {C["bg"]}; color: {ink}; font-family: {SANS}; font-size: {body_px}px">'
            f'<a href="#main" style="position: absolute; left: -9999px">Skip to main content</a>{bar}{main}{footer}</div>')
    return body


if __name__ == '__main__':
    import sys
    sizes = json.load(open('sizes.json')) if os.path.exists('sizes.json') else {}
    b, tokens = brand_sheet()
    open('tokens.css', 'w').write(tokens + '\n')
    files = {
        'Brand.dc.html': ('Brand identity (#60), for sign-off', b, 1440),
        'HubDesktop.dc.html': ('Hub front page, desktop 1280 (#70), for sign-off', hub('desktop'), 1280),
        'HubPhone.dc.html': ('Hub front page, phone 360 (#70), for sign-off', hub('phone'), 360),
        'HubPhoneXL.dc.html': ('Hub front page, phone 360, biggest text and high contrast (#70)', hub('phonexl'), 360),
    }
    for f, (t, body, w) in files.items():
        hgt = sizes.get(f, 1000)
        open(f'{OUT}/{f}', 'w').write(page(t, body, w, hgt))
    print('wrote', list(files))
