// Protocoles Bluetooth de l'AmiiboLink et de l'AmiLoop, et préparation des dumps NTAG215.
// Trames recoupées entre DanTheMan827/amiibolink-amiloop-webbluetooth (MIT), TagMo et osians/amiigo.
// Script classique (pas un module) pour que index.html s'ouvre aussi par double-clic.
(() => {
  const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
  const TX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
  const RX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
  const TAILLE = 540;
  const hex = (a, sep = '') => [...a].map(b => b.toString(16).padStart(2, '0')).join(sep);

  // 02 | longueur | commande + données | xor (longueur → données) | 03
  function trame(charge) {
    const t = Uint8Array.from([0x02, charge.length, ...charge, 0, 0x03]);
    t[t.length - 2] = t.subarray(1, t.length - 2).reduce((x, b) => x ^ b, 0);
    return t;
  }

  function tramesTag(tag) {
    if (tag.length !== TAILLE) throw new Error('Un tag fait 540 octets.');
    const out = [];
    for (let i = 0; i < TAILLE; i += 128) {
      const bloc = tag.subarray(i, i + 128);
      out.push(trame([0x87, bloc.length < 128 ? 1 : 0, out.length, ...bloc]));
    }
    return out;
  }

  // Mot de passe NTAG215 d'un amiibo, dérivé de son UID (les lecteurs ne peuvent pas le relire)
  const motDePasse = u => [0xaa ^ u[1] ^ u[3], 0x55 ^ u[2] ^ u[4], 0xaa ^ u[3] ^ u[5], 0x55 ^ u[4] ^ u[6]];

  // Vérifie un .bin et rend { tag, id, uid } prêt à envoyer. Lève une erreur lisible sinon.
  function lireDump(octets) {
    const n = octets.length;
    if (n < 520 || n > 600) throw new Error(`taille inattendue (${n} octets au lieu de 540)`);
    if (hex(octets.subarray(12, 16)) !== 'f110ffee' || octets[16] !== 0xa5)
      throw new Error('ce n’est pas un dump amiibo brut (fichier déchiffré ou autre format)');
    if ((0x88 ^ octets[0] ^ octets[1] ^ octets[2]) !== octets[3] ||
        (octets[4] ^ octets[5] ^ octets[6] ^ octets[7]) !== octets[8])
      throw new Error('numéro de série (UID) abîmé');
    if (octets[91] !== 0x02) throw new Error('identifiant amiibo invalide');
    const tag = new Uint8Array(TAILLE);
    // Verrous et configuration d'usine, pour les dumps coupés avant la fin
    tag.set([0x01, 0x00, 0x0f, 0xbd, 0x00, 0x00, 0x00, 0x04, 0x5f, 0x00, 0x00, 0x00], 520);
    tag.set(octets.subarray(0, n >= 532 ? 532 : 520));
    const uid = Uint8Array.from([...octets.subarray(0, 3), ...octets.subarray(4, 8)]);
    tag.set(motDePasse(uid), 532);
    tag.set([0x80, 0x80, 0, 0], 536);
    return { tag, id: hex(octets.subarray(84, 92)), uid: hex(uid) };
  }

  // ---------- AmiiboLink ----------
  // Commandes chiffrées : clé1 | clé2 | longueur chiffrée | longueur utile | AES-128-ECB. La clé finit par clé1 et clé2.
  // Les envois de tag partent en clair, mais les réponses reviennent chiffrées. Les premiers modèles (v1) ne chiffrent rien.
  const VIDE = new Uint8Array(16);
  const cleLink = (k1, k2) => crypto.subtle.importKey('raw', Uint8Array.from([0x4b, 0x47, 0x46, 0x5f, 0x41, 0x4d, 0x49, 0x4c, 0x07, 0xe7, 0x04, 0x06, 0x0a, 0x2a, k1, k2]), 'AES-CBC', false, ['encrypt', 'decrypt']);
  const cbc = async (cle, iv, o) => new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, cle, o));

  // Moins de 16 octets, donc un seul bloc : CBC avec un vecteur nul équivaut à ECB
  async function chiffrer(charge) {
    const corps = await cbc(await cleLink(0, 0), VIDE, Uint8Array.from(charge));
    return Uint8Array.from([0, 0, corps.length, charge.length, ...corps]);
  }
  const chiffree = o => o.length >= 4 && o[2] > 0 && o[2] % 16 === 0 && o[3] <= o[2];
  async function dechiffrer(o) {
    if (!chiffree(o) || o.length < 4 + o[2]) return o;
    const cle = await cleLink(o[0], o[1]), corps = o.slice(4, 4 + o[2]);
    // WebCrypto n'a pas ECB : on ajoute un bloc de bourrage valide, puis on défait le chaînage CBC
    const fin = await cbc(cle, corps.slice(-16), new Uint8Array(0));
    const clair = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: VIDE }, cle, Uint8Array.from([...corps, ...fin])));
    return clair.map((b, i) => (i < 16 ? b : b ^ corps[i - 16])).slice(0, o[3]);
  }

  // Étapes d'un envoi : [trame, accusé attendu]. 150 octets par paquet comme l'app officielle, sinon 20.
  function etapesLink(tag, taille = 150) {
    if (tag.length !== TAILLE) throw new Error('Un tag fait 540 octets.');
    const out = [[[0xa0, 0xb0], 'b0a0'], [[0xac, 0xac, 0, 4, 0, 0, 2, 0x1c], 'caca'], [[0xab, 0xab, 2, 0x1c], 'baba']];
    for (let i = 0, n = taille === 20 ? 1 : 0; i < TAILLE; i += taille, n++) {
      const bloc = tag.subarray(i, i + taille);
      out.push([[0xdd, 0xaa, 0, bloc.length, ...bloc, 0, n], 'aadd']);
    }
    return [...out, [[0xbc, 0xbc], 'cbcb'], [[0xcc, 0xdd], 'ddcc']].map(([o, ack]) => [Uint8Array.from(o), ack]);
  }

  // Modes communs aux deux appareils : 0 manuel, 1 séquentiel, 2 automatique
  const PILOTES = {
    AmiiboLink: {
      async identifier(a) {
        for (const v2 of [true, false]) {
          const r = await a.essayer(v2 ? await chiffrer([0xa2, 0xb2]) : Uint8Array.from([0xa2, 0xb2]));
          const o = r && await dechiffrer(r);
          if (!o || hex(o.slice(0, 2)) !== 'b2a2') continue;
          a.v2 = v2;
          return `Firmware ${new TextDecoder('latin1').decode(o.slice(3, 3 + o[2])).replace(/[^\x20-\x7e]/g, '')}`;
        }
      },
      async envoyer(a, tag, surProgres) {
        for (const taille of [150, 20]) {
          let net = true, passes = 0;
          const etapes = etapesLink(tag, taille);
          try {
            for (const [i, [t, ack]] of etapes.entries()) {
              const r = hex(await dechiffrer(await a.demander(t)));
              if (!r.startsWith(ack)) { net = false; console.warn('Réponse inattendue', r, 'au lieu de', ack); }
              if (t[0] === 0xdd) passes++;
              surProgres?.((i + 1) / etapes.length);
            }
            return net;
          } catch (e) {
            // Échec au tout premier paquet de données : la liaison n'accepte pas les grandes trames
            if (taille === 20 || passes || !a.lie || !e.etape?.startsWith('ddaa')) throw e;
          }
        }
      },
      async mode(a, m) {
        const o = [0xa1, 0xb1, [1, 2, 4][m]];
        const r = hex(await dechiffrer(await a.demander(a.v2 ? await chiffrer(o) : Uint8Array.from(o))));
        if (!/^(a1b1|b1a1)/.test(r)) throw new Error('L’appareil n’a pas confirmé le changement de mode.');
      },
      async vider(a) {
        const o = [0xa3, 0xb3], r = await a.tenter(a.v2 ? await chiffrer(o) : Uint8Array.from(o));
        return !!r && /^(a3b3|b3a3)/.test(hex(await dechiffrer(r)));
      },
    },
    AmiLoop: {
      async identifier(a) {
        const r = await a.essayer(trame([0x89]));
        return r && new TextDecoder('latin1').decode(r).match(/AmiLoop_FW_V[\w.\-]*/i)?.[0].replace(/^AmiLoop_FW_/i, 'Firmware ');
      },
      async envoyer(a, tag, surProgres) {
        const trames = tramesTag(tag);
        let net = true;
        for (const [i, t] of trames.entries()) {
          const r = await a.demander(t);
          if (hex(r) !== '0201000103') { net = false; console.warn('Réponse inattendue', hex(r, ' ')); }
          surProgres?.((i + 1) / trames.length);
        }
        return net;
      },
      mode: (a, m) => a.demander(trame([0x8a, m])),
      // Trame relevée telle quelle ; sa réponse n'est documentée nulle part, donc jamais tenue pour une confirmation
      async vider(a) { await a.tenter(Uint8Array.from([0x12, 0x0d, 0x00, 0x02, 0x01, 0x8f, 0x8e, 0x03])); return false; },
    },
  };

  class Emulateur {
    constructor(appareil, { delai = 6000, essai = 2500 } = {}) {
      Object.assign(this, { appareil, delai, essai, firmware: '', nom: '', lie: false, file: Promise.resolve(), attente: null, reste: null });
    }

    async connecter(surPerte) {
      this.surPerte = () => { this.lie = false; this.attente?.non(Object.assign(new Error('Connexion perdue.'), { silence: true })); surPerte?.(); };
      try {
        await this.ouvrir();
        this.appareil.addEventListener('gattserverdisconnected', this.surPerte);
        this.lie = true;
        this.rx.addEventListener('characteristicvaluechanged', e => { const v = e.target.value; this.recevoir(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice()); });
        await this.rx.startNotifications();
        // Le nom Bluetooth dit par quel langage commencer ; seule la réponse compte
        const ordre = /loop/i.test(this.appareil.name ?? '') ? ['AmiLoop', 'AmiiboLink'] : ['AmiiboLink', 'AmiLoop'];
        for (const nom of ordre) {
          const firmware = await PILOTES[nom].identifier(this);
          if (firmware) { Object.assign(this, { nom, firmware, pilote: PILOTES[nom] }); break; }
        }
        // On n'envoie jamais d'amiibo à un appareil qui ne s'est pas identifié
        if (!this.pilote) throw new Error('Cet appareil ne répond ni comme un AmiiboLink, ni comme un AmiLoop. Aucun amiibo n’a été envoyé.');
      } catch (e) { this.deconnecter(); throw e; }
      return this;
    }

    // Un appareil qui se réveille coupe souvent la première connexion
    async ouvrir() {
      for (let essai = 1; ; essai++) {
        try {
          const service = await (await this.appareil.gatt.connect()).getPrimaryService(SERVICE);
          this.tx = await service.getCharacteristic(TX);
          this.rx = await service.getCharacteristic(RX);
          return;
        } catch (e) {
          if (essai === 3) throw e;
          this.appareil.gatt.disconnect();
          await new Promise(ok => setTimeout(ok, 600));
        }
      }
    }

    // Une réponse chiffrée peut arriver en plusieurs morceaux
    recevoir(o) {
      if (this.reste) o = Uint8Array.from([...this.reste, ...o]);
      this.reste = null;
      if (this.link && chiffree(o) && o.length < 4 + o[2]) { this.reste = o; return; }
      this.attente?.oui(o);
    }

    deconnecter() {
      this.lie = false;
      this.appareil.removeEventListener('gattserverdisconnected', this.surPerte);
      this.attente?.non(new Error('Connexion fermée.'));
      this.appareil.gatt.disconnect();
    }

    // Une écriture à la fois, chacune attend sa réponse
    demander(octets, delai = this.delai) {
      const p = this.file.then(() => new Promise((ok, ko) => {
        const fin = f => v => { clearTimeout(minuteur); this.attente = null; f(v); };
        const minuteur = setTimeout(() => this.attente?.non(Object.assign(new Error('L’appareil ne répond pas.'), { silence: true })), delai);
        const non = fin(ko);
        this.reste = null; this.link = ![0x02, 0x12].includes(octets[0]);
        this.attente = { oui: fin(ok), non: e => { try { e.etape = hex(octets.slice(0, 2)); } catch {} non(e); } };
        this.tx.writeValueWithResponse(octets).catch(e => this.attente?.non(e));
      }));
      this.file = p.catch(() => {});
      return p;
    }

    // Rend la réponse, ou rien si l'appareil se tait ou refuse
    async essayer(octets) {
      try { return await this.demander(octets, this.essai); }
      catch (e) { if (!this.lie) throw e; }
    }

    // Commande partie mais restée sans réponse : ne rend rien. Commande non partie : erreur.
    async tenter(octets) {
      try { return await this.demander(octets, this.essai); }
      catch (e) { if (!e.silence) throw e; }
    }

    // Remise à zéro. Rend true si l'appareil l'a confirmée, false si on ne sait pas.
    vider() { return this.pilote.vider(this); }
    // Rend true si chaque paquet a reçu l'accusé connu, false si une réponse était différente
    envoyer(tag, surProgres) { return this.pilote.envoyer(this, tag, surProgres); }
    mode(m) { return this.pilote.mode(this, m); }
  }

  // Faux appareils (?sim et tests) : vérifient les trames et reconstituent les tags reçus
  function simulateur({ type = 'AmiiboLink', delai = 120, nom = 'AmiLoop_FW_V1.0-sim', v1 = false, videMuet = false, max = Infinity, morceaux = Infinity, muetApres = Infinity } = {}) {
    const rx = new EventTarget(), appareil = new EventTarget();
    let blocs = [], recues = 0;
    appareil.tags = []; appareil.modes = []; appareil.trames = [];
    rx.startNotifications = async () => {};
    const repondre = o => setTimeout(() => {
      for (let i = 0; i < o.length; i += morceaux) { rx.value = new DataView(Uint8Array.from(o.slice(i, i + morceaux)).buffer); rx.dispatchEvent(new Event('characteristicvaluechanged')); }
    }, delai);
    const finir = () => { appareil.tags.push(Uint8Array.from(blocs.flatMap(b => [...b]))); blocs = []; };
    const boucle = t => {
      if (hex(t) === '120d0002018f8e03') { appareil.tags.length = 0; return; }
      if (t[0] !== 0x02 || hex(trame(t.slice(2, -2))) !== hex(t)) return;
      if (t[2] === 0x89) return repondre(trame([0x89, ...new TextEncoder().encode(nom)]));
      if (t[2] === 0x8a) appareil.modes.push(t[3]);
      if (t[2] === 0x87) {
        if (t[4] !== blocs.length) throw new Error('paquet dans le désordre');
        blocs.push(t.slice(5, -2));
        if (t[3] === 1) finir();
      }
      repondre([2, 1, 0, 1, 3]);
    };
    const lien = async t => {
      const c = await dechiffrer(t), cmd = hex(c.slice(0, 2));
      if (['a1b1', 'a2b2', 'a3b3'].includes(cmd) && (c === t) !== v1) return; // mauvaise version : silence
      const rep = async o => {
        if (v1) return repondre(o);
        const cle = await cleLink(0, 0); let corps = [];
        for (let i = 0; i < o.length; i += 16) { const b = new Uint8Array(16); b.set(o.slice(i, i + 16)); corps.push(...(await cbc(cle, VIDE, b)).slice(0, 16)); }
        repondre([0, 0, corps.length, o.length, ...corps]);
      };
      if (cmd === 'a2b2') { const v = [...new TextEncoder().encode(v1 ? '0.0.4' : '1.2.1.33-sim')]; return rep([0xb2, 0xa2, v.length, ...v, 1, 1, 4, 1, 2, 3, 4, 0]); }
      if (cmd === 'a1b1') { appareil.modes.push(c[2]); return rep([0xa1, 0xb1]); }
      if (cmd === 'a3b3') { appareil.tags.length = 0; return videMuet ? undefined : rep([0xa3, 0xb3]); }
      if (cmd === 'a0b0') blocs = [];
      if (cmd === 'ddaa') { if (t[3] !== t.length - 6) throw new Error('longueur fausse'); blocs.push(t.slice(4, -2)); }
      if (cmd === 'bcbc') finir();
      const ack = { a0b0: [0xb0, 0xa0], acac: [0xca, 0xca], abab: [0xba, 0xba], ddaa: [0xaa, 0xdd], bcbc: [0xcb, 0xcb], ccdd: [0xdd, 0xcc] }[cmd];
      if (ack) return rep(ack);
    };
    const tx = { async writeValueWithResponse(t) {
      if (++recues > muetApres) return;
      if (t.length > max) throw new Error('trame trop longue');
      appareil.trames.push(hex(t));
      return type === 'AmiLoop' ? boucle(t) : lien(t);
    } };
    const service = { getCharacteristic: async u => (u === TX ? tx : rx) };
    appareil.name = type === 'AmiLoop' ? 'AmiLoop (simulé)' : 'amiibolink';
    appareil.gatt = { connect: async () => ({ getPrimaryService: async () => service }), disconnect() { appareil.dispatchEvent(new Event('gattserverdisconnected')); } };
    return appareil;
  }

  globalThis.Loop = { SERVICE, Emulateur, lireDump, tramesTag, etapesLink, trame, chiffrer, dechiffrer, motDePasse, simulateur, hex };
})();
