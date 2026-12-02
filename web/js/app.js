// ============================================================================
// LogiPlanWP — Main Interactive Web Application Controller (EN / SV i18n)
// ============================================================================

import {
  DEFAULT_CARGO_ITEMS,
  DEFAULT_TEMPLATES,
  PALETTE_COLORS,
  Storage,
  normalizeVehicle,
  setStorageErrorHandler
} from './data.js';
import {
  FLAG_SVG,
  getLang,
  initLanguage,
  setLang,
  t,
  translateCategory,
  translateVehicleName
} from './i18n.js';
import { LoadPacker3D, vehicleVolumeM3 } from './packer.js';
import { Viewport3DRenderer } from './renderer3d.js';

const $ = (id) => document.getElementById(id);

function stripCustomSuffix(name) {
  return String(name || 'Vehicle')
    .replace(/\s*\((Custom|Modified|Anpassad|Ändrad)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function generateOrderNumber() {
  return `ORD-${Math.floor(10000 + Math.random() * 89999)}`;
}

export function parseCargoCsv(rawText) {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '');
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) {
    return { ok: false, error: t('csvEmpty') };
  }

  const useSemicolon = rawLines.some((l) => l.includes(';'));
  const delimiter = useSemicolon ? ';' : ',';

  const splitRow = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const parseNum = (val) => {
    if (val === undefined || val === null || val === '') return NaN;
    const normalized = useSemicolon ? String(val).replace(/\s+/g, '').replace(',', '.') : String(val).trim();
    return Number(normalized);
  };

  const parseBool = (val, defaultVal) => {
    if (val === undefined || val === null || String(val).trim() === '') return defaultVal;
    const s = String(val).trim().toLowerCase();
    if (['false', 'no', 'nej', 'n', '0', 'ej', 'ikke', 'off'].includes(s)) return false;
    if (['true', 'yes', 'ja', 'j', 'y', '1', 'on'].includes(s)) return true;
    return null;
  };

  const items = [];
  let skippedHeader = false;

  for (let rowIdx = 0; rowIdx < rawLines.length; rowIdx++) {
    const parts = splitRow(rawLines[rowIdx]);
    if (parts.length < 6) {
      return { ok: false, error: t('csvBadCols', { line: rowIdx + 1, delim: delimiter }) };
    }

    const [name, lRaw, wRaw, hRaw, wtRaw, qtyRaw, stackRaw, fragileRaw, maxStackRaw] = parts;
    const l = parseNum(lRaw);
    const w = parseNum(wRaw);
    const h = parseNum(hRaw);
    const wt = parseNum(wtRaw);
    const qty = parseNum(qtyRaw);

    if (rowIdx === 0 && [l, w, h, wt, qty].some((n) => !Number.isFinite(n))) {
      skippedHeader = true;
      continue;
    }

    if (!name) return { ok: false, error: t('csvMissingName', { line: rowIdx + 1 }) };
    if (![l, w, h, wt].every((n) => Number.isFinite(n) && n > 0)) {
      return { ok: false, error: t('csvBadDims', { line: rowIdx + 1, name }) };
    }
    if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1) {
      return { ok: false, error: t('csvBadQty', { line: rowIdx + 1, name, val: qtyRaw }) };
    }

    const parsedStack = parseBool(stackRaw, true);
    if (parsedStack === null) {
      return { ok: false, error: t('csvBadStack', { line: rowIdx + 1, name, val: stackRaw }) };
    }

    const parsedFragile = parseBool(fragileRaw, false);
    if (parsedFragile === null) {
      return { ok: false, error: t('csvBadFragile', { line: rowIdx + 1, name, val: fragileRaw }) };
    }

    const isFragile = Boolean(parsedFragile);
    const isStackable = Boolean(parsedStack && !isFragile);

    let maxLoadOnTopKg = isStackable ? 900 : 0;
    if (maxStackRaw !== undefined && maxStackRaw !== '') {
      const m = parseNum(maxStackRaw);
      if (!Number.isFinite(m) || m < 0) {
        return { ok: false, error: t('csvBadMaxStack', { line: rowIdx + 1, name, val: maxStackRaw }) };
      }
      maxLoadOnTopKg = isStackable ? m : 0;
    }

    items.push({
      id: `csv_${Date.now()}_${items.length}`,
      name,
      lengthCm: l,
      widthCm: w,
      heightCm: h,
      weightKg: wt,
      quantity: qty,
      isStackable,
      isFragile,
      maxLoadOnTopKg,
      colorHex: PALETTE_COLORS[items.length % PALETTE_COLORS.length]
    });
  }

  if (items.length === 0) return { ok: false, error: t('csvNoRows') };
  return { ok: true, items, skippedHeader };
}

class LogiPlanWPApp {
  constructor() {
    initLanguage();
    this.packer = new LoadPacker3D();
    setStorageErrorHandler((msg) => this._toast(msg, true));

    this.fleet = Storage.loadFleet();
    this.templates = Storage.loadTemplates();
    this.savedOrders = Storage.loadOrders();

    this.activeVehicle = normalizeVehicle(
      structuredClone(this.fleet.find((v) => v.id === 'preset_std_trailer') || this.fleet[0])
    );
    this.cargoItems = structuredClone(DEFAULT_CARGO_ITEMS);
    this.options = {
      allowStacking: true,
      allowRotation90: true,
      enableSnapping: true,
      showCog: true
    };

    this.activeOrderNumber = generateOrderNumber();
    this.hasManualEdits = false;
    this.selectedPalletId = null;
    this.lastMoveOutcome = null;
    this._preDragPlaced = null;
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
      onDragStart: () => {
        this._preDragPlaced = structuredClone(this.plan?.placedPallets || []);
      },
      onDragPallet: (id, rawX, rawY, rawZ) => this._handleManualDrag(id, rawX, rawY, rawZ),
      onDragEnd: () => this._handleDragEnd(),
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
    this._applyLanguageToDom();
    this.repackAndRender();
  }

