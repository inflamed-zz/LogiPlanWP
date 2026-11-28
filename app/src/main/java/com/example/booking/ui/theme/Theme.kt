package com.example.booking.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext

private val LoggyDarkColorScheme = darkColorScheme(
    primary = LoggyNeonGreen,
    onPrimary = LoggyDarkBg,
    primaryContainer = LoggyCardBg,
    onPrimaryContainer = LoggyTextPrimary,
    secondary = LoggyBlueAccent,
    onSecondary = LoggyTextPrimary,
    background = LoggyDarkBg,
    onBackground = LoggyTextPrimary,
    surface = LoggyPanelBg,
    onSurface = LoggyTextPrimary,
    surfaceVariant = LoggyCardBg,
    onSurfaceVariant = LoggyTextSecondary,
    outline = LoggyBorder
)

@Composable
fun BookingTheme(
    darkTheme: Boolean = true, // Default to dark theme like Loggy
    dynamicColor: Boolean = false,
    content: @Composable () -> Unit
) {
    val colorScheme = LoggyDarkColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
