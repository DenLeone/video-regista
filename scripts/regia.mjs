// Dalla "regia" scritta dall'AI (frasi + inquadrature) al piano che Remotion
// esegue (tempi esatti). L'AI non fa mai conti sui tempi: sceglie cosa dire e
// cosa mostrare, i secondi li calcola questo file.

import { rigaHero } from './hero-frame.mjs';
import { topVisoKal } from './guardia-zone.mjs';
import { iconeConcettoDa } from './icone-concetto.mjs';
import { schedeEditorDa } from './scheda-editor.mjs';

// tempi allineati ai fotogrammi del video (analisi.fps: quelli della camera principale, 30 se manca)
let fpsRegia = 30;
import { proveDaSequenza } from './prove-visive.mjs';
import { attiDaRegia, vuotoFinale } from './hollywood.mjs';
import { CODA_CHIUSURA, CODA_PAROLA, falsaPartenza as paroleRidette, ripresaInterna, margini, parolaBuco, prefissoTroncato, TESTA_APERTURA, TESTA_PAROLA } from './controlli-video.mjs';
const q = (s) => +(Math.round(s * fpsRegia) / fpsRegia).toFixed(4);

export const normFrase = (id) => {
  const m = /(\d+)/.exec(String(id || ''));
  return m ? `F${String(Number(m[1])).padStart(3, '0')}` : null;
};
const baseNome = (s) => String(s || '').replace(/\.[^.]+$/, '').toLowerCase();

// la sorgente `c` può mostrare la frase `f`? (è la camera della voce, o è sincronizzata e la copre tutta)
export function offsetCamera(c, f) {
  if (!c || c.tipo !== 'video') return null;
  if (c.id === f.principale) return 0;
  if (c.sync?.con !== f.principale) return null;
  const off = c.sync.offset;
  return f.inizio + off >= 0 && f.fine + off <= c.durata - 0.05 ? off : null;
}

// rallentatore: B-roll girato a 48 fps o più ("lento": true nella regia). Ogni fotogramma della
// sorgente diventa un fotogramma del video: 60p in un video a 30 = ×2 più lento, a 24 = ×2,5,
// fluido senza fotogrammi inventati. Restituisce il fattore (1 = velocità normale).
export const fattoreLento = (b, fps = fpsRegia) => (b?.fps >= 48 ? +(b.fps / fps).toFixed(5) : 1);

