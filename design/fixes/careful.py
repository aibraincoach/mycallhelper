import re,sys,json
TRI=lambda sz:f'<svg aria-hidden="true" width="{sz}" height="{sz}" viewBox="0 0 24 24" style="flex-shrink: 0"><path d="M12 2.5l10.5 18.5H1.5z" fill="#7A4B00"/><path d="M12 9.5v5" stroke="#FFF3C4" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.4" fill="#FFF3C4"/></svg>'
def build(name, level=0):
    s=open(f'src/{name}.dc.html').read()
    phone=name.startswith('Phone'); xl=name.endswith('XL')
    b=int(re.search(r'<ul style="margin: 0; padding-left: \d+px; display: flex; flex-direction: column; gap: \d+px; font-size: (\d+)px',s).group(1))
    t=round(b*1.15)
    i=s.find('<section aria-label="Advice"'); j=s.find('<section aria-label="Notes"')
    head=s[i:s.find('>',i)+1]; 
    hide=lambda n: level>=n
    card=(f'<div style="border-radius: 14px; background: #FFF3C4; border: 2px solid #7A4B00; padding: {12 if phone else 16}px; display: flex; flex-direction: column; gap: 8px; color: #1A1A1A">'
          f'<div style="display: flex; align-items: center; gap: 10px; font-size: {t}px; font-weight: 800; line-height: 1.2">{TRI(round(t*0.95))}<span>Be careful</span></div>'
          + ('' if hide(2) else f'<div style="font-size: {b}px; line-height: 1.35">Something in this call is a warning sign.</div>')
          + ('' if hide(1) else f'<div style="background: #FFFFFF; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; font-size: {b}px; line-height: 1.35"><span>They said: <b>“It\'ll be cut off today.”</b></span><span>Real companies don\'t rush you like this.</span></div>')
          + '</div>')
    todo=("Don't give out any information." if hide(3) else "Don't give out any information. Ask who they are and say you'll call back.")
    advice=head+card+f'<div style="font-size: {b}px; line-height: 1.35; font-weight: 700">{todo}</div></section>\n'
    s=s[:i]+advice+s[j:]
    # notes: newest = trigger, highlighted
    s=s.replace('<li style="">Says my account will be cut off today</li><li style="font-weight: 700;">Offering a $50 credit because I\'m a loyal customer</li>',
                '<li style="font-weight: 700; background: #FFE58A; border-radius: 6px; padding: 2px 8px; margin-left: -8px">Says my account will be cut off today</li>')
    assert 'FFE58A' in s, name
    if phone and xl:  # packet 4.4: tab switch hidden on phones at 175%+ during a warning
        s=re.sub(r'<button style="[^"]*">Everything said</button>','',s)
    if phone and hide(4):
        s=re.sub(r'<div style="flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: [^"]*"><svg[^>]*><path[^>]*/></svg>I can hear the call.</div>','',s,count=1)
    s=s.replace('font-size: 16px; color: #2F5310;','font-size: 16px; color: #45443E;').replace('stroke="#2F5310" stroke-width="2.4"','stroke="#45443E" stroke-width="2.4"',1)
    s=re.sub(r'<title>[^<]*</title>',f'<title>{name.replace("Listen","Careful")}: Be careful (drop steps used: {level})</title>',s)
    return s
if __name__=='__main__':
    name,level=sys.argv[1],int(sys.argv[2])
    open(f'out/{name.replace("Listen","Careful")}.dc.html','w').write(build(name,level))
