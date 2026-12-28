// ✨ Ultron (17/11): motion graphic automatiche sul parlato, sopra il video già montato dal Regista.
// 1) trascrive il video montato (Groq, parola per parola);
// 2) Gemini (chiave gratuita prima) sceglie 3–5 momenti dove una grafica alza il livello: il gancio, i numeri
//    detti a voce, le frasi chiave, al massimo un momento «speciale» descritto a parole;
// 3) le grafiche si fanno con i modelli di motion/ (affidabili) e, per lo speciale, con motion-ai (Gemini), tutte
//    con lo sfondo TRASPARENTE e in alto (lontane dal viso e dai sottotitoli);
// 4) ffmpeg le sovrappone sulle parole giuste, con una dissolvenza in uscita. Audio intatto.
// Se qualcosa non va (niente chiavi, AI giù), il video resta com'era: Ultron non deve mai rompere un montaggio.
// Repo pubblico: nel log solo conteggi e tempi, mai testi.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { renderMotion } from './motion.mjs';
import { creaIdea, gemini } from './motion-ai.mjs';
import { registra } from './telemetria.mjs';
import { creaScena, renderScena, prova, FASCIA } from './bdm.mjs';
import { generaSfx, durataSfx } from './sfx-cloud.mjs';
import { tracciaViso, visoNelTempo, postoFascia, postoOrizzontale, ORIZZONTALE } from './viso-zone.mjs';
import { pathToFileURL } from 'node:url';

const log = (...a) => console.log('ultron:', ...a);
// telemetria (11/12, Step 3): secondi spesi in «audio + Groq» e in «Gemini» dell'ultimo giro; regista.mjs li scrive nei tempi. Solo numeri.
export const tempiUltron = {};
export const cronometra = async (nome, fn) => { const t = Date.now(); try { return await fn(); } finally { tempiUltron[nome] = +(((tempiUltron[nome] || 0) + (Date.now() - t) / 1000)).toFixed(1); } };
const DURATE = { numero: 3.2, titolo: 3.8, idea: 3.6 };

function esegui(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${cmd}: ${(r.stderr || '').slice(-400)}`);
  return r.stdout;
}
const durataDi = (f) => Number(esegui('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim()) || 0;
// fotogrammi al secondo del video montato (r_frame_rate, es. «30/1»): gli ingressi delle grafiche e dei loro SFX cadono su un fotogramma
const fpsDi = (f) => { const [a, b] = esegui('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', f]).trim().split('/').map(Number); return a / (b || 1) || 30; };
export const aFotogramma = (t, fps) => +(Math.round(t * fps) / fps).toFixed(3);
const dimensioni = (f) => esegui('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).trim().split(',').map(Number);

async function trascrivi(video, dir) {
  const mp3 = path.join(dir, 'voce.mp3');
  esegui('ffmpeg', ['-y', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', mp3]);
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(mp3)]), 'voce.mp3');
  form.append('model', 'whisper-large-v3');
  form.append('language', 'it');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  form.append('timestamp_granularities[]', 'word');
  const t = Date.now();
  const r = await fetch(process.env.GROQ_URL || 'https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY || ''}` }, body: form, signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`trascrizione: Groq ${r.status}`);
  const j = await r.json();
  registra({ fase: 'ultron', servizio: 'groq', modello: 'whisper-large-v3', ms: Date.now() - t, secondi: j.duration || 0 });
  return { frasi: (j.segments || []).map((g) => ({ a: +g.start.toFixed(2), b: +g.end.toFixed(2), t: String(g.text).trim() })),
    parole: (j.words || []).map((w) => ({ w: String(w.word).trim(), a: +w.start.toFixed(2), b: +w.end.toFixed(2) })) };
}

