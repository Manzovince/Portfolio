'use strict';
const A=Astro,{D,AU,LY}=A,$=s=>document.querySelector(s),TAU=2*Math.PI;
const sky=$('#sky'),c=sky.getContext('2d'),rule=$('#rule'),rc=rule.getContext('2d'),tip=$('#tip');
const clamp=(x,a,b)=>x<a?a:x>b?b:x,mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const nf=(x,d=0)=>x.toLocaleString('fr-FR',{maximumFractionDigits:d,minimumFractionDigits:d});
const still=matchMedia('(prefers-reduced-motion:reduce)');

/* ---------- État ---------- */
// z = log10 du demi-champ visible, en ua
const Z=[Math.log10(.0034),Math.log10(32),Math.log10(47000*LY)],ZMAX=Z[2]+.15;
let W,H,U,cx,cy,z=Z[0],zT=z,fly=null,m=0,mT=0;          // m : 0 lisible, 1 réel
let off=0,gal=0,vel=0;                                   // décalages : ms, millions d'années
const T0=Date.UTC(1800,0,2),T1=Date.UTC(2200,0,1);
const zMin=()=>mix(Math.log10(.0012),Math.log10(5.2e-5),m);
const isGal=()=>z>8.2;
const time=()=>clamp(Date.now()+off,T0,T1);
let col={};const readCol=()=>{const s=getComputedStyle(document.documentElement);for(const k of['bg','ink','mut','sun'])col[k]=s.getPropertyValue('--'+k).trim()};

/* ---------- Données ---------- */
const P=[['mercure','Mercure',2439.7,3.2],['venus','Vénus',6051.8,5],['terre','Terre',6371,5.2],['mars','Mars',3389.5,4],['jupiter','Jupiter',69911,12],['saturne','Saturne',58232,9.5],['uranus','Uranus',25362,7.5],['neptune','Neptune',24622,7.5]]
  .map(([id,name,km,px])=>({id,name,R:km/AU,px}));
const S=(name,h,mn,de,d,o={})=>({name,d,v:A.radec((h+mn/60)*15,de,d*LY),...o});
const STARS=[S('Alpha du Centaure',14,39.6,-60.83,4.37,{t:'Le système d’étoiles le plus proche'}),S('Sirius',6,45.1,-16.72,8.6,{t:'L’étoile la plus brillante de la nuit'}),
 S('Véga',18,36.9,38.78,25),S('Arcturus',14,15.7,19.18,36.7),S('Aldébaran',4,35.9,16.51,65),S('Pléiades',3,47,24.1,444,{t:'Amas d’étoiles'}),S('Étoile polaire',2,31.8,89.26,433),
 S('Antarès',16,29.4,-26.43,550,{ap:1}),S('Bételgeuse',5,55.2,7.41,550,{ap:1}),S('Rigel',5,14.5,-8.2,860,{ap:1}),S('Nébuleuse d’Orion',5,35.3,-5.39,1340,{ap:1,t:'Pouponnière d’étoiles'}),
 S('Deneb',20,41.4,45.28,2600,{ap:1,t:'Distance encore mal connue'}),S('Nébuleuse de la Carène',10,45,-59.9,8500,{ap:1})];
const VOY={t:Date.UTC(2026,11,23,12),p:[-32.2628,-137.481,99.4694],v:[-.0011949,-.0078613,.005678]}; // JPL Horizons

// Voie lactée, centrée sur le centre galactique. bêta : angle depuis le Soleil, dans le sens de rotation (Reid et al. 2019, simplifié)
const KPC=3261.56*LY,R0=8.15*KPC,OM=29/977.8;              // rad par million d'années (29 km/s/kpc)
const gp=(R,b)=>[-R*Math.sin(b),-R*Math.cos(b)];
const ARMS=[['Bras de Persée',8.87,40,9.5,-140,300,-52],['Bras Écu-Centaure',4.91,23,13.1,-250,106,-118],['Bras Sagittaire-Carène',6.04,24,12,-200,150,-62],['Bras Norma, bras extérieur',12.24,18,9.13,-75,450,52],['Bras d’Orion',8.26,9,11.4,-14,38,33]]
  .map(([name,Rk,bk,psi,b0,b1,lb])=>({name,b0,b1,lb,at:b=>Rk*Math.exp(-(b-bk)*D*Math.tan(psi*D))*KPC}));
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,gau=()=>Math.sqrt(-2*Math.log(rnd()))*Math.cos(TAU*rnd());
const DOTS=[];
ARMS.forEach((a,i)=>{const n=i==4?160:1150;for(let k=0;k<n;k++){const b=a.b0+(a.b1-a.b0)*rnd(),R=a.at(b),s=(.18+.025*R/KPC)*KPC;const p=gp(R,b*D);DOTS.push(p[0]+gau()*s,p[1]+gau()*s)}});
for(let k=0;k<1900;k++)DOTS.push(...gp(-Math.log(rnd()*rnd())*2.5*KPC,rnd()*TAU));
for(let k=0;k<1300;k++){const l=gau()*1.9*KPC,w=gau()*.65*KPC,b=28*D;DOTS.push(-l*Math.sin(b)+w*Math.cos(b),-l*Math.cos(b)-w*Math.sin(b))}
// Pointillés de la ceinture de Kuiper et du nuage d'Oort
const KUI=[];for(let i=0;i<700;i++){const r=43.5+gau()*3,a=rnd()*TAU;KUI.push([r*Math.cos(a),r*Math.sin(a),gau()*2.5])}
const OORT=[];for(let i=0;i<1100;i++){const r=Math.pow(10,3.4+1.55*rnd()),u=2*rnd()-1,a=rnd()*TAU,q=Math.sqrt(1-u*u);OORT.push([r*q*Math.cos(a),r*q*Math.sin(a),r*u])}
const LAND=COAST.map(r=>{const o=[];for(let i=0;i<r.length;i+=2)o.push([...A.sph(r[i]/10*D,r[i+1]/10*D),Math.abs(r[i])>=1799]);return o});

