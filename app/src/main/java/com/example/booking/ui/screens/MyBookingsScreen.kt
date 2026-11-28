package com.example.booking.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.PrimaryScrollableTabRow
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.booking.data.model.BookingEntity
import com.example.booking.data.model.BookingStatus
import com.example.booking.ui.components.BookingCard

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyBookingsScreen(
    bookings: List<BookingEntity>,
    onViewPass: (BookingEntity) -> Unit,
    onCancelBooking: (Long) -> Unit,
    onUpdateNotes: (Long, String) -> Unit,
    onGoToExplore: () -> Unit,
    modifier: Modifier = Modifier
) {
    var selectedTabIndex by remember { mutableIntStateOf(0) }
    var editingBooking by remember { mutableStateOf<BookingEntity?>(null) }
    var editingNoteText by remember { mutableStateOf("") }

    val tabTitles = listOf("All", "Upcoming", "Completed", "Cancelled")

    val filteredBookings = when (selectedTabIndex) {
        1 -> bookings.filter { it.status == BookingStatus.UPCOMING }
        2 -> bookings.filter { it.status == BookingStatus.COMPLETED }
        3 -> bookings.filter { it.status == BookingStatus.CANCELLED }
        else -> bookings
    }

    Column(modifier = modifier.fillMaxSize()) {
        Text(
            text = "My Bookings",
            style = MaterialTheme.typography.headlineMedium.copy(
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground
            ),
            modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp)
        )

        PrimaryScrollableTabRow(
            selectedTabIndex = selectedTabIndex,
            edgePadding = 20.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            tabTitles.forEachIndexed { index, title ->
                val count = when (index) {
                    1 -> bookings.count { it.status == BookingStatus.UPCOMING }
                    2 -> bookings.count { it.status == BookingStatus.COMPLETED }
                    3 -> bookings.count { it.status == BookingStatus.CANCELLED }
                    else -> bookings.size
                }
                Tab(
                    selected = selectedTabIndex == index,
                    onClick = { selectedTabIndex = index },
                    text = {
                        Text(
                            text = "$title ($count)",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = if (selectedTabIndex == index) FontWeight.Bold else FontWeight.Normal
                            )
                        )
                    }
                )
            }
        }

        if (filteredBookings.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(32.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(
                        imageVector = Icons.Default.ConfirmationNumber,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(64.dp)
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = "No ${tabTitles[selectedTabIndex].lowercase()} bookings found",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold)
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Explore top rated stays and create your first reservation!",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(20.dp))
                    Button(
                        onClick = onGoToExplore,
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text(text = "Explore Places")
                    }
                }
            }
        } else {
            LazyColumn(
                contentPadding = PaddingValues(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                modifier = Modifier.fillMaxSize()
            ) {
                items(
                    items = filteredBookings,
                    key = { it.id }
                ) { booking ->
                    BookingCard(
                        booking = booking,
                        onViewPass = { onViewPass(booking) },
                        onCancel = { onCancelBooking(booking.id) },
                        onEditNotes = {
                            editingBooking = booking
                            editingNoteText = booking.notes
                        }
                    )
                }
            }
        }
    }

    // Edit Notes Dialog
    editingBooking?.let { booking ->
        AlertDialog(
            onDismissRequest = { editingBooking = null },
            title = { Text(text = "Edit Special Requests") },
            text = {
                OutlinedTextField(
                    value = editingNoteText,
                    onValueChange = { editingNoteText = it },
                    label = { Text("Notes / Requests") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp)
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        onUpdateNotes(booking.id, editingNoteText)
                        editingBooking = null
                    }
                ) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { editingBooking = null }) {
                    Text("Cancel")
                }
            }
        )
    }
}
