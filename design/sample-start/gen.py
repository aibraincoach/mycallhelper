import json
OLD=dict(bg='#F7F6F2',text='#1F1F1C',muted='#45443E',surface='#FFFFFF',border='#8C897F',bar_border='#E2E0D8',btn='#1F1F1C',on_btn='#FFFFFF',disabled_bg='#EFEEE8')
NEW=dict(bg='#FAF7F2',text='#1A1F2B',muted='#3E4654',surface='#FFFFFF',border='#8A8275',bar_border='#E3DDD2',btn='#1F4E8C',on_btn='#FFFFFF',disabled_bg='#F2EDE4')
SERIF="Newsreader, Georgia, 'Times New Roman', serif"; SANS="Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
DEV={'PadL':(1180,740,'three'),'PadP':(820,1100,'one'),'Lap':(1366,630,'three'),'Phone':(360,700,'aa')}
def bar(C,fold,xl):
    b=lambda inner,extra='':f'<button {extra}style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 48px; padding: 0 16px; border-radius: 999px; font-size: 18px; font-weight: 600; white-space: nowrap; box-sizing: border-box; border: 1.5px solid {C["border"]}; background: {C["surface"]}; color: {C["text"]}">{inner}</button>'
    back=f'<a href="PadLHome.dc.html" style="display: flex; align-items: center; gap: 6px; height: 48px; padding: 0 {12 if fold=="aa" else 16}px; border-radius: 999px; font-size: 18px; font-weight: 600; text-decoration: none; white-space: nowrap; box-sizing: border-box; border: 1.5px solid {C["border"]}; background: {C["surface"]}; color: {C["text"]}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>My calls</a>'
    if fold=='three':
        big=(f'<button disabled style="display: flex; align-items: center; height: 48px; padding: 0 16px; border-radius: 999px; font-size: 18px; font-weight: 600; white-space: nowrap; box-sizing: border-box; border: 1.5px dashed {C["border"]}; background: {C["disabled_bg"]}; color: {C["muted"]}">Biggest text</button>' if xl else b('<span aria-hidden="true" style="font-size: 22px">A</span>Bigger text'))
        ctl=f'<div role="group" aria-label="Text size and contrast" style="display: flex; gap: 8px">{b("<span aria-hidden=\"true\" style=\"font-size: 14px\">A</span>Smaller text")}{big}{b("High contrast: Off","aria-pressed=\"false\" ")}</div>'
    elif fold=='one': ctl=b('Text size')
    else: ctl=b('<span aria-hidden="true" style="font-size: 15px">A</span><span aria-hidden="true" style="font-size: 23px">a</span>','aria-label="Text size and contrast" ').replace('padding: 0 16px','padding: 0; width: 52px')
    return f'<header style="flex: 0 0 auto; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 12px; border-bottom: 1px solid {C["bar_border"]}; background: {C["bg"]}; box-sizing: border-box">{back}<div style="flex: 1"></div>{ctl}</header>'
def board(dev,xl,C,title):
    w,h,fold=DEV[dev]; s=2 if xl else 1; body=22*s; phone=dev=='Phone'
    h1=max(body,min(body*1.5,0.13*w)); pad=16 if phone else 32
    btnfs={'PadL':29,'PadP':29,'Lap':29,'Phone':27}[dev]*s; btnh=(80 if not xl else (149 if not phone else 136))
    play=f'<svg aria-hidden="true" width="{int(btnfs*0.9)}" height="{int(btnfs*0.9)}" viewBox="0 0 24 24" style="flex: 0 0 auto"><path d="M7 4.5v15l12.5-7.5z" fill="{C["on_btn"]}"/></svg>'
    btn=f'<a href="PhoneListenSample.dc.html" style="display: flex; align-items: center; justify-content: center; gap: 14px; min-height: {btnh}px; border-radius: 18px; background: {C["btn"]}; color: {C["on_btn"]}; font-size: {btnfs}px; font-weight: 800; line-height: 1.15; text-decoration: none; text-align: center; padding: 12px 16px; box-sizing: border-box">{play}<span>Start the sample call</span></a>'
    content=(f'<h1 style="margin: 0; font-family: {SERIF}; font-weight: 500; font-size: {h1:.0f}px; line-height: 1.15">Sample call</h1>'
             f'<p style="margin: 0; font-size: {body}px; line-height: 1.35">This plays a made-up scam call so you can see what I do. It doesn\'t use your microphone.</p>' + ('' if (phone and xl) else btn))
    pinned = (f'<div data-pin style="flex: 0 0 auto; padding: 12px 16px; border-top: 1px solid {C["bar_border"]}; background: {C["bg"]}">{btn}</div>' if (phone and xl) else '')
    root=(f'<div data-root style="width: {w}px; height: {h}px; overflow: hidden; display: flex; flex-direction: column; font-family: {SANS}; color: {C["text"]}; background: {C["bg"]}">{bar(C,fold,xl)}'
          f'<main style="flex: 1 1 0; min-height: 0; overflow: auto"><div style="max-width: 760px; margin: 0 auto; padding: {pad if not xl or not phone else 16}px; display: flex; flex-direction: column; gap: {16 if not xl else 24}px">{content}</div></main>{pinned}</div>')
    font=f'<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&amp;family=Newsreader:opsz,wght@6..72,500&amp;display=swap" rel="stylesheet">'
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
{font}
<style>
body{{margin:0}}
a{{color:{C["text"]}}}
button{{font-family:inherit;cursor:pointer}}
</style>
</helmet>
{root}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''
names={'PadL':'iPad landscape (primary)','PadP':'iPad portrait','Lap':'Laptop','Phone':'Second phone'}
out={}
import os; os.makedirs('root/project',exist_ok=True)
for dev in DEV:
    for xl in (False,True):
        f=f'{dev}Sample{"XL" if xl else ""}.dc.html'; t=f'{names[dev]}: Sample call start{", biggest text" if xl else ""}'
        open('root/project/'+f,'w').write(board(dev,xl,OLD,t)); out[f]=t
f='PadLSampleBrand.dc.html'; t='iPad landscape: Sample call start, in the #60 brand (preview)'
open('root/project/'+f,'w').write(board('PadL',False,NEW,t)); out[f]=t
json.dump(out,open('boards.json','w'),indent=1)
