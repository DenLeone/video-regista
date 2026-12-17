// Parametri numerici del taglio (15/12, dopo i 6 montaggi con pause di pensiero e ripetizioni rimaste) e salvaguardia
// «niente timeline di solo B-roll». Tutto puro: lo usano regista.mjs (analisi e controlli), audio.mjs (frasi) e regia.mjs.
//
// Un solo «respiro» per lato (margine dal bordo della parola al taglio), NON la pausa totale tra due pezzi: tra due
// frasi restano coda + attacco (serrato 0,15 s, normale 0,19 s). STYLE-GUIDE.md 3.x chiede anche meno (120–150 ms); il
// vecchio 0,12/0,18 s (11/12, «niente tagli mozzati senza fiato») restava il tetto sotto cui non si scendeva.

export const PROFILI = {
  // pausaMax: oltre questa pausa tra due parole il pezzo si spezza e la pausa esce dal video
  // attacco/coda: respiro tenuto prima della prima parola e dopo l'ultima (audio.mjs frasi, parole non allineate: + un po')
  // testa/codaParola: i margini minimi di controlli-video.mjs (margini()) che regia.mjs allarga intorno alle parole vere
  normale: { id: 'normale', pausaMax: 0.38, attacco: 0.08, coda: 0.11, testa: 0.08, codaParola: 0.11 },
  serrato: { id: 'serrato', pausaMax: 0.28, attacco: 0.06, coda: 0.09, testa: 0.06, codaParola: 0.09 },
};

// «note_regia» arriva al Regista come brief (input `brief` del workflow, BRIEF_EXTRA): qui si cerca la richiesta di tagli stretti
const SERRATO_NEL_TESTO = new RegExp([
  String.raw`\b(?:tagli?|taglio|montaggio|ritmo)\s+(?:molto\s+|più\s+|piu\s+)?(?:serrat\w+|strett\w+|aggressiv\w+|veloc\w+|rapid\w+|incalzant\w+)`,
  String.raw`\b(?:serrat[oaie]|aggressiv[oaie]|incalzant\w+)\b`,
  String.raw`\bzero\s+(?:tempi\s+mort\w+|pause|pausa|silenzi|respiri)\b`,
  String.raw`\b(?:niente|nessun[ao]?|senza)\s+(?:tempi\s+mort\w+|pause|pausa|silenzi|respiri|esitazion\w+)\b`,
  String.raw`\btempi\s+mort\w+`,
  String.raw`\b(?:taglia|togli|elimina|via)\s+(?:tutt[ei]\s+)?(?:le\s+)?(?:pause|pausa|silenzi|esitazion\w+)\b`,
  String.raw`\bpause\s+(?:di\s+)?(?:pensiero|riflessione)\b`,
].join('|'), 'i');
export const chiedeTaglioSerrato = (testo = '') => SERRATO_NEL_TESTO.test(String(testo));

// ritmo = input del workflow ('serrato' | 'normale', vuoto = serrato). «normale» vale a meno che il brief chieda tagli stretti
export function profiloTaglio({ ritmo = '', brief = '' } = {}) {
  const r = String(ritmo || '').trim().toLowerCase();
  const dalBrief = chiedeTaglioSerrato(brief);
  const serrato = r !== 'normale' || dalBrief;
  const da = dalBrief ? 'note_regia chiede tagli stretti' : r === 'normale' ? 'ritmo normale' : r === 'serrato' ? 'ritmo serrato' : 'ritmo di base (serrato)';
  return { ...PROFILI[serrato ? 'serrato' : 'normale'], da };
}
// l'analisi in cache vale solo con gli stessi parametri (le frasi sono già tagliate con quelli)
// v2 (15/12): frasi con pause dentro la frase, parole al suono e silenzi della sorgente; una cache di prima si ritaglia
export const chiaveProfilo = (p) => (p ? `v2:${p.id}:${p.pausaMax}:${p.attacco}:${p.coda}` : '');

