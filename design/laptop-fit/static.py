import re,json
plan={'LapStopFit':{630:0,480:2},'LapStopFitXL':{630:0,480:3},'LapSayFit':{630:0,480:0},'LapSayFitXL':{630:0,480:2},'LapCalmFit':{630:0,480:0},'LapCalmFitXL':{630:0,480:1},'PhoneStopFitXL':{700:1}}
names={'LapStopFit':'Laptop: STOP','LapStopFitXL':'Laptop: STOP, biggest text','LapSayFit':'Laptop: start of call, Say this','LapSayFitXL':'Laptop: start of call, Say this, biggest text','LapCalmFit':'Laptop: calm','LapCalmFitXL':'Laptop: calm, biggest text','PhoneStopFitXL':'Second phone: STOP, biggest text, notes-saved line dropped'}
made=[]
for n,hs in plan.items():
    src=open(f'out_{n}.dc.html').read()
    for H,lv in hs.items():
        s=src
        for k in range(1,lv+1):
            s=re.sub(f'data-drop="{k}" style="([^"]*)"',lambda m:f'data-drop="{k}" style="{m.group(1)}; display: none"',s)
            s=re.sub(f'<span data-drop="{k}">',f'<span data-drop="{k}" style="display: none">',s)
            s=s.replace(f'data-undrop="{k}" style="display:none"',f'data-undrop="{k}"')
        if lv>=3 and 'data-shrink' in s:
            s=s.replace('data-shrink aria-hidden="true" width="76" height="76"','data-shrink aria-hidden="true" width="56" height="56"').replace('data-shrinkw style="font-size: 61px','data-shrinkw style="font-size: 46px')
        w=360 if n.startswith('Phone') else 1366
        s=re.sub(r'(<div data-root style="width: \d+px; height: )\d+px',lambda m:m.group(1)+f'{H}px',s)
        s=re.sub(r'"\$preview":\{"width":\d+,"height":\d+\}',f'"$preview":{{"width":{w},"height":{H}}}',s)
        t=f'{names[n]}, {H}px visible (drop steps used: {lv})'
        s=re.sub(r'<title>[^<]*</title>',f'<title>{t}</title>',s)
        fn=f'{n.replace("Fit","")}{H}'
        open(f'out/{fn}.dc.html','w').write(s); made.append((fn,w,H,t))
json.dump(made,open('out/made.json','w'));print(made)
