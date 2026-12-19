/**
 * Fathalla Market 3D Wayfinding — Multi-Floor Department-Coded Router
 *
 * Guarantees:
 *   1. Strictly follows walkable orthogonal supermarket corridors on F1 and F2 (zero shelf clipping).
 *   2. Preserves department/category grouping & exact item order within each department section.
 *   3. Color-codes route segments by product department using strictly NON-BLUE contrasting colors.
 *   4. Reserves Blue (CASHIER_ROUTE_COLOR = '#2563EB') EXCLUSIVELY for the route leg leading to الكاشير.
 *   5. Supports standalone or appended Cashier routing in Route Mode when the top-bar "الكاشير" button is clicked.
 */

import {
  STORE_CONFIG,
  CATEGORY_MAP,
  CASHIER_ROUTE_COLOR,
  resolveDepartmentRouteColors,
} from '../data/storeLayout.js';

const CORRIDOR_X = [10.5, 3.5, -3.5, -10.5]; // Corridors A..D (F1) and E..H (F2)
const CROSS_Z = [8.0, 0.0, -8.4]; // Front, Middle, Rear boulevards

function distXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function manhattanXZ(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
}

/**
 * Computes the shortest orthogonal walkway path between two points on the same floor
 * using A* over the navigable corridor grid. Never cuts diagonally across shelves.
 *
 * @returns {{ points: Array<{x:number, z:number}>, distance: number }}
 */
