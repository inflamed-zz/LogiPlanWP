package com.example.booking.data.model

data class ShipmentOrder(
    val id: String,
    val orderNumber: String,
    val clientName: String,
    val vehicleId: String,
    val vehicleName: String,
    val totalVolumeM3: Float,
    val totalWeightKg: Float,
    val palletCount: Int,
    val isOverweight: Boolean,
    val isOverflow: Boolean,
    val itemsJson: String,
    val createdAt: Long = System.currentTimeMillis()
)
