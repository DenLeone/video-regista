import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { loadFont as loadAnton } from '@remotion/google-fonts/Anton';
import { loadFont as loadMarker } from '@remotion/google-fonts/PermanentMarker';
import { loadFont as loadSofia } from '@remotion/google-fonts/SofiaSans';
import { aMano, Clips, f, Icone, MusicaSotto, Sfx, Sottolineatura, SuoniScritte, slancio, tempiScritta, usaFps, volumeSfx } from './comune';
import { Clip, durataClip, Keyword, Piano } from './piano';
import { DEBOLI, dentro, norm, SICURA } from './testo';
import { ZONA } from './zone';
import { formaRiquadro, topSottotitoli, Y_SOTTOTITOLI } from './kalLayout';

// Stile "Kal" (dai 3 esempi in 12 · Risorse/Kal, 10/11): persona seduta, inquadratura fissa, pochi tagli.
// Una parola grande alla volta in maiuscolo stretto giallo senape nel terzo alto, a volte attraversata da
// una parola scritta a mano in rosso; sottotitoli sempre, piccoli e bianchi, 3–4 parole all'altezza del
// petto. I B-roll non vanno a tutto schermo: stanno in un riquadro su un tappetino da taglio verde
// (scelta di Denis al posto del fondo rosso a griglia dei riferimenti). Niente chiusura con l'handle.

const { fontFamily: ANTON } = loadAnton('normal', { weights: ['400'], subsets: ['latin'] });
const { fontFamily: MARKER } = loadMarker('normal', { weights: ['400'], subsets: ['latin'] });
// sottotitoli nei caratteri BlackDen (1/12, prima Montserrat); la parola grande resta Anton, la firma di Kal
const { fontFamily: SOFIA } = loadSofia('normal', { weights: ['600', '700'], subsets: ['latin'] });
const TIFFANY = '#81D8D0';
const BLU = '#1F4FE0';
const MAT = '#1F5A45';
const OMBRA = '0 4px 18px rgba(0,0,0,0.5), 0 1px 3px rgba(0,0,0,0.6)';
// 15/12 (Luna Ultra, pontile con sottotitolo bianco illeggibile su fondo chiaro): contorno scuro attorno alle lettere + ombra più piena
const OMBRA_SOTTO = '0 0 3px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.7), 0 2px 10px rgba(0,0,0,0.65)';
export const CONTORNO_SOTTO = { WebkitTextStroke: '3px rgba(0,0,0,0.85)', paintOrder: 'stroke fill' } as const;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// ---------- sottotitoli: gruppi di 3–4 parole, sempre ----------
type Gruppo = { at: number; fine: number; testo: string };
const pulisci = (w: string) => w.replace(/^[«"“(]+|[»"”).,;:!?…]+$/g, '');
export function gruppiKal(parole: Piano['parole'] = [], titoli: Keyword[] = []): Gruppo[] {
  type P = { w: string; at: number; fine: number };
  const out: Gruppo[] = [];
  let cur: P[] = [];
  const chiudi = (ws: P[]) => { if (ws.length) out.push({ at: ws[0].at, fine: ws[ws.length - 1].fine, testo: ws.map((x) => x.w).join(' ') }); };
  for (const p of parole) {
    const w = pulisci(String(p.w).trim());
    if (!w) continue;
    // nuovo gruppo: pausa, gruppo pieno (4 parole o ~22 lettere), o fine frase prima. A capo solo per lunghezza: una
    // parola debole in fondo passa al gruppo dopo, come farebbe un montatore («che uso tutti i» → «che uso tutti», 30/11)
    const pausa = cur.length > 0 && p.at - cur[cur.length - 1].fine > 0.45;
    const pieno = cur.length >= 4 || (cur.map((x) => x.w).join(' ').length + w.length > 22);
    if (cur.length && (pausa || pieno)) {
      const resto: P[] = [];
      while (!pausa && cur.length > 1 && DEBOLI.has(norm(cur[cur.length - 1].w))) resto.unshift(cur.pop() as P);
      chiudi(cur);
      cur = resto;
    }
    cur.push({ w, at: p.at, fine: p.at + p.dur });
    if (/[.!?]$/.test(String(p.w).trim())) { chiudi(cur); cur = []; }
  }
  chiudi(cur);
  out.forEach((g, k) => { const dopo = out[k + 1]; g.fine = dopo && dopo.at - g.fine < 0.5 ? dopo.at : g.fine + 0.2; });
  // durante una parola grande i sottotitoli tacciono: si legge quella
  // un gruppo cominciato sotto la parola grande ricompare appena lei esce (prima spariva tutto il gruppo:
  // sottotitoli assenti per un secondo e mezzo dopo ogni parola grande, banco 11/11)
  return out.map((g) => { const t = titoli.find((x) => g.at >= x.at - 0.05 && g.at < x.at + x.dur); return t ? { ...g, at: t.at + t.dur } : g; })
    .map((g) => { const t = titoli.find((x) => x.at > g.at && x.at < g.fine); return t ? { ...g, fine: t.at } : g; })
    .filter((g) => g.fine - g.at >= 0.1);
}

