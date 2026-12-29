// Protocole Bluetooth de l'AmiLoop et préparation des dumps NTAG215.
// Trames recoupées entre DanTheMan827/amiibolink-amiloop-webbluetooth (MIT) et TagMo.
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

  class AmiLoop {
    constructor(appareil) { this.appareil = appareil; this.firmware = ''; this.file = Promise.resolve(); this.attente = null; }

    async connecter(surPerte) {
      this.surPerte = () => { this.attente?.non(new Error('Connexion perdue.')); surPerte?.(); };
      this.appareil.addEventListener('gattserverdisconnected', this.surPerte);
      try {
        const service = await (await this.appareil.gatt.connect()).getPrimaryService(SERVICE);
        this.tx = await service.getCharacteristic(TX);
        this.rx = await service.getCharacteristic(RX);
        this.rx.addEventListener('characteristicvaluechanged', e => {
          const v = e.target.value;
          this.attente?.oui(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
        });
        await this.rx.startNotifications();
        const texte = new TextDecoder('latin1').decode(await this.demander(trame([0x89])));
        this.firmware = texte.match(/AmiLoop_FW_V[\w.\-]*/i)?.[0] ?? '';
        // On n'écrit jamais dans un appareil qui ne s'est pas identifié
        if (!this.firmware) throw new Error('Cet appareil ne se présente pas comme un AmiLoop. Rien n’a été écrit.');
      } catch (e) { this.deconnecter(); throw e; }
      return this;
    }

    deconnecter() {
      this.appareil.removeEventListener('gattserverdisconnected', this.surPerte);
      this.attente?.non(new Error('Connexion fermée.'));
      this.appareil.gatt.disconnect();
    }

    // Une écriture à la fois, chacune attend sa réponse
    demander(octets, delai = 6000) {
      const p = this.file.then(() => new Promise((ok, ko) => {
        const fin = f => v => { clearTimeout(minuteur); this.attente = null; f(v); };
        const minuteur = setTimeout(() => this.attente?.non(new Error('L’AmiLoop ne répond pas.')), delai);
        this.attente = { oui: fin(ok), non: fin(ko) };
        this.tx.writeValueWithResponse(octets).catch(e => this.attente?.non(e));
      }));
      this.file = p.catch(() => {});
      return p;
    }

    // Rend true si chaque paquet a reçu l'accusé connu, false si une réponse était différente
    async envoyer(tag, surProgres) {
      const trames = tramesTag(tag);
      let net = true;
      for (const [i, t] of trames.entries()) {
        const r = await this.demander(t);
        if (hex(r) !== '0201000103') { net = false; console.warn('Réponse inattendue', hex(r, ' ')); }
        surProgres?.((i + 1) / trames.length);
      }
      return net;
    }

    mode(m) { return this.demander(trame([0x8a, m])); }
  }

  // Faux appareil (?sim et tests) : vérifie les trames et reconstitue les tags reçus
  function simulateur({ delai = 120, nom = 'AmiLoop_FW_V1.0-sim', muetApres = Infinity } = {}) {
    const rx = new EventTarget(), appareil = new EventTarget();
    let blocs = [], recues = 0;
    appareil.tags = []; appareil.modes = [];
    rx.startNotifications = async () => {};
    const repondre = o => setTimeout(() => { rx.value = new DataView(Uint8Array.from(o).buffer); rx.dispatchEvent(new Event('characteristicvaluechanged')); }, delai);
    const tx = { async writeValueWithResponse(t) {
      if (++recues > muetApres) return;
      if (hex(trame(t.slice(2, -2))) !== hex(t)) throw new Error('trame invalide');
      if (t[2] === 0x89) return repondre(trame([0x89, ...new TextEncoder().encode(nom)]));
      if (t[2] === 0x8a) appareil.modes.push(t[3]);
      if (t[2] === 0x87) {
        if (t[4] !== blocs.length) throw new Error('paquet dans le désordre');
        blocs.push(...[t.slice(5, -2)]);
        if (t[3] === 1) { appareil.tags.push(Uint8Array.from(blocs.flatMap(b => [...b]))); blocs = []; }
      }
      repondre([2, 1, 0, 1, 3]);
    } };
    const service = { getCharacteristic: async u => (u === TX ? tx : rx) };
    appareil.name = 'AmiLoop (simulé)';
    appareil.gatt = { connect: async () => ({ getPrimaryService: async () => service }), disconnect() { appareil.dispatchEvent(new Event('gattserverdisconnected')); } };
    return appareil;
  }

  globalThis.Loop = { SERVICE, AmiLoop, lireDump, tramesTag, trame, motDePasse, simulateur, hex };
})();
