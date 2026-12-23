/**
 * Fathalla Market 3D Wayfinding Kiosk — 2-Floor Deterministic Store Layout & Coordinate System
 *
 * Coordinate Convention (Meters, Three.js Right-Handed Y-Up):
 *   X ∈ [-18, +18] : West (-X, Detergents/Checkout/Elevator) to East (+X, Produce/Entrance)
 *   Y ∈ [0, 14]    : Floor 1 at Y=0, Floor 2 at Y=4.8 (or exploded Y=9.2 in Dual-Floor view)
 *   Z ∈ [-14, +14] : Rear Wall (-Z) to Front Glass Entrance/Checkouts/Escalators (+Z)
 *
 * Single Source of Truth:
 *   Every bay across Floor 1 (A01..D16) and Floor 2 (E01..H16) — 128 bays total — defines:
 *   - Floor ('F1' | 'F2'), Aisle/Corridor ('A'..'H'), Bay Number (1..16), Side ('east' | 'west' | 'rear')
 *   - Exact 3D rack position (x, z) and facing direction ('+X', '-X', '+Z')
 *   - Fixture archetype ('produce' | 'bakery' | 'gondola' | 'butcher' | 'fridge' | 'electronics' | 'houseware' | 'apparel' | 'toys' | 'bulk')
 *   - Exact customer standing waypoint (walkX, walkZ) on the orthogonal walkway network
 *   - 4 distinct physical shelf deck heights (Level 1 = bottom .. Level 4 = top)
 */

