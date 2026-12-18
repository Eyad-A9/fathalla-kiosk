/**
 * Fathalla Market Kiosk — "صورة المسار النهائي وفاتورة المواقع" Modal
 *
 * Features:
 *   - Prominently renders the high-resolution offline 2D schematic route blueprint PNG (1080×1920+)
 *   - "📸 وضع التصوير بالكاميرا" (Fullscreen, max-contrast, clutter-free snapshot mode for mobile camera photos)
 *   - "⬇️ تحميل الصورة (PNG)" (Instant client-side PNG download)
 *   - "🖨️ طباعة" (Print-friendly output)
 *   - Defaults to Light High-Contrast export style for glare-free photos (with optional Dark export switch)
 *   - Adapts cleanly to Cart Mode (shows qty & EGP total) vs Route-Only Mode (pure wayfinding, no prices)
 */

import { generateRouteBlueprintImage } from '../utils/routeImageExporter.js';

export class ReceiptModal {
  constructor({ modalEl, onResetKiosk, onFocusItem3D }) {
    this.modalEl = modalEl;
    this.onResetKiosk = onResetKiosk;
    this.onFocusItem3D = onFocusItem3D;

    this.timerInterval = null;
    this.autoResetSeconds = 75;
    this.remainingSeconds = 75;
    this.timerPaused = false;
    this.isOpen = false;
    this.isCameraFullscreen = false;

    this.currentRouteData = null;
    this.currentImageStyle = 'light'; // Default light high-contrast even in Dark Mode!
    this.latestExport = null;
    this.currentListId = '';
    this.currentTimestamp = null;
  }

