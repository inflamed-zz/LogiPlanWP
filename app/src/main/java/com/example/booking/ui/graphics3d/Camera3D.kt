package com.example.booking.ui.graphics3d

import androidx.compose.ui.geometry.Offset

enum class CameraPreset {
    ISOMETRIC,
    TOP,
    SIDE,
    REAR
}

data class Camera3DState(
    val yawDeg: Float = 35f,
    val pitchDeg: Float = 25f,
    val zoomScale: Float = 1.0f,
    val panOffset: Offset = Offset.Zero
) {
    fun applyPreset(preset: CameraPreset): Camera3DState {
        return when (preset) {
            CameraPreset.ISOMETRIC -> copy(yawDeg = 35f, pitchDeg = 25f, panOffset = Offset.Zero)
            CameraPreset.TOP -> copy(yawDeg = 0f, pitchDeg = 89f, panOffset = Offset.Zero)
            CameraPreset.SIDE -> copy(yawDeg = 90f, pitchDeg = 0f, panOffset = Offset.Zero)
            CameraPreset.REAR -> copy(yawDeg = 180f, pitchDeg = 0f, panOffset = Offset.Zero)
        }
    }
}
