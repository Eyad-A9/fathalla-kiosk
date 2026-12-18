/**
 * Fathalla Market 3D Wayfinding Kiosk — Deterministic Store Layout & Coordinate System
 *
 * Coordinate Convention (Meters, Three.js Right-Handed Y-Up):
 *   X ∈ [-18, +18] : West (-X, Detergents/Checkout) to East (+X, Produce/Entrance)
 *   Y ∈ [0, 5]     : Floor (0) to Ceiling/Signage (4.2m)
 *   Z ∈ [-14, +14] : Rear Chiller Wall (-Z) to Front Glass Entrance/Checkouts (+Z)
 *
 * Every bay (A01..A16, B01..B16, C01..C16, D01..D16) defines:
 *   - Exact 3D rack position (x, z) and facing direction ('+X', '-X', '+Z')
 *   - Fixture archetype ('produce' | 'bakery' | 'gondola' | 'butcher' | 'fridge')
 *   - Exact customer standing waypoint (walkX, walkZ) on the orthogonal walkway network
 *   - Shelf levels 1..4 mapped to exact Y heights in meters
 */

export const STORE_CONFIG = {
  branchNameAr: 'فتح الله ماركت - فرع تجريبي',
  branchNameEn: 'Fathalla Market — Smart Pilot Branch',
  dimensions: { width: 36, depth: 28, wallHeight: 3.9 },

  // Optional custom Blender/CAD floor plan hook (.glb / .gltf).
  // Set enabled: true and url: './assets/custom-store.glb' to load an external model.
  customFloorPlanGLB: {
    enabled: false,
    url: './assets/fathalla-floorplan.glb',
    scale: 1.0,
    position: [0, 0, 0],
    rotationY: 0,
    hideProceduralFixtures: false,
  },

  // Shelf Level -> Exact Y height (meters) for levels 1..4
  shelfHeights: {
    1: 0.44,
    2: 0.90,
    3: 1.36,
    4: 1.80,
  },

  // Key Store Landmarks
  landmarks: {
    entrance: {
      id: 'entrance',
      labelAr: 'المدخل الرئيسي (أنت هنا)',
      labelEn: 'ENTRANCE · YOU ARE HERE',
      position: { x: 11.0, y: 0.06, z: 10.4 },
      walkNode: 'ENT',
    },
    checkout: {
      id: 'checkout',
      labelAr: 'منطقة الكاشير والمحاسبة',
      labelEn: 'CHECKOUT LANES 1–5',
      position: { x: -4.8, y: 0.06, z: 10.6 },
      walkNode: 'CHK',
    },
  },

  // Camera Presets matching Arabic Kiosk Toolbar buttons
  cameraPresets: {
    overview: {
      id: 'overview',
      labelAr: 'نظرة عامة',
      position: { x: -0.1, y: 29.5, z: 28.0 },
      target: { x: -0.1, y: 0.2, z: 2.0 },
    },
    entrance: {
      id: 'entrance',
      labelAr: 'المدخل',
      position: { x: 15.2, y: 8.6, z: 18.2 },
      target: { x: 10.5, y: 1.0, z: 9.0 },
    },
    checkout: {
      id: 'checkout',
      labelAr: 'الكاشير',
      position: { x: -5.0, y: 9.5, z: 19.2 },
      target: { x: -4.8, y: 1.0, z: 10.0 },
    },
    reset: {
      id: 'reset',
      labelAr: 'إعادة ضبط',
      position: { x: 2.8, y: 26.5, z: 25.5 },
      target: { x: 0.2, y: 0.3, z: 1.9 },
    },
  },

  // Orthogonal Walkway Corridors
  corridors: {
    A: {
      code: 'A',
      nameAr: 'ممر A',
      subtitleAr: 'فواكه · مخبوزات · مشروبات',
      walkX: 10.5,
      order: 1,
      color: '#16A34A',
    },
    B: {
      code: 'B',
      nameAr: 'ممر B',
      subtitleAr: 'مشروبات · معلبات · لحوم',
      walkX: 3.5,
      order: 2,
      color: '#EA580C',
    },
    C: {
      code: 'C',
      nameAr: 'ممر C',
      subtitleAr: 'ألبان · أجبان · بقالة',
      walkX: -3.5,
      order: 3,
      color: '#0284C7',
    },
    D: {
      code: 'D',
      nameAr: 'ممر D',
      subtitleAr: 'منظفات · عناية منزلية',
      walkX: -10.5,
      order: 4,
      color: '#7C3AED',
    },
  },

  // Cross-aisle Z coordinates connecting all North-South corridors
  crossAislesZ: {
    front: 8.0,
    middle: 0.0,
    rear: -8.4,
  },
};

