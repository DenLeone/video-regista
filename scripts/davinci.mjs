// Progetto per DaVinci Resolve (FCPXML 1.9) del montaggio appena fatto: le clip ORIGINALI di Denis,
// già tagliate e in ordine sulla timeline, con la voce, i B-roll e gli inserti sopra. Denis lo apre
// in DaVinci (File → Importa → Timeline) e ritocca a mano invece di rilanciare (29/10, dopo il reel
// di Palmier: "fai il progetto per DaVinci"). Si scrive in un attimo: niente render in più.
// Le grafiche (scritte, schede, icone) restano nel video finito, messo in cima come riferimento spento.
// I percorsi puntano a Google Drive sul PC di Denis (DRIVE_LOCALE, di base "G:/Il mio Drive"), al file vero in
// 05 · Archivio o nella libreria (scripts/percorsi-drive.mjs), mai ai collegamenti di 02; se non combaciano, in DaVinci
// basta "Ricollega".
import { postoSuDrive, urlFile } from './percorsi-drive.mjs';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * @param {object} o
 * @param {object} o.piano      piano dopo il taglio (clip con `sorgente`/`daSorgente`, inserti con `sorgente`/`daSorgente`)
 * @param {object[]} o.sorgenti analisi.sorgenti ({ id, originale, driveId, durata, tipo, haAudio, orient, stock, idStock, foto })
 * @param {object[]} o.immagini analisi.immagini ({ id, file, originale? })
 * @param {string} o.nome       nome del video (cartella)
 * @param {string} o.cartella   cartella su Drive del video finito (es. "02 · Fatti/<nome>")
 * @param {string} [o.prodotto] cartella del prodotto in 05 · Archivio
 * @param {object[]} [o.archivio] i suoi file (rclone lsjson -R): il girato vero sta lì
 * @param {{width:number,height:number}} [o.dimensioni] del video finito
 * @param {string} [o.finale]   nome del video finito nella stessa cartella (traccia di riferimento)
 * @param {number} [o.durataFinale]
 * @param {string} [o.base]     Drive sul PC
 */
