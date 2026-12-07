import React from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { f, SLANCIO, slancio, Sottolineatura, tempiScritta } from './comune';
import { BloccoM, tagliFumo } from './Motion';
import { GraficaStile, Piano } from './piano';
import { fondoSottotitoli } from './viso';
import { ZONA } from './zone';
import { clamp, dentro, SICURA, stileFont } from './testo';

// Stile Ultra (esempi in Stili/Ultra, studiati fotogramma per fotogramma il 27/10), in verticale:
// - tutto il parlato a strati davanti al petto: parole sottili bianche e parole chiave enormi e
//   grassissime, in minuscolo come le dice, una sopra l'altra con le righe quasi attaccate
//   ("You / KNOW / that agent", "that / SELLS / way / MORE")
// - le parole grandi cambiano colore a giro (giallo, rosso, lime, grigio chiaro)
// - ogni parola entra scivolando da sinistra con la scia (sfocata in orizzontale) in ~5 fotogrammi
// - transizioni sfocate (scia veloce) sui cambi di scena scelti dall'AI

export const PALETTE_ULTRA = ['#F4E41C', '#F2231B', '#C6E01F', '#E4E4E4'];
const ENTRATA = 5; // fotogrammi della scivolata

// scia orizzontale: uno stesso testo ripetuto spostato e trasparente dietro a quello vero
const Scia: React.FC<{ v: number; children: React.ReactNode }> = ({ v, children }) => {
  if (v >= 1) return <>{children}</>;
  const passo = (1 - v) * 26;
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      {[3, 2, 1].map((k) => (
        <span key={k} aria-hidden style={{ position: 'absolute', left: -passo * k, top: 0, opacity: 0.22 * v, filter: `blur(${(1 - v) * 6}px)` }}>{children}</span>
      ))}
      <span style={{ filter: `blur(${(1 - v) * 3}px)` }}>{children}</span>
    </span>
  );
};

const Parola: React.FC<{ testo: string; da: number; stile: React.CSSProperties; grande: boolean; pop?: boolean; dolce?: boolean }> = ({ testo, da, stile, grande, pop, dolce }) => {
  const fr = useCurrentFrame();
  // 30/11: curva con slancio (parte veloce, si posa piano); la scia resta, viene dai riferimenti di Ultra
  const v = interpolate(fr, [da, da + ENTRATA], [0, 1], { ...clamp, easing: SLANCIO });
  if (fr < da) return <span style={{ ...stile, visibility: 'hidden' }}>{testo}</span>;
  if (dolce && !grande) {
    const d = slancio(fr, da, 8); // prima sfocata di serie: ora sale e si posa
    return (
      <span style={{ ...stile, display: 'inline-block', opacity: Math.min(1, d * 3), transform: `translateY(${((1 - d) * 18).toFixed(1)}px)` }}>
        {testo}
      </span>
    );
  }
  if (pop) {
    const scala = 1.08 - v * 0.08; // prima cresceva da 0,86 (il «pop»): ora si posa stringendosi
    return (
      <span style={{ ...stile, display: 'inline-block', opacity: Math.min(1, v * 3), transform: `translateY(${((1 - v) * 16).toFixed(1)}px) scale(${scala})`, transformOrigin: '50% 60%' }}>
        {testo}
      </span>
    );
  }
  const x = (1 - v) * -60;
  const scala = grande ? 1 + (1 - v) * 0.12 : 1;
  return (
    <span style={{ ...stile, display: 'inline-block', opacity: Math.min(1, v * 1.6), transform: `translateX(${x}px) scale(${scala})`, transformOrigin: '30% 60%' }}>
      <Scia v={v}>{testo}</Scia>
    </span>
  );
};

// punta della testa e mento al secondo `t` (misurati sul ritaglio della persona, piano.mento): interpola tra le misure vicine; senza misure (buco > 1,5 s) null = quota fissa
export const quotaMento = (serie: Piano['mento'], t: number): { cima: number; mento: number } | null => {
  if (!serie?.length) return null;
  let prima = serie[0], dopo = serie[serie.length - 1];
  for (const m of serie) { if (m[0] <= t) prima = m; if (m[0] >= t) { dopo = m; break; } }
  const vicino = Math.abs(prima[0] - t) <= Math.abs(dopo[0] - t) ? prima : dopo;
  if (Math.abs(vicino[0] - t) > 1.5) return null;
  if (prima === dopo || dopo[0] === prima[0]) return { cima: prima[1], mento: prima[2] };
  const k = (t - prima[0]) / (dopo[0] - prima[0]);
  return { cima: prima[1] + (dopo[1] - prima[1]) * k, mento: prima[2] + (dopo[2] - prima[2]) * k };
};

