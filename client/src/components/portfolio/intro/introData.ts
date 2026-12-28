export const INTRO_WORD = 'MISTAKES' as const;
export const INTRO_QUOTE = 'I MAKE MISTAKES, AS MISTAKES MAKE ME.' as const;

export interface IntroRowSpec {
  readonly index: number;
  readonly highlights: readonly number[];
  readonly punctuation?: ',' | '.';
  readonly punctuationAccent?: boolean;
}

/**
 * 7 vertically aligned rows of "MISTAKES" whose highlighted characters spell:
 *   Row 0: I
 *   Row 1: MAKE
 *   Row 2: MISTAKES,  (crimson comma)
 *   Row 3: AS
 *   Row 4: MISTAKES
 *   Row 5: MAKE
 *   Row 6: ME.        (alabaster period)
 */
export const INTRO_ROWS: readonly IntroRowSpec[] = [
  { index: 0, highlights: [1] },
  { index: 1, highlights: [0, 4, 5, 6] },
  { index: 2, highlights: [0, 1, 2, 3, 4, 5, 6, 7], punctuation: ',', punctuationAccent: true },
  { index: 3, highlights: [4, 7] },
  { index: 4, highlights: [0, 1, 2, 3, 4, 5, 6, 7] },
  { index: 5, highlights: [0, 4, 5, 6] },
  { index: 6, highlights: [0, 6], punctuation: '.', punctuationAccent: false },
];

export const GLYPH_WIDTHS: Readonly<Record<string, number>> = {
  M: 0.94,
  I: 0.22,
  S: 0.72,
  T: 0.74,
  A: 0.82,
  K: 0.78,
  E: 0.68,
  ',': 0.22,
  '.': 0.21,
};

export const LETTER_GAP = 0.22;
export const PUNCT_GAP = 0.14;
export const ROW_SPACING = 1.34;
export const GLYPH_HEIGHT = 1.0;

export interface IntroColumnLayout {
  colX: number[];
  punctX: number;
  wordWidth: number;
  totalWidth: number;
  totalHeight: number;
  rowY: number[];
}

export function computeColumnLayout(): IntroColumnLayout {
  const letters = INTRO_WORD.split('');
  let cursor = 0;
  const rawCenters: number[] = [];

  for (let i = 0; i < letters.length; i++) {
    const w = GLYPH_WIDTHS[letters[i]];
    rawCenters.push(cursor + w * 0.5);
    cursor += w;
    if (i < letters.length - 1) {
      cursor += LETTER_GAP;
    }
  }

  const wordWidth = cursor;
  const halfWord = wordWidth * 0.5;
  const colX = rawCenters.map((x) => x - halfWord);

  const punctWidth = GLYPH_WIDTHS[','];
  const punctX = halfWord + PUNCT_GAP + punctWidth * 0.5;
  // Symmetric horizontal frame so MISTAKES feels optically centered while comma never clips
  const rightOverhang = PUNCT_GAP + punctWidth + 0.08;
  const totalWidth = wordWidth + rightOverhang * 2;

  const rowCount = INTRO_ROWS.length;
  const totalHeight = (rowCount - 1) * ROW_SPACING + GLYPH_HEIGHT + 0.2;
  const topY = ((rowCount - 1) * ROW_SPACING) * 0.5;
  const rowY = INTRO_ROWS.map((_, idx) => topY - idx * ROW_SPACING);

  return {
    colX,
    punctX,
    wordWidth,
    totalWidth,
    totalHeight,
    rowY,
  };
}

export const HOP_BALL_RADIUS = 0.21;
export const PERIOD_BALL_SCALE = 0.68;

export interface HopStop {
  kind: 'letter' | 'comma' | 'period';
  row: number;
  col: number; // 0..7 for letters, 8 for comma/period
  x: number;
  y: number;
  z: number;
  landTime: number;
  prevHopDuration: number;
  arcHeight: number;
  zLift: number;
}

export interface HopTimeline {
  entryStart: number;
  entryOrigin: readonly [number, number, number];
  stops: HopStop[];
  letterLandTimes: Map<string, number>; // key: `${row}:${col}`
  rowStartTimes: number[];
  commaLandTime: number;
  periodLandTime: number;
  bounceDuration: number;
  holdUntil: number;
}

