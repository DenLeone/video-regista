# LUT di stampa: riserva locale

Le LUT del film look stanno su **Google Drive**, nella cartella `12 · Risorse/Assets/LUT` (accanto a `Suoni`), anche in
sottocartelle: il repo è pubblico e i `.cube` non vanno qui. `scripts/film-finish.mjs` le cerca lì e scarica quella scelta
in `.cache/lut/`.

Questa cartella si usa solo se Drive non risponde. Stesse regole:
- nome nel brief («Film look: cinema warm 40%», «Film look: moody»): file o sottocartella che contiene quel nome;
- senza nome: `lut-cinematico.cube`, se no `Sony_ZV_E10_II_Cinema_Warm.cube`, al 50%;
- nessuna LUT che combacia: solo halation e grana, il render non si ferma.
