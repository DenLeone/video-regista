// blackden-tahrima-v1 (Fase 1): beat per blocco, ripieghi dichiarati, zona sicura, niente volto coperto, livelli e tempi, stile e SFX.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  adattaChiave, BEAT_FASE1, boxVolto, COLORI, costruisciTahrima, entrataTesto, eNegativa, finestrePersona, intersecaRect, TAHRIMA,
} from './tahrima.ts';
import { caricaStile } from './loader.ts';
import { eventiSfx, SFX_EVENTO } from '../src/motion/sfx.ts';

const TESTO = "faccio sempre lo stesso identico errore che è attaccare le cose col biadesivo sul muro così che poi mi si stacchi stato verniciato col culo metà parete e quindi ho usato questo per staccare le mani si vede ancora perché è bagnato tra l'altro da lì ho staccato le mani e il neon perché mi aveva stancato io mi stanco molto velocemente quindi il mio cervello dice se non metto un";
const parole = (testo = TESTO, passo = 0.3) => testo.split(' ').map((t, i) => ({ text: t, startSec: i * passo, endSec: i * passo + 0.24 }));
const VISO = { alto: 560, basso: 820, sx: 400, dx: 680 };
const base = (extra = {}) => ({
  tagli: [], visoNelBlocco: () => VISO, eBroll: () => false, mascheraTra: () => true, durataSec: 24,
  broll: [{ file: 'a.mp4', start: 0, end: 3 }, { file: 'b.mp4', start: 1, end: 4 }], ...extra,
});
const tutti = (b) => [b.chiave.rect, b.supporto?.rect, b.connettori?.rect].filter(Boolean);

test('i 4 beat della Fase 1 compaiono in un parlato di ~17 s; il negativo sulla parola negativa porta il flash (una volta sola)', () => {
  const { blocchi, report } = costruisciTahrima(parole(), base());
  const visti = new Set(blocchi.map((b) => b.beat));
  for (const beat of BEAT_FASE1) assert.ok(visti.has(beat), `manca ${beat}`);
  assert.equal(blocchi[0].beat, 'talking_head', 'il primo blocco è sempre pulito (gancio)');
  const neg = blocchi.filter((b) => b.beat === 'beat_negativo_rombo');
  assert.ok(neg.length >= 1 && neg.length <= TAHRIMA.maxNegativi);
  assert.ok(neg.every((b) => b.variante === 'tipografica' && b.sfondo === 'rosso' && b.fantasma));
  assert.equal(blocchi.filter((b) => b.flash).length, 1, 'flash una volta sola');
  assert.equal(blocchi.find((b) => b.flash).beat, 'beat_negativo_rombo');
  assert.deepEqual(report.ripieghi, [], 'con persona e B-roll non serve nessun ripiego');
  assert.match(report.segnalazioni.join(' '), /solo la variante tipografica/);
  // il negativo non è mai nel primo blocco e mai due di fila
  assert.ok(blocchi.every((b, i) => b.beat !== 'beat_negativo_rombo' || (i >= 1 && blocchi[i - 1].beat !== 'beat_negativo_rombo')));
  assert.ok(eNegativa('errore') && !eNegativa('muro'));
});

test('ripieghi puliti e dichiarati: senza maschera, con B-roll sotto, con meno di 2 B-roll, asset di Fase 2 chiesti a mano', () => {
  // senza ritaglio della persona: lo split ricade sul collage sul girato (mai su uno sfondo bianco); il collage non ha bisogno della maschera
  const senza = costruisciTahrima(parole(), base({ mascheraTra: () => false }));
  assert.ok(senza.blocchi.every((b) => b.beat !== 'split_scene' && !b.maschera));
  assert.ok(senza.report.ripieghi.length >= 1 && senza.report.ripieghi.every((r) => r.usato === 'collage' && /ritaglio|B-roll|maschera/.test(r.motivo)));
  assert.ok(senza.blocchi.every((b) => b.sfondo !== 'bianco'));
  // B-roll sotto il blocco: niente persona ritagliata
  const sotto = costruisciTahrima(parole(), base({ eBroll: () => true }));
  assert.ok(sotto.blocchi.every((b) => !b.maschera));
  // un solo B-roll: lo split ricade sul collage
  const uno = costruisciTahrima(parole(), base({ broll: [{ file: 'a.mp4', start: 0, end: 3 }] }));
  assert.ok(uno.blocchi.every((b) => b.beat !== 'split_scene'));
  assert.ok(uno.report.ripieghi.some((r) => r.voluto === 'split_scene' && r.usato === 'collage' && /2 B-roll/.test(r.motivo)));
  // asset dedicati chiesti a mano (piano.tahrimaBeat): ripiego e segnalazione esplicita, mai simulati
  const forz = costruisciTahrima(parole(), base({ forzati: { 1: 'piramide_tv', 2: 'prodotto_piedistallo', 3: 'chiusura_illustrazione' } }));
  assert.deepEqual(forz.blocchi.slice(1, 4).map((b) => b.beat), ['split_scene', 'collage', 'talking_head']);
  assert.deepEqual(forz.blocchi.slice(1, 4).map((b) => b.voluto), ['piramide_tv', 'prodotto_piedistallo', 'chiusura_illustrazione']);
  assert.equal(forz.report.ripieghi.filter((r) => /Fase 2/.test(r.motivo)).length, 3);
  assert.match(forz.report.segnalazioni.join('\n'), /piramide_tv: non disponibile/);
  // override: beat a mano + flash a mano
  const f2 = costruisciTahrima(parole(), base({ forzati: { 4: 'split_scene+flash' } }));
  assert.equal(f2.blocchi[4].beat, 'split_scene');
  assert.equal(f2.blocchi[4].flash, true);
});

