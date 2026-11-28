package com.example.booking.ui

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.booking.data.model.BookingStatus
import com.example.booking.data.sample.SampleData
import com.example.booking.ui.components.BookingSuccessDialog
import com.example.booking.ui.components.DigitalPassDialog
import com.example.booking.ui.screens.ExploreScreen
import com.example.booking.ui.screens.FavoritesScreen
import com.example.booking.ui.screens.MyBookingsScreen
import com.example.booking.ui.screens.PropertyDetailModal

sealed class NavItem(val route: String, val title: String, val icon: ImageVector) {
    object Explore : NavItem("explore", "Explore", Icons.Default.Search)
    object Favorites : NavItem("favorites", "Saved", Icons.Default.Favorite)
    object Bookings : NavItem("bookings", "Bookings", Icons.Default.ConfirmationNumber)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreen(
    viewModel: BookingViewModel = viewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    var selectedTab by remember { mutableIntStateOf(0) }

    val upcomingCount = uiState.userBookings.count { it.status == BookingStatus.UPCOMING }

    val navItems = listOf(
        NavItem.Explore,
        NavItem.Favorites,
        NavItem.Bookings
    )

    val favoriteProperties = SampleData.sampleProperties.filter {
        uiState.favoriteIds.contains(it.id)
    }

    Scaffold(
        bottomBar = {
            NavigationBar {
                navItems.forEachIndexed { index, item ->
                    NavigationBarItem(
                        selected = selectedTab == index,
                        onClick = { selectedTab = index },
                        icon = {
                            if (item == NavItem.Bookings && upcomingCount > 0) {
                                BadgedBox(
                                    badge = { Badge { Text("$upcomingCount") } }
                                ) {
                                    Icon(imageVector = item.icon, contentDescription = item.title)
                                }
                            } else {
                                Icon(imageVector = item.icon, contentDescription = item.title)
                            }
                        },
                        label = { Text(item.title) }
                    )
                }
            }
        }
    ) { innerPadding ->
        BoxModifierContainer(modifier = Modifier.padding(innerPadding)) {
            when (selectedTab) {
                0 -> ExploreScreen(
                    properties = uiState.properties,
                    searchQuery = uiState.searchQuery,
                    onSearchQueryChanged = viewModel::onSearchQueryChanged,
                    selectedCategory = uiState.selectedCategory,
                    onCategorySelected = viewModel::onCategorySelected,
                    favoriteIds = uiState.favoriteIds,
                    onToggleFavorite = viewModel::toggleFavorite,
                    onSelectProperty = viewModel::selectProperty
                )
                1 -> FavoritesScreen(
                    favoriteProperties = favoriteProperties,
                    favoriteIds = uiState.favoriteIds,
                    onToggleFavorite = viewModel::toggleFavorite,
                    onSelectProperty = viewModel::selectProperty,
                    onGoToExplore = { selectedTab = 0 }
                )
                2 -> MyBookingsScreen(
                    bookings = uiState.userBookings,
                    onViewPass = viewModel::showPass,
                    onCancelBooking = viewModel::cancelBooking,
                    onUpdateNotes = viewModel::updateBookingNotes,
                    onGoToExplore = { selectedTab = 0 }
                )
            }
        }
    }

    // Property Details Modal Sheet
    uiState.selectedProperty?.let { property ->
        PropertyDetailModal(
            property = property,
            onDismiss = { viewModel.selectProperty(null) },
            onConfirmBooking = { prop, checkIn, checkOut, nights, guests, notes ->
                viewModel.createBooking(prop, checkIn, checkOut, nights, guests, notes)
            }
        )
    }

    // Booking Success Dialog
    uiState.createdBookingReference?.let { ref ->
        BookingSuccessDialog(
            bookingReference = ref,
            onDismiss = viewModel::dismissBookingSuccess,
            onGoToBookings = {
                viewModel.dismissBookingSuccess()
                selectedTab = 2
            }
        )
    }

    // Digital Pass Dialog
    uiState.selectedBookingForPass?.let { booking ->
        DigitalPassDialog(
            booking = booking,
            onDismiss = viewModel::dismissPass
        )
    }
}

@Composable
private fun BoxModifierContainer(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    androidx.compose.foundation.layout.Box(
        modifier = modifier.fillMaxSize()
    ) {
        content()
    }
}