  _applyLanguageToDom() {
    const lang = getLang();
    document.documentElement.lang = lang;
    document.title = t('pageTitle');

    $('btnLangSv')?.classList.toggle('active', lang === 'sv');
    $('btnLangEn')?.classList.toggle('active', lang === 'en');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      el.innerHTML = t(el.dataset.i18nHtml);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
    });
  }

  _switchLanguage(nextLang) {
    if (nextLang !== 'sv' && nextLang !== 'en') return;
    setLang(nextLang);
    this._applyLanguageToDom();

    // Recompute dynamic localized strings (axle labels, upgrade recommendations, canvas labels)
    if (this.plan) {
      const rec = !this.plan.fitsCompletely || this.plan.isOverweight
        ? this.packer.buildUpgradeRecommendation(
            this.activeVehicle,
            this.fleet,
            this.cargoItems,
            this.options,
            this.plan.unplacedPallets
          )
        : null;
      this.plan = this.packer.recalculatePlan(
        this.activeVehicle,
        this.plan.placedPallets,
        this.plan.unplacedPallets,
        rec,
        this.options.allowStacking
      );
      this.renderer.setPlan(this.plan);
      this._syncAllUI();
      if (!$('modalFleet').classList.contains('hidden')) this._renderFleetModal();
      if (!$('modalTemplates').classList.contains('hidden')) this._renderTemplatesModal();
      if (!$('modalOrders').classList.contains('hidden')) this._renderOrdersModal();
    }
  }

  _initPwaAndMobile() {
    if ('serviceWorker' in navigator) {
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloading) {
          reloading = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('./sw.js?v=6').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }

    this._deferredInstallPrompt = null;
    const installBtn = $('btnInstallPwa');
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (!isStandalone && isIos) installBtn.classList.remove('hidden');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this._deferredInstallPrompt = e;
      if (!isStandalone) installBtn.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      installBtn.classList.add('hidden');
      this._deferredInstallPrompt = null;
      this._toast(t('toastInstalled'));
    });

    installBtn.addEventListener('click', async () => {
      if (this._deferredInstallPrompt) {
        this._deferredInstallPrompt.prompt();
        const choice = await this._deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') installBtn.classList.add('hidden');
        this._deferredInstallPrompt = null;
      } else if (isIos) {
        this._toast(t('toastIosInstall'));
      } else {
        this._toast(t('toastMenuInstall'));
      }
    });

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
    this.hasManualEdits = false;
    this.lastMoveOutcome = null;
    this._preDragPlaced = null;
    this.plan = this.packer.pack(this.activeVehicle, this.cargoItems, this.options, this.fleet);
    this.renderer.setMoveOutcome(null);
    this.renderer.setOptions(this.options);
    this.renderer.setPlan(this.plan);
    this._syncAllUI();
  }

  _handleManualDrag(instanceId, rawX, rawY, rawZ) {
    const basePlaced = this._preDragPlaced || this.plan.placedPallets;
    const snap = this.options.enableSnapping ? 8 : 0;
    const outcome = this.packer.proposeManualMove(
      this.activeVehicle,
      basePlaced,
      instanceId,
      rawX,
      rawY,
      rawZ,
      snap,
      true,
      this.options.allowStacking
    );
    if (!outcome) return;

    this.lastMoveOutcome = outcome;
    this.plan = this.packer.recalculatePlan(
      this.activeVehicle,
      outcome.updatedPlaced,
      this.plan.unplacedPallets,
      this.plan.upgradeRecommendation,
      this.options.allowStacking
    );
    this.renderer.setMoveOutcome(outcome);
    this.renderer.setPlan(this.plan);
    this._renderAnalytics();
    this._renderInspector();
    this._renderManifest();
  }

  _handleDragEnd() {
    if (this.lastMoveOutcome && !this.lastMoveOutcome.isValidPlacement && this._preDragPlaced) {
      const reason = this.lastMoveOutcome.validationErrors[0] || t('inspInvalidFallback');
      this.plan = this.packer.recalculatePlan(
        this.activeVehicle,
        this._preDragPlaced,
        this.plan.unplacedPallets,
        this.plan.upgradeRecommendation,
        this.options.allowStacking
      );
      this.lastMoveOutcome = null;
      this.renderer.setMoveOutcome(null);
      this.renderer.setPlan(this.plan);
      this._renderAnalytics();
      this._renderInspector();
      this._renderManifest();
      this._toast(t('toastMoveReverted', { reason }), true);
    } else if (this.lastMoveOutcome?.isValidPlacement) {
      this.hasManualEdits = true;
    }
    this._preDragPlaced = null;
  }

  rotateSelectedPallet() {
    if (!this.selectedPalletId || !this.plan) return;
    const outcome = this.packer.rotatePlacedPallet(
      this.activeVehicle,
      this.plan.placedPallets,
      this.selectedPalletId,
      this.options.allowStacking
    );
    if (!outcome) return;

    if (!outcome.isValidPlacement) {
      this.lastMoveOutcome = outcome;
      this._renderInspector();
      this._toast(t('toastCannotRotate', { reason: outcome.validationErrors[0] || '' }), true);
      return;
    }
    this._commitValidOutcome(outcome);
  }

  parkSelectedOutside() {
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);
    if (!p) return;
    const outcome = this.packer.findOutsideParkSpot(
      this.activeVehicle,
      this.plan.placedPallets,
      p.instanceId,
      this.options.allowStacking
    );
    if (outcome?.isValidPlacement) {
      this._commitValidOutcome(outcome);
      this._toast(t('toastParkedOutside', { seq: p.sequenceNumber }));
    }
  }

  toggleSelectedTier() {
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);
    if (!p) return;

    if (p.y > 0.5) {
      const outcome = this.packer.proposeManualMove(
        this.activeVehicle,
        this.plan.placedPallets,
        p.instanceId,
        p.x,
        0,
        p.z,
        this.options.enableSnapping ? 8 : 0,
        false,
        this.options.allowStacking
      );
      if (outcome?.isValidPlacement) {
        this._commitValidOutcome(outcome);
        this._toast(t('toastDroppedFloor', { seq: p.sequenceNumber }));
      } else {
        this._toast(t('toastCannotDrop', { reason: outcome?.validationErrors[0] || '' }), true);
      }
      return;
    }

    if (!this.options.allowStacking) {
      this._toast(t('toastEnableStacking'), true);
      return;
    }
    const outcome = this.packer.findNearestStackTarget(
      this.activeVehicle,
      this.plan.placedPallets,
      p.instanceId,
      this.options.allowStacking
    );
    if (outcome?.isValidPlacement) {
      this._commitValidOutcome(outcome);
      const updated = this.plan.placedPallets.find((x) => x.instanceId === p.instanceId);
      this._toast(t('toastStackedOnto', { seq: p.sequenceNumber, tier: updated?.tier || 2 }));
    } else {
      this._toast(t('toastNoStackBase'), true);
    }
  }

  nudgeSelected(axis, delta) {
    const p = this.plan?.placedPallets.find((x) => x.instanceId === this.selectedPalletId);
    if (!p) return;
    const nx = axis === 'x' ? p.x + delta : p.x;
    const nz = axis === 'z' ? p.z + delta : p.z;
    const outcome = this.packer.proposeManualMove(
      this.activeVehicle,
      this.plan.placedPallets,
      p.instanceId,
      nx,
      p.y,
      nz,
      0,
      false,
      this.options.allowStacking
    );
    if (!outcome) return;
    if (!outcome.isValidPlacement) {
      this.lastMoveOutcome = outcome;
      this._renderInspector();
      this._toast(t('toastBlocked', { reason: outcome.validationErrors[0] || '' }), true);
      return;
    }
    this._commitValidOutcome(outcome);
  }

  _commitValidOutcome(outcome) {
    this.hasManualEdits = true;
    this.lastMoveOutcome = outcome;
    this.plan = this.packer.recalculatePlan(
      this.activeVehicle,
      outcome.updatedPlaced,
      this.plan.unplacedPallets,
      this.plan.upgradeRecommendation,
      this.options.allowStacking
    );
    this.renderer.setMoveOutcome(outcome);
    this.renderer.setPlan(this.plan);
    this._renderAnalytics();
    this._renderInspector();
    this._renderManifest();
  }

  // ---------------- UI RENDERING ----------------

  _syncAllUI() {
    $('topbarVehicleCategory').textContent = translateCategory(this.activeVehicle.category).toUpperCase();
    $('topbarVehicleName').textContent = translateVehicleName(this.activeVehicle);
    $('topbarVehicleDims').textContent =
      `${this.activeVehicle.lengthCm} × ${this.activeVehicle.widthCm} × ${this.activeVehicle.heightCm} cm` +
      (this.activeVehicle.doorHeightCm < this.activeVehicle.heightCm
        ? ` (${t('doorShort')} ${this.activeVehicle.doorHeightCm}cm)`
        : '');
    $('templateCountBadge').textContent = String(this.templates.length);
    $('orderCountBadge').textContent = String(this.savedOrders.length);

    $('ovLength').value = this.activeVehicle.lengthCm;
    $('ovWidth').value = this.activeVehicle.widthCm;
    $('ovHeight').value = this.activeVehicle.heightCm;
    $('ovPayload').value = this.activeVehicle.maxPayloadKg;

    $('optStacking').checked = this.options.allowStacking;
    $('optRotation').checked = this.options.allowRotation90;
    $('optSnap').checked = this.options.enableSnapping;
    $('optShowCog').checked = this.options.showCog;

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
    const totalUnits = this.cargoItems.reduce((s, c) => s + (Math.floor(Number(c.quantity)) || 0), 0);
    $('orderUnitsSummary').textContent = t('unitsCount', { n: totalUnits });
    list.innerHTML = '';

    if (this.cargoItems.length === 0) {
      list.innerHTML = `<div class="muted" style="text-align:center;padding:24px 8px;">${t('emptyOrderMsg')}</div>`;
      return;
    }

    for (const item of this.cargoItems) {
      const ruleClass = item.isFragile ? 'fragile' : item.isStackable ? 'stack' : 'nostack';
      const maxTop = Number(item.maxLoadOnTopKg ?? 0);
      const ruleText = item.isFragile
        ? t('ruleFragile')
        : item.isStackable
          ? (maxTop > 0 ? t('ruleStackableMax', { kg: maxTop }) : t('ruleStackableZero'))
          : t('ruleNonStackable');

      const card = document.createElement('div');
      card.className = 'cargo-card';
      card.innerHTML = `
        <div class="cargo-top">
          <div class="cargo-title-wrap">
            <span class="color-dot" style="background:${item.colorHex}"></span>
            <span class="cargo-name" title="${this._esc(item.name)}">${this._esc(item.name)}</span>
          </div>
          <button class="del-btn">✕</button>
        </div>
        <div class="cargo-dims mono">${item.lengthCm}×${item.widthCm}×${item.heightCm} cm • ${item.weightKg} ${t('perEach')}</div>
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

    const loadedCount = p.loadedPallets?.length ?? p.placedPallets.length;
    const stagedCount = p.stagedOutsidePallets?.length ?? 0;
    const totalCount = p.placedPallets.length + p.unplacedPallets.length;
    $('placedRatioBadge').textContent = t('placedRatio', { placed: loadedCount, total: totalCount });

    const statusCard = $('statusCard');
    const upgradeBanner = $('upgradeBanner');
    const unplacedList = $('unplacedList');
    const btnApplyUpgrade = $('btnApplyUpgrade');
    const mobilePill = $('mobileFitPill');

    const hasProblem =
      p.hasInvalidPlacements || !p.fitsCompletely || p.isOverweight || p.axle.isAxleOverloaded;

    if (!hasProblem) {
      statusCard.className = 'status-card ok';
      if (stagedCount > 0) {
        if (mobilePill) {
          mobilePill.className = 'mobile-fit-pill ok';
          mobilePill.textContent = t('pillStaged', { n: stagedCount });
        }
        $('statusTitle').textContent = t('statusStagedTitle', { n: stagedCount });
        $('statusSubtitle').textContent = t('statusStagedSub', { loaded: loadedCount, staged: stagedCount });
      } else {
        if (mobilePill) {
          mobilePill.className = 'mobile-fit-pill ok';
          mobilePill.textContent = t('pillFits');
        }
        $('statusTitle').textContent = totalCount > 0 ? t('statusOptimalTitle') : t('statusReadyTitle');
        $('statusSubtitle').textContent =
          totalCount > 0 ? t('statusOptimalSub', { n: loadedCount }) : t('statusReadySub');
      }
      upgradeBanner.classList.add('hidden');
      unplacedList.classList.add('hidden');
    } else {
      statusCard.className = 'status-card warn';
      if (p.hasInvalidPlacements) {
        if (mobilePill) { mobilePill.className = 'mobile-fit-pill warn'; mobilePill.textContent = t('pillInvalid'); }
        $('statusTitle').textContent = t('statusInvalidTitle');
        $('statusSubtitle').textContent = p.placementErrors.slice(0, 2).join(' • ');
      } else if (p.isOverweight) {
        if (mobilePill) { mobilePill.className = 'mobile-fit-pill warn'; mobilePill.textContent = t('pillOverweight'); }
        $('statusTitle').textContent = t('statusOverweightTitle');
        $('statusSubtitle').textContent = t('statusOverweightSub', {
          kg: Math.round(p.totalWeightKg),
          max: Math.round(p.vehicle.maxPayloadKg)
        });
      } else if (!p.fitsCompletely) {
        if (mobilePill) { mobilePill.className = 'mobile-fit-pill warn'; mobilePill.textContent = t('pillOverflow', { n: p.unplacedPallets.length }); }
        $('statusTitle').textContent = t('statusOverflowTitle', { n: p.unplacedPallets.length });
        $('statusSubtitle').textContent = t('statusOverflowSub', { n: p.unplacedPallets.length });
      } else if (p.axle.isAxleOverloaded) {
        if (mobilePill) { mobilePill.className = 'mobile-fit-pill warn'; mobilePill.textContent = t('pillAxle'); }
        $('statusTitle').textContent = t('statusAxleTitle');
        $('statusSubtitle').textContent = p.axle.warningMessage || t('statusAxleSub');
      }

      if (p.upgradeRecommendation && !p.fitsCompletely) {
        upgradeBanner.classList.remove('hidden');
        $('upgradeMessage').textContent = p.upgradeRecommendation.message;
        if (p.upgradeRecommendation.recommendedVehicle) {
          btnApplyUpgrade.classList.remove('hidden');
          btnApplyUpgrade.textContent = t('btnSwitchVehicle', {
            name: translateVehicleName(p.upgradeRecommendation.recommendedVehicle)
          });
          btnApplyUpgrade.onclick = () => {
            this.activeVehicle = normalizeVehicle(structuredClone(p.upgradeRecommendation.recommendedVehicle));
            this.repackAndRender();
            this._toast(t('toastUpgraded', { name: translateVehicleName(this.activeVehicle) }));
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
              `<div class="unplaced-item"><strong>${this._esc(u.name)}</strong> (${u.lengthCm}×${u.widthCm}×${u.heightCm} cm, ${u.weightKg} kg) — ${this._esc(u.reason)}</div>`
          )
          .join('');
      } else {
        unplacedList.classList.add('hidden');
      }
    }

    this._setRing('ringVolume', p.volumeUtilizationPercent);
    $('kpiVolPct').textContent = `${Math.round(p.volumeUtilizationPercent)}%`;
    $('kpiVolDetail').textContent = `${p.usedVolumeM3.toFixed(1)} / ${p.totalVolumeM3.toFixed(1)} m³`;

    this._setRing('ringWeight', p.weightUtilizationPercent);
    $('kpiWtPct').textContent = `${Math.round(p.weightUtilizationPercent)}%`;
    $('kpiWtDetail').textContent = `${Math.round(p.totalWeightKg).toLocaleString()} / ${Math.round(p.vehicle.maxPayloadKg).toLocaleString()} kg`;

    this._setBar('barLdm', p.loadingMeterPercent);
    $('metricLdmText').textContent = `${p.usedLoadingMeters.toFixed(2)} / ${p.maxLoadingMeters.toFixed(2)} LDM (${Math.round(p.loadingMeterPercent)}%)`;

    this._setBar('barArea', p.floorAreaPercent);
    $('metricAreaText').textContent = `${p.floorAreaM2.toFixed(1)}/${p.totalAreaM2.toFixed(1)} m² • ${t('lenShort')} ${p.occupiedLengthM.toFixed(1)}/${p.maxLengthM.toFixed(1)}m`;

    const ax = p.axle;
    $('cogBadge').textContent = t('cogBadge', { pct: ax.cogPercent.toFixed(0) });
    $('cogMarker').style.left = `${Math.min(96, Math.max(4, ax.cogPercent))}%`;

    if (ax.hasAxles) {
      $('axleCardTitle').textContent = t('axleTitleMoment');
      $('frontAxleText').textContent = `${ax.frontAxleLabel}: ${Math.round(ax.frontAxleKg).toLocaleString()} / ${ax.frontAxleMaxKg.toLocaleString()} kg`;
      $('rearAxleText').textContent = `${ax.rearAxleLabel}: ${Math.round(ax.rearAxleKg).toLocaleString()} / ${ax.rearAxleMaxKg.toLocaleString()} kg`;
      $('axleFootnote').textContent = t('axleNoteMoment');
    } else {
      $('axleCardTitle').textContent = t('axleTitleContainer');
      $('frontAxleText').textContent = t('containerLongCog', { pct: ax.cogPercent.toFixed(1) });
      $('rearAxleText').textContent = t('containerLatOffset', {
        pct: `${ax.lateralOffsetPercent >= 0 ? '+' : ''}${ax.lateralOffsetPercent.toFixed(1)}`
      });
      $('axleFootnote').textContent = t('axleNoteContainer');
    }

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
      list.innerHTML = `<div class="muted small-hint" style="padding:8px 0;">${t('noPlacedPallets')}</div>`;
      return;
    }

    for (const p of this.plan.placedPallets) {
      const locLabel = p.isOutsideVehicle
        ? t('stagedBadge')
        : p.tier <= 1
          ? t('tierFloorUpper')
          : t('tierNUpper', { n: p.tier });
      const row = document.createElement('div');
      row.className = `manifest-row ${p.instanceId === this.selectedPalletId ? 'selected' : ''}`;
      row.innerHTML = `
        <div class="manifest-left">
          <span class="color-dot" style="background:${p.colorHex}"></span>
          <strong class="mono">#${p.sequenceNumber}</strong>
          <span class="manifest-name">${this._esc(p.name)}</span>
        </div>
        <span class="mono muted" style="font-size:10px;${p.isOutsideVehicle ? 'color:#38d9f5;' : ''}">${locLabel} • ${Math.round(p.weightKg)}kg</span>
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
      warnBanner.textContent = t('warningPrefix') + this.lastMoveOutcome.validationErrors.join(' • ');
      warnBanner.classList.remove('hidden');
    } else if (this.plan?.hasInvalidPlacements && this.plan.placementErrors.length) {
      warnBanner.textContent = t('invalidPlanPrefix') + this.plan.placementErrors.join(' • ');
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
    badge.textContent = p.isFragile
      ? t('pdfFragile')
      : p.isStackable
        ? `MAX ${Math.round(p.maxLoadOnTopKg)}KG`
        : t('ruleNonStackable');

    const locText = p.isOutsideVehicle
      ? t('stagedBadge')
      : p.tier <= 1
        ? t('tierFloor')
        : t('tierN', { n: p.tier });
    $('inspCoords').textContent = `X: ${Math.round(p.x)} cm • Y: ${Math.round(p.y)} cm (${locText}) • Z: ${Math.round(p.z)} cm`;
    $('inspDims').textContent = `${Math.round(p.lengthCm)} × ${Math.round(p.widthCm)} × ${Math.round(p.heightCm)} cm • ${Math.round(p.weightKg)} kg${p.isRotated ? t('rotatedNote') : ''}`;
    $('btnToggleTier').textContent = p.y > 0.5 ? t('btnDropFloor') : t('btnLiftStack');
    $('btnParkOutside').classList.toggle('hidden', Boolean(p.isOutsideVehicle));

    const st = $('inspStatus');
    if (this.lastMoveOutcome && !this.lastMoveOutcome.isValidPlacement) {
      st.className = 'inspector-status error';
      st.textContent = this.lastMoveOutcome.validationErrors[0] || t('inspInvalidFallback');
    } else if (p.isOutsideVehicle) {
      st.className = 'inspector-status';
      st.textContent = t('inspParkedOutside');
    } else if (this.lastMoveOutcome?.snappedToPalletId) {
      st.className = 'inspector-status';
      st.textContent = t('inspSnappedStack');
    } else if (this.lastMoveOutcome?.snappedToFloor) {
      st.className = 'inspector-status';
      st.textContent = t('inspSnappedFloor');
    } else {
      st.className = 'inspector-status';
      st.textContent = t('inspDefault');
    }
  }

  _renderHoverTooltip(pallet, sx, sy) {
    const tip = $('hoverTooltip');
    if (!pallet || this.renderer.pointerMode) {
      tip.classList.add('hidden');
      return;
    }
    const loc = pallet.isOutsideVehicle
      ? t('stagedBadge')
      : pallet.tier <= 1
        ? t('tierFloorUpper')
        : t('tierNUpper', { n: pallet.tier });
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
        ${loc} • (${Math.round(pallet.x)}, ${Math.round(pallet.y)}, ${Math.round(pallet.z)}) cm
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
        maxLoadOnTopKg: tmpl.isStackable && !tmpl.isFragile ? Number(tmpl.maxLoadOnTopKg ?? 0) : 0,
        colorHex: tmpl.colorHex
      });
    }
    this.repackAndRender();
    this._toast(t('toastAddedCargo', { qty: addQty, name: tmpl.name }));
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
      const isSelected = !this.activeVehicle.isCustomOverride && v.id === this.activeVehicle.id;
      const obsNote = v.obstacles?.length ? t('wheelArchNote') : '';
      const doorNote = v.doorHeightCm < v.heightCm ? t('doorHNote', { cm: v.doorHeightCm }) : '';
      const vName = translateVehicleName(v);
      const card = document.createElement('div');
      card.className = `fleet-card ${isSelected ? 'active' : ''}`;
      card.innerHTML = `
        <div class="card-head-row">
          <span class="pill-badge">${this._esc(translateCategory(v.category))}</span>
          <div style="display:flex;align-items:center;gap:6px;">
            ${isSelected ? `<span class="accent-text small-hint">${t('activeBadge')}</span>` : ''}
            ${!v.isPreset ? '<button class="del-btn">✕</button>' : ''}
          </div>
        </div>
        <strong>${this._esc(vName)}</strong>
        <div class="mono muted" style="font-size:11px;">${v.lengthCm} × ${v.widthCm} × ${v.heightCm} cm${doorNote}${obsNote}</div>
        <div class="mono" style="font-size:11px;color:#cbd5e1;">
          ${vehicleVolumeM3(v).toFixed(1)} m³ • ${t('maxKgNote', { kg: v.maxPayloadKg.toLocaleString() })}
        </div>
      `;
      card.querySelector('.del-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!window.confirm(t('confirmDeleteVehicle', { name: vName }))) return;
        this.fleet = this.fleet.filter((x) => x.id !== v.id);
        Storage.saveFleet(this.fleet);
        this._renderFleetModal();
      });
      card.addEventListener('click', () => {
        this.activeVehicle = normalizeVehicle(structuredClone(v));
        this.activeVehicle.isCustomOverride = false;
        this.repackAndRender();
        this._closeModal('modalFleet');
        this._toast(t('toastSwitchedVehicle', { name: translateVehicleName(this.activeVehicle) }));
      });
      grid.appendChild(card);
    }
  }

  _renderTemplatesModal() {
    const list = $('templateLibraryList');
    list.innerHTML = '';
    if (this.templates.length === 0) {
      list.innerHTML = `<div class="muted" style="grid-column:1/-1;text-align:center;padding:24px;">${t('emptyTemplates')}</div>`;
      return;
    }
    for (const tItem of this.templates) {
      const maxTop = Number(tItem.maxLoadOnTopKg ?? 0);
      const ruleStr = tItem.isFragile
        ? t('lblFragileTopOnly')
        : tItem.isStackable
          ? t('ruleStackableMax', { kg: maxTop })
          : t('ruleNonStackable');
      const card = document.createElement('div');
      card.className = 'tmpl-card';
      card.innerHTML = `
        <div class="card-head-row">
          <div style="display:flex;align-items:center;gap:7px;">
            <span class="color-dot" style="background:${tItem.colorHex}"></span>
            <strong>${this._esc(tItem.name)}</strong>
          </div>
          <button class="del-btn">✕</button>
        </div>
        <div class="mono muted" style="font-size:11px;">${tItem.lengthCm}×${tItem.widthCm}×${tItem.heightCm} cm • ${tItem.weightKg} kg • ${ruleStr}</div>
        ${tItem.notes ? `<div class="muted small-hint">${this._esc(tItem.notes)}</div>` : ''}
        <button class="btn btn-xs btn-primary" style="margin-top:4px;">${t('btnAddNToOrder', { n: tItem.defaultQuantity || 1 })}</button>
      `;
      card.querySelector('.btn').addEventListener('click', (e) => {
        e.stopPropagation();
        this._addCargoFromTemplate(tItem, tItem.defaultQuantity || 1);
        this._closeModal('modalTemplates');
      });
      card.querySelector('.del-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        if (!window.confirm(t('confirmDeleteTemplate', { name: tItem.name }))) return;
        this.templates = this.templates.filter((x) => x.id !== tItem.id);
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
      list.innerHTML = `<div class="muted" style="text-align:center;padding:28px;">${t('emptyOrders')}</div>`;
      return;
    }

    for (const ord of this.savedOrders) {
      const placedCount = ord.placedPalletCount ?? ord.palletCount ?? 0;
      const orderedCount = ord.orderedPalletCount ?? ord.palletCount ?? 0;
      const placedVol = ord.placedVolumeM3 ?? ord.totalVolumeM3 ?? 0;
      const placedWt = ord.placedWeightKg ?? ord.totalWeightKg ?? 0;
      const unplacedCount = Math.max(0, orderedCount - placedCount);

      const card = document.createElement('div');
      card.className = 'order-card';
      card.innerHTML = `
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
            <span class="pill-badge">${this._esc(ord.orderNumber)}</span>
            <strong>${this._esc(ord.clientName)}</strong>
            ${ord.hasInvalidPlacements ? `<span class="rule-pill fragile">${t('badgeInvalid')}</span>` : ord.isOverflow || ord.isOverweight ? `<span class="rule-pill fragile">${t('badgeOverflowWt')}</span>` : `<span class="rule-pill stack">${t('pillFits')}</span>`}
            ${ord.hasManualEdits ? `<span class="rule-pill nostack">${t('badgeManualLayout')}</span>` : ''}
          </div>
          <div class="muted small-hint">
            ${this._esc(t('orderSummaryLine', {
              vehicle: translateVehicleName(ord.vehicle),
              placed: placedCount,
              ordered: orderedCount,
              unplaced: unplacedCount > 0 ? t('orderUnplacedSuffix', { n: unplacedCount }) : '',
              vol: placedVol.toFixed(1),
              wt: Math.round(placedWt).toLocaleString()
            }))}
          </div>
          <div class="muted" style="font-size:10px;">${t('savedAt', { date: new Date(ord.createdAt).toLocaleString() })}</div>
        </div>
        <div class="inline-btns">
          <button class="btn btn-sm btn-primary btn-load">${t('btnLoadPlan')}</button>
          <button class="icon-btn xs btn-del">✕</button>
        </div>
      `;
      card.querySelector('.btn-load').addEventListener('click', () => {
        this.activeVehicle = normalizeVehicle(structuredClone(ord.vehicle));
        this.cargoItems = structuredClone(ord.cargoItems || []);
        this.activeOrderNumber = ord.orderNumber;
        if (ord.options) this.options = { ...this.options, ...ord.options };
        $('clientNameInput').value = ord.clientName;

        if (Array.isArray(ord.placedPallets)) {
          this.hasManualEdits = Boolean(ord.hasManualEdits);
          this.lastMoveOutcome = null;
          this.plan = this.packer.recalculatePlan(
            this.activeVehicle,
            structuredClone(ord.placedPallets),
            structuredClone(ord.unplacedPallets || []),
            null,
            this.options.allowStacking
          );
          if (!this.plan.fitsCompletely || this.plan.isOverweight) {
            this.plan.upgradeRecommendation = this.packer.buildUpgradeRecommendation(
              this.activeVehicle,
              this.fleet,
              this.cargoItems,
              this.options,
              this.plan.unplacedPallets
            );
          }
          this.renderer.setMoveOutcome(null);
          this.renderer.setOptions(this.options);
          this.renderer.setPlan(this.plan);
          this._syncAllUI();
        } else {
          this.repackAndRender();
        }
        this._closeModal('modalOrders');
        this._toast(
          ord.hasManualEdits
            ? t('toastLoadedManual', { ord: ord.orderNumber })
            : t('toastLoadedBooking', { ord: ord.orderNumber })
        );
      });
      card.querySelector('.btn-del').addEventListener('click', () => {
        if (!window.confirm(t('confirmDeleteOrder', { ord: ord.orderNumber, client: ord.clientName }))) return;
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
    sel.innerHTML = `<option value="">${t('optCustomDims')}</option>`;
    for (const tmpl of this.templates) {
      const opt = document.createElement('option');
      opt.value = tmpl.id;
      opt.textContent = `${tmpl.name} (${tmpl.lengthCm}×${tmpl.widthCm}×${tmpl.heightCm} cm, ${tmpl.weightKg} kg)`;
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

  // ---------------- PROPORTIONAL PRINT / PDF LOAD PLAN GENERATOR ----------------

  _printLoadPlan() {
    const p = this.plan;
    if (!p) return;
    const v = p.vehicle;
    const loaded = p.loadedPallets || p.placedPallets;
    const staged = p.stagedOutsidePallets || [];
    const client = $('clientNameInput').value.trim() || 'Standard Client';
    const orderNo = this.activeOrderNumber || generateOrderNumber();

    const maxW = 680;
    const topScale = Math.min(maxW / v.lengthCm, 210 / v.widthCm);
    const topW = Math.round(v.lengthCm * topScale);
    const topH = Math.round(v.widthCm * topScale);

    const obsRectsTop = (v.obstacles || [])
      .map(
        (obs) =>
          `<rect x="${(obs.x * topScale).toFixed(1)}" y="${(obs.z * topScale).toFixed(1)}" width="${(obs.lengthCm * topScale).toFixed(1)}" height="${(obs.widthCm * topScale).toFixed(1)}" fill="#64748b" fill-opacity="0.7" stroke="#d97706" stroke-width="1"/>`
      )
      .join('');

    const topRects = loaded
      .map(
        (pal) => `
      <rect x="${(pal.x * topScale).toFixed(1)}" y="${(pal.z * topScale).toFixed(1)}" width="${(pal.lengthCm * topScale).toFixed(1)}" height="${(pal.widthCm * topScale).toFixed(1)}" fill="${pal.colorHex}" fill-opacity="0.82" stroke="#0f172a" stroke-width="1"/>
      <text x="${((pal.x + pal.lengthCm / 2) * topScale).toFixed(1)}" y="${((pal.z + pal.widthCm / 2) * topScale + 3).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">#${pal.sequenceNumber}</text>
    `
      )
      .join('');

    const sideScale = Math.min(maxW / v.lengthCm, 175 / v.heightCm);
    const sideW = Math.round(v.lengthCm * sideScale);
    const sideH = Math.round(v.heightCm * sideScale);

    const doorLineSide =
      v.doorHeightCm < v.heightCm
        ? `<line x1="0" y1="${(sideH - v.doorHeightCm * sideScale).toFixed(1)}" x2="${sideW}" y2="${(sideH - v.doorHeightCm * sideScale).toFixed(1)}" stroke="#d97706" stroke-width="1.2" stroke-dasharray="5,4"/>
           <text x="${sideW - 4}" y="${(sideH - v.doorHeightCm * sideScale - 3).toFixed(1)}" font-size="8" font-weight="700" fill="#b45309" text-anchor="end">${t('pdfDoorMax', { cm: v.doorHeightCm })}</text>`
        : '';

    const sideRects = loaded
      .map(
        (pal) => `
      <rect x="${(pal.x * sideScale).toFixed(1)}" y="${(sideH - (pal.y + pal.heightCm) * sideScale).toFixed(1)}" width="${(pal.lengthCm * sideScale).toFixed(1)}" height="${(pal.heightCm * sideScale).toFixed(1)}" fill="${pal.colorHex}" fill-opacity="0.82" stroke="#0f172a" stroke-width="1"/>
      <text x="${((pal.x + pal.lengthCm / 2) * sideScale).toFixed(1)}" y="${(sideH - (pal.y + pal.heightCm / 2) * sideScale + 3).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">#${pal.sequenceNumber}</text>
    `
      )
      .join('');

    const statusBadge = p.hasInvalidPlacements
      ? t('pdfStatusInvalid')
      : p.isOverweight
        ? t('pdfStatusOverweight')
        : !p.fitsCompletely
          ? t('pdfStatusOverflow', { n: p.unplacedPallets.length })
          : p.axle.isAxleOverloaded
            ? t('pdfStatusAxle')
            : staged.length > 0
              ? t('pdfStatusStaged', { n: staged.length })
              : t('pdfStatusAllFit');

    const rows = loaded
      .map(
        (pal) => `
      <tr>
        <td>☐</td>
        <td><strong>#${pal.sequenceNumber}</strong></td>
        <td>${this._esc(pal.name)}</td>
        <td>${Math.round(pal.lengthCm)} × ${Math.round(pal.widthCm)} × ${Math.round(pal.heightCm)} cm</td>
        <td>${pal.tier <= 1 ? t('tierFloor') : t('tierN', { n: pal.tier })} • (${Math.round(pal.x)}, ${Math.round(pal.y)}, ${Math.round(pal.z)})</td>
        <td>${pal.isFragile ? t('pdfFragile') : pal.isStackable ? `${t('pdfYes')} (≤${Math.round(pal.maxLoadOnTopKg)}kg)` : t('pdfNo')}</td>
        <td>${Math.round(pal.weightKg)} kg</td>
      </tr>
    `
      )
      .join('');

    const notLoadedRows = [
      ...staged.map((s) => ({
        name: `#${s.sequenceNumber} ${s.name}`,
        lengthCm: s.lengthCm,
        widthCm: s.widthCm,
        heightCm: s.heightCm,
        weightKg: s.weightKg,
        reason: t('pdfStagedReason')
      })),
      ...p.unplacedPallets
    ];

    const unplacedSection =
      notLoadedRows.length > 0
        ? `
      <h3 style="font-size:12px;color:#be123c;margin-top:14px;">${t('pdfUnplacedTitle', { n: notLoadedRows.length })}</h3>
      <table class="print-table">
        <thead><tr><th>#</th><th>${t('pdfColItem')}</th><th>${t('pdfColDims')}</th><th>${t('pdfColWeight')}</th><th>${t('pdfColReason')}</th></tr></thead>
        <tbody>
          ${notLoadedRows
            .map(
              (u, i) => `
            <tr style="background:#fff1f2;">
              <td>${i + 1}</td>
              <td><strong>${this._esc(u.name)}</strong></td>
              <td>${Math.round(u.lengthCm)} × ${Math.round(u.widthCm)} × ${Math.round(u.heightCm)} cm</td>
              <td>${Math.round(u.weightKg)} kg</td>
              <td>${this._esc(u.reason)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
        : '';

    $('printSheet').innerHTML = `
      <div class="print-header">
        <div>
          <h1 style="font-size:18px;margin-bottom:4px;display:flex;align-items:center;gap:10px;">
            <img src="assets/wp-logo.png" alt="LogiPlan WP" style="width:42px;height:38px;border-radius:9px;vertical-align:middle;" />
            <span style="font-size:14px;font-weight:700;color:#0f172a;">${t('pdfTitle')}</span>
          </h1>
          <div style="font-size:11px;color:#475569;">${t('pdfClient')}: <strong>${this._esc(client)}</strong> | ${t('pdfVehicle')}: <strong>${this._esc(translateVehicleName(v))}</strong> (${v.lengthCm}×${v.widthCm}×${v.heightCm} cm, ${t('doorShort')} ${v.doorHeightCm}×${v.doorWidthCm} cm)</div>
        </div>
        <div style="text-align:right;font-size:11px;">
          <div><strong>${this._esc(orderNo)}</strong></div>
          <div>${new Date().toLocaleString()}</div>
        </div>
      </div>

      <div class="print-summary-grid">
        <div class="print-kpi"><small>${t('pdfVolPlaced')}</small><strong>${p.usedVolumeM3.toFixed(1)} / ${p.totalVolumeM3.toFixed(1)} m³ (${p.volumeUtilizationPercent.toFixed(0)}%)</strong></div>
        <div class="print-kpi"><small>${t('pdfWtPlaced')}</small><strong>${Math.round(p.totalWeightKg).toLocaleString()} / ${Math.round(v.maxPayloadKg).toLocaleString()} kg</strong></div>
        <div class="print-kpi"><small>${t('pdfLdm')}</small><strong>${p.usedLoadingMeters.toFixed(2)} LDM (${t('lenShort')} ${p.occupiedLengthM.toFixed(1)}m)</strong></div>
        <div class="print-kpi"><small>${t('pdfStatusCog')}</small><strong>${statusBadge} • ${t('cogBadge', { pct: p.axle.cogPercent.toFixed(0) })}</strong></div>
      </div>

      <div class="print-schematic">
        <h3>${t('pdfTopTitle')}</h3>
        <svg viewBox="0 0 ${topW} ${topH}" style="width:${topW}px;max-width:100%;height:auto;border:1.5px solid #334155;background:#f8fafc;display:block;">${obsRectsTop}${topRects}</svg>
      </div>

      <div class="print-schematic">
        <h3>${t('pdfSideTitle')}</h3>
        <svg viewBox="0 0 ${sideW} ${sideH}" style="width:${sideW}px;max-width:100%;height:auto;border:1.5px solid #334155;background:#f8fafc;display:block;">${sideRects}${doorLineSide}</svg>
      </div>

      <h3 style="font-size:12px;">${t('pdfSeqTitle', { placed: loaded.length, ordered: p.placedPallets.length + p.unplacedPallets.length })}</h3>
      <table class="print-table">
        <thead><tr><th>${t('pdfColDone')}</th><th>${t('pdfColSeq')}</th><th>${t('pdfColItem')}</th><th>${t('pdfColDims')}</th><th>${t('pdfColPos')}</th><th>${t('pdfColStack')}</th><th>${t('pdfColWeight')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${unplacedSection}
    `;

    window.print();
  }

  // ---------------- EVENT WIRING ----------------

  _bindUI() {
    $('btnLangSv').addEventListener('click', () => this._switchLanguage('sv'));
    $('btnLangEn').addEventListener('click', () => this._switchLanguage('en'));
    $('btnOpenFleet').addEventListener('click', () => this._openModal('modalFleet'));
    $('btnQuickVehicle').addEventListener('click', () => this._openModal('modalFleet'));
    $('btnOpenTemplates').addEventListener('click', () => this._openModal('modalTemplates'));
    $('btnOpenOrders').addEventListener('click', () => this._openModal('modalOrders'));
    $('btnOpenCsv').addEventListener('click', () => this._openModal('modalCsv'));
    $('btnAddCargo').addEventListener('click', () => this._openModal('modalAddCargo'));
    $('btnPrintPdf').addEventListener('click', () => this._printLoadPlan());

    $('btnRestoreDefaultTemplates').addEventListener('click', () => {
      if (!window.confirm(t('confirmRestoreTemplates'))) return;
      this.templates = structuredClone(DEFAULT_TEMPLATES);
      Storage.saveTemplates(this.templates);
      this._renderTemplatesModal();
      this._syncAllUI();
      this._toast(t('toastDefaultsRestored'));
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this._closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.add('hidden');
      });
    });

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

    $('btnToggleVehicleOverride').addEventListener('click', () => {
      $('vehicleOverrideDrawer').classList.toggle('hidden');
    });
    const readOverrideDims = () => ({
      lengthCm: Math.min(2500, Math.max(100, Number($('ovLength').value) || this.activeVehicle.lengthCm)),
      widthCm: Math.min(400, Math.max(80, Number($('ovWidth').value) || this.activeVehicle.widthCm)),
      heightCm: Math.min(450, Math.max(80, Number($('ovHeight').value) || this.activeVehicle.heightCm)),
      maxPayloadKg: Math.min(60000, Math.max(200, Number($('ovPayload').value) || this.activeVehicle.maxPayloadKg))
    });
    $('btnApplyOverride').addEventListener('click', () => {
      const dims = readOverrideDims();
      const baseName = stripCustomSuffix(translateVehicleName(this.activeVehicle));
      this.activeVehicle = normalizeVehicle({
        ...this.activeVehicle,
        id: `override_${Date.now()}`,
        name: `${baseName} (${t('modifiedSuffix')})`,
        ...dims,
        doorHeightCm: Math.min(dims.heightCm, this.activeVehicle.doorHeightCm),
        doorWidthCm: Math.min(dims.widthCm, this.activeVehicle.doorWidthCm),
        isPreset: false,
        isCustomOverride: true
      });
      this.repackAndRender();
      this._toast(t('toastAppliedCustomDims', { l: dims.lengthCm, w: dims.widthCm, h: dims.heightCm }));
    });
    $('btnSaveOverrideAsPreset').addEventListener('click', () => {
      const dims = readOverrideDims();
      const baseName = stripCustomSuffix(translateVehicleName(this.activeVehicle));
      const custom = normalizeVehicle({
        ...this.activeVehicle,
        id: `custom_${Date.now()}`,
        name: `${baseName} (${t('customSuffix')})`,
        category: 'Custom',
        ...dims,
        doorHeightCm: Math.min(dims.heightCm, this.activeVehicle.doorHeightCm),
        doorWidthCm: Math.min(dims.widthCm, this.activeVehicle.doorWidthCm),
        isPreset: false,
        isCustomOverride: false
      });
      this.fleet.push(custom);
      const saved = Storage.saveFleet(this.fleet);
      this.activeVehicle = structuredClone(custom);
      this.repackAndRender();
      if (saved.ok) this._toast(t('toastSavedVehicle', { name: custom.name }));
    });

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

    $('btnClearOrder').addEventListener('click', () => {
      if (this.cargoItems.length === 0) return;
      if (!window.confirm(t('confirmClearOrder'))) return;
      this.cargoItems = [];
      this.selectedPalletId = null;
      this.activeOrderNumber = generateOrderNumber();
      this.repackAndRender();
    });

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
      this._toast(t('toastRecalculated'));
    });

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
    $('btnParkOutside').addEventListener('click', () => this.parkSelectedOutside());
    document.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const map = { 'x-': ['x', -10], 'x+': ['x', 10], 'z-': ['z', -10], 'z+': ['z', 10] };
        const [axis, delta] = map[btn.dataset.nudge];
        this.nudgeSelected(axis, delta);
      });
    });

    $('customVehicleForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = normalizeVehicle({
        id: `custom_${Date.now()}`,
        name: $('cvName').value.trim() || 'Custom Vehicle',
        category: $('cvCategory').value,
        lengthCm: Number($('cvLength').value),
        widthCm: Number($('cvWidth').value),
        heightCm: Number($('cvHeight').value),
        maxPayloadKg: Number($('cvPayload').value),
        isPreset: false
      });
      this.fleet.push(v);
      const saved = Storage.saveFleet(this.fleet);
      this.activeVehicle = structuredClone(v);
      this.repackAndRender();
      this._closeModal('modalFleet');
      if (saved.ok) this._toast(t('toastAddedSelectedVehicle', { name: v.name }));
    });

    $('acTemplateSelect').addEventListener('change', (e) => {
      const tmpl = this.templates.find((x) => x.id === e.target.value);
      if (!tmpl) return;
      $('acName').value = tmpl.name;
      $('acLength').value = tmpl.lengthCm;
      $('acWidth').value = tmpl.widthCm;
      $('acHeight').value = tmpl.heightCm;
      $('acWeight').value = tmpl.weightKg;
      $('acQty').value = tmpl.defaultQuantity || 2;
      $('acMaxStack').value = tmpl.maxLoadOnTopKg ?? 0;
      $('acStackable').checked = Boolean(tmpl.isStackable && !tmpl.isFragile);
      $('acFragile').checked = Boolean(tmpl.isFragile);
      this.selectedCargoColor = tmpl.colorHex;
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
      const rawMaxStack = $('acMaxStack').value;
      const parsedMaxStack = rawMaxStack === '' ? 0 : Math.max(0, Number(rawMaxStack) || 0);
      const qty = Math.max(1, Math.floor(Number($('acQty').value) || 1));

      const entry = {
        id: `cargo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: $('acName').value.trim(),
        lengthCm: Number($('acLength').value),
        widthCm: Number($('acWidth').value),
        heightCm: Number($('acHeight').value),
        weightKg: Number($('acWeight').value),
        quantity: qty,
        isStackable,
        isFragile,
        maxLoadOnTopKg: isStackable ? parsedMaxStack : 0,
        colorHex: this.selectedCargoColor
      };
      this.cargoItems.push(entry);

      if ($('acSaveTemplate').checked) {
        this.templates.unshift({
          id: `tmpl_${Date.now()}`,
          name: entry.name,
          notes: '',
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
      this._toast(t('toastAddedCargo', { qty: entry.quantity, name: entry.name }));
    });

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
      const rawMax = $('tpMaxStack').value;
      const parsedMax = rawMax === '' ? 0 : Math.max(0, Number(rawMax) || 0);

      const tmpl = {
        id: `tmpl_${Date.now()}`,
        name: $('tpName').value.trim(),
        notes: $('tpNotes').value.trim(),
        lengthCm: Number($('tpLength').value),
        widthCm: Number($('tpWidth').value),
        heightCm: Number($('tpHeight').value),
        weightKg: Number($('tpWeight').value),
        defaultQuantity: Math.max(1, Math.floor(Number($('tpQty').value) || 1)),
        isStackable,
        isFragile,
        maxLoadOnTopKg: isStackable ? parsedMax : 0,
        colorHex: this.selectedTemplateColor
      };
      this.templates.unshift(tmpl);
      const saved = Storage.saveTemplates(this.templates);
      this._syncAllUI();
      this._renderTemplatesModal();
      e.target.reset();
      if (saved.ok) this._toast(t('toastSavedTemplate', { name: tmpl.name }));
    });

    $('btnSaveOrder').addEventListener('click', () => {
      if (this.cargoItems.length === 0) {
        this._toast(t('toastNeedPallet'), true);
        return;
      }
      if (this.plan?.hasInvalidPlacements) {
        this._toast(t('toastFixInvalidBeforeSave'), true);
        return;
      }

      const orderNo = this.activeOrderNumber || generateOrderNumber();
      this.activeOrderNumber = orderNo;

      const orderedPalletCount = this.cargoItems.reduce((s, c) => s + (Math.floor(Number(c.quantity)) || 0), 0);
      const placedPalletCount = this.plan.loadedPallets?.length ?? this.plan.placedPallets.length;
      const totalOrderedWeightKg = this.cargoItems.reduce((s, c) => s + c.weightKg * c.quantity, 0);

      const ord = {
        id: `ord_${Date.now()}`,
        orderNumber: orderNo,
        clientName: $('clientNameInput').value.trim() || 'Standard Client',
        vehicle: structuredClone(this.activeVehicle),
        cargoItems: structuredClone(this.cargoItems),
        options: structuredClone(this.options),
        placedPallets: structuredClone(this.plan.placedPallets),
        unplacedPallets: structuredClone(this.plan.unplacedPallets),
        hasManualEdits: this.hasManualEdits,
        orderedPalletCount,
        placedPalletCount,
        palletCount: placedPalletCount,
        placedVolumeM3: this.plan.usedVolumeM3,
        totalVolumeM3: this.plan.usedVolumeM3,
        placedWeightKg: this.plan.totalWeightKg,
        totalWeightKg: this.plan.totalWeightKg,
        totalOrderedWeightKg,
        isOverweight: this.plan.isOverweight,
        isOverflow: !this.plan.fitsCompletely,
        hasInvalidPlacements: this.plan.hasInvalidPlacements,
        createdAt: Date.now()
      };
      this.savedOrders.unshift(ord);
      const saved = Storage.saveOrders(this.savedOrders);
      this._syncAllUI();
      if (saved.ok) {
        this._toast(t('toastSavedBooking', { ord: orderNo, placed: placedPalletCount, ordered: orderedPalletCount }));
      }
    });

    $('btnRunCsvImport').addEventListener('click', () => {
      const errEl = $('csvError');
      errEl.classList.add('hidden');
      const result = parseCargoCsv($('csvTextarea').value);
      if (!result.ok) {
        errEl.textContent = result.error;
        errEl.classList.remove('hidden');
        return;
      }
      this.cargoItems.push(...result.items);
      this.repackAndRender();
      this._closeModal('modalCsv');
      this._toast(
        result.skippedHeader
          ? t('toastImportedCsvHeader', { n: result.items.length })
          : t('toastImportedCsv', { n: result.items.length })
      );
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

  _toast(msg, isError = false) {
    const tEl = $('toast');
    tEl.textContent = msg;
    tEl.style.borderColor = isError ? '#f43f5e' : 'var(--accent)';
    tEl.style.color = isError ? '#ffe4e6' : '#fff';
    tEl.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => tEl.classList.add('hidden'), isError ? 4200 : 2800);
  }

  _esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => {
    window.__logiPlanWP = new LogiPlanWPApp();
  });
}
