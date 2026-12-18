/**
 * Fathalla Market 3D Wayfinding — Orthogonal Aisle Path Planner & Optimal Stop Sorter
 *
 * Ensures glowing wayfinding paths strictly follow walkable supermarket corridors
 * (never clipping through gondolas or islands) while sorting shopping list items
 * into an ergonomic serpentine walking order: Entrance -> Corridor A -> B -> C -> D -> Checkout.
 */

import { STORE_CONFIG } from '../data/storeLayout.js';

const CORRIDOR_X = [10.5, 3.5, -3.5, -10.5]; // A, B, C, D
const CROSS_Z = [8.0, 0.0, -8.4]; // Front, Middle, Rear boulevards

/**
 * Computes Manhattan/Euclidean segment distance on XZ plane.
 */
function distXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Builds an orthogonal navigation graph covering all walkways plus temporary stop nodes.
 * Supports arbitrary product walkPoints situated either along North-South corridors (x ∈ CORRIDOR_X)
 * or along the Rear Boulevard (z = -8.4).
 */
function shortestWalkwayPath(startPt, endPt) {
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

  // 1. Collect all X stops on each cross-aisle Z, and all Z stops on each corridor X
  const xStopsOnZ = new Map(CROSS_Z.map((z) => [z, new Set(CORRIDOR_X)]));
  const zStopsOnX = new Map(CORRIDOR_X.map((x) => [x, new Set(CROSS_Z)]));

  // Rear boulevard extends from X = -14.8 to +13.6 for rear wall bays
  xStopsOnZ.get(-8.4).add(13.5);
  xStopsOnZ.get(-8.4).add(-14.6);
  // Front boulevard includes entrance and checkout projections
  xStopsOnZ.get(8.0).add(11.0);
  xStopsOnZ.get(8.0).add(-4.8);

  const registerDynamicPoint = (pt) => {
    const px = Number(pt.x.toFixed(2));
    const pz = Number(pt.z.toFixed(2));
    const k = ensureNode(px, pz);

    // Check if point lies directly on a North-South corridor
    let attached = false;
    for (const cx of CORRIDOR_X) {
      if (Math.abs(px - cx) < 0.08) {
        zStopsOnX.get(cx).add(pz);
        ensureNode(cx, pz);
        if (k !== keyOf(cx, pz)) connect(k, keyOf(cx, pz));
        attached = true;
      }
    }
    // Check if point lies directly on a Cross-Aisle (e.g., Rear Boulevard z = -8.4 or Front z = 8.0)
    for (const cz of CROSS_Z) {
      if (Math.abs(pz - cz) < 0.08) {
        xStopsOnZ.get(cz).add(px);
        ensureNode(px, cz);
        if (k !== keyOf(px, cz)) connect(k, keyOf(px, cz));
        attached = true;
      }
    }

    // Special landmarks (Entrance at z=10.4, Checkout at z=9.8) connect perpendicular to Front Boulevard z=8.0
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
        // Snap perpendicular to nearest North-South corridor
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

  // Ensure base grid intersections
  for (const cx of CORRIDOR_X) {
    for (const cz of CROSS_Z) {
      ensureNode(cx, cz);
    }
  }

  const startKey = registerDynamicPoint(startPt);
  const endKey = registerDynamicPoint(endPt);

  // Connect collinear segments along each North-South corridor
  for (const [cx, zSet] of zStopsOnX.entries()) {
    const sortedZ = Array.from(zSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedZ.length - 1; i++) {
      const k1 = ensureNode(cx, sortedZ[i]);
      const k2 = ensureNode(cx, sortedZ[i + 1]);
      connect(k1, k2);
    }
  }

  // Connect collinear segments along each East-West cross-aisle
  for (const [cz, xSet] of xStopsOnZ.entries()) {
    const sortedX = Array.from(xSet).sort((a, b) => a - b);
    for (let i = 0; i < sortedX.length - 1; i++) {
      const k1 = ensureNode(sortedX[i], cz);
      const k2 = ensureNode(sortedX[i + 1], cz);
      connect(k1, k2);
    }
  }

  // Dijkstra shortest path
  const dist = new Map();
  const prev = new Map();
  const visited = new Set();

  for (const k of nodes.keys()) dist.set(k, Infinity);
  dist.set(startKey, 0);

  while (visited.size < nodes.size) {
    let u = null;
    let best = Infinity;
    for (const [k, d] of dist.entries()) {
      if (!visited.has(k) && d < best) {
        best = d;
        u = k;
      }
    }
    if (!u || u === endKey) break;
    visited.add(u);

    for (const edge of adj.get(u) || []) {
      if (visited.has(edge.to)) continue;
      const alt = best + edge.weight;
      if (alt < dist.get(edge.to)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, u);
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
  return path.length ? path : [nodes.get(startKey), nodes.get(endKey)];
}

/**
 * Simplifies collinear intermediate points and rounds sharp 90-degree corners
 * so the 3D floor path ribbon curves cleanly at aisle intersections.
 */
function smoothOrthogonalPolyline(rawPoints, cornerRadius = 0.75) {
  if (rawPoints.length <= 2) return rawPoints;

  // Deduplicate consecutive identical points
  const deduped = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    if (distXZ(rawPoints[i], deduped[deduped.length - 1]) > 0.04) {
      deduped.push(rawPoints[i]);
    }
  }

  // Collapse strictly collinear intermediate points (unless marked as a stop)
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
      // Keep non-collinear corners OR 180-degree U-turns (dot < -0.9)
      if (dot > 0.998) continue;
    }
    simplified.push(b);
  }
  simplified.push(deduped[deduped.length - 1]);

  // Fillet corners
  const smoothed = [simplified[0]];
  for (let i = 1; i < simplified.length - 1; i++) {
    const prev = simplified[i - 1];
    const curr = simplified[i];
    const next = simplified[i + 1];

    const d1 = distXZ(prev, curr);
    const d2 = distXZ(curr, next);
    const r = Math.min(cornerRadius, d1 * 0.38, d2 * 0.38);

    if (r < 0.08) {
      smoothed.push(curr);
      continue;
    }

    const dir1 = { x: (prev.x - curr.x) / d1, z: (prev.z - curr.z) / d1 };
    const dir2 = { x: (next.x - curr.x) / d2, z: (next.z - curr.z) / d2 };

    // Skip filleting on 180-degree turnaround at an item stop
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
      // Quadratic Bezier through curr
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
 * Orders shopping cart items into an optimal serpentine walking sequence
 * grouped cleanly by corridor (A -> B -> C -> D) and constructs the full 3D path
 * from Entrance -> All Selected Bays -> Checkout.
 *
 * @param {Array<{ product: Object, quantity: number }>} cartEntries
 */
export function buildOptimalShoppingRoute(cartEntries) {
  const entrancePt = {
    x: STORE_CONFIG.landmarks.entrance.position.x,
    z: 9.8,
  };
  const checkoutPt = {
    x: STORE_CONFIG.landmarks.checkout.position.x,
    z: 9.4,
  };

  if (!cartEntries || cartEntries.length === 0) {
    return {
      orderedItems: [],
      corridorGroups: [],
      stops: [],
      polyline: [],
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
    };
  }

  // Group items by corridor order A -> B -> C -> D
  const corridorOrder = ['A', 'B', 'C', 'D'];
  const byCorridor = new Map(corridorOrder.map((c) => [c, []]));
  for (const entry of cartEntries) {
    const c = entry.product.corridor || 'A';
    if (!byCorridor.has(c)) byCorridor.set(c, []);
    byCorridor.get(c).push(entry);
  }

  const orderedItems = [];
  let currentCursor = { ...entrancePt };

  for (const corridorCode of corridorOrder) {
    const items = byCorridor.get(corridorCode) || [];
    if (items.length === 0) continue;

    // Determine whether we are closer to the Front (+Z) or Rear (-Z) of this corridor
    const avgFrontDist = Math.abs(currentCursor.z - 6.0);
    const avgRearDist = Math.abs(currentCursor.z - -8.4);
    const sweepFrontToRear = avgFrontDist <= avgRearDist;

    items.sort((a, b) => {
      const za = a.product.walkPoint.z;
      const zb = b.product.walkPoint.z;
      if (Math.abs(za - zb) > 0.2) {
        return sweepFrontToRear ? zb - za : za - zb;
      }
      // Secondary tie-breaker along X (for rear perimeter wall bays)
      return sweepFrontToRear
        ? b.product.walkPoint.x - a.product.walkPoint.x
        : a.product.walkPoint.x - b.product.walkPoint.x;
    });

    for (const entry of items) {
      orderedItems.push(entry);
      currentCursor = { ...entry.product.walkPoint };
    }
  }

  // Deduplicate physical bay stops (multiple items in the same bay share one walking stop number!)
  const stops = [];
  const bayStopIndex = new Map();

  orderedItems.forEach((entry) => {
    const bCode = entry.product.bayCode;
    if (!bayStopIndex.has(bCode)) {
      const stopNumber = stops.length + 1;
      const stopObj = {
        stopNumber,
        bayCode: bCode,
        corridor: entry.product.corridor,
        corridorSector: entry.product.corridorSector,
        locationLabelAr: entry.product.locationLabelAr,
        receiptBadgeAr: entry.product.receiptBadgeAr,
        walkPoint: entry.product.walkPoint,
        rackPosition: entry.product.coordinates,
        items: [entry],
      };
      stops.push(stopObj);
      bayStopIndex.set(bCode, stopObj);
    } else {
      bayStopIndex.get(bCode).items.push(entry);
    }
    entry.stopNumber = bayStopIndex.get(bCode).stopNumber;
  });

  // Build corridor groups for the Location Receipt ("فاتورة المواقع")
  const corridorGroups = [];
  for (const corridorCode of corridorOrder) {
    const groupEntries = orderedItems.filter((e) => e.product.corridor === corridorCode);
    if (groupEntries.length > 0) {
      const meta = STORE_CONFIG.corridors[corridorCode];
      corridorGroups.push({
        corridor: corridorCode,
        nameAr: meta.nameAr,
        subtitleAr: meta.subtitleAr,
        color: meta.color,
        entries: groupEntries,
      });
    }
  }

  // Stitch shortest orthogonal walkway paths: Entrance -> Stop 1 -> Stop 2 ... -> Checkout
  const waypoints = [entrancePt, ...stops.map((s) => s.walkPoint), checkoutPt];
  const rawChain = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = shortestWalkwayPath(waypoints[i], waypoints[i + 1]);
    if (i === 0) {
      rawChain.push(...seg);
    } else {
      rawChain.push(...seg.slice(1));
    }
  }

  const polyline = smoothOrthogonalPolyline(rawChain, 0.7);

  let totalDist = 0;
  for (let i = 1; i < polyline.length; i++) {
    totalDist += distXZ(polyline[i - 1], polyline[i]);
  }
  // Scale virtual meters to real hypermarket aisle distance (~2.4x display scale)
  const realWalkMeters = Math.round(totalDist * 2.2);
  const estimatedMinutes = Math.max(2, Math.ceil(realWalkMeters / 45 + orderedItems.length * 0.45));

  return {
    orderedItems,
    corridorGroups,
    stops,
    polyline,
    totalDistanceMeters: realWalkMeters,
    estimatedMinutes,
  };
}
