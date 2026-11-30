def L(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    c=[x/12.92 if x<=0.03928 else ((x+0.055)/1.055)**2.4 for x in c]
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def cr(a,b):
    a,b=L(a),L(b); return (max(a,b)+0.05)/(min(a,b)+0.05)
P={
'light':dict(bg='#F7F6F2',surface='#EFEDE6',surface2='#E4E1D8',fg='#181A18',muted='#4F534D',subtle='#5E625B',neutral='#858980',border='#D6D2C7',borderS='#8A8679',accent='#0D5C75',success='#0E6B4C',warning='#8C5200',error='#B4232C',
  t_accent='#E0E9EA',t_success='#E1EBE4',t_warning='#F1E8D8',t_error='#F4E3E0',f_accent='#0D5C75',f_error='#B4232C',f_success='#0E6B4C',f_warning='#8C5200',ink='#181A18',onink='#F7F6F2',on='#FFFFFF',
  ground='#ECEAE3',normal='#3E423D',unknown='#7A7E76',maint='#56657A',warn='#A66800',down='#C42B33',
  c1='#0D5C75',c2='#A8461C',c3='#5C615A',c4='#4F6B2A',c5='#4A5D78'),
'dark':dict(bg='#111312',surface='#181B19',surface2='#222623',fg='#ECEDE8',muted='#A7ABA3',subtle='#8C9088',neutral='#6B6F68',border='#2C302C',borderS='#6A6E66',accent='#5BB8D4',success='#45C28E',warning='#E4AA45',error='#F2736B',
  t_accent='#18292E',t_success='#172A21',t_warning='#2E2615',t_error='#34201E',f_accent='#1D6A82',f_error='#B5373D',f_success='#1F7350',f_warning='#94590A',ink='#262A27',onink='#ECEDE8',on='#FFFFFF',
  ground='#141715',normal='#C5C9C1',unknown='#6E7269',maint='#8C9BB0',warn='#E4AA45',down='#FF6E66',
  c1='#5BB8D4',c2='#E8875C',c3='#A0A59D',c4='#9CC062',c5='#9DB0CC')}
for m,p in P.items():
    print('==',m)
    for t in ['fg','muted','subtle','accent','success','warning','error']:
        print(f"{t:8}", *[f"{cr(p[t],p[g]):5.2f}" for g in ('bg','surface','surface2')], 'tint' if t in('accent','success','warning','error') else '', f"{cr(p[t],p['t_'+t]):5.2f}" if 't_'+t in p else '')
    for t in ['neutral','borderS']: print(f"{t:8} graphic bg {cr(p[t],p['bg']):.2f} surf {cr(p[t],p['surface']):.2f}")
    print('on fill accent',round(cr(p['on'],p['f_accent']),2),'error',round(cr(p['on'],p['f_error']),2))
    print('map ground:',*[f"{k}={cr(p[k],p['ground']):.2f}" for k in ('normal','unknown','maint','warn','down','accent')])
    print('chart on bg:',*[f"{k}={cr(p[k],p['bg']):.2f}" for k in ('c1','c2','c3','c4','c5')])
# Machado 2009 deuteranopia severity 1.0, applied in linear RGB
M=[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]]
def lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return [x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in c]
def deut(h):
    c=lin(h); return [max(0,min(1,sum(M[i][j]*c[j] for j in range(3)))) for i in range(3)]
def lab(c):
    X=0.4124*c[0]+0.3576*c[1]+0.1805*c[2];Y=0.2126*c[0]+0.7152*c[1]+0.0722*c[2];Z=0.0193*c[0]+0.1192*c[1]+0.9505*c[2]
    f=lambda t:t**(1/3) if t>0.008856 else 7.787*t+16/116
    x,y,z=f(X/0.9505),f(Y),f(Z/1.089); return (116*y-16,500*(x-y),200*(y-z))
def dE(a,b): A,B=lab(deut(a)),lab(deut(b)); return sum((A[i]-B[i])**2 for i in range(3))**.5
for m,p in P.items():
    print('== deutan dE76',m,'text success/error',round(dE(p['success'],p['error']),1),'warn/error',round(dE(p['warning'],p['error']),1),
      '| map normal/down',round(dE(p['normal'],p['down']),1),'warn/down',round(dE(p['warn'],p['down']),1),'unknown/normal',round(dE(p['unknown'],p['normal']),1))
    print('  chart c4,c5 on bg',round(cr(p['c4'],p['bg']),2),round(cr(p['c5'],p['bg']),2),'c1/c5 deut dE',round(dE(p['c1'],p['c5']),1),'c2/c4',round(dE(p['c2'],p['c4']),1))
for m,p in P.items():
    print('== fills',m,*[f"on/{k}={cr(p['on'],p['f_'+k]):.2f}" for k in ('accent','error','success','warning')],f"onink/ink={cr(p['onink'],p['ink']):.2f}")
