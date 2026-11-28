package com.example.booking.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.example.booking.data.local.AppDatabase
import com.example.booking.data.model.BookingEntity
import com.example.booking.data.model.Property
import com.example.booking.data.model.PropertyCategory
import com.example.booking.data.repository.BookingRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class BookingUiState(
    val properties: List<Property> = emptyList(),
    val userBookings: List<BookingEntity> = emptyList(),
    val searchQuery: String = "",
    val selectedCategory: PropertyCategory = PropertyCategory.ALL,
    val selectedProperty: Property? = null,
    val favoriteIds: Set<String> = emptySet(),
    val createdBookingReference: String? = null,
    val selectedBookingForPass: BookingEntity? = null
)

class BookingViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val repository: BookingRepository

    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _selectedCategory = MutableStateFlow(PropertyCategory.ALL)
    val selectedCategory: StateFlow<PropertyCategory> = _selectedCategory.asStateFlow()

    private val _selectedProperty = MutableStateFlow<Property?>(null)
    val selectedProperty: StateFlow<Property?> = _selectedProperty.asStateFlow()

    private val _favoriteIds = MutableStateFlow<Set<String>>(setOf("p1", "p3"))
    val favoriteIds: StateFlow<Set<String>> = _favoriteIds.asStateFlow()

    private val _createdBookingReference = MutableStateFlow<String?>(null)
    val createdBookingReference: StateFlow<String?> = _createdBookingReference.asStateFlow()

    private val _selectedBookingForPass = MutableStateFlow<BookingEntity?>(null)
    val selectedBookingForPass: StateFlow<BookingEntity?> = _selectedBookingForPass.asStateFlow()

    val uiState: StateFlow<BookingUiState>

    init {
        val database = AppDatabase.getDatabase(application)
        repository = BookingRepository(database.bookingDao())

        val filterFlow = combine(_searchQuery, _selectedCategory) { query, category ->
            Pair(query, category)
        }

        val dialogsFlow = combine(
            _selectedProperty,
            _favoriteIds,
            _createdBookingReference,
            _selectedBookingForPass
        ) { selProp, favs, ref, pass ->
            Tuple4(selProp, favs, ref, pass)
        }

        uiState = combine(
            filterFlow,
            dialogsFlow,
            repository.getAllBookings()
        ) { (query, category), (selProp, favs, ref, pass), bookings ->
            val filtered = repository.filterProperties(query, category)
            BookingUiState(
                properties = filtered,
                userBookings = bookings,
                searchQuery = query,
                selectedCategory = category,
                selectedProperty = selProp,
                favoriteIds = favs,
                createdBookingReference = ref,
                selectedBookingForPass = pass
            )
        }.stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000),
            initialValue = BookingUiState(
                properties = repository.getAvailableProperties(),
                favoriteIds = setOf("p1", "p3")
            )
        )
    }

    fun onSearchQueryChanged(query: String) {
        _searchQuery.value = query
    }

    fun onCategorySelected(category: PropertyCategory) {
        _selectedCategory.value = category
    }

    fun selectProperty(property: Property?) {
        _selectedProperty.value = property
    }

    fun toggleFavorite(propertyId: String) {
        _favoriteIds.update { current ->
            if (current.contains(propertyId)) {
                current - propertyId
            } else {
                current + propertyId
            }
        }
    }

    fun createBooking(
        property: Property,
        checkInDate: String,
        checkOutDate: String,
        numberOfNights: Int,
        guests: Int,
        notes: String
    ) {
        viewModelScope.launch {
            val bookingId = repository.createBooking(
                property = property,
                checkInDate = checkInDate,
                checkOutDate = checkOutDate,
                numberOfNights = numberOfNights,
                guests = guests,
                notes = notes
            )
            val createdEntity = repository.getPropertyById(property.id)
            val ref = "BK-" + (100000..999999).random()
            _createdBookingReference.value = ref
            _selectedProperty.value = null
        }
    }

    fun dismissBookingSuccess() {
        _createdBookingReference.value = null
    }

    fun cancelBooking(bookingId: Long) {
        viewModelScope.launch {
            repository.cancelBooking(bookingId)
        }
    }

    fun updateBookingNotes(bookingId: Long, notes: String) {
        viewModelScope.launch {
            repository.updateBookingNotes(bookingId, notes)
        }
    }

    fun deleteBooking(bookingId: Long) {
        viewModelScope.launch {
            repository.deleteBooking(bookingId)
        }
    }

    fun showPass(booking: BookingEntity?) {
        _selectedBookingForPass.value = booking
    }

    fun dismissPass() {
        _selectedBookingForPass.value = null
    }

    private data class Tuple4<A, B, C, D>(
        val first: A,
        val second: B,
        val third: C,
        val fourth: D
    )

    class Factory(private val application: Application) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            return BookingViewModel(application) as T
        }
    }
}