// la ricerca di un B-roll di repertorio come chiave (stessa ricerca = stesso video)
export const chiaveStock = (q) => String(q || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// Una parola (almeno 4 lettere, stessa radice di 5) della spiegazione del B-roll compare nella frase
export function brollPertinente(perche, testo) {
  const radici = (t) => new Set((String(t || '').toLowerCase().match(/\p{L}{4,}/gu) || []).map((w) => w.slice(0, 5)));
  const a = radici(perche), b = radici(testo);
  return [...a].some((r) => b.has(r));
}

// 🎞️ Quando entra e quando esce una clip della libreria dentro la frase (scripts/clip-discorso.mjs): sulla parola che la nomina, 5 fotogrammi prima
// (Style Guide 4.1), per 2–3,5 s (7.3); poi si torna al viso. `parole` = [{ at, w }] dall'inizio della frase. Niente rimasugli di viso sotto 0,8 s. null = non ci sta
export function finestraStock(perche, parole, dur, durClip) {
  const MIN = 1.2, MAX = 3.5, RESTO = 0.8, disp = durClip - 0.05;
  if (dur <= 4 && dur <= disp) return { da: 0, a: dur };
  const detta = parole.find((w) => brollPertinente(perche, w.w))?.at ?? 0;
  let da = detta - 5 / 30;
  if (da < RESTO) da = 0;
  if (dur - da < MIN) da = Math.max(0, dur - 2);
  if (da > 0 && da < RESTO) da = 0;
  let a = Math.min(dur, da + Math.min(MAX, disp));
  if (a < dur && dur - a < RESTO) a = dur - da <= Math.min(MAX + RESTO, disp) ? dur : dur - RESTO;
  return a - da >= MIN ? { da: +da.toFixed(3), a: +a.toFixed(3) } : null;
}

export function risolviRegia(regia, analisi) {
  fpsRegia = analisi.fps || 30;
  const avvisi = [];
  const sorgenti = analisi.sorgenti;
  const trovaSorgente = (nome) => sorgenti.find((s) => baseNome(s.id) === baseNome(nome) || baseNome(s.file) === baseNome(nome));
  const frasi = new Map(analisi.frasi.map((f) => [f.id, f]));
  const broll = sorgenti.filter((s) => s.tipo === 'video' && !s.sync && !s.principale);
  // solo riprese, senza parlato: Denis registra la voce dopo, sopra al video finito (Key air,
  // 18/10), quindi l'audio delle clip (fruscio, mani, stanza) va tolto, salvo "audio": "ambiente"
  const senzaVoce = !(regia.sequenza || []).some((it) => it.frase);
  let girandolaBroll = 0;
  // «senza tagli» (Denis, 15/11): il video resta com'è, niente frasi aggiunte, spostate o accorciate
  const intatto = regia.senzaTagli === true;

  // la chiusura non resta mai a metà frase: se l'ultima frase continua nella successiva
  // (stessa voce, senza punto né pausa) aggiungo le frasi che servono ad arrivare a un punto,
  // al massimo 4 e 12 s in più; se il punto non arriva non aggiungo niente e lo segnalo
  const sequenza = [...(regia.sequenza || [])];
  // 🖼️ immagini sulla frase sbagliata (Insta360 X5 3: «ripresa d'azione in moto» mentre Denis parla di sci e snowboard): vedi immaginePertinente.
  // Vale anche per le immagini scelte dall'AI. Senza parole nel nome, resta
  const cardMantenute = [], cardTolte = []; // per il log: quali immagini restano e quali no (15/12)
  if (!intatto && Array.isArray(analisi.immagini)) {
    const immagini = analisi.immagini.filter((im) => !im.icona);
    const tutte = immagini.map((x) => paroleChiaveNome(x.id));
    const comuni = new Set(tutte.length >= 3 ? tutte.flat().filter((k, _, a) => a.filter((y) => y === k).length > tutte.length / 2) : []);
    for (const it of sequenza) {
      const im = it.inserto && immagini.find((x) => baseNome(x.id) === baseNome(String(it.inserto)));
      const f = im && frasi.get(normFrase(it.frase));
      if (!f) continue;
      // 23/12: un documento con le parole evidenziate dette in questa frase è la sua prova, anche se il nome del file non dice niente («IMG_2231»)
      const letta = it.evidenzia && [it.evidenzia].flat().some((e) => brollPertinente(typeof e === 'string' ? e : e?.parole, f.testo));
      if (!letta && !immaginePertinente(im.id, f.testo, { brief: analisi.brief, comuni })) { avvisi.push(`🖼️ ${f.id}: immagine «${im.id}» tolta, la frase non parla di quello che mostra`); cardTolte.push(`${f.id} ${im.id}`); delete it.inserto; delete it.inserto_da; }
      else cardMantenute.push(`${f.id} ${im.id}`);
    }
  }
  if (!intatto) for (const id of ricuciTesto(sequenza, analisi.frasi, regia.testo_montato)) avvisi.push(`${id}: era nel testo montato ma non nei pezzi della regia, rimessa`);
  const ultimo = sequenza.map((it) => Boolean(it.frase)).lastIndexOf(true);
  // una frase chiude il discorso se ha il punto, oppure se dopo non c'è altro detto di seguito
  // (fine della ripresa o pausa lunga): Whisper spesso non mette il punto all'ultima frase
  // (13/11, X5 Video 01: «…nel Black Friday scenda | perché dovrebbe scendere» senza punto finale)
  const chiude = (g) => /[.!?…]/.test(g.testo) || !successiva(analisi.frasi, g);
  const fUltima = ultimo >= 0 ? frasi.get(normFrase(sequenza[ultimo].frase)) : null;
  if (!intatto && fUltima && successiva(analisi.frasi, fUltima)) {
    const catena = [];
    for (let f = fUltima, extra = 0; catena.length < 4;) {
      const g = successiva(analisi.frasi, f);
      if (!g || sequenza.some((it) => normFrase(it.frase) === g.id) || (extra += g.fine - g.inizio) > 12) break;
      catena.push(g); f = g;
      if (chiude(g)) break;
    }
    const fino = catena.findIndex(chiude);
    if (fino >= 0) {
      catena.slice(0, fino + 1).forEach((g, n) => sequenza.splice(ultimo + 1 + n, 0, { frase: g.id, camera: sequenza[ultimo].camera }));
      avvisi.push(`chiusura completata con ${catena.slice(0, fino + 1).map((g) => g.id).join(', ')}: l'ultima frase era a metà`);
    } else avvisi.push(`la chiusura (${fUltima.id}) finisce a metà frase`);
  } else if (fUltima && !finita(fUltima.testo)) avvisi.push(`la chiusura (${fUltima.id}) finisce senza punto: controlla`);
  // 🧹 coda finale (16/11, FIFINE: «…è il muto quindi»): se l'ultima frase finisce con un intercalare che apre
  // qualcosa che non arriva («quindi», «e», «ma», «cioè»…), si chiude sulla parola prima (fino_a)
  const ultimoOra = sequenza.map((it) => Boolean(it.frase)).lastIndexOf(true);
  const fFine = ultimoOra >= 0 ? frasi.get(normFrase(sequenza[ultimoOra].frase)) : null;
  if (!intatto && fFine && !sequenza[ultimoOra].fino_a) {
    const t = String(fFine.testo).trim();
    const coda = CODA_FINALE.exec(t);
    const resto = coda ? t.slice(0, coda.index).trim().replace(/[,;:]$/, '').split(/\s+/) : [];
    if (coda && resto.length >= 3) {
      sequenza[ultimoOra] = { ...sequenza[ultimoOra], fino_a: resto.slice(-2).join(' ') };
      avvisi.push(`chiusura: tolto «${coda[0].trim()}» in fondo a ${fFine.id}`);
    }
  }

  // in mezzo alla sequenza: se una frase continua nella successiva e l'AI l'ha saltata,
  // la inserisco (stesso criterio della chiusura). Evita "lasciata a metà" nel racconto.
  const segni = segniFrasi(analisi.frasi);
  const falsaPartenza = (g) => (segni.get(g.id) || []).includes('interrotta');
  for (let i = 0; !intatto && i < sequenza.length; i++) {
    const f = frasi.get(normFrase(sequenza[i].frase));
    if (!f || sequenza[i].fino_a) continue; // «fino_a»: l'AI ha tagliato la coda apposta
    const g = successiva(analisi.frasi, f);
    if (!g || sequenza.some((it) => normFrase(it.frase) === g.id)) continue;
    // 4/12 (Denis, «invitati ad Israele, completamente, | vitto e alloggio»): anche dopo una virgola il seguito resta, il
    // parlato non si riassume con le forbici; si salta solo una ripetizione (il seguito è ridetto meglio più avanti)
    if ((segni.get(g.id) || []).some((x) => x.startsWith('ripresa meglio'))) continue;
    const dopo = sequenza.slice(i + 1).map((it) => frasi.get(normFrase(it.frase))).find(Boolean);
    if (dopo && falsaPartenza(g) && dopo.principale === g.principale && analisi.frasi.indexOf(dopo) - analisi.frasi.indexOf(g) <= 2) continue;
    // Gita 4/12: «…invitati ad Israele e ci | tengono a sottolineare che non è pagato» (F005 tolta dalla regia come falsa partenza)
    // tornava e il concetto si sentiva due volte. Se il pezzo finisce con un attacco appeso, si chiude prima dell'attacco
    const chiuso = chiudiAttacco(f.testo);
    if (chiuso) {
      sequenza[i] = { ...sequenza[i], fino_a: chiuso.fino_a };
      avvisi.push(`${f.id}: tolto l'attacco appeso «${chiuso.tolto}» (il seguito ${g.id} era fuori dalla regia)`);
      continue;
    }
    sequenza.splice(i + 1, 0, { frase: g.id, camera: sequenza[i].camera });
    avvisi.push(`${f.id} continuata con ${g.id}: era stata lasciata a metà`);
  }

  // aperture e frasi staccate: si sistemano QUI, prima di costruire le clip (14/11: fatte dopo,
  // cambiavano solo gli avvisi e spostavano le scritte sulla frase sbagliata)
  const testaRimanda = (f) => RIMANDO.test(f.testo.trim()) || /\bappunto\b/i.test(f.testo.split(/\s+/).slice(0, 8).join(' '));
  if (!intatto) {
    const conF = sequenza.map((it, i) => ({ it, i, f: frasi.get(normFrase(it.frase)) })).filter((x) => x.f);
    // apertura che rimanda a prima: porto in testa una frase che si capisce da sola (chiusa da un
    // punto, non la chiusura del video e non seguita da una frase che rimanda a lei)
    if (conF.length > 2 && testaRimanda(conF[0].f)) {
      const k = conF.findIndex((x, n) => n > 0 && n < conF.length - 1 && finita(x.f.testo) && !testaRimanda(x.f) && !RIMANDO.test(conF[n + 1].f.testo.trim()));
      if (k > 0) {
        sequenza.unshift(...sequenza.splice(conF[k].i, 1));
        avvisi.push(`apertura spostata su ${conF[k].f.id}: ${conF[0].f.id} rimandava a qualcosa detto prima`);
      }
    }
    // frase che rimanda a prima, staccata da ciò a cui si riferisce: inserisco la frase giusta
    for (let i = 1; i < sequenza.length; i++) {
      const f = frasi.get(normFrase(sequenza[i].frase));
      if (!f || !RIMANDO.test(f.testo.trim())) continue;
      const k = analisi.frasi.indexOf(f);
      const prima = analisi.frasi.slice(Math.max(0, k - 3), k).filter((g) => g.principale === f.principale);
      const prec = frasi.get(normFrase(sequenza[i - 1].frase));
      const ref = prima[prima.length - 1];
      if (!ref || prima.includes(prec) || sequenza.some((it) => normFrase(it.frase) === ref.id)) continue;
      sequenza.splice(i, 0, { frase: ref.id, camera: sequenza[i].camera });
      avvisi.push(`${f.id} agganciata a ${ref.id}: era staccata da ciò a cui si riferisce`);
      i++;
    }
  }

  // 🔁 false partenze (Denis 4/12, «il parallelo con l'ultima, il parallelo con l'ultima cena ci sta» rimasto nel video):
  // tra due pezzi vicini il primo è solo l'inizio (2–5 parole) del secondo → esce (quello che portava, B-roll o scheda, passa
  // al secondo); dentro un pezzo 2–5 parole ridette subito uguali → la prima volta si toglie (controlli-video.mjs)
  for (let i = 0; !intatto && i + 1 < sequenza.length; i++) {
    const a = sequenza[i], b = sequenza[i + 1];
    const f = frasi.get(normFrase(a.frase)), g = frasi.get(normFrase(b.frase));
    if (!f || !g || f.principale !== g.principale || a.da_parola || a.fino_a || b.da_parola) continue;
    if (!prefissoTroncato(paroleDi(f.testo), paroleDi(g.testo))) continue;
    sequenza.splice(i, 2, { ...a, ...b });
    avvisi.push(`${f.id}: falsa partenza ridetta in ${g.id}, tolta`);
    i--;
  }
  // 🔁 ripetizioni e take iniziali incompleti (15/12, 6 montaggi con la stessa frase detta due volte): resta solo l'ultima
  // esecuzione. Dopo tutte le correzioni sopra, che a volte rimettono le frasi (chiusura, «continuata con»). Se le due versioni
  // stanno lontane nella regia (gancio messo in apertura apposta) non si tocca niente.
  if (!intatto) {
    const rip = ripetizioniDelParlato(analisi.frasi, { forte: true });
    const posto = new Map();
    const ricalcola = () => { posto.clear(); sequenza.forEach((x, n) => { if (x.frase) posto.set(normFrase(x.frase), n); }); };
    ricalcola();
    // la versione che resta: segue la catena fino a una frase che non è a sua volta tolta
    const versioneFinale = (id) => { for (let n = 0; n < 6 && rip.get(id)?.ripresa; n++) id = rip.get(id).ripresa; return id; };
    for (let i = sequenza.length - 1; i >= 0 && sequenza.length > 2; i--) {
      const id = normFrase(sequenza[i].frase), r = id && rip.get(id);
      if (!r) continue;
      const it = sequenza[i], f = frasi.get(id);
      if (it.da_parola || it.fino_a) continue; // l'AI l'ha già accorciata apposta
      const finale = r.ripresa ? versioneFinale(id) : null;
      const dove = finale ? posto.get(finale) : null;
      if (dove != null && Math.abs(dove - i) > 4) continue; // le due versioni stanno lontane: scelta della regia
      const tentativo = r.motivo.startsWith('ripetuta meglio');
      // la versione buona non c'è nella regia (l'AI ha tenuto il primo tentativo e scartato il secondo): il concetto non
      // sparisce, il primo tentativo è sostituito dalla versione buona, sullo stesso posto, con la stessa camera
      if (dove == null && finale && tentativo && frasi.get(finale)) {
        sequenza[i] = { ...it, frase: finale };
        ricalcola();
        avvisi.push(`✂️ ${id} «${String(f?.testo || '').slice(0, 60)}» sostituita con ${finale}: è ripetuta meglio lì`);
        continue;
      }
      // quello che portava (B-roll) passa alla frase che resta, se c'è nella regia e non ha già il suo
      const resta = dove != null ? sequenza[dove] : null;
      if (resta && it.broll && !resta.broll) Object.assign(resta, { broll: it.broll, ...(it.da != null ? { da: it.da } : {}) });
      sequenza.splice(i, 1);
      ricalcola();
      avvisi.push(`✂️ ${id} «${String(f?.testo || '').slice(0, 60)}» tolta per ripetizione: ${r.motivo}`);
    }
  }
  // 🔁 ripresa tra frasi vicine (15/12, «…circonda l'ho | portata più di una volta su questo mio canale | se l'ho portata più di una volta perché…»): le
  // parole di 2–3 pezzi di fila (stessa voce, al massimo 3 s di stacco) si leggono come un solo discorso; se 3–6 parole ricompaiono entro 8 s, il primo
  // tentativo esce (anche i pezzi in mezzo) e resta la ripresa. Il taglio cade comunque in un silenzio vero (accorciaFrase): se non si può, non si fa nulla.
  for (let i = 0; !intatto && i + 1 < sequenza.length; i++) {
    const blocco = [];
    for (let k = i; k < sequenza.length && blocco.length < 3; k++) {
      const it = sequenza[k], f = frasi.get(normFrase(it.frase));
      if (!f || it.da_parola || it.fino_a || it.stacco || it.daIdx != null || it.aIdx != null) break;
      if (blocco.length && (f.principale !== blocco[0].f.principale || f.inizio - blocco.at(-1).f.fine > 3)) break;
      const voce = sorgenti.find((x) => x.id === f.principale);
      const w = paroleFrase(voce, f, null);
      if (w.length !== f.testo.trim().split(/\s+/).length) break;
      blocco.push({ k, it, f, voce, w });
    }
    if (blocco.length < 2) continue;
    const parole = blocco.flatMap((b, bi) => b.w.map((x, wi) => ({ ...x, bi, wi })));
    const r = ripresaInterna(parole.map((x) => paroleDi(x.w).join('')), { tempi: parole });
    if (!r) continue;
    const a = parole[r.da], z = parole[r.da + r.n];
    if (!z || a.bi === z.bi) continue; // dentro un solo pezzo ci pensa il passaggio dopo
    const nuovi = [];
    let ok = true;
    const primo = blocco[a.bi], ultimo = blocco[z.bi];
    if (a.wi > 0) {
      const testa = { ...primo.it, aIdx: a.wi - 1 };
      if (accorciaFrase(primo.f, testa, primo.voce).f === primo.f) ok = false; else nuovi.push(testa);
    }
    const coda = z.wi > 0 ? { ...ultimo.it, daIdx: z.wi } : ultimo.it;
    if (z.wi > 0 && accorciaFrase(ultimo.f, coda, ultimo.voce).f === ultimo.f) ok = false;
    if (!ok) { avvisi.push(`${primo.f.id}: ripresa in ${ultimo.f.id} non tolta (nessun silenzio vero vicino o pezzo troppo corto)`); continue; }
    nuovi.push(coda);
    sequenza.splice(primo.k, ultimo.k - primo.k + 1, ...nuovi);
    avvisi.push(`${blocco.slice(a.bi, z.bi + 1).map((b) => b.f.id).join('+')}: tolto «${parole.slice(r.da, r.da + r.n).map((x) => x.w).join(' ')}» (primo tentativo, ripreso in ${ultimo.f.id})`);
  }

  for (let i = 0; !intatto && i < sequenza.length; i++) {
    const it = sequenza[i];
    const f = frasi.get(normFrase(it.frase));
    if (!f || it.da_parola || it.fino_a || it.stacco || it.daIdx != null || it.aIdx != null) continue;
    const voce = sorgenti.find((x) => x.id === f.principale);
    const w = paroleFrase(voce, f, null);
    if (w.length < 4 || w.length !== f.testo.trim().split(/\s+/).length) continue;
    // 🕳️ oppure una parola corta lunga più di 0,8 s: lì dentro c'è parlato che Whisper non ha scritto (Gita, 4/12)
    const tokens = w.map((x) => paroleDi(x.w).join(''));
    // false partenze subito ridette (2–5 parole) oppure la ripresa di 3–6 parole entro 8 s nella stessa frase (15/12): il primo tentativo esce
    const subito = paroleRidette(tokens);
    const ridette = subito || ripresaInterna(tokens, { tempi: w });
    const buco = ridette ? -1 : parolaBuco(w);
    const r = ridette || (buco >= 0 ? { da: buco, n: 1 } : null);
    if (!r) continue;
    const tolte = w.slice(r.da, r.da + r.n).map((x) => x.w).join(' ');
    const cosa = ridette ? (subito ? `la falsa partenza «${tolte}»` : `la parte detta due volte «${tolte}» (resta la ripresa)`) : `«${tolte}» lunga ${(w[buco].e - w[buco].s).toFixed(1)} s (ripetizione nascosta da Whisper)`;
    const dopo = r.da + r.n < w.length ? { frase: it.frase, ...(it.camera ? { camera: it.camera } : {}), daIdx: r.da + r.n } : null;
    let prima = r.da > 0 ? { ...it, aIdx: r.da - 1 } : null;
    // la testa che resterebbe prima del tentativo è una parola o due («Ma …»: troppo corta per stare da sola): esce anche lei
    if (prima && !subito && accorciaFrase(f, prima, voce).f === f) prima = null;
    // se un pezzo resterebbe troppo corto (accorciaFrase lo rimetterebbe intero) non si tocca: niente audio doppio
    if ((dopo && accorciaFrase(f, dopo, voce).f === f) || (prima && accorciaFrase(f, prima, voce).f === f)) { avvisi.push(`${f.id}: ${cosa} lasciata (pezzo troppo corto)`); continue; }
    if (prima && dopo) { sequenza.splice(i, 1, prima, dopo); i++; } else sequenza[i] = prima || { ...it, daIdx: r.da + r.n };
    avvisi.push(`${f.id}: tolta ${cosa}`);
  }

  // ripartenze dentro la stessa frase: "…in più versioni e quindi mi | E quindi mi interessava…"
  // (Lark A2): se la frase dopo comincia con le ultime parole di quella prima, la prima si
  // accorcia prima delle parole ripetute. Solo con almeno 3 parole in comune: 2 parole
  // (o una congiunzione) tagliano troppo e lasciano frasi monche.
  const fineTaglio = new Map();
  sequenza.forEach((it, idx) => {
    const f = frasi.get(normFrase(it.frase)), g = frasi.get(normFrase(sequenza[idx + 1]?.frase));
    if (intatto || !f || !g || f.principale !== g.principale) return;
    const pf = paroleDi(f.testo), pg = paroleDi(g.testo);
    // la ripresa all'inizio della frase dopo (3–6 parole): il primo tentativo, da dove comincia in questa frase (anche se dopo c'è altro: «…su questo
    // mio canale se») fino alla fine, esce. Prima valeva solo se le parole ripetute erano le ultime della frase (15/12)
    if (g.inizio - f.fine > 8) return;
    const parole = (sorgenti.find((x) => x.id === f.principale)?.parole || []).filter((w) => w.s >= f.inizio - 0.3 && w.s < f.fine);
    const tf = parole.map((w) => paroleDi(w.w).join('')), tg = (sorgenti.find((x) => x.id === g.principale)?.parole || []).filter((w) => w.s >= g.inizio - 0.3 && w.s < g.fine).map((w) => paroleDi(w.w).join(''));
    let trovato = null;
    for (let n = Math.min(6, tf.length - 1, tg.length - 1); n >= 3 && !trovato; n--) {
      for (let i = tf.length - n; i >= 2; i--) if (tf.slice(i, i + n).join(' ') === tg.slice(0, n).join(' ') && new Set(tg.slice(0, n)).size >= 2) { trovato = { i, n }; break; }
    }
    if (!trovato) return;
    const prima = parole[trovato.i], k = tf.length - trovato.i;
    let taglio = Math.max(f.inizio + 0.4, prima.s - 0.02);
    const sil = sorgenti.find((x) => x.id === f.principale)?.silenzi;
    if (sil?.length) { const v = valleVicina(sil, taglio, { da: parole[Math.max(0, trovato.i - 1)].s, a: prima.e }); if (v == null) return; taglio = Math.max(f.inizio + 0.4, v); }
    if (taglio < f.fine - 0.1) { fineTaglio.set(idx, { t: taglio, parole: k }); avvisi.push(`${f.id}: tolto "${parole.slice(trovato.i).map((w) => w.w).join(' ')}" ripetuto all'inizio di ${g.id}`); }
  });

  // stacco: { dopo: "<parola detta>", broll: "<id>", da: <s> } oppure { dopo, camera: "<id>" }, o una
  // lista di stacchi (raffica di dettagli sulla stessa frase, come negli esempi di 12K Quality).
  // Ogni taglio cade a metà tra la fine di quella parola e l'inizio della successiva; ogni pezzo
  // almeno 0,45 s. Restituisce i pezzi della frase (il primo è la clip di partenza) o null.
  function stacchiDentro(it, clip, paroleF) {
    const f = frasi.get(normFrase(it.frase));
    const dur = clip.end - clip.start;
    const lista = [].concat(it.stacco).filter((st) => st && typeof st === 'object').slice(0, 6);
    const tagli = [];
    let da = -1; // le parole si cercano dopo il taglio precedente
    for (const st of lista) {
      const cerca = paroleDi(st.dopo).join('');
      const i = paroleF.findIndex((w, k) => k > da && paroleDi(w.w).join('') === cerca);
      if (!cerca || i < 0) { avvisi.push(`stacco in ${f.id}: parola "${st.dopo}" non trovata${da >= 0 ? ' dopo lo stacco prima' : ''}, saltato`); continue; }
      const dopo = paroleF[i + 1];
      const tc = q((dopo ? (paroleF[i].e + dopo.s) / 2 : paroleF[i].e) - f.inizio);
      const prima = tagli.length ? tagli[tagli.length - 1].tc : 0;
      if (tc - prima < 0.45 || dur - tc < 0.45) { avvisi.push(`stacco in ${f.id} dopo "${st.dopo}": pezzo troppo corto, saltato`); continue; }
      tagli.push({ tc, st });
      da = i;
    }
    if (!tagli.length) return null;
    // pezzo [a, b] della frase con l'inquadratura dello stacco
    const pezzo = (st, a, b) => {
      const audio = { file: clip.audio.file, start: +(clip.audio.start + a).toFixed(3) };
      if (st.broll) {
        const s = trovaSorgente(st.broll);
        const lento = st.lento ? fattoreLento(s) : 1;
        if (!s || s.tipo !== 'video' || s.durata < (b - a) / lento) return null;
        let x = Math.max(0, Number(st.da) || 0);
        if (x + (b - a) / lento > s.durata) x = Math.max(0, s.durata - (b - a) / lento - 0.05);
        return { file: s.file, start: +x.toFixed(3), end: +(x + b - a).toFixed(3), orient: s.orient, audio, punch: false, broll: true, ...(lento > 1 ? { lento } : {}) };
      }
      if (st.camera) {
        const cam = trovaSorgente(st.camera);
        const off = cam ? offsetCamera(cam, f) : null;
        if (off != null) return { file: cam.file, start: +(f.inizio + off + a).toFixed(3), end: +(f.inizio + off + b).toFixed(3), orient: cam.orient, audio, punch: false };
      }
      return null;
    };
    const pezzi = [];
    let corrente = { ...clip, end: +(clip.start + tagli[0].tc).toFixed(3) };
    tagli.forEach(({ tc, st }, k) => {
      const fine = k + 1 < tagli.length ? tagli[k + 1].tc : dur;
      const nuova = pezzo(st, tc, fine);
      if (!nuova) {
        // inquadratura non utilizzabile: quella prima continua fino al taglio dopo
        avvisi.push(`stacco in ${f.id}: ${st.broll || st.camera || 'inquadratura'} non utilizzabile, saltato`);
        corrente.end = +(corrente.end + (fine - tc)).toFixed(3);
        return;
      }
      pezzi.push(corrente);
      corrente = nuova;
    });
    pezzi.push(corrente);
    return pezzi.length > 1 ? pezzi : null;
  }

  const clips = [];
  const iconeDaInserto = []; // icone che l'AI ha messo come inserto: diventano icone su quella frase
  const inizioVoce = []; // per ogni elemento della sequenza: dove inizia sulla timeline finale
  const testo = [];
  const parole = []; // parole del montaggio sulla timeline finale (sottotitoli parola per parola)
  let t = 0;
  let vocePrima = null; // l'ultima frase montata (per la pausa prima di un dato)
  const ultimaVoce = sequenza.map((it) => Boolean(it.frase)).lastIndexOf(true);

  sequenza.forEach((it, idx) => {
    let clip = null, fotoStock = null; // fotoStock = foto della libreria da mettere sopra il parlato
    let paroleF = []; // parole della frase (per lo stacco dentro la frase)
    let stockDentro = null; // clip della libreria su un tratto della frase (finestraStock)
    if (it.frase) {
      const intera = frasi.get(normFrase(it.frase));
      if (!intera) { avvisi.push(`frase ${it.frase} inesistente: saltata`); return; }
      const voce = sorgenti.find((s) => s.id === intera.principale);
      // tagli dentro il pezzo chiesti dall'AI (da_parola / fino_a): inciampi e autocorrezioni
      const corta = accorciaFrase(intera, it, voce);
      if (corta.avviso) avvisi.push(corta.avviso);
      let taglio = corta.f === intera ? fineTaglio.get(idx) || null : null;
      let f = respiroPrimaDelDato(corta.f, { prima: vocePrima, voce, frasiVoce: analisi.frasi, t });
      // ✂️ margini (Denis 4/12): mai una sillaba mozzata, né in testa né in coda (controlli-video.mjs, margini)
      ({ f, taglio } = bordiVoce(f, taglio, voce, analisi.frasi, { testa: t === 0 ? TESTA_APERTURA : Math.min(TESTA_PAROLA, analisi.taglio?.testa ?? TESTA_PAROLA), coda: idx === ultimaVoce ? CODA_CHIUSURA : Math.min(CODA_PAROLA, analisi.taglio?.codaParola ?? CODA_PAROLA) }));
      // 🔇 silenzio ai bordi del pezzo (15/12, buco da 1,18 s in coda a «registrare ma»: la parola «ma» stirata da Groq teneva il pezzo aperto): un silenzio
      // vero della traccia che copre l'inizio o la fine del pezzo si taglia, restano solo i respiri del profilo. L'apertura e la chiusura del video tengono i loro margini
      if (voce?.silenzi?.length && analisi.taglio) {
        // fino a dove si può allargare: la fine del pezzo prima (stesso file) e l'inizio della frase dopo nel file
        const fine0 = taglio ? taglio.t : f.fine;
        const giu = vocePrima?.voce === voce ? (vocePrima.taglio ? vocePrima.taglio.t : vocePrima.f.fine) : -Infinity;
        const su = analisi.frasi.filter((g) => g.principale === f.principale && g.id !== f.id && g.inizio >= fine0 - 0.01).reduce((x, g) => Math.min(x, g.inizio), Infinity);
        ({ f, taglio } = stringiSuiSilenzi(f, taglio, voce.silenzi, analisi.taglio, { apertura: t === 0, chiusura: idx === ultimaVoce, min: giu, max: su }));
      }
      vocePrima = { f, taglio, voce };
      const dur = q((taglio ? taglio.t : f.fine) - f.inizio);
      testo.push(taglio ? f.testo.trim().split(/\s+/).slice(0, -taglio.parole).join(' ') : f.testo);
      paroleF = paroleFrase(voce, f, taglio);
      paroleF.forEach((w) => parole.push({ at: q(t + Math.max(0, w.s - f.inizio)), dur: +Math.max(0.05, w.e - w.s).toFixed(3), w: w.w }));
      const audio = { file: voce.voce, start: +f.inizio.toFixed(3) };
      // B-roll di repertorio (Pixabay/Pexels) chiesto dall'AI con una ricerca: scaricato prima (regista.mjs
      // scaricaStock) e aggiunto alle sorgenti; se non c'è resta l'inquadratura della voce
      // Una FOTO della libreria nel motore unico sta sopra il parlato come le foto della cartella; senza una camera sotto resta il video della foto
      if (it.stock && !it.broll) {
        const id = (analisi.stock || {})[chiaveStock(it.stock)];
        const b = id ? trovaSorgente(id) : null;
        const foto = analisi.fotoInserto && b?.foto && sorgenti.some((s) => offsetCamera(s, f) != null) ? { ...b.foto, tipo: 'immagine', stock: true } : null;
        if (foto && !it.stock_perche) fotoStock = foto;
        else if (b && it.stock_perche) {
          const pertinente = brollPertinente(it.stock_perche, f.testo), fin = pertinente && finestraStock(it.stock_perche, paroleF.map((w) => ({ at: Math.max(0, w.s - f.inizio), w: w.w })), dur, foto ? Infinity : b.durata); // una foto dura quanto serve
          if (fin) stockDentro = { b, foto, ...fin };
          else avvisi.push(`stock per ${f.id}: ${pertinente ? 'non ci sta' : 'quello che mostra non è nella frase'}, resta l'inquadratura`);
        } else if (b && b.durata >= dur) {
          // un pezzo diverso per ogni frase sullo stesso video
          const usato = clips.filter((c) => c.file === b.file).reduce((m, c) => Math.max(m, c.end), 0);
          const da = usato + dur <= b.durata ? usato : Math.max(0, (b.durata - dur) / 2);
          clip = { file: b.file, start: +da.toFixed(3), end: +(da + dur).toFixed(3), orient: b.orient, audio, broll: true, stock: String(it.stock) };
        } else if (analisi.stock) avvisi.push(`stock ${b ? 'troppo corto' : 'non trovato'} per ${f.id}: resta l'inquadratura`);
      }
      // 🎞️ B-roll di libreria (Luna Ultra 15/12: piazza, pontile, uomo in barca su frasi che non c'entravano): entra solo se l'AI dice cosa si vede
      // (`broll_perche`) e una parola di quella spiegazione è davvero nella frase; altrimenti si resta sul parlato
      if (it.broll) {
        const bl = trovaSorgente(it.broll);
        if (bl && (bl.soloImmagini || /^BR_/.test(String(bl.id))) && !brollPertinente(it.broll_perche, f.testo)) {
          avvisi.push(`B-roll ${it.broll} su ${f.id}: scartato, ${it.broll_perche ? `«${String(it.broll_perche).slice(0, 50)}» non è nella frase` : 'manca broll_perche'} (resta il parlato)`);
          delete it.broll;
        }
      }
      if (it.broll) {
        const b = trovaSorgente(it.broll);
        const lento = it.lento ? fattoreLento(b) : 1;
        if (it.lento && lento === 1 && b) avvisi.push(`${b.id}: niente rallentatore (non è girata a 50/60 fps)`);
        // col rallentatore serve meno sorgente: dur / lento secondi
        if (b && b.tipo === 'video' && b.durata >= dur / lento) {
          let da = Math.max(0, Number(it.da) || 0);
          // evita i primi e gli ultimi 0,4 s: spesso sono l'attacco e lo stop della mano
          const margine = 0.4;
          if (da < margine && b.durata - dur / lento > margine * 2) da = margine;
          if (da + dur / lento > b.durata - margine && b.durata > dur / lento + margine) da = Math.max(0, b.durata - dur / lento - margine);
          if (da + dur / lento > b.durata) da = Math.max(0, b.durata - dur / lento - 0.05);
          clip = { file: b.file, start: +da.toFixed(3), end: +(da + dur).toFixed(3), orient: b.orient, audio, broll: true, ...(lento > 1 ? { lento } : {}) };
        } else avvisi.push(`B-roll ${it.broll} ${b ? 'troppo corto' : 'inesistente'} per ${f.id}: uso un'inquadratura della voce`);
      }
      if (!clip) {
        let cam = it.camera ? trovaSorgente(it.camera) : null;
        if (it.camera && offsetCamera(cam, f) == null) { avvisi.push(`${it.camera} non copre ${f.id}: cambio inquadratura`); cam = null; }
        if (!cam) cam = sorgenti.find((s) => s.id === f.principale && s.tipo === 'video') || sorgenti.find((s) => offsetCamera(s, f) != null);
        if (cam) {
          const off = offsetCamera(cam, f);
          clip = { file: cam.file, start: +(f.inizio + off).toFixed(3), end: +(f.inizio + off + dur).toFixed(3), orient: cam.orient, audio };
        } else {
          // solo audio (mic esterno) e nessuna camera sincronizzata: copro con un B-roll
          const b = broll.filter((s) => s.durata >= dur && !s.stock)[girandolaBroll++ % Math.max(1, broll.length)];
          if (!b) { avvisi.push(`${f.id}: nessuna immagine disponibile, saltata`); return; }
          clip = { file: b.file, start: 0, end: dur, orient: b.orient, audio, broll: true };
        }
      }
    } else if (it.broll) {
      const b = trovaSorgente(it.broll);
      if (!b || b.tipo !== 'video') { avvisi.push(`B-roll ${it.broll} inesistente: saltato`); return; }
      const dur = q(Math.min(6, Math.max(0.4, Number(it.dur) || 1.5)));
      const lento = it.lento ? fattoreLento(b) : 1;
      if (it.lento && lento === 1) avvisi.push(`${b.id}: niente rallentatore (non è girata a 50/60 fps)`);
      let da = Math.max(0, Number(it.da) || 0);
      if (da + dur / lento > b.durata) da = Math.max(0, b.durata - dur / lento - 0.05);
      // start/end: inizio nella sorgente e durata sul video (col rallentatore la sorgente usata è dur / lento)
      clip = { file: b.file, start: +da.toFixed(3), end: +(da + dur).toFixed(3), orient: b.orient, broll: true, ...(lento > 1 ? { lento } : {}) };
      // la Sony registra audio solo dal microfono interno: lo uso come ambiente, ma piano.
      // Al rallentatore l'audio della clip non si usa (verrebbe stirato)
      if (it.audio === 'muto' || b.soloImmagini || lento > 1 || (senzaVoce && it.audio !== 'ambiente')) clip.muto = true;
      else if (b.dispositivo === 'sony') clip.volume = 0.35;
    } else {
      avvisi.push(`elemento ${idx + 1} senza frase né broll: saltato`);
      return;
    }
    // jump cut sulla stessa inquadratura: alterno lo zoom se l'AI non l'ha deciso. Nel discorso
    // (regia.discorso) solo dove manca davvero un pezzo: tra due frasi attaccate nel girato il taglio
    // non si vede, e uno zoom ogni 3 s per 4 minuti stancherebbe
    const prev = clips[clips.length - 1];
    const attaccata = regia.discorso === true && prev && prev.file === clip.file && Math.abs(clip.start - prev.end) <= 0.12;
    clip.punch = typeof it.punch === 'boolean' ? it.punch : attaccata ? Boolean(prev.punch) : Boolean(prev && prev.file === clip.file && !prev.punch);
    if (it.bn === true) clip.bn = true; // stili su misura con il bianco e nero nei momenti di racconto
    if (it.fumo === true && clips.length) clip.fumo = true; // transizione a fumo all'inizio (Motion)
    if (fotoStock && !clip.broll) clip.inserto = fotoStock;
    if (it.luce === true && clips.length) clip.luce = true; // 2/12: transizione di luce calda (light leak) sul taglio prima
    // inserto: scheda arrotondata sopra l'inquadratura mentre Denis parla di quello che mostra
    if (it.inserto) {
      const nomeIns = String(it.inserto);
      const img = (analisi.immagini || []).find((x) => baseNome(x.id) === baseNome(nomeIns) || baseNome(x.file) === baseNome(nomeIns));
      const durClip = clip.end - clip.start;
      const b = img ? null : trovaSorgente(nomeIns);
      if (img?.icona) iconeDaInserto.push({ icona: img.id, frase: it.frase });
      else if (img) clip.inserto = { file: img.file, tipo: 'immagine', orient: img.orient, ...(img.ar ? { ar: img.ar } : {}), ...(it.telefono === true ? { telefono: true } : {}), ...(img.copertina ? { copertina: true } : {}) };
      // le clip di un altro (stile reazione) possono essere più corte della frase: la scheda esce prima
      else if (b && b.tipo === 'video' && (b.durata >= durClip || (b.reazione && b.durata >= 1.2))) {
        let da = Math.max(0, Number(it.inserto_da) || 0);
        if (da + Math.min(durClip, b.durata) > b.durata) da = Math.max(0, b.durata - Math.min(durClip, b.durata) - 0.05);
        // almeno 1,6 s di video: se la frase è corta la scheda prosegue sopra la clip dopo
        const durIns = Math.min(b.durata - da, Math.max(durClip, 1.6));
        clip.inserto = { file: b.file, tipo: 'video', orient: b.orient, start: +da.toFixed(3), end: +(da + durIns).toFixed(3),
          ...(b.audioClip ? { audio: true } : {}), ...(b.reazione ? { reazione: true } : {}), ...(it.zoom === true ? { zoom: true } : {}) };
        // stesso video di seguito: la scheda resta e il video prosegue
        const precIns = clips[clips.length - 1]?.inserto;
        if (precIns && precIns.file === b.file && precIns.tipo === 'video' && Math.abs(precIns.end - da) < 0.3) clip.inserto.continua = true;
      } else avvisi.push(`inserto ${nomeIns} ${b ? 'troppo corto' : 'inesistente'}: tolto`);
    }
    inizioVoce[idx] = t;
    // stacchi dentro la frase (ritmo veloce, Esplicativo; raffica di dettagli, 12K): dopo le parole
    // indicate si passa ad altre inquadrature per il resto della frase, con la voce che continua
    const pezzi = it.stacco && !clip.inserto && it.frase ? stacchiDentro(it, clip, paroleF) : null;
    if (stockDentro && !pezzi && !clip.inserto && !clip.broll) {
      const { b, foto, da, a } = stockDentro, lungo = a - da, tutto = clip.end - clip.start;
      const usato = clips.filter((c) => c.file === b.file).reduce((m, c) => Math.max(m, c.end), 0), x = usato + lungo <= b.durata ? usato : Math.max(0, (b.durata - lungo) / 2);
      const suono = (p) => ({ ...clip.audio, start: +(clip.audio.start + p).toFixed(3) }), viso = (p, p1) => ({ ...clip, start: +(clip.start + p).toFixed(3), end: +(clip.start + p1).toFixed(3), audio: suono(p) });
      // `libreria`: la frase che l'ha chiesta (scripts/mix-creativo.mjs ci legge i tempi veri); `aParola`: entra sulla parola e poi si torna al viso (il motore unico ci mette il velo sotto i sottotitoli)
      const vista = foto ? { ...viso(da, a), inserto: foto, libreria: normFrase(it.frase) } : { file: b.file, start: +x.toFixed(3), end: +(x + lungo).toFixed(3), orient: b.orient, audio: suono(da), broll: true, punch: false, stock: String(it.stock), aParola: true, libreria: normFrase(it.frase) };
      for (const c of [...(da > 0 ? [viso(0, da)] : []), vista, ...(a < tutto - 0.02 ? [viso(a, tutto)] : [])]) { clips.push(c); t = q(t + (c.end - c.start)); }
      return;
    }
    if (pezzi) {
      for (const c of pezzi) { clips.push(c); t = q(t + (c.end - c.start)); }
      return;
    }
    clips.push(clip);
    t = q(t + (clip.end - clip.start));
    // "guarda": dopo la frase, il silenzio di Denis che guarda con la clip a volume pieno sopra
    if (it.guarda && it.frase) {
      const f = frasi.get(normFrase(it.frase));
      const b = trovaSorgente(String(it.guarda));
      const pausa = pauseGuarda(analisi).find((x) => x.frase === f.id);
      const cam = sorgenti.find((s) => s.id === f.principale && s.tipo === 'video') || sorgenti.find((s) => s.tipo === 'video' && offsetCamera(s, f) != null);
      if (!b || b.tipo !== 'video') avvisi.push(`guarda ${it.guarda}: clip inesistente, tolta`);
      else if (!pausa || !cam) avvisi.push(`guarda ${b.id}: dopo ${f.id} Denis non resta in silenzio abbastanza (${PAUSA_GUARDA} s), tolta`);
      else {
        let da = Math.max(0, Number(it.guarda_da) || 0);
        if (da > b.durata - 1) da = 0;
        // dal silenzio si tolgono 0,15 s per lato (coda dell'ultima parola, attacco della successiva)
        const dur = q(Math.min(pausa.pausa - 0.3, b.durata - da));
        if (dur < 1) avvisi.push(`guarda ${b.id}: pezzo troppo corto, tolta`);
        else {
          const off = offsetCamera(cam, f) ?? 0;
          const ini = f.fine + off + 0.15;
          clips.push({ file: cam.file, start: +ini.toFixed(3), end: +(ini + dur).toFixed(3), orient: cam.orient, muto: true, punch: clip.punch,
            inserto: { file: b.file, tipo: 'video', orient: b.orient, start: +da.toFixed(3), end: +(da + dur).toFixed(3), audio: true, pieno: true, reazione: true } });
          t = q(t + dur);
          if (b.durata - da > pausa.pausa) avvisi.push(`guarda ${b.id}: il tuo silenzio dopo ${f.id} (${pausa.pausa} s) è più corto della clip, si sente solo l'inizio`);
        }
      }
    }
  });

  const totale = t;
  if (!clips.length) throw new Error('la regia non contiene nessuna clip utilizzabile');
  // il montaggio deve seguire l'ordine del discorso (Lark A2, 18/10: frasi rimescolate con
  // "appunto", "però", "l'unica" rimasti senza la frase a cui si riferivano)
  const usate = sequenza.map((it) => frasi.get(normFrase(it.frase))).filter(Boolean);
  const indietro = usate.slice(2).filter((f, i) => f.principale === usate[i + 1].principale && analisi.frasi.indexOf(f) < analisi.frasi.indexOf(usate[i + 1])).length;
  if (indietro) avvisi.push(`ordine del discorso cambiato ${indietro} volt${indietro === 1 ? 'a' : 'e'}`);
  // una frase che finisce senza punteggiatura continua nella successiva: staccarla la spezza
  // ("…per 45 più | coupon ovviamente…", Lark A2 prova del 18/10); dopo una virgola si può chiudere
  // (saltare una continuazione interrotta — "fosse..." — e riprendere subito dopo va bene; una
  // ripetizione no: può contenere la fine della frase prima, come "o meno," in Lark A2)
  usate.forEach((f, i) => {
    const g = successiva(analisi.frasi, f), dopo = usate[i + 1];
    if (!g || !dopo || dopo === g || /[,;:]$/.test(f.testo.trim())) return;
    const salto = analisi.frasi.indexOf(dopo) - analisi.frasi.indexOf(g);
    if (falsaPartenza(g) && dopo.principale === g.principale && salto > 0 && salto <= 2) return;
    avvisi.push(`${f.id} lasciata a metà: continua in ${g.id}`);
  });
  if (usate[0] && (RIMANDO.test(usate[0].testo.trim()) || /\bappunto\b/i.test(usate[0].testo.split(/\s+/).slice(0, 8).join(' ')))) {
    avvisi.push(`l'apertura (${usate[0].id}) rimanda a qualcosa detto prima: scegli un aggancio che si capisce da solo`);
  }
  // una frase che rimanda a prima va dopo una delle 3 frasi che la precedono nel girato
  // (si possono saltare una falsa partenza o un inciso, non un pezzo di discorso)
  usate.forEach((f, i) => {
    if (!RIMANDO.test(f.testo.trim())) return;
    const k = analisi.frasi.indexOf(f);
    const prima = analisi.frasi.slice(Math.max(0, k - 3), k).filter((g) => g.principale === f.principale);
    if (prima.length && !prima.includes(usate[i - 1])) avvisi.push(`${f.id} ("${f.testo.split(' ').slice(0, 3).join(' ')}…") è staccata da ciò a cui si riferisce (${prima[prima.length - 1].id})`);
  });
  // con parlato disponibile, una regia che non usa (quasi) nessuna frase valida è da rifare con l'altra AI
  // parlato «vero»: almeno 3 frasi o 4 s di voce. Una sola parola trascritta su un video solo musica
  // (14/11, AJ139 V3: F001 = «a») non obbliga la regia a usare frasi: si monta sulle immagini
  const parlatoVero = analisi.frasi.length >= 3 || analisi.frasi.reduce((t, f) => t + (f.fine - f.inizio), 0) >= 4;
  if (analisi.frasi.length) {
    const conFrase = sequenza.filter((it) => it.frase);
    const valide = conFrase.filter((it) => frasi.has(normFrase(it.frase)));
    if ((!valide.length && (conFrase.length || parlatoVero)) || valide.length < conFrase.length / 2) throw new Error(`la regia usa frasi inesistenti (${conFrase.length - valide.length} su ${conFrase.length})`);
  }
  const inizioFrase = (id) => {
    const n = normFrase(id);
    const idx = sequenza.findIndex((it, i) => normFrase(it.frase) === n && inizioVoce[i] != null);
    return idx >= 0 ? inizioVoce[idx] : null;
  };

  // senza parlato le scritte si agganciano all'elemento della sequenza (numero da 1), come i
  // flicker (Key air, 17/10: l'AI usava "elemento" e lo script toglieva tutte le scritte)
  const inizioElemento = (n) => (Number.isInteger(Number(n)) ? inizioVoce[Number(n) - 1] ?? null : null);
  let keywords = [];
  for (const k of regia.keywords || []) {
    let at = k.frase ? inizioFrase(k.frase) : k.elemento != null ? inizioElemento(k.elemento) : (typeof k.at === 'number' ? k.at : null);
    if (at == null) {
      avvisi.push(`parola chiave ${k.word}: ${k.frase ? `frase ${k.frase} non usata nel montaggio` : k.elemento != null ? `elemento ${k.elemento} inesistente` : 'senza frase né elemento'}, tolta`);
      continue;
    }
    // frase forte detta (stile Esplicativo): l'AI copia le parole, i tempi esatti li prendo dal parlato
    const dette = k.dette ? trovaDette(k.dette, parole, at) : null;
    if (k.dette && !dette) avvisi.push(`frase forte "${String(k.dette).slice(0, 40)}": parole non trovate in ${k.frase || 'nessuna frase'}, messa a occhio`);
    // almeno un secondo prima della fine: una scritta sull'ultima parola durerebbe mezzo secondo
    // 🎯 senza «dette» il titolo entra sull'accento della parola che nomina, non a un ritardo fisso (30/11)
    const accento = dette || k.gancio || k.elemento != null ? null : accentoDelTitolo(String(k.word || ''), parole, at);
    at = dette ? q(dette.at) : accento != null ? q(Math.max(0, Math.min(totale - 1, accento - ANTICIPO_ENTRATA)))
      : q(Math.max(0, Math.min(totale - 1, at + (Number(k.ritardo) || 0))));
    let dur = dette ? Math.min(6, Math.max(0.5, dette.fine - dette.at + 0.12))
      : k.fino_alla_fine ? totale - at : Math.min(4, Math.max(0.8, Number(k.dur) || 2));
    if (!dette && !k.fino_alla_fine) dur = finisceSuPausa(at, dur, parole);
    const word = correggiParole(String(k.word || k.dette || ''), parole.filter((w) => w.at > at - 3 && w.at < at + dur + 4));
    // 🗣️ le parole di Denis (1/12): etichetta e nota che lui non dice lì vicino (né marca o modello) escono, il titolo resta con un avviso
    const vicine = parole.filter((w) => w.at > at - 4 && w.at < at + dur + 4);
    const nomi = [regia.soggetto, regia.titolo, regia.titolo_prodotto?.marca, regia.titolo_prodotto?.modello].filter(Boolean).join(' ');
    const [tag, note] = [k.tag, k.note].map((t) => (t && !/^#\d+$/.test(String(t).trim()) && !detto(String(t).replace(/^\/\/\s*/, ''), vicine, nomi) ? (avvisi.push(`scritta «${word}»: «${t}» non è detto da Denis, tolto`), undefined) : t));
    if (!k.gancio && !detto(word, vicine, nomi)) avvisi.push(`scritta «${word}»: non sono parole dette da Denis lì`);
    // «#1 SCATTO RAPIDO #1» (Luna Ultra 15/12): tag e nota uguali → Kal li mostra tutti e due; la nota uguale al tag non serve
    keywords.push({ at, dur: q(dur), word, note: note && tag && String(note).trim() === String(tag).trim() ? undefined : note, tag, filled: Boolean(k.filled), top: Number(k.top) || undefined, ...(k.gancio ? { gancio: true } : {}),
      ...(parolaOro(word, k.oro) ? { oro: parolaOro(word, k.oro) } : {}),
      ...(['davanti', 'dietro', 'lato'].includes(k.posto) ? { posto: k.posto } : {}), ...(k.sfoca ? { sfoca: true } : {}), ...(k.ruolo ? { ruolo: String(k.ruolo) } : {}) }); // senza top: quello dello stile
  }
  keywords.sort((a, b) => a.at - b.at);
  for (let i = 1; i < keywords.length; i++) {
    const p = keywords[i - 1];
    if (p.at + p.dur > keywords[i].at - 0.05) p.dur = q(Math.max(0.6, keywords[i].at - p.at - 0.05));
  }
  keywords = keywords.filter((k, i) => i === 0 || k.at > keywords[i - 1].at);

  // 🧩 moduli del motore unico (11/12, stili/moduli.ts): agganciati alla frase (o alle parole dette) come le keywords. Validazione,
  // durate per tipo e anti-spam li fa limitaModuli (scripts/stili/adatta-regia.mjs) sul piano finito
  const moduli = [];
  for (const m of Array.isArray(regia.moduli) ? regia.moduli : []) {
    const base = m?.frase ? inizioFrase(m.frase) : m?.elemento != null ? inizioElemento(m.elemento) : null;
    if (base == null || !m?.tipo) { avvisi.push(`modulo ${m?.tipo || '?'}: ${m?.frase ? `frase ${m.frase} non usata nel montaggio` : 'senza frase'}, tolto`); continue; }
    const dette = m.dette ? trovaDette(String(m.dette), parole, base) : null;
    const at = q(Math.max(0, Math.min(totale - 1, dette ? dette.at - ANTICIPO_ENTRATA : base + (Number(m.ritardo) || 0))));
    const { frase, elemento, ritardo, dette: _dette, dur, ...resto } = m;
    moduli.push({ ...resto, at, dur: q(Math.min(totale - at, Number(dur) || 2.5)) });
  }

  // schede informative (stile reazione, Blackden 29/10): riquadri di vetro scuro scritti dall'AI con
  // quello che Denis spiega (leggi, dati, contesto), ancorati alla frase in cui ne parla
  const COLORI_SCHEDA = { rosso: '#FF4D4D', blu: '#4DA3FF', verde: '#3DDC84', giallo: '#FFC83D', viola: '#B57BFF' };
  const schede = [];
  for (const k of Array.isArray(regia.schede) ? regia.schede : []) {
    const at = k.frase ? inizioFrase(k.frase) : null;
    if (at == null || !k.titolo) { avvisi.push(`scheda "${String(k.titolo || '').slice(0, 30)}": ${k.frase ? `frase ${k.frase} non usata` : 'senza frase'}, tolta`); continue; }
    const sezioni = (Array.isArray(k.sezioni) ? k.sezioni : []).slice(0, 4)
      .map((x) => ({ titolo: String(x?.titolo || '').slice(0, 60), testo: String(x?.testo || '').slice(0, 260) })).filter((x) => x.titolo || x.testo);
    schede.push({ at: q(at + Math.max(0, Number(k.ritardo) || 0)), dur: q(Math.min(9, Math.max(3, Number(k.dur) || 5))), titolo: String(k.titolo).slice(0, 40),
      colore: COLORI_SCHEDA[String(k.colore || '').toLowerCase()] || COLORI_SCHEDA.blu, sezioni, ...(k.sintesi ? { sintesi: String(k.sintesi).slice(0, 200) } : {}), ...(k.ruolo ? { ruolo: String(k.ruolo) } : {}) });
  }
  schede.sort((a, b) => a.at - b.at);
  for (let i = 1; i < schede.length; i++) if (schede[i - 1].at + schede[i - 1].dur > schede[i].at - 0.3) schede[i - 1].dur = q(Math.max(2, schede[i].at - schede[i - 1].at - 0.3));

  // icone: entrano con bagliore sulla parola in cui Denis nomina l'app o la marca (comune.tsx, Icone).
  // Tutte quelle caricate vanno usate: se l'AI ne salta una, la cerco io nel parlato dal nome del
  // file ("VN.png" → "VN"); se non la trovo la metto comunque, in mezzo alle altre, con un avviso
  const elencoIcone = (analisi.immagini || []).filter((im) => im.icona);
  const icone = [];
  const metti = (im, at, dur = 1.8) => { if (!icone.some((x) => x.file === im.file)) icone.push({ file: im.file, at: q(at), dur: q(dur) }); };
  for (const ic of [...(regia.icone || []), ...iconeDaInserto]) {
    const im = elencoIcone.find((x) => baseNome(x.id) === baseNome(String(ic.icona || '')) || baseNome(x.file) === baseNome(String(ic.icona || '')));
    if (!im) { avvisi.push(`icona ${ic.icona}: non c'è tra le immagini, tolta`); continue; }
    const base = ic.frase ? inizioFrase(ic.frase) : null;
    if (base == null) { avvisi.push(`icona ${im.id}: frase ${ic.frase || '?'} non usata nel montaggio, la rimetto io`); continue; }
    const dette = ic.dette ? trovaDette(String(ic.dette), parole, base) : null;
    metti(im, dette ? Math.max(0, dette.at - 0.15) : base + 0.1);
  }
  const mancanti = elencoIcone.filter((im) => !icone.some((x) => x.file === im.file));
  mancanti.forEach((im, k) => {
    const nome = paroleDi(im.id.replace(/[_-]+/g, ' ')).filter((w) => w.length >= 2 && !/^(img|icona|icon|logo|\d+)$/.test(w));
    const detta = nome.length ? parole.find((w) => nome.includes(paroleDi(w.w)[0])) : null;
    if (detta) { metti(im, Math.max(0, detta.at - 0.15)); return; }
    // logo automatico della libreria (Assets/Loghi) nominato solo in pezzi tagliati: fuori, non a caso a metà
    // video (16/11, Great Vita e Luce per tv: TikTok, Meta, Dell, Audi, Philips «spammati» senza c'entrare)
    if (im.libreria) { avvisi.push(`logo ${im.id}: nominato solo in parti tagliate, tolto`); return; }
    avvisi.push(`icona ${im.id}: non ho capito quando la nomini, l'ho messa a metà video (chiamala come l'app, es. "VN.png")`);
    metti(im, Math.min(totale - 2, (totale * (k + 1)) / (mancanti.length + 1)));
  });
  icone.sort((a, b) => a.at - b.at);
  for (let i = 1; i < icone.length; i++) {
    const p = icone[i - 1];
    if (p.at + p.dur > icone[i].at - 0.1) p.dur = q(Math.max(0.8, icone[i].at - p.at - 0.1));
  }
  // icone di concetto (stile «Elaborato»): quadratino bianco con icona Tabler a «pop» vicino alle mani
  const iconeConcetto = iconeConcettoDa(regia.icone_concetto, { inizio: inizioFrase, trova: (d, b) => trovaDette(d, parole, b), totale, avvisi });
  // scheda da editor: l'icona di concetto non sta mai sopra la finestra
  const schedeEditor = schedeEditorDa(regia.scheda_editor, { inizio: inizioFrase, trova: (d, b) => trovaDette(d, parole, b), totale, avvisi });
  // pagina profilo social: una sola, mai sopra una scheda editor
  const paginaProfilo = schedeEditorDa(regia.pagina_profilo, { inizio: inizioFrase, trova: (d, b) => trovaDette(d, parole, b), totale, avvisi, dur: 2.4, max: 1, nome: 'pagina profilo' })
    .filter((p) => !schedeEditor.some((s) => p.at < s.at + s.dur + 0.5 && p.at + p.dur > s.at - 0.5));
  const occupati = [...schedeEditor, ...paginaProfilo];
  for (let i = iconeConcetto.length - 1; i >= 0; i--) if (occupati.some((s) => iconeConcetto[i].at < s.at + s.dur + 0.3 && iconeConcetto[i].at + iconeConcetto[i].dur > s.at - 0.3)) iconeConcetto.splice(i, 1);

  const flickers = [];
  for (const fl of regia.flickers || []) {
    const i = Number(fl.prima_di) - 1;
    const at = Number.isInteger(i) && inizioVoce[i] != null ? inizioVoce[i] - 0.12 : (typeof fl.at === 'number' ? fl.at : null);
    if (at == null || at < 0 || at > totale) continue;
    flickers.push({ at: q(at), seed: Number(fl.seed) || 3, tear: Boolean(fl.tear) });
  }

  // schermate animate (stile ListaUI, 03/11): cartella "No.N", chat che si scrive, finestra di file,
  // griglia del profilo, scheda di un'app, pillola sopra il volto. Ancorate a una frase come le schede;
  // media = immagini della cartella (id o nome del file), si mostrano come miniature
  // + documentario verticale (16/11, src/SchermateSopra.tsx): terminale, numeri, titolo, repo, immagine; la chat con `risposta`
  // ✨ Ultron 2 (18/11): lista, primadopo, logo, parola (src/SchermateSopra.tsx) e «animazione» (spazio per Ultron, scripts/ultron.mjs)
  const TIPI_SCHERMATA = new Set(['capitolo', 'chat', 'finestra', 'griglia', 'app', 'pillola', 'terminale', 'numeri', 'titolo', 'repo', 'immagine', 'lista', 'primadopo', 'logo', 'parola', 'animazione', 'lineatempo', 'versus']);
  let schermate = [];
  for (const k of Array.isArray(regia.schermate) ? regia.schermate : []) {
    const tipo = String(k?.tipo || '').toLowerCase();
    const at = k?.frase ? inizioFrase(k.frase) : k?.elemento != null ? inizioElemento(k.elemento) : null;
    if (!TIPI_SCHERMATA.has(tipo) || at == null) { avvisi.push(`schermata ${tipo || '?'}: ${TIPI_SCHERMATA.has(tipo) ? 'frase non usata nel montaggio' : 'tipo sconosciuto'}, tolta`); continue; }
    const media = (Array.isArray(k.media) ? k.media : []).map((m) => (analisi.immagini || []).find((x) => !x.icona && (baseNome(x.id) === baseNome(String(m)) || baseNome(x.file) === baseNome(String(m)))))
      .filter(Boolean).slice(0, 9).map((x) => x.file);
    schermate.push({ at: q(Math.min(totale - 0.5, at + Math.max(0, Number(k.ritardo) || 0))), dur: q(Math.min(6, Math.max(1, Number(k.dur) || 2.5))), tipo,
      ...(k.titolo ? { titolo: String(k.titolo).slice(0, 40) } : {}), ...(k.testo ? { testo: String(k.testo).slice(0, 220) } : {}),
      ...(k.risposta ? { risposta: String(k.risposta).slice(0, 260) } : {}),
      ...(tipo === 'animazione' && k.prompt ? { prompt: String(k.prompt).slice(0, 600) } : {}),
      ...(Number.isInteger(Number(k.numero)) && k.numero != null ? { numero: Number(k.numero) } : {}),
      // i comandi del terminale sono più lunghi delle voci di una finestra
      ...(Array.isArray(k.voci) ? { voci: k.voci.slice(0, 8).map((v) => String(v).slice(0, tipo === 'terminale' ? 72 : 28)) } : {}), ...(media.length ? { media } : {}) });
  }
  schermate.sort((a, b) => a.at - b.at);
  for (let i = 1; i < schermate.length; i++) if (schermate[i - 1].at + schermate[i - 1].dur > schermate[i].at - 0.1) schermate[i - 1].dur = q(Math.max(0.8, schermate[i].at - schermate[i - 1].at - 0.1));

  // mattoni del 13/11 (src/Mattoni.tsx): titolo marca/modello, etichette tecniche, invito a commentare
  let titoloProdotto = null;
  const tp = regia.titolo_prodotto;
  if (tp?.marca && tp?.modello) {
    const at = tp.frase ? inizioFrase(tp.frase) : tp.elemento != null ? inizioElemento(tp.elemento) : 0;
    if (at == null) avvisi.push('titolo prodotto: frase non usata nel montaggio, tolto');
    else titoloProdotto = { at: q(Math.max(0, Math.min(totale - 1.5, at + (Number(tp.ritardo) || 0)))), dur: q(Math.min(3.5, Math.max(1.5, Number(tp.dur) || 2.6))),
      marca: String(tp.marca).trim().slice(0, 20), modello: String(tp.modello).trim().slice(0, 24) };
  }
  ({ keywords, schermate, titoloProdotto } = gancioAlZero({ keywords, schermate, titoloProdotto, soggetto: regia.soggetto }));
  // 🗞️ prove visive (documento evidenziato, mappa, grafico): scripts/prove-visive.mjs
  const prove = proveDaSequenza({ sequenza, inizi: inizioVoce, totale, parole, immagini: analisi.immagini || [], keywords, clips });
  avvisi.push(...prove.avvisi);
  // 🎬 cambi d'atto e vuoto prima della frase finale: scripts/hollywood.mjs
  const atti = attiDaRegia(regia.atti, sequenza, inizioVoce, totale, normFrase);
  const vuoto = vuotoFinale(sequenza, inizioVoce, totale);
  const tra = (v, min, max, rip) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : rip);
  const etichette = [];
  for (const e of Array.isArray(regia.etichette) ? regia.etichette.slice(0, 8) : []) {
    const at = e?.frase ? inizioFrase(e.frase) : e?.elemento != null ? inizioElemento(e.elemento) : null;
    if (at == null || !e?.testo) { avvisi.push(`etichetta ${e?.testo || '?'}: ${e?.testo ? 'frase non usata nel montaggio' : 'senza testo'}, tolta`); continue; }
    etichette.push({ at: q(Math.min(totale - 1, at + Math.max(0, Number(e.ritardo) || 0))), dur: q(tra(e.dur, 1.2, 3.2, 2.2)),
      testo: String(e.testo).trim().slice(0, 22), ...(e.sotto ? { sotto: String(e.sotto).trim().slice(0, 30) } : {}),
      x: +tra(e.x, 0.08, 0.92, 0.5).toFixed(3), y: +tra(e.y, 0.15, 0.8, 0.45).toFixed(3) });
  }
  etichette.sort((a, b) => a.at - b.at);
  for (let i = 1; i < etichette.length; i++) if (etichette[i - 1].at + etichette[i - 1].dur > etichette[i].at - 0.1) etichette[i - 1].dur = q(Math.max(0.8, etichette[i].at - etichette[i - 1].at - 0.1));
  const commenta = regia.commenta?.parola ? { parola: String(regia.commenta.parola).trim().toUpperCase().slice(0, 16),
    riga: String(regia.commenta.riga || 'CHE TI MANDO IL LINK').trim().toUpperCase().slice(0, 32), dur: q(tra(regia.commenta.dur, 2, 4, 3)) } : null;

  const sponsorAt = regia.sponsor && regia.sponsorFrase ? inizioFrase(regia.sponsorFrase) ?? 0 : 0;

  // 🙂 titoli di Kal fuori dal viso (topViso; il viso è misurato una volta sulla sorgente, in analizza)
  const pianoViso = { clips, keywords };
  topVisoKal(pianoViso, sorgenti);

  return {
    piano: {
      ...(pianoViso.viso ? { viso: pianoViso.viso } : {}),
      titolo: regia.titolo || analisi.cartella,
      tavola: regia.tavola || 'TAV. NUOVA',
      soggetto: regia.soggetto || String(analisi.cartella).toUpperCase(),
      clips, keywords, flickers,
      // 2/12: quanti zoom sui concetti (dal DNA e dallo stile): pochi | normali | tanti | no
      ...(['pochi', 'normali', 'tanti', 'no'].includes(String(regia.zoom_concetti)) ? { zoomConcetti: regia.zoom_concetti === 'no' ? false : regia.zoom_concetti } : {}),
      ...(icone.length ? { icone } : {}),
      ...(iconeConcetto.length ? { iconeConcetto } : {}),
      ...(schedeEditor.length ? { schedeEditor } : {}),
      ...(paginaProfilo.length ? { paginaProfilo } : {}),
      ...(schede.length ? { schede } : {}),
      ...(schermate.length ? { schermate } : {}),
      ...(moduli.length ? { moduli } : {}),
      ...(titoloProdotto ? { titoloProdotto } : {}),
      ...(etichette.length ? { etichette } : {}),
      ...(atti.length ? { atti } : {}), ...(vuoto ? { vuoto } : {}), ...(prove.documenti.length ? { documenti: prove.documenti } : {}),
      ...(prove.mappe.length ? { mappe: prove.mappe } : {}),
      ...(prove.grafici.length ? { grafici: prove.grafici } : {}),
      ...(commenta ? { commenta } : {}),
      sponsor: regia.sponsor || null,
      sponsorAt,
      note: [regia.note, ...avvisi.map((a) => `⚠️ ${a}`)].filter(Boolean).join(' · '),
      testo: testo.join(' '),
      parole: parole.filter((w) => w.at < totale - 0.05),
      // Motion: le parole chiave di tutto il video (una ogni 2–3 s), non solo dell'apertura
      ...(Array.isArray(regia.enfasi) && regia.enfasi.length ? { enfasi: regia.enfasi.map(String).slice(0, 80) } : {}),
      ...(Array.isArray(regia.enfasi_media) && regia.enfasi_media.length ? { enfasiMedia: regia.enfasi_media.map(String).slice(0, 80) } : {}),
    },
    avvisi,
    card: { mantenute: cardMantenute, tolte: cardTolte },
    durata: totale,
  };
}

// 🎯 Scritte sull'accento (Denis, 30/11: «come montate a mano in DaVinci»). Un montatore fa arrivare il titolo sulla
// sillaba forte della parola che nomina, non a un ritardo fisso dall'inizio della frase. Si cerca, nei 3 s dopo l'ancora
// dell'AI, la parola detta che sta nel titolo (uguale, quasi uguale, o la cifra detta in lettere: «quaranta» per «40»).
// Il titolo parte ANTICIPO_ENTRATA prima: l'entrata con slancio (src/comune.tsx) si chiude proprio sull'accento.
export const ANTICIPO_ENTRATA = 0.12;
const UNITA = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici',
  'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const DECINE = { vent: 20, trent: 30, quarant: 40, cinquant: 50, sessant: 60, settant: 70, ottant: 80, novant: 90 };
export function numeroDetto(w) {
  if (/^\d+$/.test(w)) return Number(w);
  if (UNITA.includes(w)) return UNITA.indexOf(w);
  if (w === 'cento') return 100;
  if (w === 'mille') return 1000;
  const d = Object.keys(DECINE).find((r) => w.startsWith(r));
  if (!d) return null;
  const resto = w.slice(d.length).replace(/^[aei](?=[^aeiou]|$)/, '');
  const u = UNITA.indexOf(resto);
  return !resto ? DECINE[d] : u > 0 && u < 10 ? DECINE[d] + u : null;
}
// dove cade l'accento dentro la parola (0–1): penultima sillaba, l'ultima se finisce con la vocale accentata («città»)
export function frazioneAccento(parola) {
  const w = String(parola).toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  const vocali = [...w.matchAll(/[aeiouàèéìíòóù]+/g)].map((m) => m.index);
  if (!w || !vocali.length) return 0.35;
  const i = /[àèéìíòóù]$/.test(w) ? vocali.length - 1 : Math.max(0, vocali.length - 2);
  const inizio = vocali[i] > 0 && !/[aeiouàèéìíòóù]/.test(w[vocali[i] - 1]) ? vocali[i] - 1 : vocali[i]; // la consonante prima della vocale
  return inizio / w.length;
}
// blackden-v1: UNA sola parola del titolo in oro. Vale solo se è davvero nel titolo (prima parola se l'AI ne manda più d'una).
export function parolaOro(titolo, oro) {
  const p = String(oro || '').trim().split(/\s+/)[0];
  if (!p) return null;
  const n = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}€%$]/gu, '');
  return String(titolo || '').split(/\s+/).some((w) => n(w) === n(p) && n(p)) ? p : null;
}

