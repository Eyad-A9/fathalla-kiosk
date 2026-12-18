/**
 * Fathalla Market 3D Wayfinding Kiosk — Simplified Pure-Wayfinding Controller
 *
 * Designed for frictionless entrance directions:
 *   1. Shopper types/taps the items they plan to buy (1-tap toggle, zero quantity/price clutter).
 *   2. Clicks "اعرض أسهل مسار بالترتيب".
 *   3. 3D map stays front-and-center showing the glowing floor route from Entrance -> Ordered Stops -> Checkout,
 *      while the right panel turns into a clear step-by-step walking checklist!
 */

import { CATEGORIES, BAY_REGISTRY } from './data/storeLayout.js';
import { PRODUCT_CATALOG, PRODUCT_BY_ID } from './data/catalog.js';
import { buildOptimalShoppingRoute } from './three/PathPlanner.js';
import { StoreScene } from './three/StoreScene.js';
import { ReceiptModal } from './ui/ReceiptModal.js';

class FathallaKioskApp {
  constructor() {
    this.searchQuery = '';
    this.activeCategory = 'all';
    // Pure set of selected product IDs (no quantities needed!)
    this.selectedIds = new Set(['prod-01', 'prod-15', 'prod-23']);
    this.activeRouteData = null;
    this.viewMode = 'select'; // 'select' | 'route'
    this.activeStepId = null;
    this.selectedBayCode = null;

    this._cacheDOM();
    this._init3DScene();
    this._initReceiptModal();
    this._bindUIEvents();

    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  _cacheDOM() {
    // Views
    this.elSelectionView = document.getElementById('selectionView');
    this.elRouteStepsView = document.getElementById('routeStepsView');

    // Selection View Elements
    this.elSearchInput = document.getElementById('kioskSearchInput');
    this.elClearSearch = document.getElementById('btnClearSearch');
    this.elCategoryChips = document.getElementById('categoryChipsBar');
    this.elCatalogList = document.getElementById('catalogItemsList');
    this.elSelectedCount = document.getElementById('selectedCountNum');
    this.elSelectedChips = document.getElementById('selectedChipsContainer');
    this.elBtnClearAll = document.getElementById('btnClearAll');
    this.elBtnShowEasyRoute = document.getElementById('btnShowEasyRoute');

    // Route View Elements
    this.elRouteMetaSubtitle = document.getElementById('routeMetaSubtitle');
    this.elOrderedTimeline = document.getElementById('orderedStepsTimeline');
    this.elBtnEditSelection = document.getElementById('btnEditSelection');
    this.elBtnFullRouteOverview = document.getElementById('btnFullRouteOverview');
    this.elBtnOpenPrintModal = document.getElementById('btnOpenPrintModal');
    this.elBtnNewShopper = document.getElementById('btnNewShopper');

    // 3D Stage & Overlays
    this.elCanvasHost = document.getElementById('threeCanvasHost');
    this.elOverlayHost = document.getElementById('threeLabelsOverlay');
    this.elBayInspector = document.getElementById('bayInspectorCard');
    this.elMapRouteBanner = document.getElementById('mapRouteStatusBanner');
    this.elReceiptModal = document.getElementById('locationReceiptModal');
  }

  _init3DScene() {
    this.storeScene = new StoreScene({
      container: this.elCanvasHost,
      overlayContainer: this.elOverlayHost,
      onBaySelect: (bayCode) => this.handleBayTapFrom3D(bayCode),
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
    // Search input + press Enter to quickly add the top match!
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
          this.selectedIds.add(matches[0].id);
          this.searchQuery = '';
          this.elSearchInput.value = '';
          this.elClearSearch.hidden = true;
          this.renderCatalogList();
          this.syncSelectionAnd3D();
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

    this.elBtnClearAll.addEventListener('click', () => {
      this.selectedIds.clear();
      this.activeRouteData = null;
      this.storeScene.focusedProduct = null;
      this.storeScene.clearWayfindingRoute();
      this.renderCatalogList();
      this.syncSelectionAnd3D();
    });

    // Primary CTA: "اعرض أسهل مسار بالترتيب"
    this.elBtnShowEasyRoute.addEventListener('click', () => {
      this.showOrderedWayfindingRoute();
    });

    // Route View Buttons
    this.elBtnEditSelection.addEventListener('click', () => {
      this.switchViewMode('select');
    });

    this.elBtnFullRouteOverview.addEventListener('click', () => {
      this.activeStepId = null;
      this.storeScene.focusedProduct = null;
      if (this.activeRouteData) {
        this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      }
      this.storeScene.flyToPreset('overview');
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

    // Camera Presets Toolbar
    document.querySelectorAll('[data-cam-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.getAttribute('data-cam-preset');
        this._setActivePresetButton(presetId);
        this.hideBayInspector();
        this.storeScene.flyToPreset(presetId);
      });
    });

    // Touch Zoom (+ / -)
    document.getElementById('btnZoomIn')?.addEventListener('click', () => {
      this.storeScene.zoomStep(1);
    });
    document.getElementById('btnZoomOut')?.addEventListener('click', () => {
      this.storeScene.zoomStep(-1);
    });
  }

  _setActivePresetButton(presetId) {
    document.querySelectorAll('[data-cam-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-cam-preset') === presetId);
    });
  }

  // ==================== SELECTION & ROUTE FLOW ====================

  toggleItem(productId) {
    if (!PRODUCT_BY_ID[productId]) return;
    if (this.selectedIds.has(productId)) {
      this.selectedIds.delete(productId);
    } else {
      this.selectedIds.add(productId);
    }

    this.renderCatalogList();
    this.syncSelectionAnd3D();
    if (this.selectedBayCode) {
      this.handleBayTapFrom3D(this.selectedBayCode, { skipFly: true });
    }
  }

  _getSelectedEntries() {
    const list = [];
    for (const id of this.selectedIds) {
      const product = PRODUCT_BY_ID[id];
      if (product) list.push({ product, quantity: 1 });
    }
    return list;
  }

  syncSelectionAnd3D() {
    const entries = this._getSelectedEntries();
    const count = entries.length;

    this.elSelectedCount.textContent = String(count);
    this.elBtnClearAll.hidden = count === 0;
    this.elBtnShowEasyRoute.disabled = count === 0;

    // Render compact selected chips tray
    if (count === 0) {
      this.elSelectedChips.innerHTML = `<div class="tray-empty-hint">اضغط على الأصناف بالأعلى لإضافتها هنا ثم ارسم المسار</div>`;
      this.activeRouteData = null;
      this.storeScene.clearWayfindingRoute();
      this.storeScene.updateSelectedItems([]);
      this.elMapRouteBanner.hidden = true;
      return;
    }

    this.elSelectedChips.innerHTML = entries
      .map(
        ({ product }) => `
        <div class="sel-chip" data-chip-fly="${product.id}">
          <span class="sel-chip-txt">${product.icon} ${product.nameAr}</span>
          <button type="button" class="sel-chip-remove" data-chip-del="${product.id}" aria-label="حذف">✕</button>
        </div>
      `
      )
      .join('');

    this.elSelectedChips.querySelectorAll('[data-chip-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleItem(btn.getAttribute('data-chip-del'));
      });
    });

    this.elSelectedChips.querySelectorAll('[data-chip-fly]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prod = PRODUCT_BY_ID[chip.getAttribute('data-chip-fly')];
        if (prod) this.focusProductOnMap(prod);
      });
    });

    if (this.viewMode === 'route') {
      this.activeRouteData = buildOptimalShoppingRoute(entries);
      this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
      this.storeScene.drawWayfindingRoute(this.activeRouteData);
      this.renderRouteTimeline();
      this._updateMapRouteBanner();
    } else {
      this.storeScene.updateSelectedItems(entries);
    }
  }

  showOrderedWayfindingRoute() {
    const entries = this._getSelectedEntries();
    if (entries.length === 0) return;

    this.hideBayInspector();
    this.activeStepId = null;
    this.activeRouteData = buildOptimalShoppingRoute(entries);

    // Draw glowing floor path in 3D from Entrance -> Ordered Stops -> Checkout (NO modal blocking the map!)
    this.storeScene.focusedProduct = null;
    this.storeScene.updateSelectedItems(this.activeRouteData.orderedItems);
    this.storeScene.drawWayfindingRoute(this.activeRouteData);
    this.storeScene.flyToPreset('overview');
    this._setActivePresetButton('overview');

    this.switchViewMode('route');
    this.renderRouteTimeline();
    this._updateMapRouteBanner();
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
    const corrChain = this.activeRouteData.corridorGroups.map((g) => g.nameAr).join(' ← ');
    this.elMapRouteBanner.innerHTML = `
      <span class="banner-pulse"></span>
      <span>أسهل مسار: <strong>المدخل ← ${corrChain} ← الكاشير</strong> (${this.activeRouteData.orderedItems.length} أصناف بالترتيب)</span>
    `;
    this.elMapRouteBanner.hidden = false;
  }

  renderRouteTimeline() {
    if (!this.activeRouteData) return;
    const { orderedItems, estimatedMinutes, totalDistanceMeters } = this.activeRouteData;

    this.elRouteMetaSubtitle.textContent = `${orderedItems.length} مشتريات بالترتيب · مسافة ~${totalDistanceMeters} متر (${estimatedMinutes} دقائق) حتى الكاشير`;

    const stepsHtml = orderedItems
      .map((entry, idx) => {
        const p = entry.product;
        const stepOrder = idx + 1;
        const isActive = this.activeStepId === p.id;
        return `
          <button
            type="button"
            class="timeline-step-card ${isActive ? 'is-focused' : ''}"
            data-step-prod="${p.id}"
          >
            <div class="step-num-badge">${stepOrder}</div>
            <div class="step-card-info">
              <div class="step-prod-title">${p.icon} ${p.nameAr}</div>
              <div class="step-loc-row">
                <span class="step-aisle-pill" style="--c-col:${p.categoryColor}">${p.locationLabelAr}</span>
                <span class="step-shelf-txt">${p.shelfLabelAr}</span>
              </div>
            </div>
            <span class="step-zoom-hint">عرض الرف ◀</span>
          </button>
        `;
      })
      .join('');

    this.elOrderedTimeline.innerHTML = `
      <button type="button" class="timeline-endpoint start" id="btnStepEntrance">
        <span class="endpoint-icon">🚪</span>
        <div>
          <strong>نقطة البداية: المدخل الرئيسي</strong>
          <small>ادخل واتبع المسار الأخضر المضيء على الأرض</small>
        </div>
      </button>

      <div class="timeline-connector-list">
        ${stepsHtml}
      </div>

      <button type="button" class="timeline-endpoint finish" id="btnStepCheckout">
        <span class="endpoint-icon">💳</span>
        <div>
          <strong>النهاية: التوجه إلى الكاشير</strong>
          <small>بعد جمع آخر صنف، المسار ينتهي مباشرة عند الكاشير</small>
        </div>
      </button>
    `;

    this.elOrderedTimeline.querySelector('#btnStepEntrance')?.addEventListener('click', () => {
      this.activeStepId = null;
      this.storeScene.flyToPreset('entrance');
      this._setActivePresetButton('entrance');
      this.renderRouteTimeline();
    });

    this.elOrderedTimeline.querySelector('#btnStepCheckout')?.addEventListener('click', () => {
      this.activeStepId = null;
      this.storeScene.flyToPreset('checkout');
      this._setActivePresetButton('checkout');
      this.renderRouteTimeline();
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
    this.selectedIds.clear();
    this.activeRouteData = null;
    this.activeStepId = null;
    this.searchQuery = '';
    this.activeCategory = 'all';
    this.elSearchInput.value = '';
    this.elClearSearch.hidden = true;
    this.hideBayInspector();

    this.storeScene.focusedProduct = null;
    this.storeScene.clearWayfindingRoute();
    this.storeScene.flyToPreset('reset');
    this._setActivePresetButton('reset');

    this.switchViewMode('select');
    this.renderCategories();
    this.renderCatalogList();
    this.syncSelectionAnd3D();
  }

  // ==================== 3D RACK TAP INSPECTOR ====================

  handleBayTapFrom3D(bayCode, { skipFly = false } = {}) {
    const bay = BAY_REGISTRY[bayCode];
    if (!bay) return;
    this.selectedBayCode = bayCode;

    const bayProducts = PRODUCT_CATALOG.filter((p) => p.bayCode === bayCode);
    if (!skipFly && bayProducts.length > 0) {
      this.focusProductOnMap(bayProducts[0]);
    }

    const itemsHtml =
      bayProducts.length > 0
        ? bayProducts
            .map((p) => {
              const isSel = this.selectedIds.has(p.id);
              return `
              <div class="inspector-prod-row">
                <div class="inspector-prod-meta">
                  <span>${p.icon}</span>
                  <div>
                    <strong>${p.nameAr}</strong>
                    <small>${p.shelfLabelAr}</small>
                  </div>
                </div>
                <button type="button" class="btn-inspector-add ${isSel ? 'in-cart' : ''}" data-insp-toggle="${p.id}">
                  ${isSel ? '✓ مختار' : '+ اختر'}
                </button>
              </div>
            `;
            })
            .join('')
        : `<div class="inspector-empty">قسم <strong>${bay.zoneAr}</strong> (${bay.labelAr})</div>`;

    this.elBayInspector.innerHTML = `
      <div class="inspector-head">
        <div>
          <span class="inspector-code">${bay.labelAr}</span>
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
    if (this.elBayInspector) this.elBayInspector.hidden = true;
  }

  // ==================== SIMPLE RIGHT PANEL RENDERERS ====================

  renderCategories() {
    this.elCategoryChips.innerHTML = CATEGORIES.map((cat) => {
      const isActive = this.activeCategory === cat.id;
      return `
        <button
          type="button"
          class="cat-chip ${isActive ? 'is-active' : ''}"
          data-cat-id="${cat.id}"
          style="--chip-accent: ${cat.color}; --chip-bg: ${cat.bgLight}"
        >
          <span>${cat.icon}</span>
          <span>${cat.labelAr}</span>
        </button>
      `;
    }).join('');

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
      if (this.activeCategory !== 'all' && item.category !== this.activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.bayCode.toLowerCase().includes(q) ||
        item.locationLabelAr.toLowerCase().includes(q)
      );
    });

    // Show popular everyday items first when browsing "الكل" so users find staples immediately
    if (this.activeCategory === 'all' && !q) {
      filtered.sort((a, b) => Number(b.popular) - Number(a.popular));
    }
    return filtered;
  }

  renderCatalogList() {
    const items = this._getFilteredCatalog();

    if (items.length === 0) {
      this.elCatalogList.innerHTML = `
        <div class="empty-catalog-state">
          <div class="empty-emoji">🔍</div>
          <strong>لا يوجد صنف بهذا الاسم</strong>
          <p>جرّب كتابة كلمة أبسط مثل: لبن، عيش، أرز، تونة، أريال، مانجو</p>
        </div>
      `;
      return;
    }

    this.elCatalogList.innerHTML = items
      .map((item) => {
        const isSelected = this.selectedIds.has(item.id);
        return `
          <div
            class="simple-item-row ${isSelected ? 'is-selected' : ''}"
            data-row-toggle="${item.id}"
            role="button"
            tabindex="0"
          >
            <div class="item-row-main">
              <span class="item-emoji" style="background:${item.categoryBg}">${item.icon}</span>
              <div class="item-texts">
                <div class="item-name">${item.nameAr}</div>
                <div class="item-aisle-hint">${item.locationLabelAr} · ${item.shelfLabelAr}</div>
              </div>
            </div>

            <div class="item-row-actions">
              <button
                type="button"
                class="btn-peek-shelf"
                data-peek-id="${item.id}"
                title="شاهد مكان الرف على الخريطة"
                aria-label="مكان الرف"
              >
                📍
              </button>
              <span class="item-check-pill ${isSelected ? 'checked' : ''}">
                ${isSelected ? '✓ مضاف' : '+ اختر'}
              </span>
            </div>
          </div>
        `;
      })
      .join('');

    // Whole row is a single-tap toggle!
    this.elCatalogList.querySelectorAll('[data-row-toggle]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-peek-id]')) return;
        this.toggleItem(row.getAttribute('data-row-toggle'));
      });
    });

    // Optional pin button previews the 3D shelf without toggling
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
