// ============================================================================
// LogiPlanWP — 3D Bin-Packing Engine, Wheel-Arch/Door Constraints,
// Recursive Multi-Tier Load Propagation, Coupled Stack Drag & Real Axle Physics
// ============================================================================

import { normalizeVehicle } from './data.js';

export const EPS = 0.05; // 0.5 mm tolerance

export function vehicleVolumeM3(v) {
  return (v.lengthCm * v.widthCm * v.heightCm) / 1_000_000;
}

/** Standard European Loading Meters (LDM) capacity based on 2.40 m reference width. */
export function vehicleMaxLdm(v) {
  return ((v.lengthCm / 100) * (v.widthCm / 100)) / 2.4;
}

function parseMaxLoadOnTop(item) {
  if (!item.isStackable || item.isFragile) return 0;
  if (item.maxLoadOnTopKg === undefined || item.maxLoadOnTopKg === null || item.maxLoadOnTopKg === '') {
    return 1000;
  }
  const n = Number(item.maxLoadOnTopKg);
  return Number.isFinite(n) ? Math.max(0, n) : 1000;
}

function boxesOverlap3D(a, b) {
  const ox = a.x < b.x + b.lengthCm - EPS && a.x + a.lengthCm > b.x + EPS;
  const oy = a.y < b.y + b.heightCm - EPS && a.y + a.heightCm > b.y + EPS;
  const oz = a.z < b.z + b.widthCm - EPS && a.z + a.widthCm > b.z + EPS;
  return ox && oy && oz;
}

function overlapAreaXZ(a, b) {
  const sx = Math.max(a.x, b.x);
  const ex = Math.min(a.x + a.lengthCm, b.x + b.lengthCm);
  const sz = Math.max(a.z, b.z);
  const ez = Math.min(a.z + a.widthCm, b.z + b.widthCm);
  if (ex > sx + EPS && ez > sz + EPS) return (ex - sx) * (ez - sz);
  return 0;
}

/**
 * Computes recursive transitive weight resting on top of EVERY pallet in `placedList`.
 * Supports 2-tier, 3-tier, and N-tier stacks: a Tier-3 pallet's weight flows through
 * Tier-2 and is also added onto the Tier-1 base pallet!
 */
export function computeCumulativeLoadsOnTop(placedList) {
  const loadOnTop = new Map();
  for (const p of placedList) loadOnTop.set(p.instanceId, 0);

  // Process top-down so every pallet's accumulated load propagates downward
  const topDown = [...placedList].sort((a, b) => b.y - a.y);

  for (const upper of topDown) {
    if (upper.y <= EPS) continue;
    const totalDownward = upper.weightKg + (loadOnTop.get(upper.instanceId) || 0);

    const directSupports = [];
    let totalContactArea = 0;
    for (const lower of placedList) {
      if (lower.instanceId === upper.instanceId) continue;
      if (Math.abs(lower.y + lower.heightCm - upper.y) <= EPS) {
        const area = overlapAreaXZ(upper, lower);
        if (area > EPS) {
          directSupports.push({ lower, area });
          totalContactArea += area;
        }
      }
    }

    if (totalContactArea > EPS) {
      for (const { lower, area } of directSupports) {
        const share = area / totalContactArea;
        loadOnTop.set(lower.instanceId, (loadOnTop.get(lower.instanceId) || 0) + totalDownward * share);
      }
    }
  }

  return loadOnTop;
}

/**
 * Computes exact stack tier for every pallet:
 * Floor = 1, resting on Floor = 2, resting on Tier 2 = 3, etc.
 */
export function computePalletTiers(placedList) {
  const tiers = new Map();
  const bottomUp = [...placedList].sort((a, b) => a.y - b.y);
  for (const p of bottomUp) {
    if (p.y <= EPS) {
      tiers.set(p.instanceId, 1);
    } else {
      let maxBelow = 1;
      for (const other of bottomUp) {
        if (other.instanceId === p.instanceId) continue;
        if (Math.abs(other.y + other.heightCm - p.y) <= EPS && overlapAreaXZ(p, other) > EPS) {
          maxBelow = Math.max(maxBelow, tiers.get(other.instanceId) || 1);
        }
      }
      tiers.set(p.instanceId, maxBelow + 1);
    }
  }
  return tiers;
}

/**
 * Returns Set of instanceIds of all pallets directly or transitively resting on top of `baseId`.
 */
export function getSupportedStackIds(placedList, baseId) {
  const stack = new Set();
  const queue = [baseId];
  while (queue.length > 0) {
    const curId = queue.shift();
    const cur = placedList.find((p) => p.instanceId === curId);
    if (!cur) continue;
    const curTop = cur.y + cur.heightCm;
    for (const cand of placedList) {
      if (cand.instanceId === curId || stack.has(cand.instanceId)) continue;
      if (Math.abs(cand.y - curTop) <= EPS && overlapAreaXZ(cand, cur) > EPS) {
        stack.add(cand.instanceId);
        queue.push(cand.instanceId);
      }
    }
  }
  return stack;
}

export class LoadPacker3D {
  /**
   * Automatic 3D Extreme-Point Bin Packing from front-bottom-left (0, 0, 0).
   */
  pack(rawVehicle, cargoItems, options = {}, fleetForUpgrades = []) {
    const vehicle = normalizeVehicle(rawVehicle);
    const opts = {
      allowStacking: options.allowStacking ?? true,
      allowRotation90: options.allowRotation90 ?? true
    };

    const units = [];
    for (const item of cargoItems) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      for (let i = 0; i < qty; i++) {
        units.push({
          instanceId: `${item.id}_${i + 1}`,
          template: item
        });
      }
    }