test('zona sicura 9:16 (60–1020 × 240–1530, sotto 970 non oltre 920) e mai sul volto, per volti alti, bassi, centrali o assenti', () => {
  const visi = [VISO, { alto: 300, basso: 520, sx: 300, dx: 560 }, { alto: 900, basso: 1200, sx: 500, dx: 780 }, null];
  const testi = [TESTO, 'questo microfono costa 49 euro e suona benissimo davvero in ogni stanza della casa', 'incredibilmente straordinario nonostante tutto', 'ok'];
  for (const viso of visi) for (const t of testi) {
    const { blocchi } = costruisciTahrima(parole(t), base({ visoNelBlocco: () => viso }));
    for (const b of blocchi) {
      const volto = boxVolto(b.beat === 'beat_negativo_rombo' ? null : b.viso);
      const rv = { x: volto.sx, y: volto.alto, w: volto.dx - volto.sx, h: volto.basso - volto.alto };
      for (const r of tutti(b)) {
        assert.ok(r.x >= TAHRIMA.xMin && r.x + r.w <= TAHRIMA.xMax, `x fuori zona ${JSON.stringify(r)}`);
        assert.ok(r.y >= TAHRIMA.yMin && r.y + r.h <= TAHRIMA.yMax, `y fuori zona ${JSON.stringify(r)} viso ${JSON.stringify(viso)}`);
        if (r.y + r.h > TAHRIMA.uiCutY) assert.ok(r.x + r.w <= TAHRIMA.uiCutX, `oltre i tasti ${JSON.stringify(r)}`);
        if (r === b.chiave.rect) {
          // anche la barra piena (padding fisso) sta dentro la zona
          assert.ok(r.x - TAHRIMA.barraPad >= TAHRIMA.xMin && r.x + r.w + TAHRIMA.barraPad <= (r.y + r.h > TAHRIMA.uiCutY ? TAHRIMA.uiCutX : TAHRIMA.xMax), `barra fuori zona ${JSON.stringify(r)}`);
        }
        if (b.beat !== 'beat_negativo_rombo' && viso) assert.ok(!intersecaRect(r, rv), `sul volto ${JSON.stringify(r)} viso ${JSON.stringify(viso)} beat ${b.beat}`);
      }
    }
  }
});

test('tre livelli: chiave 180–240 px (mai sotto 100), connettori ≈ 1/6, tracking −0,04, al massimo 3 zone, tutto minuscolo', () => {
  assert.equal(TAHRIMA.tracking, -0.04);
  const corta = adattaChiave('muro');
  assert.equal(corta.fontSize, 240);
  const lunga = adattaChiave('velocemente');
  assert.ok(lunga.fontSize >= TAHRIMA.chiavePavimento && lunga.w <= TAHRIMA.chiaveLarghezzaMax);
  const { blocchi } = costruisciTahrima(parole(), base());
  for (const b of blocchi) {
    assert.ok(b.chiave.fontSize <= 240 && b.chiave.fontSize >= TAHRIMA.chiavePavimento);
    if (!b.chiave.ridotta) assert.ok(b.chiave.fontSize >= 180);
    if (b.connettori) {
      const rapporto = b.chiave.fontSize / b.connettori.fontSize;
      assert.ok(b.connettori.fontSize >= 30 && b.connettori.fontSize <= 40, `connettori ${b.connettori.fontSize}`);
      assert.ok(rapporto > 3.2 && rapporto < 8.2, `rapporto ${rapporto.toFixed(1)}`);
    }
    const zone = [b.chiave, b.supporto, b.connettori].filter(Boolean).length;
    assert.ok(zone <= 3);
    const testo = [b.chiave.testo, ...[b.supporto, b.connettori].flatMap((z) => (z ? z.linee.flatMap((l) => l.parole.map((p) => p.testo)) : []))].join(' ');
    assert.equal(testo, testo.toLowerCase());
  }
});

test('trattamenti della chiave a rotazione (piatto, evidenziatore, barra); targhette oro ruotate ±4–8° nel collage; negativo sempre piatto', () => {
  const { blocchi } = costruisciTahrima(parole(), base());
  const sen = blocchi.filter((b) => b.beat !== 'beat_negativo_rombo').map((b) => b.chiave.trattamento);
  assert.deepEqual(sen.slice(0, 6), ['piatto', 'evidenziatore', 'barra', 'piatto', 'evidenziatore', 'barra']);
  assert.ok(blocchi.filter((b) => b.beat === 'beat_negativo_rombo').every((b) => b.chiave.trattamento === 'piatto'));
  for (const b of blocchi.filter((x) => x.beat === 'collage' && x.connettori)) {
    assert.equal(b.connettori.targhetta, true);
    assert.ok(Math.abs(b.connettori.angolo) >= 4 && Math.abs(b.connettori.angolo) <= 8);
    assert.equal(b.sfondo, 'scuro');
    assert.equal(b.maschera, false);
  }
  assert.equal(COLORI.oro, '#F5B041');
});

