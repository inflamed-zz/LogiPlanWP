package com.example.booking

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.booking.ui.screens.LogisticsDashboardScreen
import com.example.booking.ui.screens.SavedOrdersDialog
import com.example.booking.ui.screens.TemplateManagementDialog
import com.example.booking.ui.screens.VehicleManagementDialog
import com.example.booking.ui.theme.BookingTheme
import com.example.booking.ui.viewmodel.LogisticsViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            BookingTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    val viewModel: LogisticsViewModel = viewModel()
                    val uiState by viewModel.uiState.collectAsState()

                    LogisticsDashboardScreen(
                        state = uiState,
                        packer = viewModel.packer,
                        onSelectVehicle = { viewModel.setVehicleDialogOpen(true) },
                        onSwitchToVehicle = viewModel::selectVehicle,
                        onOpenTemplates = { viewModel.setTemplateDialogOpen(true) },
                        onOpenSavedOrders = { viewModel.setSavedOrdersDialogOpen(true) },
                        onAddCargoItem = { tmpl, name, l, w, h, wt, qty, stack, color, fragile, maxStack ->
                            viewModel.addCargoItem(
                                template = tmpl,
                                name = name,
                                lengthCm = l,
                                widthCm = w,
                                heightCm = h,
                                weightKg = wt,
                                quantity = qty,
                                isStackable = stack,
                                colorHex = color,
                                isFragile = fragile,
                                maxStackWeightKg = maxStack
                            )
                        },
                        onSaveAsTemplate = { name, l, w, h, wt, stack, color, fragile, maxStack ->
                            viewModel.savePalletTemplate(
                                name = name,
                                lengthCm = l,
                                widthCm = w,
                                heightCm = h,
                                weightKg = wt,
                                isStackable = stack,
                                colorHex = color,
                                isFragile = fragile,
                                maxStackWeightKg = maxStack
                            )
                        },
                        onImportCsvItems = viewModel::importCsvItems,
                        onUpdateQuantity = viewModel::updateCargoItemQuantity,
                        onRemoveCargoItem = viewModel::removeCargoItem,
                        onUpdatePackerOptions = viewModel::updatePackerOptions,
                        onAutoPack = viewModel::autoPack,
                        onPlanUpdated = viewModel::updatePlan,
                        onSaveOrder = viewModel::saveShipmentOrder,
                        onExportPdf = viewModel::exportPdfLoadPlan
                    )

                    if (uiState.isVehicleDialogOpen) {
                        VehicleManagementDialog(
                            vehicles = uiState.vehicles,
                            selectedVehicle = uiState.selectedVehicle,
                            onSelectVehicle = viewModel::selectVehicle,
                            onSaveCustomVehicle = viewModel::saveCustomVehicle,
                            onDismiss = { viewModel.setVehicleDialogOpen(false) }
                        )
                    }

                    if (uiState.isTemplateDialogOpen) {
                        TemplateManagementDialog(
                            templates = uiState.templates,
                            onSelectTemplateToAdd = { tmpl ->
                                viewModel.addCargoItem(
                                    template = null,
                                    name = tmpl.name,
                                    lengthCm = tmpl.lengthCm.toFloat(),
                                    widthCm = tmpl.widthCm.toFloat(),
                                    heightCm = tmpl.heightCm.toFloat(),
                                    weightKg = tmpl.weightKg.toFloat(),
                                    quantity = tmpl.defaultQuantity.coerceAtLeast(1),
                                    isStackable = tmpl.isStackable,
                                    colorHex = "#" + String.format("%06X", 0xFFFFFF and tmpl.colorHex.toInt()),
                                    isFragile = tmpl.isFragile,
                                    maxStackWeightKg = tmpl.maxLoadOnTopKg.toFloat()
                                )
                            },
                            onSaveTemplate = { name, l, w, h, wt, stack, color ->
                                viewModel.savePalletTemplate(name, l, w, h, wt, stack, color)
                            },
                            onDismiss = { viewModel.setTemplateDialogOpen(false) }
                        )
                    }

                    if (uiState.isSavedOrdersDialogOpen) {
                        SavedOrdersDialog(
                            orders = uiState.savedOrders,
                            onLoadOrder = viewModel::loadShipmentOrder,
                            onDeleteOrder = viewModel::deleteShipmentOrder,
                            onDismiss = { viewModel.setSavedOrdersDialogOpen(false) }
                        )
                    }
                }
            }
        }
    }
}
