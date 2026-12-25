// Tables. mat(p) décrit la surface en centimètres : couleur, relief (cm), rugosité. fin() remplace l'éclairage si besoin.
// Dans fin : p, sh (ombre 0..1), K (couleur cuite), litt (éclairage standard), ombre(p) (ombre relue ailleurs).
const c = (nom, a, b, d) => ({ nom, a, b, c: d });
export const TABLES = [
  // ————— Matières
  { id: 'feutre', nom: 'Feutre', fam: 0, fric: .75, rest: .18, son: 'feutre', barre: ['#3a2215', '#f3e2c4'],
    coul: [c('Vert', '#0f5c3a', '#0a4029', '#d9b45a'), c('Bordeaux', '#6b1524', '#470c17', '#d9b45a'), c('Nuit', '#1a2c57', '#101c3b', '#c9ccd6')],
    mat: `float f=n2(p*vec2(34.,30.))*.5+n2(p*78.+n2(p*9.)*3.)*.5; float g=f2(p*.55); col=mix(uB,uA,.35+.75*g)*(.8+.4*f); h=.012*f; r=1.; float d=.36-bd(p); float l=smoothstep(.035,.015,abs(d))+smoothstep(.02,.008,abs(d+.13)); col=mix(col,uC*.8,clamp(l,0.,1.)*.75*(.8+.3*f));` },
  { id: 'chene', nom: 'Planches', fam: 0, fric: .45, rest: .38, son: 'bois', barre: ['#2a170b', '#f0dcc0'],
    coul: [c('Chêne', '#b98750', '#7a4d24', '#2a1608'), c('Noyer', '#6e452a', '#3a2010', '#140a04'), c('Blanchi', '#d8cdbb', '#a89a84', '#5a4f40')],
    mat: `float w=2.55; float i=floor(p.x/w+.5); vec2 q=vec2(p.x-i*w,p.y+h2(vec2(i,3.))*40.); float sd=h2(vec2(i,7.))*30.; float ax=(h2(vec2(i,1.))-.5)*1.6; float u=(q.x-ax)*(1.+.25*sin(q.y*.22+sd)); float n=n2(vec2(q.x*1.1+sd,q.y*.22)); float a=fract(sqrt(u*u*9.+pow(q.y*.10+n*2.4,2.)*1.4)*1.9+n*1.2); a=smoothstep(0.,.7,a)*smoothstep(1.,.82,a); float f=n2(vec2(q.x*52.+sd,q.y*2.)); float po=smoothstep(.72,.9,n2(vec2(q.x*70.,q.y*5.+sd)));
      col=mix(uA,uB,a*.55+f*.22)*(.86+.28*h2(vec2(i,5.))); col=mix(col,uC,po*.45); float j=abs(abs(q.x)-w*.5); float jo=smoothstep(.045,.012,j); col=mix(col,uC*.4,jo); h=-.05*jo-.006*f-.01*po; r=.5+.25*f;` },
  { id: 'cuir', nom: 'Cuir surpiqué', fam: 0, fric: .6, rest: .2, son: 'feutre', barre: ['#1d0f09', '#e9d3b4'],
    coul: [c('Cognac', '#8f4a22', '#4a210d', '#e6c98f'), c('Noir', '#26211f', '#0e0c0b', '#b5452c'), c('Vert anglais', '#1e3d2c', '#0c1f15', '#d8bd7a')],
    mat: `vec2 q=p*5.2+.5*vec2(n2(p*2.),n2(p*2.+7.)); vec3 g=cel2(q); vec3 g2=cel2(q*2.3+4.); float cr=smoothstep(.0,.28,g.y)*(.7+.3*smoothstep(0.,.25,g2.y)); float t=f2(p*.6); col=mix(uB,uA,.25+.95*t)*(.62+.44*cr); h=.028*cr; r=.62-.18*cr; float d=bd(p)-.45; float al=uS.x*.5-abs(p.x)<bd(p)+.001?p.y:p.x; float st=smoothstep(.05,.03,abs(d))*step(.28,fract(al*2.6)); float si=smoothstep(.10,.0,abs(d)); h-=.03*si; h+=.05*st; col*=1.-.4*si; col=mix(col,uC,st);` },
  { id: 'ardoise', nom: 'Ardoise', fam: 0, fric: .5, rest: .42, son: 'pierre', barre: ['#14181b', '#dfe6e8'],
    coul: [c('Ardoise', '#3c464b', '#20272b', '#8c979a'), c('Schiste', '#5a4f4a', '#322a27', '#a89a90')],
    mat: `float a=f2(p*vec2(.5,.9)+3.); float e=0.; for(int i=0;i<4;i++){ float f=float(i); float l=f2(p*.42+f*9.)*1.3+.1*f2(p*4.)-.35-f*.16; e+=smoothstep(.0,.03,l); } col=mix(uB,uA,.3+.8*a)*(.8+.1*e); float g=n2(p*60.); col*=.9+.2*g; float cr=smoothstep(.62,.8,f2(p*vec2(1.6,.35)+20.)); col=mix(col,uC,cr*.16); h=.045*e+.02*f2(p*3.)+.004*g; r=.62+.2*g;` },
  { id: 'terrazzo', nom: 'Terrazzo', fam: 0, fric: .35, rest: .5, son: 'pierre', poli: 1, barre: ['#ece7df', '#33302c'],
    coul: [c('Clair', '#ece6dc', '#d17a5c', '#3f6f69'), c('Nuit', '#25282e', '#e6b8a2', '#8fb8c9'), c('Rose', '#e9c3b8', '#8a3a3a', '#f7efe6')],
    mat: `col=uA*(.95+.08*n2(p*30.)); for(int i=0;i<3;i++){ float f=float(i); vec2 q=p*(1.15+f*1.35)+f*13.+.25*vec2(n2(p*3.+f),n2(p*3.+9.)); vec3 g=cel2(q); float k=step(.34+.08*f,g.z)*smoothstep(.10,.13,g.y)*smoothstep(.52,.48,g.x); float s=h2(vec2(g.z*91.,f)); vec3 t=s<.34?uB:s<.62?uC:s<.82?mix(uB,vec3(1),.55):mix(uA,vec3(.02),.62); col=mix(col,t*(.92+.16*n2(p*22.)),k); } h=0.; r=.2;` },
  { id: 'echiquier', nom: 'Marbre en damier', fam: 0, fric: .32, rest: .5, son: 'pierre', poli: 1, barre: ['#101114', '#efece4'],
    coul: [c('Noir et blanc', '#eae7e1', '#17181c', '#9a9fa8'), c('Rouge', '#ecdfd2', '#6a1c1c', '#c98f80')],
    mat: `float t=min(uS.x,uS.y)/4.; vec2 q=p/t+vec2(0.,.0); vec2 i=floor(q); float k=mod(i.x+i.y,2.); vec2 o=p+h22(i)*40.; vec2 w=o*.7+1.3*vec2(f2(o*.6),f2(o*.6+5.)); float v=pow(1.-abs(2.*n2(w*1.4)-1.),10.)+.5*pow(1.-abs(2.*n2(w*3.4)-1.),14.); col=k<.5?mix(uA,uC,v*.6+.14*f2(w)):mix(uB,uC,v*.55); vec2 e=abs(fract(q)-.5); float j=smoothstep(.492,.498,max(e.x,e.y)); col*=1.-.5*j; h=-.02*j; r=.13;` },

  // ————— Graphiques
  { id: 'prairie', nom: 'Prairie pixel', fam: 1, fric: .7, rest: .22, son: 'herbe', plat: 1, barre: ['#193c3e', '#ffffff'],
    coul: [c('Printemps', '#63c74d', '#3e8948', '#feae34'), c('Automne', '#e4a672', '#b86f50', '#e43b44'), c('Donjon', '#5a6988', '#3a4466', '#8b9bb4')],
    pre: `vec2 pix(vec2 p){ return (floor(p/uPix)+.5)*uPix; }`,
    mat: `vec2 q=floor(p/uPix); vec2 ce=floor(q/16.); vec2 l=mod(q,16.); float a=h2(ce+3.); col=uA; float zo=n2(q*.035); col=mix(uA,mix(uA,uB,.35),step(.56,zo+.12*bayer(q)));
      if(uV<1.5){ vec2 o=floor(h22(ce)*9.)+3.; vec2 d=l-o; if(a<.62){ if((abs(d.x)==2.&&d.y>=0.&&d.y<3.)||(d.x==0.&&d.y>=0.&&d.y<2.))col=uB; } else if(a>.86){ float m=abs(d.x)+abs(d.y); if(m<1.)col=vec3(1.); else if(m<2.)col=uC; if(d.x==0.&&d.y<-1.&&d.y>-4.)col=uB; } if(h2(q+.5)>.988)col=mix(uA,vec3(1),.35); }
      else { vec2 b=vec2(mod(q.x+mod(floor(q.y/8.),2.)*8.,16.),mod(q.y,8.)); if(b.y<1.||b.x<1.)col=uB*.6; else if(b.y>6.||b.x<2.)col=uC; if(h2(q)>.96)col=uB; } h=0.; r=1.;`,
    fin: `float o=ombre(pix(p)); return mix(K*vec3(.40,.42,.62),K,step(.5,o));` },
  { id: 'croquis', nom: 'Carnet à croquis', fam: 1, fric: .55, rest: .28, son: 'papier', plat: 1, barre: ['#141210', '#f6f0e2'],
    coul: [c('Papier crème', '#f4ecda', '#141210', '#b9ab8e'), c('Papier noir', '#1b1c1a', '#efece0', '#4a4b46')],
    mat: `float f=f2(p*3.)*.5+n2(p*40.)*.5; col=uA*(.93+.1*f); float t=f2(p*.35+5.); float ta=smoothstep(.02,.0,abs(t-.62)-.004)*.0; col=mix(col,uC,ta+.10*smoothstep(.55,.7,t)); h=.006*f; r=1.;`,
    fin: `float o=1.-ombre(p); vec2 q=p+.02*vec2(n2(p*4.),n2(p*4.+8.)); float a=abs(fract((q.x+q.y)*7.5)-.5)*2.,b=abs(fract((q.x*.75-q.y)*7.5)-.5)*2.; float t=max(smoothstep(.15,-.15,a-o*.62),smoothstep(.15,-.15,b-smoothstep(.55,1.,o)*.5)); return mix(K,uB,t*step(.04,o)*.9);` },
  { id: 'grille', nom: 'Grille néon', fam: 1, fric: .3, rest: .6, son: 'neon', plat: 1, anime: 1, sombre: 1, barre: ['#07050f', '#8ff3ff'],
    coul: [c('Violet', '#0b0618', '#7a2bff', '#ff2a8a'), c('Cyan', '#030d14', '#0f8fb8', '#19e3ff')],
    mat: `col=uA; h=0.; r=1.;`,
    fin: `vec2 g=abs(fract(p+.5)-.5); float d=min(g.x,g.y); float l=smoothstep(.022,.006,d); float gl=exp(-d*16.)*.35; float w=length(p); float on=.5+.5*sin(w*1.1-uT*1.6); on=pow(on,6.); vec3 c=uA+(l*.85+gl)*mix(uB*.55,uC,on); vec2 m=floor(p+.5); c+=uC*smoothstep(.07,.03,length(p-m))*(.4+on); return c*(.35+.65*sh);` },
  { id: 'decoupe', nom: 'Papier découpé', fam: 1, fric: .55, rest: .25, son: 'papier', plat: 1, barre: ['#19334a', '#fdf3e0'],
    coul: [c('Lagon', '#fdf0d5', '#2a9d8f', '#1d3557'), c('Canyon', '#ffe3b3', '#e76f51', '#6d2e46'), c('Forêt', '#eef0d0', '#7aa35a', '#1f4d3a')],
    mat: `col=vec3(0); float best=0.; float v=f2(p*.17+uV*7.+2.)*.9+length(p/uS)*.9; float som=1.; for(int i=0;i<6;i++){ float f=float(i); float s=.42+f*.105; float e=v+.03*sin(f*4.); if(e>s){ best=f+1.; } } float t=best/6.; col=t<.5?mix(uA,uB,t*2.):mix(uB,uC,t*2.-1.);
      vec2 dl=vec2(-.10,.13); float v2=f2((p+dl)*.17+uV*7.+2.)*.9+length((p+dl)/uS)*.9; float b2=0.; for(int i=0;i<6;i++){ float f=float(i); if(v2+.03*sin(f*4.)>.42+f*.105)b2=f+1.; } float omb=step(best+.5,b2); vec2 d3=dl*.55; float v3=f2((p+d3)*.17+uV*7.+2.)*.9+length((p+d3)/uS)*.9; float b3=0.; for(int i=0;i<6;i++){ float f=float(i); if(v3+.03*sin(f*4.)>.42+f*.105)b3=f+1.; } omb=.5*omb+.5*step(best+.5,b3); col*=1.-.32*omb; col*=.95+.08*n2(p*45.)+.03*n2(p*110.); h=0.; r=1.;`,
    fin: `return K*mix(vec3(.55,.55,.66),vec3(1),sh);` },
  { id: 'plan', nom: 'Planche à dessin', fam: 1, fric: .5, rest: .3, son: 'papier', plat: 1, barre: ['#0a2c5a', '#e6f1ff'],
    coul: [c('Cyanotype', '#1a57a3', '#cfe2f7', '#ffffff'), c('Millimétré', '#fbf6ea', '#e58a5a', '#c2502a'), c('Écran', '#0a100d', '#1f7a4c', '#3fdc8a')],
    mat: `col=uA*(.94+.10*f2(p*1.2)); vec2 g=abs(fract(p*5.+.5)-.5)/5.; float a=smoothstep(.010,.004,min(g.x,g.y)); vec2 G=abs(fract(p+.5)-.5); float b=smoothstep(.016,.007,min(G.x,G.y)); col=mix(col,uB,a*.16+b*.30); float d=bd(p)-.3; p.y-=(uBd.y-uBd.x)*.5; col=mix(col,uC,smoothstep(.022,.010,abs(d))*.9); float rg=abs(length(p)-uS.x*.33); col=mix(col,uC,smoothstep(.014,.006,rg)*.5*step(.35,fract(atan(p.y,p.x)*9.))); col=mix(col,uC,smoothstep(.012,.005,min(abs(p.x),abs(p.y)))*step(.25,fract((p.x+p.y)*1.4))*.45*step(length(p),uS.x*.4)); h=0.; r=1.;`,
    fin: `float o=1.-ombre(p); float t=smoothstep(.2,-.2,abs(fract((p.x-p.y)*8.)-.5)*2.-.42)*step(.5,o); return mix(K,uC,t*.55);` },
  { id: 'trame', nom: 'Trame pop', fam: 1, fric: .45, rest: .45, son: 'papier', plat: 1, barre: ['#120d10', '#ffe14d'],
    coul: [c('Jaune', '#ffe14d', '#ff9f1c', '#120d10'), c('Rose', '#ff8fb8', '#f0427a', '#2a0a3a'), c('Ciel', '#8fe0ff', '#2f9df0', '#0a1a4a')],
    mat: `float a=atan(p.y+uS.y*.18,p.x+uS.x*.1); float R=length(p/uS); float ra=step(.5,fract(a/6.2832*22.)); col=mix(uA,mix(uA,vec3(1),.55),ra); vec2 q=mat2(.707,-.707,.707,.707)*p*3.4; float d=length(fract(q)-.5); col=mix(col,uB,smoothstep(.03,-.03,d-smoothstep(.22,.75,R)*.55)); h=0.; r=1.;`,
    fin: `float o=1.-ombre(p); vec2 q=mat2(.707,-.707,.707,.707)*p*6.8; float d=length(fract(q)-.5); return mix(K,uC,smoothstep(.06,-.06,d-o*.62)*step(.02,o));` },

  // ————— Inattendus
  { id: 'sable', nom: 'Sable', fam: 2, fric: .95, rest: .04, son: 'sable', trace: 1, barre: ['#7a5a36', '#fff3dc'],
    coul: [c('Dune', '#e2bf86', '#b98a52', '#fff0cf'), c('Volcan', '#4a4644', '#262322', '#8a8480'), c('Rose', '#eebfa8', '#c98a74', '#fff')],
    mat: `float w=p.y*2.3+1.5*f2(p*.45)*3.+.4*sin(p.x*.8); float ri=.5+.5*sin(w*2.4); ri=pow(ri,1.6); float g=h2(floor(p*70.)); float g2=n2(p*48.); col=mix(uB,uA,.55+.4*ri)*(.84+.26*g2); col=mix(col,uC,step(.985,g)*.6); col=mix(col,uB*.4,step(g,.02)*.6); h=.075*ri+.010*g2+.05*f2(p*.8); r=.95;`,
    trait: `h+=-.20*TR+.10*TB; col*=1.-.20*TR;` },
  { id: 'eau', nom: 'Eau', fam: 2, fric: .12, rest: .15, son: 'eau', eau: 1, anime: 1, poli: 1, barre: ['#07566b', '#e2fbff'],
    coul: [c('Piscine', '#4fd0dc', '#0f8fae', '#eaffff'), c('Étang', '#4a7a58', '#17382f', '#dff0c0'), c('Nuit', '#12305a', '#050f26', '#cfe0ff')],
    mat: `vec2 t=p/1.3; vec2 e=abs(fract(t)-.5); float j=smoothstep(.465,.49,max(e.x,e.y)); vec2 i=floor(t); if(uV<.5){ col=mix(uA,uB,.25+.4*h2(i)); col=mix(col,uC,j*.45); } else { vec3 g=cel2(p*.9); vec3 g2=cel2(p*2.1+4.); col=mix(uB,uA,.2+.35*g.z+.25*g2.z*smoothstep(0.,.2,g2.y)); col*=.6+.5*smoothstep(0.,.22,g.y); } h=0.; r=.08;` },
  { id: 'neige', nom: 'Neige', fam: 2, fric: .85, rest: .04, son: 'neige', trace: 1, barre: ['#5b7894', '#ffffff'],
    coul: [c('Matin', '#f3f8ff', '#b9cfe8', '#ffffff'), c('Crépuscule', '#e6d8f0', '#9a8ac8', '#fff')],
    mat: `float a=f2(p*.35),b=f2(p*2.2); float g=h2(floor(p*60.)); col=mix(uB,uA,.55+.55*a); col=mix(col,vec3(1.35),step(.988,g)); h=.34*a+.05*b+.006*n2(p*40.); r=.8;`,
    trait: `h+=-.26*TR+.07*TB; col=mix(col,uB*.92,TR*.45);` },
  { id: 'nappe', nom: 'Pique-nique', fam: 2, fric: .7, rest: .2, son: 'feutre', barre: ['#7a1016', '#fff5ea'],
    coul: [c('Rouge', '#d3202a', '#fbf7ef', '#8a5a2a'), c('Bleu', '#2a5fb0', '#fbf7ef', '#8a5a2a'), c('Vert', '#3a8a4a', '#fbf7ef', '#8a5a2a')],
    mat: `vec2 q=p+.03*vec2(sin(p.y*.8),sin(p.x*.7)); vec2 k=step(.5,fract(q/1.3)); float m=(k.x+k.y)*.5; vec2 t=q*22.; float tr=mod(floor(t.x)+floor(t.y),2.); float a=k.x>k.y?tr:k.y>k.x?1.-tr:0.; col=mix(uB,uA,m==.5?mix(.38,.62,a):m); vec2 f=abs(fract(t)-.5); float fi=1.-max(f.x,f.y)*1.2; col*=.82+.25*fi; float pl=f2(p*.35+4.); float pli=pow(1.-abs(2.*n2(p*vec2(.28,.12)+pl)-1.),6.); h=.012*fi+.18*pli+.22*pl; r=.95; vec3 g=cel2(p*1.1+9.); float mi=step(.93,g.z)*smoothstep(.13,.09,g.x+.05*n2(p*20.)); col=mix(col,uC,mi); h+=.06*mi;` },
  { id: 'lune', nom: 'Sol lunaire', fam: 2, fric: .8, rest: .1, son: 'sable', trace: 1, legere: .38, barre: ['#101114', '#d8dade'],
    coul: [c('Lune', '#a3a4a6', '#5c5d62', '#d8dade'), c('Mars', '#c06a42', '#6e2f1c', '#f0b088')],
    mat: `float b=f2(p*.8),g=n2(p*46.); h=.12*b+.012*g; float al=0.; for(int i=0;i<4;i++){ float f=float(i),sc=.16*pow(1.9,f); vec2 q=p*sc+f*17.3,ii=floor(q),ff=fract(q); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){ vec2 gg=vec2(x,y); vec2 o=h22(ii+gg+f); if(h2(ii+gg+f*3.)<.42)continue; float R=.13+.20*h2(ii+gg+9.); float d=length(gg+.2+.6*o-ff)/R; float cu=d<1.?(d*d-1.)*.55:0.; float bo=exp(-pow((d-1.05)*4.5,2.))*.32; h+=(cu+bo)*R/sc*.42; al+=bo*.5-cu*.0; } } col=mix(uB,uA,.5+.5*b)*(.78+.3*g); col=mix(col,uC,clamp(al,0.,.45)); r=1.;`,
    trait: `h+=-.13*TR+.06*TB; col*=1.-.16*TR;` },

  // ————— Minimal
  { id: 'uni', nom: 'Uni', fam: 3, fric: .5, rest: .32, son: 'bois', plat: 1, barre: null,
    coul: [c('Craie', '#eceae4', '#d8d5cc', '#22211f'), c('Encre', '#16181d', '#0b0c0f', '#f2f1ec'), c('Terracotta', '#d4694a', '#b04e32', '#fff4ea'), c('Bleu', '#2b50e0', '#1a38b0', '#ffffff'), c('Sapin', '#1d4a3c', '#123329', '#f0ead6'), c('Tournesol', '#f5bd2e', '#e09c10', '#241a04')],
    mat: `col=uA; h=0.; r=1.;`, fin: `return mix(uB*.82,K,sh);` },
  { id: 'arcs', nom: 'Arcs', fam: 3, fric: .5, rest: .32, son: 'bois', plat: 1, barre: ['#23233b', '#f7e8cf'],
    coul: [c('Soir', '#f7e8cf', '#e4572e', '#23233b'), c('Jardin', '#f3efe0', '#4f9d69', '#e9b44c'), c('Glace', '#eaf2f8', '#6c8ebf', '#f2a7b5')],
    mat: `float t=uS.x/3.; vec2 q=p/t+vec2(.5,.0); vec2 i=floor(q),f=fract(q); float o=floor(h2(i+uV*3.+2.)*4.); vec2 k=o<1.?f:o<2.?vec2(1.-f.x,f.y):o<3.?1.-f:vec2(f.x,1.-f.y); float d=length(k); float aa=.012; float n=h2(i+5.); vec3 a=n<.33?uB:n<.66?uC:mix(uB,uA,.55),b=n<.33?uC:n<.66?mix(uC,uA,.6):uB; col=uA; col=mix(col,a,smoothstep(1.,1.-aa,d)); col=mix(col,uA,smoothstep(.75,.75-aa,d)); col=mix(col,b,smoothstep(.5,.5-aa,d)); col=mix(col,uA,smoothstep(.25,.25-aa,d)); h=0.; r=1.;`,
    fin: `return K*mix(vec3(.66,.64,.74),vec3(1),sh);` },
  { id: 'lignes', nom: 'Ondes', fam: 3, fric: .5, rest: .32, son: 'bois', plat: 1, barre: ['#0f0f10', '#f4f4f2'],
    coul: [c('Noir', '#0f0f10', '#f4f4f2', '#0f0f10'), c('Blanc', '#f4f4f2', '#0f0f10', '#0f0f10'), c('Indigo', '#2a2f7a', '#ffb3a7', '#2a2f7a')],
    mat: `float a=length(p-uS*vec2(.32,.30)),b=length(p-uS*vec2(-.36,-.24)); float v=a<b*1.05?a:b*1.05+.13; float l=abs(fract(v*3.8)-.5)*2.; col=mix(uA,uB,smoothstep(.40,.34,l)*.85); h=0.; r=1.;`,
    fin: `return K*mix(.45,1.,sh);` },
  { id: 'degrade', nom: 'Dégradé', fam: 3, fric: .45, rest: .35, son: 'bois', plat: 1, barre: null,
    coul: [c('Aube', '#ffd3a5', '#fd6585', '#5b2a86'), c('Large', '#c9f2e7', '#3a9fd4', '#152a63'), c('Olive', '#f4f0b8', '#8fb339', '#23452f')],
    mat: `vec2 g=p/uS; float se=uV<9.5?-1.:mod(uV-10.,4.); float t=se<0.?.5-g.y+.22*(f2(p*.16+uV)-.5)+.1*g.x:se<.5?.5-g.y:se<1.5?.5+g.x:se<2.5?.5+(g.x-g.y)*.5:length(p)/(length(uS)*.5); t=clamp(t,0.,1.); t+=(h2(p*91.)-.5)*.02; if(uV>9.5){ t=clamp(t,0.,1.); vec3 a=lab(uA),b=lab(uB),d=lab(uC); col=max(vec3(0.),bal(uV>13.5?mix(a,d,t):t<.5?mix(a,b,t*2.):mix(b,d,t*2.-1.))); } else col=t<.5?mix(uA,uB,smoothstep(0.,.5,t)):mix(uB,uC,smoothstep(.5,1.,t)); h=0.; r=1.;`, fin: `return K*mix(vec3(.62,.58,.72),vec3(1),sh);` },
];
// Une couleur de table est un numéro de variante, ou un objet { a, b, c, sens } choisi librement (uni et dégradé)
const rvb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = v => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const lisible = h => { const [r, g, b] = rvb(h).map(x => (x / 255) ** 2.2); return .2126 * r + .7152 * g + .0722 * b > .2 ? '#17181b' : '#ffffff'; };
export const melange = (x, y, t = .5) => { const p = rvb(x), q = rvb(y); return hex(p.map((v, i) => v + (q[i] - v) * t)); };
export const SENS = ['Vertical', 'Horizontal', 'Diagonal', 'Rond'];
export const uniLibre = a => ({ nom: 'Ma couleur', a, b: melange(a, '#000000', .22), c: lisible(melange(a, '#000000', .22)), libre: 1 });
export const degradeLibre = (cs, sens = 0) => ({ nom: 'Mon dégradé', a: cs[0], b: cs[2] ? cs[1] : melange(cs[0], cs[1]), c: cs[2] || cs[1], cs, sens, libre: 1 });
export const couleurDe = (T, c) => c && typeof c === 'object' ? c : T.coul[c] || T.coul[0];
export const varianteDe = (T, c) => c && typeof c === 'object' ? 10 + (c.sens || 0) + (c.cs?.length === 2 ? 4 : 0) : Math.max(0, T.coul.indexOf(T.coul[c]));
export const barreDe = (T, c) => T.barre || (T.id === 'degrade' ? [c.c, lisible(c.c)] : [c.b, c.c]);
export const PAR_ID = Object.fromEntries(TABLES.map(t => [t.id, t]));
