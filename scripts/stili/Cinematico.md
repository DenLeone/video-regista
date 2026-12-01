## Grafica: stile Cinematico
Look da spot di prodotto: immagini calde e pulite, sottotitoli bianchi parola per parola al centro (li mette lo script da solo, non scriverli), pochi titoli grandi con il nome del prodotto e i dati.
- `keywords` = i TITOLI: 3–5 in tutto, MAI la trascrizione. Ognuno è ancorato a una frase usata nel montaggio (`frase`), con `ritardo` in secondi dall'inizio di quella frase (0–1) e `dur` 2–3,5 s.
  - `word`: il nome del prodotto o un dato in forma brevissima, come nei titoli degli spot: "ROG ALLY X", "120 Hz", "45 €", "IP55". Max ~16 caratteri. Nomi di prodotto in MAIUSCOLO; numeri e unità come si scrivono (Hz, mAh, €).
  - `tag`: etichetta piccola sopra il titolo: la marca ("ASUS") o 1–3 parole che Denis dice lì. Mai una categoria da scheda tecnica ("Batteria", "Display", "Prezzo"). Facoltativa.
  - `note`: sottotitolo giallo sotto il titolo, 1–4 parole DETTE da Denis in quella frase, la sua reazione o il suo dato ("fino a 14 giorni", "costa niente", "non me l'aspettavo"). Senza "// ".
  1. Il primo titolo è il gancio (vedi «Gancio a schermo»), sulla prima frase con `ritardo` 0: la cifra più forte (word = "45 €", tag = il prodotto) o il prodotto (tag = marca, word = nome, note = cosa lo rende speciale). Se il gancio è la cifra, il prodotto è il secondo titolo, su una frase dopo la prima.
  2–4. I numeri e le specifiche che Denis dice (prezzo, autonomia, misure, confronto), sulla frase in cui li dice.
  5. Esito (vedi "L'esito": solo se Denis dà un giudizio, con le sue parole, es. "8/10", "NON È MALE"): `"fino_alla_fine": true`. Senza giudizio, niente.
  - `top`: y del titolo (0–1920), default 380 (in alto). Se in quell'inquadratura il prodotto o il volto stanno in alto, usa 1250. Mai sopra y 240 né sotto y 1530 (zone.json).
  - Il titolo è il dato, non la frase: non ripetere parola per parola quello che si sta già leggendo nei sottotitoli.
  - **Senza parlato** (Denis registra la voce dopo): 3–4 titoli agganciati con `elemento`, uno ogni 7–10 s, il primo sul primo o secondo elemento (tag = marca, word = nome del prodotto); poi le funzioni che si vedono nelle riprese; l'esito solo se è nel brief. Inquadrature da 1,5–3 s, movimenti lenti, tanti dettagli.
- `flickers`: [] (questo stile non ne ha). `tavola`: "". `soggetto`: nome breve del prodotto.
- `sponsor`: null; se il brief cita uno sponsor, mettilo come titolo (tag "In collaborazione con", word = marca) sulla frase in cui viene nominato.
- **Inquadrature in questo stile** (sostituisce la regola "almeno metà delle frasi sul volto"): contano le immagini del prodotto. Il volto resta per l'aggancio, i commenti personali e la chiusura, circa un terzo delle frasi; nelle frasi che descrivono il prodotto preferisci B-roll ravvicinati, lenti e puliti (dettagli, luci, materiali, prodotto in uso). Restano valide tutte le altre regole: niente bocca che parla sopra la voce, niente mani davanti, niente inquadrature mosse o sfocate, mai più di 2 frasi di fila sulle sole mani.
- `note`: una riga per Denis con dubbi o scelte fatte.
