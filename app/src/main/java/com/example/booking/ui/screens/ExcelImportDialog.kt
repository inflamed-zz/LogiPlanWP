package com.example.booking.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.ui.i18n.LocalAppStrings
import java.util.UUID

@Composable
fun ExcelImportDialog(
    onImportSuccess: (List<PalletOrderItem>) -> Unit,
    onDismiss: () -> Unit
) {
    val s = LocalAppStrings.current
    var rawCsvText by remember {
        mutableStateOf(
            "EU Pallet - Auto Parts, 120, 80, 145, 450, 10\n" +
            "Industrial Crate - Gearboxes, 120, 100, 160, 850, 4\n" +
            "Oversized Box, 200, 100, 180, 600, 2"
        )
    }

    var parseError by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Default.GridOn,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(24.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(s.importCsvTitle)
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(300.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "Paste CSV lines in format:\nName, Length(cm), Width(cm), Height(cm), Weight(kg), Quantity",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                OutlinedTextField(
                    value = rawCsvText,
                    onValueChange = {
                        rawCsvText = it
                        parseError = null
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp),
                    shape = RoundedCornerShape(10.dp)
                )

                parseError?.let { err ->
                    Text(
                        text = err,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    try {
                        val parsedItems = mutableListOf<PalletOrderItem>()
                        val lines = rawCsvText.lines().filter { it.isNotBlank() }
                        for (line in lines) {
                            val parts = line.split(",").map { it.trim() }
                            if (parts.size >= 6) {
                                val name = parts[0]
                                val l = parts[1].toDouble()
                                val w = parts[2].toDouble()
                                val h = parts[3].toDouble()
                                val weight = parts[4].toDouble()
                                val qty = parts[5].toInt()

                                parsedItems.add(
                                    PalletOrderItem(
                                        templateId = UUID.randomUUID().toString(),
                                        name = name,
                                        lengthCm = l,
                                        widthCm = w,
                                        heightCm = h,
                                        weightKg = weight,
                                        quantity = qty,
                                        isStackable = true
                                    )
                                )
                            }
                        }
                        if (parsedItems.isNotEmpty()) {
                            onImportSuccess(parsedItems)
                            onDismiss()
                        } else {
                            parseError = "No valid lines found. Check CSV format."
                        }
                    } catch (e: Exception) {
                        parseError = "Format error: ${e.localizedMessage}"
                    }
                }
            ) {
                Text(s.importItems)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(s.cancel)
            }
        }
    )
}
