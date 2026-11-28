package com.example.booking.data.model

enum class PropertyCategory(val displayName: String) {
    ALL("All"),
    HOTEL("Hotels"),
    CABIN("Cabins"),
    VILLA("Villas"),
    APARTMENT("Apartments")
}

data class Property(
    val id: String,
    val name: String,
    val location: String,
    val category: PropertyCategory,
    val pricePerNight: Double,
    val rating: Double,
    val reviewCount: Int,
    val description: String,
    val amenities: List<String>,
    val maxGuests: Int,
    val accentColorHex: String,
    val imageUrl: String = ""
)
