import React from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { Clips, f, Sfx } from './comune';
import { GraficaStile, H, Piano, W } from './piano';
import { OMBRA, stileFont } from './testo';

// Mattoni del 13/11, nati dallo stile «Tech Macro» copiato dal 🥷 Copiatore (recensione di una webcam): il
// Regista non li sapeva fare e metteva titoli normali. Si accendono da stile.txt e valgono per ogni stile:
//   Titolo prodotto: marca e modello → marca enorme nel colore d'accento, modello bianco largo sopra
//   Etichette tecniche: sì           → specifica (es. «0,2 s») con una linea che punta al dettaglio
//   Invito a commentare: sì          → finale «COMMENTA: PAROLA» + «CHE TI MANDO IL LINK»
// Mattoni del 01/12, dallo stile «Claude Studio» (copiato dal reel «How Claude edits my videos»):
//   Prima e dopo affiancati: sì      → tendina: a sinistra il girato grezzo, a destra il montato, con le etichette
//   Guide tipografiche: sì           → parola enorme in corsivo con riga di base, altezza della x e mirini agli angoli
//   Commenti a schermo: sì           → commenti finti con la parola chiave + contatore di cuori
//   Cursore: sì                      → freccia del mouse che va sul tasto e clicca (registrazioni dello schermo)

const entra = (fr: number, da: number, durata: number) => interpolate(fr, [da, da + durata], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
const esce = (fr: number, len: number, durata = 6) => interpolate(fr, [len - durata, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

// --- 1. titolo marca / modello a due livelli ---
const TitoloProdotto: React.FC<{ marca: string; modello: string; len: number; g: GraficaStile }> = ({ marca, modello, len, g }) => {
  const fr = useCurrentFrame();
  const a = entra(fr, 0, 9), b = entra(fr, 5, 9), via = esce(fr, len);
  // la marca riempie la larghezza: più lettere, più piccola
  const sizeMarca = Math.min(300, Math.round((W - 80) / Math.max(3, marca.length) * 1.55));
  const sizeModello = Math.min(170, Math.round((W - 160) / Math.max(2, modello.length) * 1.5));
  const y = g.posTitoli === 'alto' ? 520 : g.posTitoli === 'basso' ? 1180 : 860;
  return (
    <AbsoluteFill style={{ opacity: via }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: y - sizeMarca * 0.55, textAlign: 'center', ...stileFont(g.fontTitoli),
        fontSize: sizeMarca, lineHeight: 1, color: g.accento, letterSpacing: '0.02em', textTransform: 'uppercase', opacity: 0.92 * a,
        transform: `scale(${1.18 - 0.18 * a})`, textShadow: '0 10px 40px rgba(0,0,0,0.45)' }}>{marca}</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: y + sizeMarca * 0.32, textAlign: 'center', ...stileFont(g.fontTitoli),
        fontSize: sizeModello, lineHeight: 1, color: '#FFFFFF', letterSpacing: '0.12em', textTransform: 'uppercase', opacity: b,
        transform: `translateY(${(1 - b) * 40}px) scaleX(${1.12 - 0.12 * b})`, textShadow: OMBRA }}>{modello}</div>
    </AbsoluteFill>
  );
};

