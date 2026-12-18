/**
 * Fathalla Market 3D Wayfinding — Multi-Floor Fastest-Path Router (A* / Dijkstra + Nearest-Neighbor + 2-Opt)
 *
 * Guarantees:
 *   1. Strictly follows walkable orthogonal supermarket corridors on F1 and F2 (zero clipping through shelves/walls).
 *   2. Optimizes stop visitation order using exact walkway distance matrices + Nearest-Neighbor + 2-Opt local search.
 *   3. Multi-floor routing: Entrance (F1) -> All F1 Stops -> Nearest Vertical Connector (Escalator / Elevator)
 *      -> All F2 Stops -> (In Cart Mode: Down Connector -> Checkout on F1 | In Route-Only Mode: ends at final stop).
 */

import { STORE_CONFIG } from '../data/storeLayout.js';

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

  // Base navigable intersections
  const xStopsOnZ = new Map(CROSS_Z.map((z) => [z, new Set(CORRIDOR_X)]));
  const zStopsOnX = new Map(CORRIDOR_X.map((x) => [x, new Set(CROSS_Z)]));

  // Rear boulevard extends from X = -14.6 to +13.5 for rear perimeter bays
  xStopsOnZ.get(-8.4).add(13.5);
  xStopsOnZ.get(-8.4).add(-14.6);

  // Front boulevard extends from Elevator (-13.0) across Checkouts & Escalators to Entrance (+11.0)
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
        // Middle cross-aisle Z=0 stays within [-10.55, +10.55] so it never enters outer wall racks
        if (cz === 0.0 && (px < -10.55 || px > 10.55)) continue;
        xStopsOnZ.get(cz).add(px);
        const ck = ensureNode(px, cz);
        if (k !== ck) connect(k, ck);
        attached = true;
      }
    }

    if (!attached) {
      if (pz > 7.9) {
        // Front lobby landmarks (Entrance, Checkouts, Escalator landings, Elevator)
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

  // Connect collinear North-South corridor segments
  for (const [cx, zSet] of zStopsOnX.entries()) {
    const sortedZ = Array.from(zSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedZ.length - 1; i++) {
      connect(ensureNode(cx, sortedZ[i]), ensureNode(cx, sortedZ[i + 1]));
    }
  }

  // Connect collinear East-West cross-aisle segments
  for (const [cz, xSet] of xStopsOnZ.entries()) {
    const sortedX = Array.from(xSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedX.length - 1; i++) {
      connect(ensureNode(sortedX[i], cz), ensureNode(sortedX[i + 1], cz));
    }
  }

  // A* Shortest Path Search (Manhattan heuristic is admissible on orthogonal grid)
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

    // Keep crisp U-turn turnaround point at a shelf stop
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
 * Optimizes the visitation order of stops on a single floor from fixed `startPt`
 * to optional fixed `endPt` (or open-ended when `endPt === null`) using:
 *   1. Exact pairwise walkway A* distance matrix
 *   2. Nearest-Neighbor tour initialization
 *   3. Full 2-Opt local search refinement
 *
 * @returns {{ orderedStops: Array, rawPoints: Array, smoothedPoints: Array, distance: number }}
 */
function optimizeFloorStopSequence(stopsOnFloor, startPt, endPt = null) {
  if (!stopsOnFloor || stopsOnFloor.length === 0) {
    if (endPt) {
      const direct = shortestWalkwayPath(startPt, endPt);
      return {
        orderedStops: [],
        rawPoints: direct.points,
        smoothedPoints: smoothOrthogonalPolyline(direct.points, 0.65),
        distance: direct.distance,
      };
    }
    return { orderedStops: [], rawPoints: [], smoothedPoints: [], distance: 0 };
  }

  // Index 0 = startPt, 1..K = stopsOnFloor, (K+1 = endPt if present)
  const K = stopsOnFloor.length;
  const hasEnd = Boolean(endPt);
  const allPts = [startPt, ...stopsOnFloor.map((s) => s.walkPoint)];
  if (hasEnd) allPts.push(endPt);
  const N = allPts.length;
  const endIdx = hasEnd ? N - 1 : -1;

  // Pairwise shortest path cache
  const distMat = Array.from({ length: N }, () => Array(N).fill(0));
  const pathMat = Array.from({ length: N }, () => Array(N).fill(null));

  for (let i = 0; i < N; i++) {
    pathMat[i][i] = [allPts[i]];
    for (let j = i + 1; j < N; j++) {
      const res = shortestWalkwayPath(allPts[i], allPts[j]);
      distMat[i][j] = res.distance;
      distMat[j][i] = res.distance;
      pathMat[i][j] = res.points;
      pathMat[j][i] = [...res.points].reverse();
    }
  }

  // 1. Nearest-Neighbor initialization over stop indices [1..K]
  const remaining = new Set();
  for (let i = 1; i <= K; i++) remaining.add(i);

  const tour = [];
  let curr = 0;
  while (remaining.size > 0) {
    let bestIdx = -1;
    let bestCost = Infinity;
    for (const cand of remaining) {
      const c = distMat[curr][cand];
      if (c < bestCost) {
        bestCost = c;
        bestIdx = cand;
      }
    }
    tour.push(bestIdx);
    remaining.delete(bestIdx);
    curr = bestIdx;
  }

  const computeTourCost = (order) => {
    let cost = 0;
    let prev = 0;
    for (const idx of order) {
      cost += distMat[prev][idx];
      prev = idx;
    }
    if (hasEnd) cost += distMat[prev][endIdx];
    return cost;
  };

  // 2. 2-Opt local search refinement (guaranteed symmetric distances -> clean O(K^2) swaps)
  if (K >= 2) {
    let improved = true;
    let bestCost = computeTourCost(tour);
    while (improved) {
      improved = false;
      for (let i = 0; i < K - 1; i++) {
        for (let j = i + 1; j < K; j++) {
          const candidate = [
            ...tour.slice(0, i),
            ...tour.slice(i, j + 1).reverse(),
            ...tour.slice(j + 1),
          ];
          const candCost = computeTourCost(candidate);
          if (candCost + 1e-4 < bestCost) {
            tour.splice(0, K, ...candidate);
            bestCost = candCost;
            improved = true;
          }
        }
      }
    }
  }

  const orderedStops = tour.map((idx) => stopsOnFloor[idx - 1]);

  // Stitch exact walkway node chain
  const chainIndices = [0, ...tour];
  if (hasEnd) chainIndices.push(endIdx);

  const rawPoints = [];
  let totalDist = 0;
  for (let s = 0; s < chainIndices.length - 1; s++) {
    const u = chainIndices[s];
    const v = chainIndices[s + 1];
    const segPts = pathMat[u][v];
    totalDist += distMat[u][v];
    if (s === 0) {
      rawPoints.push(...segPts);
    } else {
      rawPoints.push(...segPts.slice(1));
    }
  }

  return {
    orderedStops,
    rawPoints,
    smoothedPoints: smoothOrthogonalPolyline(rawPoints, 0.65),
    distance: totalDist,
  };
}

/**
 * Groups selected items into deduplicated physical bay stops per floor.
 */
function buildRawBayStops(cartEntries) {
  const byBay = new Map();
  for (const entry of cartEntries) {
    const p = entry.product;
    if (!byBay.has(p.bayCode)) {
      byBay.set(p.bayCode, {
        bayCode: p.bayCode,
        floor: p.floor || 'F1',
        corridor: p.corridor,
        corridorSector: p.corridorSector,
        locationLabelAr: p.locationLabelAr,
        receiptBadgeAr: p.receiptBadgeAr,
        walkPoint: { x: p.walkPoint.x, z: p.walkPoint.z, floor: p.floor || 'F1' },
        rackPosition: p.localCoordinates || p.coordinates,
        worldPosition: p.coordinates,
        items: [entry],
      });
    } else {
      byBay.get(p.bayCode).items.push(entry);
    }
  }

  // Sort items within the same bay from lower shelf level to higher shelf level
  for (const stop of byBay.values()) {
    stop.items.sort((a, b) => a.product.shelfLevel - b.product.shelfLevel);
  }

  return Array.from(byBay.values());
}

/**
 * Builds the complete multi-floor fastest shopping route:
 *   - Supports both `appMode: 'cart'` (ends at F1 Checkout, includes totals/quantities)
 *     and `appMode: 'route'` (pure wayfinding, ends at final target stop without checkout wording).
 *
 * @param {Array<{ product: Object, quantity?: number }>} cartEntries
 * @param {{ appMode?: 'cart' | 'route' }} [options]
 */
export function buildOptimalShoppingRoute(cartEntries, options = {}) {
  const appMode = options.appMode === 'route' ? 'route' : 'cart';
  const includeCheckout = appMode === 'cart';

  const entrancePt = {
    x: STORE_CONFIG.landmarks.entrance.walkPoint.x,
    z: STORE_CONFIG.landmarks.entrance.walkPoint.z,
  };
  const checkoutPt = {
    x: STORE_CONFIG.landmarks.checkout.walkPoint.x,
    z: 9.15,
  };

  if (!cartEntries || cartEntries.length === 0) {
    return {
      appMode,
      includeCheckout,
      orderedItems: [],
      corridorGroups: [],
      stops: [],
      polyline: [],
      rawPolyline: [],
      floorSegments: { F1: [], F2: [] },
      rawFloorSegments: { F1: [], F2: [] },
      verticalTransfers: [],
      timelineEvents: [],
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

  const allStops = buildRawBayStops(cartEntries);
  const f1RawStops = allStops.filter((s) => s.floor === 'F1');
  const f2RawStops = allStops.filter((s) => s.floor === 'F2');

  const hasF1Stops = f1RawStops.length > 0;
  const hasF2Stops = f2RawStops.length > 0;
  const requiresF2 = hasF2Stops;
  const spansBothFloors = hasF1Stops && hasF2Stops;

  const vc = STORE_CONFIG.verticalConnectors;
  const upCandidates = [
    {
      id: 'escalatorUp',
      type: 'escalator',
      f1Pt: vc.escalatorUp.f1Point,
      f2Pt: vc.escalatorUp.f2Point,
      f1Visual: vc.escalatorUp.f1Visual,
      f2Visual: vc.escalatorUp.f2Visual,
      labelAr: '⬆ اصعد للدور التاني عبر السلم الكهربائي',
      bannerAr: '⬆ اصعد للدور التاني من السلم الكهربائي',
      shortAr: vc.escalatorUp.shortAr,
      costMeters: vc.escalatorUp.equivalentWalkMeters,
    },
    {
      id: 'elevatorUp',
      type: 'elevator',
      f1Pt: vc.elevator.f1Point,
      f2Pt: vc.elevator.f2Point,
      f1Visual: vc.elevator.shaftXZ,
      f2Visual: vc.elevator.shaftXZ,
      labelAr: '🛗 اصعد للدور التاني عبر المصعد الكهربائي',
      bannerAr: '🛗 اصعد للدور التاني من المصعد الكهربائي',
      shortAr: vc.elevator.shortAr,
      // Slight preference for main escalator unless elevator saves >5m of walking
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
      labelAr: '⬇ انزل للدور الأرضي عبر السلم الكهربائي نحو الكاشير',
      bannerAr: '⬇ النزول للدور الأرضي عبر السلم الكهربائي إلى الكاشير',
      shortAr: vc.escalatorDown.shortAr,
      costMeters: vc.escalatorDown.equivalentWalkMeters,
    },
    {
      id: 'elevatorDown',
      type: 'elevator',
      f2Pt: vc.elevator.f2Point,
      f1Pt: vc.elevator.f1Point,
      f2Visual: vc.elevator.shaftXZ,
      f1Visual: vc.elevator.shaftXZ,
      labelAr: '🛗 انزل للدور الأرضي عبر المصعد نحو الكاشير',
      bannerAr: '🛗 النزول للدور الأرضي عبر المصعد إلى الكاشير',
      shortAr: vc.elevator.shortAr,
      costMeters: vc.elevator.equivalentWalkMeters + 4,
    },
  ];

  let finalOrderedStops = [];
  const floorSegments = { F1: [], F2: [] };
  const rawFloorSegments = { F1: [], F2: [] };
  const verticalTransfers = [];
  let totalVirtualMeters = 0;

  if (!requiresF2) {
    // -------- SINGLE-FLOOR (F1 ONLY) --------
    const f1Plan = optimizeFloorStopSequence(
      f1RawStops,
      entrancePt,
      includeCheckout ? checkoutPt : null
    );
    finalOrderedStops = f1Plan.orderedStops;
    totalVirtualMeters = f1Plan.distance;

    if (f1Plan.smoothedPoints.length >= 2) {
      floorSegments.F1.push({ phase: 'f1-main', points: f1Plan.smoothedPoints });
      rawFloorSegments.F1.push({ phase: 'f1-main', points: f1Plan.rawPoints });
    }
  } else {
    // -------- MULTI-FLOOR (F1 -> Vertical Up -> F2 [-> Vertical Down -> F1 Checkout]) --------
    let bestPlan = null;

    for (const upConn of upCandidates) {
      const f1Leg = optimizeFloorStopSequence(f1RawStops, entrancePt, upConn.f1Pt);

      if (includeCheckout) {
        for (const downConn of downCandidates) {
          const f2Leg = optimizeFloorStopSequence(f2RawStops, upConn.f2Pt, downConn.f2Pt);
          const f1ReturnLeg = optimizeFloorStopSequence([], downConn.f1Pt, checkoutPt);
          const totalCost =
            f1Leg.distance +
            upConn.costMeters +
            f2Leg.distance +
            downConn.costMeters +
            f1ReturnLeg.distance;

          if (!bestPlan || totalCost < bestPlan.totalCost) {
            bestPlan = { upConn, downConn, f1Leg, f2Leg, f1ReturnLeg, totalCost };
          }
        }
      } else {
        const f2Leg = optimizeFloorStopSequence(f2RawStops, upConn.f2Pt, null);
        const totalCost = f1Leg.distance + upConn.costMeters + f2Leg.distance;
        if (!bestPlan || totalCost < bestPlan.totalCost) {
          bestPlan = { upConn, downConn: null, f1Leg, f2Leg, f1ReturnLeg: null, totalCost };
        }
      }
    }

    finalOrderedStops = [...bestPlan.f1Leg.orderedStops, ...bestPlan.f2Leg.orderedStops];
    totalVirtualMeters =
      bestPlan.f1Leg.distance +
      bestPlan.f2Leg.distance +
      (bestPlan.f1ReturnLeg ? bestPlan.f1ReturnLeg.distance : 0) +
      8; // physical escalator incline meters

    if (bestPlan.f1Leg.smoothedPoints.length >= 2) {
      floorSegments.F1.push({ phase: 'f1-outbound', points: bestPlan.f1Leg.smoothedPoints });
      rawFloorSegments.F1.push({ phase: 'f1-outbound', points: bestPlan.f1Leg.rawPoints });
    }
    if (bestPlan.f2Leg.smoothedPoints.length >= 2) {
      floorSegments.F2.push({ phase: 'f2-main', points: bestPlan.f2Leg.smoothedPoints });
      rawFloorSegments.F2.push({ phase: 'f2-main', points: bestPlan.f2Leg.rawPoints });
    }
    if (bestPlan.f1ReturnLeg && bestPlan.f1ReturnLeg.smoothedPoints.length >= 2) {
      floorSegments.F1.push({ phase: 'f1-checkout', points: bestPlan.f1ReturnLeg.smoothedPoints });
      rawFloorSegments.F1.push({ phase: 'f1-checkout', points: bestPlan.f1ReturnLeg.rawPoints });
    }

    verticalTransfers.push({
      id: bestPlan.upConn.id,
      direction: 'up',
      connectorType: bestPlan.upConn.type,
      fromFloor: 'F1',
      toFloor: 'F2',
      fromPt: bestPlan.upConn.f1Pt,
      toPt: bestPlan.upConn.f2Pt,
      visualFromXZ: bestPlan.upConn.f1Visual,
      visualToXZ: bestPlan.upConn.f2Visual,
      afterStopNumber: bestPlan.f1Leg.orderedStops.length, // 0 if going straight up from Entrance
      labelAr: bestPlan.upConn.labelAr,
      bannerAr: bestPlan.upConn.bannerAr,
      shortAr: bestPlan.upConn.shortAr,
    });

    if (bestPlan.downConn) {
      verticalTransfers.push({
        id: bestPlan.downConn.id,
        direction: 'down',
        connectorType: bestPlan.downConn.type,
        fromFloor: 'F2',
        toFloor: 'F1',
        fromPt: bestPlan.downConn.f2Pt,
        toPt: bestPlan.downConn.f1Pt,
        visualFromXZ: bestPlan.downConn.f2Visual,
        visualToXZ: bestPlan.downConn.f1Visual,
        afterStopNumber: finalOrderedStops.length,
        labelAr: bestPlan.downConn.labelAr,
        bannerAr: bestPlan.downConn.bannerAr,
        shortAr: bestPlan.downConn.shortAr,
      });
    }
  }

  // Assign sequential stop numbers 1..K and build orderedItems + timelineEvents
  const orderedItems = [];
  const timelineEvents = [
    {
      type: 'start',
      floor: 'F1',
      labelAr: 'البداية: المدخل الرئيسي (الدور الأرضي F1)',
      sublabelAr: 'اتبع المسار المضيء بالترتيب',
      point: entrancePt,
    },
  ];

  const upTransfer = verticalTransfers.find((t) => t.direction === 'up');
  const downTransfer = verticalTransfers.find((t) => t.direction === 'down');

  if (upTransfer && upTransfer.afterStopNumber === 0) {
    timelineEvents.push({ type: 'transfer', transfer: upTransfer });
  }

  finalOrderedStops.forEach((stop, idx) => {
    const stopNumber = idx + 1;
    stop.stopNumber = stopNumber;

    stop.items.forEach((entry) => {
      const qty = Math.max(1, Number(entry.quantity) || 1);
      const enriched = {
        ...entry,
        quantity: qty,
        stopNumber,
        lineTotalEGP: qty * (entry.product.priceEGP || 0),
      };
      orderedItems.push(enriched);
      timelineEvents.push({
        type: 'item',
        stopNumber,
        floor: stop.floor,
        entry: enriched,
        product: enriched.product,
      });
    });

    if (upTransfer && upTransfer.afterStopNumber === stopNumber) {
      timelineEvents.push({ type: 'transfer', transfer: upTransfer });
    }
  });

  if (downTransfer) {
    timelineEvents.push({ type: 'transfer', transfer: downTransfer });
  }

  if (includeCheckout) {
    timelineEvents.push({
      type: 'finish',
      isCheckout: true,
      floor: 'F1',
      labelAr: 'النهاية: منطقة الكاشير والمحاسبة (الدور الأرضي F1)',
      sublabelAr: 'المسار ينتهي مباشرة عند الكاشير',
      point: checkoutPt,
    });
  } else if (finalOrderedStops.length > 0) {
    const lastStop = finalOrderedStops[finalOrderedStops.length - 1];
    timelineEvents.push({
      type: 'finish',
      isCheckout: false,
      floor: lastStop.floor,
      labelAr: `اكتمال المسار عند المحطة رقم ${lastStop.stopNumber} (${lastStop.floor})`,
      sublabelAr:
        lastStop.floor === 'F2'
          ? 'يمكنك النزول للدور الأرضي عبر السلم الكهربائي أو المصعد وقتما تشاء'
          : 'وصلت لآخر نقطة محددة في مسارك بأقصر طريق',
      point: lastStop.walkPoint,
    });
  }

  // Group visited corridors in actual walking appearance order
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

  // Scale virtual 36m×28m model distance to real hypermarket meters (~2.2x)
  const realWalkMeters = Math.max(12, Math.round(totalVirtualMeters * 2.2));
  const estimatedMinutes = Math.max(
    1,
    Math.ceil(realWalkMeters / 48 + finalOrderedStops.length * 0.4 + (requiresF2 ? 0.6 : 0))
  );

  // Primary F1 polyline kept for backward compatibility
  const primaryPolyline = floorSegments.F1[0]?.points || floorSegments.F2[0]?.points || [];
  const primaryRawPolyline = rawFloorSegments.F1[0]?.points || rawFloorSegments.F2[0]?.points || [];

  return {
    appMode,
    includeCheckout,
    orderedItems,
    corridorGroups,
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