export function accentoDelTitolo(titolo, parole = [], da = 0) {
  const cerca = paroleDi(titolo).filter((t) => t.length >= 3 || /\d/.test(t));
  if (!cerca.length) return null;
  const vicine = parole.filter((w) => w.at >= da - 0.1 && w.at <= da + 3);
  const uguale = (w) => cerca.some((t) => {
    const n = paroleDi(w.w).join('');
    if (/^\d+$/.test(t)) return numeroDetto(n) === Number(t);
    return n === t || (Math.min(n.length, t.length) >= 5 && distanza(n, t) <= 1);
  });
  const w = vicine.find(uguale);
  return w ? +(w.at + w.dur * frazioneAccento(w.w)).toFixed(3) : null;
}
// 🗣️ «detto»: la scritta usa parole che Denis dice lì (uguali, flesse o quasi uguali; le cifre anche dette in lettere) o il
// nome del prodotto. Basta che lo siano almeno 2 parole piene su 3 (le parole corte non contano)
export function detto(testo, vicine = [], nomi = '') {
  const piene = paroleDi(testo).filter((t) => t.length >= 3 || /\d/.test(t));
  if (!piene.length) return true;
  const dette = vicine.map((w) => paroleDi(w.w).join('')).filter(Boolean);
  const nomiP = new Set(paroleDi(nomi));
  const ok = piene.filter((t) => nomiP.has(t) || (/^\d+$/.test(t)
    ? dette.some((d) => numeroDetto(d) === Number(t))
    : dette.some((d) => d === t || (Math.min(d.length, t.length) >= 5 && (distanza(d, t) <= 1 || d.slice(0, 5) === t.slice(0, 5))))));
  return ok.length / piene.length >= 0.66;
}