export function progettoDaVinci({ piano, sorgenti, immagini = [], nome, cartella, prodotto = null, archivio = [], finale, durataFinale, dimensioni = { width: 1080, height: 1920 }, base }) {
  const fps = piano.fps && piano.fps >= 10 && piano.fps <= 60 ? Math.round(piano.fps) : 30;
  const fr = (s) => Math.max(0, Math.round(s * fps));
  const t = (s) => `${fr(s)}/${fps}s`;
  const perId = new Map(sorgenti.map((s) => [s.id, s]));
  const nonTrovati = new Set();
  const posto = (v) => { const p = postoSuDrive(v, { cartella, prodotto, archivio }); if (p && !p.sicuro) nonTrovati.add(p.percorso); return p?.percorso ?? null; };
  const assets = new Map(); // chiave → { id, xml }
  let n = 0;
  const asset = (chiave, percorso, durata, video, audio) => {
    if (!assets.has(chiave)) {
      const id = `a${++n}`;
      assets.set(chiave, { id, xml: `    <asset id="${id}" name="${esc(percorso.split('/').pop())}" start="0s" duration="${durata > 0 ? t(durata) : '0s'}" hasVideo="${video ? 1 : 0}" hasAudio="${audio ? 1 : 0}"${video ? ' format="r1"' : ''}${audio ? ' audioSources="1" audioChannels="2" audioRate="48000"' : ''}>\n      <media-rep kind="original-media" src="${esc(urlFile(percorso, base))}"/>\n    </asset>` });
    }
    return assets.get(chiave).id;
  };
  const avvisi = [];
  const spine = [];
  // i fotogrammi si arrotondano sul totale, non clip per clip: se no dopo 40 tagli la timeline è spostata rispetto al video
  let ora = 0, secondi = 0;
  for (const c of piano.clips) {
    const dur = c.end - c.start;
    secondi += dur;
    const quanti = fr(secondi) - ora, durata = `${quanti}/${fps}s`;
    if (!quanti) continue;
    const s = perId.get(c.sorgente);
    const dove = s && posto(s);
    if (!dove) { avvisi.push(`${s ? 'repertorio' : c.file}: non è tra i tuoi originali, al suo posto uno spazio vuoto`); spine.push(`      <gap offset="${ora}/${fps}s" duration="${durata}" start="0s"/>`); ora += quanti; continue; }
    // foto della libreria: sul runner era diventata un video di 6 s, su Drive è un'immagine ferma
    const foto = Boolean(s.foto);
    if (c.rampa) avvisi.push('una rampa di velocità: c\'è solo nel video finito');
    // rallentatore: i tempi dentro la clip sono quelli già rallentati (sorgente × fattore)
    const lento = !foto && c.rallentata > 1 ? c.rallentata : 1;
    const inizio = foto ? '0s' : t((c.daSorgente ?? 0) * lento);
    const voceSeparata = c.audio && c.audio.file && !c.audio.file.startsWith(`${s.id}.`);
    const conAudio = !c.muto && s.haAudio && !voceSeparata;
    const id = asset(`s:${s.id}`, dove, foto ? 0 : s.durata, true, s.haAudio);
    const figli = [];
    if (lento > 1) figli.push(`        <timeMap><timept time="0s" value="0s" interp="linear"/><timept time="${t(s.durata * lento)}" value="${t(s.durata)}" interp="linear"/></timeMap>`);
    // voce da un'altra sorgente (mic, iPhone): sotto, sulla corsia audio
    if (voceSeparata) {
      const vid = String(c.audio.file).replace(/\.voce\.wav$/i, '');
      const v = perId.get(vid);
      if (v) {
        const aid = asset(`s:${v.id}`, posto(v), v.durata, v.tipo === 'video', true);
        figli.push(`        <asset-clip ref="${aid}" lane="-1" offset="${inizio}" start="${t(c.audio.start)}" duration="${durata}" srcEnable="audio" name="voce ${esc(v.id)}"/>`);
      } else avvisi.push('una voce a parte non trovata');
    }
    // inserto sopra (clip o immagine), sulla corsia 1
    const ins = c.inserto;
    const si = ins?.tipo === 'video' && ins.sorgente ? perId.get(ins.sorgente) : null, doveIns = si && posto(si);
    if (si && !doveIns) avvisi.push('un inserto di repertorio: c\'è solo nel video finito');
    if (doveIns) {
      const iid = asset(`s:${si.id}`, doveIns, si.durata, true, si.haAudio);
      const d = Math.min(dur, (ins.end ?? dur) - (ins.start ?? 0));
      figli.push(`        <asset-clip ref="${iid}" lane="1" offset="${inizio}" start="${t(ins.daSorgente ?? 0)}" duration="${t(d)}" srcEnable="${ins.audio ? 'all' : 'video'}" name="inserto ${esc(si.id)}"/>`);
    } else if (ins?.tipo === 'immagine') {
      const im = immagini.find((x) => x.file === ins.file) || sorgenti.find((x) => x.foto?.file === ins.file);
      if (im?.originale) {
        const iid = asset(`${im.foto ? 's' : 'i'}:${im.id}`, posto(im), 0, true, false);
        figli.push(`        <video ref="${iid}" lane="1" offset="${inizio}" start="0s" duration="${durata}" name="${esc(im.id)}"/>`);
      }
    }
    const tag = foto ? 'video' : 'asset-clip';
    spine.push(`      <${tag} ref="${id}" offset="${ora}/${fps}s" start="${inizio}" duration="${durata}"${foto ? '' : ` srcEnable="${conAudio ? 'all' : 'video'}"`} name="${esc(s.id)}">${figli.length ? `\n${figli.join('\n')}\n      ` : ''}</${tag}>`);
    ora += quanti;
  }
  // il video finito (con le grafiche) in cima, spento: per confrontare e, se serve, accenderlo
  if (finale && spine.length) {
    const fid = asset('finale', `${cartella}/${finale}`, durataFinale || ora / fps, true, true);
    const tag = spine[0].match(/^\s*<([\w-]+)/)[1];
    const rif = `\n        <asset-clip ref="${fid}" lane="2" offset="${spine[0].match(/ start="([^"]+)"/)[1]}" start="0s" duration="${ora}/${fps}s" srcEnable="video" enabled="0" name="video finito (riferimento)"/>\n      `;
    spine[0] = spine[0].endsWith('/>') ? `${spine[0].slice(0, -2)}>${rif}</${tag}>` : spine[0].replace(new RegExp(`</${tag}>$`), `${rif}</${tag}>`);
  }
  if (nonTrovati.size) avvisi.push(`${nonTrovati.size} file non ritrovati in 05 · Archivio: in DaVinci può servire «Ricollega»`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat${dimensioni.width}x${dimensioni.height}p${fps}" frameDuration="1/${fps}s" width="${dimensioni.width}" height="${dimensioni.height}"/>
${[...assets.values()].map((a) => a.xml).join('\n')}
  </resources>
  <library>
    <event name="${esc(nome)}">
      <project name="${esc(nome)}">
        <sequence format="r1" duration="${ora}/${fps}s" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${spine.map((x) => `    ${x}`).join('\n')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
  return { xml, avvisi };
}