// misura di tutto il video: mediana di testa e mento. `largo` = poco spazio sopra la testa (persona in piano americano o intero: cima < 520 px):
// schede e schermate non stanno più sopra la testa ma sotto il mento, e le parole piccole scendono in fondo
export const quotaGlobale = (serie: Piano['mento']): { cima: number; mento: number; largo: boolean } | null => {
  if (!serie?.length) return null;
  const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  const cima = med(serie.map((m) => m[1])), mento = med(serie.map((m) => m[2]));
  return { cima, mento, largo: cima < 520 };
};

// parole medie (grassetto, un po' più grosse): si confrontano senza maiuscole, accenti e punteggiatura
const normMedia = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

// dietro la persona il blocco sale alle spalle; altrimenti resta sopra la zona di TikTok, all'altezza delle gambe in un piano intero
const ANCORA_SPALLE = 1020;
// sul petto («Parole sul petto: sì»): il blocco finisce a y 1450 (1920 − 470), due o tre righe arrivano a circa y 1210: sotto il mento anche con un'inquadratura stretta
// (Denis, 28/11: «le scritte mi coprono sempre il volto»; a 700 finivano a y 1220 e il mento è a ~1080-1100), sopra il limite di y 1530
const ANCORA_PETTO = 470;
const GRANDI_Y = 585; // con «Parole sul petto»: dove finisce (dall'alto) la riga più bassa delle parole giganti: sulla parte alta della testa, così si leggono ai lati

