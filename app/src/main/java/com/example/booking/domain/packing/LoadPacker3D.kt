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

    private val eps = 0.05 // 0.5mm floating-point tolerance

    /**
     * Automatic 3D bin-packing heuristic using Extreme Point (Anchor) generation
     * from front-bottom-left (0, 0, 0).
     *
     * Respects stackability, fragile (top-only), max stack load, 90° rotation,
     * vehicle interior boundaries, and vehicle max payload weight.
     */
    fun pack(
        vehicle: VehicleSpec,
        orderItems: List<PalletOrderItem>,
        options: PackerOptions = PackerOptions(),
        fleetForUpgradeSuggestions: List<VehicleSpec> = emptyList()
    ): LoadPlanResult {
        val units = mutableListOf<IndividualUnit>()
        orderItems.forEach { item ->
            repeat(item.quantity.coerceAtLeast(0)) { index ->
                units.add(
                    IndividualUnit(
                        instanceId = "${item.templateId}_${index + 1}",
                        template = item
                    )
                )
            }
        }

        // Priority: sturdy stackable bases first, heaviest & widest base first,
        // fragile/top-only items last so they naturally stack atop sturdy bases.
        val sortedUnits = units.sortedWith(
            compareByDescending<IndividualUnit> { it.template.effectiveStackable }
                .thenBy { it.template.isFragile }
                .thenByDescending { it.template.weightKg }
                .thenByDescending { it.template.lengthCm * it.template.widthCm }
                .thenByDescending { it.template.heightCm }
        )

        val placed = mutableListOf<PlacedPallet>()
        val unplaced = mutableListOf<UnplacedPallet>()
        val anchorPoints = mutableListOf(AnchorPoint(0.0, 0.0, 0.0))

        var currentTotalWeight = 0.0
        var sequenceCounter = 1

        for (unit in sortedUnits) {
            val item = unit.template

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
                        colorHex = item.colorHex
                    )
                )
                continue
            }

            // For fragile top-only items, try elevated stack anchors first before consuming floor space
            val orderedAnchors = if (item.isFragile && options.allowStacking) {
                anchorPoints.sortedWith(
                    compareByDescending<AnchorPoint> { it.y > eps }
                        .thenBy { it.x }
                        .thenBy { it.y }
                        .thenBy { it.z }
                )
            } else {
                anchorPoints.sortedWith(
                    compareBy<AnchorPoint> { it.x }
                        .thenBy { it.y }
                        .thenBy { it.z }
                )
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
                    val check = evaluatePlacement(
                        vehicle = vehicle,
                        existingPlaced = placed,
                        movingInstanceId = null,
                        x = anchor.x,
                        y = anchor.y,
                        z = anchor.z,
                        len = effLen,
                        wid = effWid,
                        hei = item.heightCm,
                        weight = item.weightKg,
                        canBeStackedOnTop = item.canBeStackedOnTop && options.allowStacking
                    )

                    if (check.isValid) {
                        bestPlacement = PlacedPallet(
                            instanceId = unit.instanceId,
                            sequenceNumber = sequenceCounter++,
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
                            maxLoadOnTopKg = if (item.effectiveStackable) item.maxLoadOnTopKg else 0.0,
                            colorHex = item.colorHex
                        )
                        break@anchorLoop
                    }
                }
            }

            if (bestPlacement != null) {
                placed.add(bestPlacement)
                currentTotalWeight += bestPlacement.weightKg

                if (bestPlacement.maxZ < vehicle.widthCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.x, bestPlacement.y, bestPlacement.maxZ))
                    if (bestPlacement.y > eps) {
                        anchorPoints.add(AnchorPoint(bestPlacement.x, 0.0, bestPlacement.maxZ))
                    }
                }
                if (bestPlacement.maxX < vehicle.lengthCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.maxX, bestPlacement.y, bestPlacement.z))
                    if (bestPlacement.y > eps) {
                        anchorPoints.add(AnchorPoint(bestPlacement.maxX, 0.0, bestPlacement.z))
                    }
                    // Also allow starting a new row at z = 0 behind this pallet
                    anchorPoints.add(AnchorPoint(bestPlacement.maxX, 0.0, 0.0))
                }
                if (options.allowStacking && bestPlacement.effectiveStackable && bestPlacement.maxY < vehicle.heightCm) {
                    anchorPoints.add(AnchorPoint(bestPlacement.x, bestPlacement.maxY, bestPlacement.z))
                }

                deduplicateAnchors(anchorPoints)
            } else {
                val fitsDimensionsNormally =
                    item.heightCm <= vehicle.heightCm + eps &&
                        ((item.lengthCm <= vehicle.lengthCm + eps && item.widthCm <= vehicle.widthCm + eps) ||
                            (options.allowRotation90 && item.allowRotation90 &&
                                item.widthCm <= vehicle.lengthCm + eps && item.lengthCm <= vehicle.widthCm + eps))

                val reason = if (!fitsDimensionsNormally) {
                    "Dimensions (${item.lengthCm.toInt()}×${item.widthCm.toInt()}×${item.heightCm.toInt()} cm) exceed vehicle interior"
                } else {
                    "No remaining floor or stackable space available"
                }

                unplaced.add(
                    UnplacedPallet(
                        templateId = item.templateId,
                        name = item.name,
                        lengthCm = item.lengthCm,
                        widthCm = item.widthCm,
                        heightCm = item.heightCm,
                        weightKg = item.weightKg,
                        reason = reason,
                        colorHex = item.colorHex
                    )
                )
            }
        }

        val baseResult = recalculatePlan(vehicle, placed, unplaced)
        val recommendation = if ((!baseResult.fitsCompletely || baseResult.isOverweight) && fleetForUpgradeSuggestions.isNotEmpty()) {
            buildUpgradeRecommendation(vehicle, fleetForUpgradeSuggestions, orderItems, options, unplaced.size)
        } else {
            null
        }
        return baseResult.copy(upgradeRecommendation = recommendation)
    }

    private fun buildUpgradeRecommendation(
        currentVehicle: VehicleSpec,
        fleet: List<VehicleSpec>,
        orderItems: List<PalletOrderItem>,
        options: PackerOptions,
        unplacedCount: Int
    ): UpgradeRecommendation {
        // Find smallest-volume alternative vehicle in fleet that fits everything completely without overweight
        val bestUpgrade = fleet
            .filter { it.id != currentVehicle.id }
            .sortedBy { it.totalVolumeM3 }
            .firstOrNull { candidate ->
                val test = pack(candidate, orderItems, options, emptyList())
                test.fitsCompletely && !test.isOverweight
            }

        // Estimate how many vehicles of the current type would be needed
        val trucksNeeded = estimateTrucksRequired(currentVehicle, orderItems, options)

        val msg = when {
            bestUpgrade != null && trucksNeeded > 1 ->
                "$unplacedCount pallet(s) do not fit in ${currentVehicle.name} — switch to ${bestUpgrade.name} or split into $trucksNeeded trucks."
            bestUpgrade != null ->
                "$unplacedCount pallet(s) do not fit in ${currentVehicle.name} — switch to ${bestUpgrade.name}."
            trucksNeeded > 1 ->
                "$unplacedCount pallet(s) do not fit in ${currentVehicle.name} — split shipment into $trucksNeeded trucks."
            else ->
                "$unplacedCount pallet(s) exceed ${currentVehicle.name} interior dimensions or payload limit."
        }

        return UpgradeRecommendation(
            recommendedVehicle = bestUpgrade,
            trucksRequired = trucksNeeded,
            message = msg
        )
    }

    private fun estimateTrucksRequired(
        vehicle: VehicleSpec,
        orderItems: List<PalletOrderItem>,
        options: PackerOptions
    ): Int {
        var remaining = orderItems.filter { it.quantity > 0 }
        var trucks = 0
        while (remaining.isNotEmpty() && trucks < 10) {
            val result = pack(vehicle, remaining, options, emptyList())
            if (result.placedPallets.isEmpty()) {
                return max(trucks, 1)
            }
            trucks++
            if (result.unplacedPallets.isEmpty()) break
            // Rebuild remaining items from unplaced list
            val grouped = result.unplacedPallets.groupBy { it.templateId }
            remaining = remaining.mapNotNull { orig ->
                val left = grouped[orig.templateId]?.size ?: 0
                if (left > 0) orig.copy(quantity = left) else null
            }
        }
        return max(trucks, 1)
    }

    // ========================================================================
    // MANUAL MOUSE / TOUCH DRAG, SNAPPING & ROTATION HELPERS
    // ========================================================================

    fun proposeManualMove(
        vehicle: VehicleSpec,
        currentPlaced: List<PlacedPallet>,
        instanceId: String,
        rawX: Double,
        rawY: Double,
        rawZ: Double,
        snapThresholdCm: Double = 8.0,
        clampToVehicleBounds: Boolean = false
    ): ManualMoveOutcome {
        val target = currentPlaced.find { it.instanceId == instanceId }
            ?: return ManualMoveOutcome(
                pallet = PlacedPallet(
                    instanceId = instanceId,
                    sequenceNumber = 0,
                    templateId = "",
                    name = "Unknown",
                    x = rawX, y = rawY, z = rawZ,
                    lengthCm = 0.0, widthCm = 0.0, heightCm = 0.0, weightKg = 0.0,
                    isRotated = false, isStackable = false, colorHex = 0xFFEF4444
                ),
                isValidPlacement = false,
                collidingWithIds = emptyList(),
                validationErrors = listOf("Pallet instance not found"),
                snappedToFloor = false,
                snappedToPalletId = null
            )

        val others = currentPlaced.filter { it.instanceId != instanceId }

        val snapped = if (snapThresholdCm > 0.0) {
            snapCoordinates(
                vehicle = vehicle,
                others = others,
                rawX = rawX,
                rawY = rawY,
                rawZ = rawZ,
                len = target.lengthCm,
                wid = target.widthCm,
                hei = target.heightCm,
                snapThresholdCm = snapThresholdCm
            )
        } else {
            SnapResult(rawX, max(0.0, rawY), rawZ, abs(rawY) <= eps, null)
        }

        val finalX = if (clampToVehicleBounds) {
            snapped.x.coerceIn(0.0, max(0.0, vehicle.lengthCm - target.lengthCm))
        } else snapped.x

        val finalY = if (clampToVehicleBounds) {
            snapped.y.coerceIn(0.0, max(0.0, vehicle.heightCm - target.heightCm))
        } else snapped.y

        val finalZ = if (clampToVehicleBounds) {
            snapped.z.coerceIn(0.0, max(0.0, vehicle.widthCm - target.widthCm))
        } else snapped.z

        val movedPallet = target.copy(x = finalX, y = finalY, z = finalZ)

        val eval = evaluatePlacement(
            vehicle = vehicle,
            existingPlaced = currentPlaced,
            movingInstanceId = instanceId,
            x = finalX,
            y = finalY,
            z = finalZ,
            len = movedPallet.lengthCm,
            wid = movedPallet.widthCm,
            hei = movedPallet.heightCm,
            weight = movedPallet.weightKg,
            canBeStackedOnTop = movedPallet.canBeStackedOnTop
        )

        return ManualMoveOutcome(
            pallet = movedPallet,
            isValidPlacement = eval.isValid,
            collidingWithIds = eval.collidingIds,
            validationErrors = eval.errors,
            snappedToFloor = snapped.snappedToFloor,
            snappedToPalletId = snapped.snappedToPalletId
        )
    }

    fun rotatePlacedPallet(
        vehicle: VehicleSpec,
        currentPlaced: List<PlacedPallet>,
        instanceId: String
    ): ManualMoveOutcome? {
        val target = currentPlaced.find { it.instanceId == instanceId } ?: return null
        val rotatedPallet = target.copy(
            lengthCm = target.widthCm,
            widthCm = target.lengthCm,
            isRotated = !target.isRotated
        )

        val eval = evaluatePlacement(
            vehicle = vehicle,
            existingPlaced = currentPlaced,
            movingInstanceId = instanceId,
            x = rotatedPallet.x,
            y = rotatedPallet.y,
            z = rotatedPallet.z,
            len = rotatedPallet.lengthCm,
            wid = rotatedPallet.widthCm,
            hei = rotatedPallet.heightCm,
            weight = rotatedPallet.weightKg,
            canBeStackedOnTop = rotatedPallet.canBeStackedOnTop
        )

        return ManualMoveOutcome(
            pallet = rotatedPallet,
            isValidPlacement = eval.isValid,
            collidingWithIds = eval.collidingIds,
            validationErrors = eval.errors,
            snappedToFloor = abs(rotatedPallet.y) <= eps,
            snappedToPalletId = null
        )
    }

    fun recalculatePlan(
        vehicle: VehicleSpec,
        placedPallets: List<PlacedPallet>,
        unplacedPallets: List<UnplacedPallet> = emptyList(),
        existingRecommendation: UpgradeRecommendation? = null
    ): LoadPlanResult {
        val usedVolumeM3 = placedPallets.sumOf { it.volumeM3 }
        val volumePercent = if (vehicle.totalVolumeM3 > 0.0) {
            (usedVolumeM3 / vehicle.totalVolumeM3) * 100.0
        } else 0.0

        val maxOccupiedLengthCm = placedPallets.maxOfOrNull { it.maxX } ?: 0.0
        val usedLdm = maxOccupiedLengthCm / 100.0
        val ldmPercent = if (vehicle.totalLoadingMeters > 0.0) {
            (usedLdm / vehicle.totalLoadingMeters) * 100.0
        } else 0.0

        val totalWeight = placedPallets.sumOf { it.weightKg }
        val weightPercent = if (vehicle.maxPayloadKg > 0.0) {
            (totalWeight / vehicle.maxPayloadKg) * 100.0
        } else 0.0

        return LoadPlanResult(
            vehicle = vehicle,
            placedPallets = placedPallets,
            unplacedPallets = unplacedPallets,
            usedVolumeM3 = usedVolumeM3,
            volumeUtilizationPercent = volumePercent,
            usedLoadingMeters = usedLdm,
            loadingMeterPercent = ldmPercent,
            totalWeightKg = totalWeight,
            weightUtilizationPercent = weightPercent,
            isOverweight = totalWeight > vehicle.maxPayloadKg + eps,
            fitsCompletely = unplacedPallets.isEmpty(),
            upgradeRecommendation = existingRecommendation
        )
    }

    private data class SnapResult(
        val x: Double,
        val y: Double,
        val z: Double,
        val snappedToFloor: Boolean,
        val snappedToPalletId: String?
    )

    private data class PlacementEvaluation(
        val isValid: Boolean,
        val collidingIds: List<String>,
        val errors: List<String>
    )

    private fun snapCoordinates(
        vehicle: VehicleSpec,
        others: List<PlacedPallet>,
        rawX: Double,
        rawY: Double,
        rawZ: Double,
        len: Double,
        wid: Double,
        hei: Double,
        snapThresholdCm: Double
    ): SnapResult {
        var bestX = rawX
        var bestY = rawY
        var bestZ = rawZ
        var bestDeltaY = snapThresholdCm + 1.0
        var snappedToFloor = false
        var snappedToPalletId: String? = null

        val floorDelta = abs(rawY - 0.0)
        if (floorDelta <= snapThresholdCm && floorDelta < bestDeltaY) {
            bestDeltaY = floorDelta
            bestY = 0.0
            snappedToFloor = true
            snappedToPalletId = null
        }

        for (other in others) {
            if (!other.effectiveStackable) continue
            val overlapsX = (rawX < other.maxX - eps) && (rawX + len > other.x + eps)
            val overlapsZ = (rawZ < other.maxZ - eps) && (rawZ + wid > other.z + eps)
            if (overlapsX && overlapsZ) {
                val topDelta = abs(rawY - other.maxY)
                if (topDelta <= snapThresholdCm && topDelta < bestDeltaY) {
                    bestDeltaY = topDelta
                    bestY = other.maxY
                    snappedToFloor = false
                    snappedToPalletId = other.instanceId
                }
            }
        }

        var bestDeltaX = snapThresholdCm + 1.0
        val xCandidates = buildList {
            add(0.0)
            add(vehicle.lengthCm - len)
            for (other in others) {
                add(other.maxX)
                add(other.x - len)
                add(other.x)
            }
        }
        for (candX in xCandidates) {
            val d = abs(rawX - candX)
            if (d <= snapThresholdCm && d < bestDeltaX) {
                bestDeltaX = d
                bestX = candX
            }
        }

        var bestDeltaZ = snapThresholdCm + 1.0
        val zCandidates = buildList {
            add(0.0)
            add(vehicle.widthCm - wid)
            for (other in others) {
                add(other.maxZ)
                add(other.z - wid)
                add(other.z)
            }
        }
        for (candZ in zCandidates) {
            val d = abs(rawZ - candZ)
            if (d <= snapThresholdCm && d < bestDeltaZ) {
                bestDeltaZ = d
                bestZ = candZ
            }
        }

        return SnapResult(
            x = bestX,
            y = bestY,
            z = bestZ,
            snappedToFloor = snappedToFloor,
            snappedToPalletId = snappedToPalletId
        )
    }

    private fun evaluatePlacement(
        vehicle: VehicleSpec,
        existingPlaced: List<PlacedPallet>,
        movingInstanceId: String?,
        x: Double,
        y: Double,
        z: Double,
        len: Double,
        wid: Double,
        hei: Double,
        weight: Double,
        canBeStackedOnTop: Boolean
    ): PlacementEvaluation {
        val errors = mutableListOf<String>()
        val collidingIds = mutableListOf<String>()
        val others = existingPlaced.filter { it.instanceId != movingInstanceId }

        if (x < -eps || z < -eps || y < -eps) {
            errors.add("Pallet extends outside front/side/floor boundary")
        }
        if (x + len > vehicle.lengthCm + eps) {
            errors.add("Pallet extends past rear of vehicle")
        }
        if (z + wid > vehicle.widthCm + eps) {
            errors.add("Pallet extends past side wall")
        }
        if (y + hei > vehicle.heightCm + eps) {
            errors.add("Pallet exceeds vehicle roof height (${vehicle.heightCm.toInt()} cm)")
        }

        if (y > eps && !canBeStackedOnTop) {
            errors.add("Item cannot be stacked on top of other cargo")
        }

        for (other in others) {
            val overlapX = (x < other.maxX - eps) && (x + len > other.x + eps)
            val overlapY = (y < other.maxY - eps) && (y + hei > other.y + eps)
            val overlapZ = (z < other.maxZ - eps) && (z + wid > other.z + eps)

            if (overlapX && overlapY && overlapZ) {
                collidingIds.add(other.instanceId)
                errors.add("Collides with #${other.sequenceNumber} ${other.name}")
            }
        }

        if (y > eps) {
            val requiredBaseArea = len * wid
            var supportedArea = 0.0

            for (other in others) {
                if (abs(other.maxY - y) <= eps) {
                    val overlapStartX = max(x, other.x)
                    val overlapEndX = min(x + len, other.maxX)
                    val overlapStartZ = max(z, other.z)
                    val overlapEndZ = min(z + wid, other.maxZ)

                    if (overlapEndX > overlapStartX + eps && overlapEndZ > overlapStartZ + eps) {
                        if (!other.effectiveStackable) {
                            errors.add(
                                if (other.isFragile) "#${other.sequenceNumber} ${other.name} is fragile (top-only)"
                                else "#${other.sequenceNumber} ${other.name} is not stackable"
                            )
                        } else {
                            val currentAboveWeight = calculateWeightDirectlyAbove(
                                basePallet = other,
                                allPlaced = existingPlaced,
                                ignoreInstanceId = movingInstanceId
                            )
                            if (currentAboveWeight + weight > other.maxLoadOnTopKg + eps) {
                                errors.add(
                                    "Exceeds max stack load (${other.maxLoadOnTopKg.toInt()} kg) on #${other.sequenceNumber} ${other.name}"
                                )
                            }
                        }

                        supportedArea += (overlapEndX - overlapStartX) * (overlapEndZ - overlapStartZ)
                    }
                }
            }

            if (supportedArea < requiredBaseArea * 0.85) {
                errors.add("Insufficient base support (needs at least 85% contact)")
            }
        }

        return PlacementEvaluation(
            isValid = errors.isEmpty(),
            collidingIds = collidingIds,
            errors = errors
        )
    }

    private fun calculateWeightDirectlyAbove(
        basePallet: PlacedPallet,
        allPlaced: List<PlacedPallet>,
        ignoreInstanceId: String?
    ): Double {
        var total = 0.0
        for (p in allPlaced) {
            if (p.instanceId == ignoreInstanceId) continue
            if (p.y >= basePallet.maxY - eps) {
                val overlapX = (p.x < basePallet.maxX - eps) && (p.maxX > basePallet.x + eps)
                val overlapZ = (p.z < basePallet.maxZ - eps) && (p.maxZ > basePallet.z + eps)
                if (overlapX && overlapZ) {
                    total += p.weightKg
                }
            }
        }
        return total
    }

    private fun deduplicateAnchors(anchors: MutableList<AnchorPoint>) {
        val unique = mutableListOf<AnchorPoint>()
        for (pt in anchors) {
            val exists = unique.any {
                abs(it.x - pt.x) < 0.1 &&
                    abs(it.y - pt.y) < 0.1 &&
                    abs(it.z - pt.z) < 0.1
            }
            if (!exists) unique.add(pt)
        }
        anchors.clear()
        anchors.addAll(unique)
    }
}
