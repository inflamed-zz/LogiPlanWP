package com.example.booking.data.model

data class VehicleObstacle(
    val id: String,
    val label: String,
    val x: Double,
    val y: Double,
    val z: Double,
    val lengthCm: Double,
    val heightCm: Double,
    val widthCm: Double
)

data class VehicleSpec(
    val id: String,
    val name: String,
    val lengthCm: Double,      // Internal length (X: 0 -> lengthCm)
    val widthCm: Double,       // Internal width  (Z: 0 -> widthCm)
    val heightCm: Double,      // Internal height (Y: 0 -> heightCm)
    val maxPayloadKg: Double,  // Max cargo weight (kg)
    val doorHeightCm: Double = heightCm,
    val doorWidthCm: Double = widthCm,
    val hasAxles: Boolean = true,
    val frontAxleLabel: String = "Front Axle",
    val rearAxleLabel: String = "Rear Axle",
    val frontAxlePosCm: Double = lengthCm * 0.12,
    val rearAxlePosCm: Double = lengthCm * 0.72,
    val frontAxleMaxKg: Double = maxPayloadKg * 0.55,
    val rearAxleMaxKg: Double = maxPayloadKg * 0.85,
    val obstacles: List<VehicleObstacle> = emptyList()
) {
    val totalVolumeM3: Double
        get() = (lengthCm * widthCm * heightCm) / 1_000_000.0

    /** Standard European Loading Meters capacity based on 2.40 m reference width. */
    val totalLoadingMeters: Double
        get() = ((lengthCm / 100.0) * (widthCm / 100.0)) / 2.4
}

data class PackerOptions(
    val allowStacking: Boolean = true,
    val allowRotation90: Boolean = true,
    val enableSnapping: Boolean = true
)

data class PalletOrderItem(
    val templateId: String,
    val name: String,
    val lengthCm: Double,
    val widthCm: Double,
    val heightCm: Double,
    val weightKg: Double,
    val quantity: Int,
    val isStackable: Boolean,
    val isFragile: Boolean = false,
    val canBeStackedOnTop: Boolean = true,
    val maxLoadOnTopKg: Double = 1000.0,
    val allowRotation90: Boolean = true,
    val colorHex: Long = 0xFF3B82F6
) {
    val effectiveStackable: Boolean
        get() = isStackable && !isFragile
}

data class PlacedPallet(
    val instanceId: String,
    val sequenceNumber: Int,
    val templateId: String,
    val name: String,
    val x: Double,
    val y: Double,
    val z: Double,
    val lengthCm: Double,
    val widthCm: Double,
    val heightCm: Double,
    val weightKg: Double,
    val isRotated: Boolean,
    val isStackable: Boolean,
    val isFragile: Boolean = false,
    val canBeStackedOnTop: Boolean = true,
    val maxLoadOnTopKg: Double = 1000.0,
    val colorHex: Long,
    val tier: Int = 1,
    val isOutsideVehicle: Boolean = false
) {
    val maxX: Double get() = x + lengthCm
    val maxY: Double get() = y + heightCm
    val maxZ: Double get() = z + widthCm
    val volumeM3: Double get() = (lengthCm * widthCm * heightCm) / 1_000_000.0
    val effectiveStackable: Boolean get() = isStackable && !isFragile
}

data class UnplacedPallet(
    val templateId: String,
    val name: String,
    val lengthCm: Double,
    val widthCm: Double,
    val heightCm: Double,
    val weightKg: Double,
    val reason: String,
    val colorHex: Long,
    val reasonCode: String = "NO_SPACE"
)

data class UpgradeRecommendation(
    val recommendedVehicle: VehicleSpec?,
    val trucksRequired: Int,
    val message: String,
    val hasOversizedUnit: Boolean = false
)

data class LoadPlanResult(
    val vehicle: VehicleSpec,
    val placedPallets: List<PlacedPallet>,
    val unplacedPallets: List<UnplacedPallet>,
    val usedVolumeM3: Double,
    val volumeUtilizationPercent: Double,
    val usedLoadingMeters: Double,
    val loadingMeterPercent: Double,
    val occupiedLengthM: Double = 0.0,
    val totalWeightKg: Double,
    val weightUtilizationPercent: Double,
    val isOverweight: Boolean,
    val fitsCompletely: Boolean,
    val hasInvalidPlacements: Boolean = false,
    val invalidPalletIds: List<String> = emptyList(),
    val placementErrors: List<String> = emptyList(),
    val upgradeRecommendation: UpgradeRecommendation? = null
)

data class ManualMoveOutcome(
    val pallet: PlacedPallet,
    val updatedPlaced: List<PlacedPallet> = emptyList(),
    val isValidPlacement: Boolean,
    val collidingWithIds: List<String>,
    val validationErrors: List<String>,
    val snappedToFloor: Boolean,
    val snappedToPalletId: String?
)
