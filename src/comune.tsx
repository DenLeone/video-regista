import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from 'remotion';
import { Clip, durataClip, fpsDi, Piano } from './piano';
import { Box, ICONA, postoFasciaAlta, postoIcona, visoTra } from './viso';
import { microPush } from './camera';
import { ZONA } from './zone';
import { volumeAmbiente, volumeMusica } from './volumi';
import { LuceAnamorfica } from './LuceAnamorfica';

// Pezzi comuni a tutti gli stili: le clip con la voce, gli effetti sonori.

// secondi → fotogrammi agli fps del video. Ogni composizione chiama usaFps(piano) per prima cosa:
// un render fa una composizione sola, con fps fissi
let fpsVideo = fpsDi({});
export const usaFps = (piano: Pick<Piano, 'fps'>) => { fpsVideo = fpsDi(piano); };
export const f = (s: number) => Math.round(s * fpsVideo);

// 🎞️ movimento da montatore (30/11, Denis: «come montato a mano in DaVinci»): al posto della sfocata e del «pop» di serie
// una curva con slancio, come una chiave di DaVinci con le maniglie tirate: parte veloce e si posa piano, senza rimbalzo.
// `slancio(fr, da, durata)` va da 0 a 1; `via(fr, len, durata)` è l'uscita, che accelera e va (0 → 1 negli ultimi fotogrammi)
export const SLANCIO = Easing.bezier(0.16, 1, 0.3, 1);
export const slancio = (fr: number, da: number, durata: number) =>
  interpolate(fr, [da, da + durata], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: SLANCIO });
export const via = (fr: number, len: number, durata = 5) =>
  interpolate(fr, [len - durata, len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });

// ✋ niente simmetria perfetta (Denis, 1/12: «sembra fatto da un'AI»): ogni scritta ha la sua piccola deriva, sempre la stessa
// per lo stesso testo (niente caso a ogni render), come chi la posiziona a occhio: un po' di lato (meno per le parole lunghe,
// che riempiono la riga), appena inclinata, appena più grande o più piccola
export const aMano = (testo: string, forza = 1) => {
  let h = 2166136261;
  for (const c of testo) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const r = (k: number) => (((h >>> (k * 8)) & 255) / 127.5) - 1;
  const spazio = Math.max(0, 1 - testo.length / 14);
  return { dx: Math.round(r(0) * 30 * spazio * forza), rot: +(r(1) * 1.6 * forza).toFixed(2), scala: +(1 + r(2) * 0.04 * forza).toFixed(3) };
};

// ✍️ firma BlackDen (1/12): sotto il gancio una sottolineatura a pennarello che si disegna da sinistra, uguale in ogni stile.
// Due tratti sovrapposti di spessore diverso, leggermente storti: fatta a mano, non una riga da programma
export const Sottolineatura: React.FC<{ larghezza: number; colore: string; da?: number }> = ({ larghezza, colore, da = 4 }) => {
  const fr = useCurrentFrame();
  const v = slancio(fr, da, 12);
  const w = Math.max(120, larghezza);
  const d = `M 6 ${14} C ${w * 0.3} 6, ${w * 0.62} 20, ${w - 6} 9`;
  return (
    <svg width={w} height={28} style={{ display: 'block', margin: '6px auto 0', overflow: 'visible' }}>
      <path d={d} fill="none" stroke={colore} strokeWidth={13} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - v} opacity={0.95} />
      <path d={`M 14 18 C ${w * 0.35} 14, ${w * 0.6} 22, ${w - 18} 15`} fill="none" stroke={colore} strokeWidth={6} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - v} opacity={0.7} />
    </svg>
  );
};

// 🔈 suono delle scritte (Denis, 1/12: «sembra fatto da un'AI»): prima un whoosh su ogni titolo e ogni scheda, il suono da
// modello pronto. Ora solo dove pesa: un colpo deciso sul gancio a 0 s, un colpo leggero sulle cifre; il resto lo fa la voce
export const suonoScritta = (k: { word?: string; testo?: string; gancio?: boolean }): { nome: string; volume: number } | null =>
  k.gancio ? { nome: 'impatto', volume: 0.6 } : /\d/.test(k.word ?? k.testo ?? '') ? { nome: 'colpo', volume: 0.35 } : null;
export const SuoniScritte: React.FC<{ scritte: { at: number; word?: string; testo?: string; gancio?: boolean }[]; sfx: number }> = ({ scritte, sfx }) => (
  <>{sfx > 0 ? scritte.map((k, i) => { const s = suonoScritta(k); return s ? <Sfx key={`ss${i}`} nome={s.nome} da={f(k.gancio ? 0 : k.at + 0.1)} volume={s.volume * sfx} /> : null; }) : null}</>
);

// 🎣 gancio (30/11): la prima scritta è già tutta a schermo al fotogramma 0. La sua Sequence parte 0,7 s prima del video,
// così l'entrata dello stile è finita quando il video comincia (scripts/regia.mjs, gancioAlZero)
export const ANTICIPO_GANCIO = 0.7;
export const tempiScritta = (k: { at: number; dur: number; gancio?: boolean }, minimo = 1) => {
  const prima = k.gancio ? f(ANTICIPO_GANCIO) : 0;
  const len = Math.max(minimo, f(k.dur)) + prima;
  return { from: f(k.at) - prima, len };
};

// micro dissolvenza (2 fotogrammi) a inizio e fine: niente "click" sui tagli
export const sfuma = (len: number, base = 1) => (fr: number) => base * Math.max(0, Math.min(1, (fr + 1) / 2, (len - fr) / 2));

