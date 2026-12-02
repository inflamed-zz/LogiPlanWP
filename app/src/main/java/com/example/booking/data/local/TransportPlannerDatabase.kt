package com.example.booking.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import com.example.booking.data.model.ShipmentOrder
import com.example.booking.data.model.VehicleObstacle
import com.example.booking.data.model.VehicleSpec
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import java.util.UUID

// ============================================================================
// 1. ROOM ENTITIES
// ============================================================================

@Entity(tableName = "vehicle_profiles")
data class VehicleProfileEntity(
    @PrimaryKey
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val category: String,
    val lengthCm: Double,
    val widthCm: Double,
    val heightCm: Double,
    val maxPayloadKg: Double,
    val isCustomPreset: Boolean = false,
    val updatedAtMillis: Long = System.currentTimeMillis()
) {
    fun toVehicleSpec(): VehicleSpec {
        val isContainer = category.contains("Container", ignoreCase = true)
        return when (id) {
            "preset_car_trailer" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 174.0, doorWidthCm = 146.0,
                hasAxles = true, frontAxleLabel = "Tow Hitch", rearAxleLabel = "Trailer Axle",
                frontAxlePosCm = -110.0, rearAxlePosCm = 165.0, frontAxleMaxKg = 75.0, rearAxleMaxKg = 750.0
            )
            "preset_van" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 184.0, doorWidthCm = 156.0,
                hasAxles = true, frontAxleLabel = "Front Axle", rearAxleLabel = "Rear Axle",
                frontAxlePosCm = -130.0, rearAxlePosCm = 236.0, frontAxleMaxKg = 1650.0, rearAxleMaxKg = 2250.0,
                obstacles = listOf(
                    VehicleObstacle("wheel_arch_left", "Left Wheel Arch", 165.0, 0.0, 0.0, 92.0, 34.0, 21.5),
                    VehicleObstacle("wheel_arch_right", "Right Wheel Arch", 165.0, 0.0, 156.5, 92.0, 34.0, 21.5)
                )
            )
            "preset_20ft_container", "preset_40ft_std" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 228.0, doorWidthCm = 234.0, hasAxles = false
            )
            "preset_40ft_hc" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 258.0, doorWidthCm = 234.0, hasAxles = false
            )
            "preset_box_truck" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 230.0, doorWidthCm = 240.0,
                hasAxles = true, frontAxlePosCm = -45.0, rearAxlePosCm = 385.0,
                frontAxleMaxKg = 3200.0, rearAxleMaxKg = 5200.0
            )
            "preset_std_trailer" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 265.0, doorWidthCm = 244.0,
                hasAxles = true, frontAxleLabel = "Kingpin", rearAxleLabel = "Rear Tridem",
                frontAxlePosCm = 160.0, rearAxlePosCm = 930.0, frontAxleMaxKg = 12000.0, rearAxleMaxKg = 24000.0
            )
            "preset_mega_trailer" -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, doorHeightCm = 295.0, doorWidthCm = 244.0,
                hasAxles = true, frontAxleLabel = "Kingpin", rearAxleLabel = "Rear Tridem",
                frontAxlePosCm = 160.0, rearAxlePosCm = 930.0, frontAxleMaxKg = 12000.0, rearAxleMaxKg = 24000.0
            )
            else -> VehicleSpec(
                id = id, name = name, lengthCm = lengthCm, widthCm = widthCm, heightCm = heightCm,
                maxPayloadKg = maxPayloadKg, hasAxles = !isContainer
            )
        }
    }
}

@Entity(tableName = "pallet_templates")
data class PalletTemplateEntity(
    @PrimaryKey
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val customerOrNotes: String = "",
    val lengthCm: Double,
    val widthCm: Double,
    val heightCm: Double,
    val weightKg: Double,
    val defaultQuantity: Int = 1,
    val isStackable: Boolean = true,
    val isFragile: Boolean = false,
    val canBeStackedOnTop: Boolean = true,
    val maxLoadOnTopKg: Double = 1000.0,
    val allowRotation90: Boolean = true,
    val colorHex: Long = 0xFF3B82F6,
    val isSavedTemplate: Boolean = true,
    val updatedAtMillis: Long = System.currentTimeMillis()
)

@Entity(tableName = "shipment_orders")
data class ShipmentOrderEntity(
    @PrimaryKey
    val id: String = UUID.randomUUID().toString(),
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
) {
    fun toModel(): ShipmentOrder = ShipmentOrder(
        id = id,
        orderNumber = orderNumber,
        clientName = clientName,
        vehicleId = vehicleId,
        vehicleName = vehicleName,
        totalVolumeM3 = totalVolumeM3,
        totalWeightKg = totalWeightKg,
        palletCount = palletCount,
        isOverweight = isOverweight,
        isOverflow = isOverflow,
        itemsJson = itemsJson,
        createdAt = createdAt
    )
}