// Category Visual Palette & Metadata (All 7 required Arabic chips)
export const CATEGORIES = [
  { id: 'all', labelAr: 'الكل', icon: '🏪', color: '#EA580C', bgLight: '#FFF7ED' },
  { id: 'ألبان', labelAr: 'ألبان', icon: '🥛', color: '#0284C7', bgLight: '#F0F9FF' },
  { id: 'مخبوزات', labelAr: 'مخبوزات', icon: '🥐', color: '#D97706', bgLight: '#FFFBEB' },
  { id: 'منظفات', labelAr: 'منظفات', icon: '🫧', color: '#7C3AED', bgLight: '#F5F3FF' },
  { id: 'مشروبات', labelAr: 'مشروبات', icon: '🧃', color: '#0D9488', bgLight: '#F0FDFA' },
  { id: 'لحوم', labelAr: 'لحوم', icon: '🥩', color: '#DC2626', bgLight: '#FEF2F2' },
  { id: 'معلبات', labelAr: 'معلبات', icon: '🥫', color: '#EA580C', bgLight: '#FFF7ED' },
  { id: 'فواكه', labelAr: 'فواكه', icon: '🍎', color: '#16A34A', bgLight: '#F0FDF4' },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/**
 * Deterministically builds all 64 addressable bays (A01..A16, B01..B16, C01..C16, D01..D16).
 * Each corridor has:
 *   - 6 East-side bays (3 Front block + 3 Rear block)
 *   - 6 West-side bays (3 Front block + 3 Rear block)
 *   - 4 Rear perimeter wall bays (along Z = -10.8 facing +Z into rear boulevard Z = -8.4)
 */
function buildDeterministicBayRegistry() {
  const registry = {};
  const frontZ = [5.45, 3.80, 2.15]; // Sectors 1, 1, 2
  const rearZ = [-2.15, -3.80, -5.45]; // Sectors 3, 3, 4
  const frontSectors = [1, 1, 2];
  const rearSectors = [3, 3, 4];

  const register = ({
    corridor,
    bayNum,
    sector,
    x,
    z,
    facing,
    fixtureType,
    zoneAr,
    width = 1.62,
    depth = 0.92,
    walkX,
    walkZ,
  }) => {
    const numStr = String(bayNum).padStart(2, '0');
    const bayCode = `${corridor}${numStr}`;
    const corridorSector = `${corridor}${sector}`;
    registry[bayCode] = {
      bayCode,
      bayNum,
      corridor,
      sector,
      corridorSector,
      labelAr: `ممر ${corridorSector} · صف ${bayCode}`,
      shortBadgeAr: `ممر ${corridorSector} | صف ${bayCode}`,
      x,
      z,
      width,
      depth,
      facing, // '+X', '-X', or '+Z'
      fixtureType, // 'produce' | 'bakery' | 'gondola' | 'butcher' | 'fridge'
      zoneAr,
      walkX,
      walkZ,
    };
  };

  // --- CORRIDOR A (walkX = 10.5) ---
  // A01..A03: Fresh Produce East Stands (Front)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'A',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'produce',
      zoneAr: 'جزر الفواكه الطازجة',
      depth: 1.25,
      walkX: 10.5,
      walkZ: z,
    });
  });
  // A04..A06: Fresh Bakery East Counters (Rear)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'A',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'bakery',
      zoneAr: 'مخبوزات وعيش طازج',
      depth: 1.2,
      walkX: 10.5,
      walkZ: z,
    });
  });
  // A07..A09: Gondola AB East Face (Front — Seasonal Fruits & Natural Juices)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'A',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: 7.52,
      z,
      facing: '+X',
      fixtureType: idx < 2 ? 'produce' : 'gondola',
      zoneAr: idx < 2 ? 'فواكه موسمية مختارة' : 'عصائر طبيعية',
      walkX: 10.5,
      walkZ: z,
    });
  });
  // A10..A12: Gondola AB East Face (Rear — Tea, Coffee & Hot Drinks)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'A',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 7.52,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'شاي وقهوة ومشروبات',
      walkX: 10.5,
      walkZ: z,
    });
  });
  // A13..A16: Rear Bakery Oven & Pastry Showcase (Z = -10.8)
  [13.3, 11.5, 9.7, 7.9].forEach((x, idx) => {
    register({
      corridor: 'A',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'bakery',
      zoneAr: 'فرن وحلواني فتح الله',
      width: 1.72,
      depth: 1.15,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR B (walkX = 3.5) ---
  // B01..B03: Gondola AB West Face (Front — Water & Soft Drinks)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'B',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: 6.48,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'مياه ومشروبات غازية',
      walkX: 3.5,
      walkZ: z,
    });
  });
  // B04..B06: Gondola AB West Face (Rear — Family Juices & Malt Drinks)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'B',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: 6.48,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'عصائر ومشروبات عائلية',
      walkX: 3.5,
      walkZ: z,
    });
  });
  // B07..B09: Gondola BC East Face (Front — Canned Tuna, Foul, Tomato Paste)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'B',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: 0.52,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'معلبات وتونة وبقوليات',
      walkX: 3.5,
      walkZ: z,
    });
  });
  // B10..B12: Gondola BC East Face (Rear — Egyptian Rice, Pasta & Oils)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'B',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 0.52,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'أرز ومكرونة وزيوت',
      walkX: 3.5,
      walkZ: z,
    });
  });
  // B13..B16: Rear Fresh Butchery & Poultry Counter (Z = -10.85)
  [5.75, 3.95, 2.15, 0.35].forEach((x, idx) => {
    register({
      corridor: 'B',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'butcher',
      zoneAr: 'جزارة اللحوم والدواجن الطازجة',
      width: 1.72,
      depth: 1.2,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR C (walkX = -3.5) ---
  // C01..C03: Gondola BC West Face (Front — Honey, Jam, Halawa & Olives)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'C',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -0.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'عسل ومربى وحلاوة ومعلبات',
      walkX: -3.5,
      walkZ: z,
    });
  });
  // C04..C06: Gondola BC West Face (Rear — UHT Milk & Cream)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'C',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: -0.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'ألبان معقمة وحليب بودرة',
      walkX: -3.5,
      walkZ: z,
    });
  });
  // C07..C09: Gondola CD East Face (Front — Cheese Spreads, Ghee & Butter)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'C',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: -6.48,
      z,
      facing: '+X',
      fixtureType: 'fridge',
      zoneAr: 'ثلاجات الزبدة والأجبان',
      walkX: -3.5,
      walkZ: z,
    });
  });
  // C10..C12: Gondola CD East Face (Rear — Yogurt, Rayeb & Desserts)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'C',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: -6.48,
      z,
      facing: '+X',
      fixtureType: 'fridge',
      zoneAr: 'ثلاجات الزبادي والرايب',
      walkX: -3.5,
      walkZ: z,
    });
  });
  // C13..C16: Rear Multi-Deck Dairy & Deli Cheese Chiller Wall (Z = -10.85)
  [-1.75, -3.55, -5.35, -7.15].forEach((x, idx) => {
    register({
      corridor: 'C',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'fridge',
      zoneAr: 'ثلاجات الألبان والأجبان الطازجة',
      width: 1.72,
      depth: 1.15,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR D (walkX = -10.5) ---
  // D01..D03: Gondola CD West Face (Front — Paper Goods & Facial Tissues)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'D',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -7.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'مناديل ومنتجات ورقية',
      walkX: -10.5,
      walkZ: z,
    });
  });
  // D04..D06: Gondola CD West Face (Rear — Dishwashing Liquids & Sponges)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'D',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: -7.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'منظفات الأطباق والمطبخ',
      walkX: -10.5,
      walkZ: z,
    });
  });
  // D07..D09: West Wall Gondola (Front — Automatic Laundry Detergents & Softeners)
  frontZ.forEach((z, idx) => {
    register({
      corridor: 'D',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: -14.2,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'مساحيق الغسيل ومنعمات الأقمشة',
      walkX: -10.5,
      walkZ: z,
    });
  });
  // D10..D12: West Wall Gondola (Rear — Disinfectants, Bleach & Floor Cleaners)
  rearZ.forEach((z, idx) => {
    register({
      corridor: 'D',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: -14.2,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'المطهرات والكلور ومنظفات الأرضيات',
      walkX: -10.5,
      walkZ: z,
    });
  });
  // D13..D16: Rear West Bulk Detergents & Home Care Wall (Z = -10.85)
  [-9.15, -10.95, -12.75, -14.55].forEach((x, idx) => {
    register({
      corridor: 'D',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'gondola',
      zoneAr: 'عبوات التوفير للمنظفات',
      width: 1.72,
      depth: 1.05,
      walkX: x,
      walkZ: -8.4,
    });
  });

  return registry;
}

