package com.example.booking.domain.packing

import com.example.booking.data.model.PlacedPallet
import com.example.booking.data.model.VehicleSpec
import kotlin.math.abs
import kotlin.math.max

data class AxleLoadAnalysis(
    val hasAxles: Boolean = true,
    val frontAxleLabel: String = "Front Axle",
    val rearAxleLabel: String = "Rear Axle",
    val totalWeightKg: Double,
    val centerOfGravityXCm: Double,
    val centerOfGravityPercent: Double,
    val lateralOffsetPercent: Double = 0.0,
    val frontAxleKg: Double,
    val rearAxleKg: Double,
    val frontAxlePercent: Double,
    val rearAxlePercent: Double,
    val isAxleBalanced: Boolean,
    val isAxleOverloaded: Boolean = false,
    val warningMessage: String? = null
)

object AxleLoadCalculator {

    private const val EPS = 0.05

    /**
     * Real static-moment equilibrium (ΣM = 0) based on vehicle wheelbase / kingpin positions.
     * For ISO shipping containers (hasAxles == false), reports longitudinal & lateral CoG balance.
     */
    fun calculate(vehicle: VehicleSpec, placedPallets: List<PlacedPallet>): AxleLoadAnalysis {
        if (placedPallets.isEmpty()) {
            return AxleLoadAnalysis(
                hasAxles = vehicle.hasAxles,
                frontAxleLabel = vehicle.frontAxleLabel,
                rearAxleLabel = vehicle.rearAxleLabel,
                totalWeightKg = 0.0,
                centerOfGravityXCm = vehicle.lengthCm / 2.0,
                centerOfGravityPercent = 50.0,
                lateralOffsetPercent = 0.0,
                frontAxleKg = 0.0,
                rearAxleKg = 0.0,
                frontAxlePercent = 50.0,
                rearAxlePercent = 50.0,
                isAxleBalanced = true,
                isAxleOverloaded = false
            )
        }

        val totalWeight = placedPallets.sumOf { it.weightKg }
        var weightedX = 0.0
        var weightedZ = 0.0
        for (p in placedPallets) {
            weightedX += p.weightKg * (p.x + p.lengthCm / 2.0)
            weightedZ += p.weightKg * (p.z + p.widthCm / 2.0)
        }

        val cogX = if (totalWeight > 0) weightedX / totalWeight else vehicle.lengthCm / 2.0
        val cogZ = if (totalWeight > 0) weightedZ / totalWeight else vehicle.widthCm / 2.0
        val cogPercent = (cogX / vehicle.lengthCm) * 100.0
        val lateralOffsetPct = ((cogZ - vehicle.widthCm / 2.0) / vehicle.widthCm) * 100.0

        if (!vehicle.hasAxles) {
            val warnings = mutableListOf<String>()
            if (cogPercent < 40.0) warnings.add("Front-heavy container CoG (< 40% length).")
            else if (cogPercent > 60.0) warnings.add("Rear-heavy container CoG (> 60% length).")
            if (abs(lateralOffsetPct) > 10.0) warnings.add("Lateral CoG off-center (${"%.0f".format(abs(lateralOffsetPct))}%).")

            return AxleLoadAnalysis(
                hasAxles = false,
                frontAxleLabel = "Front Half",
                rearAxleLabel = "Rear Half",
                totalWeightKg = totalWeight,
                centerOfGravityXCm = cogX,
                centerOfGravityPercent = cogPercent,
                lateralOffsetPercent = lateralOffsetPct,
                frontAxleKg = 0.0,
                rearAxleKg = 0.0,
                frontAxlePercent = 100.0 - cogPercent,
                rearAxlePercent = cogPercent,
                isAxleBalanced = warnings.isEmpty(),
                isAxleOverloaded = false,
                warningMessage = warnings.joinToString(" ").ifBlank { null }
            )
        }

        val wheelbase = max(10.0, vehicle.rearAxlePosCm - vehicle.frontAxlePosCm)
        val rearKg = totalWeight * ((cogX - vehicle.frontAxlePosCm) / wheelbase)
        val frontKg = totalWeight - rearKg

        val frontPct = if (totalWeight > 0) (frontKg / totalWeight) * 100.0 else 50.0
        val rearPct = if (totalWeight > 0) (rearKg / totalWeight) * 100.0 else 50.0

        val warnings = mutableListOf<String>()
        var overloaded = false

        if (frontKg < -EPS) {
            overloaded = true
            warnings.add("Negative ${vehicle.frontAxleLabel} load (${frontKg.toInt()} kg) — tipping/hitch lift risk!")
        } else if (vehicle.frontAxleMaxKg > 0 && frontKg > vehicle.frontAxleMaxKg + EPS) {
            overloaded = true
            warnings.add("${vehicle.frontAxleLabel} cargo share (${frontKg.toInt()} kg) exceeds limit (${vehicle.frontAxleMaxKg.toInt()} kg).")
        }

        if (rearKg < -EPS) {
            overloaded = true
            warnings.add("Negative ${vehicle.rearAxleLabel} load — front tipping risk!")
        } else if (vehicle.rearAxleMaxKg > 0 && rearKg > vehicle.rearAxleMaxKg + EPS) {
            overloaded = true
            warnings.add("${vehicle.rearAxleLabel} cargo share (${rearKg.toInt()} kg) exceeds limit (${vehicle.rearAxleMaxKg.toInt()} kg).")
        }

        if (abs(lateralOffsetPct) > 12.0) {
            warnings.add("Lateral CoG off-center (${"%.0f".format(abs(lateralOffsetPct))}%).")
        }

        return AxleLoadAnalysis(
            hasAxles = true,
            frontAxleLabel = vehicle.frontAxleLabel,
            rearAxleLabel = vehicle.rearAxleLabel,
            totalWeightKg = totalWeight,
            centerOfGravityXCm = cogX,
            centerOfGravityPercent = cogPercent,
            lateralOffsetPercent = lateralOffsetPct,
            frontAxleKg = frontKg,
            rearAxleKg = rearKg,
            frontAxlePercent = frontPct,
            rearAxlePercent = rearPct,
            isAxleBalanced = !overloaded && warnings.isEmpty(),
            isAxleOverloaded = overloaded,
            warningMessage = warnings.joinToString(" ").ifBlank { null }
        )
    }
}
