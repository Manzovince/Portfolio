// Les huit styles. Chacun est un bout de shader qui redessine la scène à partir des couleurs, formes, ombres et contours.
// pal : couleurs par lumière [jour, couchant, nuit]. touches : réglages des coups de pinceau (styles peints).
export const STYLES = [
{ id: 'aquarelle', nom: 'Aquarelle', sous: 'encre et lavis', fidele: 1, diffuse: 1,
  pal: [['#fbf7ec', '#4a3a33'], ['#fcf3e4', '#4d3432'], ['#f4f0e6', '#1a2036']],
  // 1. les lavis posés, un par objet ; o.a = papier laissé blanc
  pre: `
  vec2 s = sheet(vUv), uf = warp(warp(vUv, 8., .5, 1.), 2.6, 3., 4.); vec4 a = A(uf), b = B(uf), c = C(uf); float mt = c.b, ob = fract(a.a * .618), blanc = 0.;
  float n = N(s * .45 + ob * 300.).r, n2 = N(s * 1.6).g, gr = paper(s);
  float tone = 0.; for (int i = 0; i < 6; i++) { float k = float(i) * 1.047; vec2 v = uf + vec2(cos(k), sin(k)) * 3. * uPx * PX; vec4 q = C(v); tone += (q.b > 19. || abs(A(v).a - a.a) > .6) ? c.r : q.r; } tone /= 6.; if (mt == 7.) tone = max(tone, .7);
  vec3 col = shadeT(a, b, c, mt < 19. ? 1. : c.r, uf); float L = lum(col); col = mix(vec3(L), col, 1.3);
  if (mt < 19.) {
    float hv = n - .5; col += vec3(.20, .02, -.18) * hv * (mt == 13. ? .3 : 1.);                    // le pigment vire chaud ou froid dans un même lavis
    float leger = smoothstep(.35, .75, n) * .30 + (mt == 2. || mt == 7. ? .12 : 0.); col = mix(vec3(1), col, uNight > .5 ? .97 : .90 - leger);
    float f2 = smoothstep(.40, .46, .78 - tone * .78 + (n2 - .5) * .16);                            // seconde couche : l'ombre, froide en haut, chaude près du sol
    vec3 om = mix(vec3(.52, .58, .84), vec3(.74, .60, .72), N(s * .3 + 40.).g); if (uNight > .5) om = vec3(.62, .66, .84); col *= mix(vec3(1), om, f2 * .88);
    if (mt == 5.) col = mix(col, vec3(1), .16 * (1. - uNight)); if (mt == 5.) col *= mix(1., .74, smoothstep(.55, .62, N(s * vec2(1.6, 2.4) + ob * 90.).g));     // taches de feuillage, humide sur sec
    if (mt == 1. && a.a > 4.5 && !UNDER) col *= mix(1., .82, smoothstep(.56, .62, N(s * vec2(.7, 1.5) + 7.).g));
    float sel = step(.62, tone) * smoothstep(.46, .56, N(s * .9 + 130.).r); if (sel > .01 && uNight < .5) blanc = edges(uf, 2.6).x * sel * .9;   // liseré sec entre deux lavis
  } else if (mt < 20.5) {
    vec3 p = uCam + ray(uf) * b.w; float dep = texture(tMap, p.xz / 400. + .5).r; col = mix(vec3(1), col, uNight > .5 ? .98 : .86 - .18 * n);
    float r1 = ripples(p, b.w, 46., .40), r2 = ripples(p + 40., b.w, 25., .22), r3 = ripples(p + 93., b.w, 34., .13); vec3 fonce = col * mix(uDeep, vec3(.66, .78, .88), .62); col = mix(col, vec3(1), smoothstep(.45, .7, N(s * vec2(.22, .8) + 60.).g) * .28 * (1. - uNight)); col = mix(col, fonce, r1 * .5); col = mix(col, fonce, r2 * .42);
    blanc = max(r3 * (1. - r1) * .9, max(smoothstep(.3, .6, c.a) * (.72 + .28 * smoothstep(.35, .5, N(s * vec2(.6, 2.)).g)), smoothstep(.2, .5, c.g))); float sec = smoothstep(.68, .82, N(s * vec2(.22, 1.7) + 20.).r); blanc = max(blanc, sec * smoothstep(.02, .10, gr) * .85); blanc *= 1. - .45 * uNight; if (uNight > .5) blanc *= .8;
  } else if (mt < 21.5) { col = mix(col, vec3(1), .25 * c.r); }
  else if (mt < 30.5) { float h = ray(vUv).y, k = smoothstep(.02, .34, h + (N(s * .3).g - .5) * .26), eau = smoothstep(.36, .62, n); vec3 bas = mix(vec3(1), uSkyH, uDusk > .5 ? .85 : .5); if (uNight > .5) bas = uSkyH; col = mix(bas, col, k); col = mix(col, vec3(1), eau * (uNight > .5 ? .06 : uDusk > .5 ? .18 : .32)); }
  else if (mt < 31.5) { vec3 om = uNight > .5 ? uSkyH * 1.15 : uDusk > .5 ? vec3(.86, .66, .70) : vec3(.72, .77, .86); vec3 cl = uNight > .5 ? uSkyH * 1.5 : uPal[0]; col = mix(om, cl, smoothstep(.12, .62, c.r + (n2 - .5) * .4)); }
  if (UNDER) { col = mix(col, mix(vec3(1), uShal * 1.15, .35), shafts(vUv) * .55); if (mt > 30.) col = mix(col, vec3(1), .10 + .2 * smoothstep(.4, .7, n)); }
  o = vec4(clamp(col, 0., 1.), clamp(blanc, 0., 1.));`,
  // 2. diffusion (tS = lavis flou), pigment, papier, encre
  code: `
  vec2 s = sheet(vUv), ul = warp(vUv, 5., .4, 2.); vec4 F = texture(tF, vUv); vec4 D = texture(tS, vUv); float mt = C(vUv).b, dist = B(vUv).w; vec3 col = F.rgb, pap = uPal[0] + paper(s) * .045; float blanc = F.a;
  // mouillé sur mouillé : le ciel, les nuages et les lointains fondent par endroits
  float fond = mt > 29. ? .92 * smoothstep(.36, .56, N(s * .4 + 210.).g) : mt < 19. ? smoothstep(90., 700., dist) * .8 : 0.; if (UNDER) fond = max(fond, haze(dist) * .75); col = mix(col, D.rgb, fond);
  float gr = paper(s), lu = lum(col), dens = 1.;
  // le pigment s'accumule au bord de chaque lavis, et dans les creux du papier (surtout les bleus et les ombres)
  float rim = lum(D.rgb) - lu; dens += clamp(rim * 5., -.12, .75) * (mt > 29. ? .45 : 1.);
  dens += -gr * (1.1 + .5 * smoothstep(.75, .5, lu) - .75 * smoothstep(.5, .25, lu)) * (mt == 3. ? .7 : 1.);
  dens += (N(s * .7 + 15.).g - .5) * .55;
  // auréoles : l'eau repousse le pigment, bord net d'un côté, fondu de l'autre
  float q = N(s * .42 + 70.).r + (N(s * 2.6).g - .5) * .07 - .64; float au = step(0., q); if (mt > 19.) dens += au * exp(-q * 70.) * .55 - au * (1. - exp(-q * 40.)) * .28; else dens += au * exp(-q * 60.) * .22;
  dens = clamp(dens, .25, 2.6); col = clamp(col - (col - col * col) * (dens - 1.), 0., 1.); col = mix(col, pap, blanc); col *= uPal[0] * .06 + .95;
  // crayon : quelques traits de construction qui dépassent
  vec2 uc = warp(vUv, 13., .22, 7.) + vec2(1.6, -1.1) * uPx * PX; float cr = smoothstep(.48, .62, N(s * .35 + 44.).g); if (cr > .01 && mt < 30.) cr *= edges(uc, .55).x; else cr = 0.; cr *= (mt < 19. ? .32 : .2) * smoothstep(-.12, .1, gr + .04) * (1. - uNight * .7); col = mix(col, vec3(.42, .40, .40), cr);
  // plume : pleins et déliés, plus appuyée à l'ombre, levée en pleine lumière
  float pr = N(s * .75 + 200.).r, t = C(ul).r; vec3 E = edges(ul, .45 + 1.25 * pr * (1.25 - .5 * t)); float far = smoothstep(30., 220., E.z), eg = C(ul).g; float ml = C(ul).b;
  float l = max(E.x * mix(1., .38, far), max(E.y * .5, eg * (ml == 2. || ml == 1. ? .28 : .5) * smoothstep(.45, .6, N(s * .5 + 160.).r + .12)) * (1. - far)); l *= smoothstep(.26, .46, pr + (1. - t) * .28 + .05); if (ml > 29.) l *= ml < 31.5 ? .16 : .4; if (UNDER) l *= 1. - haze(E.z) * .8;
  col = mix(col, uPal[1], clamp(l, 0., 1.) * .86);
  // éclaboussures
  vec2 g = floor(s / 58.), fr = fract(s / 58.); vec3 r = vec3(h1(vec3(g, 1.)), h1(vec3(g, 2.)), h1(vec3(g, 3.))); float rad = .012 + .05 * r.z * r.z, dd = length(fr - .15 - .7 * r.xy) + (N(s * 3.).r - .5) * .02, go = step(.86, h1(vec3(g, 4.))) * (1. - smoothstep(rad, rad + .012, dd)); vec3 gc = mix(D.rgb, uDeep, .45);
  col = mix(col, col * gc, go * (.4 + .4 * smoothstep(rad * .5, rad, dd)));
  // bord de la peinture : fin de coup de pinceau, sèche sur les côtés
  vec2 z = uRes / uPx; float ex = min(s.x, z.x - s.x) - 20. - (N(vec2(s.x * .05 + (s.x > z.x * .5 ? 90. : 0.), s.y * 1.9)).r - .5) * 32., ey = min(s.y, z.y - s.y) - 18. - (N(vec2(s.x * .55, s.y * .1 + (s.y > z.y * .5 ? 90. : 0.))).g - .5) * 22.; float e = min(ex, ey);
  float m = smoothstep(-.6, 1.2, e), sec = 1. - smoothstep(4., 30., ex); m *= 1. - sec * smoothstep(-.02, .05, gr + (N(vec2(s.x * .08, s.y * 3.)).g - .55) * .3) * .95; col = clamp(col - (col - col * col) * exp(-max(e, 0.) * .3) * .7, 0., 1.);
  col = mix(pap, col, m); col = mix(col, col * gc, go * (1. - m) * .8);
  o = vec4(col, 1.);` },

{ id: 'plume', nom: 'Plume', sous: 'hachures, deux lavis', fidele: 0,
  pal: [['#f6eedd', '#1d2430', '#a9c3cd', '#df8a63'], ['#f7e8d2', '#2b2028', '#c8b4b8', '#e2774c'], ['#e6e2d6', '#121a2c', '#6f86a6', '#e2a64c']],
  code: `
  vec2 s = sheet(vUv), ul = warp(vUv, 6., .5, 2.), uf = warp(vUv, 14., .5, 5.) + vec2(3., -2.) * uPx * PX; vec4 a = A(ul), b = B(ul), c = C(ul), cf = C(uf); vec3 p = uCam + ray(ul) * b.w, col = uPal[0] + paper(s) * .04;
  float mt = c.b, hz = haze(b.w), v = mix(lum(a.rgb), 1., .35) * (.2 + .8 * c.r); if (mt == 3.) v *= .85; v = mix(v, UNDER ? .5 : 1., hz * .85); v -= uNight * .12; if (mt < 19.) v += c.a * .75;
  // lavis posés à part, un peu décalés du trait
  float mf = cf.b, wash = mf > 19. && mf < 22. ? .85 - cf.a * .8 : mf > 32.5 ? .85 : mf < 19. ? (1. - smoothstep(.3, .45, cf.r)) * .55 : mf < 30.5 ? uNight * .95 + uDusk * .25 : uNight * .3; if (UNDER) wash = max(wash, .25 + .6 * haze(B(uf).w)) - shafts(vUv) * .5;
  wash *= .8 + .5 * (N(s * .5).r - .3); col = mix(col, col * uPal[2], clamp(wash, 0., 1.)); if (mf == 3. || mf == 12. || A(uf).a > 1909. && A(uf).a < 1912.) col = mix(col, uPal[3], .82 * (.75 + .5 * N(s * .7).g)); if (cf.a > .85 && mf < 19.) col = uPal[3] * 1.15;
  float k = 0.;
  if (mt < 19.) { k = hatch(ul, p, b.xyz, b.w, .75, 5.6, smoothstep(.72, .22, v) * .42); k = max(k, hatch(ul, p, b.xyz, b.w, -.7, 6.4, smoothstep(.46, .1, v) * .4)); k = max(k, hatch(ul, p, b.xyz, b.w, .05, 5., smoothstep(.22, .0, v) * .5)); }
  else if (mt < 20.5) { vec2 mp = texture(tMap, p.xz / 400. + .5).rg; k = ripples(p, b.w, 13., .2); k = max(k, ripples(p + 77., b.w, 7., .16) * (1. - smoothstep(.3, .7, c.r))); float g = mp.y / (1.1 + mp.y * .12); k = max(k, (1. - smoothstep(.05, .05 + uK * b.w * 1.6, abs(fract(g) - .5) - .0)) * smoothstep(7., 3., g) * step(.42, N(p.xz * 22.).r)); k *= 1. - c.a; k = max(k, uNight * hatchW(s / 6., 1., .3, 1.) * (1. - c.g)); }
  else if (mt < 30.5) { float h = ray(vUv).y; k = UNDER ? 0. : hatch(vUv, p, b.xyz, b.w, .03, 7., smoothstep(.12, .6, h) * .3 + uNight * .3); if (uNight > .5) k = max(k, hatch(vUv, p, b.xyz, b.w, .8, 6., .3)); }
  else if (mt < 31.5) k = hatch(vUv, p, b.xyz, b.w, .6, 6., (1. - smoothstep(.1, .5, c.r)) * .28 + uNight * .15);
  else if (mt > 32.5) k = hatch(vUv, p, b.xyz, 1000., .04, 7., .22 + .25 * smoothstep(.2, -.6, ray(vUv).y));
  if (UNDER) k *= 1. - shafts(vUv) * .9;
  float pr = N(s * .7 + 90.).r; vec3 E = edges(ul, .7 + 1.2 * pr + .5 * step(c.r, .4)); float far = smoothstep(50., 400., E.z), l = max(E.x * mix(1., .75, far), max(E.y * .7, c.g * .85) * (1. - far)); l *= smoothstep(.12, .3, pr + (1. - v) * .2);
  col = mix(col, uPal[1], clamp(max(l, k * .92), 0., 1.)); o = vec4(mix(uPal[0] + paper(s) * .04, col, vign(vUv, 24., 5.)), 1.);` },

{ id: 'gouache', nom: 'Gouache', sous: 'aplats mats, touches claires', fidele: 1, touches: { L: 34, W: .40, jit: .045, wild: .55 },
  pal: [['#e9cfa6', '#33435c'], ['#e8b48c', '#4a2f4c'], ['#5a5f86', '#0f1833']],
  // couleurs mélangées sur la palette : peu de valeurs, ombres colorées, un peu de blanc partout
  pre: `
  vec2 s = sheet(vUv), uf = warp(vUv, 5., .7, 6.); vec4 a = A(uf), b = B(uf), c = C(uf); float m = c.b, t = c.r, n = N(s * .8).r; vec3 col;
  if (m < 19.) {
    t += (N(s * 1.4 + 60.).g - .5) * .14; float k = t < .26 ? 0. : t < .60 ? .5 : 1.; if (m == 13.) k = .7; if (m == 7.) k = 1.; if (m == 5.) k = min(k, .5 + .5 * step(.48, n)); col = shadeT(a, b, c, k * .95, uf);
    float omb = 1. - k; col = mix(col, col * mix(vec3(1), vec3(.90, .90, 1.10), omb), 1. - uNight * .6); col += (k > .9 ? vec3(.045, .025, -.02) : vec3(0)) * (1. - uNight);
    if (m == 13.) col = mix(col, uFog, .25);
  } else if (m < 20.5) {
    vec3 p = uCam + ray(uf) * b.w; col = a.rgb; float l = lum(col), q = (floor(l * 7. + n * .7) + .5) / 7.; col *= mix(1., q / max(l, .05), .55);
    float r1 = ripples(p, b.w, 34., .40), r2 = ripples(p + 40., b.w, 24., .30); col = mix(col, col * vec3(.74, .84, .92), r1 * .8); col = mix(col, mix(uSkyH, uShal, .45), r2 * (.42 - .15 * uNight)); col = mix(col, mix(uSkyH, vec3(1), .6 * (1. - uNight)), max(step(.38, c.a) * .92, step(.35, c.g) * .8));
  } else if (m < 21.5) col = a.rgb;
  else if (m < 30.5) { float h = ray(vUv).y + (N(s * vec2(.35, .7)).g - .5) * .16; h = (floor(h * 11.) + smoothstep(.35, .65, fract(h * 11.))) / 11.; col = mix(uSkyH, uSkyT, pow(smoothstep(-.02, .6, h), uDusk > .5 ? 1.5 : .75)); }
  else if (m < 31.5) { float k = c.r + (n - .5) * .3; vec3 cl = mix(vec3(1., .985, .95), uSunC / max(uSunC.r, .01), .18 + .35 * uDusk); vec3 om = mix(uSkyT, uSkyH, .72) * .96; if (uNight > .5) { cl = uSkyH * 1.55; om = uSkyH * 1.12; } col = k > .55 ? cl : k > .28 ? mix(om, cl, .5) : om; }
  else col = a.rgb;
  if (UNDER) { col = mix(col, mix(uShal, vec3(1), .35), step(.3, shafts(vUv)) * .16 + step(.6, shafts(vUv)) * .1); }
  float L = lum(col); col = mix(vec3(L), col, 1.16); col = mix(col, vec3(1., .97, .90), .055 * (1. - uNight)); o = vec4(clamp(col, 0., 1.), 1.);`,
  code: `
  vec2 s = sheet(vUv), d = uPx * PX; vec3 col = texture(tS, vUv).rgb; float h = texture(tH, vUv).r, gr = paper(s); col *= 1. + (h - texture(tH, vUv + vec2(-1., 1.) * d).r) * .16;
  // accents : bords repris au pinceau fin, dans une version sombre de la couleur voisine
  vec2 ul = warp(vUv, 5., .7, 6.); float pr = N(s * .7 + 33.).g; vec3 E = edges(ul, .5 + 1.1 * pr); vec4 c = C(ul); float far = smoothstep(35., 260., E.z), l = E.x * smoothstep(.46, .58, pr) * (1. - .75 * far); if (c.b > 19.) l *= .25; l = max(l, c.g * (c.b == 5. || c.b == 1. ? .12 : .5) * (1. - smoothstep(15., 90., E.z))); if (UNDER) l *= 1. - haze(E.z);
  col = mix(col, col * mix(uPal[1], vec3(.6), .25), clamp(l, 0., 1.) * .72);
  // poudre mate, pinceau sec qui laisse voir le fond coloré
  float sec = smoothstep(.66, .84, N(s * vec2(.6, 1.1) + 140.).r) * smoothstep(.05, .13, gr); col = mix(col, uPal[0], sec * (uNight > .5 ? .25 : .38)); col += gr * .055;
  vec2 z = uRes / uPx; float e = min(min(s.x, z.x - s.x), min(s.y, z.y - s.y)), w = 17. + (N(s * .35).r - .5) * 7. + (N(s * 2.2).g - .5) * 2.5; vec3 pap = vec3(.955, .93, .875) + gr * .04; o = vec4(mix(pap, col, smoothstep(w - .8, w + .8, e)), 1.);` },

{ id: 'claire', nom: 'Ligne claire', sous: 'aplats et trait net', fidele: 1,
  pal: [['#ffffff', '#1b1a1d'], ['#ffffff', '#241a20'], ['#ffffff', '#0a0e1a']],
  code: `
  vec2 ul = warp(vUv, 1.6, .5, 2.); vec4 a = A(ul), b = B(ul), c = C(ul); float m = c.b; vec3 col, p = uCam + ray(ul) * b.w;
  if (m < 19.) { float t = c.r > (m == 1. || m == 6. ? .26 : .42) ? 1. : .45; vec3 k = a.rgb; k = mix(vec3(lum(k)), k, 1.25); a.rgb = k; col = shadeT(a, b, c, t, ul); col = mix(col, col * 1.06, .5); }
  else if (m < 20.5) { float dep = texture(tMap, p.xz / 400. + .5).r; float q = dep > -1.2 ? 0. : dep > -4.5 ? 1. : 2.; col = mix(uShal * 1.04 + .05, uDeep * 1.15, q * .5); vec3 r = a.rgb; if (abs(lum(r) - lum(col)) > .2 && dep < -1.) col = mix(col, r, .3); if (ripples(p, b.w, 17., .16) > .5) col = mix(col, vec3(1), .75 * (1. - .5 * uNight)); if (ripples(p + 55., b.w, 23., .14) > .5) col *= .84; if (c.a > .4) col = vec3(1) * mix(1., .7, uNight); }
  else if (m < 21.5) col = c.r > .5 ? mix(uShal, vec3(1), .6 - .3 * uNight) : uShal;
  else if (m < 30.5) col = mix(uSkyH, uSkyT, smoothstep(.0, .55, ray(vUv).y)) ;
  else if (m < 31.5) col = c.r > .4 ? mix(a.rgb, vec3(1), .5 * (1. - uNight)) : mix(uSkyH, uSkyT, .3) * (uNight > .5 ? 1.25 : 1.02);
  else col = m < 32.5 ? a.rgb : mix(uDeep, uShal, floor(clamp(ray(vUv).y + .5, 0., .99) * 5.) / 6.);
  if (UNDER && shafts(ul) > .45) col = mix(col, vec3(1), .13);
  vec3 E = edges(ul, mix(1.35, .75, smoothstep(25., 160., b.w))); float far = smoothstep(60., 500., E.z), l = max(E.x * mix(1., .55, far), max(E.y * .75, c.g * .7) * (1. - smoothstep(20., 90., E.z))); if (m > 30.5 && m < 31.5 || A(ul).a == 200.) l *= .55; if (UNDER) l *= 1. - haze(E.z) * .75; o = vec4(mix(col, uPal[1], clamp(l, 0., 1.)), 1.);` },

{ id: 'desert', nom: 'BD rêvée', sous: 'trait fin, couleurs irréelles', fidele: 0,
  pal: [['#ffd9b8', '#2a2350', '#58c7c0', '#f6a6a0', '#fff0c9', '#8e7cc3', '#2f8fa8', '#f27d72'], ['#ffc27a', '#3a1c4e', '#e8788a', '#ff9e6b', '#ffe3a0', '#8a4f9e', '#b84a86', '#f25f5c'], ['#6fd0c4', '#0d0f33', '#2b2d74', '#4f5bb0', '#a8e6d0', '#28245e', '#1f3f86', '#c86fb0']],
  code: `
  vec2 s = sheet(vUv), ul = warp(vUv, 3., .5, 2.); vec4 a = A(ul), b = B(ul), c = C(ul); float m = c.b, y = ray(vUv).y; vec3 p = uCam + ray(ul) * b.w, col; float hz = haze(b.w);
  if (m < 19.) { vec3 g = m == 1. ? (a.a == 4. ? mix(uPal[3], uPal[4], .55) : a.a == 2. ? uPal[4] : a.a == 5. ? mix(uPal[4], uPal[3], .6) : a.a == 3. ? uPal[2] : mix(uPal[2], uPal[4], .45)) : m == 2. ? mix(uPal[4], a.rgb, .35) : m == 3. ? uPal[7] : m == 5. ? mix(uPal[2], uPal[6], .35 + .4 * fract(a.a * .37)) : m == 6. || m == 11. ? mix(uPal[3], uPal[4], .7) : m == 13. ? uPal[5] : m == 9. ? mix(uPal[2], uPal[4], .3) : mix(a.rgb, uPal[4], .2);
    col = g; if (m < 13.) col = mix(col, uPal[3], smoothstep(2., 34., p.y) * .28); float sh = 1. - smoothstep(.4, .46, c.r); col = mix(col, mix(col * uPal[5] * 1.25, uPal[5], .35), sh * .62); if (uNight > .5) col = mix(col, vec3(1., .80, .50), c.a > .85 ? 1. : c.a * .55);
    col = mix(col, UNDER ? mix(uPal[6], uPal[2], smoothstep(-.3, .5, y)) : uPal[0], hz * .9); float w = sh * .3 * (1. - hz); float k = hatch(ul, p, b.xyz, b.w, .5, 4.6, w); if (c.r > .4 && c.r < .85) k = max(k, hatch(ul, p, b.xyz, b.w, .5, 4.6, .24) * step(.5, fract(dot(sproj(p, b.xyz, .5), vec2(1, 0)) / (exp2(floor(log2(max(b.w, .5) * uK * 9.)))))) * .8); col = mix(col, uPal[1], k * .62); }
  else if (m < 20.5) { vec2 mp = texture(tMap, p.xz / 400. + .5).rg; float f = exp(-b.w / 160.); col = mix(uPal[0], mix(uPal[6], uPal[2], smoothstep(-9., -1., mp.x)), clamp(f * 1.25, 0., 1.)); float lr = lum(a.rgb) - lum(mix(uDeep, uShal, exp(mp.x * .17))); col = mix(col, lr > 0. ? uPal[4] : uPal[5], smoothstep(.07, .16, abs(lr)) * .45);
    float g = pow(max(mp.y, 0.), .8) * 1.1 - uT * .12 + texture(tN, p.xz * .01).r * 2., fw = fwidth(g); float k = (1. - smoothstep(fw * .5, fw * 1.4, abs(fract(g) - .5))) * smoothstep(17., 4., mp.y) * (1. - smoothstep(.3, .6, fw)); k = max(k, ripples(p, b.w, 11., .13)); col = mix(col, uPal[1], k * .6); if (c.a > .45) col = uPal[4]; if (c.g > .4) col = uPal[4]; }
  else if (m < 21.5) col = c.r > .5 ? uPal[4] : mix(uPal[2], uPal[0], .35);
  else if (m < 30.5) { float h = pow(clamp(y / .62, 0., 1.), .75); col = mix(uPal[4], uPal[0], smoothstep(0., .3, h)); col = mix(col, uPal[3], smoothstep(.2, .55, h) * (1. - uNight * .5)); col = mix(col, uPal[2], smoothstep(.45, 1., h)); if (uNight > .5) { col = mix(uPal[3], uPal[1], smoothstep(.0, .7, h)); vec3 r = floor(ray(vUv) * 90.); if (h1(r) > .985) { float q = length(fract(ray(vUv) * 90.) - .5); col = mix(uPal[4], col, smoothstep(.1, .22, q)); } } }
  else if (m < 31.5) { col = c.r > .45 ? uPal[4] : mix(uPal[3], uPal[0], .4); if (uNight > .5) col = c.r > .5 ? uPal[3] * 1.2 : uPal[5]; col = mix(col, uPal[1], hatch(vUv, p, b.xyz, b.w, .5, 5., step(c.r, .3) * .2) * .4); }
  else col = m < 32.5 ? uPal[4] : mix(uPal[6], uPal[2], smoothstep(-.35, .5, y));
  if (UNDER) col = mix(col, uPal[4], smoothstep(.2, .6, shafts(vUv)) * .3);
  vec3 E = edges(ul, .8); float far = smoothstep(40., 500., E.z), l = max(E.x * mix(1., .6, far), max(E.y * .75, c.g * .75) * (1. - smoothstep(25., 120., E.z))); if (UNDER) l *= 1. - haze(E.z) * .8; col = mix(col, uPal[1], clamp(l, 0., 1.) * .92); o = vec4(col + paper(s) * .03, 1.);` },

{ id: 'estampe', nom: 'Estampe', sous: 'bois gravé, dégradés', fidele: 1,
  pal: [['#f1e6cc', '#1d3a5f', '#2f6a9a', '#eeb488', '#8fa06a', '#c4684a', '#e6cf9c', '#7fb0b8'], ['#f3dfbd', '#3a2a4c', '#5a4f86', '#ea7a4a', '#87855c', '#b8492f', '#e8b878', '#c08a90'], ['#c9d0c8', '#0d1c38', '#12294f', '#4a6a8a', '#3c5a5a', '#7a4a4a', '#8a94a0', '#2f5878']],
  code: `
  vec2 s = sheet(vUv), ul = warp(vUv, 4., .4, 2.), uf = ul + vec2(1.4, -1.) * uPx * PX; vec4 a = A(uf), b = B(uf), c = C(uf); float m = c.b, y = ray(vUv).y; vec3 p = uCam + ray(uf) * b.w, col, enc = uPal[1];
  float fil = N(vec2(s.x * .12, s.y * 2.2 + N(s * .2).r * 40.)).r, veine = (fil - .5) * .16;
  if (m < 19.) { col = m == 1. ? (a.a == 4. ? mix(uPal[6], uPal[0], .55) : a.a == 2. ? uPal[6] : a.a == 5. ? mix(uPal[4], uPal[6], .6) : a.a == 3. ? mix(uPal[4], uPal[7], .4) : uPal[4]) : m == 2. ? mix(uPal[0], a.rgb, .22) : m == 3. ? uPal[5] : m == 5. ? mix(uPal[4], uPal[1], .28 + .12 * step(.5, fract(a.a * .37))) : m == 6. || m == 11. ? mix(uPal[6], uPal[0], .4) : m == 13. ? mix(uPal[2], uPal[0], .45) : m == 9. ? mix(uPal[4], uPal[1], .12) : mix(a.rgb, uPal[6], .3); if (uNight > .5) col = mix(col, uPal[2], .35);
    if (m == 13.) col = mix(col, uPal[0], smoothstep(38., 4., p.y) * .8); if (m == 1. && a.a > 4.5) col = mix(col, uPal[0], smoothstep(9., 2., p.y) * .4); col *= mix(1., .74, 1. - smoothstep(.4, .44, c.r)); if (c.a > .85) col = vec3(1., .82, .42); else col = mix(col, col * vec3(1.7, 1.25, .8), c.a);
    if (UNDER) col = mix(col, mix(uPal[2], uPal[7], smoothstep(-.35, .45, y)), haze(b.w) * .92); else col = mix(col, uPal[0], haze(b.w) * .5); }
  else if (m < 20.5) { vec2 mp = texture(tMap, p.xz / 400. + .5).rg; float g = smoothstep(.62, .0, vUv.y); col = mix(uPal[7], uPal[2], g * .85); col = mix(col, uPal[0], smoothstep(5., 0., mp.y) * .55); float lr = lum(a.rgb) - lum(mix(uDeep, uShal, exp(mp.x * .17))); if (lr < -.12) col = mix(col, enc, .35); if (lr > .13) col = mix(col, uPal[0], .4);
    float k = max(ripples(p, b.w, 15., .2), ripples(p + 31., b.w, 10., .15)); col = mix(col, enc, k * .85); float w2 = ripples(p + vec3(3., 0., 1.6), b.w, 21., .26); col = mix(col, uPal[0], w2 * .8 * (1. - k)); float f = c.a; col = mix(col, enc, step(.12, f)); col = mix(col, mix(uPal[0], vec3(1), .5), step(.34, f)); }
  else if (m < 21.5) col = c.r > .5 ? uPal[0] : uPal[7];
  else if (m < 30.5) { float h = y / .5; col = mix(uPal[3], uPal[0], smoothstep(.02, .3, h + (N(s * vec2(.3, 1.)).r - .5) * .06)); col = mix(col, uPal[2], smoothstep(.62, .06, 1. - vUv.y + (N(s * vec2(.25, 1.)).g - .5) * .08) * smoothstep(.1, .3, h)); if (uNight > .5) col = mix(uPal[3], uPal[2], smoothstep(.0, .5, h)); veine *= 1.5; }
  else if (m < 31.5) { col = mix(uPal[0], vec3(1), .3); col = mix(col, uPal[7], (1. - smoothstep(.2, .55, c.r)) * .45); if (uNight > .5) col = mix(uPal[6], uPal[2], .4 * (1. - c.r)); }
  else col = m < 32.5 ? (uNight > .5 ? vec3(.96, .92, .78) : uDusk > .5 ? uPal[5] * 1.15 : uPal[0]) : mix(uPal[2], uPal[7], smoothstep(-.35, .45, y));
  if (UNDER) col = mix(col, uPal[0], smoothstep(.25, .5, shafts(vUv)) * .28);
  col *= 1. + veine; float pr = N(s * .6 + 90.).r; vec3 E = edges(ul, 1. + 1.1 * pr); float far = smoothstep(60., 600., E.z), l = max(E.x * mix(1., .5, far), max(E.y * .7, C(ul).g * .75) * (1. - smoothstep(30., 130., E.z))); if (m > 30.5 && m < 31.5) l *= .5; if (UNDER) l *= 1. - haze(E.z) * .7; col = mix(col, enc, clamp(l, 0., 1.) * (.86 + .3 * (fil - .5)));
  col += paper(s) * .07; vec2 z = uRes / uPx; float bd = min(min(s.x, z.x - s.x), min(s.y, z.y - s.y)); vec3 pp = uPal[0] + paper(s) * .06 + (uNight > .5 ? .1 : 0.); col = mix(enc, col, smoothstep(17., 18.4, bd)); col = mix(pp, col, smoothstep(14.6, 15.6, bd)); o = vec4(col, 1.);` },

{ id: 'lino', nom: 'Linogravure', sous: 'noir taillé, deux encres', fidele: 0,
  pal: [['#f3ead6', '#15181c', '#5fb0ad', '#e2673f'], ['#f6e3c4', '#1d1218', '#f0a04a', '#d8432f'], ['#e4e6dc', '#0b1020', '#3f6fa8', '#f0c04a']],
  code: `
  vec2 s = sheet(vUv), ul = warp(vUv, 5., .5, 2.), uf = ul + vec2(3.2, 2.4) * uPx * PX; vec4 a = A(ul), b = B(ul), c = C(ul), cf = C(uf), af = A(uf); float m = c.b, mf = cf.b, y = ray(vUv).y; vec3 p = uCam + ray(ul) * b.w, pap = uPal[0] + paper(s) * .05, col = pap;
  // planche de couleur, volontairement mal calée
  float c2 = 0., c3 = 0.; if (mf > 19. && mf < 20.5) c2 = 1. - step(.35, cf.a); else if (mf > 20.5 && mf < 21.5) c2 = 1. - step(.5, cf.r); else if (mf > 32.5) c2 = 1.; else if (mf == 30.) c2 = uNight > .5 ? 1. : smoothstep(.0, .1, y - .13 - uDusk * .1); if (mf == 5. || mf == 9.) c2 = uDusk > .5 ? 0. : step(.35, cf.r); if (UNDER && mf == 1.) c2 = step(.5, haze(B(uf).w) + .1 * N(s).r); if (mf == 3. || af.a > 1909. && af.a < 1912. || mf == 12. || (mf < .5 && af.r > af.b * 1.55)) c3 = 1.; if (mf == 32.) c3 = 1.; if (uNight > .5 && mf < 19. && cf.a > .85) c3 = 1.;
  float en = smoothstep(.16, .3, N(s * 2.6).b + .18 * N(s * .6).r); col = mix(col, uPal[2], c2 * en); col = mix(col, uPal[3], c3 * en);
  // planche noire : v = part d'encre
  float v, k = 0.; vec3 n = b.xyz; float hz = UNDER ? haze(b.w) : smoothstep(200., 700., b.w) * .6;
  if (m < 19.) { v = 1. - c.r * mix(.75, 1.05, lum(a.rgb)); if (m == 5.) v = max(v, .42); if (m == 3.) v = max(v * .9, .16); if (m == 13.) v = .55; v += uNight * .3; v *= 1. - hz * .8; v -= c.a * .7; if (c.a > .85) v = 0.; float an = m == 5. || m == 9. ? .9 : m == 2. ? .0 : .25; k = v < .1 ? 0. : hatch(ul, p, n, b.w, an, 9.5, smoothstep(.08, .88, v) * 1.02); if (v > .9) k = 1. - hatch(ul, p, n, b.w, an + .3, 13., .14); }
  else if (m < 20.5) { vec2 mp = texture(tMap, p.xz / 400. + .5).rg; float r1 = ripples(p, b.w, 15., .46), r2 = ripples(p + 21., b.w, 11., .34); k = max(r1, r2 * step(c.r, .62)); float lr = lum(a.rgb) - lum(mix(uDeep, uShal, exp(mp.x * .17))); if (lr < -.1) k = max(k, 1. - ripples(p + 9., b.w, 9., .4)); if (uNight > .5) k = 1. - max(r1, r2) * step(.25, c.r + c.g); float g = mp.y * .8 + texture(tN, p.xz * .03).r * 1.5, fw = fwidth(g); k = mix(k, 1. - smoothstep(.16, .16 + fw, abs(fract(g) - .5)), smoothstep(7., 5., mp.y) * (1. - smoothstep(.25, .5, fw))); if (c.g > .35 || c.a > .4) k = 0.; }
  else if (m < 21.5) k = 0.;
  else if (m < 30.5) { vec2 z = (uPV * vec4(uCam + (uDusk > .5 ? normalize(uSun * vec3(1, .55, 1)) : uSun) * 50., 1.)).xy; vec4 q = uPV * vec4(uCam + (uDusk > .5 ? normalize(uSun * vec3(1, .55, 1)) : uSun) * 50., 1.); vec2 sp = q.w > 0. ? q.xy / q.w * .5 + .5 : vec2(-.25, 1.5); vec2 d = (vUv - sp) * uRes / uPx; float ag = atan(d.y, d.x), R = length(d), nb = 150.; float g = ag / 6.2832 * nb + (N(d * .12).r - .5) * .5, wd = mix(.10, .34, smoothstep(80., 1100., R)) * (uNight > .5 ? 1.35 : uDusk > .5 ? .9 : .55); wd *= smoothstep(.25, .4, N(vec2(R * .22, floor(g) * 31.)).r + .12); k = 1. - smoothstep(wd, wd + 90. / max(R, 60.) * .12, abs(fract(g) - .5)); if (uNight > .5) k = max(k, step(.9, R / 1500.)); }
  else if (m < 31.5) k = c.r < .3 ? hatch(vUv, p, n, b.w, .15, 9., smoothstep(.45, .0, c.r) * .7) : 0.; else if (m < 32.5) k = 0.; else k = hatch(vUv, p, n, 1000., .06, 10., .3 + .5 * smoothstep(.25, -.5, y));
  if (UNDER) k *= 1. - step(.36, shafts(vUv)) * .9;
  float pr = N(s * .5 + 90.).r; vec3 E = edges(ul, 1.7 + 1.5 * pr); float far = smoothstep(40., 300., E.z), l = E.x * step(.35, E.x) * mix(1., .75, far); if (m > 30.5 && m < 31.5) l *= .9; l = max(l, c.g * .95 * (1. - smoothstep(20., 80., b.w))); if (UNDER) l *= step(haze(E.z), .8);
  k = v > .62 && m < 19. ? k * (1. - l) : max(k, l);
  // copeaux oubliés dans les blancs, encre qui manque dans les noirs
  float cop = step(.80, N(s * vec2(.5, 1.7) + 300.).r) * step(.62, N(s * vec2(3., .6)).b) * step(m, 31.5); k = max(k, cop * .9 * step(k, .1)); k *= smoothstep(.13, .24, N(s * 3.1 + 40.).b + .12 * N(s * .5 + 9.).g);
  col = mix(col, uPal[1], clamp(k, 0., 1.)); float vg = vign(vUv, 20., 2.5); o = vec4(mix(pap, col, vg), 1.);` },

{ id: 'riso', nom: 'Risographie', sous: 'trois encres tramées', fidele: 0,
  pal: [['#f5f0e2', '#2a3f9e', '#ff5a78', '#ffd02e'], ['#f7ecd8', '#5a2a86', '#ff5148', '#ffc21f'], ['#ece9e0', '#161f5c', '#2fa0a8', '#ffcf3a']],
  code: `
  vec2 s = sheet(vUv), pas = uPx * PX; vec3 pap = uPal[0] + paper(s) * .05, col = pap; float gr = N(s * 2.3).b, gn = N(s * .3).r;
  for (int i = 0; i < 3; i++) {
    vec2 dec = (i == 0 ? vec2(0) : i == 1 ? vec2(3.4, -1.6) : vec2(-2.4, 2.8)) * pas; float an = i == 0 ? .785 : i == 1 ? 1.309 : .1; float cs = cos(an), sn = sin(an); mat2 r = mat2(cs, sn, -sn, cs); float pq = max(5.2, 5. / uPx); vec2 q = r * s / pq, g = (floor(q) + .5) * pq; vec2 u = clamp((transpose(r) * g) * uPx / uRes + dec, 0., 1.);
    vec4 a = A(u), b = B(u), c = C(u); vec3 k = shadeT(a, b, c, c.r > .45 ? 1. : .12, u); if (UNDER) k += shafts(u) * .16; k = clamp(mix(vec3(lum(k)), k, 1.45), 0., 1.); k = pow(k, vec3(uNight > .5 ? .55 : UNDER ? .5 : .74));
    float v = i == 0 ? 1. - k.r : i == 1 ? (uNight > .5 ? smoothstep(.25, .8, k.g) * .8 : (1. - k.g) * smoothstep(-.14, .24, k.r - k.b)) : (uNight > .5 ? smoothstep(.12, .45, k.r - k.b) : (1. - k.b) * 1.05); if (i == 0 && UNDER) v = 1.12 - lum(k) * 1.2; else if (i == 0) v = mix(v, 1. - lum(k), .45); if (UNDER && i > 0) v *= smoothstep(-.06, .12, (i == 1 ? k.r : max(k.r, k.g)) - k.b); if (uNight > .5 && i == 0) v = 1.05 - lum(k) * 1.15; v = clamp(v * (i == 0 ? .95 : 1.08) - .05, 0., 1.);
    float d = length(fract(q) - .5), R = sqrt(v) * .72, dot_ = 1. - smoothstep(R - .10, R + .10, d); dot_ = v < .03 ? 0. : dot_; dot_ *= .82 + .25 * gn - step(gr, .22) * .5; col *= mix(vec3(1), uPal[i + 1], clamp(dot_, 0., 1.) * .94); }
  vec2 ul = warp(vUv, 3., .5, 2.); vec3 E = edges(ul, 1.25); vec4 c = C(ul); float l = max(E.x * (1. - .5 * smoothstep(80., 600., E.z)), max(E.y * .5, c.g * .6) * (1. - smoothstep(20., 90., E.z))); if (c.b > 30.5 && c.b < 31.5) l *= .4; if (UNDER) l *= 1. - haze(E.z) * .8; l *= .85 + .3 * gr; col = mix(col, uPal[1] * .8, clamp(l, 0., 1.) * .9); o = vec4(mix(pap, col, step(16., min(min(s.x, uRes.x / uPx - s.x), min(s.y, uRes.y / uPx - s.y)))), 1.);` },
];
