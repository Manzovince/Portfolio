// Deck actif. Les modules importent d'ici : les liaisons `export let` suivent le deck choisi.
import * as donjon from './data.js';
import * as foret from './foret.js';
import { scene as sceneDonjon } from './scene.js';
import { sceneForet } from './scene-foret.js';

export const DECKS = { donjon: { ...donjon, scene: sceneDonjon }, foret: { ...foret, scene: sceneForet } };
export let NOM, FACES, CARTES, BOSS, DECK, REGLES, OBJETS, FORMES, SAC, CHEMINS, CONTENUS, scene, deckActif;
export function utiliserDeck(k) {
  const d = DECKS[k] || DECKS.donjon;
  deckActif = DECKS[k] ? k : 'donjon';
  ({ NOM, FACES, CARTES, BOSS, DECK, REGLES, OBJETS, FORMES, SAC, CHEMINS, CONTENUS, scene } = d);
}
utiliserDeck('donjon');
