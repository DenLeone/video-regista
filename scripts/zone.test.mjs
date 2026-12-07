import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { ZONA, dentroZona, topInZona, REGOLA_ZONE } from './zone.mjs';
import { postoFascia, visoNelTempo } from './viso-zone.mjs';
import { FASCIA } from './bdm.mjs';

test('zone: dentro/fuori, tasti di Instagram, cimitero', () => {
  assert.equal(dentroZona(160, 1200, 760, 120), true); // sottotitoli
  assert.equal(dentroZona(160, 1200, 800, 120), false); // finisce a 960, sotto y 970: tasti
  assert.equal(dentroZona(60, 300, 960, 200), true); // in alto si arriva a 1020
  assert.equal(dentroZona(100, 1500, 300, 60), false); // cimitero
  assert.equal(dentroZona(100, 120, 300, 60), false); // sopra la zona
  assert.equal(topInZona(100), 240);
  assert.equal(topInZona(1500, 200), 1330);
  assert.match(REGOLA_ZONE, /y 240–1530/);
});

test('zone: le posizioni fisse cambiate stanno dentro', () => {
  const testo = fs.readFileSync(new URL('../src/testo.ts', import.meta.url), 'utf8');
  const lato = +/SICURA = \{ lato: (\d+)/.exec(testo)[1];
  assert.equal(dentroZona(lato, 1240, 1080 - 2 * lato, 120), true, 'sottotitoli larghi quanto SICURA');
  const sopra = fs.readFileSync(new URL('../src/SchermateSopra.tsx', import.meta.url), 'utf8');
  const a = /const AREA = \{ top: (\d+), bottom: (\d+), left: (\d+), larghezza: (\d+)/.exec(sopra).slice(1).map(Number);
  assert.equal(dentroZona(a[2], a[0], a[3], a[1] - a[0]), true, 'schermate sopra la testa');
  assert.ok(FASCIA.verticale.y >= ZONA.sicura.y0, 'fascia di Ultron');
  assert.equal(dentroZona(64, 1452, 300, 40), true, 'firma');
  assert.equal(dentroZona(60, 360, 360, 480) && dentroZona(1080 - 60 - 360, 360, 360, 480), true, 'inserti laterali');
});

test('Ultron: solo sopra la testa (Style Guide 4.3), in zona e mai sulla faccia; se non ci sta si scarta', () => {
  const f = FASCIA.verticale;
  const sulViso = (p, v) => !(p.y + p.sh <= v.alto || p.y >= v.basso || p.x + p.sw <= v.sx || p.x >= v.dx);
  const inZona = (p) => dentroZona(p.x, p.y, p.sw, p.sh);
  // testa bassa: sopra la testa, grande
  const basso = { alto: 1100, basso: 1500, sx: 380, dx: 700 };
  const a = postoFascia({ viso: basso, w: 1080, h: 1920, f });
  assert.equal(a.posto, 'sopra'); assert.equal(a.y, 240); assert.ok(a.scala >= 0.85 && inZona(a) && !sulViso(a, basso));
  // testa a metà (come Skill): sopra, rimpicciolita ma ≥ 60%
  const meta = { alto: 750, basso: 1150, sx: 380, dx: 700 };
  const b = postoFascia({ viso: meta, w: 1080, h: 1920, f });
  assert.equal(b.posto, 'sopra'); assert.ok(b.scala >= 0.6 && b.y + b.sh <= 720 && inZona(b));
  assert.ok(b.y + b.sh <= meta.alto - 60, 'almeno 60 px d\'aria sopra la testa (Style Guide 4.3)');
  // testa in alto: sopra non c'è spazio → scartata, mai sul petto (Denis 4/12)
  assert.equal(postoFascia({ viso: { alto: 300, basso: 640, sx: 380, dx: 700 }, w: 1080, h: 1920, f }), null);
  // testa in alto e spostata a sinistra: scartata, mai accanto alla testa
  assert.equal(postoFascia({ viso: { alto: 260, basso: 1180, sx: 60, dx: 380 }, w: 1080, h: 1920, f }), null);
  // faccia enorme al centro: nessun posto
  assert.equal(postoFascia({ viso: { alto: 250, basso: 1500, sx: 100, dx: 980 }, w: 1080, h: 1920, f }), null);
  // 4K: stesse proporzioni
  assert.equal(postoFascia({ viso: { alto: 2200, basso: 3000, sx: 760, dx: 1400 }, w: 2160, h: 3840, f }).y, 480);
  // ingombro del viso nel tempo dell'animazione
  const v = visoNelTempo([{ t: 0, x: 0.5, y: 0.5, s: 0.1 }, { t: 1, x: 0.4, y: 0.4, s: 0.1 }, { t: 5, x: 0.5, y: 0.2, s: 0.1 }], 0, 1.5, 1080, 1920);
  assert.equal(Math.round(v.alto), Math.round((0.4 - 0.075) * 1920));
  assert.equal(Math.round(v.basso), Math.round((0.5 + 0.06) * 1920));
  assert.equal(visoNelTempo([{ t: 0, y: null }], 0, 2, 1080, 1920), null);
});

// 🙂 Denis 4/12 (render vero di Viral, «seduto nel baule»): card, schermate e scritte finite sopra la persona
test('card sul parlato: solo nella fascia alta sopra la testa, altrimenti tutto schermo; mai sul viso', async () => {
  const { postoFasciaAlta, postoSchermata, topLontanoDalViso, visoTra, SCALA_MIN_SCHERMATE } = await import('../src/viso.ts');
  const Y1 = ZONA.fasciaAlta.y1;
  assert.equal(Y1, 520);
  assert.match(REGOLA_ZONE, /fascia alta y 240–520/);
  const dentroFascia = (p) => p.top >= ZONA.sicura.y0 && p.top + p.h <= Y1 && p.left >= ZONA.sicura.x0 && p.left + p.w <= ZONA.sicura.x1;
  // senza viso misurato: dentro 240–520, mai al centro sopra il busto
  const libera = postoFasciaAlta(null, 16 / 9, ZONA);
  assert.ok(libera && dentroFascia(libera), JSON.stringify(libera));
  // persona in figura intera (seduta nel baule): testa piccola e bassa → la card sta sopra, senza toccarla
  const intera = visoTra([[1, 0.5, 0.45, 0.07]], 0.5, 2);
  const p = postoFasciaAlta(intera, 16 / 9, ZONA);
  assert.ok(p && dentroFascia(p) && p.top + p.h <= intera.alto, JSON.stringify({ p, intera }));
  // mezzobusto con la testa alta (capelli a ~300): sopra non c'è posto → null = tutto schermo
  const alta = visoTra([[1, 0.5, 0.25, 0.14]], 0.5, 2);
  assert.ok(alta.alto < 400);
  assert.equal(postoFasciaAlta(alta, 16 / 9, ZONA), null);
  // un'immagine verticale non ci sta larga almeno 200 px in 280 px di altezza: tutto schermo
  assert.equal(postoFasciaAlta(null, 9 / 16, ZONA), null);

  // schermate (disegnate per 240–640): senza viso ×0,7 dentro la fascia; testa alta → tutto schermo; mai oltre `massima`
  const AREA = { top: 240, bottom: 640 };
  const s0 = postoSchermata(null, ZONA, AREA);
  assert.deepEqual(s0, { scala: 0.7, dy: 0, pieno: false });
  assert.ok(AREA.top + (AREA.bottom - AREA.top) * s0.scala <= Y1);
  const sa = postoSchermata(alta, ZONA, AREA);
  assert.equal(sa.pieno, true);
  assert.ok(sa.scala === 1 && sa.dy > 0);
  const si = postoSchermata(intera, ZONA, AREA, 0.55);
  assert.ok(si.scala <= 0.55 || si.pieno, 'la scala massima dello stile resta');
  assert.ok(SCALA_MIN_SCHERMATE === 0.7);

  // Gita (4/12): l'Ultima Cena (1,84:1) sopra una testa da 504 px veniva larga 375 px, illeggibile → tutto schermo
  const gita = visoTra([[1, 0.5, 0.33, 0.09]], 0.5, 2);
  assert.equal(postoFasciaAlta(gita, 1.839, ZONA), null);
  assert.ok(postoFasciaAlta(null, 16 / 9, ZONA).w >= 480, 'una 16:9 senza viso resta sopra, larga almeno 480');
  // il velo a tutto schermo entra ed esce con la schermata: niente fotogramma nero prima che entrino le strisce
  const { veloPieno } = await import('../src/viso.ts');
  assert.equal(veloPieno(0, 84), 0);
  assert.ok(veloPieno(2, 84) < 1 && veloPieno(4, 84) === 1 && veloPieno(84, 84) === 0 && veloPieno(80, 84) < 1);

  // keyword grandi («DENARI»): mai sopra la faccia; se non c'è posto né sopra né sotto, nessuna scritta (null)
  const viso = visoTra([[1, 0.5, 0.5, 0.2]], 0.5, 2); // faccia grande in mezzo: da ~672 a ~1190
  const k = topLontanoDalViso(viso, 820, 200, ZONA);
  assert.ok(k + 200 <= viso.alto || k >= viso.basso, `keyword a ${k}`);
  const enorme = visoTra([[1, 0.5, 0.42, 0.45]], 0.5, 2); // faccia enorme: niente posto per 300 px
  assert.equal(topLontanoDalViso(enorme, 820, 300, ZONA), null);
});

// Gita (4/12): sulla lista a tutto schermo il velo scuro copriva i sottotitoli («Completamente», «Vitto alloggio»)
test('a tutto schermo: il velo sta sotto i sottotitoli, la schermata sopra', () => {
  const su = fs.readFileSync(new URL('../src/SuMisura.tsx', import.meta.url), 'utf8');
  const velo = su.indexOf('<VeliSchermate'), strati = su.indexOf('<BlocchiUltra blocchi={blocchi} g={g} mento={piano.mento} medie='),
    schermate = su.indexOf('<SchermateSopra'), pezzi = su.indexOf('<Sottotitolo testo=');
  assert.ok(velo > 0 && velo < strati && strati < schermate && schermate < pezzi, JSON.stringify({ velo, strati, schermate, pezzi }));
  const sopra = fs.readFileSync(new URL('../src/SchermateSopra.tsx', import.meta.url), 'utf8');
  const alPosto = sopra.slice(sopra.indexOf('const SchermataAlPosto'), sopra.indexOf('type Compatta'));
  assert.doesNotMatch(alPosto, /backgroundColor/, 'la schermata non porta più il suo velo');
  assert.match(sopra, /export const VeliSchermate/);
});

test('zone orizzontale (6/12): la scena 3D sta accanto alla testa, tra la parola grande e i sottotitoli, mai sulla faccia', async () => {
  const { postoOrizzontale } = await import('./viso-zone.mjs');
  const { FASCIA } = await import('./bdm.mjs');
  const f = FASCIA.orizzontale;
  const fuoriDaFaccia = (p, v) => p.x + p.sw <= v.sx || p.x >= v.dx;
  // testa a sinistra: la scena va a destra, intera dentro margini, sopra i sottotitoli
  const sx = { alto: 150, basso: 800, sx: 350, dx: 800 };
  const a = postoOrizzontale({ viso: sx, w: 1920, h: 1080, f });
  assert.ok(a && a.x > 800 && fuoriDaFaccia(a, sx));
  assert.ok(a.x + a.sw <= 1920 - 96 && a.y >= 215 && a.y + a.sh <= 900);
  // testa a destra: va a sinistra
  const dx = { alto: 150, basso: 800, sx: 1100, dx: 1550 };
  const b = postoOrizzontale({ viso: dx, w: 1920, h: 1080, f });
  assert.ok(b && b.x + b.sw <= 1100 && b.x >= 96);
  // senza viso: testa supposta al centro, la scena su un lato
  const c = postoOrizzontale({ viso: null, w: 1920, h: 1080, f });
  assert.ok(c && (c.x + c.sw <= 0.38 * 1920 || c.x >= 0.62 * 1920));
  // video 4K: stesse proporzioni
  const d = postoOrizzontale({ viso: null, w: 3840, h: 2160, f });
  assert.ok(Math.abs(d.sw - c.sw * 2) <= 4);
  // faccia enorme al centro: nessun lato abbastanza grande → niente animazione
  assert.equal(postoOrizzontale({ viso: { alto: 0, basso: 1080, sx: 300, dx: 1620 }, w: 1920, h: 1080, f }), null);
});

test('sottotitoli (Denis 7/12): fascia bassa 73–78% Y, sotto il mento e le card, anche nello split-screen, mai oltre y 1530', async () => {
  const { fondoSottotitoli, SOTTOTITOLI } = await import('../src/viso.ts');
  const Z = JSON.parse(fs.readFileSync(new URL('../zone.json', import.meta.url), 'utf8'));
  const centro = (alto, mento) => fondoSottotitoli(alto, mento, Z) - alto / 2;
  // una riga (56–60 px × 1,2) e due righe: il centro tra il 73 e il 78% dell'altezza
  for (const alto of [68, 72, 140]) {
    const c = centro(alto, null) / 1920;
    assert.ok(c >= 0.73 && c <= 0.78, `alto ${alto}: centro al ${(c * 100).toFixed(1)}%`);
  }
  // mezzobusto (mento a 718) e card a tutto schermo (fino a y 1240): restano sotto, senza toccare il bordo
  assert.ok(fondoSottotitoli(68, 718, Z) - 68 > 1240 + 60, 'sotto la card con aria');
  // Gita, split-screen: il volto scende di 480 px (mento 718 → 1198), il blocco parte sotto il mento
  const f1 = fondoSottotitoli(68, 1198, Z);
  assert.ok(f1 - 68 >= 1198 + SOTTOTITOLI.aria);
  // mento troppo in basso: in fondo alla zona, mai nel cimitero (y > 1530); x 160–920: fuori dai tasti (sotto y 970)
  for (const m of [1400, 1500, 1900]) assert.ok(fondoSottotitoli(120, m, Z) <= Z.sicura.y1);
  // SICURA.lato di src/testo.ts (160): x 160–920, fuori dai tasti
  const lato = Number(/lato:\s*(\d+)/.exec(fs.readFileSync(new URL('../src/testo.ts', import.meta.url), 'utf8'))[1]);
  assert.ok(1080 - lato <= Z.tasti.x0 && lato >= Z.sicura.x0);
});
