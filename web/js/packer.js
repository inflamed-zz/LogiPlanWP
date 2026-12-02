// ============================================================================
// LogiPlanWP — 3D Bin-Packing Engine, Warning-Free Drag-Outside Staging,
// Wheel-Arch/Door Constraints, Recursive Multi-Tier Load & Real Axle Physics
// ============================================================================

import { normalizeVehicle } from './data.js';
import { t, translateAxleLabel, translateObstacleLabel, translateVehicleName } from './i18n.js';

export const EPS = 0.05; // 0.5 mm tolerance

export function vehicleVolumeM3(v) {
  return (v.lengthCm * v.widthCm * v.heightCm) / 1_000_000;
}

/** Standard European Loading Meters (LDM) capacity based on 2.40 m reference width. */
export function vehicleMaxLdm(v) {
  return ((v.lengthCm / 100) * (v.widthCm / 100)) / 2.4;
}

export function isPalletInsideVehicle(vehicle, p) {
  return (
    p.x >= -EPS &&
    p.x + p.lengthCm <= vehicle.lengthCm + EPS &&
    p.z >= -EPS &&
    p.z + p.widthCm <= vehicle.widthCm + EPS
  );
}

export function isPalletCompletelyOutsideVehicle(vehicle, p) {
  return (
    p.x + p.lengthCm <= EPS ||
    p.x >= vehicle.lengthCm - EPS ||
    p.z + p.widthCm <= EPS ||
    p.z >= vehicle.widthCm - EPS
  );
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

export function computeCumulativeLoadsOnTop(placedList) {
  const loadOnTop = new Map();
  for (const p of placedList) loadOnTop.set(p.instanceId, 0);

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
          reason: t('reasonOverweight', { max: Math.round(vehicle.maxPayloadKg) })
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
          reason: emptyTest ? t('reasonNoSpace') : t('reasonArchTooLarge')
        });
      }
    }

    const plan = this.recalculatePlan(vehicle, placed, unplaced, null, opts.allowStacking);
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
        reason: t('reasonSingleOverweight', { wt: item.weightKg, max: vehicle.maxPayloadKg })
      };
    }
    if (item.heightCm > vehicle.doorHeightCm + EPS) {
      return {
        code: 'DOOR_HEIGHT',
        reason: t('reasonDoorHeight', { h: item.heightCm, door: vehicle.doorHeightCm })
      };
    }
    if (item.heightCm > vehicle.heightCm + EPS) {
      return {
        code: 'INTERIOR_HEIGHT',
        reason: t('reasonInteriorHeight', { h: item.heightCm, max: vehicle.heightCm })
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
          ? t('reasonDoorWidth', { door: vehicle.doorWidthCm })
          : t('reasonOversized', { l: item.lengthCm, w: item.widthCm })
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
    const trucksRequired = hasOversizedUnit ? 0 : this.estimateTrucksRequired(currentVehicle, cargoItems, opts);

    const vehName = translateVehicleName(currentVehicle);
    const recName = recommendedVehicle ? translateVehicleName(recommendedVehicle) : '';
    const maxKg = Math.round(currentVehicle.maxPayloadKg);

    let message;
    if (hasOversizedUnit) {
      message = recommendedVehicle
        ? t('recOversizedUpgrade', { n: unplacedCount, veh: vehName, rec: recName })
        : t('recOversizedNone', { n: unplacedCount, veh: vehName });
    } else if (allWeightIssue) {
      if (recommendedVehicle && trucksRequired > 1) {
        message = t('recWeightUpgradeSplit', { max: maxKg, n: unplacedCount, rec: recName, trucks: trucksRequired });
      } else if (recommendedVehicle) {
        message = t('recWeightUpgrade', { max: maxKg, rec: recName });
      } else if (trucksRequired > 1) {
        message = t('recWeightSplit', { max: maxKg, trucks: trucksRequired });
      } else {
        message = t('recWeightOnly', { max: maxKg });
      }
    } else {
      if (recommendedVehicle && trucksRequired > 1) {
        message = t('recSpaceUpgradeSplit', { n: unplacedCount, veh: vehName, rec: recName, trucks: trucksRequired });
      } else if (recommendedVehicle) {
        message = t('recSpaceUpgrade', { n: unplacedCount, veh: vehName, rec: recName });
      } else if (trucksRequired > 1) {
        message = t('recSpaceSplit', { n: unplacedCount, veh: vehName, trucks: trucksRequired });
      } else {
        message = t('recSpaceOnly', { n: unplacedCount, veh: vehName });
      }
    }

    return { recommendedVehicle, trucksRequired, hasOversizedUnit, message };
  }

  estimateTrucksRequired(vehicle, cargoItems, opts) {
    let remaining = cargoItems.filter((c) => c.quantity > 0).map((c) => ({ ...c }));
    let trucks = 0;
    while (remaining.length > 0 && trucks < 10) {
      const res = this.pack(vehicle, remaining, opts, []);
      if (res.placedPallets.length === 0) return 0;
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
  // COUPLED MANUAL DRAG (INSIDE OR OUTSIDE WITHOUT WARNINGS), SNAPPING & ROTATION
  // ========================================================================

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

    const riderIds = getSupportedStackIds(currentPlaced, instanceId);
    const movingIdSet = new Set([instanceId, ...riderIds]);
    const stationary = currentPlaced.filter((p) => !movingIdSet.has(p.instanceId));

    let stackTopOffset = target.heightCm;
    for (const rid of riderIds) {
      const r = currentPlaced.find((p) => p.instanceId === rid);
      if (r) stackTopOffset = Math.max(stackTopOffset, r.y + r.heightCm - target.y);
    }

    // Instant, silky wall-crossing: the moment ANY edge of the dragged pallet crosses past
    // a truck wall by > 4 cm, glide it cleanly OUTSIDE onto the warehouse staging floor with ZERO warnings!
    let adjX = rawX;
    let adjZ = rawZ;
    const margin = 16;
    const exitThreshold = 4;
    const len = target.lengthCm;
    const wid = target.widthCm;

    const pastRight = adjZ + wid > vehicle.widthCm + exitThreshold;
    const pastLeft = adjZ < -exitThreshold;
    const pastRear = adjX + len > vehicle.lengthCm + exitThreshold;
    const pastFront = adjX < -exitThreshold;

    if (pastRight && adjZ < vehicle.widthCm + margin) {
      adjZ = Math.max(adjZ, vehicle.widthCm + margin);
    } else if (pastLeft && adjZ + wid > -margin) {
      adjZ = Math.min(adjZ, -wid - margin);
    }
    if (pastRear && adjX < vehicle.lengthCm + margin) {
      adjX = Math.max(adjX, vehicle.lengthCm + margin);
    } else if (pastFront && adjX + len > -margin) {
      adjX = Math.min(adjX, -len - margin);
    }

    const willBeOutside = isPalletCompletelyOutsideVehicle(vehicle, {
      x: adjX,
      z: adjZ,
      lengthCm: len,
      widthCm: wid
    });

    let desiredY = Math.max(0, rawY);
    let autoElevatedOntoId = null;

    if (allowAutoElevate && allowStacking) {
      let bestTopY = 0;
      const footprint = { x: adjX, z: adjZ, lengthCm: len, widthCm: wid };
      const baseArea = len * wid;

      for (const s of stationary) {
        if (!s.isStackable || s.isFragile || s.maxLoadOnTopKg <= EPS) continue;
        const ov = overlapAreaXZ(footprint, s);
        if (ov >= baseArea * 0.5) {
          const topY = s.y + s.heightCm;
          const heightLimit = willBeOutside ? 1000 : vehicle.heightCm;
          if (topY + stackTopOffset <= heightLimit + EPS && topY > bestTopY) {
            bestTopY = topY;
            autoElevatedOntoId = s.instanceId;
          }
        }
      }
      desiredY = bestTopY;
    } else if (willBeOutside && desiredY > EPS) {
      // When pulling a stacked pallet out of the truck onto empty warehouse floor, land it on Y = 0
      desiredY = 0;
    }

    // When outside, allow totally free floor positioning without snapping back into the truck wall!
    const snapped =
      snapThresholdCm > 0 && !willBeOutside
        ? this.snapCoordinates(vehicle, stationary, adjX, desiredY, adjZ, len, wid, snapThresholdCm, allowStacking, false)
        : {
            x: adjX,
            y: Math.max(0, desiredY),
            z: adjZ,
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
      isOutsideVehicle: isPalletCompletelyOutsideVehicle(vehicle, movedTarget),
      isValidPlacement: validation.isValid,
      collidingWithIds: validation.collidingIds,
      validationErrors: validation.errors,
      snappedToFloor: snapped.snappedToFloor,
      snappedToPalletId: snapped.snappedToPalletId || autoElevatedOntoId
    };
  }

  /** Finds a clean collision-free spot on the warehouse staging floor outside the right side wall. */
  findOutsideParkSpot(rawVehicle, currentPlaced, instanceId, allowStacking = true) {
    const vehicle = normalizeVehicle(rawVehicle);
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const startZ = vehicle.widthCm + 30;
    for (let row = 0; row < 4; row++) {
      const candZ = startZ + row * (target.widthCm + 18);
      for (let candX = Math.max(0, target.x); candX <= vehicle.lengthCm + 400; candX += 40) {
        const mv = this.proposeManualMove(vehicle, currentPlaced, instanceId, candX, 0, candZ, 0, false, allowStacking);
        if (mv?.isValidPlacement && mv.isOutsideVehicle) return mv;
      }
      for (let candX = 0; candX < target.x; candX += 40) {
        const mv = this.proposeManualMove(vehicle, currentPlaced, instanceId, candX, 0, candZ, 0, false, allowStacking);
        if (mv?.isValidPlacement && mv.isOutsideVehicle) return mv;
      }
    }
    return null;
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
      isOutsideVehicle: isPalletCompletelyOutsideVehicle(vehicle, rotated),
      isValidPlacement: validation.isValid,
      collidingWithIds: validation.collidingIds,
      validationErrors: validation.errors,
      snappedToFloor: Math.abs(rotated.y) <= EPS,
      snappedToPalletId: null
    };
  }

  findNearestStackTarget(rawVehicle, currentPlaced, instanceId, allowStacking = true) {
    if (!allowStacking) return null;
    const vehicle = normalizeVehicle(rawVehicle);
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const riderIds = getSupportedStackIds(currentPlaced, instanceId);
    const movingIdSet = new Set([instanceId, ...riderIds]);
    const stationary = currentPlaced.filter((p) => !movingIdSet.has(p.instanceId));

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

  evaluatePlacement(vehicle, existingPlaced, candidate, movingInstanceId, allowStackOnTop) {
    const errors = [];
    const collidingIds = [];
    const others = existingPlaced.filter((p) => p.instanceId !== movingInstanceId);

    const { x, y, z, lengthCm: len, widthCm: wid, heightCm: hei } = candidate;

    if (x < -EPS || z < -EPS || y < -EPS) errors.push(t('errOutsideBoundary', { seq: candidate.sequenceNumber }));
    if (x + len > vehicle.lengthCm + EPS) errors.push(t('errPastRear', { seq: candidate.sequenceNumber }));
    if (z + wid > vehicle.widthCm + EPS) errors.push(t('errPastSide', { seq: candidate.sequenceNumber }));
    if (y + hei > vehicle.heightCm + EPS) errors.push(t('errRoofHeight', { seq: candidate.sequenceNumber, cm: vehicle.heightCm }));
    if (hei > vehicle.doorHeightCm + EPS) errors.push(t('errDoorHeight', { seq: candidate.sequenceNumber, cm: vehicle.doorHeightCm }));
    if (y > EPS && !allowStackOnTop) errors.push(t('errStackingDisabled', { seq: candidate.sequenceNumber }));

    for (const obs of vehicle.obstacles || []) {
      if (boxesOverlap3D(candidate, obs)) {
        errors.push(t('errObstacle', { seq: candidate.sequenceNumber, label: translateObstacleLabel(obs) }));
      }
    }

    for (const o of others) {
      if (boxesOverlap3D(candidate, o)) {
        collidingIds.push(o.instanceId);
        errors.push(t('errCollision', { seq: candidate.sequenceNumber, otherSeq: o.sequenceNumber, otherName: o.name }));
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
                  ? t('errOnFragile', { seq: candidate.sequenceNumber, otherSeq: o.sequenceNumber })
                  : t('errOnNonStackable', { seq: candidate.sequenceNumber, otherSeq: o.sequenceNumber })
              );
            }
            supportedArea += area;
          }
        }
      }
      if (supportedArea < reqArea * 0.85) {
        errors.push(t('errSupport', { seq: candidate.sequenceNumber }));
      }

      if (errors.length === 0) {
        const nextList = [...others, candidate];
        const loads = computeCumulativeLoadsOnTop(nextList);
        for (const p of nextList) {
          const loadAbove = loads.get(p.instanceId) || 0;
          if (loadAbove > EPS) {
            if (!p.isStackable || p.isFragile) {
              errors.push(t('errCannotCarryTop', { seq: p.sequenceNumber, name: p.name }));
            } else if (loadAbove > p.maxLoadOnTopKg + EPS) {
              errors.push(
                t('errOverloadedTop', {
                  seq: p.sequenceNumber,
                  name: p.name,
                  load: Math.round(loadAbove),
                  max: Math.round(p.maxLoadOnTopKg)
                })
              );
            }
          }
        }
      }
    }

    return { isValid: errors.length === 0, collidingIds, errors };
  }

  /**
   * Full-plan integrity check:
   * - Pallets COMPLETELY INSIDE the truck must obey interior walls, roof, door, wheel arches, collisions, & stacking.
   * - Pallets COMPLETELY OUTSIDE the truck (pulled onto staging floor) are 100% VALID with ZERO wall/roof/door warnings
   *   (only checked against y >= 0, collisions with other pallets, and stacking rules if stacked outside!).
   * - Pallets STRADDLING a truck wall (half-in, half-out) are flagged as invalid!
   */
  validatePlanIntegrity(rawVehicle, placedPallets, allowStacking = true) {
    const vehicle = normalizeVehicle(rawVehicle);
    const errors = [];
    const collidingIds = new Set();
    const invalidIds = new Set();

    for (let i = 0; i < placedPallets.length; i++) {
      const p = placedPallets[i];
      const inside = isPalletInsideVehicle(vehicle, p);
      const outside = isPalletCompletelyOutsideVehicle(vehicle, p);

      if (p.y < -EPS) {
        invalidIds.add(p.instanceId);
        errors.push(t('errOutsideBoundary', { seq: p.sequenceNumber }));
      }

      if (!inside && !outside) {
        // Straddling a vehicle wall!
        invalidIds.add(p.instanceId);
        if (p.x + p.lengthCm > vehicle.lengthCm + EPS && p.x < vehicle.lengthCm - EPS) {
          errors.push(t('errPastRear', { seq: p.sequenceNumber }));
        } else if (p.z + p.widthCm > vehicle.widthCm + EPS || p.z < -EPS) {
          errors.push(t('errPastSide', { seq: p.sequenceNumber }));
        } else {
          errors.push(t('errOutsideBoundary', { seq: p.sequenceNumber }));
        }
      }

      // Roof, door & wheel-arch checks apply ONLY to pallets inside the vehicle
      if (inside) {
        if (p.y + p.heightCm > vehicle.heightCm + EPS) {
          invalidIds.add(p.instanceId);
          errors.push(t('errRoofHeight', { seq: p.sequenceNumber, cm: vehicle.heightCm }));
        }
        if (p.heightCm > vehicle.doorHeightCm + EPS) {
          invalidIds.add(p.instanceId);
          errors.push(t('errDoorHeight', { seq: p.sequenceNumber, cm: vehicle.doorHeightCm }));
        }
        for (const obs of vehicle.obstacles || []) {
          if (boxesOverlap3D(p, obs)) {
            invalidIds.add(p.instanceId);
            errors.push(t('errObstacle', { seq: p.sequenceNumber, label: translateObstacleLabel(obs) }));
          }
        }
      }

      // Pallet-to-pallet collisions apply everywhere (inside and outside)
      for (let j = i + 1; j < placedPallets.length; j++) {
        const q = placedPallets[j];
        if (boxesOverlap3D(p, q)) {
          collidingIds.add(p.instanceId);
          collidingIds.add(q.instanceId);
          invalidIds.add(p.instanceId);
          invalidIds.add(q.instanceId);
          errors.push(t('errCollision', { seq: p.sequenceNumber, otherSeq: q.sequenceNumber, otherName: q.name }));
        }
      }

      // Elevated support check
      if (p.y > EPS) {
        if (!allowStacking) {
          invalidIds.add(p.instanceId);
          errors.push(t('errStackingDisabled', { seq: p.sequenceNumber }));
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
                    ? t('errOnFragile', { seq: p.sequenceNumber, otherSeq: o.sequenceNumber })
                    : t('errOnNonStackable', { seq: p.sequenceNumber, otherSeq: o.sequenceNumber })
                );
              }
              supportedArea += area;
            }
          }
        }
        if (supportedArea < reqArea * 0.85) {
          invalidIds.add(p.instanceId);
          errors.push(t('errSupport', { seq: p.sequenceNumber }));
        }
      }
    }

    // Recursive transitive load propagation across ALL tiers
    const loads = computeCumulativeLoadsOnTop(placedPallets);
    for (const p of placedPallets) {
      const loadAbove = loads.get(p.instanceId) || 0;
      if (loadAbove > EPS) {
        if (!p.isStackable || p.isFragile) {
          invalidIds.add(p.instanceId);
          errors.push(t('errCannotCarryTop', { seq: p.sequenceNumber, name: p.name }));
        } else if (loadAbove > p.maxLoadOnTopKg + EPS) {
          invalidIds.add(p.instanceId);
          errors.push(
            t('errOverloadedTop', {
              seq: p.sequenceNumber,
              name: p.name,
              load: Math.round(loadAbove),
              max: Math.round(p.maxLoadOnTopKg)
            })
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
    const tiers = computePalletTiers(placedPallets);

    const enrichedPlaced = placedPallets.map((p) => ({
      ...p,
      tier: tiers.get(p.instanceId) || 1,
      isOutsideVehicle: isPalletCompletelyOutsideVehicle(vehicle, p)
    }));

    // Only pallets INSIDE the truck count toward truck volume, LDM, floor area, weight, and axle load!
    const loadedPallets = enrichedPlaced.filter((p) => !p.isOutsideVehicle);
    const stagedOutsidePallets = enrichedPlaced.filter((p) => p.isOutsideVehicle);

    const totalVol = vehicleVolumeM3(vehicle);
    const usedVolumeM3 = loadedPallets.reduce(
      (sum, p) => sum + (p.lengthCm * p.widthCm * p.heightCm) / 1_000_000,
      0
    );
    const volumeUtilizationPercent = totalVol > 0 ? (usedVolumeM3 / totalVol) * 100 : 0;

    const totalAreaM2 = (vehicle.lengthCm / 100) * (vehicle.widthCm / 100);
    const floorAreaM2 = Math.min(
      totalAreaM2,
      loadedPallets
        .filter((p) => p.y <= EPS)
        .reduce((s, p) => s + (p.lengthCm * p.widthCm) / 10_000, 0)
    );
    const floorAreaPercent = totalAreaM2 > 0 ? (floorAreaM2 / totalAreaM2) * 100 : 0;

    const usedLoadingMeters = floorAreaM2 / 2.4;
    const maxLoadingMeters = totalAreaM2 / 2.4;
    const loadingMeterPercent = maxLoadingMeters > 0 ? (usedLoadingMeters / maxLoadingMeters) * 100 : 0;

    const maxOccupiedX = loadedPallets.reduce((m, p) => Math.max(m, p.x + p.lengthCm), 0);
    const occupiedLengthM = maxOccupiedX / 100;
    const maxLengthM = vehicle.lengthCm / 100;

    const totalWeightKg = loadedPallets.reduce((sum, p) => sum + p.weightKg, 0);
    const weightUtilizationPercent =
      vehicle.maxPayloadKg > 0 ? (totalWeightKg / vehicle.maxPayloadKg) * 100 : 0;

    const axle = calculateAxleLoad(vehicle, loadedPallets);
    const integrity = this.validatePlanIntegrity(vehicle, enrichedPlaced, allowStacking);

    return {
      vehicle,
      placedPallets: enrichedPlaced,
      loadedPallets,
      stagedOutsidePallets,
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

  snapCoordinates(vehicle, others, rawX, rawY, rawZ, len, wid, snapThresholdCm, allowStacking = true, isOutside = false) {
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
    const xCands = isOutside ? [0, vehicle.lengthCm + 18] : [0, vehicle.lengthCm - len];
    if (!isOutside) {
      for (const obs of vehicle.obstacles || []) {
        xCands.push(obs.x + obs.lengthCm, obs.x - len);
      }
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
    const zCands = isOutside
      ? [vehicle.widthCm + 18, -wid - 18]
      : [0, vehicle.widthCm - wid];
    if (!isOutside) {
      for (const obs of vehicle.obstacles || []) {
        zCands.push(obs.z + obs.widthCm, obs.z - wid);
      }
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

export function calculateAxleLoad(rawVehicle, placedPallets) {
  const vehicle = normalizeVehicle(rawVehicle);
  const frontLbl = translateAxleLabel(vehicle.frontAxleLabel || 'Front Axle');
  const rearLbl = translateAxleLabel(vehicle.rearAxleLabel || 'Rear Axle');

  if (!placedPallets.length) {
    return {
      hasAxles: vehicle.hasAxles,
      frontAxleLabel: frontLbl,
      rearAxleLabel: rearLbl,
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

  if (!vehicle.hasAxles) {
    const warnings = [];
    if (cogPercent < 40) warnings.push(t('warnContFront'));
    else if (cogPercent > 60) warnings.push(t('warnContRear'));
    if (Math.abs(lateralOffsetPercent) > 10) {
      warnings.push(
        t('warnContLat', {
          side: lateralOffsetPercent > 0 ? t('sideRight') : t('sideLeft'),
          pct: Math.abs(lateralOffsetPercent).toFixed(0)
        })
      );
    }
    return {
      hasAxles: false,
      frontAxleLabel: frontLbl,
      rearAxleLabel: rearLbl,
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
    warnings.push(t('warnNegFront', { label: frontLbl, kg: Math.round(frontAxleKg) }));
  } else if (vehicle.frontAxleMaxKg > 0 && frontAxleKg > vehicle.frontAxleMaxKg + EPS) {
    isAxleOverloaded = true;
    warnings.push(t('warnOverFront', { label: frontLbl, kg: Math.round(frontAxleKg), max: Math.round(vehicle.frontAxleMaxKg) }));
  }

  if (rearAxleKg < -EPS) {
    isAxleOverloaded = true;
    warnings.push(t('warnNegRear', { label: rearLbl }));
  } else if (vehicle.rearAxleMaxKg > 0 && rearAxleKg > vehicle.rearAxleMaxKg + EPS) {
    isAxleOverloaded = true;
    warnings.push(t('warnOverRear', { label: rearLbl, kg: Math.round(rearAxleKg), max: Math.round(vehicle.rearAxleMaxKg) }));
  }

  if (Math.abs(lateralOffsetPercent) > 12) {
    warnings.push(t('warnLatCog', { pct: Math.abs(lateralOffsetPercent).toFixed(0) }));
  }

  return {
    hasAxles: true,
    frontAxleLabel: frontLbl,
    rearAxleLabel: rearLbl,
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
