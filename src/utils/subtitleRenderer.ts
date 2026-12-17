import type { SubtitleCue, SubtitleStyleConfig } from '../types/subtitles';

interface WrappedLine {
  words: string[];
  text: string;
  width: number;
}

function wrapSubtitleLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number,
  maxLines: number,
): WrappedLine[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  const lines: WrappedLine[] = [];
  let currentWords: string[] = [];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testWords = [...currentWords, word];
    const testStr = testWords.join(' ');
    const width = ctx.measureText(testStr).width;

    if (width > maxWidthPx && currentWords.length > 0) {
      lines.push({
        words: currentWords,
        text: currentWords.join(' '),
        width: ctx.measureText(currentWords.join(' ')).width,
      });
      currentWords = [word];

      if (lines.length >= maxLines) {
        // Append ellipsis to last allowed line if more words remain
        const remaining = [word, ...words.slice(i + 1)];
        let lastWords = lines[lines.length - 1].words;
        // Try fitting remaining if somehow short, otherwise truncate cleanly
        if (lastWords.length > 0) {
          let candidate = lastWords.join(' ');
          while (lastWords.length > 1 && ctx.measureText(`${candidate}…`).width > maxWidthPx) {
            lastWords = lastWords.slice(0, -1);
            candidate = lastWords.join(' ');
          }
          if (remaining.length > 0) {
            lines[lines.length - 1] = {
              words: [...lastWords.slice(0, -1), `${lastWords[lastWords.length - 1]}…`],
              text: `${candidate}…`,
              width: ctx.measureText(`${candidate}…`).width,
            };
          }
        }
        return lines;
      }
    } else {
      currentWords = testWords;
    }
  }

  if (currentWords.length > 0 && lines.length < maxLines) {
    const textLine = currentWords.join(' ');
    lines.push({
      words: currentWords,
      text: textLine,
      width: ctx.measureText(textLine).width,
    });
  }

  return lines.slice(0, maxLines);
}

/**
 * Finds the active subtitle cue at time `tSec` and renders it using `renderSubtitleText`.
 */
export function renderActiveSubtitleAtTime(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  cues: SubtitleCue[],
  tSec: number,
  style: SubtitleStyleConfig,
): void {
  const cue = cues.find((c) => tSec >= c.startSec && tSec <= c.endSec);
  if (!cue || !cue.text.trim()) return;

  const cueDuration = Math.max(0.2, cue.endSec - cue.startSec);
  const elapsedInCue = Math.max(0, tSec - cue.startSec);
  renderSubtitleText(ctx, canvasWidth, canvasHeight, cue.text, style, elapsedInCue, cueDuration);
}

/**
 * Renders a styled, animated subtitle block onto any 2D Canvas (stage preview or video export).
 */