/* ---------- Vue : du nord de l'écliptique vers le nord galactique ---------- */
const GV=[A.GL.map(x=>-x),A.GC,A.GP];
const qg=(()=>{const a=GV,t=a[0][0]+a[1][1]+a[2][2];let q;
  if(t>0){const s=2*Math.sqrt(t+1);q=[s/4,(a[2][1]-a[1][2])/s,(a[0][2]-a[2][0])/s,(a[1][0]-a[0][1])/s]}
  else{let i=0;if(a[1][1]>a[0][0])i=1;if(a[2][2]>a[i][i])i=2;const j=(i+1)%3,k=(i+2)%3,s=2*Math.sqrt(1+a[i][i]-a[j][j]-a[k][k]);q=[(a[k][j]-a[j][k])/s,0,0,0];q[1+i]=s/4;q[1+j]=(a[j][i]+a[i][j])/s;q[1+k]=(a[k][i]+a[i][k])/s}
  return q[0]<0?q.map(x=>-x):q})();
function viewM(t){const h=Math.acos(clamp(qg[0],-1,1)),s=Math.sin(h),w=Math.cos(h*t),k=Math.sin(h*t)/s,[x,y,n]=[qg[1]*k,qg[2]*k,qg[3]*k];
  return[[1-2*(y*y+n*n),2*(x*y-w*n),2*(x*n+w*y)],[2*(x*y+w*n),1-2*(x*x+n*n),2*(y*n-w*x)],[2*(x*n-w*y),2*(y*n+w*x),1-2*(x*x+y*y)]]}
const squash=v=>{const r=A.len(v);if(r>=30||m==1)return v;const k=30*Math.pow(r/30,mix(.45,1,m))/r;return[v[0]*k,v[1]*k,v[2]*k]};

/* ---------- Dessin ---------- */
let hits=[],labels=[],rects=[],act=null,prevSide={},sel=null,hover=null;
const FONT='"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",serif';
const circle=(x,y,r)=>{c.beginPath();c.arc(x,y,Math.max(r,0),0,TAU)};
function label(id,text,x,y,r,o={}){labels.push({id,text,x,y,r,a:1,...o})}
function placeLabels(){
  c.font='italic 14px '+FONT;c.textBaseline='middle';
  const top=78,bot=H-150;
  for(const l of labels){if(act&&act.id==l.id||l.a<.05||l.x<-20||l.x>W+20||l.y<top-10||l.y>bot+40)continue;
    const w=c.measureText(l.text).width,g=l.r+7,opt={d:[l.x+g,l.y],g:[l.x-g-w,l.y],b:[l.x-w/2,l.y+g+7],h:[l.x-w/2,l.y-g-7],c:[l.x-w/2,l.y]};
    const order=l.at?[l.at]:[...new Set([prevSide[l.id]||'d','d','g','b','h'])];
    for(const s of order){const[x,y]=opt[s],q=[x-4,y-9,x+w+4,y+9];
      if(x<6||x+w>W-6||y<top||y>bot+36||rects.some(e=>q[0]<e[2]&&q[2]>e[0]&&q[1]<e[3]&&q[3]>e[1]))continue;
      rects.push(q);prevSide[l.id]=s;const h=hits.find(h=>h.id==l.id);if(h)h.box=q;
      c.globalAlpha=l.a;c.fillStyle=l.c||col.ink;
      if(l.halo){c.strokeStyle=col.bg;c.lineWidth=5;c.lineJoin='round';c.strokeText(l.text,x,y)}
      c.fillText(l.text,x,y);break}}
  c.globalAlpha=1}
// Disque dont la moitié opposée au Soleil est dans l'ombre
// (en thème sombre l'encre est claire : elle marque alors le côté éclairé)
const dark=matchMedia('(prefers-color-scheme:dark)'),root=document.documentElement,isDark=()=>root.dataset.theme?root.dataset.theme=='dark':dark.matches;
function body(x,y,r,sun,a,big){if(isDark())sun+=Math.PI;
  c.globalAlpha=a;c.strokeStyle=c.fillStyle=col.ink;c.lineWidth=1;
  if(r<2.6){circle(x,y,Math.max(r,1.5));c.fill();return}
  circle(x,y,r);c.fillStyle=col.bg;c.fill();
  c.save();c.beginPath();c.arc(x,y,r,sun+Math.PI/2,sun+1.5*Math.PI);c.closePath();
  if(!big){c.fillStyle=col.ink;c.fill()}
  else{c.clip();c.translate(x,y);c.rotate(sun);c.globalAlpha=a*.4;c.beginPath();for(let k=0;k>-r;k-=big){c.moveTo(k,-r);c.lineTo(k,r)}c.stroke()}
  c.restore();c.globalAlpha=a;circle(x,y,r);c.stroke()}
