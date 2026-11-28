// ============================================================================
// LogiPlanWP — Main Interactive Web Application Controller
// ============================================================================

import {
  DEFAULT_CARGO_ITEMS,
  PALETTE_COLORS,
  Storage
} from './data.js';
import { LoadPacker3D, vehicleVolumeM3 } from './packer.js';
import { Viewport3DRenderer } from './renderer3d.js';

const $ = (id) => document.getElementById(id);

class LogiPlanWPApp {
  constructor() {
    this.packer = new LoadPacker3D();
    this.fleet = Storage.loadFleet();
    this.templates = Storage.loadTemplates();
    this.savedOrders = Storage.loadOrders();

    // Default to 13.6m Standard Semi-Trailer
    this.activeVehicle = structuredClone(
      this.fleet.find((v) => v.id === 'preset_std_trailer') || this.fleet[0]
    );
    this.cargoItems = structuredClone(DEFAULT_CARGO_ITEMS);
    this.options = {
      allowStacking: true,
      allowRotation90: true,
      enableSnapping: true,
      showCog: true
    };

    this.selectedPalletId = null;
    this.lastMoveOutcome = null;
    this.plan = null;
    this.selectedCargoColor = PALETTE_COLORS[0];
    this.selectedTemplateColor = PALETTE_COLORS[1];

    this.renderer = new Viewport3DRenderer($('viewport3d'), {
      onSelectPallet: (id) => {
        this.selectedPalletId = id;
        if (!id) this.lastMoveOutcome = null;
        this._renderInspector();
        this._renderManifest();
      },
      onDragPallet: (id, rawX, rawY, rawZ) => this._handleManualDrag(id, rawX, rawY, rawZ),
      onHoverPallet: (pallet, sx, sy) => this._renderHoverTooltip(pallet, sx, sy),
      onZoomChange: (zoom) => {
        $('zoomReadout').textContent = `${Math.round(zoom * 100)}%`;
      },
      onCameraFreeMove: () => {
        document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
      }
    });

    this._initColorPickers();
    this._bindUI();
    this._bindKeyboard();
    this._initPwaAndMobile();
    this.repackAndRender();
  }

  _initPwaAndMobile() {
    // 1. Register Service Worker for PWA installability & offline support
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // 2. Capture Chrome/Edge/Android install prompt
    this._deferredInstallPrompt = null;
    const installBtn = $('btnInstallPwa');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (!isStandalone && isIos) {
      installBtn.classList.remove('hidden');
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._deferredInstallPrompt = e;
      if (!isStandalone) installBtn.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      installBtn.classList.add('hidden');
      this._deferredInstallPrompt = null;
      this._toast('LogiPlanWP installed!');
    });