// ✂️ J/L-cut (7/12): l'audio della clip spostato rispetto all'immagine. Fotogrammi rispetto all'inizio dell'immagine:
// da = dove parte l'audio, a = dove finisce. Dove c'è un J/L l'audio va oltre di metà crossfade (CROSSFADE = 4 fotogrammi,
// scripts/jl-cut.mjs) e sale o scende in 4 fotogrammi, sovrapposto a quello della clip vicina; dove non c'è, la dissolvenza di 2 come sfuma
export const CROSSFADE = 4;
export function audioJL(jl: { inizio: number; fine: number }, len: number) {
  const m = CROSSFADE / 2;
  const da = jl.inizio ? f(jl.inizio) - m : 0;
  const a = jl.fine ? len + f(jl.fine) + m : len;
  const durata = a - da;
  const su = jl.inizio ? CROSSFADE : 2, giu = jl.fine ? CROSSFADE : 2;
  return { da, durata, volume: (fr: number) => Math.max(0, Math.min(1, (fr + 1) / su, (durata - fr) / giu)) };
}

// Una clip a tutto schermo. Le clip orizzontali vanno "contenute" sopra
// una copia sfocata di sé stesse, così non si perde metà inquadratura.
// `filtro`: correzione colore CSS dello stile (es. look caldo del Cinematico).
export const ClipView: React.FC<{ clip: Clip; len: number; fondo?: string; filtro?: string; muto?: boolean }> = ({ clip, len, fondo = '#0B1014', filtro, muto }) => {
  const src = staticFile(`media/${clip.file}`);
  const startFrom = f(clip.start);
  const endAt = startFrom + len;
  const scale = clip.punch ? 1.18 : 1;
  // clip in bianco e nero (stili su misura): si aggiunge al filtro dello stile
  if (clip.bn) filtro = `${filtro ?? ''} grayscale(1) contrast(1.06)`.trim();
  const mutaImmagine = Boolean(clip.audio || clip.muto || muto);
  const voce = clip.audio && !muto ? (
    <Audio src={staticFile(`media/${clip.audio.file}`)} startFrom={f(clip.audio.start)} endAt={f(clip.audio.start) + len} volume={sfuma(len)} />
  ) : null;
  const volume = sfuma(len, clip.volume ?? 1);
  if (clip.orient === 'h') {
    return (
      <AbsoluteFill style={{ backgroundColor: fondo }}>
        <OffthreadVideo src={src} startFrom={startFrom} endAt={endAt} muted
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: `blur(40px) brightness(0.55)${filtro ? ` ${filtro}` : ''}`, transform: 'scale(1.15)' }} />
        <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
          <OffthreadVideo src={src} startFrom={startFrom} endAt={endAt} muted={mutaImmagine} volume={volume}
            style={{ width: '100%', objectFit: 'contain', transform: `scale(${scale})`, filter: filtro }} />
        </AbsoluteFill>
        {voce}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ backgroundColor: fondo }}>
      <OffthreadVideo src={src} startFrom={startFrom} endAt={endAt} muted={mutaImmagine} volume={volume}
        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${scale})`, filter: filtro }} />
      {voce}
    </AbsoluteFill>
  );
};

// tutte le clip una dopo l'altra sulla timeline
// 📘 Style Guide 2.2 (1/12): l'hook. Se sulla prima frase c'è una prova visiva (foto, screenshot, notizia) i primi ≤3 s sono uno
// split-screen: la prova nella metà alta, il volto spostato nella metà bassa. Non dove le schede hanno già un loro posto
// (Kal ha il riquadro e qui l'inserto arriva tolto, l'Elaborato le mette sopra la testa, Ultra di lato) né con la persona ritagliata
export const splitHook = (piano: Piano) => {
  const c = piano.clips[0];
  const g = piano.grafica as { sulPetto?: boolean; cornice?: string } | undefined;
  if (!c || c.broll || !c.inserto || g?.sulPetto || (g?.cornice && g.cornice !== 'scheda') || piano.clips.some((x) => x.ritaglio)) return 0;
  return Math.min(f(durataClip(c)), f(3));
};
const SPLIT_Y = 480; // il volto scende di un quarto: la sua metà alta finisce nella metà bassa dello schermo
// il viso per i titoli: durante lo split è sceso di SPLIT_Y (senza misure: tutta la metà bassa), così il gancio sta sopra, sulla prova
export const visoPerTitolo = (piano: Piano, da: number, a: number): Box | null => {
  const v = visoTra(piano.viso, da, a);
  if (!splitHook(piano) || f(da) >= splitHook(piano)) return v;
  return v ? { ...v, alto: v.alto + SPLIT_Y, basso: Math.min(1920, v.basso + SPLIT_Y) } : { alto: 960, basso: 1530, sx: 0, dx: 1080 };
};

// il mento (y in px) per i sottotitoli tra da e a: dalle misure di testa e mento (piano.mento) o dal viso (piano.viso); nello
// split-screen il volto è sceso di SPLIT_Y (senza misure: tutta la metà bassa, quindi i sottotitoli vanno in fondo alla zona)
export const mentoSottotitoli = (piano: Piano, da: number, a: number): number | null => {
  const m = (piano.mento || []).filter(([t]) => t >= da - 0.5 && t <= a + 0.5).map((x) => x[2]);
  const v = visoTra(piano.viso, da, a);
  let y = m.length ? Math.max(...m) : v ? v.basso : null;
  const split = splitHook(piano);
  if (split && f(da) < split) y = y == null ? ZONA.sicura.y1 : y + SPLIT_Y;
  return y;
};

// 🔍 zoom sui concetti (Denis, 2/12, dal DNA: «zoom buoni»): sulle parole forti (cifre dette, parole delle scritte grandi, parole
// chiave degli strati) il volto fa un punch-in rapido all'8% che si posa, tiene ~2 s e torna morbido. Al massimo uno ogni 3 s,
// mai nei primi 3 s (c'è il micro-zoom dell'hook), mai sui B-roll, mai a cavallo di un taglio. Spento con piano.zoomConcetti
// false (Kal) e con la persona ritagliata (il ritaglio sopra non combacerebbe)
export const momentiConcetto = (piano: Piano): number[] => {
  if (piano.zoomConcetti === false || piano.clips.some((x) => x.ritaglio)) return [];
  const forti = new Set((piano.enfasi || []).flatMap((e) => String(e).toLowerCase().split(/\s+/)));
  const t = [
    ...(piano.keywords || []).filter((k) => !k.gancio).map((k) => k.at + 0.12),
    ...(piano.parole || []).filter((p) => /\d/.test(p.w) || forti.has(p.w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))).map((p) => p.at),
  ].filter((x) => x >= 3).sort((a, b) => a - b);
  const passo = piano.zoomConcetti === 'pochi' ? 5 : piano.zoomConcetti === 'tanti' ? 2 : 3;
  const tenuti: number[] = [];
  for (const x of t) if (!tenuti.length || x - tenuti[tenuti.length - 1] >= passo) tenuti.push(x);
  return tenuti.map((x) => f(x));
};
const TIENI_ZOOM = 2.2;
export const zoomConcetto = (fr: number, momenti: number[], da: number, a: number) => {
  const t = [...momenti].reverse().find((m) => m <= fr && m >= da && m < a);
  if (t == null) return 1;
  const fine = Math.min(a, t + f(TIENI_ZOOM));
  if (fr >= fine) return 1;
  const su = slancio(fr, t, 4);
  const giu = interpolate(fr, [fine - 6, fine], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  return 1 + 0.08 * su * (fine === a ? 1 : 1 - giu); // a fine clip resta su fino al taglio: il taglio lo riporta a 100%
};

// 💡 transizione di luce (2/12, dal DNA: «transizioni light leak ed effetti sonori sincronizzati»): sul taglio prima di una clip con
// `luce` una luce calda attraversa lo schermo (ambra e bianco, «screen»: schiarisce, non ricolora il girato) in 12 fotogrammi, con un
// soffio basso. La sceglie l'AI sui cambi forti; al massimo una ogni 4 s
const LUCE = 12;
const LuceView: React.FC<{ seme: number }> = ({ seme }) => {
  const fr = useCurrentFrame();
  const v = interpolate(fr, [0, LUCE / 2, LUCE], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin) });
  const x = interpolate(fr, [0, LUCE], [-20, 120]) + (seme % 3) * 6;
  return (
    <AbsoluteFill style={{ mixBlendMode: 'screen', opacity: v, pointerEvents: 'none',
      background: `radial-gradient(ellipse 60% 85% at ${x}% ${35 + (seme % 5) * 6}%, rgba(255,236,200,0.95), rgba(245,176,65,0.7) 35%, rgba(231,76,60,0.25) 60%, rgba(0,0,0,0) 80%)` }} />
  );
};
export const Luci: React.FC<{ piano: Piano; sfx?: number }> = ({ piano, sfx = 0 }) => {
  let t = 0;
  const tagli: number[] = [];
  for (const c of piano.clips) { if (c.luce && t > 0 && (!tagli.length || t - tagli[tagli.length - 1] >= f(4))) tagli.push(t); t += f(durataClip(c)); }
  return (
    <>
      {tagli.map((at, i) => (
        <React.Fragment key={`lu${i}`}>
          <Sequence from={Math.max(0, at - LUCE / 2)} durationInFrames={LUCE}><LuceView seme={i} /></Sequence>
          {sfx > 0 ? <Sfx nome="whoosh" da={at - 6} volume={0.3 * sfx} /> : null}
        </React.Fragment>
      ))}
    </>
  );
};

export const Clips: React.FC<{ piano: Piano; fondo?: string; filtro?: string; muto?: boolean }> = ({ piano, fondo, filtro, muto }) => {
  const fr = useCurrentFrame();
  // 📘 Style Guide 2.2: micro-zoom continuo 100% → 106% sul volto nei primi 3 s (poi resta lì fino al taglio). Non con la persona
  // ritagliata: il ritaglio sopra non combacerebbe più. In `soloSottotitoli`: video intatto al 100%, zero zoom.
  const zoomHook = piano.soloSottotitoli || piano.clips.some((x) => x.ritaglio) ? 1 : interpolate(fr, [0, f(3)], [1, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const split = piano.soloSottotitoli ? 0 : splitHook(piano);
  const concetti = piano.soloSottotitoli ? [] : momentiConcetto(piano);
  const push = !piano.soloSottotitoli && piano.microPush !== false && !piano.clips.some((x) => x.ritaglio);
  let cursor = 0;
  return (
    <>
      {piano.clips.map((c, i) => {
        const from = cursor;
        const len = Math.max(1, f(durataClip(c)));
        cursor += f(durataClip(c));
        // stacco che anticipa (1/12, scripts/regista.mjs tagliaSegmenti): il B-roll si vede già sopra la fine della clip prima, muto
        const prima = c.anticipo ? Math.min(f(c.anticipo), from) : 0;
        return (
          <React.Fragment key={`c${i}`}>
            {prima > 0 ? (
              <Sequence from={from - prima} durationInFrames={prima}>
                <ClipView clip={{ ...c, start: c.start - prima / f(1), audio: undefined, muto: true }} len={prima} fondo={fondo} filtro={filtro} muto />
              </Sequence>
            ) : null}
            <Sequence from={from} durationInFrames={len}>
              {!c.broll ? (
                <AbsoluteFill style={{ transform: `translateY(${i === 0 && fr < split ? SPLIT_Y : 0}px) scale(${(from < f(3) ? zoomHook : microPush(fr, from, len, push)) * zoomConcetto(fr, concetti, from, from + len)})`, transformOrigin: '50% 40%' }}>
                  <ClipView clip={c} len={len} fondo={fondo} filtro={filtro} muto={muto || Boolean(c.jl)} />
                </AbsoluteFill>
              ) : <ClipView clip={c} len={len} fondo={fondo} filtro={filtro} muto={muto} />}
            </Sequence>
            {c.jl && !c.broll && !muto ? (() => {
              const a = audioJL(c.jl, len);
              return (
                <Sequence from={from + a.da} durationInFrames={a.durata} layout="none">
                  <Audio src={staticFile(`media/${c.file}`)} startFrom={f(c.start) + a.da} volume={(x) => a.volume(x) * (c.volume ?? 1)} />
                </Sequence>
              );
            })() : null}
          </React.Fragment>
        );
      })}
    </>
  );
};

// volume base degli effetti, calcolato dal montaggio in base al livello della voce
export const volumeSfx = (piano: Piano) => (piano.sfx === false ? 0 : Math.max(0, Math.min(1, piano.sfx?.volume ?? 0.25)));

// un effetto sonoro (public/sfx, generati da scripts/genera-sfx.mjs) a partire dal fotogramma `da`
export const Sfx: React.FC<{ nome: string; da: number; volume: number }> = ({ nome, da, volume }) => (
  <Sequence from={Math.max(0, da)} durationInFrames={f(2)} layout="none">
    <Audio src={staticFile(nome.includes('/') ? nome : `sfx/${nome}.wav`)} volume={volume} />
  </Sequence>
);

// ---------- musica sotto la voce (sempre dal 7/12, tranne «Musica: no» nel brief) ----------
// Entra in 0,6 s, esce in 1,5 s sull'ultimo fotogramma; mentre Denis parla scende a meno della metà
// (~ -8 dB) con rampe di 0,3 s, nelle pause e sui B-roll senza parlato torna su
export const MusicaSotto: React.FC<{ piano: Piano }> = ({ piano }) => {
  const m = piano.musica;
  // sidechain (4/12): la musica la mette scripts/mix-finale.mjs dopo il render, abbassata dalla voce vera
  if (!m || m.sidechain) return null;
  const totale = piano.clips.reduce((t, c) => t + durataClip(c), 0);
  const sec = f(1);
  // Style Guide 5.3 (1/12): entra già al suo livello e si TAGLIA secca 1,5 s prima della fine (o al vuoto, src/volumi.ts):
  // la frase finale resta a voce nuda; nelle pause lunghe sale (alzata) e torna giù prima della voce
  return <Audio src={staticFile(m.file)} loop startFrom={f(m.da || 0)} volume={(fr) => volumeMusica(fr / sec, m, totale, piano.vuoto?.at)} />;
};

// 🌫️ fondo della stanza (3/12): in loop per tutto il video, a metà volume mentre si parla (rampe di 0,3 s, Style Guide 5.3),
// pieno nelle pause e sui tagli. Alla fine non si taglia con la musica: la frase finale resta nella sua stanza (tranne i 0,40 s del vuoto)
export const Ambiente: React.FC<{ piano: Piano }> = ({ piano }) => {
  const a = piano.ambiente;
  if (!a) return null;
  const sec = f(1);
  const parlato = (piano.parole || []).map((p) => [p.at, p.at + p.dur] as const);
  return <Audio src={staticFile(a.file)} loop volume={(fr) => volumeAmbiente(fr / sec, parlato, piano.vuoto?.at)} />;
};

// ---------- inserti: schede arrotondate sopra l'inquadratura ----------
// Mentre Denis parla di qualcosa che c'è in un file (registrazione dello schermo, screenshot, foto,
// B-roll del prodotto) la scheda entra dal basso, resta sospesa sopra l'inquadratura ed esce verso
// l'alto. Più clip di fila con lo stesso inserto = una sola scheda, senza rientrare.
export type PezzoInserto = { from: number; len: number; ins: NonNullable<Clip['inserto']> };
export type Scheda = { from: number; len: number; pezzi: PezzoInserto[] };

// 🧹 meno elementi (30/11, Denis: «meno elementi ma più curati»): una scheda e un titolo mai insieme. Della scheda resta il
// pezzo libero più lungo fuori dai titoli (gancio compreso), se dura almeno 1,2 s; il video dentro resta a tempo
export function fuoriDaiTitoli(schede: Scheda[], titoli: { from: number; len: number }[]): Scheda[] {
  if (!titoli.length) return schede;
  return schede.flatMap((s) => {
    let liberi = [[s.from, s.from + s.len]];
    for (const t of titoli) liberi = liberi.flatMap(([a, b]) => [[a, Math.min(b, t.from)], [Math.max(a, t.from + t.len), b]]).filter(([a, b]) => b > a);
    const [a, b] = liberi.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0] || [0, 0];
    if (b - a < f(1.2)) return [];
    if (a === s.from && b === s.from + s.len) return [s];
    const pezzi = s.pezzi.filter((p) => p.from < b && p.from + p.len > a).map((p) => {
      const da = Math.max(a, p.from), fino = Math.min(b, p.from + p.len);
      const avanti = (da - p.from) / f(1);
      return { ...p, from: da, len: fino - da, ins: p.ins.tipo === 'immagine' || !avanti ? p.ins : { ...p.ins, start: (p.ins.start || 0) + avanti } };
    });
    return [{ from: a, len: b - a, pezzi }];
  });
}

// `unisci` (stile reazione): clip diverse una dopo l'altra restano nella stessa scheda, cambia solo il
// contenuto (come nell'edit di Blackden); telefono e copertina restano schede a sé
export function schedeInserti(piano: Piano, unisci = false): Scheda[] {
  const schede: Scheda[] = [];
  let t = 0;
  const aSe = (i: NonNullable<Clip['inserto']>) => Boolean(i.telefono || i.copertina || i.tipo === 'immagine');
  for (const c of piano.clips) {
    const len = f(durataClip(c));
    if (c.inserto) {
      const prec = schede[schede.length - 1];
      // una clip più corta della frase (reazione) chiude la scheda quando finisce
      const lenIns = c.inserto.tipo === 'video' && c.inserto.end != null ? Math.max(2, Math.min(len, f(c.inserto.end - (c.inserto.start || 0)))) : len;
      const pezzo = { from: t, len: lenIns, ins: c.inserto };
      const ultimo = prec?.pezzi[prec.pezzi.length - 1].ins;
      // la clip "guarda" (a volume pieno, scheda grande) ha sempre la sua scheda
      if (prec && ultimo && prec.from + prec.len === t && Boolean(ultimo.pieno) === Boolean(c.inserto.pieno)
        && (c.inserto.continua || ultimo.file === c.inserto.file || (unisci && !aSe(ultimo) && !aSe(c.inserto)))) {
        prec.pezzi.push(pezzo);
        prec.len += lenIns;
      } else schede.push({ from: t, len: lenIns, pezzi: [pezzo] });
    }
    t += len;
  }
  // una scheda deve restare almeno ~1,6 s (entrata e uscita comprese): se la frase è corta
  // prosegue sopra la clip dopo, senza toccare la scheda successiva né sforare la fine
  const fine = f(piano.clips.reduce((x, c) => x + durataClip(c), 0));
  schede.forEach((s, i) => {
    const limite = Math.min(schede[i + 1]?.from ?? fine, fine);
    const ultimo = s.pezzi[s.pezzi.length - 1];
    const disponibile = ultimo.ins.tipo === 'video' ? f((ultimo.ins.end ?? 0) - (ultimo.ins.start ?? 0)) - ultimo.len : Infinity;
    const extra = Math.max(0, Math.min(48 - s.len, limite - (s.from + s.len), disponibile));
    s.len += extra;
    ultimo.len += extra;
  });
  return schede;
}

// cornice "tv" (stile Motion): televisore anni '70 giallo marca "BlackDenTV", schermo 4:3 bombato
// con righe di scansione (Denis prepara le immagini in 4:3, 22/10); all'accensione 4 fotogrammi di
// barre colorate, poi il contenuto
const BARRE = ['#C0C0C0', '#C0C000', '#00C0C0', '#00C000', '#C000C0', '#C00000', '#0000C0'];
const TvView: React.FC<{ s: Scheda; contenuto: React.ReactNode }> = ({ s, contenuto }) => {
  const fr = useCurrentFrame();
  const entra = interpolate(fr, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.3)) });
  const esce = interpolate(fr, [s.len - 9, s.len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
  const vis = Math.min(1, fr / 5) * (1 - esce);
  const barre = fr < 10 && fr >= 4;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: `rgba(0,0,0,${0.45 * vis})` }} />
      <div style={{
        position: 'absolute', left: 90, top: 250, width: 900, height: 830, borderRadius: 70, backgroundColor: '#E8B22E',
        background: 'linear-gradient(180deg, #F2C443 0%, #E3A925 60%, #C98E17 100%)',
        boxShadow: '0 50px 110px rgba(0,0,0,0.6), inset 0 -10px 0 rgba(0,0,0,0.12), inset 0 6px 0 rgba(255,255,255,0.25)',
        opacity: vis, transform: `translateY(${(1 - entra) * 220 - esce * 80}px) scale(${0.8 + 0.2 * entra - 0.06 * esce})`,
      }}>
        <div style={{ position: 'absolute', left: 50, top: 50, width: 800, height: 600, borderRadius: 56, overflow: 'hidden', backgroundColor: '#0A0A0A',
          boxShadow: 'inset 0 0 0 10px #2A2112, 0 0 0 4px rgba(0,0,0,0.25)' }}>
          {fr < 4 ? null : barre
            ? <div style={{ display: 'flex', width: '100%', height: '100%' }}>{BARRE.map((c) => <div key={c} style={{ flex: 1, backgroundColor: c }} />)}</div>
            : contenuto}
          <AbsoluteFill style={{ background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, rgba(0,0,0,0) 2px, rgba(0,0,0,0) 5px)' }} />
          <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 45%, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)', borderRadius: 56 }} />
        </div>
        {/* targhetta del marchio, griglia dell'altoparlante e manopole */}
        <div style={{ position: 'absolute', left: 58, bottom: 52, padding: '10px 22px 12px', borderRadius: 14,
          background: 'linear-gradient(180deg, #2B2B2B 0%, #0E0E0E 100%)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 3px 6px rgba(0,0,0,0.35)',
          fontFamily: '"Montserrat", sans-serif', fontWeight: 900, fontStyle: 'italic', fontSize: 46, letterSpacing: '0.01em', lineHeight: 1, whiteSpace: 'nowrap' }}>
          <span style={{ color: '#F4F4F4' }}>Black</span><span style={{ color: '#F2C443' }}>Den</span>
          <span style={{ color: '#F4F4F4', fontSize: 30, marginLeft: 6, padding: '2px 8px', borderRadius: 6, border: '3px solid #F4F4F4', position: 'relative', top: -4 }}>TV</span>
        </div>
        {[0, 1, 2, 3, 4].map((k) => <div key={`g${k}`} style={{ position: 'absolute', left: 430, bottom: 56 + k * 13, width: 200, height: 6, borderRadius: 3, backgroundColor: 'rgba(60,40,10,0.45)' }} />)}
        {[0, 1].map((k) => <div key={k} style={{ position: 'absolute', right: 62 + k * 92, bottom: 48, width: 70, height: 70, borderRadius: 35,
          background: 'radial-gradient(circle at 35% 30%, #6B5A3A, #2A2112)', boxShadow: '0 4px 8px rgba(0,0,0,0.4)' }} />)}
      </div>
    </AbsoluteFill>
  );
};

// metà alta dello split-screen (Style Guide 2.2): la prova visiva a tutta larghezza fino a y 960, già lì al fotogramma 0, si muove
// piano (100% → 105%, Style Guide 4.4) ed esce col taglio: dopo il volto torna intero
const MetaAlta: React.FC<{ s: Scheda; len: number }> = ({ s, len }) => {
  const fr = useCurrentFrame();
  const p = s.pezzi[0];
  const zoom = 1 + 0.05 * (fr / Math.max(1, len));
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1080, height: 960, overflow: 'hidden', backgroundColor: '#0E0F12', boxShadow: '0 12px 40px rgba(0,0,0,0.5)' }}>
        {p.ins.tipo === 'immagine'
          ? <Img src={staticFile(`media/${p.ins.file}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 0%', transform: `scale(${zoom})`, transformOrigin: '50% 0%' }} />
          : <OffthreadVideo src={staticFile(`media/${p.ins.file}`)} startFrom={f(p.ins.start || 0)} endAt={f(p.ins.start || 0) + len} muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${zoom})` }} />}
      </div>
    </AbsoluteFill>
  );
};

const SchedaView: React.FC<{ s: Scheda; cornice?: Cornice; n?: number; viso?: Box | null; luce?: boolean; pieno?: Striscia }> = ({ s, cornice, n = 0, viso, luce, pieno = PIENO }) => {
  const fr = useCurrentFrame();
  // slancio (30/11): arriva veloce e si posa, senza il rimbalzo di prima; esce accelerando
  const entra = slancio(fr, 0, 14);
  const esce = via(fr, s.len, 7);
  const vis = Math.min(1, fr / 4) * (1 - esce);
  const primo = s.pezzi[0].ins;
  const orizz = primo.orient === 'h';
  // La scheda prende la forma dell'immagine (dentro 960×1138): prima era solo 9:16 o 16:9 e una foto
  // quadrata o 4:5 usciva tagliata ai lati, con le scritte mozzate (Ajazz AJ159 V2, 10/11)
  const ar = primo.tipo === 'immagine' && primo.ar && primo.ar > 0.3 && primo.ar < 3.4 ? primo.ar : null;
  const forma = ar ?? (orizz ? 16 / 9 : 9 / 16);
  // 🙂 Denis 4/12 («seduto nel baule»: card sopra la persona): sul parlato la scheda sta solo nella fascia alta (zone.json
  // fasciaAlta, y 240–520) sopra la testa, mai sul viso né sul busto. Se lì non ci sta, a tutto schermo come inserto
  // staccato: fondo scuro pieno, scheda intera (stessa forma dell'immagine, niente tagli ai lati) nella striscia `pieno`, che
  // finisce prima della riga dei sottotitoli dello stile (prima: posto libero intorno alla testa, di lato o sotto il mento)
  const posto = postoFasciaAlta(viso ?? null, forma, ZONA);
  const alta = pieno.a - pieno.da;
  const w = Math.round(Math.min(960, alta * forma));
  const h = Math.round(w / forma);
  const zoom = 1 + 0.05 * (fr / Math.max(1, s.len)); // le immagini si muovono piano
  const contenuto = s.pezzi.map((p, i) => (
    <Sequence key={i} from={p.from - s.from} durationInFrames={p.len} layout="none">
      {p.ins.tipo === 'immagine'
        ? <Img src={staticFile(`media/${p.ins.file}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 0%', transform: `scale(${zoom})`, transformOrigin: '50% 0%' }} />
        : <OffthreadVideo src={staticFile(`media/${p.ins.file}`)} startFrom={f(p.ins.start || 0)} endAt={f(p.ins.start || 0) + p.len} muted
          style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
    </Sequence>
  ));
  if (cornice === 'tv') return <TvView s={s} contenuto={contenuto} />;
  if (cornice === 'laterale') {
    // Ultra (riferimenti studiati il 10/11): scheda piccola (≤ 40% della larghezza), inclinata, accanto
    // alla persona all'altezza della testa, a sinistra e a destra a turno; niente velo scuro sul video
    const LW = 360, LH = 480; // 400 toccava il bordo della faccia (banco, 11/11)
    // col viso misurato (30/11): dal lato con più spazio e mai più larga dello spazio tra il bordo e la testa
    const spazio = viso ? { sx: viso.sx - 30 - ZONA.sicura.x0, dx: ZONA.sicura.x1 - viso.dx - 30 } : null;
    const sinistra = spazio ? spazio.sx >= spazio.dx : n % 2 === 0;
    const lw = Math.round(Math.min(LW, LH * forma, spazio ? Math.max(160, sinistra ? spazio.sx : spazio.dx) : LW));
    const lh = Math.round(lw / forma);
    const verso = sinistra ? -1 : 1;
    return (
      <AbsoluteFill>
        <div style={{
          position: 'absolute', left: sinistra ? 60 : 1080 - 60 - lw, top: 360 + (LH - lh) / 2, width: lw, height: lh, borderRadius: 26, overflow: 'hidden',
          border: '4px solid rgba(255,255,255,0.9)', boxShadow: '0 24px 60px rgba(0,0,0,0.5), 0 2px 4px rgba(0,0,0,0.45)', backgroundColor: '#111', opacity: vis,
          transform: `translateX(${verso * ((1 - entra) * 120 + esce * 60)}px) scale(${0.96 + 0.04 * entra}) rotate(${verso * (4 - 2 * (1 - entra))}deg)`,
        }}>
          {contenuto}
          <RifinituraScheda />
          <LuceAnamorfica attiva={luce} />
        </div>
      </AbsoluteFill>
    );
  }
  // 🖼️ a tutto schermo (Denis 7/12, Gita: «inserti piatti su sfondo nero, dissolvenze lente»): stacco netto dentro e fuori, mai
  // nero pieno. Prima la scena 3D di scripts/inserto-3d.mjs (fondo sfocato, scheda con ombra, M3.pushIn, zero rotazioni); se
  // manca, la riserva 2D: la stessa immagine sfocata e scurita con vignettatura (i video: fondo scuro con vignettatura) e la
  // scheda che si posa con un leggero scale-in. I sottotitoli restano sopra (si disegnano dopo).
  if (!posto && s.pezzi.every((p) => p.ins.scena3d && p.ins.scena3d === primo.scena3d)) {
    return <AbsoluteFill><OffthreadVideo src={staticFile(`media/${primo.scena3d}`)} muted style={{ width: '100%', height: '100%' }} /></AbsoluteFill>;
  }
  // screenshot in verticale (testo fitto): tutta la larghezza e tagliato in alto, come in scripts/inserto-3d.mjs
  const wp = forma < 1 ? 960 : w, hp = forma < 1 ? Math.min(alta, Math.round(960 / forma)) : h;
  if (!posto) return (
    <AbsoluteFill>
      <FondoInserto ins={primo} />
      <div style={{
        position: 'absolute', left: (1080 - wp) / 2, top: Math.round(pieno.da + (alta - hp) / 2), width: wp, height: hp, borderRadius: hp < 700 ? 30 : 46, overflow: 'hidden',
        border: '3px solid rgba(255,255,255,0.18)', boxShadow: OMBRA_SCHEDA, backgroundColor: '#111',
        transform: `scale(${(0.96 + 0.04 * entra) * (1 + 0.03 * (fr / Math.max(1, s.len)))})`,
      }}>
        {contenuto}
        <RifinituraScheda />
        <LuceAnamorfica attiva={luce} />
      </div>
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill>
      <div style={{
        position: 'absolute', left: posto.left, top: posto.top, width: posto.w, height: posto.h,
        borderRadius: posto.h < 700 ? 30 : 46, overflow: 'hidden',
        border: '3px solid rgba(255,255,255,0.18)', boxShadow: OMBRA_SCHEDA, backgroundColor: '#111',
        opacity: vis, transform: `translateY(${(1 - entra) * 120 - esce * 60}px) scale(${0.94 + 0.06 * entra - 0.04 * esce})`,
      }}>
        {contenuto}
        <RifinituraScheda />
        <LuceAnamorfica attiva={luce} />
      </div>
    </AbsoluteFill>
  );
};

