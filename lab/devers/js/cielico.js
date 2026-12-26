// icônes du ciel, les mêmes dans les cinq jeux : trait clair, astre jaune, eau bleue
const NUAGE = y => `<path transform="translate(0 ${y})" d="M7 18h10a3.700 3.700 0 0 0 .5-7.350A5.500 5.500 0 0 0 7 10.200 3.900 3.900 0 0 0 7 18z"/>`, JN = 'stroke="#f2b632"', EAU = 'stroke="#a9d8ee"';
const SOLEIL = `<g ${JN}><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/></g>`, LUNE = '<path d="M19.500 14.500A8 8 0 1 1 9.500 4.500a6.300 6.300 0 0 0 10 10z"/>';
const CIEL = {
  clair: n => n ? LUNE : SOLEIL,
  voile: n => (n ? '<path d="M12.500 7.500A4.300 4.300 0 0 1 8 2.500a4.600 4.600 0 0 0-3.500 6"/>' : `<path ${JN} d="M8 2.500V4M2.500 8H4M4.100 4.100l1.100 1.100M11.900 4.100l-1.100 1.100M4.800 9.500A3.400 3.400 0 0 1 11 6.600"/>`) + NUAGE(2.5),
  nuages: () => NUAGE(0),
  pluie: () => NUAGE(-3) + `<path ${EAU} d="m8.500 18-1 3M12.500 18l-1 3M16.500 18l-1 3"/>`,
  orage: () => NUAGE(-3) + `<path ${JN} d="M12.800 14.500 10 18.500h3.600L11.500 22"/>`,
  neige: () => NUAGE(-3) + '<path stroke-width="2.600" d="M8 18.500v.01M12 21v.01M16 18.500v.01"/>',
  tempete: () => NUAGE(-3) + '<path d="M4 18.500h9M9 21.500h9"/>',
  brume: () => '<path d="M4 7h13M7 11h13M4 15h12M8 19h11"/>',
  nappe: n => (n ? '<path d="M15.500 8.500A4.300 4.300 0 0 1 11 3.500a4.600 4.600 0 1 0 4.500 5z"/>' : `<g ${JN}><circle cx="12" cy="8.500" r="3"/><path d="M12 2v1.300M5.500 8.500h1.300M17.200 8.500h1.300M7.400 3.900l.9.900M16.600 3.900l-.9.900"/></g>`) + '<path d="M3 16.500q3-2.600 6 0t6 0 6 0M3 20.500q3-2.600 6 0t6 0 6 0"/>',
  vent: () => '<path d="M3 9h10.500a2.700 2.700 0 1 0-2.700-2.700M3 13h15a2.700 2.700 0 1 1-2.700 2.700M3 17h6.500a2.200 2.200 0 1 1-2.200 2.200"/>',
};
export const icoCiel = (k, nuit) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round">${(CIEL[k] || CIEL.nuages)(nuit)}</svg>`;
export const heureHud = h => { const m = (h % 1) * 60 | 0; return `${h | 0}:${String(m - m % 10).padStart(2, '0')}`; };   // par dizaines de minutes : le temps du jeu file