function pts(list,f,a,s=1){c.globalAlpha=a;c.fillStyle=col.ink;c.beginPath();for(const v of list){const p=f(v);if(p[0]>-2&&p[0]<W+2&&p[1]>-2&&p[1]<H+2)c.rect(p[0],p[1],s,s)}c.fill()}
let moonTrail={k:null};

function draw(){
  const t=time(),T=A.cent(t),k=U/Math.pow(10,z),R=viewM(sm(2.2,5,z));
  c.setTransform(dpr,0,0,dpr,0,0);c.globalAlpha=1;c.clearRect(0,0,W,H);c.lineJoin='round';hits=[];labels=[];rects=[];
  const earth=A.planet('terre',t),eD=squash(earth);
  // Caméra : Terre, puis Soleil, puis centre galactique
  const e=1-sm(-.6,1.1,z),cam=[eD[0]*e,eD[1]*e,eD[2]*e];
  const g=gal*OM,sunG=gp(R0,g),w=sm(8,9.25,z),gx=sunG[0]*w,gy=sunG[1]*w; // décalage galactique, en coordonnées d'écran
  const pr=v=>{const a=v[0]-cam[0],b=v[1]-cam[1],d=v[2]-cam[2];return[cx+(R[0][0]*a+R[0][1]*b+R[0][2]*d+gx)*k,cy-(R[1][0]*a+R[1][1]*b+R[1][2]*d+gy)*k]};
  const on=(p,r=0)=>p[0]>-r&&p[0]<W+r&&p[1]>-r&&p[1]<H+r;
  const sun=pr([0,0,0]);

  /* Voie lactée */
  const ga=sm(7.2,8.6,z);
  if(ga>0){
    const cg=Math.cos(-g),sg=Math.sin(-g),G=(x,y)=>{const X=x*cg-y*sg,Y=x*sg+y*cg;return[sun[0]+(X-sunG[0])*k,sun[1]-(Y-sunG[1])*k]};
    c.globalAlpha=ga*.62;c.fillStyle=col.ink;c.beginPath();const s=clamp(U/330,.8,1.25);
    for(let i=0;i<DOTS.length;i+=2){const p=G(DOTS[i],DOTS[i+1]);if(on(p))c.rect(p[0],p[1],s,s)}c.fill();
    c.strokeStyle=col.ink;c.lineWidth=1;c.globalAlpha=ga*.2;
    for(const a of ARMS){c.beginPath();for(let b=a.b0;b<=a.b1;b+=3){const p=G(...gp(a.at(b),b*D));b==a.b0?c.moveTo(...p):c.lineTo(...p)}c.stroke()}
    const O=G(0,0);c.globalAlpha=ga*.8;c.strokeStyle=col.sun;c.setLineDash([2,5]);circle(O[0],O[1],R0*k);c.stroke();c.setLineDash([]);
    if(Math.abs(g)>.03){const q=gp(R0,0),x=sun[0]+(q[0]-sunG[0])*k,y=sun[1]-(q[1]-sunG[1])*k;c.globalAlpha=ga;circle(x,y,4);c.fillStyle=col.bg;c.fill();c.stroke();label('ici','aujourd’hui',x,y,4,{a:ga,c:col.mut,halo:1})}
    hits.push({id:'centre',x:O[0],y:O[1],r:6,info:()=>['Centre galactique',`À ${nf(26600)} années-lumière du Soleil`,'Sagittaire A*, un trou noir de 4 millions de masses solaires']});
    label('centre','Centre galactique',...O,4,{a:ga,halo:1});
    ARMS.forEach((a,i)=>label('bras'+i,a.name,...G(...gp(a.at(a.lb),a.lb*D)),0,{a:ga*sm(8.7,9.2,z),at:'c',halo:1,c:col.mut}));
  }

  /* Étoiles proches */
  for(const s of STARS){const p=pr(s.v),d=s.d*LY*k,a=sm(22,60,d)*sm(4.6,5.3,z)*(1-sm(0,4,Math.abs(gal)));if(a<=0||!on(p))continue;
    c.globalAlpha=a;c.fillStyle=col.ink;circle(...p,2);c.fill();
    c.globalAlpha=a*.14;c.strokeStyle=col.ink;c.lineWidth=1;c.beginPath();c.moveTo(...sun);c.lineTo(...p);c.stroke();
    const y=new Date(t).getFullYear();
    hits.push({id:s.name,x:p[0],y:p[1],r:3,info:()=>[s.name,`À ${s.ap?'environ ':''}${nf(s.d,s.d<10?1:0)} années-lumière`,s.t||'',s.d<1000?`Sa lumière reçue aujourd’hui est partie ${s.ap?'vers':'en'} ${Math.round(y-s.d)}`:'']});
    label(s.name,s.name,...p,2,{a})}

  /* Confins du système solaire */
  const oa=sm(2.9,3.8,z)*(1-sm(5.9,6.8,z));
  if(oa>0){pts(OORT,pr,oa*.5);if(z>3.6&&z<6)label('oort','Nuage d’Oort',sun[0],sun[1]-Math.min(5e4*k,U*.8),0,{a:oa,at:'c',c:col.mut,halo:1})}
  const ka=sm(1.52,1.8,z)*(1-sm(3,3.7,z));
  if(ka>0){pts(KUI,pr,ka*.6);if(z<2.6){const q=pr([0,47,0]);label('kui','Ceinture de Kuiper',q[0],q[1]-10,0,{a:ka,at:'c',c:col.mut,halo:1})}}
  const va=sm(1.7,2.1,z)*(1-sm(3.2,4,z));
  if(va>0&&t>Date.UTC(1990,0,1)){const d=(t-VOY.t)/864e5,v=VOY.p.map((x,i)=>x+VOY.v[i]*d),p=pr(v);
    c.globalAlpha=va;c.strokeStyle=c.fillStyle=col.ink;c.lineWidth=1;circle(...p,2);c.fill();c.globalAlpha=va*.3;c.beginPath();c.moveTo(...sun);c.lineTo(...p);c.stroke();
    hits.push({id:'voy',x:p[0],y:p[1],r:3,info:()=>['Voyager 1',`À ${nf(A.len(v),1)} ua du Soleil`,`Un signal radio met ${light(A.len(A.sub(v,earth)))} pour l’atteindre`,'L’objet humain le plus lointain, parti en 1977']});label('voy','Voyager 1',...p,2,{a:va})}

  /* Planètes */
  const base=clamp(U/380,.55,1.1),grow=clamp(Math.sqrt(k/(U/32)),.3,2.3);
  const pos=P.map(p=>{const v=p.id=='terre'?earth:A.planet(p.id,t);return{p,v,s:pr(squash(v)),o:A.len(squash(v))*k}});
  const orbA=sm(-1.9,-1,z);
  if(orbA>0&&z<4)for(const q of pos){const a=sm(5,22,q.o)*orbA;if(a<=0)continue;
    const n=z<1.2?360:72,o=A.orbit(q.p.id,t,n*2);let best=0,bd=1e9;o.forEach((v,i)=>{const d=A.len(A.sub(v,q.v));if(d<bd){bd=d;best=i}});
    // Trace : nette derrière la planète, estompée devant
    const V=[q.s];const L=n*2;const ahead=A.dot(A.sub(o[(best+1)%L],o[best]),A.sub(q.v,o[best]))>0?1:0;
    for(let i=0;i<L;i++)V.push(pr(squash(o[(best+ahead+i)%L])));V.push(q.s);
    c.strokeStyle=col.ink;c.lineWidth=1;const G=12,st=(V.length-1)/G;
    for(let j=0;j<G;j++){c.globalAlpha=a*mix(.13,.6,j/(G-1));c.beginPath();const i0=Math.round(j*st),i1=Math.round((j+1)*st);c.moveTo(...V[i0]);for(let i=i0+1;i<=i1;i++)c.lineTo(...V[i]);c.stroke()}}
  // Soleil
  const sr=Math.max(.00465*k,mix(mix(8*base*Math.min(grow,1.6),3.5,sm(1.9,3,z)),z>1.9?3.5:2.5,m));
  if(on(sun,sr)){c.globalAlpha=1;c.fillStyle=col.sun;circle(...sun,sr);c.fill();
    hits.push({id:'soleil',x:sun[0],y:sun[1],r:sr,info:()=>z>7.4?['Soleil',`À ${nf(26600)} années-lumière du centre`,'Il en fait le tour en 210 millions d’années environ, à 236 km/s']:['Soleil',`À ${mkm(A.len(earth))} de la Terre`,`Sa lumière met ${light(A.len(earth))} à nous parvenir`]});
    labels.unshift({id:'soleil',text:'Soleil',x:sun[0],y:sun[1],r:sr,a:1,c:col.sun,halo:1})}
  const order=[...pos].sort((a,b)=>b.p.px-a.p.px);
  for(const q of order){const p=q.p,a=sm(12,34,q.o);if(a<=0||z>4)continue;
    const isE=p.id=='terre';let r=Math.max(mix(p.px*base*grow,2,m),p.R*k,isE?mix(.00082,p.R,m)*k:0);
    if(!on(q.s,r))continue;const sa=Math.atan2(sun[1]-q.s[1],sun[0]-q.s[0]);
    if(isE&&r>13)globe(q.s,r,sa,t,T);else body(...q.s,r,sa,a);
    if(p.id=='saturne'&&r>3){c.save();c.translate(...q.s);c.rotate(-.35);c.beginPath();c.ellipse(0,0,r*1.95,r*.75,0,-.42,Math.PI+.42);c.stroke();c.restore()}
    hits.push({id:p.id,x:q.s[0],y:q.s[1],r,info:()=>isE?infoEarth(t,earth):infoPlanet(p,q.v,earth)});
    if(!(isE&&r>13))label(p.id,p.name,...q.s,r*(p.id=='saturne'?1.8:1),{a,halo:1})
    else if(r>34)for(const[i,s]of['midi','soir','minuit','matin'].entries()){const b=sa-i*Math.PI/2,h=r+13+(i%2?10:0);label('h'+i,s,q.s[0]+h*Math.cos(b)*1.06,q.s[1]+h*Math.sin(b),0,{at:'c',c:col.mut,a:sm(34,44,r)})}
    else label('terre','Terre',...q.s,r,{halo:1})}

  /* Lune */
  const mv=A.moon(t),ma=sm(16,42,A.len(mv)*k);
  if(ma>0){const add=v=>pr([eD[0]+v[0],eD[1]+v[1],eD[2]+v[2]]),key=Math.round(t/6e5);
    if(moonTrail.k!==key){moonTrail={k:key,v:[]};for(let i=0;i<=96;i++)moonTrail.v.push(A.moon(t-(1-i/96)*27.3217*864e5))}
    c.strokeStyle=col.ink;c.lineWidth=1;for(let j=0;j<96;j+=6){c.globalAlpha=ma*mix(.1,.6,j/90);c.beginPath();for(let i=j;i<=j+6;i++){const p=add(i==96?mv:moonTrail.v[i]);i==j?c.moveTo(...p):c.lineTo(...p)}c.stroke()}
    const p=add(mv),r=Math.max(mix(.00021,1737.4/AU,m)*k,2);
    if(on(p,r)){body(...p,r,Math.atan2(sun[1]-p[1],sun[0]-p[0]),ma,r>13?4:0);
      hits.push({id:'lune',x:p[0],y:p[1],r,info:()=>infoMoon(t,mv)});label('lune','Lune',...p,r,{a:ma,halo:1})}
  }
  // Direction du Soleil, quand il est hors champ
  const da=(1-sm(-2.1,-1.5,z))*(1-sm(.6,.75,mix(.00082,P[2].R,m)*k/U));
  if(da>0){const b=Math.atan2(sun[1]-cy,sun[0]-cx),x=Math.cos(b),y=Math.sin(b),r0=U*.85,r1=U*.97;c.globalAlpha=da;c.strokeStyle=col.sun;c.lineWidth=1.2;c.beginPath();c.moveTo(cx+x*r0,cy+y*r0);c.lineTo(cx+x*r1,cy+y*r1);
    for(const s of[-1,1]){c.moveTo(cx+x*r1,cy+y*r1);c.lineTo(cx+x*r1-7*Math.cos(b+s*.5),cy+y*r1-7*Math.sin(b+s*.5))}c.stroke();
    label('dir','vers le Soleil',cx+x*(r0+r1)/2,cy+y*(r0+r1)/2,4,{a:da,c:col.sun})}

  act=hits.find(h=>h.id==(hover||sel));
  if(act){c.globalAlpha=1;c.strokeStyle=col.sun;c.lineWidth=1.2;circle(act.x,act.y,act.r+6);c.stroke()}
  // Réserver la place des disques pour que les noms ne les recouvrent pas
  for(const h of hits)if(h.r>5)rects.push([h.x-h.r*.8,h.y-h.r*.8,h.x+h.r*.8,h.y+h.r*.8]);
  placeLabels();showTip(act);chrome(t,k);drawRule(t)}