// ritmo non a orologio: il titolo esce alla fine di una parola seguita da una pausa (dove respira chi parla), tra 0,8 e
// 1,4 volte la durata scelta; senza pause lì vicino resta com'era
export function finisceSuPausa(at, dur, parole = []) {
  const pause = parole.filter((w, i) => parole[i + 1] && parole[i + 1].at - (w.at + w.dur) >= 0.2).map((w) => w.at + w.dur + 0.08);
  const fine = pause.filter((t) => t >= at + dur * 0.8 && t <= at + dur * 1.4).sort((a, b) => Math.abs(a - at - dur) - Math.abs(b - at - dur))[0];
  return fine ? +(fine - at).toFixed(3) : dur;
}

// 🎣 Gancio a schermo dal fotogramma 0 (Denis, 30/11; Analista: col prezzo subito il salto nei primi 3 s è sceso dal
// 59,9% al 45,8%). Prima il primo titolo arrivava a ~1,5 s, quando Denis diceva la parola. Ora, nell'ordine:
//   1. stili con le schermate sopra la testa: la prima schermata, se parte entro 1,5 s, è il gancio (da 0 s);
//   2. la scritta che l'AI segna `gancio` (la cifra più forte o il prodotto), o la prima se parte entro 3 s, va a 0 s e
//      finisce dove finiva (1,8–3,5 s); segnata ma più avanti nel video: resta lì e a 0 s ne va una copia;
//   3. senza scritte, il nome del prodotto (`soggetto`).
// Schermate e titolo del prodotto che partirebbero durante il gancio aspettano che finisca. Gli stili lo disegnano già
// entrato al fotogramma 0 (`tempiScritta` in src/comune.tsx).
const SCHERMATE_GANCIO = new Set(['titolo', 'numeri', 'parola', 'logo']);
export function gancioAlZero({ keywords = [], schermate = [], titoloProdotto = null, soggetto = '' }) {
  const s0 = schermate[0];
  if (s0 && s0.at <= 1.5 && SCHERMATE_GANCIO.has(s0.tipo)) {
    return { keywords: keywords.filter((k) => !k.gancio), schermate: [{ ...s0, at: 0, dur: q(s0.at + s0.dur), gancio: true }, ...schermate.slice(1)], titoloProdotto };
  }
  const fonte = keywords.find((k) => k.gancio) || (keywords[0]?.at <= 3 ? keywords[0] : null);
  const vicina = fonte && fonte.at <= 3;
  const nome = String(soggetto || '').trim();
  const g = fonte ? { ...fonte, at: 0, dur: q(Math.min(vicina ? 3.5 : 3, Math.max(1.8, vicina ? fonte.at + fonte.dur : fonte.dur))), gancio: true }
    : nome ? { at: 0, dur: 2.2, word: nome, gancio: true } : null;
  if (!g) return { keywords, schermate, titoloProdotto };
  const resto = keywords.filter((k) => !(k === fonte && vicina)).map(({ gancio, ...k }) => k);
  // la scritta dopo, se arriva presto: il gancio resta almeno 1,5 s, poi si accorcia; più presto ancora, è lei che aspetta
  if (resto[0] && resto[0].at < g.dur + 0.05) {
    if (resto[0].at >= 1.55) g.dur = q(resto[0].at - 0.05);
    else resto[0] = { ...resto[0], at: q(g.dur + 0.05) };
  }
  const dopo = (x) => (x && x.at < g.dur ? { ...x, at: q(g.dur + 0.05) } : x);
  const sch = [];
  for (const s of schermate.map((x) => ({ ...dopo(x) }))) {
    const p = sch[sch.length - 1];
    if (p && s.at < p.at + 0.8) continue; // due spinte allo stesso istante: resta la prima
    if (p && p.at + p.dur > s.at - 0.1) p.dur = q(Math.max(0.8, s.at - p.at - 0.1));
    sch.push(s);
  }
  return { keywords: [g, ...resto], schermate: sch, titoloProdotto: dopo(titoloProdotto) };
}

