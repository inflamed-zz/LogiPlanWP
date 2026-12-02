package com.example.booking.ui.screens

import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Assignment
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Save
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.booking.R
import com.example.booking.data.local.PalletTemplateEntity
import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.ManualMoveOutcome
import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.PalletTemplate
import com.example.booking.data.model.VehicleSpec
import com.example.booking.domain.packing.LoadPacker3D
import com.example.booking.ui.graphics3d.LoadViewport3D
import com.example.booking.ui.i18n.AppLanguage
import com.example.booking.ui.i18n.LocalAppStrings
import com.example.booking.ui.theme.LoggyDarkBg
import com.example.booking.ui.theme.LoggyNeonGreen
import com.example.booking.ui.theme.LoggyPanelBg
import com.example.booking.ui.viewmodel.LogisticsUiState

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LogisticsDashboardScreen(
    state: LogisticsUiState,
    packer: LoadPacker3D,
    currentLanguage: AppLanguage = AppLanguage.EN,
    onToggleLanguage: () -> Unit = {},
    onSelectVehicle: () -> Unit,
    onSwitchToVehicle: (VehicleSpec) -> Unit,
    onOpenTemplates: () -> Unit,
    onOpenSavedOrders: () -> Unit,
    onAddCargoItem: (PalletTemplate?, String, Float, Float, Float, Float, Int, Boolean, String, Boolean, Float) -> Unit,
    onSaveAsTemplate: (String, Float, Float, Float, Float, Boolean, String, Boolean, Float) -> Unit,
    onImportCsvItems: (List<PalletOrderItem>) -> Unit,
    onUpdateQuantity: (String, Int) -> Unit,
    onRemoveCargoItem: (String) -> Unit,
    onUpdatePackerOptions: ((PackerOptions) -> PackerOptions) -> Unit,
    onAutoPack: () -> Unit,
    onPlanUpdated: (LoadPlanResult, ManualMoveOutcome?) -> Unit,
    onSaveOrder: (String) -> Unit,
    onExportPdf: (Context, String) -> Unit
) {
    val s = LocalAppStrings.current
    val context = LocalContext.current
    var isAddCargoDialogOpen by remember { mutableStateOf(false) }
    var isSaveOrderDialogOpen by remember { mutableStateOf(false) }
    var isExcelImportDialogOpen by remember { mutableStateOf(false) }
    var clientNameInput by remember { mutableStateOf("Acme Logistics AB") }

    val plan = state.loadPlanResult

    Scaffold(
        topBar = {
            TopAppBar(
                expandedHeight = 96.dp,
                title = {
                    Image(
                        painter = painterResource(id = R.drawable.wp_logo),
                        contentDescription = "LogiPlan WP",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .height(88.dp)
                            .width(96.dp)
                            .clip(RoundedCornerShape(20.dp))
                    )
                },
                actions = {
                    OutlinedButton(
                        onClick = onToggleLanguage,
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Text("${currentLanguage.flagEmoji} ${currentLanguage.code}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }

                    Spacer(modifier = Modifier.width(6.dp))

                    OutlinedButton(
                        onClick = onSelectVehicle,
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Icon(imageVector = Icons.Default.LocalShipping, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(s.fleet, fontSize = 12.sp)
                    }

                    Spacer(modifier = Modifier.width(6.dp))

                    OutlinedButton(
                        onClick = onOpenTemplates,
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Icon(imageVector = Icons.Default.Inventory, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(s.templates, fontSize = 12.sp)
                    }

                    Spacer(modifier = Modifier.width(6.dp))

                    OutlinedButton(
                        onClick = onOpenSavedOrders,
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Icon(imageVector = Icons.AutoMirrored.Filled.Assignment, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("${s.orders} (${state.savedOrders.size})", fontSize = 12.sp)
                    }

                    Spacer(modifier = Modifier.width(10.dp))
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = LoggyDarkBg)
            )
        }
    ) { innerPadding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(LoggyDarkBg)
        ) {
            val isWideScreen = maxWidth >= 600.dp

            if (isWideScreen) {
                Row(modifier = Modifier.fillMaxSize()) {
                    LoggyControlPanel(
                        activeVehicle = state.selectedVehicle,
                        plan = plan,
                        cargoItems = state.cargoItems,
                        packerOptions = state.packerOptions,
                        onUpdatePackerOptions = onUpdatePackerOptions,
                        onSelectVehicle = onSelectVehicle,
                        onSwitchToVehicle = onSwitchToVehicle,
                        onAddCargoClick = { isAddCargoDialogOpen = true },
                        onOpenExcelImport = { isExcelImportDialogOpen = true },
                        onUpdateQuantity = onUpdateQuantity,
                        onRemoveCargoItem = onRemoveCargoItem,
                        modifier = Modifier.width(360.dp)
                    )

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                    ) {
                        LoadViewport3D(
                            packer = packer,
                            plan = plan,
                            enableSnapping = state.packerOptions.enableSnapping,
                            onPlanUpdated = onPlanUpdated,
                            modifier = Modifier.fillMaxSize()
                        )

                        Surface(
                            modifier = Modifier
                                .padding(16.dp)
                                .align(Alignment.BottomStart),
                            shape = RoundedCornerShape(12.dp),
                            color = LoggyPanelBg.copy(alpha = 0.92f)
                        ) {
                            Row(
                                modifier = Modifier.padding(8.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Button(
                                    onClick = onAutoPack,
                                    colors = ButtonDefaults.buttonColors(containerColor = LoggyNeonGreen),
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Icon(imageVector = Icons.Default.FlashOn, contentDescription = null, tint = LoggyDarkBg, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(s.autoLoad, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = LoggyDarkBg)
                                }

                                Button(
                                    onClick = { onExportPdf(context, clientNameInput) },
                                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary),
                                    shape = RoundedCornerShape(8.dp),
                                    enabled = state.cargoItems.isNotEmpty()
                                ) {
                                    Icon(imageVector = Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(s.pdf, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }

                                OutlinedButton(
                                    onClick = { isSaveOrderDialogOpen = true },
                                    shape = RoundedCornerShape(8.dp),
                                    enabled = state.cargoItems.isNotEmpty()
                                ) {
                                    Icon(imageVector = Icons.Default.Save, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(s.saveOrder, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(340.dp)
                    ) {
                        LoadViewport3D(
                            packer = packer,
                            plan = plan,
                            enableSnapping = state.packerOptions.enableSnapping,
                            onPlanUpdated = onPlanUpdated,
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = onAutoPack,
                            colors = ButtonDefaults.buttonColors(containerColor = LoggyNeonGreen),
                            shape = RoundedCornerShape(8.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(s.autoLoad, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = LoggyDarkBg)
                        }
                        OutlinedButton(
                            onClick = { isSaveOrderDialogOpen = true },
                            shape = RoundedCornerShape(8.dp),
                            enabled = state.cargoItems.isNotEmpty(),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(s.saveOrder, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }

                    LoggyControlPanel(
                        activeVehicle = state.selectedVehicle,
                        plan = plan,
                        cargoItems = state.cargoItems,
                        packerOptions = state.packerOptions,
                        onUpdatePackerOptions = onUpdatePackerOptions,
                        onSelectVehicle = onSelectVehicle,
                        onSwitchToVehicle = onSwitchToVehicle,
                        onAddCargoClick = { isAddCargoDialogOpen = true },
                        onOpenExcelImport = { isExcelImportDialogOpen = true },
                        onUpdateQuantity = onUpdateQuantity,
                        onRemoveCargoItem = onRemoveCargoItem,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(540.dp)
                    )
                }
            }
        }
    }

    if (isExcelImportDialogOpen) {
        ExcelImportDialog(
            onImportSuccess = { items ->
                onImportCsvItems(items)
                isExcelImportDialogOpen = false
            },
            onDismiss = { isExcelImportDialogOpen = false }
        )
    }

    if (isAddCargoDialogOpen) {
        AddCargoDialog(
            templates = state.templates,
            onAddCargoItem = { tmpl, name, l, w, h, wt, qty, stack, color, fragile, maxStack, saveTemplate ->
                onAddCargoItem(tmpl, name, l, w, h, wt, qty, stack, color, fragile, maxStack)
                if (saveTemplate) {
                    onSaveAsTemplate(name, l, w, h, wt, stack, color, fragile, maxStack)
                }
                isAddCargoDialogOpen = false
            },
            onDismiss = { isAddCargoDialogOpen = false }
        )
    }

    if (isSaveOrderDialogOpen) {
        AlertDialog(
            onDismissRequest = { isSaveOrderDialogOpen = false },
            title = { Text(s.saveShipmentOrder) },
            text = {
                OutlinedTextField(
                    value = clientNameInput,
                    onValueChange = { clientNameInput = it },
                    label = { Text(s.clientCompanyName) },
                    placeholder = { Text("Acme Logistics AB") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val name = if (clientNameInput.isBlank()) "Acme Logistics" else clientNameInput
                        onSaveOrder(name)
                        isSaveOrderDialogOpen = false
                    },
                    enabled = clientNameInput.isNotBlank()
                ) {
                    Text(s.saveOrder)
                }
            },
            dismissButton = {
                TextButton(onClick = { isSaveOrderDialogOpen = false }) {
                    Text(s.cancel)
                }
            }
        )
    }
}

@Composable
private fun AddCargoDialog(
    templates: List<PalletTemplateEntity>,
    onAddCargoItem: (PalletTemplate?, String, Float, Float, Float, Float, Int, Boolean, String, Boolean, Float, Boolean) -> Unit,
    onDismiss: () -> Unit
) {
    var name by remember { mutableStateOf("EUR 1 Standard Pallet") }
    var length by remember { mutableStateOf("120") }
    var width by remember { mutableStateOf("80") }
    var height by remember { mutableStateOf("125") }
    var weight by remember { mutableStateOf("450") }
    var quantity by remember { mutableStateOf("4") }
    var isStackable by remember { mutableStateOf(true) }
    var isFragile by remember { mutableStateOf(false) }
    var maxStackWeight by remember { mutableStateOf("900") }
    var selectedColorHex by remember { mutableStateOf("#38BDF8") }
    var saveAsTemplate by remember { mutableStateOf(false) }
    var selectedTemplate by remember { mutableStateOf<PalletTemplateEntity?>(templates.firstOrNull()) }

    val s = LocalAppStrings.current
    val colorChoices = listOf("#38BDF8", "#22C55E", "#F59E0B", "#EC4899", "#A855F7", "#14B8A6", "#F97316")

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(s.addCargoTitle) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(420.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (templates.isNotEmpty()) {
                    Text(s.quickPresetTemplate, style = MaterialTheme.typography.labelMedium)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(templates) { tmpl ->
                            val isSel = tmpl.id == selectedTemplate?.id
                            OutlinedButton(
                                onClick = {
                                    selectedTemplate = tmpl
                                    name = tmpl.name
                                    length = tmpl.lengthCm.toInt().toString()
                                    width = tmpl.widthCm.toInt().toString()
                                    height = tmpl.heightCm.toInt().toString()
                                    weight = tmpl.weightKg.toInt().toString()
                                    quantity = tmpl.defaultQuantity.coerceAtLeast(1).toString()
                                    isStackable = tmpl.isStackable
                                    isFragile = tmpl.isFragile
                                    maxStackWeight = tmpl.maxLoadOnTopKg.toInt().toString()
                                    selectedColorHex = "#" + String.format("%06X", 0xFFFFFF and tmpl.colorHex.toInt())
                                },
                                shape = RoundedCornerShape(10.dp),
                                colors = if (isSel) ButtonDefaults.outlinedButtonColors(containerColor = MaterialTheme.colorScheme.primaryContainer) else ButtonDefaults.outlinedButtonColors()
                            ) {
                                Text(tmpl.name, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text(s.itemName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = length,
                        onValueChange = { length = it },
                        label = { Text(s.lengthCm) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = width,
                        onValueChange = { width = it },
                        label = { Text(s.widthCm) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = height,
                        onValueChange = { height = it },
                        label = { Text(s.heightCm) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = weight,
                        onValueChange = { weight = it },
                        label = { Text(s.weightKg) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = quantity,
                        onValueChange = { quantity = it },
                        label = { Text(s.quantity) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = maxStackWeight,
                        onValueChange = { maxStackWeight = it },
                        label = { Text(s.maxStackKg) },
                        enabled = isStackable && !isFragile,
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(s.stackableDesc, style = MaterialTheme.typography.bodySmall)
                    Switch(
                        checked = isStackable && !isFragile,
                        onCheckedChange = {
                            isStackable = it
                            if (it) isFragile = false
                        }
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(s.fragileDesc, style = MaterialTheme.typography.bodySmall)
                    Switch(
                        checked = isFragile,
                        onCheckedChange = {
                            isFragile = it
                            if (it) isStackable = false
                        }
                    )
                }

                Text(s.colorTag, style = MaterialTheme.typography.labelMedium)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(colorChoices) { hex ->
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(CircleShape)
                                .background(
                                    try {
                                        Color(android.graphics.Color.parseColor(hex))
                                    } catch (_: Exception) {
                                        Color.Blue
                                    }
                                )
                                .border(
                                    width = if (hex == selectedColorHex) 3.dp else 0.dp,
                                    color = if (hex == selectedColorHex) Color.White else Color.Transparent,
                                    shape = CircleShape
                                )
                                .clickable { selectedColorHex = hex }
                        )
                    }
                }

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = saveAsTemplate, onCheckedChange = { saveAsTemplate = it })
                    Text(s.alsoSaveTemplate, style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val l = length.toFloatOrNull() ?: 120f
                    val w = width.toFloatOrNull() ?: 80f
                    val h = height.toFloatOrNull() ?: 125f
                    val wt = weight.toFloatOrNull() ?: 450f
                    val qty = quantity.toIntOrNull() ?: 1
                    val maxStack = maxStackWeight.toFloatOrNull() ?: 900f
                    onAddCargoItem(null, name, l, w, h, wt, qty, isStackable, selectedColorHex, isFragile, maxStack, saveAsTemplate)
                },
                enabled = name.isNotBlank()
            ) {
                Text(s.addToOrder)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(s.cancel)
            }
        }
    )
}
