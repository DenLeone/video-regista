import React from 'react';
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { loadFont } from '@remotion/google-fonts/SofiaSans';
import { loadFont as loadTitoli } from '@remotion/google-fonts/SofiaSansExtraCondensed';
import { Ambiente, ANTICIPO_GANCIO, aMano, visoPerTitolo, Clips, Luci, f, Inserti, Sfx, Sottolineatura, SuoniScritte, slancio, tempiScritta, usaFps, via, volumeSfx, Icone, MusicaSotto } from './comune';
import { Keyword, Piano, W } from './piano';
import { dentro, SICURA } from './testo';
import { topInZona, ZONA } from './zone';
import { Box, topLontanoDalViso, visoTra } from './viso';
import { ProveVisive } from './ProveVisive';
import { ColpiAtto, Obiettivo } from './Hollywood';
import { LuceAnamorfica } from './LuceAnamorfica';

// Stile "Cinematico" (dai 3 esempi di Denis, 18/10): spot di prodotto, immagini calde con
// vignettatura, sottotitoli bianchi una parola alla volta al centro, titoli Montserrat neri
// e stretti con un'etichetta piccola sopra (marca) e un sottotitolo giallo sotto (il dato).

// caratteri BlackDen (1/12, coppia «Impatto»): titoli Sofia Sans Extra Condensed, il resto Sofia Sans (prima tutto Montserrat)
const { fontFamily: TESTO } = loadFont('normal', { weights: ['500', '600', '700'], subsets: ['latin'] });
const { fontFamily: TITOLI } = loadTitoli('normal', { weights: ['900'], subsets: ['latin'] });
const GIALLO = '#F5B041'; // ambra della Style Guide (1/12), prima giallo #FFE62E
const FONDO = '#0A0806';
const OMBRA = '0 4px 24px rgba(0,0,0,0.45), 0 1px 3px rgba(0,0,0,0.6)';
// sottotitoli: contorno scuro stretto in più, così restano leggibili anche sui B-roll chiari
// (tasti lilla della 980, prova locale del 20/10: bianco su lilla con la sola ombra morbida)
const OMBRA_PAROLE = '0 0 2px rgba(0,0,0,0.7), 0 2px 8px rgba(0,0,0,0.55), 0 4px 26px rgba(0,0,0,0.4)';
// look caldo sulle clip: un filo di contrasto e saturazione, tinta calda leggera; senza
// scurire (Giacca autunnale, 18/10: con l'I-Log convertito il volto quasi non si vedeva)
// colori sempre naturali (Denis, 25/10): nessun filtro sul girato
const LOOK: string | undefined = undefined;
const CENTRO_PAROLE = 1100; // y del centro dei sottotitoli
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type Gruppo = { at: number; fine: number; testo: string };

const pulisci = (w: string) => w.replace(/^[«"“(]+|[»"”).,;:!?…]+$/g, '');
const lettere = (w: string) => (w.match(/[a-zà-ÿ0-9]/gi) || []).length;

// parole → gruppi da mostrare. Le parole di 1–2 lettere ("di", "è", "la") vanno con la
// successiva (da sole lampeggerebbero per un decimo); ogni gruppo resta fino al successivo
// se arriva presto. Durante un titolo i sottotitoli spariscono: si legge il titolo.
// punteggiatura: le parole restano come dette, virgole e punti compresi (stile Esplicativo)
export function gruppiParole(parole: Piano['parole'] = [], titoli: Keyword[] = [], punteggiatura = false): Gruppo[] {
  const out: Gruppo[] = [];
  const pul = (w: string) => (punteggiatura ? w.trim() : pulisci(w));
  for (let i = 0; i < parole.length; i++) {
    let testo = pul(parole[i].w);
    if (!testo || (punteggiatura && !lettere(testo))) continue;
    const at = parole[i].at;
    let fine = at + parole[i].dur;
    const dopo = parole[i + 1];
    if (lettere(testo) <= 2 && dopo && (punteggiatura ? lettere(pul(dopo.w)) : pul(dopo.w)) && dopo.at - fine < 0.35) {
      testo = `${testo} ${pul(dopo.w)}`;
      fine = dopo.at + dopo.dur;
      i++;
    }
    out.push({ at, fine, testo });
  }
  out.forEach((g, k) => {
    const dopo = out[k + 1];
    g.fine = dopo && dopo.at - g.fine < 0.5 ? dopo.at : g.fine + 0.2;
  });
  // il gancio entra ANTICIPO_GANCIO prima della sua parola (tempiScritta): anche lì i sottotitoli tacciono (3/12)
  const da = (t: Keyword) => t.at - (t.gancio ? ANTICIPO_GANCIO : 0);
  return out
    .filter((g) => !titoli.some((t) => g.at >= da(t) - 0.05 && g.at < t.at + t.dur))
    .map((g) => {
      const t = titoli.find((x) => da(x) > g.at && da(x) < g.fine);
      return t ? { ...g, fine: da(t) } : g;
    })
    .filter((g) => g.fine - g.at >= 0.1);
}