export const BAY_REGISTRY = buildDeterministicBayRegistry();

/**
 * Resolves exact 3D product shelf coordinates and metadata from a deterministic bayCode + shelfLevel.
 * Editing a bay's coordinates in BAY_REGISTRY automatically updates both the 3D rack AND product pins!
 *
 * @param {string} bayCode - e.g. 'A02', 'B12', 'C14', 'D10'
 * @param {number} shelfLevel - 1 (bottom) .. 4 (top)
 * @param {number} lateralOffset - optional offset along bay width in meters (-0.45 .. +0.45)
 */
export function resolveProductLocation(bayCode, shelfLevel = 2, lateralOffset = 0) {
  const bay = BAY_REGISTRY[bayCode];
  if (!bay) {
    throw new Error(`Unknown bayCode "${bayCode}" in storeLayout.js`);
  }

  const clampedShelf = Math.max(1, Math.min(4, shelfLevel));
  // Produce and butcher counters have lower ergonomic display heights
  let y = STORE_CONFIG.shelfHeights[clampedShelf];
  if (bay.fixtureType === 'produce') {
    y = 0.72 + (clampedShelf - 1) * 0.16;
  } else if (bay.fixtureType === 'butcher') {
    y = 0.88 + (clampedShelf - 1) * 0.12;
  } else if (bay.fixtureType === 'bakery') {
    y = 0.65 + (clampedShelf - 1) * 0.26;
  }

  // Push product marker slightly toward the aisle-facing edge of the shelf
  const frontOutset = 0.34;
  let x = bay.x;
  let z = bay.z;

  if (bay.facing === '+X') {
    x += frontOutset;
    z += lateralOffset;
  } else if (bay.facing === '-X') {
    x -= frontOutset;
    z += lateralOffset;
  } else if (bay.facing === '+Z') {
    z += frontOutset;
    x += lateralOffset;
  }

  return {
    corridor: bay.corridor,
    sector: bay.sector,
    corridorSector: bay.corridorSector,
    bayCode: bay.bayCode,
    bayNum: bay.bayNum,
    shelfLevel: clampedShelf,
    zoneAr: bay.zoneAr,
    locationLabelAr: `ممر ${bay.corridorSector} · صف ${bay.bayCode}`,
    receiptBadgeAr: `ممر ${bay.corridorSector} | صف ${bay.bayCode}`,
    shelfLabelAr: `رف ${clampedShelf}`,
    codeEn: `${bay.corridorSector} · ${bay.bayCode} · S${clampedShelf}`,
    coordinates: {
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      z: Number(z.toFixed(2)),
    },
    walkPoint: {
      x: Number(bay.walkX.toFixed(2)),
      y: 0.06,
      z: Number(bay.walkZ.toFixed(2)),
    },
    facing: bay.facing,
  };
}
