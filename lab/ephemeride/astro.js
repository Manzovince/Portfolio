/* Positions du ciel, sans dépendance. Repère : écliptique et équinoxe de la date, unité astronomique (ua). */
(function(g){
const D=Math.PI/180, AU=149597870.7, LY=63241.077;
const jd=ms=>ms/864e5+2440587.5;
const cent=ms=>(jd(ms)+69/86400-2451545)/36525;           // siècles depuis J2000 (TT ≈ UTC + 69 s)
// JPL, « Approximate Positions of the Planets » : a, e, i, L, ϖ, Ω et leurs variations par siècle
const EL={
mercure:[.38709927,3.7e-7,.20563593,1.906e-5,7.00497902,-.00594749,252.2503235,149472.67411175,77.45779628,.16047689,48.33076593,-.12534081],
venus:[.72333566,3.9e-6,.00677672,-4.107e-5,3.39467605,-.0007889,181.9790995,58517.81538729,131.60246718,.00268329,76.67984255,-.27769418],
terre:[1.00000261,5.62e-6,.01671123,-4.392e-5,-1.531e-5,-.01294668,100.46457166,35999.37244981,102.93768193,.32327364,0,0],
mars:[1.52371034,1.847e-5,.0933941,7.882e-5,1.84969142,-.00813131,-4.55343205,19140.30268499,-23.94362959,.44441088,49.55953891,-.29257343],
jupiter:[5.202887,-1.1607e-4,.04838624,-1.3253e-4,1.30439695,-.00183714,34.39644051,3034.74612775,14.72847983,.21252668,100.47390909,.20469106],
saturne:[9.53667594,-.0012506,.05386179,-5.0991e-4,2.48599187,.00193609,49.95424423,1222.49362201,92.59887831,-.41897216,113.66242448,-.28867794],
uranus:[19.18916464,-.00196176,.04725744,-4.397e-5,.77263783,-.00242939,313.23810451,428.48202785,170.9542763,.40805281,74.01692503,.04240589],
neptune:[30.06992276,2.6291e-4,.00859048,5.105e-5,1.77004347,3.5372e-4,-55.12002969,218.45945325,44.96476227,-.32241464,131.78422574,-.00508664]};
const prec=T=>1.396971*T*D;
const rotz=(v,a)=>{const c=Math.cos(a),s=Math.sin(a);return[v[0]*c-v[1]*s,v[0]*s+v[1]*c,v[2]]};
function basis(id,T){const q=EL[id],k=i=>q[i]+q[i+1]*T;
  const O=k(10)*D,w=k(8)*D-O,i=k(4)*D,cO=Math.cos(O),sO=Math.sin(O),cw=Math.cos(w),sw=Math.sin(w),ci=Math.cos(i),si=Math.sin(i);
  return{a:k(0),e:k(2),M:(k(6)-k(8))*D,
    P:rotz([cw*cO-sw*sO*ci,cw*sO+sw*cO*ci,sw*si],prec(T)),Q:rotz([-sw*cO-cw*sO*ci,-sw*sO+cw*cO*ci,cw*si],prec(T))}}
const at=(b,E)=>{const x=b.a*(Math.cos(E)-b.e),y=b.a*Math.sqrt(1-b.e*b.e)*Math.sin(E);return[0,1,2].map(k=>x*b.P[k]+y*b.Q[k])};
function planet(id,ms){const b=basis(id,cent(ms));let M=b.M%(2*Math.PI),E=M+b.e*Math.sin(M);
  for(let n=0;n<8;n++)E-=(E-b.e*Math.sin(E)-M)/(1-b.e*Math.cos(E));return at(b,E)}
function orbit(id,ms,n){const b=basis(id,cent(ms)),o=[];for(let i=0;i<n;i++)o.push(at(b,i/n*2*Math.PI));return o}
// Lune : principaux termes de Meeus (ch. 47). D, M, M', F, longitude (1e-6°), distance (m)
const ML=[[0,0,1,0,6288774,-20905355],[2,0,-1,0,1274027,-3699111],[2,0,0,0,658314,-2955968],[0,0,2,0,213618,-569925],[0,1,0,0,-185116,48888],[0,0,0,2,-114332,-3149],[2,0,-2,0,58793,246158],[2,-1,-1,0,57066,-152138],[2,0,1,0,53322,-170733],[2,-1,0,0,45758,-204586],[0,1,-1,0,-40923,-129620],[1,0,0,0,-34720,108743],[0,1,1,0,-30383,104755],[2,0,0,-2,15327,10321],[0,0,1,2,-12528,0],[0,0,1,-2,10980,79661],[4,0,-1,0,10675,-34782],[0,0,3,0,10034,-23210],[4,0,-2,0,8548,-21636],[2,1,-1,0,-7888,24208],[2,1,0,0,-6766,30824],[1,0,-1,0,-5163,-8379],[1,1,0,0,4987,-16675],[2,-1,1,0,4036,-12831]];
const MB=[[0,0,0,1,5128122],[0,0,1,1,280602],[0,0,1,-1,277693],[2,0,0,-1,173237],[2,0,-1,1,55413],[2,0,-1,-1,46271],[2,0,0,1,32573],[0,0,2,1,17198],[2,0,1,-1,9266],[0,0,2,-1,8822]];
function moon(ms){const T=cent(ms),L=(218.3164477+481267.88123421*T-.0015786*T*T)*D,d=(297.8501921+445267.1114034*T-.0018819*T*T)*D,
  m=(357.5291092+35999.0502909*T)*D,n=(134.9633964+477198.8675055*T+.0087414*T*T)*D,f=(93.272095+483202.0175233*T-.0036539*T*T)*D;
  let l=0,r=0,b=0;for(const t of ML){const a=t[0]*d+t[1]*m+t[2]*n+t[3]*f;l+=t[4]*Math.sin(a);r+=t[5]*Math.cos(a)}
  for(const t of MB)b+=t[4]*Math.sin(t[0]*d+t[1]*m+t[2]*n+t[3]*f);
  l=L+l*1e-6*D;b*=1e-6*D;r=(385000.56+r/1000)/AU;return[r*Math.cos(b)*Math.cos(l),r*Math.cos(b)*Math.sin(l),r*Math.sin(b)]}
const obl=T=>(23.4392911-.0130042*T)*D;
const gmst=ms=>{const d=jd(ms)-2451545,T=d/36525;return((280.46061837+360.98564736629*d+3.87933e-4*T*T)%360)*D};
// équatorial → écliptique
const eq2ec=(v,e)=>{const c=Math.cos(e),s=Math.sin(e);return[v[0],v[1]*c+v[2]*s,-v[1]*s+v[2]*c]};
const ec2eq=(v,e)=>eq2ec(v,-e);
const sph=(lon,lat,r=1)=>[r*Math.cos(lat)*Math.cos(lon),r*Math.cos(lat)*Math.sin(lon),r*Math.sin(lat)];
const len=v=>Math.hypot(v[0],v[1],v[2]), sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Vecteurs galactiques (J2000) dans le repère écliptique : centre, l = 90°, pôle nord
const E0=obl(0),radec=(ra,de,r)=>eq2ec(sph(ra*D,de*D,r),E0);
const GP=radec(192.85948,27.12825),GC=radec(266.40499,-28.93617),
  GL=[GP[1]*GC[2]-GP[2]*GC[1],GP[2]*GC[0]-GP[0]*GC[2],GP[0]*GC[1]-GP[1]*GC[0]];
const wrap=a=>((a+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
g.Astro={D,AU,LY,cent,planet,orbit,moon,obl,gmst,eq2ec,ec2eq,sph,len,sub,dot,radec,GP,GC,GL,wrap,prec,rotz,
  // angle Lune − Soleil vu de la Terre, 0 = nouvelle, π = pleine
  phase(ms){const m=moon(ms),e=planet('terre',ms);return(wrap(Math.atan2(m[1],m[0])-Math.atan2(-e[1],-e[0]))+2*Math.PI)%(2*Math.PI)},
  nextPhase(ms,target){let t=ms;for(let i=0;i<12;i++){let d=target-this.phase(t);if(!i)d=(d+2*Math.PI)%(2*Math.PI);else d=wrap(d);t+=d/(2*Math.PI)*29.530588*864e5}return t}};
})(typeof window==='undefined'?globalThis:window);
