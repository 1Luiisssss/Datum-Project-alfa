import { useEffect, useRef } from 'react';
import { acquireBodyScrollLock } from '../lib/bodyScrollLock';

interface DatumEyeLoaderProps {
  replayToken?: number;
  onDone?: () => void;
}

const SEEN_KEY = 'datum-eyeloader-seen';
const CHARS =
  " .`'-':,_^=;><+!rc*/z?sLTv)J7(|Fi{C}fI31tlu[neoZ5Yxjya]2ESwqkP6h9d4VpOGbUAKXHm8RD#$Bg0MNWQ%&@";
const CW = 8;
const CH = 12;

const BG_HEX = '#09090b';
const ACCENT_HEX = '#f2f2f0';
const CREAM_HEX = '#e5a93c';
const SPEED = 1.05;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sm = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const eO = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);
const eIO = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const hash2 = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(
    a[1] + (b[1] - a[1]) * t
  )},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

function hasSeen(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    window.sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Ignore storage errors (private mode, sandboxed iframe, etc.)
  }
}

function buildRamp(
  bg: [number, number, number],
  target: [number, number, number],
  hot: [number, number, number]
): string[] {
  const ramp: string[] = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    ramp.push(
      t < 0.85
        ? mixRgb(bg, target, Math.pow(t / 0.85, 0.85))
        : mixRgb(target, hot, (t - 0.85) / 0.15)
    );
  }
  return ramp;
}

