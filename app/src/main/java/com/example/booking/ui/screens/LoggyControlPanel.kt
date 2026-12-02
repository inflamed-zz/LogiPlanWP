package com.example.booking.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.booking.data.model.CargoItem
import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.PackerOptions
import com.example.booking.data.model.VehicleSpec
import com.example.booking.domain.packing.AxleLoadCalculator
import com.example.booking.ui.i18n.LocalAppStrings
import com.example.booking.ui.theme.LoggyAmberWarning
import com.example.booking.ui.theme.LoggyCardBg
import com.example.booking.ui.theme.LoggyDarkBg
import com.example.booking.ui.theme.LoggyNeonGreen
import com.example.booking.ui.theme.LoggyPanelBg
import com.example.booking.ui.theme.LoggyRedError

@Composable
fun LoggyControlPanel(
    activeVehicle: VehicleSpec,
    plan: LoadPlanResult,
    cargoItems: List<CargoItem>,
    packerOptions: PackerOptions,
    onUpdatePackerOptions: ((PackerOptions) -> PackerOptions) -> Unit,
    onSelectVehicle: () -> Unit,
    onSwitchToVehicle: (VehicleSpec) -> Unit,
    onAddCargoClick: () -> Unit,
    onOpenExcelImport: () -> Unit,
    onUpdateQuantity: (String, Int) -> Unit,
    onRemoveCargoItem: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val s = LocalAppStrings.current
    var axleLoadEnabled by remember { mutableStateOf(true) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(LoggyPanelBg)
            .padding(14.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // --- OVERFLOW / OVERWEIGHT ALERT ---
        if (!plan.fitsCompletely || plan.isOverweight) {
            Card(
                shape = RoundedCornerShape(10.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF450A0A))
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.Warning,
                            contentDescription = null,
                            tint = LoggyRedError,
                            modifier = Modifier.size(18.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = if (plan.isOverweight) s.overweightExceeded else "${s.overflowAlert} (${plan.unplacedPallets.size})",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = Color(0xFFFCA5A5)
                        )
                    }

                    plan.upgradeRecommendation?.let { rec ->
                        Text(
                            text = rec.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFFFECACA)
                        )
                        rec.recommendedVehicle?.let { targetVehicle ->
                            Button(
                                onClick = { onSwitchToVehicle(targetVehicle) },
                                colors = ButtonDefaults.buttonColors(containerColor = LoggyNeonGreen),
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = "${s.switchTo} ${targetVehicle.name}",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = LoggyDarkBg
                                )
                            }
                        }
                    }

                    plan.unplacedPallets.take(4).forEach { unp ->
                        Text(
                            text = "• ${unp.name} (${unp.lengthCm.toInt()}×${unp.widthCm.toInt()}×${unp.heightCm.toInt()} cm) — ${unp.reason}",
                            fontSize = 10.sp,
                            color = Color(0xFFFCA5A5)
                        )
                    }
                    if (plan.unplacedPallets.size > 4) {
                        Text(
                            text = "+ ${plan.unplacedPallets.size - 4} more unplaced pallet(s)",
                            fontSize = 10.sp,
                            color = Color(0xFFFCA5A5),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }

        // --- SETTINGS SECTION ---
        Text(
            text = s.packingEngine,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary
        )

        Card(
            shape = RoundedCornerShape(10.dp),
            colors = CardDefaults.cardColors(containerColor = LoggyCardBg)
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                SettingToggleRow(s.loadStacking, packerOptions.allowStacking) { enabled ->
                    onUpdatePackerOptions { it.copy(allowStacking = enabled) }
                }
                SettingToggleRow(s.autoRotation90, packerOptions.allowRotation90) { enabled ->
                    onUpdatePackerOptions { it.copy(allowRotation90 = enabled) }
                }
                SettingToggleRow(s.axleLoadAnalysis, axleLoadEnabled) { axleLoadEnabled = it }
                SettingToggleRow(s.magneticSnap, packerOptions.enableSnapping) { enabled ->
                    onUpdatePackerOptions { it.copy(enableSnapping = enabled) }
                }
            }
        }

        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))

        // --- CAPACITY & SURFACE SECTION ---
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = s.vehicleAndCapacity,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
            TextButton(onClick = onSelectVehicle) {
                Text(s.change, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
            }
        }

        Card(
            shape = RoundedCornerShape(10.dp),
            colors = CardDefaults.cardColors(containerColor = LoggyCardBg)
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = activeVehicle.name,
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold, color = Color.White),
                        modifier = Modifier.weight(1f)
                    )
                    Surface(
                        color = if (plan.fitsCompletely && !plan.isOverweight && !plan.hasInvalidPlacements) LoggyNeonGreen.copy(alpha = 0.18f) else LoggyRedError.copy(alpha = 0.2f),
                        shape = RoundedCornerShape(6.dp)
                    ) {
                        Text(
                            text = if (plan.fitsCompletely && !plan.isOverweight && !plan.hasInvalidPlacements) s.fits else s.overflow,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = if (plan.fitsCompletely && !plan.isOverweight && !plan.hasInvalidPlacements) LoggyNeonGreen else LoggyRedError,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    }
                }
                val loadedCount = plan.placedPallets.count { !it.isOutsideVehicle }
                Text(
                    text = "${activeVehicle.lengthCm.toInt()}×${activeVehicle.widthCm.toInt()}×${activeVehicle.heightCm.toInt()} cm • ${s.placedOf} $loadedCount/${plan.placedPallets.size + plan.unplacedPallets.size}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(4.dp))

                val surfaceUsedM2 = plan.usedLoadingMeters * 2.4
                val surfaceTotalM2 = ((activeVehicle.lengthCm / 100.0) * (activeVehicle.widthCm / 100.0))
                val surfacePercent = if (surfaceTotalM2 > 0) (surfaceUsedM2 / surfaceTotalM2) * 100.0 else 0.0

                MetricProgressRow(s.floorArea, "${"%.2f".format(surfaceUsedM2)} / ${"%.2f".format(surfaceTotalM2)} m²", surfacePercent.toFloat())
                MetricProgressRow(s.volume, "${"%.2f".format(plan.usedVolumeM3)} / ${"%.2f".format(plan.vehicle.totalVolumeM3)} m³", plan.volumeUtilizationPercent.toFloat())
                MetricProgressRow(s.weight, "${plan.totalWeightKg.toInt()} / ${plan.vehicle.maxPayloadKg.toInt()} kg", plan.weightUtilizationPercent.toFloat())
                MetricProgressRow(s.loadingMeters, "${"%.2f".format(plan.usedLoadingMeters)} / ${"%.2f".format(plan.vehicle.totalLoadingMeters)} LDM", plan.loadingMeterPercent.toFloat())

                if (axleLoadEnabled && loadedCount > 0) {
                    val axle = AxleLoadCalculator.calculate(activeVehicle, plan.placedPallets.filter { !it.isOutsideVehicle })
                    Spacer(modifier = Modifier.height(6.dp))
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.3f))
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = s.axleLoadCog,
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold, color = Color.White)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = "${axle.frontAxleLabel}: ${axle.frontAxleKg.toInt()} kg (${"%.1f".format(axle.frontAxlePercent)}%)",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "${axle.rearAxleLabel}: ${axle.rearAxleKg.toInt()} kg (${"%.1f".format(axle.rearAxlePercent)}%)",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    axle.warningMessage?.let { warn ->
                        Text(
                            text = warn,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                            color = LoggyAmberWarning
                        )
                    }
                }
            }
        }

        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))

        // --- ORDER BUILDER / CARGO LIST ---
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "${s.shipmentOrder} (${cargoItems.sumOf { it.quantity }} ${s.units})",
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedButton(
                    onClick = onOpenExcelImport,
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(imageVector = Icons.Default.GridOn, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(s.csv, fontSize = 10.sp)
                }

                Button(
                    onClick = onAddCargoClick,
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(imageVector = Icons.Default.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(s.add, fontSize = 10.sp)
                }
            }
        }

        if (cargoItems.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(100.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = s.noPalletsYet,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                cargoItems.forEach { item ->
                    val ruleTag = when {
                        item.isFragile -> s.fragileTopOnly
                        item.isStackable -> "${s.stackableMax} ${item.maxStackWeightKg.toInt()}kg"
                        else -> s.nonStackable
                    }
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(10.dp),
                        colors = CardDefaults.cardColors(containerColor = LoggyCardBg)
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(16.dp)
                                    .clip(CircleShape)
                                    .background(
                                        try {
                                            Color(android.graphics.Color.parseColor(item.colorHex))
                                        } catch (_: Exception) {
                                            LoggyNeonGreen
                                        }
                                    )
                            )
                            Spacer(modifier = Modifier.width(8.dp))

                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.name,
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold, color = Color.White)
                                )
                                Text(
                                    text = "${item.lengthCm.toInt()}×${item.widthCm.toInt()}×${item.heightCm.toInt()} cm • ${item.weightKg.toInt()} kg",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Text(
                                    text = ruleTag,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (item.isFragile) LoggyAmberWarning else LoggyNeonGreen
                                )
                            }

                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(
                                    onClick = { onUpdateQuantity(item.id, item.quantity - 1) },
                                    modifier = Modifier.size(24.dp)
                                ) {
                                    Icon(imageVector = Icons.Default.Remove, contentDescription = "Decrease", modifier = Modifier.size(14.dp))
                                }

                                Text(
                                    text = "${item.quantity}",
                                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold, color = Color.White),
                                    modifier = Modifier.padding(horizontal = 4.dp)
                                )

                                IconButton(
                                    onClick = { onUpdateQuantity(item.id, item.quantity + 1) },
                                    modifier = Modifier.size(24.dp)
                                ) {
                                    Icon(imageVector = Icons.Default.Add, contentDescription = "Increase", modifier = Modifier.size(14.dp))
                                }

                                IconButton(
                                    onClick = { onRemoveCargoItem(item.id) },
                                    modifier = Modifier.size(24.dp)
                                ) {
                                    Icon(imageVector = Icons.Default.Delete, contentDescription = "Remove", tint = LoggyRedError, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingToggleRow(
    title: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(title, style = MaterialTheme.typography.bodySmall, color = Color.White)
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = LoggyNeonGreen
            )
        )
    }
}

@Composable
private fun MetricProgressRow(
    label: String,
    detailText: String,
    percent: Float
) {
    val barColor = when {
        percent > 100f -> LoggyRedError
        percent >= 85f -> LoggyAmberWarning
        else -> LoggyNeonGreen
    }
    Column(modifier = Modifier.padding(vertical = 3.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                text = "$detailText (${"%.0f".format(percent)}%)",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold, color = Color.White)
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        LinearProgressIndicator(
            progress = { (percent / 100f).coerceIn(0f, 1f) },
            color = barColor,
            trackColor = LoggyPanelBg,
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(3.dp))
        )
    }
}