// ============================================================================
// 2. DATA ACCESS OBJECTS (DAOs)
// ============================================================================

@Dao
interface VehicleProfileDao {

    @Query("SELECT * FROM vehicle_profiles ORDER BY isCustomPreset ASC, lengthCm ASC, heightCm ASC")
    fun observeAllVehicles(): Flow<List<VehicleProfileEntity>>

    @Query("SELECT COUNT(*) FROM vehicle_profiles")
    suspend fun countVehicles(): Int

    @Query("SELECT * FROM vehicle_profiles WHERE id = :id LIMIT 1")
    suspend fun getVehicleById(id: String): VehicleProfileEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertVehicle(vehicle: VehicleProfileEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAllIfAbsent(vehicles: List<VehicleProfileEntity>)

    @Query("DELETE FROM vehicle_profiles WHERE id = :id")
    suspend fun deleteVehicleById(id: String)
}

@Dao
interface PalletTemplateDao {

    @Query("SELECT * FROM pallet_templates WHERE isSavedTemplate = 1 ORDER BY updatedAtMillis DESC, name ASC")
    fun observeSavedTemplates(): Flow<List<PalletTemplateEntity>>

    @Query("SELECT COUNT(*) FROM pallet_templates")
    suspend fun countTemplates(): Int

    @Query("SELECT * FROM pallet_templates WHERE name LIKE '%' || :query || '%' OR customerOrNotes LIKE '%' || :query || '%' ORDER BY name ASC")
    fun searchTemplates(query: String): Flow<List<PalletTemplateEntity>>

    @Query("SELECT * FROM pallet_templates WHERE id = :id LIMIT 1")
    suspend fun getTemplateById(id: String): PalletTemplateEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTemplate(template: PalletTemplateEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAllIfAbsent(templates: List<PalletTemplateEntity>)

    @Query("DELETE FROM pallet_templates WHERE id = :id")
    suspend fun deleteTemplateById(id: String)
}

@Dao
interface ShipmentOrderDao {

    @Query("SELECT * FROM shipment_orders ORDER BY createdAt DESC")
    fun observeAllOrders(): Flow<List<ShipmentOrderEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertOrder(order: ShipmentOrderEntity)

    @Query("DELETE FROM shipment_orders WHERE id = :id")
    suspend fun deleteOrderById(id: String)
}

// ============================================================================
// 3. ROOM DATABASE & DEFAULT FLEET + TEMPLATE SEEDER
// ============================================================================

@Database(
    entities = [
        VehicleProfileEntity::class,
        PalletTemplateEntity::class,
        ShipmentOrderEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class TransportPlannerDatabase : RoomDatabase() {

    abstract fun vehicleProfileDao(): VehicleProfileDao
    abstract fun palletTemplateDao(): PalletTemplateDao
    abstract fun shipmentOrderDao(): ShipmentOrderDao

    companion object {
        @Volatile
        private var INSTANCE: TransportPlannerDatabase? = null

        fun getInstance(context: Context): TransportPlannerDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    TransportPlannerDatabase::class.java,
                    "transport_load_planner.db"
                )
                    .fallbackToDestructiveMigration(dropAllTables = true)
                    .addCallback(object : Callback() {
                        override fun onCreate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                            super.onCreate(db)
                            CoroutineScope(Dispatchers.IO).launch {
                                val instance = getInstance(context)
                                instance.vehicleProfileDao().insertAllIfAbsent(defaultFleetPresets())
                                instance.palletTemplateDao().insertAllIfAbsent(defaultPalletTemplates())
                            }
                        }
                    })
                    .build()
                    .also { INSTANCE = it }
            }
        }

