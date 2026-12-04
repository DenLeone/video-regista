import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont } from '@remotion/google-fonts/SofiaSans'; // caratteri BlackDen (1/12), prima Montserrat
import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono';
import { f, Sfx, SuoniScritte, tempiScritta } from './comune';
import { Piano } from './piano';
import { postoSchermata, veloPieno, visoTra } from './viso';
import { ZONA } from './zone';

// 📱 Documentario verticale (16/11): Denis parla nella metà bassa, nella fascia alta (sopra la testa: dal
// fotogramma del girato Sony la testa parte a ~1/3 dell'altezza) compaiono schermate animate pulite, angoli
// arrondati e ombra morbida, che entrano a molla ed escono sfumando (riferimenti: «TikTok AI» montato da Denis
// e lo Short dell'EQ). Tipi: chat (di Claude: la domanda si scrive, la risposta arriva parola per parola),
// terminale (comandi battuti), numeri (dati enormi), titolo (parola chiave nel riquadro arancio), repo
// (scheda GitHub), immagine (foto della cartella). Le scrive la regia in `schermate` (scripts/regia.mjs).

const { fontFamily: SANS } = loadFont('normal', { weights: ['600', '700', '800', '900'], subsets: ['latin'] });
const { fontFamily: MONO } = loadMono('normal', { weights: ['500', '700'], subsets: ['latin'] });

export type SchermataSopra = NonNullable<Piano['schermate']>[number];
export const TIPI_SOPRA = new Set(['chat', 'terminale', 'numeri', 'titolo', 'repo', 'immagine', 'lista', 'primadopo', 'logo', 'parola', 'chatlunga', 'documento', 'lineatempo', 'versus']);
// ✨ Ultron 2 (18/11): «animazione» = spazio lasciato vuoto nel render; dopo, Ultron ci mette l'animazione scritta da Claude
// fascia delle schermate: da 240 px (zone.json, Denis 19/11: sopra è fuori dalla zona sicura) fino a ~1/3 dell'altezza, larghe 940 px
const AREA = { top: 240, bottom: 640, left: 70, larghezza: 940 };
const CORALLO = '#D97757';
const ARANCIO = '#FF6A13';

const molla = (frame: number, fps: number, ritardo = 0) => spring({ frame: frame - ritardo, fps, config: { damping: 14, stiffness: 140 } });
const scritto = (testo: string, frame: number, da: number, a: number) =>
  testo.slice(0, Math.round(interpolate(frame, [da, a], [0, testo.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })));
const paroleScritte = (testo: string, frame: number, da: number, a: number) => {
  const parole = testo.split(/\s+/).filter(Boolean);
  return parole.slice(0, Math.round(interpolate(frame, [da, a], [0, parole.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))).join(' ');
};

const Cursore: React.FC<{ frame: number; colore: string }> = ({ frame, colore }) => (
  <span style={{ display: 'inline-block', width: 4, height: '1em', background: colore, marginLeft: 3, verticalAlign: 'text-bottom', opacity: Math.floor(frame / 8) % 2 ? 0 : 1 }} />
);

// la scheda: entra a molla dall'alto, esce sfumando negli ultimi 8 fotogrammi
const Scheda: React.FC<{ len: number; sfondo?: string; bordo?: string; children: React.ReactNode; senzaScheda?: boolean }> = ({ len, sfondo, bordo, children, senzaScheda }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = molla(frame, fps, 0);
  const esce = interpolate(frame, [len - 8, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: AREA.left, top: AREA.top, width: AREA.larghezza, maxHeight: AREA.bottom - AREA.top, display: 'flex', justifyContent: 'center' }}>
      <div style={{
        width: '100%', boxSizing: 'border-box', overflow: 'hidden',
        ...(senzaScheda ? {} : { background: sfondo, borderRadius: 30, boxShadow: '0 18px 50px rgba(0,0,0,0.55)', border: bordo ? `1.5px solid ${bordo}` : undefined }),
        transform: `translateY(${(1 - a) * -40}px) scale(${(0.88 + 0.12 * a) * (0.96 + 0.04 * esce)})`, opacity: Math.min(1, a * 1.4) * esce, transformOrigin: '50% 0%',
      }}>
        {children}
      </div>
    </div>
  );
};

// il simbolo di Claude: raggi corallo; `gira` = sta pensando (ruota e pulsa)
const Stella: React.FC<{ size: number; frame: number; gira?: boolean }> = ({ size, frame, gira }) => (
  <svg width={size} height={size} viewBox="-50 -50 100 100" style={{ flex: 'none', transform: `rotate(${gira ? frame * 7 : 0}deg) scale(${gira ? 0.9 + 0.12 * Math.sin(frame / 3) : 1})` }}>
    {Array.from({ length: 10 }, (_, i) => <rect key={i} x={-5} y={-48} width={10} height={36} rx={5} fill={CORALLO} transform={`rotate(${i * 36})`} />)}
  </svg>
);

