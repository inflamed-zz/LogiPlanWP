package com.example.booking.data.repository

import com.example.booking.data.local.PalletTemplateDao
import com.example.booking.data.local.PalletTemplateEntity
import com.example.booking.data.local.ShipmentOrderDao
import com.example.booking.data.local.ShipmentOrderEntity
import com.example.booking.data.local.TransportPlannerDatabase
import com.example.booking.data.local.VehicleProfileDao
import com.example.booking.data.local.VehicleProfileEntity
import com.example.booking.data.model.ShipmentOrder
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.util.UUID

class LogisticsRepository(
    private val vehicleDao: VehicleProfileDao,
    private val palletDao: PalletTemplateDao,
    private val orderDao: ShipmentOrderDao
) {
    val vehicles: Flow<List<VehicleProfileEntity>> = vehicleDao.observeAllVehicles()
    val savedPalletTemplates: Flow<List<PalletTemplateEntity>> = palletDao.observeSavedTemplates()
    val savedOrders: Flow<List<ShipmentOrder>> = orderDao.observeAllOrders().map { list ->
        list.map { it.toModel() }
    }

    suspend fun ensureSeeded() {
        if (vehicleDao.countVehicles() == 0) {
            vehicleDao.insertAllIfAbsent(TransportPlannerDatabase.defaultFleetPresets())
        }
        if (palletDao.countTemplates() == 0) {
            palletDao.insertAllIfAbsent(TransportPlannerDatabase.defaultPalletTemplates())
        }
    }

    suspend fun saveOrUpdateVehicle(
        id: String? = null,
        name: String,
        category: String = "Custom",
        lengthCm: Double,
        widthCm: Double,
        heightCm: Double,
        maxPayloadKg: Double,
        isCustomPreset: Boolean = true
    ): VehicleProfileEntity {
        val entity = VehicleProfileEntity(
            id = id ?: UUID.randomUUID().toString(),
            name = name.trim(),
            category = category.trim(),
            lengthCm = lengthCm,
            widthCm = widthCm,
            heightCm = heightCm,
            maxPayloadKg = maxPayloadKg,
            isCustomPreset = isCustomPreset,
            updatedAtMillis = System.currentTimeMillis()
        )
        vehicleDao.upsertVehicle(entity)
        return entity
    }

    suspend fun deleteVehicle(id: String) {
        vehicleDao.deleteVehicleById(id)
    }

    suspend fun saveOrUpdatePalletTemplate(
        id: String? = null,
        name: String,
        customerOrNotes: String = "",
        lengthCm: Double,
        widthCm: Double,
        heightCm: Double,
        weightKg: Double,
        defaultQuantity: Int = 1,
        isStackable: Boolean = true,
        isFragile: Boolean = false,
        canBeStackedOnTop: Boolean = true,
        maxLoadOnTopKg: Double = 1000.0,
        allowRotation90: Boolean = true,
        colorHex: Long = 0xFF3B82F6
    ): PalletTemplateEntity {
        val entity = PalletTemplateEntity(
            id = id ?: UUID.randomUUID().toString(),
            name = name.trim(),
            customerOrNotes = customerOrNotes.trim(),
            lengthCm = lengthCm,
            widthCm = widthCm,
            heightCm = heightCm,
            weightKg = weightKg,
            defaultQuantity = defaultQuantity.coerceAtLeast(1),
            isStackable = isStackable && !isFragile,
            isFragile = isFragile,
            canBeStackedOnTop = canBeStackedOnTop,
            maxLoadOnTopKg = if (isStackable && !isFragile) maxLoadOnTopKg else 0.0,
            allowRotation90 = allowRotation90,
            colorHex = colorHex,
            isSavedTemplate = true,
            updatedAtMillis = System.currentTimeMillis()
        )
        palletDao.upsertTemplate(entity)
        return entity
    }

    suspend fun deletePalletTemplate(id: String) {
        palletDao.deleteTemplateById(id)
    }

    suspend fun saveShipmentOrder(order: ShipmentOrder) {
        orderDao.upsertOrder(
            ShipmentOrderEntity(
                id = order.id,
                orderNumber = order.orderNumber,
                clientName = order.clientName,
                vehicleId = order.vehicleId,
                vehicleName = order.vehicleName,
                totalVolumeM3 = order.totalVolumeM3,
                totalWeightKg = order.totalWeightKg,
                palletCount = order.palletCount,
                isOverweight = order.isOverweight,
                isOverflow = order.isOverflow,
                itemsJson = order.itemsJson,
                createdAt = order.createdAt
            )
        )
    }

    suspend fun deleteShipmentOrder(id: String) {
        orderDao.deleteOrderById(id)
    }
}
