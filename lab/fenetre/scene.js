// Shader de la fenêtre. Toutes les lumières arrivent déjà exposées depuis main.js.
// Les Deux Frères, silhouette relevée sur une photo (x vers la droite, y au-dessus de l'eau) : petit rocher, frère pointu, frère au sommet en surplomb
const FRERES = [
  [[50,-3],[50,1],[57,9],[64,5],[70,3],[74,11],[80,13],[88,23],[96,20],[104,11],[110,13],[113,25],[120,28],[128,38],[133,56],[142,68],[149,88],[153,89],[160,84],[166,75],[175,65],[186,56],[195,43],[203,35],[210,25],[219,14],[229,0],[229,-3]],
  [[234,-3],[234,2],[237,13],[243,20],[250,18],[256,25],[262,26],[268,40],[275,50],[279,63],[283,69],[277,75],[281,81],[276,89],[283,96],[290,104],[297,106],[303,102],[312,103],[318,96],[325,91],[330,80],[338,71],[344,60],[352,50],[357,38],[364,28],[373,18],[380,8],[384,0],[384,-3]]];
const aretes = FRERES.map((P) => '  s=1.; e=1e9;\n' + P.map((a, i) => { const b = P[(i + 1) % P.length]; return `  arete(p,vec2(${a.map((q) => q.toFixed(1))}),vec2(${b.map((q) => q.toFixed(1))}),s,e);`; }).join('\n') + '\n  m=max(m,s*-sqrt(e));').join('\n');
export const NW = 12;
export const VERT = `attribute vec2 a; varying vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;
export const FRAG = `#extension GL_EXT_shader_texture_lod : enable
precision highp float;
varying vec2 v;
uniform vec2 uTan, uRes; uniform float uYaw, uShift, uAlt, uTime;
uniform sampler2D uSky, uPano, uNoise, uSpr;
uniform vec4 uPanoR;                     // azimuts et hauteurs (radians)
uniform vec3 uSun, uSunCol, uAmb, uGrey; // direction, lumière directe, ciel moyen, ciel couvert
uniform vec3 uMoon, uMoonCol, uWater;
uniform float uSkyMax, uSunSee, uMoonSee, uVis, uNight, uFlash;
uniform vec3 uCov; uniform vec4 uDrift; uniform vec2 uDriftH;
uniform vec4 uW[${NW}]; uniform vec2 uShelter; // vagues : kx, ky, amplitude, phase
uniform vec4 uRide0, uRide1; uniform float uChop, uHm; uniform sampler2D uPlage, uPin, uFeu; uniform vec3 uVent; /* force 0..1, phase, poussée vers la droite -1..1 */ uniform vec4 uShore; // phase du ressac, montée de l'eau, largeur des rouleaux, clarté
 uniform float uFoam, uMicro, uRain, uWet; uniform vec4 uGust;
uniform mat3 uStars;
uniform vec4 uS0, uS1, uQ0, uQ1; uniform vec2 uD, uLamp; // passants : azimut, hauteur, demi-tailles ; case de l'atlas
const float PI=3.14159265;
const float RT=7323000.;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }

// hasard sans trame, pour le grain et les éclats (l'autre laisse voir des alignements sur des entiers)
float alea(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }

vec3 skyLut(vec3 d){
  float e=max(d.z,0.), c=dot(normalize(d.xy+1e-6),normalize(uSun.xy));
  vec3 s=texture2D(uSky,vec2((acos(clamp(c,-1.,1.))/PI*63.+.5)/64.,(sqrt(asin(min(e,1.))/(PI*.5))*47.+.5)/48.)).rgb;
  return s*s*uSkyMax;
}
float layer(vec2 p,float cov,float soft,float b){
  float n=texture2D(uNoise,p,b).r*.6+texture2D(uNoise,p*2.7+.31,b).g*.27+texture2D(uNoise,p*7.3+.7,b).r*.13;
  float th=1.-cov-.3*soft; return smoothstep(th-soft*.4,th+soft,n)*smoothstep(0.,.06,cov);
}
// Nuages : trois étages réels (bas, moyen, haut)
vec4 clouds(vec3 d,float b){
  float z=max(d.z,0.)+.045; vec2 p=d.xy/z; vec2 L=normalize(uSun.xy)*.018;
  float mu=max(dot(d,uSun),0.), rim=pow(mu,8.);
  vec3 lit=uSunCol/PI;
  float h=layer(p*vec2(.05,.11)+uDriftH,uCov.z,.75,b)*.62;
  vec3 c=(uAmb*.95+lit*(.22+.9*rim)); float a=h;
  float m=layer(p*.10+uDrift.zw,uCov.y,.42,b);
  float ms=layer(p*.10+uDrift.zw+L,uCov.y,.55,b+1.);
  vec3 mc=uAmb*.72+lit*(.10+.42*(1.-ms)+.8*rim*(1.-m)); 
  float am=m*.88; c=mix(c,mc,am); a=a+am-a*am;
  float l=layer(p*.17+uDrift.xy,uCov.x,.26,b);
  float ls=layer(p*.17+uDrift.xy+L*1.6,uCov.x,.45,b+1.);
  vec3 lc=uAmb*mix(.78,.42,l)+lit*(.05+.72*(1.-ls)+1.1*rim*(1.-l));
  float al=l*.96; c=mix(c,lc,al); a=a+al-a*al;
  return vec4(c,a);
}
vec3 airlight(vec3 d){ vec3 h=skyLut(vec3(d.xy,.02)); return mix(h,uGrey,clamp(uCov.x*.8+uCov.y*.65+uCov.z*.15,0.,.93)); }
float skyFog(float z){ return 1.-exp(-1500./(uVis*(max(z,0.)+.018))); }

