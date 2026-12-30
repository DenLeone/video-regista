// 🗺 Dove sta un file di Drive visto dal PC (28/12): serve al progetto DaVinci, a consegna.json e a chi legge catalogo-media.json (Ultra su Windows).
// Un percorso si scrive sempre come su Drive, con «/» e senza lettera del disco («12 · Risorse/Assets/…»): vale su ogni macchina.
// Il percorso del PC si calcola solo all'ultimo: base («G:/Il mio Drive», DRIVE_LOCALE) + percorso.
import fs from 'node:fs';
import { DIR_ARCHIVIO, BROLL, PREFISSO_BROLL, idVero } from './archivio.mjs';
import { DIR_ASSETS } from './cartelle.mjs';

// niente zod qui: regista.mjs lo importa e il check del bot gira senza node_modules
/** «Sfondi e B-roll\\9-16\\x.mp4», «./a//b.jpg» → con «/», senza barre in testa, in coda o doppie. Il nome resta quello di Drive, lettera per lettera. */
export const normalizzaPercorso = (p) => String(p ?? '').replace(/\\/g, '/').split('/').filter((x) => x && x !== '.').join('/');
// 30/12: con due account Drive per desktop usa due lettere (G: e H:). Su Windows vale quella che contiene 05 · Archivio; se nessuna ce l'ha resta G:
let trovata = '';
export function cercaBase(esiste = fs.existsSync) {
  const l = [...'GHIJKLMNOPQRSTUVWXYZDEF'].find((x) => esiste(`${x}:/Il mio Drive/${DIR_ARCHIVIO}`));
  return l ? `${l}:/Il mio Drive` : '';
}
export const BASE_PC = () => process.env.DRIVE_LOCALE || (process.platform === 'win32' && (trovata ||= cercaBase())) || 'G:/Il mio Drive';
const LIBRERIA = 'Sfondi e B-roll';
const nomeFile = (p) => String(p ?? '').split(/[\\/]/).pop();

/** `percorso` di catalogo-media.json (relativo ad Assets) → percorso su Drive */
export const percorsoAssets = (percorso) => `${DIR_ASSETS}/${normalizzaPercorso(percorso)}`;
/** Una scheda del catalogo → percorso su Drive: con `base: "drive"` (girato di 05 · Archivio) il percorso è già intero */
export const percorsoScheda = (s) => (s.base === 'drive' ? normalizzaPercorso(s.percorso) : percorsoAssets(s.percorso));
/** Windows non accetta <>:"|?*\ né nomi che finiscono con punto o spazio: Google Drive per desktop ci mette «_». «／» è come rclone scrive una barra dentro un nome */
export const nomeWindows = (nome) => String(nome).replace(/[<>:"|?*\\／\u0000-\u001f]/g, '_').replace(/[. ]$/, '_');
/** percorso su Drive → percorso sul PC, con «/» (Windows, Node e DaVinci lo accettano) */
export const percorsoPc = (percorso, base = BASE_PC()) => [base.replace(/\\/g, '/').replace(/\/+$/, ''), ...normalizzaPercorso(percorso).split('/').map(nomeWindows)].join('/');
export const urlFile = (percorso, base) => `file:///${percorsoPc(percorso, base).replace(/^\/+/, '').split('/').map((p, i) => (i === 0 && /^[a-z]:$/i.test(p) ? p : encodeURIComponent(p))).join('/')}`;

/**
 * Il posto VERO su Drive di una sorgente o immagine del materiale. In 02 dal 23/11 ci sono solo collegamenti, e su Windows un collegamento è un
 * file .lnk che DaVinci non apre: si punta al file di 05 · Archivio (`archivio` = lsjson -R del prodotto, si riconosce dall'ID di Drive).
 * null = non è su Drive (repertorio di Pixabay/Pexels). `sicuro: false` = non ritrovato in 05, resta la cartella del video.
 */
export function postoSuDrive(voce, { cartella, prodotto = null, archivio = [] }) {
  if (voce.stock) return String(voce.idStock).startsWith('lib-') ? { percorso: percorsoAssets(`${LIBRERIA}/${String(voce.idStock).slice(4)}`), sicuro: true } : null;
  if (voce.libreria) return { percorso: percorsoAssets(String(voce.originale).replace(/^Assets\//, '')), sicuro: true };
  const nome = nomeFile(voce.originale), daArchivio = nome.startsWith(PREFISSO_BROLL);
  const vero = daArchivio ? nome.slice(PREFISSO_BROLL.length) : nome;
  const omonimi = archivio.filter((f) => nomeFile(f.Path) === vero && (!daArchivio || f.Path.split('/')[0] === BROLL));
  const f = (voce.driveId && archivio.find((x) => idVero(x.ID) === voce.driveId)) || (omonimi.length === 1 ? omonimi[0] : null);
  if (f) return { percorso: `${DIR_ARCHIVIO}/${prodotto}/${f.Path}`, sicuro: true };
  return { percorso: `${cartella}/${nome}`, sicuro: false };
}
