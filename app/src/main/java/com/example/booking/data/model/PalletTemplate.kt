package com.example.booking.data.model

data class PalletTemplate(
    val id: String,
    val name: String,
    val lengthCm: Float,
    val widthCm: Float,
    val heightCm: Float,
    val weightKg: Float,
    val isStackable: Boolean = true,
    val maxStackWeightKg: Float = 0f,
    val colorHex: String = "#4285F4"
)