test('accumulo parola per parola e reset: ogni parola parte al suo istante, il blocco si chiude prima del successivo', () => {
  const ctx = base({ tagli: [3.6] });
  const { blocchi } = costruisciTahrima(parole(), ctx);
  blocchi.forEach((b, i) => {
    for (const z of [b.supporto, b.connettori]) if (z) for (const l of z.linee) {
      for (let j = 1; j < l.parole.length; j++) assert.ok(l.parole[j].startSec >= l.parole[j - 1].startSec);
      assert.ok(l.parole.every((p) => p.startSec >= b.startSec - 1e-6 && p.startSec < b.resetSec));
    }
    assert.ok(b.chiave.startSec >= b.startSec && b.chiave.startSec < b.resetSec);
    if (blocchi[i + 1]) assert.ok(b.resetSec <= blocchi[i + 1].startSec + 1e-6);
  });
  // entrate: chiave pop 96 → 100% in 150 ms, il resto sale di 8 px
  assert.deepEqual(entrataTesto(-1, 'chiave'), { opacita: 0, scala: 0.96, dy: 0 });
  const fine = entrataTesto(150, 'chiave');
  assert.equal(fine.opacita, 1); assert.equal(fine.scala, 1);
  assert.equal(entrataTesto(-1, 'testo').dy, 8);
  assert.equal(entrataTesto(150, 'testo').dy, 0);
  assert.ok(entrataTesto(75, 'testo').opacita > 0 && entrataTesto(75, 'testo').opacita < 1);
});

test('finestre di ritaglio: solo i blocchi collage e split_scene, solo se la persona è libera', () => {
  const w = parole();
  const ctx = base();
  const fin = finestrePersona(w, ctx);
  const { blocchi } = costruisciTahrima(w, { ...ctx, mascheraTra: () => true });
  assert.deepEqual(fin, blocchi.filter((b) => b.maschera).map((b) => [b.startSec, b.resetSec]));
  assert.ok(fin.length >= 2);
  assert.deepEqual(finestrePersona(w, base({ eBroll: () => true })), []);
});

test('beat negativo: la parola gigante è la parola negativa, il testo sta sopra il watermark', () => {
  const { blocchi } = costruisciTahrima(parole(), base());
  const neg = blocchi.find((b) => b.beat === 'beat_negativo_rombo');
  assert.ok(eNegativa(neg.chiave.testo), `chiave ${neg.chiave.testo}`);
  assert.equal(neg.fantasma.testo, neg.chiave.testo);
  const parolePresenti = [neg.chiave.testo, ...(neg.supporto?.linee ?? []).flatMap((l) => l.parole.map((p) => p.testo)), ...(neg.connettori?.linee ?? []).flatMap((l) => l.parole.map((p) => p.testo))];
  assert.equal(parolePresenti.length, new Set(parolePresenti.map((_, i) => i)).size, 'nessuna parola persa');
  for (const b of blocchi) for (const r of tutti(b)) assert.ok(r.y + r.h <= TAHRIMA.testoYMax + 1, `sotto il limite del testo ${JSON.stringify(r)}`);
  assert.ok(TAHRIMA.testoYMax < TAHRIMA.watermark.y);
});

test('accento configurabile da parametro (oro di base) e rosso solo sul beat negativo', () => {
  const o = costruisciTahrima(parole(), base()).blocchi[0];
  assert.equal(o.accento, '#F5B041');
  const c = costruisciTahrima(parole(), base({ accento: '#FF6A13', rosso: '#AA0000' })).blocchi;
  assert.ok(c.every((b) => b.accento === '#FF6A13' && b.rosso === '#AA0000'));
  assert.ok(c.filter((b) => b.sfondo === 'rosso').every((b) => b.beat === 'beat_negativo_rombo'));
});

test('stile: Inter 900 + Instrument Serif corsivo, oro, tahrima valido e opt-in; la gerarchia (#84) è intatta', () => {
  const s = caricaStile('blackden-tahrima-v1');
  assert.equal(s.subtitles.displayMode, 'tahrima');
  assert.equal(s.subtitles.fontId, 'inter');
  assert.equal(s.subtitles.fontWeight, 900);
  assert.equal(s.subtitles.accentFontId, 'instrument-serif');
  assert.equal(s.subtitles.accentItalic, true);
  assert.equal(s.subtitles.tahrima.accento, '#F5B041');
  assert.equal(s.canvas.width, 1080); assert.equal(s.canvas.height, 1920);
  assert.equal(s.canvas.safeZone.yMin, 240); assert.equal(s.canvas.safeZone.yMax, 1530);
  assert.equal(s.sfxProfile.gainDb, -18);
  const g = caricaStile('blackden-gerarchia-v1');
  assert.equal(g.subtitles.displayMode, 'gerarchia-3');
  assert.equal(g.subtitles.tahrima, undefined);
});

test('SFX: wipe e pan sul ruolo whoosh a −18 dB, un soffio ogni 4 s al massimo (suoni veri dal meccanismo esistente)', () => {
  assert.deepEqual(SFX_EVENTO.wipe, { ruolo: 'whoosh', db: -18 });
  assert.deepEqual(SFX_EVENTO.pan, { ruolo: 'whoosh', db: -18 });
  const profilo = { popOnHook: false, whooshOnCard: false, popOnActiveWord: false, gainDb: -18, onPunchIn: false, onModulo: false, onFullscreen: false };
  const colpi = eventiSfx({ profilo, fps: 30, extra: [{ evento: 'wipe', sec: 6 }, { evento: 'pan', sec: 7 }, { evento: 'wipe', sec: 11 }] });
  assert.deepEqual(colpi.map((c) => [c.evento, c.ruolo, c.frame]), [['wipe', 'whoosh', 177], ['wipe', 'whoosh', 327]]);
  assert.ok(Math.abs(colpi[0].volume - 10 ** (-18 / 20)) < 1e-9);
  // senza `extra` niente cambia per gli altri stili
  assert.deepEqual(eventiSfx({ profilo, fps: 30 }), []);
  const { blocchi } = costruisciTahrima(parole(), base());
  assert.ok(blocchi.filter((b) => b.beat === 'split_scene').every((b) => b.sfx.length === 1 && b.sfx[0].tipo === 'wipe' && b.sfx[0].sec === b.startSec));
});

