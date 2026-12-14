import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, continueRender, delayRender, Easing, interpolate, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { aMano, Ambiente, ANTICIPO_GANCIO, visoPerTitolo, Clips, Luci, f, Inserti, Ritagli, schedeInserti, Sfx, Sottolineatura, SuoniScritte, slancio, tempiScritta, usaFps, via, volumeSfx, Icone, MusicaSotto, mentoSottotitoli } from './comune';
import { IconeConcetto } from './iconeConcetto';
import { PaginaProfiloFondo, ScalaVideo, SchedaEditorFondo } from './schedaEditor';
import { AloneEPuntini, MosaicoSagoma, TessereVetro } from './tessere';
import { SchermateSopra, VeliSchermate } from './SchermateSopra';
import { ProveVisive } from './ProveVisive';
import { ColpiAtto, Obiettivo, Profondita } from './Hollywood';
import { LuceAnamorfica } from './LuceAnamorfica';
import { fineMusica } from './volumi';
import { gruppiParole } from './Cinematico';
import { durataTotale, FontStile, GraficaStile, Keyword, Piano, Posizione, W } from './piano';
import { clamp, DEBOLI, dentro, norm, OMBRA, pulisci, RACCORDO, SICURA, stileFont, larghezzaTesto } from './testo';
import { BlocchiMotion, blocchiParlato, Cartello, CornicePellicola, Firma, Fumi, Pellicole, tagliFumo } from './Motion';
import { BlocchiUltra, quotaGlobale, Sfocature } from './Ultra';
import { InsertiReazione, SchedeInfo } from './Reazione';
import { Beat } from './Beat';
import { Mattoni } from './Mattoni';
import { topInZona, ZONA } from './zone';
import { paroleAccese, posaGancio } from './gancio';
import { Box, fondoSottotitoli, topLontanoDalViso, visoTra } from './viso';

// Stile "su misura": tutta la grafica arriva da Drive (Stili/<nome>/stile.txt, letto da
// scripts/stile-su-misura.mjs) dentro piano.grafica. Nessun codice per uno stile nuovo.
// Ordine dei livelli: clip → scritte grandi → persona ritagliata (le scritte passano dietro) →
// inserti → sottotitoli e titoli.

const BASE: GraficaStile = {
  nome: 'Su misura', apertura: 'normale', fontApertura: { famiglia: 'Sofia Sans Extra Condensed', peso: 900 }, coloreApertura: '#FFD86B',
  sottotitoli: 'frase', fontSottotitoli: { famiglia: 'Sofia Sans', peso: 600 }, coloreSottotitoli: '#FFFFFF', maiuscolo: false,
  posizione: 'basso', dimensione: 56, titoli: true, fontTitoli: { famiglia: 'Sofia Sans Extra Condensed', peso: 900 }, coloreTitoli: '#FFFFFF',
  accento: '#F5B041', posTitoli: 'alto', tipoTitoli: 'titoli', fontCorsivo: { famiglia: 'Playfair Display', peso: 400, corsivo: true },
  dietro: false, look: 'naturale', biancoNero: 'no', vignetta: 0.2, sfx: true, musica: null,
};
const LOOK: Record<GraficaStile['look'], string | undefined> = {
  naturale: undefined,
  caldo: 'contrast(1.03) saturate(1.08) sepia(0.1)',
  freddo: 'contrast(1.04) saturate(0.95) hue-rotate(-6deg)',
  'bianco e nero': 'grayscale(1) contrast(1.08)',
  teal: undefined, // LUT teal e arancio già applicata in ffmpeg
  'chiaro caldo': undefined, // in ffmpeg: volto ben esposto e luce calda (regista.mjs)
  'caldo naturale': undefined, // in ffmpeg (documentario verticale, 16/11)
};
// basso: sopra la descrizione e i pulsanti di TikTok (zona sicura, testo.ts)
const Y: Record<Posizione, number> = { alto: 420, centro: 1060, basso: 1320 };
// sottotitoli: contorno scuro stretto in più, leggibili anche sui B-roll chiari (tasti lilla, cielo)
const OMBRA_SOTTO = '0 0 2px rgba(0,0,0,0.75), 0 2px 8px rgba(0,0,0,0.55), 0 3px 16px rgba(0,0,0,0.45)';

// carica i font dello stile prima del primo fotogramma: file messi in asset/ (copiati in
// public/stili/…) oppure Google Fonts per nome. Se un font non arriva si va avanti col ripiego.
export function useFont(fonts: FontStile[]) {
  const [attesa] = useState(() => delayRender('font dello stile'));
  useEffect(() => {
    const unici = [...new Map(fonts.map((ft) => [`${ft.famiglia}|${ft.peso}|${ft.corsivo}|${ft.file || ''}`, ft])).values()];
    const carica = async (ft: FontStile) => {
      const stile = ft.corsivo ? 'italic' : 'normal';
      if (ft.file) {
        const face = new FontFace(ft.famiglia, `url(${staticFile(ft.file)})`, { weight: String(ft.peso), style: stile });
        document.fonts.add(await face.load());
        return;
      }
      const nome = encodeURIComponent(ft.famiglia).replace(/%20/g, '+');
      const varianti = ft.corsivo
        ? [`${nome}:ital,wght@1,${ft.peso}`, `${nome}:ital@1`, nome]
        : [`${nome}:wght@${ft.peso}`, nome];
      for (const v of varianti) {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = `https://fonts.googleapis.com/css2?family=${v}&display=block`;
        const ok = await new Promise<boolean>((fatto) => { l.onload = () => fatto(true); l.onerror = () => fatto(false); document.head.appendChild(l); });
        if (ok) break; // variante non disponibile: riprovo più semplice
      }
      await document.fonts.load(`${stile} ${ft.peso} 40px "${ft.famiglia}"`);
    };
    const limite = new Promise((fatto) => setTimeout(fatto, 15000));
    Promise.race([Promise.allSettled(unici.map(carica)), limite]).finally(() => continueRender(attesa));
  }, []);
}

type Pezzo = { at: number; fine: number; testo: string };

