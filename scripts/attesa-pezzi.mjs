// «unisci» in anticipo (16/12, tempi veri di regista.yml): prima partiva solo a pezzi finiti e rifaceva da capo
// installazione (~30 s), scarico del girato, analisi dalla cache e regia (in tutto 1:20–2:40 a giro, sul percorso
// critico). Ora parte appena «monta» ha dato il via, fa tutto questo mentre i pezzi renderizzano e, prima di
// riunire, aspetta qui che ogni job «pezzo» del giro sia finito (anche fallito: se un pezzo manca, leggiPezzi lo
// vede e «unisci» fa il giro normale, come prima). Niente rete qui dentro: `elenca` e `dormi` arrivano da fuori.

// stato dei job «pezzo (i)» di questo tentativo del giro
export function pezziFiniti(jobs) {
  const pezzi = (jobs || []).filter((j) => /^pezzo\b/.test(String(j?.name || '')));
  return { quanti: pezzi.length, finiti: pezzi.filter((j) => j.status === 'completed').length };
}

// API di GitHub: i job di questo tentativo del giro (stessa domanda che fanno i pezzi per sapere se «monta» è finito)
export async function elencaJobsGiro(env, fetchFn = fetch) {
  const api = env.GITHUB_API_URL || 'https://api.github.com';
  const url = `${api}/repos/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}/attempts/${env.GITHUB_RUN_ATTEMPT || 1}/jobs?per_page=100`;
  const r = await fetchFn(url, { headers: { authorization: `Bearer ${env.PEZZI_TOKEN}`, accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()).jobs || [];
}

// Aspetta finché tutti i pezzi sono finiti. Un errore dell'API non fa partire prima (riunire a pezzi non finiti
// vorrebbe dire rifare tutto il render su una macchina): si riprova fino al limite. Esiti: finiti, nessun pezzo, tempo.
export async function aspettaPezzi({ elenca, dormi, ora = Date.now, limiteMs, passoMs = 10000 }) {
  const t0 = ora();
  let vuoti = 0, errori = 0, ultimo = { quanti: 0, finiti: 0 };
  for (;;) {
    try {
      ultimo = pezziFiniti(await elenca());
      if (ultimo.quanti && ultimo.finiti === ultimo.quanti) return { esito: 'finiti', ...ultimo, errori, ms: ora() - t0 };
      // nessun job «pezzo» (non dovrebbe succedere: «unisci» parte solo se ci sono): non si aspetta per niente
      if (!ultimo.quanti && ++vuoti >= 3) return { esito: 'nessun pezzo', ...ultimo, errori, ms: ora() - t0 };
    } catch { errori++; }
    if (ora() - t0 >= limiteMs) return { esito: 'tempo', ...ultimo, errori, ms: ora() - t0 };
    await dormi(passoMs);
  }
}
