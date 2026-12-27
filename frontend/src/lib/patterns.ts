/** Pola frame digambar sendiri dengan Canvas 2D (tanpa gambar eksternal). */

type Ctx = CanvasRenderingContext2D;

export interface PatternColors {
  ink: string;
  bg: string;
  scale: number;
}

function heartPath(ctx: Ctx, cx: number, cy: number, size: number): void {
  const s = size / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.9);
  ctx.bezierCurveTo(cx - s * 1.5, cy - s * 0.35, cx - s * 0.55, cy - s * 1.35, cx, cy - s * 0.5);
  ctx.bezierCurveTo(cx + s * 0.55, cy - s * 1.35, cx + s * 1.5, cy - s * 0.35, cx, cy + s * 0.9);
  ctx.closePath();
}

function starPath(ctx: Ctx, cx: number, cy: number, r: number, points = 5): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (Math.PI / points) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function fillBackground(ctx: Ctx, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
}

function grid(w: number, h: number, step: number, draw: (x: number, y: number, i: number, j: number) => void): void {
  let i = 0;
  for (let y = step / 2; y < h + step; y += step) {
    let j = 0;
    for (let x = step / 2; x < w + step; x += step) {
      draw(x, y, i, j);
      j += 1;
    }
    i += 1;
  }
}

