package com.example.booking.ui.viewmodel

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.booking.data.local.PalletTemplateEntity
import com.example.booking.data.local.TransportPlannerDatabase
import com.example.booking.data.local.VehicleProfileEntity
import com.example.booking.data.model.CargoItem
import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.ManualMoveOutcome
import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.PalletTemplate
import com.example.booking.data.model.ShipmentOrder
import com.example.booking.data.model.VehicleSpec
import com.example.booking.data.repository.LogisticsRepository
import com.example.booking.domain.packing.LoadPacker3D
import com.example.booking.domain.pdf.PdfLoadPlanGenerator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class LogisticsUiState(
    val vehicles: List<VehicleProfileEntity> = emptyList(),
    val selectedVehicle: VehicleSpec = VehicleSpec(
        "preset_std_trailer", "Standard Semi-Trailer (13.6m)", 1360.0, 248.0, 270.0, 24000.0
    ),
    val templates: List<PalletTemplateEntity> = emptyList(),
    val cargoItems: List<CargoItem> = emptyList(),
    val packerOptions: PackerOptions = PackerOptions(),
    val loadPlanResult: LoadPlanResult = LoadPacker3D().pack(
        VehicleSpec("preset_std_trailer", "Standard Semi-Trailer (13.6m)", 1360.0, 248.0, 270.0, 24000.0),
        emptyList()
    ),
    val selectedPalletId: String? = null,
    val manualMoveOutcome: ManualMoveOutcome? = null,
    val savedOrders: List<ShipmentOrder> = emptyList(),
    val isVehicleDialogOpen: Boolean = false,
    val isTemplateDialogOpen: Boolean = false,
    val isSavedOrdersDialogOpen: Boolean = false
)

private data class DialogState(
    val isVehicleOpen: Boolean = false,
    val isTemplateOpen: Boolean = false,
    val isSavedOrdersOpen: Boolean = false
)

private data class InteractionState(
    val selectedPalletId: String? = null,
    val manualMoveOutcome: ManualMoveOutcome? = null,
    val manualPlanOverride: LoadPlanResult? = null
)

class LogisticsViewModel(application: Application) : AndroidViewModel(application) {

    private val repository: LogisticsRepository
    val packer = LoadPacker3D()

    private val _selectedVehicle = MutableStateFlow(
        VehicleSpec("preset_std_trailer", "Standard Semi-Trailer (13.6m)", 1360.0, 248.0, 270.0, 24000.0)
    )
    private val _packerOptions = MutableStateFlow(PackerOptions())
    private val _cargoItems = MutableStateFlow(
        listOf(
            CargoItem(
                id = "item_1",
                name = "Standard EU Pallet - Auto Parts",
                lengthCm = 120f,
                widthCm = 80f,
                heightCm = 125f,
                weightKg = 450f,
                quantity = 10,
                isStackable = true,
                isFragile = false,
                maxStackWeightKg = 900f,
                colorHex = "#38BDF8"
            ),
            CargoItem(
                id = "item_2",
                name = "Heavy Industrial Crates",
                lengthCm = 120f,
                widthCm = 100f,
                heightCm = 160f,
                weightKg = 850f,
                quantity = 6,
                isStackable = false,
                isFragile = false,
                maxStackWeightKg = 0f,
                colorHex = "#F59E0B"
            ),
            CargoItem(
                id = "item_3",
                name = "Client X Oversized Crate",
                lengthCm = 200f,
                widthCm = 100f,
                heightCm = 180f,
                weightKg = 620f,
                quantity = 3,
                isStackable = false,
                isFragile = false,
                maxStackWeightKg = 0f,
                colorHex = "#EC4899"
            ),
            CargoItem(
                id = "item_4",
                name = "Fragile Electronics (Top-Only)",
                lengthCm = 120f,
                widthCm = 80f,
                heightCm = 95f,
                weightKg = 210f,
                quantity = 4,
                isStackable = false,
                isFragile = true,
                maxStackWeightKg = 0f,
                colorHex = "#A855F7"
            )
        )
    )

