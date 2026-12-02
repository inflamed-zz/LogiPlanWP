package com.example.booking.domain.packing

import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.ManualMoveOutcome
import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.PlacedPallet
import com.example.booking.data.model.UnplacedPallet
import com.example.booking.data.model.UpgradeRecommendation
import com.example.booking.data.model.VehicleSpec
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class LoadPacker3D {

    private data class AnchorPoint(val x: Double, val y: Double, val z: Double)

    private data class IndividualUnit(
        val instanceId: String,
        val template: PalletOrderItem
    )

    private val eps = 0.05 // 0.5 mm tolerance

    fun isPalletInsideVehicle(vehicle: VehicleSpec, p: PlacedPallet): Boolean =
        p.x >= -eps && p.maxX <= vehicle.lengthCm + eps && p.z >= -eps && p.maxZ <= vehicle.widthCm + eps

    fun isPalletCompletelyOutsideVehicle(vehicle: VehicleSpec, p: PlacedPallet): Boolean =
        p.maxX <= eps || p.x >= vehicle.lengthCm - eps || p.maxZ <= eps || p.z >= vehicle.widthCm - eps

    private fun boxesOverlap3D(
        ax: Double, ay: Double, az: Double, al: Double, ah: Double, aw: Double,
        bx: Double, by: Double, bz: Double, bl: Double, bh: Double, bw: Double
    ): Boolean =
        (ax < bx + bl - eps) && (ax + al > bx + eps) &&
            (ay < by + bh - eps) && (ay + ah > by + eps) &&
            (az < bz + bw - eps) && (az + aw > bz + eps)

    private fun overlapAreaXZ(a: PlacedPallet, b: PlacedPallet): Double {
        val sx = max(a.x, b.x)
        val ex = min(a.maxX, b.maxX)
        val sz = max(a.z, b.z)
        val ez = min(a.maxZ, b.maxZ)
        return if (ex > sx + eps && ez > sz + eps) (ex - sx) * (ez - sz) else 0.0
    }

    /**
     * Full recursive transitive load propagation across ALL tiers (2, 3, N tiers).
     * A Tier-3 pallet's weight flows through Tier-2 onto the Tier-1 base pallet.
     */
    fun computeCumulativeLoadsOnTop(placed: List<PlacedPallet>): Map<String, Double> {
        val loadOnTop = mutableMapOf<String, Double>()
        placed.forEach { loadOnTop[it.instanceId] = 0.0 }

        val topDown = placed.sortedByDescending { it.y }
        for (upper in topDown) {
            if (upper.y <= eps) continue
            val totalDownward = upper.weightKg + (loadOnTop[upper.instanceId] ?: 0.0)

            val supports = mutableListOf<Pair<PlacedPallet, Double>>()
            var totalArea = 0.0
            for (lower in placed) {
                if (lower.instanceId == upper.instanceId) continue
                if (abs(lower.maxY - upper.y) <= eps) {
                    val area = overlapAreaXZ(upper, lower)
                    if (area > eps) {
                        supports.add(lower to area)
                        totalArea += area
                    }
                }
            }
            if (totalArea > eps) {
                for ((lower, area) in supports) {
                    val share = area / totalArea
                    loadOnTop[lower.instanceId] = (loadOnTop[lower.instanceId] ?: 0.0) + totalDownward * share
                }
            }
        }
        return loadOnTop
    }

    fun computePalletTiers(placed: List<PlacedPallet>): Map<String, Int> {
        val tiers = mutableMapOf<String, Int>()
        val bottomUp = placed.sortedBy { it.y }
        for (p in bottomUp) {
            if (p.y <= eps) {
                tiers[p.instanceId] = 1
            } else {
                var maxBelow = 1
                for (other in bottomUp) {
                    if (other.instanceId == p.instanceId) continue
                    if (abs(other.maxY - p.y) <= eps && overlapAreaXZ(p, other) > eps) {
                        maxBelow = max(maxBelow, tiers[other.instanceId] ?: 1)
                    }
                }
                tiers[p.instanceId] = maxBelow + 1
            }
        }
        return tiers
    }

    fun getSupportedStackIds(placed: List<PlacedPallet>, baseId: String): Set<String> {
        val stack = mutableSetOf<String>()
        val queue = ArrayDeque<String>()
        queue.add(baseId)
        while (queue.isNotEmpty()) {
            val curId = queue.removeFirst()
            val cur = placed.find { it.instanceId == curId } ?: continue
            for (cand in placed) {
                if (cand.instanceId == curId || cand.instanceId in stack) continue
                if (abs(cand.y - cur.maxY) <= eps && overlapAreaXZ(cand, cur) > eps) {
                    stack.add(cand.instanceId)
                    queue.add(cand.instanceId)
                }
            }
        }
        return stack
    }

    fun pack(
        vehicle: VehicleSpec,
        orderItems: List<PalletOrderItem>,
        options: PackerOptions = PackerOptions(),
        fleetForUpgradeSuggestions: List<VehicleSpec> = emptyList()
    ): LoadPlanResult {
        val units = mutableListOf<IndividualUnit>()
        orderItems.forEach { item ->
            repeat(item.quantity.coerceAtLeast(0)) { index ->
                units.add(IndividualUnit("${item.templateId}_${index + 1}", item))
            }
        }

        val sortedUnits = units.sortedWith(
            compareByDescending<IndividualUnit> { it.template.effectiveStackable && it.template.maxLoadOnTopKg > eps }
                .thenBy { it.template.isFragile }
                .thenByDescending { it.template.weightKg }
                .thenByDescending { it.template.lengthCm * it.template.widthCm }
                .thenByDescending { it.template.heightCm }
        )

        val placed = mutableListOf<PlacedPallet>()
        val unplaced = mutableListOf<UnplacedPallet>()
        val anchorPoints = initialAnchors(vehicle)

        var currentTotalWeight = 0.0
        var sequenceCounter = 1

        for (unit in sortedUnits) {
            val item = unit.template
            val effectiveMaxLoad = if (item.effectiveStackable) max(0.0, item.maxLoadOnTopKg) else 0.0

            val singleProblem = checkSingleUnitProblem(vehicle, item, options.allowRotation90)
            if (singleProblem != null) {
                unplaced.add(
                    UnplacedPallet(
                        templateId = item.templateId,
                        name = item.name,
                        lengthCm = item.lengthCm,
                        widthCm = item.widthCm,
                        heightCm = item.heightCm,
                        weightKg = item.weightKg,
                        reason = singleProblem.second,
                        colorHex = item.colorHex,
                        reasonCode = singleProblem.first
                    )
                )
                continue
            }

            if (currentTotalWeight + item.weightKg > vehicle.maxPayloadKg + eps) {
                unplaced.add(
                    UnplacedPallet(
                        templateId = item.templateId,
                        name = item.name,
                        lengthCm = item.lengthCm,
                        widthCm = item.widthCm,
                        heightCm = item.heightCm,
                        weightKg = item.weightKg,
                        reason = "Exceeds vehicle max payload (${vehicle.maxPayloadKg.toInt()} kg)",
                        colorHex = item.colorHex,
                        reasonCode = "OVERWEIGHT"
                    )
                )
                continue
            }

            val orderedAnchors = if (item.isFragile && options.allowStacking) {
                anchorPoints.sortedWith(
                    compareByDescending<AnchorPoint> { it.y > eps }
                        .thenBy { it.x }.thenBy { it.y }.thenBy { it.z }
                )
            } else {
                anchorPoints.sortedWith(compareBy<AnchorPoint> { it.x }.thenBy { it.y }.thenBy { it.z })
            }

            val orientations = buildList {
                add(Triple(item.lengthCm, item.widthCm, false))
                if (options.allowRotation90 && item.allowRotation90 && abs(item.lengthCm - item.widthCm) > eps) {
                    add(Triple(item.widthCm, item.lengthCm, true))
                }
            }

            var bestPlacement: PlacedPallet? = null

            anchorLoop@ for (anchor in orderedAnchors) {
                if (anchor.y > eps && (!options.allowStacking || !item.canBeStackedOnTop)) continue

                for ((effLen, effWid, rotated) in orientations) {
                    val candidate = PlacedPallet(
                        instanceId = unit.instanceId,
                        sequenceNumber = sequenceCounter,
                        templateId = item.templateId,
                        name = item.name,
                        x = anchor.x,
                        y = anchor.y,
                        z = anchor.z,
                        lengthCm = effLen,
                        widthCm = effWid,
                        heightCm = item.heightCm,
                        weightKg = item.weightKg,
                        isRotated = rotated,
                        isStackable = item.effectiveStackable,
                        isFragile = item.isFragile,
                        canBeStackedOnTop = item.canBeStackedOnTop,
                        maxLoadOnTopKg = effectiveMaxLoad,
                        colorHex = item.colorHex
                    )
                    val eval = evaluateSingleCandidate(vehicle, placed, candidate, options.allowStacking)
                    if (eval.isValid) {
                        bestPlacement = candidate
                        sequenceCounter++
                        break@anchorLoop
                    }
                }
            }

            if (bestPlacement != null) {
                placed.add(bestPlacement)
                currentTotalWeight += bestPlacement.weightKg

                if (bestPlacement.maxZ < vehicle.widthCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.x, bestPlacement.y, bestPlacement.maxZ))
                    if (bestPlacement.y > eps) anchorPoints.add(AnchorPoint(bestPlacement.x, 0.0, bestPlacement.maxZ))
                }
                if (bestPlacement.maxX < vehicle.lengthCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.maxX, bestPlacement.y, bestPlacement.z))
                    if (bestPlacement.y > eps) anchorPoints.add(AnchorPoint(bestPlacement.maxX, 0.0, bestPlacement.z))
                    anchorPoints.add(AnchorPoint(bestPlacement.maxX, 0.0, 0.0))
                    for (obs in vehicle.obstacles) {
                        if (bestPlacement.maxX < obs.x + obs.lengthCm - eps && obs.z <= eps) {
                            anchorPoints.add(AnchorPoint(bestPlacement.maxX, 0.0, obs.z + obs.widthCm))
                        }
                    }
                }
                if (options.allowStacking && bestPlacement.effectiveStackable && bestPlacement.maxLoadOnTopKg > eps && bestPlacement.maxY < vehicle.heightCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.x, bestPlacement.maxY, bestPlacement.z))
                }
                deduplicateAnchors(anchorPoints)
            } else {
                val fitsWhenEmpty = canFitInEmptyVehicle(vehicle, item, options.allowRotation90)
                unplaced.add(
                    UnplacedPallet(
                        templateId = item.templateId,
                        name = item.name,
                        lengthCm = item.lengthCm,
                        widthCm = item.widthCm,
                        heightCm = item.heightCm,
                        weightKg = item.weightKg,
                        reason = if (fitsWhenEmpty) "No remaining floor or stackable space available" else "Too large to clear vehicle interior / wheel arches",
                        colorHex = item.colorHex,
                        reasonCode = if (fitsWhenEmpty) "NO_SPACE" else "OVERSIZED"
                    )
                )
            }
        }

        val baseResult = recalculatePlan(vehicle, placed, unplaced, allowStacking = options.allowStacking)
        val recommendation = if ((!baseResult.fitsCompletely || baseResult.isOverweight) && fleetForUpgradeSuggestions.isNotEmpty()) {
            buildUpgradeRecommendation(vehicle, fleetForUpgradeSuggestions, orderItems, options, unplaced)
        } else {
            null
        }
        return baseResult.copy(upgradeRecommendation = recommendation)
    }

    private fun initialAnchors(vehicle: VehicleSpec): MutableList<AnchorPoint> {
        val list = mutableListOf(AnchorPoint(0.0, 0.0, 0.0))
        for (obs in vehicle.obstacles) {
            if (obs.z <= eps) {
                list.add(AnchorPoint(0.0, 0.0, obs.z + obs.widthCm))
                list.add(AnchorPoint(obs.x, 0.0, obs.z + obs.widthCm))
            }
            if (obs.x + obs.lengthCm < vehicle.lengthCm) {
                list.add(AnchorPoint(obs.x + obs.lengthCm, 0.0, 0.0))
            }
        }
        deduplicateAnchors(list)
        return list
    }

    private fun checkSingleUnitProblem(vehicle: VehicleSpec, item: PalletOrderItem, allowRot: Boolean): Pair<String, String>? {
        if (item.weightKg > vehicle.maxPayloadKg + eps) {
            return "SINGLE_OVERWEIGHT" to "Single pallet (${item.weightKg.toInt()} kg) exceeds vehicle payload (${vehicle.maxPayloadKg.toInt()} kg)"
        }
        if (item.heightCm > vehicle.doorHeightCm + eps) {
            return "DOOR_HEIGHT" to "Height (${item.heightCm.toInt()} cm) exceeds rear door opening (${vehicle.doorHeightCm.toInt()} cm)"
        }
        if (item.heightCm > vehicle.heightCm + eps) {
            return "INTERIOR_HEIGHT" to "Height (${item.heightCm.toInt()} cm) exceeds interior height (${vehicle.heightCm.toInt()} cm)"
        }
        val normalOk = item.lengthCm <= vehicle.lengthCm + eps && item.widthCm <= vehicle.widthCm + eps && item.widthCm <= vehicle.doorWidthCm + eps
        val rotOk = allowRot && item.allowRotation90 && item.widthCm <= vehicle.lengthCm + eps && item.lengthCm <= vehicle.widthCm + eps && item.lengthCm <= vehicle.doorWidthCm + eps
        if (!normalOk && !rotOk) {
            return "OVERSIZED" to "Footprint (${item.lengthCm.toInt()}×${item.widthCm.toInt()} cm) exceeds vehicle interior or door width"
        }
        return null
    }

    private fun canFitInEmptyVehicle(vehicle: VehicleSpec, item: PalletOrderItem, allowRot: Boolean): Boolean {
        if (checkSingleUnitProblem(vehicle, item, allowRot) != null) return false
        val res = pack(vehicle, listOf(item.copy(quantity = 1)), PackerOptions(allowStacking = false, allowRotation90 = allowRot), emptyList())
        return res.placedPallets.size == 1
    }

    private fun buildUpgradeRecommendation(
        currentVehicle: VehicleSpec,
        fleet: List<VehicleSpec>,
        orderItems: List<PalletOrderItem>,
        options: PackerOptions,
        unplaced: List<UnplacedPallet>
    ): UpgradeRecommendation {
        val bestUpgrade = fleet
            .filter { it.id != currentVehicle.id }
            .sortedBy { it.totalVolumeM3 }
            .firstOrNull { candidate ->
                val test = pack(candidate, orderItems, options, emptyList())
                test.fitsCompletely && !test.isOverweight
            }

        val hasOversized = unplaced.any { it.reasonCode in setOf("DOOR_HEIGHT", "INTERIOR_HEIGHT", "OVERSIZED", "SINGLE_OVERWEIGHT") }
        val allWeight = unplaced.isNotEmpty() && unplaced.all { it.reasonCode == "OVERWEIGHT" }
        val trucksNeeded = if (hasOversized) 0 else estimateTrucksRequired(currentVehicle, orderItems, options)

        val msg = when {
            hasOversized && bestUpgrade != null ->
                "${unplaced.size} pallet(s) exceed ${currentVehicle.name} door/interior/payload limits — upgrade to ${bestUpgrade.name}."
            hasOversized ->
                "${unplaced.size} pallet(s) exceed ${currentVehicle.name} door, wheel-arch, or single-unit payload limits and cannot be split."
            allWeight && bestUpgrade != null && trucksNeeded > 1 ->
                "Payload limit (${currentVehicle.maxPayloadKg.toInt()} kg) exceeded — upgrade to ${bestUpgrade.name} or split into $trucksNeeded trucks."
            allWeight && bestUpgrade != null ->
                "Payload limit (${currentVehicle.maxPayloadKg.toInt()} kg) exceeded — upgrade to ${bestUpgrade.name}."
            bestUpgrade != null && trucksNeeded > 1 ->
                "${unplaced.size} pallet(s) do not fit in ${currentVehicle.name} — switch to ${bestUpgrade.name} or split into $trucksNeeded trucks."
            bestUpgrade != null ->
                "${unplaced.size} pallet(s) do not fit in ${currentVehicle.name} — switch to ${bestUpgrade.name}."
            trucksNeeded > 1 ->
                "${unplaced.size} pallet(s) do not fit in ${currentVehicle.name} — split shipment into $trucksNeeded trucks."
            else ->
                "${unplaced.size} pallet(s) do not fit in ${currentVehicle.name}."
        }

        return UpgradeRecommendation(bestUpgrade, trucksNeeded, msg, hasOversized)
    }

    private fun estimateTrucksRequired(vehicle: VehicleSpec, orderItems: List<PalletOrderItem>, options: PackerOptions): Int {
        var remaining = orderItems.filter { it.quantity > 0 }
        var trucks = 0
        while (remaining.isNotEmpty() && trucks < 10) {
            val res = pack(vehicle, remaining, options, emptyList())
            if (res.placedPallets.isEmpty()) return 0
            trucks++
            if (res.unplacedPallets.isEmpty()) break
            val grouped = res.unplacedPallets.groupBy { it.templateId }
            remaining = remaining.mapNotNull { orig ->
                val left = grouped[orig.templateId]?.size ?: 0
                if (left > 0) orig.copy(quantity = left) else null
            }
        }
        return trucks
    }

    // ========================================================================
    // COUPLED MANUAL DRAG, SNAPPING, ROTATION & FULL-PLAN VALIDATION
    // ========================================================================

    fun proposeManualMove(
        vehicle: VehicleSpec,
        currentPlaced: List<PlacedPallet>,
        instanceId: String,
        rawX: Double,
        rawY: Double,
        rawZ: Double,
        snapThresholdCm: Double = 8.0,
        clampToVehicleBounds: Boolean = false,
        allowStacking: Boolean = true
    ): ManualMoveOutcome {
        val target = currentPlaced.find { it.instanceId == instanceId }
            ?: return ManualMoveOutcome(
                pallet = PlacedPallet(instanceId, 0, "", "Unknown", rawX, rawY, rawZ, 0.0, 0.0, 0.0, 0.0, false, false, colorHex = 0xFFEF4444),
                updatedPlaced = currentPlaced,
                isValidPlacement = false,
                collidingWithIds = emptyList(),
                validationErrors = listOf("Pallet instance not found"),
                snappedToFloor = false,
                snappedToPalletId = null
            )

        val riders = getSupportedStackIds(currentPlaced, instanceId)
        val movingIds = riders + instanceId
        val stationary = currentPlaced.filter { it.instanceId !in movingIds }

        // Smooth wall-crossing: dragging a pallet past any wall places it cleanly outside with zero warnings
        var adjX = rawX
        var adjZ = rawZ
        val margin = 18.0
        val len = target.lengthCm
        val wid = target.widthCm

        val straddlesRight = adjZ < vehicle.widthCm - eps && adjZ + wid > vehicle.widthCm + eps
        val straddlesLeft = adjZ < -eps && adjZ + wid > eps
        val straddlesRear = adjX < vehicle.lengthCm - eps && adjX + len > vehicle.lengthCm + eps
        val straddlesFront = adjX < -eps && adjX + len > eps

        if (straddlesRight && adjZ + wid / 2.0 > vehicle.widthCm - 12.0) adjZ = vehicle.widthCm + margin
        else if (straddlesLeft && adjZ + wid / 2.0 < 12.0) adjZ = -wid - margin
        if (straddlesRear && adjX + len / 2.0 > vehicle.lengthCm - 12.0) adjX = vehicle.lengthCm + margin
        else if (straddlesFront && adjX + len / 2.0 < 12.0) adjX = -len - margin

        val willBeOutside = (adjX + len <= eps) || (adjX >= vehicle.lengthCm - eps) || (adjZ + wid <= eps) || (adjZ >= vehicle.widthCm - eps)
        val adjY = if (willBeOutside && rawY > eps) 0.0 else rawY

        val snapped = if (snapThresholdCm > 0.0) {
            snapCoordinates(vehicle, stationary, adjX, adjY, adjZ, len, wid, snapThresholdCm, allowStacking)
        } else {
            SnapResult(adjX, max(0.0, adjY), adjZ, abs(adjY) <= eps, null)
        }

        val finalX = if (clampToVehicleBounds) snapped.x.coerceIn(0.0, max(0.0, vehicle.lengthCm - target.lengthCm)) else snapped.x
        val finalY = if (clampToVehicleBounds) snapped.y.coerceIn(0.0, max(0.0, vehicle.heightCm - target.heightCm)) else snapped.y
        val finalZ = if (clampToVehicleBounds) snapped.z.coerceIn(0.0, max(0.0, vehicle.widthCm - target.widthCm)) else snapped.z

        val dx = finalX - target.x
        val dy = finalY - target.y
        val dz = finalZ - target.z

        val updatedPlaced = currentPlaced.map { p ->
            if (p.instanceId in movingIds) p.copy(x = p.x + dx, y = p.y + dy, z = p.z + dz) else p
        }
        val movedTarget = updatedPlaced.first { it.instanceId == instanceId }
        val validation = validatePlanIntegrity(vehicle, updatedPlaced, allowStacking)

        return ManualMoveOutcome(
            pallet = movedTarget,
            updatedPlaced = updatedPlaced,
            isValidPlacement = validation.isValid,
            collidingWithIds = validation.collidingIds,
            validationErrors = validation.errors,
            snappedToFloor = snapped.snappedToFloor,
            snappedToPalletId = snapped.snappedToPalletId
        )
    }

    fun rotatePlacedPallet(
        vehicle: VehicleSpec,
        currentPlaced: List<PlacedPallet>,
        instanceId: String,
        allowStacking: Boolean = true
    ): ManualMoveOutcome? {
        val target = currentPlaced.find { it.instanceId == instanceId } ?: return null
        val rotated = target.copy(
            lengthCm = target.widthCm,
            widthCm = target.lengthCm,
            isRotated = !target.isRotated
        )
        val updatedPlaced = currentPlaced.map { if (it.instanceId == instanceId) rotated else it }
        val validation = validatePlanIntegrity(vehicle, updatedPlaced, allowStacking)

        return ManualMoveOutcome(
            pallet = rotated,
            updatedPlaced = updatedPlaced,
            isValidPlacement = validation.isValid,
            collidingWithIds = validation.collidingIds,
            validationErrors = validation.errors,
            snappedToFloor = abs(rotated.y) <= eps,
            snappedToPalletId = null
        )
    }

    fun validatePlanIntegrity(
        vehicle: VehicleSpec,
        placed: List<PlacedPallet>,
        allowStacking: Boolean = true
    ): PlacementEvaluation {
        val errors = mutableListOf<String>()
        val collidingIds = mutableSetOf<String>()
        val invalidIds = mutableSetOf<String>()

        for (i in placed.indices) {
            val p = placed[i]
            val inside = isPalletInsideVehicle(vehicle, p)
            val outside = isPalletCompletelyOutsideVehicle(vehicle, p)

            if (p.y < -eps) {
                invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} extends below floor")
            }
            if (!inside && !outside) {
                invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} straddles vehicle wall")
            }
            if (inside) {
                if (p.maxY > vehicle.heightCm + eps) {
                    invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} exceeds vehicle roof height (${vehicle.heightCm.toInt()} cm)")
                }
                if (p.heightCm > vehicle.doorHeightCm + eps) {
                    invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} exceeds rear door height (${vehicle.doorHeightCm.toInt()} cm)")
                }
                for (obs in vehicle.obstacles) {
                    if (boxesOverlap3D(p.x, p.y, p.z, p.lengthCm, p.heightCm, p.widthCm, obs.x, obs.y, obs.z, obs.lengthCm, obs.heightCm, obs.widthCm)) {
                        invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} collides with ${obs.label}")
                    }
                }
            }

            for (j in i + 1 until placed.size) {
                val q = placed[j]
                if (boxesOverlap3D(p.x, p.y, p.z, p.lengthCm, p.heightCm, p.widthCm, q.x, q.y, q.z, q.lengthCm, q.heightCm, q.widthCm)) {
                    collidingIds.add(p.instanceId); collidingIds.add(q.instanceId)
                    invalidIds.add(p.instanceId); invalidIds.add(q.instanceId)
                    errors.add("#${p.sequenceNumber} collides with #${q.sequenceNumber} ${q.name}")
                }
            }

            if (p.y > eps) {
                if (!allowStacking) {
                    invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} elevated while stacking disabled")
                }
                val reqArea = p.lengthCm * p.widthCm
                var supported = 0.0
                for (o in placed) {
                    if (o.instanceId == p.instanceId) continue
                    if (abs(o.maxY - p.y) <= eps) {
                        val area = overlapAreaXZ(p, o)
                        if (area > eps) {
                            if (!o.effectiveStackable) {
                                invalidIds.add(p.instanceId)
                                errors.add(if (o.isFragile) "#${o.sequenceNumber} is fragile (top-only)" else "#${o.sequenceNumber} is not stackable")
                            }
                            supported += area
                        }
                    }
                }
                if (supported < reqArea * 0.85) {
                    invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} lacks 85% base support")
                }
            }
        }

        val loads = computeCumulativeLoadsOnTop(placed)
        for (p in placed) {
            val loadAbove = loads[p.instanceId] ?: 0.0
            if (loadAbove > eps) {
                if (!p.effectiveStackable) {
                    invalidIds.add(p.instanceId); errors.add("#${p.sequenceNumber} cannot carry top load")
                } else if (loadAbove > p.maxLoadOnTopKg + eps) {
                    invalidIds.add(p.instanceId)
                    errors.add("#${p.sequenceNumber} overloaded on top (${loadAbove.toInt()} kg > max ${p.maxLoadOnTopKg.toInt()} kg)")
                }
            }
        }

        return PlacementEvaluation(errors.isEmpty(), collidingIds.toList(), invalidIds.toList(), errors.distinct())
    }

    fun recalculatePlan(
        vehicle: VehicleSpec,
        placedPallets: List<PlacedPallet>,
        unplacedPallets: List<UnplacedPallet> = emptyList(),
        existingRecommendation: UpgradeRecommendation? = null,
        allowStacking: Boolean = true
    ): LoadPlanResult {
        val integrity = validatePlanIntegrity(vehicle, placedPallets, allowStacking)
        val tiers = computePalletTiers(placedPallets)
        val enriched = placedPallets.map {
            it.copy(
                tier = tiers[it.instanceId] ?: 1,
                isOutsideVehicle = isPalletCompletelyOutsideVehicle(vehicle, it)
            )
        }
        val loadedPallets = enriched.filter { !it.isOutsideVehicle }

        val usedVolumeM3 = loadedPallets.sumOf { it.volumeM3 }
        val volumePercent = if (vehicle.totalVolumeM3 > 0.0) (usedVolumeM3 / vehicle.totalVolumeM3) * 100.0 else 0.0

        val totalAreaM2 = (vehicle.lengthCm / 100.0) * (vehicle.widthCm / 100.0)
        val floorAreaM2 = min(
            totalAreaM2,
            loadedPallets.filter { it.y <= eps }.sumOf { (it.lengthCm * it.widthCm) / 10_000.0 }
        )
        val usedLdm = floorAreaM2 / 2.4
        val ldmPercent = if (vehicle.totalLoadingMeters > 0.0) (usedLdm / vehicle.totalLoadingMeters) * 100.0 else 0.0
        val occupiedLengthM = (loadedPallets.maxOfOrNull { it.maxX } ?: 0.0) / 100.0

        val totalWeight = loadedPallets.sumOf { it.weightKg }
        val weightPercent = if (vehicle.maxPayloadKg > 0.0) (totalWeight / vehicle.maxPayloadKg) * 100.0 else 0.0

        return LoadPlanResult(
            vehicle = vehicle,
            placedPallets = enriched,
            unplacedPallets = unplacedPallets,
            usedVolumeM3 = usedVolumeM3,
            volumeUtilizationPercent = volumePercent,
            usedLoadingMeters = usedLdm,
            loadingMeterPercent = ldmPercent,
            occupiedLengthM = occupiedLengthM,
            totalWeightKg = totalWeight,
            weightUtilizationPercent = weightPercent,
            isOverweight = totalWeight > vehicle.maxPayloadKg + eps,
            fitsCompletely = unplacedPallets.isEmpty(),
            hasInvalidPlacements = !integrity.isValid,
            invalidPalletIds = integrity.invalidIds,
            placementErrors = integrity.errors,
            upgradeRecommendation = existingRecommendation
        )
    }

    private data class SnapResult(
        val x: Double, val y: Double, val z: Double,
        val snappedToFloor: Boolean, val snappedToPalletId: String?
    )

    data class PlacementEvaluation(
        val isValid: Boolean,
        val collidingIds: List<String>,
        val invalidIds: List<String>,
        val errors: List<String>
    )

    private fun evaluateSingleCandidate(
        vehicle: VehicleSpec,
        existingPlaced: List<PlacedPallet>,
        candidate: PlacedPallet,
        allowStackOnTop: Boolean
    ): PlacementEvaluation {
        val errors = mutableListOf<String>()
        val collidingIds = mutableListOf<String>()

        if (candidate.x < -eps || candidate.z < -eps || candidate.y < -eps) errors.add("Outside front/side/floor")
        if (candidate.maxX > vehicle.lengthCm + eps) errors.add("Past rear door")
        if (candidate.maxZ > vehicle.widthCm + eps) errors.add("Past side wall")
        if (candidate.maxY > vehicle.heightCm + eps) errors.add("Exceeds roof height")
        if (candidate.heightCm > vehicle.doorHeightCm + eps) errors.add("Exceeds rear door opening")
        if (candidate.y > eps && !allowStackOnTop) errors.add("Stacking disabled")

        for (obs in vehicle.obstacles) {
            if (boxesOverlap3D(candidate.x, candidate.y, candidate.z, candidate.lengthCm, candidate.heightCm, candidate.widthCm, obs.x, obs.y, obs.z, obs.lengthCm, obs.heightCm, obs.widthCm)) {
                errors.add("Collides with ${obs.label}")
            }
        }

        for (other in existingPlaced) {
            if (boxesOverlap3D(candidate.x, candidate.y, candidate.z, candidate.lengthCm, candidate.heightCm, candidate.widthCm, other.x, other.y, other.z, other.lengthCm, other.heightCm, other.widthCm)) {
                collidingIds.add(other.instanceId)
                errors.add("Collides with #${other.sequenceNumber}")
            }
        }

        if (candidate.y > eps && errors.isEmpty()) {
            val reqArea = candidate.lengthCm * candidate.widthCm
            var supportedArea = 0.0
            for (other in existingPlaced) {
                if (abs(other.maxY - candidate.y) <= eps) {
                    val area = overlapAreaXZ(candidate, other)
                    if (area > eps) {
                        if (!other.effectiveStackable) errors.add("#${other.sequenceNumber} is not stackable")
                        supportedArea += area
                    }
                }
            }
            if (supportedArea < reqArea * 0.85) errors.add("Insufficient base support")

            if (errors.isEmpty()) {
                val nextList = existingPlaced + candidate
                val loads = computeCumulativeLoadsOnTop(nextList)
                for (p in nextList) {
                    val loadAbove = loads[p.instanceId] ?: 0.0
                    if (loadAbove > eps && (!p.effectiveStackable || loadAbove > p.maxLoadOnTopKg + eps)) {
                        errors.add("Exceeds max stack load on #${p.sequenceNumber}")
                    }
                }
            }
        }

        return PlacementEvaluation(errors.isEmpty(), collidingIds, emptyList(), errors)
    }

    private fun snapCoordinates(
        vehicle: VehicleSpec,
        others: List<PlacedPallet>,
        rawX: Double, rawY: Double, rawZ: Double,
        len: Double, wid: Double,
        snapThresholdCm: Double,
        allowStacking: Boolean
    ): SnapResult {
        var bestX = rawX; var bestY = max(0.0, rawY); var bestZ = rawZ
        var bestDeltaY = snapThresholdCm + 1.0
        var snappedToFloor = false
        var snappedToPalletId: String? = null

        val floorDelta = abs(rawY)
        if (floorDelta <= snapThresholdCm && floorDelta < bestDeltaY) {
            bestDeltaY = floorDelta; bestY = 0.0; snappedToFloor = true
        }

        if (allowStacking) {
            for (other in others) {
                if (!other.effectiveStackable || other.maxLoadOnTopKg <= eps) continue
                if (rawX < other.maxX - eps && rawX + len > other.x + eps && rawZ < other.maxZ - eps && rawZ + wid > other.z + eps) {
                    val d = abs(rawY - other.maxY)
                    if (d <= snapThresholdCm && d < bestDeltaY) {
                        bestDeltaY = d; bestY = other.maxY; snappedToFloor = false; snappedToPalletId = other.instanceId
                    }
                }
            }
        }

        var bestDeltaX = snapThresholdCm + 1.0
        val xCands = buildList {
            add(0.0); add(vehicle.lengthCm - len)
            vehicle.obstacles.forEach { add(it.x + it.lengthCm); add(it.x - len) }
            others.forEach { add(it.maxX); add(it.x - len); add(it.x) }
        }
        for (cx in xCands) {
            val d = abs(rawX - cx)
            if (d <= snapThresholdCm && d < bestDeltaX) { bestDeltaX = d; bestX = cx }
        }

        var bestDeltaZ = snapThresholdCm + 1.0
        val zCands = buildList {
            add(0.0); add(vehicle.widthCm - wid)
            vehicle.obstacles.forEach { add(it.z + it.widthCm); add(it.z - wid) }
            others.forEach { add(it.maxZ); add(it.z - wid); add(it.z) }
        }
        for (cz in zCands) {
            val d = abs(rawZ - cz)
            if (d <= snapThresholdCm && d < bestDeltaZ) { bestDeltaZ = d; bestZ = cz }
        }

        return SnapResult(bestX, bestY, bestZ, snappedToFloor, snappedToPalletId)
    }

    private fun deduplicateAnchors(anchors: MutableList<AnchorPoint>) {
        val unique = mutableListOf<AnchorPoint>()
        for (pt in anchors) {
            if (unique.none { abs(it.x - pt.x) < 0.1 && abs(it.y - pt.y) < 0.1 && abs(it.z - pt.z) < 0.1 }) {
                unique.add(pt)
            }
        }
        anchors.clear()
        anchors.addAll(unique)
    }
}