function buildGlyphAtlas(
  rampA: string[],
  rampB: string[],
  fontFamily: string
): HTMLCanvasElement {
  const atlas = document.createElement('canvas');
  atlas.width = CHARS.length * CW;
  atlas.height = 32 * CH;
  const g = atlas.getContext('2d');
  if (!g) return atlas;
  g.font = `700 ${CH - 1}px ${fontFamily}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let ci = 0; ci < 32; ci++) {
    g.fillStyle = ci < 16 ? rampA[ci] : rampB[ci - 16];
    for (let i = 1; i < CHARS.length; i++) {
      g.fillText(CHARS[i], i * CW + CW / 2, ci * CH + CH / 2 + 0.5);
    }
  }
  return atlas;
}

const GAZE: Array<[number, number, number, number]> = [
  [0, 0.9, 0, 0],
  [1.2, 1.85, 0.62, -0.14],
  [2.1, 2.75, -0.66, 0.08],
  [3.0, 3.6, 0.18, -0.45],
  [3.85, 4.4, -0.12, 0.25],
  [4.6, 5.2, 0, 0],
];

function gazeAt(t: number): [number, number] {
  for (let i = 0; i < GAZE.length; i++) {
    const [s, e, x, y] = GAZE[i];
    if (t >= s && t <= e) return [x, y];
    if (i < GAZE.length - 1 && t > e && t < GAZE[i + 1][0]) {
      const k = eIO((t - e) / (GAZE[i + 1][0] - e));
      return [
        x + (GAZE[i + 1][2] - x) * k,
        y + (GAZE[i + 1][3] - y) * k,
      ];
    }
  }
  return [0, 0];
}

function sampleState(t: number) {
  const op =
    t < 1.15 ? eO(clamp01((t - 0.12) / 0.85)) : 1;
  const blink =
    t > 3.55 && t < 3.85
      ? 1 - Math.sin(((t - 3.55) / 0.3) * Math.PI)
      : 1;
  const [gx, gy] = gazeAt(t);
  const gaze = [gx, gy];
  const breathe = 1 + Math.sin(t * 1.9) * 0.015;
  const zoom = 1 + eIO(sm(4.55, 5.65, t)) * 0.12;
  const morph = eIO(sm(4.75, 5.55, t));
  const starRot = eO(sm(4.95, 5.85, t)) * Math.PI * 0.25;
  const sparkle = sm(5.15, 5.6, t) * (1 - sm(5.95, 6.25, t));
  const glitch =
    (t > 5.02 && t < 5.13) ||
    (t > 5.42 && t < 5.52) ||
    (t > 6.12 && t < 6.26);
  const progress = clamp01(t / 5.75);
  const dissolve = sm(6.15, 7.25, t);
  const reveal = dissolve >= 0.25;
  const done = t >= 7.3;

  return {
    open: op * blink,
    gaze,
    zoom: zoom * breathe,
    morph,
    starRot,
    sparkle,
    glitch,
    progress,
    dissolve,
    reveal,
    done,
  };
}

function shadeEye(
  nx: number,
  ny: number,
  t: number,
  st: ReturnType<typeof sampleState>
): [number, number] {
  const m = st.morph;
  const k = 1 - m;

  // Center coordinates for robot eye + subtle gaze shift
  const gx = st.gaze[0] * 0.32 * k;
  const gy = st.gaze[1] * 0.22 * k;
  const ex = nx;
  const ey = ny * (1 + 0.08 * k);
  const r = Math.hypot(ex, ey);
  const ang = Math.atan2(ey, ex);

  // Outer shutter lid opening
  const maxOpen = 0.62 * (0.04 + 0.96 * st.open);
  const eyelidEdge = maxOpen * Math.cos(clamp01(Math.abs(ex) / 1.02) * Math.PI * 0.5);
  const inLid = Math.abs(ey) < eyelidEdge;

  let v = 0;
  let warm = 0; // 0 = orange accent ramp, 1 = cream ramp

  // Mechanical outer ring & bezel ticks
  if (r > 0.72 && r < 0.94 && k > 0.05) {
    const rim = Math.sin(((r - 0.72) / 0.22) * Math.PI);
    const tick = Math.sin(ang * 24 + t * 0.5) > 0.72 ? 0.22 : 0;
    const arc = Math.abs(Math.sin(ang * 2)) > 0.2 ? 1 : 0.35;
    v = Math.max(v, (0.28 * rim + tick) * arc * k);
    warm = Math.max(warm, 0.75 * (tick > 0 ? 1 : 0) * k);
  }

  // Eyelid shutter bars
  if (!inLid && k > 0.02) {
    const edgeDist = Math.abs(Math.abs(ey) - eyelidEdge);
    if (edgeDist < 0.09 && Math.abs(ex) < 1.04) {
      const bar = (1 - edgeDist / 0.09) * 0.72 * k;
      v = Math.max(v, bar);
      warm = Math.max(warm, 0.35 * k);
    }
    // subtle horizontal scanline casing outside lid
    if (Math.abs(ex) < 1.15 && Math.abs(ey) < 0.78) {
      const scan = ((Math.floor((ey + 1) * 28) % 2) === 0 ? 0.09 : 0.03) * k;
      v = Math.max(v, scan);
    }
  }

  // Inside eye aperture
  if (inLid && k > 0.01) {
    const dx = ex - gx;
    const dy = ey - gy;
    const ir = Math.hypot(dx, dy);
    const iang = Math.atan2(dy, dx);

    // Subtle dark sclera dome
    const dome = (1 - clamp01(r / 0.95)) * 0.14 * k;
    v = Math.max(v, dome);

    // Segmented orange iris
    if (ir < 0.44 && ir > 0.16) {
      const radial = Math.sin(((ir - 0.16) / 0.28) * Math.PI);
      const rays = 0.65 + 0.35 * Math.sin(iang * 14 - t * 1.4);
      const irisRing = 0.48 + 0.48 * radial * rays;
      const brightEdge = ir > 0.37 ? 0.28 : 0;
      v = Math.max(v, (irisRing + brightEdge) * k);
      if (ir > 0.39 && Math.sin(iang * 14 - t * 1.4) > 0.4) warm = Math.max(warm, 0.45 * k);
    }

    // Core pupil glow + specular glint
    if (ir <= 0.16) {
      const pupilGlow = (1 - ir / 0.16) * 0.18 * k;
      v = Math.max(v, pupilGlow);
    }

    // Crisp cream specular highlight
    const specD = Math.hypot(dx + 0.13, dy + 0.12);
    if (specD < 0.1) {
      v = Math.max(v, (1 - specD / 0.1) * 1.0 * k);
      warm = 1;
    }

    // Tiny secondary glint
    const spec2 = Math.hypot(dx - 0.19, dy - 0.15);
    if (spec2 < 0.045) {
      v = Math.max(v, (1 - spec2 / 0.045) * 0.8 * k);
      warm = 0.85;
    }

    // Inner reticle crosshairs
    const isCross =
      (Math.abs(dx) < 0.018 && Math.abs(dy) > 0.22 && Math.abs(dy) < 0.52) ||
      (Math.abs(dy) < 0.018 && Math.abs(dx) > 0.22 && Math.abs(dx) < 0.52);
    if (isCross) {
      v = Math.max(v, 0.32 * k);
    }
  }

  // Morph into crisp 4-point star ✦
  if (m > 0.005) {
    const cs = Math.cos(st.starRot);
    const sn = Math.sin(st.starRot);
    const sx = (nx * cs - ny * sn) / (0.68 + 0.18 * m);
    const sy = (nx * sn + ny * cs) / (0.68 + 0.18 * m);
    const p = 0.48;
    const starDist = Math.pow(
      Math.pow(Math.abs(sx), p) + Math.pow(Math.abs(sy), p),
      1 / p
    );
    const starFill = sm(0.76, 0.05, starDist);
    const halo = Math.exp(-starDist * starDist * 2.8) * 0.34;
    const sVal = Math.min(1, starFill * 1.08 + halo) * m;
    if (sVal > v) {
      v = sVal;
      warm = starFill > 0.72 ? 0.55 * m : 0.08 * m;
    }
  }

  // Sparkle bursts near star reveal
  if (st.sparkle > 0.01) {
    const pts: Array<[number, number, number]> = [
      [-0.78, -0.44, 0.13],
      [0.82, -0.32, 0.11],
      [-0.64, 0.48, 0.1],
      [0.72, 0.42, 0.12],
      [0.08, -0.72, 0.08],
    ];
    for (const [px, py, ps] of pts) {
      const sd = Math.abs(nx - px) + Math.abs(ny - py);
      if (sd < ps) {
        const sv = (1 - sd / ps) * st.sparkle * 0.95;
        if (sv > v) {
          v = sv;
          warm = 0.95;
        }
      }
    }
  }

  // Subtle corner framing brackets while active
  if (k > 0.2 && Math.abs(nx) > 0.96 && Math.abs(nx) < 1.08) {
    if (Math.abs(ny) > 0.58 && Math.abs(ny) < 0.74) {
      v = Math.max(v, 0.28 * k);
    }
  }

  return [clamp01(v), clamp01(warm)];
}

export function DatumEyeLoader({ replayToken = 0, onDone }: DatumEyeLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLSpanElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const root = document.documentElement;
    const isReplay = replayToken > 0;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || (!isReplay && hasSeen())) {
      root.classList.add('eye-loaded', 'eye-static');
      onDoneRef.current?.();
      return;
    }

    // Prepare fresh reveal state
    root.classList.remove('eye-static');
    if (isReplay) {
      root.classList.remove('eye-loaded');
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      root.classList.add('eye-loaded');
      onDoneRef.current?.();
      return;
    }
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      root.classList.add('eye-loaded');
      onDoneRef.current?.();
      return;
    }

    const releaseScrollLock = acquireBodyScrollLock();
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'auto';
    if (hintRef.current) hintRef.current.style.opacity = '1';

    const bgRgb = hexToRgb(BG_HEX);
    const accentRgb = hexToRgb(ACCENT_HEX);
    const creamRgb = hexToRgb(CREAM_HEX);
    const rampAccent = buildRamp(bgRgb, accentRgb, creamRgb);
    const rampCream = buildRamp(bgRgb, creamRgb, [255, 255, 255]);
    const monoFont =
      '"JetBrains Mono", ui-monospace, "Cascadia Mono", Consolas, monospace';
    let atlas = buildGlyphAtlas(rampAccent, rampCream, monoFont);

    // Rebuild atlas once JetBrains Mono finishes loading
    let atlasReady = true;
    document.fonts?.load?.(`700 ${CH - 1}px "JetBrains Mono"`).then(() => {
      if (atlasReady) {
        atlas = buildGlyphAtlas(rampAccent, rampCream, monoFont);
      }
    });

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let cols = 0;
    let rows = 0;
    let w = 0;
    let h = 0;
    let ox = 0;
    let oy = 0;

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(12, Math.floor(w / CW));
      rows = Math.max(8, Math.floor(h / CH));
      ox = Math.floor((w - cols * CW) * 0.5);
      oy = Math.floor((h - rows * CH) * 0.5);
    };
    resize();

    let rafId = 0;
    let finished = false;
    let revealed = false;
    let startTs = 0;
    let skipOffset = 0;

    const finish = () => {
      if (finished) return;
      finished = true;
      atlasReady = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onSkip);
      canvas.removeEventListener('click', onSkip);
      releaseScrollLock();
      markSeen();
      root.classList.add('eye-loaded');
      canvas.style.display = 'none';
      canvas.style.pointerEvents = 'none';
      if (hintRef.current) hintRef.current.style.opacity = '0';
      onDoneRef.current?.();
    };

    const onSkip = () => {
      if (finished) return;
      // Fast-forward cleanly to dissolve reveal if user clicks/presses a key
      const nowT = ((performance.now() - startTs) / 1000) * SPEED + skipOffset;
      if (nowT < 6.15) {
        skipOffset += 6.15 - nowT;
      } else {
        finish();
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('keydown', onSkip);
    canvas.addEventListener('click', onSkip);

    const frame = (ts: number) => {
      if (finished) return;
      if (startTs === 0) startTs = ts;
      const t = ((ts - startTs) / 1000) * SPEED + skipOffset;
      const st = sampleState(t);

      if (st.reveal && !revealed) {
        revealed = true;
        root.classList.add('eye-loaded');
        if (hintRef.current) hintRef.current.style.opacity = '0';
      }

      if (st.done) {
        finish();
        return;
      }

      // Everything below only draws pixels to a throwaway canvas; if any of it ever throws
      // (a bad font metric, a transient canvas error, etc.) we must still call finish() so the
      // scroll lock and `eye-loaded` class don't get stuck forever — better to skip straight to
      // the end state than to freeze the whole app on a dead animation frame.
      try {
        drawFrame(t, st);
      } catch (err) {
        console.error('DatumEyeLoader: intro animation frame failed, skipping to end', err);
        finish();
        return;
      }

      rafId = window.requestAnimationFrame(frame);
    };

    const drawFrame = (t: number, st: ReturnType<typeof sampleState>) => {
      // Draw background with pixel dissolve slices
      ctx.clearRect(0, 0, w, h);

      const d = st.dissolve;
      if (d <= 0.001) {
        ctx.fillStyle = BG_HEX;
        ctx.fillRect(0, 0, w, h);
      } else {
        // Draw falling dissolve blocks so the monumental DATUM hero shines through
        ctx.fillStyle = BG_HEX;
        const blockCols = Math.ceil(cols / 2);
        const blockRows = Math.ceil(rows / 2);
        const bw = CW * 2;
        const bh = CH * 2;
        for (let br = 0; br < blockRows; br++) {
          for (let bc = 0; bc < blockCols; bc++) {
            const thresh = hash2(bc * 1.13, br * 1.71) * 0.72 + (1 - br / blockRows) * 0.28;
            if (d < thresh) {
              ctx.fillRect(ox + bc * bw, oy + br * bh, bw + 1, bh + 1);
            } else if (d < thresh + 0.14) {
              const fall = ((d - thresh) / 0.14) * 32;
              ctx.globalAlpha = 1 - (d - thresh) / 0.14;
              ctx.fillStyle = hash2(bc, br) > 0.78 ? ACCENT_HEX : BG_HEX;
              ctx.fillRect(ox + bc * bw, oy + br * bh + fall, bw + 1, bh + 1);
              ctx.fillStyle = BG_HEX;
              ctx.globalAlpha = 1;
            }
          }
        }
      }

      // Compute eye viewport scaling (centered, aspect-corrected)
      const aspect = (cols * CW) / Math.max(1, rows * CH);
      const scaleX = (aspect > 1.45 ? 1.45 : aspect) * 0.56 * st.zoom;
      const scaleY = scaleX * 1.0;

      // Subtle glitch row offsets on transition beats
      const glitchSlices = st.glitch
        ? [
            { y: Math.floor(rows * (0.28 + Math.sin(t * 91) * 0.1)), h: 3, dx: Math.round(Math.sin(t * 140) * 6) },
            { y: Math.floor(rows * (0.52 + Math.cos(t * 73) * 0.12)), h: 4, dx: Math.round(Math.cos(t * 110) * 8) },
            { y: Math.floor(rows * (0.71 + Math.sin(t * 67) * 0.08)), h: 2, dx: Math.round(Math.sin(t * 95) * 5) },
          ]
        : null;

      // Draw ASCII eye/star matrix
      const maxChars = CHARS.length - 1;
      for (let r = 0; r < rows; r++) {
        let rowShift = 0;
        if (glitchSlices) {
          for (const sl of glitchSlices) {
            if (r >= sl.y && r < sl.y + sl.h) {
              rowShift = sl.dx;
              break;
            }
          }
        }

        const ny = ((r + 0.5) / rows - 0.5) * (1 / scaleY) * (rows * CH) / Math.max(1, cols * CW) * 1.7;

        for (let c = 0; c < cols; c++) {
          if (d > 0.001) {
            const thresh = hash2(c * 0.71, r * 0.89) * 0.65 + (1 - r / rows) * 0.35;
            if (d > thresh) continue;
          }

          const nx = ((c + 0.5) / cols - 0.5) * (1 / scaleX) * 1.45;
          if (Math.abs(nx) > 1.25 || Math.abs(ny) > 0.95) continue;

          const [val, warm] = shadeEye(nx, ny, t, st);
          if (val < 0.045) continue;

          const chIdx = Math.min(maxChars, Math.max(1, Math.floor(val * maxChars)));
          const colorStep = Math.min(15, Math.max(0, Math.floor(val * 15)));
          const rampRow = warm > 0.5 ? 16 + colorStep : colorStep;

          const drawX = ox + (c + rowShift) * CW;
          const drawY = oy + r * CH;
          ctx.drawImage(
            atlas,
            chIdx * CW,
            rampRow * CH,
            CW,
            CH,
            drawX,
            drawY,
            CW,
            CH
          );
        }
      }

      // Clean minimal progress bar & DATUM boot line during intro (fades out on dissolve)
      if (d < 0.35) {
        const uiAlpha = 1 - d / 0.35;
        ctx.save();
        ctx.globalAlpha = uiAlpha;
        const barW = Math.min(340, w * 0.64);
        const barX = (w - barW) * 0.5;
        const barY = h - 46;

        ctx.fillStyle = 'rgba(242, 242, 240, 0.12)';
        ctx.fillRect(barX, barY, barW, 2);

        ctx.fillStyle = ACCENT_HEX;
        ctx.fillRect(barX, barY, barW * st.progress, 2);

        ctx.font = `500 11px ${monoFont}`;
        ctx.fillStyle = 'rgba(242, 242, 240, 0.72)';
        ctx.textAlign = 'left';
        ctx.fillText('DATUM · PLAN / CANARY / ATLAS', barX, barY - 10);

        ctx.textAlign = 'right';
        ctx.fillStyle = ACCENT_HEX;
        ctx.fillText(`${String(Math.round(st.progress * 100)).padStart(3, '0')}%`, barX + barW, barY - 10);
        ctx.restore();
      }
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      finished = true;
      atlasReady = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onSkip);
      canvas.removeEventListener('click', onSkip);
      releaseScrollLock(); // no-op if finish() already released it; guarded against double-release
    };
  }, [replayToken]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-[9999] hidden cursor-pointer"
      />
      <span
        ref={hintRef}
        aria-hidden="true"
        className="fixed bottom-3 right-4 z-[10000] pointer-events-none font-mono text-[10px] tracking-[0.14em] uppercase text-[#f2f2f0]/45 opacity-0 transition-opacity duration-200"
      >
        Click o tecla para saltar
      </span>
    </>
  );
}
