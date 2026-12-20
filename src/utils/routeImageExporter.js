/**
 * Fathalla Market Kiosk — High-Resolution Offline 2D Schematic Route Image Exporter
 * ("صورة المسار النهائي" — HTML5 2D Canvas Blueprint PNG Renderer)
 *
 * Generates a crystal-clear, phone-friendly portrait blueprint (1080 × 1920+ px)
 * requiring ZERO internet for the shopper after photographing or saving:
 *   1. Header: "فتح الله - مسار التسوق الأسرع", branch, date/time, stops, distance & time
 *      (plus estimated EGP total ONLY when in Cart Mode).
 *   2. Clear Start Marker ("البداية: المدخل") + End Marker ("الكاشير" when in Cart Mode).
 *   3. Top-Down 2D Floor Schematic(s): F1 blueprint, and F2 stacked underneath whenever
 *      any item is on F2, linked by a bold visual connector ("⬆ اصعد للدور التاني من السلم الكهربائي").
 *   4. Fastest Path Polyline along actual walkways with directional arrowheads & numbered pins (1..N).
 *   5. Ordered RTL Stop Legend / Checklist matching map pins (omits qty/prices in Route-Only Mode).
 *   6. Offline plain-text QR code + footer note: "صوّر هذه الشاشة للاحتفاظ بالمسار بدون إنترنت".
 */

import { STORE_CONFIG, BAY_REGISTRY, CASHIER_ROUTE_COLOR } from '../data/storeLayout.js';
import { renderQRToCanvas } from './qrGenerator.js';

/**
 * Renders the complete 2D schematic route image onto an offscreen canvas and returns
 * `{ canvas, dataUrl, width, height }`.
 *
 * @param {Object} routeData - output from buildOptimalShoppingRoute()
 * @param {Object} [opts]
 * @param {'light'|'dark'} [opts.style='light'] - defaults to 'light' high-contrast for camera readability
 * @param {string} [opts.listId]
 * @param {Date} [opts.timestamp]
 */
