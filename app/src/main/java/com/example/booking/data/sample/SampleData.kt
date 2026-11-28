package com.example.booking.data.sample

import com.example.booking.data.model.Property
import com.example.booking.data.model.PropertyCategory

object SampleData {
    val sampleProperties = listOf(
        Property(
            id = "p1",
            name = "Azure Horizon Luxury Resort",
            location = "Santorini, Greece",
            category = PropertyCategory.HOTEL,
            pricePerNight = 320.0,
            rating = 4.9,
            reviewCount = 248,
            description = "Experience breathtaking caldera sunsets from private infinity pools. Featuring world-class dining, spa treatments, and signature Mediterranean hospitality.",
            amenities = listOf("Infinity Pool", "Ocean View", "Free Breakfast", "Spa & Wellness", "WiFi", "Air Conditioning"),
            maxGuests = 4,
            accentColorHex = "#1E88E5"
        ),
        Property(
            id = "p2",
            name = "Pine Crest Alpine Chalet",
            location = "Zermatt, Switzerland",
            category = PropertyCategory.CABIN,
            pricePerNight = 275.0,
            rating = 4.8,
            reviewCount = 189,
            description = "Charming timber chalet nestled in the Alps with direct ski-in/ski-out access, cozy fireplace, private hot tub, and stunning Matterhorn views.",
            amenities = listOf("Fireplace", "Hot Tub", "Ski Storage", "Mountain View", "Sauna", "WiFi"),
            maxGuests = 6,
            accentColorHex = "#2E7D32"
        ),
        Property(
            id = "p3",
            name = "Villa Serenity Palms",
            location = "Bali, Indonesia",
            category = PropertyCategory.VILLA,
            pricePerNight = 410.0,
            rating = 4.95,
            reviewCount = 312,
            description = "Modern tropical sanctuary surrounded by lush rice terraces. Includes private chef service, open-air living pavilion, and eco-luxury design.",
            amenities = listOf("Private Chef", "Private Pool", "Garden", "Kitchen", "Airport Transfer", "WiFi"),
            maxGuests = 8,
            accentColorHex = "#00897B"
        ),
        Property(
            id = "p4",
            name = "Metropolitan Skyline Penthouse",
            location = "Tokyo, Japan",
            category = PropertyCategory.APARTMENT,
            pricePerNight = 290.0,
            rating = 4.75,
            reviewCount = 145,
            description = "Ultra-modern high-rise apartment in central Shibuya with panoramic city skyline views, minimalist Japanese decor, and smart home automation.",
            amenities = listOf("City View", "Smart Home", "Gym Access", "Kitchen", "High-speed WiFi", "Workstation"),
            maxGuests = 3,
            accentColorHex = "#8E24AA"
        ),
        Property(
            id = "p5",
            name = "The Grand Heritage Hotel",
            location = "Edinburgh, Scotland",
            category = PropertyCategory.HOTEL,
            pricePerNight = 210.0,
            rating = 4.65,
            reviewCount = 520,
            description = "Historic 19th-century landmark hotel located on the Royal Mile. Offers Victorian elegance, Michelin-starred dining, and traditional high tea.",
            amenities = listOf("Restaurant", "Bar & Lounge", "Concierge", "Historic Charm", "Room Service", "Elevator"),
            maxGuests = 2,
            accentColorHex = "#D81B60"
        ),
        Property(
            id = "p6",
            name = "Whispering Pines Log Cabin",
            location = "Aspen, Colorado",
            category = PropertyCategory.CABIN,
            pricePerNight = 240.0,
            rating = 4.88,
            reviewCount = 98,
            description = "Secluded mountain getaway with rustic log interior, outdoor firepit, wrap-around deck, and scenic hiking trails right outside your door.",
            amenities = listOf("Outdoor Firepit", "Pet Friendly", "Deck", "BBQ Grill", "Free Parking", "WiFi"),
            maxGuests = 5,
            accentColorHex = "#F57C00"
        ),
        Property(
            id = "p7",
            name = "Oceanfront Amalfi Villa",
            location = "Amalfi Coast, Italy",
            category = PropertyCategory.VILLA,
            pricePerNight = 480.0,
            rating = 4.92,
            reviewCount = 210,
            description = "Cliffside Mediterranean retreat featuring terraced lemon groves, direct sea access, marble bathrooms, and alfresco dining space.",
            amenities = listOf("Sea Access", "Terrace", "Ocean View", "Wine Cellar", "Air Conditioning", "Kitchen"),
            maxGuests = 6,
            accentColorHex = "#0288D1"
        ),
        Property(
            id = "p8",
            name = "SoHo Design Loft",
            location = "New York City, USA",
            category = PropertyCategory.APARTMENT,
            pricePerNight = 350.0,
            rating = 4.7,
            reviewCount = 176,
            description = "Stylish industrial-chic loft with high ceilings, exposed brick walls, original artwork, and proximity to trendy boutiques and cafes.",
            amenities = listOf("Art Decor", "Kitchen", "Washer/Dryer", "Elevator Access", "City Location", "WiFi"),
            maxGuests = 4,
            accentColorHex = "#43A047"
        )
    )
}