const Parola: React.FC<{ testo: string; len: number }> = ({ testo, len }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 5); // sale veloce e si posa (30/11: prima scalava da 0,9, il «pop» di serie)
  const esce = interpolate(fr, [len - 2, len], [1, 0], clamp);
  const fs = dentro(testo, { famiglia: TESTO, peso: 700 }, Math.min(70, SICURA.larghezza / Math.max(1, testo.length * 0.6)));
  return (
    <AbsoluteFill>
      <div style={{
        position: 'absolute', top: CENTRO_PAROLE - fs * 0.6, left: SICURA.lato, right: SICURA.lato, textAlign: 'center',
        fontFamily: TESTO, fontWeight: 700, fontSize: fs, lineHeight: 1.2, color: '#FFFFFF', letterSpacing: '-0.01em',
        textShadow: OMBRA_PAROLE, opacity: Math.min(1, entra * 3, esce), transform: `translateY(${(1 - entra) * 14}px)`,
      }}>
        {testo}
      </div>
    </AbsoluteFill>
  );
};

// titolo: etichetta piccola (tag), nome o dato grande (word), sottotitolo giallo (note).
// Movimento da montatore (30/11, prima entrava sfocato tutto insieme a orologio): la parola grande arriva per prima, con
// slancio, sull'accento della parola detta (scripts/regia.mjs); etichetta e nota la seguono con un ritardo che cresce con la
// loro lunghezza, ognuna con la sua corsa. Esce accelerando, senza sfocatura.
// blackden-v1: la sola parola `oro` del titolo in #F5B041, il resto bianco
const pulita = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}€%$]/gu, '');
const conOro = (word: string, oro?: string) => {
  if (!oro) return word;
  let fatto = false;
  return word.split(' ').map((w, i, tutte) => {
    const si = !fatto && pulita(w) === pulita(oro);
    if (si) fatto = true;
    return <span key={i} style={si ? { color: GIALLO } : undefined}>{w}{i < tutte.length - 1 ? ' ' : ''}</span>;
  });
};