function globe([x,y],r,sa,t,T){
  body(x,y,r,sa,1,r>90?6:4.5);
  const g=A.gmst(t),cg=Math.cos(g),sg=Math.sin(g),e=A.obl(T),f=v=>A.eq2ec([v[0]*cg-v[1]*sg,v[0]*sg+v[1]*cg,v[2]],e);
  const line=(L,al)=>{c.globalAlpha=al;c.beginPath();let up=true;for(const v of L){const p=f(v);if(p[2]<0||(v[3]&&up!==false&&up!==true&&up[3])){up=true;if(p[2]<0)continue}
      const X=x+p[0]*r,Y=y-p[1]*r;up===true?c.moveTo(X,Y):c.lineTo(X,Y);up=v[3]?v:false}c.stroke()};
  c.strokeStyle=col.ink;c.lineWidth=clamp(r/75,.6,1);for(const L of LAND)line(L,.85);c.lineWidth=1;
  const eq=[];for(let i=0;i<=72;i++)eq.push(A.sph(i*5*D,0));c.setLineDash([1,4]);line(eq,.6);c.setLineDash([]);
  const n=f([0,0,1]);c.globalAlpha=1;c.fillStyle=col.sun;circle(x+n[0]*r,y-n[1]*r,2);c.fill()}

