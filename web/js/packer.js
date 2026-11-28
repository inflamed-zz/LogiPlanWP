// ============================================================================
// LogiPlanWP — 3D Bin-Packing Engine, Manual Placement/Snapping & Axle Calculator
// 1:1 mirror of Kotlin LoadPacker3D.kt + AxleLoadCalculator.kt
// ============================================================================

const EPS = 0.05; // 0.5mm tolerance

export function vehicleVolumeM3(v) {
  return (v.lengthCm * v.widthCm * v.heightCm) / 1_000_000;
}

export function vehicleMaxLdm(v) {
  return v.lengthCm / 100;
}

export class LoadPacker3D {
  /**
   * Automatic 3D Extreme-Point Bin Packing from front-bottom-left (0, 0, 0).
   */
  pack(vehicle, cargoItems, options = {}, fleetForUpgrades = []) {
    const opts = {
      allowStacking: options.allowStacking ?? true,
      allowRotation90: options.allowRotation90 ?? true
    };

    const units = [];
    for (const item of cargoItems) {
      const qty = Math.max(0, Math.floor(item.quantity || 0));
      for (let i = 0; i < qty; i++) {
        units.push({
          instanceId: `${item.id}_${i + 1}`,
          template: item
        });
      }
    }

    // Priority: sturdy stackable bases first, heaviest & largest footprint first, fragile top-only last
    units.sort((a, b) => {
      const effA = a.template.isStackable && !a.template.isFragile ? 1 : 0;
      const effB = b.template.isStackable && !b.template.isFragile ? 1 : 0;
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
    let anchorPoints = [{ x: 0, y: 0, z: 0 }];
    let currentWeight = 0;
    let seq = 1;

    for (const unit of units) {
      const item = unit.template;
      const effectiveStackable = Boolean(item.isStackable && !item.isFragile);

      if (currentWeight + item.weightKg > vehicle.maxPayloadKg + EPS) {
        unplaced.push({
          templateId: item.id,
          name: item.name,
          lengthCm: item.lengthCm,
          widthCm: item.widthCm,
          heightCm: item.heightCm,
          weightKg: item.weightKg,
          colorHex: item.colorHex,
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
          const check = this.evaluatePlacement(
            vehicle,
            placed,
            null,
            anchor.x,
            anchor.y,
            anchor.z,
            effLen,
            effWid,
            item.heightCm,
            item.weightKg,
            opts.allowStacking
          );
          if (check.isValid) {
            best = {
              instanceId: unit.instanceId,
              sequenceNumber: seq++,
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
              maxLoadOnTopKg: effectiveStackable ? Number(item.maxLoadOnTopKg || 1000) : 0,
              colorHex: item.colorHex
            };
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
        }
        if (opts.allowStacking && best.isStackable && maxY < vehicle.heightCm) {
          anchorPoints.push({ x: best.x, y: maxY, z: best.z });
        }
        anchorPoints = this.deduplicateAnchors(anchorPoints);
      } else {
        const fitsDim =
          item.heightCm <= vehicle.heightCm + EPS &&
          ((item.lengthCm <= vehicle.lengthCm + EPS && item.widthCm <= vehicle.widthCm + EPS) ||
            (opts.allowRotation90 &&
              item.widthCm <= vehicle.lengthCm + EPS &&
              item.lengthCm <= vehicle.widthCm + EPS));

        unplaced.push({
          templateId: item.id,
          name: item.name,
          lengthCm: item.lengthCm,
          widthCm: item.widthCm,
          heightCm: item.heightCm,
          weightKg: item.weightKg,
          colorHex: item.colorHex,
          reason: fitsDim
            ? 'No remaining floor or stackable space'
            : `Exceeds interior (${item.lengthCm}×${item.widthCm}×${item.heightCm} cm)`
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
        unplaced.length
      );
    }
    return plan;
  }

  buildUpgradeRecommendation(currentVehicle, fleet, cargoItems, opts, unplacedCount) {
    const candidates = fleet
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

    const trucksRequired = this.estimateTrucksRequired(currentVehicle, cargoItems, opts);

    let message;
    if (recommendedVehicle && trucksRequired > 1) {
      message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — switch to ${recommendedVehicle.name} or split into ${trucksRequired} trucks.`;
    } else if (recommendedVehicle) {
      message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — upgrade to ${recommendedVehicle.name}.`;
    } else if (trucksRequired > 1) {
      message = `${unplacedCount} pallet(s) do not fit in ${currentVehicle.name} — split shipment across ${trucksRequired} trucks.`;
    } else {
      message = `${unplacedCount} pallet(s) exceed ${currentVehicle.name} dimensions or payload capacity.`;
    }

    return { recommendedVehicle, trucksRequired, message };
  }

  estimateTrucksRequired(vehicle, cargoItems, opts) {
    let remaining = cargoItems.filter((c) => c.quantity > 0).map((c) => ({ ...c }));
    let trucks = 0;
    while (remaining.length > 0 && trucks < 10) {
      const res = this.pack(vehicle, remaining, opts, []);
      if (res.placedPallets.length === 0) return Math.max(trucks, 1);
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
    return Math.max(trucks, 1);
  }

  proposeManualMove(vehicle, currentPlaced, instanceId, rawX, rawY, rawZ, snapThresholdCm = 8) {
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const others = currentPlaced.filter((p) => p.instanceId !== instanceId);
    const snapped =
      snapThresholdCm > 0
        ? this.snapCoordinates(vehicle, others, rawX, rawY, rawZ, target.lengthCm, target.widthCm, snapThresholdCm)
        : { x: rawX, y: Math.max(0, rawY), z: rawZ, snappedToFloor: Math.abs(rawY) <= EPS, snappedToPalletId: null };

    const moved = { ...target, x: snapped.x, y: snapped.y, z: snapped.z };
    const evalRes = this.evaluatePlacement(
      vehicle,
      currentPlaced,
      instanceId,
      moved.x,
      moved.y,
      moved.z,
      moved.lengthCm,
      moved.widthCm,
      moved.heightCm,
      moved.weightKg,
      true
    );

    return {
      pallet: moved,
      isValidPlacement: evalRes.isValid,
      collidingWithIds: evalRes.collidingIds,
      validationErrors: evalRes.errors,
      snappedToFloor: snapped.snappedToFloor,
      snappedToPalletId: snapped.snappedToPalletId
    };
  }

  rotatePlacedPallet(vehicle, currentPlaced, instanceId) {
    const target = currentPlaced.find((p) => p.instanceId === instanceId);
    if (!target) return null;

    const rotated = {
      ...target,
      lengthCm: target.widthCm,
      widthCm: target.lengthCm,
      isRotated: !target.isRotated
    };

    const evalRes = this.evaluatePlacement(
      vehicle,
      currentPlaced,
      instanceId,
      rotated.x,
      rotated.y,
      rotated.z,
      rotated.lengthCm,
      rotated.widthCm,
      rotated.heightCm,
      rotated.weightKg,
      true
    );

    return {
      pallet: rotated,
      isValidPlacement: evalRes.isValid,
      collidingWithIds: evalRes.collidingIds,
      validationErrors: evalRes.errors,
      snappedToFloor: Math.abs(rotated.y) <= EPS,
      snappedToPalletId: null
    };
  }

  recalculatePlan(vehicle, placedPallets, unplacedPallets = [], existingRecommendation = null) {
    const totalVol = vehicleVolumeM3(vehicle);
    const usedVolumeM3 = placedPallets.reduce(
      (sum, p) => sum + (p.lengthCm * p.widthCm * p.heightCm) / 1_000_000,
      0
    );
    const volumeUtilizationPercent = totalVol > 0 ? (usedVolumeM3 / totalVol) * 100 : 0;

    const maxOccupiedX = placedPallets.reduce((m, p) => Math.max(m, p.x + p.lengthCm), 0);
    const usedLoadingMeters = maxOccupiedX / 100;
    const maxLdm = vehicleMaxLdm(vehicle);
    const loadingMeterPercent = maxLdm > 0 ? (usedLoadingMeters / maxLdm) * 100 : 0;

    // Floor footprint area (only floor-level pallets count towards floor surface, capped by bed area)
    const totalAreaM2 = (vehicle.lengthCm / 100) * (vehicle.widthCm / 100);
    const floorAreaM2 = Math.min(
      totalAreaM2,
      placedPallets
        .filter((p) => p.y <= EPS)
        .reduce((s, p) => s + (p.lengthCm * p.widthCm) / 10_000, 0)
    );
    const floorAreaPercent = totalAreaM2 > 0 ? (floorAreaM2 / totalAreaM2) * 100 : 0;

    const totalWeightKg = placedPallets.reduce((sum, p) => sum + p.weightKg, 0);
    const weightUtilizationPercent =
      vehicle.maxPayloadKg > 0 ? (totalWeightKg / vehicle.maxPayloadKg) * 100 : 0;

    const axle = calculateAxleLoad(vehicle, placedPallets);

    return {
      vehicle,
      placedPallets,
      unplacedPallets,
      usedVolumeM3,
      totalVolumeM3: totalVol,
      volumeUtilizationPercent,
      usedLoadingMeters,
      maxLoadingMeters: maxLdm,
      loadingMeterPercent,
      floorAreaM2,
      totalAreaM2,
      floorAreaPercent,
      totalWeightKg,
      weightUtilizationPercent,
      isOverweight: totalWeightKg > vehicle.maxPayloadKg + EPS,
      fitsCompletely: unplacedPallets.length === 0,
      upgradeRecommendation: existingRecommendation,
      axle
    };
  }

  snapCoordinates(vehicle, others, rawX, rawY, rawZ, len, wid, snapThresholdCm) {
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

    // Snap onto stackable pallet top if footprint overlaps
    for (const other of others) {
      if (!other.isStackable || other.isFragile) continue;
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

    let bestDeltaX = snapThresholdCm + 1;
    const xCands = [0, vehicle.lengthCm - len];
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

  evaluatePlacement(vehicle, existingPlaced, movingInstanceId, x, y, z, len, wid, hei, weight, allowStackOnTop) {
    const errors = [];
    const collidingIds = [];
    const others = existingPlaced.filter((p) => p.instanceId !== movingInstanceId);

    if (x < -EPS || z < -EPS || y < -EPS) errors.push('Extends outside front/side/floor wall');
    if (x + len > vehicle.lengthCm + EPS) errors.push('Extends past rear door');
    if (z + wid > vehicle.widthCm + EPS) errors.push('Extends past right wall');
    if (y + hei > vehicle.heightCm + EPS) errors.push(`Exceeds roof height (${vehicle.heightCm} cm)`);
    if (y > EPS && !allowStackOnTop) errors.push('Stacking disabled');

    for (const o of others) {
      const ox = x < o.x + o.lengthCm - EPS && x + len > o.x + EPS;
      const oy = y < o.y + o.heightCm - EPS && y + hei > o.y + EPS;
      const oz = z < o.z + o.widthCm - EPS && z + wid > o.z + EPS;
      if (ox && oy && oz) {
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
          const sx = Math.max(x, o.x);
          const ex = Math.min(x + len, o.x + o.lengthCm);
          const sz = Math.max(z, o.z);
          const ez = Math.min(z + wid, o.z + o.widthCm);
          if (ex > sx + EPS && ez > sz + EPS) {
            if (!o.isStackable || o.isFragile) {
              errors.push(
                o.isFragile
                  ? `#${o.sequenceNumber} ${o.name} is fragile (top-only)`
                  : `#${o.sequenceNumber} ${o.name} is not stackable`
              );
            } else {
              const weightAbove = this.weightDirectlyAbove(o, existingPlaced, movingInstanceId);
              if (weightAbove + weight > o.maxLoadOnTopKg + EPS) {
                errors.push(`Exceeds max stack weight (${o.maxLoadOnTopKg} kg) on #${o.sequenceNumber}`);
              }
            }
            supportedArea += (ex - sx) * (ez - sz);
          }
        }
      }
      if (supportedArea < reqArea * 0.85) {
        errors.push('Insufficient support below (< 85% contact)');
      }
    }

    return { isValid: errors.length === 0, collidingIds, errors };
  }

  weightDirectlyAbove(base, allPlaced, ignoreId) {
    let total = 0;
    const baseMaxY = base.y + base.heightCm;
    for (const p of allPlaced) {
      if (p.instanceId === ignoreId) continue;
      if (p.y >= baseMaxY - EPS) {
        const ox = p.x < base.x + base.lengthCm - EPS && p.x + p.lengthCm > base.x + EPS;
        const oz = p.z < base.z + base.widthCm - EPS && p.z + p.widthCm > base.z + EPS;
        if (ox && oz) total += p.weightKg;
      }
    }
    return total;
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

export function calculateAxleLoad(vehicle, placedPallets) {
  if (!placedPallets.length) {
    return {
      totalWeightKg: 0,
      cogXCm: vehicle.lengthCm / 2,
      cogZCm: vehicle.widthCm / 2,
      cogPercent: 50,
      frontAxleKg: 0,
      rearAxleKg: 0,
      frontAxlePercent: 50,
      rearAxlePercent: 50,
      isBalanced: true,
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

  const frontRatio = Math.min(0.85, Math.max(0.15, 1 - cogXCm / vehicle.lengthCm));
  const rearRatio = 1 - frontRatio;
  const isBalanced = cogPercent >= 35 && cogPercent <= 65;

  let warningMessage = null;
  if (cogPercent < 35) warningMessage = 'Front-heavy load — verify kingpin / front axle limit.';
  else if (cogPercent > 65) warningMessage = 'Rear-heavy load — risk of trailer instability.';

  return {
    totalWeightKg: totalWeight,
    cogXCm,
    cogZCm,
    cogPercent,
    frontAxleKg: totalWeight * frontRatio,
    rearAxleKg: totalWeight * rearRatio,
    frontAxlePercent: frontRatio * 100,
    rearAxlePercent: rearRatio * 100,
    isBalanced,
    warningMessage
  };
}