// Segni per l'AI accanto alle frasi (Lark A2, 18/10: la regia apriva su una falsa partenza
// e chiudeva su "Questi top" tagliato):
//   →F009             continua nella F009 senza pausa né punto: vanno prese insieme
//   ripresa meglio in F003  falsa partenza o ripetizione che Denis ridice poco dopo
//   interrotta / finisce a metà  frase lasciata in sospeso
// le parole delle scritte che l'AI ha copiato male dal parlato ("PROMOSTISSIMO" per
// "promossissimo", Giacca autunnale 19/10) si correggono con quelle dette lì vicino; solo
// parole lunghe e quasi uguali, così nomi e marchi corti ("SONY" non diventa "sono") restano
function correggiParole(testo, vicine) {
  const dette = [...new Set(vicine.flatMap((w) => paroleDi(w.w)))];
  return testo.replace(/[\p{L}\p{N}']+/gu, (t) => {
    const n = paroleDi(t).join('');
    if (n.length < 6 || dette.includes(n)) return t;
    const d = dette.map((x) => [x, distanza(n, x)]).filter(([x, k]) => k <= (n.length >= 9 ? 2 : 1) && Math.abs(x.length - n.length) <= 2).sort((a, b) => a[1] - b[1])[0];
    if (!d) return t;
    const giusta = vicine.map((w) => w.w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).find((w) => paroleDi(w).join('') === d[0]) || d[0];
    return t === t.toUpperCase() ? giusta.toUpperCase() : giusta;
  });
}
// le parole di una frase forte (`dette`, copiate dall'AI) sulla timeline: la prima sequenza
// uguale dall'inizio della frase in poi. Basta che tornino quasi tutte (Whisper e l'AI possono
// scrivere diverso "100%" o "AK980,"); tempi = dalla prima all'ultima parola trovata
function trovaDette(dette, parole, da) {
  const cerca = String(dette).split(/\s+/).map((w) => paroleDi(w).join('')).filter(Boolean);
  const vicine = parole.filter((w) => w.at >= da - 0.3 && w.at < da + 30);
  const n = (w) => paroleDi(w.w).join('');
  // uguali, o quasi per le parole lunghe ("numerica" per "numerico")
  const simile = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && distanza(a, b) <= (a.length >= 8 ? 2 : 1));
  for (let i = 0; i < vicine.length && cerca.length; i++) {
    if (!simile(n(vicine[i]), cerca[0])) continue;
    let j = 0, ok = 0;
    while (j < cerca.length && i + j < vicine.length) { if (simile(n(vicine[i + j]), cerca[j])) ok++; j++; }
    if (ok >= Math.max(1, Math.ceil(cerca.length * 0.7))) {
      const ult = vicine[Math.min(vicine.length, i + cerca.length) - 1];
      return { at: vicine[i].at, fine: ult.at + ult.dur };
    }
  }
  return null;
}
function distanza(a, b) {
  let riga = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    for (let j = 1; j <= b.length; j++) nuova[j] = Math.min(riga[j] + 1, nuova[j - 1] + 1, riga[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    riga = nuova;
  }
  return riga[b.length];
}

// fine parola senza \b: con le lettere accentate (però, perché, cioè) \b non scatta mai
// intercalari che in fondo al video lasciano il discorso aperto
export const CODA_FINALE = /(?:^|\s)(quindi|e|ma|cioè|allora|però|insomma|comunque|ok|ecco|praticamente|diciamo)[\s.,!?…]*$/iu;
export const RIMANDO = /^(appunto|però|quindi|anche|ma|perché|poi|infatti|cioè|questo|questa|questi|queste|l'unica|l'unico|invece|allora|comunque)(?![\p{L}\p{N}])/iu;
const finita = (t) => /[.!?…]["»”)]?$/.test(String(t).trim());
// Tagli dentro un pezzo (10/11, mouse Ajazz: «anche se anche completely black», «nel receiver, nel
// ricevitore»): gli inciampi stanno nello stesso respiro, senza pausa, e a blocchi interi non si
// tolgono. L'AI indica da quale parola far partire il pezzo ("da_parola") o fino a quale tenerlo
// ("fino_a"); il taglio cade tra due parole di Whisper. Se le parole non si trovano o resterebbe
// meno di mezzo secondo, il pezzo resta intero.
// 🔇 Un taglio dentro la frase cade solo in un silenzio vero della traccia (15/12, «Insta tresse-s…», «…o in [silenzio] K a 60»): i tempi di Whisper/Groq
// sbagliano anche di 0,3 s e il punto di mezzo tra due parole finiva dentro una parola. `silenzi` = [[da, a]] della sorgente (audio.mjs silenziSorgente);
// cerca il silenzio più vicino a `t` entro `raggio`, dentro [da, a], e dà il suo punto di mezzo; null se non c'è (allora non si taglia).
// Senza `silenzi` (analisi vecchie) ridà `t`: come prima.
export function valleVicina(silenzi, t, { raggio = 0.35, da = -Infinity, a = Infinity, lato = null, respiro = 0.08 } = {}) {
  if (!Array.isArray(silenzi) || !silenzi.length) return t;
  let meglio = null;
  for (const [x, y] of silenzi) {
    const lo = Math.max(x, da), hi = Math.min(y, a);
    if (hi - lo < 0.03) continue;
    const dist = t < lo ? lo - t : t > hi ? t - hi : 0;
    // il silenzio più lungo nella finestra (una chiusura di consonante dentro una parola è breve), a parità il più vicino
    if (dist <= raggio && (!meglio || hi - lo > meglio.hi - meglio.lo + 0.02 || (Math.abs(hi - lo - (meglio.hi - meglio.lo)) <= 0.02 && dist < meglio.dist))) meglio = { dist, lo, hi };
  }
  if (!meglio) return null;
  // lato «inizio»: il pezzo parte vicino alla parola che resta (dopo il silenzio), «fine»: finisce vicino alla parola che resta (prima del silenzio);
  // senza lato il taglio sta dove era, dentro il silenzio. Così un silenzio lungo non entra tutto nel pezzo (15/12, buchi da 1,2 s rimasti)
  const punto = lato === 'inizio' ? meglio.hi - respiro : lato === 'fine' ? meglio.lo + respiro : t;
  return +Math.min(Math.max(punto, meglio.lo + 0.02), meglio.hi - 0.02).toFixed(3);
}

// ✂️ Un silenzio vero (silenzi = [[da, a]] della sorgente) che copre l'inizio o la fine di un pezzo: il pezzo parte appena prima della voce e finisce appena
// dopo (il buco da 2 s dell'hook di Luna Ultra: «uso» di 0,3 s con 2 s di silenzio intorno, il pezzo ne teneva 2,28 e il vecchio minimo di 0,4 s lo lasciava stare).
// Il contrario (15/12, «anche» e «questa» mozzate): un taglio che cade DENTRO la voce, cioè fuori da ogni silenzio, si allarga verso l'esterno fino al
// silenzio più vicino, al massimo 0,5 s e mai oltre `min`/`max` (la fine del pezzo prima e l'inizio di quello dopo nel file). Mai sotto 0,2 s.
export function stringiSuiSilenzi(f, taglio, silenzi, profilo, { apertura = false, chiusura = false, min = -Infinity, max = Infinity } = {}) {
  const attacco = profilo.attacco ?? 0.06, coda = profilo.coda ?? 0.09;
  let ini = f.inizio, fin = taglio ? taglio.t : f.fine;
  for (const [x, y] of silenzi) {
    if (!apertura && x <= ini + 0.05 && y > ini + attacco + 0.1) ini = Math.max(ini, +(y - attacco).toFixed(3));
    if (!chiusura && y >= fin - 0.05 && x < fin - coda - 0.1) fin = Math.min(fin, +(x + coda).toFixed(3));
  }
  const inSilenzio = (t) => silenzi.some(([x, y]) => t >= x - 0.005 && t <= y + 0.005);
  // taglio sulla voce: indietro (inizio) o avanti (fine) fino al silenzio vicino
  if (!apertura && !inSilenzio(ini)) {
    const prima = silenzi.filter(([, y]) => y <= ini && ini - y <= 0.5 && y >= min).at(-1);
    if (prima) ini = Math.max(min, +(prima[1] - attacco).toFixed(3));
  }
  if (!chiusura && !inSilenzio(fin)) {
    const dopo = silenzi.find(([x]) => x >= fin && x - fin <= 0.5 && x <= max);
    if (dopo) fin = Math.min(max, +(dopo[0] + coda).toFixed(3));
  }
  if (fin - ini < 0.2) return { f, taglio };
  return taglio ? { f: { ...f, inizio: ini }, taglio: { ...taglio, t: fin } } : { f: { ...f, inizio: ini, fine: fin }, taglio };
}

export function accorciaFrase(f, it, voce) {
  if (!it?.da_parola && !it?.fino_a && it?.daIdx == null && it?.aIdx == null) return { f };
  const w = paroleFrase(voce, f, null);
  const testo = f.testo.trim().split(/\s+/);
  if (w.length !== testo.length || w.length < 2) return { f, avviso: `${f.id}: taglio dentro la frase non applicato (parole non allineate)` };
  const tok = w.map((x) => paroleDi(x.w).join(''));
  const dove = (frase) => {
    const cerca = paroleDi(frase);
    const out = [];
    if (cerca.length) for (let i = 0; i + cerca.length <= tok.length; i++) if (cerca.every((c, k) => tok[i + k] === c)) out.push(i);
    return { out, n: cerca.length };
  };
  let da = 0, a = w.length - 1;
  if (it.da_parola) {
    const { out } = dove(it.da_parola);
    const i = out.find((x) => x > 0);
    if (i == null) return { f, avviso: `${f.id}: "da_parola" «${it.da_parola}» non trovata, pezzo intero` };
    da = i;
  }
  if (it.fino_a) {
    const { out, n } = dove(it.fino_a);
    const i = out.filter((x) => x + n - 1 < w.length - 1 && x + n - 1 >= da).pop();
    if (i == null) return { f, avviso: `${f.id}: "fino_a" «${it.fino_a}» non trovata, pezzo intero` };
    a = i + n - 1;
  }
  // daIdx / aIdx: indici delle parole decisi dallo script (false partenze), non dall'AI
  if (it.daIdx != null) da = it.daIdx;
  if (it.aIdx != null) a = it.aIdx;
  if (da > a) return { f, avviso: `${f.id}: taglio dentro la frase vuoto, pezzo intero` };
  let inizio = da > 0 ? Math.max(f.inizio, Math.min(w[da].s - 0.03, (w[da - 1].e + w[da].s) / 2)) : f.inizio;
  let fine = a < w.length - 1 ? Math.min(f.fine, Math.max(w[a].s + 0.1, w[a + 1].s - 0.02)) : f.fine;
  // i due tagli cadono in un silenzio vero della traccia; se vicino non ce n'è, il taglio non si fa (mai dove c'è voce)
  if (voce?.silenzi?.length) {
    if (da > 0) { const v = valleVicina(voce.silenzi, inizio, { da: w[da - 1].s, a: w[da].e, lato: 'inizio' }); if (v == null) return { f, avviso: `${f.id}: taglio dentro la frase non applicato (nessun silenzio vero vicino: ci sarebbe voce)` }; inizio = Math.max(f.inizio, v); }
    if (a < w.length - 1) { const v = valleVicina(voce.silenzi, fine, { da: w[a].s, a: w[a + 1].e, lato: 'fine' }); if (v == null) return { f, avviso: `${f.id}: taglio dentro la frase non applicato (nessun silenzio vero vicino: ci sarebbe voce)` }; fine = Math.min(f.fine, v); }
  }
  if (fine - inizio < 0.5) return { f, avviso: `${f.id}: taglio dentro la frase troppo corto, pezzo intero` };
  const tolte = [...testo.slice(0, da), ...testo.slice(a + 1)].join(' ');
  return { f: { ...f, inizio: +inizio.toFixed(3), fine: +fine.toFixed(3), testo: testo.slice(da, a + 1).join(' ') }, avviso: `${f.id}: tolto «${tolte}»` };
}

// ⏸️ Pausa prima del dato (Style Guide 4: «le pause intenzionali prima di un dato forte restano, al massimo 300 ms»).
// Una frase che apre con un numero o un prezzo («novanta euro», «40%») dopo un'altra frase della stessa voce: se tra le
// due parole il montaggio lascia meno di PAUSA_DATO, la frase parte un po' prima sul girato, solo dentro il silenzio vero
// (mai sulla frase che viene prima nel file). Non nel gancio (primi 3 s: zero pause). Le altre pause non si toccano:
// le tiene già strette frasi() in audio.mjs (testa 0,1 + coda 0,2 s), stringerle sui tempi di Whisper mozza le parole.
export const PAUSA_DATO = 0.3;
export function apreConDato(testo) {
  if (/^\s*[€$]?\d/.test(String(testo || ''))) return true;
  // un numero detto nelle prime due parole («novanta euro», «costa trenta»), ma non l'articolo «uno»
  return paroleDi(testo).slice(0, 2).some((w) => w !== 'uno' && numeroDetto(w) != null);
}
export function respiroPrimaDelDato(f, { prima, voce, frasiVoce = [], t = 0 }) {
  if (!prima || t < 3 || prima.f.principale !== f.principale || !apreConDato(f.testo)) return f;
  const ultima = paroleFrase(prima.voce, prima.f, prima.taglio).at(-1);
  const prima1 = paroleFrase(voce, f, null)[0];
  if (!ultima || !prima1) return f;
  const fineUsata = prima.taglio ? prima.taglio.t : prima.f.fine;
  const ora = Math.max(0, fineUsata - ultima.e) + Math.max(0, prima1.s - f.inizio);
  // il girato prima della frase: fino alla fine della frase che la precede nello stesso file
  const limite = frasiVoce.filter((g) => g.principale === f.principale && g.id !== f.id && g.fine <= f.inizio + 0.01).reduce((m, g) => Math.max(m, g.fine), 0);
  const piu = q(Math.min(PAUSA_DATO - ora, f.inizio - limite - 0.05));
  return piu >= 0.04 ? { ...f, inizio: q(f.inizio - piu) } : f;
}

// le parole di Whisper della frase `f` (quelle del suo testo, nello stesso ordine), senza le
// ultime tolte dal taglio sulle ripetizioni. Whisper sbaglia i bordi anche di mezzo secondo
// (Wave3: "5" 0,4 s prima della frase, "pronto" dopo la fine): cerco la sequenza esatta in una
// finestra larga e riporto i tempi dentro la frase, in ordine
function paroleFrase(voce, f, taglio) {
  const fine = taglio ? taglio.t : f.fine;
  const tutte = (voce?.parole || []).filter((w) => w.s >= f.inizio - 1 && w.s < f.fine + 0.6);
  const tok = f.testo.trim().split(/\s+/);
  let da = -1;
  tutte.forEach((w, i) => {
    if (!tok.every((x, k) => String(tutte[i + k]?.w || '').trim() === x)) return;
    if (da < 0 || Math.abs(w.s - f.inizio) < Math.abs(tutte[da].s - f.inizio)) da = i;
  });
  let scelte = da >= 0 ? tutte.slice(da, da + tok.length) : tutte.filter((w) => w.s >= f.inizio - 0.25 && w.s < f.fine);
  if (taglio) scelte = scelte.slice(0, -taglio.parole);
  let prima = f.inizio - 0.06;
  return scelte.map((w) => {
    const s = Math.min(Math.max(w.s, prima + 0.06), fine - 0.12);
    prima = s;
    return { w: String(w.w).trim(), s, e: Math.max(s + 0.05, Math.min(w.e, fine)) };
  });
}

// i bordi della voce di un pezzo allargati ai margini minimi (controlli-video.mjs, margini), contati dalle parole vere di
// Whisper tenute nel pezzo e fermati a metà della pausa verso le parole vicine nel file; mai dentro un'altra frase dello
// stesso file (una coda sussurrata sta nella frase ma non nelle parole di Whisper)
function bordiVoce(f, taglio, voce, frasiVoce, { testa, coda }) {
  const tutte = (voce?.parole || []).filter((w) => Number.isFinite(w.s) && Number.isFinite(w.e)).sort((x, y) => x.s - y.s);
  const pf = paroleFrase(voce, f, taglio);
  if (!pf.length || !tutte.length) return { f, taglio };
  const vicina = (x) => {
    let k = -1;
    tutte.forEach((w, i) => { if (String(w.w).trim() === x.w && (k < 0 || Math.abs(w.s - x.s) < Math.abs(tutte[k].s - x.s))) k = i; });
    return k;
  };
  const iA = vicina(pf[0]), iZ = vicina(pf.at(-1));
  if (iA < 0 || iZ < iA) return { f, taglio };
  const m = margini({ inizio: f.inizio, fine: taglio ? taglio.t : f.fine, prima: tutte[iA], ultima: tutte[iZ], dPrima: tutte[iA - 1]?.e ?? null,
    dDopo: tutte[iZ + 1]?.s ?? null, durata: Number(voce.durata) || Infinity, testa, coda });
  const altre = (frasiVoce || []).filter((g) => g.principale === f.principale && g.id !== f.id);
  const fine0 = taglio ? taglio.t : f.fine;
  const giu = altre.filter((g) => g.fine <= f.inizio + 0.01).reduce((x, g) => Math.max(x, g.fine), -Infinity);
  const su = altre.filter((g) => g.inizio >= fine0 - 0.01).reduce((x, g) => Math.min(x, g.inizio), Infinity);
  m.inizio = Math.max(m.inizio, Math.min(giu, f.inizio));
  m.fine = Math.min(m.fine, Math.max(su, fine0));
  return taglio ? { f: { ...f, inizio: m.inizio }, taglio: { ...taglio, t: m.fine } } : { f: { ...f, inizio: m.inizio, fine: m.fine }, taglio };
}

const paroleDi = (t) => (String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || []);
export function successiva(frasi, f) {
  const g = frasi[frasi.indexOf(f) + 1];
  return g && g.principale === f.principale && !finita(f.testo) && g.inizio - f.fine < 0.8 ? g : null;
}
export function segniFrasi(frasi) {
  const out = new Map();
  frasi.forEach((f, i) => {
    const segni = [];
    const g = successiva(frasi, f);
    if (g) segni.push(`→${g.id}`);
    else if (/(\.\.\.|…)$/.test(f.testo.trim())) segni.push('interrotta');
    else if (!finita(f.testo) && frasi[i + 1]?.principale !== f.principale) segni.push('finisce a metà');
    const tutte = paroleDi(f.testo), a = tutte.filter((w) => w.length >= 3);
    if (a.length >= 3) {
      for (const h of frasi.slice(i + 1, i + 7)) {
        if (h.principale !== f.principale) break;
        const altre = paroleDi(h.testo), b = new Set(altre);
        const stessoInizio = tutte.length >= 4 && tutte.slice(0, 4).join(' ') === altre.slice(0, 4).join(' ');
        if (altre.length >= tutte.length && (stessoInizio || a.filter((w) => b.has(w)).length / a.length >= 0.6)) {
          segni.push(`ripresa meglio in ${h.id}`);
          break;
        }
      }
    }
    if (segni.length) out.set(f.id, segni);
  });
  return out;
}

// Modalità discorso (regola di Denis del 20/10): nella cartella c'è un solo video parlato, un suo
// discorso. Niente regia: tutte le frasi nell'ordine in cui le dice, senza accorciare né riordinare;
// escono solo le pause (le frasi le tagliano già), le false partenze ridette subito dopo (resta la
// ripresa), le esitazioni tra le due ("no aspetta") e le frasi fatte solo di riempitivi ("ehm").
// Restituisce { sequenza: [{ frase }], tolte: [{ id, motivo }] }.
const RIEMPITIVI = new Set(['ehm', 'eh', 'ehh', 'ehmm', 'uhm', 'um', 'mm', 'mmm', 'mh', 'ah', 'boh', 'beh']);
// parole d'attacco che non contano per riconoscere una ripresa ("Allora quando ho…" → "Quando ho…")
const ATTACCHI = new Set(['allora', 'e', 'ed', 'quindi', 'ma', 'cioe', 'dunque', 'poi', 'no', 'ok', 'okay', 'eh', 'ehm', 'beh', 'vabbe']);
const ESITAZIONI = new Set([...RIEMPITIVI, 'no', 'scusa', 'scusate', 'aspetta', 'aspettate', 'rifaccio', 'rifacciamo', 'riprendo', 'ricomincio',
  'allora', 'cioe', 'ok', 'okay', 'vabbe', 'dai', 'niente', 'un', 'attimo', 'momento']);
const senzaAttacco = (ws) => { let k = 0; while (k < ws.length - 1 && ATTACCHI.has(ws[k])) k++; return ws.slice(k); };
const esitazione = (f) => { const ws = paroleDi(f.testo); return ws.length > 0 && ws.every((w) => ESITAZIONI.has(w)); };

// La frase i è un tentativo ridetto subito dopo? Più prudente dei segni per l'AI (qui nessuno
// ricontrolla): la ripresa arriva entro 3 frasi e 8 s, con in mezzo solo il seguito del tentativo
// o esitazioni; comincia con le stesse parole (tolti "allora", "e", "quindi"…), ne contiene quasi
// tutte e non è più corta. Una frase già chiusa col punto esce solo se ridetta quasi uguale e lunga
// uguale ("Ho fatto una scelta. Ho fatto una scelta difficile…" è un crescendo voluto e resta).
// Un tema ripreso più avanti, o una frase ripetuta apposta dopo altro discorso, resta.
// Restituisce l'indice della ripresa o null.
// `forte` (15/12, 6 montaggi con ripetizioni rimaste): finestra più larga (6 frasi, 15 s) e, oltre allo stesso inizio, anche la
// ripresa che riscrive la frase con parole quasi tutte uguali (≥ 80%); resta l'ultima esecuzione, la più completa.
function ripresaNelDiscorso(frasi, i, { forte = false } = {}) {
  const f = frasi[i];
  const a = senzaAttacco(paroleDi(f.testo));
  if (a.length < 2) return null;
  const chiusa = finita(f.testo) && !/(\.\.\.|…)$/.test(f.testo.trim());
  const soglia = chiusa ? 0.85 : 0.6;
  const quante = forte ? 7 : 4, secondi = forte ? 15 : 8;
  for (let k = i + 1; k < Math.min(frasi.length, i + quante); k++) {
    const h = frasi[k];
    if (h.principale !== f.principale || h.inizio - f.fine > secondi) return null;
    const b = senzaAttacco(paroleDi(h.testo));
    const n = Math.min(3, a.length);
    const inH = new Set(b);
    const comuni = a.filter((w) => inH.has(w)).length / a.length;
    if (b.length >= Math.max(n, a.length * 0.8) && (!chiusa || b.length <= a.length * 1.3) && a.slice(0, n).join(' ') === b.slice(0, n).join(' ') && comuni >= soglia) return k;
    // stessa frase riscritta (stesse parole, anche con l'inizio un po' diverso): tentativo da buttare, resta l'ultimo
    if (forte && a.length >= 4 && b.length >= a.length * 0.8 && (!chiusa || b.length <= a.length * 1.3) && comuni >= 0.8) return k;
    if (successiva(frasi, frasi[k - 1]) !== h && !esitazione(h)) return null;
  }
  return null;
}

// «senza tagli»: le frasi di ogni ripresa si allungano fino alla successiva (la prima dall'inizio, l'ultima
// fino alla fine), così messe di fila ridanno il video intero, pause comprese
export function senzaBuchi(analisi) {
  const durata = (id) => analisi.sorgenti.find((s) => s.id === id)?.durata;
  const perRipresa = new Map();
  for (const f of analisi.frasi) perRipresa.set(f.principale, [...(perRipresa.get(f.principale) || []), f]);
  for (const [id, lista] of perRipresa) {
    lista.sort((a, b) => a.inizio - b.inizio);
    lista.forEach((f, i) => {
      f.inizio = i === 0 ? 0 : lista[i - 1].fine;
      f.fine = i === lista.length - 1 ? +(durata(id) || f.fine).toFixed(3) : lista[i + 1].inizio;
    });
  }
  return analisi;
}

// frasi da togliere perché ripetute o false partenze: Map id → { motivo, ripresa } (ripresa = la frase che resta)
export function ripetizioniDelParlato(frasi, { forte = true } = {}) {
  const tolte = new Map();
  frasi.forEach((f, i) => {
    if (tolte.has(f.id)) return;
    const parole = paroleDi(f.testo);
    if (parole.length && parole.every((w) => RIEMPITIVI.has(w))) { tolte.set(f.id, { motivo: 'riempitivo', ripresa: null }); return; }
    const h = ripresaNelDiscorso(frasi, i, { forte });
    if (h == null) return;
    tolte.set(f.id, { motivo: `ripetuta meglio in ${frasi[h].id}`, ripresa: frasi[h].id });
    // in mezzo: il seguito del tentativo (stessa voce, senza punto) e le esitazioni escono con lui
    for (let k = i + 1; k < h; k++) tolte.set(frasi[k].id, { motivo: esitazione(frasi[k]) ? 'esitazione' : `parte della frase ripetuta in ${frasi[h].id}`, ripresa: frasi[h].id });
  });
  // 🪵 monconi (15/12, «…per registrare ma cosa — Una cosa che non ho mai detto»): una frase di 1–3 parole senza punto, subito prima di una frase che
  // ricomincia con la stessa parola (o che finisce su un attacco: «ma», «e», «quindi»), è un avvio buttato: esce, resta la frase nuova
  frasi.forEach((f, i) => {
    const g = frasi[i + 1];
    if (tolte.has(f.id) || !g || g.principale !== f.principale || g.inizio - f.fine > 1.5 || finita(f.testo)) return;
    const a = paroleDi(f.testo), b = paroleDi(g.testo);
    if (!a.length || a.length > 3 || b.length < 3) return;
    const stessoInizio = a[0] === b[0] || (a.length > 1 && a.every((w) => b.slice(0, 4).includes(w)));
    if (stessoInizio || ATTACCHI.has(a[a.length - 1])) tolte.set(f.id, { motivo: `moncone ripreso in ${g.id}`, ripresa: g.id });
  });
  return tolte;
}

export function sequenzaDiscorso(analisi, { tutte = false, forte = false } = {}) {
  const frasi = analisi.frasi;
  const tolte = tutte ? new Map() : new Map([...ripetizioniDelParlato(frasi, { forte })].map(([id, x]) => [id, x.motivo]));
  return {
    sequenza: frasi.filter((f) => !tolte.has(f.id)).map((f) => ({ frase: f.id })),
    tolte: [...tolte.entries()].map(([id, motivo]) => ({ id, motivo })),
  };
}

// Clip "guarda …" (stile reazione, Denis 30/10): Denis dice "ha detto questo" e resta in silenzio a
// guardare; quel silenzio non si taglia e la clip ci suona sopra a volume pieno. Le pause buone sono
// i silenzi di almeno 1,8 s dopo una frase, nella stessa voce, prima della frase seguente.
export const PAUSA_GUARDA = 1.8;
const CUE_GUARDA = /\b(ha detto|dice|diceva|guarda(te)?|senti(te)?|ascolta(te)?|ecco|questo|questa|testuali)\b/i;
export function pauseGuarda(analisi) {
  const out = [];
  for (const f of analisi.frasi) {
    const dopo = analisi.frasi.filter((g) => g.principale === f.principale && g.inizio > f.fine - 0.05).reduce((a, g) => (!a || g.inizio < a.inizio ? g : a), null);
    if (!dopo) continue; // dopo l'ultima frase non è un silenzio "a guardare", è la fine della ripresa
    const pausa = dopo.inizio - f.fine;
    if (pausa >= PAUSA_GUARDA) out.push({ frase: f.id, pausa: +pausa.toFixed(2), cue: CUE_GUARDA.test(String(f.testo).split(/\s+/).slice(-6).join(' ')) });
  }
  return out;
}

// Il materiale in forma compatta per l'AI: sorgenti, fogli provino, frasi.
export function materialePerAI(analisi) {
  const r = [];
  r.push(`# Materiale: ${analisi.cartella}`);
  // le righe "Stile: …" non servono all'AI (lo stile scelto è già nella sezione Grafica) e con un
  // brief.txt diverso dalla scelta fatta nel bot si contraddirebbero
  const brief = String(analisi.brief || '').split('\n').map((x) => x.replace(/^(dal telegram:\s*)?stile\s*:\s*[^.\n]*\.?\s*/i, '$1').trim())
    .filter((x) => x && !/^dal telegram:$/i.test(x)).join('\n');
  r.push(`Brief di Denis: ${brief ? `\n${brief}` : '(nessuno)'}`);
  r.push('', '## Sorgenti');
  const frasiDi = (id) => analisi.frasi.filter((f) => f.principale === id);
  const segni = segniFrasi(analisi.frasi);
  for (const s of analisi.sorgenti) {
    const parti = [`- **${s.id}** · ${s.nomeDispositivo} · ${s.tipo === 'audio' ? 'solo audio' : s.orient === 'v' ? 'verticale' : 'orizzontale'} · ${s.durata.toFixed(1)} s`];
    if (s.principale) parti.push(`VOCE PRINCIPALE (${frasiDi(s.id).length} frasi)`);
    else if (s.sync) {
      const coperte = frasiDi(s.sync.con).filter((f) => offsetCamera(s, f) != null);
      parti.push(coperte.length
        ? `inquadratura sincronizzata con la voce di ${s.sync.con}: usabile come "camera" su ${intervalli(coperte.map((f) => f.id))}`
        : `sincronizzata con ${s.sync.con} ma non copre nessuna frase intera: usala come B-roll`);
    } else if (s.reazione) {
      const pause = s.guarda ? pauseGuarda(analisi) : [];
      parti.push(s.guarda
        ? `CLIP DA GUARDARE IN SILENZIO: Denis la introduce ("ha detto questo") e poi tace guardandola; va SOLO con "guarda": "${s.id}" (e "guarda_da" = secondo di partenza nella clip) sull'elemento della frase subito PRIMA del suo silenzio, mai come "inserto". Silenzi di Denis adatti: ${pause.length ? pause.map((x) => `${x.frase} (${x.pausa} s${x.cue ? ', la frase lo introduce' : ''})`).join(', ') : 'nessuno trovato'}`
        : s.audioClip
        ? 'CLIP DI UN ALTRO CON LA SUA VOCE: solo come "inserto" (con "inserto_da" = il secondo da cui parte il pezzo che vuoi far sentire); la sua voce si sente sotto quella di Denis'
        : 'CLIP DI UN ALTRO: solo come "inserto" (con "inserto_da"), muta; mai "broll" né "camera"');
      if (s.testoClip) parti.push(`cosa dice (secondi nella clip):\n${s.testoClip.split('\n').map((r) => `    ${r}`).join('\n')}`);
    } else if (s.schermo) parti.push('REGISTRAZIONE DELLO SCHERMO: usala come "inserto" (scheda sopra l\'inquadratura) mentre Denis parla di quello che mostra');
    else if (s.soloImmagini) parti.push(`SOLO IMMAGINI (${s.soloImmagini}): usala solo come B-roll muto, la sua voce non entra mai nel montaggio; per usarla scrivi "broll_perche": cosa si vede e la parola della frase che lo giustifica (senza una parola vera della frase viene scartata)`);
    else if (s.tipo === 'video') parti.push(s.parlato ? 'ha parlato non sincronizzabile: usala solo come B-roll'
      : s.audioMuto ? 'audio muto, NON sincronizzata: solo B-roll, e mai nei momenti in cui si vede qualcuno parlare (il labiale non tornerebbe)'
        : 'B-roll (non sincronizzata): mettila sopra la voce con "broll" + "da"');
    // 🦸 Hero Frame (4/12, scripts/hero-frame.mjs): dove la clip è nitida e ferma, e dove no
    if (s.hero) { const h = rigaHero(s.hero, s.durata); if (h) parti.push(h); }
    if (s.tipo === 'video' && !s.principale && !s.sync && fattoreLento(s, analisi.fps || 30) > 1) parti.push(`girata a ${Math.round(s.fps)} fps: puoi usarla al RALLENTATORE con "lento": true (×${fattoreLento(s, analisi.fps || 30).toFixed(1)} più lenta)`);
    if (s.fogli?.length) parti.push(`fogli: ${s.fogli.join(', ')} (un riquadro ogni ${s.passoFogli} s; tempi ${s.sync || s.principale ? 'nel tempo della voce' : 'della clip, da usare in "da"'})`);
    r.push(parti.join(' · '));
  }
  for (const im of analisi.immagini || []) r.push(im.copertina
    ? `- **${im.id}** · COPERTINA del post a cui Denis risponde · va come "inserto" sulla prima frase (l'aggancio)${analisi.foglioImmagini ? ` · foglio: ${analisi.foglioImmagini}` : ''}`
    : im.icona
    ? `- **${im.id}** · ICONA (logo di un'app, di una marca o di un prodotto) · va in \`icone\` sulla parola in cui Denis la nomina, MAI come inserto${im.libreria ? ` · logo di "${im.id}" preso dalla libreria perché lo nomini` : analisi.foglioImmagini ? ` · foglio: ${analisi.foglioImmagini}` : ''}`
    : `- **${im.id}** · immagine ${im.orient === 'v' ? 'verticale' : 'orizzontale'} · solo come "inserto"${analisi.foglioImmagini ? ` · foglio: ${analisi.foglioImmagini}` : ''}`);
  for (const p of analisi.sorgenti.filter((s) => s.principale)) {
    const fr = frasiDi(p.id);
    if (!fr.length) continue;
    r.push('', `## Frasi della voce ${p.id} (inizio in secondi, durata) [segni]`);
    for (const f of fr) {
      const sg = segni.get(f.id);
      r.push(`${f.id} ${f.inizio.toFixed(1)} (${(f.fine - f.inizio).toFixed(1)}s) ${f.testo}${sg ? `  [${sg.join(', ')}]` : ''}`);
    }
  }
  if (!analisi.frasi.length) r.push('', '## Nessun parlato', 'Montaggio solo immagini: la sequenza è fatta solo di elementi "broll".');
  return r.join('\n');
}

function intervalli(ids) {
  const n = ids.map((id) => Number(id.slice(1)));
  const out = [];
  for (let i = 0; i < n.length; i++) {
    let j = i; while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++;
    out.push(i === j ? ids[i] : `${ids[i]}–${ids[j]}`);
    i = j;
  }
  return out.join(', ');
}

// Di cosa parla un'immagine, dal nome del file: "ajazz-aj159-v2-mc-sensore-paw3311" → sensore, paw3311.
// Si tolgono sigle corte, numeri e parole vuote; il confronto con la frase è sulla radice (5 lettere).
const VUOTE_NOME = new Set(['img', 'foto', 'immagine', 'image', 'screenshot', 'schermata', 'copia', 'final', 'finale', 'della', 'dello', 'delle', 'degli', 'dall', 'alto', 'vista', 'nero', 'bianco', 'prodotto']);
const radice = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '').slice(0, 5);
export function paroleChiaveNome(id) {
  return [...new Set(String(id).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !VUOTE_NOME.has(w.toLowerCase())).map(radice))];
}
// 🖼️ Una foto di Denis sta su una frase solo se c'entra (15/12, Denis: «niente 0 card, niente attività fuori contesto»):
//  · vista neutra del prodotto (vista frontale, primo piano, dettaglio, corpo, lente, schermo): va bene su qualunque frase;
//  · mostra un'attività o un veicolo (moto, bici, auto, sub, barca…): solo se quel termine è nella frase o nel brief;
//  · altrimenti il nome deve toccare la frase: una parola in comune, o un accostamento coerente (impermeabile/neve/acqua → immersione, custodia…).
const NEUTRE = /\b(vista|front\w*|primo piano|dettagli\w*|corpo|lent[ei]|schermo|display|retro|lato|laterale)\b/i;
const ATTIVITA = [['moto', /\b(moto|motocicletta|motorcycle|motorbike|scooter)\b/i, /\b(moto|motocicletta|motorcycle|motorbike|scooter)\w*/i],
  ['bici', /\b(bici|bicicletta|bike|ciclismo|mtb)\b/i, /\b(bici|bicicletta|bike|ciclismo|mtb|pedal\w*)/i],
  ['auto', /\b(auto|automobile|macchina|car|cruscotto)\b/i, /\b(auto|automobile|macchina|car|guida|cruscotto)\w*/i],
  ['sub', /\b(sub|subacque\w*|immersione|diving|snorkel)\b/i, /\b(sub|subacque\w*|immersion\w*|diving|snorkel|sott'acqua|acqua|impermeabil\w*|waterproof|neve|sciand\w*|snowboard)\b/i],
  ['barca', /\b(barca|boat|vela|kayak|jet ?ski)\b/i, /\b(barca|boat|vela|kayak|jet ?ski|mare)\b/i],
  ['volo', /\b(drone|volo|parapendio|paracadut\w*|aereo)\b/i, /\b(drone|volo|volare|parapendio|paracadut\w*|aereo)\b/i]];
const ACCOSTAMENTI = [[/\b(impermeabil\w*|waterproof|acqua|pioggia|neve|nuot\w*|mare)\b/i, /\b(immersione|subacque\w*|case|custodia)\b/i],
  [/\b(accessori\w*|supporto|supporti|bastone|invisibile|montare|attacco|impugnatura|grip)\b/i, /\b(accessori\w*|custodia|impugnatura|grip|bundle|kit|bastone)\b/i],
  [/\b(bundle|kit|pacchetto|confezione|scatola|dentro)\b/i, /\b(bundle|kit|accessori\w*|essenziale|confezione)\b/i]];
export function immaginePertinente(nome, testo, { brief = '', comuni = new Set() } = {}) {
  const n = String(nome).replace(/[_]+/g, ' '), t = String(testo || ''), tutto = `${t} ${brief || ''}`;
  // un'attività che nessuno nomina (né la frase né il brief): fuori contesto; se la nomina qualcuno, va bene
  for (const [, inNome, inTesto] of ATTIVITA) if (inNome.test(n)) return inTesto.test(tutto);
  if (NEUTRE.test(n)) return true;
  const chiavi = paroleChiaveNome(nome).filter((k) => !comuni.has(k));
  if (!chiavi.length || votoImmagine(chiavi, t) > 0) return true;
  return ACCOSTAMENTI.some(([dice, mostra]) => dice.test(t) && mostra.test(n));
}
export function votoImmagine(chiavi, testo) {
  const dette = new Set(String(testo).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4).map(radice));
  return chiavi.filter((k) => dette.has(k)).length;
}

// I video e le immagini di Denis nella cartella vanno usati tutti (Beats pokemon, 22/10: "quando
// metto video devono essere usati"). Quelli che l'AI ha lasciato fuori si mettono qui, sparsi sul
// video, su frasi libere (niente B-roll, inserto o stacco già messi, mai la prima né l'ultima) che
// durano non più del video: registrazioni dello schermo, video orizzontali e immagini come
// inserto, i verticali come B-roll sopra la voce
export function usaTuttoIlMateriale(regia, analisi) {
  if (!analisi || !Array.isArray(regia?.sequenza)) return regia;
  const propri = [
    ...analisi.sorgenti.filter((s) => s.tipo === 'video' && !s.principale && !s.sync && !s.stock),
    ...(analisi.immagini || []).filter((im) => !im.icona).map((im) => ({ ...im, immagine: true })),
  ];
  if (!propri.length) return regia;
  const sequenza = regia.sequenza.map((it) => ({ ...it }));
  const citati = new Set();
  for (const it of sequenza) {
    for (const k of ['broll', 'inserto', 'camera', 'guarda']) if (it[k]) citati.add(baseNome(String(it[k])));
    for (const st of [].concat(it.stacco || [])) for (const k of ['broll', 'camera']) if (st?.[k]) citati.add(baseNome(String(st[k])));
  }
  let mancanti = propri.filter((s) => !citati.has(baseNome(s.id)) && !citati.has(baseNome(s.file || '')));
  // clip "guarda" lasciate fuori: sui silenzi liberi, in ordine (prima quelli introdotti da "ha detto…")
  const guarda = mancanti.filter((s) => s.guarda);
  if (guarda.length) {
    const inSeq = new Map(sequenza.map((it, i) => [normFrase(it.frase), i]));
    const libere = pauseGuarda(analisi).filter((x) => inSeq.has(x.frase) && !sequenza[inSeq.get(x.frase)].guarda);
    const scelte = [...libere.filter((x) => x.cue), ...libere.filter((x) => !x.cue)].slice(0, guarda.length)
      .sort((a, b) => inSeq.get(a.frase) - inSeq.get(b.frase));
    scelte.forEach((x, k) => Object.assign(sequenza[inSeq.get(x.frase)], { guarda: guarda[k].id }));
    mancanti = mancanti.filter((s) => !s.guarda || !scelte.some((_, k) => guarda[k] === s));
  }
  if (!mancanti.length) return { ...regia, sequenza };
  const frasi = new Map(analisi.frasi.map((f) => [f.id, f]));
  const durata = (it) => { const f = frasi.get(normFrase(it.frase)); return f ? f.fine - f.inizio : Infinity; };
  const libero = (it, i) => it.frase && i > 0 && i < sequenza.length - 1 && !it.broll && !it.inserto && !it.stock && !it.stacco;
  mancanti.forEach((s, k) => {
    // 1/12 (Denis: «uso selettivo dei file, senza forzare clip inutili»): un video che l'AI ha scartato non si rimette a caso;
    // restano le clip dell'altro creator nello stile reazione e le immagini sulla frase che le nomina (qui sotto)
    if (!s.immagine && !s.reazione) return;
    const obiettivo = Math.round(((k + 1) * sequenza.length) / (mancanti.length + 1));
    let adatti = sequenza.map((it, i) => i).filter((i) => libero(sequenza[i], i) && (s.immagine || durata(sequenza[i]) <= s.durata - 0.1));
    // Le immagini non si spargono più a caso (Ajazz AJ159 V2, 10/11: la scheda delle dimensioni mentre
    // Denis parlava del cavo): entrano solo su una frase che nomina quello che mostrano, e non attaccate
    // a un'altra scheda. Se nessuna frase ne parla restano fuori: meglio una scheda in meno che una fuori posto.
    if (s.immagine) {
      // le parole che stanno in quasi tutti i nomi (marca e modello) non dicono cosa mostra l'immagine
      const tutte = propri.filter((x) => x.immagine).map((x) => paroleChiaveNome(x.id));
      const comuni = new Set(tutte.length >= 3 ? tutte.flat().filter((k, _, a) => a.filter((y) => y === k).length > tutte.length / 2) : []);
      const chiavi = paroleChiaveNome(s.id).filter((k) => !comuni.has(k));
      const voti = new Map(adatti.map((i) => [i, votoImmagine(chiavi, frasi.get(normFrase(sequenza[i].frase))?.testo || '')]));
      const vicina = (i) => Boolean(sequenza[i - 1]?.inserto || sequenza[i + 1]?.inserto);
      const meglio = Math.max(0, ...voti.values());
      adatti = meglio > 0 ? adatti.filter((i) => voti.get(i) === meglio && !vicina(i)) : [];
    }
    if (!adatti.length) return;
    const i = adatti.reduce((a, b) => (Math.abs(b - obiettivo) < Math.abs(a - obiettivo) ? b : a));
    const comeInserto = s.immagine || s.schermo || s.reazione || s.orient === 'h';
    if (comeInserto) Object.assign(sequenza[i], { inserto: s.id, ...(s.immagine ? {} : { inserto_da: 0 }) });
    else Object.assign(sequenza[i], { broll: s.id, da: +Math.max(0, Math.min(0.5, s.durata - durata(sequenza[i]) - 0.1)).toFixed(2) });
    delete sequenza[i].camera;
  });
  return { ...regia, sequenza };
}

// ✏️ Correzione «solo grafica» (3/12, Honor Watch X5i: «solo le scritte» e il video è passato da 23 a 37 s).
// Se Denis chiede di cambiare solo scritte, titoli, card, schermate o sottotitoli, i tagli restano quelli di prima:
// stessa sequenza della regia salvata e stessi tempi delle clip del piano.json salvato; si rifanno solo gli strati grafici.
// Nel dubbio (parla anche di frasi, durata, B-roll, musica…) è una correzione normale.
const GRAFICA = /\b(scritt[ae]|titol[oi]|card|sched[ae]|schermat[ae]|sottotitol[oi]|grafic[ahe]+|testi|font|caratter[ei]|box|etichett[ae]|icon[ae]|logo|keywords?|parol[ae] chiave|emoji|frecc[ei]a|colore delle scritte)\b/i;
const MONTAGGIO = /\b(tagl\w*|durat\w*|dura|second[io]|accorc\w*|allung\w*|fras[ei]|ordine|parlato|b-?roll|clip|ritmo|musica|audio|voce|veloc\w*|zoom|inquadratur\w*|stacc\w*|sequenza|pezz[oi]|finale|inizio|apertura|chiusura|gancio)\b/i;
// «non toccare i tagli», «tieni la musica», «lascia la stessa durata»: chiedono di NON cambiare il montaggio
const NON_TOCCARE = /\b(senza|non|lascia\w*|tieni|mantieni)\s+(toccare\s+|cambiare\s+)?(i |il |la |le |lo |l')?(stess[aoie]\s+)?(tagl\w*|durat\w*|montaggio|parlato|sequenza|ritmo|musica|audio|voce)\b/gi;
export function correzioneSoloGrafica(testo) {
  const t = String(testo || '').replace(NON_TOCCARE, ' ');
  return GRAFICA.test(t) && !MONTAGGIO.test(t);
}

// la regia corretta dall'AI con la sequenza (frasi, camere, B-roll) della regia salvata: le grafiche si ricalcolano
// sulla stessa linea del tempo di prima
export function conSequenzaDi(regia, precedente) {
  const r = { ...regia, sequenza: precedente.sequenza };
  for (const k of ['discorso', 'senzaTagli']) { if (k in precedente) r[k] = precedente[k]; else delete r[k]; }
  return r;
}

// clip del piano.json salvato (già tagliate: seg_NNN.mp4 con sorgente e daSorgente) → stessi tempi sul girato.
// Se la clip nuova allo stesso posto viene dalla stessa ripresa ne tiene il resto (inserto, punch, lento), altrimenti
// riprende la clip salvata senza i dati del taglio
export function bloccaClip(clips, salvate, sorgenti) {
  const perId = new Map((sorgenti || []).map((s) => [s.id, s]));
  return salvate.map((v, i) => {
    const file = v.sorgente != null ? perId.get(v.sorgente)?.file || v.file : v.file;
    const start = v.sorgente != null ? Number(v.daSorgente) : Number(v.start);
    const dur = Number(v.end) - Number(v.start);
    let base = clips[i];
    if (!base || base.file !== file) {
      const { sorgente, daSorgente, anticipo, inserto, ...resto } = v;
      base = resto;
    }
    return { ...base, file, start: +start.toFixed(3), end: +(start + dur).toFixed(3) };
  });
}

// 🎬 chiusura a volto scoperto (Denis 4/12, Gita: «30 DENARI DICHIARATI» a tutto schermo e la battuta finale detta sul nero):
// sull'ultima frase niente card (inserto) e niente schermate, in ogni stile. L'ultima frase = le ultime clip del parlato
// col sonoro di seguito (stessa voce, senza buchi), al massimo gli ultimi 6 s. Una schermata che ci entra si accorcia se ne resta almeno 1 s, se no esce;
// il gancio resta (Denis 2/12). Ritorna quante cose ha tolto o accorciato.
export const ULTIMA_FRASE_MAX = 6;
export function chiusuraScoperta(piano) {
  const clips = piano.clips || [];
  let i = clips.length - 1;
  while (i >= 0 && clips[i].broll) i--;
  if (i < 0) return 0;
  const dur = (c) => c.end - c.start;
  const di = (c, d) => c?.audio && d?.audio && c.audio.file === d.audio.file && Math.abs(c.audio.start + dur(c) - d.audio.start) < 0.05;
  while (i > 0 && !clips[i - 1].broll && di(clips[i - 1], clips[i])) i--;
  // al massimo gli ultimi 6 s («senza tagli»: tutto il sonoro è di seguito e non deve sparire ogni schermata)
  const totale = clips.reduce((t, c) => t + dur(c), 0);
  const da = Math.max(clips.slice(0, i).reduce((t, c) => t + dur(c), 0), totale - ULTIMA_FRASE_MAX);
  let n = 0, t = 0;
  for (const c of clips) { if (t >= da - 0.05 && c.inserto && !c.broll) { delete c.inserto; n++; } t += dur(c); }
  piano.schermate = (piano.schermate || []).flatMap((s) => {
    if (s.gancio || s.at + (s.dur || 3) <= da + 0.05) return [s];
    n++;
    return da - s.at >= 1 ? [{ ...s, dur: +(da - s.at).toFixed(3) }] : [];
  });
  return n;
}

// 🧵 testo_montato ↔ sequenza (Gita 4/12: «Non sono pagati loro, ma è pagato il viaggio» scritta nel testo finale della regia ma
// mancante tra i pezzi, il video passava da «invitati ad Israele» a «Completamente»). Una frase (almeno 3 parole) che il testo
// contiene parola per parola più volte di quante la contengano i pezzi rientra, dopo l'ultimo pezzo detto prima di lei.
// Niente doppioni: una frase già nei pezzi (anche divisa o accorciata) non rientra, una ridetta uguale (F013 = F014) conta una
// volta, una parafrasata non combacia e resta fuori. Modifica `sequenza` e ritorna gli id rimessi.
export function ricuciTesto(sequenza, frasiTutte, testo) {
  if (typeof testo !== 'string' || !testo.trim()) return [];
  const T = paroleDi(testo);
  const quante = (arr, pat) => { let n = 0; for (let i = 0; i + pat.length <= arr.length; i++) if (pat.every((p, k) => arr[i + k] === p)) n++; return n; };
  const perId = new Map(frasiTutte.map((f) => [f.id, f]));
  const fraseDi = (it) => perId.get(normFrase(it.frase));
  const rimesse = [];
  for (const f of [...frasiTutte].sort((a, b) => a.inizio - b.inizio)) {
    const w = paroleDi(f.testo);
    if (w.length < 3 || sequenza.some((it) => fraseDi(it)?.id === f.id)) continue;
    const S = sequenza.flatMap((it) => paroleDi(fraseDi(it)?.testo || ''));
    if (quante(T, w) <= quante(S, w)) continue;
    let dopo = -1;
    sequenza.forEach((it, k) => { const g = fraseDi(it); if (g && g.principale === f.principale && g.inizio < f.inizio) dopo = k; });
    const vicino = sequenza[dopo] || sequenza.find((it) => it.camera);
    sequenza.splice(dopo + 1, 0, { frase: f.id, ...(vicino?.camera ? { camera: vicino.camera } : {}) });
    rimesse.push(f.id);
  }
  return rimesse;
}

// attacco appeso in fondo a un pezzo senza punteggiatura (Gita 4/12, «…invitati ad Israele e ci»): tra le ultime 3 parole una
// congiunzione che apre qualcosa che non arriva. → { fino_a: ultime 2 parole da tenere, tolto } se restano almeno 3 parole, se no null.
// Con la virgola in fondo no: lì il seguito torna (Denis 4/12, «completamente, | vitto e alloggio»)
// con gli accenti: «è» (verbo) non è «e»
const APPESI = new Set(['e', 'ed', 'ma', 'che', 'perché', 'quindi', 'cioè', 'però', 'o', 'oppure', 'poi', 'se', 'quando', 'dove', 'mentre']);
export function chiudiAttacco(testo) {
  const t = String(testo).trim();
  if (/[.,;:!?…]$/.test(t)) return null;
  const w = t.split(/\s+/);
  const k = w.findIndex((x, j) => j >= w.length - 3 && APPESI.has(x.toLowerCase().replace(/[^\p{L}]/gu, '')));
  if (k < 3) return null;
  return { fino_a: w.slice(k - 2, k).join(' '), tolto: w.slice(k).join(' ') };
}