// sottotitoli a frasi brevi: 2–5 parole, si va a capo su pause e punteggiatura. Quando si va a
// capo solo per lunghezza, una parola "debole" in fondo (articolo, preposizione, congiunzione) passa
// alla riga dopo: "una tastiera 100% quindi col | pad numerico" → "…quindi | col pad numerico" (DEBOLI in testo.ts)
function frasiBrevi(parole: Piano['parole'] = [], maxParole = 5, maxCar = 28): Pezzo[] {
  type P = { w: string; at: number; fine: number };
  const out: Pezzo[] = [];
  const chiudi = (ws: P[]) => { if (ws.length) out.push({ at: ws[0].at, fine: ws[ws.length - 1].fine, testo: ws.map((x) => x.w).join(' ') }); };
  let cur: P[] = [];
  parole.forEach((p, i) => {
    const prima = parole[i - 1];
    const stacco = prima && (p.at - (prima.at + prima.dur) > 0.35 || /[.,;:!?…]$/.test(prima.w));
    const lungo = cur.length >= maxParole || cur.map((x) => x.w).join(' ').length + p.w.length + 1 > maxCar;
    if (cur.length && (stacco || lungo)) {
      let resto: P[] = [];
      while (!stacco && cur.length > 1 && DEBOLI.has(norm(cur[cur.length - 1].w))) resto.unshift(cur.pop() as P);
      chiudi(cur);
      cur = resto;
    }
    cur.push({ w: pulisci(p.w), at: p.at, fine: p.at + p.dur });
  });
  chiudi(cur);
  out.forEach((g, k) => { const dopo = out[k + 1]; g.fine = dopo && dopo.at - g.fine < 0.5 ? dopo.at : g.fine + 0.25; });
  return out.filter((g) => g.testo.trim());
}

const caratteri = (testo: string, g: GraficaStile) => (g.maiuscolo ? testo.toUpperCase() : g.minuscolo ? testo.toLowerCase() : testo);

const Sottotitolo: React.FC<{ testo: string; len: number; g: GraficaStile; mento?: number | null }> = ({ testo, len, g, mento = null }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 5); // 30/11: curva con slancio
  const esce = interpolate(fr, [len - 2, len], [1, 0], clamp);
  const t = caratteri(testo, g);
  const fs = dentro(t, g.fontSottotitoli, Math.min(g.dimensione, SICURA.larghezza / Math.max(1, t.length * 0.52)));
  // 7/12 (Denis): in basso e al centro la riga sta nella fascia bassa sotto il mento (src/viso.ts fondoSottotitoli); in alto resta dello stile
  const top = g.posizione === 'alto' ? Y.alto - fs * 0.6 : fondoSottotitoli(fs * 1.2, mento, ZONA) - fs * 1.2;
  return (
    <AbsoluteFill>
      <div style={{
        position: 'absolute', top, left: SICURA.lato, right: SICURA.lato, textAlign: 'center',
        ...stileFont(g.fontSottotitoli), fontSize: fs, lineHeight: 1.2,
        color: g.coloreSottotitoli, textShadow: OMBRA_SOTTO, opacity: Math.min(1, entra * 3, esce), transform: `translateY(${(1 - entra) * 14}px)`,
      }}>
        {t}
      </div>
    </AbsoluteFill>
  );
};

// ---------- scritte a due livelli ----------
// righe "piccole" in corsivo (le parole di raccordo) e righe "grandi" (le parole chiave) che
// entrano parola per parola con una sfocatura che si scioglie ed escono sfocandosi
type Riga = { tipo: 'piccolo' | 'grande'; parole: { w: string; da: number }[] };
type Blocco = { at: number; fine: number; righe: Riga[] };

function righeDi(parole: { w: string; at: number }[], enfasi: Set<string>, inizio: number): Riga[] {
  const righe: Riga[] = [];
  for (const p of parole) {
    const n = norm(p.w);
    const grande = enfasi.size ? enfasi.has(n) : !RACCORDO.has(n) && (n.length >= 5 || /\d/.test(n));
    const tipo: Riga['tipo'] = grande ? 'grande' : 'piccolo';
    const ultima = righe[righe.length - 1];
    const testo = (ultima?.parole.map((x) => x.w).join(' ').length || 0) + p.w.length;
    if (ultima && ultima.tipo === tipo && testo <= (tipo === 'grande' ? 12 : 22)) ultima.parole.push({ w: pulisci(p.w), da: p.at - inizio });
    else righe.push({ tipo, parole: [{ w: pulisci(p.w), da: p.at - inizio }] });
  }
  return righe;
}

// fine dell'apertura: la prima frase (fino al primo punto) se sta in 5 s, altrimenti l'ultima
// virgola o pausa entro 5 s, mai a metà frase ("…giubbotto e questo qui me", Giacca autunnale
// 19/10); almeno 1,5 s. Stessa regola in ritagliPersona (scripts/regista.mjs)
export function fineApertura(parole: Piano['parole'] = []): number {
  const fineFrase = parole.find((p) => /[.!?]$/.test(p.w));
  if (fineFrase && fineFrase.at + fineFrase.dur <= 5) return Math.max(1.5, fineFrase.at + fineFrase.dur);
  const pause = parole.filter((p, i) => p.at + p.dur <= 5 && p.at + p.dur >= 1.5 && (/[,;:.!?]$/.test(p.w) || (parole[i + 1] && parole[i + 1].at - (p.at + p.dur) > 0.35)));
  return pause.length ? pause[pause.length - 1].at + pause[pause.length - 1].dur : 5;
}

// l'apertura: si va a un blocco nuovo a ogni pausa o virgola, o dopo 7 parole
export function blocchiApertura(parole: Piano['parole'] = [], enfasi: string[] = []): Blocco[] {
  if (!parole.length) return [];
  const limite = fineApertura(parole);
  const usate = parole.filter((p) => p.at < limite);
  // l'AI può dare enfasi di più parole ("SPACE ONE"): conta ogni parola (Space One, 25/10)
  const enf = new Set(enfasi.flatMap((e) => String(e).split(/\s+/)).filter(Boolean).map(norm));
  const gruppi: { at: number; fine: number; parole: { w: string; at: number }[] }[] = [];
  usate.forEach((p, i) => {
    const prima = usate[i - 1];
    const stacco = prima && (p.at - (prima.at + prima.dur) > 0.4 || /[,;:]$/.test(prima.w));
    const cur = gruppi[gruppi.length - 1];
    if (!cur || stacco || cur.parole.length >= 7) gruppi.push({ at: p.at, fine: p.at + p.dur, parole: [{ w: p.w, at: p.at }] });
    else { cur.parole.push({ w: p.w, at: p.at }); cur.fine = p.at + p.dur; }
  });
  return gruppi.map((g, k) => ({ at: g.at, fine: gruppi[k + 1] ? gruppi[k + 1].at : Math.max(g.fine + 0.4, limite), righe: righeDi(g.parole, enf, g.at) }));
}

