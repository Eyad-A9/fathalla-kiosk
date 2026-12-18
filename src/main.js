/**
 * Fathalla Market 3D Two-Floor Wayfinding Kiosk — Main Application Controller
 *
 * Orchestrates:
 *   1. Dual Mode Selector: Cart Mode ("سلة التسوق") vs Route-Only Mode ("المسار فقط") with seamless state preservation.
 *   2. Light / Dark Mode Theme toggle ("الوضع الفاتح" / "الوضع الليلي") synced across CSS + Three.js + localStorage.
 *   3. Multi-Floor Controls: Floor 1 (F1), Floor 2 (F2), and Dual-Floor Exploded View (عرض الدورين).
 *   4. True Fastest-Path Multi-Floor Routing (A* + 2-Opt) + High-Res Offline 2D Blueprint Image Modal.
 */

import { STORE_CONFIG, CATEGORIES, BAY_REGISTRY } from './data/storeLayout.js';
import { PRODUCT_CATALOG, PRODUCT_BY_ID } from './data/catalog.js';
import { buildOptimalShoppingRoute } from './three/PathPlanner.js';
import { StoreScene } from './three/StoreScene.js';
import { ReceiptModal } from './ui/ReceiptModal.js';

const STORAGE_THEME_KEY = 'fathalla_kiosk_theme';
const STORAGE_MODE_KEY = 'fathalla_kiosk_mode';

class FathallaKioskApp {
  constructor() {
    this.theme = this._loadStoredPref(STORAGE_THEME_KEY, 'light', ['light', 'dark']);
    this.appMode = this._loadStoredPref(STORAGE_MODE_KEY, 'cart', ['cart', 'route']);

    this.searchQuery = '';
    this.activeCategory = 'all';
    this.activeCatalogFloor = 'ALL'; // 'ALL' | 'F1' | 'F2'
    this.floorView = 'F1'; // 'F1' | 'F2' | 'BOTH'

    // Unified product map: productId -> quantity (integer >= 1).
    // Starter demo items across F1 & F2 so the shopper sees multi-floor capability immediately:
    this.selectedItems = new Map([
      ['prod-01', 1], // F1 Mango (A01, Shelf 2)
      ['prod-23', 2], // F1 Juhayna Milk (C05, Shelf 3)
      ['prod-31', 1], // F2 Tornado Blender (E07, Shelf 2)
    ]);
    if (this.appMode === 'route') {
      for (const id of this.selectedItems.keys()) {
        this.selectedItems.set(id, 1);
      }
    }

    this.activeRouteData = null;
    this.viewMode = 'select'; // 'select' | 'route'
    this.activeStepId = null;
    this.selectedBayCode = null;
    this.selectedBayHitLevel = null;

    this._cacheDOM();
    this._applyDocumentTheme(this.theme);
    this._init3DScene();
    this._initReceiptModal();
    this._bindUIEvents();

    this._syncModeUI();
    this._syncFloorViewButtons('F1');
    this.renderCorridorLegend();
    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  _loadStoredPref(key, fallback, allowed) {
    try {
      const val = window.localStorage.getItem(key);
      if (val && allowed.includes(val)) return val;
    } catch (_) {
      // Ignore storage access errors in locked kiosk browsers
    }
    return fallback;
  }

  _saveStoredPref(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      // Ignore storage errors
    }
  }

  _cacheDOM() {
    // Theme & Dual Mode Controls
    this.elBtnToggleTheme = document.getElementById('btnToggleTheme');
    this.elThemeIcon = document.getElementById('themeToggleIcon');
    this.elThemeLabel = document.getElementById('themeToggleLabel');
    this.elBtnPresetCheckout = document.getElementById('btnPresetCheckout');

    // Views
    this.elSelectionView = document.getElementById('selectionView');
    this.elRouteStepsView = document.getElementById('routeStepsView');

    // Selection View Elements
    this.elSearchInput = document.getElementById('kioskSearchInput');
    this.elClearSearch = document.getElementById('btnClearSearch');
    this.elBtnInstantSearchRoute = document.getElementById('btnInstantSearchRoute');
    this.elCategoryChips = document.getElementById('categoryChipsBar');
    this.elCatalogList = document.getElementById('catalogItemsList');

    // Tray Elements
    this.elTrayTitleLabel = document.getElementById('trayTitleLabel');
    this.elSelectedCount = document.getElementById('selectedCountNum');
    this.elTrayTotalPrice = document.getElementById('trayTotalPriceBadge');
    this.elSelectedChips = document.getElementById('selectedChipsContainer');
    this.elBtnClearAll = document.getElementById('btnClearAll');
    this.elBtnShowEasyRoute = document.getElementById('btnShowEasyRoute');
    this.elPrimaryRouteBtnLabel = document.getElementById('primaryRouteBtnLabel');
    this.elBtnQuickSnapshotFromTray = document.getElementById('btnQuickSnapshotFromTray');

    // Route View Elements
    this.elRouteViewTitle = document.getElementById('routeViewTitle');
    this.elRouteMetaSubtitle = document.getElementById('routeMetaSubtitle');
    this.elOrderedTimeline = document.getElementById('orderedStepsTimeline');
    this.elBtnEditSelection = document.getElementById('btnEditSelection');
    this.elBtnFullRouteOverview = document.getElementById('btnFullRouteOverview');
    this.elBtnOpenPrintModal = document.getElementById('btnOpenPrintModal');
    this.elBtnOpenModalLabel = document.getElementById('btnOpenModalLabel');
    this.elBtnNewShopper = document.getElementById('btnNewShopper');

    // 3D Stage & Overlays
    this.elCanvasHost = document.getElementById('threeCanvasHost');
    this.elOverlayHost = document.getElementById('threeLabelsOverlay');
    this.elCorridorLegend = document.getElementById('corridorLegendBar');
    this.elBayInspector = document.getElementById('bayInspectorCard');
    this.elMapRouteBanner = document.getElementById('mapRouteStatusBanner');
    this.elReceiptModal = document.getElementById('locationReceiptModal');
  }

