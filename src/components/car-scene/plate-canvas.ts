import { plateBand, plateText } from "@/lib/plate-font";

// Plates are drawn at 2 px per mm: 520 × 111 mm.
export const PLATE_W = 1040;
export const PLATE_H = 222;

const ease = (t: number) => 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 4);

const colours = {
  rear: "#f7c600",
  front: "#f1f1ec",
  ink: "#0b0b0b",
  band: "#0b3b9c",
};

let family = "";

/** The family name next/font gave UKNumberPlate, loaded and ready for canvas drawing. */
export async function loadPlateFont() {
  if (family) return family;
  const value = getComputedStyle(document.documentElement).getPropertyValue("--font-plate-face").trim();
  family = value || "sans-serif";
  try {
    await document.fonts.load(`100px ${family}`, "AB12 CDE");
  } catch {
    // Fall back to whatever the browser has; the plate still reads.
  }
  return family;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Lay out each character's x position, matching the DOM plate (src/components/plate.tsx). */
function layout(ctx: CanvasRenderingContext2D, registration: string) {
  const t = plateText(registration, { width: PLATE_W, band: true });
  ctx.font = `${t.fontSize}px ${family}`;
  const chars = [...t.text];
  const advances = chars.map((c) => ctx.measureText(c).width + t.letterSpacing + (c === " " ? t.wordSpacing : 0));
  const boxWidth = advances.reduce((a, b) => a + b, 0);
  const bandW = PLATE_W * plateBand;
  let x = bandW + (PLATE_W - bandW - boxWidth) / 2 + t.offset;
  const xs = advances.map((a) => {
    const at = x;
    x += a;
    return at;
  });
  // Line box is symmetric around the capitals (cap height 1400 of 2048 units).
  const baseline = PLATE_H / 2 + (t.fontSize * 1400) / 2048 / 2;
  return { chars, xs, fontSize: t.fontSize, baseline };
}

/**
 * Draw a plate. While `progress` runs 0 → 1, the characters of `from` roll up and out
 * and those of `to` roll in from below, one after another.
 */
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  { to, from, progress = 1, variant = "rear" }: { to: string; from?: string; progress?: number; variant?: "rear" | "front" },
) {
  const W = PLATE_W;
  const H = PLATE_H;
  ctx.clearRect(0, 0, W, H);

  // Plate face with a gentle vertical sheen, like acrylic.
  roundRect(ctx, 0, 0, W, H, W * 0.024);
  const face = ctx.createLinearGradient(0, 0, 0, H);
  const base = colours[variant];
  face.addColorStop(0, base);
  face.addColorStop(1, variant === "rear" ? "#e8b800" : "#e2e2dc");
  ctx.fillStyle = face;
  ctx.fill();

  // Blue UK band.
  ctx.save();
  ctx.clip();
  const bandW = W * plateBand;
  ctx.fillStyle = colours.band;
  ctx.fillRect(0, 0, bandW, H);
  ctx.fillStyle = "#fff";
  ctx.font = `bold ${W * 0.036}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("UK", bandW / 2, H - W * 0.022);
  ctx.restore();

  // Registration, clipped to the area inside the border.
  ctx.save();
  ctx.beginPath();
  ctx.rect(bandW, W * 0.012, W - bandW, H - W * 0.024);
  ctx.clip();
  ctx.fillStyle = colours.ink;
  ctx.textAlign = "left";
  const stagger = 0.06;

  const drawSet = (text: string, dir: "in" | "out") => {
    const { chars, xs, fontSize, baseline } = layout(ctx, text);
    const span = 1 - stagger * (chars.length - 1);
    chars.forEach((char, i) => {
      if (char === " ") return;
      const local = ease((progress - i * stagger) / Math.max(span, 0.3));
      const shift = dir === "in" ? (1 - local) * H * 0.7 : -local * H * 0.7;
      const alpha = dir === "in" ? local : 1 - local;
      if (alpha <= 0.01) return;
      ctx.globalAlpha = alpha;
      ctx.font = `${fontSize}px ${family}`;
      ctx.fillText(char, xs[i], baseline + shift);
    });
    ctx.globalAlpha = 1;
  };

  if (from && progress < 1) drawSet(from, "out");
  drawSet(to, "in");
  ctx.restore();

  // Inset border.
  const inset = W * 0.009;
  roundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, W * 0.018);
  ctx.lineWidth = W * 0.003;
  ctx.strokeStyle = "rgba(11,11,11,0.8)";
  ctx.stroke();
}