vec3 sky(vec3 d,float b,bool full){
  vec3 c=skyLut(d);
  float gone=0.;
  if(full){
    if(uNight>.01){
      vec3 q=uStars*d; vec3 s=q*70., i=floor(s); float r=hash(i.xy+i.z*17.13);
      if(r>.955){ vec3 o=i+.5+.3*(vec3(hash(i.yz+3.),hash(i.zx+5.),hash(i.xy+9.))-.5); vec3 dir=normalize(o);
        float px=uTan.x*2./uRes.x, dd=length(q-dir)/max(px,.0007); float mag=pow(hash(i.zy+1.7),9.);
        c+=exp(-dd*dd*1.1)*(.05+1.1*mag)*uNight*smoothstep(0.,.25,d.z)*(.85+.15*sin(uTime*5.+r*900.)); }
    }
    float ca=length(d-uMoon), mr=.0065;
    if(ca<mr*1.1){ vec3 r=normalize(cross(uMoon,vec3(0,0,1))), u=cross(r,uMoon); vec2 q=vec2(dot(d,r),dot(d,u))/mr; float rr=dot(q,q);
      if(rr<1.){ vec3 n=q.x*r+q.y*u-sqrt(1.-rr)*uMoon; float lam=smoothstep(-.03,.25,dot(n,uSun));
        float tex=.72+.5*(texture2D(uNoise,q*.11+.2).r-.25); gone=smoothstep(1.,.88,rr); c+=uMoonCol*lam*tex*gone; } }
    c+=uMoonCol*uMoonSee*.035*exp(-ca*22.);
    float sa=length(d-uSun);
    c+=uSunCol*(smoothstep(.0068,.0052,sa)*14.+.05*exp(-sa*28.)+.010*exp(-sa*6.));
  }
  vec4 k=clouds(d,b); if(!full) k.a*=.8; c=mix(c,k.rgb,k.a);
  c=mix(c,airlight(d),skyFog(d.z));
  // le halo traverse un peu la brume et les nuages fins
  if(full){ float sa=length(d-uSun); c+=uSunCol*uSunSee*(smoothstep(.0075,.0050,sa)*3.+.5*exp(-sa*75.)+.06*exp(-sa*14.)); }
  return c+uFlash*vec3(.5,.55,.7)*(.4+k.a);
}

void arete(vec2 p,vec2 a,vec2 b,inout float s,inout float e){ vec2 q=b-a, w=p-a; vec2 h=w-q*clamp(dot(w,q)/dot(q,q),0.,1.); e=min(e,dot(h,h));
  if((a.y>p.y)!=(b.y>p.y)&&p.x<q.x*w.y/q.y+a.x) s=-s; }
vec4 freres(float az,float el,float px){ const float K=8.063e-5; vec2 p=vec2((az-4.00816)/K+50.,(el+.00122)/K); // 1,54 degré de large, à 4 km
  if(p.x<44.||p.x>390.||p.y<-3.||p.y>112.) return vec4(0.);
  float m=-1e9, s, e;
${aretes}
  float a=clamp(m*K/px+.5,0.,1.); if(a<=0.) return vec4(0.);
  vec3 f=texture2D(uNoise,p*vec2(.0031,.0017)).rgb-.5, g=texture2D(uNoise,p*vec2(.013,.007)+.4).rgb-.5; float c=p.x<231.?151.:300.;
  float t=clamp((p.x-c)/60.,-.75,.75)+f.r*1.5+g.g*.9; vec2 av=-vec2(sin(az),cos(az)), dr=vec2(cos(az),-sin(az)); vec2 n=normalize(av*.8+dr*t)*(.80+g.b*.3);
  return vec4(.7098,n*.5+.5,a); }
vec3 land(vec3 d,vec4 t,float az,float el){
  float dist=200.*pow(70.,t.r); vec2 nx=t.gb*2.-1.; vec3 n=vec3(nx,sqrt(max(1.-dot(nx,nx),.02)));
  vec2 q=vec2(az,el*2.2)*dist;
  float a=texture2D(uNoise,q*.0011).r, b=texture2D(uNoise,q*.006).g, e=texture2D(uNoise,q*.021).r;
  float rock=smoothstep(.62,.9,(1.-n.z)*1.5+a*.35+b*.22);
  rock=max(rock,smoothstep(16.,3.,uAlt+dist*tan(el)-dist*dist/2./RT)*.8);
  vec3 alb=mix(mix(vec3(.030,.045,.020),vec3(.075,.085,.040),b*.7+e*.3),vec3(.25,.205,.155)*(.6+.6*e),rock);
  float dif=max(dot(n,uSun),0.)*(.75+.5*e);
  vec3 c=alb*(uSunCol/PI*uSunSee*dif+uAmb*(.55+.45*n.z)*(.7+.5*b)+uMoonCol*uMoonSee*.02*max(dot(n,uMoon),0.));
  return mix(c,airlight(d),1.-exp(-3.0*dist/uVis));
}

// Bord de plage : distance au vrai trait de côte, positive en mer
float rive(vec2 p){ vec2 q=vec2(dot(p,vec2(-.5090,.8607))+96.,dot(p,vec2(-.8607,-.5090)))/192.; if(q.x<.004||q.y<.004||q.x>.996||q.y>.996) return 32.;
  return (texture2D(uPlage,q).r-.50196)*64.+(texture2D(uNoise,p*.021).r-.5)*1.6+(texture2D(uNoise,p*.09).g-.5)*.6; }
// ombre des pins : on remonte vers le soleil jusqu'à la hauteur des branches ; les taches tournent donc avec l'heure
float feuillage(vec2 p){ vec2 h=p+uSun.xy/max(uSun.z,.10)*6.5; vec2 k=vec2(dot(h,vec2(-.5090,.8607)),dot(h,vec2(-.8607,-.5090))); // droite, devant
  float bal=uVent.y*.00477465; vec4 a=texture2D(uNoise,h*.034+.3+sin(uVent.y*.6)*.0012*uVent.x), b=texture2D(uNoise,h*.135+.1+bal);
  float zone=smoothstep(3.,-9.,k.y-36.-.7*k.x+(a.g-.5)*16.)*smoothstep(-34.,-8.,k.x+(b.r-.5)*8.);
  float trou=smoothstep(.43,.54,a.r*.52+b.g*.34+texture2D(uNoise,h*.47).r*.20-.03+(texture2D(uNoise,h*1.25+.5).g-.5)*.10);
  return 1.-.88*zone*trou; }
