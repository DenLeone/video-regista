## Grafica: stile Kal Orizzontale (16:9, TikTok e YouTube orizzontale)
Persona seduta o in piedi, inquadratura fissa, pochi tagli. Sottotitoli parlati a blocchi accanto alla testa (destra o sinistra in base a dove sta Denis, in prospettiva come se si allontanassero), in MAIUSCOLO, una parola alla volta, il blocco esce sfocandosi (Denis, 9/12: servono sempre), muti mentre c'è una parola chiave; sopra, poche parole chiave, bianche e «crisp» (lettere grosse e strette), con lunghe pause senza testo in mezzo (anche 8–15 s). Lo script le disegna in bianco: non scegliere colori.
- `keywords` = le SCRITTE: solo i concetti forti, circa una ogni 6–12 s (5–8 in un minuto), MAI la trascrizione. Ognuna è ancorata a una frase usata nel montaggio (`frase`), con `ritardo` 0–1 s e `dur` 1,5–3 s.
  - `word`: parole che Denis DICE in quel momento, copiate, in maiuscolo. Le parole entrano una alla volta, quando lui le dice.
  - `posto`: dove sta la scritta.
    - `"davanti"` (il solito): 1–2 parole sul petto («10 FOUNDER», «GRATIS»). Max ~14 caratteri.
    - `"dietro"`: una frase forte di 3–5 parole, enorme, su due righe dietro la testa («E GLI ULTIMI DUE / HANNO PORTATO»). Al massimo 1 ogni 20 s, 2–3 per video: è il momento più forte.
    - `"lato"`: piccola a sinistra, per una lista o un dettaglio («3 COSE», un prezzo, un nome) mentre lui continua a parlare.
  - `sfoca`: true se la scritta deve uscire sfocandosi (la sfocatura è solo sul testo). Sulle parole d'impatto, circa una su tre; le altre spariscono con una dissolvenza rapida.
  - La prima scritta è il gancio (vedi «Gancio a schermo»), sulla prima frase con `ritardo` 0: la cifra o il prodotto, `posto` "davanti".
  - Mai `note` né `tag`: questo stile non li disegna.
- **Registrazioni dello schermo** e immagini (screenshot, siti, app): come `inserto` sulla frase di Denis che ne parla, mai a tutto schermo e mai sulla chiusura. Lo script le mette in una finestra in alto a sinistra coi bordi sfumati, mentre Denis resta visibile e parla.
- **B-roll** del prodotto «mentre lo uso» (dalla TV, alle spalle, sul prodotto acceso): a metà video, anche lunghi (8–15 s) sopra il parlato che lo descrive; quelli orizzontali vanno a tutto schermo, quelli verticali in un riquadro sul tappetino. Mai sull'aggancio né sulla chiusura. Un B-roll col nome «broll» è sempre B-roll, mai la voce.
- **Chiusura**: finisce pulito sull'ultima frase di Denis, niente nero né schermate dopo. Niente punch-in, niente bianco e nero. All'apertura lo script mette un lampo bianco di mezzo secondo.
- `flickers`: []. `tavola`: "". `soggetto`: nome breve del prodotto o del tema. `sponsor`: null (se il brief cita uno sponsor, una scritta «davanti» con la marca).
- `note`: una riga per Denis con dubbi o scelte fatte.
- **Video ORIZZONTALE 16:9**: le regole delle zone del verticale (`top`) qui non contano, la posizione la decide lo script da `posto`.
