/**
 * Fathalla Market Kiosk — Clean Deterministic QR Matrix SVG/Canvas Renderer
 *
 * Generates a sharp, high-contrast QR-structured visual matrix (25x25 Version-2 layout)
 * with authentic finder patterns, alignment square, timing lines, and payload-seeded modules
 * representing the customer's Wayfinding List ID & stop sequence (zero external dependencies).
 */

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function renderQRToCanvas(canvas, payloadString, options = {}) {
  const size = options.size || 168;
  const fg = options.foreground || '#0F172A';
  const bg = options.background || '#FFFFFF';
  const accent = options.accent || '#EA580C';

  const gridCount = 25; // QR Version 2 (25x25 modules)
  const quietZone = 2;
  const totalModules = gridCount + quietZone * 2;

  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const matrix = Array.from({ length: gridCount }, () => Array(gridCount).fill(null));
  const reserved = Array.from({ length: gridCount }, () => Array(gridCount).fill(false));

  // Helper to stamp a 7x7 QR Finder Pattern + 1-cell white separator
  const placeFinder = (ox, oy) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        if (x < 0 || x >= gridCount || y < 0 || y >= gridCount) continue;
        reserved[y][x] = true;
        if (dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6) {
          const isOuter = dx === 0 || dx === 6 || dy === 0 || dy === 6;
          const isInner = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          matrix[y][x] = isOuter || isInner ? 1 : 0;
        } else {
          matrix[y][x] = 0;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(gridCount - 7, 0);
  placeFinder(0, gridCount - 7);

  // 5x5 Alignment Pattern at (16, 16)
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = 18 + dx;
      const y = 18 + dy;
      reserved[y][x] = true;
      const isBorder = Math.abs(dx) === 2 || Math.abs(dy) === 2;
      const isCenter = dx === 0 && dy === 0;
      matrix[y][x] = isBorder || isCenter ? 1 : 0;
    }
  }

  // Timing Patterns on row 6 & col 6
  for (let i = 8; i < gridCount - 8; i++) {
    reserved[6][i] = true;
    matrix[6][i] = i % 2 === 0 ? 1 : 0;
    reserved[i][6] = true;
    matrix[i][6] = i % 2 === 0 ? 1 : 0;
  }

  // Deterministically fill data modules from payloadString bytes & PRNG
  let state = hashSeed(payloadString || 'FATHALLA-KIOSK');
  const nextBit = (idx) => {
    const charCode = payloadString.charCodeAt(idx % payloadString.length) || 65;
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) ^ charCode) & 1;
  };

  let bitIdx = 0;
  for (let y = 0; y < gridCount; y++) {
    for (let x = 0; x < gridCount; x++) {
      if (!reserved[y][x]) {
        matrix[y][x] = nextBit(bitIdx++);
      }
    }
  }

  const modPx = size / totalModules;

  for (let y = 0; y < gridCount; y++) {
    for (let x = 0; x < gridCount; x++) {
      if (!matrix[y][x]) continue;

      const isFinderCore =
        (x >= 2 && x <= 4 && y >= 2 && y <= 4) ||
        (x >= gridCount - 5 && x <= gridCount - 3 && y >= 2 && y <= 4) ||
        (x >= 2 && x <= 4 && y >= gridCount - 5 && y <= gridCount - 3);

      ctx.fillStyle = isFinderCore ? accent : fg;
      const px = (x + quietZone) * modPx;
      const py = (y + quietZone) * modPx;
      ctx.beginPath();
      ctx.roundRect(px + 0.3, py + 0.3, modPx - 0.6, modPx - 0.6, modPx * 0.22);
      ctx.fill();
    }
  }
}