// cailloux semés dans des cases : bombés, éclairés par le soleil, avec leur ombre au sol. x = présence, y = lumière, z = ombre, w = teinte
vec4 semis(vec2 p,float cote,float taille,float part){ vec2 vue=normalize(p), k=p/cote, i=floor(k); vec4 o=vec4(0.,0.,1.,0.); vec2 L=uSun.xy/max(length(uSun.xy),.05); float lon=min(1./max(uSun.z,.25),3.)*.55;
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec2 c=i+vec2(x,y)-step(fract(k),vec2(.5)); float h1=hash(c+3.1), h2=hash(c+17.7), h3=hash(c+41.3); if(h1>part) continue;
    vec2 e=(k-c-vec2(.3+.4*h2,.3+.4*h3))*cote; float r=taille*(.45+.75*h3*h3+.2*h2), an=h2*6.28; vec2 q=vec2(dot(e,vec2(-vue.y,vue.x)),dot(e,vue)/1.9); q+=.18*r*sin(vec2(q.y,q.x)/r*2.3+an);
    float d=length(q*vec2(.85+.3*h2,1.15))/r; float om=length((e+L*r*lon)*vec2(1.,1.)/vec2(1.+lon*.4))/r; o.z=min(o.z,.35+.65*smoothstep(.55,1.25,om));
    if(d<1.){ vec2 s=q/r; vec3 n=normalize(vec3(-vue.y,vue.x,0.)*s.x-vec3(vue,0.)*.55+vec3(0.,0.,.75+s.y*.6)); o.x=max(o.x,smoothstep(1.,.82,d)); o.y=max(dot(n,uSun),0.); o.w=h1/part; } }
  return o; }
// sable piétiné : creux arrondis qui se chevauchent, plus quelques traces de pas nettes. xy = pente, z = profondeur
vec3 creux(vec2 p,float cote,float ray,float part,float allonge){ vec2 k=p/cote, i=floor(k); vec3 o=vec3(0.);
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec2 c=i+vec2(x,y)-step(fract(k),vec2(.5)); float h1=hash(c+5.3), h2=hash(c+23.9), h3=hash(c+61.7); if(h1>part) continue;
    vec2 e=(k-c-vec2(.28+.44*h2,.28+.44*h3))*cote; float an=h3*6.28, ca=cos(an), sa=sin(an); vec2 q=vec2(e.x*ca+e.y*sa,(e.y*ca-e.x*sa)*allonge)/(ray*(.65+.6*h2)); float d=dot(q,q); if(d>2.6) continue;
    float f=exp(-d*1.9)*(1.-.62*d), df=exp(-d*1.9)*(-.62-1.9*(1.-.62*d))*2.; vec2 pq=q*df; vec2 pe=vec2(pq.x*ca-pq.y*sa*allonge,pq.x*sa+pq.y*ca*allonge); float am=.5+.5*h1/part;
    o.xy-=pe*am; o.z+=f*am; } return o; }
vec2 ecr; // position à l'écran : la vue est fixe, le grain fin peut donc y être accroché sans s'étirer avec la perspective
// sable : teinte presque unie, relief du piétinement, grain, brindilles sous les pins. sec = 0 sur le sable mouillé, tassé et lisse
vec3 terre(vec2 p,float sec,out vec3 g){
  float D=length(p), pres=1.-smoothstep(40.,75.,D); vec2 q=vec2(p.x*.8-p.y*.6,p.x*.6+p.y*.8); vec4 A=texture2D(uNoise,p*.05), B=texture2D(uNoise,q*.21), C=texture2D(uNoise,p*.83+.2);
  vec3 r1=creux(p,.62,.27,.88,1.25), r2=creux(q+3.7,.36,.125,.62,1.5), r3=creux(p+q*.3+9.1,1.35,.155,.42,2.3);
  vec3 rel=(r1*.30+r2*.25+r3*vec3(.60,.60,.9))*mix(.25,1.,pres); g=vec3(rel.xy+(B.ba-.5)*.16+(C.ba-.5)*.34,rel.z)*sec+vec3((A.ba-.5)*.10,0.);
  // grain : trois tailles, de quelques pixels au pixel
  // chaque taille mêle deux lectures tournées, sans leurs grandes taches : aucune répétition ne se voit
  vec2 e=ecr*vec2(1.,1.9), ea=vec2(e.x*.84-e.y*.54,e.x*.54+e.y*.84), eb=vec2(e.x*.33+e.y*.94,-e.x*.94+e.y*.33);
  float g1=(texture2D(uNoise,ea*9.7).r-texture2D(uNoise,ea*9.7,4.5).r+texture2D(uNoise,eb*13.1+.4).g-texture2D(uNoise,eb*13.1+.4,4.5).g)*.8;
  float g2=(texture2D(uNoise,eb*31.).g-texture2D(uNoise,eb*31.,3.5).g+texture2D(uNoise,ea*41.+.3).r-texture2D(uNoise,ea*41.+.3,3.5).r)*.8;
  vec2 px=floor(gl_FragCoord.xy); float g3=(alea(px)+alea(px+vec2(37.,11.)))*.5-.5; g.xy+=vec2(g1,g2)*.09*pres*sec;
  float grain=1.+(g1*.13+g2*.22+g3*.30*(.35+.65*pres))*mix(.35,1.,sec);
  vec3 alb=mix(vec3(.262,.166,.103),vec3(.330,.222,.143),smoothstep(.2,.8,A.r*.5+B.g*.3+C.r*.2))*grain; alb*=mix(1.,.86,clamp(rel.z*1.6,0.,1.)*sec); // les creux gardent le sable plus sombre et plus gros
  float h0=alea(floor(gl_FragCoord.xy*.5)+91.), gros=step(.985,h0)*(.5+.5*alea(px+5.)); alb*=1.+gros*(alea(floor(gl_FragCoord.xy*.5)+13.)>.6?.30:-.40)*pres*sec; // grains isolés, clairs ou sombres
  // aiguilles tombées : surtout du côté des arbres
  float cote=smoothstep(-14.,10.,dot(p,vec2(-.5090,.8607))), lit=smoothstep(.56,.74,A.g*.45+B.r*.40+C.g*.15)*(.25+.75*cote)*sec;
  float brin=smoothstep(.62,.70,texture2D(uNoise,vec2(p.x*3.1+p.y*.5,p.y*.8-p.x*.2)).r)+smoothstep(.62,.70,texture2D(uNoise,vec2(q.x*.9,q.y*3.3)).g)+smoothstep(.64,.72,texture2D(uNoise,vec2(p.y*2.7,p.x*.7+p.y*.4)).r);
  return mix(alb,vec3(.120,.070,.043)*grain,min(brin,1.)*lit*.75+lit*.10); }
