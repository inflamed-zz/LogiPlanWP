package com.example.booking

import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.VehicleObstacle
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

    private val van = VehicleSpec(
        id = "van", name = "Delivery Van (Sprinter)",
        lengthCm = 326.0, widthCm = 178.0, heightCm = 194.0, maxPayloadKg = 1150.0,
        doorHeightCm = 184.0, doorWidthCm = 156.0,
        obstacles = listOf(
            VehicleObstacle("wl", "Left Wheel Arch", 165.0, 0.0, 0.0, 92.0, 34.0, 21.5),
            VehicleObstacle("wr", "Right Wheel Arch", 165.0, 0.0, 156.5, 92.0, 34.0, 21.5)
        )
    )
    private val container20 = VehicleSpec(
        id = "c20", name = "20-ft Container",
        lengthCm = 589.0, widthCm = 235.0, heightCm = 239.0, maxPayloadKg = 28200.0,
        doorHeightCm = 228.0, doorWidthCm = 234.0, hasAxles = false
    )
    private val stdTrailer = VehicleSpec(
        id = "std", name = "Standard Semi-Trailer (13.6m)",
        lengthCm = 1360.0, widthCm = 248.0, heightCm = 270.0, maxPayloadKg = 24000.0,
        doorHeightCm = 265.0, doorWidthCm = 244.0,
        frontAxleLabel = "Kingpin", rearAxleLabel = "Rear Tridem",
        frontAxlePosCm = 160.0, rearAxlePosCm = 930.0,
        frontAxleMaxKg = 12000.0, rearAxleMaxKg = 24000.0
    )
    private val megaTrailer = VehicleSpec(
        id = "mega", name = "Mega Trailer (3.0m)",
        lengthCm = 1360.0, widthCm = 248.0, heightCm = 300.0, maxPayloadKg = 24000.0,
        doorHeightCm = 295.0, doorWidthCm = 244.0
    )

    @Test
    fun threeTierStack_rejectsWhenBottomPalletCumulativeLoadExceedsMax() {
        // Each pallet is 400 kg with maxLoadOnTopKg = 500 kg.
        // Tier 1 + Tier 2 = 400 kg on Tier 1 (OK <= 500).
        // Tier 3 would put 800 kg on Tier 1 (> 500) -> MUST NOT stack 3 high!
        val tightBox = VehicleSpec("box", "Tight", 120.0, 80.0, 300.0, 5000.0)
        val items = listOf(
            PalletOrderItem("p", "StackBox", 120.0, 80.0, 90.0, 400.0, 3, isStackable = true, maxLoadOnTopKg = 500.0)
        )
        val result = packer.pack(tightBox, items)
        assertEquals(2, result.placedPallets.size)
        assertEquals(1, result.unplacedPallets.size)
    }

    @Test
    fun containerDoorHeight_blocksCargoTallerThan228cm() {
        // 232 cm fits inside 239 cm container roof, but CANNOT enter the 228 cm rear door!
        val items = listOf(
            PalletOrderItem("tall", "Tall Crate", 120.0, 100.0, 232.0, 500.0, 1, isStackable = false)
        )
        val result = packer.pack(container20, items, fleetForUpgradeSuggestions = listOf(container20, stdTrailer))
        assertFalse(result.fitsCompletely)
        assertEquals(1, result.unplacedPallets.size)
        assertEquals("DOOR_HEIGHT", result.unplacedPallets[0].reasonCode)
        // Must NOT recommend splitting into multiple 20ft containers!
        assertEquals(0, result.upgradeRecommendation?.trucksRequired)
    }

    @Test
    fun sprinterWheelArches_preventSideBySideEurPalletsOverArches() {
        // Place 3 EUR pallets (120x80) in Sprinter: none may overlap the wheel arches (X:165..257, Z:0..21.5 & 156.5..178)
        val items = listOf(
            PalletOrderItem("eu", "EUR", 120.0, 80.0, 100.0, 200.0, 4, isStackable = false)
        )
        val result = packer.pack(van, items)
        assertFalse("Placed pallets must never collide with Sprinter wheel arches", result.hasInvalidPlacements)
        for (p in result.placedPallets) {
            for (obs in van.obstacles) {
                val overlap = p.x < obs.x + obs.lengthCm - 0.05 && p.maxX > obs.x + 0.05 &&
                    p.y < obs.y + obs.heightCm - 0.05 && p.maxY > obs.y + 0.05 &&
                    p.z < obs.z + obs.widthCm - 0.05 && p.maxZ > obs.z + 0.05
                assertFalse("Pallet #${p.sequenceNumber} overlapped ${obs.label}", overlap)
            }
        }
    }

    @Test
    fun coupledStackDrag_movesStackedPalletTogetherWithBase() {
        val items = listOf(
            PalletOrderItem("p", "Stackable", 120.0, 80.0, 100.0, 300.0, 2, isStackable = true, maxLoadOnTopKg = 600.0)
        )
        val tightStart = packer.pack(VehicleSpec("v", "V", 400.0, 80.0, 250.0, 5000.0), items)
        assertEquals(2, tightStart.placedPallets.size)
        val base = tightStart.placedPallets.first { it.y < 1.0 }
        val top = tightStart.placedPallets.first { it.y > 50.0 }

        // Move base by +150 cm along X: top MUST move with it!
        val mv = packer.proposeManualMove(tightStart.vehicle, tightStart.placedPallets, base.instanceId, base.x + 150.0, 0.0, 0.0)
        assertTrue(mv.isValidPlacement)
        val movedTop = mv.updatedPlaced.first { it.instanceId == top.instanceId }
        assertEquals(base.x + 150.0, movedTop.x, 0.5)
        assertEquals(top.y, movedTop.y, 0.5)
    }

    @Test
    fun overflowSuggestsVehicleUpgradeToMegaTrailer() {
        val tallItems = listOf(
            PalletOrderItem("tall", "Tall Machinery", 120.0, 100.0, 285.0, 700.0, 3, isStackable = false)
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
        assertEquals(0, result.upgradeRecommendation?.trucksRequired)
    }

    @Test
    fun realAxleMomentCalculation_computesKingpinAndTridemExactly() {
        // Place a 10,000 kg pallet centered exactly at X = 545 cm (exact midpoint between Kingpin 160 cm and Tridem 930 cm)
        // Moment equilibrium must yield exactly 5,000 kg Kingpin and 5,000 kg Tridem!
        val pallet = com.example.booking.data.model.PlacedPallet(
            instanceId = "m1", sequenceNumber = 1, templateId = "t", name = "Load",
            x = 495.0, y = 0.0, z = 74.0, lengthCm = 100.0, widthCm = 100.0, heightCm = 100.0,
            weightKg = 10000.0, isRotated = false, isStackable = false, colorHex = 0xFF38BDF8
        )
        val axle = AxleLoadCalculator.calculate(stdTrailer, listOf(pallet))
        assertEquals(5000.0, axle.frontAxleKg, 1.0)
        assertEquals(5000.0, axle.rearAxleKg, 1.0)
    }

    @Test
    fun draggingPalletOutsideTruck_isValidWithZeroWarningsAndExcludedFromTruckWeight() {
        val items = listOf(
            PalletOrderItem("p", "EUR", 120.0, 80.0, 100.0, 500.0, 2, isStackable = false)
        )
        val plan = packer.pack(stdTrailer, items)
        assertEquals(1000.0, plan.totalWeightKg, 0.1)
        val first = plan.placedPallets[0]

        // Pull first pallet completely outside the right wall (Z = 300 > 248)
        val mv = packer.proposeManualMove(stdTrailer, plan.placedPallets, first.instanceId, first.x, 0.0, 300.0)
        assertTrue("Dragging pallet outside truck must produce zero warnings: ${mv.validationErrors}", mv.isValidPlacement)
        val updated = packer.recalculatePlan(stdTrailer, mv.updatedPlaced)
        assertFalse(updated.hasInvalidPlacements)
        assertEquals(500.0, updated.totalWeightKg, 0.1)
        assertTrue(updated.placedPallets.first { it.instanceId == first.instanceId }.isOutsideVehicle)
    }
}
