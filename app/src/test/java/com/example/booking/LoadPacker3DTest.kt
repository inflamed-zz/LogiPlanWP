package com.example.booking

import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.VehicleSpec
import com.example.booking.domain.packing.AxleLoadCalculator
import com.example.booking.domain.packing.LoadPacker3D
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LoadPacker3DTest {

    private val packer = LoadPacker3D()

    private val van = VehicleSpec("van", "Delivery Van (Sprinter)", 326.0, 178.0, 194.0, 1150.0)
    private val stdTrailer = VehicleSpec("std", "Standard Semi-Trailer (13.6m)", 1360.0, 248.0, 270.0, 24000.0)
    private val megaTrailer = VehicleSpec("mega", "Mega Trailer (3.0m)", 1360.0, 248.0, 300.0, 24000.0)

    @Test
    fun stackablePallets_stackVerticallyWithinHeightAndWeightLimits() {
        val items = listOf(
            PalletOrderItem(
                templateId = "eu",
                name = "EU Pallet",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 120.0,
                weightKg = 400.0,
                quantity = 4,
                isStackable = true,
                maxLoadOnTopKg = 600.0
            )
        )
        val result = packer.pack(stdTrailer, items)
        assertTrue(result.fitsCompletely)
        assertEquals(4, result.placedPallets.size)
        assertTrue(result.placedPallets.any { it.y > 100.0 })
        assertFalse(result.isOverweight)
    }

    @Test
    fun fragileTopOnlyPallets_neverHaveCargoPlacedOnTop() {
        val items = listOf(
            PalletOrderItem(
                templateId = "base",
                name = "Sturdy Base",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 100.0,
                weightKg = 500.0,
                quantity = 2,
                isStackable = true,
                isFragile = false,
                maxLoadOnTopKg = 800.0
            ),
            PalletOrderItem(
                templateId = "fragile",
                name = "Fragile Glass",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 100.0,
                weightKg = 150.0,
                quantity = 2,
                isStackable = false,
                isFragile = true
            )
        )
        val result = packer.pack(stdTrailer, items)
        assertTrue(result.fitsCompletely)
        val fragiles = result.placedPallets.filter { it.isFragile }
        assertEquals(2, fragiles.size)
        // Verify nothing sits on top of any fragile pallet
        for (f in fragiles) {
            val anythingAbove = result.placedPallets.any { other ->
                other.instanceId != f.instanceId &&
                    other.y >= f.maxY - 0.1 &&
                    other.x < f.maxX && other.maxX > f.x &&
                    other.z < f.maxZ && other.maxZ > f.z
            }
            assertFalse("No cargo may be placed on top of a fragile pallet", anythingAbove)
        }
    }

    @Test
    fun overflowSuggestsVehicleUpgradeToMegaTrailer() {
        // Tall 285cm pallets cannot fit in Standard Trailer (270cm) but fit in Mega Trailer (300cm)
        val tallItems = listOf(
            PalletOrderItem(
                templateId = "tall",
                name = "Tall Machinery",
                lengthCm = 120.0,
                widthCm = 100.0,
                heightCm = 285.0,
                weightKg = 700.0,
                quantity = 3,
                isStackable = false
            )
        )
        val result = packer.pack(
            vehicle = stdTrailer,
            orderItems = tallItems,
            options = PackerOptions(),
            fleetForUpgradeSuggestions = listOf(van, stdTrailer, megaTrailer)
        )
        assertFalse(result.fitsCompletely)
        assertEquals(3, result.unplacedPallets.size)
        assertNotNull(result.upgradeRecommendation)
        assertEquals("mega", result.upgradeRecommendation?.recommendedVehicle?.id)
    }

    @Test
    fun manualMoveDetectsCollisionAndSnapsToFloor() {
        val items = listOf(
            PalletOrderItem(
                templateId = "p",
                name = "Pallet",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 100.0,
                weightKg = 300.0,
                quantity = 2,
                isStackable = false
            )
        )
        val plan = packer.pack(stdTrailer, items)
        assertEquals(2, plan.placedPallets.size)
        val first = plan.placedPallets[0]
        val second = plan.placedPallets[1]

        // Moving second pallet directly onto first should flag collision
        val collisionOutcome = packer.proposeManualMove(
            vehicle = stdTrailer,
            currentPlaced = plan.placedPallets,
            instanceId = second.instanceId,
            rawX = first.x,
            rawY = 2.0,
            rawZ = first.z,
            snapThresholdCm = 8.0
        )
        assertFalse(collisionOutcome.isValidPlacement)
        assertTrue(collisionOutcome.snappedToFloor)
        assertTrue(collisionOutcome.collidingWithIds.contains(first.instanceId))

        // Axle load calculation works cleanly
        val axle = AxleLoadCalculator.calculate(stdTrailer, plan.placedPallets)
        assertEquals(600.0, axle.totalWeightKg, 0.1)
    }
}
