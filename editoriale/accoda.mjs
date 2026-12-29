// 📰 Editoriale: la coda dei link non c'è più (Denis 29/12: «togliamo la cosa del link»). Il bot Squadra può ancora avviare questo giro quando riceve
// un link: risponde soltanto che serve il testo, senza aprire niente e senza toccare Drive. Il piano su Drive resta com'era.
// Repo pubblico: nel log mai il link.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { avvisa } from './squadra.mjs';

// gli input del workflow dal file dell'evento: dall'env finirebbero nell'intestazione del passo, nel log pubblico
export function inputEvento(nome, env = process.env) {
  try { return String(JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).inputs?.[nome] ?? ''); } catch { return ''; }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  console.log('[editoriale-accoda] i link non si usano più: avviso inviato');
  await avvisa('📰 I link non si usano più per i caroselli. Premi <b>📰 Editoriale</b> e mandami il testo dell\'articolo o i tuoi appunti, almeno 600 caratteri.', { extra: { url: inputEvento('url') } });
}