/* ---------- Textes ---------- */
const mkm=ua=>nf(ua*AU/1e6,ua<10?1:0)+' millions de km';
function light(ua){const s=ua*499.004784;if(s<3600)return`${Math.floor(s/60)} min ${Math.round(s%60)} s`;const n=Math.round(s/60);return`${Math.floor(n/60)} h ${String(n%60).padStart(2,'0')}`}
function infoPlanet(p,v,e){const g=A.sub(v,e),el=A.wrap(Math.atan2(g[1],g[0])-Math.atan2(-e[1],-e[0]))/D,a=Math.abs(el);
  const how=p.id=='uranus'?', aux jumelles':p.id=='neptune'?', au télescope':'';
  return[p.name,`À ${mkm(A.len(g))} de la Terre, ${light(A.len(g))} de lumière`,`À ${nf(A.len(v),2)} ua du Soleil`,
    a<12?'Trop proche du Soleil, invisible':(a>150?'Visible toute la nuit':el>0?'Visible le soir':'Visible en fin de nuit')+how]}
function infoEarth(t,e){const s=A.ec2eq([-e[0],-e[1],-e[2]],A.obl(A.cent(t))),lat=Math.asin(s[2]/A.len(s))/D,lon=A.wrap(Math.atan2(s[1],s[0])-A.gmst(t))/D;
  return['Terre',`À ${mkm(A.len(e))} du Soleil`,`Soleil au zénith par ${nf(Math.abs(lat),1)}° ${lat>0?'N':'S'}, ${nf(Math.abs(lon),1)}° ${lon>0?'E':'O'}`,'Le point orange marque le pôle Nord']}
