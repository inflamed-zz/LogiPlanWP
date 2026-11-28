package com.example.booking.domain.packing

import com.example.booking.data.model.PlacedPallet
import com.example.booking.data.model.VehicleSpec

data class AxleLoadAnalysis(
    val totalWeightKg: Double,
    val centerOfGravityXCm: Double,
    val centerOfGravityPercent: Double, // 0% = front wall, 100% = rear door
    val frontAxleKg: Double,
    val rearAxleKg: Double,
    val frontAxlePercent: Double,
    val rearAxlePercent: Double,
    val isAxleBalanced: Boolean,
    val warningMessage: String? = null
)

object AxleLoadCalculator {

    fun calculate(vehicle: VehicleSpec, placedPallets: List<PlacedPallet>): AxleLoadAnalysis {
        if (placedPallets.isEmpty()) {
            return AxleLoadAnalysis(
                totalWeightKg = 0.0,
                centerOfGravityXCm = vehicle.lengthCm / 2.0,
                centerOfGravityPercent = 50.0,
                frontAxleKg = 0.0,
                rearAxleKg = 0.0,
                frontAxlePercent = 50.0,
                rearAxlePercent = 50.0,
                isAxleBalanced = true
            )
        }

        val totalWeight = placedPallets.sumOf { it.weightKg }
        var weightedXSum = 0.0

        for (pallet in placedPallets) {
            val centerPalletX = pallet.x + (pallet.lengthCm / 2.0)
            weightedXSum += pallet.weightKg * centerPalletX
        }

        val cogX = if (totalWeight > 0) weightedXSum / totalWeight else vehicle.lengthCm / 2.0
        val cogPercent = (cogX / vehicle.lengthCm) * 100.0

        // Kingpin/Front axle at ~15% length, Rear axle group at ~80% length
        val frontAxleRatio = (1.0 - (cogX / vehicle.lengthCm)).coerceIn(0.2, 0.8)
        val rearAxleRatio = 1.0 - frontAxleRatio

        val frontKg = totalWeight * frontAxleRatio
        val rearKg = totalWeight * rearAxleRatio

        val isBalanced = cogPercent in 35.0..65.0
        val warning = when {
            cogPercent < 35.0 -> "Heavy front load! Check front axle weight limit."
            cogPercent > 65.0 -> "Heavy rear load! Risk of trailer instability / fish-tailing."
            else -> null
        }

        return AxleLoadAnalysis(
            totalWeightKg = totalWeight,
            centerOfGravityXCm = cogX,
            centerOfGravityPercent = cogPercent,
            frontAxleKg = frontKg,
            rearAxleKg = rearKg,
            frontAxlePercent = frontAxleRatio * 100.0,
            rearAxlePercent = rearAxleRatio * 100.0,
            isAxleBalanced = isBalanced,
            warningMessage = warning
        )
    }
}
