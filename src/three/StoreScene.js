/**
 * Fathalla Market 3D Two-Floor Hypermarket Scene (Three.js ES Module)
 *
 * Upgraded Features:
 *   1. Realistic 4-Tier 3D Retail Shelving Units (steel uprights, slatted back panels, header canopies,
 *      4 distinct shelf levels with front price rails) + 2,500+ low-poly 3D products rendered via
 *      high-performance InstancedMesh pools (locked 60fps).
 *   2. Exact Shelf-Level & Slot Highlighting (glowing shelf-level strip + 3D slot wireframe frame +
 *      exact-height product beacon & floating pin).
 *   3. Full Two-Floor Hypermarket:
 *      - Floor 1 (الدور الأرضي - F1): Produce, Bakery, Beverages, Pantry, Meats, Dairy Fridges, Detergents, Entrance & 5 Checkouts.
 *      - Floor 2 (الدور التاني - F2): Electronics/Appliances, Kitchenware, Apparel/Textiles, Toys/Stationery & Bulk Family Packs,
 *        with architectural Atrium Escalator Well cutout & safety glass railings.
 *      - Vertical Connectors: 3D Dual Escalators (صعود ⬆ / نزول ⬇) & Glass Elevator (مصعد 🛗) + 3D vertical route ribbons.
 *      - Floor View Modes: 'F1', 'F2', and 'BOTH' (exploded dual-floor cutaway view).
 *   4. Live Light / Dark Mode Theme Synchronization (background, fog, retail lighting, floor/wall/rack materials, boosted route glow).
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  STORE_CONFIG,
  BAY_REGISTRY,
  CASHIER_ROUTE_COLOR,
  getBayShelfDeckHeights,
} from '../data/storeLayout.js';

export class StoreScene {
  /**
   * @param {Object} opts
   * @param {HTMLElement} opts.container - DOM element hosting WebGL canvas
   * @param {HTMLElement} opts.overlayContainer - DOM element hosting projected 3D HTML labels
   * @param {Function} [opts.onBaySelect] - callback(bayCode, shelfLevel) when user taps a 3D rack
   * @param {Function} [opts.onFloorChange] - callback(floorView) when scene auto-switches floor view
   * @param {'light'|'dark'} [opts.initialTheme]
   */
  constructor({
    container,
    overlayContainer,
    onBaySelect,
    onFloorChange,
    initialTheme = 'light',
  }) {
    this.container = container;
    this.overlayContainer = overlayContainer;
    this.onBaySelect = onBaySelect || (() => {});
    this.onFloorChange = onFloorChange || (() => {});

    this.theme = initialTheme === 'dark' ? 'dark' : 'light';
    this.floorView = 'F1'; // 'F1' | 'F2' | 'BOTH'

    this.bayGroups = new Map(); // bayCode -> { bay, floor, group, floorPad, deckHeights }
    this.floorGroups = {
      F1: new THREE.Group(),
      F2: new THREE.Group(),
    };
    this.floorMarkersGroups = {
      F1: new THREE.Group(),
      F2: new THREE.Group(),
    };
    this.floorRouteGroups = {
      F1: new THREE.Group(),
      F2: new THREE.Group(),
    };
    this.verticalConnectorsGroup = new THREE.Group();
    this.verticalRouteGroup = new THREE.Group();
    this.customModelGroup = new THREE.Group();

    this.projectedLabels = [];
    this.activeRouteTextures = [];
    this.focusedProduct = null;
    this.panelHoveredProduct = null;
    this.hoveredBayCode = null;
    this.hoveredShelfLevel = null;
    this.selectedCartMap = new Map();
    this.routeActive = false;
    this.lastRouteData = null;

    // Smooth camera & floor elevation tween state
    this.cameraTween = null;
    this.targetF2Y = STORE_CONFIG.floors.F2.baseY;
    this.currentF2Y = STORE_CONFIG.floors.F2.baseY;
    this._lastBuiltConnectorHeight = -1;
    this.cashierHighlighted = false;

    // Calm Elevator Schedule: stationary at floor, single smooth trip once every 180s (3 minutes)
    this.elevatorRestingFloor = 0;
    this.elevatorNextTripAt = 180;
    this.elevatorTripDuration = 4.5;
    this.elevatorTripState = null;

    this.clock = new THREE.Clock();
    this.disposed = false;

    // Raycasting
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.interactiveMeshes = [];
    this.pointerDownPos = { x: 0, y: 0 };

    // Shared themeable materials registry
    this.themeMaterials = {};
    this.lights = {};
    this.animatedPins = [];

    this._initEngine();
    this._initSharedMaterials();
    this._buildLighting();

    // Build Floor 1 & Floor 2 shells, landmarks, 128 multi-tier racks, and instanced 3D products
    this._buildFloor1ShellAndLandmarks();
    this._buildFloor2ShellAndAtrium();
    this._buildAllDeterministicBaysAndInstancedStock();
    this._buildCorridorFloorDecals();
    this._rebuildVerticalConnectors(this.currentF2Y);

    this.floorGroups.F1.add(this.floorMarkersGroups.F1, this.floorRouteGroups.F1);
    this.floorGroups.F2.add(this.floorMarkersGroups.F2, this.floorRouteGroups.F2);
    this.floorGroups.F2.position.y = this.currentF2Y;

    this.scene.add(
      this.floorGroups.F1,
      this.floorGroups.F2,
      this.verticalConnectorsGroup,
      this.verticalRouteGroup,
      this.customModelGroup
    );

    this.setTheme(this.theme);
    this.setFloorView('F1', { flyCamera: false });

    if (STORE_CONFIG.customFloorPlanGLB?.enabled && STORE_CONFIG.customFloorPlanGLB?.url) {
      this.loadCustomGLB(STORE_CONFIG.customFloorPlanGLB.url, STORE_CONFIG.customFloorPlanGLB);
    }

    this._bindEvents();
    this._animate();
  }

  /**
   * Returns current world Y base elevation for 'F1' or 'F2'.
   */
  getFloorElevation(floorId) {
    if (floorId === 'F2') return this.targetF2Y;
    return 0;
  }

  _initEngine() {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f8);
    this.scene.fog = new THREE.Fog(0xeef3f8, 52, 96);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.25, 160);
    const initPreset = STORE_CONFIG.cameraPresets.reset;
    this.camera.position.set(initPreset.position.x, initPreset.position.y, initPreset.position.z);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(initPreset.target.x, initPreset.target.y, initPreset.target.z);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minPolarAngle = 0.14;
    this.controls.minDistance = 4.8;
    this.controls.maxDistance = 56;
    this.controls.panSpeed = 0.9;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 0.95;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.update();
  }

  _initSharedMaterials() {
    this.floorTexLight = this._createTiledFloorTexture(false);
    this.floorTexDark = this._createTiledFloorTexture(true);

    this.themeMaterials = {
      podium: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.82 }),
      floorF1: new THREE.MeshStandardMaterial({
        map: this.floorTexLight,
        roughness: 0.55,
        metalness: 0.04,
      }),
      floorF2: new THREE.MeshStandardMaterial({
        map: this.floorTexLight,
        roughness: 0.52,
        metalness: 0.06,
        transparent: true,
        opacity: 1.0,
      }),
      slabUndersideF2: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.75,
        transparent: true,
        opacity: 1.0,
      }),
      wall: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 }),
      wallF2: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.75,
        transparent: true,
        opacity: 1.0,
      }),
      metalFrame: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.45,
        metalness: 0.35,
      }),
      backPanel: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.6,
        metalness: 0.12,
      }),
      shelfDeck: new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.42,
        metalness: 0.08,
      }),
      priceRail: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.4,
      }),
      woodDark: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 }),
      woodLight: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62 }),
      chillerBody: new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35 }),
      chillerGlow: new THREE.MeshBasicMaterial({ color: 0xf0f9ff }),
      butcherBody: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 }),
      trimOrange: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 }),
      trimNavy: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }),
      glassCurtain: new THREE.MeshStandardMaterial({
        color: 0x93c5fd,
        transparent: true,
        opacity: 0.32,
        roughness: 0.12,
        metalness: 0.15,
      }),
    };
  }

  _buildLighting() {
    this.lights.hemi = new THREE.HemisphereLight(0xffffff, 0xdbe3ec, 1.25);
    this.lights.hemi.position.set(0, 32, 0);
    this.scene.add(this.lights.hemi);

    this.lights.sun = new THREE.DirectionalLight(0xfffdf8, 1.45);
    this.lights.sun.position.set(16, 34, 18);
    this.lights.sun.castShadow = true;
    this.lights.sun.shadow.mapSize.width = 2048;
    this.lights.sun.shadow.mapSize.height = 2048;
    this.lights.sun.shadow.camera.near = 4;
    this.lights.sun.shadow.camera.far = 85;
    this.lights.sun.shadow.camera.left = -23;
    this.lights.sun.shadow.camera.right = 23;
    this.lights.sun.shadow.camera.top = 22;
    this.lights.sun.shadow.camera.bottom = -20;
    this.lights.sun.shadow.bias = -0.0005;
    this.scene.add(this.lights.sun);

    this.lights.coolFill = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    this.lights.coolFill.position.set(-18, 24, -12);
    this.scene.add(this.lights.coolFill);

    this.lights.bakeryWarm = new THREE.PointLight(0xfde68a, 0.85, 16);
    this.lights.bakeryWarm.position.set(12.5, 3.6, -3.5);
    this.floorGroups.F1.add(this.lights.bakeryWarm);

    this.lights.dairyCool = new THREE.PointLight(0xbae6fd, 0.95, 16);
    this.lights.dairyCool.position.set(-4.5, 3.3, -9.5);
    this.floorGroups.F1.add(this.lights.dairyCool);

    this.lights.f2Showroom = new THREE.PointLight(0xbfdbfe, 0.9, 20);
    this.lights.f2Showroom.position.set(6.0, 3.5, 1.0);
    this.floorGroups.F2.add(this.lights.f2Showroom);
  }

  /**
   * Live Light / Dark Mode Theme Switcher (0ms material & lighting update, zero geometry rebuild).
   */
  setTheme(mode) {
    this.theme = mode === 'dark' ? 'dark' : 'light';
    const isDark = this.theme === 'dark';

    const bgHex = isDark ? 0x0b1120 : 0xeef3f8;
    this.scene.background.setHex(bgHex);
    this.scene.fog.color.setHex(bgHex);
    this.renderer.toneMappingExposure = isDark ? 1.18 : 1.06;

    // Update Lights
    this.lights.hemi.color.setHex(isDark ? 0x93c5fd : 0xffffff);
    this.lights.hemi.groundColor.setHex(isDark ? 0x0f172a : 0xdbe3ec);
    this.lights.hemi.intensity = isDark ? 0.72 : 1.25;

    this.lights.sun.color.setHex(isDark ? 0xe2e8f0 : 0xfffdf8);
    this.lights.sun.intensity = isDark ? 0.95 : 1.45;
    this.lights.coolFill.intensity = isDark ? 0.45 : 0.55;
    this.lights.bakeryWarm.intensity = isDark ? 1.35 : 0.85;
    this.lights.dairyCool.intensity = isDark ? 1.45 : 0.95;
    this.lights.f2Showroom.intensity = isDark ? 1.3 : 0.9;

    // Update Surface & Rack Materials
    const m = this.themeMaterials;
    m.podium.color.setHex(isDark ? 0x111827 : 0xcbd5e1);
    m.floorF1.map = isDark ? this.floorTexDark : this.floorTexLight;
    m.floorF1.needsUpdate = true;
    m.floorF2.map = isDark ? this.floorTexDark : this.floorTexLight;
    m.floorF2.needsUpdate = true;
    m.slabUndersideF2.color.setHex(isDark ? 0x1e293b : 0xe2e8f0);

    m.wall.color.setHex(isDark ? 0x1e293b : 0xf8fafc);
    m.wallF2.color.setHex(isDark ? 0x1e293b : 0xf8fafc);
    m.metalFrame.color.setHex(isDark ? 0x475569 : 0x334155);
    m.backPanel.color.setHex(isDark ? 0x1e293b : 0xe2e8f0);
    m.shelfDeck.color.setHex(isDark ? 0x334155 : 0xf8fafc);
    m.priceRail.color.setHex(isDark ? 0x64748b : 0x94a3b8);
    m.chillerBody.color.setHex(isDark ? 0x0f2942 : 0xe0f2fe);
    m.chillerGlow.color.setHex(isDark ? 0x38bdf8 : 0xf0f9ff);
    m.butcherBody.color.setHex(isDark ? 0x1e293b : 0xf8fafc);
    m.glassCurtain.color.setHex(isDark ? 0x38bdf8 : 0x93c5fd);
    m.glassCurtain.opacity = isDark ? 0.24 : 0.32;

    // Refresh active highlights & route glow intensity for Dark/Light contrast
    this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
    if (this.routeActive && this.lastRouteData) {
      this.drawWayfindingRoute(this.lastRouteData);
    }
  }

  /**
   * Switches between 'F1' (Strict Ground Floor Isolation), 'F2' (Strict Second Floor Isolation),
   * and 'BOTH' (Explicit Dual-Floor Exploded Cutaway).
   */
  setFloorView(mode, { flyCamera = true } = {}) {
    const valid = ['F1', 'F2', 'BOTH'].includes(mode) ? mode : 'F1';
    this.floorView = valid;

    if (valid === 'F1') {
      // STRICT F1 ISOLATION: Render ONLY Floor 1; hide Floor 2 and multi-floor shafts completely
      this.floorGroups.F1.visible = true;
      this.floorGroups.F2.visible = false;
      this.verticalConnectorsGroup.visible = false;
      this.verticalRouteGroup.visible = false;
      this.targetF2Y = STORE_CONFIG.floors.F2.baseY;
      this.themeMaterials.floorF2.opacity = 1.0;
      this.themeMaterials.slabUndersideF2.opacity = 1.0;
      this.themeMaterials.wallF2.opacity = 1.0;
    } else if (valid === 'F2') {
      // STRICT F2 ISOLATION: Completely hide Floor 1 & multi-floor shafts; render ONLY Floor 2 standalone
      this.floorGroups.F1.visible = false;
      this.floorGroups.F2.visible = true;
      this.verticalConnectorsGroup.visible = false;
      this.verticalRouteGroup.visible = false;
      this.targetF2Y = STORE_CONFIG.floors.F2.baseY;
      this.themeMaterials.floorF2.opacity = 1.0;
      this.themeMaterials.slabUndersideF2.opacity = 1.0;
      this.themeMaterials.wallF2.opacity = 1.0;
    } else {
      // 'BOTH': Explicit Dual-Floor View (F1 + F2 exploded cutaway + 3D Escalators & Elevator)
      this.floorGroups.F1.visible = true;
      this.floorGroups.F2.visible = true;
      this.verticalConnectorsGroup.visible = true;
      this.verticalRouteGroup.visible = true;
      this.targetF2Y = STORE_CONFIG.floors.F2.explodedY;
      this.themeMaterials.floorF2.opacity = 0.58;
      this.themeMaterials.slabUndersideF2.opacity = 0.25;
      this.themeMaterials.wallF2.opacity = 0.55;
    }

    // Update raycastable interactive hitboxes so hidden floors cannot intercept taps
    this._syncInteractiveHitboxes();
    this._rebuildHTMLOverlays();

    if (flyCamera) {
      if (valid === 'F1') this.flyToPreset('overview');
      else if (valid === 'F2') this.flyToPreset('overviewF2');
      else this.flyToPreset('overviewBoth');
    }
  }

  /**
   * Explicitly toggles 3D Cashier / Checkout zone highlight in Reserved Blue (#2563EB).
   */
  setCashierHighlight(active) {
    this.cashierHighlighted = Boolean(active);
    this._syncCashierHighlightVisibility();
    this._rebuildHTMLOverlays();
  }

  _syncCashierHighlightVisibility() {
    if (!this.cashierHighlightGroup) return;
    const show =
      this.cashierHighlighted || Boolean(this.routeActive && this.lastRouteData?.includeCheckout);
    this.cashierHighlightGroup.visible = show;
  }

  _syncInteractiveHitboxes() {
    this.interactiveMeshes = [];
    for (const bayData of this.bayGroups.values()) {
      if (this.floorView === 'F1' && bayData.floor !== 'F1') continue;
      if (this.floorView === 'F2' && bayData.floor !== 'F2') continue;
      if (bayData.hitbox) this.interactiveMeshes.push(bayData.hitbox);
    }
  }

  _createSignTexture({
    width = 512,
    height = 160,
    bg = '#0F172A',
    accent = '#EA580C',
    titleAr = '',
    subtitleAr = '',
    badgeText = '',
    textColor = '#FFFFFF',
    borderRadius = 20,
  }) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, borderRadius);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, 16, [borderRadius, borderRadius, 0, 0]);
    ctx.fill();

    let textCenterX = width / 2;
    if (badgeText) {
      const bw = Math.min(136, width * 0.28);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(width - bw - 18, 30, bw, height - 48, 14);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 42px "Cairo", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, width - bw / 2 - 18, 30 + (height - 48) / 2);

      textCenterX = (width - bw - 26) / 2 + 8;
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${subtitleAr ? 35 : 44}px "Cairo", "Tajawal", sans-serif`;
    ctx.fillText(titleAr, textCenterX, subtitleAr ? height * 0.45 : height * 0.56);

    if (subtitleAr) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 22px "Tajawal", "Cairo", sans-serif';
      ctx.fillText(subtitleAr, textCenterX, height * 0.77);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _createTiledFloorTexture(isDark = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = isDark ? '#0F172A' : '#F8FAFC';
    ctx.fillRect(0, 0, 512, 512);

    const step = 64;
    for (let x = 0; x < 512; x += step) {
      for (let y = 0; y < 512; y += step) {
        const even = (x / step + y / step) % 2 === 0;
        ctx.fillStyle = isDark
          ? even
            ? '#131D31'
            : '#0F172A'
          : even
          ? '#F9FBFC'
          : '#F2F6FA';
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }

    ctx.strokeStyle = isDark ? '#1E293B' : '#E2E8F0';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 11);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildFloor1ShellAndLandmarks() {
    const f1 = this.floorGroups.F1;
    const m = this.themeMaterials;

    // Outer podium slab
    const podium = new THREE.Mesh(new THREE.BoxGeometry(37.6, 0.36, 29.2), m.podium);
    podium.position.set(0, -0.2, 0);
    podium.receiveShadow = true;
    f1.add(podium);

    // Main tiled hypermarket floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(35.6, 26.8), m.floorF1);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    f1.add(floor);

    // Zone Accent Floor Mats
    const addFloorZone = (x, z, w, d, colorHex, opacity = 0.16) => {
      const mat = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          roughness: 0.7,
        })
      );
      mat.rotation.x = -Math.PI / 2;
      mat.position.set(x, 0.012, z);
      mat.receiveShadow = true;
      f1.add(mat);
    };

    addFloorZone(11.2, 3.8, 8.2, 6.2, 0x22c55e, 0.12); // Produce
    addFloorZone(11.2, -3.8, 8.2, 6.2, 0xf59e0b, 0.12); // Bakery
    addFloorZone(-4.5, -10.1, 7.8, 3.1, 0xeab308, 0.14); // Dairy & Cheese (Warm Gold)
    addFloorZone(3.0, -10.1, 7.5, 3.1, 0xf87171, 0.14); // Butchery
    addFloorZone(-10.8, 0.0, 8.0, 13.5, 0xa78bfa, 0.08); // Detergents

    // Cutaway Perimeter Walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(35.8, 3.8, 0.35), m.wall);
    backWall.position.set(0, 1.9, -12.3);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    f1.add(backWall);

    const backStripe = new THREE.Mesh(new THREE.BoxGeometry(35.7, 0.3, 0.38), m.trimOrange);
    backStripe.position.set(0, 3.35, -12.28);
    f1.add(backStripe);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 25.8), m.wall);
    westWall.position.set(-16.0, 1.9, 0.4);
    westWall.castShadow = true;
    westWall.receiveShadow = true;
    f1.add(westWall);

    const westStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 25.7), m.trimOrange);
    westStripe.position.set(-15.98, 3.35, 0.4);
    f1.add(westStripe);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 25.8), m.wall);
    eastWall.position.set(16.0, 1.9, 0.4);
    eastWall.castShadow = true;
    eastWall.receiveShadow = true;
    f1.add(eastWall);

    const eastStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 25.7), m.trimOrange);
    eastStripe.position.set(15.98, 3.35, 0.4);
    f1.add(eastStripe);

    // Front Low Cutaway Glass Curtain Wall
    const frontCenterGlass = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.85, 0.14), m.glassCurtain);
    frontCenterGlass.position.set(-0.2, 0.425, 13.2);
    f1.add(frontCenterGlass);

    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.08, 0.18), m.trimNavy);
    frontRail.position.set(-0.2, 0.86, 13.2);
    f1.add(frontRail);

    // Department Wall Banners on F1
    const addWallBanner = (group, x, y, z, rotY, titleAr, subtitleAr, accent) => {
      const tex = this._createSignTexture({
        width: 560,
        height: 140,
        bg: '#0F172A',
        accent,
        titleAr,
        subtitleAr,
      });
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.08),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      sign.position.set(x, y, z);
      sign.rotation.y = rotY;
      group.add(sign);
    };

    addWallBanner(f1, 10.6, 2.95, -12.08, 0, 'مخبوزات وفرن فتح الله', 'FRESH BAKERY & PASTRY', '#D97706');
    addWallBanner(f1, 3.0, 2.95, -12.08, 0, 'جزارة اللحوم والدواجن', 'FRESH BUTCHERY & POULTRY', '#DC2626');
    addWallBanner(f1, -4.5, 2.95, -12.08, 0, 'ثلاجات الألبان والجبنات', 'CHILLED DAIRY & CHEESE', '#CA8A04');
    addWallBanner(f1, -11.8, 2.95, -12.08, 0, 'المنظفات والعناية اليومية', 'DAILY CLEANING & PAPER', '#7C3AED');
    addWallBanner(f1, 15.78, 2.9, 3.8, -Math.PI / 2, 'الفواكه والخضروات الطازجة', 'FRESH PRODUCE MARKET', '#16A34A');

    // Entrance Gate & Kiosk + Checkouts on F1
    this._buildEntranceAndCheckouts(f1);
  }

  _buildEntranceAndCheckouts(targetGroup) {
    // 1. ENTRANCE GATE & TOUCH KIOSK (X = 11.0, Z = 11.8)
    const entGroup = new THREE.Group();
    entGroup.position.set(11.0, 0, 11.8);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.1, 0.32), pillarMat);
    leftPillar.position.set(-2.1, 1.55, 0.8);
    leftPillar.castShadow = true;
    const rightPillar = leftPillar.clone();
    rightPillar.position.x = 2.1;
    entGroup.add(leftPillar, rightPillar);

    const archSignTex = this._createSignTexture({
      width: 560,
      height: 150,
      bg: '#065F46',
      accent: '#10B981',
      titleAr: 'مدخل فتح الله ماركت (F1)',
      subtitleAr: 'ENTRANCE · البداية هنا',
    });
    const archHeader = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.95, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 })
    );
    archHeader.position.set(0, 2.85, 0.8);
    entGroup.add(archHeader);

    const archPlaneFront = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.88),
      new THREE.MeshBasicMaterial({ map: archSignTex })
    );
    archPlaneFront.position.set(0, 2.85, 0.99);
    const archPlaneBack = archPlaneFront.clone();
    archPlaneBack.position.z = 0.61;
    archPlaneBack.rotation.y = Math.PI;
    entGroup.add(archPlaneFront, archPlaneBack);

    const welcomeCarpet = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.85 })
    );
    welcomeCarpet.rotation.x = -Math.PI / 2;
    welcomeCarpet.position.set(0, 0.018, 0.2);
    entGroup.add(welcomeCarpet);

    const gateGlassMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.5,
    });
    [-1.1, 1.1].forEach((gx) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 1.0, 12),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
      );
      post.position.set(gx, 0.5, -0.2);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.72, 0.05), gateGlassMat);
      wing.position.set(gx * 0.55, 0.52, -0.45);
      wing.rotation.y = gx < 0 ? 0.35 : -0.35;
      entGroup.add(post, wing);
    });

    // 3D Touch Kiosk Replica
    const kioskStand = new THREE.Group();
    kioskStand.position.set(1.65, 0, -1.55);
    const standBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.08, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    standBase.position.y = 0.04;
    const standBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 1.62, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
    );
    standBody.position.y = 0.85;
    standBody.rotation.x = -0.12;
    const kioskScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.86),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    kioskScreen.position.set(0, 1.02, 0.08);
    kioskScreen.rotation.x = -0.12;
    kioskStand.add(standBase, standBody, kioskScreen);
    kioskStand.rotation.y = -0.35;
    entGroup.add(kioskStand);

    // Pulsing "You Are Here" floor beacon
    this.youAreHereRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.youAreHereRing.rotation.x = -Math.PI / 2;
    this.youAreHereRing.position.set(11.0, 0.03, 9.8);
    targetGroup.add(this.youAreHereRing);

    const hereDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.4, 28),
      new THREE.MeshBasicMaterial({ color: 0x059669 })
    );
    hereDisc.rotation.x = -Math.PI / 2;
    hereDisc.position.set(11.0, 0.032, 9.8);
    targetGroup.add(hereDisc);

    // Shopping Carts Row
    for (let c = 0; c < 4; c++) {
      const cart = new THREE.Group();
      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.36, 0.72),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.4, roughness: 0.4 })
      );
      basket.position.y = 0.52;
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.07, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xea580c })
      );
      handle.position.set(0, 0.76, 0.34);
      cart.add(basket, handle);
      cart.position.set(3.2, 0, -0.3 - c * 0.52);
      entGroup.add(cart);
    }

    targetGroup.add(entGroup);

    // 2. CHECKOUT COUNTERS (5 Lanes: X = -9.8 to +0.2, Z = +10.6)
    const checkoutXs = [-9.8, -7.3, -4.8, -2.3, 0.2];
    checkoutXs.forEach((cx, idx) => {
      const lane = new THREE.Group();
      lane.position.set(cx, 0, 10.6);

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.86, 2.45),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
      );
      body.position.y = 0.43;
      body.castShadow = true;
      body.receiveShadow = true;
      lane.add(body);

      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(1.17, 0.72, 0.08),
        this.themeMaterials.trimOrange
      );
      accent.position.set(0, 0.4, -1.21);
      lane.add(accent);

      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.06, 2.0),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
      );
      belt.position.set(-0.18, 0.88, 0);
      lane.add(belt);

      const lampPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
      );
      lampPole.position.set(0.38, 1.52, -0.82);
      const numTex = this._createSignTexture({
        width: 128,
        height: 128,
        bg: '#EA580C',
        accent: '#0F172A',
        titleAr: String(idx + 1),
        borderRadius: 16,
      });
      const lampBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.44, 0.44),
        new THREE.MeshBasicMaterial({ map: numTex })
      );
      lampBox.position.set(0.38, 2.22, -0.82);
      lane.add(lampPole, lampBox);

      targetGroup.add(lane);
    });

    const chkBannerTex = this._createSignTexture({
      width: 560,
      height: 140,
      bg: '#0F172A',
      accent: CASHIER_ROUTE_COLOR,
      titleAr: 'الكاشير والمحاسبة (1 – 5)',
      subtitleAr: 'CHECKOUT COUNTERS & EXIT',
    });
    const chkBanner = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.92, 0.16), this.themeMaterials.trimNavy);
    chkBanner.position.set(-4.8, 3.25, 10.6);
    const chkFace1 = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 0.86),
      new THREE.MeshBasicMaterial({ map: chkBannerTex })
    );
    chkFace1.position.set(-4.8, 3.25, 10.69);
    const chkFace2 = chkFace1.clone();
    chkFace2.position.z = 10.51;
    chkFace2.rotation.y = Math.PI;
    targetGroup.add(chkBanner, chkFace1, chkFace2);

    // Reserved Blue (#2563EB) Cashier Zone Highlight Pad & Outline
    this.cashierHighlightGroup = new THREE.Group();
    const cashierPad = new THREE.Mesh(
      new THREE.PlaneGeometry(11.8, 3.5),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(CASHIER_ROUTE_COLOR),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    cashierPad.rotation.x = -Math.PI / 2;
    cashierPad.position.set(-4.8, 0.026, 10.45);
    this.cashierHighlightGroup.add(cashierPad);

    const cashierBorderEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(11.84, 0.08, 3.54));
    const cashierBorderLine = new THREE.LineSegments(
      cashierBorderEdges,
      new THREE.LineBasicMaterial({ color: new THREE.Color(CASHIER_ROUTE_COLOR) })
    );
    cashierBorderLine.position.set(-4.8, 0.05, 10.45);
    this.cashierHighlightGroup.add(cashierBorderLine);
    this.cashierHighlightGroup.visible = false;
    targetGroup.add(this.cashierHighlightGroup);
  }

  /**
   * Builds Floor 2 (الدور التاني - F2) floor slab with an authentic rectangular cutout opening
   * around the Escalator Atrium Well + glass safety balustrades + F2 walls & department banners.
   */
  _buildFloor2ShellAndAtrium() {
    const f2 = this.floorGroups.F2;
    const m = this.themeMaterials;
    const hole = STORE_CONFIG.verticalConnectors.atriumOpeningF2;
    // Total slab span: X in [-17.8, +17.8] (35.6m), Z in [-13.4, +13.4] (26.8m)
    const minX = -17.8;
    const maxX = 17.8;
    const minZ = -13.4;
    const maxZ = 13.4;
    const slabThickness = 0.24;

    const addSlabPiece = (x1, x2, z1, z2) => {
      const w = x2 - x1;
      const d = z2 - z1;
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;

      const topPlane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m.floorF2);
      topPlane.rotation.x = -Math.PI / 2;
      topPlane.position.set(cx, 0.0, cz);
      topPlane.receiveShadow = true;
      f2.add(topPlane);

      const underBox = new THREE.Mesh(
        new THREE.BoxGeometry(w, slabThickness, d),
        m.slabUndersideF2
      );
      underBox.position.set(cx, -slabThickness / 2 - 0.005, cz);
      f2.add(underBox);
    };

    // 4 clean rectangular slab sections framing the Atrium Escalator Well (hole.minX..maxX, hole.minZ..maxZ)
    addSlabPiece(minX, maxX, minZ, hole.minZ); // Main South/Center store deck
    addSlabPiece(minX, maxX, hole.maxZ, maxZ); // North front strip
    addSlabPiece(minX, hole.minX, hole.minZ, hole.maxZ); // West of escalator opening
    addSlabPiece(hole.maxX, maxX, hole.minZ, hole.maxZ); // East of escalator opening

    // Atrium Escalator Well Trim & Glass Safety Balustrade Railings on F2
    const railGlassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      roughness: 0.15,
    });
    const handrailMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.5,
      roughness: 0.3,
    });

    // North & South glass guards along the escalator well (leaving East & West landing entries open!)
    const holeW = hole.maxX - hole.minX;
    [hole.minZ - 0.06, hole.maxZ + 0.06].forEach((rz) => {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(holeW + 0.16, 0.95, 0.06), railGlassMat);
      glass.position.set((hole.minX + hole.maxX) / 2, 0.48, rz);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(holeW + 0.2, 0.07, 0.1), handrailMat);
      topBar.position.set((hole.minX + hole.maxX) / 2, 0.98, rz);
      f2.add(glass, topBar);
    });

    // F2 Department Floor Zone Mats
    const addF2Zone = (x, z, w, d, colorHex) => {
      const mat = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.13,
          roughness: 0.7,
        })
      );
      mat.rotation.x = -Math.PI / 2;
      mat.position.set(x, 0.012, z);
      f2.add(mat);
    };

    addF2Zone(10.8, 0.0, 8.2, 13.8, 0xb45309); // Corridor E: Electronics & Appliances (Bronze)
    addF2Zone(3.5, 0.0, 6.2, 13.8, 0xc2410c); // Corridor F: Kitchenware (Vermilion)
    addF2Zone(-3.5, 0.0, 6.2, 13.8, 0xc026d3); // Corridor G: Apparel & Toys (Magenta)
    addF2Zone(-10.8, 0.0, 8.2, 13.8, 0x65a30d); // Corridor H: Bulk Family Packs (Olive)

    // F2 Cutaway Perimeter Walls (slightly lower 3.2m cutaway for airy overview visibility)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(35.8, 3.2, 0.32), m.wallF2);
    backWall.position.set(0, 1.6, -12.3);
    f2.add(backWall);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 25.8), m.wallF2);
    westWall.position.set(-16.0, 1.6, 0.4);
    f2.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 25.8), m.wallF2);
    eastWall.position.set(16.0, 1.6, 0.4);
    f2.add(eastWall);

    const frontGlassF2 = new THREE.Mesh(new THREE.BoxGeometry(31.5, 0.92, 0.12), m.glassCurtain);
    frontGlassF2.position.set(0, 0.46, 13.2);
    f2.add(frontGlassF2);

    // F2 Department Wall Banners
    const addBannerF2 = (x, y, z, rotY, titleAr, subtitleAr, accent) => {
      const tex = this._createSignTexture({
        width: 560,
        height: 140,
        bg: '#0F172A',
        accent,
        titleAr,
        subtitleAr,
      });
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.05),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      sign.position.set(x, y, z);
      sign.rotation.y = rotY;
      f2.add(sign);
    };

    addBannerF2(10.6, 2.55, -12.08, 0, 'الأجهزة المنزلية والشاشات (F2)', 'APPLIANCES & SMART TVs', '#B45309');
    addBannerF2(3.0, 2.55, -12.08, 0, 'أدوات المطبخ والمائدة (F2)', 'KITCHENWARE & COOKWARE', '#C2410C');
    addBannerF2(-4.5, 2.55, -12.08, 0, 'ملابس ومفروشات وألعاب (F2)', 'TEXTILES, APPAREL & TOYS', '#C026D3');
    addBannerF2(-11.8, 2.55, -12.08, 0, 'منظفات وعبوات التوفير (F2)', 'BULK CLEANING & PAPER', '#65A30D');
  }

  /**
   * Builds 3D Dual Escalators (صعود ⬆ & نزول ⬇) and the 3D Glass Elevator (مصعد 🛗)
   * connecting F1 (Y=0) and F2 (Y=floor2Height), dynamically adapting to normal or exploded height!
   */
  _rebuildVerticalConnectors(floor2Height) {
    if (Math.abs(floor2Height - this._lastBuiltConnectorHeight) < 0.03) return;
    this._lastBuiltConnectorHeight = floor2Height;
    this._clearGroup(this.verticalConnectorsGroup);

    const vc = STORE_CONFIG.verticalConnectors;

    // Helper to build one realistic 3D Escalator between (x1, y1, z) and (x2, y2, z)
    const buildEscalatorUnit = ({
      xStart,
      yStart,
      xEnd,
      yEnd,
      zCenter,
      accentHex,
      labelAr,
      badgeAr,
    }) => {
      const unit = new THREE.Group();
      const dx = xEnd - xStart;
      const dy = yEnd - yStart;
      const runLen = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx); // signed incline angle in XY plane
      const midX = (xStart + xEnd) / 2;
      const midY = (yStart + yEnd) / 2;

      // Inclined structural steel truss + glowing glass balustrades
      const inclineGroup = new THREE.Group();
      inclineGroup.position.set(midX, midY, zCenter);
      inclineGroup.rotation.z = angle;

      const truss = new THREE.Mesh(
        new THREE.BoxGeometry(runLen, 0.34, 1.04),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.35 })
      );
      truss.position.y = -0.18;
      truss.castShadow = true;
      inclineGroup.add(truss);

      // Glowing side LED accent strips along escalator truss
      const ledMat = new THREE.MeshBasicMaterial({ color: accentHex });
      [-0.53, 0.53].forEach((sz) => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(runLen * 0.98, 0.06, 0.03), ledMat);
        strip.position.set(0, -0.02, sz);
        inclineGroup.add(strip);

        // Glass side balustrade + dark moving handrail
        const glassSide = new THREE.Mesh(
          new THREE.BoxGeometry(runLen * 0.98, 0.72, 0.04),
          new THREE.MeshStandardMaterial({
            color: 0xbae6fd,
            transparent: true,
            opacity: 0.38,
            roughness: 0.1,
          })
        );
        glassSide.position.set(0, 0.38, sz * 0.92);
        inclineGroup.add(glassSide);

        const handrail = new THREE.Mesh(
          new THREE.BoxGeometry(runLen + 0.3, 0.08, 0.09),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
        );
        handrail.position.set(0, 0.76, sz * 0.92);
        inclineGroup.add(handrail);
      });

      unit.add(inclineGroup);

      // Individual horizontal stair treads along the escalator slope
      const stepCount = Math.max(14, Math.round(runLen * 3.2));
      const treadGeo = new THREE.BoxGeometry(0.28, 0.08, 0.86);
      const treadMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.45,
        roughness: 0.4,
      });
      const stepInst = new THREE.InstancedMesh(treadGeo, treadMat, stepCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < stepCount; i++) {
        const t = (i + 0.5) / stepCount;
        dummy.position.set(xStart + dx * t, yStart + dy * t + 0.04, zCenter);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        stepInst.setMatrixAt(i, dummy.matrix);
      }
      stepInst.instanceMatrix.needsUpdate = true;
      unit.add(stepInst);

      // Landing floor plates at bottom and top
      const plateGeo = new THREE.BoxGeometry(0.75, 0.05, 1.06);
      const plateMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4 });
      const startPlate = new THREE.Mesh(plateGeo, plateMat);
      startPlate.position.set(xStart, yStart + 0.025, zCenter);
      const endPlate = new THREE.Mesh(plateGeo, plateMat);
      endPlate.position.set(xEnd, yEnd + 0.025, zCenter);
      unit.add(startPlate, endPlate);

      // Crisp Bilingual Portal Sign at entry landing
      const signTex = this._createSignTexture({
        width: 360,
        height: 112,
        bg: '#0F172A',
        accent: `#${new THREE.Color(accentHex).getHexString()}`,
        titleAr: labelAr,
        badgeText: badgeAr,
      });
      const signPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x64748b })
      );
      signPole.position.set(xStart, yStart + 1.1, zCenter - 0.55);
      const signBoard = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 0.54),
        new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
      );
      signBoard.position.set(xStart, yStart + 2.25, zCenter - 0.55);
      unit.add(signPole, signBoard);

      this.verticalConnectorsGroup.add(unit);
    };

    // 1. UP Escalator: F1 (X=6.85, Y=0, Z=10.1) -> F2 (X=2.55, Y=floor2Height, Z=10.1)
    buildEscalatorUnit({
      xStart: vc.escalatorUp.f1Visual.x,
      yStart: 0,
      xEnd: vc.escalatorUp.f2Visual.x,
      yEnd: floor2Height,
      zCenter: vc.escalatorUp.f1Visual.z,
      accentHex: 0x16a34a,
      labelAr: 'سلم صعود للدور التاني',
      badgeAr: 'F2',
    });

    // 2. DOWN Escalator: F2 (X=6.85, Y=floor2Height, Z=11.25) -> F1 (X=2.55, Y=0, Z=11.25)
    buildEscalatorUnit({
      xStart: vc.escalatorDown.f2Visual.x,
      yStart: floor2Height,
      xEnd: vc.escalatorDown.f1Visual.x,
      yEnd: 0,
      zCenter: vc.escalatorDown.f2Visual.z,
      accentHex: 0xd97706,
      labelAr: 'سلم نزول للدور الأرضي',
      badgeAr: 'F1',
    });

    // 3. 3D GLASS ELEVATOR SHAFT & CABIN (X = -13.0, Z = 10.85, spanning F1 <-> F2)
    const elevX = vc.elevator.shaftXZ.x;
    const elevZ = vc.elevator.shaftXZ.z;
    const totalShaftH = floor2Height + 3.2;
    const elevGroup = new THREE.Group();
    elevGroup.position.set(elevX, 0, elevZ);

    // 4 steel corner structural columns
    const colMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.55,
      roughness: 0.35,
    });
    [
      [-0.95, -0.85],
      [0.95, -0.85],
      [-0.95, 0.85],
      [0.95, 0.85],
    ].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, totalShaftH, 0.12), colMat);
      post.position.set(cx, totalShaftH / 2, cz);
      elevGroup.add(post);
    });

    // Translucent panoramic glass shaft enclosure
    const shaftGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.86, totalShaftH, 1.66),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    shaftGlass.position.y = totalShaftH / 2;
    elevGroup.add(shaftGlass);

    // Elevator cabin + glowing ceiling light
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 2.25, 1.38),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.4, roughness: 0.35 })
    );
    cabin.position.y = 1.15;
    elevGroup.add(cabin);
    this.elevatorCabinMesh = cabin;

    // Sliding stainless steel elevator doors on BOTH F1 (y=0) and F2 (y=floor2Height)
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.65,
      roughness: 0.25,
    });
    [0, floor2Height].forEach((ly, idx) => {
      [-0.36, 0.36].forEach((dx) => {
        const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.1, 0.06), doorMat);
        doorLeaf.position.set(dx, ly + 1.05, -0.86);
        elevGroup.add(doorLeaf);
      });

      const headerTex = this._createSignTexture({
        width: 340,
        height: 96,
        bg: '#18181B',
        accent: '#71717A',
        titleAr: idx === 0 ? 'المصعد · صعود F2' : 'المصعد · نزول F1',
        badgeText: idx === 0 ? 'F2' : 'F1',
      });
      const headerSign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.85, 0.52),
        new THREE.MeshBasicMaterial({ map: headerTex })
      );
      headerSign.position.set(0, ly + 2.42, -0.88);
      headerSign.rotation.y = Math.PI; // Faces -Z toward Front Boulevard Z=8.0!
      // Add second face facing +Z for front camera visibility
      const headerFront = headerSign.clone();
      headerFront.rotation.y = 0;
      headerFront.position.z = -0.85;
      elevGroup.add(headerSign, headerFront);
    });

    this.verticalConnectorsGroup.add(elevGroup);
  }

  /**
   * Builds all 128 detailed 4-tier 3D retail shelving units across F1 (64 bays) and F2 (64 bays)
   * AND populates them with lightweight InstancedMesh low-poly 3D merchandise (~2,500 items in 16 draw calls).
   */
  _buildAllDeterministicBaysAndInstancedStock() {
    const m = this.themeMaterials;

    // Collect world-relative-to-floor matrices for InstancedMesh pools per floor & mesh archetype
    const instanceBuckets = {
      F1: { carton: [], bottle: [], box: [], can: [], bag: [], produce: [], bakery: [], appliance: [] },
      F2: { carton: [], bottle: [], box: [], can: [], bag: [], produce: [], bakery: [], appliance: [] },
    };

    const palettes = {
      produce: [0x22c55e, 0xf59e0b, 0xef4444, 0xeab308, 0xf97316],
      bakery: [0xd97706, 0xb45309, 0xfbbf24, 0x92400e],
      butcher: [0xdc2626, 0xef4444, 0xf87171, 0xb91c1c],
      fridge: [0x0284c7, 0x38bdf8, 0x2563eb, 0xfacc15, 0xf8fafc],
      A: [0xdc2626, 0xf59e0b, 0x16a34a, 0x0ea5e9],
      B: [0x0284c7, 0x15803d, 0xeab308, 0xdc2626, 0x1d4ed8],
      C: [0xd97706, 0x0284c7, 0x7c3aed, 0x2563eb],
      D: [0x16a34a, 0x8b5cf6, 0xec4899, 0x06b6d4, 0x22c55e],
      E: [0x1e3a8a, 0x2563eb, 0x334155, 0x0284c7, 0x475569],
      F: [0xb45309, 0xdc2626, 0x0f766e, 0xd97706, 0x1d4ed8],
      G: [0xdb2777, 0x9333ea, 0xec4899, 0x6366f1, 0xf43f5e],
      H: [0x0d9488, 0x0f766e, 0x16a34a, 0x0284c7, 0x14b8a6],
    };

    const pickArchetypeForBay = (bay, levelIdx, slotIdx) => {
      switch (bay.fixtureType) {
        case 'produce':
          return 'produce';
        case 'bakery':
          return levelIdx === 3 ? 'box' : 'bakery';
        case 'butcher':
          return 'box';
        case 'fridge':
          return (levelIdx + slotIdx) % 2 === 0 ? 'carton' : 'can';
        case 'electronics':
        case 'houseware':
          return levelIdx <= 1 ? 'appliance' : 'box';
        case 'apparel':
        case 'toys':
          return (levelIdx + slotIdx) % 2 === 0 ? 'appliance' : 'bag';
        case 'bulk':
          return levelIdx === 0 ? 'bottle' : (slotIdx % 2 === 0 ? 'bag' : 'bottle');
        default: {
          // F1 Gondolas by corridor department character
          if (bay.corridor === 'A') return levelIdx % 2 === 0 ? 'box' : 'carton';
          if (bay.corridor === 'B') {
            if (bay.bayNum <= 6) return 'bottle';
            if (bay.bayNum <= 9) return 'can';
            return levelIdx === 0 ? 'bottle' : 'bag';
          }
          if (bay.corridor === 'C') return bay.bayNum <= 3 ? 'can' : 'carton';
          return levelIdx % 2 === 0 ? 'bag' : 'bottle';
        }
      }
    };

    const localDummy = new THREE.Object3D();
    const bayTransform = new THREE.Matrix4();
    const itemMatrix = new THREE.Matrix4();

    Object.values(BAY_REGISTRY).forEach((bay) => {
      const floorGroup = this.floorGroups[bay.floor];
      const bayGroup = new THREE.Group();
      bayGroup.position.set(bay.x, 0, bay.z);

      let rotY = 0;
      if (bay.facing === '+X') rotY = Math.PI / 2;
      else if (bay.facing === '-X') rotY = -Math.PI / 2;
      bayGroup.rotation.y = rotY;

      bayTransform.makeRotationY(rotY);
      bayTransform.setPosition(bay.x, 0, bay.z);

      const w = bay.width * 0.95;
      const d = bay.depth * 0.92;
      const deckHeights = getBayShelfDeckHeights(bay.fixtureType);
      const corridorMeta = STORE_CONFIG.corridors[bay.corridor];

      if (bay.fixtureType === 'produce') {
        // 4-Tier Stepped Wooden Produce Market Stand
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.36, d * 0.92), m.woodDark);
        base.position.y = 0.18;
        base.castShadow = true;
        base.receiveShadow = true;
        bayGroup.add(base);

        // Side wooden A-frame uprights
        [-w * 0.47, w * 0.47].forEach((ux) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.38, 0.08), m.woodDark);
          post.position.set(ux, 0.69, -d * 0.22);
          bayGroup.add(post);
        });

        [1, 2, 3, 4].forEach((lvl, sIdx) => {
          const dy = deckHeights[lvl];
          const zStep = 0.24 - sIdx * 0.15;
          const tray = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.92, 0.08, 0.28),
            m.woodLight
          );
          tray.position.set(0, dy, zStep);
          tray.rotation.x = 0.14;
          tray.castShadow = true;
          bayGroup.add(tray);
        });
      } else if (bay.fixtureType === 'bakery') {
        // 4-Tier Artisan Wood & Glass Bakery Display Unit
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.38, d * 0.9), m.woodDark);
        plinth.position.y = 0.19;
        plinth.castShadow = true;
        bayGroup.add(plinth);

        const backBoard = new THREE.Mesh(new THREE.BoxGeometry(w, 1.68, 0.08), m.woodDark);
        backBoard.position.set(0, 0.84, -d * 0.36);
        bayGroup.add(backBoard);

        [1, 2, 3, 4].forEach((lvl) => {
          const dy = deckHeights[lvl];
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.04, d * 0.68), m.woodLight);
          shelf.position.set(0, dy, 0.04);
          bayGroup.add(shelf);
        });

        const sneezeGlass = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.96, 1.18, 0.04),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            transparent: true,
            opacity: 0.28,
            roughness: 0.12,
          })
        );
        sneezeGlass.position.set(0, 0.98, d * 0.38);
        bayGroup.add(sneezeGlass);
      } else if (bay.fixtureType === 'butcher') {
        // 4-Tier Refrigerated Butchery & Poultry Deli Showcase
        const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d * 0.92), m.butcherBody);
        cabinet.position.y = 0.21;
        cabinet.castShadow = true;
        bayGroup.add(cabinet);

        const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.65, 0.09), m.butcherBody);
        backWall.position.set(0, 0.825, -d * 0.36);
        bayGroup.add(backWall);

        const redBumper = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.02, 0.14, 0.05),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
        );
        redBumper.position.set(0, 0.32, d * 0.46);
        bayGroup.add(redBumper);

        [1, 2, 3, 4].forEach((lvl) => {
          const dy = deckHeights[lvl];
          const trayDeck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.93, 0.035, d * 0.66), m.shelfDeck);
          trayDeck.position.set(0, dy, 0.04);
          bayGroup.add(trayDeck);
        });

        const frontGlass = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.96, 1.12, 0.04),
          new THREE.MeshStandardMaterial({
            color: 0xffe4e6,
            transparent: true,
            opacity: 0.28,
            roughness: 0.1,
          })
        );
        frontGlass.position.set(0, 0.96, d * 0.39);
        bayGroup.add(frontGlass);
      } else if (bay.fixtureType === 'fridge') {
        // 4-Tier Illuminated Dairy & Cheese Chiller Unit
        const cabinetBack = new THREE.Mesh(new THREE.BoxGeometry(w, 2.24, 0.12), m.chillerBody);
        cabinetBack.position.set(0, 1.12, -d * 0.36);
        cabinetBack.castShadow = true;
        bayGroup.add(cabinetBack);

        const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 1.92), m.chillerGlow);
        glowBack.position.set(0, 1.1, -d * 0.29);
        bayGroup.add(glowBack);

        // Side chiller glass partitions
        [-w * 0.48, w * 0.48].forEach((sx) => {
          const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.18, d * 0.78), m.chillerBody);
          sideWall.position.set(sx, 1.09, 0.02);
          bayGroup.add(sideWall);
        });

        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.02, 0.2, d * 0.88),
          new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.4 })
        );
        canopy.position.set(0, 2.16, 0.04);
        bayGroup.add(canopy);

        [1, 2, 3, 4].forEach((lvl) => {
          const dy = deckHeights[lvl];
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.038, d * 0.64), m.shelfDeck);
          shelf.position.set(0, dy, 0.06);
          bayGroup.add(shelf);
        });
      } else {
        // Detailed Multi-Tier Retail Gondola Unit (F1 Grocery & F2 Electronics/Houseware/Apparel/Toys/Bulk)
        // 1. Vertical steel uprights (left & right posts)
        [-w * 0.475, w * 0.475].forEach((ux) => {
          const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.22, 0.065), m.metalFrame);
          rearPost.position.set(ux, 1.11, -d * 0.35);
          rearPost.castShadow = true;
          const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, d * 0.78), m.metalFrame);
          baseFoot.position.set(ux, 0.06, 0.02);
          bayGroup.add(rearPost, baseFoot);
        });

        // 2. Slatted back panel + base kickplate
        const backPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.93, 2.12, 0.05), m.backPanel);
        backPanel.position.set(0, 1.08, -d * 0.35);
        backPanel.castShadow = true;
        backPanel.receiveShadow = true;
        bayGroup.add(backPanel);

        const kickplate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.14, 0.04), m.metalFrame);
        kickplate.position.set(0, 0.07, d * 0.36);
        bayGroup.add(kickplate);

        // 3. Department-colored top header valence
        const headerBar = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.98, 0.14, d * 0.76),
          new THREE.MeshStandardMaterial({ color: corridorMeta.color, roughness: 0.42 })
        );
        headerBar.position.set(0, 2.17, 0.02);
        bayGroup.add(headerBar);

        // 4. Four distinct physical shelf levels (Level 1 = bottom .. Level 4 = top) + front price rails
        [1, 2, 3, 4].forEach((lvl) => {
          const dy = deckHeights[lvl];
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.93, 0.042, d * 0.72), m.shelfDeck);
          shelf.position.set(0, dy, 0.03);
          shelf.castShadow = true;
          shelf.receiveShadow = true;
          bayGroup.add(shelf);

          // Front price-tag rail strip
          const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.93, 0.036, 0.02), m.priceRail);
          rail.position.set(0, dy - 0.004, 0.03 + d * 0.36 + 0.008);
          bayGroup.add(rail);
        });
      }

      // Queue low-poly 3D product instances across all 4 shelf levels for this bay
      const palette = palettes[bay.fixtureType] || palettes[bay.corridor] || palettes.B;
      const slotsCount = bay.fixtureType === 'electronics' ? 3 : 5;
      const slotSpacing = bay.fixtureType === 'electronics' ? 0.42 : 0.26;

      [1, 2, 3, 4].forEach((lvl, levelIdx) => {
        const dy = deckHeights[lvl];
        const zLocal =
          bay.fixtureType === 'produce' ? 0.24 - levelIdx * 0.15 : 0.16;

        for (let s = 0; s < slotsCount; s++) {
          const xLocal = (s - (slotsCount - 1) / 2) * slotSpacing;
          const arch = pickArchetypeForBay(bay, levelIdx, s);
          const colorHex = palette[(bay.bayNum + levelIdx * 2 + s) % palette.length];

          localDummy.position.set(xLocal, dy + 0.02, zLocal);
          localDummy.rotation.set(
            0,
            arch === 'produce' ? (s * 0.7) % 1.5 : 0,
            0
          );
          const scaleVar = 0.92 + ((bay.bayNum + s + levelIdx) % 3) * 0.06;
          localDummy.scale.set(1, scaleVar, 1);
          localDummy.updateMatrix();

          itemMatrix.multiplyMatrices(bayTransform, localDummy.matrix);
          instanceBuckets[bay.floor][arch].push({
            matrix: itemMatrix.clone(),
            color: new THREE.Color(colorHex),
          });
        }
      });

      // Crisp Bay Code Top Signplate (e.g. "A01", "E07")
      const codeTex = this._createSignTexture({
        width: 210,
        height: 88,
        bg: '#0F172A',
        accent: corridorMeta.color,
        titleAr: bay.bayCode,
        borderRadius: 14,
      });
      const signY =
        bay.fixtureType === 'produce'
          ? 1.52
          : bay.fixtureType === 'butcher' || bay.fixtureType === 'bakery'
          ? 1.82
          : 2.38;
      const codePlate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 0.3),
        new THREE.MeshBasicMaterial({ map: codeTex, side: THREE.DoubleSide })
      );
      codePlate.position.set(0, signY, 0.14);
      bayGroup.add(codePlate);

      // Subtle floor pad right in front of the active bay
      const floorPad = new THREE.Mesh(
        new THREE.PlaneGeometry(w + 0.08, 0.48),
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
        })
      );
      floorPad.rotation.x = -Math.PI / 2;
      floorPad.position.set(0, 0.022, d / 2 + 0.25);
      bayGroup.add(floorPad);

      // Generous invisible raycast hitbox (detects both bayCode AND exact shelfLevel 1..4 from hit Y!)
      const hitbox = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, signY + 0.15, d + 0.22),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(0, (signY + 0.15) / 2, 0.05);
      hitbox.userData = { bayCode: bay.bayCode, floor: bay.floor };
      bayGroup.add(hitbox);

      floorGroup.add(bayGroup);
      this.bayGroups.set(bay.bayCode, {
        bay,
        floor: bay.floor,
        group: bayGroup,
        floorPad,
        hitbox,
        deckHeights,
        width: w,
        depth: d,
      });
    });

    // Build shared geometries for each 3D product archetype (origin at bottom y=0 so items rest cleanly on shelf decks!)
    const makeArchetypeGeometries = () => {
      const carton = new THREE.BoxGeometry(0.14, 0.27, 0.14);
      carton.translate(0, 0.135, 0);

      const bottle = new THREE.CylinderGeometry(0.055, 0.072, 0.27, 10);
      bottle.translate(0, 0.135, 0);

      const box = new THREE.BoxGeometry(0.19, 0.24, 0.12);
      box.translate(0, 0.12, 0);

      const can = new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12);
      can.translate(0, 0.08, 0);

      const bag = new THREE.BoxGeometry(0.21, 0.22, 0.16);
      bag.translate(0, 0.11, 0);

      const produce = new THREE.DodecahedronGeometry(0.105, 0);
      produce.translate(0, 0.095, 0);

      const bakery = new THREE.CapsuleGeometry(0.055, 0.12, 4, 8);
      bakery.rotateZ(Math.PI / 2);
      bakery.translate(0, 0.06, 0);

      const appliance = new THREE.BoxGeometry(0.32, 0.29, 0.24);
      appliance.translate(0, 0.145, 0);

      return { carton, bottle, box, can, bag, produce, bakery, appliance };
    };

    const geos = makeArchetypeGeometries();
    const stockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.06,
    });

    ['F1', 'F2'].forEach((floorId) => {
      const targetFloorGroup = this.floorGroups[floorId];
      for (const [archName, list] of Object.entries(instanceBuckets[floorId])) {
        if (!list.length) continue;
        const instMesh = new THREE.InstancedMesh(geos[archName], stockMat, list.length);
        instMesh.castShadow = false;
        instMesh.receiveShadow = true;
        list.forEach((item, idx) => {
          instMesh.setMatrixAt(idx, item.matrix);
          instMesh.setColorAt(idx, item.color);
        });
        instMesh.instanceMatrix.needsUpdate = true;
        if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
        targetFloorGroup.add(instMesh);
      }
    });
  }

  /**
   * Builds flat floor-mounted aisle labels/decals directly on the floor at the entrance
   * and mid/rear intersections of every corridor (replacing all hanging overhead signs).
   */
  _createFloorDecalTexture({ titleAr, subtitleAr, badgeCode, accentColor, compact = false }) {
    const width = compact ? 420 : 560;
    const height = compact ? 136 : 196;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Architectural dark-graphite floor plate with crisp rounded corners
    ctx.fillStyle = 'rgba(20, 20, 22, 0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, 18);
    ctx.fill();

    // Subtle hairline border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, 18);
    ctx.stroke();

    // Department/corridor accent bar on right edge (RTL start)
    const badgeW = compact ? 92 : 116;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(width - badgeW - 14, 14, badgeW, height - 28, 12);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${compact ? 38 : 48}px "IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeCode, width - badgeW / 2 - 14, height / 2 + 1);

    const textCenterX = (width - badgeW - 24) / 2 + 8;
    ctx.fillStyle = '#FAFAFA';
    ctx.font = `600 ${compact ? 31 : 38}px "IBM Plex Sans Arabic", "Cairo", sans-serif`;
    ctx.fillText(titleAr, textCenterX, subtitleAr && !compact ? height * 0.42 : height * 0.52);

    if (subtitleAr && !compact) {
      ctx.fillStyle = '#D4D4D8';
      ctx.font = '500 22px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
      ctx.fillText(subtitleAr, textCenterX, height * 0.75);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  _buildCorridorFloorDecals() {
    Object.values(STORE_CONFIG.corridors).forEach((corr) => {
      const targetFloorGroup = this.floorGroups[corr.floor];
      const titleText = corr.floorDecalTitleAr || `${corr.nameAr} · رقم ${corr.order}`;

      // 1. Primary Front-Entrance Floor Decal (Z = +6.85, angled flat for top-down reading)
      const entranceTex = this._createFloorDecalTexture({
        titleAr: titleText,
        subtitleAr: corr.subtitleAr,
        badgeCode: `${corr.code}${corr.order}`,
        accentColor: corr.color,
        compact: false,
      });

      const entranceMat = new THREE.MeshBasicMaterial({
        map: entranceTex,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      const entranceDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.48, 0.88), entranceMat);
      entranceDecal.rotation.x = -Math.PI / 2;
      entranceDecal.position.set(corr.walkX, 0.017, 6.85);
      targetFloorGroup.add(entranceDecal);

      // 2. Compact Center & Rear Aisle Floor Decals (Z = 0.0 and Z = -6.85)
      const compactTex = this._createFloorDecalTexture({
        titleAr: titleText,
        subtitleAr: '',
        badgeCode: corr.code,
        accentColor: corr.color,
        compact: true,
      });

      const compactMat = new THREE.MeshBasicMaterial({
        map: compactTex,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      [0.0, -6.85].forEach((dz) => {
        const midDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 0.64), compactMat);
        midDecal.rotation.x = -Math.PI / 2;
        midDecal.position.set(corr.walkX, 0.017, dz);
        targetFloorGroup.add(midDecal);
      });
    });

    // Flat portal floor decals for Escalator & Elevator on each floor so isolated F1/F2 views stay clear
    const vc = STORE_CONFIG.verticalConnectors;
    [
      {
        floor: 'F1',
        x: 4.7,
        z: 9.7,
        titleAr: 'السلم الكهربائي · الدور 2',
        code: 'F2',
        color: '#52525B',
      },
      {
        floor: 'F2',
        x: 4.7,
        z: 9.0,
        titleAr: 'السلم الكهربائي · الدور 1',
        code: 'F1',
        color: '#52525B',
      },
      {
        floor: 'F1',
        x: vc.elevator.f1Point.x,
        z: 9.6,
        titleAr: 'المصعد الكهربائي',
        code: 'F2',
        color: '#52525B',
      },
      {
        floor: 'F2',
        x: vc.elevator.f2Point.x,
        z: 9.6,
        titleAr: 'المصعد الكهربائي',
        code: 'F1',
        color: '#52525B',
      },
    ].forEach((portal) => {
      const pTex = this._createFloorDecalTexture({
        titleAr: portal.titleAr,
        subtitleAr: '',
        badgeCode: portal.code,
        accentColor: portal.color,
        compact: true,
      });
      const pMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 0.66),
        new THREE.MeshBasicMaterial({
          map: pTex,
          transparent: true,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      pMesh.rotation.x = -Math.PI / 2;
      pMesh.position.set(portal.x, 0.017, portal.z);
      this.floorGroups[portal.floor].add(pMesh);
    });
  }

  loadCustomGLB(url, options = {}) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        this.customModelGroup.clear();
        const model = gltf.scene;
        model.scale.setScalar(options.scale ?? 1.0);
        if (options.position) model.position.set(...options.position);
        if (options.rotationY) model.rotation.y = options.rotationY;
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        this.customModelGroup.add(model);
        if (options.hideProceduralFixtures) {
          this.floorGroups.F1.visible = false;
          this.floorGroups.F2.visible = false;
        }
      },
      undefined,
      (err) => console.warn('[StoreScene] Failed to load custom GLB floor plan:', url, err)
    );
  }

  /**
   * Optional side-panel hover hook so hovering a product row immediately highlights its exact 3D shelf slot!
   */
  setHoveredProduct(productOrNull) {
    if (this.panelHoveredProduct === productOrNull) return;
    this.panelHoveredProduct = productOrNull;
    this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
  }

  /**
   * Synchronizes selected items, focused product, and hovered shelf slot with:
   *   - Exact Shelf-Level Glowing Strip (only on the active shelfLevel 1..4!)
   *   - Exact 3D Slot Outline Frame & Glowing Slot Box at (localCoordinates.x, y, z)
   *   - Floating Pin directly above that exact shelf height
   */
  updateSelectedItems(cartEntries) {
    this.selectedCartMap.clear();
    const activeBays = new Map();

    cartEntries.forEach((entry) => {
      this.selectedCartMap.set(entry.product.id, entry);
      const bCode = entry.product.bayCode;
      const entryColor = entry.routeColor || entry.product.categoryColor || '#EA580C';
      if (!activeBays.has(bCode)) {
        activeBays.set(bCode, {
          entries: [],
          color: entryColor,
        });
      }
      activeBays.get(bCode).entries.push(entry);
    });

    const isDark = this.theme === 'dark';

    // 1. Subtle Floor Pad indicators in front of active/hovered bays (Strictly Non-Blue for products!)
    for (const [bayCode, bayData] of this.bayGroups.entries()) {
      const activeInfo = activeBays.get(bayCode);
      const isHovered =
        this.hoveredBayCode === bayCode ||
        (this.panelHoveredProduct && this.panelHoveredProduct.bayCode === bayCode);
      const isFocused = this.focusedProduct && this.focusedProduct.bayCode === bayCode;

      if (isFocused || activeInfo) {
        const hexColor = new THREE.Color(
          activeInfo ? activeInfo.color : this.focusedProduct?.categoryColor || '#EA580C'
        );
        bayData.floorPad.material.color.copy(hexColor);
        bayData.floorPad.material.opacity = isDark ? 0.85 : 0.72;
      } else if (isHovered) {
        bayData.floorPad.material.color.setHex(0xd97706);
        bayData.floorPad.material.opacity = isDark ? 0.62 : 0.45;
      } else {
        bayData.floorPad.material.opacity = 0.0;
      }
    }

    // 2. Rebuild Exact Shelf-Level Highlights & Exact Slot Outline Frames per floor
    this._clearGroup(this.floorMarkersGroups.F1);
    this._clearGroup(this.floorMarkersGroups.F2);
    this.animatedPins = [];

    const highlightedShelfLevels = new Set(); // "bayCode:level"

    const addExactShelfLevelStrip = (bayCode, shelfLevel, colorHex, isPrimaryFocus = false) => {
      const key = `${bayCode}:${shelfLevel}`;
      if (highlightedShelfLevels.has(key) && !isPrimaryFocus) return;
      highlightedShelfLevels.add(key);

      const bayData = this.bayGroups.get(bayCode);
      if (!bayData) return;

      const bay = bayData.bay;
      const targetMarkers = this.floorMarkersGroups[bay.floor];
      const deckY = bayData.deckHeights[shelfLevel] || STORE_CONFIG.shelfHeights[shelfLevel] || 0.82;
      const stripColor = new THREE.Color(colorHex);

      // Build strip oriented cleanly along the bay's aisle-facing front edge at exact deckY!
      const stripHolder = new THREE.Group();
      stripHolder.position.set(bay.x, 0, bay.z);
      if (bay.facing === '+X') stripHolder.rotation.y = Math.PI / 2;
      else if (bay.facing === '-X') stripHolder.rotation.y = -Math.PI / 2;

      // Glowing shelf deck overlay plate on that SINGLE shelf level
      const deckGlow = new THREE.Mesh(
        new THREE.BoxGeometry(bayData.width * 0.96, 0.058, bayData.depth * 0.76),
        new THREE.MeshBasicMaterial({
          color: stripColor,
          transparent: true,
          opacity: isPrimaryFocus ? (isDark ? 0.58 : 0.44) : isDark ? 0.42 : 0.3,
        })
      );
      deckGlow.position.set(0, deckY + 0.008, 0.05);
      stripHolder.add(deckGlow);

      // Crisp bright LED shelf-lip bar along the front edge of that exact shelf level
      const frontLip = new THREE.Mesh(
        new THREE.BoxGeometry(bayData.width * 0.98, 0.075, 0.055),
        new THREE.MeshBasicMaterial({ color: stripColor })
      );
      frontLip.position.set(0, deckY + 0.01, bayData.depth * 0.43);
      stripHolder.add(frontLip);

      targetMarkers.add(stripHolder);
    };

    const addExactSlotHighlightAndPin = (
      product,
      { isFocused = false, isPreviewOnly = false, customColor = null } = {}
    ) => {
      const targetMarkers = this.floorMarkersGroups[product.floor || 'F1'];
      const localPos = product.localCoordinates || product.coordinates;
      const { x, y, z } = localPos;
      const colorHex =
        customColor ||
        (isPreviewOnly ? '#D97706' : product.categoryColor || '#16A34A');
      const color = new THREE.Color(colorHex);

      // A. Highlight the exact shelf level strip on the rack
      addExactShelfLevelStrip(product.bayCode, product.shelfLevel, colorHex, isFocused);

      // B. Exact 3D Product Slot Glowing Box + Crisp Wireframe Outline Frame
      const slotW = 0.38;
      const slotH = 0.34;
      const slotD = 0.36;
      const boxGeo = new THREE.BoxGeometry(slotW, slotH, slotD);

      const slotAura = new THREE.Mesh(
        boxGeo,
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isDark ? 0.95 : 0.65,
          transparent: true,
          opacity: isFocused ? 0.55 : 0.38,
          roughness: 0.2,
        })
      );
      slotAura.position.set(x, y + 0.02, z);
      targetMarkers.add(slotAura);

      const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(slotW + 0.04, slotH + 0.04, slotD + 0.04));
      const slotWireframe = new THREE.LineSegments(
        edgesGeo,
        new THREE.LineBasicMaterial({ color: isFocused ? 0xffffff : color })
      );
      slotWireframe.position.set(x, y + 0.02, z);
      targetMarkers.add(slotWireframe);

      // C. Vertical Stem & Floating Pin anchored directly to this exact shelf slot height
      const pinTopY = isFocused ? y + 0.72 : Math.max(2.5, y + 0.95);
      const stemH = Math.max(0.25, pinTopY - y);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, stemH, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      stem.position.set(x, y + stemH / 2, z);
      targetMarkers.add(stem);

      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(isFocused ? 0.24 : 0.2, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isDark ? 0.85 : 0.5,
          roughness: 0.2,
        })
      );
      orb.position.set(x, pinTopY + 0.14, z);
      targetMarkers.add(orb);
      this.animatedPins.push({
        mesh: orb,
        baseY: pinTopY + 0.14,
        phase: (product.bayNum || 1) * 0.7,
      });
    };

    // Render selected cart/route items with their assigned non-blue department route color
    cartEntries.forEach((entry) => {
      const isFocused = this.focusedProduct && this.focusedProduct.id === entry.product.id;
      addExactSlotHighlightAndPin(entry.product, {
        isFocused,
        customColor: entry.routeColor || entry.product.categoryColor,
      });
    });

    // Render focused product even if not yet selected
    if (this.focusedProduct && !this.selectedCartMap.has(this.focusedProduct.id)) {
      addExactSlotHighlightAndPin(this.focusedProduct, { isFocused: true, isPreviewOnly: true });
    }

    // Render panel-hovered product preview
    if (
      this.panelHoveredProduct &&
      !this.selectedCartMap.has(this.panelHoveredProduct.id) &&
      (!this.focusedProduct || this.focusedProduct.id !== this.panelHoveredProduct.id)
    ) {
      addExactSlotHighlightAndPin(this.panelHoveredProduct, { isPreviewOnly: true });
    }

    // Render 3D pointer-hovered exact shelf level strip (Warm Amber — never Blue!)
    if (this.hoveredBayCode && this.hoveredShelfLevel) {
      addExactShelfLevelStrip(this.hoveredBayCode, this.hoveredShelfLevel, '#D97706', false);
    }

    this._rebuildHTMLOverlays();
  }

  /**
   * Renders department-color-coded 3D route segments across Floor 1, Floor 2, and Vertical Connectors,
   * reserving Blue (CASHIER_ROUTE_COLOR = '#2563EB') EXCLUSIVELY for the Cashier route & finish medallion!
   */
  drawWayfindingRoute(routeData) {
    this._clearGroup(this.floorRouteGroups.F1);
    this._clearGroup(this.floorRouteGroups.F2);
    this._clearGroup(this.verticalRouteGroup);
    this.activeRouteTextures = [];
    this.lastRouteData = routeData;

    const hasF1Segs = routeData?.floorSegments?.F1?.length > 0;
    const hasF2Segs = routeData?.floorSegments?.F2?.length > 0;

    if (!routeData || (!hasF1Segs && !hasF2Segs)) {
      this.routeActive = false;
      this._syncCashierHighlightVisibility();
      this._rebuildHTMLOverlays();
      return;
    }

    this.routeActive = true;
    this.lastRouteStops = routeData.stops || [];
    const isDark = this.theme === 'dark';

    const buildFloorSegmentTube = (targetGroup, points, segColorHex) => {
      if (!points || points.length < 2) return;
      const resolvedHex = segColorHex || '#16A34A';
      const pts3D = points.map((pt) => new THREE.Vector3(pt.x, 0.055, pt.z));
      const curve = new THREE.CatmullRomCurve3(pts3D, false, 'catmullrom', 0.12);
      const totalLen = curve.getLength();
      const tubularSegments = Math.max(36, Math.round(totalLen * 7));

      const glowTubeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.29, 8, false);
      glowTubeGeo.scale(1, 0.09, 1);
      const glowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(resolvedHex),
        transparent: true,
        opacity: isDark ? 0.52 : 0.34,
        depthWrite: false,
      });
      const glowMesh = new THREE.Mesh(glowTubeGeo, glowMat);
      glowMesh.position.y = 0.025;
      targetGroup.add(glowMesh);

      const chevronTex = this._createAnimatedChevronTexture(resolvedHex);
      chevronTex.repeat.set(Math.max(3, totalLen * 0.95), 1);
      this.activeRouteTextures.push(chevronTex);

      const coreTubeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.155, 8, false);
      coreTubeGeo.scale(1, 0.12, 1);
      const coreMesh = new THREE.Mesh(
        coreTubeGeo,
        new THREE.MeshBasicMaterial({ map: chevronTex, transparent: true })
      );
      coreMesh.position.y = 0.048;
      targetGroup.add(coreMesh);
    };

    // 1. Render F1 & F2 department-colored (and Blue Cashier) route ribbons
    (routeData.floorSegments.F1 || []).forEach((seg) => {
      const segColor = seg.isCashier ? CASHIER_ROUTE_COLOR : seg.color || '#16A34A';
      buildFloorSegmentTube(this.floorRouteGroups.F1, seg.points, segColor);
    });
    (routeData.floorSegments.F2 || []).forEach((seg) => {
      const segColor = seg.isCashier ? CASHIER_ROUTE_COLOR : seg.color || '#B45309';
      buildFloorSegmentTube(this.floorRouteGroups.F2, seg.points, segColor);
    });

    // 2. Numbered 3D Stop Medallions tinted in each stop's non-blue department routeColor
    (routeData.stops || []).forEach((stop) => {
      const targetGroup = this.floorRouteGroups[stop.floor || 'F1'];
      const { x, z } = stop.walkPoint;
      const stopColorHex = stop.routeColor || '#EA580C';

      const stopDiscTex = this._createSignTexture({
        width: 128,
        height: 128,
        bg: stopColorHex,
        accent: '#FFFFFF',
        titleAr: String(stop.stopNumber),
        borderRadius: 64,
      });

      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.46, 28),
        new THREE.MeshBasicMaterial({ map: stopDiscTex })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.082, z);
      targetGroup.add(disc);

      const outerRing = new THREE.Mesh(
        new THREE.RingGeometry(0.48, 0.62, 28),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(stopColorHex),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
        })
      );
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(x, 0.078, z);
      targetGroup.add(outerRing);

      const rx = stop.rackPosition.x;
      const ry = stop.rackPosition.y;
      const rz = stop.rackPosition.z;
      const linkPts = [
        new THREE.Vector3(x, 0.08, z),
        new THREE.Vector3(rx, 0.08, rz),
        new THREE.Vector3(rx, ry, rz),
      ];
      const linkLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(linkPts),
        new THREE.LineBasicMaterial({
          color: new THREE.Color(stopColorHex),
          transparent: true,
          opacity: 0.9,
        })
      );
      targetGroup.add(linkLine);
    });

    // 3. Cashier Destination Medallion in Reserved Blue (#2563EB) whenever Checkout is included
    if (routeData.includeCheckout) {
      const f1Segs = routeData.floorSegments.F1 || [];
      const lastSeg = f1Segs[f1Segs.length - 1];
      const endPt = lastSeg?.points?.[lastSeg.points.length - 1];
      if (endPt) {
        const finishTex = this._createSignTexture({
          width: 160,
          height: 160,
          bg: CASHIER_ROUTE_COLOR,
          accent: '#FFFFFF',
          titleAr: 'كاشير',
          borderRadius: 80,
        });
        const finishDisc = new THREE.Mesh(
          new THREE.CircleGeometry(0.56, 28),
          new THREE.MeshBasicMaterial({ map: finishTex })
        );
        finishDisc.rotation.x = -Math.PI / 2;
        finishDisc.position.set(endPt.x, 0.086, endPt.z);
        this.floorRouteGroups.F1.add(finishDisc);
      }
    }

    // 4. Build 3D Vertical Escalator / Elevator Route Connector Tubes (visible only in 'BOTH' view)
    this._rebuildVerticalRouteTubes(this.currentF2Y);
    this.verticalRouteGroup.visible = this.floorView === 'BOTH';

    this._syncCashierHighlightVisibility();
    this._rebuildHTMLOverlays();
  }

  _rebuildVerticalRouteTubes(f2Y) {
    this._clearGroup(this.verticalRouteGroup);
    if (!this.routeActive || !this.lastRouteData?.verticalTransfers?.length) return;

    this.lastRouteData.verticalTransfers.forEach((tr) => {
      const isUp = tr.direction === 'up';
      const y1 = isUp ? 0.08 : f2Y + 0.08;
      const y2 = isUp ? f2Y + 0.08 : 0.08;
      const tubeColor = tr.isCashier ? CASHIER_ROUTE_COLOR : tr.color || '#EA580C';

      const pts = [
        new THREE.Vector3(tr.fromPt.x, y1, tr.fromPt.z),
        new THREE.Vector3(tr.visualFromXZ.x, y1 + (isUp ? 0.05 : -0.05), tr.visualFromXZ.z),
        new THREE.Vector3(tr.visualToXZ.x, y2 + (isUp ? -0.05 : 0.05), tr.visualToXZ.z),
        new THREE.Vector3(tr.toPt.x, y2, tr.toPt.z),
      ];

      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
      const chevronTex = this._createAnimatedChevronTexture(tubeColor);
      chevronTex.repeat.set(Math.max(5, curve.getLength() * 0.9), 1);
      this.activeRouteTextures.push(chevronTex);

      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 36, 0.13, 8, false),
        new THREE.MeshBasicMaterial({ map: chevronTex, transparent: true })
      );
      this.verticalRouteGroup.add(tube);
    });
  }

  clearWayfindingRoute() {
    this._clearGroup(this.floorRouteGroups.F1);
    this._clearGroup(this.floorRouteGroups.F2);
    this._clearGroup(this.verticalRouteGroup);
    this.activeRouteTextures = [];
    this.routeActive = false;
    this.lastRouteData = null;
    this.lastRouteStops = [];
    this._syncCashierHighlightVisibility();
    this._rebuildHTMLOverlays();
  }

  _createAnimatedChevronTexture(baseColorHex = '#16A34A') {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    const baseCol = new THREE.Color(baseColorHex);
    const arrowCol = baseCol.clone().lerp(new THREE.Color('#FFFFFF'), 0.72);

    ctx.fillStyle = `#${baseCol.getHexString()}`;
    ctx.fillRect(0, 0, 128, 64);

    ctx.fillStyle = `#${arrowCol.getHexString()}`;
    ctx.beginPath();
    ctx.moveTo(22, 9);
    ctx.lineTo(56, 9);
    ctx.lineTo(94, 32);
    ctx.lineTo(56, 55);
    ctx.lineTo(22, 55);
    ctx.lineTo(56, 32);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _isFloorVisibleForLabels(floorId) {
    if (this.floorView === 'BOTH') return true;
    return this.floorView === floorId;
  }

  _rebuildHTMLOverlays() {
    if (!this.overlayContainer) return;
    this.overlayContainer.innerHTML = '';
    this.projectedLabels = [];

    const addLabel = (floorId, localVec, htmlContent, className) => {
      if (floorId !== 'SHARED' && !this._isFloorVisibleForLabels(floorId)) return;
      const el = document.createElement('div');
      el.className = `map-label-3d ${className}`;
      el.innerHTML = htmlContent;
      this.overlayContainer.appendChild(el);
      this.projectedLabels.push({ el, floorId, localPos: localVec });
    };

    // 1. Entrance Landmark on F1
    addLabel(
      'F1',
      new THREE.Vector3(11.0, 2.0, 10.2),
      `<span class="lbl-dot dot-green"></span><span>البداية · المدخل</span>`,
      'lbl-landmark'
    );

    // 1b. Cashier Finish Landmark in Reserved Blue (#2563EB) when Cashier is highlighted or included in route
    if (this.cashierHighlighted || (this.routeActive && this.lastRouteData?.includeCheckout)) {
      addLabel(
        'F1',
        new THREE.Vector3(-4.8, 2.35, 9.6),
        `<span class="lbl-dot dot-cashier-blue"></span><span>منطقة الكاشير والمحاسبة</span>`,
        'lbl-landmark lbl-checkout-end'
      );
    }

    // 1c. Escalator Vertical Transfer Pill when route uses F2
    if (this.routeActive && this.lastRouteData?.verticalTransfers?.length) {
      const upTr = this.lastRouteData.verticalTransfers.find((t) => t.direction === 'up');
      if (upTr) {
        addLabel(
          'F1',
          new THREE.Vector3(upTr.visualFromXZ.x, 2.4, upTr.visualFromXZ.z),
          `<span>${upTr.shortAr} إلى الدور 2</span>`,
          'lbl-landmark lbl-transfer-pill'
        );
      }
    }

    // 2. Focused Product Tooltip (quiet architectural tag, no emoji clutter)
    if (this.focusedProduct) {
      const fp = this.focusedProduct;
      const inCart = this.selectedCartMap.get(fp.id);
      const accentCol = inCart?.routeColor || fp.categoryColor || '#EA580C';
      const stopTxt = inCart?.stopNumber
        ? `المحطة رقم ${inCart.stopNumber} · ${fp.categoryLabelAr || fp.category}`
        : `${fp.floorLabelAr} · ${fp.zoneAr}`;
      const lp = fp.localCoordinates || fp.coordinates;
      addLabel(
        fp.floor,
        new THREE.Vector3(lp.x, lp.y + 0.95, lp.z),
        `<div class="lbl-focus-card" style="--focus-accent:${accentCol}">
          <div class="lbl-focus-code"><bdi>${fp.fullLocationAr}</bdi></div>
          <div class="lbl-focus-title">${fp.nameAr}</div>
          <div class="lbl-focus-meta">${stopTxt}</div>
        </div>`,
        'lbl-focused'
      );
    }

    // 3. Hovered Bay & Exact Shelf Level Tooltip
    if (
      this.hoveredBayCode &&
      (!this.focusedProduct || this.focusedProduct.bayCode !== this.hoveredBayCode)
    ) {
      const bayInfo = BAY_REGISTRY[this.hoveredBayCode];
      if (bayInfo) {
        const shelfHint = this.hoveredShelfLevel ? ` · رف ${this.hoveredShelfLevel}` : '';
        addLabel(
          bayInfo.floor,
          new THREE.Vector3(bayInfo.x, 2.65, bayInfo.z),
          `<div class="lbl-hover-pill">
            <strong><bdi>${bayInfo.labelAr}${shelfHint}</bdi></strong>
            <span>${bayInfo.zoneAr}</span>
          </div>`,
          'lbl-hover'
        );
      }
    }

    // 4. Route Stop Badges OR Selected Shelf Pins (colored by department non-blue color)
    if (this.routeActive && this.lastRouteStops?.length) {
      this.lastRouteStops.forEach((stop) => {
        if (this.focusedProduct && this.focusedProduct.bayCode === stop.bayCode) return;
        const firstItem = stop.items[0]?.product;
        const extraCount = stop.items.length > 1 ? ` +${stop.items.length - 1}` : '';
        const shelfTag = firstItem ? ` · رف ${firstItem.shelfLevel}` : '';
        const stopCol = stop.routeColor || firstItem?.categoryColor || '#EA580C';
        addLabel(
          stop.floor,
          new THREE.Vector3(stop.rackPosition.x, 2.75, stop.rackPosition.z),
          `<div class="lbl-stop-badge" style="--stop-color:${stopCol}">
            <span class="stop-num">${stop.stopNumber}</span>
            <span class="stop-txt"><bdi>${stop.bayCode}</bdi>${shelfTag}${extraCount}</span>
          </div>`,
          'lbl-stop'
        );
      });
    } else {
      const seenBays = new Set();
      for (const entry of this.selectedCartMap.values()) {
        const p = entry.product;
        if (seenBays.has(p.bayCode)) continue;
        if (this.focusedProduct && this.focusedProduct.bayCode === p.bayCode) continue;
        seenBays.add(p.bayCode);
        const lp = p.localCoordinates || p.coordinates;
        const pinCol = entry.routeColor || p.categoryColor || '#EA580C';

        addLabel(
          p.floor,
          new THREE.Vector3(lp.x, Math.max(2.6, lp.y + 1.05), lp.z),
          `<div class="lbl-cart-pin" style="--pin-color:${pinCol}">
            <i class="pin-swatch"></i>
            <strong><bdi>${p.bayCode}</bdi> · رف ${p.shelfLevel}</strong>
          </div>`,
          'lbl-cart'
        );
      }
    }
  }

  _updateProjectedLabels() {
    if (!this.projectedLabels.length) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const tempV = new THREE.Vector3();

    for (const item of this.projectedLabels) {
      tempV.copy(item.localPos);
      if (item.floorId === 'F2') {
        tempV.y += this.currentF2Y;
      }
      tempV.project(this.camera);

      if (tempV.z > 1.0 || tempV.z < -1.0) {
        item.el.style.display = 'none';
        continue;
      }

      const x = (tempV.x * 0.5 + 0.5) * width;
      const y = (-tempV.y * 0.5 + 0.5) * height;

      if (x < -80 || x > width + 80 || y < 20 || y > height - 24) {
        item.el.style.display = 'none';
        continue;
      }

      item.el.style.display = 'block';
      item.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  /**
   * Automatically switches floor view if needed and flies the camera smoothly
   * to focus on the exact floor, aisle side, bay, and shelf level height!
   */
  flyToProduct(product, currentCartEntries = null) {
    if (!product) return;

    // Auto-switch floor view if product is on a currently hidden floor
    const prodFloor = product.floor || 'F1';
    if (this.floorView !== 'BOTH' && this.floorView !== prodFloor) {
      this.setFloorView(prodFloor, { flyCamera: false });
      this.onFloorChange(prodFloor);
    }

    this.focusedProduct = product;
    if (currentCartEntries) {
      this.updateSelectedItems(currentCartEntries);
    } else {
      this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
    }

    const lp = product.localCoordinates || product.coordinates;
    const floorOffsetY = prodFloor === 'F2' ? this.targetF2Y : 0;
    const worldX = lp.x;
    const worldY = floorOffsetY + lp.y;
    const worldZ = lp.z;

    let camOffsetX = 0;
    let camOffsetZ = 4.2;

    if (product.facing === '+X') {
      camOffsetX = 4.8;
      camOffsetZ = 3.2;
    } else if (product.facing === '-X') {
      camOffsetX = -4.8;
      camOffsetZ = 3.2;
    } else if (product.facing === '+Z') {
      camOffsetX = 1.4;
      camOffsetZ = 5.4;
    }

    this._tweenCamera(
      new THREE.Vector3(worldX + camOffsetX, worldY + 3.1, worldZ + camOffsetZ),
      new THREE.Vector3(worldX, worldY + 0.1, worldZ),
      850
    );
  }

  flyToPreset(presetId) {
    let resolvedId = presetId;
    if (presetId === 'overview' || presetId === 'reset') {
      if (this.floorView === 'F2') resolvedId = 'overviewF2';
      else if (this.floorView === 'BOTH') resolvedId = 'overviewBoth';
    } else if ((presetId === 'entrance' || presetId === 'checkout') && this.floorView === 'F2') {
      this.setFloorView('F1', { flyCamera: false });
      this.onFloorChange('F1');
    } else if (presetId === 'escalator' && this.floorView !== 'BOTH') {
      this.setFloorView('BOTH', { flyCamera: false });
      this.onFloorChange('BOTH');
    }

    const preset = STORE_CONFIG.cameraPresets[resolvedId] || STORE_CONFIG.cameraPresets.reset;
    if (presetId === 'reset' || presetId === 'overview' || presetId === 'overviewF2' || presetId === 'overviewBoth') {
      this.focusedProduct = null;
      this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
    }

    this._tweenCamera(
      new THREE.Vector3(preset.position.x, preset.position.y, preset.position.z),
      new THREE.Vector3(preset.target.x, preset.target.y, preset.target.z),
      800
    );
  }

  zoomStep(direction = 1) {
    const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const factor = direction > 0 ? 0.78 : 1.26;
    const newLen = THREE.MathUtils.clamp(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.setLength(newLen);
    const nextPos = new THREE.Vector3().addVectors(this.controls.target, offset);
    this._tweenCamera(nextPos, this.controls.target.clone(), 340);
  }

  _tweenCamera(targetCamPos, targetLookAt, durationMs = 750) {
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: targetCamPos,
      startTarget: this.controls.target.clone(),
      endTarget: targetLookAt,
      startTime: performance.now(),
      duration: durationMs,
    };
  }

  /**
   * Resolves which shelf level (1..4) was hit on a 3D rack based on local hit Y coordinate.
   */
  _resolveHitShelfLevel(bayCode, worldHitY) {
    const bayData = this.bayGroups.get(bayCode);
    if (!bayData) return 2;
    const floorY = bayData.floor === 'F2' ? this.currentF2Y : 0;
    const localY = Math.max(0, worldHitY - floorY);
    const decks = bayData.deckHeights;
    let bestLvl = 1;
    let bestDiff = Infinity;
    for (const lvl of [1, 2, 3, 4]) {
      const diff = Math.abs(localY - (decks[lvl] + 0.12));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestLvl = lvl;
      }
    }
    return bestLvl;
  }

  _bindEvents() {
    this._onResize = () => {
      if (!this.container || this.disposed) return;
      const w = this.container.clientWidth || 800;
      const h = this.container.clientHeight || 600;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._onResize());
      this._resizeObserver.observe(this.container);
    }

    const canvas = this.renderer.domElement;

    canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
      const nextBay = hits.length > 0 ? hits[0].object.userData.bayCode : null;
      const nextShelf =
        hits.length > 0 && nextBay ? this._resolveHitShelfLevel(nextBay, hits[0].point.y) : null;

      if (nextBay !== this.hoveredBayCode || nextShelf !== this.hoveredShelfLevel) {
        this.hoveredBayCode = nextBay;
        this.hoveredShelfLevel = nextShelf;
        canvas.style.cursor = nextBay ? 'pointer' : 'grab';
        this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moved > 8) return;

      const rect = canvas.getBoundingClientRect();
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
      if (hits.length > 0) {
        const bayCode = hits[0].object.userData.bayCode;
        const shelfLvl = this._resolveHitShelfLevel(bayCode, hits[0].point.y);
        if (bayCode) this.onBaySelect(bayCode, shelfLvl);
      }
    });
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      if (child.children && child.children.length > 0) {
        this._clearGroup(child);
      }
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((mat) => mat.dispose());
        } else if (!Object.values(this.themeMaterials).includes(child.material)) {
          child.material.dispose();
        }
      }
    }
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());

    const elapsed = this.clock.getElapsedTime();

    // 1. Smoothly transition Floor 2 elevation between Standard (4.8m) and Exploded Dual-Floor (9.2m)
    if (Math.abs(this.currentF2Y - this.targetF2Y) > 0.01) {
      this.currentF2Y += (this.targetF2Y - this.currentF2Y) * 0.14;
      if (Math.abs(this.currentF2Y - this.targetF2Y) <= 0.01) {
        this.currentF2Y = this.targetF2Y;
      }
      this.floorGroups.F2.position.y = this.currentF2Y;
      this._rebuildVerticalConnectors(this.currentF2Y);
      this._rebuildVerticalRouteTubes(this.currentF2Y);
    }

    // 2. Smooth camera easing
    if (this.cameraTween) {
      const t = Math.min(
        1,
        (performance.now() - this.cameraTween.startTime) / this.cameraTween.duration
      );
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraTween.startPos, this.cameraTween.endPos, ease);
      this.controls.target.lerpVectors(
        this.cameraTween.startTarget,
        this.cameraTween.endTarget,
        ease
      );
      if (t >= 1) this.cameraTween = null;
    }

    this.controls.update();

    // 3. Calm static entrance marker (no distracting constant loop per unslop motion pass)
    if (this.youAreHereRing) {
      this.youAreHereRing.scale.set(1, 1, 1);
      this.youAreHereRing.material.opacity = 0.72;
    }

    // 4. Calm Elevator Schedule: stationary at floor, single smooth trip once every 180 seconds (3 minutes)
    if (this.elevatorCabinMesh) {
      let cabinFloorProgress = this.elevatorRestingFloor;

      if (!this.elevatorTripState && elapsed >= this.elevatorNextTripAt) {
        this.elevatorTripState = {
          from: this.elevatorRestingFloor,
          to: this.elevatorRestingFloor === 0 ? 1 : 0,
          startTime: elapsed,
        };
        this.elevatorNextTripAt = elapsed + 180;
      }

      if (this.elevatorTripState) {
        const rawT = (elapsed - this.elevatorTripState.startTime) / this.elevatorTripDuration;
        if (rawT >= 1) {
          this.elevatorRestingFloor = this.elevatorTripState.to;
          cabinFloorProgress = this.elevatorRestingFloor;
          this.elevatorTripState = null;
        } else {
          const ease =
            rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
          cabinFloorProgress =
            this.elevatorTripState.from +
            (this.elevatorTripState.to - this.elevatorTripState.from) * ease;
        }
      }

      this.elevatorCabinMesh.position.y = 1.15 + cabinFloorProgress * this.currentF2Y;
    }

    // 5. Keep 3D shelf pins steady and calm
    if (this.animatedPins) {
      for (const p of this.animatedPins) {
        p.mesh.position.y = p.baseY;
      }
    }

    // 6. Scroll directional wayfinding chevrons forward along all floor & escalator route tubes
    for (const tex of this.activeRouteTextures) {
      tex.offset.x = -elapsed * 1.35;
    }

    this.renderer.render(this.scene, this.camera);
    this._updateProjectedLabels();
  }
}
