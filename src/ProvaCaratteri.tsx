// Caratteri BlackDen (Denis, 30/11: «al posto di Montserrat e Inter»): tre coppie titoli + sottotitoli sullo stesso foglio,
// con le scritte vere degli stili (gancio col prezzo, titolo, parola grande sugli strati, sottotitoli, accenti ed euro).
//   ProvaCaratteri con props {"coppia": "officina" | "cinema" | "impatto"}
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { dentro } from './testo';
import { loadFont as plexCondensato } from '@remotion/google-fonts/IBMPlexSansCondensed';
import { loadFont as plex } from '@remotion/google-fonts/IBMPlexSans';
import { loadFont as plexMono } from '@remotion/google-fonts/IBMPlexMono';
import { loadFont as instrumentSerif } from '@remotion/google-fonts/InstrumentSerif';
import { loadFont as instrumentSans } from '@remotion/google-fonts/InstrumentSans';
import { loadFont as sofiaStretto } from '@remotion/google-fonts/SofiaSansExtraCondensed';
import { loadFont as sofia } from '@remotion/google-fonts/SofiaSans';

const L = { subsets: ['latin'] as ['latin'] };
const PLEX_C = plexCondensato('normal', { weights: ['600', '700'], ...L }).fontFamily;
const PLEX = plex('normal', { weights: ['500', '600'], ...L }).fontFamily;
const MONO = plexMono('normal', { weights: ['500'], ...L }).fontFamily;
const SERIF = instrumentSerif('normal', { weights: ['400'], ...L }).fontFamily;
instrumentSerif('italic', { weights: ['400'], ...L });
const INSTR = instrumentSans('normal', { weights: ['500', '600'], ...L }).fontFamily;
const SOFIA_S = sofiaStretto('normal', { weights: ['800', '900'], ...L }).fontFamily;
const SOFIA = sofia('normal', { weights: ['500', '600', '700'], ...L }).fontFamily;

type Coppia = 'officina' | 'cinema' | 'impatto';
type F = { famiglia: string; peso: number; corsivo?: boolean; maiuscolo?: boolean; spazio?: string };
const COPPIE: Record<Coppia, { n: number; nome: string; perche: string; titoli: F; etichetta: F; sotto: F; nomi: [string, string] }> = {
  officina: {
    n: 1, nome: 'Officina', perche: 'tecnico, da maker: stretto e preciso, cifre chiare',
    titoli: { famiglia: PLEX_C, peso: 700, spazio: '-0.02em' }, etichetta: { famiglia: MONO, peso: 500, spazio: '0.02em' },
    sotto: { famiglia: PLEX, peso: 600 }, nomi: ['IBM Plex Sans Condensed Bold', 'IBM Plex Sans SemiBold (etichette: Plex Mono)'],
  },
  cinema: {
    n: 2, nome: 'Cinema', perche: 'editoriale, da spot: graziato per i titoli, pulito sotto',
    titoli: { famiglia: SERIF, peso: 400, spazio: '-0.01em' }, etichetta: { famiglia: SERIF, peso: 400, corsivo: true },
    sotto: { famiglia: INSTR, peso: 600 }, nomi: ['Instrument Serif (e corsivo)', 'Instrument Sans SemiBold'],
  },
  impatto: {
    n: 3, nome: 'Impatto', perche: 'social deciso: altissimo e stretto, le parole lunghe ci stanno',
    titoli: { famiglia: SOFIA_S, peso: 900, maiuscolo: true, spazio: '0' }, etichetta: { famiglia: SOFIA, peso: 700, spazio: '0.04em' },
    sotto: { famiglia: SOFIA, peso: 600 }, nomi: ['Sofia Sans Extra Condensed Black', 'Sofia Sans SemiBold'],
  },
};
const GIALLO = '#FFE62E';
const OMBRA = '0 0 2px rgba(0,0,0,0.7), 0 2px 8px rgba(0,0,0,0.55), 0 4px 26px rgba(0,0,0,0.4)';
const stile = (f: F, fontSize: number): React.CSSProperties => ({
  fontFamily: f.famiglia, fontWeight: f.peso, fontStyle: f.corsivo ? 'italic' : 'normal', fontSize, letterSpacing: f.spazio,
  textTransform: f.maiuscolo ? 'uppercase' : 'none', lineHeight: 1,
});

export const ProvaCaratteri: React.FC<{ coppia: Coppia }> = ({ coppia }) => {
  const c = COPPIE[coppia] || COPPIE.officina;
  // ogni riga sta nella larghezza sicura (960): misurata nel carattere vero, come fanno gli stili
  const misura = (t: string, max: number) => dentro(c.titoli.maiuscolo ? t.toUpperCase() : t, { famiglia: c.titoli.famiglia, peso: c.titoli.peso }, max, 940);
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 70% at 50% 45%, #3a3129 0%, #1a1a1f 60%, #0c0d10 100%)', color: '#FFFFFF' }}>
      <div style={{ position: 'absolute', left: 60, right: 60, top: 110, ...stile(c.sotto, 30), opacity: 0.6, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
        Caratteri BlackDen · {c.n}/3 · {c.nome}
      </div>
      {/* il gancio a 0 s: cifra e prodotto */}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 250, textAlign: 'center', textShadow: OMBRA }}>
        <div style={stile(c.etichetta, c.etichetta.corsivo ? 54 : 38)}>Honor Watch X5i</div>
        <div style={{ ...stile(c.titoli, misura('59,90 €', 300)), marginTop: 10, whiteSpace: 'nowrap' }}>59,90 €</div>
        <div style={{ ...stile(c.sotto, 50), color: GIALLO, marginTop: 6 }}>il prezzo del Black Friday</div>
      </div>
      {/* un titolo del Cinematico / la parola grande di Kal */}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 720, textAlign: 'center', textShadow: OMBRA }}>
        <div style={{ ...stile(c.titoli, misura('Autonomia', 190)), whiteSpace: 'nowrap' }}>Autonomia</div>
        <div style={{ ...stile(c.sotto, 50), color: GIALLO, marginTop: 10 }}>fino a 14 giorni</div>
      </div>
      {/* strati (Ultra): parole piccole e la parola forte */}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 1050, textAlign: 'center', textShadow: OMBRA }}>
        <div style={stile({ ...c.sotto, peso: 500 }, 70)}>e la batteria dura</div>
        <div style={{ ...stile(c.titoli, misura('due settimane', 200)), color: GIALLO, marginTop: 8, whiteSpace: 'nowrap' }}>due settimane</div>
      </div>
      {/* sottotitoli come escono sopra il video */}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 1360, textAlign: 'center', textShadow: OMBRA }}>
        <div style={{ ...stile(c.sotto, 58), lineHeight: 1.2 }}>perché è più leggero</div>
        <div style={{ ...stile(c.sotto, 58), lineHeight: 1.2 }}>e l'ho usato per un mese</div>
      </div>
      <div style={{ position: 'absolute', left: 60, right: 60, top: 1600, textAlign: 'center' }}>
        <div style={{ ...stile(c.sotto, 40), opacity: 0.85 }}>à è é ì ò ù · À È Ì Ò Ù · € % 0123456789</div>
        <div style={{ ...stile(c.sotto, 28), opacity: 0.6, marginTop: 26, lineHeight: 1.4 }}>Titoli: {c.nomi[0]}<br />Sottotitoli: {c.nomi[1]}</div>
        <div style={{ ...stile(c.sotto, 28), opacity: 0.6, marginTop: 10 }}>{c.perche}</div>
      </div>
    </AbsoluteFill>
  );
};