export function buildHopTimeline(layout: IntroColumnLayout): HopTimeline {
  const entryStart = 0.9;
  const entryOrigin: readonly [number, number, number] = [
    layout.colX[0] - 2.6,
    layout.rowY[0] + 2.4,
    2.8,
  ];

  const stops: HopStop[] = [];
  const letterLandTimes = new Map<string, number>();
  const rowStartTimes: number[] = [];

  let currentTime = 1.28;
  let commaLandTime = currentTime;
  let periodLandTime = currentTime;
  let prev: HopStop | null = null;

  for (const rowSpec of INTRO_ROWS) {
    const r = rowSpec.index;
    const rowTopY = layout.rowY[r] + 0.54;

    for (let i = 0; i < rowSpec.highlights.length; i++) {
      const c = rowSpec.highlights[i];
      let dur = 0.38;
      let arcHeight = 0.85;
      let zLift = 0.55;

      if (prev) {
        if (r > prev.row) {
          dur = prev.kind === 'comma' ? 0.32 : 0.26;
          arcHeight = 0.75;
          zLift = 0.95;
        } else {
          const colDiff = Math.max(1, c - prev.col);
          if (colDiff === 1) {
            dur = 0.14;
            arcHeight = 0.55;
            zLift = 0.52;
          } else {
            dur = 0.18 + colDiff * 0.018;
            arcHeight = 0.72 + colDiff * 0.05;
            zLift = 0.68;
          }
        }
        currentTime += dur;
      }

      const stop: HopStop = {
        kind: 'letter',
        row: r,
        col: c,
        x: layout.colX[c],
        y: rowTopY,
        // Strictly in front of extruded letter front faces (0.38 + 0.11 + 0.028 = 0.518)
        z: 0.78,
        landTime: currentTime,
        prevHopDuration: dur,
        arcHeight,
        zLift,
      };
      stops.push(stop);
      letterLandTimes.set(`${r}:${c}`, currentTime);
      if (i === 0) {
        rowStartTimes[r] = currentTime;
      }
      prev = stop;
    }

    if (rowSpec.punctuation === ',') {
      const dur = 0.15;
      currentTime += dur;
      const commaStop: HopStop = {
        kind: 'comma',
        row: r,
        col: INTRO_WORD.length,
        x: layout.punctX,
        y: layout.rowY[r] - 0.5 + 0.24,
        z: 0.78,
        landTime: currentTime,
        prevHopDuration: dur,
        arcHeight: 0.48,
        zLift: 0.48,
      };
      stops.push(commaStop);
      commaLandTime = currentTime;
      prev = commaStop;
    } else if (rowSpec.punctuation === '.') {
      const dur = 0.34;
      currentTime += dur;
      const periodStop: HopStop = {
        kind: 'period',
        row: r,
        col: INTRO_WORD.length,
        x: layout.punctX,
        y: layout.rowY[r] - 0.5 + HOP_BALL_RADIUS * PERIOD_BALL_SCALE,
        z: 0.44,
        landTime: currentTime,
        prevHopDuration: dur,
        arcHeight: 0.85,
        zLift: 0.65,
      };
      stops.push(periodStop);
      periodLandTime = currentTime;
      prev = periodStop;
    }
  }

  const bounceDuration = 0.26;
  const holdUntil = periodLandTime + bounceDuration + 0.5;

  return {
    entryStart,
    entryOrigin,
    stops,
    letterLandTimes,
    rowStartTimes,
    commaLandTime,
    periodLandTime,
    bounceDuration,
    holdUntil,
  };
}

/**
 * Timing choreography (in seconds).
 * Assembly uses shrinking row gaps so the 7 rows arrive as one fluid wave.
 * Row highlights include an editorial breath after Row 2's crimson comma.
 */
export const INTRO_TIMING = {
  assembleRowStarts: [0.10, 0.145, 0.185, 0.22, 0.25, 0.28, 0.305] as readonly number[],
  assembleLetterStagger: 0.016,
  assembleDuration: 0.48,
  rowHighlightStarts: [1.28, 1.54, 2.38, 3.86, 4.35, 5.59, 6.46] as readonly number[],
  rowLetterStagger: [0.0, 0.18, 0.14, 0.24, 0.14, 0.18, 0.28] as readonly number[],
  highlightRampDuration: 0.30,
  holdUntil: 8.0,
  exitDuration: 0.65,
  skipExitDuration: 0.4,
  reducedMotionHold: 1.0,
} as const;