        fun defaultFleetPresets(): List<VehicleProfileEntity> = listOf(
            VehicleProfileEntity(
                id = "preset_car_trailer",
                name = "Car with Box Trailer",
                category = "Car + Trailer",
                lengthCm = 300.0,
                widthCm = 150.0,
                heightCm = 180.0,
                maxPayloadKg = 650.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_van",
                name = "Delivery Van (Sprinter L2H2)",
                category = "Van",
                lengthCm = 326.0,
                widthCm = 178.0,
                heightCm = 194.0,
                maxPayloadKg = 1150.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_20ft_container",
                name = "20-ft Shipping Container",
                category = "Container",
                lengthCm = 589.0,
                widthCm = 235.0,
                heightCm = 239.0,
                maxPayloadKg = 28200.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_box_truck",
                name = "Rigid Box Truck (7.5t)",
                category = "Rigid Truck",
                lengthCm = 610.0,
                widthCm = 245.0,
                heightCm = 235.0,
                maxPayloadKg = 3200.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_40ft_std",
                name = "40-ft Standard Container",
                category = "Container",
                lengthCm = 1203.0,
                widthCm = 235.0,
                heightCm = 239.0,
                maxPayloadKg = 26680.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_40ft_hc",
                name = "40-ft High Cube Container",
                category = "Container",
                lengthCm = 1203.0,
                widthCm = 235.0,
                heightCm = 269.0,
                maxPayloadKg = 26500.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_std_trailer",
                name = "Standard Semi-Trailer (13.6m)",
                category = "Semi-Trailer",
                lengthCm = 1360.0,
                widthCm = 248.0,
                heightCm = 270.0,
                maxPayloadKg = 24000.0,
                isCustomPreset = false
            ),
            VehicleProfileEntity(
                id = "preset_mega_trailer",
                name = "Mega Trailer (3.0m Height)",
                category = "Mega Trailer",
                lengthCm = 1360.0,
                widthCm = 248.0,
                heightCm = 300.0,
                maxPayloadKg = 24000.0,
                isCustomPreset = false
            )
        )

        fun defaultPalletTemplates(): List<PalletTemplateEntity> = listOf(
            PalletTemplateEntity(
                id = "tmpl_eu_auto_parts",
                name = "Standard EU Pallet - Auto Parts",
                customerOrNotes = "EUR 1 (120×80), double-stackable up to 900 kg",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 125.0,
                weightKg = 450.0,
                defaultQuantity = 6,
                isStackable = true,
                isFragile = false,
                canBeStackedOnTop = true,
                maxLoadOnTopKg = 900.0,
                colorHex = 0xFF38BDF8
            ),
            PalletTemplateEntity(
                id = "tmpl_industrial_crate",
                name = "Heavy Industrial Crate (ISO)",
                customerOrNotes = "120×100 industrial base, non-stackable machinery",
                lengthCm = 120.0,
                widthCm = 100.0,
                heightCm = 160.0,
                weightKg = 850.0,
                defaultQuantity = 4,
                isStackable = false,
                isFragile = false,
                canBeStackedOnTop = false,
                maxLoadOnTopKg = 0.0,
                colorHex = 0xFFF59E0B
            ),
            PalletTemplateEntity(
                id = "tmpl_client_x_oversized",
                name = "Client X Oversized Crate",
                customerOrNotes = "Long-frame export crate 200×100",
                lengthCm = 200.0,
                widthCm = 100.0,
                heightCm = 180.0,
                weightKg = 620.0,
                defaultQuantity = 2,
                isStackable = false,
                isFragile = false,
                canBeStackedOnTop = false,
                maxLoadOnTopKg = 0.0,
                colorHex = 0xFFEC4899
            ),
            PalletTemplateEntity(
                id = "tmpl_fragile_electronics",
                name = "Fragile Electronics (Top-Only)",
                customerOrNotes = "Must sit on top tier; never place cargo above",
                lengthCm = 120.0,
                widthCm = 80.0,
                heightCm = 95.0,
                weightKg = 210.0,
                defaultQuantity = 4,
                isStackable = false,
                isFragile = true,
                canBeStackedOnTop = true,
                maxLoadOnTopKg = 0.0,
                colorHex = 0xFFA855F7
            ),
            PalletTemplateEntity(
                id = "tmpl_ibc_tote",
                name = "IBC Liquid Tote (1000L)",
                customerOrNotes = "Steel-caged tote, heavy floor unit",
                lengthCm = 120.0,
                widthCm = 100.0,
                heightCm = 116.0,
                weightKg = 1060.0,
                defaultQuantity = 2,
                isStackable = true,
                isFragile = false,
                canBeStackedOnTop = false,
                maxLoadOnTopKg = 1100.0,
                colorHex = 0xFF10B981
            ),
            PalletTemplateEntity(
                id = "tmpl_half_pallet",
                name = "Euro Half-Pallet (80×60)",
                customerOrNotes = "Retail display pallet, lightweight stackable",
                lengthCm = 80.0,
                widthCm = 60.0,
                heightCm = 110.0,
                weightKg = 180.0,
                defaultQuantity = 6,
                isStackable = true,
                isFragile = false,
                canBeStackedOnTop = true,
                maxLoadOnTopKg = 400.0,
                colorHex = 0xFF14B8A6
            )
        )
    }
}
