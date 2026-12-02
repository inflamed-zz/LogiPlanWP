package com.example.booking.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.booking.data.local.PalletTemplateEntity
import com.example.booking.ui.i18n.LocalAppStrings

@Composable
fun TemplateManagementDialog(
    templates: List<PalletTemplateEntity>,
    onSelectTemplateToAdd: (PalletTemplateEntity) -> Unit,
    onSaveTemplate: (String, Float, Float, Float, Float, Boolean, String) -> Unit,
    onDismiss: () -> Unit
) {
    val s = LocalAppStrings.current
    var tabIndex by remember { mutableIntStateOf(0) }

    var tmplName by remember { mutableStateOf("") }
    var tmplLength by remember { mutableStateOf("120") }
    var tmplWidth by remember { mutableStateOf("80") }
    var tmplHeight by remember { mutableStateOf("145") }
    var tmplWeight by remember { mutableStateOf("450") }
    var tmplStackable by remember { mutableStateOf(true) }
    var selectedColorHex by remember { mutableStateOf("#2196F3") }

    val colorChoices = listOf(
        "#2196F3", "#4CAF50", "#FF9800", "#E91E63", "#9C27B0", "#00BCD4", "#FF5722"
    )

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Default.Inventory,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(28.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(s.templatesTitle)
            }
        },
        text = {
            Column(modifier = Modifier.fillMaxWidth()) {
                PrimaryTabRow(selectedTabIndex = tabIndex) {
                    Tab(
                        selected = tabIndex == 0,
                        onClick = { tabIndex = 0 },
                        text = { Text(s.savedTemplates) }
                    )
                    Tab(
                        selected = tabIndex == 1,
                        onClick = { tabIndex = 1 },
                        text = { Text(s.createTemplate) }
                    )
                }

                Spacer(modifier = Modifier.height(16.dp))

                if (tabIndex == 0) {
                    LazyColumn(
                        modifier = Modifier.height(320.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(templates) { template ->
                            Card(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { onSelectTemplateToAdd(template); onDismiss() },
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                            ) {
                                Row(
                                    modifier = Modifier.padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(24.dp)
                                            .clip(CircleShape)
                                            .background(Color(template.colorHex))
                                    )
                                    Spacer(modifier = Modifier.width(12.dp))

                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = template.name,
                                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
                                        )
                                        Text(
                                            text = "${template.lengthCm.toInt()}x${template.widthCm.toInt()}x${template.heightCm.toInt()} cm • ${template.weightKg.toInt()} kg • ${if (template.isStackable) "Stackable" else "Non-Stackable"}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }

                                    Button(
                                        onClick = { onSelectTemplateToAdd(template); onDismiss() },
                                        shape = RoundedCornerShape(10.dp)
                                    ) {
                                        Text("+ Add")
                                    }
                                }
                            }
                        }
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .height(320.dp)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        OutlinedTextField(
                            value = tmplName,
                            onValueChange = { tmplName = it },
                            label = { Text(s.templateNameLabel) },
                            placeholder = { Text("Standard Auto Parts Crate") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = tmplLength,
                                onValueChange = { tmplLength = it },
                                label = { Text(s.lengthCm) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = tmplWidth,
                                onValueChange = { tmplWidth = it },
                                label = { Text(s.widthCm) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = tmplHeight,
                                onValueChange = { tmplHeight = it },
                                label = { Text(s.heightCm) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = tmplWeight,
                                onValueChange = { tmplWeight = it },
                                label = { Text(s.weightKg) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(s.stackableDesc)
                            Switch(
                                checked = tmplStackable,
                                onCheckedChange = { tmplStackable = it }
                            )
                        }

                        Text(s.colorTag, style = MaterialTheme.typography.labelMedium)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(colorChoices) { colorHex ->
                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                        .background(try { Color(android.graphics.Color.parseColor(colorHex)) } catch (_: Exception) { Color.Blue })
                                        .border(
                                            width = if (colorHex == selectedColorHex) 3.dp else 0.dp,
                                            color = if (colorHex == selectedColorHex) Color.White else Color.Transparent,
                                            shape = CircleShape
                                        )
                                        .clickable { selectedColorHex = colorHex }
                                )
                            }
                        }

                        Button(
                            onClick = {
                                val l = tmplLength.toFloatOrNull() ?: 120f
                                val w = tmplWidth.toFloatOrNull() ?: 80f
                                val h = tmplHeight.toFloatOrNull() ?: 145f
                                val wt = tmplWeight.toFloatOrNull() ?: 450f
                                onSaveTemplate(tmplName, l, w, h, wt, tmplStackable, selectedColorHex)
                            },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = tmplName.isNotBlank()
                        ) {
                            Icon(imageVector = Icons.Default.Add, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(s.saveTemplateLibrary)
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text(s.close)
            }
        }
    )
}
