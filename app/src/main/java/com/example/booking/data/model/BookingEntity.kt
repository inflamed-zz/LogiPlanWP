package com.example.booking.data.model

import androidx.room.Entity
import androidx.room.PrimaryKey

enum class BookingStatus {
    UPCOMING,
    COMPLETED,
    CANCELLED
}

@Entity(tableName = "bookings")
data class BookingEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Long = 0,
    val bookingReference: String,
    val propertyId: String,
    val propertyName: String,
    val propertyCategory: String,
    val location: String,
    val checkInDate: String,
    val checkOutDate: String,
    val numberOfNights: Int,
    val guests: Int,
    val totalPrice: Double,
    val status: BookingStatus = BookingStatus.UPCOMING,
    val notes: String = "",
    val createdAt: Long = System.currentTimeMillis()
)