test('disegno: niente filtro SVG per fotogramma (contorno cotto nel ritaglio), wipe orizzontale, flash invertito, watermark BLACK DEN al 40%', () => {
  const src = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /feMorphology|<filter|filter: `url|filter: 'url/, 'il filtro SVG per fotogramma (7:43 di Remotion) è tolto');
  assert.doesNotMatch(src, /drop-shadow|textShadow|WebkitTextStroke/, 'niente ombre né stroke sul testo');
  // la sfocatura c'è solo nel velo dietro la card (backdropFilter), mai sul testo o sul ritaglio
  assert.equal((src.match(/blur\(/g) || []).length, 1);
  assert.match(src.slice(src.indexOf('export const VeloCard')), /backdropFilter: `blur\(/);
  assert.match(src, /inset\(0 \$\{100 - p\}% 0 0\)/);
  assert.match(src, /mixBlendMode: 'difference'/);
  assert.equal(TAHRIMA.watermark.testo, 'BLACK DEN');
  assert.equal(TAHRIMA.watermark.opacita, 0.4);
  assert.ok(TAHRIMA.watermark.y + TAHRIMA.watermark.fontSize <= TAHRIMA.yMax, 'il watermark sta dentro la zona sicura');
  assert.equal(TAHRIMA.flashFrame, 2);
  assert.equal(TAHRIMA.contornoPx, 5);
});

// ---- giro di correzioni 18/12, dopo il run 50287305332 su Wall repair ----
import { contestoTahrima, caricaStileProduzione } from '../scripts/stili/adatta-regia.mjs';
import { boxSagoma, impagina, larghezzaChiave, riassuntoTahrima } from './tahrima.ts';
import { pianoWallRepair } from './tahrima-wall-repair.mjs';

const wall = (extra = {}, broll = 2) => {
  const piano = { ...pianoWallRepair(), ...extra };
  if (broll) piano.tahrimaBroll = Array.from({ length: broll }, (_, i) => ({ file: `tah_br_${i}.mp4`, start: 0, end: 3.2 }));
  const { style } = caricaStileProduzione('blackden-tahrima-v1');
  const { words, ctx } = contestoTahrima(piano, style);
  return { words, ctx, ...costruisciTahrima(words, ctx) };
};
const rettDi = (b) => ({ x: b.sx, y: b.alto, w: b.dx - b.sx, h: b.basso - b.alto });

test('chiave 180–240 px sui dati veri di Wall repair: sotto 180 solo se la parola non ci sta in larghezza (prima 5 blocchi su 10 a 100–126 px)', () => {
  const { blocchi } = wall();
  assert.equal(blocchi.length, 10);
  for (const b of blocchi) {
    const k = b.chiave;
    const limite = (b.fasce.K === 'sotto' ? TAHRIMA.uiCutX : TAHRIMA.xMax) - TAHRIMA.margineX - (TAHRIMA.xMin + TAHRIMA.margineX) - TAHRIMA.barraPad;
    const alLimite = adattaChiave(k.testo, limite).fontSize;
    // talking_head col supporto sopra la testa: la chiave può scendere fino a 130 px (sopra la testa restano ~220–250 px), mai oltre
    const sopra = b.beat === 'talking_head' && b.fasce.S === 'sopra' && b.fasce.K === 'sopra';
    const minimo = sopra ? TAHRIMA.chiaveSopraMin : Math.min(alLimite, 180) - 1;
    assert.ok(k.fontSize >= 180 || k.fontSize >= minimo, `«${k.testo}» a ${k.fontSize} px (larghezza utile ${alLimite})`);
  }
  assert.ok(blocchi.filter((b) => b.chiave.fontSize >= 180).length >= 7, 'almeno 7 blocchi su 10 con la chiave ≥ 180 px');
});