// chat di Claude come nell'app (Denis, 16/11: «la barra della chat in cui si scrivono le cose, il caricamento»):
// 1) la domanda si batte nella barra in basso, la freccia si accende; 2) invio: la barra si svuota e la domanda
// sale nel fumetto; 3) Claude pensa (stella che gira, puntini); 4) la risposta arriva parola per parola
const Chat: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const domanda = s.testo || '';
  const risposta = s.risposta || '';
  const invio = Math.round(len * (risposta ? 0.4 : 0.7));       // fotogramma dell'invio
  const pensa = invio + Math.round(Math.min(fps * 0.9, len * 0.14)); // fine del caricamento
  const battuto = scritto(domanda, frame, 5, invio - 6);
  const inviato = frame >= invio;
  const sale = molla(frame, fps, invio);
  const pronto = !inviato && battuto.length === domanda.length;
  const vista = risposta && frame >= pensa ? paroleScritte(risposta, frame, pensa, len * 0.9) : '';
  const puntini = '.'.repeat(1 + (Math.floor(frame / 6) % 3));
  return (
    <Scheda len={len} sfondo="#FAF9F5">
      <div style={{ padding: '22px 30px 24px', fontFamily: SANS, display: 'flex', flexDirection: 'column', minHeight: 430, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <Stella size={30} frame={frame} />
          <span style={{ fontSize: 30, fontWeight: 700, color: '#3D3929' }}>{s.titolo || 'Claude'}</span>
        </div>
        <div style={{ flex: 1 }}>
          {inviato ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', opacity: Math.min(1, sale * 1.5), transform: `translateY(${(1 - sale) * 70}px)` }}>
              <div style={{ maxWidth: 760, background: '#EFECE3', borderRadius: 22, padding: '14px 22px', fontSize: 31, fontWeight: 600, color: '#1F1E1D', lineHeight: 1.28 }}>{domanda}</div>
            </div>
          ) : null}
          {inviato && risposta ? (
            <div style={{ marginTop: 16, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
              <div style={{ marginTop: 4 }}><Stella size={34} frame={frame} gira={frame < pensa} /></div>
              {frame < pensa
                ? <span style={{ fontSize: 30, fontWeight: 600, color: '#8A8577', lineHeight: 1.4 }}>Sto pensando{puntini}</span>
                : <span style={{ fontSize: 31, fontWeight: 600, color: '#3D3929', lineHeight: 1.34 }}>{vista}</span>}
            </div>
          ) : null}
        </div>
        {/* la barra della chat */}
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14, background: '#FFFFFF', border: `2px solid ${pronto ? CORALLO : '#DEDACF'}`, borderRadius: 24, padding: '14px 14px 14px 22px',
          boxShadow: '0 4px 14px rgba(60,50,30,0.08)' }}>
          <span style={{ fontSize: 28, fontWeight: 600, color: '#B5B0A3' }}>+</span>
          <div style={{ flex: 1, fontSize: 30, fontWeight: 600, lineHeight: 1.28, color: inviato ? '#B5B0A3' : '#1F1E1D', minHeight: 40 }}>
            {inviato ? 'Rispondi a Claude…' : <>{battuto}<Cursore frame={frame} colore="#1F1E1D" /></>}
          </div>
          <div style={{ width: 54, height: 54, borderRadius: 16, flex: 'none', background: pronto ? CORALLO : '#E7E3D8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 32, fontWeight: 900,
            transform: `scale(${pronto ? 1 + 0.1 * Math.max(0, Math.sin(frame / 2.5)) : inviato && frame < invio + 5 ? 0.86 : 1})` }}>↑</div>
        </div>
      </div>
    </Scheda>
  );
};