export function shortestWalkwayPath(startPt, endPt) {
  const nodes = new Map();
  const adj = new Map();

  const keyOf = (x, z) => `${x.toFixed(2)},${z.toFixed(2)}`;
  const ensureNode = (x, z) => {
    const rx = Number(x.toFixed(2));
    const rz = Number(z.toFixed(2));
    const k = keyOf(rx, rz);
    if (!nodes.has(k)) {
      nodes.set(k, { id: k, x: rx, z: rz });
      adj.set(k, []);
    }
    return k;
  };

  const connect = (k1, k2) => {
    if (k1 === k2) return;
    const n1 = nodes.get(k1);
    const n2 = nodes.get(k2);
    const w = distXZ(n1, n2);
    if (!adj.get(k1).some((e) => e.to === k2)) adj.get(k1).push({ to: k2, weight: w });
    if (!adj.get(k2).some((e) => e.to === k1)) adj.get(k2).push({ to: k1, weight: w });
  };

  const xStopsOnZ = new Map(CROSS_Z.map((z) => [z, new Set(CORRIDOR_X)]));
  const zStopsOnX = new Map(CORRIDOR_X.map((x) => [x, new Set(CROSS_Z)]));

  xStopsOnZ.get(-8.4).add(13.5);
  xStopsOnZ.get(-8.4).add(-14.6);
  [-13.0, -4.8, 2.3, 7.0, 7.1, 11.0].forEach((x) => xStopsOnZ.get(8.0).add(x));

  const registerDynamicPoint = (pt) => {
    const px = Number(pt.x.toFixed(2));
    const pz = Number(pt.z.toFixed(2));
    const k = ensureNode(px, pz);

    let attached = false;
    for (const cx of CORRIDOR_X) {
      if (Math.abs(px - cx) < 0.08 && pz >= -8.45 && pz <= 8.05) {
        zStopsOnX.get(cx).add(pz);
        const ck = ensureNode(cx, pz);
        if (k !== ck) connect(k, ck);
        attached = true;
      }
    }

    for (const cz of CROSS_Z) {
      if (Math.abs(pz - cz) < 0.08) {
        if (cz === 0.0 && (px < -10.55 || px > 10.55)) continue;
        xStopsOnZ.get(cz).add(px);
        const ck = ensureNode(px, cz);
        if (k !== ck) connect(k, ck);
        attached = true;
      }
    }

    if (!attached) {
      if (pz > 7.9) {
        xStopsOnZ.get(8.0).add(px);
        const proj = ensureNode(px, 8.0);
        connect(k, proj);
      } else if (pz < -8.3) {
        xStopsOnZ.get(-8.4).add(px);
        const proj = ensureNode(px, -8.4);
        connect(k, proj);
      } else {
        let nearestCX = CORRIDOR_X[0];
        for (const cx of CORRIDOR_X) {
          if (Math.abs(px - cx) < Math.abs(px - nearestCX)) nearestCX = cx;
        }
        zStopsOnX.get(nearestCX).add(pz);
        const proj = ensureNode(nearestCX, pz);
        connect(k, proj);
      }
    }
    return k;
  };

  for (const cx of CORRIDOR_X) {
    for (const cz of CROSS_Z) {
      ensureNode(cx, cz);
    }
  }

  const startKey = registerDynamicPoint(startPt);
  const endKey = registerDynamicPoint(endPt);

  for (const [cx, zSet] of zStopsOnX.entries()) {
    const sortedZ = Array.from(zSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedZ.length - 1; i++) {
      connect(ensureNode(cx, sortedZ[i]), ensureNode(cx, sortedZ[i + 1]));
    }
  }

  for (const [cz, xSet] of xStopsOnZ.entries()) {
    const sortedX = Array.from(xSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedX.length - 1; i++) {
      connect(ensureNode(sortedX[i], cz), ensureNode(sortedX[i + 1], cz));
    }
  }

  const endNode = nodes.get(endKey);
  const gScore = new Map();
  const fScore = new Map();
  const prev = new Map();
  const closed = new Set();
  const open = new Set([startKey]);

  for (const k of nodes.keys()) {
    gScore.set(k, Infinity);
    fScore.set(k, Infinity);
  }
  gScore.set(startKey, 0);
  fScore.set(startKey, manhattanXZ(nodes.get(startKey), endNode));

  while (open.size > 0) {
    let u = null;
    let bestF = Infinity;
    for (const k of open) {
      const f = fScore.get(k);
      if (f < bestF) {
        bestF = f;
        u = k;
      }
    }

    if (!u || u === endKey) break;
    open.delete(u);
    closed.add(u);

    const gU = gScore.get(u);
    for (const edge of adj.get(u) || []) {
      if (closed.has(edge.to)) continue;
      const tentativeG = gU + edge.weight;
      if (tentativeG < gScore.get(edge.to)) {
        prev.set(edge.to, u);
        gScore.set(edge.to, tentativeG);
        fScore.set(edge.to, tentativeG + manhattanXZ(nodes.get(edge.to), endNode));
        open.add(edge.to);
      }
    }
  }

  const path = [];
  let curr = endKey;
  while (curr) {
    path.unshift(nodes.get(curr));
    if (curr === startKey) break;
    curr = prev.get(curr);
  }

  const finalPoints = path.length >= 1 ? path : [nodes.get(startKey), nodes.get(endKey)];
  const totalDistance = Number.isFinite(gScore.get(endKey))
    ? gScore.get(endKey)
    : distXZ(startPt, endPt);

  return { points: finalPoints, distance: totalDistance };
}

/**
 * Rounds 90-degree corridor turns softly while keeping paths strictly inside the 3m-wide walkways.
 */