// «quando serve» (7/12, Denis: motion graphic in tutti gli stili quando serve): lo stile ha già i suoi titoli, quindi
// niente «titolo»; da 0 a 3 momenti, solo dove la grafica dimostra qualcosa (Style Guide 1.2: «non decora»)
export const PROMPT = (frasi, durata, brief, libero = 0, quandoServe = false) => `Sei il motion designer di un creator tech italiano (@itsblackden). Questo è il suo video verticale già montato
(${durata.toFixed(1)} s), con i tempi delle frasi:
${frasi.map((f) => `[${f.a}–${f.b}] ${f.t}`).join('\n')}
${brief ? `\nIndicazioni: ${brief}\n` : ''}
${quandoServe ? `Lo stile del video ha già i suoi titoli e le sue scritte. Scegli da 0 a 3 MOMENTI, SOLO dove una motion graphic sopra il video
(in alto, sopra la testa) DIMOSTRA quello che dice: un numero o un dato, oppure un concetto che si capisce meglio visto. Non decorare:
se non c'è niente che lo meriti, rispondi {"momenti":[]}.
Tipi:` : `Scegli da 3 a 5 MOMENTI in cui una motion graphic sopra il video (in alto, sopra la testa) alza il livello dell'edit.
Tipi:
- "titolo": ${libero ? `le frasi chiave (il gancio è già a schermo fino a ${libero.toFixed(1)} s: nessun momento prima)` : "il GANCIO all'inizio (entro i primi 1,5 s) e le frasi chiave"}. "testo" = 2–6 parole forti prese da quello che dice (non riassunti inventati),
  "sotto" = facoltativo, 2–5 parole.`}
- "numero": SOLO quando dice un numero o un dato (prezzo, ore, percentuale, quantità). "testo" = il numero con l'unità come lo dice («40 ore», «29 €», «3 trucchi»),
  "sotto" = cosa misura in 1–4 parole («di autonomia»).
  "sfx_prompt" = in inglese, 4–12 parole: il micro-effetto sonoro dell'ingresso, secco e pulito («a single dry soft tick, clean digital click»).
- "idea": AL MASSIMO UNA, sul momento più visivo: una piccola animazione che illustra quello di cui parla (un'icona che si trasforma, un processo, un confronto).
  "prompt" = descrizione in italiano dell'animazione (oggetti, movimenti, colori), niente testo lungo dentro. Niente loghi di marchi.
  "sfx_prompt" = in inglese, 4–12 parole: un micro-effetto sonoro cinematografico pulito e non invasivo, coerente con come entra
  l'animazione («subtle low cinematic sub whoosh with soft metallic tail»). Niente musica, niente voci.
Regole: "at" = il secondo in cui inizia la parola giusta (dentro la sua frase). Almeno 5 s tra un momento e l'altro. Mai negli ultimi 2 s.
Non inventare dati che non dice. Testi in italiano, maiuscola solo all'inizio.
Rispondi SOLO con JSON: {"momenti":[${quandoServe ? '' : '{"at":0.4,"tipo":"titolo","testo":"…","sotto":"…"},'}{"at":7.2,"tipo":"numero","testo":"…","sotto":"…","sfx_prompt":"…"},{"at":15.1,"tipo":"idea","prompt":"…","sfx_prompt":"…"}]}`;