test('fasce: col volto a metà fotogramma la chiave sta nella fascia più ampia e il resto passa nell\'altra, senza comprimere la pila', () => {
  const viso = { alto: 720, basso: 1030, sx: 400, dx: 680 };
  const voce = (t, s) => ({ testo: t, startSec: s });
  const d = impagina('muro', [voce('stesso', 0.2), voce('identico', 0.4), voce('lavoro', 0.5)], [voce('che', 0.1), voce('è', 0.3), voce('il', 0.35)], 0.6, viso, false);
  assert.equal(d.chiave.fontSize, 240, 'la chiave non si stringe');
  assert.ok(d.fasce.K !== d.fasce.S || d.fasce.K !== d.fasce.C, `tutto in una sola fascia: ${JSON.stringify(d.fasce)}`);
  const F = boxVolto(viso);
  for (const r of [d.chiave.rect, d.supporto?.rect, d.connettori?.rect].filter(Boolean)) {
    assert.ok(r.y + r.h <= F.alto - TAHRIMA.margineViso + 1 || r.y >= F.basso + TAHRIMA.margineViso - 1, `sul volto ${JSON.stringify(r)}`);
  }
  // nel collage si preferisce la fascia sopra la testa (fondo bianco pulito) se la chiave ci sta
  const c = impagina('muro', [voce('stesso', 0.2)], [], 0.6, viso, false, true);
  assert.equal(c.fasce.K, 'sopra');
  // il corpo scende sotto 180 solo se la parola lunga supera la larghezza (11 lettere in fascia bassa)
  const l = impagina('velocemente', [], [], 0.6, { alto: 300, basso: 520, sx: 400, dx: 680 }, false);
  assert.ok(l.chiave.fontSize < 180 && l.chiave.fontSize >= TAHRIMA.chiavePavimento);
  assert.ok(l.chiave.w + TAHRIMA.barraPad <= (l.fasce.K === 'sotto' ? TAHRIMA.uiCutX : TAHRIMA.xMax) - TAHRIMA.margineX - TAHRIMA.xMin - TAHRIMA.margineX + 1);
});

test('leggibilità: sulla sagoma niente testo scuro libero (barra o etichetta opaca); sullo split etichette nere e barra; connettori sempre su targhetta oro', () => {
  const visi = [{ alto: 720, basso: 1030, sx: 400, dx: 680 }, { alto: 500, basso: 800, sx: 380, dx: 700 }, { alto: 900, basso: 1200, sx: 450, dx: 750 }, null];
  for (const viso of visi) {
    const { blocchi } = costruisciTahrima(parole(), base({ visoNelBlocco: () => viso, durataSec: 24 }));
    for (const b of blocchi) {
      if (b.beat === 'collage') {
        // sul girato scurito: niente persona ritagliata, niente etichette bianche, testo chiaro
        assert.equal(b.maschera, false);
        assert.equal(b.sfondo, 'scuro');
        assert.ok((b.supporto?.linee ?? []).every((l) => !l.etichetta));
        assert.equal(b.connettori?.targhetta ?? true, true);
      }
      if (b.beat === 'split_scene') {
        assert.equal(b.chiave.trattamento, 'barra');
        assert.ok((b.supporto?.linee ?? []).every((l) => l.etichetta === 'nera'));
        assert.equal(b.connettori?.targhetta ?? true, true);
      }
      if (b.beat === 'talking_head' || b.beat === 'beat_negativo_rombo') assert.ok((b.supporto?.linee ?? []).every((l) => !l.etichetta));
    }
  }
  // dati veri: nessun blocco ha sfondo bianco e solo lo split ha la maschera
  const { blocchi } = wall();
  assert.ok(blocchi.every((b) => b.sfondo !== 'bianco' && (b.maschera === (b.beat === 'split_scene'))));
});

test('split_scene con B-roll tagliati dal pool della cartella: scatta sui dati veri di Wall repair (nessun B-roll in timeline) e ripiega solo con meno di 2 B-roll', () => {
  const con = wall({}, 2);
  const split = con.blocchi.filter((b) => b.beat === 'split_scene');
  assert.ok(split.length >= 2, `split_scene ${split.length} volte`);
  assert.ok(split.every((b) => b.split.a.file !== b.split.b.file && b.sfx.length === 1 && b.sfx[0].tipo === 'wipe' && b.sfx[0].sec === b.startSec));
  assert.ok(split.every((b) => b.maschera), 'lo split ha la persona ritagliata al centro');
  assert.equal(con.report.ripieghi.filter((r) => r.voluto === 'split_scene').length, 0);
  assert.equal(con.ctx.broll.length, 2);
  // solo 1 B-roll nel pool: ripiego dichiarato sul collage
  const uno = wall({}, 1);
  assert.ok(uno.blocchi.every((b) => b.beat !== 'split_scene'));
  assert.ok(uno.report.ripieghi.some((r) => r.voluto === 'split_scene' && r.usato === 'collage' && /2 B-roll/.test(r.motivo)));
  // i B-roll della regia nel montaggio contano ancora e non si duplicano con quelli del pool
  const piano = { ...pianoWallRepair(), tahrimaBroll: [{ file: 'tah_br_0.mp4', start: 0, end: 3 }, { file: 'tah_br_0.mp4', start: 0, end: 3 }, { file: 'tah_br_1.mp4', start: 1, end: 4 }] };
  piano.clips = [...piano.clips, { file: 'seg_b.mp4', start: 0, end: 2, broll: true, orient: 'v' }];
  const { style } = caricaStileProduzione('blackden-tahrima-v1');
  assert.deepEqual(contestoTahrima(piano, style).ctx.broll.map((b) => b.file), ['seg_b.mp4', 'tah_br_0.mp4', 'tah_br_1.mp4']);
});

test('tahrima.json: un record per blocco con tempo, chiave, beat, trattamento, corpo, maschera, fasce e ripieghi', () => {
  const { blocchi, report } = wall({}, 1);
  const j = riassuntoTahrima(blocchi, report, { stile: 'blackden-tahrima-v1', accento: '#F5B041', rosso: '#C0141C' });
  assert.equal(j.stile, 'blackden-tahrima-v1');
  assert.equal(j.blocchi.length, blocchi.length);
  for (const [i, r] of j.blocchi.entries()) {
    assert.equal(r.blocco, i);
    for (const k of ['da', 'a', 'chiave', 'beat', 'voluto', 'trattamento', 'corpo', 'maschera', 'fasce', 'flash', 'sfondo']) assert.ok(k in r, `manca ${k}`);
    assert.ok(r.a > r.da);
  }
  assert.ok(j.ripieghi.length >= 1 && j.ripieghi[0].blocco >= 0);
  assert.deepEqual(Object.keys(j.blocchi[0].fasce).sort(), ['C', 'K', 'S']);
  JSON.stringify(j); // serializzabile
});