const Titolo: React.FC<{ k: Keyword; len: number; viso?: Box | null }> = ({ k, len, viso }) => {
  const fr = useCurrentFrame();
  const esce = via(fr, len, 6);
  const pezzo = (da: number, corsa: number) => {
    const v = slancio(fr, da, 10);
    return { opacity: Math.min(1, v * 3) * (1 - esce), transform: `translateY(${(1 - v) * corsa - esce * 16}px)` };
  };
  // letterSpacing -0.045em: la misura del canvas non lo conta, il margine resta dalla parte sicura
  // stretto e alto: a pari larghezza il titolo può essere più grande di prima (128 col Montserrat)
  const fs = dentro(k.word.toUpperCase(), { famiglia: TITOLI, peso: 900 }, Math.max(90, Math.min(170, SICURA.larghezza / Math.max(1, k.word.length * 0.48))));
  const note = (k.note || '').replace(/^\/\/\s*/, '');
  // etichetta e nota più grandi (1/12: a 40 e 50 px sul telefono non si leggevano)
  const alto = (k.tag ? 56 : 0) + fs * 0.92 + (note ? 68 : 0) + (k.gancio ? 34 : 0);
  const mano = aMano(k.word);
  // zone.json: dentro la zona sicura; col viso misurato mai sopra la faccia (sopra la testa o sotto il mento)
  const top = topLontanoDalViso(viso ?? null, topInZona(k.top ?? 380, alto), alto, ZONA);
  if (top == null) return null; // 4/12: né sopra la testa né sotto il mento c'è posto: meglio nessuna scritta che sulla faccia
  const dTag = 2 + Math.min(3, Math.round((k.tag || '').length / 6));
  const dNota = 3 + Math.min(6, Math.round(note.length / 4));
  return (
    <AbsoluteFill>
      {/* 1/12: via l'alone scuro dietro il titolo (sui B-roll chiari era una macchia): basta l'ombra delle lettere */}
      <div style={{
        // blackden-v1: il titolo del gancio sta in alto a sinistra; gli altri restano centrati
        position: 'absolute', top, left: SICURA.lato, right: SICURA.lato, display: 'flex', flexDirection: 'column', alignItems: k.gancio ? 'flex-start' : 'center',
        textAlign: k.gancio ? 'left' : 'center', fontFamily: TESTO, color: '#FFFFFF', textShadow: OMBRA,
        transform: `translateX(${mano.dx}px) rotate(${mano.rot}deg) scale(${mano.scala})`,
      }}>
        {k.tag ? <div style={{ fontWeight: 600, fontSize: 50, lineHeight: 1.1, ...pezzo(dTag, 16) }}>{k.tag}</div> : null}
        <div style={{ fontFamily: TITOLI, fontWeight: 900, fontSize: fs, lineHeight: 0.92, letterSpacing: '0', textTransform: 'uppercase', ...pezzo(0, 46) }}>{conOro(k.word, k.oro)}</div>
        {k.gancio ? <Sottolineatura larghezza={Math.min(900, fs * 0.46 * k.word.length)} colore={GIALLO} /> : null}
        {note ? <div style={{ fontWeight: 600, fontSize: 56, lineHeight: 1.15, color: GIALLO, letterSpacing: '-0.01em', marginTop: 4, ...pezzo(dNota, 24) }}>{note}</div> : null}
      </div>
    </AbsoluteFill>
  );
};

export const Cinematico: React.FC<Piano> = (piano) => {
  usaFps(piano);
  const sfx = volumeSfx(piano);
  const titoli = piano.keywords;
  const gruppi = gruppiParole(piano.parole, titoli);

  return (
    <AbsoluteFill style={{ backgroundColor: FONDO }}>
      <Obiettivo piano={piano}><Clips piano={piano} fondo={FONDO} filtro={LOOK} /></Obiettivo>
      <Luci piano={piano} sfx={sfx} />
      {/* tinta calda e vignettatura */}
      <AbsoluteFill style={{ backgroundColor: '#FF8A2A', mixBlendMode: 'soft-light', opacity: 0.1 }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 100% 80% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.28) 100%)' }} />

      <Inserti piano={piano} sfx={sfx} pieno={{ da: 240, a: CENTRO_PAROLE - 80 }} titoli={titoli.map((k) => ({ from: f(k.at), len: f(k.dur) }))} />
      <ProveVisive piano={piano} />
      <Icone piano={piano} sfx={sfx} sopra={CENTRO_PAROLE - 80} />
      <MusicaSotto piano={piano} />
      <Ambiente piano={piano} />

      {gruppi.map((g, i) => (
        <Sequence key={`p${i}`} from={f(g.at)} durationInFrames={Math.max(2, f(g.fine) - f(g.at))}>
          <Parola testo={g.testo} len={Math.max(2, f(g.fine) - f(g.at))} />
        </Sequence>
      ))}

      {titoli.map((k, i) => {
        const t = tempiScritta(k);
        return (
          <Sequence key={`t${i}`} from={t.from} durationInFrames={t.len}>
            <Titolo k={k} len={t.len} viso={visoPerTitolo(piano, k.at, k.at + k.dur)} />
            {piano.hollywood && k.gancio ? <div style={{ position: 'absolute', left: 60, width: 960, top: Math.max(240, (k.top ?? 900) - 20), height: 300, overflow: 'hidden' }}><LuceAnamorfica attiva da={ANTICIPO_GANCIO} /></div> : null}
          </Sequence>
        );
      })}

      {/* 1/12: un colpo sul gancio e sulle cifre, non più impatto + soffio su ogni titolo */}
      <SuoniScritte scritte={titoli} sfx={sfx} />
      <ColpiAtto piano={piano} sfx={sfx} />
    </AbsoluteFill>
  );
};