// tiene i momenti sensati: tempi dentro il video, distanza minima, un solo «idea», testi corti
// `libero`: fine del gancio del render (30/11), che sta in alto come le grafiche: prima di lì niente
// `quandoServe`: niente «titolo» e al massimo 3; `occupati`: [inizio, fine] delle grafiche dello stile (parola grande,
// schede, icone), che stanno in alto come queste: lì niente («una cosa alla volta», Style Guide 1.2)
export function pulisciMomenti(momenti, durata, libero = 0, { quandoServe = false, occupati = [] } = {}) {
  const ok = [];
  let idee = 0;
  for (const m of [...(momenti || [])].filter((x) => x && Number.isFinite(+x.at) && +x.at >= libero).sort((a, b) => a.at - b.at)) {
    const tipo = ['titolo', 'numero', 'idea'].includes(m.tipo) ? m.tipo : null;
    if (!tipo || (quandoServe && tipo === 'titolo')) continue;
    const at = Math.max(0.2, +(+m.at).toFixed(2)), dur = DURATE[tipo];
    if (at + dur > durata - 0.3) continue;
    if (occupati.some(([a, b]) => at < b + 0.3 && at + dur > a - 0.3)) continue;
    if (ok.length && at < ok[ok.length - 1].at + ok[ok.length - 1].dur + 0.3) continue;
    // SFX solo per numeri e idee: titoli muti (Style Guide 5.5, Denis 7/12)
    const sfx = tipo !== 'titolo' && String(m.sfx_prompt || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const conSfx = sfx ? { sfx_prompt: sfx } : {};
    if (tipo === 'idea') { if (idee++ || !String(m.prompt || '').trim()) continue; ok.push({ tipo, at, dur, prompt: String(m.prompt).slice(0, 600), ...conSfx }); continue; }
    const testo = String(m.testo || '').replace(/\s+/g, ' ').trim();
    if (!testo || (tipo === 'numero' && !/\d/.test(testo))) continue;
    ok.push({ tipo, at, dur, testo: testo.slice(0, tipo === 'titolo' ? 50 : 20), sotto: String(m.sotto || '').replace(/\s+/g, ' ').trim().slice(0, 36), ...conSfx });
  }
  return ok.slice(0, quandoServe ? 3 : 5);
}

// sovrappone le clip trasparenti: ognuna parte al suo «at» e sfuma negli ultimi 0,35 s
export function filtroSovrapposizioni(momenti, w, h) {
  const parti = [];
  let prima = '0:v';
  momenti.forEach((m, i) => {
    const fine = +(m.at + m.dur).toFixed(2);
    // le scene Black Den Motion sono una fascia (es. 1080×700): larghezza del video, in alto; le altre a schermo intero
    // m.posto (zone.json): fascia rimpicciolita e centrata tra la zona sicura e la testa
    const f = m.fascia, p = m.posto;
    const sw = p ? p.sw : w, sh = p ? p.sh : f ? Math.round((w * f.h) / f.w / 2) * 2 : h, x = p ? p.x : 0, y = p ? p.y : f ? Math.round((f.y * w) / f.w) : 0;
    parti.push(`[${i + 1}:v]scale=${sw}:${sh},setpts=PTS-STARTPTS+${m.at}/TB,fade=t=in:st=${m.at}:d=0.12:alpha=1,fade=t=out:st=${(fine - 0.35).toFixed(2)}:d=0.35:alpha=1[o${i}]`);
    parti.push(`[${prima}][o${i}]overlay=x=${x}:y=${y}:eof_action=pass:enable='between(t,${m.at},${fine})'[v${i}]`);
    prima = `v${i}`;
  });
  return { filtro: parti.join(';'), uscita: `[${prima}]` };
}

// i suoni delle scene (wav) sotto la voce: ognuno parte al suo «at», volume basso, la voce non si tocca
export function filtroSuoni(suoni, primoIngresso, volume = 0.32) {
  if (!suoni.length) return null;
  const parti = suoni.map((s, i) => `[${primoIngresso + i}:a]aresample=48000,adelay=${Math.round(s.at * 1000)}:all=1,volume=${s.volume ?? volume}[s${i}]`);
  parti.push(`[0:a]aresample=48000[voce];[voce]${suoni.map((_, i) => `[s${i}]`).join('')}amix=inputs=${suoni.length + 1}:duration=first:normalize=0[a]`);
  return parti.join(';');
}

// ✨ Ultron 2 (18/11): con le schermate sopra la testa la regia mette già le motion graphic nel render e lascia
// degli spazi «animazione» ({at, dur, prompt, testo}): qui Claude scrive l'animazione e la si sovrappone lì.
// Se non riesce, al suo posto va la scritta di riserva (modello «titolo»): lo spazio non resta mai vuoto.
export function spaziValidi(spazi, durata, massimo = 3) {
  return (spazi || []).filter((x) => x && Number.isFinite(+x.at) && +x.at >= 0 && +x.at < durata - 1 && (x.prompt || x.testo || x.scena))
    .map((x) => ({ at: +(+x.at).toFixed(2), dur: +Math.min(x.scena ? 8 : 4.5, Math.max(1.5, +x.dur || 3.5), durata - 0.2 - x.at).toFixed(2), prompt: String(x.prompt || '').slice(0, 600), testo: String(x.testo || '').slice(0, 40),
      ...(x.scena ? { scena: String(x.scena), dati: x.dati || {} } : {}),
      ...(x.modello ? { modello: x.modello, sotto: String(x.sotto || '').slice(0, 36) } : {}),
      ...(x.sfx_prompt ? { sfx_prompt: String(x.sfx_prompt).slice(0, 200) } : {}) }))
    // le scene fatte a mano (anche le 10 voci di una classifica) restano tutte; le altre animazioni al massimo 3 (5 dai momenti di Ultron)
    .filter((x, i, a) => x.scena || a.slice(0, i).filter((y) => !y.scena).length < massimo);
}

// 6/12 (Denis: «qualsiasi stile chieda motion graphics deve usare three»): nel verticale i momenti scelti sul parlato
// (titolo, numero, idea) diventano scene 3D di Black Den Motion; se una non riesce, al suo posto il modello 2D di prima
export function momentiInSpazi(momenti) {
  const cita = (t) => `«${String(t).replace(/[«»]/g, '')}»`;
  return momenti.map((m) => {
    const sfx = m.sfx_prompt ? { sfx_prompt: m.sfx_prompt } : {};
    if (m.tipo === 'idea') return { at: m.at, dur: m.dur, prompt: m.prompt, ...sfx };
    const sotto = m.sotto ? `, e sotto più piccolo ${cita(m.sotto)}` : '';
    const prompt = m.tipo === 'numero'
      ? `Dato in 3D: il numero ${cita(m.testo)} sale con un contatore (testo HTML esatto, non cambiarlo)${sotto}. Dietro, un oggetto 3D che fa sentire il dato (barre o grafico che crescono, un simbolo con spessore), entra veloce e resta vivo.`
      : `Titolo in 3D: il testo esatto ${cita(m.testo)} in HTML grande e nitido${sotto}. Dietro, un elemento 3D che lo accompagna (una scheda, una forma o un simbolo con spessore): entra pulito con un leggero push-in e una scala con easing, poi resta vivo con una micro-parallasse o un riflesso di luce che scorre sul materiale; niente rotazioni, niente testo nel 3D.`;
    return { at: m.at, dur: m.dur, prompt, testo: m.testo, sotto: m.sotto || '', modello: m.tipo, ...sfx };
  });
}
// i loghi veri e le foto del video (public/media/img_*): la scena usa quelli, mai loghi disegnati a memoria
function loghiDelVideo() {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public', 'media');
  try {
    // loghi (img_logo_*) e foto del prodotto/screenshot (img_*): prima i loghi
    const tutte = fs.readdirSync(dir).filter((f) => /^img_.+\.(png|svg|jpe?g|webp)$/i.test(f));
    return [...tutte.filter((f) => f.startsWith('img_logo_')), ...tutte.filter((f) => !f.startsWith('img_logo_'))].slice(0, 12).map((f) => ({ nome: f, file: path.join(dir, f) }));
  } catch { return []; }
}

// da dove si prende il fotogramma al secondo t del montaggio: il video montato, oppure (22/12, mentre i pezzi renderizzano e il video
// non c'è ancora) la sorgente della clip che sta lì, portata alla misura del video. clips: [{ da, a, file, start, lento, colore }]
const quadroDaVideo = (video) => (t) => ({ file: video, t, vf: '' });
export const quadroDaClip = (clips, w, h) => (t) => {
  const c = clips.find((x) => t < x.a) || clips.at(-1);
  return { file: c.file, t: c.start + Math.min(t - c.da, c.a - c.da) / (c.lento || 1), vf: `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},${c.colore ? `${c.colore},` : ''}` };
};

// fotogrammi del video nella fascia, ai tempi della prova: Claude giudica l'animazione sopra il video vero
function sfondiFascia(quadro, m, dir, i, w, formato = 'verticale') {
  const f = FASCIA.verticale, y = Math.round((f.y * w) / f.w), hh = Math.round((w * f.h) / f.w);
  // orizzontale: il riquadro va accanto alla testa; per la revisione basta il lato destro del video, alla sua misura
  const k = w / ORIZZONTALE.w, lato = Math.round(FASCIA.orizzontale.w * k), ritaglio = formato === 'orizzontale'
    ? `crop=${lato}:${lato}:${w - lato - Math.round(ORIZZONTALE.margine * k)}:${Math.round(ORIZZONTALE.y0 * k)},scale=${FASCIA.orizzontale.w}:${FASCIA.orizzontale.h}`
    : `crop=${w}:${hh}:0:${y},scale=${f.w}:${f.h}`;
  return [0.12, 0.28, 0.45, 0.62, 0.8, 0.94].map((k, j) => {
    const out = path.join(dir, `sf${i}-${j}.jpg`);
    const q = quadro(m.at + m.dur * k);
    const r = spawnSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(+q.t.toFixed(2)), '-i', q.file, '-frames:v', '1', '-vf', `${q.vf}${ritaglio}`, out]);
    return r.status === 0 ? out : null;
  });
}