    // Priority: sturdy stackable bases first (excluding 0kg max-load), heaviest & largest footprint first, fragile top-only last
    units.sort((a, b) => {
      const maxA = parseMaxLoadOnTop(a.template);
      const maxB = parseMaxLoadOnTop(b.template);
      const effA = a.template.isStackable && !a.template.isFragile && maxA > EPS ? 1 : 0;
      const effB = b.template.isStackable && !b.template.isFragile && maxB > EPS ? 1 : 0;
      if (effA !== effB) return effB - effA;
      const fragA = a.template.isFragile ? 1 : 0;
      const fragB = b.template.isFragile ? 1 : 0;
      if (fragA !== fragB) return fragA - fragB;
      if (b.template.weightKg !== a.template.weightKg) return b.template.weightKg - a.template.weightKg;
      const areaDiff = b.template.lengthCm * b.template.widthCm - a.template.lengthCm * a.template.widthCm;
      if (Math.abs(areaDiff) > EPS) return areaDiff;
      return b.template.heightCm - a.template.heightCm;
    });

    const placed = [];
    const unplaced = [];
    let anchorPoints = this._initialAnchors(vehicle);
    let currentWeight = 0;
    let seq = 1;

    for (const unit of units) {
      const item = unit.template;
      const maxLoadOnTopKg = parseMaxLoadOnTop(item);
      const effectiveStackable = Boolean(item.isStackable && !item.isFragile);

      // 1. Check door opening & physical envelope before trying anchors
      const doorProblem = this._checkSingleUnitFitProblem(vehicle, item, opts.allowRotation90);
      if (doorProblem) {
        unplaced.push({
          templateId: item.id,
          name: item.name,
          lengthCm: item.lengthCm,
          widthCm: item.widthCm,
          heightCm: item.heightCm,
          weightKg: item.weightKg,
          colorHex: item.colorHex,
          reasonCode: doorProblem.code,
          reason: doorProblem.reason
        });
        continue;
      }

      // 2. Check cumulative vehicle payload limit
      if (currentWeight + item.weightKg > vehicle.maxPayloadKg + EPS) {
        unplaced.push({
          templateId: item.id,
          name: item.name,
          lengthCm: item.lengthCm,
          widthCm: item.widthCm,
          heightCm: item.heightCm,
          weightKg: item.weightKg,
          colorHex: item.colorHex,
          reasonCode: 'OVERWEIGHT',
          reason: `Exceeds max payload (${Math.round(vehicle.maxPayloadKg)} kg)`
        });
        continue;
      }

      const orderedAnchors = [...anchorPoints].sort((a, b) => {
        if (item.isFragile && opts.allowStacking) {
          const aElev = a.y > EPS ? 1 : 0;
          const bElev = b.y > EPS ? 1 : 0;
          if (aElev !== bElev) return bElev - aElev;
        }
        if (Math.abs(a.x - b.x) > EPS) return a.x - b.x;
        if (Math.abs(a.y - b.y) > EPS) return a.y - b.y;
        return a.z - b.z;
      });

      const orientations = [[item.lengthCm, item.widthCm, false]];
      if (opts.allowRotation90 && Math.abs(item.lengthCm - item.widthCm) > EPS) {
        orientations.push([item.widthCm, item.lengthCm, true]);
      }

      let best = null;
      anchorLoop: for (const anchor of orderedAnchors) {
        if (anchor.y > EPS && !opts.allowStacking) continue;

        for (const [effLen, effWid, rotated] of orientations) {
          const candidate = {
            instanceId: unit.instanceId,
            sequenceNumber: seq,
            templateId: item.id,
            name: item.name,
            x: anchor.x,
            y: anchor.y,
            z: anchor.z,
            lengthCm: effLen,
            widthCm: effWid,
            heightCm: item.heightCm,
            weightKg: item.weightKg,
            isRotated: rotated,
            isStackable: effectiveStackable,
            isFragile: Boolean(item.isFragile),
            maxLoadOnTopKg,
            colorHex: item.colorHex
          };

          const check = this.evaluatePlacement(vehicle, placed, candidate, null, opts.allowStacking);
          if (check.isValid) {
            best = candidate;
            seq++;
            break anchorLoop;
          }
        }
      }

      if (best) {
        placed.push(best);
        currentWeight += best.weightKg;

        const maxX = best.x + best.lengthCm;
        const maxY = best.y + best.heightCm;
        const maxZ = best.z + best.widthCm;

        if (maxZ < vehicle.widthCm) {
          anchorPoints.push({ x: best.x, y: best.y, z: maxZ });
          if (best.y > EPS) anchorPoints.push({ x: best.x, y: 0, z: maxZ });
        }
        if (maxX < vehicle.lengthCm) {
          anchorPoints.push({ x: maxX, y: best.y, z: best.z });
          if (best.y > EPS) anchorPoints.push({ x: maxX, y: 0, z: best.z });
          anchorPoints.push({ x: maxX, y: 0, z: 0 });
          // Also generate obstacle-cleared lateral anchor for wheel arches
          for (const obs of vehicle.obstacles || []) {
            if (maxX < obs.x + obs.lengthCm - EPS && obs.z <= EPS) {
              anchorPoints.push({ x: maxX, y: 0, z: obs.z + obs.widthCm });
            }
          }
        }
        if (opts.allowStacking && best.isStackable && best.maxLoadOnTopKg > EPS && maxY < vehicle.heightCm) {
          anchorPoints.push({ x: best.x, y: maxY, z: best.z });
        }
        anchorPoints = this.deduplicateAnchors(anchorPoints);
      } else {
        // Test if unit can fit even in an EMPTY vehicle (e.g., blocked by wheel arches)
        const emptyTest = this._canSingleUnitFitEmpty(vehicle, item, opts.allowRotation90);
        unplaced.push({
          templateId: item.id,
          name: item.name,
          lengthCm: item.lengthCm,
          widthCm: item.widthCm,
          heightCm: item.heightCm,
          weightKg: item.weightKg,
          colorHex: item.colorHex,
          reasonCode: emptyTest ? 'NO_SPACE' : 'OVERSIZED',
          reason: emptyTest
            ? 'No remaining floor or stackable space'
            : 'Too large to clear vehicle interior / wheel arches'
        });
      }
    }

