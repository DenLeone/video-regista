import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dominio, linkDalMessaggio, temaDaLink, titoloPagina } from '../src/editoriale-link';

test('link + nota dal messaggio; Drive, Telegram e social non sono articoli', () => {
  assert.deepEqual(linkDalMessaggio('https://www.ilpost.it/2026/12/01/claude/'), { url: 'https://www.ilpost.it/2026/12/01/claude/', nota: '' });
  assert.deepEqual(linkDalMessaggio('guarda questo (https://x.it/a?b=1). Taglio sui prezzi'), { url: 'https://x.it/a?b=1', nota: 'guarda questo ( Taglio sui prezzi' });
  assert.deepEqual(linkDalMessaggio('https://x.it/a\nparla dei prezzi'), { url: 'https://x.it/a', nota: 'parla dei prezzi' });
  assert.equal(linkDalMessaggio('niente link qui'), null);
  assert.equal(linkDalMessaggio('http://x.it/a'), null, 'solo https');
  assert.equal(linkDalMessaggio('https://drive.google.com/drive/folders/abc'), null);
  assert.equal(linkDalMessaggio('https://www.instagram.com/p/abc'), null);
  assert.equal(linkDalMessaggio('https://localhost/x'), null);
  assert.equal(linkDalMessaggio(`https://x.it/a ${'n'.repeat(900)}`)!.nota.length, 500);
});

test('il tema tiene il link intero e accorcia solo la nota', () => {
  const url = `https://x.it/${'a'.repeat(250)}`;
  assert.equal(temaDaLink({ url, nota: '' }), url);
  assert.equal(temaDaLink({ url, nota: 'b'.repeat(400) }), `${url} ${'b'.repeat(300)}`);
});

test('titolo: og:title, poi <title>, poi il dominio se la pagina non risponde', async () => {
  const pagina = (html: string, status = 200) => (async () => new Response(html, { status })) as typeof fetch;
  assert.equal(await titoloPagina('https://x.it/a', pagina('<meta property="og:title" content="Claude &amp; i prezzi"><title>Altro</title>')), 'Claude & i prezzi');
  assert.equal(await titoloPagina('https://x.it/a', pagina('<title>\n  Il pezzo  </title>')), 'Il pezzo');
  assert.equal(await titoloPagina('https://www.x.it/a', pagina('', 403)), 'x.it');
  assert.equal(await titoloPagina('https://www.x.it/a', (async () => { throw new Error('timeout'); }) as typeof fetch), 'x.it');
  assert.equal(dominio('non un url'), 'non un url');
});