export async function generateRouteBlueprintImage(routeData, opts = {}) {
  // Ensure Cairo & Tajawal web fonts are ready so Arabic RTL canvas typography is razor-sharp
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch (_) {
      // Proceed with fallback system Arabic fonts if offline
    }
  }

  const isDark = opts.style === 'dark';
  const isCartMode = routeData.appMode === 'cart';
  const now = opts.timestamp || new Date();
  const listId =
    opts.listId ||
    `FM-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}-${
      100 + ((routeData.orderedItems.length * 37) % 899)
    }`;

  const palette = isDark
    ? {
        pageBg: '#0B1120',
        cardBg: '#111827',
        mapBg: '#0F172A',
        walkwayBg: '#162033',
        border: '#334155',
        borderStrong: '#475569',
        textPrimary: '#F8FAFC',
        textSecondary: '#CBD5E1',
        textMuted: '#94A3B8',
        headerBg: '#0F172A',
        headerAccent: '#EA580C',
        bayFill: '#1E293B',
        bayStroke: '#475569',
        routeHalo: '#0B1120',
        routePrimary: '#10B981',
        routeArrow: '#ECFDF5',
        routeReturn: '#F59E0B',
        startBg: '#059669',
        checkoutBg: '#EA580C',
        transferBg: '#1E3A8A',
        transferBorder: '#3B82F6',
        transferText: '#DBEAFE',
        rowAlt: '#172033',
        locBadgeBg: '#1E293B',
        locBadgeBorder: '#F97316',
        locBadgeText: '#FDBA74',
      }
    : {
        pageBg: '#F8FAFC',
        cardBg: '#FFFFFF',
        mapBg: '#F1F5F9',
        walkwayBg: '#FFFFFF',
        border: '#CBD5E1',
        borderStrong: '#94A3B8',
        textPrimary: '#0F172A',
        textSecondary: '#334155',
        textMuted: '#64748B',
        headerBg: '#0F172A',
        headerAccent: '#EA580C',
        bayFill: '#E2E8F0',
        bayStroke: '#94A3B8',
        routeHalo: '#FFFFFF',
        routePrimary: '#059669',
        routeArrow: '#FFFFFF',
        routeReturn: '#D97706',
        startBg: '#059669',
        checkoutBg: '#EA580C',
        transferBg: '#EFF6FF',
        transferBorder: '#2563EB',
        transferText: '#1E3A8A',
        rowAlt: '#F8FAFC',
        locBadgeBg: '#FFF7ED',
        locBadgeBorder: '#EA580C',
        locBadgeText: '#9A3412',
      };

  const W = 1080;
  const PAD = 36;
  const INNER_W = W - PAD * 2;

  // Dynamic layout heights (minimum 1920px 9:16 portrait; grows cleanly if many items)
  const headerH = 212;
  const singleMapH = routeData.requiresF2 ? 430 : 650;
  const transferConnectorH = routeData.requiresF2 ? 68 : 0;
  const mapsTotalH = routeData.requiresF2
    ? singleMapH * 2 + transferConnectorH + 16
    : singleMapH;

  // Checklist rows count (items + inline floor transfer row if F2)
  const checklistItems = routeData.orderedItems || [];
  const transferRowsCount = routeData.verticalTransfers?.length || 0;
  const rowH = 58;
  const tableHeaderH = 62;
  const tableH = tableHeaderH + checklistItems.length * rowH + transferRowsCount * 48 + 20;
  const footerH = 196;

  const calculatedH = PAD + headerH + 22 + mapsTotalH + 24 + tableH + 22 + footerH + PAD;
  const H = Math.max(1920, calculatedH);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background fill
  ctx.fillStyle = palette.pageBg;
  ctx.fillRect(0, 0, W, H);

  // =========================================================================
  // 1. HEADER BLOCK ("فتح الله - مسار التسوق الأسرع")
  // =========================================================================
  let cursorY = PAD;

  ctx.fillStyle = palette.headerBg;
  roundRect(ctx, PAD, cursorY, INNER_W, headerH, 24);
  ctx.fill();

  // Top orange brand bar
  ctx.fillStyle = palette.headerAccent;
  roundRect(ctx, PAD, cursorY, INNER_W, 12, [24, 24, 0, 0]);
  ctx.fill();

  // Brand emblem box on right (RTL)
  const logoSize = 86;
  const logoX = W - PAD - 28 - logoSize;
  const logoY = cursorY + 28;
  ctx.fillStyle = '#EA580C';
  roundRect(ctx, logoX, logoY, logoSize, logoSize, 18);
  ctx.fill();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px "Cairo", "Tajawal", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('فتح الله', logoX + logoSize / 2, logoY + logoSize / 2);

  // Title & Branch/Date
  const titleRightX = logoX - 20;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 36px "Cairo", "Tajawal", sans-serif';
  ctx.fillText('فتح الله - مسار التسوق الأسرع', titleRightX, cursorY + 52);

  const dateStr = now.toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  });

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 21px "Tajawal", "Cairo", sans-serif';
  ctx.fillText(
    `${STORE_CONFIG.branchNameAr}  ·  ${dateStr} - ${timeStr}`,
    titleRightX,
    cursorY + 94
  );

  // Mode Tag Pill on Top-Left
  const modeTagText = isCartMode ? 'وضع سلة التسوق' : 'وضع المسار السريع';
  ctx.fillStyle = isCartMode ? '#EA580C' : '#059669';
  roundRect(ctx, PAD + 26, cursorY + 30, 195, 42, 21);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 19px "Cairo", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(modeTagText, PAD + 26 + 97.5, cursorY + 52);

  // Bottom Stats Strip inside Header
  const statsY = cursorY + 136;
  const statsChips = [
    {
      label: `📍 المحطات: ${routeData.stops.length} (${routeData.orderedItems.length} صنف)`,
      bg: 'rgba(16, 185, 129, 0.2)',
      color: '#6EE7B7',
    },
    {
      label: `🚶 المسافة والوقت: ~${routeData.totalDistanceMeters} متر (${routeData.estimatedMinutes} دقائق)`,
      bg: 'rgba(56, 189, 248, 0.18)',
      color: '#BAE6FD',
    },
  ];

  if (isCartMode) {
    statsChips.push({
      label: `💰 الإجمالي التقديري: ${routeData.estimatedTotalEGP.toLocaleString('ar-EG')} ج.م`,
      bg: 'rgba(249, 115, 22, 0.24)',
      color: '#FDBA74',
    });
  } else {
    statsChips.push({
      label: routeData.requiresF2 ? '🏢 يشمل: الدور الأرضي F1 + الدور التاني F2' : '🏢 الدور الأرضي (F1)',
      bg: 'rgba(148, 163, 184, 0.2)',
      color: '#E2E8F0',
    });
  }

  const chipGap = 14;
  const chipW = (INNER_W - 52 - chipGap * (statsChips.length - 1)) / statsChips.length;
  statsChips.forEach((ch, idx) => {
    // RTL right-to-left placement
    const cx = W - PAD - 26 - chipW * (idx + 1) - chipGap * idx;
    ctx.fillStyle = ch.bg;
    roundRect(ctx, cx, statsY, chipW, 52, 14);
    ctx.fill();

    ctx.fillStyle = ch.color;
    ctx.font = '800 20px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ch.label, cx + chipW / 2, statsY + 27);
  });
  ctx.restore();

  cursorY += headerH + 22;

  // =========================================================================
  // 2 & 3 & 4. TOP-DOWN FLOOR SCHEMATIC MAP(S) + START/END + FASTEST PATH
  // =========================================================================
  drawFloorBlueprintPanel(ctx, {
    floorId: 'F1',
    x: PAD,
    y: cursorY,
    w: INNER_W,
    h: singleMapH,
    routeData,
    palette,
    isCartMode,
  });

  cursorY += singleMapH;

  if (routeData.requiresF2) {
    // Visual Vertical Transfer Connector Banner between F1 and F2 Maps
    const upTr = routeData.verticalTransfers.find((t) => t.direction === 'up');
    const bannerLabel = upTr ? upTr.bannerAr : '⬆ اصعد للدور التاني من السلم الكهربائي';

    const connY = cursorY + 8;
    const connH = transferConnectorH - 8;

    ctx.fillStyle = palette.transferBg;
    ctx.strokeStyle = palette.transferBorder;
    ctx.lineWidth = 2.5;
    roundRect(ctx, PAD + 60, connY, INNER_W - 120, connH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.fillStyle = palette.transferText;
    ctx.font = '800 23px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const extraReturn =
      isCartMode && routeData.includeCheckout
        ? '   ·   (ثم النزول للكاشير بالدور الأرضي بعد الانتهاء)'
        : '';
    ctx.fillText(`${bannerLabel}${extraReturn}`, W / 2, connY + connH / 2 + 1);
    ctx.restore();

    cursorY += transferConnectorH + 16;

    drawFloorBlueprintPanel(ctx, {
      floorId: 'F2',
      x: PAD,
      y: cursorY,
      w: INNER_W,
      h: singleMapH,
      routeData,
      palette,
      isCartMode,
    });

    cursorY += singleMapH;
  }

  cursorY += 24;

  // =========================================================================
  // 5. ORDERED STOP LEGEND / CHECKLIST TABLE
  // =========================================================================
  ctx.fillStyle = palette.cardBg;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  roundRect(ctx, PAD, cursorY, INNER_W, tableH, 20);
  ctx.fill();
  ctx.stroke();

  // Table Header Bar
  ctx.fillStyle = isDark ? '#1E293B' : '#0F172A';
  roundRect(ctx, PAD, cursorY, INNER_W, tableHeaderH, [20, 20, 0, 0]);
  ctx.fill();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px "Cairo", "Tajawal", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('ترتيب المحطات وأكواد الرفوف بالتفصيل', W - PAD - 24, cursorY + tableHeaderH / 2);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#A7F3D0';
  ctx.font = '700 19px "Cairo", sans-serif';
  ctx.fillText(
    isCartMode ? 'المدخل ← المحطات بالترتيب ← الكاشير' : 'البداية: المدخل ← نقاط المسار بالترتيب',
    PAD + 24,
    cursorY + tableHeaderH / 2
  );
  ctx.restore();

  let rowY = cursorY + tableHeaderH + 8;
  const upTransfer = routeData.verticalTransfers?.find((t) => t.direction === 'up');
  const downTransfer = routeData.verticalTransfers?.find((t) => t.direction === 'down');

  const drawTransferRow = (trText) => {
    ctx.fillStyle = palette.transferBg;
    roundRect(ctx, PAD + 16, rowY + 3, INNER_W - 32, 40, 10);
    ctx.fill();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.fillStyle = palette.transferText;
    ctx.font = '800 19px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(trText, W / 2, rowY + 23);
    ctx.restore();
    rowY += 48;
  };

  if (upTransfer && upTransfer.afterStopNumber === 0) {
    drawTransferRow(upTransfer.labelAr);
  }

  checklistItems.forEach((entry, idx) => {
    const p = entry.product;
    if (idx % 2 === 1) {
      ctx.fillStyle = palette.rowAlt;
      ctx.fillRect(PAD + 4, rowY, INNER_W - 8, rowH - 2);
    }

    // Stop Number Circle on Right (RTL)
    const circleR = 19;
    const circleX = W - PAD - 36;
    const circleY = rowY + rowH / 2;

    ctx.fillStyle = entry.routeColor || '#EA580C';
    ctx.beginPath();
    ctx.arc(circleX, circleY, circleR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 20px "IBM Plex Sans Arabic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(entry.stopNumber), circleX, circleY + 1);

    // Product Name (RTL right-aligned next to stop badge)
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 21px "IBM Plex Sans Arabic", sans-serif';
    const maxNameChars = isCartMode ? 36 : 44;
    const cleanName =
      p.nameAr.length > maxNameChars ? `${p.nameAr.slice(0, maxNameChars - 1)}…` : p.nameAr;
    ctx.fillText(cleanName, circleX - 30, circleY);

    // Left Side: Exact Shelf Location Pill (+ Qty & EGP ONLY in Cart Mode)
    const locText = p.fullLocationAr; // e.g. "F1 · ممر C3 · صف C05 · رف 3"
    ctx.font = '800 18px "Cairo", sans-serif';
    const locTextW = ctx.measureText(locText).width + 26;
    const locPillX = PAD + 20;
    const locPillY = circleY - 18;

    ctx.fillStyle = palette.locBadgeBg;
    ctx.strokeStyle = palette.locBadgeBorder;
    ctx.lineWidth = 1.6;
    roundRect(ctx, locPillX, locPillY, locTextW, 36, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.locBadgeText;
    ctx.textAlign = 'center';
    ctx.fillText(locText, locPillX + locTextW / 2, circleY + 1);

    if (isCartMode) {
      const qtyPriceStr = `${entry.quantity > 1 ? `${entry.quantity}× · ` : ''}${entry.lineTotalEGP} ج.م`;
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '800 19px "Cairo", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(qtyPriceStr, locPillX + locTextW + 14, circleY + 1);
    }
    ctx.restore();

    rowY += rowH;

    // Insert vertical transfer banner right after the final F1 stop item
    const nextEntry = checklistItems[idx + 1];
    if (
      upTransfer &&
      upTransfer.afterStopNumber === entry.stopNumber &&
      (!nextEntry || nextEntry.stopNumber !== entry.stopNumber)
    ) {
      drawTransferRow(upTransfer.labelAr);
    }
  });

  if (downTransfer) {
    drawTransferRow(downTransfer.labelAr);
  }

  cursorY += tableH + 22;

  // =========================================================================
  // 6. OFFLINE QR CODE & CAMERA SNAPSHOT FOOTER
  // =========================================================================
  const footerRemainH = H - cursorY - PAD;
  const actualFooterH = Math.max(footerH, footerRemainH);

  ctx.fillStyle = palette.cardBg;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  roundRect(ctx, PAD, cursorY, INNER_W, actualFooterH, 20);
  ctx.fill();
  ctx.stroke();

  // Render crisp offline plain-text QR matrix onto temporary canvas
  const qrSize = 144;
  const qrCanvas = document.createElement('canvas');
  const compactStops = routeData.orderedItems
    .map((e) => `${e.stopNumber}.${e.product.floor}-${e.product.bayCode}-S${e.product.shelfLevel}`)
    .join(',');
  const offlineQrPayload = `FATHALLA|${listId}|${compactStops}`;
  renderQRToCanvas(qrCanvas, offlineQrPayload, {
    size: qrSize,
    foreground: '#0F172A',
    background: '#FFFFFF',
    accent: '#EA580C',
  });

  const qrBoxX = PAD + 24;
  const qrBoxY = cursorY + (actualFooterH - (qrSize + 16)) / 2;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  roundRect(ctx, qrBoxX, qrBoxY, qrSize + 16, qrSize + 16, 14);
  ctx.fill();
  ctx.stroke();
  ctx.drawImage(qrCanvas, qrBoxX + 8, qrBoxY + 8);

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const footerTextRightX = W - PAD - 28;
  const footerMidY = cursorY + actualFooterH / 2;

  ctx.fillStyle = '#15803D';
  ctx.font = '600 26px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('صوّر هذه الشاشة للاحتفاظ بالمسار بدون إنترنت', footerTextRightX, footerMidY - 34);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = '600 21px "Tajawal", "Cairo", sans-serif';
  ctx.fillText(
    'الخريطة توضح نقطة البداية وترتيب الممرات ورقم الصف والرف بدقة خطوة بخطوة.',
    footerTextRightX,
    footerMidY + 6
  );

  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textMuted;
  ctx.font = '700 17px monospace';
  const stopChainStr = routeData.stops.map((s) => `${s.floor}:${s.bayCode}`).join(' -> ');
  const trimmedChain = stopChainStr.length > 56 ? `${stopChainStr.slice(0, 54)}..` : stopChainStr;
  ctx.fillText(`ID: ${listId}  |  ${trimmedChain}`, footerTextRightX, footerMidY + 44);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  return { canvas, dataUrl, width: W, height: H, listId };
}

/**
 * Draws a single floor's crisp 2D architectural top-down schematic blueprint
 * including all 64 racks, corridor labels, landmarks, active shelf slots,
 * fastest walkway path with directional arrowheads, and numbered stop badges.
 */
function drawFloorBlueprintPanel(
  ctx,
  { floorId, x, y, w, h, routeData, palette, isCartMode }
) {
  const floorCfg = STORE_CONFIG.floors[floorId];

  // Outer Map Card
  ctx.fillStyle = palette.mapBg;
  ctx.strokeStyle = palette.borderStrong;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, w, h, 20);
  ctx.fill();
  ctx.stroke();

  // Top Title Strip inside Floor Map (Neutral architectural graphite — never blue)
  const topBarH = 48;
  ctx.fillStyle = floorId === 'F1' ? '#18181B' : '#27272A';
  roundRect(ctx, x, y, w, topBarH, [20, 20, 0, 0]);
  ctx.fill();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px "Cairo", "Tajawal", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`خريطة ${floorCfg.labelAr}`, x + w - 22, y + topBarH / 2);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 17px "Tajawal", "Cairo", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(floorCfg.subtitleAr, x + 22, y + topBarH / 2);
  ctx.restore();

  // Coordinate Projection Box (Matches 3D Overview Orientation: +X on Right, -X on Left, -Z at Top, +Z Front at Bottom!)
  const padX = 34;
  const padTop = topBarH + 22;
  const padBottom = 22;
  const plotX = x + padX;
  const plotY = y + padTop;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBottom;

  // Store floor interior slab background
  ctx.fillStyle = palette.walkwayBg;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  roundRect(ctx, plotX, plotY, plotW, plotH, 14);
  ctx.fill();
  ctx.stroke();

  const worldMinX = -16.4;
  const worldMaxX = 16.4;
  const worldMinZ = -12.4;
  const worldMaxZ = 12.8;

  const toPxX = (wx) => plotX + ((wx - worldMinX) / (worldMaxX - worldMinX)) * plotW;
  const toPxY = (wz) => plotY + ((wz - worldMinZ) / (worldMaxZ - worldMinZ)) * plotH;
  const scaleW = (metersW) => (metersW / (worldMaxX - worldMinX)) * plotW;
  const scaleD = (metersD) => (metersD / (worldMaxZ - worldMinZ)) * plotH;

  // Subtle dashed corridor centerlines & corridor labels
  const floorCorridors = Object.values(STORE_CONFIG.corridors).filter((c) => c.floor === floorId);
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.2;
  floorCorridors.forEach((corr) => {
    const cx = toPxX(corr.walkX);
    ctx.beginPath();
    ctx.moveTo(cx, toPxY(-8.6));
    ctx.lineTo(cx, toPxY(8.2));
    ctx.stroke();
  });
  ctx.restore();

  // Draw all 64 Bays on this floor
  const activeStopByBay = new Map();
  (routeData.stops || []).forEach((s) => {
    if (s.floor === floorId) activeStopByBay.set(s.bayCode, s);
  });

  const floorBays = Object.values(BAY_REGISTRY).filter((b) => b.floor === floorId);
  floorBays.forEach((bay) => {
    // Rotate bay dimensions according to facing ('+X'/'-X' swap X/Z extents vs '+Z')
    const isSideFacing = bay.facing === '+X' || bay.facing === '-X';
    const extX = isSideFacing ? bay.depth : bay.width;
    const extZ = isSideFacing ? bay.width : bay.depth;

    const bx = toPxX(bay.x - extX / 2);
    const by = toPxY(bay.z - extZ / 2);
    const bw = Math.max(8, scaleW(extX));
    const bh = Math.max(8, scaleD(extZ));

    const activeStop = activeStopByBay.get(bay.bayCode);
    const corrColor = STORE_CONFIG.corridors[bay.corridor]?.color || '#EA580C';

    ctx.fillStyle = activeStop ? corrColor : palette.bayFill;
    ctx.strokeStyle = activeStop ? '#0F172A' : palette.bayStroke;
    ctx.lineWidth = activeStop ? 2.2 : 1;
    roundRect(ctx, bx, by, bw, bh, 4);
    ctx.fill();
    ctx.stroke();

    // Highlight exact aisle-facing front edge of active bay
    if (activeStop) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (bay.facing === '+X') {
        ctx.moveTo(bx + bw, by);
        ctx.lineTo(bx + bw, by + bh);
      } else if (bay.facing === '-X') {
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + bh);
      } else {
        ctx.moveTo(bx, by + bh);
        ctx.lineTo(bx + bw, by + bh);
      }
      ctx.stroke();
    }
  });

  // Corridor Header Pills along middle cross-aisle (Z = 0.0)
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  floorCorridors.forEach((corr) => {
    const cx = toPxX(corr.walkX);
    const cy = toPxY(0.0);
    ctx.fillStyle = corr.color;
    roundRect(ctx, cx - 76, cy - 26, 152, 52, 26);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 28px "Cairo", "Tajawal", sans-serif';
    ctx.fillText(corr.nameAr, cx, cy + 1);
  });
  ctx.restore();

  // Draw Landmarks: Escalators & Elevator (both floors), plus Entrance & Checkouts (F1)
  const vc = STORE_CONFIG.verticalConnectors;

  // Escalator Zone Box (Neutral Graphite)
  const escX = toPxX(2.3);
  const escY = toPxY(9.55);
  const escW = toPxX(7.1) - escX;
  const escH = Math.max(30, toPxY(11.8) - escY);
  ctx.fillStyle = '#27272A';
  ctx.strokeStyle = '#71717A';
  ctx.lineWidth = 2;
  roundRect(ctx, escX, escY, escW, escH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 15px "IBM Plex Sans Arabic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('السلم الكهربائي', escX + escW / 2, escY + escH / 2 + 1);

  // Elevator Box (Neutral Graphite)
  const elvCx = toPxX(vc.elevator.shaftXZ.x);
  const elvCy = toPxY(vc.elevator.shaftXZ.z);
  ctx.fillStyle = '#3F3F46';
  roundRect(ctx, elvCx - 46, elvCy - 16, 92, 32, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 14px "IBM Plex Sans Arabic", sans-serif';
  ctx.fillText('المصعد', elvCx, elvCy + 1);

  if (floorId === 'F1') {
    // Checkouts 1..5 Zone (Reserved Cashier Blue #2563EB when checkout is included!)
    const chkX = toPxX(-10.3);
    const chkY = toPxY(9.55);
    const chkW = toPxX(0.8) - chkX;
    const chkH = Math.max(32, toPxY(11.8) - chkY);

    ctx.fillStyle = routeData.includeCheckout ? CASHIER_ROUTE_COLOR : '#52525B';
    roundRect(ctx, chkX, chkY, chkW, chkH, 9);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 17px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(
      routeData.includeCheckout ? 'النهاية: الكاشير (1–5)' : 'منطقة الكاشير',
      chkX + chkW / 2,
      chkY + chkH / 2 + 1
    );

    // Bold Unmistakable START Marker ("البداية: المدخل") at F1 Entrance (X=11.0, Z=10.8)
    const entCx = toPxX(11.0);
    const entCy = toPxY(10.85);
    const startW = 292;
    const startH = 66;

    ctx.fillStyle = palette.startBg;
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 3;
    roundRect(ctx, entCx - startW / 2, entCy - startH / 2, startW, startH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 29px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('البداية · المدخل', entCx, entCy + 1);
  }
  ctx.restore();

  // =========================================================================
  // DRAW DEPARTMENT-COLORED PATH SEGMENTS + RESERVED BLUE CASHIER PATH
  // =========================================================================
  const segments = routeData.floorSegments?.[floorId] || [];
  segments.forEach((seg) => {
    const pts = seg.points;
    if (!pts || pts.length < 2) return;
    const segColor = seg.isCashier
      ? CASHIER_ROUTE_COLOR
      : seg.color || palette.routePrimary;

    // 1. High-contrast outer halo
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.routeHalo;
    ctx.lineWidth = 19;
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const px = toPxX(pt.x);
      const py = toPxY(pt.z);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // 2. Bold inner department-colored (or Reserved Blue Cashier) route line
    ctx.strokeStyle = segColor;
    ctx.lineWidth = 12;
    ctx.stroke();

    // 3. Spaced directional arrowheads along path segments
    let accum = 0;
    const arrowSpacing = 62;
    for (let i = 1; i < pts.length; i++) {
      const x1 = toPxX(pts[i - 1].x);
      const y1 = toPxY(pts[i - 1].z);
      const x2 = toPxX(pts[i].x);
      const y2 = toPxY(pts[i].z);
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 2) continue;

      const angle = Math.atan2(y2 - y1, x2 - x1);
      let d = arrowSpacing * 0.55 - accum;
      while (d < segLen) {
        if (d > 8) {
          const t = d / segLen;
          const ax = x1 + (x2 - x1) * t;
          const ay = y1 + (y2 - y1) * t;
          drawArrowHead(ctx, ax, ay, angle, 13, palette.routeArrow);
        }
        d += arrowSpacing;
      }
      accum = (accum + segLen) % arrowSpacing;
    }
    ctx.restore();
  });

  // Start Dot on F1 Route Origin
  if (floorId === 'F1') {
    const startPt = STORE_CONFIG.landmarks.entrance.walkPoint;
    const sx = toPxX(startPt.x);
    const sy = toPxY(startPt.z);
    ctx.fillStyle = '#059669';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // =========================================================================
  // DRAW NUMBERED CIRCULAR STOP PINS (1, 2, 3...) + BAY LEADER TICKS
  // =========================================================================
  const floorStops = (routeData.stops || []).filter((s) => s.floor === floorId);
  floorStops.forEach((stop) => {
    const wx = toPxX(stop.walkPoint.x);
    const wy = toPxY(stop.walkPoint.z);
    const rx = toPxX(stop.rackPosition.x);
    const ry = toPxY(stop.rackPosition.z);

    const stopPinCol = stop.routeColor || '#EA580C';
    // Dashed leader line from walkway pin into the target shelf bay
    ctx.save();
    ctx.strokeStyle = stopPinCol;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.restore();

    // Small target dot on the exact shelf slot
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Bold Numbered Stop Medallion on the walkway
    const pinR = 28;
    ctx.fillStyle = stopPinCol;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(wx, wy, pinR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 28px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(stop.stopNumber), wx, wy + 1);
  });
}

function drawArrowHead(ctx, x, y, angleRad, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.75, -size * 0.68);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.75, size * 0.68);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, radius) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    const r = Array.isArray(radius) ? radius[0] : radius;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
