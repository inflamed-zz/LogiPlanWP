package com.example.booking.data.model

data class VehicleSpec(
    val id: String,
    val name: String,
    val lengthCm: Double,      // Internal length (X: 0 -> lengthCm)
    val widthCm: Double,       // Internal width  (Z: 0 -> widthCm)
    val heightCm: Double,      // Internal height (Y: 0 -> heightCm)
    val maxPayloadKg: Double   // Max cargo weight (kg)
) {
    val totalVolumeM3: Double
        get() = (lengthCm * widthCm * heightCm) / 1_000_000.0

    val totalLoadingMeters: Double
        get() = lengthCm / 100.0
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
    /** Effective stackability: fragile items can never carry cargo on top. */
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
    val colorHex: Long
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
    val colorHex: Long
)

data class UpgradeRecommendation(
    val recommendedVehicle: VehicleSpec?,
    val trucksRequired: Int,
    val message: String
)

data class LoadPlanResult(
    val vehicle: VehicleSpec,
    val placedPallets: List<PlacedPallet>,
    val unplacedPallets: List<UnplacedPallet>,
    val usedVolumeM3: Double,
    val volumeUtilizationPercent: Double,
    val usedLoadingMeters: Double,
    val loadingMeterPercent: Double,
    val totalWeightKg: Double,
    val weightUtilizationPercent: Double,
    val isOverweight: Boolean,
    val fitsCompletely: Boolean,
    val upgradeRecommendation: UpgradeRecommendation? = null
)

data class ManualMoveOutcome(
    val pallet: PlacedPallet,
    val isValidPlacement: Boolean,
    val collidingWithIds: List<String>,
    val validationErrors: List<String>,
    val snappedToFloor: Boolean,
    val snappedToPalletId: String?
)