// chat lunghissima (Elaborato, 27/11): i fumetti scorrono veloci verso l'alto e sotto cresce il «costo di ogni risposta».
// Solo forme (barre grigie al posto delle parole): niente testi né numeri inventati
const FUMETTI = Array.from({ length: 16 }, (_, i) => (i % 2 ? { lato: 'sx' as const, righe: 2 + (i % 3), larg: [88, 70, 94, 60][i % 4] } : { lato: 'dx' as const, righe: 1 + (i % 2), larg: [58, 74, 46][i % 3] }));
const ChatLunga: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const altezze = FUMETTI.map((b) => b.righe * 21 + 7 + (b.lato === 'dx' ? 28 : 4)); // righe da 14 con margini da 7 che si fondono (21 a riga + 7); il fumetto a destra ha 2×14 di spazio
  const totale = altezze.reduce((x, h) => x + h + 16, 0);
  const vista = 250;
  const t = interpolate(frame, [6, len * 0.88], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: (x) => x * x * (3 - 2 * x) });
  const costo = interpolate(frame, [6, len * 0.88], [0.07, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Scheda len={len} sfondo="#FAF9F5">
      <div style={{ padding: '20px 30px 22px', fontFamily: SANS }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <Stella size={30} frame={frame} />
          <span style={{ fontSize: 30, fontWeight: 700, color: '#3D3929' }}>{s.titolo || 'Claude'}</span>
        </div>
        <div style={{ height: vista, overflow: 'hidden', position: 'relative', WebkitMaskImage: 'linear-gradient(transparent 0, #000 14%, #000 100%)', maskImage: 'linear-gradient(transparent 0, #000 14%, #000 100%)' }}>
          <div style={{ transform: `translateY(${-(totale - vista) * t}px)` }}>
            {FUMETTI.map((b, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: b.lato === 'dx' ? 'flex-end' : 'flex-start', marginBottom: 16 }}>
                <div style={{ width: `${b.larg}%`, background: b.lato === 'dx' ? '#EFECE3' : 'transparent', borderRadius: 20, padding: b.lato === 'dx' ? '14px 20px' : '2px 0', boxSizing: 'border-box' }}>
                  {Array.from({ length: b.righe }, (_, r) => (
                    <div key={r} style={{ height: 14, borderRadius: 7, background: b.lato === 'dx' ? '#CFC9B8' : '#E3DFD3', width: r === b.righe - 1 ? '62%' : '100%', margin: '7px 0' }} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 24, fontWeight: 700, color: '#6B6656', flex: 'none' }}>Costo di ogni risposta</span>
          <div style={{ flex: 1, height: 22, borderRadius: 11, background: '#E7E3D8', overflow: 'hidden' }}>
            <div style={{ width: `${costo * 100}%`, height: '100%', borderRadius: 11, background: `linear-gradient(90deg, ${CORALLO}, #E5372B)` }} />
          </div>
        </div>
      </div>
    </Scheda>
  );
};

// icona documento (pagina azzurra con l'angolo piegato e le righe), come quelle dei file di Google
const IconaDocumento: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size * 1.25} viewBox="0 0 80 100" style={{ display: 'block', filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.35))' }}>
    <path d="M8 6a6 6 0 0 1 6-6h36l22 22v72a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6z" fill="#4A8BF5" />
    <path d="M50 0l22 22H56a6 6 0 0 1-6-6z" fill="#A9C9FA" />
    {[46, 60, 74].map((y) => <rect key={y} x={22} y={y} width={36} height={6} rx={3} fill="#fff" />)}
  </svg>
);

// documento trascinato nella chat («incolla su Claude»): l'icona parte da destra, atterra sulla barra e diventa un allegato; invio; Claude pensa
const Documento: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const nome = s.testo || 'regole.md';
  const parte = 6, atterra = Math.round(len * 0.46), invio = Math.round(len * 0.68);
  const corsa = interpolate(frame, [parte, atterra], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: (x) => 1 - Math.pow(1 - x, 3) });
  const allegato = frame >= atterra;
  const inviato = frame >= invio;
  const sale = molla(frame, fps, invio);
  const pulsa = allegato && !inviato ? 1 + 0.1 * Math.max(0, Math.sin(frame / 2.5)) : 1;
  const puntini = '.'.repeat(1 + (Math.floor(frame / 6) % 3));
  const chip = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#EFECE3', borderRadius: 16, padding: '8px 16px 8px 10px', fontSize: 26, fontWeight: 700, color: '#3D3929' }}>
      <IconaDocumento size={24} />{nome}
    </div>
  );
  return (
    <Scheda len={len} sfondo="#FAF9F5">
      <div style={{ padding: '22px 30px 24px', fontFamily: SANS, display: 'flex', flexDirection: 'column', minHeight: 430, boxSizing: 'border-box', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <Stella size={30} frame={frame} />
          <span style={{ fontSize: 30, fontWeight: 700, color: '#3D3929' }}>{s.titolo || 'Claude'}</span>
        </div>
        <div style={{ flex: 1 }}>
          {inviato ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'flex-end', opacity: Math.min(1, sale * 1.5), transform: `translateY(${(1 - sale) * 70}px)` }}>{chip}</div>
              <div style={{ marginTop: 18, display: 'flex', gap: 14, alignItems: 'center' }}>
                <Stella size={34} frame={frame} gira />
                <span style={{ fontSize: 30, fontWeight: 600, color: '#8A8577' }}>Sto leggendo{puntini}</span>
              </div>
            </>
          ) : null}
        </div>
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 14, background: '#FFFFFF', border: `2px solid ${allegato && !inviato ? CORALLO : '#DEDACF'}`, borderRadius: 24, padding: '14px 14px 14px 22px', boxShadow: '0 4px 14px rgba(60,50,30,0.08)' }}>
          <span style={{ fontSize: 28, fontWeight: 600, color: '#B5B0A3' }}>+</span>
          <div style={{ flex: 1, minHeight: 46, display: 'flex', alignItems: 'center' }}>
            {allegato && !inviato ? <div style={{ transform: `scale(${0.7 + 0.3 * molla(frame, fps, atterra)})`, transformOrigin: '0 50%' }}>{chip}</div>
              : !allegato ? <span style={{ fontSize: 30, fontWeight: 600, color: '#B5B0A3' }}>Rispondi a Claude…</span>
              : <span style={{ fontSize: 30, fontWeight: 600, color: '#B5B0A3' }}>Rispondi a Claude…</span>}
          </div>
          <div style={{ width: 54, height: 54, borderRadius: 16, flex: 'none', background: allegato && !inviato ? CORALLO : '#E7E3D8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 32, fontWeight: 900, transform: `scale(${pulsa})` }}>↑</div>
        </div>
        {!allegato && frame >= parte ? (
          <div style={{ position: 'absolute', left: `${78 - corsa * 62}%`, top: `${6 + corsa * 70}%`, transform: `translate(-50%, -50%) rotate(${(1 - corsa) * 14}deg) scale(${1.5 - 0.5 * corsa})`, opacity: Math.min(1, (frame - parte) / 4) }}>
            <IconaDocumento size={70} />
          </div>
        ) : null}
      </div>
    </Scheda>
  );
};

// terminale: i comandi si battono uno dopo l'altro
const Terminale: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const righe = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 4);
  const passo = (len * 0.82 - 6) / Math.max(1, righe.length);
  return (
    <Scheda len={len} sfondo="#141414" bordo="rgba(255,255,255,0.08)">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', background: '#232323' }}>
        {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c, display: 'inline-block' }} />)}
        <span style={{ marginLeft: 14, fontFamily: SANS, fontSize: 24, fontWeight: 700, color: '#9A9A9A' }}>{s.titolo || 'Claude Code'}</span>
      </div>
      <div style={{ padding: '22px 26px 26px', fontFamily: MONO, fontSize: 29, fontWeight: 500, color: '#EDEDED', lineHeight: 1.5 }}>
        {righe.map((r, i) => {
          const da = 6 + i * passo;
          if (frame < da) return null;
          const t = scritto(r, frame, da, da + passo * 0.8);
          return (
            <div key={i} style={{ wordBreak: 'break-all' }}>
              <span style={{ color: CORALLO, fontWeight: 700 }}>&gt; </span>{t}
              {t.length < r.length || i === righe.length - 1 ? <Cursore frame={frame} colore="#EDEDED" /> : null}
            </div>
          );
        })}
      </div>
    </Scheda>
  );
};

