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
    this.activeTab = this.appMode === 'route' ? 'route' : 'products';
    this.toastTimer = null;

    this.searchQuery = '';
    this.searchFocused = false;
    this.activeCategory = 'all';
    this.floorView = 'F1'; // 'F1' | 'F2' | 'BOTH'

    // In Route Mode, tracks whether customer clicked the top-bar "الكاشير" button to append the Blue Cashier route
    this.routeModeCashierActive = false;

    // Starter items across distinct departments on F1 & F2
    this.selectedItems = new Map([
      ['prod-01', 1], // F1 الفواكه والخضار (Mango A01)
      ['prod-23', 2], // F1 الألبان والجبنات (Juhayna Milk C05)
      ['prod-27', 1], // F1 المنظفات (Ariel D08)
    ]);
    this.activeRouteData = null;
    this.viewMode = 'select'; // 'select' | 'route'
    this.activeStepId = null;
    this.selectedBayCode = null;
    this.selectedBayHitLevel = null;
    this.mobileSheetState = 'peek'; // 'peek' | 'half' | 'full' (active only on <= 900px)

    this._cacheDOM();
    this._applyDocumentTheme(this.theme);
    this._init3DScene();
    this._initReceiptModal();
    this._bindUIEvents();
    this._initMobileExperience();

    this._syncModeUI();
    this._syncFloorViewButtons('F1');
    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
    this._syncMobileSheetHeight();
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
    this.elKioskShell = document.querySelector('.kiosk-shell');
    this.elSidePanel = document.getElementById('kioskSidePanel') || document.querySelector('.kiosk-side-panel');
    this.elCatalogScrollArea = document.querySelector('.catalog-scroll-area');

    // Mobile-only top header & bottom sheet controls (<= 900px)
    this.elBtnMobileToggleTheme = document.getElementById('btnMobileToggleTheme');
    this.elMobileThemeIcon = document.getElementById('mobileThemeIcon');
    this.elBtnMobileOpenDrawer = document.getElementById('btnMobileOpenDrawer');
    this.elMobileHeaderListIcon = document.getElementById('mobileHeaderListIcon');
    this.elMobileHeaderListSummary = document.getElementById('mobileHeaderListSummary');
    this.elMobileHeaderListCount = document.getElementById('mobileHeaderListCount');
    this.elMobileSheetGrabber = document.getElementById('mobileSheetGrabber');
    this.elBtnMobilePeekSearch = document.getElementById('btnMobilePeekSearch');
    this.elMobileSheetTitle = document.getElementById('mobileSheetTitle');
    this.elBtnMobileExpandSheet = document.getElementById('btnMobileExpandSheet');
    this.elBtnMobileExpandFull = document.getElementById('btnMobileExpandFull');
    this.elBtnMobileCollapseSheet = document.getElementById('btnMobileCollapseSheet');

    this.elBtnToggleTheme = document.getElementById('btnToggleTheme');
    this.elThemeIcon = document.getElementById('themeToggleIcon');
    this.elThemeLabel = document.getElementById('themeToggleLabel');
    this.elBtnTopCashier = document.getElementById('btnTopCashier');
    this.elBtnOpenSelectionDrawer = document.getElementById('btnOpenSelectionDrawer');
    this.elHeaderListIcon = document.getElementById('headerListIcon');
    this.elHeaderListTitle = document.getElementById('headerListTitle');
    this.elHeaderListSummary = document.getElementById('headerListSummary');
    this.elHeaderListCount = document.getElementById('headerListCount');

    // Views
    this.elSelectionView = document.getElementById('selectionView');
    this.elRouteStepsView = document.getElementById('routeStepsView');

    // Search and category controls
    this.elSearchInput = document.getElementById('kioskSearchInput');
    this.elClearSearch = document.getElementById('btnClearSearch');
    this.elSearchArea = document.getElementById('searchAreaWrap');
    this.elStandardPanelControls = [...document.querySelectorAll('[data-catalog-chrome]')];
    this.elCategoryChips = document.getElementById('categoryChipsBar');
    this.elBtnCatScrollRight = document.getElementById('btnCatScrollRight');
    this.elBtnCatScrollLeft = document.getElementById('btnCatScrollLeft');
    this.elCatalogList = document.getElementById('catalogItemsList');
    this.elBtnFullscreenToggle = document.getElementById('btnFullscreenToggle');
    this.elIconFullscreenExpand = document.getElementById('iconFullscreenExpand');
    this.elIconFullscreenExit = document.getElementById('iconFullscreenExit');

    // Slim action bar + on-demand selection drawer
    this.elBtnShowEasyRoute = document.getElementById('btnShowEasyRoute');
    this.elPrimaryRouteBtnLabel = document.getElementById('primaryRouteBtnLabel');
    this.elBtnQuickSnapshotFromTray = document.getElementById('btnQuickSnapshotFromTray');
    this.elBtnClearAllRoutes = document.getElementById('btnClearAllRoutes');
    this.elBtnClearAllRoutesInView = document.getElementById('btnClearAllRoutesInView');
    this.elDrawerLayer = document.getElementById('selectionDrawerLayer');
    this.elDrawerTitle = document.getElementById('drawerTitle');
    this.elDrawerSubtitle = document.getElementById('drawerSubtitle');
    this.elDrawerSummary = document.getElementById('drawerSummary');
    this.elDrawerItems = document.getElementById('drawerSelectedItems');
    this.elBtnDrawerClose = document.getElementById('btnDrawerClose');
    this.elBtnDrawerContinue = document.getElementById('btnDrawerContinue');
    this.elBtnDrawerBackdrop = document.getElementById('btnDrawerBackdrop');
    this.elBtnDrawerClearAll = document.getElementById('btnDrawerClearAll');
    this.elBtnDrawerShowRoute = document.getElementById('btnDrawerShowRoute');
    this.elDrawerRouteLabel = document.getElementById('drawerRouteLabel');
    this.elDrawerRouteCount = document.getElementById('drawerRouteCount');
    this.elAppToast = document.getElementById('appToast');
    this.elRouteTabCount = document.getElementById('routeTabCount');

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

    // Four destinations; products and route are the two trip modes.
    document.querySelectorAll('[data-panel-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActiveTab(btn.getAttribute('data-panel-tab'));
      });
    });

    this.elBtnOpenSelectionDrawer?.addEventListener('click', () => this.openSelectionDrawer());
    this.elBtnDrawerClose?.addEventListener('click', () => this.closeSelectionDrawer());
    this.elBtnDrawerContinue?.addEventListener('click', () => this.closeSelectionDrawer());
    this.elBtnDrawerBackdrop?.addEventListener('click', () => this.closeSelectionDrawer());
    this.elBtnDrawerClearAll?.addEventListener('click', () => {
      this.selectedItems.clear();
      this.routeModeCashierActive = false;
      this.activeRouteData = null;
      this.storeScene.setCashierHighlight(false);
      this._afterSelectionMutated();
    });
    this.elBtnDrawerShowRoute?.addEventListener('click', () => {
      this.closeSelectionDrawer();
      this.showOrderedWayfindingRoute({ openSnapshotModal: false });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.closeSelectionDrawer();
    });

    // Strict Multi-Floor 3D View Isolation ('F1' | 'F2' | 'BOTH')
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

    this.elSearchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim();
      this.elClearSearch.hidden = this.searchQuery.length === 0;
      this.renderCatalogList();
    });

    this.elSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.searchQuery.length > 0) {
        e.preventDefault();
        const matches = this._getFilteredCatalog();
        if (matches.length > 0) {
          if (this.appMode === 'route') {
            this.toggleItem(matches[0].id);
          } else {
            this.changeQuantity(matches[0].id, 1);
            this.searchQuery = '';
            this.elSearchInput.value = '';
            this.elClearSearch.hidden = true;
            this.renderCatalogList();
          }
        }
      }
    });

    this.elClearSearch.addEventListener('click', () => {
      this.searchQuery = '';
      this.elSearchInput.value = '';
      this.elClearSearch.hidden = true;
      this.renderCatalogList();
      this.elSearchInput.focus();
    });

    // Sticky action bar and drawer actions are wired above.
    this.elBtnShowEasyRoute.addEventListener('click', () => {
      this.showOrderedWayfindingRoute({ openSnapshotModal: false });
    });

    this.elBtnQuickSnapshotFromTray?.addEventListener('click', () => {
      this.showOrderedWayfindingRoute({ openSnapshotModal: true });
    });

    this.elBtnClearAllRoutes?.addEventListener('click', () => {
      this.clearAllRoutes();
    });

    this.elBtnClearAllRoutesInView?.addEventListener('click', () => {
      this.clearAllRoutes();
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

    // 10. Category Horizontal Navigation (RTL scroll arrows + mouse wheel + click-and-drag)
    this._bindCategoryNavigation();

    // 11. Top HUD Fullscreen Kiosk Mode Toggle ("ملء الشاشة" / "خروج من ملء الشاشة")
    this._bindFullscreenControls();
  }

  isMobileViewport() {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
  }

  _getMobileDetentHeight(state = this.mobileSheetState) {
    const vh = (typeof window !== 'undefined' && (window.visualViewport?.height || window.innerHeight)) || 844;
    const hasSelection = this.selectedItems.size > 0;
    if (state === 'full') {
      return Math.max(320, Math.round(Math.min(vh * 0.9, vh - 60)));
    }
    if (state === 'half') {
      return Math.max(240, Math.round(vh * 0.52));
    }
    // 'peek' (~18-20% height when items are selected; compact ~84px when empty)
    const targetPeek = hasSelection ? Math.round(Math.max(146, Math.min(176, vh * 0.195))) : 86;
    return Math.min(targetPeek, Math.round(vh * 0.34));
  }

  _syncMobileSheetHeight() {
    if (!this.elSidePanel) return;
    if (!this.isMobileViewport()) {
      this.elSidePanel.removeAttribute('data-sheet-dragging');
      document.documentElement.style.removeProperty('--mobile-sheet-h');
      document.body.removeAttribute('data-mobile-sheet');
      return;
    }
    const state = this.mobileSheetState || 'peek';
    const h = this._getMobileDetentHeight(state);
    this.elSidePanel.setAttribute('data-sheet-state', state);
    document.body.setAttribute('data-mobile-sheet', state);
    document.documentElement.style.setProperty('--mobile-sheet-h', `${h}px`);

    const isPeek = state === 'peek';
    const isHalf = state === 'half';
    if (this.elBtnMobilePeekSearch) this.elBtnMobilePeekSearch.hidden = !isPeek;
    if (this.elMobileSheetTitle) {
      this.elMobileSheetTitle.hidden = isPeek;
      this.elMobileSheetTitle.textContent =
        this.viewMode === 'route' ? 'خط سير التسوق حسب الأقسام' : 'تصفح المنتجات والأقسام';
    }
    if (this.elBtnMobileExpandSheet) this.elBtnMobileExpandSheet.hidden = !isPeek;
    if (this.elBtnMobileExpandFull) this.elBtnMobileExpandFull.hidden = !isHalf;
    if (this.elBtnMobileCollapseSheet) this.elBtnMobileCollapseSheet.hidden = isPeek;
  }

  setMobileSheetState(nextState, { focusSearch = false } = {}) {
    const valid = ['peek', 'half', 'full'].includes(nextState) ? nextState : 'peek';
    this.mobileSheetState = valid;
    if (!this.isMobileViewport()) return;

    if (valid !== 'peek') {
      this.hideBayInspector();
    }
    this._syncMobileSheetHeight();

    if (valid !== 'peek') {
      requestAnimationFrame(() => this._updateCategoryScrollButtons());
    }
    if (focusSearch && this.elSearchInput) {
      if (this.viewMode !== 'select') this.switchViewMode('select');
      if (this.activeTab !== 'products' && this.activeTab !== 'route') {
        this.setActiveTab('products');
      }
      window.setTimeout(() => {
        this.elSearchInput?.focus({ preventScroll: true });
      }, 140);
    }
  }

  _syncDrawerMountForViewport() {
    if (!this.elDrawerLayer || !this.elKioskShell || !this.elSidePanel) return;
    if (this.isMobileViewport()) {
      // Mount directly under .kiosk-shell on mobile so full-screen fixed drawer is never clipped by sheet box
      if (this.elDrawerLayer.parentElement !== this.elKioskShell) {
        this.elKioskShell.appendChild(this.elDrawerLayer);
      }
    } else if (this.elDrawerLayer.parentElement !== this.elSidePanel) {
      // Restore exact original desktop DOM slot inside .kiosk-side-panel
      this.elSidePanel.insertBefore(this.elDrawerLayer, this.elRouteStepsView || null);
    }
  }

  _initMobileExperience() {
    this._syncDrawerMountForViewport();
    this._syncMobileSheetHeight();

    // Mobile Top Header actions (Cart Drawer & Theme Toggle)
    this.elBtnMobileToggleTheme?.addEventListener('click', () => {
      this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
    });
    this.elBtnMobileOpenDrawer?.addEventListener('click', () => {
      this.openSelectionDrawer();
    });

    // Mobile Sheet Quick Tap Triggers (for users & seniors preferring one-tap over dragging)
    this.elBtnMobilePeekSearch?.addEventListener('click', () => {
      this.setMobileSheetState('full', { focusSearch: true });
    });
    this.elBtnMobileExpandSheet?.addEventListener('click', () => {
      this.setMobileSheetState('full');
    });
    this.elBtnMobileExpandFull?.addEventListener('click', () => {
      this.setMobileSheetState('full');
    });
    this.elBtnMobileCollapseSheet?.addEventListener('click', () => {
      this.elSearchInput?.blur();
      this.setMobileSheetState('peek');
    });

    // Focusing search input in peek/half automatically expands sheet to full smoothly
    this.elSearchInput?.addEventListener('focus', () => {
      if (this.isMobileViewport() && this.mobileSheetState === 'peek') {
        this.setMobileSheetState('full');
      }
    });

    // Smooth 60fps Drag Physics on Sheet Handle / Header
    const grabber = this.elMobileSheetGrabber;
    if (grabber && this.elSidePanel) {
      let pointerId = null;
      let startY = 0;
      let startH = 0;
      let dragging = false;
      let lastY = 0;
      let lastTime = 0;
      let velocityY = 0; // px/ms (negative = upward swipe, positive = downward swipe)

      const finishDrag = () => {
        if (pointerId === null) return;
        pointerId = null;
        if (!dragging) return;
        dragging = false;
        this._suppressNextGrabberClick = true;
        window.setTimeout(() => {
          this._suppressNextGrabberClick = false;
        }, 90);
        this.elSidePanel.removeAttribute('data-sheet-dragging');

        const currentH =
          parseFloat(document.documentElement.style.getPropertyValue('--mobile-sheet-h')) || startH;
        const peekH = this._getMobileDetentHeight('peek');
        const halfH = this._getMobileDetentHeight('half');
        const fullH = this._getMobileDetentHeight('full');

        let nextState = this.mobileSheetState;
        if (velocityY < -0.55) {
          // Upward flick
          nextState = velocityY < -1.25 || this.mobileSheetState === 'half' ? 'full' : 'half';
          if (currentH > (halfH + fullH) / 2) nextState = 'full';
        } else if (velocityY > 0.55) {
          // Downward flick
          nextState = velocityY > 1.25 || this.mobileSheetState === 'half' ? 'peek' : 'half';
          if (currentH < (peekH + halfH) / 2) nextState = 'peek';
        } else {
          // Snap to nearest detent by distance
          const candidates = [
            { id: 'peek', diff: Math.abs(currentH - peekH) },
            { id: 'half', diff: Math.abs(currentH - halfH) },
            { id: 'full', diff: Math.abs(currentH - fullH) },
          ];
          candidates.sort((a, b) => a.diff - b.diff);
          nextState = candidates[0].id;
        }

        if (nextState === 'peek') this.elSearchInput?.blur();
        this.setMobileSheetState(nextState);
      };

      grabber.addEventListener('pointerdown', (e) => {
        if (!this.isMobileViewport()) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointerId = e.pointerId;
        startY = e.clientY;
        lastY = e.clientY;
        lastTime = performance.now();
        velocityY = 0;
        dragging = false;
        startH = this._getMobileDetentHeight(this.mobileSheetState);
      });

      window.addEventListener('pointermove', (e) => {
        if (pointerId === null || e.pointerId !== pointerId || !this.isMobileViewport()) return;
        const dy = e.clientY - startY;
        if (!dragging) {
          if (Math.abs(dy) < 7) return;
          dragging = true;
          this.elSidePanel.setAttribute('data-sheet-dragging', 'true');
        }

        const now = performance.now();
        const dt = Math.max(1, now - lastTime);
        velocityY = (e.clientY - lastY) / dt;
        lastY = e.clientY;
        lastTime = now;

        const minH = Math.max(78, this._getMobileDetentHeight('peek') - 16);
        const maxH = this._getMobileDetentHeight('full') + 12;
        const liveH = Math.round(Math.min(maxH, Math.max(minH, startH - dy)));
        document.documentElement.style.setProperty('--mobile-sheet-h', `${liveH}px`);
      });

      window.addEventListener('pointerup', (e) => {
        if (e.pointerId === pointerId) finishDrag();
      });
      window.addEventListener('pointercancel', (e) => {
        if (e.pointerId === pointerId) finishDrag();
      });
      grabber.addEventListener(
        'click',
        (e) => {
          if (this._suppressNextGrabberClick) {
            e.preventDefault();
            e.stopPropagation();
            this._suppressNextGrabberClick = false;
          }
        },
        true
      );
    }

    // Pull-down-to-collapse when internal scroll container is already at scrollTop === 0
    [this.elCatalogScrollArea, this.elOrderedTimeline].forEach((scrollEl) => {
      if (!scrollEl) return;
      let touchStartY = 0;
      let touchStartX = 0;
      let startH = 0;
      let canPullCollapse = false;
      let pullingSheet = false;

      scrollEl.addEventListener(
        'touchstart',
        (e) => {
          if (!this.isMobileViewport() || this.mobileSheetState === 'peek' || e.touches.length !== 1) {
            canPullCollapse = false;
            pullingSheet = false;
            return;
          }
          canPullCollapse = scrollEl.scrollTop <= 1;
          pullingSheet = false;
          touchStartY = e.touches[0].clientY;
          touchStartX = e.touches[0].clientX;
          startH = this._getMobileDetentHeight(this.mobileSheetState);
        },
        { passive: true }
      );

      scrollEl.addEventListener(
        'touchmove',
        (e) => {
          if (!canPullCollapse || e.touches.length !== 1 || !this.isMobileViewport()) return;
          const dy = e.touches[0].clientY - touchStartY;
          const dx = e.touches[0].clientX - touchStartX;

          if (!pullingSheet) {
            if (scrollEl.scrollTop > 1 || dy < 10 || Math.abs(dx) > Math.abs(dy)) {
              if (dy < -6) canPullCollapse = false;
              return;
            }
            pullingSheet = true;
            this.elSidePanel?.setAttribute('data-sheet-dragging', 'true');
          }

          if (pullingSheet) {
            e.preventDefault();
            const minH = this._getMobileDetentHeight('peek');
            const maxH = this._getMobileDetentHeight('full');
            const liveH = Math.round(Math.min(maxH, Math.max(minH, startH - dy)));
            document.documentElement.style.setProperty('--mobile-sheet-h', `${liveH}px`);
          }
        },
        { passive: false }
      );

      const endPull = () => {
        if (!pullingSheet) return;
        pullingSheet = false;
        canPullCollapse = false;
        this.elSidePanel?.removeAttribute('data-sheet-dragging');
        const currentH =
          parseFloat(document.documentElement.style.getPropertyValue('--mobile-sheet-h')) || startH;
        const peekH = this._getMobileDetentHeight('peek');
        const halfH = this._getMobileDetentHeight('half');
        const fullH = this._getMobileDetentHeight('full');
        const next =
          currentH < (peekH + halfH) / 2
            ? 'peek'
            : currentH < (halfH + fullH) / 2
            ? 'half'
            : 'full';
        this.setMobileSheetState(next);
      };

      scrollEl.addEventListener('touchend', endPull, { passive: true });
      scrollEl.addEventListener('touchcancel', endPull, { passive: true });
    });

    // Viewport / breakpoint observer so resizing > 900px vs <= 900px stays 100% clean
    const onViewportChange = () => {
      this._syncDrawerMountForViewport();
      this._syncMobileSheetHeight();
    };
    window.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
  }

  _bindCategoryNavigation() {
    const strip = this.elCategoryChips;
    if (!strip) return;

    this._suppressNextChipClick = false;
    const getScrollStep = () => Math.max(190, Math.round((strip.clientWidth || 280) * 0.72));

    this.elBtnCatScrollLeft?.addEventListener('click', () => {
      strip.scrollBy({ left: -getScrollStep(), behavior: 'smooth' });
    });

    this.elBtnCatScrollRight?.addEventListener('click', () => {
      strip.scrollBy({ left: getScrollStep(), behavior: 'smooth' });
    });

    strip.addEventListener(
      'scroll',
      () => {
        this._updateCategoryScrollButtons();
      },
      { passive: true }
    );

    // Mouse-wheel horizontal scrolling across the category strip (smooth & natural in RTL)
    strip.addEventListener(
      'wheel',
      (e) => {
        if (strip.scrollWidth <= strip.clientWidth + 2) return;
        const absY = Math.abs(e.deltaY);
        const absX = Math.abs(e.deltaX);
        if (absY > 0 && absY >= absX) {
          e.preventDefault();
          // Wheel down advances left through remaining RTL categories; wheel up returns right toward "الكل"
          strip.scrollLeft -= e.deltaY;
          this._updateCategoryScrollButtons();
        }
      },
      { passive: false }
    );

    // Desktop mouse click-and-drag scrolling without breaking touch inertia or chip clicks
    let pointerActive = false;
    let isDragging = false;
    let startX = 0;
    let startScrollLeft = 0;

    strip.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      pointerActive = true;
      isDragging = false;
      startX = e.clientX;
      startScrollLeft = strip.scrollLeft;
    });

    window.addEventListener('pointermove', (e) => {
      if (!pointerActive) return;
      const dx = e.clientX - startX;
      if (!isDragging && Math.abs(dx) > 5) {
        isDragging = true;
        strip.classList.add('is-dragging');
      }
      if (isDragging) {
        strip.scrollLeft = startScrollLeft - dx;
        this._updateCategoryScrollButtons();
      }
    });

    const endDrag = () => {
      if (!pointerActive) return;
      pointerActive = false;
      strip.classList.remove('is-dragging');
      if (isDragging) {
        this._suppressNextChipClick = true;
        setTimeout(() => {
          this._suppressNextChipClick = false;
        }, 80);
      }
      isDragging = false;
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    strip.addEventListener(
      'click',
      (e) => {
        if (this._suppressNextChipClick) {
          e.preventDefault();
          e.stopPropagation();
          this._suppressNextChipClick = false;
        }
      },
      true
    );

    window.addEventListener('resize', () => this._updateCategoryScrollButtons());
    if (typeof ResizeObserver !== 'undefined') {
      this._catResizeObserver = new ResizeObserver(() => this._updateCategoryScrollButtons());
      this._catResizeObserver.observe(strip);
    }
  }

  _updateCategoryScrollButtons() {
    const strip = this.elCategoryChips;
    if (!strip || !this.elBtnCatScrollLeft || !this.elBtnCatScrollRight) return;
    const firstChip = strip.firstElementChild;
    const lastChip = strip.lastElementChild;

    if (!firstChip || !lastChip || strip.clientWidth === 0) {
      this.elBtnCatScrollRight.disabled = true;
      this.elBtnCatScrollRight.classList.add('is-disabled');
      this.elBtnCatScrollLeft.disabled = false;
      this.elBtnCatScrollLeft.classList.remove('is-disabled');
      return;
    }

    // Engine-independent RTL overflow check using actual visual bounding boxes
    const stripRect = strip.getBoundingClientRect();
    const firstRect = firstChip.getBoundingClientRect();
    const lastRect = lastChip.getBoundingClientRect();

    const canScrollRight = firstRect.right > stripRect.right + 3;
    const canScrollLeft = lastRect.left < stripRect.left - 3;

    this.elBtnCatScrollRight.disabled = !canScrollRight;
    this.elBtnCatScrollRight.classList.toggle('is-disabled', !canScrollRight);

    this.elBtnCatScrollLeft.disabled = !canScrollLeft;
    this.elBtnCatScrollLeft.classList.toggle('is-disabled', !canScrollLeft);
  }

  _bindFullscreenControls() {
    const btn = this.elBtnFullscreenToggle;
    if (!btn) return;

    const getFullscreenElement = () =>
      document.fullscreenElement || document.webkitFullscreenElement || null;

    const syncFullscreenUI = () => {
      const isFs = Boolean(getFullscreenElement());
      const label = isFs ? 'خروج من ملء الشاشة' : 'ملء الشاشة';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', String(isFs));
      btn.classList.toggle('is-fullscreen-active', isFs);
      if (this.elIconFullscreenExpand) this.elIconFullscreenExpand.hidden = isFs;
      if (this.elIconFullscreenExit) this.elIconFullscreenExit.hidden = !isFs;
    };

    btn.addEventListener('click', () => {
      const root = document.documentElement;
      if (!getFullscreenElement()) {
        const req = root.requestFullscreen
          ? root.requestFullscreen()
          : root.webkitRequestFullscreen
          ? root.webkitRequestFullscreen()
          : null;
        if (req && typeof req.catch === 'function') {
          req.catch(() => {});
        }
      } else {
        const exit = document.exitFullscreen
          ? document.exitFullscreen()
          : document.webkitExitFullscreen
          ? document.webkitExitFullscreen()
          : null;
        if (exit && typeof exit.catch === 'function') {
          exit.catch(() => {});
        }
      }
    });

    document.addEventListener('fullscreenchange', syncFullscreenUI);
    document.addEventListener('webkitfullscreenchange', syncFullscreenUI);
    syncFullscreenUI();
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
      this._syncClearRoutesButtonState();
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

  _syncClearRoutesButtonState() {
    const hasActiveRoutesOrItems =
      this.selectedItems.size > 0 ||
      Boolean(this.activeRouteData) ||
      this.routeModeCashierActive;
    if (this.elBtnClearAllRoutes) {
      this.elBtnClearAllRoutes.disabled = !hasActiveRoutesOrItems;
    }
    if (this.elBtnClearAllRoutesInView) {
      this.elBtnClearAllRoutesInView.disabled = !hasActiveRoutesOrItems;
    }
  }

  /**
   * Clears all selected route items, removes all drawn 3D routes/markers,
   * resets active department legend badges, and returns the map to a clean no-route state.
   */
  clearAllRoutes() {
    const hadAnything =
      this.selectedItems.size > 0 ||
      Boolean(this.activeRouteData) ||
      this.routeModeCashierActive;
    if (!hadAnything) return;

    this.selectedItems.clear();
    this.routeModeCashierActive = false;
    this.activeRouteData = null;
    this.activeStepId = null;
    this.hideBayInspector();
    this.closeSelectionDrawer();

    this.storeScene.focusedProduct = null;
    this.storeScene.setCashierHighlight(false);
    this.storeScene.clearWayfindingRoute();
    this.storeScene.updateSelectedItems([]);

    if (this.elMapRouteBanner) this.elMapRouteBanner.hidden = true;
    this._setActivePresetButton('reset');

    if (this.viewMode === 'route') {
      this.switchViewMode('select');
    }

    this._syncCashierButtonState();
    this._syncClearRoutesButtonState();
    this.renderCatalogList();
    this.renderSelectionDrawer();
    this._updateTabCounts(0, 0, 0);
    this.renderCorridorLegend();
    this.showToast('تم مسح جميع المسارات', 'trash');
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
    if (this.elMobileThemeIcon) {
      this.elMobileThemeIcon.innerHTML = uiIcon(isDark ? 'sun' : 'moon', 18);
    }
    if (this.elThemeLabel) {
      this.elThemeLabel.textContent = isDark ? 'فاتح' : 'داكن';
    }
  }

  setAppMode(nextMode) {
    const previousMode = this.appMode;
    this.appMode = nextMode === 'route' ? 'route' : 'cart';
    this._saveStoredPref(STORAGE_MODE_KEY, this.appMode);
    if (previousMode === 'route' && this.appMode === 'cart') {
      this.routeModeCashierActive = false;
      this.storeScene?.setCashierHighlight(false);
      this.activeRouteData = null;
      this.storeScene?.clearWayfindingRoute();
    }

    this._syncModeUI();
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
    const isRouteTab = this.activeTab === 'route';
    const isCatalogTab = this.activeTab === 'products' || isRouteTab;

    document.querySelectorAll('[data-panel-tab]').forEach((btn) => {
      const active = btn.getAttribute('data-panel-tab') === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    this.elStandardPanelControls?.forEach((el) => {
      el.hidden = !isCatalogTab;
    });
    if (isCatalogTab) {
      requestAnimationFrame(() => this._updateCategoryScrollButtons());
    }

    // Requirement 6: Keep "الكاشير" button ALWAYS visible in the top bar (especially in Route Mode!)
    if (this.elBtnTopCashier) {
      this.elBtnTopCashier.hidden = false;
      this.elBtnTopCashier.title = isCart
        ? 'عرض منطقة الكاشير'
        : 'إبراز منطقة الكاشير ورسم المسار الأزرق إليها';
    }
    this._syncCashierButtonState();

    if (this.elHeaderListIcon) this.elHeaderListIcon.innerHTML = uiIcon('cart', 22);
    if (this.elMobileHeaderListIcon) this.elMobileHeaderListIcon.innerHTML = uiIcon('cart', 18);
    if (this.elHeaderListTitle) this.elHeaderListTitle.textContent = 'سلة التسوق';
    if (this.elHeaderListSummary) this.elHeaderListSummary.hidden = false;
    if (this.elBtnOpenSelectionDrawer) {
      this.elBtnOpenSelectionDrawer.setAttribute('aria-label', 'فتح سلة التسوق');
    }

    if (this.elPrimaryRouteBtnLabel) {
      this.elPrimaryRouteBtnLabel.textContent = !isCart
        ? 'عرض أسرع مسار'
        : 'عرض المسار وتأكيد القائمة';
    }
    if (this.elDrawerRouteLabel) this.elDrawerRouteLabel.textContent = 'عرض المسار وتأكيد القائمة';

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

  setActiveTab(tabId) {
    const nextTab = ['products', 'bestsellers', 'deals', 'route'].includes(tabId) ? tabId : 'products';
    this.activeTab = nextTab;
    if (this.viewMode !== 'select') this.switchViewMode('select');
    if (nextTab === 'products' || nextTab === 'route') {
      const nextMode = nextTab === 'route' ? 'route' : 'cart';
      if (this.appMode !== nextMode) this.setAppMode(nextMode);
      else {
        this._syncModeUI();
        this.renderCatalogList();
        this.syncSelectionAnd3D();
      }
      return;
    }
    this._syncModeUI();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  openSelectionDrawer() {
    if (!this.elDrawerLayer) return;
    this.renderSelectionDrawer();
    this.elDrawerLayer.hidden = false;
    this.elDrawerLayer.setAttribute('aria-hidden', 'false');
    this.elBtnOpenSelectionDrawer?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => this.elDrawerLayer.classList.add('is-open'));
  }

  closeSelectionDrawer() {
    if (!this.elDrawerLayer || this.elDrawerLayer.hidden) return;
    this.elDrawerLayer.classList.remove('is-open');
    this.elDrawerLayer.setAttribute('aria-hidden', 'true');
    this.elBtnOpenSelectionDrawer?.setAttribute('aria-expanded', 'false');
    window.setTimeout(() => {
      if (!this.elDrawerLayer.classList.contains('is-open')) this.elDrawerLayer.hidden = true;
    }, 260);
  }

  showToast(message, iconName = 'check') {
    if (!this.elAppToast) return;
    this.elAppToast.innerHTML = `${uiIcon(iconName, 16)}<span>${message}</span>`;
    this.elAppToast.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.elAppToast.classList.remove('is-visible'), 1900);
  }

  addFromDiscovery(productId) {
    const product = PRODUCT_BY_ID[productId];
    if (!product) return;
    this.selectedItems.set(productId, Math.min(99, (this.selectedItems.get(productId) || 0) + 1));
    this._afterSelectionMutated();
    this.showToast('تمت الإضافة إلى القائمة', 'check');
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
    // Keep canonical catalog order
    list.sort((a, b) => (a.product.catalogIndex ?? 0) - (b.product.catalogIndex ?? 0));
    return list;
  }

  _getCartEntries() {
    const entries = [];
    for (const [id, rawQty] of this.selectedItems.entries()) {
      const product = PRODUCT_BY_ID[id];
      if (product) entries.push({ product, quantity: Math.max(1, Number(rawQty) || 1) });
    }
    entries.sort((a, b) => (a.product.catalogIndex ?? 0) - (b.product.catalogIndex ?? 0));
    return entries;
  }

  syncSelectionAnd3D() {
    const entries = this._getSelectedEntries();
    const uniqueCount = entries.length;

    const activeCats = [];
    for (const e of entries) {
      if (!activeCats.includes(e.product.category)) activeCats.push(e.product.category);
    }
    const deptColorMap = resolveDepartmentRouteColors(activeCats);
    entries.forEach((e) => {
      e.routeColor = deptColorMap.get(e.product.category) || e.product.categoryColor;
    });

    const cartEntries = this._getCartEntries();
    const totalPieces = cartEntries.reduce((s, e) => s + e.quantity, 0);
    const totalEGP = cartEntries.reduce((s, e) => s + e.quantity * (e.product.priceEGP || 0), 0);
    this._updateTabCounts(totalPieces, uniqueCount, totalEGP);
    this.renderSelectionDrawer();

    if (uniqueCount === 0 && !(this.appMode === 'route' && this.routeModeCashierActive)) {
      if (this.viewMode === 'route') this.switchViewMode('select');
      this.activeRouteData = null;
      this.storeScene.clearWayfindingRoute();
      this.storeScene.updateSelectedItems([]);
      this.elMapRouteBanner.hidden = true;
      this._syncCashierButtonState();
      this._syncClearRoutesButtonState();
      this.renderCorridorLegend();
      return;
    }

    const shouldKeepLiveRoute =
      this.viewMode === 'route' || this.appMode === 'route' || this.routeModeCashierActive;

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
    this._syncClearRoutesButtonState();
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
    } else if (this.isMobileViewport() && this.mobileSheetState === 'full') {
      // In full sheet mode, step down to half so shopper sees both the live 3D route and ordered steps
      this.setMobileSheetState('half');
    } else {
      this._syncMobileSheetHeight();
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
    this._syncMobileSheetHeight();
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
      <span class="route-summary-label">
        <span class="route-summary-title">${uiIcon('route', 15)}<strong>مسار التسوق</strong></span>
        <bdi>${chainText}</bdi>
      </span>
      <span class="route-summary-metrics"><b>${formatNumber(r.stops.length)} محطات</b><i></i><b>${formatNumber(r.totalDistanceMeters)} م</b><i></i><b>${formatNumber(r.estimatedMinutes)} د مشي</b></span>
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
                  <article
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
                  <button type="button" class="route-step-focus" data-step-focus="${p.id}" aria-label="اعرض مكان ${p.nameAr}">
                    ${uiIcon('mapPin', 17)}<span>اعرض مكانه</span>
                  </button>
                </article>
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
        this.activeStepId = r.orderedItems[r.orderedItems.length - 1].product.id;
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
        if (!prodId) return;
        this.activeStepId = prodId;
        this.renderRouteTimeline();
      });
    });
    this.elOrderedTimeline.querySelectorAll('[data-step-focus]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const prod = PRODUCT_BY_ID[btn.getAttribute('data-step-focus')];
        if (!prod) return;
        this.activeStepId = prod.id;
        this.focusProductOnMap(prod);
        this.renderRouteTimeline();
      });
    });
  }

  focusProductOnMap(product) {
    if (!product) return;
    this._setActivePresetButton('');
    this.hideBayInspector();
    if (this.isMobileViewport()) {
      this.closeSelectionDrawer();
      this.setMobileSheetState('peek');
    }
    this.storeScene.flyToProduct(product, this._getSelectedEntries());
  }

  resetKioskSession() {
    this.selectedItems.clear();
    this.routeModeCashierActive = false;
    this.appMode = 'cart';
    this.activeTab = 'products';
    this._saveStoredPref(STORAGE_MODE_KEY, 'cart');
    this._syncModeUI();
    this.activeRouteData = null;
    this.activeStepId = null;
    this.searchQuery = '';
    this.activeCategory = 'all';
    this.elSearchInput.value = '';
    this.elClearSearch.hidden = true;
    this.hideBayInspector();

    this.floorView = 'F1';
    this._syncFloorViewButtons('F1');

    this.storeScene.focusedProduct = null;
    this.storeScene.setCashierHighlight(false);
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
    if (!skipFly && this.isMobileViewport() && this.mobileSheetState !== 'peek') {
      this.setMobileSheetState('peek');
    }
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
    const prevScrollLeft = this.elCategoryChips ? this.elCategoryChips.scrollLeft : 0;

    this.elCategoryChips.innerHTML = CATEGORIES
      .map((cat) => {
        const isActive = this.activeCategory === cat.id;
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
          </button>
        `;
      })
      .join('');

    this.elCategoryChips.scrollLeft = prevScrollLeft;

    this.elCategoryChips.querySelectorAll('[data-cat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this._suppressNextChipClick) return;
        this.activeCategory = btn.getAttribute('data-cat-id');
        this.renderCategories();
        this.renderCatalogList();
        const nextActiveBtn = this.elCategoryChips.querySelector(
          `[data-cat-id="${this.activeCategory}"]`
        );
        nextActiveBtn?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      });
    });

    requestAnimationFrame(() => this._updateCategoryScrollButtons());
  }

  _getFilteredCatalog() {
    const q = this.searchQuery.toLowerCase();
    return PRODUCT_CATALOG.filter((item) => {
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
    let items = this._getFilteredCatalog();
    let intro = '';
    if (this.activeTab === 'bestsellers') {
      items = PRODUCT_CATALOG.filter((product) => product.isBestSeller)
        .sort((a, b) => a.salesRank - b.salesRank)
        .slice(0, 12);
      intro = '<div class="discovery-heading compact-discovery-heading"><span class="discovery-heading-icon">' +
        uiIcon('star', 19) +
        '</span><div><h2>الأكثر مبيعاً</h2><p>المنتجات الأعلى طلباً في الدورين</p></div></div>';
    } else if (this.activeTab === 'deals') {
      items = PRODUCT_CATALOG.filter((product) => product.discountPercent > 0).slice(0, 12);
      intro = '<section class="deals-hero compact-deals-hero"><div><small>تخفيضات الفرع اليومية</small><h2>عروض فتح الله</h2></div><span class="deals-hero-badge">' +
        uiIcon('tag', 14) +
        '<span>خصم حتى 25%</span></span></section>';
    }

    if (!items.length) {
      this.elCatalogList.innerHTML = '<div class="market-empty-state"><span class="empty-illustration" aria-hidden="true">' +
        uiIcon('search', 30) +
        '</span><strong>لا توجد منتجات مطابقة</strong><p>جرّب البحث باسم آخر مثل: لبن، أرز، شاي، خلاط، أو فوط</p><button type="button" class="empty-action" data-reset-search>عرض كل المنتجات</button></div>';
      this.elCatalogList.querySelector('[data-reset-search]')?.addEventListener('click', () => {
        this.searchQuery = '';
        this.elSearchInput.value = '';
        this.elClearSearch.hidden = true;
        this.renderCatalogList();
      });
      return;
    }

    this.elCatalogList.innerHTML = intro + '<div class="product-grid">' +
      items.map((product) => this._renderProductCard(product, this.activeTab)).join('') + '</div>';
    this._bindProductGridActions();
  }

  _renderProductCard(product, variant = 'products') {
    const routeOnly = variant === 'route';
    const showCartControls = !routeOnly;
    const selected = this.selectedItems.has(product.id);
    let cornerBadge = '';
    if (variant === 'bestsellers') {
      cornerBadge = '<span class="product-ribbon best-ribbon">#' + formatNumber(product.salesRank) + '</span>';
    } else if (product.discountPercent) {
      cornerBadge = '<span class="product-ribbon deal-ribbon">خصم ' +
        formatNumber(product.discountPercent) + '%</span>';
    }

    let action = '';
    if (showCartControls && selected) {
      action = '<div class="qty-stepper product-card-stepper" data-stop-row="true">' +
        '<button type="button" class="btn-qty" data-qty-dec="' + product.id + '" aria-label="إنقاص كمية ' + product.nameAr + '">−</button>' +
        '<span class="qty-val">' + formatNumber(this.selectedItems.get(product.id) || 1) + '</span>' +
        '<button type="button" class="btn-qty" data-qty-inc="' + product.id + '" aria-label="زيادة كمية ' + product.nameAr + '">+</button></div>';
    } else if (showCartControls) {
      action = '<button type="button" class="product-card-add" data-add-cart="' + product.id +
        '" aria-label="إضافة ' + product.nameAr + ' إلى سلة التسوق">' +
        uiIcon('plus', 17) + '<span>أضف</span></button>';
    } else {
      action = '<button type="button" class="product-card-route ' + (selected ? 'is-selected' : '') +
        '" data-route-toggle="' + product.id + '" aria-label="' + (selected ? 'إزالة ' : 'إضافة ') +
        product.nameAr + (selected ? ' من المسار' : ' للمسار') + '">' +
        (selected ? uiIcon('check', 17) : uiIcon('plus', 17)) +
        '<span>' + (selected ? 'في المسار' : 'للمسار') + '</span></button>';
    }

    let pricing = '';
    if (showCartControls) {
      pricing =
        '<div class="product-card-pricing">' +
        '<strong class="product-price-current"><bdi>' +
        formatNumber(product.priceEGP) +
        ' <small>ج.م</small></bdi></strong>' +
        (product.discountPercent
          ? '<s class="product-price-old"><bdi>' + formatNumber(product.originalPrice) + ' ج.م</bdi></s>'
          : '') +
        '</div>';
    }
    const aisleCode = product.floor + ' · ممر ' + product.corridorSector;
    const shelfCode = 'صف ' + product.bayCode + ' · رف ' + formatNumber(product.shelfLevel);
    const routeLocation = routeOnly
      ? '<div class="product-card-location"><span class="product-aisle-pill"><bdi>' + aisleCode +
        '</bdi></span><small><bdi>' + shelfCode + '</bdi></small></div>'
      : '';
    const routeFocus = routeOnly
      ? '<button type="button" class="product-card-focus" data-peek-id="' + product.id +
        '" aria-label="اعرض مكان ' + product.nameAr + ' على الخريطة">' +
        uiIcon('mapPin', 16) + '<span>اعرض مكانه</span></button>'
      : '';
    const departmentTag = routeOnly
      ? ''
      : '<span class="product-department-chip">' + (product.categoryLabelAr || product.category) + '</span>';
    return (
      '<article class="product-card ' +
      (routeOnly ? 'is-route-mode ' : '') +
      (selected ? 'is-selected' : '') +
      '" style="--product-accent:' +
      product.categoryColor +
      '">' +
      '<div class="product-card-body">' +
      '<div class="product-card-top"><span class="product-card-art">' +
      renderProductVisualSVG(product, 58) +
      '</span>' +
      routeLocation +
      departmentTag +
      cornerBadge +
      '</div>' +
      '<div class="product-card-copy"><strong class="product-card-name">' +
      product.nameAr +
      '</strong><span class="product-card-unit">' +
      product.unitAr +
      '</span></div>' +
      '</div>' +
      '<div class="product-card-footer">' +
      pricing +
      '<div class="product-card-action">' +
      action +
      routeFocus +
      '</div>' +
      '</div>' +
      '</article>'
    );
  }

  _bindProductGridActions() {
    this.elCatalogList.querySelectorAll('[data-add-cart]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const productId = btn.getAttribute('data-add-cart');
        if (this.activeTab === 'bestsellers' || this.activeTab === 'deals') {
          this.addFromDiscovery(productId);
        } else {
          this.changeQuantity(productId, 1);
        }
      });
    });
    this.elCatalogList.querySelectorAll('[data-qty-inc]').forEach((btn) => {
      btn.addEventListener('click', () => this.changeQuantity(btn.getAttribute('data-qty-inc'), 1));
    });
    this.elCatalogList.querySelectorAll('[data-qty-dec]').forEach((btn) => {
      btn.addEventListener('click', () => this.changeQuantity(btn.getAttribute('data-qty-dec'), -1));
    });
    this.elCatalogList.querySelectorAll('[data-route-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const productId = btn.getAttribute('data-route-toggle');
        if (!this.selectedItems.has(productId) &&
          (this.activeTab === 'bestsellers' || this.activeTab === 'deals')) {
          this.addFromDiscovery(productId);
        } else {
          this.toggleItem(productId);
        }
      });
    });
    this.elCatalogList.querySelectorAll('[data-peek-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const product = PRODUCT_BY_ID[btn.getAttribute('data-peek-id')];
        if (product) this.focusProductOnMap(product);
      });
    });
  }

  _updateTabCounts(totalPieces, uniqueCount, totalEGP = 0) {
    if (this.elRouteTabCount) this.elRouteTabCount.textContent = formatNumber(uniqueCount);
    const visibleCount = totalPieces;
    if (this.elHeaderListCount) {
      const next = formatNumber(visibleCount);
      if (this.elHeaderListCount.textContent !== next) {
        this.elHeaderListCount.textContent = next;
        this.elHeaderListCount.classList.remove('count-bump');
        void this.elHeaderListCount.offsetWidth;
        this.elHeaderListCount.classList.add('count-bump');
      }
    }
    if (this.elHeaderListSummary) {
      this.elHeaderListSummary.textContent = formatNumber(totalEGP) + ' ج.م';
    }
    if (this.elMobileHeaderListCount) {
      this.elMobileHeaderListCount.textContent = formatNumber(visibleCount);
    }
    if (this.elMobileHeaderListSummary) {
      this.elMobileHeaderListSummary.textContent = formatNumber(totalEGP) + ' ج.م';
    }
    if (this.elSidePanel) {
      this.elSidePanel.classList.toggle('has-selected-items', visibleCount > 0);
      if (this.isMobileViewport()) this._syncMobileSheetHeight();
    }
    if (this.elPrimaryRouteBtnLabel) {
      this.elPrimaryRouteBtnLabel.textContent = visibleCount === 0
        ? 'اختر منتجاً لبدء المسار'
        : this.appMode === 'route'
          ? 'عرض أسرع مسار (' + formatNumber(uniqueCount) + ')'
          : 'عرض المسار وتأكيد القائمة (' + formatNumber(visibleCount) + ')';
    }
    if (this.elDrawerRouteCount) this.elDrawerRouteCount.textContent = formatNumber(uniqueCount);
  }

  renderSelectionDrawer() {
    if (!this.elDrawerItems) return;
    const entries = this._getCartEntries();
    const totalPieces = entries.reduce((sum, entry) => sum + entry.quantity, 0);
    const totalEGP = entries.reduce((sum, entry) => sum + entry.quantity * entry.product.priceEGP, 0);
    const totalSavings = entries.reduce(
      (sum, entry) => sum + entry.quantity * Math.max(0, entry.product.originalPrice - entry.product.priceEGP),
      0
    );
    const orderedEntries = entries;

    this.elDrawerTitle.textContent = 'سلة التسوق (' + formatNumber(totalPieces) + ')';
    this.elDrawerSubtitle.textContent = 'راجع المنتجات المختارة قبل عرض المسار';
    this.elDrawerSummary.innerHTML = '<div class="drawer-total-copy"><span>الإجمالي التقديري</span><strong>' + formatNumber(totalEGP) +
        ' ج.م</strong></div>' + (totalSavings > 0
          ? '<span class="drawer-savings-pill">' + uiIcon('tag', 14) + '<span>وفّرت ' + formatNumber(totalSavings) + ' ج.م</span></span>' : '');
    this.elBtnDrawerClearAll.hidden = entries.length === 0;
    this.elBtnDrawerShowRoute.disabled = entries.length === 0;
    this.elBtnShowEasyRoute.disabled = entries.length === 0;
    this.elBtnQuickSnapshotFromTray.disabled = entries.length === 0;
    this.elDrawerRouteLabel.textContent = 'عرض المسار وتأكيد القائمة';

    if (!orderedEntries.length) {
      this.elDrawerItems.innerHTML = '<div class="drawer-empty-state"><span class="drawer-empty-icon">' +
        uiIcon('cart', 30) +
        '</span><strong>السلة فارغة</strong><p>أضف المنتجات من القائمة لعرض المسار داخل الفرع</p></div>';
      return;
    }
    this.elDrawerItems.innerHTML = orderedEntries.map((entry) => {
      const product = entry.product;
      const location = product.floor + ' · ممر ' + product.corridorSector + ' · صف ' +
        product.bayCode + ' · رف ' + formatNumber(product.shelfLevel);
      return '<article class="drawer-item" data-drawer-fly="' + product.id + '">' +
        '<span class="drawer-item-art">' + renderProductVisualSVG(product, 48) + '</span>' +
        '<div class="drawer-item-copy"><strong>' + product.nameAr + '</strong><small><bdi>' + location + '</bdi></small>' +
        '<div class="drawer-item-meta-row"><span class="drawer-item-price">' + formatNumber(product.priceEGP * entry.quantity) + ' ج.م</span>' +
        '<button type="button" class="drawer-locate-btn" data-drawer-locate="' + product.id + '" aria-label="اعرض مكان ' + product.nameAr + '">' +
        uiIcon('mapPin', 13) + '<span>اعرض مكانه</span></button></div>' +
        '</div>' +
        '<div class="qty-stepper drawer-qty-stepper" data-stop-row="true">' +
          '<button type="button" class="btn-qty" data-drawer-dec="' + product.id + '" aria-label="إنقاص الكمية">−</button>' +
          '<span class="qty-val">' + formatNumber(entry.quantity) + '</span>' +
          '<button type="button" class="btn-qty" data-drawer-inc="' + product.id + '" aria-label="زيادة الكمية">+</button></div>' +
        '<button type="button" class="drawer-remove-button" data-drawer-remove="' + product.id +
        '" aria-label="إزالة المنتج">×</button></article>';
    }).join('');

    this.elDrawerItems.querySelectorAll('[data-drawer-locate]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const product = PRODUCT_BY_ID[btn.getAttribute('data-drawer-locate')];
        if (product) this.focusProductOnMap(product);
      });
    });

    this.elDrawerItems.querySelectorAll('[data-drawer-fly]').forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        const product = PRODUCT_BY_ID[row.getAttribute('data-drawer-fly')];
        if (product) this.focusProductOnMap(product);
      });
    });
    this.elDrawerItems.querySelectorAll('[data-drawer-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedItems.delete(btn.getAttribute('data-drawer-remove'));
        this._afterSelectionMutated();
      });
    });
    this.elDrawerItems.querySelectorAll('[data-drawer-inc]').forEach((btn) => {
      btn.addEventListener('click', () => this.changeQuantity(btn.getAttribute('data-drawer-inc'), 1));
    });
    this.elDrawerItems.querySelectorAll('[data-drawer-dec]').forEach((btn) => {
      btn.addEventListener('click', () => this.changeQuantity(btn.getAttribute('data-drawer-dec'), -1));
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.fathallaApp = new FathallaKioskApp();
});
