/**
 * Fathalla Market 3D Two-Floor Wayfinding Kiosk — Main Application Controller
 *
 * Implements:
 *   1. `unslop` production UI craft (line icons, tabular Western digits, <bdi> isolation, quiet chrome).
 *   2. Search Bar "الأكثر مبيعاً" (Best Sellers) quick-tap suggestions when empty/focused.
 *   3. Route View ("عرض المسار") Large Visual Product Cards strictly grouped by department in exact order.
 *   4. Strict Floor Isolation (F1 only, F2 only, or explicit BOTH).
 *   5. Top-bar "الكاشير" button in Route Mode highlighting Cashier & drawing the Reserved Blue Cashier route.
 *   6. Department color-coded routes (strictly non-blue) + Reserved Blue (#2563EB) exclusively for Cashier.
 */

import {
  STORE_CONFIG,
  CATEGORIES,
  CATEGORY_MAP,
  BAY_REGISTRY,
  CASHIER_ROUTE_COLOR,
  resolveDepartmentRouteColors,
} from './data/storeLayout.js';
import { PRODUCT_CATALOG, PRODUCT_BY_ID } from './data/catalog.js';
import { buildOptimalShoppingRoute } from './three/PathPlanner.js';
import { StoreScene } from './three/StoreScene.js';
import { ReceiptModal } from './ui/ReceiptModal.js';
import { uiIcon, renderProductVisualSVG } from './utils/productVisuals.js';

const STORAGE_THEME_KEY = 'fathalla_kiosk_theme';
const STORAGE_MODE_KEY = 'fathalla_kiosk_mode';

const NUM_FMT = new Intl.NumberFormat('ar-EG-u-nu-latn');
export function formatNumber(n) {
  return NUM_FMT.format(Math.round(Number(n) || 0));
}

