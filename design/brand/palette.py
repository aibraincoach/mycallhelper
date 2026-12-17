import json
from contrast import cr, lum
N=dict(bg='#FAF7F2',surface='#FFFFFF',text='#1A1F2B',muted='#3E4654',brand='#1F4E8C',brand_strong='#173B6B',on_brand='#FFFFFF',brand_tint='#E8EFF7',tint='#EEF0F3',border='#767B86',panel_border='#E4E5E8',ok='#1E6B33',careful_text='#7A4B00',careful_bg='#FFF3C4',careful_ink='#1A1F2B',stop='#9E1B14',stop_text='#FFFFFF')
H=dict(bg='#FFFFFF',surface='#FFFFFF',text='#000000',muted='#000000',brand='#0F2E57',brand_strong='#0F2E57',on_brand='#FFFFFF',brand_tint='#FFFFFF',tint='#FFFFFF',border='#000000',panel_border='#000000',ok='#1E6B33',careful_text='#7A4B00',careful_bg='#FFF3C4',careful_ink='#000000',stop='#A00000',stop_text='#FFFFFF')
pairs=[('text','bg','Body text on page'),('text','surface','Body text on cards and top bar'),('muted','bg','Secondary text on page'),('muted','surface','Secondary text on cards'),('text','brand_tint','Text on brand tint'),('muted','brand_tint','Secondary text on brand tint'),('text','tint','Text on warm tint'),('brand','bg','Brand-blue text and links on page'),('brand','surface','Brand-blue text and links on cards'),('brand','brand_tint','Brand-blue text on brand tint'),('on_brand','brand','White on brand button'),('on_brand','brand_strong','White on pressed button'),('careful_ink','careful_bg','Text on Be careful fill'),('stop_text','stop','White on STOP')]
ui=[('border','bg','Control outline on page (non-text, needs 3:1)'),('border','surface','Control outline on card (non-text, needs 3:1)'),('brand','bg','Focus ring on page (non-text, needs 3:1)')]
out={'normal':N,'high':H,'rows':[]}
for fg,bg,label in pairs:
    out['rows'].append(dict(label=label,fg=fg,bg=bg,n=[N[fg],N[bg],round(cr(N[fg],N[bg]),2)],h=[H[fg],H[bg],round(cr(H[fg],H[bg]),2)],need=7))
for fg,bg,label in ui:
    out['rows'].append(dict(label=label,fg=fg,bg=bg,n=[N[fg],N[bg],round(cr(N[fg],N[bg]),2)],h=[H[fg],H[bg],round(cr(H[fg],H[bg]),2)],need=3))
for r in out['rows']: print(f"{r['label']:48} N {r['n'][0]}/{r['n'][1]} {r['n'][2]:5}  H {r['h'][0]}/{r['h'][1]} {r['h'][2]:5}  need {r['need']}  {'OK' if min(r['n'][2],r['h'][2])>=r['need'] else 'FAIL'}")
json.dump(out,open('palette.json','w'),indent=1)
