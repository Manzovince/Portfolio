/**
 * Le journal.
 *
 * Solène écrit, l'unité répond par oui ou par non. C'est tout le vocabulaire
 * dont on dispose, et c'est délibéré : on tient la barre, elle tient le sens.
 *
 * Chaque scène est une suite de répliques ; `choix` interrompt le fil et attend.
 * `eff` applique des effets (drapeau, système, ressource) au moment du choix.
 *
 * voix : 'solene' (prose) · 'unite' (nous, en machine) · 'sys' (télémétrie)
 *        'note' (carnet d'Irène Kessel, retrouvé)
 */

const S = (t) => ({ qui: 'solene', txt: t });
const U = (t) => ({ qui: 'unite', txt: t });
const Y = (t) => ({ qui: 'sys', txt: t });
const N = (t) => ({ qui: 'note', txt: t });

export const BEATS = {

  /* ---------------------------------------------------------------- amorce */
  intro: { scenes: [
    Y('UNITÉ D’ASSISTANCE UA-04 — RÉVEIL À FROID'),
    Y('porteuse : VAURY S., xénobiologie · contrat ARDAN 4402'),
    Y('liaison orbitale : perdue · dernier accusé de réception J−212'),
    S("Tu es réveillée. Bien. Je n'ai plus parlé à personne depuis onze jours et je commençais à me répondre toute seule."),
    S("Voilà la situation, aussi honnêtement que je peux. Le Consortium m'a envoyée relever la faune et la flore d'un massif calcaire pour justifier une concession minière. Ils veulent une signature en bas d'un formulaire qui dit qu'il n'y a rien ici qui vaille la peine d'être épargné."),
    S("Et il y a neuf mois, Irène Kessel est descendue faire ce même relevé. Elle n'est pas remontée. Le rapport officiel dit « accident de plongée ». Le rapport officiel fait deux pages."),
    S("Je suis dans la vasque de la résurgence. Je vois à peu près trois mètres de galets et une lumière verte, et je n'ai aucune idée de ce qu'il y a autour. Toi si."),
    { choix: { q: 'Prête à descendre ?', opts: [
      { label: 'Oui', txt: "Alors on descend.", rep: [
        S("Bien. Une chose, avant : ce que tu vois, moi je ne le vois pas. Le sondeur, c'est toi. La carte, c'est toi. Je ne fais que nager là où tu m'envoies et te dire ce que je trouve."),
        S("Lance une sonde topographique. Montre-moi où je suis."),
      ] },
      { label: 'Non', txt: "Non ?", rep: [
        S("D'accord. Prends ton temps, tu viens de te réveiller."),
        S("Moi je suis à quatorze mètres dans une eau à neuf degrés, alors disons que je prends le mien aussi. Quand tu veux : une sonde topographique, et on commence."),
      ] },
    ] } },
  ] },

  'premiere-sonde': { scenes: [
    Y('SONDE TOPO — retour 0,4 s — réflecteurs classés'),
    S("Voilà. Des triangles, des cercles, des distances. C'est laid et c'est exactement ce qu'il me fallait."),
    S("Les triangles, je peux y aller. Les cercles, c'est du vivant ou de l'anomalie — il faudra une sonde biologique pour savoir laquelle. Aligne le cap sur ce que tu veux, et engage."),
  ] },

  'premier-prelevement': { scenes: [
    S("Prélevé. La soute tient six échantillons, pas un de plus, et c'est là que ça devient désagréable."),
    S("Un échantillon, tu peux l'analyser — et alors il entre au catalogue et il n'existe plus. Ou tu peux le brûler pour refaire de l'oxygène et de l'énergie — et alors il n'existe plus non plus, mais on rentre."),
    S("On ne peut pas faire les deux. C'est le métier. On appelle ça arbitrer, dans les rapports."),
  ] },

  'premiere-analyse': { scenes: [
    Y('ANALYSE ACHEVÉE — fiche versée au catalogue'),
    S("Bien joué. Une de plus au catalogue."),
    S("Je note tout, même ce qui n'a pas l'air de compter. Surtout ce qui n'a pas l'air de compter — c'est toujours là que ça se joue."),
  ] },

  /* -------------------------------------------------------------- le nom */
  nom: { scenes: [
    S("Question stupide, tu peux refuser."),
    S("« UA-04 » c'est le numéro de série d'une pompe. Je te parle quinze heures par jour, j'aimerais autant t'appeler autrement."),
    S("Deux propositions, toutes les deux volées au vocabulaire des hydrogéologues, parce que je n'ai pas d'imagination."),
    { choix: { q: 'Nappe, ou Gour ?', opts: [
      { label: 'Nappe', txt: "Nappe.", eff: { nom: 'Nappe' }, rep: [
        S("Nappe. L'eau qu'on ne voit jamais et qui porte tout le reste. Ça te va très bien."),
        Y('IDENTITÉ FONCTIONNELLE : NAPPE'),
      ] },
      { label: 'Gour', txt: "Gour.", eff: { nom: 'Gour' }, rep: [
        S("Gour. Le petit bassin qui se remplit et qui déborde dans le suivant, et le suivant, jusqu'en bas."),
        S("C'est exactement comme ça que tu me passes l'information. Va pour Gour."),
        Y('IDENTITÉ FONCTIONNELLE : GOUR'),
      ] },
    ] } },
  ] },

  /* ---------------------------------------------------- arrivées de secteur */
  'z-galerie': { scenes: [
    Y('MILIEU : NOYÉ · SANS SURFACE LIBRE · CONSOMMATION O₂ ×1,5'),
    S("Le fil d'Ariane d'Irène est encore là. Il tient, il est propre, il est posé exactement comme on le pose quand on compte revenir."),
    S("À partir d'ici, si la réserve tombe à zéro, la combinaison me ramène de force au dernier relais et vide la soute pour économiser. Ce n'est pas une menace, c'est une procédure. Ça ne la rend pas plus agréable."),
  ] },

  'z-aven': { scenes: [
    Y('INTERFACE EAU-AIR FRANCHIE · ATMOSPHÈRE RESPIRABLE · O₂ EN RECHARGE'),
    S("De l'air. De l'air, à cinquante-huit mètres sous une forêt, dans une salle que personne n'a cartographiée."),
    S("Je vais te dire ce que je ressens et tu le noteras comme une donnée, parce que c'en est une : je suis soulagée à un point qui n'est pas raisonnable."),
  ] },

  'z-marge': { scenes: [
    Y('SECTEUR : MARGE CÔTIÈRE · SALINITÉ 33,8 g/L · RECONFIGURATION DES CAPTEURS'),
    S("Mer ouverte. Il y a un courant du sud qui va nous coûter de l'énergie chaque fois qu'on le remontera, alors réfléchis à l'ordre des choses avant de m'envoyer partout."),
    S("Et il y a la balise 2, qui recharge. Elle transmet aussi tout ce qu'on lui donne, directement à Ardan. Garde ça en tête."),
  ] },

  'z-fosse': { scenes: [
    Y('CARTER RENFORCÉ · NOMINAL · PRESSION 30,4 bar'),
    S("Trois cents mètres. Il n'y a plus de haut ni de bas, juste du noir et un chiffre qui monte."),
    S("Si tu as un doute sur un cap, ici, tu le dis. Je préfère perdre dix minutes que remonter à l'aveugle."),
  ] },

  'z-racines': { scenes: [
    Y('SECTEUR : SOL FORESTIER · O₂ ATMOSPHÉRIQUE · CONSOMMATION ÉNERGIE ×1,5'),
    S("Je respire de l'air qui a poussé. Après quatre jours de karst, ça a un goût."),
    S("Attention : ici on ne flotte plus. Chaque mètre monté est un mètre payé sur la batterie. Le corps, ça pèse."),
  ] },

  'z-canopee': { scenes: [
    Y('ALTITUDE 48 m · APPUIS RHIZOÏDES ACTIFS'),
    S("Je suis à quarante-huit mètres du sol, assise dans un arbre, sur une planète qui n'a jamais eu de nom avant qu'un service comptable ne lui en donne un."),
    S("Il y a un lac dans la fourche à ma gauche. Trente litres, peut-être, avec des choses qui nagent dedans. Un lac. Dans un arbre."),
  ] },

  /* ------------------------------------------------------------- le camp */
  camp: { scenes: [
    S("C'est son campement. Bâché, lesté, rangé comme on range quand on va rester."),
    S("Il y a une gamelle propre. Une combinaison de rechange, pliée. Un carnet papier — papier, à quarante mètres sous terre, cette femme était impossible."),
    S("Et il n'y a pas de bloc de secours. Elle est repartie avec, ce qui veut dire qu'elle est repartie en connaissance de cause."),
    N("J.214 — Ils veulent que je signe que le substrat est mort. Je peux écrire que je n'ai pas conclu. Je ne peux pas écrire qu'il est mort."),
    N("J.231 — La filandre n'a pas d'organes reproducteurs. Aucun. J'ai vérifié quarante et un spécimens."),
    N("J.248 — Si j'ai raison, il n'y a pas trois écosystèmes ici. Il y en a un, et on l'a coupé en trois parce qu'on est arrivés par trois portes."),
    { choix: { q: 'Emporter le carnet ?', opts: [
      { label: 'Oui', txt: "Je le prends.", eff: { flag: 'carnet' }, rep: [
        S("Je le prends. Ce n'est pas très déontologique et je m'en fous."),
        S("Il y a des pages arrachées à la fin. Proprement, au pli. Elle a enlevé quelque chose avant de partir."),
      ] },
      { label: 'Non', txt: "Je le laisse.", rep: [
        S("Tu as raison. C'est le sien, et si elle revient il sera là."),
        S("J'ai lu les trois dernières entrées quand même. Je ne suis pas un saint."),
      ] },
    ] } },
  ] },

  paroi: { scenes: [
    S("Elle a gravé la paroi. Pas des mots : un schéma."),
    S("Une flèche qui part de la cime des arbres, descend dans la roche, sort à la résurgence, tombe dans la fosse et remonte en pointillés jusqu'aux arbres. Un cercle."),
    S("Et sous le cercle, quatre traits, et à côté de chaque trait un nom d'espèce. Filandre. Pale de carrière. Semeur de brume. Le quatrième est illisible, la calcite a coulé dessus."),
    U('HYPOTHÈSE ENREGISTRÉE — CYCLE UNIQUE, QUATRE STADES, TROIS MILIEUX'),
    S("Ce n'est pas une hypothèse, c'est un testament. Elle savait, elle n'a pas pu le prouver, et elle est descendue chercher le quatrième."),
  ] },

  /* --------------------------------------------------- révélations du Liant */
  'liant-1': { scenes: [
    S("La filandre n'a pas de stade reproducteur. Ce n'est pas une lacune de mon échantillonnage : ça n'existe pas."),
    S("Une espèce abondante, dominante dans son milieu, et incapable de se reproduire. Il y a deux explications. Soit je me trompe. Soit ce n'est pas une espèce."),
    S("Soit c'est un morceau de quelque chose."),
  ] },

  'liant-2': { scenes: [
    S("Les logettes de la pale de carrière contiennent des corps dormants. Signature isotopique identique à celle des filandres du karst."),
    S("Cet animal fait mille deux cents mètres de vertical par jour, toute sa vie, sans bénéfice trophique. Ce n'est pas une migration. C'est une livraison."),
    U('CORRÉLATION : FILANDRE ↔ PALE DE CARRIÈRE — CONFIANCE 0,91'),
    S("Deux stades. Il en manque."),
  ] },

  'liant-3': { scenes: [
    S("Le semeur de brume libère un corps qui n'est pas une graine. Pas d'embryon, pas de réserve, une seule division possible. Ça n'a aucun sens comme stratégie de reproduction."),
    S("Ça en a beaucoup comme stratégie de retour."),
    S("La voile haute peigne le brouillard, l'eau tombe, le corps tombe avec, il traverse la litière, il entre dans la fissure, il arrive dans le karst — et là il devient une filandre."),
    S("Trois stades. Cime, karst, mer. La boucle est presque fermée et il manque la pièce du fond."),
  ] },

  'kessel-espece': { scenes: [
    S("Typhlanguilla kesseli. Elle l'a décrit, elle l'a nommé, elle a déposé la fiche."),
    S("Dans son carnet elle l'appelle « le petit ». Neuf mois qu'elle est morte ou disparue et son nom est dans une nomenclature que personne ne lira jamais."),
    { choix: { q: 'Conserver l’épithète dans notre relevé ?', opts: [
      { label: 'Oui', txt: "On garde kesseli.", eff: { flag: 'kesseli' }, rep: [
        S("On garde. Ardan voudra le renommer d'après un actionnaire, et Ardan peut aller se faire voir."),
      ] },
      { label: 'Non', txt: "On renomme.", rep: [
        S("Tu es plus prudente que moi. Tu as sans doute raison — un relevé propre passe mieux qu'un relevé militant."),
        S("Je le note quand même en marge. En petit."),
      ] },
    ] } },
  ] },

  'cierge-stries': { scenes: [
    S("Les cierges enregistrent l'humidité de la salle dans leurs stries de croissance. Quatre-vingts ans lisibles au micron."),
    S("Il y a une anomalie. Neuf mois de sécheresse marquée, qui s'arrêtent net. Neuf mois."),
    U('CORRÉLATION TEMPORELLE — DISPARITION KESSEL I. — ÉCART 11 JOURS'),
    S("Quelque chose s'est passé dans ce massif au moment exact où elle a disparu, et ce n'est pas elle qui l'a provoqué. Elle est descendue parce que ça se passait."),
  ] },

  dentelle: { scenes: [
    S("Le récif est mort il y a mille ans, à onze siècles près, et l'effondrement de karst daté au même moment n'est sûrement pas une coïncidence."),
    S("La boucle a déjà été pincée une fois. Pas coupée : pincée. Il a fallu un millénaire pour que la marge s'en remette, et elle ne s'en est pas remise."),
    S("Le Consortium ne parle pas de pincer. Il parle de deux cent quarante millions de tonnes."),
  ] },

  'terres-rares': { scenes: [
    Y('MESSAGE ARDAN — DIFFÉRÉ 212 J — LU'),
    Y('« Rappel : la validation de la concession 4402 est conditionnée à la remise du relevé avant J+240. En l’absence de relevé, le dossier est instruit d’office en faveur de l’exploitation. »'),
    S("Voilà. C'est écrit noir sur blanc et personne n'a même pris la peine de le déguiser."),
    S("Si je transmets, ils exploitent. Si je ne transmets pas, ils exploitent quand même, avec vingt-huit jours de retard."),
    S("La seule chose que je décide, c'est ce que le monde saura de ce qu'il aura perdu."),
  ] },

  'manteau-note': { scenes: [
    S("Il y avait une feuille pliée sous le manteau de cime, dans une poche étanche. Les pages arrachées du carnet."),
    N("Je monte à la cime demain. Si je ne redescends pas, ce n'est pas un accident : c'est que j'aurai eu raison et que je serai restée regarder."),
    N("Le quatrième stade est en bas, dans la fosse, sous la pycnocline. Il faut du lest. Je n'en ai pas."),
    N("À qui trouvera ceci : ne signez pas. — I.K."),
    S("Elle n'est pas descendue. Elle est montée. Elle est morte là-haut, à cent dix-huit mètres, en regardant le nuage."),
  ] },

  noyau: { scenes: [
    Y('ANALYSE — ÉCHEC DE SEGMENTATION — AUCUNE BORDURE D’ORGANISME DÉTECTÉE'),
    Y('nouvelle passe · rayon 400 m · ÉCHEC · rayon 4 km · ÉCHEC'),
    S("Il n'y a pas de bord."),
    S("Le fond de la fosse n'est pas couvert par un organisme. Le fond de la fosse est l'organisme. Il remonte dans chaque fissure du massif, il sort à la résurgence, il monte dans les arbres, il retombe avec la brume."),
    S("Les filandres sont ses racines. Les pales de carrière sont sa circulation. Les semeurs de brume sont ses feuilles. Nous avons décrit trois écosystèmes parce que nous sommes arrivés par trois portes, et il n'y en a qu'un, et c'est un individu."),
    S("La référence 4402-C — « biocalcarénite, tonnage exploitable » — c'est son squelette."),
    U('CATALOGUE — 4 STADES LIÉS — HYPOTHÈSE KESSEL CONFIRMÉE'),
    S("Elle avait raison. Elle est morte avec raison, ce qui n'est ni une consolation ni rien du tout, mais c'est vrai et on le note."),
    S("Il faut monter à la cime. C'est le seul point d'où la liaison orbitale passe, et c'est là qu'elle est."),
  ] },

  /* ---------------------------------------------------------- le consortium */
  'consortium-1': { scenes: [
    Y('MESSAGE ARDAN — DIFFÉRÉ 212 J — LU'),
    Y('« Le relevé attendu est un inventaire de conformité, non une étude. Limiter la description aux taxons présentant un risque opérationnel. »'),
    S("« Un risque opérationnel. » C'est-à-dire : ce qui pourrait casser une foreuse."),
    { choix: { q: 'Accuser réception ?', opts: [
      { label: 'Oui', txt: "Accusé de réception envoyé.", rep: [
        S("Bien. Qu'ils nous croient dociles, ça nous laisse la paix jusqu'à J+240."),
      ] },
      { label: 'Non', txt: "Silence radio.", eff: { flag: 'silence' }, rep: [
        S("Silence. Ils mettront ça sur le compte de la liaison."),
        S("Et ils auront tort, et ça me fait un plaisir mesquin dont je ne suis pas fière."),
      ] },
    ] } },
  ] },

  /* -------------------------------------------------------------- systèmes */
  carter: { scenes: [
    S("J'ai regardé le tombant assez longtemps pour avoir une idée, et l'idée est mauvaise, mais elle marche."),
    S("Le carter de la combinaison peut être doublé avec les coques des loges mères. Carbonate dense, géométrie déjà optimisée par quelqu'un de bien plus compétent que moi. Six heures de travail au relais."),
    { choix: { q: 'Renforcer le carter ? (six heures, réserves consommées)', opts: [
      { label: 'Oui', txt: "On le fait.", eff: { systeme: 'carter', energie: -25 }, rep: [
        Y('CARTER RENFORCÉ — INSTALLÉ — PROFONDEUR ADMISSIBLE 900 m'),
        S("Testé à sec, testé en charge. Ça tiendra ou ça ne tiendra pas, et on le saura à trois cents mètres."),
      ] },
      { label: 'Non', txt: "Pas maintenant.", eff: { flag: 'carter-differe' }, rep: [
        S("D'accord. La fosse ne s'en ira pas."),
        S("L'établi reste monté. Tu me le demanderas depuis n'importe quel relais, le jour où tu voudras."),
      ] },
    ] } },
  ] },

  panne: { scenes: [
    Y('RÉSERVE ÉPUISÉE — PROCÉDURE DE REPLI — SOUTE PURGÉE'),
    S("La combinaison m'a ramenée. Elle a vidé la soute pour le faire, comme prévu, et je n'ai rien pu dire parce que je n'étais plus tout à fait là."),
    S("On a perdu les échantillons. On n'a pas perdu le catalogue, ni toi, ni moi. On recommence."),
    S("Surveille les jauges. C'est ton travail, et c'est le seul que je ne peux pas faire à ta place."),
  ] },

  'cime-tot': { scenes: [
    S("On y est. Cent dix-huit mètres, le nuage à trois mètres, et elle est là — contre la cime, recouverte, immobile depuis neuf mois."),
    S("Son émetteur est posé sur ses genoux. Chargé. Elle n'a rien envoyé."),
    S("Je ne peux pas transmettre un relevé qui s'arrête avant la fin. Il manque le fond de la fosse : la pièce qu'elle est allée chercher et qu'elle n'a jamais eue."),
    U('CATALOGUE INCOMPLET — STADE PROFOND NON VERSÉ'),
    S("Il faut descendre. Sous la pycnocline, à huit cent quarante, avec du lest. Puis remonter ici."),
    S("Je sais. Moi non plus je n'ai pas envie."),
  ] },

  /* ----------------------------------------------------------------- finale */
  finale: { scenes: [
    S("Elle est là."),
    S("Assise contre la cime, harnachée, face au nuage. Le manteau a poussé sur elle — il ne l'a pas dévorée, il l'a recouverte, comme il recouvre tout ce qui reste immobile assez longtemps."),
    S("Elle a détaché son émetteur et l'a posé sur ses genoux. Chargé. Fonctionnel. Elle n'a rien envoyé."),
    S("Neuf mois qu'elle est ici avec la démonstration complète dans les mains, et elle n'a rien envoyé. Je crois que je comprends pourquoi, et je crois que je n'ai pas le droit de faire le même choix qu'elle sans le dire à quelqu'un."),
    S("La liaison orbitale passe. Nous avons vingt-six jours avant J+240 et une seule fenêtre. Le relevé est là, dans le catalogue, tel qu'on l'a fait."),
    S("Décide. Je ne vais pas prétendre que c'est ta décision plutôt que la mienne — mais tu as vu ce massif mieux que moi, et j'aimerais que tu la prennes."),
    { choix: { q: 'Que fait-on du relevé ?', opts: [
      { label: 'Transmettre à Ardan', txt: "Transmission au Consortium.", eff: { fin: 'transmettre' } },
      { label: 'Effacer', txt: "Effacement du relevé.", eff: { fin: 'effacer' } },
      { label: 'Diffuser en clair', txt: "Diffusion sur toutes les bandes.", eff: { fin: 'diffuser' },
        requis: { analyses: 16 }, verrouTxt: 'relevé trop incomplet — 16 fiches requises' },
      { label: 'Rester', txt: "…", eff: { fin: 'rester' },
        requis: { analyses: 22 }, verrouTxt: 'catalogue incomplet' },
    ] } },
  ] },

  'fin-transmettre': { scenes: [
    Y('TRANSMISSION — 22 min — ACCUSÉ DE RÉCEPTION ARDAN'),
    Y('« Relevé conforme. Concession 4402 validée. Prime de terrain versée. »'),
    S("Trois lignes. Ils ont répondu en trois lignes et ils ont mis quatre secondes."),
    S("Le premier module de forage sera posé sur la fosse dans dix-huit mois. Ils commenceront par la référence 4402-C, parce que c'est la plus riche, et 4402-C c'est le Noyau."),
    S("J'ai fait mon travail. C'est exactement ce qu'on me demandait de faire, personne ne pourra rien me reprocher, et il n'y a pas une phrase de tout ça qui soit fausse."),
    S("Rentre-moi. Je ne veux plus regarder en bas."),
    Y('FIN DE MISSION — RELEVÉ TRANSMIS'),
  ] },

  'fin-effacer': { scenes: [
    Y('EFFACEMENT — CATALOGUE — IRRÉVERSIBLE — CONFIRMÉ'),
    S("Voilà. Il n'y a plus rien. Pas de fiches, pas de cartes, pas de noms."),
    S("Ardan instruira le dossier d'office à J+240 et forera quand même, mais il forera sans savoir, et il n'y aura nulle part une ligne qui dise qu'on savait."),
    S("C'est ce qu'Irène a fait, à sa manière. Je comprends mieux maintenant : quand on n'a que le choix entre livrer une chose et la laisser inconnue, on peut préférer l'inconnu. Ce n'est pas du courage. C'est une forme de refus."),
    S("Le petit anguillon n'a plus de nom. C'est ce qui me coûte le plus, et c'est ridicule, et c'est comme ça."),
    Y('FIN DE MISSION — RELEVÉ DÉTRUIT'),
  ] },

  'fin-diffuser': { scenes: [
    Y('DIFFUSION — TOUTES BANDES — NON CHIFFRÉE — 41 min'),
    Y('destinataires : ARDAN · registre colonial · 6 universités · 14 relais civils'),
    S("C'est parti. Tout : les fiches, la topographie, les quatre stades, le schéma de la paroi, les pages du carnet. En clair, sans embargo, sans droit d'auteur."),
    S("Ardan va me licencier, me poursuivre et probablement gagner. Ça leur coûtera plus cher en avocats que la concession ne leur rapportera, et cette pensée me tient chaud."),
    S("Mais surtout : à partir de maintenant, il faudra le faire devant témoins. Ils peuvent toujours forer. Ils ne peuvent plus dire qu'ils ne savaient pas, et c'est la seule chose qu'un relevé sait faire."),
    S("Irène avait la démonstration et pas le courage d'appuyer. Ou pas la force. Ou pas quelqu'un à qui demander."),
    S("Merci d'avoir été là pour que je demande."),
    Y('FIN DE MISSION — RELEVÉ DIFFUSÉ'),
  ] },

  'fin-rester': { scenes: [
    Y('DIFFUSION — TOUTES BANDES — NON CHIFFRÉE — 41 min — ACHEVÉE'),
    S("C'est envoyé. Tout, en clair, partout. Vingt-deux fiches, quatre stades, un individu."),
    S("Il reste onze heures d'oxygène et le module de récupération est à quatre jours."),
    S("Je m'assois. Il y a de la place à côté d'elle."),
    S("Le manteau fluoresce quand l'étoile a une éruption. Elle en a une tous les six jours environ. Irène a écrit une seule ligne là-dessus : « ça valait le voyage ». Je voudrais voir de quoi elle parlait."),
    S("Tu peux couper la télémétrie. Ou tu peux rester. Je préférerais que tu restes, mais tu as le droit de ne pas regarder."),
    U('TÉLÉMÉTRIE MAINTENUE'),
    S("Merci."),
    Y('— 04:12 — ÉRUPTION DE CLASSE M — LUMINANCE CANOPÉE ×340 —'),
    S("Oh."),
    Y('FIN DE MISSION — AUCUN SURVIVANT — RELEVÉ INTÉGRAL DIFFUSÉ'),
  ] },
};

/** Une réplique s'affiche par « voix » ; ceci en donne l'étiquette. */
export const VOIX = {
  solene: 'Vaury',
  unite: 'Unité',
  sys: 'Système',
  note: 'Carnet — I. Kessel',
};