    const plan = this.recalculatePlan(vehicle, placed, unplaced);
    if ((!plan.fitsCompletely || plan.isOverweight) && fleetForUpgrades.length > 0) {
      plan.upgradeRecommendation = this.buildUpgradeRecommendation(
        vehicle,
        fleetForUpgrades,
        cargoItems,
        opts,
        unplaced
      );
    }
    return plan;
  }

  _initialAnchors(vehicle) {
    const anchors = [{ x: 0, y: 0, z: 0 }];
    for (const obs of vehicle.obstacles || []) {
      if (obs.z <= EPS) {
        anchors.push({ x: 0, y: 0, z: obs.z + obs.widthCm });
        anchors.push({ x: obs.x, y: 0, z: obs.z + obs.widthCm });
      }
      if (obs.x + obs.lengthCm < vehicle.lengthCm) {
        anchors.push({ x: obs.x + obs.lengthCm, y: 0, z: 0 });
      }
    }
    return this.deduplicateAnchors(anchors);
  }

  _checkSingleUnitFitProblem(vehicle, item, allowRotation90) {
    if (item.weightKg > vehicle.maxPayloadKg + EPS) {
      return {
        code: 'SINGLE_OVERWEIGHT',
        reason: `Single pallet (${item.weightKg} kg) exceeds vehicle max payload (${vehicle.maxPayloadKg} kg)`
      };
    }
    if (item.heightCm > vehicle.doorHeightCm + EPS) {
      return {
        code: 'DOOR_HEIGHT',
        reason: `Height (${item.heightCm} cm) exceeds rear door opening (${vehicle.doorHeightCm} cm)`
      };
    }
    if (item.heightCm > vehicle.heightCm + EPS) {
      return {
        code: 'INTERIOR_HEIGHT',
        reason: `Height (${item.heightCm} cm) exceeds interior height (${vehicle.heightCm} cm)`
      };
    }

    const fitsNormal =
      item.lengthCm <= vehicle.lengthCm + EPS &&
      item.widthCm <= vehicle.widthCm + EPS &&
      item.widthCm <= vehicle.doorWidthCm + EPS;
    const fitsRotated =
      allowRotation90 &&
      item.widthCm <= vehicle.lengthCm + EPS &&
      item.lengthCm <= vehicle.widthCm + EPS &&
      item.lengthCm <= vehicle.doorWidthCm + EPS;

    if (!fitsNormal && !fitsRotated) {
      const failsDoorW =
        item.widthCm > vehicle.doorWidthCm + EPS && (!allowRotation90 || item.lengthCm > vehicle.doorWidthCm + EPS);
      return {
        code: failsDoorW ? 'DOOR_WIDTH' : 'OVERSIZED',
        reason: failsDoorW
          ? `Width exceeds rear door opening (${vehicle.doorWidthCm} cm)`
          : `Footprint (${item.lengthCm}×${item.widthCm} cm) exceeds vehicle interior`
      };
    }
    return null;
  }

  _canSingleUnitFitEmpty(vehicle, item, allowRotation90) {
    if (this._checkSingleUnitFitProblem(vehicle, item, allowRotation90)) return false;
    const test = this.pack(vehicle, [{ ...item, quantity: 1 }], { allowStacking: false, allowRotation90 }, []);
    return test.placedPallets.length === 1;
  }

  buildUpgradeRecommendation(currentVehicle, fleet, cargoItems, opts, unplacedList) {
    const candidates = fleet
      .map((v) => normalizeVehicle(v))
      .filter((v) => v.id !== currentVehicle.id)
      .sort((a, b) => vehicleVolumeM3(a) - vehicleVolumeM3(b));

    let recommendedVehicle = null;
    for (const cand of candidates) {
      const test = this.pack(cand, cargoItems, opts, []);
      if (test.fitsCompletely && !test.isOverweight) {
        recommendedVehicle = cand;
        break;
      }
    }

    const unplacedCount = unplacedList.length;
    const hasOversizedUnit = unplacedList.some((u) =>
      ['DOOR_HEIGHT', 'DOOR_WIDTH', 'INTERIOR_HEIGHT', 'OVERSIZED', 'SINGLE_OVERWEIGHT'].includes(u.reasonCode)
    );
    const allWeightIssue = unplacedCount > 0 && unplacedList.every((u) => u.reasonCode === 'OVERWEIGHT');

    const trucksRequired = hasOversizedUnit
      ? 0 // Cannot split if an individual unit cannot fit in the vehicle even when empty!
      : this.estimateTrucksRequired(currentVehicle, cargoItems, opts);

    let message;
    if (hasOversizedUnit) {
      if (recommendedVehicle) {
        message = `${unplacedCount} pallet(s) exceed ${currentVehicle.name} door/interior/payload limits — upgrade to ${recommendedVehicle.name}.`;
      } else {
        message = `${unplacedCount} pallet(s) exceed ${currentVehicle.name} physical door, wheel-arch, or single-unit weight limits and cannot be split across identical vehicles.`;
      }
    } else if (allWeightIssue) {
      if (recommendedVehicle && trucksRequired > 1) {
        message = `Payload limit (${Math.round(currentVehicle.maxPayloadKg)} kg) exceeded by ${unplacedCount} pallet(s) — upgrade to ${recommendedVehicle.name} or split into ${trucksRequired} trucks.`;
      } else if (recommendedVehicle) {
        message = `Payload limit (${Math.round(currentVehicle.maxPayloadKg)} kg) exceeded — upgrade to ${recommendedVehicle.name}.`;
      } else if (trucksRequired > 1) {
        message = `Payload limit (${Math.round(currentVehicle.maxPayloadKg)} kg) exceeded — split shipment across ${trucksRequired} trucks.`;
      } else {
        message = `Payload limit (${Math.round(currentVehicle.maxPayloadKg)} kg) exceeded.`;
      }
    } else {
      if (recommendedVehicle && trucksRequired > 1) {
        message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — switch to ${recommendedVehicle.name} or split into ${trucksRequired} trucks.`;
      } else if (recommendedVehicle) {
        message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — switch to ${recommendedVehicle.name}.`;
      } else if (trucksRequired > 1) {
        message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — split shipment across ${trucksRequired} trucks.`;
      } else {
        message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name}.`;
      }
    }

    return { recommendedVehicle, trucksRequired, hasOversizedUnit, message };
  }

  estimateTrucksRequired(vehicle, cargoItems, opts) {
    let remaining = cargoItems.filter((c) => c.quantity > 0).map((c) => ({ ...c }));
    let trucks = 0;
    while (remaining.length > 0 && trucks < 10) {
      const res = this.pack(vehicle, remaining, opts, []);
      if (res.placedPallets.length === 0) return 0; // Unsplittable
      trucks++;
      if (res.unplacedPallets.length === 0) break;

      const counts = new Map();
      for (const u of res.unplacedPallets) {
        counts.set(u.templateId, (counts.get(u.templateId) || 0) + 1);
      }
      remaining = remaining
        .map((c) => ({ ...c, quantity: counts.get(c.id) || 0 }))
        .filter((c) => c.quantity > 0);
    }
    return trucks;
  }

  // ========================================================================
  // COUPLED MANUAL DRAG, AUTO-ELEVATION, SNAPPING & ROTATION
  // ========================================================================

  /**
   * Moves `instanceId` AND every pallet stacked on top of it together by (dx, dy, dz).
   * If `allowAutoElevate` is true, dragging over a stackable pallet automatically lifts
   * the moving pallet onto that pallet's top (and drops back to floor when dragged clear).
   */
  proposeManualMove(
    rawVehicle,
    currentPlaced,
    instanceId,
    rawX,
    rawY,
    rawZ,
    snapThresholdCm = 8,
    allowAutoElevate = false,
    allowStacking = true
  ) {
    const vehicle = normalizeVehicle(rawVehicle);
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    // Include all pallets resting on top of target so nothing is ever left floating!
    const riderIds = getSupportedStackIds(currentPlaced, instanceId);
    const movingIdSet = new Set([instanceId, ...riderIds]);
    const stationary = currentPlaced.filter((p) => !movingIdSet.has(p.instanceId));

    // Compute total stack height above target so auto-elevation checks roof clearance
    let stackTopOffset = target.heightCm;
    for (const rid of riderIds) {
      const r = currentPlaced.find((p) => p.instanceId === rid);
      if (r) stackTopOffset = Math.max(stackTopOffset, r.y + r.heightCm - target.y);
    }

    let desiredY = Math.max(0, rawY);
    let autoElevatedOntoId = null;

    if (allowAutoElevate && allowStacking) {
      // Find tallest valid stackable surface under dragged footprint (>= 50% overlap)
      let bestTopY = 0;
      const footprint = { x: rawX, z: rawZ, lengthCm: target.lengthCm, widthCm: target.widthCm };
      const baseArea = target.lengthCm * target.widthCm;

      for (const s of stationary) {
        if (!s.isStackable || s.isFragile || s.maxLoadOnTopKg <= EPS) continue;
        const ov = overlapAreaXZ(footprint, s);
        if (ov >= baseArea * 0.5) {
          const topY = s.y + s.heightCm;
          if (topY + stackTopOffset <= vehicle.heightCm + EPS && topY > bestTopY) {
            bestTopY = topY;
            autoElevatedOntoId = s.instanceId;
          }
        }
      }
      desiredY = bestTopY;
    }

    const snapped =
      snapThresholdCm > 0
        ? this.snapCoordinates(vehicle, stationary, rawX, desiredY, rawZ, target.lengthCm, target.widthCm, snapThresholdCm, allowStacking)
        : {
            x: rawX,
            y: Math.max(0, desiredY),
            z: rawZ,
            snappedToFloor: Math.abs(desiredY) <= EPS,
            snappedToPalletId: autoElevatedOntoId
          };

    const dx = snapped.x - target.x;
    const dy = snapped.y - target.y;
    const dz = snapped.z - target.z;

    const updatedPlaced = currentPlaced.map((p) => {
      if (!movingIdSet.has(p.instanceId)) return p;
      return { ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz };
    });

    const movedTarget = updatedPlaced.find((p) => p.instanceId === instanceId);
    const validation = this.validatePlanIntegrity(vehicle, updatedPlaced, allowStacking);

    return {
      pallet: movedTarget,
      updatedPlaced,
      movedIds: [...movingIdSet],
      isValidPlacement: validation.isValid,
      collidingWithIds: validation.collidingIds,
      validationErrors: validation.errors,
      snappedToFloor: snapped.snappedToFloor,
      snappedToPalletId: snapped.snappedToPalletId || autoElevatedOntoId
    };
  }

  rotatePlacedPallet(rawVehicle, currentPlaced, instanceId, allowStacking = true) {
    const vehicle = normalizeVehicle(rawVehicle);
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const rotated = {
      ...target,
      lengthCm: target.widthCm,
      widthCm: target.lengthCm,
      isRotated: !target.isRotated
    };

    const updatedPlaced = currentPlaced.map((p) => (p.instanceId === instanceId ? rotated : p));
    const validation = this.validatePlanIntegrity(vehicle, updatedPlaced, allowStacking);

    return {
      pallet: rotated,
      updatedPlaced,
      movedIds: [instanceId],
      isValidPlacement: validation.isValid,
      collidingWithIds: validation.collidingIds,
      validationErrors: validation.errors,
      snappedToFloor: Math.abs(rotated.y) <= EPS,
      snappedToPalletId: null
    };
  }

  /**
   * Finds the nearest valid stackable base to place `instanceId` onto (for the "Stack / Lift" button),
   * even if the pallet is not currently overlapping a stackable base!
   */
  findNearestStackTarget(rawVehicle, currentPlaced, instanceId, allowStacking = true) {
    if (!allowStacking) return null;
    const vehicle = normalizeVehicle(rawVehicle);
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const riderIds = getSupportedStackIds(currentPlaced, instanceId);
    const movingIdSet = new Set([instanceId, ...riderIds]);
    const stationary = currentPlaced.filter((p) => !movingIdSet.has(p.instanceId));

    // Sort stackable stationary pallets by horizontal distance to `target`
    const candidates = stationary
      .filter((s) => s.isStackable && !s.isFragile && s.maxLoadOnTopKg > EPS)
      .map((s) => ({
        base: s,
        dist: Math.hypot(s.x - target.x, s.z - target.z)
      }))
      .sort((a, b) => a.dist - b.dist);

    for (const { base } of candidates) {
      const outcome = this.proposeManualMove(
        vehicle,
        currentPlaced,
        instanceId,
        base.x,
        base.y + base.heightCm,
        base.z,
        8,
        false,
        allowStacking
      );
      if (outcome?.isValidPlacement) return outcome;
    }
    return null;
  }

  /**
   * Validates a single candidate pallet being added onto `existingPlaced` (used during auto-pack).
   */
  evaluatePlacement(vehicle, existingPlaced, candidate, movingInstanceId, allowStackOnTop) {
    const errors = [];
    const collidingIds = [];
    const others = existingPlaced.filter((p) => p.instanceId !== movingInstanceId);

    const { x, y, z, lengthCm: len, widthCm: wid, heightCm: hei } = candidate;

    if (x < -EPS || z < -EPS || y < -EPS) errors.push('Extends outside front/side/floor wall');
    if (x + len > vehicle.lengthCm + EPS) errors.push('Extends past rear door');
    if (z + wid > vehicle.widthCm + EPS) errors.push('Extends past right wall');
    if (y + hei > vehicle.heightCm + EPS) errors.push(`Exceeds roof height (${vehicle.heightCm} cm)`);
    if (hei > vehicle.doorHeightCm + EPS) errors.push(`Height exceeds rear door opening (${vehicle.doorHeightCm} cm)`);
    if (y > EPS && !allowStackOnTop) errors.push('Stacking disabled');

    // Wheel arches / interior obstacles
    for (const obs of vehicle.obstacles || []) {
      if (boxesOverlap3D(candidate, obs)) {
        errors.push(`Collides with ${obs.label || 'interior obstacle'}`);
      }
    }

    // Collisions with other pallets
    for (const o of others) {
      if (boxesOverlap3D(candidate, o)) {
        collidingIds.push(o.instanceId);
        errors.push(`Collides with #${o.sequenceNumber} ${o.name}`);
      }
    }

    if (y > EPS) {
      const reqArea = len * wid;
      let supportedArea = 0;
      for (const o of others) {
        const oMaxY = o.y + o.heightCm;
        if (Math.abs(oMaxY - y) <= EPS) {
          const area = overlapAreaXZ(candidate, o);
          if (area > EPS) {
            if (!o.isStackable || o.isFragile) {
              errors.push(
                o.isFragile
                  ? `#${o.sequenceNumber} ${o.name} is fragile (top-only)`
                  : `#${o.sequenceNumber} ${o.name} is not stackable`
              );
            }
            supportedArea += area;
          }
        }
      }
      if (supportedArea < reqArea * 0.85) {
        errors.push('Insufficient support below (< 85% contact)');
      }

      // Full recursive multi-tier stack weight check across ALL levels down to the floor!
      if (errors.length === 0) {
        const nextList = [...others, candidate];
        const loads = computeCumulativeLoadsOnTop(nextList);
        for (const p of nextList) {
          const loadAbove = loads.get(p.instanceId) || 0;
          if (loadAbove > EPS) {
            if (!p.isStackable || p.isFragile) {
              errors.push(`#${p.sequenceNumber} ${p.name} cannot carry top load`);
            } else if (loadAbove > p.maxLoadOnTopKg + EPS) {
              errors.push(
                `Exceeds max stack weight (${Math.round(p.maxLoadOnTopKg)} kg) on #${p.sequenceNumber} ${p.name} (would carry ${Math.round(loadAbove)} kg)`
              );
            }
          }
        }
      }
    }

    return { isValid: errors.length === 0, collidingIds, errors };
  }

  /**
   * Full-plan integrity check across EVERY placed pallet (catches collisions, floating pallets,
   * boundary violations, wheel-arch hits, door height violations, and 3+ tier stack overloads).
   */
  validatePlanIntegrity(rawVehicle, placedPallets, allowStacking = true) {
    const vehicle = normalizeVehicle(rawVehicle);
    const errors = [];
    const collidingIds = new Set();
    const invalidIds = new Set();

    // 1. Bounds, door height, wheel arches, support contact
    for (let i = 0; i < placedPallets.length; i++) {
      const p = placedPallets[i];
      if (p.x < -EPS || p.z < -EPS || p.y < -EPS) {
        invalidIds.add(p.instanceId);
        errors.push(`#${p.sequenceNumber} extends outside front/side/floor boundary`);
      }
      if (p.x + p.lengthCm > vehicle.lengthCm + EPS) {
        invalidIds.add(p.instanceId);
        errors.push(`#${p.sequenceNumber} extends past rear door`);
      }
      if (p.z + p.widthCm > vehicle.widthCm + EPS) {
        invalidIds.add(p.instanceId);
        errors.push(`#${p.sequenceNumber} extends past side wall`);
      }
      if (p.y + p.heightCm > vehicle.heightCm + EPS) {
        invalidIds.add(p.instanceId);
        errors.push(`#${p.sequenceNumber} exceeds roof height (${vehicle.heightCm} cm)`);
      }
      if (p.heightCm > vehicle.doorHeightCm + EPS) {
        invalidIds.add(p.instanceId);
        errors.push(`#${p.sequenceNumber} exceeds rear door height (${vehicle.doorHeightCm} cm)`);
      }

      for (const obs of vehicle.obstacles || []) {
        if (boxesOverlap3D(p, obs)) {
          invalidIds.add(p.instanceId);
          errors.push(`#${p.sequenceNumber} collides with ${obs.label || 'wheel arch'}`);
        }
      }

      for (let j = i + 1; j < placedPallets.length; j++) {
        const q = placedPallets[j];
        if (boxesOverlap3D(p, q)) {
          collidingIds.add(p.instanceId);
          collidingIds.add(q.instanceId);
          invalidIds.add(p.instanceId);
          invalidIds.add(q.instanceId);
          errors.push(`#${p.sequenceNumber} collides with #${q.sequenceNumber} ${q.name}`);
        }
      }

      if (p.y > EPS) {
        if (!allowStacking) {
          invalidIds.add(p.instanceId);
          errors.push(`#${p.sequenceNumber} is elevated while stacking is disabled`);
        }
        const reqArea = p.lengthCm * p.widthCm;
        let supportedArea = 0;
        for (const o of placedPallets) {
          if (o.instanceId === p.instanceId) continue;
          if (Math.abs(o.y + o.heightCm - p.y) <= EPS) {
            const area = overlapAreaXZ(p, o);
            if (area > EPS) {
              if (!o.isStackable || o.isFragile) {
                invalidIds.add(p.instanceId);
                errors.push(
                  o.isFragile
                    ? `#${p.sequenceNumber} rests on fragile #${o.sequenceNumber}`
                    : `#${p.sequenceNumber} rests on non-stackable #${o.sequenceNumber}`
                );
              }
              supportedArea += area;
            }
          }
        }
        if (supportedArea < reqArea * 0.85) {
          invalidIds.add(p.instanceId);
          errors.push(`#${p.sequenceNumber} has insufficient base support (< 85%)`);
        }
      }
    }

    // 2. Recursive transitive weight propagation across ALL tiers
    const loads = computeCumulativeLoadsOnTop(placedPallets);
    for (const p of placedPallets) {
      const loadAbove = loads.get(p.instanceId) || 0;
      if (loadAbove > EPS) {
        if (!p.isStackable || p.isFragile) {
          invalidIds.add(p.instanceId);
          errors.push(`#${p.sequenceNumber} ${p.name} cannot support cargo above`);
        } else if (loadAbove > p.maxLoadOnTopKg + EPS) {
          invalidIds.add(p.instanceId);
          errors.push(
            `#${p.sequenceNumber} ${p.name} overloaded on top (${Math.round(loadAbove)} kg > max ${Math.round(p.maxLoadOnTopKg)} kg)`
          );
        }
      }
    }

    return {
      isValid: errors.length === 0,
      collidingIds: [...collidingIds],
      invalidIds: [...invalidIds],
      errors: [...new Set(errors)]
    };
  }

  recalculatePlan(rawVehicle, placedPallets, unplacedPallets = [], existingRecommendation = null, allowStacking = true) {
    const vehicle = normalizeVehicle(rawVehicle);
    const totalVol = vehicleVolumeM3(vehicle);
    const usedVolumeM3 = placedPallets.reduce(
      (sum, p) => sum + (p.lengthCm * p.widthCm * p.heightCm) / 1_000_000,
      0
    );
    const volumeUtilizationPercent = totalVol > 0 ? (usedVolumeM3 / totalVol) * 100 : 0;

    // Floor area occupied by floor-level pallets (excluding wheel-arch footprint from usable total if desired, using full bed area)
    const totalAreaM2 = (vehicle.lengthCm / 100) * (vehicle.widthCm / 100);
    const floorAreaM2 = Math.min(
      totalAreaM2,
      placedPallets
        .filter((p) => p.y <= EPS)
        .reduce((s, p) => s + (p.lengthCm * p.widthCm) / 10_000, 0)
    );
    const floorAreaPercent = totalAreaM2 > 0 ? (floorAreaM2 / totalAreaM2) * 100 : 0;

    // True European standard Loading Meters (LDM) = floor footprint m² / 2.40 m standard width
    const usedLoadingMeters = floorAreaM2 / 2.4;
    const maxLoadingMeters = totalAreaM2 / 2.4;
    const loadingMeterPercent = maxLoadingMeters > 0 ? (usedLoadingMeters / maxLoadingMeters) * 100 : 0;

    // Also report linear occupied bed length (front wall to rearmost cargo edge)
    const maxOccupiedX = placedPallets.reduce((m, p) => Math.max(m, p.x + p.lengthCm), 0);
    const occupiedLengthM = maxOccupiedX / 100;
    const maxLengthM = vehicle.lengthCm / 100;

    const totalWeightKg = placedPallets.reduce((sum, p) => sum + p.weightKg, 0);
    const weightUtilizationPercent =
      vehicle.maxPayloadKg > 0 ? (totalWeightKg / vehicle.maxPayloadKg) * 100 : 0;

    const axle = calculateAxleLoad(vehicle, placedPallets);
    const integrity = this.validatePlanIntegrity(vehicle, placedPallets, allowStacking);
    const tiers = computePalletTiers(placedPallets);

    const enrichedPlaced = placedPallets.map((p) => ({
      ...p,
      tier: tiers.get(p.instanceId) || 1
    }));

    return {
      vehicle,
      placedPallets: enrichedPlaced,
      unplacedPallets,
      usedVolumeM3,
      totalVolumeM3: totalVol,
      volumeUtilizationPercent,
      usedLoadingMeters,
      maxLoadingMeters,
      loadingMeterPercent,
      occupiedLengthM,
      maxLengthM,
      floorAreaM2,
      totalAreaM2,
      floorAreaPercent,
      totalWeightKg,
      weightUtilizationPercent,
      isOverweight: totalWeightKg > vehicle.maxPayloadKg + EPS,
      fitsCompletely: unplacedPallets.length === 0,
      hasInvalidPlacements: !integrity.isValid,
      invalidPalletIds: integrity.invalidIds,
      placementErrors: integrity.errors,
      upgradeRecommendation: existingRecommendation,
      axle
    };
  }

  snapCoordinates(vehicle, others, rawX, rawY, rawZ, len, wid, snapThresholdCm, allowStacking = true) {
    let bestX = rawX;
    let bestY = Math.max(0, rawY);
    let bestZ = rawZ;
    let bestDeltaY = snapThresholdCm + 1;
    let snappedToFloor = false;
    let snappedToPalletId = null;

    if (Math.abs(rawY) <= snapThresholdCm) {
      bestDeltaY = Math.abs(rawY);
      bestY = 0;
      snappedToFloor = true;
    }

    if (allowStacking) {
      for (const other of others) {
        if (!other.isStackable || other.isFragile || other.maxLoadOnTopKg <= EPS) continue;
        const ox = rawX < other.x + other.lengthCm - EPS && rawX + len > other.x + EPS;
        const oz = rawZ < other.z + other.widthCm - EPS && rawZ + wid > other.z + EPS;
        if (ox && oz) {
          const topY = other.y + other.heightCm;
          const d = Math.abs(rawY - topY);
          if (d <= snapThresholdCm && d < bestDeltaY) {
            bestDeltaY = d;
            bestY = topY;
            snappedToFloor = false;
            snappedToPalletId = other.instanceId;
          }
        }
      }
    }

    let bestDeltaX = snapThresholdCm + 1;
    const xCands = [0, vehicle.lengthCm - len];
    for (const obs of vehicle.obstacles || []) {
      xCands.push(obs.x + obs.lengthCm, obs.x - len);
    }
    for (const o of others) {
      xCands.push(o.x + o.lengthCm, o.x - len, o.x);
    }
    for (const cx of xCands) {
      const d = Math.abs(rawX - cx);
      if (d <= snapThresholdCm && d < bestDeltaX) {
        bestDeltaX = d;
        bestX = cx;
      }
    }

    let bestDeltaZ = snapThresholdCm + 1;
    const zCands = [0, vehicle.widthCm - wid];
    for (const obs of vehicle.obstacles || []) {
      zCands.push(obs.z + obs.widthCm, obs.z - wid);
    }
    for (const o of others) {
      zCands.push(o.z + o.widthCm, o.z - wid, o.z);
    }
    for (const cz of zCands) {
      const d = Math.abs(rawZ - cz);
      if (d <= snapThresholdCm && d < bestDeltaZ) {
        bestDeltaZ = d;
        bestZ = cz;
      }
    }

    return { x: bestX, y: bestY, z: bestZ, snappedToFloor, snappedToPalletId };
  }

  deduplicateAnchors(anchors) {
    const out = [];
    for (const pt of anchors) {
      if (!out.some((u) => Math.abs(u.x - pt.x) < 0.1 && Math.abs(u.y - pt.y) < 0.1 && Math.abs(u.z - pt.z) < 0.1)) {
        out.push(pt);
      }
    }
    return out;
  }
}