// con le scritte dietro alla persona il blocco scende all'altezza di testa e spalle (come negli
// esempi del Narrativo); senza, resta nel terzo alto
const ScrittaDueLivelli: React.FC<{ righe: Riga[]; len: number; g: GraficaStile; top?: number }> = ({ righe, len, g, top }) => {
  top = topInZona(top ?? (g.dietro ? 420 : 240), 320);
  const fr = useCurrentFrame();
  const esce = via(fr, len, 5);
  const lungaGrande = Math.max(1, ...righe.filter((r) => r.tipo === 'grande').map((r) => r.parole.map((x) => x.w).join(' ').length));
  // stima a 0,5 em a lettera, poi la misura vera nel font: "SOUNDCORE" in Oswald 700 usciva dai
  // bordi (Space One, 25/10). Le righe grandi stanno sempre nella larghezza sicura di TikTok
  const stima = Math.max(110, Math.min(250, 940 / (lungaGrande * 0.5)));
  const misure = righe.filter((r) => r.tipo === 'grande').map((r) => {
    const testo = r.parole.map((x) => x.w.toUpperCase()).join(' ');
    const l = larghezzaTesto(testo, g.fontApertura, stima);
    return l === null ? null : l + stima * 0.18 * r.parole.length;
  });
  const piu = Math.max(0, ...misure.map((l) => l ?? 0));
  const fsGrande = piu > SICURA.larghezza ? Math.floor(stima * SICURA.larghezza / piu) : stima;
  const vistaGrande = righe.findIndex((r) => r.tipo === 'grande');
  return (
    <AbsoluteFill style={{ opacity: 1 - esce, transform: `translateY(${-esce * 22}px)` }}>
      {/* il blocco è largo quanto le parole grandi: il corsivo parte dal loro bordo sinistro
          (o finisce sul destro, sotto), non dal bordo dello schermo (Giacca autunnale, 19/10) */}
      <div style={{ position: 'absolute', top, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
      <div style={{ display: 'inline-flex', flexDirection: 'column', maxWidth: SICURA.larghezza, color: g.coloreApertura, textShadow: '0 6px 30px rgba(0,0,0,0.3)' }}>
        {righe.map((r, i) => (
          <div key={i} style={r.tipo === 'grande'
            ? { ...stileFont(g.fontApertura), fontSize: fsGrande, lineHeight: 0.92, letterSpacing: '-0.01em', textAlign: 'center', textTransform: 'uppercase' }
            // il corsivo è sottile: un'ombra più stretta lo stacca dal cielo chiaro
            : { ...stileFont(g.fontCorsivo), fontSize: 64, lineHeight: 1.15, whiteSpace: 'nowrap', textAlign: vistaGrande >= 0 && i > vistaGrande ? 'right' : 'left', marginBottom: 6,
              textShadow: '0 2px 12px rgba(0,0,0,0.55), 0 1px 3px rgba(0,0,0,0.45)' }}>
            {r.parole.map((p, j) => {
              const da = f(p.da);
              // slancio al posto della sfocatura (30/11): la parola sale veloce e si posa
              const v = slancio(fr, da, r.tipo === 'grande' ? 10 : 8);
              return (
                <span key={j} style={{ display: 'inline-block', marginRight: r.tipo === 'grande' ? '0.18em' : '0.28em', opacity: Math.min(1, v * 3),
                  transform: `translateY(${(1 - v) * (r.tipo === 'grande' ? 44 : 20)}px) scale(${r.tipo === 'grande' ? 1.05 - 0.05 * v : 1})` }}>
                  {p.w}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      </div>
    </AbsoluteFill>
  );
};

// frase forte dell'AI: tag = corsivo che introduce, word = parole enormi, note = coda in corsivo
// ritmo non a orologio (30/11, prima 0,15 + 0,12 s a parola e la coda sempre a 0,45): ogni parola arriva dopo la precedente
// con un tempo che cresce con la lunghezza di quella, come se la si dicesse; la parola grande è sull'accento (subito)
const inFila = (parole: string[], da: number) => {
  let t = da;
  return parole.map((w) => { const x = { w, da: +t.toFixed(3) }; t += 0.05 + 0.025 * w.length; return x; });
};
const righeFrase = (k: Keyword): Riga[] => {
  const grandi = inFila(k.word.split(/\s+/), k.tag ? 0.06 : 0);
  const ultima = grandi[grandi.length - 1];
  return [
    ...(k.tag ? [{ tipo: 'piccolo' as const, parole: inFila(k.tag.split(/\s+/), 0) }] : []),
    { tipo: 'grande', parole: grandi },
    ...(k.note ? [{ tipo: 'piccolo' as const, parole: inFila(k.note.replace(/^\/\/\s*/, '').split(/\s+/), ultima.da + 0.1 + 0.02 * ultima.w.length) }] : []),
  ];
};

// 🎣 gancio in alto a sinistra (10/12, dati Instagram di Denis, Style Guide 3.4 ter): enorme, MAIUSCOLO, bianco grassetto,
// una parola arancione (es. «LA GOD MODE DI *CLAUDE*»); righe da ~11 lettere, allineate a sinistra, mai sopra la faccia
const GancioSinistra: React.FC<{ k: Keyword; len: number; g: GraficaStile; viso?: Box | null }> = ({ k, len, g, viso }) => {
  const fr = useCurrentFrame();
  const esce = via(fr, len, 6);
  const parole = k.word.toUpperCase().split(/\s+/).filter(Boolean);
  const accese = paroleAccese(parole);
  // 10/12 (Rick): sempre in alto; se la faccia lascia poco spazio, meno righe e più piccolo; sotto il mento solo se sopra non ci sta
  const posa = posaGancio(parole.join(' '), viso ?? null, (r, max) => dentro(r, g.fontTitoli, Math.min(max, SICURA.larghezza / Math.max(1, r.length * 0.5))),
    { y0: Math.max(250, ZONA.sicura.y0 + 10) });
  if (!posa) return null;
  const { fs, top } = posa;
  const righe = posa.righe.map((r) => r.split(' '));
  let n = 0;
  const indici = righe.map((r) => r.map(() => n++));
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', top, left: SICURA.lato, right: SICURA.lato, textAlign: 'left', color: g.coloreTitoli, textShadow: OMBRA,
        ...stileFont(g.fontTitoli), fontSize: fs, lineHeight: 0.95, letterSpacing: '-0.02em' }}>
        {righe.map((r, i) => {
          const v = slancio(fr, i * 3, 10);
          return (
            <div key={i} style={{ opacity: Math.min(1, v * 3) * (1 - esce), transform: `translateY(${(1 - v) * 40 - esce * 16}px)` }}>
              {r.map((w, j) => <span key={j} style={{ color: accese.has(indici[i][j]) ? g.accento : undefined }}>{(j ? ' ' : '') + w.replace(/\*/g, '')}</span>)}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const Titolo: React.FC<{ k: Keyword; len: number; g: GraficaStile; viso?: Box | null }> = ({ k, len, g, viso }) => {
  const fr = useCurrentFrame();
  if (k.gancio && g.gancioSinistra) return <GancioSinistra k={k} len={len} g={g} viso={viso} />;
  // come il Cinematico (30/11): la parola grande per prima, con slancio; etichetta e nota dopo, secondo la loro lunghezza
  const esce = via(fr, len, 6);
  const pezzo = (da: number, corsa: number) => {
    const v = slancio(fr, da, 10);
    return { opacity: Math.min(1, v * 3) * (1 - esce), transform: `translateY(${(1 - v) * corsa - esce * 16}px)` };
  };
  const deriva = aMano(k.word); // 1/12: posato a occhio, non al centro esatto
  const nota = (k.note || '').replace(/^\/\/\s*/, '');
  const fs = dentro(k.word, g.fontTitoli, Math.max(72, Math.min(124, SICURA.larghezza / Math.max(1, k.word.length * 0.66))));
  // zone.json (tassative): anche il «top» scelto dall'AI resta dentro la zona sicura (alto ~ etichetta + parola + nota)
  const alto = fs * 1.15 + (k.tag ? 50 : 0) + 60;
  // col viso misurato (1/12) mai sopra la faccia: sopra la testa o sotto il mento
  const top = topLontanoDalViso(viso ?? null, topInZona(k.top ?? (g.posTitoli === 'alto' ? 380 : g.posTitoli === 'centro' ? 820 : 1250), alto), alto, ZONA);
  if (top == null) return null; // 4/12: né sopra la testa né sotto il mento c'è posto: meglio nessuna scritta che sulla faccia
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', top, left: SICURA.lato, right: SICURA.lato, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', color: g.coloreTitoli, textShadow: OMBRA,
        transform: `translateX(${deriva.dx}px) rotate(${deriva.rot}deg) scale(${deriva.scala})` }}>
        {k.tag ? <div style={{ ...stileFont(g.fontSottotitoli), fontWeight: 500, fontSize: 40, ...pezzo(2 + Math.min(3, Math.round(k.tag.length / 6)), 16) }}>{k.tag}</div> : null}
        <div style={{ ...stileFont(g.fontTitoli), fontSize: fs, lineHeight: 0.98, letterSpacing: '-0.04em', ...pezzo(0, 46) }}>{k.word}</div>
        {k.gancio ? <Sottolineatura larghezza={Math.min(900, fs * 0.5 * k.word.length)} colore={g.accento} /> : null}
        {nota ? <div style={{ ...stileFont(g.fontSottotitoli), fontWeight: 600, fontSize: 48, color: g.accento, marginTop: 4, ...pezzo(3 + Math.min(6, Math.round(nota.length / 4)), 24) }}>{nota}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- frasi forti dette, parola per parola (Esplicativo, 20/10) ----------
// dagli esempi di Denis (reel tech americani): le frasi che reggono il video escono enormi al
// centro, una parola alla volta mentre le dice, minuscole e con la punteggiatura; il resto del
// parlato resta piccolo in basso. La parola entra con un piccolo scatto (da 82% a 100%)
const Y_GRANDE: Record<Posizione, number> = { alto: 560, centro: 980, basso: 1300 };
// righe di al massimo ~12 caratteri (le etichette sui B-roll muti: "wireless e bluetooth")
function righeEtichetta(t: string, max = 12): string[] {
  const righe: string[] = [];
  for (const p of t.split(/\s+/).filter(Boolean)) {
    const ultima = righe[righe.length - 1];
    if (ultima && ultima.length + 1 + p.length <= max) righe[righe.length - 1] = `${ultima} ${p}`;
    else righe.push(p);
  }
  return righe.slice(0, 3);
}
const ParolaGrande: React.FC<{ testo: string; len: number; ultima: boolean; g: GraficaStile }> = ({ testo, len, ultima, g }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 6); // 30/11: si posa stringendosi, senza il rimbalzo del «pop»
  const esce = ultima ? interpolate(fr, [len - 3, len], [1, 0], clamp) : 1;
  const deriva = aMano(testo, 0.8);
  const righe = righeEtichetta(caratteri(testo, g));
  // ~0,62 em a lettera nel Montserrat ExtraBold minuscolo: la riga non esce mai dai bordi
  const stimaFs = Math.min(150, SICURA.larghezza / Math.max(1, Math.max(...righe.map((r) => r.length)) * 0.62));
  const fs = Math.min(...righe.map((r) => dentro(r, g.fontTitoli, stimaFs)));
  return (
    <AbsoluteFill>
      <div style={{
        position: 'absolute', top: Y_GRANDE[g.posTitoli] - fs * (0.6 + 0.5 * (righe.length - 1)), left: SICURA.lato, right: SICURA.lato, textAlign: 'center',
        ...stileFont(g.fontTitoli), fontSize: fs, lineHeight: 1.0, letterSpacing: '-0.02em', color: g.coloreTitoli,
        textShadow: '0 6px 24px rgba(0,0,0,0.42), 0 2px 5px rgba(0,0,0,0.35)',
        opacity: Math.min(1, entra * 3) * esce, transform: `translateX(${deriva.dx}px) rotate(${deriva.rot}deg) scale(${(1.08 - 0.08 * entra) * deriva.scala})`,
      }}>
        {righe.map((r, i) => <div key={i} style={{ whiteSpace: 'nowrap' }}>{r}</div>)}
      </div>
    </AbsoluteFill>
  );
};

// le parole dette dentro ogni frase forte, a gruppi come i sottotitoli (le parole di 1–2
// lettere vanno con la successiva), ognuna fino alla successiva e l'ultima fino alla fine
function paroleGrandi(parole: Piano['parole'] = [], frasi: Keyword[] = []) {
  return frasi.flatMap((k) => {
    const dentro = parole.filter((p) => p.at >= k.at - 0.05 && p.at < k.at + k.dur);
    // sui B-roll senza voce la scritta dell'AI, tutta insieme: un'etichetta di cosa si vede
    // (980, 20/10: "knob volume" e "wireless e bluetooth" sulla carrellata finale non uscivano)
    if (!dentro.length) return k.word.trim() ? [{ at: k.at, fine: k.at + k.dur, testo: k.word.trim(), ultima: true }] : [];
    const gruppi = gruppiParole(dentro, [], true);
    return gruppi.map((x, i) => ({ ...x, fine: i === gruppi.length - 1 ? Math.max(x.fine, k.at + k.dur) : gruppi[i + 1].at, ultima: i === gruppi.length - 1 }));
  });
}

// inizio "prima e dopo" (12K Quality, 19/10): per un attimo l'immagine piatta, come esce dalla
// camera in I-Log, poi una linea di luce la attraversa e dietro resta il colore finale
const PIATTO = 'saturate(0.18) contrast(0.6) brightness(1.25) sepia(0.06)';
const RIVELA = { inizio: 14, fine: 40 };
const Rivela: React.FC<{ piano: Piano }> = ({ piano }) => {
  const fr = useCurrentFrame();
  const p = interpolate(fr, [RIVELA.inizio, RIVELA.fine], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${p * 100}%)` }}>
        <Clips piano={piano} fondo="#0B0B0B" filtro={PIATTO} muto />
      </AbsoluteFill>
      {p > 0 && p < 1 ? <div style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${p * 100}% - 2px)`, width: 4, background: 'rgba(255,255,255,0.9)', boxShadow: '0 0 28px 8px rgba(255,255,255,0.4)' }} /> : null}
    </AbsoluteFill>
  );
};

// chiusura con logo Instagram e nome (come negli esempi di 12K Quality): l'immagine si scurisce,
// il logo entra bianco, si accende dei colori di Instagram e torna bianco
const CHIUSURA = 54;
const LogoInstagram: React.FC<{ colori: number }> = ({ colori }) => {
  const forme = (tratto: string) => (
    <g fill="none" stroke={tratto} strokeWidth={1.9}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.4" />
      <circle cx="12" cy="12" r="4.4" />
    </g>
  );
  return (
    <svg width={150} height={150} viewBox="0 0 24 24">
      <defs>
        <radialGradient id="ig" cx="0.3" cy="1.07" r="1.5" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#FDF497" /><stop offset="0.08" stopColor="#FDF497" /><stop offset="0.45" stopColor="#FD5949" />
          <stop offset="0.6" stopColor="#D6249F" /><stop offset="0.9" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      {forme('#FFFFFF')}
      <circle cx="17.3" cy="6.7" r="1.2" fill="#FFFFFF" />
      <g opacity={colori}>{forme('url(#ig)')}<circle cx="17.3" cy="6.7" r="1.2" fill="#D6249F" /></g>
    </svg>
  );
};
const Chiusura: React.FC<{ nome: string; g: GraficaStile }> = ({ nome, g }) => {
  const fr = useCurrentFrame();
  const v = interpolate(fr, [0, 12], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const colori = interpolate(fr, [10, 22, 38, 50], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ backgroundColor: `rgba(0,0,0,${(0.62 * v).toFixed(3)})`, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ opacity: v, transform: `scale(${0.92 + 0.08 * v})`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22 }}>
        <LogoInstagram colori={colori} />
        <div style={{ ...stileFont(g.fontSottotitoli), fontWeight: 600, fontSize: 40, color: '#FFFFFF', letterSpacing: '0.06em', textTransform: 'uppercase', textShadow: OMBRA }}>{nome}</div>
      </div>
    </AbsoluteFill>
  );
};

// Pagina profilo e scheda editor: se lo stile le vuole e l'AI non le ha piazzate (frasi tolte dal montaggio), vanno dove stanno nel riferimento:
// pagina profilo a 2,5 s, scheda editor a 6 s. Le icone di concetto che cadono sotto una scheda si tolgono.
function conSchedeDiDefault(piano: Piano): Piano {
  const g = piano.grafica as { paginaProfilo?: boolean; schedaEditor?: boolean } | undefined;
  const durata = durataTotale(piano) / 1; // secondi
  let pagina = piano.paginaProfilo || [];
  let editor = piano.schedeEditor || [];
  const libero = (at: number, dur: number) => ![...pagina, ...editor].some((s) => at < s.at + s.dur + 0.6 && at + dur > s.at - 0.6);
  if (g?.paginaProfilo && !pagina.length && durata >= 9 && libero(2.5, 2.4)) pagina = [{ at: 2.5, dur: 2.4 }];
  if (g?.schedaEditor && !editor.length && durata >= 12 && libero(6, 2.8)) editor = [{ at: 6, dur: 2.8 }];
  const occupati = [...pagina, ...editor];
  // schede immagine (stile Elaborato, parole sul petto): stanno sopra la testa, nessuna icona sotto di loro
  if ((piano.grafica as { sulPetto?: boolean } | undefined)?.sulPetto) {
    usaFps(piano);
    for (const c of schedeInserti(piano)) occupati.push({ at: c.from / f(1), dur: c.len / f(1) });
  }
  const icone = (piano.iconeConcetto || []).filter((i) => !occupati.some((s) => i.at < s.at + s.dur + 0.3 && i.at + i.dur > s.at - 0.3));
  if (pagina === piano.paginaProfilo && editor === piano.schedeEditor && icone.length === (piano.iconeConcetto || []).length) return piano;
  return { ...piano, paginaProfilo: pagina, schedeEditor: editor, iconeConcetto: icone };
}

export const SuMisura: React.FC<Piano> = (pianoIn) => {
  const piano = conSchedeDiDefault(pianoIn);
  usaFps(piano);
  // stile Beat: tutt'altro montaggio, a tempo di musica (piano.beat non cambia durante il render)
  if (piano.beat) return <Beat piano={piano} />;
  const g: GraficaStile = { ...BASE, ...(piano.grafica || {}) };
  useFont([g.fontApertura, g.fontSottotitoli, g.fontTitoli, g.fontCorsivo]);
  const totale = f(durataTotale(piano));
  const sfx = g.sfx ? volumeSfx(piano) : 0;
  // 🎣 gancio dal fotogramma 0 (30/11, gancioAlZero in scripts/regia.mjs): la prima scritta, con la grafica dello stile, anche
  // dove lo stile non ha titoli. I titoli che scrivono la parola dell'AI (titoli, frasi, cartelli) lo disegnano da soli; con
  // l'apertura grande è lui la prima scritta a due livelli e l'apertura riprende dal blocco dopo
  const gancio = (piano.keywords || []).find((k) => k.gancio) || null;
  const gancioNeiTitoli = Boolean(gancio && g.titoli && g.tipoTitoli !== 'parole' && g.apertura !== 'grande');
  const aperture = g.apertura === 'grande' ? blocchiApertura(piano.parole, piano.enfasi).filter((b) => !gancio || b.at >= gancio.at + gancio.dur - 0.05) : [];
  // resta finché non parte il blocco dopo: niente buco tra gancio e apertura
  const gancioVisto = gancio && !gancioNeiTitoli ? { ...gancio, dur: g.apertura === 'grande' && aperture.length ? aperture[0].at - gancio.at : gancio.dur } : null;
  const fineApertura = Math.max(aperture.length ? aperture[aperture.length - 1].fine : 0, g.apertura === 'grande' && gancioVisto ? gancioVisto.at + gancioVisto.dur : 0);
  // durante l'apertura grande nessun'altra scritta: la frase forte dell'AI sulla stessa frase
  // usciva sopra il corsivo dell'apertura (Cinematic Talk su Manifestazioni, 25/10)
  const scritte = (piano.keywords || []).filter((k) => k.at >= fineApertura - 0.05 && (!k.gancio || gancioNeiTitoli));
  const frasi = g.titoli && g.tipoTitoli === 'frasi' ? scritte : [];
  const titoli = g.titoli && g.tipoTitoli === 'titoli' ? scritte : [];
  const forti = g.titoli && g.tipoTitoli === 'parole' ? scritte : [];
  const cartelli = g.titoli && g.tipoTitoli === 'cartelli' ? scritte : [];
  // Motion: tutto il parlato a blocchi (le parole chiave dell'AI enormi), tranne dove c'è un cartello
  const strati = g.sottotitoli === 'strati';
  // stile Elaborato: le schede immagine stanno sopra la testa (mai sul viso), non nei primi 3 s; lì giganti e icone restano alla larga
  const carteAlte = Boolean(g.sulPetto && g.dietro);
  // Elaborato: schermate animate (chat lunga, documento nella chat, /clear) nello stesso posto delle schede immagine, più piccole
  // con le misure della persona (piano.mento) la scala massima delle schermate; il posto lo decide postoSchermata (4/12: sopra la testa
  // nella fascia alta o a tutto schermo, mai più sotto il mento sul busto)
  const qg = carteAlte ? quotaGlobale(piano.mento) : null;
  const largo = Boolean(qg?.largo);
  const altoCarte = largo && qg ? Math.min(1000, qg.mento + 60) : 240;
  const sopraCarte = largo ? altoCarte + 380 : qg ? Math.min(640, Math.max(460, qg.cima - 25)) : 600;
  const scalaSchermate = Math.max(0.55, Math.min(0.82, (sopraCarte - altoCarte) / 440));
  const animate = carteAlte || g.schermate === 'sopra' ? (piano.schermate || []).map((x) => ({ from: f(x.at), len: f(x.dur || 3) })) : [];
  const reazione = g.cornice === 'reazione';
  const parlato = g.sottotitoli === 'blocchi' || strati ? blocchiParlato(piano.parole, piano.enfasi, cartelli, strati, Boolean(strati && g.enfasiCorsivo), strati && g.righe ? g.righe : 4) : [];
  // strati (Ultra): il gancio è il primo blocco, nella zona e con la grafica degli strati (lontano da viso e schede di lato);
  // i blocchi detti sotto di lui saltano e lui resta fino al blocco dopo. Elaborato: la cifra è la prima gigante dietro la testa, il resto sul petto
  const gancioStrati = Boolean(gancioVisto && strati && g.apertura !== 'grande');
  const dopoGancio = gancioStrati && gancioVisto ? parlato.filter((b) => b.at >= gancioVisto.at + gancioVisto.dur - 0.05) : parlato;
  const blocchi = gancioStrati && gancioVisto ? [{ at: 0, fine: dopoGancio[0]?.at ?? gancioVisto.dur, colpo: [], gancio: true, righe: righeFrase(gancioVisto) }, ...dopoGancio] : parlato;
  // senza titoli né strati il gancio sta dove stanno i sottotitoli (che intanto tacciono): la zona dello stile libera dal viso
  const titoloGancio = gancioVisto && g.apertura !== 'grande' && !gancioStrati ? { ...gancioVisto, top: gancioVisto.top ?? (g.gancioSinistra ? undefined : Y[g.posizione] - 110) } : null;
  const grandi = paroleGrandi(piano.parole, forti);
  const dopoApertura = (piano.parole || []).filter((p) => p.at >= fineApertura - 0.01);
  // anche il titolo prodotto (Mattoni, «Titolo prodotto: marca e modello»): mentre c'è, si legge lui (3/12)
  const tp = g.titoloProdotto && piano.titoloProdotto ? [{ at: piano.titoloProdotto.at, dur: piano.titoloProdotto.dur, word: '' }] : [];
  const occupato = [...titoli, ...frasi, ...forti, ...(gancioVisto ? [gancioVisto] : []), ...tp];
  const pezzi = g.sottotitoli === 'nessuno' || g.sottotitoli === 'blocchi' || strati ? []
    : g.sottotitoli === 'parola' ? gruppiParole(dopoApertura, occupato, Boolean(g.minuscolo))
    : frasiBrevi(dopoApertura).filter((p) => !occupato.some((t) => p.at >= t.at - 0.05 && p.at < t.at + t.dur));
  const m = g.musica;
  const len = (a: number, b: number) => Math.max(2, f(b) - f(a));
  // 🧱 2.5D (3/12, «Scritte dietro di me» con la persona ritagliata): titoli e schede passano DIETRO la persona e scivolano
  // al contrario della camera (src/Hollywood.tsx Profondita); senza ritaglio restano davanti come sempre
  const profondita = g.dietro && !reazione && piano.clips.some((c) => c.ritaglio);
  const insertiEl = <Inserti piano={piano} sfx={sfx} cornice={g.cornice}
        // le schede stanno nella fascia alta sopra la testa o a tutto schermo (src/comune.tsx, 4/12), mai sulla faccia,
        // e non quando c'è già una schermata; a tutto schermo sopra i sottotitoli (sotto, se lo stile li ha in alto)
        pieno={g.posizione === 'alto' ? { da: Y.alto + 80, a: 1450 } : { da: 240, a: Y[g.posizione] - 80 }}
        evita={carteAlte ? [{ from: 0, len: f(3) }, ...animate] : g.schermate === 'sopra' ? animate : []}
        titoli={[...titoli, ...frasi, ...(titoloGancio ? [titoloGancio] : []), ...(gancioVisto && g.apertura === 'grande' ? [gancioVisto] : [])].map((k) => ({ from: f(k.at), len: f(k.dur) }))} />;
  const titoliEl = [...titoli, ...(titoloGancio ? [titoloGancio] : [])].map((k, i) => {
      const t = tempiScritta(k);
      return (
        <Sequence key={`t${i}`} from={t.from} durationInFrames={t.len}>
          <Titolo k={k} len={t.len} g={g} viso={visoPerTitolo(piano, k.at, k.at + k.dur)} />
          {piano.hollywood && k.gancio ? <div style={{ position: 'absolute', left: 60, width: 960, top: Math.max(240, (k.top ?? 900) - 20), height: 300, overflow: 'hidden' }}><LuceAnamorfica attiva da={ANTICIPO_GANCIO} /></div> : null}
        </Sequence>
      );
    });

  if (piano.soloSottotitoli) {
    return <SuMisuraSoloSottotitoli piano={piano} g={g} strati={strati} blocchi={blocchi} pezzi={pezzi} grandi={grandi} len={len} />;
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#0B0B0B' }}>
      <SchedaEditorFondo piano={piano} sfx={sfx} />
      <PaginaProfiloFondo piano={piano} nome={g.nomeProfilo} visibile={g.nomeVisibile} numeri={g.numeriProfilo} foto={g.fotoProfilo} sfx={sfx} />
      <ScalaVideo piano={piano}>
        <Obiettivo piano={piano}><Clips piano={piano} fondo="#0B0B0B" filtro={LOOK[g.look]} /></Obiettivo>
        <Luci piano={piano} sfx={sfx} />
        {g.vignetta > 0 ? <AbsoluteFill style={{ background: `radial-gradient(ellipse 100% 80% at 50% 50%, rgba(0,0,0,0) 60%, rgba(0,0,0,${g.vignetta.toFixed(2)}) 100%)` }} /> : null}
      {g.rivela ? <Sequence durationInFrames={RIVELA.fine + 1}><Rivela piano={piano} /></Sequence> : null}

      {gancioVisto && g.apertura === 'grande' ? (() => {
        const t = tempiScritta(gancioVisto, 2);
        return <Sequence from={t.from} durationInFrames={t.len}><ScrittaDueLivelli righe={righeFrase(gancioVisto)} len={t.len} g={g} /></Sequence>;
      })() : null}
      {aperture.map((b, i) => (
        <Sequence key={`a${i}`} from={f(b.at)} durationInFrames={len(b.at, b.fine)}>
          <ScrittaDueLivelli righe={b.righe} len={len(b.at, b.fine)} g={g} />
        </Sequence>
      ))}
      {frasi.map((k, i) => {
        const t = tempiScritta(k, 2);
        return (
          <Sequence key={`f${i}`} from={t.from} durationInFrames={t.len}>
            <ScrittaDueLivelli righe={righeFrase(k)} len={t.len} g={g} top={k.top} />
          </Sequence>
        );
      })}
      {/* le parole grosse degli strati stanno sotto il ritaglio: i numeri passano dietro il busto */}
      {strati && g.dietro ? <BlocchiUltra blocchi={blocchi} g={g} mento={piano.mento} solo="grandi" evita={carteAlte ? [...schedeInserti(piano).filter((c) => c.from >= f(3)), ...animate] : undefined} /> : null}
      {/* stile reazione: le clip dell'altro dietro a Denis (la persona ritagliata va sopra) */}
      {reazione ? <InsertiReazione piano={piano} g={g} sfx={sfx} /> : null}
      {profondita ? <Profondita piano={piano}>{insertiEl}<ProveVisive piano={piano} />{titoliEl}</Profondita> : null}
      {g.dietro || reazione ? <Ritagli piano={piano} filtro={LOOK[g.look]} /> : null}
      {reazione ? <SchedeInfo piano={piano} g={g} sfx={sfx} /> : profondita ? null : insertiEl}
      {reazione || profondita ? null : <ProveVisive piano={piano} />}
      {g.fumo && g.transizione === 'pellicola' && g.pellicola ? <Pellicole piano={piano} file={g.pellicola.file} durata={g.pellicola.durata} /> : null}
      {g.fumo && g.transizione !== 'sfocata' && !(g.transizione === 'pellicola' && g.pellicola) ? <Fumi piano={piano} /> : null}
      {g.fumo && g.transizione === 'sfocata' ? <Sfocature piano={piano} /> : null}
      {/* velo delle schermate a tutto schermo sotto i sottotitoli (Gita 4/12: li copriva), le schermate più giù */}
      {animate.length ? <VeliSchermate piano={piano} compatta={carteAlte ? { scala: scalaSchermate } : undefined} /> : null}
      {strati ? <BlocchiUltra blocchi={blocchi} g={g} mento={piano.mento} medie={piano.enfasiMedia} solo={g.dietro ? 'piccole' : 'tutte'} menti={(da, a) => mentoSottotitoli(piano, da, a)} /> : <BlocchiMotion blocchi={blocchi} g={g} />}
      </ScalaVideo>
      {g.tessere ? (g.dietro ? <MosaicoSagoma piano={piano} filtro={LOOK[g.look]} /> : <TessereVetro />) : null}
      {g.tessere ? <AloneEPuntini /> : null}
      {g.cornicePellicola ? <CornicePellicola file={g.cornicePellicola.file} durata={g.cornicePellicola.durata} totale={totale} /> : null}
      {cartelli.map((k, i) => {
        const t = tempiScritta(k, 8);
        return (
          <Sequence key={`ca${i}`} from={t.from} durationInFrames={t.len}>
            <Cartello k={k} len={t.len} g={g} />
          </Sequence>
        );
      })}
      {g.firma ? <Firma nome={g.firma} g={g} /> : null}
      {/* documentario verticale: schermate animate nella fascia alta, sopra la persona */}
      {animate.length ? <SchermateSopra piano={piano} sfx={sfx} compatta={carteAlte ? { scala: scalaSchermate } : undefined} /> : null}

      {pezzi.map((p, i) => (
        <Sequence key={`s${i}`} from={f(p.at)} durationInFrames={len(p.at, p.fine)}>
          <Sottotitolo testo={p.testo} len={len(p.at, p.fine)} g={g} mento={mentoSottotitoli(piano, p.at, p.fine)} />
        </Sequence>
      ))}
      {profondita ? null : titoliEl}
      {grandi.map((p, i) => (
        <Sequence key={`g${i}`} from={f(p.at)} durationInFrames={len(p.at, p.fine)}>
          <ParolaGrande testo={p.testo} len={len(p.at, p.fine)} ultima={p.ultima} g={g} />
        </Sequence>
      ))}

      <Icone piano={piano} sfx={sfx} />
      <IconeConcetto piano={piano} sfx={sfx} />
      <Mattoni piano={piano} g={g} totale={totale} sfx={sfx} />
      <MusicaSotto piano={piano} />
      <Ambiente piano={piano} />

      {g.chiusura && totale > CHIUSURA * 2 ? (
        <Sequence from={totale - CHIUSURA} durationInFrames={CHIUSURA}><Chiusura nome={g.chiusura} g={g} /></Sequence>
      ) : null}

      {/* Style Guide 5.3: taglio secco della musica 0,8–1,5 s prima della fine (src/volumi.ts fineMusica), voce nuda sulla frase finale */}
      {m && !piano.musica ? <Audio src={staticFile(m.file)} loop volume={(fr) => (fr >= f(fineMusica(totale / f(1), piano.vuoto?.at)) ? 0 : m.volume * Math.min(1, fr / 5))} /> : null}
      {sfx > 0 ? (
        <>
          {/* 1/12: niente più soffio e colpo su ogni scritta (il suono da modello pronto): un colpo sul gancio e sulle cifre */}
          <SuoniScritte scritte={piano.keywords || []} sfx={sfx} />
          <ColpiAtto piano={piano} sfx={sfx} />
          {blocchi.filter((b) => !b.gancio && b.righe.some((r) => r.tipo === 'grande' && r.parole.some((p) => /\d/.test(p.w))))
            .map((b, i) => <Sfx key={`mb${i}`} nome="colpo" da={f(b.at + (b.colpo[0] || 0))} volume={0.3 * sfx} />)}
          {/* 1/12: un soffio a ogni taglio era da modello pronto: al massimo uno ogni 4 s, più basso */}
          {g.fumo ? tagliFumo(piano).reduce<number[]>((tenuti, at) => (tenuti.length && at - tenuti[tenuti.length - 1] < f(4) ? tenuti : [...tenuti, at]), [])
            .map((at, i) => <Sfx key={`fu${i}`} nome="whoosh" da={at - (g.transizione === 'sfocata' ? 6 : 10)} volume={0.3 * sfx} />) : null}
          {g.rivela ? <Sfx nome="whoosh" da={RIVELA.inizio - 4} volume={0.4 * sfx} /> : null}
          {g.chiusura && totale > CHIUSURA * 2 ? <Sfx nome="whoosh" da={totale - CHIUSURA - 4} volume={0.35 * sfx} /> : null}
        </>
      ) : null}
    </AbsoluteFill>
  );
};

// Percorso dedicato a `solo_sottotitoli: true`: video/audio intatti al 100%, solo sottotitoli dello stile.
const SuMisuraSoloSottotitoli: React.FC<{
  piano: Piano;
  g: GraficaStile;
  strati: boolean;
  blocchi: ReturnType<typeof blocchiParlato>;
  pezzi: { at: number; fine: number; testo: string }[];
  grandi: { at: number; fine: number; testo: string; ultima: boolean }[];
  len: (a: number, b: number) => number;
}> = ({ piano, g, strati, blocchi, pezzi, grandi, len }) => (
  <AbsoluteFill style={{ backgroundColor: '#0B0B0B' }}>
    <Clips piano={piano} fondo="#0B0B0B" />
    {strati ? <BlocchiUltra blocchi={blocchi} g={g} mento={piano.mento} medie={piano.enfasiMedia} solo="tutte" menti={(da, a) => mentoSottotitoli(piano, da, a)} /> : <BlocchiMotion blocchi={blocchi} g={g} />}
    {pezzi.map((p, i) => (
      <Sequence key={`s${i}`} from={f(p.at)} durationInFrames={len(p.at, p.fine)}>
        <Sottotitolo testo={p.testo} len={len(p.at, p.fine)} g={g} mento={mentoSottotitoli(piano, p.at, p.fine)} />
      </Sequence>
    ))}
    {grandi.map((p, i) => (
      <Sequence key={`g${i}`} from={f(p.at)} durationInFrames={len(p.at, p.fine)}>
        <ParolaGrande testo={p.testo} len={len(p.at, p.fine)} ultima={p.ultima} g={g} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