// fondo degli inserti a tutto schermo (7/12): mai nero piatto. Foto: la stessa immagine sfocata e scurita; video: fondo scuro
// della Style Guide (#0E0F12, 4.2) con una luce morbida al centro. Sopra, la vignettatura.
export const VIGNETTA = 'radial-gradient(ellipse 75% 60% at 50% 40%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.72) 100%)';
export const FondoInserto: React.FC<{ ins: NonNullable<Clip['inserto']> }> = ({ ins }) => (
  <AbsoluteFill style={{ backgroundColor: '#0E0F12', overflow: 'hidden' }}>
    {ins.tipo === 'immagine'
      ? <Img src={staticFile(`media/${ins.file}`)} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(40px) brightness(0.38) saturate(0.8)', transform: 'scale(1.15)' }} />
      : <AbsoluteFill style={{ background: 'radial-gradient(ellipse 70% 50% at 50% 40%, #23252C 0%, #0E0F12 100%)' }} />}
    <AbsoluteFill style={{ background: VIGNETTA }} />
  </AbsoluteFill>
);

// 🃏 Rifinitura delle schede (3/12, da agenzia): filo di luce di 1 px sul bordo alto e grana leggerissima (2,5%) SOLO sulla
// scheda, mai sul girato (NO COLOR CORRECTION: il mezzobusto resta com'è). La grana è rumore SVG fisso, non cambia i colori.
const GRANA = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;
export const OMBRA_SCHEDA = '0 40px 90px rgba(0,0,0,0.55), 0 8px 24px rgba(0,0,0,0.35), 0 2px 4px rgba(0,0,0,0.45)'; // lontana, media e di contatto
export const RifinituraScheda: React.FC = () => (
  <>
    <AbsoluteFill style={{ backgroundImage: GRANA, opacity: 0.025, pointerEvents: 'none' }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1, backgroundColor: 'rgba(255,255,255,0.18)' }} />
  </>
);