// terre et cailloux éclairés ; eclat = part du soleil qui arrive
vec3 solEclaire(vec2 p,vec2 g,vec3 alb,vec3 n,float eclat,float D,float amb){
  vec3 so=uSunCol*uSunSee/PI*eclat, lu=uMoonCol*uMoonSee*.004; float net=1.-smoothstep(45.,80.,D), li=max(dot(n,uSun),0.);
  if(net<=0.) return alb*(so*li+uAmb*amb+lu);
  float champ=texture2D(uNoise,p*.031+.2).g; vec4 a=semis(p,.62,.062,.10+.34*champ), b=semis(p+7.7,.21,.021,.12+.40*champ); float om=mix(1.,a.z*b.z,net);
  vec3 c=alb*(so*li*om+uAmb*amb*mix(1.,om,.45)+lu);
  vec3 t=mix(vec3(.150,.110,.080),vec3(.330,.265,.200),fract(a.w*7.3)), t2=mix(vec3(.130,.090,.062),vec3(.340,.265,.190),fract(b.w*9.1)); float gr=.75+.5*texture2D(uNoise,p*3.1).r;
  c=mix(c,t2*gr*(so*b.y+uAmb*.62+lu),b.x*net); return mix(c,t*gr*(so*a.y+uAmb*.62+lu),a.x*net); }
vec3 sable(vec3 d,vec2 p,float s,float film){
  float a=texture2D(uNoise,p*.05).r, b=texture2D(uNoise,p*.27).g, c=texture2D(uNoise,p*.71).r, e=texture2D(uNoise,p*2.3).g;
  // du bord vers la terre : sable luisant, puis humide et mat, puis sec ; les limites suivent les langues d'eau passées
  float lang=s+(texture2D(uNoise,p*.034+.6).g-.5)*2.4+(b-.5)*.7+(c-.5)*.25, lui=smoothstep(-uShore.y*1.3-.9,-uShore.y*.6,lang), lim=-uShore.y*1.5-3.1, hum=smoothstep(lim-.55,lim+.35,lang);
  vec3 g; vec3 alb=terre(p,1.-.94*hum,g); vec3 n=normalize(vec3(-g.xy,1.));
  // débris laissés par la dernière langue d'eau, et laisse de posidonies sèches plus haut
  float lisere=smoothstep(.34,.05,abs(lang-lim+.45))*smoothstep(.42,.66,e*.6+c*.4); alb=mix(alb,mix(vec3(.060,.040,.028),vec3(.40,.33,.25),step(.80,alea(floor(gl_FragCoord.xy*.5)+3.))),lisere*.75);
  float w=smoothstep(1.7,.2,abs(s+8.6+3.*(a-.5)))*smoothstep(.40,.56,b*.45+c*.25+a*.2+e*.1); alb=mix(alb,vec3(.055,.037,.025)*(.4+1.2*e),w*.92);
  alb*=mix(vec3(1.),vec3(.50,.47,.45),hum)*mix(1.,.80,lui);
  vec3 col=solEclaire(p,g.xy,alb,n,feuillage(p),length(p),(.94+.12*c)*(1.-.42*clamp(g.z,0.,.6)));
  float f=.02+.98*pow(1.-max(-d.z,0.),5.); vec3 r=normalize(vec3(d.xy,-d.z)+vec3((texture2D(uNoise,p*.19).ba-.5)*.04,0.));
  return mix(col,sky(r,4.5,false),f*max(max(lui*.55,hum*.06),film)); }
float glint(vec3 V,vec3 L,vec2 s,float s2){
  if(L.z<-.01) return 0.; L.z=max(L.z,.012);
  vec3 H=normalize(V+L); vec2 z=-H.xy/H.z-s; float p=exp(-dot(z,z)/(2.*s2))/(2.*PI*s2);
  float f=.02+.98*pow(1.-max(dot(V,H),0.),5.);
  return f*p/(4.*(max(V.z,.012)+.4*sqrt(s2))*H.z*H.z*H.z*H.z);
}
// Bruit lu avec une finesse calculée d'après la distance : là où une vague en cache une autre, le choix automatique hache l'image
float pas=0.; vec2 gX=vec2(0.), gY=vec2(0.); // taille d'un pixel sur l'eau, en largeur et en profondeur
vec4 lis(vec2 uv,float k){
#ifdef GL_EXT_shader_texture_lod
  return texture2DGradEXT(uNoise,uv,gX*k,gY*k);
#else
  return texture2D(uNoise,uv);
#endif
}
vec4 lir(vec2 uv,float k){ // motif tourné : même finesse dans tous les sens
#ifdef GL_EXT_shader_texture_lod
  return texture2DGradEXT(uNoise,uv,vec2(pas*k,0.),vec2(0.,pas*k));
#else
  return texture2D(uNoise,uv);
#endif
}
// Rouleau du bord : dos long côté large, face raide côté plage. Rend la hauteur ; e = place dans la vague (0 = crête), force = taille de celle-ci
float rouleau(vec2 p,float bord,out float e,out float force){
  float al=lis(p*.0125,0.0125).g, L=max(uShore.z*.95,4.2), x=bord/L+uShore.x+al*1.3+(lis(p*.052,0.0520).r-.5)*.16, id=mod(floor(x),64.); e=fract(x);
  force=(.45+.75*alea(vec2(id,3.)))*smoothstep(.22,.62,lis(p*.017+vec2(id*.137,id*.071),0.0170).r*.8+.2)*smoothstep(.3,3.,bord)*smoothstep(uShore.z*2.6+3.,uShore.z*.9,bord);
  float h=e<.80?pow(1.-e/.80,2.2):smoothstep(.80,1.,e); return h*force*(.10+.125*uShore.y); }
float ride(float n){ return 1.-abs(2.*n-1.); }
// écume : dense quand elle est jeune, puis un filet troué qui s'effiloche
float mousse(vec2 p,float jeune,float flou){ vec2 w=(lis(p*.16,0.1600).ba-.5)*.9; vec2 q=p+w; float a=ride(lis(q*.115,0.1150).r), b=ride(lir(vec2(q.x*.6+q.y*.8,-q.x*.8+q.y*.6)*.33,0.3300).g), c=lir(q.yx*1.35,1.3500).r;
  float net=a*.42+b*.36+c*.22; return smoothstep(.94-.86*jeune-flou,1.10-.62*jeune+flou,net+.12*jeune)*(.72+.28*smoothstep(.2,.7,c+jeune*.4)); }
