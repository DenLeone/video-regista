// 🎣 Hook Matrix (3/12, «3 ganci» nel brief o «Ganci: 3» nello stile): stesso video, tre aperture visive diverse nei primi 3 s.
// Il corpo (da 3,0 s alla fine) si fa una volta sola: è il video principale. Si rendono solo i primi 3 s di altre due aperture
// e si attaccano al corpo con ffmpeg (stesso girato e stessa voce: l'audio resta quello del principale, nessuna giunta da sentire).
//   1 = cifra shock (il video principale: il gancio della regia è la cifra più forte, prompt-regista.md)
//   2 = prova/documento: la prima prova visiva del video (documento, grafico o mappa) subito a 0 s
//   3 = domanda/contrasto: `gancio_domanda` della regia (o il titolo della copertina) come scritta grande a 0 s
// Le versioni con il gancio DETTO diverso (ganci_alternativi, un montaggio intero per variante) restano con «3 ganci parlati».
export const FINE_APERTURA = 3.0;
const q = (x) => +Number(x).toFixed(3);

export const vuoleMatrice = (brief = '', grafica = null) => (/\b(3|tre)\s+ganci\b/i.test(brief) && !/\bganci\s+parlat/i.test(brief)) || Number(grafica?.ganci) === 3;

// il piano dell'apertura senza le grafiche dei primi 3 s del principale (quelle che cominciano prima della fine apertura)
function pulito(piano) {
  const p = structuredClone(piano);
  const prima = (x) => x.at < FINE_APERTURA;
  p.keywords = (p.keywords || []).filter((k) => !k.gancio && !prima(k));
  for (const campo of ['schermate', 'schede', 'icone', 'iconeConcetto', 'etichette', 'documenti', 'mappe', 'grafici', 'moduli']) if (p[campo]) p[campo] = p[campo].filter((x) => !prima(x));
  if (p.titoloProdotto && prima(p.titoloProdotto)) delete p.titoloProdotto;
  p.enfasi = []; // niente apertura a lettere enormi: l'apertura è la scritta della variante
  let t = 0;
  for (const c of p.clips) { if (t < FINE_APERTURA && c.inserto) delete c.inserto; t += c.end - c.start; }
  return p;
}

const testoDomanda = (regia) => {
  const t = String(regia?.gancio_domanda || regia?.copertina?.testo || '').trim();
  return t ? t.split(/\s+/).slice(0, 7).join(' ').slice(0, 34) : '';
};

/** Le aperture 2 e 3 da rendere: [{ n, tipo, piano }] (una manca se non c'è niente da mostrare) e gli avvisi (solo numeri) */
export function pianiAperture(piano, regia) {
  const aperture = [], avvisi = [];
  const prova = [...(piano.documenti || []).map((x) => ['documenti', x]), ...(piano.grafici || []).map((x) => ['grafici', x]), ...(piano.mappe || []).map((x) => ['mappe', x])]
    .sort((a, b) => a[1].at - b[1].at)[0];
  if (prova) {
    const p = pulito(piano);
    const [campo, x] = prova;
    const dur = q(FINE_APERTURA - 0.1);
    const copia = { ...structuredClone(x), at: 0, dur };
    if (campo === 'documenti') copia.evidenzia = x.evidenzia.map((e, i) => ({ ...e, at: q(0.4 + i * 0.7), dur: 0.8 }));
    p[campo] = [copia, ...(p[campo] || [])];
    aperture.push({ n: 2, tipo: 'prova', piano: p });
  } else avvisi.push('apertura 2 (prova): nessuna prova visiva nel video');
  const domanda = testoDomanda(regia);
  if (domanda) {
    const p = pulito(piano);
    p.keywords = [{ at: 0, dur: q(FINE_APERTURA - 0.3), word: domanda.toUpperCase(), gancio: true }, ...p.keywords];
    aperture.push({ n: 3, tipo: 'domanda', piano: p });
  } else avvisi.push('apertura 3 (domanda): nessuna domanda nella regia');
  return { aperture, avvisi };
}

/** ffmpeg: i primi `fine` s del video dell'apertura + il resto del principale; l'audio tutto dal principale */
export function argomentiUnione(apertura, principale, out, { fine = FINE_APERTURA, bitrate = '40M' } = {}) {
  return ['-y', '-v', 'error', '-i', apertura, '-i', principale,
    '-filter_complex', `[0:v]trim=end=${fine},setpts=PTS-STARTPTS[a];[1:v]trim=start=${fine},setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0,format=yuv420p[v]`,
    '-map', '[v]', '-map', '1:a?', '-c:v', 'libx264', '-preset', 'medium', '-b:v', bitrate, '-maxrate', bitrate, '-bufsize', bitrate,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'copy', '-movflags', '+faststart', out];
}