type Cornice = 'scheda' | 'tv' | 'reazione' | 'laterale';
// `evita` (fotogrammi): momenti in cui la fascia è già occupata (es. le schermate di Ultron): lì niente scheda
// `titoli` (fotogrammi): dove ci sono scritte grandi; lì la scheda non c'è (fuoriDaiTitoli)
// `pieno`: dove sta la scheda quando va a tutto schermo (da/a in y), sopra la riga dei sottotitoli dello stile
type Striscia = { da: number; a: number };
const PIENO: Striscia = { da: 240, a: 1240 };
export const Inserti: React.FC<{ piano: Piano; sfx?: number; cornice?: Cornice; evita?: { from: number; len: number }[]; titoli?: { from: number; len: number }[]; pieno?: Striscia }> = ({ piano, sfx = 0, cornice, evita = [], titoli = [], pieno }) => {
  // la scheda della prima frase, con lo split-screen dell'hook, sta nella metà alta già dal fotogramma 0 (anche sotto il gancio)
  const split = cornice && cornice !== 'scheda' ? 0 : splitHook(piano);
  const tutte = schedeInserti(piano).filter((s) => !evita.some((e) => s.from < e.from + e.len && e.from < s.from + s.len));
  const prima = split && tutte[0]?.from === 0 ? tutte[0] : null;
  const schede = fuoriDaiTitoli(prima ? tutte.slice(1) : tutte, titoli);
  const sec = f(1);
  return (
  <>
    {prima ? <Sequence from={0} durationInFrames={split}><MetaAlta s={prima} len={split} /></Sequence> : null}
    {schede.map((s, i) => (
      <Sequence key={`in${i}`} from={s.from} durationInFrames={Math.max(2, s.len)}>
        <SchedaView s={s} cornice={cornice} pieno={pieno} n={i} viso={visoTra(piano.viso, s.from / sec, (s.from + s.len) / sec)} luce={piano.hollywood} />
      </Sequence>
    ))}
    {/* 1/12: le schede entrano senza soffio (prima uno a ogni scheda, il suono da modello pronto) */}
  </>
  );
};

