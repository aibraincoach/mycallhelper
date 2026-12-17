import sys
def build(s, H):  # s = text scale 1 or 2; H = board height or None for whole page
    b=22*s; lab=22*s; h1=max(b,min(b*1.5,0.13*360)); small=20*s
    num=lambda n,t: f'<li style="display: flex; gap: 12px; align-items: flex-start"><span style="flex-shrink: 0; width: {34*s}px; height: {34*s}px; border-radius: 999px; background: #1F1F1C; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-size: {18*s}px; font-weight: 700">{n}</span><span style="font-size: {b}px; line-height: 1.4">{t}</span></li>'
    field=lambda i,l,h,typ: (f'<div style="display: flex; flex-direction: column; gap: 6px"><label for="{i}" style="font-size: {lab}px; font-weight: 700; line-height: 1.3">{l}</label>'
        f'<div id="{i}-hint" style="font-size: {small}px; line-height: 1.35; color: #45443E; overflow-wrap: anywhere">{h}</div>'
        f'<input id="{i}" type="{typ}" aria-describedby="{i}-hint" style="height: {56 if s==1 else 88}px; padding: 0 14px; border-radius: 12px; border: 1.5px solid #8C897F; background: #FFFFFF; font-family: inherit; font-size: {b}px; color: #1F1F1C; box-sizing: border-box; width: 100%"></div>')
    btn=lambda t,dark,href="PhoneHome.dc.html": f'<a href="{href}" style="display: flex; align-items: center; justify-content: center; min-height: {56 if s==1 else 88}px; padding: 8px 16px; border-radius: 999px; font-size: {b}px; font-weight: 700; text-decoration: none; text-align: center; box-sizing: border-box; {"background: #1F1F1C; color: #FFFFFF" if dark else "background: #FFFFFF; color: #1F1F1C; border: 1.5px solid #1F1F1C"}">{t}</a>'
    form=(f'<section aria-labelledby="warn-h" style="display: flex; flex-direction: column; gap: 14px; padding: 16px; border-radius: 18px; background: #FFFFFF; border: 1px solid #E2E0D8">'
          f'<h2 id="warn-h" style="margin: 0; font-size: {b}px; font-weight: 700; line-height: 1.3">Someone I can warn for you <span style="font-weight: 500; color: #45443E">(optional)</span></h2>'
          f'<div style="font-size: {b}px; line-height: 1.4; color: #45443E">If a call sounds like a scam, I\'ll email this person so they can check on you.</div>'
          + field('pn','Their name','For example, Sarah','text') + field('pe','Their email','For example, name@example.com','email') + field('pp','Their phone number (optional)','So you can call them','tel')
          + btn('Save and continue',True) + '</section>')
    say=(f'<section aria-labelledby="say-h" style="display: flex; gap: 12px; align-items: flex-start; padding: 16px; border-radius: 16px; background: #FFFFFF; border: 1.5px solid #1F1F1C">'
         f'<div aria-hidden="true" style="flex-shrink: 0; width: {34*s}px; height: {34*s}px; border-radius: 999px; background: #1F1F1C; display: flex; align-items: center; justify-content: center"><svg width="{18*s}" height="{18*s}" viewBox="0 0 24 24" fill="none" stroke="#F7F6F2" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg></div>'
         f'<div style="display: flex; flex-direction: column; gap: 4px; min-width: 0"><h2 id="say-h" style="margin: 0; font-size: {b}px; font-weight: 700; line-height: 1.3">Say this when you start listening</h2>'
         f'<div style="font-family: Newsreader, Georgia, serif; font-size: {b}px; line-height: 1.35">“Just so you know, this call is being recorded.”</div>'
         f'<div style="font-size: {small}px; line-height: 1.4; color: #45443E">Some places require it. A scammer may hang up when they hear it.</div></div></section>')
    good=(f'<section style="display: flex; flex-direction: column; gap: 8px; padding: 16px; border-radius: 16px; background: #EFEEE8"><h2 style="margin: 0; font-size: {b}px; font-weight: 700">Good to know</h2>'
          f'<ul style="margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; font-size: {small}px; line-height: 1.4"><li>What I hear is sent over the internet so I can write notes. I don\'t keep the recording.</li><li>Your notes are saved on this phone only. If you clear your browser\'s history, they will be deleted.</li><li>I can make mistakes. If you\'re not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card.</li></ul></section>')
    main=(f'<main style="padding: 16px 16px 24px; display: flex; flex-direction: column; gap: 20px">'
          f'<h1 style="font-family: Newsreader, Georgia, serif; font-weight: 500; margin: 0; font-size: {h1:.0f}px; line-height: 1.15">Welcome to My Call Helper</h1>'
          f'<section style="display: flex; flex-direction: column; gap: 12px"><h2 style="margin: 0; font-size: {b}px; font-weight: 700">How it works</h2><ol style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 12px">'
          + num(1,"When you're on a phone call, turn on the speaker on your phone.") + num(2,"Put the phone next to this screen and press <b>Start listening</b>.") + num(3,"I'll write notes as you talk and warn you if it sounds like a scam.")
          + '</ol></section>' + form + say + good + '</main>')
    header=('<header style="flex: 0 0 auto; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 12px; border-bottom: 1px solid #E2E0D8; background: #F7F6F2; box-sizing: border-box"><div style="display: flex; align-items: center; gap: 8px"><div style="width: 36px; height: 36px; border-radius: 9px; background: #1F1F1C; display: flex; align-items: center; justify-content: center"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F7F6F2" stroke-width="2.4" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/></svg></div><div style="font-size: 18px; font-weight: 700">My Call Helper</div></div><div style="flex: 1"></div>'
            '<button aria-label="Text size and contrast" style="display: flex; align-items: center; justify-content: center; gap: 2px; height: 48px; width: 52px; border-radius: 999px; border: 1.5px solid #8C897F; background: #FFFFFF; color: #1F1F1C; font-weight: 600; box-sizing: border-box; padding: 0"><span aria-hidden="true" style="font-size: 15px">A</span><span aria-hidden="true" style="font-size: 23px">a</span></button></header>')
    pin=f'<div data-pin style="flex: 0 0 auto; padding: 12px 16px; background: #FFFFFF; border-top: 1px solid #E2E0D8">{btn("Skip for now",False)}</div>'
    hs=f'height: {H}px; ' if H else ''
    root=f'<div data-root style="width: 360px; {hs}overflow: hidden; display: flex; flex-direction: column; font-family: Inter, system-ui, sans-serif; color: #1F1F1C; background: #F7F6F2">{header}<div data-scroll style="{'flex: 1 1 0; min-height: 0; overflow: hidden' if H else 'flex: none'}">{main}</div>{pin}</div>'
    return root
def page(title,root,h):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&amp;family=Newsreader:opsz,wght@6..72,500&amp;display=swap" rel="stylesheet">
<style>
body{{margin:0}}
a{{color:#1F1F1C}}
button{{font-family:inherit;cursor:pointer}}
</style>
</helmet>
{root}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":360,"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''
if __name__=='__main__':
    import json
    hs=json.load(open('welcome-h.json')) if __import__('os').path.exists('welcome-h.json') else {}
    for f,(t,s,H) in {'WelcomePhoneFix.dc.html':('Second phone: First visit, fixed (#89, #88): first screen',1,700),
                      'WelcomePhoneFixPage.dc.html':('Second phone: First visit, fixed: whole page at 100%',1,None),
                      'WelcomePhoneFixPageXL.dc.html':('Second phone: First visit, fixed: whole page at biggest text',2,None)}.items():
        open('out/'+f,'w').write(page(t,build(s,H),H or hs.get(f,2000)))
