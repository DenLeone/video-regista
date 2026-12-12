// 🧪 Il caso MCU «Avengers: Doomsday» (12/12), RICOSTRUITO dalla descrizione di Denis (la scaletta vera sta su Drive): serve ai test e a rigenerare gli
// still. I testi sono segnaposto plausibili, non notizie: non si pubblicano. `grezza` ha i difetti trovati (numero orfano in copertina, fatti ripetuti fra
// la 3 e la 5, date che si contraddicono, «guida minima» senza elenco); `corretta` è la stessa storia come la deve produrre il generatore.

const base = { tema: 'Guida minima per Avengers: Doomsday', slug: 'Guida minima Avengers Doomsday', tesi: 'Per arrivare a Doomsday bastano pochi titoli, non tutto l\'MCU.', numero_chiave: '4 titoli', fonte: 'Marvel Studios', hashtag: ['#mcu', '#avengers', '#doomsday', '#marvel', '#cinema'] };

export const scalettaMCUGrezza = () => ({
  ...base,
  slide: [
    { layout: 'copertina', kicker: 'Prima del debutto', titolo: 'LA GUIDA MINIMA PER AVENGERS: DOOMSDAY', evidenzia: ['GUIDA'], numero: '7', parola: 'MCU' },
    { layout: 'dato', data: 'Novembre 2026', numero: '7 anni', kicker: 'Il tempo', titolo: 'dal salto temporale', testo: 'Sono passati **7 anni** da Endgame: **VisionQuest** riparte da lì, in attesa di Doomsday a dicembre.', evidenzia: ['salto'] },
    { layout: 'ritaglio', kicker: 'Da rivedere', titolo: 'Il punto di partenza', testo: 'Con **Endgame Encore** il film torna in sala e **VisionQuest** prepara il terreno: sono i due tasselli da non saltare.', evidenzia: ['punto'] },
    { layout: 'dato', numero: '3 mesi', kicker: 'La finestra', titolo: 'per recuperare tutto', testo: 'Tre mesi bastano se scegli i titoli giusti: **meno** maratone, più **scelte**.', evidenzia: ['recuperare'] },
    { layout: 'ritaglio', data: 'Dicembre 2026', kicker: 'La regola', titolo: 'Non serve rivedere tutto', testo: 'Rivedere **Endgame Encore** e guardare **VisionQuest** basta: i due titoli da non saltare sono questi.', evidenzia: ['tutto'] },
    { layout: 'verdetto', titolo: 'L\'MCU richiede una scelta, non una maratona', evidenzia: ['scelta'], testo: 'Pochi titoli, scelti bene, prima del debutto.', domanda: 'Maratona completa o guida minima?' },
  ],
  caption: '',
});

export const scalettaMCUCorretta = () => {
  const s = scalettaMCUGrezza();
  delete s.slide[0].numero; // KPI orfano: via
  s.slide[1] = { layout: 'dato', data: 'Dicembre 2026', numero: '7 anni', kicker: 'Il tempo', titolo: 'dal salto temporale', testo: 'Sono passati **7 anni** da Endgame: **VisionQuest** riparte da lì, in attesa di Doomsday a dicembre.', evidenzia: ['salto'] };
  s.slide[2] = { layout: 'ritaglio', kicker: 'I titoli da recuperare', titolo: 'La guida in quattro voci', evidenzia: ['guida'], elenco: ['Endgame · il punto di partenza', 'VisionQuest · il ponte della serie', 'Il film in sala · il debutto di Doomsday', 'Il trailer · gli indizi da leggere'] };
  s.slide[3] = { layout: 'dato', numero: '3 mesi', kicker: 'La finestra', titolo: 'per recuperare tutto', testo: 'Tre mesi bastano se scegli i titoli giusti: **meno** maratone, più **scelte**.', evidenzia: ['recuperare'] };
  s.slide[4] = { layout: 'ritaglio', kicker: 'La regola', titolo: 'Non serve rivedere tutto', testo: 'Un titolo per **ruolo**: uno che chiude, uno che prepara, uno che **debutta**. Il resto è contesto, non obbligo.', evidenzia: ['tutto'] };
  return s;
};