test('regista.mjs e workflow: B-roll per lo split dal pool, foglio dei beat e file di debug su Drive', () => {
  const src = readFileSync(new URL('../scripts/regista.mjs', import.meta.url), 'utf8');
  assert.match(src, /async function preparaBrollTahrima\(piano, analisi\)/);
  assert.match(src, /comandiTaglio\(perId\.get\(p\.id\), p\.da, p\.dur, path\.join\(MEDIA, file\), false, false, 1, 1, piano\.fps \|\| 30\)/, 'stessa pipeline colore dei pezzi normali');
  assert.match(src, /const file = `tah_br_\$\{k\}\.mp4`/, 'nomi che non pestano seg_NNN');
  assert.match(src, /piano\.tahrimaBroll = fatti\.filter\(Boolean\)/);
  assert.match(src, /ctx\.broll\.length >= 2\) return;/, 'se la regia ha già 2 B-roll non si taglia niente');
  assert.match(src, /fogliBeatTahrima\(\{ blocchi: tahrimaProps\.blocchi/);
  assert.match(src, /out: path\.join\(WORK, 'tahrima-beat\.jpg'\)/);
  const yml = readFileSync(new URL('../.github/workflows/regista.yml', import.meta.url), 'utf8');
  assert.match(yml, /--include '\/tahrima\.json' --include '\/tahrima-beat\.jpg' --include '\/tahrima-contorno-1x1\.jpg'/);
  assert.match(yml, /--include '\/gerarchia\.json'/, 'la #84 non perde il suo file');
});

// ---- ultimo giro (18/12): leggibilità del talking_head, etichette che compaiono con la parola, finestre dello split ----
import { elementiVisibili, finestrePersonaTipi, lineaVisibile, quotaChiara } from './tahrima.ts';

const griglia = (fn, righe = 20, colonne = 12) => ({ righe, colonne, valori: Array.from({ length: righe * colonne }, (_, k) => fn(Math.floor(k / colonne), k % colonne)) });
const thDi = (extra) => costruisciTahrima(parole(), base({ durataSec: 24, ...extra })).blocchi.filter((b) => b.beat === 'talking_head');

test('talking_head su fondo chiaro (felpa bianca): testo scuro #1E1E20, chiave su barra oro piena; su fondo scuro o senza misura resta il bianco', () => {
  const chiaro = thDi({ luceA: () => griglia(() => 210) });
  assert.ok(chiaro.length >= 3);
  for (const b of chiaro) {
    assert.equal(b.chiave.trattamento, 'barra');
    assert.equal(b.chiave.barra, 'oro');
    assert.equal(b.chiave.colore, '#1E1E20');
    for (const z of [b.supporto, b.connettori]) for (const l of z?.linee ?? []) assert.equal(l.colore, '#1E1E20');
    assert.ok(b.leggibilita.length >= 2 && b.leggibilita.every((x) => x.scelta !== 'bianco' && x.luce >= 150));
    assert.ok(b.leggibilita.some((x) => x.zona === 'chiave' && x.scelta === 'barra_oro'));
    assert.ok((b.supporto?.linee ?? []).every((l) => !l.etichetta), 'niente box improvvisati: solo testo scuro');
  }
  const scuro = thDi({ luceA: () => griglia(() => 40) });
  for (const b of scuro) {
    assert.equal(b.chiave.barra, undefined);
    assert.notEqual(b.chiave.colore, '#1E1E20');
    assert.ok(b.leggibilita.length >= 1 && b.leggibilita.every((x) => x.scelta === 'bianco' && x.luce < 150));
    for (const z of [b.supporto, b.connettori]) for (const l of z?.linee ?? []) assert.equal(l.colore, undefined);
  }
  for (const b of thDi({})) { assert.equal(b.leggibilita.length, 0); assert.equal(b.chiave.barra, undefined); }
  for (const b of thDi({ luceA: () => null })) assert.equal(b.leggibilita.length, 0);
});

test('talking_head: la felpa chiara solo in basso cambia solo il testo che ci cade sopra; la media bassa non basta se una quota di celle è chiara', () => {
  // metà alta scura, metà bassa chiara (la felpa): la chiave e il supporto in basso passano a scuro, quelli in alto restano bianchi
  const g = griglia((r) => (r >= 10 ? 215 : 35));
  const { blocchi } = costruisciTahrima(parole(), base({ durataSec: 24, luceA: () => g, visoNelBlocco: () => ({ alto: 560, basso: 830, sx: 400, dx: 680 }) }));
  const th = blocchi.filter((b) => b.beat === 'talking_head');
  for (const b of th) {
    const k = b.chiave.rect;
    const centro = k.y + k.h / 2;
    assert.equal(b.chiave.barra === 'oro', centro >= 960 - 100 && quotaChiara(g, k) >= TAHRIMA.quotaChiara, `chiave a y ${k.y} quota ${quotaChiara(g, k)}`);
    for (const l of b.supporto?.linee ?? []) {
      const chiara = quotaChiara(g, { x: l.x, y: l.y, w: l.w, h: l.h }) >= TAHRIMA.quotaChiara;
      assert.equal(l.colore === '#1E1E20', chiara, `riga a y ${l.y}`);
    }
  }
  assert.ok(th.some((b) => b.chiave.barra === 'oro') && th.some((b) => b.leggibilita.some((x) => x.scelta === 'bianco')), 'serve almeno un caso per parte');
  // quota di celle chiare: una striscia chiara stretta pesa anche se la media è bassa
  const striscia = griglia((r, c) => (c < 4 ? 230 : 20));
  assert.ok(quotaChiara(striscia, { x: 0, y: 200, w: 1080, h: 200 }) > 0.3);
  assert.equal(quotaChiara(griglia(() => 30), { x: 100, y: 100, w: 300, h: 200 }), 0);
  // split e negativo non misurano la luce (fondo B-roll o rosso opaco); talking_head e collage sì
  const tutti = costruisciTahrima(parole(), base({ durataSec: 24, luceA: () => griglia(() => 210) })).blocchi;
  for (const b of tutti.filter((x) => x.beat !== 'talking_head' && x.beat !== 'collage')) assert.equal(b.leggibilita.length, 0);
  // e la scelta finisce in tahrima.json
  const rj = riassuntoTahrima(tutti, { ripieghi: [], segnalazioni: [] }, { stile: 'x' });
  const conLeg = rj.blocchi.filter((r) => r.leggibilita);
  assert.equal(conLeg.length, tutti.filter((b) => b.beat === 'talking_head' || b.beat === 'collage').length);
  assert.ok(conLeg.every((r) => (r.beat === 'talking_head' || r.beat === 'collage') && r.leggibilita.some((x) => x.scelta === 'barra_oro' || x.scelta === 'barra_nera')));
});

test('etichette e targhette: nessuna è visibile prima dell\'entrata della propria parola (dati veri di Wall repair, a passi di 1/25 s)', () => {
  const { blocchi } = wall();
  let verificate = 0;
  for (const b of blocchi) {
    const righe = [...(b.supporto?.linee ?? []).filter((l) => l.etichetta).map((l) => ({ l, tipo: 'etichetta' })), ...(b.connettori?.targhetta ? b.connettori.linee.map((l) => ({ l, tipo: 'targhetta' })) : [])];
    for (const { l, tipo } of righe) {
      const w0 = l.parole[0].startSec;
      assert.equal(lineaVisibile(l, w0 - 1 / 25), false, `${tipo} visibile un fotogramma prima della parola (${w0})`);
      assert.equal(lineaVisibile(l, w0), true);
      verificate++;
    }
    for (let t = b.startSec - 0.04; t < b.resetSec; t += 0.04) {
      const atteso = {
        etichette: (b.supporto?.linee ?? []).filter((l) => l.etichetta && l.parole[0].startSec <= t).length,
        targhette: b.connettori?.targhetta ? b.connettori.linee.filter((l) => l.parole[0].startSec <= t).length : 0,
      };
      assert.deepEqual(elementiVisibili(b, t), atteso);
    }
    // prima che parta qualunque parola del blocco: zero etichette e zero targhette
    const primaDi = Math.min(...[b.supporto, b.connettori].flatMap((z) => z?.linee ?? []).map((l) => l.parole[0].startSec));
    if (Number.isFinite(primaDi)) assert.deepEqual(elementiVisibili(b, primaDi - 1 / 25), { etichette: 0, targhette: 0 });
  }
  assert.ok(verificate >= 6, `solo ${verificate} etichette o targhette provate`);
  const src = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.match(src, /l\.etichetta && lineaVisibile\(l, t\)/, 'lo sfondo dell\'etichetta dipende dalla prima parola della riga');
  assert.match(src, /opacity: lineaVisibile\(l, t\) \? 1 : 0/, 'la targhetta idem');
});

test('finestre della persona: solo i blocchi split_scene (ritaglio e contorno solo lì); senza B-roll per lo split nessuna finestra', () => {
  const { words, ctx } = wall();
  const { tutte, split } = finestrePersonaTipi(words, ctx);
  // la persona si ritaglia solo per lo split: le finestre coincidono, niente ritagli sui collage
  assert.ok(split.length >= 2);
  assert.deepEqual(tutte, split);
  assert.deepEqual(finestrePersona(words, ctx), tutte);
  const senza = wall({}, 0);
  assert.deepEqual(finestrePersonaTipi(senza.words, senza.ctx).split, []);
  assert.deepEqual(finestrePersonaTipi(senza.words, senza.ctx).tutte, []);
});

import { fondoTroppoChiaro } from './tahrima.ts';

test('talking_head: soglie dai valori misurati su Wall repair (felpa bianca) e chiave+supporto insieme sopra la testa quando c\'è posto', () => {
  // valori reali del run 50292497841: chiave «errore» luce 134 / 26% celle chiare, «neon» 118 / 29%: con le soglie di prima (150 e 35%) restavano bianche
  assert.equal(fondoTroppoChiaro(134, 0.26), true);
  assert.equal(fondoTroppoChiaro(118, 0.29), true);
  assert.equal(fondoTroppoChiaro(60, 0.21), true, 'una striscia di felpa chiara pesa anche con la media bassa');
  assert.equal(fondoTroppoChiaro(46, 0), false);
  assert.equal(fondoTroppoChiaro(94, 0.15), false);
  assert.equal(TAHRIMA.luceChiara, 115);
  // volto in basso nel fotogramma: c'è la stanza sopra la testa, chiave e supporto stanno insieme lì (≥ 180 px), non sul corpo
  const voce = (t, s) => ({ testo: t, startSec: s });
  const viso = { alto: 1000, basso: 1300, sx: 400, dx: 680 };
  const th = impagina('parete', [voce('culo', 0.1), voce('metà', 0.2), voce('usato', 0.3)], [voce('e', 0.1), voce('quindi', 0.2)], 0.4, viso, false, true, true);
  assert.equal(th.fasce.K, 'sopra');
  assert.equal(th.fasce.S, 'sopra');
  assert.ok(th.chiave.fontSize >= 180);
  // poco spazio sopra la testa (~240 px, come in Wall repair): chiave e supporto stanno comunque insieme sopra, con la chiave ridotta ma ≥ 130
  const stretto = { alto: 600, basso: 900, sx: 400, dx: 680 };
  const st = impagina('parete', [voce('culo', 0.1), voce('metà', 0.2)], [], 0.4, stretto, false, true, true);
  assert.deepEqual([st.fasce.K, st.fasce.S], ['sopra', 'sopra']);
  assert.ok(st.chiave.fontSize >= TAHRIMA.chiaveSopraMin && st.chiave.fontSize < 180);
  const Fs = boxVolto(stretto);
  for (const r of [st.chiave.rect, st.supporto.rect]) assert.ok(r.y >= TAHRIMA.yMin && r.y + r.h <= Fs.alto - TAHRIMA.margineViso + 1);
  const F = boxVolto(viso);
  for (const r of [th.chiave.rect, th.supporto.rect]) assert.ok(r.y + r.h <= F.alto - TAHRIMA.margineViso + 1);
  // senza posto (volto alto nel fotogramma) si ricade sulla ricerca di sempre: la chiave grande resta sopra e il supporto va nell'altra fascia
  const alto = impagina('parete', [voce('culo', 0.1), voce('metà', 0.2), voce('usato', 0.3)], [], 0.4, { alto: 600, basso: 900, sx: 400, dx: 680 }, false, true, true);
  assert.ok(alto.chiave.fontSize >= TAHRIMA.chiaveSopraMin && alto.fasce.K === 'sopra');
  // la stessa chiamata del collage (senza il parametro) non cambia
  const cb = impagina('parete', [voce('culo', 0.1), voce('metà', 0.2), voce('usato', 0.3)], [], 0.4, viso, false, true);
  assert.equal(cb.chiave.fontSize, 240);
});

test('collage sul girato: sorgente senza sfondo bianco pieno né ritaglio del collage', async () => {
  const { readFileSync } = await import('node:fs');
  const tsx = readFileSync(new URL('../src/stili/Tahrima.tsx', import.meta.url), 'utf8');
  assert.ok(!/sfondo === 'bianco'/.test(tsx) && !/background: COLORI\.bianco \}/.test(tsx.split("sfondo === 'scuro'")[0] ?? ''));
  assert.match(tsx, /sfondo === 'scuro'/);
  assert.ok(!/collage_bianco/.test(readFileSync(new URL('./tahrima.ts', import.meta.url), 'utf8')));
});

