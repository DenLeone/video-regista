// 🧪 Griglia prima/dopo della QA che corregge (28/12): difetti messi apposta, con materiale finto, resi da ParametricReel com'erano e corretti.
//   node --experimental-strip-types scripts/stili/qa-griglia.mjs --out=/tmp/qa-griglia [--bundle=<pacchetto Remotion>] [--confini=<geojson Natural Earth>]
// Senza --confini li scarica (dominio pubblico, come nel montaggio). Persona, logo, foto e foglio sono disegni: nessun file di Denis.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { geometriaMappa, preparaMappe, S } from '../mappe-verticali.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from './adatta-regia.mjs';
import { correggiProps, controllaFotogrammi, rigaCorrezioni } from './qa-correzioni.mjs';
import { renderStillsInsieme } from './qa-visivo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const out = path.resolve(arg('out') || '/tmp/qa-griglia'), media = path.join(ROOT, 'public', 'media');
const P = `_qa_${process.pid}_`; // file di prova in public/media, tolti alla fine

const svg = (w, h, dentro) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${dentro}</svg>`);
// mezzobusto finto: viso con centro (x, y) e altezza s (frazioni), come lo misura YuNet
const persona = (cy, s, felpa, muro) => {
  const y = cy * 1920, h = s * 1920;
  return svg(1080, 1920, `<rect width="1080" height="1920" fill="${muro}"/><path d="M${540 - h * 1.1} 1920 Q${540 - h} ${y + h * 0.8} 540 ${y + h * 0.7} Q${540 + h} ${y + h * 0.8} ${540 + h * 1.1} 1920Z" fill="${felpa}"/>
    <rect x="${540 - h * 0.14}" y="${y + h * 0.3}" width="${h * 0.28}" height="${h * 0.5}" fill="#b98a6c"/><ellipse cx="540" cy="${y - h * 0.08}" rx="${h * 0.42}" ry="${h * 0.62}" fill="#3b2c25"/>
    <ellipse cx="540" cy="${y}" rx="${h * 0.36}" ry="${h * 0.5}" fill="#c99a7b"/><circle cx="${540 - h * 0.14}" cy="${y - h * 0.08}" r="${h * 0.04}" fill="#222"/><circle cx="${540 + h * 0.14}" cy="${y - h * 0.08}" r="${h * 0.04}" fill="#222"/>
    <path d="M${540 - h * 0.12} ${y + h * 0.24}Q540 ${y + h * 0.31} ${540 + h * 0.12} ${y + h * 0.24}" stroke="#7a4a3a" stroke-width="8" fill="none"/>`);
};
async function clip(nome, disegno) {
  const png = path.join(out, `${nome}.png`);
  await sharp(disegno).png().toFile(png);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-framerate', '30', '-t', '6', '-i', png, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(media, `${P}${nome}.mp4`)]);
}
const luogo = (nome, lat, lon) => ({ nome, lat, lon });

export async function griglia() {
  fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(media, { recursive: true });
  try {
    await Promise.all([clip('normale', persona(0.36, 0.2, '#2d3a4f', '#5b6470')), clip('vicino', persona(0.37, 0.36, '#2d3a4f', '#5b6470')), clip('basso', persona(0.42, 0.16, '#2d3a4f', '#5b6470')), clip('chiaro', persona(0.36, 0.2, '#f2efe8', '#d8d4cb'))]);
    await sharp(svg(512, 512, '<rect x="16" y="16" width="480" height="480" rx="110" fill="#2f6df0"/><path d="M150 370L256 130L362 370M190 290H322" stroke="#fff" stroke-width="44" fill="none"/>')).png().toFile(path.join(media, `${P}logo.png`));
    await sharp(svg(1200, 800, '<rect width="1200" height="800" fill="#ffffff"/>')).jpeg().toFile(path.join(media, `${P}vuota.jpg`));
    await sharp(svg(1500, 1000, '<rect width="1500" height="1000" fill="#7f9f86"/><rect y="640" width="1500" height="360" fill="#8a6b4c"/><rect x="560" y="300" width="380" height="420" rx="40" fill="#1e2530"/><circle cx="750" cy="470" r="110" fill="#c8d6e8"/>')).jpeg().toFile(path.join(media, `${P}foto.jpg`));
    await sharp(svg(800, 1000, `<rect width="800" height="1000" fill="#fbfaf6"/><rect x="80" y="80" width="520" height="56" fill="#22252b"/>${Array.from({ length: 16 }, (_, i) => `<rect x="80" y="${200 + i * 46}" width="${i % 4 === 3 ? 380 : 620}" height="16" fill="#7a7d83"/>`).join('')}`)).jpeg().toFile(path.join(media, `${P}foglio.jpg`));
    await sharp(svg(800, 1000, '<rect width="800" height="1000" fill="#fbfaf6"/>')).jpeg().toFile(path.join(media, `${P}bianco.jpg`));
    const file = arg('confini'), confini = async (dir) => {
      const f = file || path.join(dir, 'confini-50m.geojson');
      if (!fs.existsSync(f)) fs.writeFileSync(f, Buffer.from(await (await fetch('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson')).arrayBuffer()));
      return JSON.parse(fs.readFileSync(f, 'utf8')).features.map((x) => ({ poligoni: x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates }));
    };
    const mondo = await confini(out);
    const mappa = async (luoghi) => { const p = { mappe: [{ at: 4, dur: 3.5, luoghi: luoghi.map((l) => l.nome), rotta: luoghi.length === 2 }] }; await preparaMappe(p, { dir: out, trova: async (n) => luoghi.find((l) => l.nome === n), confini: async () => mondo }); return p.mappe; };
    // com'erano: 6° per ogni luogo e mai oltre 0,6 del mondo
    const mappaPrima = (luoghi) => { const g = geometriaMappa(mondo, luoghi); return [{ at: 4, dur: 3.5, rotta: luoghi.length === 2, ...g, a: { ...g.a, w: Math.min(g.a.w, S * 0.6) } }]; };
    const viso = (y, s) => Array.from({ length: 21 }, (_, i) => [i * 0.5, 0.5, y, s]);
    const base = (nome, piu) => ({ fps: 30, sfx: false, clips: [{ file: `${P}${nome}.mp4`, start: 0, end: 5, orient: 'v', muto: true }, { file: `${P}${nome}.mp4`, start: 0, end: 5, orient: 'v', muto: true }],
      keywords: [], parole: 'questa è una frase di prova che scorre sotto le grafiche finte del video per controllare tutto'.split(' ').map((w, i) => ({ w, at: 0.3 + i * 0.6, dur: 0.5 })), viso: viso(...({ vicino: [0.37, 0.36], basso: [0.42, 0.16] }[nome] || [0.36, 0.2])), ...piu });
    const centro = [luogo('Kansas City', 39.1, -94.58)], largo = [luogo('Tokyo', 35.68, 139.7), luogo('Los Angeles', 34.05, -118.24)], bene = [luogo('Shenzhen', 22.54, 114.06), luogo('Milano', 45.46, 9.19)];
    const casi = [
      { nome: 'Mappa giusta', sec: 6.2, prima: base('normale', { mappe: mappaPrima(bene) }), dopo: { mappe: await mappa(bene) } },
      { nome: 'Mappa vuota', sec: 6.2, prima: base('normale', { mappe: mappaPrima(centro) }), dopo: { mappe: await mappa(centro) } },
      { nome: 'Rotta mondiale', sec: 6.2, prima: base('normale', { mappe: mappaPrima(largo) }), dopo: { mappe: await mappa(largo) } },
      { nome: 'Logo e viso vicino', sec: 5.6, prima: base('vicino', { icone: [{ file: `${P}logo.png`, at: 4.8, dur: 1.8 }] }) },
      { nome: 'Logo e testa che avanza', sec: 6.4, prima: base('basso', { icone: [{ file: `${P}logo.png`, at: 4.8, dur: 1.8 }] }) },
      { nome: 'Documento', sec: 6.2, prima: base('normale', { documenti: [{ at: 4, dur: 3.5, file: `${P}foglio.jpg`, ar: 0.8, evidenzia: [{ testo: 'x', at: 4.6, dur: 1, box: [0.3, 0.1, 0.35, 0.85] }] }] }) },
      { nome: 'Documento rotto', sec: 6.2, prima: base('normale', { documenti: [{ at: 4, dur: 3.5, file: `${P}bianco.jpg`, ar: 0.8, evidenzia: [] }] }) },
      { nome: 'Foto vuota', sec: 6, prima: base('normale', {}), inserto: 'vuota' },
      { nome: 'Foto 960 px', sec: 6, prima: base('normale', {}), inserto: 'foto' },
      { nome: 'Grafico, numeri lunghi', sec: 6.2, prima: base('normale', { grafici: [{ at: 4, dur: 3.5, forma: 'barre', titolo: 'Prezzo per anno di uscita', unita: '€', valori: [['Primavera 2021', 129990], ['Primavera 2022', 139990], ['Primavera 2023', 149990], ['Primavera 2024', 159990], ['Primavera 2025', 169990], ['Primavera 2026', 179990]].map(([etichetta, valore]) => ({ etichetta, valore })) }] }) },
      { nome: 'Felpa chiara', sec: 4, prima: base('chiaro', {}) },
    ];
    const { style } = caricaStileProduzione('blackden-v1');
    const pacchetto = arg('bundle') || (() => { const d = path.join(out, 'pacchetto'); execFileSync('npx', ['--no-install', 'remotion', 'bundle', 'src/stili/index.ts', `--out-dir=${d}`, '--log=error'], { cwd: ROOT }); return d; })();
    // il pacchetto porta con sé la cartella public di quando è nato: i file di prova si copiano lì
    fs.mkdirSync(path.join(pacchetto, 'public', 'media'), { recursive: true });
    for (const f of fs.readdirSync(media).filter((x) => x.startsWith(P))) fs.copyFileSync(path.join(media, f), path.join(pacchetto, 'public', 'media', f));
    const righe = [], t0 = Date.now();
    const uno = async ([n, c]) => {
      if (c.inserto) c.prima.clips[1].inserto = { file: `${P}${c.inserto}.jpg`, tipo: 'immagine', orient: 'h', ar: 1.5 };
      const rendi = async (piano, quale, correggi) => {
        const props = adattaRegiaAParametricReel({ piano: structuredClone(piano), style: structuredClone(style) }).props;
        const corr = correggi ? await correggiProps(props, { media }) : [];
        const propsPath = path.join(out, `${n}-${quale}.json`), outPng = path.join(out, `${n}-${quale}.png`);
        fs.writeFileSync(propsPath, JSON.stringify(props));
        if (correggi) { const r = await controllaFotogrammi(props, { entryPoint: pacchetto, propsPath, dir: path.join(out, `controllo-${n}`) }); corr.push(...r.correzioni); fs.writeFileSync(propsPath, JSON.stringify(props)); }
        await renderStillsInsieme({ entryPoint: pacchetto, composition: 'ParametricReel', propsPath, targets: [{ frame: Math.round(c.sec * 30), outPng }], scala: 0.5 });
        return { png: outPng, corr };
      };
      const a = await rendi(c.prima, 'prima', false), b = await rendi({ ...c.prima, ...c.dopo }, 'dopo', true);
      const esito = c.dopo ? (JSON.stringify(c.dopo.mappe[0].a) === JSON.stringify(c.prima.mappe[0].a) ? 'nessun difetto: uguale' : 'vista allargata') : b.corr.length ? rigaCorrezioni(b.corr) : 'nessun difetto: uguale';
      righe[n] = ({ nome: c.nome, esito, png: [a.png, b.png] });
      console.log(`[griglia] ${c.nome}: ${esito}`);
    };
    const coda = [...casi.entries()];
    await Promise.all([1, 2, 3].map(async () => { for (let x = coda.shift(); x; x = coda.shift()) await uno(x); }));
    const w = 270, h = 480, testo = 54, xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const tessere = [];
    for (const [i, r] of righe.entries()) {
      const x = (i % 3) * (2 * w + 40) + 20, y = Math.floor(i / 3) * (h + testo + 30) + 60;
      tessere.push({ input: svg(2 * w + 10, testo, `<text x="0" y="20" font-family="sans-serif" font-size="19" font-weight="700" fill="#F4F1EA">${xml(r.nome)}</text><text x="0" y="43" font-family="sans-serif" font-size="14" fill="#F5B041">${xml([...new Set(r.esito.replace(/ a [\d.]+ s/g, '').split('; '))].join('; '))}</text>`), left: x, top: y });
      for (const [k, f] of r.png.entries()) tessere.push({ input: await sharp(f).resize(w, h).toBuffer(), left: x + k * (w + 8), top: y + testo });
    }
    const W = 3 * (2 * w + 40), H = Math.ceil(righe.length / 3) * (h + testo + 30) + 70, uscita = path.join(out, 'griglia.jpg');
    await sharp({ create: { width: W, height: H, channels: 3, background: '#141416' } }).composite([{ input: svg(W, 50, '<text x="20" y="36" font-family="sans-serif" font-size="24" font-weight="700" fill="#F4F1EA">QA prima del render: a sinistra prima, a destra dopo (materiale finto)</text>'), left: 0, top: 0 }, ...tessere]).jpeg({ quality: 88 }).toFile(uscita);
    console.log(`[griglia] ${uscita} (${Math.round((Date.now() - t0) / 1000)} s)`);
    return uscita;
  } finally { for (const f of fs.readdirSync(media)) if (f.startsWith(P)) fs.rmSync(path.join(media, f), { force: true }); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await griglia();