export function renderSubtitleText(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  text: string,
  style: SubtitleStyleConfig,
  elapsedInCueSec: number,
  cueDurationSec: number,
): void {
  if (!text.trim()) return;

  const scale = Math.max(0.35, canvasHeight / 1080);
  const fontSize = Math.round(style.fontSize * scale);
  const lineHeight = fontSize * 1.24;
  const maxWidthPx = Math.max(120, canvasWidth * (style.maxWidthPct / 100));

  ctx.save();
  ctx.font = `${style.fontWeight} ${fontSize}px "${style.fontFamily}", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const lines = wrapSubtitleLines(ctx, text, maxWidthPx, Math.max(1, style.maxLines));
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const maxLineW = Math.max(...lines.map((l) => l.width));
  const totalTextH = lines.length * lineHeight;
  const padX = style.bgOpacity > 0 ? style.bgPadding * scale * 1.4 : 0;
  const padY = style.bgOpacity > 0 ? style.bgPadding * scale * 0.75 : 0;
  const boxW = maxLineW + padX * 2;
  const boxH = totalTextH + padY * 2;

  const anchorX = Math.max(boxW / 2 + 8, Math.min(canvasWidth - boxW / 2 - 8, style.x * canvasWidth));
  const anchorY = Math.max(boxH / 2 + 8, Math.min(canvasHeight - boxH / 2 - 8, style.y * canvasHeight));

  // Animation transforms
  let alpha = 1;
  let scaleAnim = 1;
  let offsetYAnim = 0;
  const entryDur = Math.min(0.24, cueDurationSec * 0.35);
  const exitDur = Math.min(0.18, cueDurationSec * 0.25);

  if (style.animation === 'fade') {
    if (elapsedInCueSec < entryDur) {
      alpha = Math.max(0, elapsedInCueSec / entryDur);
    } else if (cueDurationSec - elapsedInCueSec < exitDur) {
      alpha = Math.max(0, (cueDurationSec - elapsedInCueSec) / exitDur);
    }
  } else if (style.animation === 'pop') {
    if (elapsedInCueSec < entryDur) {
      const p = elapsedInCueSec / entryDur;
      // Smooth overshoot settle
      scaleAnim = 0.84 + 0.16 * (1 - Math.pow(1 - p, 3)) + Math.sin(p * Math.PI) * 0.05;
      alpha = Math.min(1, p * 1.8);
    }
  } else if (style.animation === 'slide-up') {
    if (elapsedInCueSec < entryDur) {
      const p = 1 - Math.pow(1 - elapsedInCueSec / entryDur, 3);
      offsetYAnim = (1 - p) * 22 * scale;
      alpha = p;
    }
  }

  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(anchorX, anchorY + offsetYAnim);
  ctx.scale(scaleAnim, scaleAnim);

  // Optional background box (transparent by default when bgOpacity === 0)
  if (style.bgOpacity > 0.005) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha * style.bgOpacity));
    ctx.fillStyle = style.bgColor;
    const rx = -boxW / 2;
    const ry = -boxH / 2;
    const r = Math.min(boxW / 2, boxH / 2, style.bgRadius * scale);
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(rx, ry, boxW, boxH, r);
    } else {
      ctx.rect(rx, ry, boxW, boxH);
    }
    ctx.fill();
    ctx.restore();
  }

  // Karaoke word progress calculation
  const totalWords = lines.reduce((acc, l) => acc + l.words.length, 0);
  const progress01 = Math.max(0, Math.min(1, elapsedInCueSec / Math.max(0.15, cueDurationSec)));
  const activeWordGlobalIndex =
    style.animation === 'karaoke'
      ? Math.min(totalWords - 1, Math.floor(progress01 * totalWords))
      : -1;

  // Draw each line centered
  const strokeW = style.strokeWidth * scale * 1.6;
  let globalWordIdx = 0;
  const startY = -totalTextH / 2 + lineHeight / 2;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineY = startY + lineIdx * lineHeight;
    let cursorX = -line.width / 2;

    if (style.animation !== 'karaoke') {
      // Draw whole line smoothly for non-karaoke modes
      if (style.shadowEnabled) {
        ctx.shadowColor = style.shadowColor;
        ctx.shadowBlur = style.shadowBlur * scale;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = style.shadowOffsetY * scale;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      }

      if (strokeW > 0.2) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = style.strokeColor;
        ctx.strokeText(line.text, cursorX, lineY);
      }

      ctx.fillStyle = style.color;
      ctx.fillText(line.text, cursorX, lineY);
    } else {
      // Word-by-word karaoke coloring
      const spaceW = ctx.measureText(' ').width;
      for (let wIdx = 0; wIdx < line.words.length; wIdx++) {
        const word = line.words[wIdx];
        const wordW = ctx.measureText(word).width;
        const isHighlighted = globalWordIdx <= activeWordGlobalIndex;

        if (style.shadowEnabled) {
          ctx.shadowColor = style.shadowColor;
          ctx.shadowBlur = style.shadowBlur * scale;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = style.shadowOffsetY * scale;
        } else {
          ctx.shadowColor = 'transparent';
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }

        if (strokeW > 0.2) {
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          ctx.lineWidth = strokeW;
          ctx.strokeStyle = style.strokeColor;
          ctx.strokeText(word, cursorX, lineY);
        }

        ctx.fillStyle = isHighlighted ? style.karaokeColor : style.color;
        ctx.fillText(word, cursorX, lineY);

        cursorX += wordW + spaceW;
        globalWordIdx++;
      }
    }
  }

  ctx.restore();
}