function infoMoon(t,v){const f=A.phase(t),d=f/D,ill=(1-Math.cos(f))/2;
  const n=d<9||d>351?'Nouvelle lune':d<84?'Premier croissant':d<96?'Premier quartier':d<171?'Gibbeuse croissante':d<189?'Pleine lune':d<264?'Gibbeuse décroissante':d<276?'Dernier quartier':'Dernier croissant';
  const full=(180-d+360)%360<(360-d),nx=A.nextPhase(t,full?Math.PI:0),q=Math.cos(f)*15,wax=d<180;
  // Vue de l'hémisphère nord : éclairée à droite quand elle croît
  const svg=`<svg viewBox="-17 -17 34 34" aria-hidden="true"><circle r="15" fill="var(--ink)" fill-opacity=".85"/><path d="M0-15A15 15 0 0 ${wax?1:0} 0 15A${Math.abs(q)} 15 0 0 ${(q>0)===wax?0:1} 0-15" fill="var(--moon,#f4f1e6)"/><circle r="15" fill="none" stroke="var(--ink)"/></svg>`;
  return['Lune',`${n}, éclairée à ${nf(ill*100)} %`,`À ${nf(Math.round(A.len(v)*AU/100)*100)} km de la Terre`,`${full?'Pleine':'Nouvelle'} lune le ${new Date(nx).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})}`,svg]}
let tipKey='';
function showTip(h){if(!h){tip.hidden=true;tipKey='';return}
  const L=h.info(),svg=L[4]||'',html=svg+`<b>${L[0]}</b>`+L.slice(1,4).filter(Boolean).map(s=>`<div>${s}</div>`).join('');
  if(html!==tipKey){tip.innerHTML=html;tipKey=html}tip.hidden=false;
  const w=tip.offsetWidth,n=tip.offsetHeight,r=Math.min(h.r,U*.5)+14;const out=h.x<cx-12&&h.id!='lune';
  // La bulle s'ouvre vers l'extérieur, pour laisser voir le centre
  let x=out?h.x-r-w:h.x+r,y=h.y-n/2+(z>-1.5?clamp((h.y-cy)/U,-1,1)*n*.5:0);
  if(x+w>W-10)x=h.x-r-w;else if(x<10&&h.x+r+w<W-10&&W>700)x=h.x+r;if(x<10){x=clamp(h.x-w/2,10,W-w-10);y=h.y-r-n;if(y<80)y=h.y+r}
  if(W<=700){x=(W-w)/2;y=Math.min(cy+U+6,H-158-n);if(h.y+h.r+8>y&&Math.abs(h.x-cx)<w/2+h.r)y=84}
  tip.style.transform=`translate(${Math.round(x)}px,${Math.round(clamp(y,80,Math.max(80,H-n-112)))}px)`}

const zToP=v=>v<Z[1]?(v-Z[0])/(Z[1]-Z[0])*.5:.5+(v-Z[1])/(Z[2]-Z[1])*.5,pToZ=p=>p<.5?mix(Z[0],Z[1],p*2):mix(Z[1],Z[2],p*2-1);
const stops=[...document.querySelectorAll('#stops button')],modes=[...document.querySelectorAll('#mode button')],set=(el,s)=>{if(el.textContent!==s)el.textContent=s};
function galText(){const n=Math.round(Math.abs(gal));return n<1?'Aujourd’hui':`${gal>0?'Dans':'Il y a'} ${n} million${n>1?'s':''} d’années`}
function chrome(t,k){
  $('#rail').value=clamp(zToP(z),0,1)*1000;const near=Z.map(v=>Math.abs(v-z)).reduce((b,v,i,a)=>v<a[b]?i:b,0);
  stops.forEach((b,i)=>b.setAttribute('aria-current',i==near&&Math.abs(Z[i]-z)<.9));$('#rail').setAttribute('aria-valuetext',stops[near].textContent);
  const G=isGal();set($('#date'),G?galText():new Date(t).toLocaleString('fr-FR',{weekday:W>420?'long':'short',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}));
  $('#now').hidden=G?Math.abs(gal)<.5:Math.abs(off)<6e4;
  const mo=z<2.3;$('#mode').style.opacity=mo?1:0;$('#mode').inert=!mo;
  // Échelle : absente là où les distances sont resserrées
  const fake=mT==0&&z>-1.7&&z<1.75;$('#bar').hidden=fake;
  if(fake)set($('#stxt'),'Distances resserrées');else{
    const want=Math.min(130,W*.28)/k,[u,n]=z<-.9?[1/AU,'km']:z<4.4?[1,'ua']:[LY,'années-lumière'];let x=want/u,e=Math.pow(10,Math.floor(Math.log10(x)));x=x/e>=5?5*e:x/e>=2?2*e:e;
    set($('#stxt'),`${nf(x,x<1?1:0)} ${x==1&&n!='km'&&n!='ua'?'année-lumière':n}${mT==0&&z<-1.7?', astres grossis':''}`);$('#bar').style.width=x*u*k+'px'}}

