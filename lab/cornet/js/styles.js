// Styles de dés. surf() décrit la matière ; fin() peut remplacer l'éclairage pour les rendus graphiques.
// Disponible dans surf : vP (position dans le dé, cm), vE (distance à l'arête), F (numéro de face), L (encre 0..1),
// N (normale vue), refr(k) (la table vue à travers), uA uB uI (couleurs).
const FUT = '"Futura", "Avenir Next", "Century Gothic", sans-serif', HEL = '"Helvetica Neue", Helvetica, Arial, sans-serif', GEO = 'Georgia, "Times New Roman", serif', DID = '"Didot", "Bodoni 72", Georgia, serif', MEN = 'Menlo, "SF Mono", Consolas, monospace', ROU = 'ui-rounded, "Arial Rounded MT Bold", "Avenir Next", sans-serif', BAS = '"Baskerville", Georgia, serif', COP = '"Copperplate", "Trajan Pro", Georgia, serif', MAR = '"Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive', ROC = '"Rockwell", "American Typewriter", Georgia, serif';
const c = (nom, a, b, i) => ({ nom, a, b, i });

export const FAMILLES = ['Matières', 'Graphiques', 'Inattendus', 'Minimal'];
export const STYLES = [
  // ————— Matières
  { id: 'resine', nom: 'Résine', fam: 0, arrondi: .55, look: { police: HEL, gras: 700 }, son: 'resine', brillant: 1,
    coul: [c('Ivoire', '#f3ead8', '#fff', '#16120e'), c('Noir', '#17171a', '#333', '#f4efe4'), c('Rouge', '#b5161f', '#d33', '#fff6ea'), c('Bleu', '#14479c', '#36c', '#fff'), c('Vert', '#0e6a45', '#2a8', '#fdf6dc'), c('Jaune', '#f0b41c', '#fd5', '#1a1409')],
    surf: `s.col=mix(uA,uI,L); s.rough=mix(.24,.5,L); s.h=-.035*L;` },
  { id: 'casino', nom: 'Casino', fam: 0, arrondi: .1, look: { police: HEL, gras: 700, pt: 1.12 }, son: 'resine', brillant: 1, dens: 1.1,
    coul: [c('Rubis', '#d8101f', '#ff4a3a', '#fff'), c('Émeraude', '#058a4a', '#38e08a', '#fff'), c('Saphir', '#1140c8', '#4a8cff', '#fff'), c('Ambre', '#e88a05', '#ffc84a', '#2a1202')],
    surf: `float fr=pow(1.-abs(N.z),2.); vec3 T=refr(.09)*mix(uA,uB,.25)*1.25;
      float bord=smoothstep(.0,.07,vE); s.col=mix(uA*.16,uI,L); s.emit=(T*(.55+.45*bord)+uB*(.10+.35*fr)+uB*.35*(1.-bord))*(1.-L)*.8; s.rough=.08;` },
  { id: 'bois', nom: 'Bois tourné', fam: 0, arrondi: .42, look: { police: ROC, gras: 700 }, son: 'bois', dens: .7,
    coul: [c('Noyer', '#6b4023', '#3a1f0f', '#160a04'), c('Hêtre', '#d7a56c', '#b27a44', '#3a1c0a'), c('Ébène', '#2b201b', '#120c0a', '#d9b27a'), c('Padouk', '#a13a1c', '#6a1d0c', '#1c0602')],
    surf: `vec3 q=mat3(.8,.36,-.48,-.6,.48,-.64,0.,.8,.6)*vP; q.xy+=.12*(vec2(n3(q*1.3),n3(q*1.3+9.))-.5); float r=length(q.xy+vec2(1.9,.7));
      float a=fract(r*5.5+.5*n3(vec3(q.xy*2.,q.z*.4))); a=smoothstep(0.,.75,a)*smoothstep(1.,.85,a); float fil=n3(vec3(q.xy*46.,q.z*2.6));
      s.col=mix(uA,uB,a*.62+.3*fil*fil); s.rough=.52+.2*fil; float halo=smoothstep(0.,1.,LB); s.col*=1.-.45*halo; s.col=mix(s.col,uI,L*.94); s.h=-.05*L-.004*fil; s.col*=.82+.18*smoothstep(0.,.08,vE);` },
  { id: 'os', nom: 'Os ancien', fam: 0, arrondi: .5, look: { police: GEO, gras: 400, pips: 'anneau', pt: 1.35 }, son: 'os', dens: .9,
    coul: [c('Os', '#e2cfa0', '#8a6a38', '#2e1c0c'), c('Corne', '#7d5a34', '#33200f', '#f0ddb0'), c('Vert-de-gris', '#a8b58a', '#4d6b52', '#1c2a1c')],
    surf: `float t=f3(vP*2.2); float pore=smoothstep(.74,.86,n3(vec3(vP.xy*26.,vP.z*7.))); float fis=smoothstep(.035,.0,abs(n3(vP*2.4+3.)-.5))*smoothstep(.45,.6,n3(vP*1.3));
      s.col=mix(uA,uB,.55*smoothstep(.42,.7,t)+.35*smoothstep(.10,.0,vE)*n3(vP*6.)); s.col=mix(s.col,uB*.35,max(pore*.6,fis*.8)); s.col=mix(s.col,uI,L*.92); s.rough=.5+.25*t; s.h=-.045*L-.012*fis-.008*pore+.02*t;` },
  { id: 'laiton', nom: 'Métal', fam: 0, arrondi: .22, look: { police: COP, gras: 700 }, son: 'metal', dens: 3.2, rest: .25, env: 1.7,
    coul: [c('Laiton', '#d9a441', '#6b4a14', '#140d04'), c('Cuivre', '#cf7347', '#2f6b5c', '#160a06'), c('Acier', '#aab0b8', '#3c4148', '#0c0d10'), c('Or rose', '#e8ab98', '#8a4a40', '#2a100c')],
    surf: `float ray=n3(vec3(vP.x*2.+vP.y*34.,vP.z*34.,vP.x*2.)); float pat=smoothstep(.16,.0,vE)*smoothstep(.35,.7,n3(vP*5.))*.0+smoothstep(.55,.8,f3(vP*2.6))*.5;
      s.col=mix(uA,uB,pat*.45); s.metal=1.-L; s.emit=s.col*.10*(1.-L); s.rough=.25+.07*ray+.10*pat; s.col=mix(s.col,uI,L); s.rough=mix(s.rough,.6,L); s.h=-.05*L; s.col*=(1.-.6*LB*(1.-L))*(.9+.16*ray);` },
  { id: 'marbre', nom: 'Marbre et or', fam: 0, arrondi: .3, look: { police: DID, gras: 700 }, son: 'pierre', dens: 1.9, brillant: 1,
    coul: [c('Carrare', '#eeecea', '#8c9099', '#c89a3c'), c('Noir', '#15161a', '#d8d2c6', '#e0b24e'), c('Vert', '#1e4a3a', '#bcd6c4', '#e6bd62'), c('Rose', '#d8a59a', '#8c4640', '#fff1cf')],
    surf: `vec3 q=vP*1.15+1.6*vec3(f3(vP*1.5),f3(vP*1.5+4.),f3(vP*1.5+8.)); float v=pow(1.-abs(2.*n3(q*1.7)-1.),9.),w=pow(1.-abs(2.*n3(q*3.9+5.)-1.),13.);
      s.col=mix(uA,uB,clamp(v*.75+w*.4+.16*f3(q),0.,1.)); s.col=mix(s.col,uI,L); s.metal=L*.7; s.rough=mix(.16,.3,L); s.h=-.02*L; s.emit=uI*L*.22;` },
  { id: 'nebuleuse', nom: 'Nébuleuse', fam: 0, arrondi: .16, look: { police: COP, gras: 700 }, son: 'resine', brillant: 1,
    coul: [c('Nuit', '#1b1266', '#e0409a', '#f7d98a'), c('Lagon', '#04424f', '#3fe0c0', '#fff3c4'), c('Braise', '#3a0710', '#ff7a22', '#ffe9b0'), c('Aurore', '#122a4a', '#7af07a', '#f0f0ff')],
    surf: `vec3 q=vP*1.3+1.5*vec3(n3(vP*1.6+1.),n3(vP*1.6+6.),n3(vP*1.6+11.)); float a=smoothstep(.3,.72,f3(q*1.5)),b=smoothstep(.45,.8,f3(q*2.2+9.));
      s.col=mix(uA*.7,uB,a*.85); s.col=mix(s.col,mix(uB,vec3(1),.55),b*.6); vec3 g=cel3(vP*17.); float et=step(.72,g.z)*smoothstep(.32,.08,g.x)*pow(.5+.5*sin(g.z*170.+dot(N,vec3(9.,11.,3.))*2.2),5.);
      s.emit=s.col*.16+et*mix(vec3(1),uB,.3)*1.3*(1.-L); s.metal=L*.65; s.col=mix(s.col,uI,L); s.emit+=uI*L*.28; s.rough=mix(.12,.25,L); s.h=-.025*L;` },
  { id: 'faience', nom: 'Faïence', fam: 0, arrondi: .5, look: { police: BAS, gras: 600 }, son: 'pierre', brillant: 1, dens: 1.3,
    coul: [c('Delft', '#f2f3ee', '#1f3f9c', '#1a3690'), c('Majolique', '#f6e7bd', '#c8641a', '#1c4f7a'), c('Céladon', '#b9d6c2', '#3f7a64', '#2a5a4a')],
    surf: `float w=.012*(n3(vP*14.)-.5); float e=vE+w; float l1=smoothstep(.016,.006,abs(e-.075)),l2=smoothstep(.036,.024,abs(e-.13)); float fz=fract((vP.x+vP.y+vP.z)*4.2); float pt=smoothstep(.5,.35,abs(fz-.5)*2.)*l2;
      float pe=.75+.35*n3(vP*9.); s.col=mix(uA,uB,clamp(l1*.8+pt*.9,0.,1.)*pe); s.col=mix(s.col,uI,L*pe); float cr=smoothstep(.03,.0,cel3(vP*4.6).y); s.col*=1.-.10*cr; s.rough=.12; s.h=.006*(l1+pt+L);` },

  // ————— Graphiques
  { id: 'pixel', nom: 'Pixel', fam: 1, arrondi: .28, look: { police: '"Pixelify Sans", ' + MEN, gras: 800, taille: 1.42, pips: 'carre', pt: 1.15 }, son: 'pixel', pixel: 1, plat: 1,
    coul: [c('Rubis', '#e43b44', '#9e2835', '#ffffff'), c('Os', '#ead4aa', '#b86f50', '#3e2731'), c('Mana', '#0099db', '#124e89', '#ffffff'), c('Slime', '#63c74d', '#265c42', '#193c3e'), c('Pièce', '#feae34', '#be4a2f', '#3e2731')],
    surf: `s.col=uA;`,
    fin: `float k=dot(NW,normalize(vec3(-.35,.5,.8))); k+=(bayer(gl_FragCoord.xy)-.5)*.10; vec3 c=k>.86?mix(uA,vec3(1),.32):k>.55?uA:k>.2?mix(uA,uB,.6):uB; if(vE<.05&&k>.5)c=mix(c,vec3(1),.35); return mix(c,uI,step(.42,L));` },
  { id: 'encre', nom: 'Encre', fam: 1, arrondi: .22, look: { police: BAS, gras: 700, pips: 'cercle' }, son: 'papier', contour: ['#141210', .035], plat: 1,
    coul: [c('Encre noire', '#f6f0e2', '#141210', '#141210'), c('Sanguine', '#f7ecdc', '#9c2f1c', '#9c2f1c'), c('Bleu', '#eef1f2', '#1b3a7a', '#1b3a7a'), c('Craie', '#22241f', '#f0eee4', '#f0eee4')],
    surf: `s.col=uA;`,
    fin: `float k=clamp(dot(NW,normalize(vec3(-.5,.55,.75))),0.,1.); vec3 q=vP*15.; float j=(n3(vP*7.)-.5)*1.1;
      float a=abs(fract((q.x+q.y*.6+q.z*.8+j)*.8)-.5)*2.,b=abs(fract((q.x*.7-q.y+q.z*.5+j)*.8)-.5)*2.; float t=0.; t=max(t,smoothstep(.12,-.12,a-(1.-smoothstep(.45,.86,k))*.62)*step(k,.86)); t=max(t,smoothstep(.12,-.12,b-(1.-smoothstep(.05,.5,k))*.6)*step(k,.5));
      float li=smoothstep(.030,.012,vE+.010*(n3(vP*11.)-.5)); return mix(uA,uB,clamp(max(max(t*.88,li),L),0.,1.));` },
  { id: 'neon', nom: 'Néon', fam: 1, arrondi: .1, look: { police: FUT, gras: 500, pips: 'cerne', pt: 1.05 }, son: 'neon', plat: 1, lueur: 1,
    coul: [c('Rose', '#ff2a8a', '#2ad4ff', '#ffd9ec'), c('Cyan', '#19e3ff', '#ff3df0', '#e6fdff'), c('Acide', '#9dff1f', '#ffe11f', '#f6ffe0'), c('Orange', '#ff6a1a', '#ff2a6a', '#fff0dc')],
    surf: `s.col=vec3(0);`,
    fin: `float e=smoothstep(.045,.012,vE),g=exp(-vE*9.); vec3 fond=refr(.05)*.22+uA*.03; float w=.92+.08*sin(uT*7.+F); vec3 c=fond+uA*g*.55*w+mix(uA,vec3(1),.72)*e*w; c+=uB*LB*.6; return mix(c,mix(uB,vec3(1),.7),L);` },
  { id: 'papier', nom: 'Papier plié', fam: 1, arrondi: .02, look: { police: ROU, gras: 800, taille: 1.1 }, son: 'papier', plat: 1, dens: .5,
    coul: [c('Confettis', '#f2545b', '#19647e', '#fff8ea'), c('Pastel', '#f7b5a7', '#a9d6c9', '#3a2f4a'), c('Kraft', '#c49a6c', '#a67c50', '#fffaf0'), c('Nuit', '#28335c', '#5a3f74', '#ffd166')],
    surf: `s.col=uA;`,
    fin: `float r=h1(vec3(F*7.3,2.,1.)); vec3 b=mix(uA,uB,step(.5,r)); b=mix(b,mix(uA,uB,.5),step(.8,r)); float k=dot(NW,normalize(vec3(-.4,.5,.85))); float fi=n3(vP*38.)*.5+n3(vP*90.)*.5; vec3 c=b*(.62+.48*clamp(k,0.,1.))*(.93+.12*fi);
      c=mix(c,mix(b,vec3(1),.75),smoothstep(.022,.010,vE)); float om=clamp(LO-L,0.,1.); c*=1.-.35*om*0.; vec3 t=uI*(.72+.36*clamp(k,0.,1.))*(.95+.08*fi); return mix(c*(1.-.4*clamp(LO,0.,1.)*(1.-L)),t,L);` },
  { id: 'plan', nom: 'Plan technique', fam: 1, arrondi: .04, look: { police: MEN, gras: 400, pips: 'cerne', pt: .95 }, son: 'papier', plat: 1,
    coul: [c('Cyanotype', '#134a8e', '#dfeeff', '#ffffff'), c('Calque', '#f3f3ec', '#30343c', '#c2261c'), c('Écran', '#0d1512', '#3fdc8a', '#c8ffdf')],
    surf: `s.col=uA;`,
    fin: `vec3 a=abs(vN); vec2 q=a.z>.6?vP.xy:a.y>.6?vP.xz:vP.yz; vec2 g=abs(fract(q*5.)-.5); float gr=smoothstep(.46,.5,max(g.x,g.y))*.20; float e=smoothstep(.024,.012,vE); float d=smoothstep(.013,.006,abs(vE-.10))*step(.45,fract((q.x+q.y)*7.)); float ax=max(smoothstep(.010,.004,abs(q.x))*step(.3,fract(q.y*5.)),smoothstep(.010,.004,abs(q.y))*step(.3,fract(q.x*5.)))*.45*(1.-LO);
      vec3 c=mix(uA,refr(.0),.12)*(.86+.2*clamp(NW.z,0.,1.)); c=mix(c,uB,clamp(gr+e+d*.6+ax,0.,1.)); return mix(c,uI,L);` },
  { id: 'bd', nom: 'Bande dessinée', fam: 1, arrondi: .34, look: { police: MAR, gras: 800, taille: 1.12 }, son: 'resine', contour: ['#120d10', .05], plat: 1,
    coul: [c('Rouge', '#ff3b30', '#a80f1c', '#ffffff'), c('Jaune', '#ffd60a', '#f08a00', '#17120a'), c('Bleu', '#22b8f0', '#0a5fc4', '#ffffff'), c('Violet', '#a45cf0', '#5a1fb0', '#fff36b')],
    surf: `s.col=uA;`,
    fin: `float k=dot(NW,normalize(vec3(-.45,.5,.8))); vec2 q=mat2(.707,-.707,.707,.707)*gl_FragCoord.xy/uPx/5.2; float d=length(fract(q)-.5); float t=smoothstep(.95,.35,k); vec3 c=mix(uA,uB,smoothstep(.04,-.04,d-t*.72)); float sp=smoothstep(.955,.965,dot(NW,normalize(vec3(-.55,.62,.62)))); c=mix(c,vec3(1),sp); c=mix(c,vec3(.02),smoothstep(.024,.014,vE)*.0); vec3 o=mix(c,vec3(.015,.008,.012),smoothstep(.15,.5,LO)); return mix(o,uI,L);` },

  // ————— Inattendus
  { id: 'sucre', nom: 'Sucre', fam: 2, arrondi: .2, look: { police: ROU, gras: 800, pt: 1.1 }, son: 'sucre', dens: .6, rest: .12, fric: .7,
    coul: [c('Blanc', '#fbf8f2', '#d9d2c6', '#4a2414'), c('Roux', '#c98d4e', '#8a5524', '#2a1006'), c('Rose', '#f7b9c8', '#e07a98', '#fff'), c('Menthe', '#bfe8d2', '#7cc4a0', '#3a1c10')],
    surf: `vec3 g=cel3(vP*13.); vec3 g2=cel3(vP*24.+3.); s.col=mix(uA,uB,.38*smoothstep(.16,.0,g.y)+.15*g2.z); float ec=pow(.5+.5*sin(g.z*90.+dot(N,vec3(13.,17.,5.))),14.); s.emit=vec3(ec*.75)*(1.-L)+uA*.12*(1.-L); s.rough=.6; s.h=.014*smoothstep(0.,.3,g.y)+.006*g2.x-.045*L; s.col=mix(s.col,uI,L*(.86+.14*g.z));` },
  { id: 'glacon', nom: 'Glaçon', fam: 2, arrondi: .5, look: { police: FUT, gras: 700 }, son: 'glace', dens: .9, fric: .06, rest: .3, brillant: 1,
    coul: [c('Eau claire', '#dff4ff', '#8fd0ee', '#0f5f8c'), c('Grenadine', '#ffb3bd', '#e23a58', '#ffffff'), c('Menthe', '#c9ffe4', '#35c08a', '#0a5a3c')],
    surf: `float a=f3(vP*2.4); float fr=pow(1.-abs(N.z),1.6); vec3 b=cel3(vP*6.5); float bu=smoothstep(.20,.13,b.x)*step(.62,b.z); float cr=smoothstep(.05,.0,cel3(vP*1.5+2.).y)*smoothstep(.35,.6,n3(vP*3.)); float bl=smoothstep(.38,.75,n3(vP*1.7+5.))*smoothstep(.0,.4,vE);
      vec3 T=refr(.16+.05*a); s.col=uA*.10; s.emit=(T*mix(uA,uB,.22+.3*(1.-smoothstep(0.,.25,vE)))*.92+uA*(.10+.45*fr+.28*bl+.35*cr)+vec3(.35)*bu)*(1.-.92*L); s.col=mix(s.col,uI,L*.9); s.rough=.05+.1*a; s.h=.03*a-.03*L-.01*cr;` },
  { id: 'fromage', nom: 'Fromage', fam: 2, arrondi: .34, look: { police: MAR, gras: 700, pt: 1.3 }, son: 'mou', dens: .9, rest: .12, fric: .7,
    coul: [c('Emmental', '#f7c948', '#e09a1c', '#a8640a'), c('Cheddar', '#f08a24', '#c85a10', '#7a2c04'), c('Bleu', '#efe9d6', '#7f98a0', '#345a6a')],
    surf: `vec3 g=cel3(vP*1.9+1.3); float t=smoothstep(.34,.22,g.x)*step(.45,g.z)*(1.-LO); float p=n3(vP*5.); s.col=mix(uA,uB,.35*p+.5*smoothstep(.10,.0,vE)); float cr=t; s.col=mix(s.col,uB*.62,cr*.75); s.col=mix(s.col,uI,L*.9); s.emit=uA*.07; s.rough=.42+.2*p; s.h=-.10*t-.09*L+.006*p;` },
  { id: 'gelee', nom: 'Gelée', fam: 2, arrondi: .75, look: { police: ROU, gras: 800 }, son: 'gelee', mou: 1, dens: .8, rest: .6, fric: .6, brillant: 1,
    coul: [c('Framboise', '#ff2e63', '#ff9ab0', '#fff'), c('Citron vert', '#6ee21a', '#e0ff8a', '#1d5205'), c('Myrtille', '#5a3df0', '#c0a8ff', '#fff'), c('Orange', '#ff8c12', '#ffe08a', '#7a2a00')],
    surf: `float fr=pow(1.-abs(N.z),1.4); vec3 T=refr(.13)*uA*1.15; vec3 b=cel3(vP*5.); float bu=smoothstep(.16,.1,b.x)*step(.75,b.z); s.col=uA*.22; s.emit=(T*.62+uA*.16+uB*.42*fr+uB*.35*bu)*(1.-.85*L); s.col=mix(s.col,uI,L*.95); s.rough=.1; s.h=.015*n3(vP*2.5)-.02*L;` },
  { id: 'mousse', nom: 'Pierre moussue', fam: 2, arrondi: .4, look: { police: COP, gras: 700, taille: 1.06 }, son: 'pierre', dens: 1.8, rest: .15,
    coul: [c('Granit', '#83857f', '#4f7a22', '#23241f'), c('Grès', '#b88f62', '#6e8a2a', '#3c2413'), c('Basalte', '#3e4044', '#7aa22f', '#cfe0a0')],
    surf: `float a=f3(vP*4.),b=n3(vP*22.); vec3 g=cel3(vP*3.); s.col=uA*(.62+.6*a)*(.85+.3*b); s.col*=1.-.4*smoothstep(.06,.0,g.y)*step(.5,n3(vP*2.)); float m=smoothstep(.50,.60,n3(vP*1.5+2.)*.62+.38*n3(vP*6.)+.10*smoothstep(.2,.0,vE)); m*=1.-.9*LO;
      float br=n3(vP*30.)*.6+n3(vP*55.)*.4; s.col=mix(s.col,uB*(.45+1.1*br),m); s.col=mix(s.col,uI,L*.88); s.rough=.93; s.h=.05*a+.012*b+m*(.05+.05*br)-.06*L;` },
  { id: 'pasteque', nom: 'Pastèque', fam: 2, arrondi: .3, look: { police: ROU, gras: 800, pips: 'graine', pt: 1.05 }, son: 'mou', dens: .9, rest: .2,
    coul: [c('Rouge', '#f23b45', '#2c7a35', '#1a0e0a'), c('Jaune', '#ffc72e', '#2c7a35', '#1a0e0a')],
    surf: `float w=.03*(n3(vP*7.)-.5); float e=vE+w; float gr=n3(vP*16.); vec3 ch=mix(uA,mix(uA,vec3(1),.35),.5*gr*gr); float st=smoothstep(.35,.65,n3(vec3(vP*5.)+2.*n3(vP*3.))); vec3 ec=mix(uB,uB*.32,st);
      s.col=mix(ec,H(0xeaf5cf),smoothstep(.055,.075,e)); s.col=mix(s.col,ch,smoothstep(.10,.17,e)); s.col=mix(s.col,uI,L); s.rough=mix(.3,.55,smoothstep(.06,.1,e)); s.h=.010*gr*step(.1,e)+.01*L; s.emit=s.col*.07;` },
  { id: 'ballon', nom: 'Laine tricotée', fam: 2, arrondi: .6, look: { police: ROU, gras: 800, pt: 1.2 }, son: 'laine', dens: .45, rest: .15, fric: .85,
    coul: [c('Rouge', '#c8323a', '#f3e6d0', '#fbf2e2'), c('Sapin', '#1f5a46', '#f0c04a', '#f6e8c8'), c('Écru', '#e9dcc2', '#c8a878', '#8a3c2c'), c('Marine', '#24365e', '#e86a5a', '#f6ead8')],
    surf: `vec3 a=abs(vN); vec2 q=a.z>.577?vP.xy:a.y>.577?vP.xz:vP.yz; q*=vec2(8.,9.); float cx=fract(q.x)-.5; float y=q.y+abs(cx)*1.5; float r=abs(fract(y)-.5)*2.; float bx=1.-pow(abs(abs(cx)-.25)*4.,2.); float hh=(1.-r*r)*clamp(bx,0.,1.); float fil=n3(vP*vec3(60.)); s.col=uA; float bd=step(.09,vE)*step(vE,.17); s.col=mix(s.col,uB,bd); s.col=mix(s.col,uI,smoothstep(.35,.6,L)); float LL=smoothstep(.35,.6,L); s.col*=mix(.50,.74,LL)+mix(.62,.34,LL)*hh+.10*fil; s.rough=1.; s.h=.035*hh+.004*fil;` },

  // ————— Minimal
  { id: 'aplat', nom: 'Grand chiffre', fam: 3, arrondi: .24, look: { police: FUT, gras: 800, taille: 1.75, pt: 1.25 }, son: 'resine', plat: 1,
    coul: [c('Corail', '#ff5a47', '#d93a2b', '#fff3e6'), c('Nuit', '#1d2a4d', '#121a33', '#ffd23f'), c('Menthe', '#7fd8be', '#53b89a', '#17403a'), c('Lilas', '#c5a3ff', '#a27be8', '#2b1457'), c('Blanc', '#ffffff', '#d5d8de', '#111')],
    surf: `s.col=uA;`, fin: `float k=smoothstep(.55,.95,NW.z*.8+NW.y*.25-NW.x*.2); return mix(mix(uB,uA,k),uI,L);` },
  { id: 'bauhaus', nom: 'Bauhaus', fam: 3, arrondi: .06, look: { police: FUT, gras: 700, taille: 1.1 }, son: 'bois', plat: 1,
    coul: [c('Primaires', '#e4262c', '#1d4fa8', '#111'), c('Tardif', '#e8743b', '#2f6f73', '#1b1a17')],
    surf: `s.col=uA;`, fin: `float i=mod(F,5.); vec3 y=H(0xf4bd1d),w=H(0xf2ecdc),b=vec3(.012); vec3 c=i<.5?uA:i<1.5?w:i<2.5?uB:i<3.5?y:b; vec3 t=(i<.5||i>3.5||(i>1.5&&i<2.5))?w:b; return mix(c,t,L)*(.74+.28*clamp(dot(NW,normalize(vec3(-.4,.5,.9))),0.,1.));` },
  { id: 'suisse', nom: 'Suisse', fam: 3, arrondi: .05, look: { police: HEL, gras: 800, taille: 1.45, pt: 1.3 }, son: 'resine', plat: 1,
    coul: [c('Rouge sur blanc', '#fafafa', '#cfd2d6', '#e2001a'), c('Blanc sur rouge', '#e2001a', '#a80014', '#ffffff'), c('Noir sur blanc', '#fafafa', '#cfd2d6', '#0a0a0a')],
    surf: `s.col=uA;`, fin: `float k=smoothstep(.2,.98,NW.z); return mix(mix(uB,uA,k),uI*mix(.8,1.,k),L);` },
  { id: 'mat', nom: 'Noir mat', fam: 3, arrondi: .36, look: { police: '"Avenir Next", ' + HEL, gras: 300, taille: .95, pt: .72 }, son: 'resine',
    coul: [c('Noir', '#1b1c1f', '#000', '#f2f2f2'), c('Sauge', '#8fa08a', '#000', '#fbfbf4'), c('Argile', '#c08a72', '#000', '#fff8f0'), c('Craie', '#e9e7e2', '#000', '#2a2a2c')],
    surf: `s.col=mix(uA,uI,L); s.rough=.82; s.emit=uI*L*.12;` },
];
export const PAR_ID = Object.fromEntries(STYLES.map(s => [s.id, s]));