  async open({ routeData }) {
    if (!routeData || !routeData.orderedItems?.length) return;

    this.isOpen = true;
    this.isCameraFullscreen = false;
    this.currentRouteData = routeData;
    this.currentImageStyle = 'light';
    this.currentTimestamp = new Date();
    this.currentListId = `FM-${String(this.currentTimestamp.getHours()).padStart(2, '0')}${String(
      this.currentTimestamp.getMinutes()
    ).padStart(2, '0')}-${100 + ((routeData.orderedItems.length * 37) % 899)}`;

    const isCartMode = routeData.appMode === 'cart';
    const modalTitle = isCartMode
      ? 'صورة مسار التسوق وفاتورة المواقع'
      : 'صورة المسار النهائي (بدون إنترنت)';

    this.modalEl.innerHTML = `
      <div class="receipt-backdrop no-print" data-close-receipt="true"></div>

      <div class="receipt-dialog" role="dialog" aria-modal="true" aria-labelledby="receiptTitle">
        <!-- Top Header -->
        <div class="receipt-topbar no-print">
          <div class="receipt-notice-tag">
            <span>📸</span>
            <span id="receiptTitle">${modalTitle}</span>
          </div>

          <div class="receipt-topbar-controls">
            <div class="img-style-toggle" role="group" aria-label="نمط الصورة">
              <button type="button" class="btn-img-style is-active" data-img-style="light">
                ☀️ فاتح للتصوير
              </button>
              <button type="button" class="btn-img-style" data-img-style="dark">
                🌙 داكن
              </button>
            </div>

            <button type="button" class="btn-icon-close" data-close-receipt="true" aria-label="إغلاق">
              ✕
            </button>
          </div>
        </div>

        <!-- Quick Summary Strip -->
        <div class="receipt-summary-strip no-print">
          <div class="summary-chips">
            <span class="sum-pill">📍 ${routeData.stops.length} محطات (${routeData.orderedItems.length} صنف)</span>
            <span class="sum-pill">🚶 ~${routeData.totalDistanceMeters} متر (${routeData.estimatedMinutes} دقائق)</span>
            ${
              routeData.requiresF2
                ? `<span class="sum-pill sum-pill-f2">🏢 يشمل صعود للدور التاني (F2)</span>`
                : `<span class="sum-pill">🏢 الدور الأرضي (F1)</span>`
            }
            ${
              isCartMode
                ? `<span class="sum-pill sum-pill-price">💰 الإجمالي التقديري: ${routeData.estimatedTotalEGP.toLocaleString(
                    'ar-EG'
                  )} ج.م</span>`
                : ''
            }
          </div>
          <span class="offline-hint-tag">صوّر الخريطة بموبايلك للتنقل بدون إنترنت</span>
        </div>

        <!-- High-Resolution Generated 2D Blueprint Route Image Preview -->
        <div class="receipt-blueprint-stage" id="printableReceipt">
          <div class="blueprint-loading" id="blueprintLoading">جارٍ تجهيز صورة المسار عالية الدقة...</div>
          <img
            id="routeBlueprintImg"
            class="route-blueprint-img"
            alt="خريطة مسار التسوق الأسرع في فتح الله ماركت"
            hidden
          />
        </div>

        <!-- Action Toolbar & Auto-Reset Timer -->
        <div class="receipt-actions-bar no-print">
          <div class="auto-reset-strip" id="autoResetStrip">
            <div class="timer-status">
              <span class="timer-dot" id="timerDot"></span>
              <span id="timerText">تجهيز الشاشة لعميل جديد تلقائياً خلال <strong>75</strong> ثانية</span>
            </div>
            <button type="button" class="btn-timer-toggle" id="btnToggleTimer">
              ⏸ إيقاف المؤقت
            </button>
          </div>

          <div class="receipt-btn-row">
            <button type="button" class="btn-kiosk btn-camera-mode" id="btnCameraSnapshotMode">
              📸 وضع التصوير بالكاميرا
            </button>
            <button type="button" class="btn-kiosk btn-download-png" id="btnDownloadRoutePng">
              ⬇️ تحميل الصورة (PNG)
            </button>
            <button type="button" class="btn-kiosk btn-print-receipt" id="btnPrintReceipt">
              🖨️ طباعة
            </button>
            <button type="button" class="btn-kiosk btn-map-preview" data-close-receipt="true">
              🗺️ الخريطة 3D
            </button>
            <button type="button" class="btn-kiosk btn-reset-kiosk" id="btnResetKiosk">
              🔄 عميل جديد
            </button>
          </div>
        </div>
      </div>

      <!-- ==================== FULLSCREEN CLUTTER-FREE CAMERA SNAPSHOT OVERLAY ==================== -->
      <div class="camera-fullscreen-overlay no-print" id="cameraFullscreenOverlay" hidden>
        <div class="camera-overlay-topbar">
          <span class="camera-overlay-badge">📸 وجّه كاميرا الموبايل لتصوير المسار بالكامل (يعمل بدون إنترنت)</span>
          <button type="button" class="btn-exit-camera" id="btnExitCameraMode">
            ✕ إغلاق وضع التصوير
          </button>
        </div>
        <div class="camera-overlay-img-wrap">
          <img id="cameraFullscreenImg" alt="صورة المسار النهائي للتصوير" />
        </div>
      </div>
    `;

    this.modalEl.classList.add('is-open');
    this.modalEl.setAttribute('aria-hidden', 'false');

    this._bindModalEvents();
    this._startAutoResetTimer();
    await this._renderBlueprintImage('light');
  }