// 🔊 suoni delle grafiche (7/12, Denis): i titoli restano muti (Style Guide 5.5); dove Gemini ha scritto `sfx_prompt`
// (numeri e idee) l'SFX di ElevenLabs prende il posto del suono della scena; se non arriva resta quello della scena, o niente.
// Livello: −16 dB, che col ducking sotto la voce (6–8 dB, scripts/mix-finale.mjs) arriva intorno ai −22 dB della Style Guide.
export const LIVELLO_SFX = +(10 ** (-16 / 20)).toFixed(3);
export async function suoniGrafiche(fatti, { genera = generaSfx, log: scrivi = log } = {}) {
  let nuovi = 0;
  for (const m of fatti) {
    if (/^titolo/.test(m.tipo)) { delete m.wav; continue; }
    if (!m.sfx_prompt) continue;
    const s = await genera({ prompt: m.sfx_prompt, durata: durataSfx(Math.min(m.dur * 0.6, 2.5)), log: scrivi });
    if (s) { m.wav = s.file; m.volume = LIVELLO_SFX; m.sfx = 'elevenlabs'; nuovi++; }
  }
  return nuovi;
}

// le animazioni degli spazi: clip trasparenti in `dir`, coi loro suoni. Il video montato non serve (solo `quadro` per lo sfondo della revisione)
async function creaAnimazioni({ spazi, dir, durata, fps, w, formato, quadro, scrittore = gemini, massimo = 3 }) {
  const fatti = [];
  for (const [i, m0] of spaziValidi(spazi, durata, massimo).entries()) {
    // ingresso sul fotogramma esatto: la grafica e il suo SFX partono insieme
    const m = { ...m0, at: aFotogramma(m0.at, fps) };
    const clip = path.join(dir, `a${i}.mov`);
    const prima = fatti.length;
    try {
      // 0) scena fatta a mano (motion/scene, «Animazione: <nome>» nel brief): si prova e si renderizza così com'è
      if (m.scena) {
        const { codiceScena, intestazione } = await import('./scene-mano.mjs');
        const media = loghiDelVideo();
        // DATI: quello che la scena deve sapere del video (nome del prodotto, foto vere disponibili in assets/)
        const dati = { ...(m.dati || {}), foto: media.filter((x) => !x.nome.startsWith('img_logo_') && /\.(jpe?g|png|webp)$/i.test(x.nome)).map((x) => `assets/${x.nome}`), loghi: media.filter((x) => x.nome.startsWith('img_logo_')).map((x) => `assets/${x.nome}`) };
        const sorgente = codiceScena(m.scena);
        if (!sorgente) throw new Error(`scena ${m.scena} non trovata`);
        if (intestazione(sorgente).serve === 'foto' && !dati.foto.length) { log(`scena ${m.scena} saltata: nella cartella non c'è una foto del prodotto`); continue; }
        const codice = `const DATI = ${JSON.stringify(dati).replace(/</g, '\\u003c')};\n${sorgente}`;
        const opz = { ...FASCIA.verticale, dur: m.dur };
        const p = await prova(codice, opz, media);
        fs.rmSync(p.dir, { recursive: true, force: true });
        if (p.errore && /errore JavaScript|vuota/.test(p.errore)) throw new Error(`scena ${m.scena}: ${p.errore.slice(0, 120)}`);
        const r = await renderScena({ codice, opz, media, uscita: clip });
        fatti.push({ tipo: 'animazione', at: m.at, dur: m.dur, clip, fascia: opz, wav: r.wav, motore: 'mano' });
        log(`scena fatta a mano ${m.scena}: ${m.dur} s, ${r.suoni} suoni`);
        continue;
      }
      if (!m.prompt) throw new Error('senza descrizione');
      // 1) Black Den Motion: preset provati, 3D vero, effetti sonori, prova in Chrome e revisione di Claude
      if (process.env.ULTRON_BDM !== '0') {
        try {
          const media = loghiDelVideo();
          const scena = await cronometra('scrittura 3D', () => creaScena({ prompt: m.prompt, dur: m.dur, formato, media, sfondi: sfondiFascia(quadro, m, dir, i, w, formato), gemini: scrittore }));
          const r = await cronometra('render 3D', () => renderScena({ ...scena, media, uscita: clip }));
          fatti.push({ tipo: m.modello ? `${m.modello} 3D` : 'animazione', at: m.at, dur: m.dur, clip, fascia: scena.opz, wav: r.wav, motore: 'bdm' });
          continue;
        } catch (e) { log(`animazione ${i + 1}: Black Den Motion non riuscito (${e.message.slice(0, 100)}), provo il motore di prima`); }
      }
      // 2) il motore di prima: per titoli e numeri il loro modello, per il resto l'HTML scritto da zero
      if (m.modello) {
        await renderMotion({ modello: m.modello, testi: { testo: m.testo, sotto: m.sotto }, formato, uscita: clip, alfa: true });
        fatti.push({ tipo: m.modello, at: m.at, dur: Math.min(m.dur, DURATE[m.modello]), clip });
        continue;
      }
      const idea = await creaIdea({ prompt: `${m.prompt} (durata ${m.dur} secondi, nella fascia alta sopra la testa)`, formato, trasparente: true, tentativi: 3, revisione: false, ai: 'claude' });
      await renderMotion({ modello: 'idea', formato, uscita: clip, html: idea.html, alfa: true });
      fatti.push({ tipo: 'animazione', at: m.at, dur: m.dur, clip });
    } catch (e) {
      log(`animazione ${i + 1} non riuscita (${e.message.slice(0, 100)}): metto la scritta di riserva`);
      if (!m.testo) continue;
      try {
        const riserva = m.modello || 'titolo';
        await renderMotion({ modello: riserva, testi: { testo: m.testo, sotto: m.sotto }, formato, uscita: clip, alfa: true });
        fatti.push({ tipo: riserva, at: m.at, dur: Math.min(m.dur, DURATE[riserva]), clip });
      } catch (e2) { log(`anche la riserva è saltata: ${e2.message.slice(0, 100)}`); }
    } finally { if (fatti.length > prima && m.sfx_prompt) fatti[fatti.length - 1].sfx_prompt = m.sfx_prompt; }
  }
  return fatti;
}

