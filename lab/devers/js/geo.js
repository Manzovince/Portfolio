// Constructeurs de géométries (cartes de feuillage, sapins, rochers, animaux par sections) — repris et allégés de Lisière
export { aiguilles, sapin, feuilles, brins, PAL, feuillu, buisson, touffe, texFleur, texFougere, fougere, rocher, profil } from './nature.js?v=22';
export { rnd, graine, Rn, col, V, GB, teinte, fusion, facettes, boite, tube, toile, loft } from './formes.js?v=22';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp } from './util.js?v=22';


export { THREE, mergeGeometries, lerp };
