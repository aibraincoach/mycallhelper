import re,sys
def build(name, level=0):
    s=open(f'src/{name}.dc.html').read()
    phone=name.startswith('Phone')
    b=int(re.search(r'<ul style="margin: 0; padding-left: \d+px; display: flex; flex-direction: column; gap: \d+px; font-size: (\d+)px',s).group(1))
    t=b if level>=2 else round(b*1.15)
    # status card = first div inside Advice
    i=s.find('<section aria-label="Advice"'); i=s.find('>',i)+1
    # find end of status card div by depth
    d=0;k=i
    while True:
        o=s.find('<div',k); c=s.find('</div>',k)
        if o!=-1 and o<c: d+=1;k=o+4
        else: d-=1;k=c+6
        if d==0: break
    ico=f'<svg aria-hidden="true" width="{round(t*0.95)}" height="{round(t*0.95)}" viewBox="0 0 24 24" style="flex-shrink: 0"><circle cx="12" cy="12" r="10" fill="none" stroke="#1F1F1C" stroke-width="2.4"/><path d="M12 7v6" stroke="#1F1F1C" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="16.8" r="1.4" fill="#1F1F1C"/></svg>'
    long_t="I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust."
    if level>=2: long_t="If you're not sure about this call, hang up and call back on a number you trust."
    card=(f'<div style="border-radius: 14px; background: #FFFFFF; border: 2px solid #1F1F1C; padding: {12 if phone else 16}px; display: flex; flex-direction: column; gap: 8px; color: #1F1F1C; text-align: left">'
          f'<div style="display: flex; align-items: flex-start; gap: 10px; text-align: left; font-size: {t}px; font-weight: 800; line-height: 1.2">{ico}<span style="flex: 1 1 auto; min-width: 0; text-align: left">Something went wrong on our side</span></div>'
          f'<div style="font-size: {b}px; line-height: 1.35">{long_t}</div>'
          f'<a href="#" style="align-self: flex-start; display: flex; align-items: center; justify-content: center; min-height: 56px; padding: 8px 24px; border-radius: 999px; background: #1F1F1C; color: #FFFFFF; font-size: {b}px; font-weight: 700; text-decoration: none; box-sizing: border-box">Try again</a></div>')
    s=s[:i]+card+s[k:]
    if level>=1:  # drop the reference card / one-line hang-up reminder below the card
        a=s.find('<section aria-label="Advice"'); e=s.find('</section>',a)
        inner_start=s.find(card,a)+len(card); s=s[:inner_start]+s[e:]
    if level>=2:  # phone at 175%+: like STOP, the problem takes the whole screen and the notes wait
        a=s.find('<section aria-label="Notes"'); depth=0; k=a
        while True:
            o=s.find('<section',k+1); c=s.find('</section>',k+1)
            if o!=-1 and o<c: depth+=1; k=o
            else:
                if depth==0: break
                depth-=1; k=c
        s=s[:a]+s[c+10:]
        s=s.replace('<section aria-label="Advice" data-pin style="flex: 0 0 auto;','<section aria-label="Advice" data-pin style="flex: 1 1 0;',1)
    # hearing line off while the problem shows
    s=re.sub(r'<div style="flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: [^"]*"><svg[^>]*><path[^>]*/></svg>I can hear the call.</div>','',s,count=1)
    # pill keeps the time; notes newest no longer bold-highlighted
    s=re.sub(r'<title>[^<]*</title>',f'<title>{name.replace("Listen","Problem")}: listening problem (drop steps used: {level})</title>',s)
    return s
if __name__=='__main__':
    n,l=sys.argv[1],int(sys.argv[2]); open(f'out/{n.replace("Listen","Problem")}.dc.html','w').write(build(n,l))