// sopra il video montato: posto lontano dal viso, suoni e sovrapposizione
async function montaAnimazioni({ fatti, video, uscita, dir, durata, w, h, formato, t0, sfxUscita }) {
  if (!fatti.length) return null;
  // zone.json (tassative): le fasce stanno tra il bordo alto della zona sicura e la testa di Denis, mai sopra la faccia
  if (fatti.some((m) => m.fascia)) {
    const punti = tracciaViso(video, dir);
    log(punti ? `viso trovato: le animazioni stanno ${formato === 'orizzontale' ? 'accanto alla' : 'sopra la'} testa` : `viso non trovato: suppongo la testa ${formato === 'orizzontale' ? 'al centro' : 'a 560 px'}`);
    const posto = formato === 'orizzontale' ? postoOrizzontale : postoFascia;
    for (const m of fatti.filter((x) => x.fascia)) {
      m.posto = posto({ viso: punti ? visoNelTempo(punti, m.at, m.dur, w, h) : null, w, h, f: m.fascia });
      if (!m.posto) { log(`animazione a ${m.at} s tolta: ${formato === 'orizzontale' ? 'accanto alla testa' : 'sopra la testa'} non c'è spazio senza coprire la faccia`); m.via = true; continue; }
      log(`animazione a ${m.at} s ${{ sopra: 'sopra la testa', accanto: 'accanto alla testa', petto: 'sul petto' }[m.posto.posto]}, al ${Math.round(m.posto.scala * 100)}%`);
    }
    fatti = fatti.filter((m) => !m.via);
    if (!fatti.length) return null;
  }
  const nuovi = await suoniGrafiche(fatti);
  const { filtro, uscita: v } = filtroSovrapposizioni(fatti, w, h);
  const conAudio = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', video], { encoding: 'utf8' }).stdout.trim() !== '';
  const suoni = conAudio ? fatti.filter((m) => m.wav) : [];
  // con `sfxUscita` gli SFX vanno in una traccia a parte (silenzio lungo quanto il video): il mix finale li abbassa sotto la
  // voce insieme alla musica. Senza, si mixano nel video come prima
  if (sfxUscita) {
    fs.rmSync(sfxUscita, { force: true });
    const fx = filtroSuoni(suoni, 1);
    if (fx) esegui('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${durata}`, ...suoni.flatMap((m) => ['-i', m.wav]), '-filter_complex', fx, '-map', '[a]', '-c:a', 'pcm_s16le', sfxUscita]);
  }
  const fa = sfxUscita ? null : filtroSuoni(suoni, fatti.length + 1);
  const tmp = path.join(dir, 'ultron.mp4');
  esegui('ffmpeg', ['-y', '-v', 'error', '-i', video, ...fatti.flatMap((m) => ['-i', m.clip]), ...suoni.flatMap((m) => ['-i', m.wav]),
    '-filter_complex', fa ? `${filtro};${fa}` : filtro, '-map', v, '-map', fa ? '[a]' : '0:a?',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', ...(fa ? ['-c:a', 'aac', '-b:a', '256k'] : ['-c:a', 'copy']), '-movflags', '+faststart', tmp]);
  fs.copyFileSync(tmp, uscita || video);
  log(`fatto: ${fatti.length} animazioni negli spazi (${fatti.filter((m) => m.motore === 'bdm').length} Black Den Motion, ${suoni.length} con suoni, ${nuovi} da ElevenLabs) in ${Math.round((Date.now() - t0) / 1000)} s`);
  return fatti.map(({ clip, wav, fascia, ...m }) => m);
}

async function scegliMomenti({ frasi, durata, brief, libero, quandoServe, occupati }) {
  const { testo } = await cronometra('Gemini', () => gemini([{ text: PROMPT(frasi, durata, brief, libero, quandoServe) }], 'Rispondi solo con JSON valido.', true));
  const momenti = pulisciMomenti(JSON.parse(testo.replace(/^```(?:json)?|```$/g, '')).momenti, durata, libero, { quandoServe, occupati });
  log(`${momenti.length} momenti (${momenti.map((m) => m.tipo).join(', ')})`);
  return momenti;
}

// ⏱️ 22/12: la parte lunga (momenti e scene 3D, 3–6 minuti) senza il video montato, mentre le altre macchine renderizzano i pezzi
// (scripts/ultron-prima.mjs). Le frasi sono quelle del piano, coi tempi finali: niente trascrizione. Ridà { formato, fatti } per `pronte` di ultron()
export async function preparaUltron({ dir, frasi, clips, durata, fps, w, h, brief = '', spazi = null, scrittore, libero = 0, quandoServe = false, occupati = [] }) {
  const formato = w > h ? 'orizzontale' : 'verticale';
  const comuni = { dir, durata, fps, w, formato, quadro: quadroDaClip(clips, w, h), scrittore };
  if (Array.isArray(spazi)) return { formato, fatti: await creaAnimazioni({ ...comuni, spazi }) };
  const momenti = await scegliMomenti({ frasi, durata, brief, libero, quandoServe, occupati });
  return { formato, fatti: await creaAnimazioni({ ...comuni, spazi: momentiInSpazi(momenti), massimo: quandoServe ? 3 : 5 }) };
}

// sfxUscita: file .wav dove scrivere la traccia degli SFX (per il mix finale con ducking); se non serve, gli SFX vanno nel video
// pronte: quello che ha già fatto preparaUltron (null = si fa tutto qui)
export async function ultron({ video, uscita, brief = '', spazi = null, scrittore, libero = 0, quandoServe = false, occupati = [], sfxUscita, pronte = null }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-'));
  const t0 = Date.now();
  try {
    const durata = durataDi(video), [w, h] = dimensioni(video);
    const formato = w > h ? 'orizzontale' : 'verticale';
    const monta = (fatti) => montaAnimazioni({ fatti, video, uscita, dir, durata, w, h, formato, t0, sfxUscita });
    if (pronte?.formato === formato) return await monta(pronte.fatti);
    const comuni = { dir, durata, fps: fpsDi(video), w, formato, quadro: quadroDaVideo(video), scrittore };
    if (Array.isArray(spazi)) return await monta(await creaAnimazioni({ ...comuni, spazi }));
    const { frasi } = await cronometra('audio+Groq', () => trascrivi(video, dir));
    if (!frasi.length) { log('nessun parlato: niente grafiche'); return null; }
    const momenti = await scegliMomenti({ frasi, durata, brief, libero, quandoServe, occupati });
    if (!momenti.length) return null;
    // tutto in 3D (Black Den Motion sopra la testa nel verticale, accanto nell'orizzontale); ULTRON_BDM=0 torna ai modelli 2D
    if (process.env.ULTRON_BDM !== '0') return await monta(await creaAnimazioni({ ...comuni, spazi: momentiInSpazi(momenti), massimo: quandoServe ? 3 : 5 }));
    const fatti = [];
    for (const [i, m] of momenti.entries()) {
      const clip = path.join(dir, `m${i}.mov`);
      try {
        if (m.tipo === 'idea') {
          const idea = await creaIdea({ prompt: `${m.prompt} (durata ${m.dur} secondi)`, formato, trasparente: true, tentativi: 2, revisione: false });
          await renderMotion({ modello: 'idea', formato, uscita: clip, html: idea.html, alfa: true });
        } else {
          await renderMotion({ modello: m.tipo, testi: { testo: m.testo, sotto: m.sotto }, formato, uscita: clip, alfa: true });
        }
        fatti.push({ ...m, clip });
      } catch (e) { log(`momento ${i + 1} (${m.tipo}) saltato: ${e.message.slice(0, 120)}`); }
    }
    if (!fatti.length) return null;
    const { filtro, uscita: v } = filtroSovrapposizioni(fatti, w, h);
    const tmp = path.join(dir, 'ultron.mp4');
    esegui('ffmpeg', ['-y', '-v', 'error', '-i', video, ...fatti.flatMap((m) => ['-i', m.clip]), '-filter_complex', filtro, '-map', v, '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', tmp]);
    fs.copyFileSync(tmp, uscita || video);
    log(`fatto: ${fatti.length} grafiche in ${Math.round((Date.now() - t0) / 1000)} s`);
    return fatti.map(({ clip, ...m }) => m);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [video, uscita, risposta] = process.argv.slice(2);
  // --prepara <richiesta.json> <risposta.json>: preparaUltron in un processo a parte (scripts/ultron-prima.mjs)
  if (video === '--prepara') {
    try {
      const pronte = await preparaUltron({ ...JSON.parse(fs.readFileSync(uscita, 'utf8')), dir: path.dirname(risposta) });
      fs.writeFileSync(risposta, JSON.stringify({ ...pronte, tempi: tempiUltron }));
      process.exit(0);
    } catch (e) { console.error(`ultron: ${e.message}`); process.exit(1); }
  }
  try { console.log(JSON.stringify(await ultron({ video, uscita, brief: process.env.BRIEF || '' }))); } catch (e) { console.error(`ultron: ${e.message}`); process.exit(1); }
}
