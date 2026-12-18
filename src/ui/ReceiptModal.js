/**
 * Fathalla Market Kiosk — "ورقة خط السير والمواقع" (Simplified Wayfinding Route Slip Modal)
 *
 * Pure wayfinding guide (no quantities, no prices):
 *   - Shows ordered walking checklist from Entrance -> Stops 1..N -> Checkout
 *   - Exact aisle/bay/shelf location badges
 *   - Scannable QR code to carry the path on mobile + Print & Reset buttons
 */

import { renderQRToCanvas } from '../utils/qrGenerator.js';

export class ReceiptModal {
  constructor({ modalEl, onResetKiosk, onFocusItem3D }) {
    this.modalEl = modalEl;
    this.onResetKiosk = onResetKiosk;
    this.onFocusItem3D = onFocusItem3D;

    this.timerInterval = null;
    this.autoResetSeconds = 60;
    this.remainingSeconds = 60;
    this.timerPaused = false;
    this.isOpen = false;
  }

  open({ routeData }) {
    this.isOpen = true;
    const now = new Date();
    const listId = `FM-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}-${100 + ((routeData.orderedItems.length * 37) % 899)}`;

    const timeStr = now.toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const stepsHtml = routeData.orderedItems
      .map(
        (entry, idx) => `
        <div class="receipt-item-row">
          <div class="receipt-item-main">
            <span class="receipt-stop-circle">${idx + 1}</span>
            <div class="receipt-item-info">
              <div class="receipt-item-name">${entry.product.icon} ${entry.product.nameAr}</div>
              <div class="receipt-item-sub">${entry.product.zoneAr}</div>
            </div>
          </div>
          <div class="receipt-item-loc">
            <span class="loc-badge-exact">${entry.product.receiptBadgeAr}</span>
            <span class="loc-shelf-sub">${entry.product.shelfLabelAr}</span>
          </div>
        </div>
      `
      )
      .join('');

    this.modalEl.innerHTML = `
      <div class="receipt-backdrop" data-close-receipt="true"></div>
      <div class="receipt-dialog" role="dialog" aria-modal="true" aria-labelledby="receiptTitle">
        <div class="receipt-topbar no-print">
          <div class="receipt-notice-tag">
            <span>🧭</span>
            <span>ورقة خط السير ومواقع الرفوف بالترتيب</span>
          </div>
          <button type="button" class="btn-icon-close" data-close-receipt="true" aria-label="إغلاق">
            ✕
          </button>
        </div>

        <div class="receipt-paper" id="printableReceipt">
          <header class="receipt-header">
            <div class="receipt-brand-row">
              <div class="receipt-logo-mark">فتح الله</div>
              <div>
                <h2 id="receiptTitle" class="receipt-title">دليل مسار المشتريات بالترتيب</h2>
                <p class="receipt-branch">فتح الله ماركت - فرع تجريبي · الوقت: ${timeStr}</p>
              </div>
            </div>

            <div class="receipt-walk-banner">
              <span>🚶 الترتيب الأسهل: <strong>المدخل ← ${routeData.corridorGroups
                .map((g) => g.nameAr)
                .join(' ← ')} ← الكاشير</strong></span>
              <span>(${routeData.orderedItems.length} أصناف · ~${routeData.estimatedMinutes} دقائق مشي)</span>
            </div>
          </header>

          <section class="receipt-steps-box">
            <div class="receipt-endpoint-row start">🚪 البداية: المدخل الرئيسي</div>
            ${stepsHtml}
            <div class="receipt-endpoint-row finish">💳 النهاية: التوجه إلى الكاشير والمحاسبة</div>
          </section>

          <footer class="receipt-qr-footer">
            <div class="qr-canvas-wrap">
              <canvas id="receiptQrCanvas" width="136" height="136"></canvas>
            </div>
            <div class="qr-instructions">
              <strong>افتح خط السير على موبايلك</strong>
              <p>امسح كود QR لاصطحاب ترتيب الممرات والرفوف معك أثناء المشي داخل السوبر ماركت.</p>
              <div class="qr-code-id" dir="ltr">PATH: ${listId} · ${routeData.stops
      .map((s) => s.bayCode)
      .join(' → ')} → CHECKOUT</div>
            </div>
          </footer>
        </div>

        <div class="receipt-actions-bar no-print">
          <div class="auto-reset-strip" id="autoResetStrip">
            <div class="timer-status">
              <span class="timer-dot" id="timerDot"></span>
              <span id="timerText">تجهيز الشاشة لعميل جديد تلقائياً خلال <strong>60</strong> ثانية</span>
            </div>
            <button type="button" class="btn-timer-toggle" id="btnToggleTimer">
              ⏸ إيقاف المؤقت (وضع التجربة)
            </button>
          </div>

          <div class="receipt-btn-row">
            <button type="button" class="btn-kiosk btn-map-preview" data-close-receipt="true">
              🗺️ العودة للخريطة
            </button>
            <button type="button" class="btn-kiosk btn-print-receipt" id="btnPrintReceipt">
              🖨️ طباعة الورقة
            </button>
            <button type="button" class="btn-kiosk btn-reset-kiosk" id="btnResetKiosk">
              🔄 قائمة جديدة
            </button>
          </div>
        </div>
      </div>
    `;

    this.modalEl.classList.add('is-open');
    this.modalEl.setAttribute('aria-hidden', 'false');

    const qrCanvas = this.modalEl.querySelector('#receiptQrCanvas');
    if (qrCanvas) {
      const qrPayload = `FATHALLA|${listId}|STOPS:${routeData.stops
        .map((s) => `${s.stopNumber}:${s.bayCode}`)
        .join(',')}|END:CHECKOUT`;
      renderQRToCanvas(qrCanvas, qrPayload, { size: 136 });
    }

    this._bindModalEvents();
    this._startAutoResetTimer();
  }

  close() {
    this._stopAutoResetTimer();
    this.isOpen = false;
    this.modalEl.classList.remove('is-open');
    this.modalEl.setAttribute('aria-hidden', 'true');
  }

  _bindModalEvents() {
    this.modalEl.querySelectorAll('[data-close-receipt="true"]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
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
      timerText.innerHTML = 'تم إيقاف الإعادة التلقائية — <strong>وضع التجربة نشط</strong>';
      btnToggle.textContent = '▶️ تشغيل المؤقت';
      timerDot?.classList.add('paused');
      strip?.classList.add('is-paused');
    } else {
      timerText.innerHTML = `تجهيز الشاشة لعميل جديد تلقائياً خلال <strong>${this.remainingSeconds}</strong> ثانية`;
      btnToggle.textContent = '⏸ إيقاف المؤقت (وضع التجربة)';
      timerDot?.classList.remove('paused');
      strip?.classList.remove('is-paused');
    }
  }
}
