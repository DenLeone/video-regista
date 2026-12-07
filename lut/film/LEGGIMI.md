# LUT di stampa per il film look

Metti qui i file `.cube` della LUT pellicola (es. emulazione Kodak 2383, contrasto filmico morbido).
Li usa `scripts/film-finish.mjs` sugli stili Cinematico e Ultra, o con «Film look: sì» nel brief.

- Senza nessun `.cube` qui: niente LUT, i colori restano quelli del girato (restano halation e grana).
- Più file: vale quello nominato nel brief («Film look: kodak 2383»), se no il primo in ordine alfabetico.
- Intensità: 50% di default, nel brief «Film look: sì, 30%».
- Solo LUT che si possono pubblicare: il repo è pubblico.
