// ============================================================================
// LogiPlanWP — True Perspective 3D Canvas Engine with Ray-AABB Picking & Dragging
// Zero external dependencies • Mouse + Scroll + Touch Pinch/Pan/Orbit
// ============================================================================

import { t } from './i18n.js';

const DEG2RAD = Math.PI / 180;

function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}
function vecNorm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function shadeHex(hex, factor) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16) || 0x38bdf8;
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

/** Exact Slab Ray-AABB intersection. Returns t >= 0 or null. */
function intersectRayAABB(origin, dir, minB, maxB) {
  let tmin = -Infinity;
  let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-8) {
      if (origin[i] < minB[i] || origin[i] > maxB[i]) return null;
    } else {
      let t1 = (minB[i] - origin[i]) / dir[i];
      let t2 = (maxB[i] - origin[i]) / dir[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmax >= 0 ? Math.max(0, tmin) : null;
}

/** Intersect ray with horizontal plane Y = planeY. Returns [x, planeY, z] or null. */
function intersectRayHorizontalPlane(origin, dir, planeY) {
  if (Math.abs(dir[1]) < 1e-6) return null;
  const t = (planeY - origin[1]) / dir[1];
  if (t < 0) return null;
  return [origin[0] + dir[0] * t, planeY, origin[2] + dir[2] * t];
}

export class Viewport3DRenderer {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;

    this.plan = null;
    this.selectedPalletId = null;
    this.hoveredPalletId = null;
    this.moveOutcome = null;
    this.showCog = true;
    this.enableSnapping = true;

    // Camera state (angles in degrees, zoom multiplier)
    this.cam = {
      yaw: -36,
      pitch: 26,
      zoom: 1.0,
      panX: 0,
      panY: 0
    };
    this.targetCam = { ...this.cam };
    this.animating = false;

    // Interaction state
    this.pointerMode = null; // 'orbit' | 'pan' | 'drag-pallet'
    this.lastPointer = { x: 0, y: 0 };
    this.dragPalletInfo = null;
    this.activePointers = new Map();
    this.lastPinchDist = null;
    this.lastPinchCenter = null;

    this.width = 800;
    this.height = 600;
    this.dpr = window.devicePixelRatio || 1;

    this._bindEvents();
    this.resize();
    this._loop();
  }

  setPlan(plan) {
    this.plan = plan;
    if (this.selectedPalletId && !plan.placedPallets.some((p) => p.instanceId === this.selectedPalletId)) {
      this.selectedPalletId = null;
    }
    this.render();
  }

  setSelectedPallet(id) {
    this.selectedPalletId = id;
    this.render();
  }

  setMoveOutcome(outcome) {
    this.moveOutcome = outcome;
    this.render();
  }

  setOptions({ showCog, enableSnapping }) {
    if (showCog !== undefined) this.showCog = showCog;
    if (enableSnapping !== undefined) this.enableSnapping = enableSnapping;
    this.render();
  }

  setCameraPreset(preset) {
    const presets = {
      iso: { yaw: -36, pitch: 26, zoom: 1.0, panX: 0, panY: 0 },
      top: { yaw: 0, pitch: 86, zoom: 1.05, panX: 0, panY: 0 },
      side: { yaw: 0, pitch: 6, zoom: 1.05, panX: 0, panY: 0 },
      rear: { yaw: 90, pitch: 12, zoom: 1.25, panX: 0, panY: 0 },
      front: { yaw: -90, pitch: 12, zoom: 1.25, panX: 0, panY: 0 }
    };
    const next = presets[preset] || presets.iso;
    this.targetCam = { ...next };
    this.animating = true;
  }

  adjustZoom(factor) {
    this.targetCam.zoom = Math.min(3.5, Math.max(0.4, this.targetCam.zoom * factor));
    this.animating = true;
    this.callbacks.onZoomChange?.(this.targetCam.zoom);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.width = Math.max(200, rect.width);
    this.height = Math.max(200, rect.height);
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.render();
  }

  // ---------------- CAMERA MATH ----------------

  _getCameraBasis() {
    const v = this.plan?.vehicle || { lengthCm: 1360, widthCm: 248, heightCm: 270 };
    const cx = v.lengthCm / 2;
    const cy = v.heightCm * 0.44;
    const cz = v.widthCm / 2;

    const maxSpan = Math.max(v.lengthCm, v.widthCm * 2.2, v.heightCm * 2.1);
    const fovDeg = 36;
    const fovRad = fovDeg * DEG2RAD;
    const baseDist = (maxSpan * 0.85) / Math.tan(fovRad / 2);
    const dist = baseDist / this.cam.zoom;

    const yaw = this.cam.yaw * DEG2RAD;
    const pitch = this.cam.pitch * DEG2RAD;

    // Camera orbits around center (cx, cy, cz)
    // At yaw = 0, camera looks from +Z toward -Z (side view along length X)
    const dirToCam = [
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch)
    ];

    const worldUp = [0, 1, 0];
    const forward = vecScale(dirToCam, -1); // camera looking toward target
    const right = vecNorm(vecCross(forward, worldUp));
    const up = vecNorm(vecCross(right, forward));

    // Apply screen-space pan in world coordinates
    const panScale = dist * 0.0014;
    const target = vecAdd(
      [cx, cy, cz],
      vecAdd(vecScale(right, -this.cam.panX * panScale), vecScale(up, this.cam.panY * panScale))
    );
    const eye = vecAdd(target, vecScale(dirToCam, dist));

    const focalPx = (Math.min(this.width, this.height) * 0.52) / Math.tan(fovRad / 2);

    return { eye, target, forward, right, up, focalPx, dist };
  }

  _project(pt, basis) {
    const rel = vecSub(pt, basis.eye);
    const x = vecDot(rel, basis.right);
    const y = vecDot(rel, basis.up);
    const z = vecDot(rel, basis.forward); // depth in front of camera
    const safeZ = Math.max(10, z);
    const k = basis.focalPx / safeZ;
    return {
      sx: this.width * 0.5 + x * k,
      sy: this.height * 0.52 - y * k,
      depth: z
    };
  }

  _screenToRay(sx, sy, basis) {
    const ndcX = (sx - this.width * 0.5) / basis.focalPx;
    const ndcY = (this.height * 0.52 - sy) / basis.focalPx;
    const dir = vecNorm(
      vecAdd(vecAdd(basis.forward, vecScale(basis.right, ndcX)), vecScale(basis.up, ndcY))
    );
    return { origin: basis.eye, dir };
  }

  _pickPallet(sx, sy) {
    if (!this.plan) return null;
    const basis = this._getCameraBasis();
    const ray = this._screenToRay(sx, sy, basis);

    let bestPallet = null;
    let bestT = Infinity;

    for (const p of this.plan.placedPallets) {
      const t = intersectRayAABB(
        ray.origin,
        ray.dir,
        [p.x, p.y, p.z],
        [p.x + p.lengthCm, p.y + p.heightCm, p.z + p.widthCm]
      );
      if (t !== null && t < bestT) {
        bestT = t;
        bestPallet = p;
      }
    }
    return bestPallet ? { pallet: bestPallet, hitPoint: vecAdd(ray.origin, vecScale(ray.dir, bestT)) } : null;
  }

  // ---------------- RENDERING ----------------

  _loop() {
    if (this.animating) {
      const ease = 0.18;
      let moving = false;
      for (const k of ['yaw', 'pitch', 'zoom', 'panX', 'panY']) {
        const diff = this.targetCam[k] - this.cam[k];
        if (Math.abs(diff) > 0.01) {
          this.cam[k] += diff * ease;
          moving = true;
        } else {
          this.cam[k] = this.targetCam[k];
        }
      }
      if (!moving) this.animating = false;
      this.render();
    }
    requestAnimationFrame(() => this._loop());
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!this.plan) {
      ctx.restore();
      return;
    }

    const v = this.plan.vehicle;
    const basis = this._getCameraBasis();

    // 1. Subtle blueprint horizon grid beneath trailer
    this._drawGroundBackdrop(ctx, v, basis);

    // 2. Stylized front cab / bulkhead marker at X < 0
    this._drawFrontCabIndicator(ctx, v, basis);

    // 3. Vehicle Floor + 1-Meter Calibrated Grid + Rulers
    this._drawVehicleFloor(ctx, v, basis);

    // 4. Back-facing cutaway translucent walls (so cargo is always visible)
    this._drawCutawayWalls(ctx, v, basis, true);

    // 5. Center of Gravity & Axle Markers on floor (only if pallets are loaded inside truck)
    if (this.showCog && (this.plan.loadedPallets?.length ?? this.plan.placedPallets.length) > 0) {
      this._drawCogOverlay(ctx, v, this.plan.axle, basis);
    }

    // 5b. Interior Obstacles (e.g. Sprinter Wheel Arches)
    if (Array.isArray(v.obstacles) && v.obstacles.length > 0) {
      this._drawObstacles(ctx, v.obstacles, basis);
    }

    // 6. Placed Pallets (Painter's depth sort from back to front)
    const collidingSet = new Set([
      ...(this.moveOutcome?.collidingWithIds || []),
      ...(this.plan.invalidPalletIds || [])
    ]);
    const invalidMovingId = this.moveOutcome && !this.moveOutcome.isValidPlacement
      ? this.moveOutcome.pallet.instanceId
      : null;
    const snapTargetId = this.moveOutcome?.snappedToPalletId || null;

    const sortedPallets = [...this.plan.placedPallets].sort((a, b) => {
      const ca = [a.x + a.lengthCm / 2, a.y + a.heightCm / 2, a.z + a.widthCm / 2];
      const cb = [b.x + b.lengthCm / 2, b.y + b.heightCm / 2, b.z + b.widthCm / 2];
      const da = vecDot(vecSub(ca, basis.eye), basis.forward);
      const db = vecDot(vecSub(cb, basis.eye), basis.forward);
      // Tie-break by lower Y drawn first so stacked boxes always paint cleanly above base
      if (Math.abs(a.y - b.y) > 1 && Math.abs(da - db) < Math.max(a.lengthCm, a.widthCm) * 0.75) {
        return a.y - b.y;
      }
      return db - da;
    });

    for (const pallet of sortedPallets) {
      this._drawPalletBox(ctx, pallet, basis, {
        isSelected: pallet.instanceId === this.selectedPalletId,
        isHovered: pallet.instanceId === this.hoveredPalletId,
        isColliding: collidingSet.has(pallet.instanceId) || pallet.instanceId === invalidMovingId,
        isSnapTarget: pallet.instanceId === snapTargetId,
        isStagedOutside: Boolean(pallet.isOutsideVehicle)
      });
    }

    // 7. Overflow Staging Bay (unplaced pallets rendered outside rear door in red)
    if (this.plan.unplacedPallets.length > 0) {
      this._drawOverflowBay(ctx, v, this.plan.unplacedPallets, basis);
    }

    // 8. Crisp Vehicle Wireframe Cage + Rear Door Frame
    this._drawVehicleWireframe(ctx, v, basis);

    // 9. Mini 3D Axis Gizmo (bottom-left above hints)
    this._drawAxisGizmo(ctx, basis);

    ctx.restore();
  }

  _drawGroundBackdrop(ctx, v, basis) {
    // Generous warehouse staging floor around the vehicle so pallets dragged outside sit cleanly on the floor
    const pad = 320;
    const corners = [
      [-pad, -2, -pad],
      [v.lengthCm + pad, -2, -pad],
      [v.lengthCm + pad, -2, v.widthCm + pad],
      [-pad, -2, v.widthCm + pad]
    ].map((p) => this._project(p, basis));

    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].sx, corners[i].sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 17, 30, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  _drawFrontCabIndicator(ctx, v, basis) {
    // Subtle schematic bulkhead & arrow showing FRONT (X = 0)
    const f0 = this._project([-50, 0, v.widthCm * 0.15], basis);
    const f1 = this._project([-50, 0, v.widthCm * 0.85], basis);
    const tip = this._project([-110, 0, v.widthCm * 0.5], basis);

    ctx.beginPath();
    ctx.moveTo(f0.sx, f0.sy);
    ctx.lineTo(tip.sx, tip.sy);
    ctx.lineTo(f1.sx, f1.sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const lbl = this._project([-78, 4, v.widthCm * 0.5], basis);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(t('canvasFront'), lbl.sx, lbl.sy + 3);

    // Rear label
    const rearLbl = this._project([v.lengthCm + 46, 4, v.widthCm * 0.5], basis);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
    ctx.fillText(t('canvasRearDoor'), rearLbl.sx, rearLbl.sy + 3);
  }

  _drawVehicleFloor(ctx, v, basis) {
    const f = [
      [0, 0, 0],
      [v.lengthCm, 0, 0],
      [v.lengthCm, 0, v.widthCm],
      [0, 0, v.widthCm]
    ].map((p) => this._project(p, basis));

    ctx.beginPath();
    ctx.moveTo(f[0].sx, f[0].sy);
    ctx.lineTo(f[1].sx, f[1].sy);
    ctx.lineTo(f[2].sx, f[2].sy);
    ctx.lineTo(f[3].sx, f[3].sy);
    ctx.closePath();
    ctx.fillStyle = '#0d1524';
    ctx.fill();

    // 100cm (1m) longitudinal meter grid + ruler numbers
    ctx.lineWidth = 1;
    for (let x = 100; x < v.lengthCm; x += 100) {
      const a = this._project([x, 0, 0], basis);
      const b = this._project([x, 0, v.widthCm], basis);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.strokeStyle = x % 200 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(51, 65, 85, 0.45)';
      ctx.stroke();

      if (x % 200 === 0) {
        const r = this._project([x, 0, v.widthCm + 22], basis);
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
        ctx.textAlign = 'center';
        ctx.fillText(`${(x / 100).toFixed(0)}m`, r.sx, r.sy + 3);
      }
    }

    // 50cm lateral grid lines
    for (let z = 50; z < v.widthCm; z += 50) {
      const a = this._project([0, 0, z], basis);
      const b = this._project([v.lengthCm, 0, z], basis);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.stroke();
    }
  }

  _drawCutawayWalls(ctx, v, basis) {
    // Only draw walls whose inward normal points TOWARD the camera (back walls),
    // automatically cutting away front walls for crystal-clear interior visibility!
    const walls = [
      {
        // Front bulkhead (X = 0), inward normal = (+1, 0, 0)
        normal: [1, 0, 0],
        center: [0, v.heightCm / 2, v.widthCm / 2],
        pts: [[0, 0, 0], [0, v.heightCm, 0], [0, v.heightCm, v.widthCm], [0, 0, v.widthCm]],
        fill: 'rgba(30, 58, 138, 0.14)'
      },
      {
        // Left wall (Z = 0), inward normal = (0, 0, +1)
        normal: [0, 0, 1],
        center: [v.lengthCm / 2, v.heightCm / 2, 0],
        pts: [[0, 0, 0], [v.lengthCm, 0, 0], [v.lengthCm, v.heightCm, 0], [0, v.heightCm, 0]],
        fill: 'rgba(15, 23, 42, 0.34)'
      },
      {
        // Right wall (Z = W), inward normal = (0, 0, -1)
        normal: [0, 0, -1],
        center: [v.lengthCm / 2, v.heightCm / 2, v.widthCm],
        pts: [[0, 0, v.widthCm], [v.lengthCm, 0, v.widthCm], [v.lengthCm, v.heightCm, v.widthCm], [0, v.heightCm, v.widthCm]],
        fill: 'rgba(15, 23, 42, 0.34)'
      }
    ];

    for (const w of walls) {
      const toCam = vecSub(basis.eye, w.center);
      if (vecDot(toCam, w.normal) > 0) {
        const proj = w.pts.map((p) => this._project(p, basis));
        ctx.beginPath();
        ctx.moveTo(proj[0].sx, proj[0].sy);
        for (let i = 1; i < 4; i++) ctx.lineTo(proj[i].sx, proj[i].sy);
        ctx.closePath();
        ctx.fillStyle = w.fill;
        ctx.fill();
      }
    }
  }

  _drawCogOverlay(ctx, v, axle, basis) {
    const cx = axle.cogXCm;
    const cz = axle.cogZCm;
    const pA = this._project([cx, 1, 0], basis);
    const pB = this._project([cx, 1, v.widthCm], basis);

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pA.sx, pA.sy);
    ctx.lineTo(pB.sx, pB.sy);
    ctx.strokeStyle = axle.isBalanced ? 'rgba(56, 189, 248, 0.7)' : 'rgba(245, 158, 11, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    const center = this._project([cx, 2, cz], basis);
    ctx.beginPath();
    ctx.arc(center.sx, center.sy, 6, 0, Math.PI * 2);
    ctx.fillStyle = axle.isBalanced ? '#38bdf8' : '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#070b12';
    ctx.lineWidth = 2;
    ctx.stroke();

    const tag = this._project([cx, 2, -22], basis);
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = axle.isBalanced ? '#7dd3fc' : '#fbbf24';
    ctx.textAlign = 'center';
    ctx.fillText(t('canvasCog', { pct: axle.cogPercent.toFixed(0) }), tag.sx, tag.sy);
  }

  _drawPalletBox(ctx, p, basis, flags = {}) {
    const { isSelected, isHovered, isColliding, isSnapTarget, isOverflow, isStagedOutside } = flags;
    const x0 = p.x, x1 = p.x + p.lengthCm;
    const y0 = p.y, y1 = p.y + p.heightCm;
    const z0 = p.z, z1 = p.z + p.widthCm;

    const baseHex = isColliding || isOverflow ? '#ef4444' : p.colorHex || '#38bdf8';

    // 6 faces with outward normals and directional light shading factors
    const faces = [
      { n: [0, 1, 0], shade: 1.06, pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], isTop: true },
      { n: [0, -1, 0], shade: 0.48, pts: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] },
      { n: [1, 0, 0], shade: 0.82, pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
      { n: [-1, 0, 0], shade: 0.64, pts: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]] },
      { n: [0, 0, 1], shade: 0.90, pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
      { n: [0, 0, -1], shade: 0.68, pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]] }
    ];

    const alpha = isOverflow ? 0.82 : isStagedOutside ? 0.86 : isSelected ? 0.98 : 0.92;
    const strokeColor = isColliding
      ? '#fde047'
      : isSnapTarget
        ? '#34d399'
        : isSelected
          ? '#ffffff'
          : isStagedOutside
            ? '#38d9f5'
            : isHovered
              ? '#bae6fd'
              : 'rgba(7, 11, 18, 0.72)';
    const strokeW = isSelected || isColliding || isSnapTarget ? 2.4 : isHovered || isStagedOutside ? 1.6 : 1.0;

    let topProjected = null;

    for (const face of faces) {
      const fc = [
        (face.pts[0][0] + face.pts[2][0]) / 2,
        (face.pts[0][1] + face.pts[2][1]) / 2,
        (face.pts[0][2] + face.pts[2][2]) / 2
      ];
      const toCam = vecSub(basis.eye, fc);
      if (vecDot(toCam, face.n) <= 0) continue; // Back-face culling

      const proj = face.pts.map((pt) => this._project(pt, basis));
      if (face.isTop) topProjected = proj;

      ctx.beginPath();
      ctx.moveTo(proj[0].sx, proj[0].sy);
      for (let i = 1; i < 4; i++) ctx.lineTo(proj[i].sx, proj[i].sy);
      ctx.closePath();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = shadeHex(baseHex, isHovered ? face.shade * 1.08 : face.shade);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeW;
      ctx.stroke();

      // Subtle wooden pallet deck stripe near base of vertical side faces
      if (!face.isTop && face.n[1] === 0 && p.heightCm >= 35) {
        const deckH = Math.min(14, p.heightCm * 0.12);
        const dPts = [
          [face.pts[0][0], y0, face.pts[0][2]],
          [face.pts[3][0], y0, face.pts[3][2]],
          [face.pts[3][0], y0 + deckH, face.pts[3][2]],
          [face.pts[0][0], y0 + deckH, face.pts[0][2]]
        ].map((pt) => this._project(pt, basis));
        ctx.beginPath();
        ctx.moveTo(dPts[0].sx, dPts[0].sy);
        ctx.lineTo(dPts[1].sx, dPts[1].sy);
        ctx.lineTo(dPts[2].sx, dPts[2].sy);
        ctx.lineTo(dPts[3].sx, dPts[3].sy);
        ctx.closePath();
        ctx.fillStyle = 'rgba(120, 72, 24, 0.42)';
        ctx.fill();
      }
    }

    // Label on top face
    if (topProjected) {
      const cx = topProjected.reduce((s, q) => s + q.sx, 0) / 4;
      const cy = topProjected.reduce((s, q) => s + q.sy, 0) / 4;
      const edgePx = Math.hypot(topProjected[1].sx - topProjected[0].sx, topProjected[1].sy - topProjected[0].sy);
      if (edgePx > 22) {
        const label = isOverflow
          ? t('canvasOverflow')
          : p.isFragile
            ? `#${p.sequenceNumber} !`
            : `#${p.sequenceNumber}`;
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(7, 11, 18, 0.75)';
        ctx.fillText(label, cx + 1, cy + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, cx, cy);

        if (edgePx > 54 && !isOverflow) {
          ctx.font = '500 8.5px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          ctx.fillText(`${Math.round(p.lengthCm)}×${Math.round(p.widthCm)}`, cx, cy + 12);
        }
      }
    }
  }

  _drawOverflowBay(ctx, v, unplaced, basis) {
    // Red hazard pad behind rear doors
    const bayX0 = v.lengthCm + 75;
    const bayX1 = bayX0 + 340;
    const pad = [
      [bayX0, 0, 0],
      [bayX1, 0, 0],
      [bayX1, 0, v.widthCm],
      [bayX0, 0, v.widthCm]
    ].map((pt) => this._project(pt, basis));

    ctx.beginPath();
    ctx.moveTo(pad[0].sx, pad[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(pad[i].sx, pad[i].sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.12)';
    ctx.fill();
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    const lbl = this._project([bayX0 + 160, 2, -24], basis);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'center';
    ctx.fillText(t('canvasUnplacedBay', { n: unplaced.length }), lbl.sx, lbl.sy);

    let ox = bayX0 + 14;
    let oz = 10;
    let rowMaxL = 0;

    for (let i = 0; i < Math.min(unplaced.length, 8); i++) {
      const u = unplaced[i];
      if (oz + u.widthCm > v.widthCm && oz > 10) {
        oz = 10;
        ox += rowMaxL + 18;
        rowMaxL = 0;
      }
      this._drawPalletBox(
        ctx,
        {
          instanceId: `ov_${i}`,
          sequenceNumber: i + 1,
          name: u.name,
          x: ox,
          y: 0,
          z: oz,
          lengthCm: u.lengthCm,
          widthCm: u.widthCm,
          heightCm: u.heightCm,
          colorHex: '#ef4444'
        },
        basis,
        { isOverflow: true }
      );
      oz += u.widthCm + 14;
      rowMaxL = Math.max(rowMaxL, u.lengthCm);
    }
  }

  _drawObstacles(ctx, obstacles, basis) {
    for (const obs of obstacles) {
      const x0 = obs.x, x1 = obs.x + obs.lengthCm;
      const y0 = obs.y, y1 = obs.y + obs.heightCm;
      const z0 = obs.z, z1 = obs.z + obs.widthCm;

      const faces = [
        { n: [0, 1, 0], fill: 'rgba(100, 116, 139, 0.78)', pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]] },
        { n: [1, 0, 0], fill: 'rgba(71, 85, 105, 0.82)', pts: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]] },
        { n: [-1, 0, 0], fill: 'rgba(51, 65, 85, 0.82)', pts: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]] },
        { n: [0, 0, 1], fill: 'rgba(71, 85, 105, 0.82)', pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
        { n: [0, 0, -1], fill: 'rgba(51, 65, 85, 0.82)', pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]] }
      ];

      for (const f of faces) {
        const fc = [
          (f.pts[0][0] + f.pts[2][0]) / 2,
          (f.pts[0][1] + f.pts[2][1]) / 2,
          (f.pts[0][2] + f.pts[2][2]) / 2
        ];
        if (vecDot(vecSub(basis.eye, fc), f.n) <= 0) continue;
        const proj = f.pts.map((pt) => this._project(pt, basis));
        ctx.beginPath();
        ctx.moveTo(proj[0].sx, proj[0].sy);
        for (let i = 1; i < 4; i++) ctx.lineTo(proj[i].sx, proj[i].sy);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }

  _drawVehicleWireframe(ctx, v, basis) {
    const L = v.lengthCm, H = v.heightCm, W = v.widthCm;
    const pts = [
      [0, 0, 0], [L, 0, 0], [L, 0, W], [0, 0, W],
      [0, H, 0], [L, H, 0], [L, H, W], [0, H, W]
    ].map((p) => this._project(p, basis));

    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];

    ctx.lineWidth = 1.5;
    for (const [a, b] of edges) {
      const isRearFrame = (a === 1 && b === 2) || (a === 5 && b === 6) || (a === 1 && b === 5) || (a === 2 && b === 6);
      ctx.beginPath();
      ctx.moveTo(pts[a].sx, pts[a].sy);
      ctx.lineTo(pts[b].sx, pts[b].sy);
      ctx.strokeStyle = isRearFrame ? 'rgba(56, 217, 245, 0.72)' : 'rgba(147, 173, 200, 0.52)';
      ctx.stroke();
    }

    // Rear Door Opening Clearance Bar (when doorHeightCm < interior heightCm)
    if (v.doorHeightCm && v.doorHeightCm < H - 0.5) {
      const dA = this._project([L, v.doorHeightCm, 0], basis);
      const dB = this._project([L, v.doorHeightCm, W], basis);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(dA.sx, dA.sy);
      ctx.lineTo(dB.sx, dB.sy);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      const mid = this._project([L, v.doorHeightCm + 6, W / 2], basis);
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'center';
      ctx.fillText(t('canvasDoor', { cm: Math.round(v.doorHeightCm) }), mid.sx, mid.sy);
    }
  }

  _drawAxisGizmo(ctx, basis) {
    const cx = 42;
    const cy = this.height - 64;
    const len = 22;

    const axes = [
      { vec: [1, 0, 0], color: '#38bdf8', label: 'L' },
      { vec: [0, 1, 0], color: '#22c55e', label: 'H' },
      { vec: [0, 0, 1], color: '#f59e0b', label: 'W' }
    ];

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(7, 11, 18, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(35, 50, 74, 0.9)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (const ax of axes) {
      const dx = vecDot(ax.vec, basis.right) * len;
      const dy = -vecDot(ax.vec, basis.up) * len;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + dx, cy + dy);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillStyle = ax.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ax.label, cx + dx * 1.32, cy + dy * 1.32);
    }
    ctx.restore();
  }

  // ---------------- INPUT (MOUSE + WHEEL + TOUCH) ----------------

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      this.adjustZoom(factor);
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this.activePointers.set(e.pointerId, { x: sx, y: sy });

      if (this.activePointers.size === 2) {
        this.pointerMode = 'pinch';
        const pts = [...this.activePointers.values()];
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchCenter = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        return;
      }

      this.lastPointer = { x: sx, y: sy };
      this.animating = false;

      // Right-click, middle-click, or Shift+click => Pan
      if (e.button === 2 || e.button === 1 || e.shiftKey) {
        this.pointerMode = 'pan';
        return;
      }

      const hit = this._pickPallet(sx, sy);
      if (hit) {
        this.selectedPalletId = hit.pallet.instanceId;
        this.callbacks.onSelectPallet?.(hit.pallet.instanceId);

        const basis = this._getCameraBasis();
        const ray = this._screenToRay(sx, sy, basis);
        const planeHit = intersectRayHorizontalPlane(ray.origin, ray.dir, hit.pallet.y);

        // Start in 'pending-drag-pallet' so tapping a pallet on mobile NEVER accidentally moves it
        this.pointerMode = 'pending-drag-pallet';
        this.dragDeadzonePx = e.pointerType === 'touch' ? 14 : 7;
        this.dragStartScreen = { x: sx, y: sy };
        this.dragPalletInfo = {
          instanceId: hit.pallet.instanceId,
          startPalletX: hit.pallet.x,
          startPalletY: hit.pallet.y,
          startPalletZ: hit.pallet.z,
          startPlaneX: planeHit ? planeHit[0] : hit.hitPoint[0],
          startPlaneZ: planeHit ? planeHit[2] : hit.hitPoint[2]
        };
        this.render();
      } else {
        this.pointerMode = 'orbit';
        this.dragStartScreen = { x: sx, y: sy };
        this.dragMoved = false;
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: sx, y: sy });
      }

      // Two-finger pinch zoom & pan
      if (this.activePointers.size === 2 && this.pointerMode === 'pinch') {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };

        if (this.lastPinchDist && dist > 10) {
          const factor = dist / this.lastPinchDist;
          this.cam.zoom = Math.min(3.5, Math.max(0.4, this.cam.zoom * factor));
          this.targetCam.zoom = this.cam.zoom;
          this.callbacks.onZoomChange?.(this.cam.zoom);
        }
        if (this.lastPinchCenter) {
          this.cam.panX += center.x - this.lastPinchCenter.x;
          this.cam.panY += center.y - this.lastPinchCenter.y;
          this.targetCam.panX = this.cam.panX;
          this.targetCam.panY = this.cam.panY;
        }
        this.lastPinchDist = dist;
        this.lastPinchCenter = center;
        this.render();
        return;
      }

      const dx = sx - this.lastPointer.x;
      const dy = sy - this.lastPointer.y;
      this.lastPointer = { x: sx, y: sy };

      if (this.pointerMode === 'orbit') {
        if (Math.hypot(sx - this.dragStartScreen.x, sy - this.dragStartScreen.y) > 4) {
          this.dragMoved = true;
        }
        this.cam.yaw += dx * 0.42;
        this.cam.pitch = Math.min(88, Math.max(3, this.cam.pitch + dy * 0.35));
        this.targetCam.yaw = this.cam.yaw;
        this.targetCam.pitch = this.cam.pitch;
        this.callbacks.onCameraFreeMove?.();
        this.render();
        return;
      }

      if (this.pointerMode === 'pan') {
        this.cam.panX += dx;
        this.cam.panY += dy;
        this.targetCam.panX = this.cam.panX;
        this.targetCam.panY = this.cam.panY;
        this.render();
        return;
      }

      if (this.pointerMode === 'pending-drag-pallet' && this.dragPalletInfo) {
        const movedPx = Math.hypot(sx - this.dragStartScreen.x, sy - this.dragStartScreen.y);
        if (movedPx < (this.dragDeadzonePx || 8)) return;
        // Threshold crossed: begin real drag and capture pre-drag valid snapshot
        this.pointerMode = 'drag-pallet';
        this.canvas.classList.add('dragging-pallet');
        this.callbacks.onDragStart?.(this.dragPalletInfo.instanceId);
      }

      if (this.pointerMode === 'drag-pallet' && this.dragPalletInfo) {
        const basis = this._getCameraBasis();
        const ray = this._screenToRay(sx, sy, basis);
        const hit = intersectRayHorizontalPlane(ray.origin, ray.dir, this.dragPalletInfo.startPalletY);
        if (hit) {
          const rawX = this.dragPalletInfo.startPalletX + (hit[0] - this.dragPalletInfo.startPlaneX);
          const rawZ = this.dragPalletInfo.startPalletZ + (hit[2] - this.dragPalletInfo.startPlaneZ);
          this.callbacks.onDragPallet?.(
            this.dragPalletInfo.instanceId,
            rawX,
            this.dragPalletInfo.startPalletY,
            rawZ
          );
        }
        return;
      }

      // Hover picking when idle
      const hit = this._pickPallet(sx, sy);
      const nextHover = hit?.pallet.instanceId || null;
      if (nextHover !== this.hoveredPalletId) {
        this.hoveredPalletId = nextHover;
        this.canvas.classList.toggle('hover-pallet', Boolean(nextHover));
        this.render();
      }
      this.callbacks.onHoverPallet?.(hit?.pallet || null, sx, sy);
    });

    const endPointer = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.pointerMode === 'drag-pallet') {
        this.callbacks.onDragEnd?.(this.dragPalletInfo?.instanceId || null);
      } else if (this.pointerMode === 'orbit' && !this.dragMoved) {
        this.selectedPalletId = null;
        this.callbacks.onSelectPallet?.(null);
        this.render();
      }
      if (this.activePointers.size === 0) {
        this.pointerMode = null;
        this.dragPalletInfo = null;
        this.lastPinchDist = null;
        this.lastPinchCenter = null;
        this.canvas.classList.remove('dragging-pallet');
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }
}
