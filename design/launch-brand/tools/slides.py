import base64,os
mark=open('mch-mark.svg').read().replace('width="512" height="512"','width="44" height="44"')
def img(f): return 'data:image/png;base64,'+base64.b64encode(open(f'src/{f}.png','rb').read()).decode()
S=[
 ('01-hero','Notes for your phone calls. A STOP for scams.','Put the call on speaker next to an iPad or laptop. If the caller asks for a code, the screen says hang up.',[('stop-ipad',1180,820)]),
 ('02-how-it-works','Works with the phone you already have.','Three steps, written for people who don\'t like apps. Nothing to install.',[('welcome-ipad',1180,820)]),
 ('03-notes','Notes as you talk, in plain words.','Plain words in big type. The newest note is always at the bottom.',[('calm-ipad',1180,820)]),
 ('04-warnings','\u201cBe careful\u201d first. STOP when it counts.','It quotes what the caller said and why it\'s a warning sign, then tells you what to do.',[('careful-ipad',1180,820)]),
 ('05-summary','A short summary after every call.','What the call was about, the warning signs it heard, and what to do next.',[('summary',1180,820)]),
 ('06-my-calls','Every call, remembered.','Calls are saved on your own device, so you can look up what the doctor said days later.',[('my-calls',1180,820)]),
 ('07-eyes','Made for older eyes.','Text up to 200%, high contrast, and nothing important ever scrolls off the screen.',[('stop-phone-200',360,780),('stop-ipad-200-hc',1180,820)]),
]
for name,h,sub,shots in S:
    if len(shots)==1:
        f,w,hh=shots[0]; sc=760/w; dev=f'<div class="dev" style="width:{round(w*sc)}px;height:{round(hh*sc)}px"><img src="{img(f)}"></div>'
    else:
        (f1,w1,h1),(f2,w2,h2)=shots; s1=560/h1; s2=470/w2
        dev=(f'<div style="position:relative;width:800px;height:620px">'
             f'<div class="dev" style="position:absolute;left:310px;top:130px;width:{round(w2*s2)}px;height:{round(h2*s2)}px"><img src="{img(f2)}"></div>'
             f'<div class="dev phone" style="position:absolute;left:0;top:0;width:{round(w1*s1)}px;height:{round(h1*s1)}px"><img src="{img(f1)}"></div></div>')
    html=f'''<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Newsreader:opsz,wght@6..72,500&display=swap" rel="stylesheet">
<style>html,body{{margin:0}}body{{width:1270px;height:760px;background:#FAF7F2;font-family:Inter,sans-serif;color:#1A1F2B;display:flex;align-items:center;gap:40px;padding:0 0 0 56px;box-sizing:border-box;overflow:hidden}}
.txt{{flex:0 0 360px;display:flex;flex-direction:column;gap:22px}}
.brand{{display:flex;align-items:center;gap:12px;font-family:Newsreader,serif;font-weight:500;font-size:26px;color:#1F4E8C}}
h1{{margin:0;font-family:Newsreader,serif;font-weight:500;font-size:50px;line-height:1.08;letter-spacing:-0.5px}}
p{{margin:0;font-size:22px;line-height:1.4;color:#3E4654}}
.dev{{border:12px solid #1A1F2B;border-radius:26px;overflow:hidden;box-shadow:0 18px 40px rgb(26 31 43/18%);background:#fff;box-sizing:content-box}}
.dev img{{display:block;width:100%;height:100%}}
.phone{{border-width:10px;border-radius:30px}}
.wrap{{flex:1;display:flex;align-items:center;justify-content:flex-start}}</style></head>
<body><div class="txt"><div class="brand">{mark}My Call Helper</div><h1>{h}</h1><p>{sub}</p></div><div class="wrap">{dev}</div></body></html>'''
    open(f'html/{name}.html','w').write(html)
print('ok')