function smoothOrthogonalPolyline(rawPoints, cornerRadius = 0.65) {
  if (!rawPoints || rawPoints.length <= 2) return rawPoints || [];

  const deduped = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    if (distXZ(rawPoints[i], deduped[deduped.length - 1]) > 0.04) {
      deduped.push(rawPoints[i]);
    }
  }
  if (deduped.length <= 2) return deduped;

  const simplified = [deduped[0]];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = deduped[i];
    const c = deduped[i + 1];
    const v1x = b.x - a.x;
    const v1z = b.z - a.z;
    const v2x = c.x - b.x;
    const v2z = c.z - b.z;
    const len1 = Math.hypot(v1x, v1z);
    const len2 = Math.hypot(v2x, v2z);
    if (len1 > 0.01 && len2 > 0.01) {
      const dot = (v1x * v2x + v1z * v2z) / (len1 * len2);
      if (dot > 0.998) continue;
    }
    simplified.push(b);
  }
  simplified.push(deduped[deduped.length - 1]);

  const smoothed = [simplified[0]];
  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = simplified[i - 1];
    const curr = simplified[i];
    const next = simplified[i + 1];

    const d1 = distXZ(prev, curr);
    const d2 = distXZ(curr, next);
    const r = Math.min(cornerRadius, d1 * 0.36, d2 * 0.36);

    if (r < 0.08) {
      smoothed.push(curr);
      continue;
    }

    const dir1 = { x: (prev.x - curr.x) / d1, z: (prev.z - curr.z) / d1 };
    const dir2 = { x: (next.x - curr.x) / d2, z: (next.z - curr.z) / d2 };

    if (dir1.x * dir2.x + dir1.z * dir2.z > 0.9) {
      smoothed.push(curr);
      continue;
    }

    const pStart = { x: curr.x + dir1.x * r, z: curr.z + dir1.z * r };
    const pEnd = { x: curr.x + dir2.x * r, z: curr.z + dir2.z * r };

    const arcSteps = 5;
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const omt = 1 - t;
      smoothed.push({
        x: omt * omt * pStart.x + 2 * omt * t * curr.x + t * t * pEnd.x,
        z: omt * omt * pStart.z + 2 * omt * t * curr.z + t * t * pEnd.z,
      });
    }
  }
  smoothed.push(simplified[simplified.length - 1]);
  return smoothed;
}

/**
 * Stitches a sequence of waypoints [startPt, wp1, wp2, ...] along orthogonal walkways.
 */
function stitchWalkwayChain(waypoints) {
  if (!waypoints || waypoints.length < 2) {
    return { rawPoints: waypoints || [], smoothedPoints: waypoints || [], distance: 0 };
  }
  const rawPoints = [];
  let totalDist = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = shortestWalkwayPath(waypoints[i], waypoints[i + 1]);
    totalDist += seg.distance;
    if (i === 0) {
      rawPoints.push(...seg.points);
    } else {
      rawPoints.push(...seg.points.slice(1));
    }
  }

  return {
    rawPoints,
    smoothedPoints: smoothOrthogonalPolyline(rawPoints, 0.65),
    distance: totalDist,
  };
}

/**
 * Groups selected items by their department/category while strictly preserving
 * the exact catalog order of departments and the exact order of products within each department!
 */
function buildOrderedDepartmentBuckets(cartEntries) {
  // Sort a shallow copy by catalogIndex so items inside every department preserve exact catalog order
  const sortedEntries = [...cartEntries].sort(
    (a, b) => (a.product.catalogIndex ?? 0) - (b.product.catalogIndex ?? 0)
  );

  const bucketsByCat = new Map();
  for (const entry of sortedEntries) {
    const catId = entry.product.category || 'all';
    if (!bucketsByCat.has(catId)) {
      const catMeta = CATEGORY_MAP[catId] || { labelAr: catId, floor: entry.product.floor || 'F1' };
      bucketsByCat.set(catId, {
        category: catId,
        labelAr: catMeta.labelAr || catId,
        floor: entry.product.floor || 'F1',
        entries: [],
      });
    }
    bucketsByCat.get(catId).entries.push(entry);
  }

  // Assign distinct non-blue route colors to all active departments
  const activeCatIds = Array.from(bucketsByCat.keys());
  const colorMap = resolveDepartmentRouteColors(activeCatIds);

  for (const [catId, bucket] of bucketsByCat.entries()) {
    bucket.color = colorMap.get(catId);
    // Build deduplicated bay stops in exact item appearance order within this department
    const stops = [];
    const seenBay = new Map();
    for (const entry of bucket.entries) {
      const p = entry.product;
      if (!seenBay.has(p.bayCode)) {
        const stopObj = {
          bayCode: p.bayCode,
          floor: p.floor || 'F1',
          category: catId,
          categoryLabelAr: bucket.labelAr,
          routeColor: bucket.color,
          corridor: p.corridor,
          corridorSector: p.corridorSector,
          locationLabelAr: p.locationLabelAr,
          receiptBadgeAr: p.receiptBadgeAr,
          walkPoint: { x: p.walkPoint.x, z: p.walkPoint.z, floor: p.floor || 'F1' },
          rackPosition: p.localCoordinates || p.coordinates,
          worldPosition: p.coordinates,
          items: [entry],
        };
        seenBay.set(p.bayCode, stopObj);
        stops.push(stopObj);
      } else {
        seenBay.get(p.bayCode).items.push(entry);
      }
    }
    bucket.stops = stops;
  }

  return Array.from(bucketsByCat.values());
}

