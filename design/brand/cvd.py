# Machado, Oliveira & Fernandes 2009, severity 1.0 matrices (linear RGB)
import json, math
M={'protan':[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]],
   'deutan':[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],
   'tritan':[[1.255528,-0.076749,-0.178779],[-0.078411,0.930809,0.147602],[0.004733,0.691367,0.303900]]}
def lin(h):
    h=h.lstrip('#');c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return [x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in c]
def lab(l):
    l=[min(max(v,0),1) for v in l]
    X=0.4124*l[0]+0.3576*l[1]+0.1805*l[2];Y=0.2126*l[0]+0.7152*l[1]+0.0722*l[2];Z=0.0193*l[0]+0.1192*l[1]+0.9505*l[2]
    X/=0.95047;Z/=1.08883
    f=lambda t:t**(1/3) if t>0.008856 else 7.787*t+16/116
    return (116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z)))
def sim(h,k):
    l=lin(h);m=M[k];return [sum(m[i][j]*l[j] for j in range(3)) for i in range(3)]
brand='#1F4E8C'
st={'calm green #1E6B33':'#1E6B33','Be careful amber #7A4B00':'#7A4B00','STOP red #9E1B14':'#9E1B14'}
res=[]
for name,c in st.items():
    row={'status':name}
    for k in ['normal','protan','deutan','tritan']:
        a=lab(lin(brand) if k=='normal' else sim(brand,k));b=lab(lin(c) if k=='normal' else sim(c,k))
        row[k]=round(math.dist(a,b),1)
    res.append(row);print(row)
json.dump(res,open('cvd.json','w'))