/**
 * Real Static-Moment Axle / Kingpin Load Calculator (ΣM = 0).
 * For shipping containers (hasAxles = false), computes Longitudinal & Lateral CoG balance.
 */
export function calculateAxleLoad(rawVehicle, placedPallets) {
  const vehicle = normalizeVehicle(rawVehicle);

  if (!placedPallets.length) {
    return {
      hasAxles: vehicle.hasAxles,
      frontAxleLabel: vehicle.frontAxleLabel || 'Front Axle',
      rearAxleLabel: vehicle.rearAxleLabel || 'Rear Axle',
      frontAxleMaxKg: vehicle.frontAxleMaxKg || 0,
      rearAxleMaxKg: vehicle.rearAxleMaxKg || 0,
      totalWeightKg: 0,
      cogXCm: vehicle.lengthCm / 2,
      cogZCm: vehicle.widthCm / 2,
      cogPercent: 50,
      lateralOffsetPercent: 0,
      frontAxleKg: 0,
      rearAxleKg: 0,
      frontAxlePercent: 50,
      rearAxlePercent: 50,
      isBalanced: true,
      isAxleOverloaded: false,
      warningMessage: null
    };
  }

  const totalWeight = placedPallets.reduce((s, p) => s + p.weightKg, 0);
  let wx = 0;
  let wz = 0;
  for (const p of placedPallets) {
    wx += p.weightKg * (p.x + p.lengthCm / 2);
    wz += p.weightKg * (p.z + p.widthCm / 2);
  }
  const cogXCm = totalWeight > 0 ? wx / totalWeight : vehicle.lengthCm / 2;
  const cogZCm = totalWeight > 0 ? wz / totalWeight : vehicle.widthCm / 2;
  const cogPercent = (cogXCm / vehicle.lengthCm) * 100;
  const lateralOffsetPercent = ((cogZCm - vehicle.widthCm / 2) / vehicle.widthCm) * 100;

  // Shipping containers (no axles — report ISO container CoG balance)
  if (!vehicle.hasAxles) {
    const warnings = [];
    if (cogPercent < 40) warnings.push('Front-heavy container CoG (< 40% length).');
    else if (cogPercent > 60) warnings.push('Rear-heavy container CoG (> 60% length).');
    if (Math.abs(lateralOffsetPercent) > 10) {
      warnings.push(`Lateral imbalance (${lateralOffsetPercent > 0 ? 'right' : 'left'} ${Math.abs(lateralOffsetPercent).toFixed(0)}%).`);
    }
    return {
      hasAxles: false,
      frontAxleLabel: 'Front Half',
      rearAxleLabel: 'Rear Half',
      frontAxleMaxKg: 0,
      rearAxleMaxKg: 0,
      totalWeightKg: totalWeight,
      cogXCm,
      cogZCm,
      cogPercent,
      lateralOffsetPercent,
      frontAxleKg: 0,
      rearAxleKg: 0,
      frontAxlePercent: 100 - cogPercent,
      rearAxlePercent: cogPercent,
      isBalanced: warnings.length === 0,
      isAxleOverloaded: false,
      warningMessage: warnings.length ? warnings.join(' ') : null
    };
  }

  // Real static moment equilibrium around front axle/kingpin & rear axle/bogie
  const xFront = vehicle.frontAxlePosCm;
  const xRear = vehicle.rearAxlePosCm;
  const wheelbase = Math.max(10, xRear - xFront);

  const rearAxleKg = totalWeight * ((cogXCm - xFront) / wheelbase);
  const frontAxleKg = totalWeight - rearAxleKg;

  const frontAxlePercent = totalWeight > 0 ? (frontAxleKg / totalWeight) * 100 : 50;
  const rearAxlePercent = totalWeight > 0 ? (rearAxleKg / totalWeight) * 100 : 50;

  const warnings = [];
  let isAxleOverloaded = false;

  if (frontAxleKg < -EPS) {
    isAxleOverloaded = true;
    warnings.push(`Negative ${vehicle.frontAxleLabel} load (${Math.round(frontAxleKg)} kg) — rear tipping / hitch lift risk!`);
  } else if (vehicle.frontAxleMaxKg > 0 && frontAxleKg > vehicle.frontAxleMaxKg + EPS) {
    isAxleOverloaded = true;
    warnings.push(`${vehicle.frontAxleLabel} cargo share (${Math.round(frontAxleKg)} kg) exceeds limit (${Math.round(vehicle.frontAxleMaxKg)} kg).`);
  }

  if (rearAxleKg < -EPS) {
    isAxleOverloaded = true;
    warnings.push(`Negative ${vehicle.rearAxleLabel} load — front tipping risk!`);
  } else if (vehicle.rearAxleMaxKg > 0 && rearAxleKg > vehicle.rearAxleMaxKg + EPS) {
    isAxleOverloaded = true;
    warnings.push(`${vehicle.rearAxleLabel} cargo share (${Math.round(rearAxleKg)} kg) exceeds limit (${Math.round(vehicle.rearAxleMaxKg)} kg).`);
  }

  if (Math.abs(lateralOffsetPercent) > 12) {
    warnings.push(`Lateral CoG off-center (${Math.abs(lateralOffsetPercent).toFixed(0)}%).`);
  }

  return {
    hasAxles: true,
    frontAxleLabel: vehicle.frontAxleLabel || 'Front Axle',
    rearAxleLabel: vehicle.rearAxleLabel || 'Rear Axle',
    frontAxleMaxKg: vehicle.frontAxleMaxKg || 0,
    rearAxleMaxKg: vehicle.rearAxleMaxKg || 0,
    totalWeightKg: totalWeight,
    cogXCm,
    cogZCm,
    cogPercent,
    lateralOffsetPercent,
    frontAxleKg,
    rearAxleKg,
    frontAxlePercent,
    rearAxlePercent,
    isBalanced: !isAxleOverloaded && warnings.length === 0,
    isAxleOverloaded,
    warningMessage: warnings.length ? warnings.join(' ') : null
  };
}
