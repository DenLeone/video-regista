// 🎞 Hook «editorial-lockup» (blackden-cinema-v1): lead-in in alto a sinistra, parola HERO in Playfair Bold Italic rosso con halation,
// tail sotto, allineata al bordo destro della hero. Le parole compaiono sui loro timestamp e restano insieme fino a fine frase.
// La hero entra con text-scramble (3–4 fotogrammi) + slash rosso; tutto è una funzione del fotogramma (niente casualità).
import React, { useMemo } from 'react';
import { measureText } from '@remotion/layout-utils';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { FontId } from '../../stili/fonts.ts';
import type { StylePack } from '../../stili/schema.ts';
import { biancoLeggibileCss, glowCss } from './halation.ts';
import { INTERLINEA, dividiLockup, layoutLockup, scegliPostoLockup, type Lockup, type ParolaLockup } from './lockup.ts';
import { flashAttivo, scrambleTesto } from './scramble.ts';

const FADE_FRAME = 2; // ingresso di una parola
const FLASH_SLASH_FRAME = 3;
const USCITA_FRAME = 3;

type Props = { lockups: readonly Lockup[]; style: StylePack; fontFor: (id: FontId) => string };

const unisci = (w: readonly ParolaLockup[]) => w.map((p) => p.text).join(' ');

export const EditorialLockup: React.FC<Props> = ({ lockups, style, fontFor }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cn = style.cinema;
  const t = frame / fps;
  const attivo = cn?.lockup.enabled ? lockups.find((l) => t >= l.startSec && t < l.endSec) ?? null : null;

  const layout = useMemo(() => {
    if (!attivo || !cn) return null;
    const lk = cn.lockup;
    const { leadIn, hero, tail } = dividiLockup(attivo.words, attivo.heroIndex);
    const m = (testo: string, size: number, id: FontId, peso: number, italic: boolean) =>
      testo
        ? measureText({
            text: testo,
            fontFamily: fontFor(id),
            fontSize: size,
            fontWeight: String(peso),
            additionalStyles: { fontStyle: italic ? 'italic' : 'normal' },
            letterSpacing: `${lk.letterSpacing}em`,
            validateFontIsLoaded: false,
          }).width
        : 0;
    const heroSize = lk.leadFontSize * lk.heroScale;
    const misure = {
      leadW: m(unisci(leadIn), lk.leadFontSize, lk.leadFontId, lk.leadFontWeight, false),
      heroW: m(hero.text, heroSize, lk.heroFontId, lk.heroFontWeight, lk.heroItalic),
      tailW: m(unisci(tail), lk.leadFontSize, lk.leadFontId, lk.leadFontWeight, false),
    };
    // il blocco sta CENTRATO nella zona sicura del formato e a metà frame (~42%); con un viso misurato non lo copre mai: sopra la testa (~29%),
    // sotto il mento (~64–70%) o di lato, e se serve più piccolo (scegliPostoLockup)
    const h = style.hookTitle;
    const sz = style.canvas.safeZone;
    const args = (k: number) => [{ leadW: misure.leadW * k, heroW: misure.heroW * k, tailW: misure.tailW * k }, { leadSize: lk.leadFontSize * k, heroScale: lk.heroScale }, leadIn.length > 0, tail.length > 0] as const;
    const posto = scegliPostoLockup({
      altezzaFrame: style.canvas.height,
      zona: { xMin: sz.xMin, xMax: sz.xMax, yMin: sz.yMin },
      yMax: style.subtitles.y - 20,
      viso: attivo.viso,
      larghezzaMax: h.maxWidth,
      misura: (k, wMax) => {
        const g = layoutLockup({ left: 0, top: 0, width: wMax }, ...args(k));
        return { w: g.larghezza, h: g.bottom };
      },
    });
    return { parti: { leadIn, hero, tail }, geo: layoutLockup({ left: posto.x0, top: posto.top, width: posto.x1 - posto.x0 }, ...args(posto.k)) };
  }, [attivo, cn, style.hookTitle, style.canvas.safeZone, style.canvas.height, style.subtitles.y, fontFor]);

  if (!attivo || !layout || !cn) return null;
  const lk = cn.lockup;
  const { parti, geo } = layout;
  const pal = cn.paletta;
  const glowB = cn.halation.bianco ? biancoLeggibileCss() : undefined; // glow bianco + ombra nera morbida sotto
  const glowR = cn.halation.rosso ? glowCss('rosso') : undefined;
  const fineFrame = Math.round(attivo.endSec * fps);
  const uscita = Math.min(1, Math.max(0, (fineFrame - frame) / USCITA_FRAME));
  const opacitaParola = (w: ParolaLockup, da: number = w.startSec) => Math.min(1, Math.max(0, (frame - Math.round(da * fps) + 1) / FADE_FRAME)) * uscita;
  // la tail è allineata al bordo destro della hero: compare tutta insieme alla sua prima parola (parola per parola si sposterebbe a sinistra)
  const riga = (parole: readonly ParolaLockup[], r: NonNullable<typeof geo.lead>, insieme = false) => (
    <div style={{ position: 'absolute', left: r.left, top: r.top, whiteSpace: 'nowrap', fontFamily: fontFor(lk.leadFontId), fontWeight: lk.leadFontWeight, fontSize: r.size, lineHeight: 1.1, letterSpacing: `${lk.letterSpacing}em`, color: pal.bianco, textShadow: glowB }}>
      {parole.map((w, i) => (
        <span key={`${w.text}-${i}`} style={{ opacity: opacitaParola(w, insieme ? parole[0].startSec : w.startSec) }}>{w.text}{i < parole.length - 1 ? ' ' : ''}</span>
      ))}
    </div>
  );
  const heroFrame = frame - Math.round(parti.hero.startSec * fps);
  const heroTesto = scrambleTesto(parti.hero.text, heroFrame, { durata: cn.scramble.frames });
  const slash = flashAttivo(heroFrame, FLASH_SLASH_FRAME);
  const stileHero: React.CSSProperties = {
    fontFamily: fontFor(lk.heroFontId), fontWeight: lk.heroFontWeight, fontStyle: lk.heroItalic ? 'italic' : 'normal', fontSize: geo.hero.size,
    lineHeight: INTERLINEA.hero, letterSpacing: `${lk.letterSpacing}em`, color: pal.rosso, textShadow: glowR, whiteSpace: 'nowrap',
  };
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {geo.lead ? riga(parti.leadIn, geo.lead) : null}
      <div style={{ position: 'absolute', left: geo.hero.left, top: geo.hero.top, ...stileHero, opacity: heroFrame < 0 ? 0 : uscita }}>
        <span style={{ visibility: 'hidden' }}>{parti.hero.text}</span>
        <span style={{ position: 'absolute', left: 0, top: 0 }}>{heroTesto}</span>
        {slash ? (
          <span style={{ position: 'absolute', left: -14, top: geo.hero.size * 0.12, width: 4, height: geo.hero.size * 0.76, backgroundColor: pal.rosso, boxShadow: glowR }} />
        ) : null}
      </div>
      {geo.tail ? riga(parti.tail, geo.tail, true) : null}
    </div>
  );
};