// numeri enormi: «300+ skill», «71 agenti», «gratis»
const Numeri: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const voci = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 4);
  const passo = Math.min(10, (len * 0.5) / Math.max(1, voci.length));
  return (
    <Scheda len={len} sfondo="rgba(12,12,12,0.8)" bordo="rgba(255,255,255,0.14)">
      <div style={{ padding: '26px 38px', fontFamily: SANS }}>
        {s.titolo ? <div style={{ fontSize: 28, fontWeight: 800, color: '#FFB347', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>{s.titolo}</div> : null}
        {voci.map((v, i) => {
          const m = /^([\d.,]+\s*[+%k]?|\+?[\d.,]+)\s*(.*)$/i.exec(v.trim());
          const numero = m ? m[1].trim() : v, etichetta = m ? m[2] : '';
          const a = molla(frame, fps, 4 + i * passo);
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'baseline', gap: 18, opacity: Math.min(1, a * 1.3), transform: `translateX(${(1 - a) * -30}px)` }}>
              <span style={{ fontSize: m ? 88 : 64, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.05, textTransform: 'uppercase' }}>{numero}</span>
              {etichetta ? <span style={{ fontSize: 40, fontWeight: 800, color: '#FFB347', textTransform: 'uppercase' }}>{etichetta}</span> : null}
            </div>
          );
        })}
      </div>
    </Scheda>
  );
};

