// Ramo usa e getta (23/12): sceglie un video già fatto, ne ricollega il girato in una cartella nuova di 01 e lancia un montaggio vero.
// Non tocca il video vero né 05 (solo collegamenti nuovi). Repo PUBBLICO: nel log solo numeri.
import { execFile } from 'node:child_process';
const R = 'gdrive', FATTI = '02 · Fatti', EDITARE = '01 · Da editare';
const num = (...a) => console.log('[prova] fatto', ...a);
const rclone = (...a) => new Promise((ok, no) => execFile('rclone', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120_000 }, (e, o) => (e ? no(e) : ok(o))));
const leggi = (p) => rclone('cat', `${R}:${p}`).then(JSON.parse).catch(() => null);
const NOTI = /^(blackden-[a-z0-9-]+|Cinematico|Kal|KalOrizzontale|Kal Orizzontale|Ultra|Ultron|Pulito|Viral|ParametricReel)$/i;
export default async function lancio({ elenco = 0, prove = [], ramo }) {
  const cart = JSON.parse(await rclone('lsjson', '--dirs-only', `${R}:${FATTI}`)).filter((c) => !/Prova motore/.test(c.Name)).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)));
  if (elenco) {
    const righe = await Promise.all(cart.slice(0, elenco).map(async (c, i) => {
      const d = `${FATTI}/${c.Name}`, [p, m, r, f] = await Promise.all([leggi(`${d}/_regista/piano.json`), leggi(`${d}/_regista/materiale.json`), leggi(`${d}/_regista/regia.json`), rclone('lsjson', '--files-only', `${R}:${d}`).then(JSON.parse).catch(() => [])]);
      if (!p || !m) return `${i}: senza piano`;
      const S = m.sorgenti || [], v = S.find((s) => s.principale && s.tipo === 'video'), col = f.filter((x) => String(x.ID).includes('\t')), stile = [p.stileParametrico, r?.stile, p.stile].find((x) => NOTI.test(String(x || ''))) || 'altro';
      const q = (k) => (p[k] || []).length;
      return `${i}: ${String(c.ModTime).slice(0, 10)} ${stile} ${v?.orient || '-'} discorso ${m.modoDiscorso ? 1 : 0}, ${Math.round((p.clips || []).reduce((s, x) => s + x.end - x.start, 0))} s, sorgenti ${S.length}, collegamenti ${col.length}, GB ${(col.reduce((s, x) => s + Math.max(0, x.Size), 0) / 1e9).toFixed(1)}, girato ${Math.round(S.reduce((s, x) => s + (x.durata || 0), 0))} s, moduli ${q('moduli')}, icone ${q('icone')}, documenti ${q('documenti')}, mappe ${q('mappe')}, grafici ${q('grafici')}, stock ${(r?.sequenza || []).filter((x) => x.stock).length}, brief ${String(m.brief || '').length}`;
    }));
    righe.forEach((x) => num(x)); return;
  }
  const { lancia } = await import('./richiesta.mjs'); process.env.GITHUB_REF_NAME = ramo;
  const in01 = JSON.parse(await rclone('lsjson', '--dirs-only', `${R}:${EDITARE}`)).map((x) => x.Name), in02 = JSON.parse(await rclone('lsjson', '--dirs-only', `${R}:${FATTI}`)).map((x) => x.Name);
  for (const { indice, brief, coda = 'Prova motore' } of prove) {
    const c = cart[indice], nome = `${c.Name.trim()} · ${coda}`;
    if ([...in01, ...in02].includes(nome)) { num(`${indice}: la cartella di prova c'è già, non rilancio`); continue; }
    const col = JSON.parse(await rclone('lsjson', '--files-only', `${R}:${FATTI}/${c.Name}`)).filter((x) => String(x.ID).includes('\t'));
    if (!col.length) { num(`${indice}: nessun collegamento, salto`); continue; }
    await rclone('mkdir', `${R}:${EDITARE}/${nome}`);
    for (const f of col) await rclone('backend', 'shortcut', `${R}:`, `${FATTI}/${c.Name}/${f.Name}`, `${EDITARE}/${nome}/${f.Name}`);
    const ci = JSON.parse(await rclone('lsjson', '--files-only', `${R}:${EDITARE}/${nome}`)).length;
    if (ci !== col.length) { num(`${indice}: collegamenti ${ci} su ${col.length}, non lancio`); continue; }
    await lancia({ cartella: nome, brief, origine: '97', azione: 'monta', chi: 'Claude', da_zero: 'false' }, { opaca: true });
    num(`${indice}: ${col.length} collegamenti, montaggio lanciato`);
  }
}