  _init3DScene() {
    this.storeScene = new StoreScene({
      container: this.elCanvasHost,
      overlayContainer: this.elOverlayHost,
      initialTheme: this.theme,
      onBaySelect: (bayCode, shelfLvl) => this.handleBayTapFrom3D(bayCode, { hitShelfLevel: shelfLvl }),
      onFloorChange: (nextFloorView) => {
        this.floorView = nextFloorView;
        this._syncFloorViewButtons(nextFloorView);
        this.renderCorridorLegend();
      },
    });
    window.fathallaScene = this.storeScene;
  }

  _initReceiptModal() {
    this.receiptModal = new ReceiptModal({
      modalEl: this.elReceiptModal,
      onResetKiosk: () => this.resetKioskSession(),
      onFocusItem3D: (productId) => {
        const prod = PRODUCT_BY_ID[productId];
        if (prod) this.focusProductOnMap(prod);
      },
    });
  }

  _bindUIEvents() {
    // 1. Light / Dark Mode Theme Toggle
    this.elBtnToggleTheme?.addEventListener('click', () => {
      const next = this.theme === 'dark' ? 'light' : 'dark';
      this.setTheme(next);
    });

    // 2. Dual Mode Segmented Toggle: Cart ('cart') vs Route-Only ('route')
    document.querySelectorAll('[data-app-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-app-mode');
        if (nextMode && nextMode !== this.appMode) {
          this.setAppMode(nextMode);
        }
      });
    });

    // 3. Multi-Floor 3D View Buttons ('F1' | 'F2' | 'BOTH')
    document.querySelectorAll('[data-floor-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-floor-view');
        if (!mode) return;
        this.floorView = mode;
        this.hideBayInspector();
        this._syncFloorViewButtons(mode);
        this.renderCorridorLegend();
        this.storeScene.setFloorView(mode, { flyCamera: true });
      });
    });

    // 4. Catalog Floor Filter Pills ('ALL' | 'F1' | 'F2')
    document.querySelectorAll('[data-cat-floor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fl = btn.getAttribute('data-cat-floor') || 'ALL';
        this.activeCatalogFloor = fl;
        document.querySelectorAll('[data-cat-floor]').forEach((b) => {
          b.classList.toggle('is-active', b.getAttribute('data-cat-floor') === fl);
        });
        // Reset category if incompatible with selected floor
        if (fl !== 'ALL' && this.activeCategory !== 'all') {
          const catObj = CATEGORIES.find((c) => c.id === this.activeCategory);
          if (catObj && catObj.floor !== 'ALL' && catObj.floor !== fl) {
            this.activeCategory = 'all';
          }
        }
        this.renderCategories();
        this.renderCatalogList();
      });
    });

    // 5. Search Input + Instant Search Route
    this.elSearchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim();
      this.elClearSearch.hidden = this.searchQuery.length === 0;
      this._updateInstantSearchRouteBtn();
      this.renderCatalogList();
    });

    this.elSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.searchQuery.length > 0) {
        e.preventDefault();
        const matches = this._getFilteredCatalog();
        if (matches.length > 0) {
          if (this.appMode === 'route') {
            this.instantRouteToProduct(matches[0].id);
          } else {
            this.changeQuantity(matches[0].id, 1);
            this.searchQuery = '';
            this.elSearchInput.value = '';
            this.elClearSearch.hidden = true;
            this._updateInstantSearchRouteBtn();
            this.renderCatalogList();
          }
        }
      }
    });

    this.elBtnInstantSearchRoute?.addEventListener('click', () => {
      const matches = this._getFilteredCatalog();
      if (matches.length > 0) {
        this.instantRouteToProduct(matches[0].id);
      }
    });

    this.elClearSearch.addEventListener('click', () => {
      this.searchQuery = '';
      this.elSearchInput.value = '';
      this.elClearSearch.hidden = true;
      this._updateInstantSearchRouteBtn();
      this.renderCatalogList();
      this.elSearchInput.focus();
    });

    // 6. Tray & Primary Route Actions
    this.elBtnClearAll.addEventListener('click', () => {
      this.selectedItems.clear();
      this.activeRouteData = null;
      this.storeScene.focusedProduct = null;
      this.storeScene.clearWayfindingRoute();
      this.renderCatalogList();
      this.syncSelectionAnd3D();
    });

    this.elBtnShowEasyRoute.addEventListener('click', () => {
      this.showOrderedWayfindingRoute({ openSnapshotModal: false });
    });

    this.elBtnQuickSnapshotFromTray?.addEventListener('click', () => {
      this.showOrderedWayfindingRoute({ openSnapshotModal: true });
    });

    // 7. Route View Actions
    this.elBtnEditSelection.addEventListener('click', () => {
      this.switchViewMode('select');
    });

    this.elBtnFullRouteOverview.addEventListener('click', () => {
      this.activeStepId = null;
      this.storeScene.focusedProduct = null;
      if (this.activeRouteData) {
        const targetView = this.activeRouteData.spansBothFloors
          ? 'BOTH'
          : this.activeRouteData.hasF2Stops
          ? 'F2'
          : 'F1';
        this.floorView = targetView;
        this._syncFloorViewButtons(targetView);
        this.renderCorridorLegend();
        this.storeScene.setFloorView(targetView, { flyCamera: true });
        this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      } else {
        this.storeScene.flyToPreset('overview');
      }
      this.renderRouteTimeline();
      this._setActivePresetButton('overview');
    });

    this.elBtnOpenPrintModal.addEventListener('click', () => {
      if (this.activeRouteData) {
        this.receiptModal.open({ routeData: this.activeRouteData });
      }
    });

    this.elBtnNewShopper.addEventListener('click', () => {
      this.resetKioskSession();
    });

    // 8. Camera Presets Toolbar
    document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.getAttribute('data-cam-preset');
        this._setActivePresetButton(presetId);
        this.hideBayInspector();
        this.storeScene.flyToPreset(presetId);
      });
    });

    // 9. Touch Zoom (+ / -)
    document.getElementById('btnZoomIn')?.addEventListener('click', () => {
      this.storeScene.zoomStep(1);
    });
    document.getElementById('btnZoomOut')?.addEventListener('click', () => {
      this.storeScene.zoomStep(-1);
    });
  }

  // ==================== THEME & DUAL MODE MANAGEMENT ====================

  setTheme(mode) {
    this.theme = mode === 'dark' ? 'dark' : 'light';
    this._saveStoredPref(STORAGE_THEME_KEY, this.theme);
    this._applyDocumentTheme(this.theme);
    if (this.storeScene) {
      this.storeScene.setTheme(this.theme);
    }
  }

  _applyDocumentTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const isDark = theme === 'dark';
    if (this.elThemeIcon) this.elThemeIcon.textContent = isDark ? '☀️' : '🌙';
    if (this.elThemeLabel) {
      this.elThemeLabel.textContent = isDark ? 'الوضع الفاتح' : 'الوضع الليلي';
    }
  }

  /**
   * Switches cleanly between 'cart' (سلة التسوق) and 'route' (المسار فقط),
   * preserving the exact set of selected products without losing selections:
   *   - Route-Only -> Cart: converts existing unique selections to qty 1
   *   - Cart -> Route-Only: hides qty/prices/totals & checkout wording while keeping selected stops
   */
  setAppMode(nextMode) {
    const prevMode = this.appMode;
    this.appMode = nextMode === 'route' ? 'route' : 'cart';
    this._saveStoredPref(STORAGE_MODE_KEY, this.appMode);

    if (prevMode === 'route' && this.appMode === 'cart') {
      for (const prodId of this.selectedItems.keys()) {
        this.selectedItems.set(prodId, 1);
      }
    }

    this._syncModeUI();
    this._updateInstantSearchRouteBtn();
    this.renderCatalogList();
    this.syncSelectionAnd3D();

    if (this.selectedBayCode) {
      this.handleBayTapFrom3D(this.selectedBayCode, {
        skipFly: true,
        hitShelfLevel: this.selectedBayHitLevel,
      });
    }
  }

  _syncModeUI() {
    const isCart = this.appMode === 'cart';

    document.querySelectorAll('[data-app-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-app-mode') === this.appMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    // Hide Checkout camera preset button in Route-Only mode to omit checkout wording cleanly
    if (this.elBtnPresetCheckout) {
      this.elBtnPresetCheckout.hidden = !isCart;
    }

    if (this.elTrayTotalPrice) {
      this.elTrayTotalPrice.hidden = !isCart;
    }

    if (this.elPrimaryRouteBtnLabel) {
      this.elPrimaryRouteBtnLabel.textContent = isCart
        ? 'عرض أسرع مسار وفاتورة المواقع'
        : 'عرض أسرع مسار وصورة الخريطة';
    }

    if (this.elRouteViewTitle) {
      this.elRouteViewTitle.textContent = isCart
        ? 'أسرع مسار تسوق حتى الكاشير'
        : 'أسرع مسار لنقاطك المحددة';
    }

    if (this.elBtnOpenModalLabel) {
      this.elBtnOpenModalLabel.textContent = isCart
        ? 'صورة مسار التسوق وفاتورة المواقع (PNG / طباعة)'
        : 'صورة المسار النهائي للتصوير بدون إنترنت';
    }
  }

  _syncFloorViewButtons(activeFloorView) {
    document.querySelectorAll('[data-floor-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-floor-view') === activeFloorView);
    });
  }

  renderCorridorLegend() {
    if (!this.elCorridorLegend) return;
    const corridors = Object.values(STORE_CONFIG.corridors).filter((c) => {
      if (this.floorView === 'BOTH') return true;
      return c.floor === this.floorView;
    });

    this.elCorridorLegend.innerHTML = corridors
      .map(
        (c) => `
        <span class="legend-item">
          <i class="legend-swatch" style="background:${c.color}"></i>
          <span>${c.nameAr} (${c.floor})</span>
        </span>
      `
      )
      .join('');
  }

  _setActivePresetButton(presetId) {
    document.querySelectorAll('[data-cam-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-cam-preset') === presetId);
    });
  }

  _updateInstantSearchRouteBtn() {
    if (!this.elBtnInstantSearchRoute) return;
    if (this.appMode !== 'route' || !this.searchQuery) {
      this.elBtnInstantSearchRoute.hidden = true;
      return;
    }
    const matches = this._getFilteredCatalog();
    if (matches.length === 0) {
      this.elBtnInstantSearchRoute.hidden = true;
      return;
    }
    const top = matches[0];
    this.elBtnInstantSearchRoute.innerHTML = `⚡ اعرض المسار فوراً إلى: <strong>${top.icon} ${top.nameAr}</strong> (${top.floor})`;
    this.elBtnInstantSearchRoute.hidden = false;
  }

  // ==================== SELECTION, QUANTITY & ROUTE FLOW ====================

  toggleItem(productId) {
    if (!PRODUCT_BY_ID[productId]) return;
    if (this.selectedItems.has(productId)) {
      this.selectedItems.delete(productId);
    } else {
      this.selectedItems.set(productId, 1);
    }
    this._afterSelectionMutated();
  }

  changeQuantity(productId, delta) {
    if (!PRODUCT_BY_ID[productId]) return;
    const curr = this.selectedItems.get(productId) || 0;
    const next = curr + delta;
    if (next <= 0) {
      this.selectedItems.delete(productId);
    } else {
      this.selectedItems.set(productId, Math.min(99, next));
    }
    this._afterSelectionMutated();
  }

  instantRouteToProduct(productId) {
    const prod = PRODUCT_BY_ID[productId];
    if (!prod) return;
    if (!this.selectedItems.has(productId)) {
      this.selectedItems.set(productId, 1);
    }
    this.searchQuery = '';
    this.elSearchInput.value = '';
    this.elClearSearch.hidden = true;
    this._updateInstantSearchRouteBtn();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
    this.showOrderedWayfindingRoute({ openSnapshotModal: false });
  }

  _afterSelectionMutated() {
    this.renderCatalogList();
    this.syncSelectionAnd3D();
    if (this.selectedBayCode) {
      this.handleBayTapFrom3D(this.selectedBayCode, {
        skipFly: true,
        hitShelfLevel: this.selectedBayHitLevel,
      });
    }
  }

  _getSelectedEntries() {
    const list = [];
    for (const [id, rawQty] of this.selectedItems.entries()) {
      const product = PRODUCT_BY_ID[id];
      if (product) {
        const quantity = this.appMode === 'cart' ? Math.max(1, rawQty) : 1;
        list.push({ product, quantity });
      }
    }
    return list;
  }

  syncSelectionAnd3D() {
    const entries = this._getSelectedEntries();
    const uniqueCount = entries.length;
    const isCart = this.appMode === 'cart';

    const totalPieces = entries.reduce((s, e) => s + e.quantity, 0);
    const totalEGP = entries.reduce((s, e) => s + e.quantity * (e.product.priceEGP || 0), 0);

    if (this.elTrayTitleLabel) {
      this.elTrayTitleLabel.innerHTML = isCart
        ? `سلة التسوق (<strong id="selectedCountNum">${totalPieces}</strong> صنف)`
        : `نقاط المسار المحددة (<strong id="selectedCountNum">${uniqueCount}</strong>)`;
    }
    if (this.elTrayTotalPrice) {
      this.elTrayTotalPrice.hidden = !isCart;
      this.elTrayTotalPrice.textContent = `الإجمالي التقديري: ${totalEGP.toLocaleString('ar-EG')} ج.م`;
    }

    this.elBtnClearAll.hidden = uniqueCount === 0;
    this.elBtnShowEasyRoute.disabled = uniqueCount === 0;
    if (this.elBtnQuickSnapshotFromTray) {
      this.elBtnQuickSnapshotFromTray.disabled = uniqueCount === 0;
    }

    if (uniqueCount === 0) {
      this.elSelectedChips.innerHTML = `<div class="tray-empty-hint">${
        isCart
          ? 'أضف مشترياتك من القائمة بالأعلى لعرض أسرع مسار وفاتورة المواقع'
          : 'اضغط على أي منتج لتحديده كنقطة وصول على الخريطة فوراً'
      }</div>`;
      this.activeRouteData = null;
      this.storeScene.clearWayfindingRoute();
      this.storeScene.updateSelectedItems([]);
      this.elMapRouteBanner.hidden = true;
      return;
    }

    this.elSelectedChips.innerHTML = entries
      .map(({ product, quantity }) => {
        const qtyBadge = isCart && quantity > 1 ? `<em class="chip-qty">×${quantity}</em>` : '';
        return `
          <div class="sel-chip" data-chip-fly="${product.id}">
            <span class="chip-floor-tag ${product.floor === 'F2' ? 'is-f2' : ''}">${product.floor}</span>
            <span class="sel-chip-txt">${product.icon} ${product.nameAr}</span>
            ${qtyBadge}
            <button type="button" class="sel-chip-remove" data-chip-del="${product.id}" aria-label="حذف">✕</button>
          </div>
        `;
      })
      .join('');

    this.elSelectedChips.querySelectorAll('[data-chip-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedItems.delete(btn.getAttribute('data-chip-del'));
        this._afterSelectionMutated();
      });
    });

    this.elSelectedChips.querySelectorAll('[data-chip-fly]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prod = PRODUCT_BY_ID[chip.getAttribute('data-chip-fly')];
        if (prod) this.focusProductOnMap(prod);
      });
    });

    if (this.viewMode === 'route') {
      this.activeRouteData = buildOptimalShoppingRoute(entries, { appMode: this.appMode });
      this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      this.storeScene.drawWayfindingRoute(this.activeRouteData);
      this.renderRouteTimeline();
      this._updateMapRouteBanner();
    } else {
      this.storeScene.updateSelectedItems(entries);
    }
  }

  showOrderedWayfindingRoute({ openSnapshotModal = false } = {}) {
    const entries = this._getSelectedEntries();
    if (entries.length === 0) return;

    this.hideBayInspector();
    this.activeStepId = null;
    this.activeRouteData = buildOptimalShoppingRoute(entries, { appMode: this.appMode });

    // Choose ideal 3D floor view to showcase the entire route clearly
    const targetFloorView = this.activeRouteData.spansBothFloors
      ? 'BOTH'
      : this.activeRouteData.hasF2Stops
      ? 'F2'
      : 'F1';
    this.floorView = targetFloorView;
    this._syncFloorViewButtons(targetFloorView);
    this.renderCorridorLegend();

    this.storeScene.focusedProduct = null;
    this.storeScene.setFloorView(targetFloorView, { flyCamera: true });
    this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
    this.storeScene.drawWayfindingRoute(this.activeRouteData);
    this._setActivePresetButton('overview');

    this.switchViewMode('route');
    this.renderRouteTimeline();
    this._updateMapRouteBanner();

    if (openSnapshotModal || this.appMode === 'route' && openSnapshotModal) {
      this.receiptModal.open({ routeData: this.activeRouteData });
    }
  }

  switchViewMode(mode) {
    this.viewMode = mode;
    if (mode === 'route') {
      this.elSelectionView.hidden = true;
      this.elRouteStepsView.hidden = false;
    } else {
      this.elRouteStepsView.hidden = true;
      this.elSelectionView.hidden = false;
    }
  }

  _updateMapRouteBanner() {
    if (!this.activeRouteData || this.activeRouteData.orderedItems.length === 0) {
      this.elMapRouteBanner.hidden = true;
      return;
    }
    const r = this.activeRouteData;
    const corrChain = r.corridorGroups.map((g) => g.nameAr).join(' ← ');
    const endLabel = r.includeCheckout ? ' ← الكاشير' : '';
    this.elMapRouteBanner.innerHTML = `
      <span class="banner-pulse"></span>
      <span>المسار الأسرع: <strong>المدخل (F1) ← ${corrChain}${endLabel}</strong> (~${r.totalDistanceMeters}م · ${r.estimatedMinutes} د)</span>
    `;
    this.elMapRouteBanner.hidden = false;
  }

  renderRouteTimeline() {
    if (!this.activeRouteData) return;
    const r = this.activeRouteData;
    const isCart = r.appMode === 'cart';

    const pricePart = isCart
      ? ` · الإجمالي ~${r.estimatedTotalEGP.toLocaleString('ar-EG')} ج.م`
      : '';
    this.elRouteMetaSubtitle.textContent = `${r.stops.length} محطات · ~${r.totalDistanceMeters} متر (${r.estimatedMinutes} دقائق مشي)${pricePart}`;

    const timelineHtml = r.timelineEvents
      .map((ev) => {
        if (ev.type === 'start') {
          return `
            <button type="button" class="timeline-endpoint start" id="btnStepEntrance">
              <span class="endpoint-icon">🚪</span>
              <div>
                <strong>${ev.labelAr}</strong>
                <small>${ev.sublabelAr}</small>
              </div>
            </button>
          `;
        }

        if (ev.type === 'transfer') {
          const tr = ev.transfer;
          return `
            <button type="button" class="timeline-transfer-card" data-step-transfer="${tr.direction}">
              <span class="transfer-icon">${tr.connectorType === 'elevator' ? '🛗' : '🪜'}</span>
              <div class="transfer-texts">
                <strong>${tr.labelAr}</strong>
                <small>انتقال رأسي من ${tr.fromFloor} إلى ${tr.toFloor}</small>
              </div>
              <span class="step-zoom-hint">عرض ◀</span>
            </button>
          `;
        }

        if (ev.type === 'item') {
          const p = ev.product;
          const entry = ev.entry;
          const isActive = this.activeStepId === p.id;
          const cartMetaHtml = isCart
            ? `<span class="step-price-pill">${
                entry.quantity > 1 ? `${entry.quantity}× · ` : ''
              }${entry.lineTotalEGP} ج.م</span>`
            : '';

          return `
            <button
              type="button"
              class="timeline-step-card ${isActive ? 'is-focused' : ''}"
              data-step-prod="${p.id}"
            >
              <div class="step-num-badge">${ev.stopNumber}</div>
              <div class="step-card-info">
                <div class="step-prod-title">${p.icon} ${p.nameAr}</div>
                <div class="step-loc-row">
                  <span class="step-floor-badge ${p.floor === 'F2' ? 'is-f2' : ''}">${p.floor}</span>
                  <span class="step-aisle-pill" style="--c-col:${p.categoryColor}">ممر ${p.corridorSector} · صف ${p.bayCode}</span>
                  <span class="step-shelf-txt">${p.shelfLabelAr}</span>
                  ${cartMetaHtml}
                </div>
              </div>
              <span class="step-zoom-hint">الرف ◀</span>
            </button>
          `;
        }

        if (ev.type === 'finish') {
          return `
            <button
              type="button"
              class="timeline-endpoint finish"
              id="btnStepFinish"
              data-is-checkout="${ev.isCheckout ? 'true' : 'false'}"
            >
              <span class="endpoint-icon">${ev.isCheckout ? '💳' : '🏁'}</span>
              <div>
                <strong>${ev.labelAr}</strong>
                <small>${ev.sublabelAr}</small>
              </div>
            </button>
          `;
        }

        return '';
      })
      .join('');

    this.elOrderedTimeline.innerHTML = `<div class="timeline-flow-wrap">${timelineHtml}</div>`;

    this.elOrderedTimeline.querySelector('#btnStepEntrance')?.addEventListener('click', () => {
      this.activeStepId = null;
      this.floorView = 'F1';
      this._syncFloorViewButtons('F1');
      this.renderCorridorLegend();
      this.storeScene.setFloorView('F1', { flyCamera: false });
      this.storeScene.flyToPreset('entrance');
      this._setActivePresetButton('entrance');
      this.renderRouteTimeline();
    });

    this.elOrderedTimeline.querySelector('#btnStepFinish')?.addEventListener('click', (e) => {
      this.activeStepId = null;
      const isChk = e.currentTarget.getAttribute('data-is-checkout') === 'true';
      if (isChk) {
        this.floorView = 'F1';
        this._syncFloorViewButtons('F1');
        this.renderCorridorLegend();
        this.storeScene.setFloorView('F1', { flyCamera: false });
        this.storeScene.flyToPreset('checkout');
        this._setActivePresetButton('checkout');
      } else if (r.orderedItems.length > 0) {
        const lastProd = r.orderedItems[r.orderedItems.length - 1].product;
        this.focusProductOnMap(lastProd);
      }
      this.renderRouteTimeline();
    });

    this.elOrderedTimeline.querySelectorAll('[data-step-transfer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeStepId = null;
        this.floorView = 'BOTH';
        this._syncFloorViewButtons('BOTH');
        this.renderCorridorLegend();
        this.storeScene.setFloorView('BOTH', { flyCamera: false });
        this.storeScene.flyToPreset('escalator');
        this._setActivePresetButton('escalator');
        this.renderRouteTimeline();
      });
    });

    this.elOrderedTimeline.querySelectorAll('[data-step-prod]').forEach((card) => {
      card.addEventListener('click', () => {
        const prodId = card.getAttribute('data-step-prod');
        const prod = PRODUCT_BY_ID[prodId];
        if (prod) {
          this.activeStepId = prodId;
          this.focusProductOnMap(prod);
          this.renderRouteTimeline();
        }
      });
    });
  }

  focusProductOnMap(product) {
    if (!product) return;
    this._setActivePresetButton('');
    this.hideBayInspector();
    const entriesFor3D =
      this.activeRouteData && this.activeRouteData.orderedItems.length
        ? this.activeRouteData.orderedItems
        : this._getSelectedEntries();
    this.storeScene.flyToProduct(product, entriesFor3D);
  }

  resetKioskSession() {
    this.selectedItems.clear();
    this.activeRouteData = null;
    this.activeStepId = null;
    this.searchQuery = '';
    this.activeCategory = 'all';
    this.activeCatalogFloor = 'ALL';
    this.elSearchInput.value = '';
    this.elClearSearch.hidden = true;
    this._updateInstantSearchRouteBtn();
    this.hideBayInspector();

    document.querySelectorAll('[data-cat-floor]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-cat-floor') === 'ALL');
    });

    this.floorView = 'F1';
    this._syncFloorViewButtons('F1');
    this.renderCorridorLegend();

    this.storeScene.focusedProduct = null;
    this.storeScene.clearWayfindingRoute();
    this.storeScene.setFloorView('F1', { flyCamera: false });
    this.storeScene.flyToPreset('reset');
    this._setActivePresetButton('reset');

    this.switchViewMode('select');
    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  // ==================== 3D RACK & EXACT SHELF-LEVEL INSPECTOR ====================

  handleBayTapFrom3D(bayCode, { skipFly = false, hitShelfLevel = null } = {}) {
    const bay = BAY_REGISTRY[bayCode];
    if (!bay) return;
    this.selectedBayCode = bayCode;
    this.selectedBayHitLevel = hitShelfLevel;

    const isCart = this.appMode === 'cart';
    const bayProducts = PRODUCT_CATALOG.filter((p) => p.bayCode === bayCode).sort(
      (a, b) => a.shelfLevel - b.shelfLevel
    );

    if (!skipFly && bayProducts.length > 0) {
      const exactMatch =
        bayProducts.find((p) => p.shelfLevel === hitShelfLevel) || bayProducts[0];
      this.focusProductOnMap(exactMatch);
      this.selectedBayCode = bayCode;
    }

    const shelfHintTag = hitShelfLevel ? ` · رف ${hitShelfLevel}` : '';
    const itemsHtml =
      bayProducts.length > 0
        ? bayProducts
            .map((p) => {
              const qty = this.selectedItems.get(p.id) || 0;
              const isSel = qty > 0;
              const isHitLvl = hitShelfLevel && p.shelfLevel === hitShelfLevel;
              return `
                <div class="inspector-prod-row ${isHitLvl ? 'is-hit-level' : ''}">
                  <div class="inspector-prod-meta">
                    <span class="insp-icon">${p.icon}</span>
                    <div>
                      <strong>${p.nameAr}</strong>
                      <small>${p.shelfLabelAr}${isCart ? ` · ${p.priceEGP} ج.م` : ''}</small>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn-inspector-add ${isSel ? 'in-cart' : ''}"
                    data-insp-toggle="${p.id}"
                  >
                    ${isSel ? (isCart ? `✓ بالسلة (${qty})` : '✓ محدد') : isCart ? '+ أضف' : '+ حدد'}
                  </button>
                </div>
              `;
            })
            .join('')
        : `<div class="inspector-empty">قسم <strong>${bay.zoneAr}</strong> (${bay.labelAr}${shelfHintTag}) — ٤ مستويات رفوف</div>`;

    this.elBayInspector.innerHTML = `
      <div class="inspector-head">
        <div>
          <span class="inspector-code">${bay.labelAr}${shelfHintTag}</span>
          <h4>${bay.zoneAr}</h4>
        </div>
        <button type="button" class="btn-inspector-close" id="btnCloseInspector" aria-label="إغلاق">✕</button>
      </div>
      <div class="inspector-body">${itemsHtml}</div>
    `;
    this.elBayInspector.hidden = false;

    this.elBayInspector.querySelector('#btnCloseInspector')?.addEventListener('click', () => {
      this.hideBayInspector();
    });

    this.elBayInspector.querySelectorAll('[data-insp-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleItem(btn.getAttribute('data-insp-toggle'));
      });
    });
  }

  hideBayInspector() {
    this.selectedBayCode = null;
    this.selectedBayHitLevel = null;
    if (this.elBayInspector) this.elBayInspector.hidden = true;
  }

  // ==================== RIGHT PANEL CATALOG RENDERERS ====================

  renderCategories() {
    const visibleCats = CATEGORIES.filter((cat) => {
      if (cat.id === 'all' || this.activeCatalogFloor === 'ALL') return true;
      return cat.floor === this.activeCatalogFloor;
    });

    this.elCategoryChips.innerHTML = visibleCats
      .map((cat) => {
        const isActive = this.activeCategory === cat.id;
        const floorBadge =
          cat.floor !== 'ALL' && this.activeCatalogFloor === 'ALL'
            ? `<small class="cat-floor-mini">${cat.floor}</small>`
            : '';
        return `
          <button
            type="button"
            class="cat-chip ${isActive ? 'is-active' : ''}"
            data-cat-id="${cat.id}"
            style="--chip-accent: ${cat.color}; --chip-bg: ${cat.bgLight}"
          >
            <span>${cat.icon}</span>
            <span>${cat.labelAr}</span>
            ${floorBadge}
          </button>
        `;
      })
      .join('');

    this.elCategoryChips.querySelectorAll('[data-cat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeCategory = btn.getAttribute('data-cat-id');
        this.renderCategories();
        this.renderCatalogList();
      });
    });
  }

  _getFilteredCatalog() {
    const q = this.searchQuery.toLowerCase();
    const filtered = PRODUCT_CATALOG.filter((item) => {
      if (this.activeCatalogFloor !== 'ALL' && item.floor !== this.activeCatalogFloor) {
        return false;
      }
      if (this.activeCategory !== 'all' && item.category !== this.activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.bayCode.toLowerCase().includes(q) ||
        item.floor.toLowerCase().includes(q) ||
        item.fullLocationAr.toLowerCase().includes(q)
      );
    });

    if (this.activeCategory === 'all' && !q) {
      filtered.sort((a, b) => Number(b.popular) - Number(a.popular));
    }
    return filtered;
  }

  renderCatalogList() {
    const items = this._getFilteredCatalog();
    const isCart = this.appMode === 'cart';

    if (items.length === 0) {
      this.elCatalogList.innerHTML = `
        <div class="empty-catalog-state">
          <div class="empty-emoji">🔍</div>
          <strong>لا يوجد منتج مطابق للبحث</strong>
          <p>جرّب كلمات مثل: لبن، أرز، شاي، خلاط، قلاية، طقم حلل، فوط، مكعبات، برسيل</p>
        </div>
      `;
      return;
    }

    this.elCatalogList.innerHTML = items
      .map((item) => {
        const qty = this.selectedItems.get(item.id) || 0;
        const isSelected = qty > 0;

        // Mode A (سلة التسوق): shows approximate EGP price + add button or +/- quantity stepper
        // Mode B (المسار فقط): hides all prices & +/- steppers; offers 1-tap toggle + fast "⚡ مسار" button
        let actionControlsHtml = '';
        if (isCart) {
          if (isSelected) {
            actionControlsHtml = `
              <div class="qty-stepper" data-stop-row="true">
                <button type="button" class="btn-qty" data-qty-dec="${item.id}" aria-label="إنقاص الكمية">−</button>
                <span class="qty-val">${qty}</span>
                <button type="button" class="btn-qty" data-qty-inc="${item.id}" aria-label="زيادة الكمية">+</button>
              </div>
            `;
          } else {
            actionControlsHtml = `
              <button type="button" class="item-check-pill" data-add-cart="${item.id}">
                + أضف للسلة
              </button>
            `;
          }
        } else {
          actionControlsHtml = `
            <button
              type="button"
              class="btn-instant-item-route"
              data-instant-route="${item.id}"
              title="اعرض المسار فوراً لهذا المنتج"
            >
              ⚡ المسار فوراً
            </button>
            <span class="item-check-pill ${isSelected ? 'checked' : ''}">
              ${isSelected ? '✓ محدد' : '+ تحديد'}
            </span>
          `;
        }

        const priceLineHtml = isCart
          ? `<div class="item-price-row"><strong>${item.priceEGP.toLocaleString('ar-EG')} ج.م</strong> <small>/ ${item.unitAr}</small></div>`
          : '';

        return `
          <div
            class="simple-item-row ${isSelected ? 'is-selected' : ''}"
            data-row-id="${item.id}"
            role="button"
            tabindex="0"
          >
            <div class="item-row-main">
              <span class="item-emoji" style="background:${item.categoryBg}">${item.icon}</span>
              <div class="item-texts">
                <div class="item-name">${item.nameAr}</div>
                <div class="item-aisle-hint">
                  <span class="floor-mini-pill ${item.floor === 'F2' ? 'is-f2' : ''}">${item.floor}</span>
                  <span>ممر ${item.corridorSector} · صف ${item.bayCode} · ${item.shelfLabelAr}</span>
                </div>
                ${priceLineHtml}
              </div>
            </div>

            <div class="item-row-actions">
              <button
                type="button"
                class="btn-peek-shelf"
                data-peek-id="${item.id}"
                title="معاينة الرف على الخريطة ثلاثية الأبعاد"
                aria-label="مكان الرف"
              >
                📍
              </button>
              ${actionControlsHtml}
            </div>
          </div>
        `;
      })
      .join('');

    // Row click + hover 3D slot highlight
    this.elCatalogList.querySelectorAll('[data-row-id]').forEach((row) => {
      const prodId = row.getAttribute('data-row-id');
      const prod = PRODUCT_BY_ID[prodId];

      row.addEventListener('pointerenter', () => {
        if (prod) this.storeScene.setHoveredProduct(prod);
      });
      row.addEventListener('pointerleave', () => {
        this.storeScene.setHoveredProduct(null);
      });

      row.addEventListener('click', (e) => {
        if (
          e.target.closest('[data-peek-id]') ||
          e.target.closest('[data-stop-row]') ||
          e.target.closest('[data-instant-route]') ||
          e.target.closest('[data-add-cart]')
        ) {
          return;
        }
        if (isCart) {
          if (!this.selectedItems.has(prodId)) {
            this.changeQuantity(prodId, 1);
          } else {
            this.focusProductOnMap(prod);
          }
        } else {
          this.toggleItem(prodId);
        }
      });
    });

    this.elCatalogList.querySelectorAll('[data-add-cart]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.changeQuantity(btn.getAttribute('data-add-cart'), 1);
      });
    });

    this.elCatalogList.querySelectorAll('[data-qty-inc]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.changeQuantity(btn.getAttribute('data-qty-inc'), 1);
      });
    });

    this.elCatalogList.querySelectorAll('[data-qty-dec]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.changeQuantity(btn.getAttribute('data-qty-dec'), -1);
      });
    });

    this.elCatalogList.querySelectorAll('[data-instant-route]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.instantRouteToProduct(btn.getAttribute('data-instant-route'));
      });
    });

    this.elCatalogList.querySelectorAll('[data-peek-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const prod = PRODUCT_BY_ID[btn.getAttribute('data-peek-id')];
        if (prod) this.focusProductOnMap(prod);
      });
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.fathallaApp = new FathallaKioskApp();
});