// ---------- ritagli: la persona sopra le scritte grandi ----------
// video con trasparenza (scripts/ritaglio.py) della sola persona, allineato alla clip: messo dopo
// le scritte, le fa passare dietro a Denis. Solo clip verticali (riempiono il fotogramma).
// orizzontali (Kal Orizzontale, 8/12): anche le clip 16:9, che nel 16:9 senza punch riempiono il fotogramma
export const Ritagli: React.FC<{ piano: Piano; filtro?: string; orizzontali?: boolean }> = ({ piano, filtro, orizzontali }) => {
  let t = 0;
  return (
    <>
      {piano.clips.map((c, i) => {
        const da = t;
        t += f(durataClip(c));
        if (!c.ritaglio || (c.orient === 'h' && !orizzontali)) return null;
        const fl = c.bn ? `${filtro ?? ''} grayscale(1) contrast(1.06)`.trim() : filtro;
        return (
          <Sequence key={`r${i}`} from={da + f(c.ritaglio.da)} durationInFrames={Math.max(1, f(c.ritaglio.dur))}>
            <AbsoluteFill>
              <OffthreadVideo src={staticFile(`media/${c.ritaglio.file}`)} transparent muted
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${c.punch ? 1.18 : 1})`, filter: fl }} />
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </>
  );
};

// ---------- icone ----------
// loghi di app e marche (CapCut, 27/10: "vanno usate con un glow e un effetto in entrata quando la
// nomino"): l'icona entra a scatto (scala con rimbalzo, sfocatura che si scioglie, mezzo giro),
// un anello di luce si allarga, poi resta ferma con un bagliore che pulsa piano ed esce sfumando.
// Nel terzo alto, sopra la testa, dentro la zona sicura di TikTok
const IconaView: React.FC<{ file: string; len: number; posto?: { cx: number; cy: number; lato: number } }> = ({ file, len, posto = ICONA }) => {
  const fr = useCurrentFrame();
  const entra = interpolate(fr, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(1.8)) });
  const v = interpolate(fr, [0, 7], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const esce = interpolate(fr, [len - 6, len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const anello = interpolate(fr, [2, 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const pulsa = 0.6 + 0.2 * Math.sin(fr / 6);
  // sopra la testa: nei talking head gli occhi stanno a ~35–40% dell'altezza (670–770 px); col viso misurato fuori dal viso (postoIcona)
  const { cx, cy, lato } = posto;
  const scala = (0.3 + 0.7 * entra) * (1 - 0.15 * esce);
  return (
    <AbsoluteFill style={{ opacity: v * (1 - esce) }}>
      {/* alone dietro l'icona */}
      <div style={{ position: 'absolute', left: cx - lato, top: cy - lato, width: lato * 2, height: lato * 2, borderRadius: '50%',
        background: `radial-gradient(circle, rgba(255,255,255,${(0.8 * pulsa).toFixed(3)}) 0%, rgba(255,255,255,0.22) 40%, rgba(255,255,255,0) 68%)`,
        transform: `scale(${scala})` }} />
      {/* anello di luce all'entrata */}
      <div style={{ position: 'absolute', left: cx - lato / 2, top: cy - lato / 2, width: lato, height: lato, borderRadius: '50%',
        border: '6px solid rgba(255,255,255,0.9)', boxShadow: '0 0 30px rgba(255,255,255,0.8)',
        opacity: (1 - anello) * 0.9, transform: `scale(${0.8 + anello * 1.1})` }} />
      <Img src={staticFile(`media/${file}`)} style={{ position: 'absolute', left: cx - lato / 2, top: cy - lato / 2 + Math.sin(fr / 14) * 6, width: lato, height: lato,
        objectFit: 'contain', borderRadius: '22%',
        filter: `blur(${((1 - entra) * 14 + esce * 8).toFixed(2)}px) drop-shadow(0 0 ${Math.round(30 + 24 * pulsa)}px rgba(255,255,255,${(0.95 * pulsa).toFixed(3)})) drop-shadow(0 10px 24px rgba(0,0,0,0.45))`,
        transform: `scale(${scala}) rotate(${(-12 * (1 - entra)).toFixed(2)}deg)` }} />
    </AbsoluteFill>
  );
};

// `sopra`: le icone restano sopra questa riga (i sottotitoli), come le schede
export const Icone: React.FC<{ piano: Piano; sfx?: number; sopra?: number }> = ({ piano, sfx = 0, sopra = 1240 }) => (
  <>
    {(piano.icone || []).map((ic, i) => {
      const len = Math.max(8, f(ic.dur));
      return (
        <Sequence key={`ic${i}`} from={f(ic.at)} durationInFrames={len}>
          <IconaView file={ic.file} len={len} posto={ic.posto ?? postoIcona(visoTra(piano.viso, ic.at, ic.at + ic.dur), ZONA, sopra)} />
          {sfx > 0 ? <Sfx nome="ui_in" da={0} volume={0.5 * sfx} /> : null}
        </Sequence>
      );
    })}
  </>
);