const colDi = (extra) => costruisciTahrima(parole(), base({ durataSec: 24, ...extra })).blocchi.filter((b) => b.beat === 'collage');

test('collage sul girato scurito: stessa misura di luce del talking_head; fondo chiaro → inchiostro scuro, chiave su barra oro, connettori su targhetta oro piena; scelta e motivo in tahrima.json', () => {
  const chiaro = colDi({ luceA: () => griglia(() => 210) });
  assert.ok(chiaro.length >= 2);
  for (const b of chiaro) {
    assert.ok(b.chiave.barra === 'oro' || b.chiave.trattamento === 'barra', 'chiave su barra piena');
    if (b.chiave.barra === 'oro') assert.equal(b.chiave.colore, '#1E1E20');
    for (const l of b.supporto?.linee ?? []) assert.equal(l.colore, '#1E1E20');
    assert.ok(b.leggibilita.length >= 1 && b.leggibilita.every((x) => x.scelta !== 'bianco'));
    for (const x of b.leggibilita.filter((y) => y.scelta !== 'bianco')) assert.match(x.motivo ?? '', /luce 147|celle chiare/);
    if (b.connettori) assert.ok(b.leggibilita.some((x) => x.zona.startsWith('connettori') && x.scelta === 'targhetta_oro') || !b.connettori.targhetta);
    assert.equal(b.sfondo, 'scuro');
  }
  // fondo scuro o nessuna misura: tutto bianco come prima, niente barra promossa
  for (const b of colDi({ luceA: () => griglia(() => 40) })) {
    assert.equal(b.chiave.barra, undefined);
    assert.ok(b.leggibilita.length >= 1 && b.leggibilita.every((x) => x.scelta === 'bianco'));
    for (const l of b.supporto?.linee ?? []) assert.equal(l.colore, undefined);
  }
  for (const b of colDi({})) assert.equal(b.leggibilita.length, 0);
  // il riassunto esporta scelta e motivo
  const { blocchi, report } = costruisciTahrima(parole(), base({ durataSec: 24, luceA: () => griglia(() => 210) }));
  const r = riassuntoTahrima(blocchi, report, { stile: 'blackden-tahrima-v1' });
  assert.ok(r.blocchi.some((x) => x.beat === 'collage' && x.leggibilita?.some((y) => y.motivo)));
});