// ---------- salvaguardia: mai un montaggio fatto di soli B-roll ----------
// B-roll: nome da B-roll (BR_…, «broll»), o file dentro «B-roll/» (05 · Archivio/<prodotto>/B-roll)
const NOME_BROLL = /^BR_|(^|[^a-z])b[\s_-]?roll([^a-z]|$)/i;
export const eBroll = (s) => [s?.id, s?.file, s?.originale, s?.drive, s?.percorso].filter(Boolean).some((p) => {
  const t = String(p);
  return /(^|[\\/])b-?roll[\\/]/i.test(t) || NOME_BROLL.test(t.split(/[\\/]/).pop());
});
// montaggi che non hanno la voce apposta (voce registrata dopo, a tempo di musica, copia inquadratura per inquadratura)
const SENZA_VOCE_NEL_BRIEF = /\b(senza\s+voce|solo\s+(?:b-?roll|riprese|video)|voce\s+(?:dopo|aggiunta|registrata\s+dopo)|video\s+muto)\b/i;

// Restituisce null se tutto ok, altrimenti il messaggio dell'errore (il giro va fermato prima del render).
// Il caso: il parlato manca (cartella vuota, voce non trovata, 0 parole) ma in B-roll/ ci sono file: il Regista li
// montava come video principale (Anker, 15/12).
export function parlatoMancante(analisi, { brief = '', senzaVoceVoluto = false } = {}) {
  const sorgenti = analisi?.sorgenti || [];
  const broll = sorgenti.filter((s) => s.tipo === 'video' && eBroll(s));
  if (!broll.length || senzaVoceVoluto || SENZA_VOCE_NEL_BRIEF.test(brief)) return null;
  const parole = (s) => (s.parole || []).length;
  const voci = sorgenti.filter((s) => s.principale && s.tipo === 'video' && !eBroll(s));
  const paroleVoci = voci.reduce((t, s) => t + parole(s), 0);
  const frasiVoce = (analisi?.frasi || []).filter((f) => voci.some((s) => s.id === f.principale)).length;
  if (voci.length && paroleVoci > 0 && frasiVoce > 0) return null;
  return `🛑 Montaggio fermato: nel parlato non c'è nessuna parola trascritta (${voci.length ? `${voci.length} clip di voce, ${paroleVoci} parole` : 'nessuna clip di voce'}) ma in B-roll/ ci sono ${broll.length} file (${broll.slice(0, 3).map((s) => s.id).join(', ')}${broll.length > 3 ? '…' : ''}). Non li monto come video principale: controlla che il parlato sia nella cartella (05 · Archivio/<prodotto>, primo livello) o lancia «solo B-roll» / «senza voce» nel brief se è voluto.`;
}
// la timeline pronta ha almeno un pezzo con la voce e delle parole? Ultimo controllo prima del render (piano.clips[].audio
// è la voce; i pezzi di solo B-roll senza frase non ce l'hanno). Scatta solo se tra le sorgenti c'erano file da B-roll
// (BR_… o B-roll/): i montaggi senza voce voluti (voce registrata dopo, beat, copia inquadrature) non hanno B-roll da archivio
export function timelineSenzaParlato(piano, analisi, { brief = '', senzaVoceVoluto = false } = {}) {
  if (senzaVoceVoluto || SENZA_VOCE_NEL_BRIEF.test(brief)) return null;
  if (!(analisi?.sorgenti || []).some((s) => s.tipo === 'video' && eBroll(s))) return null;
  const clips = piano?.clips || [];
  if (!clips.length || piano.beat) return null;
  const conVoce = clips.some((c) => c.audio?.file);
  const senzaParole = Array.isArray(piano.parole) && piano.parole.length === 0;
  return conVoce && !senzaParole ? null : '🛑 Render fermato: la timeline non contiene parlato con parole trascritte (solo B-roll). Non lo monto come video principale.';
}