/**
 * Builds the complete multi-floor department-colored shopping route:
 *   - Groups items by department (preserving exact category grouping and item order).
 *   - Assigns each department a distinct NON-BLUE color.
 *   - Reserves CASHIER_ROUTE_COLOR ('#2563EB' Blue) EXCLUSIVELY for the Cashier route leg.
 *   - Supports `forceIncludeCheckout: true` in Route Mode when the user clicks "الكاشير" in the top bar
 *     (even if `cartEntries` is empty, drawing a direct Blue route from Entrance to Cashier!).
 *
 * @param {Array<{ product: Object, quantity?: number }>} cartEntries
 * @param {{ appMode?: 'cart' | 'route', forceIncludeCheckout?: boolean }} [options]
 */
export function buildOptimalShoppingRoute(cartEntries, options = {}) {
  const appMode = options.appMode === 'route' ? 'route' : 'cart';
  const includeCheckout = appMode === 'cart' || Boolean(options.forceIncludeCheckout);

  const entrancePt = {
    x: STORE_CONFIG.landmarks.entrance.walkPoint.x,
    z: STORE_CONFIG.landmarks.entrance.walkPoint.z,
  };
  const checkoutPt = {
    x: STORE_CONFIG.landmarks.checkout.walkPoint.x,
    z: 9.15,
  };

  // Special case: 0 items selected, but user explicitly clicked "الكاشير" in Route Mode!
  if ((!cartEntries || cartEntries.length === 0) && options.forceIncludeCheckout) {
    const directCashier = stitchWalkwayChain([entrancePt, checkoutPt]);
    const cashierSeg = {
      phase: 'f1-checkout',
      category: 'cashier',
      labelAr: 'مسار الكاشير',
      color: CASHIER_ROUTE_COLOR,
      isCashier: true,
      points: directCashier.smoothedPoints,
    };
    const rawCashierSeg = {
      ...cashierSeg,
      points: directCashier.rawPoints,
    };
    const realMeters = Math.max(12, Math.round(directCashier.distance * 2.2));

    return {
      appMode,
      includeCheckout: true,
      cashierOnly: true,
      orderedItems: [],
      departmentGroups: [],
      corridorGroups: [],
      stops: [],
      polyline: directCashier.smoothedPoints,
      rawPolyline: directCashier.rawPoints,
      floorSegments: { F1: [cashierSeg], F2: [] },
      rawFloorSegments: { F1: [rawCashierSeg], F2: [] },
      verticalTransfers: [],
      timelineEvents: [
        {
          type: 'start',
          floor: 'F1',
          labelAr: 'البداية: المدخل الرئيسي (F1)',
          sublabelAr: 'المسار المباشر إلى منطقة الكاشير',
          point: entrancePt,
        },
        {
          type: 'finish',
          isCheckout: true,
          floor: 'F1',
          labelAr: 'منطقة الكاشير والمحاسبة (F1)',
          sublabelAr: 'المسار الأزرق المخصص للكاشير',
          point: checkoutPt,
        },
      ],
      activeColorLegend: [
        { id: 'cashier', labelAr: 'الكاشير', color: CASHIER_ROUTE_COLOR, isCashier: true },
      ],
      hasF1Stops: false,
      hasF2Stops: false,
      requiresF2: false,
      spansBothFloors: false,
      totalDistanceMeters: realMeters,
      estimatedMinutes: 1,
      totalItemsCount: 0,
      estimatedTotalEGP: 0,
    };
  }

  if (!cartEntries || cartEntries.length === 0) {
    return {
      appMode,
      includeCheckout,
      cashierOnly: false,
      orderedItems: [],
      departmentGroups: [],
      corridorGroups: [],
      stops: [],
      polyline: [],
      rawPolyline: [],
      floorSegments: { F1: [], F2: [] },
      rawFloorSegments: { F1: [], F2: [] },
      verticalTransfers: [],
      timelineEvents: [],
      activeColorLegend: [],
      hasF1Stops: false,
      hasF2Stops: false,
      requiresF2: false,
      spansBothFloors: false,
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
      totalItemsCount: 0,
      estimatedTotalEGP: 0,
    };
  }

  const allBuckets = buildOrderedDepartmentBuckets(cartEntries);
  const f1Buckets = allBuckets.filter((b) => b.floor === 'F1');
  const f2Buckets = allBuckets.filter((b) => b.floor === 'F2');

  const hasF1Stops = f1Buckets.length > 0;
  const hasF2Stops = f2Buckets.length > 0;
  const requiresF2 = hasF2Stops;
  const spansBothFloors = hasF1Stops && hasF2Stops;

  const floorSegments = { F1: [], F2: [] };
  const rawFloorSegments = { F1: [], F2: [] };
  const verticalTransfers = [];
  let totalVirtualMeters = 0;

  // 1. Stitch Floor 1 Department Route Segments (each department gets its own non-blue color!)
  let f1Cursor = entrancePt;
  for (const bucket of f1Buckets) {
    const waypoints = [f1Cursor, ...bucket.stops.map((s) => s.walkPoint)];
    const chain = stitchWalkwayChain(waypoints);
    totalVirtualMeters += chain.distance;
    if (chain.smoothedPoints.length >= 2) {
      floorSegments.F1.push({
        phase: 'dept',
        category: bucket.category,
        labelAr: bucket.labelAr,
        color: bucket.color,
        isCashier: false,
        points: chain.smoothedPoints,
      });
      rawFloorSegments.F1.push({
        phase: 'dept',
        category: bucket.category,
        labelAr: bucket.labelAr,
        color: bucket.color,
        isCashier: false,
        points: chain.rawPoints,
      });
    }
    f1Cursor = bucket.stops[bucket.stops.length - 1].walkPoint;
  }

  const vc = STORE_CONFIG.verticalConnectors;
  const upCandidates = [
    {
      id: 'escalatorUp',
      type: 'escalator',
      f1Pt: vc.escalatorUp.f1Point,
      f2Pt: vc.escalatorUp.f2Point,
      f1Visual: vc.escalatorUp.f1Visual,
      f2Visual: vc.escalatorUp.f2Visual,
      labelAr: 'الصعود للدور التاني عبر السلم الكهربائي',
      bannerAr: 'اصعد للدور التاني من السلم الكهربائي',
      shortAr: 'سلم صعود',
      costMeters: vc.escalatorUp.equivalentWalkMeters,
    },
    {
      id: 'elevatorUp',
      type: 'elevator',
      f1Pt: vc.elevator.f1Point,
      f2Pt: vc.elevator.f2Point,
      f1Visual: vc.elevator.shaftXZ,
      f2Visual: vc.elevator.shaftXZ,
      labelAr: 'الصعود للدور التاني عبر المصعد الكهربائي',
      bannerAr: 'اصعد للدور التاني من المصعد الكهربائي',
      shortAr: 'المصعد',
      costMeters: vc.elevator.equivalentWalkMeters + 4,
    },
  ];

  const downCandidates = [
    {
      id: 'escalatorDown',
      type: 'escalator',
      f2Pt: vc.escalatorDown.f2Point,
      f1Pt: vc.escalatorDown.f1Point,
      f2Visual: vc.escalatorDown.f2Visual,
      f1Visual: vc.escalatorDown.f1Visual,
      labelAr: 'النزول للدور الأرضي عبر السلم الكهربائي إلى الكاشير',
      bannerAr: 'النزول للدور الأرضي عبر السلم الكهربائي إلى الكاشير',
      shortAr: 'سلم نزول',
      costMeters: vc.escalatorDown.equivalentWalkMeters,
    },
    {
      id: 'elevatorDown',
      type: 'elevator',
      f2Pt: vc.elevator.f2Point,
      f1Pt: vc.elevator.f1Point,
      f2Visual: vc.elevator.shaftXZ,
      f1Visual: vc.elevator.shaftXZ,
      labelAr: 'النزول للدور الأرضي عبر المصعد إلى الكاشير',
      bannerAr: 'النزول للدور الأرضي عبر المصعد إلى الكاشير',
      shortAr: 'المصعد',
      costMeters: vc.elevator.equivalentWalkMeters + 4,
    },
  ];

  if (!requiresF2) {
    // Single-floor F1: optional Reserved Blue leg to Cashier!
    if (includeCheckout) {
      const toCashier = stitchWalkwayChain([f1Cursor, checkoutPt]);
      totalVirtualMeters += toCashier.distance;
      if (toCashier.smoothedPoints.length >= 2) {
        floorSegments.F1.push({
          phase: 'f1-checkout',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: toCashier.smoothedPoints,
        });
        rawFloorSegments.F1.push({
          phase: 'f1-checkout',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: toCashier.rawPoints,
        });
      }
    }
  } else {
    // Choose optimal Up Connector from f1Cursor to first F2 stop
    const firstF2Bucket = f2Buckets[0];
    const firstF2StopPt = firstF2Bucket.stops[0].walkPoint;
    let bestUp = upCandidates[0];
    let bestUpCost = Infinity;

    for (const cand of upCandidates) {
      const d1 = shortestWalkwayPath(f1Cursor, cand.f1Pt).distance;
      const d2 = shortestWalkwayPath(cand.f2Pt, firstF2StopPt).distance;
      const total = d1 + cand.costMeters + d2;
      if (total < bestUpCost) {
        bestUpCost = total;
        bestUp = cand;
      }
    }

    // Approach leg on F1 to Up Connector (colored in first F2 department's non-blue color)
    const f1ToUp = stitchWalkwayChain([f1Cursor, bestUp.f1Pt]);
    totalVirtualMeters += f1ToUp.distance + 4;
    if (f1ToUp.smoothedPoints.length >= 2) {
      floorSegments.F1.push({
        phase: 'f1-outbound',
        category: firstF2Bucket.category,
        labelAr: firstF2Bucket.labelAr,
        color: firstF2Bucket.color,
        isCashier: false,
        points: f1ToUp.smoothedPoints,
      });
      rawFloorSegments.F1.push({
        phase: 'f1-outbound',
        category: firstF2Bucket.category,
        labelAr: firstF2Bucket.labelAr,
        color: firstF2Bucket.color,
        isCashier: false,
        points: f1ToUp.rawPoints,
      });
    }

    const f1StopCount = f1Buckets.reduce((s, b) => s + b.stops.length, 0);
    verticalTransfers.push({
      id: bestUp.id,
      direction: 'up',
      connectorType: bestUp.type,
      fromFloor: 'F1',
      toFloor: 'F2',
      fromPt: bestUp.f1Pt,
      toPt: bestUp.f2Pt,
      visualFromXZ: bestUp.f1Visual,
      visualToXZ: bestUp.f2Visual,
      afterStopNumber: f1StopCount,
      color: firstF2Bucket.color,
      isCashier: false,
      labelAr: bestUp.labelAr,
      bannerAr: bestUp.bannerAr,
      shortAr: bestUp.shortAr,
    });

    // Stitch Floor 2 Department Route Segments
    let f2Cursor = bestUp.f2Pt;
    for (const bucket of f2Buckets) {
      const waypoints = [f2Cursor, ...bucket.stops.map((s) => s.walkPoint)];
      const chain = stitchWalkwayChain(waypoints);
      totalVirtualMeters += chain.distance;
      if (chain.smoothedPoints.length >= 2) {
        floorSegments.F2.push({
          phase: 'dept',
          category: bucket.category,
          labelAr: bucket.labelAr,
          color: bucket.color,
          isCashier: false,
          points: chain.smoothedPoints,
        });
        rawFloorSegments.F2.push({
          phase: 'dept',
          category: bucket.category,
          labelAr: bucket.labelAr,
          color: bucket.color,
          isCashier: false,
          points: chain.rawPoints,
        });
      }
      f2Cursor = bucket.stops[bucket.stops.length - 1].walkPoint;
    }

    // Optional Return from F2 -> F1 Cashier (STRICTLY RESERVED BLUE #2563EB!)
    if (includeCheckout) {
      let bestDown = downCandidates[0];
      let bestDownCost = Infinity;
      for (const cand of downCandidates) {
        const d1 = shortestWalkwayPath(f2Cursor, cand.f2Pt).distance;
        const d2 = shortestWalkwayPath(cand.f1Pt, checkoutPt).distance;
        const total = d1 + cand.costMeters + d2;
        if (total < bestDownCost) {
          bestDownCost = total;
          bestDown = cand;
        }
      }

      const f2ToDown = stitchWalkwayChain([f2Cursor, bestDown.f2Pt]);
      const downToCashier = stitchWalkwayChain([bestDown.f1Pt, checkoutPt]);
      totalVirtualMeters += f2ToDown.distance + downToCashier.distance + 4;

      if (f2ToDown.smoothedPoints.length >= 2) {
        floorSegments.F2.push({
          phase: 'f2-checkout-approach',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: f2ToDown.smoothedPoints,
        });
        rawFloorSegments.F2.push({
          phase: 'f2-checkout-approach',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: f2ToDown.rawPoints,
        });
      }

      if (downToCashier.smoothedPoints.length >= 2) {
        floorSegments.F1.push({
          phase: 'f1-checkout',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: downToCashier.smoothedPoints,
        });
        rawFloorSegments.F1.push({
          phase: 'f1-checkout',
          category: 'cashier',
          labelAr: 'الكاشير',
          color: CASHIER_ROUTE_COLOR,
          isCashier: true,
          points: downToCashier.rawPoints,
        });
      }

      const totalStopsCount =
        f1StopCount + f2Buckets.reduce((s, b) => s + b.stops.length, 0);

      verticalTransfers.push({
        id: bestDown.id,
        direction: 'down',
        connectorType: bestDown.type,
        fromFloor: 'F2',
        toFloor: 'F1',
        fromPt: bestDown.f2Pt,
        toPt: bestDown.f1Pt,
        visualFromXZ: bestDown.f2Visual,
        visualToXZ: bestDown.f1Visual,
        afterStopNumber: totalStopsCount,
        color: CASHIER_ROUTE_COLOR,
        isCashier: true,
        labelAr: bestDown.labelAr,
        bannerAr: bestDown.bannerAr,
        shortAr: bestDown.shortAr,
      });
    }
  }

  // Number stops sequentially 1..K while keeping exact department grouping & product order!
  const orderedBuckets = [...f1Buckets, ...f2Buckets];
  const finalOrderedStops = [];
  const orderedItems = [];
  const departmentGroups = [];

  let stopCounter = 0;
  for (const bucket of orderedBuckets) {
    const groupEntries = [];
    for (const stop of bucket.stops) {
      stopCounter += 1;
      stop.stopNumber = stopCounter;
      finalOrderedStops.push(stop);

      for (const entry of stop.items) {
        const qty = Math.max(1, Number(entry.quantity) || 1);
        const enriched = {
          ...entry,
          quantity: qty,
          stopNumber: stopCounter,
          routeColor: bucket.color,
          departmentLabelAr: bucket.labelAr,
          lineTotalEGP: qty * (entry.product.priceEGP || 0),
        };
        orderedItems.push(enriched);
        groupEntries.push(enriched);
      }
    }

    departmentGroups.push({
      category: bucket.category,
      labelAr: bucket.labelAr,
      floor: bucket.floor,
      color: bucket.color,
      entries: groupEntries,
    });
  }

  // Build structured timelineEvents (preserving department blocks + vertical transfers + start/finish)
  const timelineEvents = [
    {
      type: 'start',
      floor: 'F1',
      labelAr: 'نقطة البداية · المدخل الرئيسي (F1)',
      sublabelAr: 'اتبع ألوان الأقسام الموضحة على المسار',
      point: entrancePt,
    },
  ];

  const upTransfer = verticalTransfers.find((t) => t.direction === 'up');
  const downTransfer = verticalTransfers.find((t) => t.direction === 'down');

  if (upTransfer && upTransfer.afterStopNumber === 0) {
    timelineEvents.push({ type: 'transfer', transfer: upTransfer });
  }

  for (const deptGroup of departmentGroups) {
    timelineEvents.push({
      type: 'department',
      department: deptGroup,
    });
    const lastEntryInDept = deptGroup.entries[deptGroup.entries.length - 1];
    if (
      upTransfer &&
      deptGroup.floor === 'F1' &&
      lastEntryInDept &&
      lastEntryInDept.stopNumber === upTransfer.afterStopNumber
    ) {
      timelineEvents.push({ type: 'transfer', transfer: upTransfer });
    }
  }

  if (downTransfer) {
    timelineEvents.push({ type: 'transfer', transfer: downTransfer });
  }

  if (includeCheckout) {
    timelineEvents.push({
      type: 'finish',
      isCheckout: true,
      floor: 'F1',
      color: CASHIER_ROUTE_COLOR,
      labelAr: 'الكاشير والمحاسبة (الدور الأرضي F1)',
      sublabelAr: 'المسار الأزرق يقودك مباشرة إلى الكاشير',
      point: checkoutPt,
    });
  } else if (finalOrderedStops.length > 0) {
    const lastStop = finalOrderedStops[finalOrderedStops.length - 1];
    timelineEvents.push({
      type: 'finish',
      isCheckout: false,
      floor: lastStop.floor,
      labelAr: `نهاية مسار الأقسام عند المحطة ${lastStop.stopNumber} (${lastStop.floor})`,
      sublabelAr: 'اضغط زر الكاشير بالأعلى لرسم المسار الأزرق إلى المحاسبة',
      point: lastStop.walkPoint,
    });
  }

  // Build active color legend: all active departments (strictly non-blue) + Blue = الكاشير
  const activeColorLegend = departmentGroups.map((dg) => ({
    id: dg.category,
    labelAr: dg.labelAr,
    floor: dg.floor,
    color: dg.color,
    isCashier: false,
  }));
  activeColorLegend.push({
    id: 'cashier',
    labelAr: 'الكاشير',
    floor: 'F1',
    color: CASHIER_ROUTE_COLOR,
    isCashier: true,
  });

  // Backward-compatible corridorGroups
  const seenCorridors = [];
  for (const entry of orderedItems) {
    if (!seenCorridors.includes(entry.product.corridor)) {
      seenCorridors.push(entry.product.corridor);
    }
  }
  const corridorGroups = seenCorridors.map((code) => {
    const meta = STORE_CONFIG.corridors[code];
    return {
      corridor: code,
      floor: meta.floor,
      nameAr: `${meta.nameAr} (${meta.floor})`,
      shortNameAr: meta.nameAr,
      subtitleAr: meta.subtitleAr,
      color: meta.color,
      entries: orderedItems.filter((e) => e.product.corridor === code),
    };
  });

  const totalItemsCount = orderedItems.reduce((sum, e) => sum + e.quantity, 0);
  const estimatedTotalEGP = orderedItems.reduce((sum, e) => sum + e.lineTotalEGP, 0);

  const realWalkMeters = Math.max(12, Math.round(totalVirtualMeters * 2.2));
  const estimatedMinutes = Math.max(
    1,
    Math.ceil(realWalkMeters / 48 + finalOrderedStops.length * 0.4 + (requiresF2 ? 0.6 : 0))
  );

  const primaryPolyline = floorSegments.F1[0]?.points || floorSegments.F2[0]?.points || [];
  const primaryRawPolyline = rawFloorSegments.F1[0]?.points || rawFloorSegments.F2[0]?.points || [];

  return {
    appMode,
    includeCheckout,
    cashierOnly: false,
    orderedItems,
    departmentGroups,
    corridorGroups,
    activeColorLegend,
    stops: finalOrderedStops,
    polyline: primaryPolyline,
    rawPolyline: primaryRawPolyline,
    floorSegments,
    rawFloorSegments,
    verticalTransfers,
    timelineEvents,
    hasF1Stops,
    hasF2Stops,
    requiresF2,
    spansBothFloors,
    totalDistanceMeters: realWalkMeters,
    estimatedMinutes,
    totalItemsCount,
    estimatedTotalEGP,
  };
}