class FathallaKioskApp {
  constructor() {
    this.theme = this._loadStoredPref(STORAGE_THEME_KEY, 'light', ['light', 'dark']);
    this.appMode = this._loadStoredPref(STORAGE_MODE_KEY, 'cart', ['cart', 'route']);

    this.searchQuery = '';
    this.searchFocused = false;
    this.activeCategory = 'all';
    this.activeCatalogFloor = 'ALL'; // 'ALL' | 'F1' | 'F2'
    this.floorView = 'F1'; // 'F1' | 'F2' | 'BOTH'

    // In Route Mode, tracks whether customer clicked the top-bar "الكاشير" button to append the Blue Cashier route
    this.routeModeCashierActive = false;

    // Starter items across distinct departments on F1 & F2
    this.selectedItems = new Map([
      ['prod-01', 1], // F1 الفواكه والخضار (Mango A01)
      ['prod-23', 2], // F1 الألبان والجبنات (Juhayna Milk C05)
      ['prod-27', 1], // F1 المنظفات (Ariel D08)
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
    this.renderBestSellers();
    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  _loadStoredPref(key, fallback, allowed) {
    try {
      const val = window.localStorage.getItem(key);
      if (val && allowed.includes(val)) return val;
    } catch (_) {
      // Ignore storage access errors in kiosk mode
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
    this.elBtnToggleTheme = document.getElementById('btnToggleTheme');
    this.elThemeIcon = document.getElementById('themeToggleIcon');
    this.elThemeLabel = document.getElementById('themeToggleLabel');
    this.elBtnTopCashier = document.getElementById('btnTopCashier');

    // Views
    this.elSelectionView = document.getElementById('selectionView');
    this.elRouteStepsView = document.getElementById('routeStepsView');

    // Search & Best Sellers
    this.elSearchInput = document.getElementById('kioskSearchInput');
    this.elClearSearch = document.getElementById('btnClearSearch');
    this.elBestSellersPanel = document.getElementById('bestSellersPanel');
    this.elBestSellersList = document.getElementById('bestSellersList');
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
      onBaySelect: (bayCode, shelfLvl) =>
        this.handleBayTapFrom3D(bayCode, { hitShelfLevel: shelfLvl }),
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

    // 3. Strict Multi-Floor 3D View Isolation ('F1' | 'F2' | 'BOTH')
    document.querySelectorAll('[data-floor-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-floor-view');
        if (!mode) return;
        this.floorView = mode;
        this.hideBayInspector();
        this._syncFloorViewButtons(mode);
        this.storeScene.setFloorView(mode, { flyCamera: true });
        this.renderCorridorLegend();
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
        if (fl !== 'ALL' && this.activeCategory !== 'all') {
          const catObj = CATEGORIES.find((c) => c.id === this.activeCategory);
          if (catObj && catObj.floor !== 'ALL' && catObj.floor !== fl) {
            this.activeCategory = 'all';
          }
        }
        this.renderBestSellers();
        this.renderCategories();
        this.renderCatalogList();
      });
    });

    // 5. Search Input + Focus Best Sellers + Instant Search Route
    this.elSearchInput.addEventListener('focus', () => {
      this.searchFocused = true;
      this._syncBestSellersVisibility();
    });

    this.elSearchInput.addEventListener('blur', () => {
      this.searchFocused = false;
      this._syncBestSellersVisibility();
    });

    this.elSearchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim();
      this.elClearSearch.hidden = this.searchQuery.length === 0;
      this._syncBestSellersVisibility();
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
            this._syncBestSellersVisibility();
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
      this._syncBestSellersVisibility();
      this._updateInstantSearchRouteBtn();
      this.renderCatalogList();
      this.elSearchInput.focus();
    });

    // 6. Tray & Primary Route Actions
    this.elBtnClearAll.addEventListener('click', () => {
      this.selectedItems.clear();
      this.routeModeCashierActive = false;
      this.activeRouteData = null;
      this.storeScene.focusedProduct = null;
      this.storeScene.setCashierHighlight(false);
      this.storeScene.clearWayfindingRoute();
      this.renderBestSellers();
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
        const needsBoth =
          this.activeRouteData.spansBothFloors ||
          (this.activeRouteData.hasF2Stops && this.activeRouteData.includeCheckout);
        const targetView = needsBoth
          ? 'BOTH'
          : this.activeRouteData.hasF2Stops
          ? 'F2'
          : 'F1';
        this.floorView = targetView;
        this._syncFloorViewButtons(targetView);
        this.storeScene.setFloorView(targetView, { flyCamera: true });
        this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
        this.renderCorridorLegend();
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

    // 8. Top Bar Camera Presets & Route-Mode Cashier Route Trigger
    document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.getAttribute('data-cam-preset');
        this.hideBayInspector();

        if (presetId === 'checkout') {
          this.handleTopBarCashierClick();
          return;
        }

        if (this.appMode === 'cart') {
          this.storeScene.setCashierHighlight(false);
        }
        this._setActivePresetButton(presetId);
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

  /**
   * Handles clicking "الكاشير" in the top bar:
   *   - In Route Mode ('route'): highlights the Cashier/Checkout area in Reserved Blue (#2563EB)
   *     and draws the Blue route from the shopping path (or from Entrance if empty) to the Cashier!
   *   - In Cart Mode ('cart'): highlights the Cashier area and flies the camera to Checkout.
   */
  handleTopBarCashierClick() {
    this.storeScene.setCashierHighlight(true);

    if (this.appMode === 'route') {
      this.routeModeCashierActive = true;
      const entries = this._getSelectedEntries();
      this.activeRouteData = buildOptimalShoppingRoute(entries, {
        appMode: 'route',
        forceIncludeCheckout: true,
      });

      const needsBoth =
        this.activeRouteData.spansBothFloors || this.activeRouteData.hasF2Stops;
      const targetFloor = needsBoth ? 'BOTH' : 'F1';
      this.floorView = targetFloor;
      this._syncFloorViewButtons(targetFloor);

      this.storeScene.focusedProduct = null;
      this.storeScene.setFloorView(targetFloor, { flyCamera: false });
      this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      this.storeScene.drawWayfindingRoute(this.activeRouteData);

      // Frame either full route->cashier or checkout focus cleanly
      if (needsBoth) {
        this.storeScene.flyToPreset('overviewBoth');
      } else if (entries.length > 0) {
        this.storeScene.flyToPreset('overview');
      } else {
        this.storeScene.flyToPreset('checkout');
      }

      this._setActivePresetButton('checkout');
      this._syncCashierButtonState();
      this.renderCorridorLegend();
      this._updateMapRouteBanner();
      if (this.viewMode === 'route') {
        this.renderRouteTimeline();
      }
    } else {
      // Cart mode: fly directly to Checkout on F1
      if (this.floorView === 'F2') {
        this.floorView = 'F1';
        this._syncFloorViewButtons('F1');
        this.storeScene.setFloorView('F1', { flyCamera: false });
      }
      this._setActivePresetButton('checkout');
      this.storeScene.flyToPreset('checkout');
      this.renderCorridorLegend();
    }
  }

  _syncCashierButtonState() {
    if (!this.elBtnTopCashier) return;
    const isRouteCashierOn = this.appMode === 'route' && this.routeModeCashierActive;
    this.elBtnTopCashier.classList.toggle('is-cashier-route-active', isRouteCashierOn);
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
    if (this.elThemeIcon) {
      this.elThemeIcon.innerHTML = uiIcon(isDark ? 'sun' : 'moon', 16);
    }
    if (this.elThemeLabel) {
      this.elThemeLabel.textContent = isDark ? 'فاتح' : 'داكن';
    }
  }

  setAppMode(nextMode) {
    const prevMode = this.appMode;
    this.appMode = nextMode === 'route' ? 'route' : 'cart';
    this._saveStoredPref(STORAGE_MODE_KEY, this.appMode);

    if (prevMode === 'route' && this.appMode === 'cart') {
      this.routeModeCashierActive = false;
      for (const prodId of this.selectedItems.keys()) {
        this.selectedItems.set(prodId, 1);
      }
    }

    this._syncModeUI();
    this._updateInstantSearchRouteBtn();
    this.renderBestSellers();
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

    // Requirement 6: Keep "الكاشير" button ALWAYS visible in the top bar (especially in Route Mode!)
    if (this.elBtnTopCashier) {
      this.elBtnTopCashier.hidden = false;
      this.elBtnTopCashier.title = isCart
        ? 'عرض منطقة الكاشير'
        : 'إبراز منطقة الكاشير ورسم المسار الأزرق إليها';
    }
    this._syncCashierButtonState();

    if (this.elTrayTotalPrice) {
      this.elTrayTotalPrice.hidden = !isCart;
    }

    if (this.elPrimaryRouteBtnLabel) {
      this.elPrimaryRouteBtnLabel.textContent = isCart
        ? 'عرض المسار وفاتورة المواقع'
        : 'عرض المسار';
    }

    if (this.elRouteViewTitle) {
      this.elRouteViewTitle.textContent = isCart
        ? 'عرض المسار حسب الأقسام حتى الكاشير'
        : 'عرض المسار حسب الأقسام';
    }

    if (this.elBtnOpenModalLabel) {
      this.elBtnOpenModalLabel.textContent = isCart
        ? 'صورة مسار التسوق وفاتورة المواقع'
        : 'صورة المسار للتصوير بدون إنترنت';
    }
  }

  _syncFloorViewButtons(activeFloorView) {
    document.querySelectorAll('[data-floor-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-floor-view') === activeFloorView);
    });
  }

  /**
   * Requirement 7: Compact, clean legend matching the active non-blue department colors + Blue = الكاشير.
   */
  renderCorridorLegend() {
    if (!this.elCorridorLegend) return;

    const entries = this._getSelectedEntries();
    let legendItems = [];

    if (this.activeRouteData?.activeColorLegend?.length) {
      legendItems = this.activeRouteData.activeColorLegend;
    } else if (entries.length > 0) {
      const catIds = [];
      for (const e of entries) {
        if (!catIds.includes(e.product.category)) catIds.push(e.product.category);
      }
      const colMap = resolveDepartmentRouteColors(catIds);
      legendItems = catIds.map((cid) => ({
        id: cid,
        labelAr: CATEGORY_MAP[cid]?.labelAr || cid,
        color: colMap.get(cid),
        isCashier: false,
      }));
      legendItems.push({
        id: 'cashier',
        labelAr: 'الكاشير',
        color: CASHIER_ROUTE_COLOR,
        isCashier: true,
      });
    } else {
      const corridors = Object.values(STORE_CONFIG.corridors).filter((c) =>
        this.floorView === 'BOTH' ? true : c.floor === this.floorView
      );
      legendItems = corridors.map((c) => ({
        id: c.code,
        labelAr: `${c.nameAr} (${c.floor})`,
        color: c.color,
        isCashier: false,
      }));
      legendItems.push({
        id: 'cashier',
        labelAr: 'الكاشير',
        color: CASHIER_ROUTE_COLOR,
        isCashier: true,
      });
    }

    this.elCorridorLegend.innerHTML = legendItems
      .map(
        (item) => `
        <span class="legend-item ${item.isCashier ? 'is-cashier-legend' : ''}">
          <i class="legend-swatch" style="background:${item.color}"></i>
          <span><bdi>${item.labelAr}</bdi></span>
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

  // ==================== SEARCH "الأكثر مبيعاً" (BEST SELLERS) ====================

  _syncBestSellersVisibility() {
    if (!this.elBestSellersPanel) return;
    const isEmptySearch = this.searchQuery.length === 0;
    this.elBestSellersPanel.hidden = !isEmptySearch;
    this.elBestSellersPanel.classList.toggle('is-focused', this.searchFocused && isEmptySearch);
  }

  renderBestSellers() {
    if (!this.elBestSellersList) return;
    const popularItems = PRODUCT_CATALOG.filter((p) => {
      if (!p.popular) return false;
      if (this.activeCatalogFloor !== 'ALL' && p.floor !== this.activeCatalogFloor) return false;
      return true;
    }).slice(0, 8);

    this.elBestSellersList.innerHTML = popularItems
      .map((item) => {
        const isSel = this.selectedItems.has(item.id);
        const shortName = item.nameAr.replace(/\s*\([^)]*\)\s*/g, '').trim();
        return `
          <button
            type="button"
            class="best-seller-chip ${isSel ? 'is-selected' : ''}"
            data-bs-id="${item.id}"
            title="${item.nameAr}"
          >
            <span class="bs-thumb">${renderProductVisualSVG(item, 24)}</span>
            <span>${shortName}</span>
            ${isSel ? `<span class="bs-check">${uiIcon('check', 14)}</span>` : ''}
          </button>
        `;
      })
      .join('');

    this.elBestSellersList.querySelectorAll('[data-bs-id]').forEach((btn) => {
      btn.addEventListener('mousedown', (e) => {
        // Keep focus ergonomics smooth when tapping inside search area
        e.preventDefault();
      });
      btn.addEventListener('click', () => {
        const prodId = btn.getAttribute('data-bs-id');
        if (this.appMode === 'cart' && !this.selectedItems.has(prodId)) {
          this.changeQuantity(prodId, 1);
        } else {
          this.toggleItem(prodId);
        }
      });
    });

    this._syncBestSellersVisibility();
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
    this.elBtnInstantSearchRoute.innerHTML = `${uiIcon('route', 16)} <span>اعرض المسار مباشرة إلى: <strong>${top.nameAr}</strong> (<bdi>${top.floor}</bdi>)</span>`;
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
    this._syncBestSellersVisibility();
    this._updateInstantSearchRouteBtn();
    this.renderBestSellers();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
    this.showOrderedWayfindingRoute({ openSnapshotModal: false });
  }

  _afterSelectionMutated() {
    this.renderBestSellers();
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
    // Keep canonical catalog order
    list.sort((a, b) => (a.product.catalogIndex ?? 0) - (b.product.catalogIndex ?? 0));
    return list;
  }

  syncSelectionAnd3D() {
    const entries = this._getSelectedEntries();
    const uniqueCount = entries.length;
    const isCart = this.appMode === 'cart';

    // Resolve active non-blue department colors even during selection preview
    const activeCats = [];
    for (const e of entries) {
      if (!activeCats.includes(e.product.category)) activeCats.push(e.product.category);
    }
    const deptColorMap = resolveDepartmentRouteColors(activeCats);
    entries.forEach((e) => {
      e.routeColor = deptColorMap.get(e.product.category) || e.product.categoryColor;
    });

    const totalPieces = entries.reduce((s, e) => s + e.quantity, 0);
    const totalEGP = entries.reduce((s, e) => s + e.quantity * (e.product.priceEGP || 0), 0);

    if (this.elTrayTitleLabel) {
      this.elTrayTitleLabel.innerHTML = isCart
        ? `سلة التسوق (<strong id="selectedCountNum">${formatNumber(totalPieces)}</strong>)`
        : `المنتجات المختارة (<strong id="selectedCountNum">${formatNumber(uniqueCount)}</strong>)`;
    }
    if (this.elTrayTotalPrice) {
      this.elTrayTotalPrice.hidden = !isCart;
      this.elTrayTotalPrice.textContent = `${formatNumber(totalEGP)} ج.م`;
    }

    this.elBtnClearAll.hidden = uniqueCount === 0;
    this.elBtnShowEasyRoute.disabled = uniqueCount === 0;
    if (this.elBtnQuickSnapshotFromTray) {
      this.elBtnQuickSnapshotFromTray.disabled = uniqueCount === 0;
    }

    if (uniqueCount === 0 && !(this.appMode === 'route' && this.routeModeCashierActive)) {
      this.elSelectedChips.innerHTML = `<div class="tray-empty-hint">${
        isCart
          ? 'اختر المنتجات من القائمة أو من الأكثر مبيعاً لعرض المسار'
          : 'حدد المنتجات المطلوبة لرسم مسار الأقسام على الخريطة'
      }</div>`;
      this.activeRouteData = null;
      this.storeScene.clearWayfindingRoute();
      this.storeScene.updateSelectedItems([]);
      this.elMapRouteBanner.hidden = true;
      this.renderCorridorLegend();
      return;
    }

    this.elSelectedChips.innerHTML =
      uniqueCount === 0
        ? `<div class="tray-empty-hint">مسار الكاشير مفعل — يمكنك إضافة منتجات في أي وقت</div>`
        : entries
            .map(({ product, quantity, routeColor }) => {
              const qtyBadge =
                isCart && quantity > 1
                  ? `<span class="chip-qty"><bdi>×${formatNumber(quantity)}</bdi></span>`
                  : '';
              return `
                <div class="sel-chip" data-chip-fly="${product.id}" style="--chip-dept-color:${routeColor}">
                  <span class="chip-floor-tag"><bdi>${product.floor}</bdi></span>
                  <span class="sel-chip-txt">${product.nameAr}</span>
                  ${qtyBadge}
                  <button type="button" class="sel-chip-remove" data-chip-del="${product.id}" aria-label="حذف">
                    ${uiIcon('close', 13)}
                  </button>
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

    const shouldKeepLiveRoute =
      this.viewMode === 'route' || (this.appMode === 'route' && this.routeModeCashierActive);

    if (shouldKeepLiveRoute) {
      this.activeRouteData = buildOptimalShoppingRoute(entries, {
        appMode: this.appMode,
        forceIncludeCheckout: this.appMode === 'route' && this.routeModeCashierActive,
      });
      this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      this.storeScene.drawWayfindingRoute(this.activeRouteData);
      if (this.viewMode === 'route') {
        this.renderRouteTimeline();
      }
      this._updateMapRouteBanner();
    } else {
      this.storeScene.updateSelectedItems(entries);
    }

    this._syncCashierButtonState();
    this.renderCorridorLegend();
  }

  showOrderedWayfindingRoute({ openSnapshotModal = false } = {}) {
    const entries = this._getSelectedEntries();
    if (entries.length === 0) return;

    this.hideBayInspector();
    this.activeStepId = null;
    this.activeRouteData = buildOptimalShoppingRoute(entries, {
      appMode: this.appMode,
      forceIncludeCheckout: this.appMode === 'route' && this.routeModeCashierActive,
    });

    // Respect floor isolation: use 'BOTH' only when route spans both floors (or F2 + F1 Checkout)
    const needsBoth =
      this.activeRouteData.spansBothFloors ||
      (this.activeRouteData.hasF2Stops && this.activeRouteData.includeCheckout);
    const targetFloorView = needsBoth
      ? 'BOTH'
      : this.activeRouteData.hasF2Stops
      ? 'F2'
      : 'F1';
    this.floorView = targetFloorView;
    this._syncFloorViewButtons(targetFloorView);

    this.storeScene.focusedProduct = null;
    this.storeScene.setFloorView(targetFloorView, { flyCamera: true });
    this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
    this.storeScene.drawWayfindingRoute(this.activeRouteData);
    this._setActivePresetButton('overview');

    this.switchViewMode('route');
    this.renderCorridorLegend();
    this.renderRouteTimeline();
    this._updateMapRouteBanner();

    if (openSnapshotModal) {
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
    if (!this.activeRouteData) {
      this.elMapRouteBanner.hidden = true;
      return;
    }
    const r = this.activeRouteData;
    if (r.orderedItems.length === 0 && !r.cashierOnly) {
      this.elMapRouteBanner.hidden = true;
      return;
    }

    const deptNames = r.departmentGroups.map((d) => d.labelAr).join(' ← ');
    const cashierPart = r.includeCheckout ? (deptNames ? ' ← الكاشير' : 'الكاشير') : '';
    const chainText = deptNames ? `المدخل ← ${deptNames}${cashierPart}` : `المدخل ← ${cashierPart}`;

    this.elMapRouteBanner.innerHTML = `
      <span>المسار: <strong>${chainText}</strong> · نحو ${formatNumber(r.totalDistanceMeters)} م (${formatNumber(r.estimatedMinutes)} د)</span>
    `;
    this.elMapRouteBanner.hidden = false;
  }

  /**
   * Requirement 1: Inside Route View ("عرض المسار"), renders every product as a Large Visual Product Card
   * (high-visibility SVG illustration + product name clearly underneath), strictly grouped inside
   * its existing department/category section in exact current order!
   */
  renderRouteTimeline() {
    if (!this.activeRouteData) return;
    const r = this.activeRouteData;
    const isCart = r.appMode === 'cart';

    const pricePart =
      isCart && r.estimatedTotalEGP > 0
        ? ` · الإجمالي التقديري ${formatNumber(r.estimatedTotalEGP)} ج.م`
        : '';
    this.elRouteMetaSubtitle.textContent = `${formatNumber(r.departmentGroups.length)} أقسام · ${formatNumber(
      r.stops.length
    )} محطات · نحو ${formatNumber(r.totalDistanceMeters)} م${pricePart}`;

    const timelineHtml = r.timelineEvents
      .map((ev) => {
        if (ev.type === 'start') {
          return `
            <button type="button" class="timeline-endpoint start" id="btnStepEntrance">
              <span class="endpoint-icon-box">${uiIcon('door', 18)}</span>
              <div>
                <strong>${ev.labelAr}</strong>
                <small>${ev.sublabelAr}</small>
              </div>
            </button>
          `;
        }

        if (ev.type === 'transfer') {
          const tr = ev.transfer;
          const trColor = tr.isCashier ? CASHIER_ROUTE_COLOR : tr.color || '#EA580C';
          return `
            <button
              type="button"
              class="timeline-transfer-card"
              data-step-transfer="${tr.direction}"
              style="--tr-color:${trColor}"
            >
              <span class="endpoint-icon-box">${uiIcon('stairs', 18)}</span>
              <div class="transfer-texts">
                <strong>${tr.labelAr}</strong>
                <small>انتقال بين <bdi>${tr.fromFloor}</bdi> و <bdi>${tr.toFloor}</bdi></small>
              </div>
            </button>
          `;
        }

        if (ev.type === 'department') {
          const dept = ev.department;
          const cardsHtml = dept.entries
            .map((entry) => {
              const p = entry.product;
              const isActive = this.activeStepId === p.id;
              const cartMetaHtml = isCart
                ? `<div class="rvc-cart-meta"><bdi>${
                    entry.quantity > 1 ? `${formatNumber(entry.quantity)} × · ` : ''
                  }${formatNumber(entry.lineTotalEGP)} ج.م</bdi></div>`
                : '';

              return `
                <button
                  type="button"
                  class="route-visual-card ${isActive ? 'is-focused' : ''}"
                  data-step-prod="${p.id}"
                  style="--dept-color:${dept.color}"
                >
                  <div class="rvc-top-bar">
                    <span class="rvc-stop-badge">${formatNumber(entry.stopNumber)}</span>
                    <span class="rvc-loc-code"><bdi>${p.floor} · ${p.bayCode} · ${p.shelfLabelAr}</bdi></span>
                  </div>
                  <div class="rvc-visual-stage">
                    ${renderProductVisualSVG(p, 78)}
                  </div>
                  <div class="rvc-product-name">${p.nameAr}</div>
                  ${cartMetaHtml}
                </button>
              `;
            })
            .join('');

          return `
            <section class="route-dept-section" style="--dept-color:${dept.color}" aria-label="قسم ${dept.labelAr}">
              <header class="route-dept-header">
                <div class="route-dept-title-wrap">
                  <i class="dept-color-swatch"></i>
                  <h3 class="route-dept-title">${dept.labelAr}</h3>
                </div>
                <span class="route-dept-meta"><bdi>${dept.floor} · ${formatNumber(dept.entries.length)} منتج</bdi></span>
              </header>
              <div class="route-visual-grid">
                ${cardsHtml}
              </div>
            </section>
          `;
        }

        if (ev.type === 'finish') {
          return `
            <button
              type="button"
              class="timeline-endpoint finish ${ev.isCheckout ? 'is-cashier-blue' : ''}"
              id="btnStepFinish"
              data-is-checkout="${ev.isCheckout ? 'true' : 'false'}"
            >
              <span class="endpoint-icon-box">${uiIcon(ev.isCheckout ? 'cashier' : 'flag', 18)}</span>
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
      this.storeScene.setFloorView('F1', { flyCamera: false });
      this.storeScene.flyToPreset('entrance');
      this._setActivePresetButton('entrance');
      this.renderCorridorLegend();
      this.renderRouteTimeline();
    });

    this.elOrderedTimeline.querySelector('#btnStepFinish')?.addEventListener('click', (e) => {
      this.activeStepId = null;
      const isChk = e.currentTarget.getAttribute('data-is-checkout') === 'true';
      if (isChk) {
        this.floorView = 'F1';
        this._syncFloorViewButtons('F1');
        this.storeScene.setFloorView('F1', { flyCamera: false });
        this.storeScene.setCashierHighlight(true);
        this.storeScene.flyToPreset('checkout');
        this._setActivePresetButton('checkout');
        this.renderCorridorLegend();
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
        this.storeScene.setFloorView('BOTH', { flyCamera: false });
        this.storeScene.flyToPreset('escalator');
        this._setActivePresetButton('escalator');
        this.renderCorridorLegend();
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
    this.routeModeCashierActive = false;
    this.activeRouteData = null;
    this.activeStepId = null;
    this.searchQuery = '';
    this.activeCategory = 'all';
    this.activeCatalogFloor = 'ALL';
    this.elSearchInput.value = '';
    this.elClearSearch.hidden = true;
    this._syncBestSellersVisibility();
    this._updateInstantSearchRouteBtn();
    this.hideBayInspector();

    document.querySelectorAll('[data-cat-floor]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-cat-floor') === 'ALL');
    });

    this.floorView = 'F1';
    this._syncFloorViewButtons('F1');

    this.storeScene.focusedProduct = null;
    this.storeScene.setCashierHighlight(false);
    this.storeScene.clearWayfindingRoute();
    this.storeScene.setFloorView('F1', { flyCamera: false });
    this.storeScene.flyToPreset('reset');
    this._setActivePresetButton('reset');

    this.switchViewMode('select');
    this.renderBestSellers();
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
                    <span class="insp-thumb">${renderProductVisualSVG(p, 32)}</span>
                    <div>
                      <strong>${p.nameAr}</strong>
                      <small>${p.shelfLabelAr}${isCart ? ` · ${formatNumber(p.priceEGP)} ج.م` : ''}</small>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="btn-inspector-add ${isSel ? 'in-cart' : ''}"
                    data-insp-toggle="${p.id}"
                  >
                    ${isSel ? (isCart ? `بالسلة (${formatNumber(qty)})` : 'محدد') : isCart ? 'إضافة' : 'تحديد'}
                  </button>
                </div>
              `;
            })
            .join('')
        : `<div class="inspector-empty">قسم <strong>${bay.zoneAr}</strong> (<bdi>${bay.labelAr}${shelfHintTag}</bdi>) — 4 مستويات رفوف</div>`;

    this.elBayInspector.innerHTML = `
      <div class="inspector-head">
        <div>
          <span class="inspector-code"><bdi>${bay.labelAr}${shelfHintTag}</bdi></span>
          <h4>${bay.zoneAr}</h4>
        </div>
        <button type="button" class="btn-inspector-close" id="btnCloseInspector" aria-label="إغلاق">
          ${uiIcon('close', 16)}
        </button>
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

  // ==================== RIGHT PANEL DIRECTORY RENDERERS ====================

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
            ? `<small class="cat-floor-mini"><bdi>${cat.floor}</bdi></small>`
            : '';
        const dotHtml =
          cat.id !== 'all' ? `<i class="cat-chip-dot" aria-hidden="true"></i>` : '';

        return `
          <button
            type="button"
            class="cat-chip ${isActive ? 'is-active' : ''}"
            data-cat-id="${cat.id}"
            style="--chip-accent: ${cat.color}"
          >
            ${dotHtml}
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
    return PRODUCT_CATALOG.filter((item) => {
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
        (item.categoryLabelAr && item.categoryLabelAr.toLowerCase().includes(q)) ||
        item.bayCode.toLowerCase().includes(q) ||
        item.floor.toLowerCase().includes(q) ||
        item.fullLocationAr.toLowerCase().includes(q)
      );
    });
  }

  renderCatalogList() {
    const items = this._getFilteredCatalog();
    const isCart = this.appMode === 'cart';

    if (items.length === 0) {
      this.elCatalogList.innerHTML = `
        <div class="empty-catalog-state">
          <strong>لا يوجد منتج مطابق للبحث</strong>
          <p>جرّب كلمات مثل: لبن، أرز، شاي، خلاط، قلاية، طقم حلل، فوط، برسيل</p>
        </div>
      `;
      return;
    }

    this.elCatalogList.innerHTML = items
      .map((item) => {
        const qty = this.selectedItems.get(item.id) || 0;
        const isSelected = qty > 0;

        let actionControlsHtml = '';
        if (isCart) {
          if (isSelected) {
            actionControlsHtml = `
              <div class="qty-stepper" data-stop-row="true">
                <button type="button" class="btn-qty" data-qty-dec="${item.id}" aria-label="إنقاص الكمية">−</button>
                <span class="qty-val">${formatNumber(qty)}</span>
                <button type="button" class="btn-qty" data-qty-inc="${item.id}" aria-label="زيادة الكمية">+</button>
              </div>
            `;
          } else {
            actionControlsHtml = `
              <button type="button" class="item-check-pill" data-add-cart="${item.id}">
                ${uiIcon('plus', 15)}
                <span>إضافة</span>
              </button>
            `;
          }
        } else {
          actionControlsHtml = `
            <button
              type="button"
              class="btn-instant-item-route"
              data-instant-route="${item.id}"
              title="اعرض المسار مباشرة لهذا المنتج"
            >
              مسار مباشر
            </button>
            <span class="item-check-pill ${isSelected ? 'checked' : ''}">
              ${isSelected ? `${uiIcon('check', 15)}<span>محدد</span>` : `${uiIcon('plus', 15)}<span>تحديد</span>`}
            </span>
          `;
        }

        const priceLineHtml = isCart
          ? `<div class="item-price-row"><strong>${formatNumber(item.priceEGP)} ج.م</strong> <small>/ ${item.unitAr}</small></div>`
          : '';

        return `
          <div
            class="simple-item-row ${isSelected ? 'is-selected' : ''}"
            data-row-id="${item.id}"
            role="button"
            tabindex="0"
          >
            <div class="item-row-main">
              <span class="item-visual-thumb">${renderProductVisualSVG(item, 40)}</span>
              <div class="item-texts">
                <div class="item-name">${item.nameAr}</div>
                <div class="item-aisle-hint">
                  <span class="floor-mini-pill"><bdi>${item.floor}</bdi></span>
                  <span><bdi>ممر ${item.corridorSector} · صف ${item.bayCode} · ${item.shelfLabelAr}</bdi></span>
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
                ${uiIcon('mapPin', 17)}
              </button>
              ${actionControlsHtml}
            </div>
          </div>
        `;
      })
      .join('');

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
