# فتح الله ماركت — دليل الاتجاهات والمسار الذكي ثلاثي الأبعاد (Fathalla Market 2-Floor 3D Wayfinding Kiosk)

Interactive single-page RTL Arabic **2-floor 3D hypermarket touch-kiosk** built with **Three.js ES Modules**, deterministic 128-bay multi-tier shelf coordinates (`F1` & `F2`), `InstancedMesh` 3D retail merchandise, A* + 2-opt fastest-path multi-floor routing, Light/Dark themes, a spacious two-column catalog, and four touch-first destinations (`المنتجات المتاحة`, `الأكثر مبيعاً`, `الخصومات`, `المسار فقط`). Cart and route selections are available on demand in a slide-over drawer. The local catalog includes ranked best sellers and daily offers; the kiosk also exports an offline-ready high-contrast 1080×1920 2D route PNG (`صورة المسار النهائي`).

---

## 1. Quick Start (Zero Build Step Required)

Because the project uses standard native ES Modules (`<script type="importmap">`), no `npm install` or bundler is required:

- **Windows One-Click Launcher**:
  Double-click `start-kiosk.bat` (or run `powershell -ExecutionPolicy Bypass -File .\start-kiosk.ps1 -Port 8787`), then open `http://localhost:8787`.
- **Or with any static dev server**:
  - `npx serve .`
  - `python -m http.server 8787`

---

## 2. Project Structure

```text
fathalla-kiosk/
├── index.html                       # RTL Arabic Touch Kiosk layout (four tabs, slide-over drawer, floor HUD)
├── styles/
│   └── kiosk.css                    # Light/Dark CSS tokens, >=48px touch targets, portrait/landscape, @media print
├── src/
│   ├── main.js                      # Catalog/cart/route state, drawer, theme sync, product cards & timeline
│   ├── data/
│   │   ├── storeLayout.js           # Single source of truth: F1 & F2 geometry, 128 bays (A01..H16), escalators/elevator
│   │   └── catalog.js               # 48 Egyptian products, ranked best sellers and 12 local promotions
│   ├── three/
│   │   ├── StoreScene.js            # 4-tier racks, crisp floor decals, route medallions, signs and escalators
│   │   └── PathPlanner.js           # Multi-floor A* orthogonal walkway graph + Nearest-Neighbor + 2-Opt TSP router
│   ├── ui/
│   │   └── ReceiptModal.js          # Offline blueprint preview, Fullscreen Camera Snapshot Mode, PNG download & print
│   └── utils/
│       ├── routeImageExporter.js    # 1080×1920 HTML5 2D Canvas top-down blueprint PNG renderer
│       └── qrGenerator.js           # Pure Canvas offline plain-text QR matrix renderer
├── start-kiosk.ps1                  # Zero-dependency PowerShell static HTTP server
└── start-kiosk.bat                  # One-click Windows launcher
```

---

## 3. Two-Floor Coordinate System & Adding Products

All coordinates use **Three.js meters** (`X ∈ [-18, +18]` West-to-East, `Z ∈ [-14, +14]` Rear-to-Front):

- **Floor 1 (`الدور الأرضي - F1`, `baseY = 0.0m`)**:
  - `ممر A` (`walkX = +10.5`): Fresh Produce, Bakery, Tea/Juices (`A01..A16`)
  - `ممر B` (`walkX = +3.5`): Water/Soft Drinks, Canned & Pantry, Fresh Butchery (`B01..B16`)
  - `ممر C` (`walkX = -3.5`): Honey/Preserves, Chilled Dairy & Cheese Fridges (`C01..C16`)
  - `ممر D` (`walkX = -10.5`): Daily Detergents & Paper Goods (`D01..D16`)
- **Floor 2 (`الدور التاني - F2`, `baseY = 4.8m`, exploded `9.2m` in `عرض الدورين`)**:
  - `ممر E` (`walkX = +10.5`): Home Appliances & Smart Electronics (`E01..E16`)
  - `ممر F` (`walkX = +3.5`): Kitchenware & Cookware (`F01..F16`)
  - `ممر G` (`walkX = -3.5`): Apparel, Egyptian Cotton Textiles, Toys & Stationery (`G01..G16`)
  - `ممر H` (`walkX = -10.5`): Bulk Family Cleaning & Mega Paper Packs (`H01..H16`)
- **Vertical Connectors (Matching X/Z on F1 & F2)**:
  - **Dual Escalators (`سلم كهربائي صعود / نزول`)**: Front-Center Atrium (`X = 2.3..7.1, Z = 10.05..11.25`)
  - **Glass Elevator (`المصعد الكهربائي`)**: West-Front Lobby (`X = -13.0, Z = 10.85`)

### How to Add a Product on Floor 1 or Floor 2
Open `src/data/catalog.js` and append an entry to `RAW_ITEMS`:
```js
{
  id: 'prod-49',
  sku: 'FM-AP08',
  nameAr: 'محضر طعام كينوود ١٠٠٠ وات متعدد الوظائف',
  nameEn: 'Kenwood 1000W Food Processor',
  category: 'أجهزة منزلية',
  priceEGP: 3850,
  unitAr: 'جهاز متكامل',
  floor: 'F2',          // 'F1' or 'F2'
  aisle: 'E',           // F1: 'A'..'D' | F2: 'E'..'H'
  bay: 9,               // 1..16 (produces bayCode 'E09')
  side: 'west',         // 'east' | 'west' | 'rear'
  level: 3,             // Shelf level 1 (bottom) .. 4 (top)
  lateralOffset: 0.12,  // -0.4 .. +0.4m offset along shelf width
  popular: true,
  packageColor: '#2563EB',
  meshType: 'appliance',
  icon: '⚙️',
}
```
`computeShelfSlotCoordinates()` automatically derives the exact 3D `(x, y, z)` coordinates, 3D shelf-level highlight strip, multi-floor routing node, and 2D blueprint pin.