/* ---------- Règle du temps ---------- */
const rate=()=>Math.pow(10,mix(Math.log10(36e4),Math.log10(3*864e5),clamp((z+1.6)/3.1,0,1))); // ms par pixel
const HR=36e5,DY=864e5;
const flo=(t,s)=>{const d=new Date(t);if(s[0]=='h'){d.setMinutes(0,0,0);d.setHours(d.getHours()-d.getHours()%s[1])}else{d.setHours(0,0,0,0);if(s[0]=='j')d.setDate(s[1]==1?d.getDate():d.getDate()>20?21:d.getDate()>10?11:1);else{d.setDate(1);if(s[0]=='m')d.setMonth(d.getMonth()-d.getMonth()%s[1]);else{d.setMonth(0);d.setFullYear(d.getFullYear()-d.getFullYear()%s[1])}}}return+d};
const STEPS=[['h',1,HR],['h',6,6*HR],['j',1,DY],['j',10,8*DY],['m',1,30*DY],['m',3,91*DY],['a',1,365*DY],['a',5,1826*DY],['a',10,3652*DY]];
const fmt=(t,s)=>{const d=new Date(t);return s[0]=='h'?(d.getHours()?d.getHours()+' h':d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'})):s[0]=='j'?d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'}):s[0]=='m'?(d.getMonth()?d.toLocaleDateString('fr-FR',{month:'short'}):''+d.getFullYear()):''+d.getFullYear()};
function drawRule(t){const h=52,x0=W/2;rc.setTransform(dpr,0,0,dpr,0,0);rc.clearRect(0,0,W,h);rc.strokeStyle=rc.fillStyle=col.ink;rc.lineWidth=1;rc.font='13px '+FONT;rc.textAlign='center';
  const tick=(x,big,txt)=>{const f=1-Math.pow(Math.abs(x-x0)/(W/2+30),2);rc.globalAlpha=Math.max(0,f)*(big?.8:.35);rc.beginPath();rc.moveTo(x,10);rc.lineTo(x,big?22:16);rc.stroke();if(txt){rc.globalAlpha=Math.max(0,f);rc.fillStyle=col.mut;rc.fillText(txt,x,38)}};
  if(isGal()){const r=.5;for(let y=Math.ceil((gal-x0*r)/10)*10;y<=gal+x0*r;y+=10){if(Math.abs(y)>250)continue;const b=y%50==0;tick(x0+(y-gal)/r,b,b?(y?(y>0?'+':'−')+Math.abs(y)+' Ma':'0'):'')}}
  else{const r=rate(),a=t-(x0+60)*r,b=t+(x0+60)*r,s1=STEPS.find(s=>s[2]/r>=8)||STEPS[8],s2=STEPS.find(s=>s[2]/r>=62)||STEPS[8];
    for(const[s,big]of[[s1,0],[s2,1]])for(let q=flo(a,s),n=0;q<b&&n<900;n++){if(q>=T0-DY&&q<=T1+DY)tick(x0+(q-t)/r,big,big&&fmt(q,s));const nx=flo(q+s[2]*1.5,s);q=nx>q?nx:q+s[2]}}
  rc.globalAlpha=1;rc.strokeStyle=col.sun;rc.lineWidth=1.5;rc.beginPath();rc.moveTo(x0,4);rc.lineTo(x0,24);rc.stroke();
  rule.setAttribute('aria-valuenow',Math.round(isGal()?gal:new Date(t).getFullYear()));rule.setAttribute('aria-valuemin',isGal()?-250:1800);rule.setAttribute('aria-valuemax',isGal()?250:2200);rule.setAttribute('aria-valuetext',$('#date').textContent)}
function shift(px){if(isGal())gal=clamp(gal+px*.5,-250,250);else off=clamp(Date.now()+off+px*rate(),T0,T1)-Date.now();wake()}

/* ---------- Boucle : ne redessine que si quelque chose bouge ---------- */
let raf=0,last=0,back=null,drag=null;
const wake=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}};
function frame(now){raf=0;const dt=Math.min(50,now-last);last=now;let more=false;
  if(fly){const q=clamp((now-fly.t)/fly.d,0,1),s=q<.5?4*q*q*q:1-Math.pow(2-2*q,3)/2;z=zT=mix(fly.a,fly.b,s);if(q>=1)fly=null;else more=true}
  if(m!==mT){const s=dt/900;m=mT>m?Math.min(mT,m+s):Math.max(mT,m-s);if(still.matches)m=mT;more=true}
  zT=clamp(zT,zMin(),ZMAX);if(!fly){z+=(zT-z)*(still.matches?1:1-Math.exp(-dt/70));if(Math.abs(zT-z)<1e-4)z=zT;else more=true}
  if(vel&&!drag){shift(vel*dt);vel*=Math.exp(-dt/420);if(Math.abs(vel)<.01)vel=0;else more=true}
  if(back){const q=clamp((now-back.t)/900,0,1),s=1-Math.pow(1-q,3);off=back.o*(1-s);gal=back.g*(1-s);if(q>=1)back=null;else more=true}
  if(gal&&!isGal()&&!back){gal*=Math.exp(-dt/120);if(Math.abs(gal)<.05)gal=0;more=true}
  draw();if(more&&!raf)raf=requestAnimationFrame(frame)}
function go(v){vel=0;v=Math.max(v,zMin());if(still.matches){z=zT=v}else fly={a:z,b:v,t:performance.now(),d:900+330*Math.abs(v-z)};wake()}
const zoom=d=>{fly=null;zT=clamp(zT+d*(1+.7*sm(2.3,3,zT)*(1-sm(4.3,5,zT))),zMin(),ZMAX);wake()};

