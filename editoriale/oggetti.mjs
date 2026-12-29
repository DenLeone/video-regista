// 🎁 Il disegno di copertina delle News senza foto: un oggetto che c'entra col tema, da un elenco chiuso (oggetti.json).
// Se il fatto è una quota («1 su 4») gli oggetti sono tanti quanti il totale e la parte di cui si parla è diversa: tratteggiata se manca, piena in Tiffany se c'è.
// Tracciati: Phosphor Icons 2.1.1, peso «fill» (licenza MIT, © 2023 Phosphor Icons), riquadro 256×256.
import fs from 'node:fs';
import { COLORI, NEWS } from './design.ts';

const TRACCIATI = JSON.parse(fs.readFileSync(new URL('./oggetti.json', import.meta.url), 'utf8'));
export const ELENCO_OGGETTI = Object.keys(TRACCIATI);
export const tracciatoOggetto = (id) => TRACCIATI[id] || null;
export const FRASE_MAX = 44; // caratteri: una riga a 40 px

// le parole che bastano a riconoscere un oggetto quando chi scrive non l'ha indicato. Solo parole che non si scambiano
const PAROLE = {
  regalo: 'regal[oi]|don[oi] di natale', casa: 'cas[ae](?! bianca)|affitt[oi]|mutu[oi]|immobiliar[ei]', auto: 'auto|automobil[ei]|macchin[ae](?! (?:virtual|da |del |fotografic|per ))', aereo: 'aere[oi]|vol[oi] (?:aere[oi]|low cost)|compagni[ae] aere[ae]', valigia: 'viagg[io]+|vacanz[ae]|turist[ai]|turismo',
  salvadanaio: 'risparmi[oa]?|risparmiare', monete: 'inflazione|stipendi[o]?|salari[o]?|pension[ei]|euro', carta: 'cart[ae] di credito|pagament[oi]', carrello: 'spesa|supermercat[oi]|carrello', borsa: 'saldi|shopping|black friday', pacco: 'pacc(?:o|hi)|consegn[ae]|spedizion[ei]',
  telefono: 'smartphone|telefon[oi]|cellular[ei]|iphone', computer: 'computer|pc|portatil[ei]', tv: 'tv|television[ei]|televisor[ei]', controller: 'videogioc(?:o|hi)|videogame|console', cinema: 'film|cinema', biglietto: 'bigliett[oi]|concert[oi]', musica: 'musica|canzon[ei]|album',
  libro: 'libr[oi]|lettura|lettor[ei]', laurea: 'laure[ae]|laureat[oi]|universit[aà]', lavoro: 'lavor[oi]|lavorator[ei]|occupazione|disoccupat[oi]', neonato: 'nascite|neonat[oi]|natalit[aà]', cure: 'ospedal[ei]|sanit[aà]|pronto soccorso', pillola: 'farmac[oi]|medicinal[ei]', siringa: 'vaccin[oi]|vaccinazion[ei]',
  posate: 'ristorant[ei]|cenon[ei]|pranz[oi]', pizza: 'pizz[ae]|pizzeri[ae]', caffe: 'caff[eè]|bar', vino: 'vin[oi]', albero: 'alber[oi]|abet[ei]|bosc(?:o|hi)', goccia: 'acqua|siccit[aà]', fulmine: 'bollett[ae]|energia|elettricit[aà]', benzina: 'benzina|gasolio|carburant[ei]',
  treno: 'tren[oi]|ferrovi[ae]|pendolar[ei]', bici: 'bici|biciclett[ae]', autobus: 'autobus|bus', pallone: 'calcio|serie a|calciator[ei]', trofeo: 'medagli[ae]|campionat[oi]|scudetto', lucchetto: 'password|truff[ae]|hacker|cybersicurezza', giornale: 'giornal[ei]|editoria', orologio: 'orari[o]?|straordinar[io]+',
  tribunale: 'sentenz[ae]|tribunal[ei]|giudic[ei]|process[oi]', bilancia: 'legg[ei]|decret[oi]', fabbrica: 'fabbric(?:a|he)|operai', banca: 'banc(?:a|he)', cane: 'can[ei]', gatto: 'gatt[oi]', maglietta: 'abbigliamento|moda|vestit[oi]', scarpa: 'scarp[ae]', foglia: 'clima|ambiente', batteria: 'batteri[ae]', negozio: 'negoz[io]+', casco: 'cantier[ei]|sicurezza sul lavoro', trattore: 'agricoltor[ei]|agricoltura', moto: 'moto|scooter', nave: 'nav[ei]|crocier[ae]|traghett[oi]',
};
const RE = Object.entries(PAROLE).map(([id, p]) => [id, new RegExp(`(?<![\\p{L}'’])(?:${p})(?![\\p{L}])`, 'iu')]);
/** Il primo oggetto nominato nel testo (conta la posizione, non l'ordine dell'elenco), o ''. */
export function oggettoNel(testo) {
  const t = String(testo || '').replace(/\*+/g, '');
  return RE.map(([id, re]) => [id, re.exec(t)?.index ?? -1]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0]?.[0] || '';
}