export const STORE_CONFIG = {
  branchNameAr: 'فتح الله ماركت - فرع هايبر ماركت الذكي',
  branchNameEn: 'Fathalla Market — Two-Floor Smart Hypermarket',
  dimensions: { width: 36, depth: 28, wallHeight: 3.9 },

  // Multi-floor definitions & elevations
  floors: {
    F1: {
      id: 'F1',
      number: 1,
      labelAr: 'الدور الأرضي (F1)',
      shortAr: 'الدور الأرضي',
      badgeAr: 'F1',
      subtitleAr: 'البقالة · الألبان · المخبوزات · اللحوم · الفواكه',
      baseY: 0.0,
      explodedY: 0.0,
      corridors: ['A', 'B', 'C', 'D'],
    },
    F2: {
      id: 'F2',
      number: 2,
      labelAr: 'الدور التاني (F2)',
      shortAr: 'الدور التاني',
      badgeAr: 'F2',
      subtitleAr: 'أجهزة منزلية · أدوات مطبخ · ملابس ومفروشات · ألعاب · عبوات عائلية',
      baseY: 4.8,
      explodedY: 9.2,
      corridors: ['E', 'F', 'G', 'H'],
    },
  },

  // Optional custom Blender/CAD floor plan hook (.glb / .gltf).
  customFloorPlanGLB: {
    enabled: false,
    url: './assets/fathalla-floorplan.glb',
    scale: 1.0,
    position: [0, 0, 0],
    rotationY: 0,
    hideProceduralFixtures: false,
  },

  // Standard 4-tier Gondola/Fridge Shelf Deck Top Surfaces (meters above floor slab)
  shelfHeights: {
    1: 0.36,
    2: 0.82,
    3: 1.28,
    4: 1.74,
  },

  // Key Store Landmarks & Vertical Connectors (Matching X/Z footprints across F1 & F2)
  landmarks: {
    entrance: {
      id: 'entrance',
      floor: 'F1',
      labelAr: 'المدخل الرئيسي (أنت هنا)',
      labelEn: 'ENTRANCE · YOU ARE HERE',
      position: { x: 11.0, y: 0.06, z: 10.4 },
      walkPoint: { x: 11.0, z: 9.8 },
      walkNode: 'ENT',
    },
    checkout: {
      id: 'checkout',
      floor: 'F1',
      labelAr: 'منطقة الكاشير والمحاسبة',
      labelEn: 'CHECKOUT LANES 1–5',
      position: { x: -4.8, y: 0.06, z: 10.6 },
      walkPoint: { x: -4.8, z: 9.4 },
      walkNode: 'CHK',
    },
  },

  // Vertical Connectors between F1 and F2 (Escalators in Front-Center Atrium, Elevator in West-Front Lobby)
  verticalConnectors: {
    escalatorUp: {
      id: 'escalatorUp',
      type: 'escalator',
      direction: 'up',
      labelAr: 'السلم الكهربائي (صعود للدور التاني)',
      shortAr: 'سلم صعود ⬆',
      actionAr: '⬆ اصعد للدور التاني عبر السلم الكهربائي',
      // East-to-West incline inside Front-Center Atrium (X: 7.0 -> 2.3, Z: 10.05)
      f1Point: { x: 7.0, z: 9.4 },
      f2Point: { x: 2.3, z: 9.4 },
      f1Visual: { x: 6.85, z: 10.1 },
      f2Visual: { x: 2.55, z: 10.1 },
      centerXZ: { x: 4.7, z: 10.65 },
      equivalentWalkMeters: 12,
    },
    escalatorDown: {
      id: 'escalatorDown',
      type: 'escalator',
      direction: 'down',
      labelAr: 'السلم الكهربائي (نزول للدور الأرضي)',
      shortAr: 'سلم نزول ⬇',
      actionAr: '⬇ انزل للدور الأرضي عبر السلم الكهربائي',
      // East-to-West descent parallel to Up escalator (X: 7.1 -> 2.3, Z: 11.25)
      f2Point: { x: 7.1, z: 9.4 },
      f1Point: { x: 2.3, z: 9.4 },
      f2Visual: { x: 6.85, z: 11.25 },
      f1Visual: { x: 2.55, z: 11.25 },
      centerXZ: { x: 4.7, z: 10.65 },
      equivalentWalkMeters: 12,
    },
    elevator: {
      id: 'elevator',
      type: 'elevator',
      direction: 'both',
      labelAr: 'المصعد الكهربائي (F1 ⇅ F2)',
      shortAr: 'المصعد 🛗',
      actionUpAr: '🛗 اصعد للدور التاني عبر المصعد الكهربائي',
      actionDownAr: '🛗 انزل للدور الأرضي عبر المصعد الكهربائي',
      // Identical X/Z shaft coordinates on both F1 and F2 (West-Front Lobby)
      f1Point: { x: -13.0, z: 9.5 },
      f2Point: { x: -13.0, z: 9.5 },
      shaftXZ: { x: -13.0, z: 10.85 },
      equivalentWalkMeters: 15,
    },
    // Atrium slab cutout bounds on F2 so floor deck has a realistic architectural well opening
    atriumOpeningF2: {
      minX: 2.45,
      maxX: 6.95,
      minZ: 9.55,
      maxZ: 11.85,
    },
  },

  // Camera Presets (adapts per active floor View: F1, F2, or BOTH)
  // Framed closer so the 3D hypermarket fills ~88-94% of the usable viewport while keeping 100% of the store,
  // rear perimeter departments, and flat floor plates visible between .map-hud-top and #mapRouteStatusBanner.
  cameraPresets: {
    overview: {
      id: 'overview',
      labelAr: 'نظرة عامة',
      position: { x: 0.0, y: 35.2, z: 31.4 },
      target: { x: 0.0, y: 0.5, z: -0.5 },
    },
    overviewF2: {
      id: 'overviewF2',
      labelAr: 'نظرة الدور التاني',
      position: { x: 0.0, y: 39.8, z: 30.6 },
      target: { x: 0.0, y: 5.3, z: -0.5 },
    },
    overviewBoth: {
      id: 'overviewBoth',
      labelAr: 'عرض الدورين',
      position: { x: 6.2, y: 41.2, z: 40.4 },
      target: { x: -1.3, y: 4.9, z: -1.1 },
    },
    entrance: {
      id: 'entrance',
      labelAr: 'المدخل',
      position: { x: 15.2, y: 8.6, z: 18.2 },
      target: { x: 10.5, y: 1.0, z: 9.0 },
    },
    escalator: {
      id: 'escalator',
      labelAr: 'السلم الكهربائي',
      position: { x: 8.2, y: 12.5, z: 21.5 },
      target: { x: 4.7, y: 2.6, z: 10.5 },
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
      position: { x: 0.0, y: 35.2, z: 31.4 },
      target: { x: 0.0, y: 0.5, z: -0.5 },
    },
  },

  // Orthogonal Walkway Corridors across F1 (A..D) and F2 (E..H) — Strictly Non-Blue Palette
  corridors: {
    // -------- FLOOR 1 (الدور الأرضي) --------
    A: {
      code: 'A',
      aisleNumber: 1,
      floor: 'F1',
      nameAr: 'ممر A',
      floorDecalTitleAr: 'ممر A · الخضار والفاكهة',
      subtitleAr: 'المخبوزات · المشروبات',
      walkX: 10.5,
      order: 1,
      color: '#16A34A',
    },
    B: {
      code: 'B',
      aisleNumber: 2,
      floor: 'F1',
      nameAr: 'ممر B',
      floorDecalTitleAr: 'ممر B · المشروبات والمعلبات',
      subtitleAr: 'اللحوم الطازجة',
      walkX: 3.5,
      order: 2,
      color: '#EA580C',
    },
    C: {
      code: 'C',
      aisleNumber: 3,
      floor: 'F1',
      nameAr: 'ممر C',
      floorDecalTitleAr: 'ممر C · الألبان',
      subtitleAr: 'الجبنات · البقالة',
      walkX: -3.5,
      order: 3,
      color: '#CA8A04',
    },
    D: {
      code: 'D',
      aisleNumber: 4,
      floor: 'F1',
      nameAr: 'ممر D',
      floorDecalTitleAr: 'ممر D · المنظفات والورقيات',
      subtitleAr: 'العناية اليومية',
      walkX: -10.5,
      order: 4,
      color: '#7C3AED',
    },

    // -------- FLOOR 2 (الدور التاني) --------
    E: {
      code: 'E',
      aisleNumber: 5,
      floor: 'F2',
      nameAr: 'ممر E',
      floorDecalTitleAr: 'ممر E · الأجهزة المنزلية',
      subtitleAr: 'الشاشات · الإلكترونيات',
      walkX: 10.5,
      order: 5,
      color: '#B45309',
    },
    F: {
      code: 'F',
      aisleNumber: 6,
      floor: 'F2',
      nameAr: 'ممر F',
      floorDecalTitleAr: 'ممر F · أدوات المطبخ',
      subtitleAr: 'أدوات منزلية · أواني',
      walkX: 3.5,
      order: 6,
      color: '#C2410C',
    },
    G: {
      code: 'G',
      aisleNumber: 7,
      floor: 'F2',
      nameAr: 'ممر G',
      floorDecalTitleAr: 'ممر G · الملابس والمفروشات',
      subtitleAr: 'الألعاب · المستلزمات المدرسية',
      walkX: -3.5,
      order: 7,
      color: '#C026D3',
    },
    H: {
      code: 'H',
      aisleNumber: 8,
      floor: 'F2',
      nameAr: 'ممر H',
      floorDecalTitleAr: 'ممر H · العبوات العائلية',
      subtitleAr: 'منظفات · ورقيات',
      walkX: -10.5,
      order: 8,
      color: '#65A30D',
    },
  },

  // Cross-aisle Z coordinates connecting all North-South corridors on both floors
  crossAislesZ: {
    front: 8.0,
    middle: 0.0,
    rear: -8.4,
  },
};