// titolo: parole tra *asterischi* nel riquadro arancio («LA *GOD MODE* DI CLAUDE»)
const Titolo: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const pezzi = String(s.testo || '').split(/(\*[^*]+\*)/).filter(Boolean);
  return (
    <Scheda len={len} senzaScheda>
      <div style={{ textAlign: 'center', fontFamily: SANS, padding: '10px 0' }}>
        {s.titolo ? <div style={{ fontSize: 30, fontWeight: 800, color: '#FFB347', letterSpacing: 2, textTransform: 'uppercase', marginBottom: 14, textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>{s.titolo}</div> : null}
        <div style={{ fontSize: 82, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.12, textTransform: 'uppercase', textShadow: '0 4px 18px rgba(0,0,0,0.75)' }}>
          {pezzi.map((p, i) => (p.startsWith('*')
            ? <span key={i} style={{ background: ARANCIO, color: '#111111', padding: '0 14px', borderRadius: 10, textShadow: 'none', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{p.slice(1, -1)}</span>
            : <span key={i}>{p}</span>))}
        </div>
      </div>
    </Scheda>
  );
};

// scheda GitHub: «affaan-m / ECC», descrizione, etichette
const Repo: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => (
  <Scheda len={len} sfondo="#FFFFFF">
    <div style={{ padding: '26px 34px 30px', fontFamily: SANS }}>
      <div style={{ fontSize: 24, fontWeight: 700, color: '#59636E', marginBottom: 10 }}>github.com</div>
      <div style={{ fontSize: 46, fontWeight: 800, color: '#0969DA', lineHeight: 1.1 }}>{s.titolo || ''}</div>
      {s.testo ? <div style={{ marginTop: 14, fontSize: 31, fontWeight: 600, color: '#1F2328', lineHeight: 1.35 }}>{s.testo}</div> : null}
      {s.voci?.length ? (
        <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {s.voci.slice(0, 4).map((v) => <span key={v} style={{ background: '#DDF4FF', color: '#0969DA', fontSize: 26, fontWeight: 700, padding: '6px 16px', borderRadius: 999 }}>{v}</span>)}
        </div>
      ) : null}
    </div>
  </Scheda>
);

const Immagine: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => (
  <Scheda len={len} sfondo="#111111">
    {/* la foto intera (contain), mai ritagliata: dietro la stessa foto sfocata riempie la scheda (Fifine 19/11: «40% OFF» mozzato) */}
    {s.media?.[0] ? <div style={{ position: 'relative', width: '100%', height: AREA.bottom - AREA.top - 20, overflow: 'hidden' }}>
      <Img src={staticFile(`media/${s.media[0]}`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(28px) brightness(0.7)', transform: 'scale(1.15)' }} />
      <Img src={staticFile(`media/${s.media[0]}`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
    </div> : null}
    {s.titolo ? <div style={{ position: 'absolute', left: 24, bottom: 18, fontFamily: SANS, fontSize: 30, fontWeight: 800, color: '#fff', textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>{s.titolo}</div> : null}
  </Scheda>
);

// ---------- ✨ Ultron 2 (18/11): motion graphic più ricche ----------
// numero dentro una voce («300 skill» → 300, «1.000» → 1000, «27 azioni» → 27); null se non c'è
const numeroDi = (v: string) => {
  const m = /(\d[\d.,]*)/.exec(v);
  if (!m) return null;
  const n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) ? { n, prima: v.slice(0, m.index), dopo: v.slice(m.index + m[1].length) } : null;
};
const conta = (n: number, frame: number, da: number, a: number, base = 0) => {
  const t = interpolate(frame, [da, a], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const e = 1 - Math.pow(1 - t, 3);
  const x = Math.round(base + (n - base) * e);
  return x >= 1000 ? x.toLocaleString('it-IT') : String(x);
};
// luce che attraversa una scheda (riflesso), da sinistra a destra tra i fotogrammi da→a
const Riflesso: React.FC<{ frame: number; da: number; a: number }> = ({ frame, da, a }) => {
  const x = interpolate(frame, [da, a], [-60, 160], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: `linear-gradient(105deg, transparent ${x - 30}%, rgba(255,255,255,0.28) ${x}%, transparent ${x + 30}%)` }} />;
};

// lista che si costruisce: ogni voce entra con il suo contatore che sale («300 skill · 74 agenti · 27 azioni»)
const Lista: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const voci = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 4);
  const passo = Math.max(6, Math.min(14, (len * 0.55) / Math.max(1, voci.length)));
  return (
    <Scheda len={len} sfondo="linear-gradient(160deg, rgba(24,24,28,0.92), rgba(8,8,10,0.92))" bordo="rgba(255,255,255,0.16)">
      <div style={{ padding: '24px 34px 28px', fontFamily: SANS, position: 'relative' }}>
        {s.titolo ? <div style={{ fontSize: 28, fontWeight: 800, color: ARANCIO, letterSpacing: 2, textTransform: 'uppercase', marginBottom: 12 }}>{s.titolo}</div> : null}
        {voci.map((v, i) => {
          const da = 4 + i * passo;
          const a = molla(frame, fps, da);
          const num = numeroDi(v);
          const acceso = frame >= da && frame < da + passo;
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22, margin: '8px 0', opacity: Math.min(1, a * 1.4), transform: `translateX(${(1 - a) * 60}px)` }}>
              <div style={{ width: 18, height: 18, borderRadius: 9, flex: 'none', background: acceso ? ARANCIO : 'rgba(255,255,255,0.35)', boxShadow: acceso ? `0 0 22px ${ARANCIO}` : 'none' }} />
              <div style={{ fontSize: 74, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.04, textTransform: 'uppercase', letterSpacing: -1 }}>
                {num ? <>{num.prima}<span style={{ color: acceso ? '#FFD39A' : '#FFFFFF' }}>{conta(num.n, frame, da, da + passo * 1.4)}</span><span style={{ fontSize: 46, fontWeight: 800, color: '#FFB347' }}>{num.dopo}</span></> : v}
              </div>
            </div>
          );
        })}
        <Riflesso frame={frame} da={len * 0.62} a={len * 0.92} />
      </div>
    </Scheda>
  );
};


// ✂️ Elaborato (30/11, Denis: «gli artefatti sono molto AI»): niente schede scure lucide con puntini e scritte piccole sopra. Strisce piatte e nere, appena
// inclinate, una per riga, che entrano a scatto una dopo l'altra come i sottotitoli dei creator; la cifra conta e il numero d'ordine è un cerchio arancio
const Strisce: React.FC<{ s: SchermataSopra; len: number; numeri?: boolean }> = ({ s, len, numeri }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const voci = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 4);
  const passo = Math.max(5, Math.min(10, (len * 0.4) / Math.max(1, voci.length)));
  const esce = interpolate(frame, [len - 7, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // corpo del testo: il più grande che sta in 880 px con la riga più lunga (prima fisso a 54: troppo piccolo da telefono)
  const piuLunga = Math.max(...voci.map((v) => v.length), 4) + (!numeri && voci.length > 1 ? 3 : 0);
  const corpo = numeri ? 96 : Math.max(50, Math.min(84, Math.floor(880 / (piuLunga * 0.7))));
  return (
    <div style={{ position: 'absolute', left: AREA.left, top: AREA.top, width: AREA.larghezza, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, fontFamily: SANS, opacity: esce, transform: `translateY(${(1 - esce) * -24}px)` }}>
      {voci.map((v, i) => {
        const da = 2 + i * passo;
        const a = spring({ frame: frame - da, fps, config: { damping: 12, stiffness: 210 } });
        const num = numeroDi(v);
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16, background: '#0A0A0A', borderRadius: 14, padding: numeri ? '8px 26px 10px' : '10px 24px 12px',
            transform: `translateX(${(1 - a) * (i % 2 ? 160 : -160)}px) rotate(${(i % 2 ? 1 : -1.6) * a}deg)`, opacity: Math.min(1, a * 2), boxShadow: '0 8px 0 rgba(0,0,0,0.18)' }}>
            {!numeri && voci.length > 1 ? <div style={{ width: Math.round(corpo * 0.8), height: Math.round(corpo * 0.8), borderRadius: Math.round(corpo * 0.4), background: ARANCIO, color: '#0A0A0A', fontSize: Math.round(corpo * 0.55), fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>{i + 1}</div> : null}
            <div style={{ fontSize: corpo, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.05, textTransform: 'uppercase', letterSpacing: -1, whiteSpace: 'nowrap' }}>
              {num ? <>{num.prima}<span style={{ color: ARANCIO }}>{conta(num.n, frame, da, da + passo * 1.6)}</span><span style={{ fontSize: Math.round(corpo * 0.58), color: '#FFFFFF' }}>{num.dopo}</span></> : v}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// titolo in strisce (Elaborato): righe di ~14 caratteri su fondo nero piatto, la parola chiave tra *asterischi* su arancio; leggibile anche su fondo chiaro
const TitoloStrisce: React.FC<{ s: SchermataSopra; len: number; grande?: boolean }> = ({ s, len, grande }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const parole = String(s.testo || '').toUpperCase().split(/\s+/).filter(Boolean);
  const righe: string[][] = [[]];
  let lung = 0;
  for (const w of parole) {
    const pulita = w.replace(/\*/g, '');
    if (lung + pulita.length > 15 && righe[righe.length - 1].length) { righe.push([]); lung = 0; }
    righe[righe.length - 1].push(w); lung += pulita.length + 1;
  }
  // l'asterisco può aprirsi su una parola e chiudersi su un'altra: si scorre il testo tenendo lo stato
  let acceso = false;
  const esce = interpolate(frame, [len - 7, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: AREA.left, top: AREA.top, width: AREA.larghezza, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, fontFamily: SANS, opacity: esce, transform: `translateY(${(1 - esce) * -24}px)` }}>
      {righe.slice(0, 3).map((riga, i) => {
        const a = spring({ frame: frame - (2 + i * 5), fps, config: { damping: 12, stiffness: 210 } });
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, background: '#0A0A0A', borderRadius: 14, padding: '8px 24px 12px', fontSize: grande ? 104 : 84, fontWeight: 900, lineHeight: 1.05, letterSpacing: -1,
            transform: `translateX(${(1 - a) * (i % 2 ? 160 : -160)}px) rotate(${(i % 2 ? 1 : -1.6) * a}deg)`, opacity: Math.min(1, a * 2), boxShadow: '0 8px 0 rgba(0,0,0,0.18)' }}>
            {riga.map((w, k) => {
              const inizia = w.startsWith('*'), finisce = w.endsWith('*') && w.length > 1;
              if (inizia) acceso = true;
              const evid = acceso;
              if (finisce || (inizia && w.length > 1 && w.endsWith('*'))) acceso = false;
              return <span key={k} style={evid ? { background: ARANCIO, color: '#0A0A0A', padding: '0 12px', borderRadius: 9 } : { color: '#FFFFFF' }}>{w.replace(/\*/g, '')}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
};

// linea del tempo: la linea si disegna, i punti scattano uno dopo l'altro con l'anno sopra e la scritta sotto («1920 Nakba», «1948 …», «oggi»)
const LineaTempo: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const punti = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 4).map((v) => {
    const m = /^(\d{3,4}|oggi|ieri|domani|ora)\s*(.*)$/i.exec(v.trim());
    return { anno: m ? m[1].toUpperCase() : v.toUpperCase(), nota: m ? m[2] : '' };
  });
  const n = Math.max(2, punti.length);
  const linea = interpolate(frame, [2, len * 0.45], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const esce = interpolate(frame, [len - 7, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const L = 760, x0 = 60;
  return (
    <div style={{ position: 'absolute', left: AREA.left + 30, top: AREA.top, width: AREA.larghezza - 60, height: 300, background: '#0A0A0A', borderRadius: 18, fontFamily: SANS, opacity: esce, transform: `translateY(${(1 - esce) * -24}px) rotate(-1deg)`, boxShadow: '0 8px 0 rgba(0,0,0,0.18)' }}>
      <div style={{ position: 'absolute', left: x0, top: 150, width: L * linea, height: 8, borderRadius: 4, background: ARANCIO }} />
      {punti.map((p, i) => {
        const x = x0 + (L * i) / (n - 1);
        const da = 2 + (len * 0.45 * i) / (n - 1);
        const a = spring({ frame: frame - da, fps, config: { damping: 11, stiffness: 230 } });
        return (
          <div key={i} style={{ position: 'absolute', left: x, top: 0, width: 0, height: 300 }}>
            <div style={{ position: 'absolute', left: -22, top: 132, width: 44, height: 44, borderRadius: 22, background: '#FFFFFF', border: `10px solid ${ARANCIO}`, boxSizing: 'border-box', transform: `scale(${a})` }} />
            <div style={{ position: 'absolute', left: -110, width: 220, top: 40, textAlign: 'center', fontSize: 62, fontWeight: 900, color: ARANCIO, opacity: Math.min(1, a * 1.5), transform: `translateY(${(1 - a) * 20}px)` }}>{p.anno}</div>
            {p.nota ? <div style={{ position: 'absolute', left: -120, width: 240, top: 196, textAlign: 'center', fontSize: 36, fontWeight: 800, color: '#FFFFFF', lineHeight: 1.1, textTransform: 'uppercase', opacity: Math.min(1, a * 1.5) }}>{p.nota}</div> : null}
          </div>
        );
      })}
    </div>
  );
};

// A contro B: due strisce che arrivano dai lati e un «VS» arancio che scatta in mezzo, con un piccolo scossone
const Versus: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [a1, b1] = (s.voci?.length ? s.voci : [s.testo || '']).filter(Boolean).slice(0, 2);
  const esce = interpolate(frame, [len - 7, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const A = spring({ frame: frame - 2, fps, config: { damping: 12, stiffness: 200 } });
  const B = spring({ frame: frame - 8, fps, config: { damping: 12, stiffness: 200 } });
  const V = spring({ frame: frame - 14, fps, config: { damping: 7, stiffness: 260 } });
  const scossa = frame > 14 && frame < 24 ? Math.sin(frame * 2.6) * (24 - frame) * 0.7 : 0;
  const corpo = (t: string) => Math.max(46, Math.min(78, Math.floor(820 / (Math.max(String(t).length, 4) * 0.7))));
  const striscia = (t: string, k: number, lato: number) => (
    <div style={{ background: '#0A0A0A', borderRadius: 14, padding: '10px 28px 14px', fontSize: corpo(t), fontWeight: 900, color: '#FFFFFF', textTransform: 'uppercase', whiteSpace: 'nowrap', letterSpacing: -1, boxShadow: '0 8px 0 rgba(0,0,0,0.18)',
      transform: `translateX(${(1 - k) * lato * 220}px) rotate(${lato * -1.4 * k}deg)`, opacity: Math.min(1, k * 2) }}>{t}</div>
  );
  return (
    <div style={{ position: 'absolute', left: AREA.left, top: AREA.top, width: AREA.larghezza, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontFamily: SANS, opacity: esce, transform: `translateY(${(1 - esce) * -24}px) translateX(${scossa}px)` }}>
      {striscia(a1 || '', A, -1)}
      <div style={{ width: 86, height: 86, borderRadius: 43, background: ARANCIO, color: '#0A0A0A', fontSize: 40, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '-6px 0', zIndex: 2, transform: `scale(${V}) rotate(${(1 - V) * 40}deg)`, boxShadow: '0 6px 0 rgba(0,0,0,0.25)' }}>VS</div>
      {striscia(b1 || '', B, 1)}
    </div>
  );
};

// prima → dopo: la barra piccola resta grigia, quella del «dopo» cresce col contatore, poi lampo e badge ×N
const PrimaDopo: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [p = '', d = ''] = s.voci || [];
  const np = numeroDi(p)?.n || 1, nd = numeroDi(d)?.n || np * 10;
  const cresce = interpolate(frame, [12, len * 0.6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const e = 1 - Math.pow(1 - cresce, 3);
  const largo = 780, lp = Math.max(60, largo * Math.min(1, np / nd));
  const lampo = interpolate(frame, [len * 0.6, len * 0.6 + 4, len * 0.6 + 14], [0, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const badge = molla(frame, fps, len * 0.6);
  const volte = Math.round(nd / np);
  const riga = (et: string, w: number, colore: string, testo: string, grande: boolean) => (
    <div style={{ margin: '14px 0' }}>
      <div style={{ fontSize: 26, fontWeight: 800, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: 2, marginBottom: 6 }}>{et}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <div style={{ width: w, height: grande ? 58 : 34, borderRadius: 14, background: colore, boxShadow: grande ? `0 0 ${20 + 40 * lampo}px ${ARANCIO}` : 'none' }} />
        <span style={{ fontSize: grande ? 76 : 44, fontWeight: 900, color: '#fff', whiteSpace: 'nowrap' }}>{testo}</span>
      </div>
    </div>
  );
  return (
    <Scheda len={len} sfondo="rgba(10,10,12,0.9)" bordo="rgba(255,255,255,0.14)">
      <div style={{ padding: '22px 34px 26px', fontFamily: SANS, position: 'relative' }}>
        {s.titolo ? <div style={{ fontSize: 28, fontWeight: 800, color: ARANCIO, letterSpacing: 2, textTransform: 'uppercase' }}>{s.titolo}</div> : null}
        {riga('Prima', lp * 0.6, 'rgba(255,255,255,0.28)', p, false)}
        {riga('Dopo', Math.max(lp * 0.6, (largo * 0.7) * e), `linear-gradient(90deg, #FF8A3D, ${ARANCIO})`, numeroDi(d) ? `${numeroDi(d)!.prima}${conta(nd, frame, 12, len * 0.6, np)}${numeroDi(d)!.dopo}` : d, true)}
        {volte >= 2 ? <div style={{ position: 'absolute', right: 30, top: 18, background: ARANCIO, color: '#111', fontSize: 44, fontWeight: 900, padding: '6px 20px', borderRadius: 16,
          transform: `scale(${badge}) rotate(${(1 - badge) * -20}deg)`, opacity: Math.min(1, badge * 1.5) }}>×{volte}</div> : null}
        <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: lampo * 0.18, pointerEvents: 'none' }} />
      </div>
    </Scheda>
  );
};

// logo in scena: la foto (logo o schermata) entra ruotando in 3D, si posa, una luce la attraversa, didascalia sotto
const Logo: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = molla(frame, fps, 0);
  const esce = interpolate(frame, [len - 8, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ondeggia = Math.sin(frame / 18) * 4;
  const testo = molla(frame, fps, 10);
  return (
    <div style={{ position: 'absolute', left: AREA.left, top: AREA.top, width: AREA.larghezza, height: AREA.bottom - AREA.top, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', perspective: 1400, opacity: esce }}>
      <div style={{ width: 380, height: 380, borderRadius: 64, position: 'relative', overflow: 'hidden', background: 'radial-gradient(circle at 30% 25%, #2A2A30, #0C0C0E)',
        boxShadow: `0 30px 80px rgba(0,0,0,0.6), 0 0 ${40 + 30 * Math.sin(frame / 10)}px rgba(255,106,19,0.35)`, border: '2px solid rgba(255,255,255,0.14)',
        transform: `rotateY(${(1 - a) * 80 + ondeggia}deg) rotateX(${(1 - a) * -20 + ondeggia * 0.4}deg) scale(${0.6 + 0.4 * a})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {s.media?.[0] ? <Img src={staticFile(`media/${s.media[0]}`)} style={{ width: '78%', height: '78%', objectFit: 'contain' }} /> : null}
        <Riflesso frame={frame} da={8} a={30} />
      </div>
      {s.titolo || s.testo ? (
        <div style={{ marginTop: 22, textAlign: 'center', fontFamily: SANS, opacity: Math.min(1, testo * 1.4), transform: `translateY(${(1 - testo) * 20}px)` }}>
          {s.titolo ? <div style={{ fontSize: 54, fontWeight: 900, color: '#fff', textShadow: '0 4px 18px rgba(0,0,0,0.8)' }}>{s.titolo}</div> : null}
          {s.testo ? <div style={{ fontSize: 30, fontWeight: 700, color: '#FFB347', textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>{s.testo}</div> : null}
        </div>
      ) : null}
    </div>
  );
};

// parola del gancio: arriva enorme e sfocata, sbatte al suo posto (scossa), scintille intorno; *parola* = arancio
const Parola: React.FC<{ s: SchermataSopra; len: number }> = ({ s, len }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = spring({ frame, fps, config: { damping: 11, stiffness: 220 } });
  const esce = interpolate(frame, [len - 8, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const scossa = frame > 4 && frame < 12 ? Math.sin(frame * 3.1) * (12 - frame) * 1.6 : 0;
  const pezzi = String(s.testo || '').split(/(\*[^*]+\*)/).filter(Boolean);
  const scintille = Array.from({ length: 14 }, (_, i) => {
    const ang = (i / 14) * Math.PI * 2 + i;
    const t = interpolate(frame, [5, 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const r = 120 + 360 * t * (0.6 + (i % 3) * 0.2);
    return <div key={i} style={{ position: 'absolute', left: '50%', top: '50%', width: 10, height: 10, borderRadius: 5, background: i % 2 ? ARANCIO : '#FFD39A',
      transform: `translate(${Math.cos(ang) * r}px, ${Math.sin(ang) * r * 0.55}px) scale(${1 - t})`, opacity: frame < 5 ? 0 : 1 - t }} />;
  });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: AREA.top, height: AREA.bottom - AREA.top, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: esce }}>
      {scintille}
      <div style={{ textAlign: 'center', fontFamily: SANS, padding: '0 50px', transform: `translateX(${scossa}px) scale(${2.4 - 1.4 * a})`, filter: `blur(${Math.max(0, (1 - a) * 18)}px)`, opacity: Math.min(1, a * 2) }}>
        {s.titolo ? <div style={{ fontSize: 34, fontWeight: 800, color: '#FFB347', letterSpacing: 3, textTransform: 'uppercase', marginBottom: 8, textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>{s.titolo}</div> : null}
        <div style={{ fontSize: 112, fontWeight: 900, color: '#fff', lineHeight: 1.02, textTransform: 'uppercase', letterSpacing: -2, textShadow: '0 6px 30px rgba(0,0,0,0.8)' }}>
          {pezzi.map((p, i) => (p.startsWith('*') ? <span key={i} style={{ color: ARANCIO }}>{p.slice(1, -1)}</span> : <span key={i}>{p}</span>))}
        </div>
      </div>
    </div>
  );
};

const Una: React.FC<{ s: SchermataSopra; len: number; creator?: boolean; grande?: boolean }> = ({ s, len, creator, grande }) => {
  if (s.tipo === 'lineatempo') return <LineaTempo s={s} len={len} />;
  if (s.tipo === 'versus') return <Versus s={s} len={len} />;
  if (creator && s.tipo === 'lista') return <Strisce s={s} len={len} />;
  if (creator && s.tipo === 'numeri') return <Strisce s={s} len={len} numeri />;
  if (creator && (s.tipo === 'titolo' || s.tipo === 'parola')) return <TitoloStrisce s={s} len={len} grande={grande} />;
  if (s.tipo === 'chat') return <Chat s={s} len={len} />;
  if (s.tipo === 'terminale') return <Terminale s={s} len={len} />;
  if (s.tipo === 'numeri') return <Numeri s={s} len={len} />;
  if (s.tipo === 'titolo') return <Titolo s={s} len={len} />;
  if (s.tipo === 'repo') return <Repo s={s} len={len} />;
  if (s.tipo === 'immagine') return <Immagine s={s} len={len} />;
  if (s.tipo === 'lista') return <Lista s={s} len={len} />;
  if (s.tipo === 'primadopo') return <PrimaDopo s={s} len={len} />;
  if (s.tipo === 'logo') return <Logo s={s} len={len} />;
  if (s.tipo === 'parola') return <Parola s={s} len={len} />;
  if (s.tipo === 'chatlunga') return <ChatLunga s={s} len={len} />;
  if (s.tipo === 'documento') return <Documento s={s} len={len} />;
  return null;
};

// `compatta` (Elaborato): le schermate più piccole (al massimo ×0,82, ancorate in alto), così restano sopra il berretto
// il velo scuro a tutto schermo sta in un livello a parte (VeliSchermate), sotto i sottotitoli: Gita 4/12, sulla lista
// «Completamente» e «Vitto alloggio» finivano sotto il velo e non si leggevano
const SchermataAlPosto: React.FC<{ s: SchermataSopra; len: number; creator: boolean; posto: ReturnType<typeof postoSchermata> }> = ({ s, len, creator, posto }) => (
  <div style={{ position: 'absolute', inset: 0, transform: `translateY(${posto.dy}px) scale(${posto.scala})`, transformOrigin: `50% ${AREA.top}px` }}><Una s={s} len={len} creator={creator} /></div>
);

type Compatta = { scala: number } | boolean | undefined;
const scalaDi = (compatta: Compatta) => (compatta === true ? { scala: 0.82 } : compatta || null);
const sopraLaVoce = (piano: Piano) => (piano.schermate || []).filter((s) => TIPI_SOPRA.has(s.tipo));
const postoDi = (piano: Piano, s: SchermataSopra, compatta: Compatta) => postoSchermata(visoTra(piano.viso, s.at, s.at + (s.dur || 3)), ZONA, AREA, scalaDi(compatta)?.scala ?? 1);

const Velo: React.FC<{ len: number }> = ({ len }) => {
  const fr = useCurrentFrame();
  return <AbsoluteFill style={{ backgroundColor: 'rgba(10,10,10,0.86)', opacity: veloPieno(fr, len) }} />;
};
// i veli delle schermate a tutto schermo: chi le usa li mette PRIMA dei sottotitoli, le schermate (SchermateSopra) dopo
export const VeliSchermate: React.FC<{ piano: Piano; compatta?: Compatta }> = ({ piano, compatta }) => (
  <>
    {sopraLaVoce(piano).map((s, i) => {
      if (s.gancio || !postoDi(piano, s, compatta).pieno) return null;
      const { from, len } = tempiScritta(s, 12);
      return <Sequence key={`vs${i}`} from={from} durationInFrames={len}><Velo len={len} /></Sequence>;
    })}
  </>
);

export const SchermateSopra: React.FC<{ piano: Piano; sfx: number; compatta?: { scala: number } | boolean }> = ({ piano, sfx, compatta }) => {
  const cp = scalaDi(compatta);
  const schermate = sopraLaVoce(piano);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {schermate.map((s, i) => {
        // il gancio (30/11) è già entrato al fotogramma 0
        const { from, len } = tempiScritta(s, 12);
        return (
          <Sequence key={`ss${i}`} from={from} durationInFrames={len}>
            {/* Denis, 2/12: il gancio grande e in alto (y 240), mai rimpicciolito né spostato sotto il mento con le schede */}
            {cp && s.gancio ? <Una s={s} len={len} creator grande />
              : s.gancio ? <Una s={s} len={len} /> : <SchermataAlPosto s={s} len={len} creator={Boolean(cp)} posto={postoDi(piano, s, compatta)} />}
          </Sequence>
        );
      })}
      {/* 1/12: suono solo sul gancio e sulle cifre, non su ogni schermata */}
      <SuoniScritte scritte={schermate.map((s) => ({ at: s.at, testo: [s.testo, ...(s.voci || [])].join(' '), gancio: s.gancio }))} sfx={sfx} />
      {sfx > 0 ? schermate.filter((s) => s.tipo === 'chat' && s.risposta).map((s, i) => <Sfx key={`sr${i}`} nome="ui_conferma" da={f(s.at + s.dur * 0.4)} volume={0.3 * sfx} />) : null}
    </AbsoluteFill>
  );
};