const LETTERE = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 };
const N = `\\d{1,2}|${Object.keys(LETTERE).join('|')}`;
const QUOTA = new RegExp(`(?<![\\p{L}\\d,.])(${N})(?: \\p{L}+){0,3} su (${N})(?![\\p{L}\\d]|[.,]\\d)`, 'giu');
const valore = (x) => LETTERE[String(x).toLowerCase()] ?? Number(x);
const giusta = (parte, su) => Number.isInteger(parte) && Number.isInteger(su) && su >= 2 && su <= 10 && parte >= 1 && parte < su;
/** Le quote scritte in un testo: «un italiano su quattro», «3 su 10» → [{ parte, su }]. */
export const quoteNel = (testo) => [...String(testo || '').replace(/\*+/g, '').matchAll(QUOTA)].map((m) => ({ parte: valore(m[1]), su: valore(m[2]) })).filter((q) => giusta(q.parte, q.su));
const MANCA = /(?<![\p{L}])(?:non|nessun\p{L}*|senza|rinunc\p{L}+|salt[ai]\p{L}*|perd\p{L}+|tagli\p{L}+|smett\p{L}+|men[oa])(?![\p{L}])/iu;

/** Il disegno indicato da chi scrive, ripulito: { oggetto, parte?, su?, vuoti?, frase? }. null se l'oggetto non è in elenco. */
export function disegnoPulito(d) {
  const oggetto = String(d?.oggetto || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!TRACCIATI[oggetto]) return null;
  const parte = Number(d.parte), su = Number(d.su), frase = String(d.frase || '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (!giusta(parte, su)) return { oggetto };
  return { oggetto, parte, su, vuoti: typeof d.vuoti === 'boolean' ? d.vuoti : MANCA.test(frase), ...(frase ? { frase } : {}) };
}
/** Il disegno della copertina: quello indicato, altrimenti ricavato dal titolo e poi dal tema. null = nessun oggetto riconosciuto. */
export function disegnoDi(titolo, indicato, tema = '') {
  const d = disegnoPulito(indicato);
  if (d) return d;
  const oggetto = oggettoNel(titolo) || oggettoNel(tema), q = quoteNel(titolo)[0];
  return oggetto ? { oggetto, ...(q ? { ...q, vuoti: MANCA.test(titolo) } : {}) } : null;
}
export const conQuota = (d) => Boolean(d?.su);

/** Gli errori del disegno: la quota mostrata è un fatto, quindi una pagina la scrive, in quota («uno su quattro») o in percentuale (26%). `testi` = i testi delle pagine, senza la frase del disegno. */
export function erroriDisegno(d, testi) {
  if (!conQuota(d)) return [];
  const e = [], atteso = (d.parte / d.su) * 100;
  if (d.frase && d.frase.length > FRASE_MAX) e.push(`slide 1: la "frase" del disegno ha ${d.frase.length} caratteri (massimo ${FRASE_MAX})`);
  if (d.frase && !quoteNel(d.frase).some((q) => q.parte === d.parte && q.su === d.su)) e.push(`slide 1: la "frase" del disegno deve dire la quota che si vede, in cifre: «${d.parte} … su ${d.su}»`);
  const percento = [...String(testi).matchAll(/(\d{1,3}(?:,\d+)?)\s?%/g)].map((m) => Number(m[1].replace(',', '.')));
  if (!quoteNel(testi).some((q) => q.parte * d.su === d.parte * q.su) && !percento.some((p) => Math.abs(p - atteso) <= 3)) e.push(`slide 1: il disegno mostra ${d.parte} su ${d.su}, ma nessuna pagina scrive il dato da cui viene (circa ${Math.round(atteso)}%): scrivilo a pagina 2, o togli "parte" e "su"`);
  return e;
}

// ── in pagina ──
const X0 = NEWS.x0, LARGO = NEWS.x1 - NEWS.x0;
/** Dove sta ogni oggetto: [{ x, y, w, h, stato }] in pixel della pagina, più `sotto` (y della frase). stato: pieno | acceso | vuoto. */
export function posti(d) {
  const n = d.su || 1, [, , bw, bh] = TRACCIATI[d.oggetto].b;
  if (n === 1) {
    const k = Math.min(620 / bw, 470 / bh), w = bw * k, h = bh * k;
    return { sotto: 700, posti: [{ x: NEWS.w / 2 - w / 2, y: 445 - h / 2, w, h, stato: 'pieno' }] };
  }
  const file = n <= 5 ? 1 : 2, per = Math.ceil(n / file), alto = file === 1 ? 260 : 190;
  const cella = Math.min(LARGO / per, file === 1 ? 330 : 200), k = Math.min((cella * 0.82) / bw, alto / bh), w = bw * k, h = bh * k;
  const passo = per > 1 ? Math.min((LARGO - w) / (per - 1), w * 1.45) : 0, riga = h + 44;
  const y0 = (d.frase ? 395 : 435) - (riga * file - 44) / 2;
  const lista = Array.from({ length: n }, (_, i) => ({ x: X0 + (i % per) * passo, y: y0 + Math.floor(i / per) * riga, w, h, stato: i < n - d.parte ? 'pieno' : d.vuoti ? 'vuoto' : 'acceso' }));
  return { sotto: y0 + riga * file - 44 + 56, posti: lista };
}
/** Copertina senza foto: il soggetto (logo od oggetto) riempie la metà alta, un po' a destra: piccolo e in mezzo al vuoto la pagina era asettica (Denis, 29/12). b = riquadro del tracciato. */
export function postoCopertina([, , bw, bh]) {
  const k = Math.min(790 / bw, 530 / bh), w = bw * k, h = bh * k;
  return { x: Math.min(NEWS.w * 0.57, NEWS.x1 - w / 2) - w / 2, y: 425 - h / 2, w, h };
}
export const posa = (o, p) => { const [bx, by, bw] = o.b, k = p.w / bw; return { k, t: `translate(${(p.x - bx * k).toFixed(1)} ${(p.y - by * k).toFixed(1)}) scale(${k.toFixed(4)})` }; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Il disegno fermo, in SVG: nel video gli oggetti pieni li rifà Three.js con lo spessore (scena3d.js), tratteggio e frase restano questi. */
export function disegnoHtml(d) {
  const o = TRACCIATI[d.oggetto], { posti: lista, sotto } = posti(d), y1 = NEWS.copertina.fotoY1;
  const forme = lista.map((p) => {
    const { k, t } = posa(o, p), tinta = p.stato === 'acceso' ? COLORI.accento : COLORI.testo;
    if (p.stato !== 'vuoto') return `<g class="oggetto pieno"><path transform="${t}" d="${o.d}" fill="${tinta}"/></g>`;
    return `<g class="oggetto fantasma" style="opacity:0"><path transform="${t}" d="${o.d}" fill="${COLORI.accento}"/></g><path class="oggetto vuoto" transform="${t}" d="${o.d}" fill="none" stroke="${COLORI.accento}" stroke-width="${(5 / k).toFixed(3)}" stroke-dasharray="${(15 / k).toFixed(3)} ${(11 / k).toFixed(3)}" data-giro="${(26 / k).toFixed(3)}" stroke-linecap="round"/>`;
  }).join('');
  const frase = d.frase ? `<div class="frase" style="position:absolute;z-index:12;left:${X0}px;top:${Math.round(sotto)}px;font-weight:600;font-size:40px;line-height:52px;white-space:nowrap;color:${COLORI.corpo}">${esc(d.frase).replace(/\d+(?: \p{L}+){0,3} su \d+/u, (q) => `<span style="color:${COLORI.accento}">${q}</span>`)}</div>` : '';
  return `<svg class="sfondo disegno" data-logo="" data-segno="" data-seme="0" data-oggetto="${d.oggetto}" width="${NEWS.w}" height="${y1}" viewBox="0 0 ${NEWS.w} ${y1}" style="position:absolute;left:0;top:0;z-index:2">${forme}</svg>${frase}`;
}
