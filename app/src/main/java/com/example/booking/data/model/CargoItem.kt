package com.example.booking.data.model

data class CargoItem(
    val id: String,
    val templateId: String? = null,
    val name: String,
    val lengthCm: Float,
    val widthCm: Float,
    val heightCm: Float,
    val weightKg: Float,
    val quantity: Int = 1,
    val isStackable: Boolean = true,
    val isFragile: Boolean = false,
    val maxStackWeightKg: Float = 1000f,
    val colorHex: String = "#3B82F6"
) {
    val totalVolumeM3: Float
        get() = (lengthCm * widthCm * heightCm * quantity) / 1_000_000f

    val totalWeightKg: Float
        get() = weightKg * quantity
}
