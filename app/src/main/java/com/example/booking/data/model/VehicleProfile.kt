package com.example.booking.data.model

data class VehicleProfile(
    val id: String,
    val name: String,
    val category: String,
    val internalLengthCm: Float,
    val internalWidthCm: Float,
    val internalHeightCm: Float,
    val maxPayloadKg: Float,
    val isPreset: Boolean = true
) {
    val totalVolumeM3: Float
        get() = (internalLengthCm * internalWidthCm * internalHeightCm) / 1_000_000f

    val maxLdm: Float
        get() = internalLengthCm / 100f
}