vec3 sea(vec3 d){
  float s=-d.z/length(d.xy), D=2.*uAlt/(s+sqrt(max(s*s-2.*uAlt/RT,0.)));
  vec2 dir=normalize(d.xy), side=vec2(dir.y,-dir.x), p=dir*D;
  float px=uTan.x*2./uRes.x, fl=D*D/uAlt*px, fc=D*px;
  pas=max(fl*.6,fc); gX=side*fc; gY=dir*fl;
  float sh=mix(uShelter.x,1.,smoothstep(500.,4500.,D)), sw=mix(uShelter.y,1.,smoothstep(500.,4500.,D));
  float bord=32.;
  if(D<230.){ bord=rive(p); // le sable monte en pente douce
    for(int j=0;j<5;j++){ float hs=clamp(-bord*.085,0.,1.7); p=dir*D*(1.-hs/uAlt); bord=rive(p); }
    float am=smoothstep(-1.,30.,bord); sh*=.25+.75*am; sw*=.08+.92*am; }
  float al=lis(p*.0125,0.0125).g, monte=uShore.y*(.5+.5*sin(6.2832*(uShore.x+al*.9)))*(.8+.4*lis(p*.03+.4,0.0300).r);
  vec3 sec=vec3(0.); if(bord<.6) sec=sable(d,p,bord,.9*smoothstep(-.25,.1,bord+monte)); // un seul appel : pas de pixels parasites à la lisière
  if(bord<-monte-.25) return sec;
  // parallaxe des grandes vagues : leur relief déplace vraiment la surface
  float pa=1.-smoothstep(250.,600.,D), hm=uHm*pa*smoothstep(4.,31.,bord);
  if(hm>.05){ float a0=D*(1.-hm/uAlt), a1=D*(1.+hm/uAlt), t0=a0, g0=hm, x=a1; // premier point où le regard passe sous l'eau
    for(int j=1;j<=7;j++){ float t=mix(a0,a1,float(j)/7.); vec2 q=dir*t; float h=0.;
      for(int i=0;i<8;i++){ vec4 w=uW[i]; h+=w.z*(i<5?sw:sh)*sin(dot(w.xy,q)+w.w); }
      float g=uAlt*(1.-t/D)-h*pa; if(g<0.){ x=mix(t0,t,g0/max(g0-g,1e-4)); break; } t0=t; g0=max(g,0.); }
    p=dir*x; }
  // rouleaux du bord : on avance le long du regard jusqu'à toucher la vague, qui cache donc ce qui est derrière elle
  float re=.5, rf=0., rh=0., fin1=1.; vec2 rs=vec2(0.);
  if(bord<30.&&bord>0.){ float H=.10+.125*uShore.y, a0=D*(1.-1.15*H/uAlt), t0=a0, g0=1., x=D, vu=0.; // boucle sans sortie : une sortie fausserait le niveau de détail des textures, ligne par ligne
    for(int j=0;j<=6;j++){ float t=mix(a0,D,float(j)/6.); vec2 q=dir*t; float h=rouleau(q,rive(q),re,rf), g=uAlt*(1.-t/D)-h; float ici=step(g,0.)*(1.-vu); x=mix(x,mix(t0,t,clamp(g0/max(g0-g,1e-4),0.,1.)),ici); vu=max(vu,ici); t0=t; g0=max(g,0.); }
    p=dir*x; bord=rive(p); rh=rouleau(p,bord,re,rf); float ee, ff, z=.35; vec2 gr=vec2(rive(p+vec2(z,0.)),rive(p+vec2(0.,z)))-bord; 
    rs=(vec2(rouleau(p+vec2(z,0.),bord+gr.x,ee,ff),rouleau(p+vec2(0.,z),bord+gr.y,ee,ff))-rh)/z; rs*=min(1.,.48/max(length(rs),.01)); fin1=1.-smoothstep(.12,.75,fl); rs*=fin1; }
  vec4 g1=lis(p*.0011+uGust.xy,0.0011); vec4 g2=lis(p*.013+uGust.zw,0.0130);
  float gust=.55+.9*g1.r; float warp=(g2.r-.5)*1.8+(g1.g-.5)*3.;
  vec2 sl=vec2(0.); float s2=uMicro*gust, crest=0.;
  for(int i=0;i<${NW};i++){ vec4 w=uW[i]; float a=w.z*(i<5?sw:sh*gust);
    float f1=dot(w.xy,dir)*fl, f2=dot(w.xy,side)*fc; float k=exp(-(f1*f1+f2*f2)*.09);
    float ph=dot(w.xy,p)+w.w+warp*(i<5?.45:1.); float sn=sin(ph), cs=cos(ph);
    // crêtes un peu plus pointues que les creux
    sl+=w.xy*a*k*cs*(1.+.35*sn); float q=a*a*dot(w.xy,w.xy)*.5; s2+=q*(1.-k*k);
    crest+=a*k*sn; }
  // clapot fin : pentes tirées d'une texture, sans motif régulier, fondues au loin en simple rugosité
  vec2 q0=p/23.+uRide0.xy+warp*.02, q1=vec2(p.x*.8-p.y*.6,p.x*.6+p.y*.8)/9.1+uRide0.zw, q2=vec2(p.x*.6+p.y*.8,-p.x*.8+p.y*.6)/3.7+uRide1.xy;
  vec2 h0=lis(q0,0.0435).ba-.5, h1=lir(q1,0.1099).ba-.5, h2=lir(q2,0.2703).ba-.5;
  h1=vec2(h1.x*.8+h1.y*.6,-h1.x*.6+h1.y*.8); h2=vec2(h2.x*.6-h2.y*.8,h2.x*.8+h2.y*.6);
  // rides du vent : crêtes couchées en travers du vent, deux trains croisés, du mètre à la main
  vec2 vd=normalize(uW[8].xy+1e-5), va=vec2(vd.x*.95-vd.y*.31,vd.x*.31+vd.y*.95), vb=vec2(vd.x*.93+vd.y*.37,-vd.x*.37+vd.y*.93), na=vec2(-va.y,va.x), nb=vec2(-vb.y,vb.x);
  vec2 ra=lir(vec2(dot(p,va)/6.3-uVent.y*.1846197,dot(p,na)/15.),0.1587).ba-.5, rb=lir(vec2(dot(p,vb)/2.7-uVent.y*.3055775,dot(p,nb)/6.1)+.3,0.3704).ba-.5, rc=lir(vec2(dot(p,va)/.93-uVent.y*.5984177,dot(p,na)/1.9)+.7,1.0753).ba-.5;
  vec2 fin=(va*ra.x+na*ra.y*.42)*1.25+(vb*rb.x+nb*rb.y*.45)*1.15+(va*rc.x+na*rc.y*.5)*.75;
  float ch=uChop*gust*mix(.45,1.,smoothstep(0.,30.,bord)); sl+=(h0*.75+h1*.65+h2*.40+fin)*ch; sl=sl*(1.-.35*smoothstep(8.,0.,bord))+rs; s2+=ch*ch*.05*(smoothstep(.01,.4,fl)*.5+smoothstep(.1,4.,fl)*.5);
  vec3 V=-d, n=normalize(vec3(-sl,1.)); float nv=dot(n,V);
  if(nv<.02){ n=normalize(n+V*(.04-nv)); nv=.02; }
  float sg=sqrt(s2), F=.02+.98*pow(1.-nv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));
  vec3 r=reflect(d,n); r.z=abs(r.z)+sg*.55; r=normalize(r);
  vec3 R=sky(r,4.5,false);
  vec3 light=uSunCol*uSunSee*max(uSun.z,0.)/PI+uAmb+uMoonCol*uMoonSee*.004;
  vec3 body=uWater*light*(1.+.9*clamp(crest,-.6,1.2)*.5);
  body+=uWater.gbg*vec3(.25,1.,.7)*light*max(crest,0.)*max(dot(-sl,dir),0.)*1.5;
  float pres=1.-smoothstep(24.,31.5,bord), fond=max(bord+monte,0.)*.055;
  if(pres>0.){ // fond de sable vu à travers l'eau, taches d'herbier plus loin
    vec3 k=mix(vec3(1.1,.62,.62),vec3(.62,.13,.11),uShore.w), alb=vec3(.36,.29,.205)*(.8+.35*lis(p*.12+sl*.05,0.1200).r);
    alb=mix(alb,vec3(.045,.06,.035),smoothstep(.55,.72,lis(p*.017+.6,0.0170).r)*smoothstep(8.,18.,bord));
    vec3 tr=exp(-k*fond*2.6); vec3 clair=light*(alb*mix(.62,1.,smoothstep(.25,0.,fond))*tr+uWater*(1.-tr)*1.6); body=mix(body,clair,pres*(1.-smoothstep(20.,31.,bord)*.6)); }
  // face du rouleau : la lumière traverse la lame mince, plus verte et plus claire vers la crête
  float face=smoothstep(.78,.97,re)*rf*fin1; body=mix(body,mix(uWater,uWater.gbg,.45)*vec3(.7,1.15,1.05)*light*1.5+light*vec3(.030,.066,.060)*smoothstep(.85,1.,re),clamp(face*.65,0.,.7)); F*=1.-.45*face;
  vec3 c=mix(body,R,F);
  // le chemin de lumière est fait d'éclats qui s'allument et s'éteignent
  vec2 ce=floor(gl_FragCoord.xy); float to=mod(uTime,997.)*6., ea=alea(ce+fract(floor(to)*.618)*193.7), eb=alea(ce+fract(floor(to+1.)*.618)*193.7), ecl=mix(ea,eb,fract(to)); ecl*=ecl; ecl*=ecl; float pr=1.-smoothstep(60.,500.,D); ecl=mix(1.,.55+2.6*ecl,.25+.75*pr);
  c+=uSunCol*uSunSee*min(glint(V,uSun,sl,s2+.0009)*ecl,14.);
  c+=uMoonCol*uMoonSee*.0035*min(glint(V,uMoon,sl,s2+.0009),90.);
  // moutons
  float lace=lis(p*.21+warp*.04,0.2100).r; float fn=lis(p*vec2(.031,.043)+uGust.zw*.6,0.0430).r*.55+lis(p*.12+uGust.zw,0.1200).g*.45;
  float th=1.-uFoam*1.9*gust*sh; float mo=smoothstep(th,th+.20,fn+clamp(crest,-1.,1.)*.12), near=mo*mousse(p*1.6,.25+.75*mo,min(fl*.5,.25))*smoothstep(.10,.55,lace+.25*fn);
  float far=clamp(uFoam*sh*gust*1.3,0.,1.); float fo=mix(near*(.55+.45*g2.g),far,smoothstep(1500.,6000.,D));
  c=mix(c,light*.62,clamp(fo,0.,1.)*smoothstep(.003,.02,uFoam));
  if(bord<31.){ // l'écume naît sur la crête, reste en nappe derrière elle, puis se troue
    float casse=smoothstep(uShore.z*(1.25+.5*al),uShore.z*.45,bord)*smoothstep(.12,.42,rf), age=re<.80?re/.80:0.;
    float jeune=casse*(re<.80?exp(-age*3.1):smoothstep(.93,.99,re)), vieux=smoothstep(uShore.z*1.25,.5,bord)*(.20+.16*al);
    float reste=smoothstep(2.6+uShore.y,.2,bord+monte)*.50, bordure=smoothstep(.55,.0,abs(bord+monte-.12));
    float ec=max(mousse(p,clamp(max(max(jeune,vieux),reste),0.,1.),min(fl*.55,.16)),bordure*(.55+.45*ride(lis(p*.6,0.6000).r)));
    float bul=lir(p.yx*3.1,3.1000).g; vec3 nf=normalize(vec3(-sl*.8+(lis(p*.8,0.8000).ba-.5)*.9,1.));
    vec3 ecu=(uAmb*(.70+.25*bul)+uSunCol*uSunSee*(max(dot(nf,uSun),0.)*.80+.10)/PI+uMoonCol*uMoonSee*.004)*.84;
    c=mix(c*(1.-.25*ec*(1.-ec)*2.),ecu,clamp(ec,0.,1.)*.94*smoothstep(-.25,.1,bord+monte)); }
  if(bord+monte<.1) c=mix(sec,c,smoothstep(-.25,.1,bord+monte));
  return mix(c,airlight(d),1.-exp(-3.0*D/uVis));
}
vec3 sprite(vec3 c,vec4 s,vec4 q,float dist,float lamp,float reflet,float az,float el,vec3 d,vec4 t){
  vec2 u=vec2((az-s.x)/s.z,(el-s.y)/s.w); if(q.z==0.) return c;
  float sous=step(u.y,0.)*step(.01,reflet); if(sous>.5) u.x+=.10*sin(u.y*70.+uTime*2.3)*smoothstep(0.,-.3,u.y)+.05*sin(u.y*31.-uTime*1.7);
  // lecture avant tout test : sinon le niveau de détail est faux au bord et dessine un cadre
  vec4 k=texture2D(uSpr,q.xy+vec2((u.x*sign(q.z)*.5+.5)*abs(q.z),(1.-mix(u.y,-u.y*1.6,sous))*q.w));
  if(abs(u.x)>.995||u.y>.995||u.y<-.6*step(.01,reflet)||k.a<.004) return c;
  if(dist>7600.&&-d.z>sqrt(2.*uAlt/RT)) return c; // au-delà de l'horizon, la mer cache le bas de la coque
  if(t.a>.5&&200.*pow(70.,t.r)<dist) return c;
  k.rgb/=k.a;
  // face au soleil : pleine lumière ; à contre-jour : ombre, un peu de lumière à travers voiles et plumes
  float face=max(-dot(d,uSun),0.), contre=pow(max(dot(d,uSun),0.),6.);
  vec3 w=k.rgb*k.rgb*(uAmb*.95+uSunCol*uSunSee*(.10+.20*face+.07*max(uSun.z,0.)+.10*contre)+uMoonCol*uMoonSee*.001);
  float win=smoothstep(.02,.12,k.r-k.b)*step(.8,k.r); w=mix(w,vec3(.9,.62,.3)*lamp,win*step(.01,lamp));
  return mix(c,mix(w,airlight(d),1.-exp(-3.0*dist/uVis)),k.a*mix(1.,.42*reflet*smoothstep(-.6,-.02,u.y),sous));
}
// Pluie sur la vitre : chaque goutte est une petite lentille
vec3 drops(vec2 u){
  vec3 o=vec3(0.);
  for(int k=0;k<2;k++){ float sc=k==0?9.:19.; vec2 q=u*sc+float(k)*7.3, i=floor(q); float r=hash(i+3.1), life=fract(uTime*(.012+.02*r)+r*7.);
    if(r<uWet*.62){ vec2 c=.5+.5*(vec2(hash(i+1.7),hash(i+8.2))-.5); float rad=(.09+.15*hash(i+5.5))*smoothstep(0.,.05,life)*smoothstep(1.,.75,life);
      vec2 e=(fract(q)-c)*vec2(1.12,1.); float l=length(e); if(l<rad){ float h=l/rad; o.xy=-e/rad*h*.20; o.z=smoothstep(1.,.8,h); } } }
  vec2 q=u*vec2(6.,1.6); float col=floor(q.x), r=hash(vec2(col,4.)); q.y+=uTime*(.05+.12*r)+r*9.; vec2 i=vec2(col,floor(q.y)); float a=hash(i+.4);
  if(a<uRain*.55){ vec2 f=fract(q)-vec2(.5+.25*(a/.55-.5)+.05*sin(q.y*9.),.22); vec2 e=f/vec2(1.,.27); float l=length(e*vec2(1.,e.y>0.?.75:1.));
    if(l<.13){ float h=l/.13; o.xy=-e/.13*h*.22; o.z=smoothstep(1.,.8,h); }
    else if(abs(f.x)<.045&&f.y>0.&&f.y<.65){ o.xy=vec2(-f.x*1.6,0.)*(1.-f.y/.65); } }
  return o;
}
vec3 aiguille(float r,vec2 tp,vec3 d){ vec4 N1=texture2D(uNoise,tp*4.3); float sy=sin(uYaw), cy=cos(uYaw);
  vec3 alb=mix(vec3(.018,.029,.013),vec3(.170,.185,.066),smoothstep(.02,.80,r))*(.82+.36*N1.r);
  float dos=max(-dot(vec3(sy,cy,0.),uSun),0.), haut=max(uSun.z,0.), contre=pow(max(dot(d,uSun),0.),10.);
  return alb*(uAmb*(.34+.75*r)+uSunCol*uSunSee/PI*(mix(1.,smoothstep(.34,.62,N1.g),.35)*(dos*.9+haut*(.12+.85*r))+contre*.65*(.25+r))+uMoonCol*uMoonSee*.003); }
