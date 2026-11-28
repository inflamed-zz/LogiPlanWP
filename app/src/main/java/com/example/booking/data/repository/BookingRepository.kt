package com.example.booking.data.repository

import com.example.booking.data.local.BookingDao
import com.example.booking.data.model.BookingEntity
import com.example.booking.data.model.BookingStatus
import com.example.booking.data.model.Property
import com.example.booking.data.model.PropertyCategory
import com.example.booking.data.sample.SampleData
import kotlinx.coroutines.flow.Flow
import java.util.UUID

class BookingRepository(private val bookingDao: BookingDao) {

    fun getAvailableProperties(): List<Property> {
        return SampleData.sampleProperties
    }

    fun getPropertyById(id: String): Property? {
        return SampleData.sampleProperties.find { it.id == id }
    }

    fun filterProperties(query: String, category: PropertyCategory): List<Property> {
        return SampleData.sampleProperties.filter { property ->
            val matchesCategory = category == PropertyCategory.ALL || property.category == category
            val matchesQuery = query.isBlank() ||
                    property.name.contains(query, ignoreCase = true) ||
                    property.location.contains(query, ignoreCase = true) ||
                    property.description.contains(query, ignoreCase = true)
            matchesCategory && matchesQuery
        }
    }

    fun getAllBookings(): Flow<List<BookingEntity>> {
        return bookingDao.getAllBookings()
    }

    fun getBookingsByStatus(status: BookingStatus): Flow<List<BookingEntity>> {
        return bookingDao.getBookingsByStatus(status)
    }

    suspend fun createBooking(
        property: Property,
        checkInDate: String,
        checkOutDate: String,
        numberOfNights: Int,
        guests: Int,
        notes: String = ""
    ): Long {
        val reference = "BK-" + UUID.randomUUID().toString().take(6).uppercase()
        val totalPrice = property.pricePerNight * numberOfNights
        val entity = BookingEntity(
            bookingReference = reference,
            propertyId = property.id,
            propertyName = property.name,
            propertyCategory = property.category.displayName,
            location = property.location,
            checkInDate = checkInDate,
            checkOutDate = checkOutDate,
            numberOfNights = numberOfNights,
            guests = guests,
            totalPrice = totalPrice,
            status = BookingStatus.UPCOMING,
            notes = notes
        )
        return bookingDao.insertBooking(entity)
    }

    suspend fun cancelBooking(bookingId: Long) {
        bookingDao.updateBookingStatus(bookingId, BookingStatus.CANCELLED)
    }

    suspend fun completeBooking(bookingId: Long) {
        bookingDao.updateBookingStatus(bookingId, BookingStatus.COMPLETED)
    }

    suspend fun updateBookingNotes(bookingId: Long, notes: String) {
        bookingDao.updateBookingNotes(bookingId, notes)
    }

    suspend fun deleteBooking(bookingId: Long) {
        bookingDao.deleteBooking(bookingId)
    }
}