const Sottotitolo: React.FC<{ testo: string; len: number; forma: { top: number; height: number } | null }> = ({ testo, len, forma }) => {
  const fr = useCurrentFrame();
  const v = Math.min(interpolate(fr, [0, 3], [0, 1], clamp), interpolate(fr, [len - 2, len], [1, 0], clamp));
  // 58 (30/11, prima 50): a 50 sul telefono erano piccoli; i gruppi lunghi si stringono da soli per stare nella zona sicura
  const fs = dentro(testo, { famiglia: SOFIA, peso: 600 }, 58);
  return (
    <div style={{ position: 'absolute', top: forma ? topSottotitoli(ZONA, forma, fs * 1.2 * (testo.length > 20 ? 2 : 1), Y_SOTTOTITOLI - fs * 0.6) : Y_SOTTOTITOLI - fs * 0.6, left: SICURA.lato, right: SICURA.lato, textAlign: 'center',
      fontFamily: SOFIA, fontWeight: 600, fontSize: fs, lineHeight: 1.2, color: '#FFFFFF', textShadow: OMBRA_SOTTO, ...CONTORNO_SOTTO, opacity: v }}>
      {testo}
    </div>
  );
};

// ---------- parola grande, con la scritta a mano rossa ----------
const Parola: React.FC<{ k: Keyword; len: number; sopraRiquadro: boolean }> = ({ k, len, sopraRiquadro }) => {
  const fr = useCurrentFrame();
  // slancio (30/11): arriva dal basso e si posa, poco più grande che si stringe; prima un «pop» con rimbalzo
  const entra = slancio(fr, 0, 9);
  const esce = interpolate(fr, [len - 5, len], [1, 0], clamp);
  const parola = k.word.toUpperCase();
  // sopra il riquadro di un B-roll: una riga sola e più piccola, deve stare tra 250 e l'inizio del riquadro
  const righe = !sopraRiquadro && !k.altoMax && parola.length > 11 && parola.includes(' ') ? [parola.slice(0, parola.lastIndexOf(' ', Math.ceil(parola.length / 2) + 2)), parola.slice(parola.lastIndexOf(' ', Math.ceil(parola.length / 2) + 2) + 1)] : [parola];
  // altoMax (topVisoKal): poco spazio sopra la testa → una riga alta al massimo quanto lo spazio (meno il tag), senza scritta a mano che sconfina
  const massimo = sopraRiquadro ? (k.tag ? 100 : 150) : k.altoMax ? Math.max(48, Math.min(240, Math.floor((k.altoMax - (k.tag ? 52 : 0)) / 0.95))) : 240;
  const fs = Math.min(massimo, ...righe.map((r) => dentro(r, { famiglia: ANTON, peso: 400 }, massimo)));
  const mano = (k.note || '').replace(/^\/\/\s*/, '').trim();
  // la scritta a mano parte quando la parola è arrivata, e una parola lunga si scrive più piano
  const scrive = slancio(fr, 5, 8 + Math.min(4, Math.round(mano.length / 3)));
  const deriva = aMano(k.word); // 1/12: posata a occhio, non al centro esatto
  const top = k.topViso ?? ZONA.sicura.y0; // sempre in alto, al bordo alto della zona sicura (l'AI a volte manda il top degli altri stili: si ignora); fuori dal viso se misurato (topViso, 15/12)
  return (
    <AbsoluteFill style={{ opacity: esce }}>
      <div style={{ position: 'absolute', top, left: SICURA.lato - 40, right: SICURA.lato - 40, textAlign: 'center',
        transform: `translateX(${deriva.dx}px) rotate(${deriva.rot}deg) scale(${deriva.scala})` }}>
        {k.tag ? <div style={{ fontFamily: ANTON, fontSize: 52, color: '#FFFFFF', letterSpacing: '0.02em', textShadow: OMBRA, opacity: Math.min(1, entra * 3) }}>{k.tag.toUpperCase()}</div> : null}
        {righe.map((r, i) => (
          <div key={i} style={{ fontFamily: ANTON, fontSize: fs, lineHeight: 0.95, color: TIFFANY, letterSpacing: '0.01em', textShadow: OMBRA,
            transform: `translateY(${(1 - entra) * (40 + 14 * i)}px) scale(${1.06 - 0.06 * entra})`, opacity: Math.min(1, entra * 3) }}>{r}</div>
        ))}
        {mano ? (
          <div style={{ position: 'relative', marginTop: -fs * 0.42, fontFamily: MARKER, fontSize: Math.min(110, fs * 0.62), color: BLU, lineHeight: 1,
            transform: 'rotate(-6deg)', textShadow: '0 3px 10px rgba(0,0,0,0.45)', clipPath: `inset(0 ${(1 - scrive) * 100}% 0 0)` }}>{mano}</div>
        ) : null}
        {k.gancio ? <Sottolineatura larghezza={Math.min(900, fs * 0.42 * Math.max(...righe.map((r) => r.length)))} colore={BLU} da={mano ? 10 : 4} /> : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- B-roll e immagini nel riquadro sul tappetino da taglio verde ----------
// larghezza: 1080 (Kal) o 1920 (Kal Orizzontale): il righello in alto arriva fino in fondo
export const Tappetino: React.FC<{ larghezza?: number }> = ({ larghezza = 1080 }) => (
  <AbsoluteFill style={{
    backgroundColor: MAT,
    backgroundImage: [
      'linear-gradient(rgba(255,255,255,0.32) 2px, transparent 2px)', 'linear-gradient(90deg, rgba(255,255,255,0.32) 2px, transparent 2px)',
      'linear-gradient(rgba(255,255,255,0.13) 1px, transparent 1px)', 'linear-gradient(90deg, rgba(255,255,255,0.13) 1px, transparent 1px)',
      'repeating-linear-gradient(45deg, rgba(255,255,255,0.07) 0 1px, transparent 1px 160px)',
    ].join(', '),
    backgroundSize: '150px 150px, 150px 150px, 30px 30px, 30px 30px, auto',
    backgroundPosition: '-1px -1px',
  }}>
    {/* righello in alto e a sinistra, come i tappetini veri */}
    {Array.from({ length: Math.ceil(larghezza / 150) }, (_, i) => (
      <div key={`n${i}`} style={{ position: 'absolute', top: 10, left: 150 * i + 6, fontFamily: SOFIA, fontWeight: 600, fontSize: 22, color: 'rgba(255,255,255,0.55)' }}>{i * 5}</div>
    ))}
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.35) 100%)' }} />
  </AbsoluteFill>
);

// Riquadro FISSO (Denis, 23/11: «mi abbassa la scheda prodotto nei tre quarti bassi»): stesso posto in ogni B-roll,
// con o senza parola grande, tutto dentro zone.json. Finisce a y1 della zona sicura; scende sotto i tasti di Instagram
// (y 970), quindi a destra si ferma a x 920 e, centrato (Denis, 23/11), a sinistra parte da x 160.
const Riquadro: React.FC<{ clip: Clip; len: number }> = ({ clip, len }) => {
  const fr = useCurrentFrame();
  const entra = slancio(fr, 0, 12);
  const ins = clip.inserto;
  const immagine = ins?.tipo === 'immagine';
  // 1/12: una foto prende la sua forma (la più grande che sta nello spazio del riquadro, al centro): prima un quadrato
  // stava in un riquadro alto con due bande nere sopra e sotto
  const ar = immagine && ins?.ar && ins.ar > 0.3 && ins.ar < 3.4 ? ins.ar : null;
  const forma = formaRiquadro(ZONA, ar);
  // sotto la parola grande (in alto da 250): prima il riquadro partiva da 240 e la parola ci finiva sopra (banco, 11/11)
  // Il prodotto deve vedersi GRANDE (Denis, 13/11: «la finestra è piccola e in basso»)
  return (
    <AbsoluteFill>
      <Tappetino />
      <div style={{ position: 'absolute', ...forma, borderRadius: 34, overflow: 'hidden',
        backgroundColor: '#0d0d0d', boxShadow: '0 30px 70px rgba(0,0,0,0.55), 0 6px 18px rgba(0,0,0,0.4)',
        transform: `translateY(${(1 - entra) * 90}px) scale(${0.96 + 0.04 * entra})`, opacity: Math.min(1, entra * 2.5) }}>
        {immagine && ins
          ? <Img src={staticFile(`media/${ins.file}`)} style={{ width: '100%', height: '100%', objectFit: ar ? 'cover' : 'contain', backgroundColor: '#111' }} />
          : ins
          ? <OffthreadVideo src={staticFile(`media/${ins.file}`)} startFrom={f(ins.start || 0)} endAt={f(ins.start || 0) + len} muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <OffthreadVideo src={staticFile(`media/${clip.file}`)} startFrom={f(clip.start)} endAt={f(clip.start) + len} muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
    </AbsoluteFill>
  );
};

// la forma del riquadro (card o B-roll) visibile durante un gruppo di sottotitoli, o null: i sottotitoli le stanno sotto (kalLayout.ts)
const formaDelGruppo = (g: Gruppo, riquadri: { c: Clip; da: number; len: number }[]) => {
  const r = riquadri.find(({ da, len }) => f(g.at) < da + len && f(g.fine) > da);
  if (!r) return null;
  const ins = r.c.inserto;
  const ar = ins?.tipo === 'immagine' && ins.ar && ins.ar > 0.3 && ins.ar < 3.4 ? ins.ar : null;
  return formaRiquadro(ZONA, ar);
};

export const Kal: React.FC<Piano> = (piano) => {
  usaFps(piano);
  const sfx = volumeSfx(piano);
  const titoli = piano.keywords;
  const gruppi = gruppiKal(piano.parole, titoli);
  let t = 0;
  const riquadri = piano.clips.map((c) => { const da = t; const len = Math.max(1, f(durataClip(c))); t += f(durataClip(c)); return { c, da, len }; })
    .filter(({ c }) => c.broll || c.inserto);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0A0A' }}>
      {/* il girato (la voce passa sempre da qui); i B-roll e le immagini ci vanno sopra nel riquadro */}
      {/* niente stacco che anticipa: il B-roll sta nel riquadro sul tappetino, non a tutto schermo */}
      <Clips piano={{ ...piano, zoomConcetti: false, microPush: false, clips: piano.clips.map((c) => ({ ...c, inserto: undefined, anticipo: undefined })) }} fondo="#0A0A0A" />
      {riquadri.map(({ c, da, len }, i) => (
        <Sequence key={`r${i}`} from={da} durationInFrames={len}>
          <Riquadro clip={c} len={len} />
        </Sequence>
      ))}
      <Icone piano={piano} sfx={sfx} />
      <MusicaSotto piano={piano} />

      {gruppi.map((g, i) => (
        <Sequence key={`s${i}`} from={f(g.at)} durationInFrames={Math.max(2, f(g.fine) - f(g.at))}>
          <Sottotitolo testo={g.testo} len={Math.max(2, f(g.fine) - f(g.at))} forma={formaDelGruppo(g, riquadri)} />
        </Sequence>
      ))}
      {titoli.map((k, i) => {
        const t = tempiScritta(k);
        return (
          <Sequence key={`k${i}`} from={t.from} durationInFrames={t.len}>
            <Parola k={k} len={t.len} sopraRiquadro={riquadri.some(({ da, len }) => f(k.at) < da + len && f(k.at + k.dur) > da)} />
          </Sequence>
        );
      })}
      <SuoniScritte scritte={titoli} sfx={sfx} />
    </AbsoluteFill>
  );
};