  async _renderBlueprintImage(style) {
    if (!this.currentRouteData) return;
    this.currentImageStyle = style;

    this.modalEl.querySelectorAll('[data-img-style]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-img-style') === style);
    });

    const loadingEl = this.modalEl.querySelector('#blueprintLoading');
    const imgEl = this.modalEl.querySelector('#routeBlueprintImg');
    const camImgEl = this.modalEl.querySelector('#cameraFullscreenImg');

    if (loadingEl) loadingEl.hidden = false;

    const exported = await generateRouteBlueprintImage(this.currentRouteData, {
      style,
      listId: this.currentListId,
      timestamp: this.currentTimestamp,
    });
    this.latestExport = exported;

    if (imgEl) {
      imgEl.src = exported.dataUrl;
      imgEl.hidden = false;
    }
    if (camImgEl) {
      camImgEl.src = exported.dataUrl;
    }
    if (loadingEl) loadingEl.hidden = true;
  }

  toggleCameraFullscreen(forceState) {
    const nextState = typeof forceState === 'boolean' ? forceState : !this.isCameraFullscreen;
    this.isCameraFullscreen = nextState;
    const overlay = this.modalEl.querySelector('#cameraFullscreenOverlay');
    if (!overlay) return;

    overlay.hidden = !nextState;
    if (nextState) {
      // Pause auto-reset while shopper is taking a photo!
      this.timerPaused = true;
      this._updateTimerUI();
    }
  }

  downloadPNG() {
    if (!this.latestExport?.dataUrl) return;
    const link = document.createElement('a');
    link.download = `fathalla-route-${this.currentListId}.png`;
    link.href = this.latestExport.dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  close() {
    this._stopAutoResetTimer();
    this.isOpen = false;
    this.isCameraFullscreen = false;
    this.modalEl.classList.remove('is-open');
    this.modalEl.setAttribute('aria-hidden', 'true');
  }

  _bindModalEvents() {
    this.modalEl.querySelectorAll('[data-close-receipt="true"]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    this.modalEl.querySelectorAll('[data-img-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextStyle = btn.getAttribute('data-img-style') || 'light';
        this._renderBlueprintImage(nextStyle);
      });
    });

    this.modalEl.querySelector('#btnCameraSnapshotMode')?.addEventListener('click', () => {
      this.toggleCameraFullscreen(true);
    });

    this.modalEl.querySelector('#btnExitCameraMode')?.addEventListener('click', () => {
      this.toggleCameraFullscreen(false);
    });

    this.modalEl.querySelector('#cameraFullscreenOverlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'cameraFullscreenOverlay') {
        this.toggleCameraFullscreen(false);
      }
    });

    this.modalEl.querySelector('#btnDownloadRoutePng')?.addEventListener('click', () => {
      this.downloadPNG();
    });

    this.modalEl.querySelector('#btnPrintReceipt')?.addEventListener('click', () => {
      this.timerPaused = true;
      this._updateTimerUI();
      window.print();
    });

    this.modalEl.querySelector('#btnResetKiosk')?.addEventListener('click', () => {
      this.close();
      if (this.onResetKiosk) this.onResetKiosk();
    });

    this.modalEl.querySelector('#btnToggleTimer')?.addEventListener('click', () => {
      this.timerPaused = !this.timerPaused;
      if (!this.timerPaused) this.remainingSeconds = this.autoResetSeconds;
      this._updateTimerUI();
    });
  }

  _startAutoResetTimer() {
    this._stopAutoResetTimer();
    this.timerPaused = false;
    this.remainingSeconds = this.autoResetSeconds;
    this._updateTimerUI();

    this.timerInterval = window.setInterval(() => {
      if (this.timerPaused || !this.isOpen) return;
      this.remainingSeconds -= 1;
      if (this.remainingSeconds <= 0) {
        this.close();
        if (this.onResetKiosk) this.onResetKiosk();
        return;
      }
      this._updateTimerUI();
    }, 1000);
  }

  _stopAutoResetTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  _updateTimerUI() {
    const timerText = this.modalEl.querySelector('#timerText');
    const timerDot = this.modalEl.querySelector('#timerDot');
    const btnToggle = this.modalEl.querySelector('#btnToggleTimer');
    const strip = this.modalEl.querySelector('#autoResetStrip');
    if (!timerText || !btnToggle) return;

    if (this.timerPaused) {
      timerText.innerHTML = 'تم إيقاف الإعادة التلقائية مؤقتاً — <strong>خذ وقتك في التصوير</strong>';
      btnToggle.textContent = '▶️ تشغيل المؤقت';
      timerDot?.classList.add('paused');
      strip?.classList.add('is-paused');
    } else {
      timerText.innerHTML = `تجهيز الشاشة لعميل جديد تلقائياً خلال <strong>${this.remainingSeconds}</strong> ثانية`;
      btnToggle.textContent = '⏸ إيقاف المؤقت';
      timerDot?.classList.remove('paused');
      strip?.classList.remove('is-paused');
    }
  }
}