    installBtn.addEventListener('click', async () => {
      if (this._deferredInstallPrompt) {
        this._deferredInstallPrompt.prompt();
        const choice = await this._deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          installBtn.classList.add('hidden');
        }
        this._deferredInstallPrompt = null;
      } else if (isIos) {
        this._toast('On iPhone/iPad: tap Share (↑) → "Add to Home Screen"');
      } else {
        this._toast('Open browser menu (⋮) → "Install app" or "Add to Home screen"');
      }
    });

    // 3. Mobile tab switcher (Cargo & Order vs Analytics & Booking)
    const workspace = document.querySelector('.workspace');
    workspace?.setAttribute('data-mobile-tab', 'left');
    document.querySelectorAll('[data-mobile-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = btn.dataset.mobilePanel;
        workspace?.setAttribute('data-mobile-tab', panel);
        document.querySelectorAll('[data-mobile-panel]').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.renderer.resize(), 200);
    });
  }

  // ---------------- CORE STATE & PACKING ----------------

  repackAndRender() {
    this.lastMoveOutcome = null;
    this.plan = this.packer.pack(
      this.activeVehicle,
      this.cargoItems,
      this.options,
      this.fleet
    );
    this.renderer.setMoveOutcome(null);
    this.renderer.setOptions(this.options);
    this.renderer.setPlan(this.plan);
    this._syncAllUI();
  }

  _handleManualDrag(instanceId, rawX, rawY, rawZ) {
    const snap = this.options.enableSnapping ? 8 : 0;
    const outcome = this.packer.proposeManualMove(
      this.activeVehicle,
      this.plan.placedPallets,
      instanceId,
      rawX,
      rawY,
      rawZ,
      snap
    );
    if (!outcome) return;

    const updatedPlaced = this.plan.placedPallets.map((p) =>
      p.instanceId === instanceId ? outcome.pallet : p
    );
    this.lastMoveOutcome = outcome;
    this.plan = this.packer.recalculatePlan(
      this.activeVehicle,
      updatedPlaced,
      this.plan.unplacedPallets,
      this.plan.upgradeRecommendation
    );
    this.renderer.setMoveOutcome(outcome);
    this.renderer.setPlan(this.plan);
    this._renderAnalytics();
    this._renderInspector();
  }

  rotateSelectedPallet() {
    if (!this.selectedPalletId || !this.plan) return;
    const outcome = this.packer.rotatePlacedPallet(
      this.activeVehicle,
      this.plan.placedPallets,
      this.selectedPalletId
    );
    if (!outcome) return;
    const updatedPlaced = this.plan.placedPallets.map((p) =>
      p.instanceId === this.selectedPalletId ? outcome.pallet : p
    );
    this.lastMoveOutcome = outcome;
    this.plan = this.packer.recalculatePlan(
      this.activeVehicle,
      updatedPlaced,
      this.plan.unplacedPallets,
      this.plan.upgradeRecommendation
    );
    this.renderer.setMoveOutcome(outcome);
    this.renderer.setPlan(this.plan);
    this._renderAnalytics();
    this._renderInspector();
  }

  toggleSelectedTier() {
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);
    if (!p) return;

    let targetY = 0;
    if (p.y <= 0.5) {
      // Find tallest stackable pallet directly underneath footprint
      for (const other of this.plan.placedPallets) {
        if (other.instanceId === p.instanceId || !other.isStackable || other.isFragile) continue;
        const ox = p.x < other.x + other.lengthCm - 0.1 && p.x + p.lengthCm > other.x + 0.1;
        const oz = p.z < other.z + other.widthCm - 0.1 && p.z + p.widthCm > other.z + 0.1;
        if (ox && oz) targetY = Math.max(targetY, other.y + other.heightCm);
      }
      if (targetY === 0) {
        this._toast('Move pallet over a stackable pallet first to stack on top');
        return;
      }
    }
    this._handleManualDrag(p.instanceId, p.x, targetY, p.z);
  }

  nudgeSelected(axis, delta) {
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);
    if (!p) return;
    const nx = axis === 'x' ? p.x + delta : p.x;
    const nz = axis === 'z' ? p.z + delta : p.z;
    this._handleManualDrag(p.instanceId, nx, p.y, nz);
  }

  // ---------------- UI RENDERING ----------------

  _syncAllUI() {
    // Topbar
    $('topbarVehicleCategory').textContent = (this.activeVehicle.category || 'VEHICLE').toUpperCase();
    $('topbarVehicleName').textContent = this.activeVehicle.name;
    $('topbarVehicleDims').textContent = `${this.activeVehicle.lengthCm} × ${this.activeVehicle.widthCm} × ${this.activeVehicle.heightCm} cm`;
    $('templateCountBadge').textContent = String(this.templates.length);
    $('orderCountBadge').textContent = String(this.savedOrders.length);

    // Override inputs
    $('ovLength').value = this.activeVehicle.lengthCm;
    $('ovWidth').value = this.activeVehicle.widthCm;
    $('ovHeight').value = this.activeVehicle.heightCm;
    $('ovPayload').value = this.activeVehicle.maxPayloadKg;

    this._renderQuickTemplates();
    this._renderCargoList();
    this._renderAnalytics();
    this._renderManifest();
    this._renderInspector();
  }

  _renderQuickTemplates() {
    const strip = $('quickTemplateStrip');
    strip.innerHTML = '';
    for (const tmpl of this.templates.slice(0, 6)) {
      const btn = document.createElement('button');
      btn.className = 'q-chip';
      btn.innerHTML = `<span class="color-dot" style="background:${tmpl.colorHex}"></span><span>+ ${this._esc(tmpl.name.split(' - ')[0].slice(0, 20))}</span>`;
      btn.addEventListener('click', () => this._addCargoFromTemplate(tmpl, 1));
      strip.appendChild(btn);
    }
  }

  _renderCargoList() {
    const list = $('cargoList');
    const totalUnits = this.cargoItems.reduce((s, c) => s + c.quantity, 0);
    $('orderUnitsSummary').textContent = `(${totalUnits} units)`;
    list.innerHTML = '';

    if (this.cargoItems.length === 0) {
      list.innerHTML = `<div class="muted" style="text-align:center;padding:24px 8px;">No pallets in order. Click <strong>+ Add Cargo</strong> or pick a template above.</div>`;
      return;
    }

    for (const item of this.cargoItems) {
      const ruleClass = item.isFragile ? 'fragile' : item.isStackable ? 'stack' : 'nostack';
      const ruleText = item.isFragile
        ? 'FRAGILE • TOP ONLY'
        : item.isStackable
          ? `STACKABLE ≤ ${item.maxLoadOnTopKg}kg`
          : 'NON-STACKABLE';

      const card = document.createElement('div');
      card.className = 'cargo-card';
      card.innerHTML = `
        <div class="cargo-top">
          <div class="cargo-title-wrap">
            <span class="color-dot" style="background:${item.colorHex}"></span>
            <span class="cargo-name" title="${this._esc(item.name)}">${this._esc(item.name)}</span>
          </div>
          <button class="del-btn" title="Remove">✕</button>
        </div>
        <div class="cargo-dims mono">${item.lengthCm}×${item.widthCm}×${item.heightCm} cm • ${item.weightKg} kg/ea</div>
        <div class="cargo-bottom">
          <span class="rule-pill ${ruleClass}">${ruleText}</span>
          <div class="qty-stepper">
            <button class="icon-btn xs btn-dec">−</button>
            <span class="qty-val mono">${item.quantity}</span>
            <button class="icon-btn xs btn-inc">+</button>
          </div>
        </div>
      `;

      card.querySelector('.btn-dec').addEventListener('click', () => {
        if (item.quantity <= 1) {
          this.cargoItems = this.cargoItems.filter((c) => c.id !== item.id);
        } else {
          item.quantity -= 1;
        }
        this.repackAndRender();
      });
      card.querySelector('.btn-inc').addEventListener('click', () => {
        item.quantity += 1;
        this.repackAndRender();
      });
      card.querySelector('.del-btn').addEventListener('click', () => {
        this.cargoItems = this.cargoItems.filter((c) => c.id !== item.id);
        this.repackAndRender();
      });
      list.appendChild(card);
    }
  }

  _renderAnalytics() {
    const p = this.plan;
    if (!p) return;

    const totalCount = p.placedPallets.length + p.unplacedPallets.length;
    $('placedRatioBadge').textContent = `${p.placedPallets.length} / ${totalCount} placed`;

    // Status Card + Overflow Recommendations
    const statusCard = $('statusCard');
    const upgradeBanner = $('upgradeBanner');
    const unplacedList = $('unplacedList');
    const btnApplyUpgrade = $('btnApplyUpgrade');
    const mobilePill = $('mobileFitPill');

    if (p.fitsCompletely && !p.isOverweight) {
      statusCard.className = 'status-card ok';
      if (mobilePill) { mobilePill.className = 'mobile-fit-pill ok'; mobilePill.textContent = 'FITS'; }
      $('statusTitle').textContent = totalCount > 0 ? 'OPTIMAL LOAD — ALL FIT' : 'READY FOR CARGO';
      $('statusSubtitle').textContent =
        totalCount > 0
          ? `All ${p.placedPallets.length} pallets fit cleanly within dimensions and payload limits.`
          : 'Add pallets or pick a saved template to simulate 3D loading.';
      upgradeBanner.classList.add('hidden');
      unplacedList.classList.add('hidden');
    } else {
      statusCard.className = 'status-card warn';
      if (mobilePill) {
        mobilePill.className = 'mobile-fit-pill warn';
        mobilePill.textContent = p.isOverweight ? 'OVERWEIGHT' : `${p.unplacedPallets.length} OVERFLOW`;
      }
      $('statusTitle').textContent = p.isOverweight
        ? 'OVERWEIGHT ALERT'
        : `OVERFLOW — ${p.unplacedPallets.length} UNPLACED`;
      $('statusSubtitle').textContent =
        p.isOverweight
          ? `Cargo (${Math.round(p.totalWeightKg)} kg) exceeds vehicle limit (${Math.round(p.vehicle.maxPayloadKg)} kg).`
          : `${p.unplacedPallets.length} pallet(s) staged outside rear door in red.`;

      if (p.upgradeRecommendation) {
        upgradeBanner.classList.remove('hidden');
        $('upgradeMessage').textContent = p.upgradeRecommendation.message;
        if (p.upgradeRecommendation.recommendedVehicle) {
          btnApplyUpgrade.classList.remove('hidden');
          btnApplyUpgrade.textContent = `Switch to ${p.upgradeRecommendation.recommendedVehicle.name}`;
          btnApplyUpgrade.onclick = () => {
            this.activeVehicle = structuredClone(p.upgradeRecommendation.recommendedVehicle);
            this.repackAndRender();
            this._toast(`Upgraded to ${this.activeVehicle.name}`);
          };
        } else {
          btnApplyUpgrade.classList.add('hidden');
        }
      } else {
        upgradeBanner.classList.add('hidden');
      }

      if (p.unplacedPallets.length > 0) {
        unplacedList.classList.remove('hidden');
        unplacedList.innerHTML = p.unplacedPallets
          .map(
            (u) =>
              `<div class="unplaced-item"><strong>${this._esc(u.name)}</strong> (${u.lengthCm}×${u.widthCm}×${u.heightCm} cm) — ${this._esc(u.reason)}</div>`
          )
          .join('');
      } else {
        unplacedList.classList.add('hidden');
      }
    }

    // Ring Gauges
    this._setRing('ringVolume', p.volumeUtilizationPercent);
    $('kpiVolPct').textContent = `${Math.round(p.volumeUtilizationPercent)}%`;
    $('kpiVolDetail').textContent = `${p.usedVolumeM3.toFixed(1)} / ${p.totalVolumeM3.toFixed(1)} m³`;

    this._setRing('ringWeight', p.weightUtilizationPercent);
    $('kpiWtPct').textContent = `${Math.round(p.weightUtilizationPercent)}%`;
    $('kpiWtDetail').textContent = `${Math.round(p.totalWeightKg).toLocaleString()} / ${Math.round(p.vehicle.maxPayloadKg).toLocaleString()} kg`;

    // Bars
    this._setBar('barLdm', p.loadingMeterPercent);
    $('metricLdmText').textContent = `${p.usedLoadingMeters.toFixed(2)} / ${p.maxLoadingMeters.toFixed(2)} m (${Math.round(p.loadingMeterPercent)}%)`;

    this._setBar('barArea', p.floorAreaPercent);
    $('metricAreaText').textContent = `${p.floorAreaM2.toFixed(1)} / ${p.totalAreaM2.toFixed(1)} m² (${Math.round(p.floorAreaPercent)}%)`;

    // Axle Load Balance
    const ax = p.axle;
    $('cogBadge').textContent = `CoG ${ax.cogPercent.toFixed(0)}%`;
    $('cogMarker').style.left = `${Math.min(96, Math.max(4, ax.cogPercent))}%`;
    $('frontAxleText').textContent = `Front: ${Math.round(ax.frontAxleKg).toLocaleString()} kg (${ax.frontAxlePercent.toFixed(0)}%)`;
    $('rearAxleText').textContent = `Rear: ${Math.round(ax.rearAxleKg).toLocaleString()} kg (${ax.rearAxlePercent.toFixed(0)}%)`;
    const warnEl = $('axleWarning');
    if (ax.warningMessage) {
      warnEl.textContent = ax.warningMessage;
      warnEl.classList.remove('hidden');
    } else {
      warnEl.classList.add('hidden');
    }
  }

  _setRing(id, pct) {
    const el = $(id);
    const circ = 2 * Math.PI * 18;
    const clamped = Math.min(100, Math.max(0, pct));
    el.style.strokeDashoffset = String(circ * (1 - clamped / 100));
    el.style.stroke = pct > 100 ? '#f43f5e' : pct >= 85 ? '#f59e0b' : '#38d9f5';
  }

  _setBar(id, pct) {
    const el = $(id);
    el.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    el.style.background = pct > 100 ? '#f43f5e' : pct >= 85 ? '#f59e0b' : 'linear-gradient(90deg, #0ea5e9, #5eead4)';
  }

  _renderManifest() {
    const list = $('manifestList');
    list.innerHTML = '';
    if (!this.plan || this.plan.placedPallets.length === 0) {
      list.innerHTML = `<div class="muted small-hint" style="padding:8px 0;">No placed pallets yet.</div>`;
      return;
    }

    for (const p of this.plan.placedPallets) {
      const row = document.createElement('div');
      row.className = `manifest-row ${p.instanceId === this.selectedPalletId ? 'selected' : ''}`;
      row.innerHTML = `
        <div class="manifest-left">
          <span class="color-dot" style="background:${p.colorHex}"></span>
          <strong class="mono">#${p.sequenceNumber}</strong>
          <span class="manifest-name">${this._esc(p.name)}</span>
        </div>
        <span class="mono muted" style="font-size:10px;">${p.y > 0.5 ? 'TIER 2' : 'FLOOR'} • ${Math.round(p.weightKg)}kg</span>
      `;
      row.addEventListener('click', () => {
        this.selectedPalletId = p.instanceId;
        this.renderer.setSelectedPallet(p.instanceId);
        this._renderInspector();
        this._renderManifest();
      });
      list.appendChild(row);
    }
  }

  _renderInspector() {
    const box = $('palletInspector');
    const warnBanner = $('viewportWarningBanner');
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);

    if (this.lastMoveOutcome && !this.lastMoveOutcome.isValidPlacement && this.lastMoveOutcome.validationErrors.length) {
      warnBanner.textContent = `Placement Warning: ${this.lastMoveOutcome.validationErrors.join(' • ')}`;
      warnBanner.classList.remove('hidden');
    } else {
      warnBanner.classList.add('hidden');
    }

    if (!p) {
      box.classList.add('hidden');
      return;
    }

    box.classList.remove('hidden');
    $('inspColorDot').style.background = p.colorHex;
    $('inspTitle').textContent = `#${p.sequenceNumber} ${p.name}`;
    const badge = $('inspRuleBadge');
    badge.className = `rule-pill ${p.isFragile ? 'fragile' : p.isStackable ? 'stack' : 'nostack'}`;
    badge.textContent = p.isFragile ? 'FRAGILE' : p.isStackable ? 'STACKABLE' : 'NO-STACK';

    $('inspCoords').textContent = `X: ${Math.round(p.x)} cm • Y: ${Math.round(p.y)} cm • Z: ${Math.round(p.z)} cm`;
    $('inspDims').textContent = `${Math.round(p.lengthCm)} × ${Math.round(p.widthCm)} × ${Math.round(p.heightCm)} cm • ${Math.round(p.weightKg)} kg${p.isRotated ? ' (Rotated 90°)' : ''}`;

    const st = $('inspStatus');
    if (this.lastMoveOutcome && !this.lastMoveOutcome.isValidPlacement) {
      st.className = 'inspector-status error';
      st.textContent = this.lastMoveOutcome.validationErrors[0] || 'Invalid placement';
    } else if (this.lastMoveOutcome?.snappedToPalletId) {
      st.className = 'inspector-status';
      st.textContent = '✓ Snapped cleanly onto stackable base';
    } else if (this.lastMoveOutcome?.snappedToFloor) {
      st.className = 'inspector-status';
      st.textContent = '✓ Snapped to vehicle floor (Y = 0)';
    } else {
      st.className = 'inspector-status';
      st.textContent = 'Drag to reposition • Press R to rotate 90°';
    }
  }

  _renderHoverTooltip(pallet, sx, sy) {
    const tip = $('hoverTooltip');
    if (!pallet || this.renderer.pointerMode) {
      tip.classList.add('hidden');
      return;
    }
    tip.classList.remove('hidden');
    tip.style.left = `${Math.min(this.renderer.width - 245, sx + 14)}px`;
    tip.style.top = `${Math.max(10, sy - 14)}px`;
    tip.innerHTML = `
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
        <span class="color-dot" style="background:${pallet.colorHex}"></span>
        <strong>#${pallet.sequenceNumber} ${this._esc(pallet.name)}</strong>
      </div>
      <div class="mono muted" style="font-size:10.5px;">
        ${Math.round(pallet.lengthCm)}×${Math.round(pallet.widthCm)}×${Math.round(pallet.heightCm)} cm • ${Math.round(pallet.weightKg)} kg<br/>
        Pos: (${Math.round(pallet.x)}, ${Math.round(pallet.y)}, ${Math.round(pallet.z)}) cm
      </div>
    `;
  }

  // ---------------- MODALS & ACTIONS ----------------

  _addCargoFromTemplate(tmpl, qtyOverride = null) {
    const existing = this.cargoItems.find((c) => c.templateId === tmpl.id && c.name === tmpl.name);
    const addQty = qtyOverride ?? tmpl.defaultQuantity ?? 1;
    if (existing) {
      existing.quantity += addQty;
    } else {
      this.cargoItems.push({
        id: `cargo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        templateId: tmpl.id,
        name: tmpl.name,
        lengthCm: tmpl.lengthCm,
        widthCm: tmpl.widthCm,
        heightCm: tmpl.heightCm,
        weightKg: tmpl.weightKg,
        quantity: addQty,
        isStackable: Boolean(tmpl.isStackable && !tmpl.isFragile),
        isFragile: Boolean(tmpl.isFragile),
        maxLoadOnTopKg: tmpl.maxLoadOnTopKg || 0,
        colorHex: tmpl.colorHex
      });
    }
    this.repackAndRender();
    this._toast(`Added ${addQty}× ${tmpl.name}`);
  }

  _openModal(id) {
    $(id).classList.remove('hidden');
    if (id === 'modalFleet') this._renderFleetModal();
    if (id === 'modalTemplates') this._renderTemplatesModal();
    if (id === 'modalOrders') this._renderOrdersModal();
    if (id === 'modalAddCargo') this._populateAddCargoTemplates();
  }

  _closeModal(id) {
    $(id).classList.add('hidden');
  }

  _renderFleetModal() {
    const grid = $('fleetGrid');
    grid.innerHTML = '';
    for (const v of this.fleet) {
      const isSelected = v.id === this.activeVehicle.id;
      const card = document.createElement('div');
      card.className = `fleet-card ${isSelected ? 'active' : ''}`;
      card.innerHTML = `
        <div class="card-head-row">
          <span class="pill-badge">${this._esc(v.category)}</span>
          ${isSelected ? '<span class="accent-text small-hint">● ACTIVE</span>' : ''}
        </div>
        <strong>${this._esc(v.name)}</strong>
        <div class="mono muted" style="font-size:11.5px;">${v.lengthCm} × ${v.widthCm} × ${v.heightCm} cm</div>
        <div class="mono" style="font-size:11px;color:#cbd5e1;">
          ${vehicleVolumeM3(v).toFixed(1)} m³ • ${(v.lengthCm / 100).toFixed(1)} LDM • Max ${v.maxPayloadKg.toLocaleString()} kg
        </div>
      `;
      card.addEventListener('click', () => {
        this.activeVehicle = structuredClone(v);
        this.repackAndRender();
        this._closeModal('modalFleet');
        this._toast(`Switched vehicle to ${v.name}`);
      });
      grid.appendChild(card);
    }
  }

  _renderTemplatesModal() {
    const list = $('templateLibraryList');
    list.innerHTML = '';
    for (const t of this.templates) {
      const card = document.createElement('div');
      card.className = 'tmpl-card';
      card.innerHTML = `
        <div class="card-head-row">
          <div style="display:flex;align-items:center;gap:7px;">
            <span class="color-dot" style="background:${t.colorHex}"></span>
            <strong>${this._esc(t.name)}</strong>
          </div>
          <button class="del-btn" title="Delete template">✕</button>
        </div>
        <div class="mono muted" style="font-size:11px;">${t.lengthCm}×${t.widthCm}×${t.heightCm} cm • ${t.weightKg} kg • ${t.isFragile ? 'Fragile (Top-Only)' : t.isStackable ? `Stackable ≤ ${t.maxLoadOnTopKg}kg` : 'Non-Stackable'}</div>
        ${t.notes ? `<div class="muted small-hint">${this._esc(t.notes)}</div>` : ''}
        <button class="btn btn-xs btn-primary" style="margin-top:4px;">+ Add ${t.defaultQuantity || 1}× to Order</button>
      `;
      card.querySelector('.btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this._addCargoFromTemplate(t, t.defaultQuantity || 1);
        this._closeModal('modalTemplates');
      });
      card.querySelector('.del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this.templates = this.templates.filter((x) => x.id !== t.id);
        Storage.saveTemplates(this.templates);
        this._renderTemplatesModal();
        this._syncAllUI();
      });
      list.appendChild(card);
    }
  }

  _renderOrdersModal() {
    const list = $('savedOrdersList');
    list.innerHTML = '';
    if (this.savedOrders.length === 0) {
      list.innerHTML = `<div class="muted" style="text-align:center;padding:28px;">No saved bookings yet. Click <strong>Save Transport Booking</strong> in the right panel.</div>`;
      return;
    }

    for (const ord of this.savedOrders) {
      const card = document.createElement('div');
      card.className = 'order-card';
      card.innerHTML = `
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
            <span class="pill-badge">${this._esc(ord.orderNumber)}</span>
            <strong>${this._esc(ord.clientName)}</strong>
            ${ord.isOverflow || ord.isOverweight ? '<span class="rule-pill fragile">ATTENTION</span>' : '<span class="rule-pill stack">FITS</span>'}
          </div>
          <div class="muted small-hint">${this._esc(ord.vehicle.name)} • ${ord.palletCount} pallets • ${ord.totalVolumeM3.toFixed(1)} m³ • ${Math.round(ord.totalWeightKg).toLocaleString()} kg</div>
          <div class="muted" style="font-size:10px;">Saved ${new Date(ord.createdAt).toLocaleString()}</div>
        </div>
        <div class="inline-btns">
          <button class="btn btn-sm btn-primary btn-load">Load Plan</button>
          <button class="icon-btn xs btn-del" title="Delete">✕</button>
        </div>
      `;
      card.querySelector('.btn-load').addEventListener('click', () => {
        this.activeVehicle = structuredClone(ord.vehicle);
        this.cargoItems = structuredClone(ord.cargoItems);
        $('clientNameInput').value = ord.clientName;
        this.repackAndRender();
        this._closeModal('modalOrders');
        this._toast(`Loaded booking ${ord.orderNumber}`);
      });
      card.querySelector('.btn-del').addEventListener('click', () => {
        this.savedOrders = this.savedOrders.filter((o) => o.id !== ord.id);
        Storage.saveOrders(this.savedOrders);
        this._renderOrdersModal();
        this._syncAllUI();
      });
      list.appendChild(card);
    }
  }

  _populateAddCargoTemplates() {
    const sel = $('acTemplateSelect');
    sel.innerHTML = `<option value="">— Custom Dimensions —</option>`;
    for (const t of this.templates) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.name} (${t.lengthCm}×${t.widthCm}×${t.heightCm} cm, ${t.weightKg} kg)`;
      sel.appendChild(opt);
    }
  }

  _initColorPickers() {
    const build = (containerId, initial, onSelect) => {
      const el = $(containerId);
      el.innerHTML = '';
      for (const hex of PALETTE_COLORS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `swatch-btn ${hex === initial ? 'selected' : ''}`;
        b.style.background = hex;
        b.addEventListener('click', () => {
          el.querySelectorAll('.swatch-btn').forEach((s) => s.classList.remove('selected'));
          b.classList.add('selected');
          onSelect(hex);
        });
        el.appendChild(b);
      }
    };
    build('acColorPicker', this.selectedCargoColor, (hex) => { this.selectedCargoColor = hex; });
    build('tpColorPicker', this.selectedTemplateColor, (hex) => { this.selectedTemplateColor = hex; });
  }

  // ---------------- PRINT / PDF LOAD PLAN GENERATOR ----------------

  _printLoadPlan() {
    const p = this.plan;
    if (!p) return;
    const v = p.vehicle;
    const client = $('clientNameInput').value.trim() || 'Standard Client';
    const orderNo = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;

    // Build SVG Top-Down Schematic
    const topW = 680, topH = 155;
    const sx = topW / v.lengthCm;
    const sz = topH / v.widthCm;
    const topRects = p.placedPallets
      .map(
        (pal) => `
      <rect x="${(pal.x * sx).toFixed(1)}" y="${(pal.z * sz).toFixed(1)}" width="${(pal.lengthCm * sx).toFixed(1)}" height="${(pal.widthCm * sz).toFixed(1)}" fill="${pal.colorHex}" fill-opacity="0.82" stroke="#0f172a" stroke-width="1"/>
      <text x="${((pal.x + pal.lengthCm / 2) * sx).toFixed(1)}" y="${((pal.z + pal.widthCm / 2) * sz + 3).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">#${pal.sequenceNumber}</text>
    `
      )
      .join('');

    // Build SVG Side-Elevation Schematic
    const sideH = 140;
    const sy = sideH / v.heightCm;
    const sideRects = p.placedPallets
      .map(
        (pal) => `
      <rect x="${(pal.x * sx).toFixed(1)}" y="${(sideH - (pal.y + pal.heightCm) * sy).toFixed(1)}" width="${(pal.lengthCm * sx).toFixed(1)}" height="${(pal.heightCm * sy).toFixed(1)}" fill="${pal.colorHex}" fill-opacity="0.82" stroke="#0f172a" stroke-width="1"/>
      <text x="${((pal.x + pal.lengthCm / 2) * sx).toFixed(1)}" y="${(sideH - (pal.y + pal.heightCm / 2) * sy + 3).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">#${pal.sequenceNumber}</text>
    `
      )
      .join('');

    const rows = p.placedPallets
      .map(
        (pal) => `
      <tr>
        <td>☐</td>
        <td><strong>#${pal.sequenceNumber}</strong></td>
        <td>${this._esc(pal.name)}</td>
        <td>${Math.round(pal.lengthCm)} × ${Math.round(pal.widthCm)} × ${Math.round(pal.heightCm)} cm</td>
        <td>(${Math.round(pal.x)}, ${Math.round(pal.y)}, ${Math.round(pal.z)})</td>
        <td>${pal.isFragile ? 'FRAGILE' : pal.isStackable ? 'YES' : 'NO'}</td>
        <td>${Math.round(pal.weightKg)} kg</td>
      </tr>
    `
      )
      .join('');

    $('printSheet').innerHTML = `
      <div class="print-header">
        <div>
          <h1 style="font-size:18px;margin-bottom:4px;display:flex;align-items:center;gap:10px;">
            <img src="assets/wp-logo.png" alt="LogiPlan WP" style="width:42px;height:38px;border-radius:9px;vertical-align:middle;" />
            <span style="font-size:14px;font-weight:700;color:#0f172a;">TRANSPORT LOAD PLAN &amp; MANIFEST</span>
          </h1>
          <div style="font-size:11px;color:#475569;">Client: <strong>${this._esc(client)}</strong> | Vehicle: <strong>${this._esc(v.name)}</strong> (${v.lengthCm}×${v.widthCm}×${v.heightCm} cm)</div>
        </div>
        <div style="text-align:right;font-size:11px;">
          <div><strong>${orderNo}</strong></div>
          <div>${new Date().toLocaleString()}</div>
        </div>
      </div>

      <div class="print-summary-grid">
        <div class="print-kpi"><small>Volume Used</small><strong>${p.usedVolumeM3.toFixed(1)} / ${p.totalVolumeM3.toFixed(1)} m³ (${p.volumeUtilizationPercent.toFixed(0)}%)</strong></div>
        <div class="print-kpi"><small>Total Weight</small><strong>${Math.round(p.totalWeightKg).toLocaleString()} / ${Math.round(v.maxPayloadKg).toLocaleString()} kg</strong></div>
        <div class="print-kpi"><small>Loading Meters</small><strong>${p.usedLoadingMeters.toFixed(2)} / ${p.maxLoadingMeters.toFixed(2)} LDM</strong></div>
        <div class="print-kpi"><small>Status / CoG</small><strong>${p.fitsCompletely && !p.isOverweight ? 'ALL FIT' : 'OVERFLOW'} • CoG ${p.axle.cogPercent.toFixed(0)}%</strong></div>
      </div>

      <div class="print-schematic">
        <h3>1. Top-Down Floor Plan (Front Left → Rear Right)</h3>
        <svg viewBox="0 0 ${topW} ${topH}" width="100%" style="border:1.5px solid #334155;background:#f8fafc;">${topRects}</svg>
      </div>

      <div class="print-schematic">
        <h3>2. Side Elevation Profile (Stacking &amp; Ceiling Clearance)</h3>
        <svg viewBox="0 0 ${topW} ${sideH}" width="100%" style="border:1.5px solid #334155;background:#f8fafc;">${sideRects}</svg>
      </div>

      <h3 style="font-size:12px;">3. Warehouse Loading Sequence Checklist (${p.placedPallets.length} placed, ${p.unplacedPallets.length} unplaced)</h3>
      <table class="print-table">
        <thead><tr><th>Done</th><th>Seq</th><th>Cargo Item</th><th>L × W × H</th><th>Pos (X,Y,Z) cm</th><th>Stackable</th><th>Weight</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    window.print();
  }

  // ---------------- EVENT WIRING ----------------

  _bindUI() {
    // Modal triggers
    $('btnOpenFleet').addEventListener('click', () => this._openModal('modalFleet'));
    $('btnQuickVehicle').addEventListener('click', () => this._openModal('modalFleet'));
    $('btnOpenTemplates').addEventListener('click', () => this._openModal('modalTemplates'));
    $('btnOpenOrders').addEventListener('click', () => this._openModal('modalOrders'));
    $('btnOpenCsv').addEventListener('click', () => this._openModal('modalCsv'));
    $('btnAddCargo').addEventListener('click', () => this._openModal('modalAddCargo'));
    $('btnPrintPdf').addEventListener('click', () => this._printLoadPlan());

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this._closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.add('hidden');
      });
    });

    // Modal Tabs
    document.querySelectorAll('.modal-tabs').forEach((tabBar) => {
      const buttons = tabBar.querySelectorAll('.tab-btn');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          buttons.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const modal = tabBar.closest('.modal-card');
          modal.querySelectorAll('.modal-body').forEach((body) => {
            body.classList.toggle('hidden', body.id !== `tab-${btn.dataset.tab}`);
          });
        });
      });
    });

    // Live Vehicle Override Drawer
    $('btnToggleVehicleOverride').addEventListener('click', () => {
      $('vehicleOverrideDrawer').classList.toggle('hidden');
    });
    $('btnApplyOverride').addEventListener('click', () => {
      this.activeVehicle = {
        ...this.activeVehicle,
        lengthCm: Math.max(100, Number($('ovLength').value) || this.activeVehicle.lengthCm),
        widthCm: Math.max(80, Number($('ovWidth').value) || this.activeVehicle.widthCm),
        heightCm: Math.max(80, Number($('ovHeight').value) || this.activeVehicle.heightCm),
        maxPayloadKg: Math.max(200, Number($('ovPayload').value) || this.activeVehicle.maxPayloadKg)
      };
      this.repackAndRender();
      this._toast('Applied custom vehicle dimensions');
    });
    $('btnSaveOverrideAsPreset').addEventListener('click', () => {
      const custom = {
        id: `custom_${Date.now()}`,
        name: `${this.activeVehicle.name} (Custom)`,
        category: 'Custom',
        lengthCm: Number($('ovLength').value) || this.activeVehicle.lengthCm,
        widthCm: Number($('ovWidth').value) || this.activeVehicle.widthCm,
        heightCm: Number($('ovHeight').value) || this.activeVehicle.heightCm,
        maxPayloadKg: Number($('ovPayload').value) || this.activeVehicle.maxPayloadKg,
        isPreset: false
      };
      this.fleet.push(custom);
      Storage.saveFleet(this.fleet);
      this.activeVehicle = structuredClone(custom);
      this.repackAndRender();
      this._toast(`Saved "${custom.name}" to Fleet`);
    });

    // Packing rules toggles
    $('optStacking').addEventListener('change', (e) => {
      this.options.allowStacking = e.target.checked;
      this.repackAndRender();
    });
    $('optRotation').addEventListener('change', (e) => {
      this.options.allowRotation90 = e.target.checked;
      this.repackAndRender();
    });
    $('optSnap').addEventListener('change', (e) => {
      this.options.enableSnapping = e.target.checked;
      this.renderer.setOptions(this.options);
    });
    $('optShowCog').addEventListener('change', (e) => {
      this.options.showCog = e.target.checked;
      this.renderer.setOptions(this.options);
    });

    // Clear order
    $('btnClearOrder').addEventListener('click', () => {
      this.cargoItems = [];
      this.selectedPalletId = null;
      this.repackAndRender();
    });

    // Camera presets & Zoom
    document.querySelectorAll('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.cam-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderer.setCameraPreset(btn.dataset.cam);
      });
    });
    $('btnZoomIn').addEventListener('click', () => this.renderer.adjustZoom(1.18));
    $('btnZoomOut').addEventListener('click', () => this.renderer.adjustZoom(0.85));
    $('btnAutoPack').addEventListener('click', () => {
      this.repackAndRender();
      this._toast('Recalculated optimal 3D load plan');
    });

    // Inspector actions
    $('btnCloseInspector').addEventListener('click', () => {
      this.selectedPalletId = null;
      this.lastMoveOutcome = null;
      this.renderer.setSelectedPallet(null);
      this.renderer.setMoveOutcome(null);
      this._renderInspector();
      this._renderManifest();
    });
    $('btnRotatePallet').addEventListener('click', () => this.rotateSelectedPallet());
    $('btnToggleTier').addEventListener('click', () => this.toggleSelectedTier());
    document.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const map = { 'x-': ['x', -10], 'x+': ['x', 10], 'z-': ['z', -10], 'z+': ['z', 10] };
        const [axis, delta] = map[btn.dataset.nudge];
        this.nudgeSelected(axis, delta);
      });
    });

    // Custom Vehicle Form
    $('customVehicleForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = {
        id: `custom_${Date.now()}`,
        name: $('cvName').value.trim() || 'Custom Vehicle',
        category: $('cvCategory').value,
        lengthCm: Number($('cvLength').value),
        widthCm: Number($('cvWidth').value),
        heightCm: Number($('cvHeight').value),
        maxPayloadKg: Number($('cvPayload').value),
        isPreset: false
      };
      this.fleet.push(v);
      Storage.saveFleet(this.fleet);
      this.activeVehicle = structuredClone(v);
      this.repackAndRender();
      this._closeModal('modalFleet');
      this._toast(`Added & selected "${v.name}"`);
    });

    // Add Cargo Form
    $('acTemplateSelect').addEventListener('change', (e) => {
      const t = this.templates.find((x) => x.id === e.target.value);
      if (!t) return;
      $('acName').value = t.name;
      $('acLength').value = t.lengthCm;
      $('acWidth').value = t.widthCm;
      $('acHeight').value = t.heightCm;
      $('acWeight').value = t.weightKg;
      $('acQty').value = t.defaultQuantity || 2;
      $('acMaxStack').value = t.maxLoadOnTopKg || 0;
      $('acStackable').checked = Boolean(t.isStackable && !t.isFragile);
      $('acFragile').checked = Boolean(t.isFragile);
      this.selectedCargoColor = t.colorHex;
      this._initColorPickers();
    });
    $('acFragile').addEventListener('change', (e) => {
      if (e.target.checked) $('acStackable').checked = false;
    });
    $('acStackable').addEventListener('change', (e) => {
      if (e.target.checked) $('acFragile').checked = false;
    });
    $('addCargoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const isFragile = $('acFragile').checked;
      const isStackable = $('acStackable').checked && !isFragile;
      const entry = {
        id: `cargo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: $('acName').value.trim(),
        lengthCm: Number($('acLength').value),
        widthCm: Number($('acWidth').value),
        heightCm: Number($('acHeight').value),
        weightKg: Number($('acWeight').value),
        quantity: Math.max(1, Number($('acQty').value)),
        isStackable,
        isFragile,
        maxLoadOnTopKg: isStackable ? Number($('acMaxStack').value) || 0 : 0,
        colorHex: this.selectedCargoColor
      };
      this.cargoItems.push(entry);

      if ($('acSaveTemplate').checked) {
        this.templates.unshift({
          id: `tmpl_${Date.now()}`,
          name: entry.name,
          notes: 'Saved from Order Builder',
          lengthCm: entry.lengthCm,
          widthCm: entry.widthCm,
          heightCm: entry.heightCm,
          weightKg: entry.weightKg,
          defaultQuantity: entry.quantity,
          isStackable: entry.isStackable,
          isFragile: entry.isFragile,
          maxLoadOnTopKg: entry.maxLoadOnTopKg,
          colorHex: entry.colorHex
        });
        Storage.saveTemplates(this.templates);
      }

      this.repackAndRender();
      this._closeModal('modalAddCargo');
      this._toast(`Added ${entry.quantity}× ${entry.name}`);
    });

    // Create Template Form
    $('tpFragile').addEventListener('change', (e) => {
      if (e.target.checked) $('tpStackable').checked = false;
    });
    $('tpStackable').addEventListener('change', (e) => {
      if (e.target.checked) $('tpFragile').checked = false;
    });
    $('createTemplateForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const isFragile = $('tpFragile').checked;
      const isStackable = $('tpStackable').checked && !isFragile;
      const tmpl = {
        id: `tmpl_${Date.now()}`,
        name: $('tpName').value.trim(),
        notes: $('tpNotes').value.trim(),
        lengthCm: Number($('tpLength').value),
        widthCm: Number($('tpWidth').value),
        heightCm: Number($('tpHeight').value),
        weightKg: Number($('tpWeight').value),
        defaultQuantity: Math.max(1, Number($('tpQty').value) || 1),
        isStackable,
        isFragile,
        maxLoadOnTopKg: isStackable ? Number($('tpMaxStack').value) || 0 : 0,
        colorHex: this.selectedTemplateColor
      };
      this.templates.unshift(tmpl);
      Storage.saveTemplates(this.templates);
      this._syncAllUI();
      this._renderTemplatesModal();
      e.target.reset();
      this._toast(`Saved template "${tmpl.name}"`);
    });

    // Save Booking Order
    $('btnSaveOrder').addEventListener('click', () => {
      if (this.cargoItems.length === 0) {
        this._toast('Add at least one pallet before saving an order');
        return;
      }
      const orderNo = `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
      const ord = {
        id: `ord_${Date.now()}`,
        orderNumber: orderNo,
        clientName: $('clientNameInput').value.trim() || 'Standard Client',
        vehicle: structuredClone(this.activeVehicle),
        cargoItems: structuredClone(this.cargoItems),
        palletCount: this.cargoItems.reduce((s, c) => s + c.quantity, 0),
        totalVolumeM3: this.plan.usedVolumeM3,
        totalWeightKg: this.plan.totalWeightKg,
        isOverweight: this.plan.isOverweight,
        isOverflow: !this.plan.fitsCompletely,
        createdAt: Date.now()
      };
      this.savedOrders.unshift(ord);
      Storage.saveOrders(this.savedOrders);
      this._syncAllUI();
      this._toast(`Saved transport booking ${orderNo}`);
    });

    // CSV Import
    $('btnRunCsvImport').addEventListener('click', () => {
      const errEl = $('csvError');
      errEl.classList.add('hidden');
      const lines = $('csvTextarea').value.split('\n').map((l) => l.trim()).filter(Boolean);
      const imported = [];
      let colorIdx = 0;

      for (const line of lines) {
        const parts = line.split(',').map((s) => s.trim());
        if (parts.length < 6) {
          errEl.textContent = `Invalid CSV line (needs at least 6 comma-separated columns): "${line}"`;
          errEl.classList.remove('hidden');
          return;
        }
        const [name, l, w, h, wt, qty, stack] = parts;
        const parsed = {
          id: `csv_${Date.now()}_${colorIdx}`,
          name,
          lengthCm: Number(l),
          widthCm: Number(w),
          heightCm: Number(h),
          weightKg: Number(wt),
          quantity: Math.max(1, Number(qty)),
          isStackable: stack ? stack.toLowerCase() !== 'false' : true,
          isFragile: false,
          maxLoadOnTopKg: 900,
          colorHex: PALETTE_COLORS[colorIdx % PALETTE_COLORS.length]
        };
        if ([parsed.lengthCm, parsed.widthCm, parsed.heightCm, parsed.weightKg].some((n) => !Number.isFinite(n) || n <= 0)) {
          errEl.textContent = `Invalid numeric dimensions on line: "${line}"`;
          errEl.classList.remove('hidden');
          return;
        }
        imported.push(parsed);
        colorIdx++;
      }

      if (imported.length > 0) {
        this.cargoItems.push(...imported);
        this.repackAndRender();
        this._closeModal('modalCsv');
        this._toast(`Imported ${imported.length} cargo line(s) from CSV`);
      }
    });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
        this.selectedPalletId = null;
        this.renderer.setSelectedPallet(null);
        this._renderInspector();
        this._renderManifest();
      } else if ((e.key === 'r' || e.key === 'R') && this.selectedPalletId) {
        e.preventDefault();
        this.rotateSelectedPallet();
      } else if ((e.key === 's' || e.key === 'S') && this.selectedPalletId) {
        e.preventDefault();
        this.toggleSelectedTier();
      } else if (e.key === 'ArrowLeft' && this.selectedPalletId) {
        e.preventDefault();
        this.nudgeSelected('x', -5);
      } else if (e.key === 'ArrowRight' && this.selectedPalletId) {
        e.preventDefault();
        this.nudgeSelected('x', 5);
      } else if (e.key === 'ArrowUp' && this.selectedPalletId) {
        e.preventDefault();
        this.nudgeSelected('z', -5);
      } else if (e.key === 'ArrowDown' && this.selectedPalletId) {
        e.preventDefault();
        this.nudgeSelected('z', 5);
      }
    });
  }

  _toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__logiPlanWP = new LogiPlanWPApp();
});