/** Deterministis pseudo-random supaya pola stabil antar render. */
function seeded(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

export function drawPattern(ctx: Ctx, key: string, w: number, h: number, colors: PatternColors): void {
  const scale = Math.max(0.4, colors.scale / 100);
  const unit = Math.max(18, Math.min(w, h) / 12) * scale;
  fillBackground(ctx, w, h, colors.bg);
  ctx.save();
  ctx.fillStyle = colors.ink;
  ctx.strokeStyle = colors.ink;

  switch (key) {
    case 'polka': {
      grid(w, h, unit * 1.4, (x, y, i, j) => {
        const r = ((i + j) % 2 === 0 ? 0.19 : 0.12) * unit;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 'hearts': {
      grid(w, h, unit * 1.5, (x, y, i, j) => {
        ctx.globalAlpha = (i + j) % 2 === 0 ? 0.8 : 0.5;
        heartPath(ctx, x, y, unit * 0.62);
        ctx.fill();
      });
      break;
    }
    case 'stars': {
      grid(w, h, unit * 1.6, (x, y, i, j) => {
        ctx.globalAlpha = (i + j) % 3 === 0 ? 0.9 : 0.55;
        starPath(ctx, x, y, unit * 0.34);
        ctx.fill();
      });
      break;
    }
    case 'checker': {
      const step = unit * 0.9;
      let row = 0;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          if ((Math.round(x / step) + row) % 2 === 0) {
            ctx.globalAlpha = 0.85;
            ctx.fillRect(x, y, step, step);
          }
        }
        row += 1;
      }
      break;
    }
    case 'gingham': {
      const step = unit * 0.75;
      ctx.globalAlpha = 0.32;
      for (let x = 0; x < w; x += step * 2) ctx.fillRect(x, 0, step, h);
      for (let y = 0; y < h; y += step * 2) ctx.fillRect(0, y, w, step);
      ctx.globalAlpha = 0.5;
      for (let x = 0; x < w; x += step * 2) {
        for (let y = 0; y < h; y += step * 2) ctx.fillRect(x, y, step, step);
      }
      break;
    }
    case 'sakura': {
      grid(w, h, unit * 2.1, (x, y, i, j) => {
        ctx.globalAlpha = (i + j) % 2 === 0 ? 0.8 : 0.45;
        for (let p = 0; p < 5; p += 1) {
          const angle = (Math.PI * 2 * p) / 5;
          ctx.beginPath();
          ctx.ellipse(
            x + Math.cos(angle) * unit * 0.22,
            y + Math.sin(angle) * unit * 0.22,
            unit * 0.2,
            unit * 0.13,
            angle,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      });
      break;
    }
    case 'paw': {
      grid(w, h, unit * 1.8, (x, y, i, j) => {
        ctx.globalAlpha = (i + j) % 2 === 0 ? 0.7 : 0.4;
        ctx.beginPath();
        ctx.ellipse(x, y + unit * 0.1, unit * 0.2, unit * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        for (const [dx, dy] of [
          [-0.22, -0.16],
          [0, -0.24],
          [0.22, -0.16],
        ]) {
          ctx.beginPath();
          ctx.ellipse(x + dx * unit, y + dy * unit, unit * 0.075, unit * 0.09, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      break;
    }
    case 'wedding': {
      ctx.globalAlpha = 0.5;
      for (let x = unit; x < w; x += unit * 2) {
        for (let y = unit; y < h; y += unit * 2) {
          ctx.beginPath();
          ctx.arc(x, y, unit * 0.16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x + unit, y + unit, unit * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'graduation': {
      ctx.globalAlpha = 0.55;
      grid(w, h, unit * 2.2, (x, y) => {
        ctx.beginPath();
        ctx.moveTo(x, y - unit * 0.16);
        ctx.lineTo(x + unit * 0.3, y);
        ctx.lineTo(x, y + unit * 0.16);
        ctx.lineTo(x - unit * 0.3, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(x - unit * 0.02, y, unit * 0.04, unit * 0.24);
      });
      break;
    }
    case 'birthday': {
      const random = seeded(11);
      grid(w, h, unit * 1.7, (x, y) => {
        ctx.globalAlpha = 0.65;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(random() * Math.PI);
        ctx.fillRect(-unit * 0.16, -unit * 0.03, unit * 0.32, unit * 0.06);
        ctx.fillRect(-unit * 0.03, -unit * 0.16, unit * 0.06, unit * 0.32);
        ctx.restore();
      });
      break;
    }
    case 'christmas': {
      grid(w, h, unit * 1.9, (x, y, i, j) => {
        ctx.globalAlpha = 0.75;
        if ((i + j) % 3 === 0) {
          ctx.beginPath();
          ctx.moveTo(x, y - unit * 0.26);
          ctx.lineTo(x + unit * 0.2, y + unit * 0.14);
          ctx.lineTo(x - unit * 0.2, y + unit * 0.14);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, unit * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      break;
    }
    case 'halloween': {
      grid(w, h, unit * 2, (x, y) => {
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.arc(x, y, unit * 0.26, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = colors.bg;
        ctx.beginPath();
        ctx.arc(x - unit * 0.1, y - unit * 0.08, unit * 0.055, 0, Math.PI * 2);
        ctx.arc(x + unit * 0.1, y - unit * 0.08, unit * 0.055, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.ink;
      });
      break;
    }
    case 'ramadan': {
      ctx.globalAlpha = 0.5;
      for (let x = 0; x < w; x += unit * 1.8) {
        for (let y = 0; y < h; y += unit * 1.8) {
          ctx.beginPath();
          ctx.arc(x, y, unit * 0.26, Math.PI * 0.25, Math.PI * 1.75);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 0.7;
      grid(w, h, unit * 2.6, (x, y) => {
        ctx.beginPath();
        ctx.arc(x + unit * 0.18, y, unit * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.bg;
        ctx.beginPath();
        ctx.arc(x + unit * 0.26, y - unit * 0.05, unit * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colors.ink;
      });
      break;
    }
    case 'eid': {
      ctx.globalAlpha = 0.5;
      grid(w, h, unit * 2.4, (x, y, i, j) => {
        ctx.beginPath();
        if ((i + j) % 2 === 0) {
          ctx.moveTo(x, y - unit * 0.26);
          ctx.quadraticCurveTo(x + unit * 0.3, y, x, y + unit * 0.26);
          ctx.quadraticCurveTo(x - unit * 0.3, y, x, y - unit * 0.26);
        } else {
          ctx.arc(x, y, unit * 0.14, 0, Math.PI * 2);
        }
        ctx.fill();
      });
      break;
    }
    case 'valentine': {
      grid(w, h, unit * 1.55, (x, y, i, j) => {
        ctx.globalAlpha = (i + j) % 2 === 0 ? 0.85 : 0.45;
        heartPath(ctx, x, y, unit * 0.55);
        ctx.fill();
      });
      break;
    }
    case 'y2k': {
      const random = seeded(29);
      grid(w, h, unit * 1.7, (x, y) => {
        ctx.globalAlpha = 0.55 + random() * 0.35;
        starPath(ctx, x, y, unit * (0.18 + random() * 0.18), 4);
        ctx.fill();
      });
      break;
    }
    case 'filmstrip': {
      const holeH = unit * 0.42;
      const holeW = unit * 0.3;
      ctx.globalAlpha = 0.9;
      for (let y = holeH * 0.6; y < h; y += holeH * 1.7) {
        for (let x = unit * 0.22; x < w; x += holeW * 1.7) {
          if (x > w * 0.16 && x < w * 0.84) continue;
          ctx.fillStyle = colors.ink;
          ctx.beginPath();
          ctx.roundRect(x, y, holeW, holeH, holeH * 0.22);
          ctx.fill();
        }
      }
      break;
    }
    case 'cherry': {
      const random = seeded(41);
      grid(w, h, unit * 1.9, (x, y) => {
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        ctx.arc(x, y, unit * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + unit * 0.3, y + unit * 0.2, unit * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.lineWidth = Math.max(1.5, unit * 0.03);
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + unit * 0.16, y - unit * 0.34, x + unit * 0.42, y - unit * 0.3);
        ctx.stroke();
        ctx.globalAlpha = 0.4 + random() * 0.2;
      });
      break;
    }
    case 'coquette': {
      ctx.globalAlpha = 0.5;
      grid(w, h, unit * 2.4, (x, y) => {
        ctx.beginPath();
        ctx.ellipse(x, y, unit * 0.2, unit * 0.09, -0.6, 0, Math.PI * 2);
        ctx.ellipse(x + unit * 0.26, y + unit * 0.12, unit * 0.2, unit * 0.09, 0.6, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 'ribbon': {
      ctx.globalAlpha = 0.45;
      for (let y = unit * 0.9; y < h; y += unit * 1.6) {
        for (let x = unit * 0.9; x < w; x += unit * 2.2) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + unit * 0.5, y - unit * 0.22);
          ctx.lineTo(x + unit * 0.5, y + unit * 0.22);
          ctx.closePath();
          ctx.moveTo(x + unit * 0.5, y);
          ctx.lineTo(x + unit, y - unit * 0.22);
          ctx.lineTo(x + unit, y + unit * 0.22);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }
    case 'tornpaper': {
      const random = seeded(53);
      ctx.globalAlpha = 0.35;
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        const baseY = ((i + 0.5) / 5) * h;
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= w; x += w / 12) {
          ctx.lineTo(x, baseY + (random() - 0.5) * unit * 0.4);
        }
        ctx.lineTo(w, baseY + unit * 0.12);
        ctx.lineTo(0, baseY + unit * 0.12);
        ctx.closePath();
        ctx.fillStyle = colors.ink;
        ctx.fill();
      }
      break;
    }
    case 'denim': {
      ctx.globalAlpha = 0.28;
      for (let x = -h; x < w; x += unit * 0.5) {
        ctx.beginPath();
        ctx.lineWidth = Math.max(1, unit * 0.02);
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.16;
      for (let x = 0; x < w; x += unit * 0.35) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x - h, h);
        ctx.stroke();
      }
      break;
    }
    case 'wood': {
      ctx.globalAlpha = 0.22;
      for (let i = 0; i < 14; i += 1) {
        ctx.beginPath();
        ctx.lineWidth = Math.max(1.4, unit * 0.05);
        const y = (i / 14) * h + unit * 0.2;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.3, y - unit * 0.4, w * 0.6, y + unit * 0.5, w, y - unit * 0.1);
        ctx.stroke();
      }
      break;
    }
    case 'marble': {
      const random = seeded(67);
      ctx.globalAlpha = 0.22;
      for (let i = 0; i < 9; i += 1) {
        ctx.beginPath();
        ctx.lineWidth = Math.max(1.2, unit * 0.05);
        const y = random() * h;
        ctx.moveTo(0, y);
        for (let x = 0; x < w; x += w / 6) {
          ctx.quadraticCurveTo(x + w / 12, y + (random() - 0.5) * unit, x + w / 6, y + (random() - 0.5) * unit);
        }
        ctx.stroke();
      }
      break;
    }
    case 'confetti': {
      const random = seeded(73);
      const colors2 = ['#E9827A', '#F2B33D', '#7BC4A4', '#8AA9E8', '#3B2A23'];
      for (let i = 0; i < Math.max(60, Math.round((w * h) / (unit * unit * 1.4))); i += 1) {
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = colors2[Math.floor(random() * colors2.length)];
        ctx.save();
        ctx.translate(random() * w, random() * h);
        ctx.rotate(random() * Math.PI);
        const size = unit * (0.06 + random() * 0.08);
        ctx.fillRect(-size, -size / 2.4, size * 2, size / 1.2);
        ctx.restore();
      }
      break;
    }
    default: {
      grid(w, h, unit * 1.4, (x, y) => {
        ctx.globalAlpha = 0.25;
        ctx.beginPath();
        ctx.arc(x, y, unit * 0.1, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export const PATTERN_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'polka', label: 'Polka dots' },
  { key: 'hearts', label: 'Hati' },
  { key: 'stars', label: 'Bintang' },
  { key: 'checker', label: 'Papan catur' },
  { key: 'gingham', label: 'Gingham' },
  { key: 'sakura', label: 'Sakura' },
  { key: 'paw', label: 'Jejak kucing' },
  { key: 'wedding', label: 'Pernikahan' },
  { key: 'graduation', label: 'Wisuda' },
  { key: 'birthday', label: 'Ulang tahun' },
  { key: 'christmas', label: 'Natal' },
  { key: 'halloween', label: 'Halloween' },
  { key: 'ramadan', label: 'Ramadan' },
  { key: 'eid', label: 'Idulfitri' },
  { key: 'valentine', label: 'Valentine' },
  { key: 'y2k', label: 'Y2K' },
  { key: 'filmstrip', label: 'Film strip' },
  { key: 'cherry', label: 'Ceri' },
  { key: 'coquette', label: 'Coquette' },
  { key: 'ribbon', label: 'Pita' },
  { key: 'tornpaper', label: 'Kertas sobek' },
  { key: 'denim', label: 'Denim' },
  { key: 'wood', label: 'Kayu' },
  { key: 'marble', label: 'Marmer' },
  { key: 'confetti', label: 'Confetti' },
];
