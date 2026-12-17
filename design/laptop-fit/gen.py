import re,sys
def tag(s,snip,n):
    i=s.index(snip); j=max(s.rfind('<div ',0,i),s.rfind('<a ',0,i))
    k=s.index(' ',j)+1
    return s[:k]+f'data-drop="{n}" '+s[k:]
def sayth(xl):
    f=44 if xl else 22; b=40 if xl else 20
    return (f'<div data-say style="border-radius: 14px; background: #FFFFFF; border: 2px solid #1F1F1C; padding: {16 if xl else 14}px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px">'
            f'<div style="flex: 1 1 300px; font-size: {f}px; font-weight: 700; line-height: 1.25"><span data-drop="2">Say this: </span>&#8220;<span data-drop="2">Just so you know, t</span><span data-undrop="2" style="display:none">T</span>his call is being recorded.&#8221;</div>'
            f'<button style="flex: 0 0 auto; min-height: {72 if xl else 52}px; padding: 0 {20 if xl else 18}px; border-radius: 12px; border: 2px solid #1F1F1C; background: #1F1F1C; color: #FFFFFF; font-size: {b}px; font-weight: 800">I said it</button></div>')
src={k:open(f'src/{k}.dc.html').read() for k in ['LapStop','LapStopXL','LapListen','LapListenXL','PhoneStopXL']}
out={}
s=src['LapStop']
s=tag(s,'Emailed Sarah',1); s=tag(s,'<b>Why:</b>',2); s=tag(s,"Don't share any codes. Don't install",3)
out['LapStopFit']=s
s=src['LapStopXL']
s=tag(s,'Emailed Sarah',1); s=tag(s,"Don't share any codes.</div>",2)
s=s.replace('<svg aria-hidden="true" width="76" height="76"','<svg data-shrink aria-hidden="true" width="76" height="76"').replace('<div style="font-size: 61px; font-weight: 900','<div data-shrinkw style="font-size: 61px; font-weight: 900')
out['LapStopFitXL']=s
for k,xl in [('LapListen',False),('LapListenXL',True)]:
    s=src[k]
    m=re.search(r'<section aria-label="Advice"[^>]*>',s); s=s[:m.end()]+sayth(xl)+s[m.end():]
    c=tag(s,"I'm listening. Talk as you normally would.",1)
    c=c.replace('<div data-say','<div data-say style="display:none" data-x').replace('data-x style=','data-y=')
    out[k.replace('Listen','CalmFit')]=c
    i=s.index('No warning signs'); j=s.rfind('<div style="border-radius: 14px',0,i)
    # remove the calm card: find its end by counting divs
    d=0;p=j
    while True:
        a=s.find('<div',p);e=s.find('</div>',p)
        if a!=-1 and a<e: d+=1;p=a+4
        else:
            d-=1;p=e+6
            if d==0: break
    out[k.replace('Listen','SayFit')]=s[:j]+s[p:]
s=src['PhoneStopXL']
s=s.replace('This is a false alarm</a>','This is a false alarm</a><div data-drop="1" style="font-size: 16px">Your notes are saved.</div>')
out['PhoneStopFitXL']=s
for k,v in out.items(): open(f'out_{k}.dc.html','w').write(v)
print(list(out))