// --- 2. etichetta tecnica con puntatore ---
const Etichetta: React.FC<{ e: NonNullable<Piano['etichette']>[number]; len: number; g: GraficaStile }> = ({ e, len, g }) => {
  const fr = useCurrentFrame();
  const px = e.x * W, py = e.y * H;
  // l'etichetta sta dalla parte con più spazio, un po' sopra il punto
  const aDestra = e.x < 0.5;
  // zone.json (tassative): l'etichetta resta tra x 60 e 920 (a destra sotto y 970 ci sono i tasti di Instagram)
  const lx = aDestra ? Math.min(W - 160 - 300, px + 230) : Math.max(60 + 300, px - 230);
  const largMax = aDestra ? 920 - lx : lx - 60;
  const fsEt = Math.min(64, Math.floor((largMax - 60) / Math.max(1, String(e.testo).length * 0.62)));
  const ly = Math.max(300, Math.min(H - 640, py - 170));
  const punto = entra(fr, 0, 6), linea = entra(fr, 4, 9), testo = entra(fr, 10, 8), via = esce(fr, len);
  const lunga = Math.hypot(lx - px, ly - py);
  const pulsa = 1 + 0.25 * Math.sin(fr / 4);
  return (
    <AbsoluteFill style={{ opacity: via }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        <circle cx={px} cy={py} r={16 * punto * pulsa} fill="none" stroke={g.accento} strokeWidth={4} opacity={0.6} />
        <circle cx={px} cy={py} r={9 * punto} fill={g.accento} />
        <line x1={px} y1={py} x2={lx} y2={ly} stroke={g.accento} strokeWidth={5} strokeLinecap="round"
          strokeDasharray={lunga} strokeDashoffset={lunga * (1 - linea)} />
      </svg>
      <div style={{ position: 'absolute', top: ly - 58, ...(aDestra ? { left: lx } : { right: W - lx }), opacity: testo,
        transform: `translateX(${(aDestra ? -1 : 1) * (1 - testo) * 30}px)`, background: 'rgba(10,10,12,0.78)', borderRadius: 14,
        borderLeft: aDestra ? `8px solid ${g.accento}` : undefined, borderRight: aDestra ? undefined : `8px solid ${g.accento}`, padding: '14px 26px',
        textAlign: aDestra ? 'left' : 'right', maxWidth: largMax }}>
        <div style={{ ...stileFont(g.fontTitoli), fontSize: fsEt, lineHeight: 1, color: '#FFFFFF', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{e.testo}</div>
        {e.sotto ? <div style={{ ...stileFont(g.fontSottotitoli), fontSize: 30, marginTop: 8, color: '#E8E8E8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{e.sotto}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

// --- 3. invito a commentare ---
const Commenta: React.FC<{ parola: string; riga: string; len: number; g: GraficaStile }> = ({ parola, riga, len, g }) => {
  const fr = useCurrentFrame();
  const a = entra(fr, 0, 7), b = entra(fr, 6, 8);
  const pop = interpolate(fr, [0, 5, 9], [0.6, 1.08, 1], { extrapolateRight: 'clamp' });
  const testo = `COMMENTA: ${parola}`;
  const size = Math.min(130, Math.round((W - 120) / Math.max(6, testo.length) * 1.7));
  return (
    <AbsoluteFill style={{ background: `rgba(0,0,0,${0.42 * a})`, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: -120 }}>
        <div style={{ ...stileFont(g.fontTitoli), fontSize: size, lineHeight: 1.05, color: g.accento, textTransform: 'uppercase',
          WebkitTextStroke: '3px #FFFFFF', paintOrder: 'stroke fill', transform: `scale(${pop})`, opacity: a, textShadow: '0 8px 30px rgba(0,0,0,0.6)' }}>{testo}</div>
        <div style={{ ...stileFont(g.fontTitoli), fontSize: Math.round(size * 0.52), marginTop: 22, color: '#FFFFFF', textTransform: 'uppercase',
          letterSpacing: '0.05em', opacity: b, transform: `translateY(${(1 - b) * 24}px)`, textShadow: OMBRA }}>{riga}</div>
      </div>
    </AbsoluteFill>
  );
};

// --- 4. prima e dopo a tendina (01/12) ---
// Sta sopra a tutto: a sinistra della tendina si rivede il girato grezzo (stesse clip, mute, senza scritte né grafiche, né b/n né
// zoom), a destra resta il montato. Colori mai toccati: la differenza sono le grafiche. Fuori dalla finestra non disegna niente.
const PrimaDopo: React.FC<{ piano: Piano; g: GraficaStile }> = ({ piano, g }) => {
  const fr = useCurrentFrame();
  const x = (piano.primaDopo || []).find((p) => fr >= f(p.at) && fr < f(p.at) + f(p.dur));
  if (!x) return null;
  const l = fr - f(x.at), len = f(x.dur);
  // la tendina scorre da destra a metà, resta, poi torna a destra
  const t = Math.min(entra(l, 0, 12), interpolate(l, [len - 9, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) }));
  const taglio = W - (W / 2) * t;
  const scritte = entra(l, 8, 8) * esce(l, len, 9);
  const grezzo = { ...piano, clips: piano.clips.map((c) => ({ ...c, bn: false, punch: false })) };
  const pillola = (testo: string, chiaro: boolean): React.CSSProperties => ({ position: 'absolute', top: 300, padding: '12px 24px', borderRadius: 999,
    ...stileFont(g.fontTitoli), fontSize: Math.min(40, Math.floor(400 / Math.max(4, testo.length) * 1.6)), lineHeight: 1, letterSpacing: '0.08em', whiteSpace: 'nowrap',
    color: chiaro ? '#0B0B0B' : '#FFFFFF', background: chiaro ? '#FFFFFF' : 'rgba(10,10,12,0.72)', border: chiaro ? undefined : '2px solid rgba(255,255,255,0.5)', opacity: scritte });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `inset(0 ${(W - taglio).toFixed(1)}px 0 0)` }}>
        <Clips piano={grezzo} fondo="#0B0B0B" muto />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: taglio - 3, top: 0, width: 6, height: H, background: '#FFFFFF', boxShadow: '0 0 24px rgba(0,0,0,0.5)' }} />
      {/* la maniglia della tendina, in mezzo alla zona sicura */}
      <div style={{ position: 'absolute', left: taglio - 34, top: 860, width: 68, height: 68, borderRadius: 34, background: '#FFFFFF', boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', ...stileFont(g.fontTitoli), fontSize: 30, color: '#0B0B0B' }}>‹ ›</div>
      <div style={{ ...pillola(x.sinistra, false), right: W / 2 + 28 }}>{x.sinistra}</div>
      <div style={{ ...pillola(x.destra, true), left: W / 2 + 28, maxWidth: 920 - W / 2 - 28 }}>{x.destra}</div>
    </AbsoluteFill>
  );
};

// --- 5. guide tipografiche (01/12) ---
// La parola in corsivo enorme; si disegnano prima le linee di registro (altezza delle maiuscole, della x, riga di base, discendenti),
// poi i mirini agli angoli e le piccole note «x-height» e «baseline». Sopra la testa (y 240–640) o su fondo scuro al centro.
const Guide: React.FC<{ testo: string; scuro?: boolean; len: number; g: GraficaStile }> = ({ testo, scuro, len, g }) => {
  const fr = useCurrentFrame();
  const via = esce(fr, len, 7);
  const size = Math.min(260, Math.floor(820 / Math.max(3, testo.length) * 1.75));
  const base = scuro ? 960 : Math.min(600, 300 + size * 0.8); // riga di base
  const larg = Math.min(880, testo.length * size * 0.56 + 40);
  const x0 = (W - larg) / 2, x1 = x0 + larg;
  const righe: [number, string][] = [[base - size * 0.72, ''], [base - size * 0.48, 'x-height'], [base, 'baseline'], [base + size * 0.2, '']];
  const parola = entra(fr, 6, 10);
  const mirino = (cx: number, cy: number, i: number) => {
    const p = entra(fr, 10 + i * 2, 8), r = 22 * p;
    return (
      <g key={i} opacity={p}>
        <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} stroke={g.accento} strokeWidth={3} />
        <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} stroke={g.accento} strokeWidth={3} />
        <circle cx={cx} cy={cy} r={9 * p} fill="none" stroke={g.accento} strokeWidth={2.5} />
      </g>
    );
  };
  const alto = righe[0][0] - 24, basso = righe[3][0] + 24;
  return (
    <AbsoluteFill style={{ opacity: via, background: scuro ? `rgba(8,8,10,${0.9 * entra(fr, 0, 6)})` : undefined }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        {righe.map(([y, nome], i) => {
          const p = entra(fr, i * 2, 12), da = 60, a = da + (920 - da) * p;
          return (
            <g key={i}>
              <line x1={da} y1={y} x2={a} y2={y} stroke="#FFFFFF" strokeOpacity={nome ? 0.75 : 0.4} strokeWidth={nome === 'baseline' ? 3 : 2} strokeDasharray={nome ? undefined : '10 10'} />
              {nome ? <text x={da + 4} y={y - 10} fill="#FFFFFF" fillOpacity={0.8 * p} fontSize={24} fontFamily="Inter, sans-serif" letterSpacing="0.06em">{nome}</text> : null}
            </g>
          );
        })}
        <line x1={x0} y1={alto} x2={x0} y2={basso} stroke="#FFFFFF" strokeOpacity={0.35 * entra(fr, 6, 10)} strokeWidth={2} />
        <line x1={x1} y1={alto} x2={x1} y2={basso} stroke="#FFFFFF" strokeOpacity={0.35 * entra(fr, 6, 10)} strokeWidth={2} />
        {[[x0, alto], [x1, alto], [x0, basso], [x1, basso]].map(([cx, cy], i) => mirino(cx, cy, i))}
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: base - size * 0.8, height: size, textAlign: 'center', ...stileFont(g.fontCorsivo),
        fontSize: size, lineHeight: `${size}px`, color: '#FFFFFF', whiteSpace: 'nowrap', opacity: parola,
        transform: `translateY(${(1 - parola) * 20}px)`, filter: `blur(${((1 - parola) * 8).toFixed(1)}px)`, textShadow: scuro ? undefined : OMBRA }}>{testo}</div>
    </AbsoluteFill>
  );
};

// --- 6. commenti a schermo con il contatore di cuori (01/12) ---
// Nomi chiaramente inventati (lettere e numeri), mai persone vere. Zone: colonna tra x 60 e 700, sotto y 1500 niente.
const NOMI = ['user_8241', 'video.fan_27', 'k4.edits', 'm.r_1990', 'luce_studio', 'tech.0412', 'a.b.c_55'];
const COLORI_AV = ['#F59E0B', '#10B981', '#6366F1', '#EC4899', '#0EA5E9', '#F97316', '#84CC16'];
const OGNI = 9; // un commento ogni 0,3 s
const Commenti: React.FC<{ parola: string; len: number; g: GraficaStile }> = ({ parola, len, g }) => {
  const fr = useCurrentFrame();
  const via = esce(fr, len, 8);
  const arrivati = Math.min(NOMI.length, Math.floor(fr / OGNI) + 1);
  const ALTO = 104; // altezza di un commento con lo spazio
  const cuori = Math.round(interpolate(fr, [0, len - 10], [12, 1240], { extrapolateRight: 'clamp', easing: Easing.in(Easing.quad) }));
  const cifra = cuori >= 1000 ? `${(cuori / 1000).toFixed(1).replace('.', ',')}K` : String(cuori);
  const battito = 1 + 0.18 * Math.max(0, Math.sin((fr % OGNI) / OGNI * Math.PI));
  return (
    <AbsoluteFill style={{ opacity: via }}>
      {NOMI.slice(0, arrivati).map((nome, i) => {
        const p = entra(fr, i * OGNI, 7);
        const dalBasso = arrivati - 1 - i; // l'ultimo arrivato sta in basso, gli altri salgono e sfumano
        const y = 1400 - dalBasso * ALTO - (1 - p) * -30;
        if (dalBasso > 2) return null; // al massimo 3 a schermo: più su ci sono i sottotitoli
        return (
          <div key={nome} style={{ position: 'absolute', left: 60, top: y, display: 'flex', alignItems: 'center', gap: 16, opacity: p * (1 - dalBasso * 0.25),
            transform: `translateX(${(1 - p) * -40}px)`, background: 'rgba(12,12,14,0.62)', borderRadius: 22, padding: '10px 22px 10px 10px', maxWidth: 640 }}>
            <div style={{ width: 60, height: 60, borderRadius: 30, background: COLORI_AV[i % COLORI_AV.length], display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: 28, color: '#FFFFFF' }}>{nome[0].toUpperCase()}</div>
            <div style={{ fontFamily: 'Inter, sans-serif', color: '#FFFFFF' }}>
              <div style={{ fontSize: 22, opacity: 0.7, fontWeight: 600 }}>{nome}</div>
              <div style={{ ...stileFont(g.fontTitoli), fontSize: 38, lineHeight: 1.1, color: i === arrivati - 1 ? g.accento : '#FFFFFF', textTransform: 'uppercase' }}>{parola}</div>
            </div>
          </div>
        );
      })}
      {/* contatore: sopra la colonna dei commenti, a destra, dentro x 920 */}
      <div style={{ position: 'absolute', left: 720, top: 1380, width: 190, display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: entra(fr, 0, 8) }}>
        <svg width={96} height={88} viewBox="0 0 24 22" style={{ transform: `scale(${battito.toFixed(3)})`, filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.45))' }}>
          <path d="M12 21.6 10.3 20C4.3 14.6.4 11 .4 6.6.4 3 3.2.3 6.7.3c2 0 3.9.9 5.3 2.4C13.4 1.2 15.3.3 17.3.3c3.5 0 6.3 2.7 6.3 6.3 0 4.4-3.9 8-9.9 13.4z" fill="#FF3B5C" />
        </svg>
        <div style={{ fontFamily: 'Inter, sans-serif', fontWeight: 800, fontSize: 44, color: '#FFFFFF', textShadow: OMBRA, marginTop: 6 }}>{cifra}</div>
      </div>
    </AbsoluteFill>
  );
};

// --- 7. cursore del mouse che clicca (01/12) ---
// Entra da in basso a destra, arriva sul punto (x, y nel video verticale), si abbassa un attimo e il cerchio del clic si allarga.
const CLIC = 16;
const Cursore: React.FC<{ x: number; y: number; len: number; g: GraficaStile }> = ({ x, y, len, g }) => {
  const fr = useCurrentFrame();
  const px = Math.min(900, Math.max(60, x * W)), py = Math.min(1500, Math.max(250, y * H));
  const va = entra(fr, 0, CLIC - 2);
  const cx = px + (1 - va) * 260, cy = py + (1 - va) * 320;
  const giu = interpolate(fr, [CLIC - 1, CLIC + 1, CLIC + 5], [1, 0.82, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const onda = interpolate(fr, [CLIC, CLIC + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const via = esce(fr, len, 6) * entra(fr, 0, 4);
  return (
    <AbsoluteFill style={{ opacity: via }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        {fr >= CLIC ? (
          <>
            <circle cx={px} cy={py} r={20 + 70 * onda} fill={g.accento} fillOpacity={0.25 * (1 - onda)} stroke={g.accento} strokeWidth={5} strokeOpacity={1 - onda} />
            <circle cx={px} cy={py} r={18} fill={g.accento} fillOpacity={0.35 * (1 - onda * 0.6)} />
          </>
        ) : null}
        <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${(2.6 * giu).toFixed(3)})`} style={{ filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.45))' }}>
          <path d="M0 0 L0 22 L5.5 16.8 L9.4 25.4 L13 23.8 L9.2 15.4 L16.4 15.4 Z" fill="#FFFFFF" stroke="#0B0B0B" strokeWidth={1.4} strokeLinejoin="round" />
        </g>
      </svg>
    </AbsoluteFill>
  );
};

export const Mattoni: React.FC<{ piano: Piano; g: GraficaStile; totale: number; sfx: number }> = ({ piano, g, totale, sfx }) => {
  const tp = g.titoloProdotto ? piano.titoloProdotto : undefined;
  const et = g.etichette ? (piano.etichette || []).filter((e) => f(e.at) < totale - 4) : [];
  const cm = g.commenta ? piano.commenta : undefined;
  const lenC = cm ? Math.min(f(cm.dur), Math.max(0, totale - 2)) : 0;
  const dentro = <T extends { at: number; dur: number }>(x: T) => f(x.at) < totale - f(1) ? [{ ...x, len: Math.max(8, Math.min(f(x.dur), totale - f(x.at))) }] : [];
  const gu = g.guide ? (piano.guide || []).flatMap(dentro) : [];
  const co = g.commenti && piano.commenti ? dentro(piano.commenti) : [];
  const cu = g.cursore ? (piano.cursore || []).flatMap(dentro) : [];
  const pd = g.primaDopo ? (piano.primaDopo || []).filter((p) => f(p.at) < totale - f(1)) : [];
  return (
    <>
      {tp && f(tp.at) < totale - 4 ? (
        <Sequence from={f(tp.at)} durationInFrames={Math.max(8, Math.min(f(tp.dur), totale - f(tp.at)))}>
          <TitoloProdotto marca={tp.marca} modello={tp.modello} len={Math.max(8, Math.min(f(tp.dur), totale - f(tp.at)))} g={g} />
        </Sequence>
      ) : null}
      {et.map((e, i) => {
        const len = Math.max(8, Math.min(f(e.dur), totale - f(e.at)));
        return <Sequence key={`et${i}`} from={f(e.at)} durationInFrames={len}><Etichetta e={e} len={len} g={g} /></Sequence>;
      })}
      {pd.length ? <PrimaDopo piano={{ ...piano, primaDopo: pd }} g={g} /> : null}
      {gu.map((x, i) => <Sequence key={`gu${i}`} from={f(x.at)} durationInFrames={x.len}><Guide testo={x.testo} scuro={x.scuro} len={x.len} g={g} /></Sequence>)}
      {co.map((x, i) => <Sequence key={`co${i}`} from={f(x.at)} durationInFrames={x.len}><Commenti parola={x.parola} len={x.len} g={g} /></Sequence>)}
      {cu.map((x, i) => <Sequence key={`cu${i}`} from={f(x.at)} durationInFrames={x.len}><Cursore x={x.x} y={x.y} len={x.len} g={g} /></Sequence>)}
      {cm && lenC > 20 ? <Sequence from={totale - lenC} durationInFrames={lenC}><Commenta parola={cm.parola} riga={cm.riga} len={lenC} g={g} /></Sequence> : null}
      {sfx > 0 ? (
        <>
          {tp && f(tp.at) < totale - 4 ? <Sfx nome="impatto" da={f(tp.at)} volume={0.4 * sfx} /> : null}
          {et.map((e, i) => <Sfx key={`es${i}`} nome="ui_in" da={f(e.at) + 4} volume={0.45 * sfx} />)}
          {cm && lenC > 20 ? <Sfx nome="ui_conferma" da={totale - lenC} volume={0.5 * sfx} /> : null}
          {pd.map((x, i) => <Sfx key={`pds${i}`} nome="whoosh" da={f(x.at)} volume={0.45 * sfx} />)}
          {gu.map((x, i) => <Sfx key={`gus${i}`} nome="impatto" da={f(x.at) + 6} volume={0.35 * sfx} />)}
          {co.flatMap((x, i) => [0, 2, 4].map((k) => <Sfx key={`cos${i}-${k}`} nome="ui_in" da={f(x.at) + k * OGNI} volume={0.3 * sfx} />))}
          {cu.map((x, i) => <Sfx key={`cus${i}`} nome="ui_conferma" da={f(x.at) + CLIC} volume={0.4 * sfx} />)}
        </>
      ) : null}
    </>
  );
};