void main(){
  vec2 u=v; vec3 dr=vec3(0.);
  if(uWet>.01){ dr=drops(v*vec2(uTan.x/uTan.y,1.)); u+=dr.xy*2.; }
  vec2 t=u*uTan; ecr=t; float sy=sin(uYaw), cy=cos(uYaw);
  vec3 d=normalize(vec3(sy,cy,0.)+vec3(cy,-sy,0.)*t.x+vec3(0.,0.,t.y+uShift));
  float az=uYaw+atan(t.x), el=asin(d.z);
  vec2 pu=vec2((az-uPanoR.x)/(uPanoR.y-uPanoR.x),(el-uPanoR.z)/(uPanoR.w-uPanoR.z));
  vec4 pt=texture2D(uPano,pu); if(pu.x<0.||pu.x>1.||pu.y<0.||pu.y>1.) pt=vec4(0.);
  vec4 fr=freres(az,el,2.*uTan.y/uRes.y); if(fr.a>0.) pt=fr;
  float dip=sqrt(2.*uAlt/RT); float tl=-d.z/length(d.xy);
  vec3 c; float obj=1.; // objet vu, pour les styles dessinés
  if(pt.a<.99){ if(tl>dip){ c=sea(d); obj=.7; float dr0=uAlt/tl; if(dr0<230.&&rive(normalize(d.xy)*dr0)<-uShore.y*.5) obj=.5;
      // zone des vagues : un second point par pixel, juste en dessous, sinon les crêtes lointaines se hachent. Sur l'eau seulement
      float loin=uAlt/tl; if(loin>45.&&loin<200.){ float bo=rive(normalize(d.xy)*loin); if(bo>2.&&bo<30.) c=.5*(min(c,vec3(8.))+min(sea(normalize(d-vec3(0.,0.,uTan.y/uRes.y))),vec3(8.))); } }
    else c=sky(d,0.,true); }
  if(pt.a>.01) c=mix(c,land(d,pt,az,el),pt.a);
  if(pt.a>.5) obj=.85; vec3 cs=c;
  c=sprite(c,uS0,uQ0,uD.x,uLamp.x,uLamp.y,az,el,d,pt); c=sprite(c,uS1,uQ1,uD.y,0.,0.,az,el,d,pt);
  if(length(c-cs)>.02*length(cs)+.002) obj=.35;
  // premier plan : pin que le vent balance, rochers immobiles
  vec2 f=u*.5+.5, tp=vec2(t.x,t.y+uShift); float sens=uVent.z<0.?-1.:1.;
  // le vent : des rafales traversent l'arbre ; les branches ploient, chaque touffe s'agite à son rythme, les aiguilles frémissent
  float raf=smoothstep(.22,.80,texture2D(uNoise,vec2(tp.x*.8-sens*uVent.y*.0318310,tp.y*.45)).r), haut_=smoothstep(.01,.26,tp.y), force=uVent.x*(.30+.95*raf);
  vec2 ploie=vec2((uVent.z*.75+.45*sin(uVent.y*1.3+tp.x*5.)+.18*sin(uVent.y*2.1+tp.x*14.+tp.y*9.))*.0062,.0020*sin(uVent.y*1.7+tp.x*11.))*force*haut_;
  vec4 ph=texture2D(uNoise,tp*5.), ph2=texture2D(uNoise,tp*3.7+.37);
  vec2 ag=(vec2(uVent.z*.5+sin(uVent.y*3.1+ph.r*15.),.75*sin(uVent.y*3.7+ph.g*15.))*.0024+vec2(sin(uVent.y*9.7+tp.x*620.+tp.y*410.),sin(uVent.y*11.3+tp.y*690.-tp.x*350.))*.00042)*force;
  vec2 ag2=vec2(uVent.z*.4+sin(uVent.y*2.7+ph2.g*13.),.7*sin(uVent.y*3.3+ph2.r*13.))*.0018*force;
  vec2 k2=.5/uTan, f1=clamp(f-ploie*k2,.0015,.9985); vec4 pp=texture2D(uPin,vec2(f1.x,1.-f1.y));
  f1=clamp(f-(ploie+ag)*k2,.0015,.9985); vec2 va=texture2D(uFeu,vec2(f1.x,1.-f1.y)).rg; f1=clamp(f-(ploie+ag2)*k2,.0015,.9985); vec2 ar=texture2D(uFeu,vec2(f1.x,1.-f1.y)).ba;
  float ecl=1.+.38*(raf-.45)*uVent.x+.10*sin(uVent.y*3.1+ph.r*15.)*force;
  if(ar.y>.5) obj=0.;
  if(ar.y>.004) c=mix(c,aiguille(ar.x/ar.y*.8,tp,d),ar.y);
  if(pp.a>.004){ vec3 m=pp.rgb/pp.a; float roc=smoothstep(.62,.74,m.g), bois=smoothstep(.2,.4,m.g)*(1.-roc), vert=(1.-roc)*(1.-bois)*(1.-m.b);
    // matière : grain qui suit l'image, relief tiré du bruit
    vec2 q=(t-vec2(0.,uShift))*vec2(33.,33.); vec4 N1=texture2D(uNoise,q*.13), N2=texture2D(uNoise,q*.62), N3=texture2D(uNoise,q.yx*2.1), Ec=texture2D(uNoise,vec2(q.x*2.6+q.y*.9,q.y*.55));
    vec3 aig=mix(vec3(.020,.032,.014),vec3(.150,.165,.058),smoothstep(.03,.75,m.r))*(.80+.40*N1.r);
    vec3 eco=mix(vec3(.052,.036,.028),vec3(.290,.205,.150),m.r)*(.50+.55*Ec.r+.45*N3.g); eco=mix(eco,eco*vec3(.86,1.,.98),N1.r);
    float lat=(uSun.x*cy-uSun.y*sy)/max(length(uSun.xy),.05), face=mix(m.r,clamp((m.g-.784)*4.64,0.,1.),smoothstep(-.7,.7,lat));
    vec3 pie=mix(vec3(.112,.094,.080),vec3(.205,.150,.104),smoothstep(.35,.65,N1.g*.5+N2.r*.5))*(.70+.32*N3.r+.28*N2.g);
    vec3 alb=mix(mix(aig,eco,bois),pie,roc); float om=1.;
    if(m.b>.02){ vec3 g; vec2 gp=vec2(t.x*33.,(t.y+uShift)*92.); vec3 te=terre(gp,1.,g)*(.55+.95*m.r)*(1.-.25*clamp(g.z,0.,.8)); alb=mix(alb,te,m.b);
      float s2=dot(normalize(vec3(-g.xy*.9+vec2(0.,-.12),1.)),vec3(uSun.x*cy-uSun.y*sy,uSun.x*sy+uSun.y*cy,uSun.z)); vec2 av=vec2(sy,cy), dt=vec2(cy,-sy); om=max(s2,0.)*feuillage(av*(31.+gp.y*.4)+dt*gp.x); }
    float dos=max(-dot(vec3(sy,cy,0.),uSun),0.), haut=max(uSun.z,0.), contre=pow(max(dot(d,uSun),0.),10.)*vert;
    float tache=mix(1.,smoothstep(.36,.62,N1.g*.6+N2.g*.4),.55*(1.-roc)); // les branches se font de l'ombre
    vec3 lp=uAmb*(.42+.5*m.r+.1*roc)+uSunCol*uSunSee/PI*(tache*(dos*.9+haut*(.18+.62*m.r))+contre*.65*(.3+m.r))+uMoonCol*uMoonSee*.003;
    lp=mix(lp,uAmb*(.86+.28*N2.r)+uSunCol*uSunSee/PI*om+uMoonCol*uMoonSee*.004,m.b);
    vec3 lr=uAmb*(.22+1.15*(m.r+face)*.5)+uSunCol*uSunSee/PI*face*(.30+.75*dos+.55*haut)*mix(1.,tache,.35)+uMoonCol*uMoonSee*.004*face; lp=mix(lp,lr,roc);
    c=mix(c,alb*lp,pp.a); if(pp.a>.5) obj=m.b>.5?.5:roc>.5?.2:bois>.5?.12:0.; }
  if(va.y>.5) obj=0.;
  if(va.y>.004) c=mix(c,aiguille(va.x/va.y*ecl,tp,d),va.y);
  c*=1.-.10*dr.z; c+=dr.z*uAmb*.05;
  c*=1.15; float Y=dot(c,vec3(.2126,.7152,.0722))+1e-5; c=mix(1.-exp(-c),min(c*(1.-exp(-Y))/Y,1.),.4);
  c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.3);
  c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/200.;
  gl_FragColor=vec4(c,obj);
}`;
