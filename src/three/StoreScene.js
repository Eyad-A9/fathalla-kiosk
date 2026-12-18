/**
 * Fathalla Market 3D Supermarket Scene (Three.js ES Module)
 *
 * Features:
 *   - Crisp daylight retail illumination with soft shadows & ACES tone mapping
 *   - Deterministic 64-bay 3D store (Produce islands, Bakery, Butcher deli, Dairy glass fridges,
 *     Numbered Gondola Aisles A..D, Entrance gate + "You Are Here" kiosk, 5 Checkout lanes)
 *   - Color-coded 3D shelf highlighting & exact (x, y, z) product shelf beacons
 *   - Animated glowing floor path with directional chevrons & numbered stop medallions
 *   - Smooth eased camera fly-to presets & per-shelf angled inspection
 *   - Synchronized HTML floating 3D labels + optional GLTFLoader custom floor plan import
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STORE_CONFIG, BAY_REGISTRY } from '../data/storeLayout.js';

export class StoreScene {
  /**
   * @param {Object} opts
   * @param {HTMLElement} opts.container - DOM element hosting WebGL canvas
   * @param {HTMLElement} opts.overlayContainer - DOM element hosting projected 3D HTML labels
   * @param {Function} [opts.onBaySelect] - callback(bayCode) when user clicks/taps a 3D rack
   */
  constructor({ container, overlayContainer, onBaySelect }) {
    this.container = container;
    this.overlayContainer = overlayContainer;
    this.onBaySelect = onBaySelect || (() => {});

    this.bayGroups = new Map(); // bayCode -> { group, highlightMesh, bodyMeshes, bay }
    this.productMarkersGroup = new THREE.Group();
    this.routeGroup = new THREE.Group();
    this.customModelGroup = new THREE.Group();

    this.projectedLabels = []; // { el, worldPos, priority, type }
    this.activeRouteTexture = null;
    this.focusedProduct = null;
    this.hoveredBayCode = null;
    this.selectedCartMap = new Map(); // productId -> { product, quantity, stopNumber }
    this.routeActive = false;

    // Smooth camera tween state
    this.cameraTween = null;
    this.clock = new THREE.Clock();
    this.disposed = false;

    // Pointer / Raycaster state
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.interactiveMeshes = [];
    this.pointerDownPos = { x: 0, y: 0 };

    this._initEngine();
    this._buildLighting();
    this._buildFloorAndShell();
    this._buildEntranceAndCheckouts();
    this._buildAllDeterministicBays();
    this._buildCorridorHangingSigns();

    this.scene.add(this.customModelGroup);
    this.scene.add(this.productMarkersGroup);
    this.scene.add(this.routeGroup);

    if (STORE_CONFIG.customFloorPlanGLB?.enabled && STORE_CONFIG.customFloorPlanGLB?.url) {
      this.loadCustomGLB(STORE_CONFIG.customFloorPlanGLB.url, STORE_CONFIG.customFloorPlanGLB);
    }

    this._bindEvents();
    this._animate();
  }

  _initEngine() {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f8);
    this.scene.fog = new THREE.Fog(0xeef3f8, 48, 82);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.25, 130);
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
    this.controls.maxPolarAngle = Math.PI * 0.465; // Prevent going underneath floor
    this.controls.minPolarAngle = 0.16;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 44;
    this.controls.panSpeed = 0.9;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 0.95;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.update();
  }

  _buildLighting() {
    // Crisp daylight retail skylight illumination
    const hemi = new THREE.HemisphereLight(0xffffff, 0xdbe3ec, 1.25);
    hemi.position.set(0, 25, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffdf8, 1.45);
    sun.position.set(14, 26, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const coolFill = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    coolFill.position.set(-16, 18, -10);
    this.scene.add(coolFill);

    // Warm retail spotlight glow over Bakery & Produce (East)
    const bakeryWarm = new THREE.PointLight(0xfde68a, 0.8, 16);
    bakeryWarm.position.set(12.5, 3.8, -3.5);
    this.scene.add(bakeryWarm);

    // Cool chiller glow along Rear Dairy Fridge Wall
    const dairyCool = new THREE.PointLight(0xbae6fd, 0.9, 16);
    dairyCool.position.set(-4.5, 3.4, -9.5);
    this.scene.add(dairyCool);
  }

  /**
   * Utility: Creates a crisp high-DPI CanvasTexture for Arabic & bilingual 3D signage.
   */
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

    // Rounded background
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, borderRadius);
    ctx.fill();

    // Top/Side accent bar
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, 16, [borderRadius, borderRadius, 0, 0]);
    ctx.fill();

    // Optional code badge on left/right
    let textCenterX = width / 2;
    if (badgeText) {
      const bw = Math.min(136, width * 0.28);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(width - bw - 18, 30, bw, height - 48, 14);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Cairo", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, width - bw / 2 - 18, 30 + (height - 48) / 2);

      textCenterX = (width - bw - 26) / 2 + 8;
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${subtitleAr ? 36 : 44}px "Cairo", "Tajawal", sans-serif`;
    ctx.fillText(titleAr, textCenterX, subtitleAr ? height * 0.45 : height * 0.56);

    if (subtitleAr) {
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 23px "Tajawal", "Cairo", sans-serif';
      ctx.fillText(subtitleAr, textCenterX, height * 0.76);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _createTiledFloorTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle porcelain tile grid
    const step = 64;
    for (let x = 0; x < 512; x += step) {
      for (let y = 0; y < 512; y += step) {
        const shade = (x / step + y / step) % 2 === 0 ? '#F9FBFC' : '#F3F6FA';
        ctx.fillStyle = shade;
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }

    ctx.strokeStyle = '#E2E8F0';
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

  _buildFloorAndShell() {
    this.proceduralStoreGroup = new THREE.Group();
    this.scene.add(this.proceduralStoreGroup);

    // Outer podium slab
    const podiumGeo = new THREE.BoxGeometry(37.6, 0.36, 29.2);
    const podiumMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.8,
    });
    const podium = new THREE.Mesh(podiumGeo, podiumMat);
    podium.position.set(0, -0.2, 0);
    podium.receiveShadow = true;
    this.proceduralStoreGroup.add(podium);

    // Main tiled hypermarket floor
    const floorGeo = new THREE.PlaneGeometry(35.6, 26.8);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this._createTiledFloorTexture(),
      roughness: 0.55,
      metalness: 0.04,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.0;
    floor.receiveShadow = true;
    this.proceduralStoreGroup.add(floor);

    // Zone Accent Floor Mats (Produce wood-warmth, Bakery terracotta, Dairy frost strip, Butcher rose strip)
    const addFloorZone = (x, z, w, d, colorHex, opacity = 0.22) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          transparent: true,
          opacity,
          roughness: 0.7,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, z);
      m.receiveShadow = true;
      this.proceduralStoreGroup.add(m);
    };

    addFloorZone(11.2, 3.8, 8.2, 6.2, 0x22c55e, 0.13); // Produce East-Front
    addFloorZone(11.2, -3.8, 8.2, 6.2, 0xf59e0b, 0.14); // Bakery East-Rear
    addFloorZone(-4.5, -10.1, 7.8, 3.1, 0x38bdf8, 0.18); // Dairy Fridge Wall
    addFloorZone(3.0, -10.1, 7.5, 3.1, 0xf87171, 0.16); // Butchery Wall
    addFloorZone(-10.8, 0.0, 8.0, 13.5, 0xa78bfa, 0.08); // Detergents West Wing

    // Cutaway Perimeter Walls (Back, East, West full height; Front low glass rail for clear camera view)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
    const trimOrangeMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 });
    const trimNavyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });

    // Back Wall (Z = -12.3)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(35.8, 3.8, 0.35), wallMat);
    backWall.position.set(0, 1.9, -12.3);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.proceduralStoreGroup.add(backWall);

    const backStripe = new THREE.Mesh(new THREE.BoxGeometry(35.7, 0.32, 0.38), trimOrangeMat);
    backStripe.position.set(0, 3.35, -12.28);
    this.proceduralStoreGroup.add(backStripe);

    // West Wall (X = -16.0)
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 25.8), wallMat);
    westWall.position.set(-16.0, 1.9, 0.4);
    westWall.castShadow = true;
    westWall.receiveShadow = true;
    this.proceduralStoreGroup.add(westWall);

    const westStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 25.7), trimOrangeMat);
    westStripe.position.set(-15.98, 3.35, 0.4);
    this.proceduralStoreGroup.add(westStripe);

    // East Wall (X = +16.0)
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 25.8), wallMat);
    eastWall.position.set(16.0, 1.9, 0.4);
    eastWall.castShadow = true;
    eastWall.receiveShadow = true;
    this.proceduralStoreGroup.add(eastWall);

    const eastStripe = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 25.7), trimOrangeMat);
    eastStripe.position.set(15.98, 3.35, 0.4);
    this.proceduralStoreGroup.add(eastStripe);

    // Front Low Cutaway Glass Curtain Wall (Z = +13.2) with gaps for Entrance & Exit
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.32,
      roughness: 0.15,
      metalness: 0.1,
    });

    const frontCenterGlass = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.85, 0.14), glassMat);
    frontCenterGlass.position.set(-0.2, 0.425, 13.2);
    this.proceduralStoreGroup.add(frontCenterGlass);

    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.08, 0.18), trimNavyMat);
    frontRail.position.set(-0.2, 0.86, 13.2);
    this.proceduralStoreGroup.add(frontRail);

    // Perimeter Department Wall Signs
    const addWallBanner = (x, y, z, rotY, titleAr, subtitleAr, accent) => {
      const tex = this._createSignTexture({
        width: 560,
        height: 140,
        bg: '#0F172A',
        accent,
        titleAr,
        subtitleAr,
      });
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.4, 1.1),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      sign.position.set(x, y, z);
      sign.rotation.y = rotY;
      this.proceduralStoreGroup.add(sign);
    };

    addWallBanner(10.6, 2.95, -12.08, 0, 'مخبوزات وفرن فتح الله', 'FRESH BAKERY & PASTRY', '#D97706');
    addWallBanner(3.0, 2.95, -12.08, 0, 'جزارة اللحوم والدواجن', 'FRESH BUTCHERY & POULTRY', '#DC2626');
    addWallBanner(-4.5, 2.95, -12.08, 0, 'ثلاجات الألبان والأجبان', 'CHILLED DAIRY & CHEESE', '#0284C7');
    addWallBanner(-11.8, 2.95, -12.08, 0, 'المنظفات والعناية المنزلية', 'HOME CARE & DETERGENTS', '#7C3AED');
    addWallBanner(15.78, 2.9, 3.8, -Math.PI / 2, 'الفواكه والخضروات الطازجة', 'FRESH PRODUCE MARKET', '#16A34A');
  }

  _buildEntranceAndCheckouts() {
    // ================= 1. ENTRANCE GATE & TOUCH KIOSK (X = 11.0, Z = 11.5) =================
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
      titleAr: 'مدخل فتح الله ماركت',
      subtitleAr: 'ENTRANCE · أهلاً بكم',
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

    // Welcome green floor carpet
    const welcomeCarpet = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.85 })
    );
    welcomeCarpet.rotation.x = -Math.PI / 2;
    welcomeCarpet.position.set(0, 0.018, 0.2);
    entGroup.add(welcomeCarpet);

    // Automatic entry swing barriers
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

    // 3D Replica of THIS Interactive Wayfinding Kiosk ("أنت هنا / YOU ARE HERE")
    const kioskStand = new THREE.Group();
    kioskStand.position.set(1.65, 0, -1.55); // World ~ (12.65, 0, 10.25) facing shopper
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
    standBody.castShadow = true;
    const kioskScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.86),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    kioskScreen.position.set(0, 1.02, 0.08);
    kioskScreen.rotation.x = -0.12;
    kioskStand.add(standBase, standBody, kioskScreen);
    kioskStand.rotation.y = -0.35;
    entGroup.add(kioskStand);

    // Pulsing "You Are Here" floor beacon at Entrance start node (11.0, 10.4)
    this.youAreHereRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.youAreHereRing.rotation.x = -Math.PI / 2;
    this.youAreHereRing.position.set(11.0, 0.03, 10.1);
    this.proceduralStoreGroup.add(this.youAreHereRing);

    const hereDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.38, 28),
      new THREE.MeshBasicMaterial({ color: 0x059669 })
    );
    hereDisc.rotation.x = -Math.PI / 2;
    hereDisc.position.set(11.0, 0.032, 10.1);
    this.proceduralStoreGroup.add(hereDisc);

    // Neat row of orange shopping carts next to entrance
    for (let c = 0; c < 4; c++) {
      const cart = new THREE.Group();
      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.36, 0.72),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, wireframe: false, metalness: 0.4, roughness: 0.4 })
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

    this.proceduralStoreGroup.add(entGroup);

    // ================= 2. CHECKOUT COUNTERS (5 Lanes: X = -9.8 to +0.2, Z = +10.6) =================
    const checkoutXs = [-9.8, -7.3, -4.8, -2.3, 0.2];
    checkoutXs.forEach((cx, idx) => {
      const lane = new THREE.Group();
      lane.position.set(cx, 0, 10.6);

      // Counter Body
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.86, 2.55),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
      );
      body.position.y = 0.43;
      body.castShadow = true;
      body.receiveShadow = true;
      lane.add(body);

      // Orange front accent panel
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(1.17, 0.72, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 })
      );
      accent.position.set(0, 0.4, -1.26);
      lane.add(accent);

      // Conveyor Belt
      const belt = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.06, 2.1),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })
      );
      belt.position.set(-0.18, 0.88, 0);
      lane.add(belt);

      // POS Register & Screen
      const posPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.45, 10),
        new THREE.MeshStandardMaterial({ color: 0x64748b })
      );
      posPole.position.set(0.32, 1.08, 0.25);
      const posMonitor = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.26, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x0f172a })
      );
      posMonitor.position.set(0.32, 1.28, 0.25);
      lane.add(posPole, posMonitor);

      // Illuminated Lane Number Cube Pole
      const lampPole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8 })
      );
      lampPole.position.set(0.38, 1.52, -0.85);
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
      lampBox.position.set(0.38, 2.22, -0.85);
      lane.add(lampPole, lampBox);

      this.proceduralStoreGroup.add(lane);
    });

    // Checkout Zone Overhead Banner
    const chkBannerTex = this._createSignTexture({
      width: 560,
      height: 140,
      bg: '#0F172A',
      accent: '#EA580C',
      titleAr: 'الكاشير والمحاسبة (١ – ٥)',
      subtitleAr: 'CHECKOUT COUNTERS & EXIT',
    });
    const chkBanner = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.95, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a })
    );
    chkBanner.position.set(-4.8, 3.25, 10.6);
    const chkFace1 = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 0.88),
      new THREE.MeshBasicMaterial({ map: chkBannerTex })
    );
    chkFace1.position.set(-4.8, 3.25, 10.69);
    const chkFace2 = chkFace1.clone();
    chkFace2.position.z = 10.51;
    chkFace2.rotation.y = Math.PI;
    this.proceduralStoreGroup.add(chkBanner, chkFace1, chkFace2);
  }

  /**
   * Builds all 64 addressable 3D bays directly from BAY_REGISTRY so every bayCode
   * matches its exact visual geometry, stocked shelves, and interactive hitbox.
   */
  _buildAllDeterministicBays() {
    // Shared materials for crisp performance
    const metalFrameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
    const shelfDeckMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 });
    const lightWoodMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65 });
    const chillerBodyMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35 });
    const chillerBackGlow = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
    const butcherBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });

    // Palette per corridor/fixture for stocked low-poly grocery packages
    const stockPalettes = {
      produce: [0x22c55e, 0xf59e0b, 0xef4444, 0xeab308, 0xf97316],
      bakery: [0xd97706, 0xb45309, 0xfbbf24, 0x92400e],
      butcher: [0xdc2626, 0xef4444, 0xf87171, 0xb91c1c],
      fridge: [0x0284c7, 0x38bdf8, 0x2563eb, 0xfacc15, 0xffffff],
      A: [0xdc2626, 0xf59e0b, 0x16a34a, 0x0ea5e9],
      B: [0x0284c7, 0x15803d, 0xeab308, 0xdc2626, 0x1d4ed8],
      C: [0xd97706, 0x0284c7, 0x7c3aed, 0x2563eb],
      D: [0x16a34a, 0x8b5cf6, 0xec4899, 0x06b6d4, 0x22c55e],
    };

    Object.values(BAY_REGISTRY).forEach((bay) => {
      const bayGroup = new THREE.Group();
      bayGroup.position.set(bay.x, 0, bay.z);

      // Rotate local group so local +Z ALWAYS faces outward toward the shopper aisle!
      if (bay.facing === '+X') {
        bayGroup.rotation.y = Math.PI / 2;
      } else if (bay.facing === '-X') {
        bayGroup.rotation.y = -Math.PI / 2;
      } else {
        bayGroup.rotation.y = 0; // '+Z'
      }

      const w = bay.width * 0.95;
      const d = bay.depth * 0.92;
      const bodyMeshes = [];

      if (bay.fixtureType === 'produce') {
        // Slanted Wooden Produce Market Table + Fruit Crates
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.68, d), woodMat);
        base.position.y = 0.34;
        base.castShadow = true;
        base.receiveShadow = true;
        bayGroup.add(base);
        bodyMeshes.push(base);

        const crateTray = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.18, d * 0.92), lightWoodMat);
        crateTray.position.set(0, 0.78, 0.02);
        crateTray.rotation.x = 0.2;
        crateTray.castShadow = true;
        bayGroup.add(crateTray);
        bodyMeshes.push(crateTray);

        // Colorful low-poly produce mounds inside crates
        const colors = stockPalettes.produce;
        for (let c = -1; c <= 1; c++) {
          const fruitColor = colors[(bay.bayNum + c + 3) % colors.length];
          const fruitMat = new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.45 });
          for (let r = 0; r < 2; r++) {
            const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), fruitMat);
            mound.position.set(c * (w * 0.29), 0.92 - r * 0.06, -0.14 + r * 0.28);
            bayGroup.add(mound);
          }
        }
      } else if (bay.fixtureType === 'bakery') {
        // Warm Artisan Bakery Display Case with Sneeze Glass & Pastries
        const counter = new THREE.Mesh(new THREE.BoxGeometry(w, 0.85, d), lightWoodMat);
        counter.position.y = 0.425;
        counter.castShadow = true;
        counter.receiveShadow = true;
        bayGroup.add(counter);
        bodyMeshes.push(counter);

        const upperRack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.85, d * 0.65), woodMat);
        upperRack.position.set(0, 1.25, -d * 0.14);
        upperRack.castShadow = true;
        bayGroup.add(upperRack);
        bodyMeshes.push(upperRack);

        const glassCase = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.94, 0.56, d * 0.88),
          new THREE.MeshStandardMaterial({
            color: 0xfef3c7,
            transparent: true,
            opacity: 0.34,
            roughness: 0.15,
          })
        );
        glassCase.position.set(0, 1.12, 0.02);
        bayGroup.add(glassCase);

        // Golden bread loaves
        const loafMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 });
        for (let i = -2; i <= 2; i++) {
          const loaf = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.18, 4, 8), loafMat);
          loaf.rotation.z = Math.PI / 2;
          loaf.position.set(i * 0.26, 0.95, 0.12);
          bayGroup.add(loaf);
        }
      } else if (bay.fixtureType === 'butcher') {
        // Fresh Butchery Refrigerated Deli Counter
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.88, d), butcherBodyMat);
        base.position.y = 0.44;
        base.castShadow = true;
        base.receiveShadow = true;
        bayGroup.add(base);
        bodyMeshes.push(base);

        const redStripe = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.02, 0.24, 0.06),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
        );
        redStripe.position.set(0, 0.55, d / 2 + 0.01);
        bayGroup.add(redStripe);

        const deliGlass = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.96, 0.52, d * 0.88),
          new THREE.MeshStandardMaterial({
            color: 0xffe4e6,
            transparent: true,
            opacity: 0.36,
            roughness: 0.1,
          })
        );
        deliGlass.position.set(0, 1.12, 0);
        bayGroup.add(deliGlass);

        // Meat trays inside counter
        for (let i = -1; i <= 1; i++) {
          const tray = new THREE.Mesh(
            new THREE.BoxGeometry(0.38, 0.08, 0.52),
            new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
          );
          tray.position.set(i * 0.46, 0.93, 0.05);
          bayGroup.add(tray);
        }
      } else if (bay.fixtureType === 'fridge') {
        // Tall Multi-Deck Illuminated Dairy Chiller
        const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w, 2.22, d * 0.85), chillerBodyMat);
        cabinet.position.set(0, 1.11, -0.04);
        cabinet.castShadow = true;
        cabinet.receiveShadow = true;
        bayGroup.add(cabinet);
        bodyMeshes.push(cabinet);

        const glowPanel = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 1.85), chillerBackGlow);
        glowPanel.position.set(0, 1.12, d * 0.39);
        bayGroup.add(glowPanel);

        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.02, 0.22, d * 0.95),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
        );
        canopy.position.set(0, 2.15, 0.02);
        bayGroup.add(canopy);

        const levels = [0.44, 0.90, 1.36, 1.80];
        const palette = stockPalettes.fridge;
        levels.forEach((ly, sIdx) => {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.04, d * 0.48), shelfDeckMat);
          shelf.position.set(0, ly - 0.08, d * 0.2);
          bayGroup.add(shelf);

          for (let k = -2; k <= 2; k++) {
            const carton = new THREE.Mesh(
              new THREE.BoxGeometry(0.18, 0.26, 0.18),
              new THREE.MeshStandardMaterial({
                color: palette[(bay.bayNum + sIdx + k + 5) % palette.length],
                roughness: 0.35,
              })
            );
            carton.position.set(k * 0.25, ly + 0.07, d * 0.22);
            bayGroup.add(carton);
          }
        });
      } else {
        // Standard 4-Level Supermarket Gondola Rack
        const backSpine = new THREE.Mesh(new THREE.BoxGeometry(w, 2.14, 0.1), metalFrameMat);
        backSpine.position.set(0, 1.07, -d * 0.35);
        backSpine.castShadow = true;
        backSpine.receiveShadow = true;
        bayGroup.add(backSpine);
        bodyMeshes.push(backSpine);

        const baseDeck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d * 0.85), metalFrameMat);
        baseDeck.position.set(0, 0.08, 0.02);
        baseDeck.receiveShadow = true;
        bayGroup.add(baseDeck);

        const levels = [0.44, 0.90, 1.36, 1.80];
        const palette = stockPalettes[bay.corridor] || stockPalettes.B;

        levels.forEach((ly, sIdx) => {
          const shelf = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.045, d * 0.72), shelfDeckMat);
          shelf.position.set(0, ly - 0.09, 0.04);
          shelf.castShadow = true;
          shelf.receiveShadow = true;
          bayGroup.add(shelf);
          bodyMeshes.push(shelf);

          // Stocked low-poly grocery boxes on each level
          for (let k = -2; k <= 2; k++) {
            const boxH = 0.2 + ((sIdx + Math.abs(k)) % 2) * 0.07;
            const itemBox = new THREE.Mesh(
              new THREE.BoxGeometry(0.21, boxH, 0.22),
              new THREE.MeshStandardMaterial({
                color: palette[(bay.bayNum + sIdx + k + 4) % palette.length],
                roughness: 0.45,
              })
            );
            itemBox.position.set(k * 0.27, ly - 0.06 + boxH / 2, 0.14);
            bayGroup.add(itemBox);
          }
        });
      }

      // Crisp Bay Code Top Signplate (e.g. "A02", "B12", "D08") on every single bay!
      const corridorMeta = STORE_CONFIG.corridors[bay.corridor];
      const codeTex = this._createSignTexture({
        width: 192,
        height: 84,
        bg: '#0F172A',
        accent: corridorMeta.color,
        titleAr: bay.bayCode,
        borderRadius: 14,
      });
      const signY =
        bay.fixtureType === 'produce'
          ? 1.28
          : bay.fixtureType === 'butcher' || bay.fixtureType === 'bakery'
          ? 1.68
          : 2.34;
      const codePlate = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.3),
        new THREE.MeshBasicMaterial({ map: codeTex, side: THREE.DoubleSide })
      );
      codePlate.position.set(0, signY, 0.16);
      bayGroup.add(codePlate);

      // Floor & Volumetric Selection Highlight Aura (hidden until bay is hovered or in shopping list)
      const highlightMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.14, signY + 0.05, d + 0.22),
        new THREE.MeshBasicMaterial({
          color: 0xea580c,
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
        })
      );
      highlightMesh.position.set(0, (signY + 0.05) / 2, 0.06);
      bayGroup.add(highlightMesh);

      // Floor pad highlight right in front of the bay
      const floorPad = new THREE.Mesh(
        new THREE.PlaneGeometry(w + 0.12, 0.55),
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
        })
      );
      floorPad.rotation.x = -Math.PI / 2;
      floorPad.position.set(0, 0.024, d / 2 + 0.28);
      bayGroup.add(floorPad);

      // Invisible generous raycast hitbox for touch/click responsiveness
      const hitbox = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.1, signY + 0.2, d + 0.25),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(0, (signY + 0.2) / 2, 0.05);
      hitbox.userData = { bayCode: bay.bayCode };
      bayGroup.add(hitbox);
      this.interactiveMeshes.push(hitbox);

      this.proceduralStoreGroup.add(bayGroup);
      this.bayGroups.set(bay.bayCode, {
        bay,
        group: bayGroup,
        highlightMesh,
        floorPad,
        bodyMeshes,
      });
    });
  }

  _buildCorridorHangingSigns() {
    Object.values(STORE_CONFIG.corridors).forEach((corr) => {
      const signTex = this._createSignTexture({
        width: 600,
        height: 168,
        bg: '#0F172A',
        accent: corr.color,
        titleAr: corr.nameAr,
        subtitleAr: corr.subtitleAr,
        badgeText: corr.code,
      });

      // Place two double-sided overhead signs per corridor (Front Z=+3.8 & Rear Z=-3.8)
      [4.2, -4.0].forEach((sz) => {
        const holder = new THREE.Group();
        holder.position.set(corr.walkX, 3.35, sz);

        const board = new THREE.Mesh(
          new THREE.BoxGeometry(2.85, 0.8, 0.1),
          new THREE.MeshStandardMaterial({ color: 0x0f172a })
        );
        const frontFace = new THREE.Mesh(
          new THREE.PlaneGeometry(2.78, 0.76),
          new THREE.MeshBasicMaterial({ map: signTex })
        );
        frontFace.position.z = 0.056;
        const backFace = frontFace.clone();
        backFace.position.z = -0.056;
        backFace.rotation.y = Math.PI;

        // Thin ceiling suspension wires
        [-1.1, 1.1].forEach((wx) => {
          const wire = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6),
            new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
          );
          wire.position.set(wx, 0.8, 0);
          holder.add(wire);
        });

        holder.add(board, frontFace, backFace);
        this.proceduralStoreGroup.add(holder);
      });
    });
  }

  /**
   * Optional GLB/GLTF Floor Plan Loader Hook.
   * Allows importing a custom architectural model from Blender/SketchUp/AutoCAD.
   */
  loadCustomGLB(url, options = {}) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        this.customModelGroup.clear();
        const model = gltf.scene;
        const scale = options.scale ?? 1.0;
        model.scale.setScalar(scale);
        if (options.position) {
          model.position.set(...options.position);
        }
        if (options.rotationY) {
          model.rotation.y = options.rotationY;
        }
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        this.customModelGroup.add(model);
        if (options.hideProceduralFixtures && this.proceduralStoreGroup) {
          this.proceduralStoreGroup.visible = false;
        }
      },
      undefined,
      (err) => {
        console.warn('[StoreScene] Failed to load custom GLB floor plan:', url, err);
      }
    );
  }

  /**
   * Synchronizes selected shopping list items with 3D shelf beacons, bay color highlights,
   * and projected HTML badges.
   *
   * @param {Array<{ product: Object, quantity: number, stopNumber?: number }>} cartEntries
   */
  updateSelectedItems(cartEntries) {
    this.selectedCartMap.clear();
    const activeBays = new Map(); // bayCode -> { entries, primaryColor }

    cartEntries.forEach((entry) => {
      this.selectedCartMap.set(entry.product.id, entry);
      const bCode = entry.product.bayCode;
      if (!activeBays.has(bCode)) {
        activeBays.set(bCode, {
          entries: [],
          color: entry.product.categoryColor || '#EA580C',
        });
      }
      activeBays.get(bCode).entries.push(entry);
    });

    // 1. Update 3D bay aura colors
    for (const [bayCode, bayData] of this.bayGroups.entries()) {
      const activeInfo = activeBays.get(bayCode);
      const isHovered = this.hoveredBayCode === bayCode;
      const isFocused = this.focusedProduct && this.focusedProduct.bayCode === bayCode;

      if (activeInfo || isFocused) {
        const hexColor = new THREE.Color(
          isFocused ? '#EA580C' : activeInfo ? activeInfo.color : '#EA580C'
        );
        bayData.highlightMesh.material.color.copy(hexColor);
        bayData.highlightMesh.material.opacity = isFocused ? 0.28 : 0.19;
        bayData.floorPad.material.color.copy(hexColor);
        bayData.floorPad.material.opacity = 0.72;
      } else if (isHovered) {
        bayData.highlightMesh.material.color.setHex(0x0ea5e9);
        bayData.highlightMesh.material.opacity = 0.15;
        bayData.floorPad.material.color.setHex(0x0ea5e9);
        bayData.floorPad.material.opacity = 0.45;
      } else {
        bayData.highlightMesh.material.opacity = 0.0;
        bayData.floorPad.material.opacity = 0.0;
      }
    }

    // 2. Rebuild exact (x, y, z) 3D shelf product beacons
    this._clearGroup(this.productMarkersGroup);
    this.animatedPins = [];

    cartEntries.forEach((entry) => {
      const p = entry.product;
      const { x, y, z } = p.coordinates;
      const color = new THREE.Color(p.categoryColor || '#EA580C');

      // Glowing shelf product highlight cube at exact (x, y, z)
      const shelfBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.3, 0.32),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.55,
          roughness: 0.25,
        })
      );
      shelfBeacon.position.set(x, y, z);
      this.productMarkersGroup.add(shelfBeacon);

      // Floating vertical pin above the rack
      const pinTopY = Math.max(2.55, y + 1.05);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, pinTopY - y, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      stem.position.set(x, y + (pinTopY - y) / 2, z);
      this.productMarkersGroup.add(stem);

      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.45,
          roughness: 0.2,
        })
      );
      orb.position.set(x, pinTopY + 0.16, z);
      this.productMarkersGroup.add(orb);
      this.animatedPins.push({ mesh: orb, baseY: pinTopY + 0.16, phase: Math.random() * Math.PI * 2 });
    });

    // Also show a spotlight beacon if user focused a product not yet in cart
    if (this.focusedProduct && !this.selectedCartMap.has(this.focusedProduct.id)) {
      const fp = this.focusedProduct;
      const { x, y, z } = fp.coordinates;
      const focusOrb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xea580c })
      );
      focusOrb.position.set(x, y, z);
      this.productMarkersGroup.add(focusOrb);
      this.animatedPins.push({ mesh: focusOrb, baseY: y, phase: 0 });
    }

    this._rebuildHTMLOverlays();
  }

  /**
   * Renders the animated glowing floor path from Entrance through each selected stop to Checkout.
   *
   * @param {Object|null} routeData - output from buildOptimalShoppingRoute()
   */
  drawWayfindingRoute(routeData) {
    this._clearGroup(this.routeGroup);
    this.activeRouteTexture = null;

    if (!routeData || !routeData.polyline || routeData.polyline.length < 2) {
      this.routeActive = false;
      this._rebuildHTMLOverlays();
      return;
    }

    this.routeActive = true;
    this.lastRouteStops = routeData.stops || [];

    const pts3D = routeData.polyline.map((pt) => new THREE.Vector3(pt.x, 0.055, pt.z));
    const curve = new THREE.CatmullRomCurve3(pts3D, false, 'catmullrom', 0.12);
    const totalLen = curve.getLength();
    const tubularSegments = Math.max(80, Math.round(totalLen * 7));

    // 1. Wide soft outer emerald glow aura on floor
    const glowTubeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.28, 8, false);
    glowTubeGeo.scale(1, 0.09, 1);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const glowMesh = new THREE.Mesh(glowTubeGeo, glowMat);
    glowMesh.position.y = 0.025;
    this.routeGroup.add(glowMesh);

    // 2. Animated directional chevron ribbon along the center of the path
    const chevronTex = this._createAnimatedChevronTexture();
    chevronTex.repeat.set(Math.max(6, totalLen * 0.95), 1);
    this.activeRouteTexture = chevronTex;

    const coreTubeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.15, 8, false);
    coreTubeGeo.scale(1, 0.12, 1);
    const coreMat = new THREE.MeshBasicMaterial({
      map: chevronTex,
      transparent: true,
    });
    const coreMesh = new THREE.Mesh(coreTubeGeo, coreMat);
    coreMesh.position.y = 0.045;
    this.routeGroup.add(coreMesh);

    // 3. Numbered 3D Stop Medallions on the floor + connector line to rack
    (routeData.stops || []).forEach((stop) => {
      const { x, z } = stop.walkPoint;

      const stopDiscTex = this._createSignTexture({
        width: 128,
        height: 128,
        bg: '#EA580C',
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
      this.routeGroup.add(disc);

      const outerRing = new THREE.Mesh(
        new THREE.RingGeometry(0.48, 0.62, 28),
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(x, 0.078, z);
      this.routeGroup.add(outerRing);

      // Dashed floor link from aisle standing stop into the exact bay shelf
      const linkPts = [
        new THREE.Vector3(x, 0.08, z),
        new THREE.Vector3(stop.rackPosition.x, 0.08, stop.rackPosition.z),
        new THREE.Vector3(stop.rackPosition.x, stop.rackPosition.y, stop.rackPosition.z),
      ];
      const linkGeo = new THREE.BufferGeometry().setFromPoints(linkPts);
      const linkLine = new THREE.Line(
        linkGeo,
        new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.85 })
      );
      this.routeGroup.add(linkLine);
    });

    // 4. Final Checkout Destination Medallion at end of route
    const endPt = routeData.polyline[routeData.polyline.length - 1];
    if (endPt) {
      const finishTex = this._createSignTexture({
        width: 160,
        height: 160,
        bg: '#059669',
        accent: '#FFFFFF',
        titleAr: '✓',
        borderRadius: 80,
      });
      const finishDisc = new THREE.Mesh(
        new THREE.CircleGeometry(0.52, 28),
        new THREE.MeshBasicMaterial({ map: finishTex })
      );
      finishDisc.rotation.x = -Math.PI / 2;
      finishDisc.position.set(endPt.x, 0.085, endPt.z);
      this.routeGroup.add(finishDisc);
    }

    this._rebuildHTMLOverlays();
  }

  clearWayfindingRoute() {
    this._clearGroup(this.routeGroup);
    this.activeRouteTexture = null;
    this.routeActive = false;
    this.lastRouteStops = [];
    this._rebuildHTMLOverlays();
  }

  _createAnimatedChevronTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#059669';
    ctx.fillRect(0, 0, 128, 64);

    // Bright forward-pointing arrow chevron
    ctx.fillStyle = '#A7F3D0';
    ctx.beginPath();
    ctx.moveTo(22, 8);
    ctx.lineTo(58, 8);
    ctx.lineTo(96, 32);
    ctx.lineTo(58, 56);
    ctx.lineTo(22, 56);
    ctx.lineTo(58, 32);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Builds crisp projected HTML labels (Landmarks + Active Stops / Selected Shelves + Hover/Focus Tooltip).
   */
  _rebuildHTMLOverlays() {
    if (!this.overlayContainer) return;
    this.overlayContainer.innerHTML = '';
    this.projectedLabels = [];

    const addLabel = (worldVec, htmlContent, className) => {
      const el = document.createElement('div');
      el.className = `map-label-3d ${className}`;
      el.innerHTML = htmlContent;
      this.overlayContainer.appendChild(el);
      this.projectedLabels.push({ el, worldPos: worldVec });
    };

    // 1. Always-visible Entrance ("أنت هنا") landmark pill
    addLabel(
      new THREE.Vector3(11.0, 2.0, 10.2),
      `<span class="lbl-dot dot-green"></span><span>البداية · المدخل</span>`,
      'lbl-landmark'
    );

    // 1b. When route is active, highlight the Checkout finish destination clearly!
    if (this.routeActive) {
      addLabel(
        new THREE.Vector3(-4.8, 2.3, 9.6),
        `<span>🏁 النهاية · الكاشير</span>`,
        'lbl-landmark lbl-checkout-end'
      );
    }

    // 2. Focused Product Tooltip (pure wayfinding location, no price clutter)
    if (this.focusedProduct) {
      const fp = this.focusedProduct;
      const inCart = this.selectedCartMap.get(fp.id);
      const stopTxt = inCart?.stopNumber ? `الخطوة رقم #${inCart.stopNumber} على مسارك` : fp.zoneAr;
      addLabel(
        new THREE.Vector3(fp.coordinates.x, fp.coordinates.y + 1.25, fp.coordinates.z),
        `<div class="lbl-focus-card">
          <div class="lbl-focus-code">${fp.locationLabelAr} · ${fp.shelfLabelAr}</div>
          <div class="lbl-focus-title">${fp.icon} ${fp.nameAr}</div>
          <div class="lbl-focus-meta">${stopTxt}</div>
        </div>`,
        'lbl-focused'
      );
    }

    // 3. Hovered Bay Label (when hovering over any of the 64 bays in 3D)
    if (
      this.hoveredBayCode &&
      (!this.focusedProduct || this.focusedProduct.bayCode !== this.hoveredBayCode)
    ) {
      const bayInfo = BAY_REGISTRY[this.hoveredBayCode];
      if (bayInfo) {
        addLabel(
          new THREE.Vector3(bayInfo.x, 2.65, bayInfo.z),
          `<div class="lbl-hover-pill">
            <strong>${bayInfo.labelAr}</strong>
            <span>${bayInfo.zoneAr}</span>
          </div>`,
          'lbl-hover'
        );
      }
    }

    // 4. Route Stop Badges or Selected Cart Shelf Badges
    if (this.routeActive && this.lastRouteStops?.length) {
      this.lastRouteStops.forEach((stop) => {
        if (this.focusedProduct && this.focusedProduct.bayCode === stop.bayCode) return;
        const firstItem = stop.items[0]?.product;
        const extraCount = stop.items.length > 1 ? ` +${stop.items.length - 1}` : '';
        addLabel(
          new THREE.Vector3(stop.rackPosition.x, 2.75, stop.rackPosition.z),
          `<div class="lbl-stop-badge">
            <span class="stop-num">${stop.stopNumber}</span>
            <span class="stop-txt">${stop.bayCode} · ${firstItem ? firstItem.icon : ''}${extraCount}</span>
          </div>`,
          'lbl-stop'
        );
      });
    } else {
      // Show compact pin badges for cart bays even before confirming route
      const seenBays = new Set();
      for (const entry of this.selectedCartMap.values()) {
        const bCode = entry.product.bayCode;
        if (seenBays.has(bCode)) continue;
        if (this.focusedProduct && this.focusedProduct.bayCode === bCode) continue;
        seenBays.add(bCode);

        addLabel(
          new THREE.Vector3(
            entry.product.coordinates.x,
            2.7,
            entry.product.coordinates.z
          ),
          `<div class="lbl-cart-pin" style="--pin-color:${entry.product.categoryColor}">
            <span>${entry.product.icon}</span>
            <strong>${bCode}</strong>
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
      tempV.copy(item.worldPos);
      tempV.project(this.camera);

      // Hide if behind camera frustum
      if (tempV.z > 1.0 || tempV.z < -1.0) {
        item.el.style.display = 'none';
        continue;
      }

      const x = (tempV.x * 0.5 + 0.5) * width;
      const y = (-tempV.y * 0.5 + 0.5) * height;

      if (x < -80 || x > width + 80 || y < 24 || y > height - 28) {
        item.el.style.display = 'none';
        continue;
      }

      item.el.style.display = 'block';
      item.el.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  /**
   * Smoothly flies the camera to a specific product's exact 3D shelf rack!
   */
  flyToProduct(product, currentCartEntries = null) {
    if (!product) return;
    this.focusedProduct = product;
    if (currentCartEntries) {
      this.updateSelectedItems(currentCartEntries);
    } else {
      this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
    }

    const { x, y, z } = product.coordinates;
    // Position camera inside the facing corridor at a comfortable angled retail view
    let camOffsetX = 0;
    let camOffsetZ = 4.6;

    if (product.facing === '+X') {
      camOffsetX = 5.4;
      camOffsetZ = 3.6;
    } else if (product.facing === '-X') {
      camOffsetX = -5.4;
      camOffsetZ = 3.6;
    } else if (product.facing === '+Z') {
      camOffsetX = 1.6;
      camOffsetZ = 6.0;
    }

    this._tweenCamera(
      new THREE.Vector3(x + camOffsetX, Math.max(5.6, y + 4.4), z + camOffsetZ),
      new THREE.Vector3(x, y + 0.25, z),
      850
    );
  }

  /**
   * Smoothly flies camera to one of the named presets ('overview', 'entrance', 'checkout', 'reset').
   */
  flyToPreset(presetId) {
    const preset = STORE_CONFIG.cameraPresets[presetId] || STORE_CONFIG.cameraPresets.reset;
    if (presetId === 'reset' || presetId === 'overview') {
      this.focusedProduct = null;
      this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
    }
    this._tweenCamera(
      new THREE.Vector3(preset.position.x, preset.position.y, preset.position.z),
      new THREE.Vector3(preset.target.x, preset.target.y, preset.target.z),
      800
    );
  }

  /**
   * Touch-friendly smooth zoom step (+1 zoom in, -1 zoom out).
   */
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

      if (nextBay !== this.hoveredBayCode) {
        this.hoveredBayCode = nextBay;
        canvas.style.cursor = nextBay ? 'pointer' : 'grab';
        this.updateSelectedItems(Array.from(this.selectedCartMap.values()));
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moved > 8) return; // Drag/orbit gesture, not a tap

      const rect = canvas.getBoundingClientRect();
      this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
      if (hits.length > 0) {
        const bayCode = hits[0].object.userData.bayCode;
        if (bayCode) this.onBaySelect(bayCode);
      }
    });
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    }
  }

  _animate() {
    if (this.disposed) return;
    requestAnimationFrame(() => this._animate());

    const elapsed = this.clock.getElapsedTime();

    // 1. Camera smooth easing
    if (this.cameraTween) {
      const t = Math.min(
        1,
        (performance.now() - this.cameraTween.startTime) / this.cameraTween.duration
      );
      // Cubic ease out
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

    // 2. Pulse "You Are Here" entrance beacon
    if (this.youAreHereRing) {
      const s = 1 + Math.sin(elapsed * 3.0) * 0.16;
      this.youAreHereRing.scale.set(s, s, 1);
      this.youAreHereRing.material.opacity = 0.78 - Math.sin(elapsed * 3.0) * 0.25;
    }

    // 3. Animate floating 3D pins above selected shelves
    if (this.animatedPins) {
      for (const p of this.animatedPins) {
        p.mesh.position.y = p.baseY + Math.sin(elapsed * 3.4 + p.phase) * 0.1;
        p.mesh.rotation.y = elapsed * 1.6;
      }
    }

    // 4. Scroll directional wayfinding chevrons forward along the route
    if (this.activeRouteTexture) {
      this.activeRouteTexture.offset.x = -elapsed * 1.35;
    }

    this.renderer.render(this.scene, this.camera);
    this._updateProjectedLabels();
  }
}
