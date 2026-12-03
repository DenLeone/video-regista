// 🎥 Camera viva (3/12): dopo il gancio (che ha già il suo 100% → 106%, Style Guide 2.2) ogni clip parlata avanza piano,
// 100% → 103,2% lineare per tutta la clip, come un operatore che stringe. Si azzera a ogni taglio, così il salto 100 ↔ 108
// dei jump-cut (Style Guide 2.6) resta netto. Mai sui B-roll (hanno il loro 100 → 105), mai con la persona ritagliata
// (il ritaglio sopra non combacerebbe), spento con piano.microPush = false (Kal, brief «camera fissa»).
export const MICRO_PUSH = 1.032;
export const microPush = (fr: number, from: number, len: number, attivo = true) =>
  !attivo || len <= 1 ? 1 : 1 + (MICRO_PUSH - 1) * Math.max(0, Math.min(1, (fr - from) / len));
