# فتح الله ماركت — دليل الاتجاهات والمسار الذكي ثلاثي الأبعاد (Fathalla Market 3D Wayfinding Kiosk)

Interactive single-page RTL Arabic 3D supermarket entrance touch-kiosk prototype built with **Three.js ES Modules**, deterministic 64-bay spatial coordinates, orthogonal aisle wayfinding, and a step-by-step walking route from the Entrance to Checkout.

---

## 1. Quick Start (Zero Build Step Required)

Because the project uses standard native ES Modules (`<script type="importmap">`), no `npm install` or bundler is required. Serve the folder over any local HTTP server:

- **Windows One-Click Launcher (Zero Dependencies)**:
  Double-click `start-kiosk.bat` (or run `powershell -ExecutionPolicy Bypass -File .\start-kiosk.ps1 -Port 8787`), then open `http://localhost:8787`.
- **Or with any static dev server**:
  - VS Code **Live Server** extension
  - `npx serve .`
  - `python -m http.server 8787`

---

## 2. Project Structure

```text
fathalla-kiosk/
├── index.html                  # RTL Arabic Touch Kiosk layout + Three.js importmap
├── styles/
│   └── kiosk.css               # Daylight retail touch UI (min 46–56px targets, portrait/landscape, @media print)
├── src/
│   ├── main.js                 # Simplified 1-tap picker, ordered route timeline & 3D scene controller
│   ├── data/
│   │   ├── storeLayout.js      # Single source of truth: 36m×28m store geometry, 64 bays (A01..D16), camera presets
│   │   └── catalog.js          # 30 realistic Egyptian hypermarket products deterministically mapped to 3D shelves
│   ├── three/
│   │   ├── StoreScene.js       # Three.js daylight scene, 64 fixtures, glowing chevron path, GLTFLoader hook
│   │   └── PathPlanner.js      # Orthogonal corridor shortest-path router & A->B->C->D walking order sorter
│   ├── ui/
│   │   └── ReceiptModal.js     # Printable/QR "ورقة خط السير والمواقع" slip + cancelable auto-reset timer
│   └── utils/
│       └── qrGenerator.js      # Pure Canvas deterministic QR matrix renderer for mobile path transfer
├── start-kiosk.ps1             # Zero-dependency PowerShell static HTTP server
└── start-kiosk.bat             # One-click Windows launcher
```

---

## 3. Deterministic Coordinate System & Editing Shelf Coordinates

All coordinates use **Three.js meters** (`X ∈ [-18, +18]` West-to-East, `Y ∈ [0, 4.2]` Height, `Z ∈ [-14, +14]` Rear-to-Front):

- **Corridors (`ممر`)**:
  - `ممر A` (`walkX = +10.5`): Fresh Produce (`فواكه`), Bakery (`مخبوزات`), Hot Drinks/Juices (`مشروبات`)
  - `ممر B` (`walkX = +3.5`): Soft Drinks (`مشروبات`), Canned & Pantry (`معلبات`), Fresh Butchery (`لحوم`)
  - `ممر C` (`walkX = -3.5`): Preserves (`معلبات`), Chilled Dairy & Cheese Fridges (`ألبان`)
  - `ممر D` (`walkX = -10.5`): Laundry, Dish Soap, Paper Goods & Disinfectants (`منظفات`)
- **Sectors (`1..4`) & Bays (`صف 01..16`)**:
  - Each corridor defines bays `01` through `16` (`A01..A16`, `B01..B16`, `C01..C16`, `D01..D16`), producing codes such as `ممر A2 · صف A03` or `ممر D3 · صف D11`.
- **Shelf Levels (`رف 1..4`)**:
  - Defined in `STORE_CONFIG.shelfHeights` (`1: 0.44m`, `2: 0.90m`, `3: 1.36m`, `4: 1.80m`).

### How to Move a Shelf Bay or Edit/Add a Product
1. **To move or resize a physical 3D rack**:
   Open `src/data/storeLayout.js` and edit the `register({ corridor, bayNum, x, z, facing, walkX, walkZ, ... })` entry inside `buildDeterministicBayRegistry()`. Both the 3D fixture AND every product assigned to that `bayCode` will automatically move together, and `PathPlanner.js` will route to the updated `(walkX, walkZ)` aisle waypoint.
2. **To add or relocate a product**:
   Open `src/data/catalog.js` and edit `bayCode` (`'A01'`..`'D16'`), `shelfLevel` (`1`..`4`), and optional `lateralOffset` (`-0.4`..`+0.4` meters along the shelf width). `resolveProductLocation()` automatically computes the exact 3D `(x, y, z)` shelf position and Arabic/English badges.

---

## 4. Importing a Custom `.glb` / `.gltf` Floor Plan

`StoreScene.js` includes a built-in `GLTFLoader` pipeline so you can replace or overlay the procedural low-poly store with a custom Blender, SketchUp, or CAD `.glb` model:

1. Place your exported `.glb` file at `assets/fathalla-floorplan.glb` (export from Blender with `+Y Up`, `-Z Forward`, `1 unit = 1 meter`, centered at `(0, 0, 0)`).
2. Open `src/data/storeLayout.js` and update `STORE_CONFIG.customFloorPlanGLB`:
   ```js
   customFloorPlanGLB: {
     enabled: true,
     url: './assets/fathalla-floorplan.glb',
     scale: 1.0,
     position: [0, 0, 0],
     rotationY: 0,
     hideProceduralFixtures: true, // Set false to keep procedural racks on top of your custom shell
   },
   ```
3. You can also test a model live at runtime from the browser console:
   ```js
   window.fathallaScene.loadCustomGLB('./assets/my-store.glb', {
     scale: 1.0,
     hideProceduralFixtures: true,
   });
   ```
