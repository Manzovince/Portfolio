// Styles de rendu : la scène réaliste est peinte dans une image, simplifiée (aplats qui respectent les objets), puis redessinée.
// L'alpha de la scène porte l'objet : 1 ciel, .85 terre, .7 mer, .5 sable, .35 passants, .2 roche, .12 bois, 0 aiguilles.
const TETE = `precision highp float; varying vec2 v; uniform sampler2D uImg,uA,uNoise; uniform vec2 uRes; uniform float uTime,uH; // uH : hauteur de l'horizon, en pixels depuis le bas
float alea(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec4 S(vec2 p){ return texture2D(uImg,p/uRes); } vec4 A(vec2 p){ return texture2D(uA,p/uRes); }
float U; vec4 N(vec2 p){ return texture2D(uNoise,p); }
float id(vec2 p){ return texture2D(uImg,(floor(p)+.5)/uRes).a; }
float dif(float a,float b){ return smoothstep(.03,.06,abs(a-b)); }
float contour(vec2 p,float r){ float a=id(p); return max(max(dif(a,id(p+vec2(r,0.))),dif(a,id(p-vec2(r,0.)))),max(dif(a,id(p+vec2(0.,r))),dif(a,id(p-vec2(0.,r))))); }
float paliers(float x,float n,float d){ float y=x*n, f=fract(y); return (floor(y)+smoothstep(.5-d,.5+d,f))/n; }
// grain sans répétition visible (la texture de bruit se répéterait tous les quelques pixels)
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(alea(i),alea(i+vec2(1.,0.)),f.x),mix(alea(i+vec2(0.,1.)),alea(i+vec2(1.,1.)),f.x),f.y); }
// couleur adoucie sans déborder d'un objet sur l'autre
vec3 doux(vec2 q,float r){ float a=id(q), w=2.; vec3 c=A(q).rgb*2.; for(int i=0;i<8;i++){ float t=float(i)*.785+.3; vec4 s=A(q+vec2(cos(t),sin(t))*r*(mod(float(i),2.)<.5?1.:.55)); float k=abs(s.a-a)<.04?1.:0.; c+=s.rgb*k; w+=k; } return c/w; }
// le papier s'assombrit avec la scène : pas de cadre éblouissant la nuit
float clarte(){ return mix(.30,1.,smoothstep(.10,.42,lum(A(vec2(.12,.75)*uRes).rgb))); }
vec3 vif(vec3 c,float s){ return max(mix(vec3(lum(c)),c,s),0.); }
`;
const SIMPLE = `void main(){ U=max(uRes.x,uRes.y)/1440.; vec2 p=v*.5*uRes+.5*uRes; float a=id(p), r=1.7*U; vec3 som=vec3(0.); float pt=0.;
  for(int k=0;k<4;k++){ vec2 s=vec2(k==0||k==2?1.:-1.,k<2?1.:-1.); vec3 m=vec3(0.), m2=vec3(0.); float w=0.;
    for(int j=0;j<4;j++) for(int i=0;i<4;i++){ vec4 c=S(p+vec2(float(i),float(j))*s*r); float q=abs(c.a-a)<.04?1.:.02; m+=c.rgb*q; m2+=c.rgb*c.rgb*q; w+=q; }
    m/=w; float e=dot(max(m2/w-m*m,0.),vec3(1.)); float q=pow(max(sqrt(e),.012),-6.); som+=m*q; pt+=q; }
  gl_FragColor=vec4(som/pt,a); }`;