stops.forEach((b,i)=>b.onclick=()=>{sel=hover=null;go(Z[i])});
modes.forEach((b,i)=>b.onclick=()=>{mT=i;modes.forEach((q,j)=>q.setAttribute('aria-pressed',i==j));wake()});
$('#rail').oninput=e=>{fly=null;zT=z=pToZ(e.target.value/1000);wake()};
$('#now').onclick=()=>{vel=0;if(still.matches){off=gal=0}else back={o:off,g:gal,t:performance.now()};rule.focus({preventScroll:true});wake()};
sky.addEventListener('wheel',e=>{e.preventDefault();const u=e.deltaMode==1?16:1;zoom(clamp(e.deltaY*u,-160,160)*(e.ctrlKey?.008:.0014))},{passive:false});
const find=(x,y)=>{let b=null,d=1e9;for(const h of hits){let q=Math.hypot(h.x-x,h.y-y)-h.r;if(h.box&&x>h.box[0]&&x<h.box[2]&&y>h.box[1]&&y<h.box[3])q=0;if(q<16&&q<d){d=q;b=h.id}}return b};
const pt=new Map();let moved=false,pin=0;
sky.addEventListener('pointerdown',e=>{pt.set(e.pointerId,[e.clientX,e.clientY]);sky.setPointerCapture(e.pointerId);if(pt.size==1)moved=false;else{moved=true;pin=0}});
sky.addEventListener('pointermove',e=>{
  if(pt.has(e.pointerId)){const o=pt.get(e.pointerId);if(Math.hypot(o[0]-e.clientX,o[1]-e.clientY)>8)moved=true;if(pt.size>1||moved)pt.set(e.pointerId,[e.clientX,e.clientY])}
  if(pt.size==2){const[a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pin)zoom(-Math.log10(d/pin)*2.2);pin=d;return}
  if(e.pointerType=='mouse'){const h=find(e.clientX,e.clientY);if(h!==hover){hover=h;sky.style.cursor=h?'pointer':'';wake()}}});
const up=e=>{const one=pt.size==1;pt.delete(e.pointerId);pin=0;if(e.type=='pointerup'&&one&&!moved){sel=find(e.clientX,e.clientY);wake()}};
sky.addEventListener('pointerup',up);sky.addEventListener('pointercancel',up);sky.addEventListener('pointerleave',()=>{if(hover){hover=null;wake()}});
rule.addEventListener('pointerdown',e=>{rule.setPointerCapture(e.pointerId);drag={x:e.clientX,t:e.timeStamp};vel=0;back=null});
rule.addEventListener('pointermove',e=>{if(!drag)return;const d=drag.x-e.clientX,q=Math.max(1,e.timeStamp-drag.t);vel=clamp(mix(vel,d/q,.4),-3,3);drag={x:e.clientX,t:e.timeStamp};shift(d)});
const end=e=>{if(!drag)return;if(e.timeStamp-drag.t>80||still.matches)vel=0;drag=null;wake()};rule.addEventListener('pointerup',end);rule.addEventListener('pointercancel',end);
rule.addEventListener('wheel',e=>{e.preventDefault();back=null;vel=0;shift((Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode==1?16:1)*.6)},{passive:false});
addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey)return;const k=e.key;
  if(e.target.id!='rail'&&(k=='ArrowRight'||k=='ArrowLeft'||k=='PageUp'||k=='PageDown')){e.preventDefault();back=null;vel=0;shift({ArrowRight:10,ArrowLeft:-10,PageUp:120,PageDown:-120}[k])}
  else if(k=='+'||k=='=')zoom(-.25);else if(k=='-')zoom(.25);else if('123'.includes(k)&&k)go(Z[k-1]);else if(k=='Escape'){sel=hover=null;wake()}});

let dpr=1;
function size(){W=innerWidth;H=innerHeight;dpr=Math.min(devicePixelRatio||1,2.5);sky.width=W*dpr;sky.height=H*dpr;rule.width=W*dpr;rule.height=52*dpr;
  const top=78,bot=152;U=Math.max(90,Math.min(W-28,H-top-bot)/2);cy=top+(H-top-bot)/2;cx=W/2;wake()}
addEventListener('resize',size);
// Thème : suit l'appareil, sauf si le bouton impose l'autre
function theme(){readCol();const s=isDark()?'Passer en thème clair':'Passer en thème sombre';$('#theme').title=s;$('#theme').setAttribute('aria-label',s);wake()}
$('#theme').onclick=()=>{const d=!isDark();if(d==dark.matches)delete root.dataset.theme;else root.dataset.theme=d?'dark':'light';
  try{root.dataset.theme?localStorage.setItem('ephemeride-theme',root.dataset.theme):localStorage.removeItem('ephemeride-theme')}catch{}theme()};
dark.addEventListener('change',theme);
// Résumé pour les lecteurs d'écran
const say=()=>{const t=time(),e=A.planet('terre',t);sky.setAttribute('aria-label',[infoMoon(t,A.moon(t)),...P.filter(p=>p.id!='terre').map(p=>infoPlanet(p,A.planet(p.id,t),e))].map(L=>L.slice(0,4).join(', ')).join('. '))};
size();theme();say();setInterval(wake,1000);setInterval(say,6e4);