    private val _interaction = MutableStateFlow(InteractionState())
    private val _dialogs = MutableStateFlow(DialogState())

    val uiState: StateFlow<LogisticsUiState>

    init {
        val db = TransportPlannerDatabase.getInstance(application)
        repository = LogisticsRepository(
            vehicleDao = db.vehicleProfileDao(),
            palletDao = db.palletTemplateDao(),
            orderDao = db.shipmentOrderDao()
        )

        viewModelScope.launch {
            repository.ensureSeeded()
        }

        val dbTripleFlow = combine(
            repository.vehicles,
            repository.savedPalletTemplates,
            repository.savedOrders
        ) { vehicles, templates, orders ->
            Triple(vehicles, templates, orders)
        }

        val planningInputFlow = combine(
            _selectedVehicle,
            _cargoItems,
            _packerOptions
        ) { vehicle, cargo, options ->
            Triple(vehicle, cargo, options)
        }

        uiState = combine(
            dbTripleFlow,
            planningInputFlow,
            _interaction,
            _dialogs
        ) { (vehicles, templates, orders), (vehicle, cargo, options), interaction, dialogs ->
            val fleetSpecs = vehicles.map { it.toVehicleSpec() }
            val plan = interaction.manualPlanOverride
                ?.takeIf { it.vehicle.id == vehicle.id }
                ?: packer.pack(
                    vehicle = vehicle,
                    orderItems = cargo.map { it.toOrderItem() },
                    options = options,
                    fleetForUpgradeSuggestions = fleetSpecs
                )

            LogisticsUiState(
                vehicles = vehicles,
                selectedVehicle = vehicle,
                templates = templates,
                cargoItems = cargo,
                packerOptions = options,
                loadPlanResult = plan,
                selectedPalletId = interaction.selectedPalletId,
                manualMoveOutcome = interaction.manualMoveOutcome,
                savedOrders = orders,
                isVehicleDialogOpen = dialogs.isVehicleOpen,
                isTemplateDialogOpen = dialogs.isTemplateOpen,
                isSavedOrdersDialogOpen = dialogs.isSavedOrdersOpen
            )
        }.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = LogisticsUiState()
        )
    }

    fun selectVehicle(vehicle: VehicleSpec) {
        _selectedVehicle.value = vehicle
        clearManualOverride()
    }

    fun updatePackerOptions(transform: (PackerOptions) -> PackerOptions) {
        _packerOptions.update(transform)
        clearManualOverride()
    }

    fun autoPack() {
        clearManualOverride()
    }

    fun saveCustomVehicle(
        name: String,
        category: String,
        lengthCm: Float,
        widthCm: Float,
        heightCm: Float,
        maxPayloadKg: Float
    ) {
        viewModelScope.launch {
            val entity = repository.saveOrUpdateVehicle(
                name = name,
                category = category,
                lengthCm = lengthCm.toDouble(),
                widthCm = widthCm.toDouble(),
                heightCm = heightCm.toDouble(),
                maxPayloadKg = maxPayloadKg.toDouble(),
                isCustomPreset = true
            )
            _selectedVehicle.value = entity.toVehicleSpec()
            clearManualOverride()
            setVehicleDialogOpen(false)
        }
    }

    fun addCargoItem(
        template: PalletTemplate?,
        name: String,
        lengthCm: Float,
        widthCm: Float,
        heightCm: Float,
        weightKg: Float,
        quantity: Int,
        isStackable: Boolean,
        colorHex: String,
        isFragile: Boolean = false,
        maxStackWeightKg: Float = 1000f
    ) {
        val newItem = CargoItem(
            id = "cargo_" + UUID.randomUUID().toString().take(6),
            templateId = template?.id,
            name = name,
            lengthCm = lengthCm,
            widthCm = widthCm,
            heightCm = heightCm,
            weightKg = weightKg,
            quantity = quantity.coerceAtLeast(1),
            isStackable = isStackable && !isFragile,
            isFragile = isFragile,
            maxStackWeightKg = if (isStackable && !isFragile) maxStackWeightKg else 0f,
            colorHex = colorHex
        )
        _cargoItems.update { it + newItem }
        clearManualOverride()
    }

    fun importCsvItems(items: List<PalletOrderItem>) {
        val newCargo = items.map { item ->
            CargoItem(
                id = "cargo_" + UUID.randomUUID().toString().take(6),
                templateId = item.templateId,
                name = item.name,
                lengthCm = item.lengthCm.toFloat(),
                widthCm = item.widthCm.toFloat(),
                heightCm = item.heightCm.toFloat(),
                weightKg = item.weightKg.toFloat(),
                quantity = item.quantity,
                isStackable = item.isStackable,
                isFragile = item.isFragile,
                maxStackWeightKg = item.maxLoadOnTopKg.toFloat(),
                colorHex = "#" + String.format("%06X", 0xFFFFFF and item.colorHex.toInt())
            )
        }
        _cargoItems.update { it + newCargo }
        clearManualOverride()
    }

    fun updateCargoItemQuantity(itemId: String, newQty: Int) {
        if (newQty <= 0) {
            removeCargoItem(itemId)
            return
        }
        _cargoItems.update { items ->
            items.map { if (it.id == itemId) it.copy(quantity = newQty) else it }
        }
        clearManualOverride()
    }

    fun removeCargoItem(itemId: String) {
        _cargoItems.update { items -> items.filterNot { it.id == itemId } }
        clearManualOverride()
    }

    fun clearCargoItems() {
        _cargoItems.value = emptyList()
        clearManualOverride()
    }

    fun savePalletTemplate(
        name: String,
        lengthCm: Float,
        widthCm: Float,
        heightCm: Float,
        weightKg: Float,
        isStackable: Boolean,
        colorHex: String,
        isFragile: Boolean = false,
        maxStackWeightKg: Float = 1000f
    ) {
        viewModelScope.launch {
            repository.saveOrUpdatePalletTemplate(
                name = name,
                lengthCm = lengthCm.toDouble(),
                widthCm = widthCm.toDouble(),
                heightCm = heightCm.toDouble(),
                weightKg = weightKg.toDouble(),
                isStackable = isStackable && !isFragile,
                isFragile = isFragile,
                maxLoadOnTopKg = if (isStackable && !isFragile) maxStackWeightKg.toDouble() else 0.0,
                colorHex = parseHexColor(colorHex)
            )
            setTemplateDialogOpen(false)
        }
    }

    fun selectPallet(palletId: String?) {
        _interaction.update { it.copy(selectedPalletId = palletId, manualMoveOutcome = null) }
    }

    fun updatePlan(updatedPlan: LoadPlanResult, outcome: ManualMoveOutcome?) {
        _interaction.update {
            it.copy(
                manualPlanOverride = updatedPlan,
                manualMoveOutcome = outcome
            )
        }
    }

    fun saveShipmentOrder(clientName: String) {
        val currentState = uiState.value
        val plan = currentState.loadPlanResult
        val orderNo = "ORD-" + (10000..99999).random()

        val itemsArray = JSONArray()
        currentState.cargoItems.forEach { item ->
            itemsArray.put(
                JSONObject().apply {
                    put("id", item.id)
                    put("name", item.name)
                    put("lengthCm", item.lengthCm.toDouble())
                    put("widthCm", item.widthCm.toDouble())
                    put("heightCm", item.heightCm.toDouble())
                    put("weightKg", item.weightKg.toDouble())
                    put("quantity", item.quantity)
                    put("isStackable", item.isStackable)
                    put("isFragile", item.isFragile)
                    put("maxStackWeightKg", item.maxStackWeightKg.toDouble())
                    put("colorHex", item.colorHex)
                }
            )
        }

        val order = ShipmentOrder(
            id = UUID.randomUUID().toString(),
            orderNumber = orderNo,
            clientName = clientName.ifBlank { "Standard Client" },
            vehicleId = plan.vehicle.id,
            vehicleName = plan.vehicle.name,
            totalVolumeM3 = plan.usedVolumeM3.toFloat(),
            totalWeightKg = plan.totalWeightKg.toFloat(),
            palletCount = currentState.cargoItems.sumOf { it.quantity },
            isOverweight = plan.isOverweight,
            isOverflow = !plan.fitsCompletely,
            itemsJson = itemsArray.toString()
        )

        viewModelScope.launch {
            repository.saveShipmentOrder(order)
        }
    }

    fun loadShipmentOrder(order: ShipmentOrder) {
        val matchingVehicle = uiState.value.vehicles.find { it.id == order.vehicleId }?.toVehicleSpec()
        if (matchingVehicle != null) {
            _selectedVehicle.value = matchingVehicle
        }
        try {
            val arr = JSONArray(order.itemsJson)
            val restored = buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.getJSONObject(i)
                    add(
                        CargoItem(
                            id = obj.optString("id", "cargo_${UUID.randomUUID().toString().take(6)}"),
                            name = obj.optString("name", "Pallet"),
                            lengthCm = obj.optDouble("lengthCm", 120.0).toFloat(),
                            widthCm = obj.optDouble("widthCm", 80.0).toFloat(),
                            heightCm = obj.optDouble("heightCm", 145.0).toFloat(),
                            weightKg = obj.optDouble("weightKg", 450.0).toFloat(),
                            quantity = obj.optInt("quantity", 1),
                            isStackable = obj.optBoolean("isStackable", true),
                            isFragile = obj.optBoolean("isFragile", false),
                            maxStackWeightKg = obj.optDouble("maxStackWeightKg", 1000.0).toFloat(),
                            colorHex = obj.optString("colorHex", "#38BDF8")
                        )
                    )
                }
            }
            if (restored.isNotEmpty()) {
                _cargoItems.value = restored
                clearManualOverride()
            }
        } catch (_: Exception) {
            // Keep existing items if legacy order has non-JSON payload
        }
        setSavedOrdersDialogOpen(false)
    }

    fun deleteShipmentOrder(orderId: String) {
        viewModelScope.launch {
            repository.deleteShipmentOrder(orderId)
        }
    }

    fun exportPdfLoadPlan(context: Context, clientName: String) {
        val plan = uiState.value.loadPlanResult
        val orderNo = "ORD-" + (10000..99999).random()
        PdfLoadPlanGenerator.generateAndSharePdf(
            context = context,
            loadPlanResult = plan,
            clientName = if (clientName.isBlank()) "Standard Client" else clientName,
            orderNumber = orderNo,
            palletOrderItems = _cargoItems.value.map { it.toOrderItem() }
        )
    }

    fun setVehicleDialogOpen(open: Boolean) {
        _dialogs.update { it.copy(isVehicleOpen = open) }
    }

    fun setTemplateDialogOpen(open: Boolean) {
        _dialogs.update { it.copy(isTemplateOpen = open) }
    }

    fun setSavedOrdersDialogOpen(open: Boolean) {
        _dialogs.update { it.copy(isSavedOrdersOpen = open) }
    }

    private fun clearManualOverride() {
        _interaction.update { it.copy(manualPlanOverride = null, manualMoveOutcome = null) }
    }

    private fun parseHexColor(colorHex: String): Long = try {
        colorHex.removePrefix("#").toLong(16) or 0xFF000000L
    } catch (_: Exception) {
        0xFF38BDF8L
    }

    class Factory(private val application: Application) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return LogisticsViewModel(application) as T
        }
    }
}

fun CargoItem.toOrderItem() = PalletOrderItem(
    templateId = templateId ?: id,
    name = name,
    lengthCm = lengthCm.toDouble(),
    widthCm = widthCm.toDouble(),
    heightCm = heightCm.toDouble(),
    weightKg = weightKg.toDouble(),
    quantity = quantity,
    isStackable = isStackable && !isFragile,
    isFragile = isFragile,
    canBeStackedOnTop = true,
    maxLoadOnTopKg = if (isStackable && !isFragile) maxStackWeightKg.toDouble() else 0.0,
    colorHex = try {
        colorHex.removePrefix("#").toLong(16) or 0xFF000000L
    } catch (_: Exception) {
        0xFF38BDF8L
    }
)