const DEB = 'void main(){ U=max(uRes.x,uRes.y)/1440.; vec2 p=gl_FragCoord.xy; vec3 o;\n', FIN = '\n  gl_FragColor=vec4(o,1.); }';
const touches = `
// sens de la touche : couché pour l'eau, le ciel et le sable, le long des formes ailleurs
float sens(vec2 c,float i,float h){ if(i>.95) return (h-.5)*.7; if(i>.8) return .35+(h-.5)*.9; if(i>.6) return (h-.5)*.22; if(i>.45) return (h-.5)*.4; if(i<.06) return h*6.28;
  float e=4.*U; vec2 g=vec2(lum(A(c+vec2(e,0.)).rgb)-lum(A(c-vec2(e,0.)).rgb),lum(A(c+vec2(0.,e)).rgb)-lum(A(c-vec2(0.,e)).rgb)); return length(g)<.02?1.3+(h-.5):atan(g.x,-g.y)+(h-.5)*.4; }
void couche(inout vec3 o,vec2 p,float L,float seuil,float graine){ float ip=id(p), top=-1.; vec2 k=floor(p/L); vec3 r=o;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=k+vec2(x,y); float h=alea(c+graine), h2=alea(c+graine+41.), h3=alea(c+graine+87.); vec2 m=(c+.5+(vec2(h,h2)-.5)*.6)*L; float im=id(m); if(abs(im-ip)>.04) continue;
    float an=sens(m,im,h3), ca=cos(an), sa=sin(an); vec2 d=p-m; d=vec2(d.x*ca+d.y*sa,d.y*ca-d.x*sa)/L; float poil=N(vec2(d.x*.05,d.y*.55)+h*7.).r;
    float bord=1.-smoothstep(.75,1.,length(vec2(d.x/1.2,d.y/(.40+.10*h2)))+(poil-.5)*.35); if(bord<.5||h2<top) continue;
    vec3 col=A(m).rgb; if(length(col-o)<seuil) continue; top=h2; r=col*(1.+(h-.5)*.13)+(h3-.5)*vec3(.03,0.,-.035)+(poil-.5)*.075+d.y*.07; }
  o=r; }
`;
export const STYLES = {
  peinture: ['Peinture à l’huile', touches + DEB + `o=A(p+(N(p/U*.004).ba-.5)*14.*U).rgb; couche(o,p,30.*U,0.,3.); couche(o,p,17.*U,.02,19.); couche(o,p,9.*U,.055,53.); couche(o,p,5.*U,.11,71.);
  o=vif(o,1.22); o+=(N(p/U*.018).r-.5)*.02;` + FIN],
  aquarelle: ['Aquarelle', DEB + `vec2 g=p/U; vec2 q=p+(N(g*.0035).ba-.5)*13.*U+(vec2(vn(g*.11),vn(g*.11+70.))-.5)*4.*U; float a=id(q); vec3 c=doux(q,9.*U);
  float L=lum(c), L2=mix(L,paliers(L,6.,.22),.65); c=vif(c*(L2/max(L,.02)),1.32);
  float eau=vn(g*.012+vn(g*.021)*1.5)*.65+vn(g*.034+15.)*.35, nuit=(1.-clarte())/.7, gr=vn(g*.42)*.6+vn(g*.19+9.)*.4, gr2=alea(floor(g*.9)); float bo=max(contour(q,2.2*U),contour(q,5.*U)*.5);
  vec3 dens=(1.-c)*(.72+.40*eau); dens*=1.+.42*bo*(.4+gr); dens*=.86+.30*gr*(1.-L)+.07*(gr2-.5);
  // blancs du papier laissés par le pinceau sec, surtout sur l'écume et les reflets
  dens=mix(dens,(1.-c*1.5)*(.95+.05*eau)+.10*bo+.03*(gr-.5),nuit); // la nuit : lavis presque uni
  float sec=vn(vec2(g.x*.022+vn(g*.03)*2.,g.y*.24))*.65+vn(vec2(g.x*.06,g.y*.5)+33.)*.35; dens*=1.-smoothstep(.70,.80,sec+.14*(eau-.5))*step(.6,a)*step(a,.75)*mix(.7,.18,nuit);
  vec2 m=min(p,uRes-p)/U; float mb=min(m.x,m.y)+(vn(g*.035)-.5)*13.+(vn(g*.16)-.5)*5.; dens*=smoothstep(20.,25.,mb)*(1.+.35*(1.-smoothstep(25.,32.,mb)));
  o=vec3(.985,.968,.935)*(1.-clamp(dens,0.,.96)); o-=(gr-.5)*.02; o*=mix(1.,mix(clarte(),1.,smoothstep(20.,25.,mb)),.8);` + FIN],
  estampe: ['Estampe japonaise', `// trait de clé : seulement autour des arbres, des rochers et des reliefs, jamais entre mer, sable et ciel
float cle(float a,float b){ return abs(a-b)<.04?0.:min(a,b)<.4?1.:max(a,b)>.95&&min(a,b)>.8?.8:0.; }
float bordCle(vec2 p,float r){ float a=id(p); return max(max(cle(a,id(p+vec2(r,0.))),cle(a,id(p-vec2(r,0.)))),max(cle(a,id(p+vec2(0.,r))),cle(a,id(p-vec2(0.,r))))); }\n` + DEB + `vec2 g=p/U; float a=id(p), pl=g.y-uH/U; vec2 q=p+(vec2(vn(g*.025),vn(g*.025+40.))-.5)*7.*U; if(abs(id(q)-a)>.04) q=p; vec3 c; float L,P;
  float bois=vn(vec2(g.x*.004+vn(g*.01)*.6,g.y*.33));
  if(a>.95){ c=(doux(q,26.*U)+doux(q,14.*U))*.5; L=lum(c); P=paliers(L,9.,.30); o=vif(c*(P+.01)/max(L,.03),1.45); // ciel : bandes fondues, bleu de Prusse en haut
    float h=clamp((p.y-uH)/(uRes.y-uH),0.,1.); o=mix(o,vec3(.13,.25,.50)*(lum(o)*1.35+.03),smoothstep(.45,1.08,h+(bois-.5)*.05)*.75); o*=mix(vec3(1.),vec3(1.07,.99,.90),smoothstep(.30,.0,h)); o=mix(o,vec3(1.,.97,.88),smoothstep(.10,.22,A(p).b-c.b)*smoothstep(.70,.85,lum(A(p).rgb))*step(c.b+.08,c.r)); }
  else if(a>.8){ c=doux(q,16.*U); float cr=smoothstep(0.,.115*max(uRes.x,uRes.y),p.y-uH); // relief : sombre sur la crête, perdu dans la brume en bas
    o=vif(c,1.15)*mix(vec3(1.10,1.09,1.05),vec3(.56,.70,.80),cr*.85); }
  else if(a>.6){ c=(doux(q,13.*U)+doux(q,6.*U))*.5; L=lum(c); P=paliers(L,6.,.10); o=vif(c*(P+.02)/max(L,.03),1.6); float z=max(-pl,0.); o*=mix(vec3(.50,.66,.88),vec3(1.),smoothstep(0.,60.,z));
    // vagues : traits courbes, plus serrés vers l'horizon
    float x=g.x+uTime*2., ph=log(z+13.)*9.+vn(vec2(x/(9.+z*.22),z*.012))*1.3, r=floor(ph), f=fract(ph), sg=vn(vec2(x/(22.+z*.6)+r*7.31,r*3.7)), ep=.10+.05*sg; float t=(1.-smoothstep(ep,ep+.10,abs(f-.5)))*smoothstep(.50,.60,sg)*smoothstep(8.,22.,z);
    float cl=alea(vec2(r,4.)); o=mix(o,cl>.45?mix(o*.55,vec3(.16,.24,.46)*(lum(o)+.05),.55):mix(o,vec3(lum(o)*1.5),.8),t*.75); }
  else if(a>.45){ c=(doux(q,15.*U)+doux(q,7.*U))*.5; L=lum(c); P=mix(L,paliers(L,4.,.05),smoothstep(.12,.30,L)); o=vif(c*(P+.03)/max(L,.03),1.3)*mix(vec3(.78,.80,1.02),vec3(1.04,1.,.92),smoothstep(.35,.65,P)); vec2 k=floor(g/7.); vec2 m=(k+.2+.6*vec2(alea(k),alea(k+9.)))*7.; o*=1.-.30*step(length((g-m)*vec2(.6,1.)),.75)*step(.72,alea(k+31.)); }
  else if(a<.06){ c=doux(q,8.*U); L=lum(c); P=paliers(L,5.,.06); o=vif(c*(P+.05)/max(L,.05),1.25)*vec3(.80,1.02,.92); float ai=lum(S(p).rgb)-L; o*=1.+.55*smoothstep(.05,.09,ai)-.38*smoothstep(.04,.08,-ai); } // aiguilles gravées, claires et sombres
  else { c=doux(q,4.*U); L=lum(c); P=paliers(L,5.,.08); o=vif(c*(P+.03)/max(L,.04),1.3); }
  o*=.955+.07*bois; o=o*vec3(1.,.985,.94)+vec3(.022,.018,.010); o=mix(o,o*vec3(.22,.24,.34),bordCle(p,.8*U)*(a<.06?.45:.9));
  // marge de papier, filet et cachet rouge
  vec2 m2=min(p,uRes-p)/U; float m=min(m2.x,m2.y); vec3 pap=(vec3(.945,.91,.83)-(vn(g*.5)-.5)*.02)*clarte(); o=mix(pap,o,smoothstep(23.6,24.4,m)); o=mix(o,vec3(.13,.14,.20),(1.-smoothstep(.5,1.1,abs(m-24.)))*.85);
  vec2 s=(g-vec2(uRes.x/U-52.,58.)); float ca=max(abs(s.x),abs(s.y)*.72); if(ca<11.){ float mo=max(step(abs(abs(s.x)-4.),.9)*step(abs(s.y),9.),max(step(abs(s.y-5.),.9),step(abs(s.y+4.),.9))*step(abs(s.x),7.)); o=mix(vec3(.72,.16,.11)*clarte(),pap,mo*.9); }` + FIN],
  affiche: ['Affiche ancienne', DEB + `vec2 q=p+(N(p/U*.006).ba-.5)*6.*U; float a=id(q); vec3 c=doux(q,12.*U);
  float L=lum(c), n=a<.06?4.:a>.95?6.:a>.8?3.:a>.6?6.:4.; float P=clamp(paliers(L,n,.05),0.,1.); vec3 pal;
  if(a>.95) pal=vif(mix(c,vec3(.98,.90,.74),.30),1.35); else if(a>.8) pal=mix(vec3(.13,.24,.32),vec3(.80,.76,.60),P); else if(a>.6) pal=mix(vec3(.03,.16,.28),mix(vec3(.12,.50,.58),vec3(.97,.95,.86),smoothstep(.62,.95,P)),smoothstep(.10,.62,P));
  else if(a>.45) pal=mix(vec3(.24,.14,.17),vec3(.99,.82,.54),smoothstep(.10,.75,P)); else if(a<.06) pal=mix(vec3(.05,.13,.14),vec3(.55,.62,.22),smoothstep(.05,.5,P)); else pal=mix(vec3(.12,.09,.13),vec3(.80,.52,.34),smoothstep(.08,.65,P));
  vec3 teinte=c/max(L,.03); o=mix(vif(c*(P+.02)/max(L,.03),1.3),pal,.68)*mix(vec3(1.),clamp(teinte,.6,1.5),.25); o*=mix(.35,1.,smoothstep(.0,.35,lum(A(vec2(.12,.75)*uRes).rgb))); o*=.965+.07*alea(floor(p));
  vec2 m=min(p,uRes-p)/U; o=mix(vec3(.965,.93,.845)*clarte(),o,smoothstep(23.,24.,min(m.x,m.y)));` + FIN],
  gravure: ['Gravure à l’encre', `float encre(float x,float n){ return 1.-smoothstep(n-.13/U,n+.13/U,abs(fract(x)-.5)*2.); }\n` + DEB + `float a=id(p); vec2 g=p/U; float L=lum(a<.16?mix(A(p).rgb,doux(p,6.*U),.5):doux(p,7.*U)); float s=1.-pow(clamp(L*1.08,0.,1.),.8); // part d'ombre
  vec2 w=g+(vec2(vn(g*.007),vn(g*.007+50.))-.5)*34.+(vec2(vn(g*.03),vn(g*.03+20.))-.5)*4.; float P=6.4, an=a>.95?.0:a>.8?.75:a>.6?.03:a>.45?-.06:a>.15?1.0:1.35; float x=dot(w,vec2(-sin(an),cos(an)))/P, le=dot(w,vec2(cos(an),sin(an)));
  float force=s*1.12-.06+(vn(vec2(le*.035,floor(x)*3.7))-.5)*.16; float enc=encre(x,clamp(force,0.,.93))*step(.05,force);
  float f2=(s-.50)*1.7; enc=max(enc,encre(dot(w,vec2(-sin(an+.95),cos(an+.95)))/P,clamp(f2,0.,.85))*step(.04,f2)*step(a,.98)); enc=max(enc,smoothstep(.15,.06,L));
  enc=max(enc,contour(p,1.*U)*.95); o=mix(vec3(.955,.93,.865),vec3(.09,.105,.16),clamp(enc,0.,1.)); o-=(vn(g*.35)-.5)*.02;` + FIN],
  points: ['Impressionniste, à la Monet', `// petites touches en virgule, tons purs posés côte à côte ; les ombres vont vers le violet, jamais vers le noir
void virgule(inout vec3 o,vec2 p,float L,float g,float vide){ vec2 k=floor(p/L); float top=-1.; vec3 r=o; float ip=id(p);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 c=k+vec2(x,y); float h2=alea(c+g+31.); if(h2<top||h2<vide) continue; float h=alea(c+g), h3=alea(c+g+77.); vec2 m=(c+.5+(vec2(h,h3)-.5)*.75)*L, d=(p-m)/L; if(dot(d,d)>1.6) continue;
    float i=id(m); if(abs(i-ip)>.04&&(h3<.80||min(i,ip)<.4||max(i,ip)>.75)) continue; float mer=step(.6,i)*step(i,.75), an=mer>.5?(h-.5)*.25:i>.95?.45+(h-.5)*1.1:i>.8?-.6+(h-.5)*.9:i>.45?.10+(h-.5)*.5:i<.06?h*6.28:1.35+(h-.5)*.5;
    float ca=cos(an), sa=sin(an); d=vec2(d.x*ca+d.y*sa,d.y*ca-d.x*sa); d.y+=(h3-.5)*.45*d.x*d.x; float ep=mer>.5?.17:.25, poil=vn(vec2(d.x*2.5,d.y*17.)+h*90.); if(length(vec2(d.x/1.08,d.y/ep))+(poil-.5)*.5>1.) continue; top=h2;
    vec3 col=vif(A(m).rgb,1.45); float l=lum(col); col+=vec3(.065,.035,.15)*(1.-smoothstep(.05,.48,l))*smoothstep(.0,.10,l); float t=.35+.65*l;
    if(h<.20) col+=vec3(.12,.045,-.09)*t; else if(h>.78) col+=vec3(-.09,.0,.12)*t; else if(h>.50&&h<.60) col+=vec3(.09,-.035,.07)*t; else if(h>.60&&h<.66) col+=vec3(-.04,.07,-.01)*t;
    r=col*(1.+(h3-.5)*.16)+(poil-.5)*.15*t+d.y*.05*t; } o=r; }\n` + DEB + `o=vif(doux(p,12.*U),1.3); o=mix(o,vec3(.80,.72,.62)*lum(o)*1.3,.25); virgule(o,p,24.*U,5.,0.); virgule(o,p,15.*U,61.,.10); virgule(o,p,10.*U,17.,.22); float ip=id(p); if(ip<.4||ip>.8&&ip<.9) virgule(o,p,6.5*U,43.,.25); o+=(vn(p/U*vec2(.5,.45))-.5)*.02;` + FIN],
  pixel: ['Pixel art', `float b2(vec2 a){ a=floor(a); return fract(a.x*.5+a.y*a.y*.75); } float b4(vec2 a){ return b2(a*.5)*.25+b2(a); }\n` + DEB + `float T=max(3.,floor(4.6*U+.5)); vec2 k=floor(p/T), m=(k+.5)*T; vec4 s=A(m); float a=id(m); vec3 c=vif(mix(s.rgb,S(m).rgb,a<.16?.55:.25),1.3); float t=b4(k)+.03-.5; float L=lum(c), L2=floor(L*12.+.5+t*.8)/12.; c*=(L2+.004)/max(L,.02); o=floor(c*20.+.5)/20.; o=mix(o,o*vec3(.90,.94,1.10),1.-lum(o));` + FIN],
};
export default function (gl, VERT, unite) {
  let fb = [], w = 0, h = 0; const progs = {};
  const prog = (src) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, TETE + src]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); gl.useProgram(p);
    for (const [n, k] of [['uImg', 7], ['uA', 8], ['uNoise', unite]]) gl.uniform1i(gl.getUniformLocation(p, n), k); return { p, res: gl.getUniformLocation(p, 'uRes'), t: gl.getUniformLocation(p, 'uTime'), h: gl.getUniformLocation(p, 'uH') }; };
  const surface = (k, W, H) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
  // dessine la scène (programme P) dans le style voulu, puis rend la main à P
  return (P, style, W, H, tps, hor) => {
    if (!STYLES[style]) { gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    try { progs.simple ??= prog(SIMPLE); progs[style] ??= prog(STYLES[style][1]); } catch (e) { console.error(style, e.message); STYLES[style] = null; delete STYLES[style]; gl.useProgram(P); gl.drawArrays(gl.TRIANGLES, 0, 3); return; }
    const W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2);
    if (w !== W || h !== H) { for (const { t, f } of fb) { gl.deleteTexture(t); gl.deleteFramebuffer(f); } fb = [surface(7, W, H), surface(8, W2, H2)]; w = W; h = H; }
    const passe = (q, f, x, y) => { gl.useProgram(q.p); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, x, y); gl.uniform2f(q.res, W, H); gl.uniform1f(q.t, tps); gl.uniform1f(q.h, hor); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // une texture ne peut être lue pendant qu'on la peint
    const lie = (k, t) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); };
    lie(7, null); lie(8, null); gl.useProgram(P); gl.bindFramebuffer(gl.FRAMEBUFFER, fb[0].f); gl.viewport(0, 0, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3);
    lie(7, fb[0].t); passe(progs.simple, fb[1].f, W2, H2); lie(8, fb[1].t); passe(progs[style], null, W, H); gl.useProgram(P);
  };
}