// STRICT COLOR RULE: Blue (#2563EB) is strictly reserved EXCLUSIVELY for the Cashier / Checkout path & highlight.
export const CASHIER_ROUTE_COLOR = '#2563EB';

// Distinct Non-Blue / Non-Cyan contrast palette for active product departments
export const NON_BLUE_CONTRAST_PALETTE = [
  '#16A34A', // Emerald Green
  '#7C3AED', // Royal Purple
  '#EA580C', // Warm Orange
  '#CA8A04', // Saffron Gold
  '#DC2626', // Crimson Red
  '#C026D3', // Deep Magenta
  '#65A30D', // Olive Lime
  '#E11D48', // Coral Rose
  '#B45309', // Warm Bronze
  '#9333EA', // Orchid Violet
];

// Category Visual Palette & Metadata spanning both F1 and F2 (Zero Blue / Zero Cyan!)
export const CATEGORIES = [
  { id: 'all', labelAr: 'الكل', floor: 'ALL', color: '#C2410C', bgLight: '#FFF7ED' },
  // Floor 1 Departments
  { id: 'ألبان', labelAr: 'الألبان والجبنات', floor: 'F1', color: '#CA8A04', bgLight: '#FEFCE8' },
  { id: 'مخبوزات', labelAr: 'المخبوزات', floor: 'F1', color: '#D97706', bgLight: '#FFFBEB' },
  { id: 'فواكه', labelAr: 'الفواكه والخضار', floor: 'F1', color: '#16A34A', bgLight: '#F0FDF4' },
  { id: 'لحوم', labelAr: 'اللحوم والدواجن', floor: 'F1', color: '#DC2626', bgLight: '#FEF2F2' },
  { id: 'معلبات', labelAr: 'البقالة والمعلبات', floor: 'F1', color: '#EA580C', bgLight: '#FFF7ED' },
  { id: 'مشروبات', labelAr: 'المشروبات', floor: 'F1', color: '#E11D48', bgLight: '#FFF1F2' },
  { id: 'منظفات', labelAr: 'المنظفات', floor: 'F1', color: '#7C3AED', bgLight: '#F5F3FF' },
  // Floor 2 Departments
  { id: 'أجهزة منزلية', labelAr: 'الأجهزة المنزلية', floor: 'F2', color: '#B45309', bgLight: '#FEF3C7' },
  { id: 'أدوات مطبخ', labelAr: 'أدوات المطبخ', floor: 'F2', color: '#C2410C', bgLight: '#FFEDD5' },
  { id: 'عبوات عائلية', labelAr: 'العبوات العائلية', floor: 'F2', color: '#65A30D', bgLight: '#F7FEE7' },
  { id: 'ملابس ومفروشات', labelAr: 'الملابس والمفروشات', floor: 'F2', color: '#C026D3', bgLight: '#FDF4FF' },
  { id: 'ألعاب ومكتبية', labelAr: 'الألعاب والمكتبية', floor: 'F2', color: '#9333EA', bgLight: '#FAF5FF' },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/**
 * Assigns a guaranteed unique, high-contrast NON-BLUE color to each active product category
 * in a customer's route so multiple departments are always visually distinct at a glance,
 * while strictly keeping Blue (#2563EB) reserved for الكاشير.
 *
 * @param {string[]} categoryIds
 * @returns {Map<string, string>} categoryId -> hexColor
 */
export function resolveDepartmentRouteColors(categoryIds) {
  const assigned = new Map();
  const usedColors = new Set();

  for (const catId of categoryIds) {
    if (assigned.has(catId)) continue;
    const preferred = CATEGORY_MAP[catId]?.color;
    if (preferred && !usedColors.has(preferred)) {
      assigned.set(catId, preferred);
      usedColors.add(preferred);
    } else {
      const fallback =
        NON_BLUE_CONTRAST_PALETTE.find((c) => !usedColors.has(c)) ||
        NON_BLUE_CONTRAST_PALETTE[assigned.size % NON_BLUE_CONTRAST_PALETTE.length];
      assigned.set(catId, fallback);
      usedColors.add(fallback);
    }
  }
  return assigned;
}

/**
 * Returns the exact 4 physical shelf deck surface heights (local Y in meters above floor slab)
 * for a given fixtureType. Shared by 3D rack builders AND product coordinate resolvers so
 * products and shelf-level highlights always align 1:1 with rendered shelf decks.
 */
export function getBayShelfDeckHeights(fixtureType) {
  switch (fixtureType) {
    case 'produce':
      return { 1: 0.40, 2: 0.68, 3: 0.96, 4: 1.24 };
    case 'bakery':
      return { 1: 0.42, 2: 0.76, 3: 1.10, 4: 1.44 };
    case 'butcher':
      return { 1: 0.44, 2: 0.76, 3: 1.08, 4: 1.40 };
    default:
      // Standard 4-tier Gondolas, Fridges, Electronics, Houseware, Apparel, Toys, Bulk racks
      return STORE_CONFIG.shelfHeights;
  }
}

/**
 * Deterministically builds all 128 addressable bays:
 *   - Floor 1 (F1): A01..A16, B01..B16, C01..C16, D01..D16 (64 bays)
 *   - Floor 2 (F2): E01..E16, F01..F16, G01..G16, H01..H16 (64 bays)
 */
function buildDeterministicBayRegistry() {
  const registry = {};
  const frontZ = [5.45, 3.80, 2.15]; // Sectors 1, 1, 2
  const rearZ = [-2.15, -3.80, -5.45]; // Sectors 3, 3, 4
  const frontSectors = [1, 1, 2];
  const rearSectors = [3, 3, 4];

  const sideFromFacing = (facing) => {
    if (facing === '-X') return 'east';
    if (facing === '+X') return 'west';
    return 'rear';
  };

  const sideLabelAr = (side) => {
    if (side === 'east') return 'الجانب الشرقي';
    if (side === 'west') return 'الجانب الغربي';
    return 'الواجهة الخلفية';
  };

  const register = ({
    floor = 'F1',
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
    const side = sideFromFacing(facing);

    registry[bayCode] = {
      floor,
      bayCode,
      bayNum,
      aisle: corridor,
      corridor,
      sector,
      corridorSector,
      side,
      sideAr: sideLabelAr(side),
      labelAr: `${floor} · ممر ${corridorSector} · صف ${bayCode}`,
      shortBadgeAr: `${floor} | ممر ${corridorSector} | صف ${bayCode}`,
      x,
      z,
      width,
      depth,
      facing, // '+X', '-X', or '+Z'
      fixtureType,
      zoneAr,
      walkX,
      walkZ,
    };
  };

  // =========================================================================
  // FLOOR 1 (الدور الأرضي - F1): Corridors A, B, C, D
  // =========================================================================

  // --- CORRIDOR A (F1, walkX = 10.5) ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'A',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'produce',
      zoneAr: 'جزر الفواكه والخضروات الطازجة',
      depth: 1.22,
      walkX: 10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'A',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'bakery',
      zoneAr: 'مخبوزات وعيش طازج',
      depth: 1.18,
      walkX: 10.5,
      walkZ: z,
    });
  });
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'A',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 7.52,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'شاي وقهوة ومشروبات ساخنة',
      walkX: 10.5,
      walkZ: z,
    });
  });
  [13.3, 11.5, 9.7, 7.9].forEach((x, idx) => {
    register({
      floor: 'F1',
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

  // --- CORRIDOR B (F1, walkX = 3.5) ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'B',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 0.52,
      z,
      facing: '+X',
      fixtureType: 'gondola',
      zoneAr: 'أرز ومكرونة وزيوت وسمن',
      walkX: 3.5,
      walkZ: z,
    });
  });
  [5.75, 3.95, 2.15, 0.35].forEach((x, idx) => {
    register({
      floor: 'F1',
      corridor: 'B',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'butcher',
      zoneAr: 'جزارة اللحوم والدواجن الطازجة',
      width: 1.72,
      depth: 1.18,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR C (F1, walkX = -3.5) ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'C',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -0.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'عسل ومربى وحلاوة وبقالة',
      walkX: -3.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  [-1.75, -3.55, -5.35, -7.15].forEach((x, idx) => {
    register({
      floor: 'F1',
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

  // --- CORRIDOR D (F1, walkX = -10.5) ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
      corridor: 'D',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -7.52,
      z,
      facing: '-X',
      fixtureType: 'gondola',
      zoneAr: 'مناديل ومنتجات ورقية يومية',
      walkX: -10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F1',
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
  [-9.15, -10.95, -12.75, -14.55].forEach((x, idx) => {
    register({
      floor: 'F1',
      corridor: 'D',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'gondola',
      zoneAr: 'العناية الشخصية والمنزلية',
      width: 1.72,
      depth: 1.05,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // =========================================================================
  // FLOOR 2 (الدور التاني - F2): Corridors E, F, G, H (Matching X/Z Grid Above F1)
  // =========================================================================

  // --- CORRIDOR E (F2, walkX = 10.5): Home Appliances & Electronics ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'E',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'electronics',
      zoneAr: 'شاشات سمارت وإلكترونيات منزلية',
      walkX: 10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'E',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: 14.2,
      z,
      facing: '-X',
      fixtureType: 'electronics',
      zoneAr: 'ميكروويف وقلايات هوائية وأفران',
      walkX: 10.5,
      walkZ: z,
    });
  });
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'E',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: 7.52,
      z,
      facing: '+X',
      fixtureType: 'electronics',
      zoneAr: 'خلاطات وكبّات وغلايات كهربائية',
      walkX: 10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'E',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 7.52,
      z,
      facing: '+X',
      fixtureType: 'electronics',
      zoneAr: 'مكاوي بخار ومكانس كهربائية',
      walkX: 10.5,
      walkZ: z,
    });
  });
  [13.3, 11.5, 9.7, 7.9].forEach((x, idx) => {
    register({
      floor: 'F2',
      corridor: 'E',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'electronics',
      zoneAr: 'مراوح وتكييفات وأجهزة موسمية',
      width: 1.72,
      depth: 1.1,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR F (F2, walkX = 3.5): Kitchenware & Houseware ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'F',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: 6.48,
      z,
      facing: '-X',
      fixtureType: 'houseware',
      zoneAr: 'أطقم حلل وطاسات تيفال وجرانيت',
      walkX: 3.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'F',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: 6.48,
      z,
      facing: '-X',
      fixtureType: 'houseware',
      zoneAr: 'صواني فرن وبايركس حراري',
      walkX: 3.5,
      walkZ: z,
    });
  });
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'F',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: 0.52,
      z,
      facing: '+X',
      fixtureType: 'houseware',
      zoneAr: 'علب حفظ الطعام وترامس حرارية',
      walkX: 3.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'F',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: 0.52,
      z,
      facing: '+X',
      fixtureType: 'houseware',
      zoneAr: 'أدوات مائدة ومستلزمات مطبخ',
      walkX: 3.5,
      walkZ: z,
    });
  });
  [5.75, 3.95, 2.15, 0.35].forEach((x, idx) => {
    register({
      floor: 'F2',
      corridor: 'F',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'houseware',
      zoneAr: 'أطقم سفرة وزجاجيات وكريستال',
      width: 1.72,
      depth: 1.1,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR G (F2, walkX = -3.5): Apparel, Textiles, Toys & Stationery ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'G',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -0.52,
      z,
      facing: '-X',
      fixtureType: 'apparel',
      zoneAr: 'فوط ومفروشات قطن مصري',
      walkX: -3.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'G',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: -0.52,
      z,
      facing: '-X',
      fixtureType: 'apparel',
      zoneAr: 'ملابس قطنية ومخدات وملايات',
      walkX: -3.5,
      walkZ: z,
    });
  });
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'G',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: -6.48,
      z,
      facing: '+X',
      fixtureType: 'toys',
      zoneAr: 'ألعاب أطفال ومكعبات تعليمية',
      walkX: -3.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'G',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: -6.48,
      z,
      facing: '+X',
      fixtureType: 'toys',
      zoneAr: 'ألعاب ريموت وهدايا وعرائس',
      walkX: -3.5,
      walkZ: z,
    });
  });
  [-1.75, -3.55, -5.35, -7.15].forEach((x, idx) => {
    register({
      floor: 'F2',
      corridor: 'G',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'toys',
      zoneAr: 'مستلزمات مدرسية وأدوات مكتبية',
      width: 1.72,
      depth: 1.1,
      walkX: x,
      walkZ: -8.4,
    });
  });

  // --- CORRIDOR H (F2, walkX = -10.5): Bulk Cleaning & Paper Products ---
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'H',
      bayNum: idx + 1,
      sector: frontSectors[idx],
      x: -7.52,
      z,
      facing: '-X',
      fixtureType: 'bulk',
      zoneAr: 'عبوات عائلية مساحيق وجل غسيل',
      walkX: -10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'H',
      bayNum: idx + 4,
      sector: rearSectors[idx],
      x: -7.52,
      z,
      facing: '-X',
      fixtureType: 'bulk',
      zoneAr: 'عبوات توفير مطهرات ومنظفات',
      walkX: -10.5,
      walkZ: z,
    });
  });
  frontZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'H',
      bayNum: idx + 7,
      sector: frontSectors[idx],
      x: -14.2,
      z,
      facing: '+X',
      fixtureType: 'bulk',
      zoneAr: 'رولات مناديل مطبخ وتواليت جامبو',
      walkX: -10.5,
      walkZ: z,
    });
  });
  rearZ.forEach((z, idx) => {
    register({
      floor: 'F2',
      corridor: 'H',
      bayNum: idx + 10,
      sector: rearSectors[idx],
      x: -14.2,
      z,
      facing: '+X',
      fixtureType: 'bulk',
      zoneAr: 'جرادل عصر ومسّاحات ومكانس يدوية',
      walkX: -10.5,
      walkZ: z,
    });
  });
  [-9.15, -10.95, -12.75, -14.55].forEach((x, idx) => {
    register({
      floor: 'F2',
      corridor: 'H',
      bayNum: idx + 13,
      sector: 4,
      x,
      z: -10.85,
      facing: '+Z',
      fixtureType: 'bulk',
      zoneAr: 'صناديق تنظيم وتخزين منزلي',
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
 * Single Shared Deterministic Coordinate Helper:
 * Computes exact 3D product slot coordinates, shelf deck height, side, floor elevation,
 * and human-readable Arabic/English badges from ({ floor, aisle, bay, side, level, lateralOffset })
 * OR legacy (bayCode, shelfLevel, lateralOffset).
 */
export function computeShelfSlotCoordinates({
  floor,
  aisle,
  bay,
  bayCode: explicitBayCode,
  side,
  level = 2,
  lateralOffset = 0,
}) {
  let resolvedCode = explicitBayCode;
  if (!resolvedCode) {
    let corr = String(aisle || 'A').toUpperCase();
    // If caller passed F2 + A..D, map seamlessly to F2's E..H corridors
    if (floor === 'F2' && ['A', 'B', 'C', 'D'].includes(corr)) {
      const f2Map = { A: 'E', B: 'F', C: 'G', D: 'H' };
      corr = f2Map[corr];
    }
    const num = typeof bay === 'number' ? String(bay).padStart(2, '0') : String(bay || '01').padStart(2, '0');
    resolvedCode = `${corr}${num}`;
  }

  const bayObj = BAY_REGISTRY[resolvedCode];
  if (!bayObj) {
    throw new Error(`Unknown bayCode "${resolvedCode}" in storeLayout.js`);
  }

  const resolvedFloor = bayObj.floor;
  const floorCfg = STORE_CONFIG.floors[resolvedFloor];
  const clampedShelf = Math.max(1, Math.min(4, Number(level) || 2));

  // Exact deck surface height + product center offset so item rests directly on its physical shelf level
  const deckHeights = getBayShelfDeckHeights(bayObj.fixtureType);
  const deckY = deckHeights[clampedShelf];
  const localY = deckY + 0.13;
  const worldY = floorCfg.baseY + localY;

  // Push product slot toward the aisle-facing front edge of that shelf level
  const frontOutset = 0.24;
  let x = bayObj.x;
  let z = bayObj.z;

  if (bayObj.facing === '+X') {
    x += frontOutset;
    z += lateralOffset;
  } else if (bayObj.facing === '-X') {
    x -= frontOutset;
    z += lateralOffset;
  } else if (bayObj.facing === '+Z') {
    z += frontOutset;
    x += lateralOffset;
  }

  const resolvedSide = side || bayObj.side;

  return {
    floor: resolvedFloor,
    floorNumber: floorCfg.number,
    floorLabelAr: floorCfg.shortAr,
    corridor: bayObj.corridor,
    aisle: bayObj.aisle,
    sector: bayObj.sector,
    corridorSector: bayObj.corridorSector,
    bayCode: bayObj.bayCode,
    bayNum: bayObj.bayNum,
    side: resolvedSide,
    sideAr: bayObj.sideAr,
    shelfLevel: clampedShelf,
    deckY: Number(deckY.toFixed(2)),
    zoneAr: bayObj.zoneAr,
    locationLabelAr: `${resolvedFloor} · ممر ${bayObj.corridorSector} · صف ${bayObj.bayCode}`,
    fullLocationAr: `${resolvedFloor} · ممر ${bayObj.corridorSector} · صف ${bayObj.bayCode} · رف ${clampedShelf}`,
    receiptBadgeAr: `${resolvedFloor} | ممر ${bayObj.corridorSector} | صف ${bayObj.bayCode}`,
    shelfLabelAr: `رف ${clampedShelf}`,
    codeEn: `${resolvedFloor} · ${bayObj.corridorSector} · ${bayObj.bayCode} · S${clampedShelf}`,
    // Local coordinates relative to the product's floor deck (Y above floor slab)
    localCoordinates: {
      x: Number(x.toFixed(2)),
      y: Number(localY.toFixed(2)),
      z: Number(z.toFixed(2)),
    },
    // Standard 3D coordinates (using floor baseY)
    coordinates: {
      x: Number(x.toFixed(2)),
      y: Number(worldY.toFixed(2)),
      z: Number(z.toFixed(2)),
    },
    lateralOffset: Number(lateralOffset.toFixed(2)),
    walkPoint: {
      x: Number(bayObj.walkX.toFixed(2)),
      y: Number((floorCfg.baseY + 0.06).toFixed(2)),
      localY: 0.06,
      z: Number(bayObj.walkZ.toFixed(2)),
      floor: resolvedFloor,
    },
    facing: bayObj.facing,
  };
}

/**
 * Backward-compatible wrapper accepting either (bayCode, shelfLevel, lateralOffset)
 * or an options object ({ floor, aisle, bay, side, level, lateralOffset }).
 */
export function resolveProductLocation(bayCodeOrOpts, shelfLevel = 2, lateralOffset = 0) {
  if (typeof bayCodeOrOpts === 'object' && bayCodeOrOpts !== null) {
    return computeShelfSlotCoordinates(bayCodeOrOpts);
  }
  return computeShelfSlotCoordinates({
    bayCode: bayCodeOrOpts,
    level: shelfLevel,
    lateralOffset,
  });
}