const BloccoUltra: React.FC<{ b: BloccoM; len: number; g: GraficaStile; colore: (k: number) => string; solo?: 'tutte' | 'grandi' | 'piccole'; medie?: Set<string>; m?: { cima: number; mento: number } | null; largo?: boolean; menti?: number | null }> = ({ b, len, g, colore, solo = 'tutte', medie, m, largo, menti }) => {
  const fr = useCurrentFrame();
  const esce = interpolate(fr, [len - 4, len], [0, 1], clamp);
  const testoRiga = (r: BloccoM['righe'][number]) => r.parole.map((x) => x.w).join(' ');
  // righe grandi: la più lunga decide la dimensione (le altre uguali), misurata nel font vero
  // negli esempi la parola grande prende circa due terzi della larghezza ("know", "sells", "more")
  const MAX = 250;
  // le parole lunghe ("semplicemente") possono allargarsi fino alla zona sicura per non diventare minuscole
  const misura = (t: string, ft = g.fontTitoli) => { const fs = dentro(t, ft, MAX, 700, 1.04); return fs >= 130 ? fs : Math.min(130, dentro(t, ft, MAX, SICURA.larghezza, 1.04)); };
  const righeGrandi = b.righe.filter((r) => r.tipo === 'grande');
  const fsGrande = righeGrandi.length ? Math.min(MAX, ...righeGrandi.map((r) => misura(testoRiga(r)))) : MAX;
  const base = Math.max(40, Math.min(100, g.dimensione || 84));
  const righePiccole = b.righe.filter((r) => r.tipo === 'piccolo');
  const fsPiccola = righePiccole.length ? Math.min(base, ...righePiccole.map((r) => dentro(testoRiga(r), g.fontSottotitoli, base))) : base;
  const corsivo = Boolean(g.enfasiCorsivo);
  // parole medie (grassetto, più grosse): quelle scelte dall'AI e, da sole, i numeri e le parole lunghe (≥ 8 lettere): sono quasi sempre i nomi e i verbi che pesano
  const eMedia = (w: string) => {
    if (!g.paroleMedie) return false;
    const n = normMedia(w);
    return Boolean(medie?.has(n)) || /\d/.test(n) || n.length >= 8;
  };
  const righe = b.righe.map((r) => {
    const testo = testoRiga(r);
    const grande = r.tipo === 'grande';
    const num = grande && /\d/.test(testo);
    const ft = grande && corsivo && !num ? g.fontCorsivo : grande ? g.fontTitoli : g.fontSottotitoli;
    const fs = grande ? (corsivo && !num ? misura(testo, ft) : fsGrande) : Math.min(fsPiccola, dentro(testo, ft, fsPiccola));
    const conMedia = !grande && Boolean(g.paroleMedie) && r.parole.some((x) => medie?.has(normMedia(x.w)) || /\d/.test(x.w) || normMedia(x.w).length >= 8);
    return { r, grande, ft, fs, h: Math.ceil(grande ? fs * 0.92 : fs * (conMedia ? 1.75 : 1.18)) };
  });
  const dalBasso: number[] = [];
  let acc = 0;
  for (let i = righe.length - 1; i >= 0; i--) { dalBasso[i] = acc; acc += righe[i].h; }
  // alto = terzo alto, centro = petto, basso = sopra i tasti. «Dietro» con la posizione
  // lasciata in basso sale alle spalle: è lì che la persona copre le parole grosse.
  const ANCORA: Record<string, number> = { alto: 1180, centro: 900, basso: 1920 - Math.min(1330, SICURA.basso) };
  const ancoraBase = g.sulPetto && g.dietro ? ANCORA_PETTO : g.dietro && g.posizione === 'basso' ? ANCORA_SPALLE : (ANCORA[g.posizione] ?? ANCORA.basso);
  // «Parole sul petto»: le parole piccole scendono sotto il mento, ma le GIGANTI restano dietro la testa (la riga più bassa finisce a y 585: coperta solo dalla punta della testa):
  // più in basso il busto le copre e non si leggono (Denis, 27/11)
  const rifGrandi = Math.min(...righe.map((x, i) => (x.grande ? dalBasso[i] : Infinity)));
  // con le misure del volto (piano.mento) le parole seguono la persona: le piccole 70 px sotto il mento (mai oltre y 1500), le giganti con la riga più bassa
  // 55 px sopra la punta della testa; senza misure restano le quote fisse
  const petto = g.sulPetto && g.dietro;
  const ancora = petto && solo === 'grandi' && Number.isFinite(rifGrandi) ? 1920 - (m ? Math.min(700, Math.max(350, m.cima - 55)) : GRANDI_Y) - rifGrandi
    : petto && solo !== 'grandi' && m ? (largo ? 1920 - 1480 : 1920 - Math.min(1500, Math.max(m.mento + 70, 760) + acc)) : ancoraBase;
  // 🔤 7/12 (Denis, Gita): le righe piccole sono i sottotitoli: sempre nella fascia bassa, sotto il mento (anche nello split-screen),
  // mai oltre y 1530 (src/viso.ts fondoSottotitoli). Restano insieme alle giganti solo nei blocchi che le hanno e si disegnano con loro
  const sottotitoli = menti !== undefined && (solo === 'piccole' || (solo === 'tutte' && !righe.some((x) => x.grande)));
  let fondo = ancora, alto = acc;
  if (sottotitoli) {
    alto = 0;
    for (let i = righe.length - 1; i >= 0; i--) { if (righe[i].grande) continue; dalBasso[i] = alto; alto += righe[i].h; }
    fondo = 1920 - fondoSottotitoli(alto, menti, ZONA);
  }
  const pop = g.entrata === 'pop';
  const scritto = (w: string, grande: boolean) => {
    if (grande && g.maiuscoloGrandi) return w.toUpperCase();
    if (g.maiuscolo) return w.toUpperCase();
    if (g.minuscolo) return w.toLowerCase();
    return w;
  };
  let grandi = 0;
  // le righe piccole (sottotitoli, 7/12): in più un contorno stretto scuro, leggibili anche su card chiare
  const ombra = `drop-shadow(0 3px 8px rgba(0,0,0,0.45)) drop-shadow(0 1px 2px rgba(0,0,0,0.5))${sottotitoli ? ' drop-shadow(0 0 1.5px rgba(0,0,0,0.85))' : ''}`;
  const visibili = righe.some((x) => (solo === 'grandi' ? x.grande : solo === 'piccole' ? !x.grande : true));
  if (!visibili) return null;
  return (
    <AbsoluteFill style={{ opacity: 1 - esce, filter: esce > 0 ? `blur(${esce * 10}px)` : undefined }}>
      <div style={{ position: 'absolute', left: SICURA.lato, right: SICURA.lato, bottom: fondo, height: alto, filter: ombra }}>
        {/* firma BlackDen (1/12): la sottolineatura a pennarello sotto il gancio */}
        {b.gancio && solo === 'tutte' ? <div style={{ position: 'absolute', left: 0, right: 0, bottom: -34 }}><Sottolineatura larghezza={560} colore={g.accento} /></div> : null}
        {righe.map((x, i) => {
          if (solo === 'grandi' && !x.grande) return null;
          if (solo === 'piccole' && x.grande) return null;
          const c = x.grande && !corsivo ? colore(grandi++) : x.grande ? '#FFFFFF' : g.coloreSottotitoli;
          const stile: React.CSSProperties = {
            ...stileFont(x.ft), fontSize: x.fs, lineHeight: x.grande ? 0.84 : 0.98, color: c,
            letterSpacing: x.grande ? '-0.035em' : '-0.01em',
          };
          return (
            <div key={i} style={{ position: 'absolute', left: 0, right: 0, bottom: dalBasso[i], textAlign: 'center', whiteSpace: 'nowrap' }}>
              {x.r.parole.map((p, j) => (
                <React.Fragment key={j}>
                  <Parola testo={scritto(p.w, x.grande)} da={f(p.da)}
                    stile={!x.grande && eMedia(p.w) ? { ...stile, fontSize: Math.round(Number(stile.fontSize) * 1.55), fontWeight: 900, letterSpacing: '-0.02em' } : stile}
                    grande={x.grande} pop={pop} dolce={g.entrataPiccole === 'dolce'} />
                  {j < x.r.parole.length - 1 ? <span style={stile}> </span> : null}
                </React.Fragment>
              ))}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const BlocchiUltra: React.FC<{ blocchi: BloccoM[]; g: GraficaStile; solo?: 'tutte' | 'grandi' | 'piccole'; medie?: string[]; evita?: { from: number; len: number }[]; mento?: Piano['mento']; menti?: (da: number, a: number) => number | null }> = ({ blocchi, g, solo = 'tutte', medie, evita = [], mento, menti }) => {
  const largo = Boolean(quotaGlobale(mento)?.largo);
  const setMedie = new Set((medie || []).map(normMedia));
  const palette = g.palette && g.palette.length ? g.palette : PALETTE_ULTRA;
  // il colore gira su tutte le parole grandi del video, non riparte a ogni blocco
  const primo: number[] = [];
  let n = 0;
  for (const b of blocchi) { primo.push(n); n += b.righe.filter((r) => r.tipo === 'grande').length; }
  return (
    <>
      {blocchi.map((b, i) => {
        // il gancio (30/11) è già entrato al fotogramma 0
        const { from, len } = tempiScritta({ at: b.at, dur: b.fine - b.at, gancio: b.gancio }, 2);
        // le parole giganti non stanno dietro una scheda immagine (non si leggerebbero): quel blocco, solo per le giganti, salta
        if (solo === 'grandi' && evita.some((e) => f(b.at) < e.from + e.len && e.from < f(b.fine))) return null;
        return (
          <Sequence key={`u${i}`} from={from} durationInFrames={len}>
            <BloccoUltra b={b} len={len} g={g} solo={solo} medie={setMedie} m={quotaMento(mento, b.at)} largo={largo} menti={menti ? menti(b.at, b.fine) : undefined} colore={(k) => palette[(primo[i] + k) % palette.length]} />
          </Sequence>
        );
      })}
    </>
  );
};

// ---------- transizione sfocata ----------
// sui tagli segnati dall'AI (`fumo`, come per il fumo del Motion) l'immagine si sfoca e scivola con una scia (come negli esempi, ~0,4 s), poi torna nitida
const SFOCATA = 0.4;
const SfocataView: React.FC<{ len: number }> = ({ len }) => {
  const fr = useCurrentFrame();
  const p = fr / Math.max(1, len - 1);
  const forza = interpolate(p, [0, 0.5, 1], [0, 1, 0], { ...clamp, easing: Easing.inOut(Easing.quad) });
  return (
    <AbsoluteFill style={{ backdropFilter: `blur(${(forza * 26).toFixed(1)}px) brightness(${(1 + forza * 0.12).toFixed(3)})`, WebkitBackdropFilter: `blur(${(forza * 26).toFixed(1)}px)` }} />
  );
};
export const Sfocature: React.FC<{ piano: Piano }> = ({ piano }) => {
  const durata = f(SFOCATA);
  return (
    <>
      {tagliFumo(piano).map((at, i) => (
        <Sequence key={`sf${i}`} from={Math.max(0, at - Math.round(durata / 2))} durationInFrames={durata}>
          <SfocataView len={durata} />
        </Sequence>
      ))}
    </>
  );
};
