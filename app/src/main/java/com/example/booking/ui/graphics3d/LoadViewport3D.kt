package com.example.booking.ui.graphics3d

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.booking.R
import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.ManualMoveOutcome
import com.example.booking.data.model.PlacedPallet
import com.example.booking.data.model.UnplacedPallet
import com.example.booking.data.model.VehicleSpec
import com.example.booking.domain.packing.LoadPacker3D
import com.example.booking.ui.theme.LoggyCardBg
import com.example.booking.ui.theme.LoggyDarkBg
import com.example.booking.ui.theme.LoggyNeonGreen
import com.example.booking.ui.theme.LoggyPanelBg
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

data class ViewportCamera(
    val yawDeg: Float = -35f,
    val pitchDeg: Float = 24f,
    val zoom: Float = 1.0f,
    val panOffset: Offset = Offset.Zero
)

private data class Vec3(val x: Double, val y: Double, val z: Double)

private class IsoProjector(
    private val vehicle: VehicleSpec,
    private val camera: ViewportCamera,
    private val canvasSize: androidx.compose.ui.geometry.Size
) {
    private val cx = vehicle.lengthCm / 2.0
    private val cy = vehicle.heightCm / 2.0
    private val cz = vehicle.widthCm / 2.0

    private val yawRad = Math.toRadians(camera.yawDeg.toDouble())
    private val pitchRad = Math.toRadians(camera.pitchDeg.toDouble())

    private val cosYaw = cos(yawRad)
    private val sinYaw = sin(yawRad)
    private val cosPitch = cos(pitchRad)
    private val sinPitch = sin(pitchRad)

    val scale: Float by lazy {
        val maxSpan = maxOf(vehicle.lengthCm, vehicle.widthCm * 2.2, vehicle.heightCm * 1.8).coerceAtLeast(100.0)
        val baseDim = min(canvasSize.width, canvasSize.height).coerceAtLeast(200f)
        ((baseDim * 0.56f) / maxSpan.toFloat()) * camera.zoom.coerceIn(0.35f, 3.5f)
    }

    private val originScreen = Offset(
        x = canvasSize.width * 0.5f + camera.panOffset.x,
        y = canvasSize.height * 0.56f + camera.panOffset.y
    )

    fun projectWithDepth(pt: Vec3): Pair<Offset, Double> {
        val dx = pt.x - cx
        val dy = pt.y - cy
        val dz = pt.z - cz

        val rx = dx * cosYaw - dz * sinYaw
        val rz = dx * sinYaw + dz * cosYaw

        val ry = dy * cosPitch - rz * sinPitch
        val depth = dy * sinPitch + rz * cosPitch

        val screenX = originScreen.x + (rx * scale).toFloat()
        val screenY = originScreen.y - (ry * scale).toFloat()
        return Offset(screenX, screenY) to depth
    }

    fun project(pt: Vec3): Offset = projectWithDepth(pt).first

    fun screenDeltaToXzDelta(screenDelta: Offset): Pair<Double, Double> {
        val invScale = 1.0 / scale.coerceAtLeast(0.01f)
        val dScreenX = screenDelta.x * invScale
        val dScreenY = -screenDelta.y * invScale

        val dRx = dScreenX
        val dRz = if (abs(sinPitch) > 0.15) -dScreenY / sinPitch else 0.0

        val deltaX = dRx * cosYaw + dRz * sinYaw
        val deltaZ = -dRx * sinYaw + dRz * cosYaw
        return deltaX to deltaZ
    }
}

private fun pointInPolygon(pt: Offset, poly: List<Offset>): Boolean {
    if (poly.size < 3) return false
    var inside = false
    var j = poly.lastIndex
    for (i in poly.indices) {
        val xi = poly[i].x
        val yi = poly[i].y
        val xj = poly[j].x
        val yj = poly[j].y

        val intersect = ((yi > pt.y) != (yj > pt.y)) &&
            (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi).takeIf { abs(it) > 1e-5f } ?: 1e-5f) + xi)
        if (intersect) inside = !inside
        j = i
    }
    return inside
}

private data class BoxCorners(
    val p000: Vec3, val p100: Vec3, val p101: Vec3, val p001: Vec3,
    val p010: Vec3, val p110: Vec3, val p111: Vec3, val p011: Vec3
) {
    fun faces(): List<List<Vec3>> = listOf(
        listOf(p010, p110, p111, p011), // Top (+Y)
        listOf(p000, p100, p101, p001), // Bottom (-Y)
        listOf(p100, p110, p111, p101), // Rear (+X)
        listOf(p000, p010, p011, p001), // Front (-X)
        listOf(p001, p101, p111, p011), // Right (+Z)
        listOf(p000, p100, p110, p010)  // Left (-Z)
    )
}

private fun makeBoxCorners(x: Double, y: Double, z: Double, l: Double, h: Double, w: Double): BoxCorners =
    BoxCorners(
        p000 = Vec3(x, y, z),
        p100 = Vec3(x + l, y, z),
        p101 = Vec3(x + l, y, z + w),
        p001 = Vec3(x, y, z + w),
        p010 = Vec3(x, y + h, z),
        p110 = Vec3(x + l, y + h, z),
        p111 = Vec3(x + l, y + h, z + w),
        p011 = Vec3(x, y + h, z + w)
    )

private fun hitTestPallet(
    tapPoint: Offset,
    pallets: List<PlacedPallet>,
    projector: IsoProjector
): PlacedPallet? {
    val candidates = pallets.mapNotNull { pallet ->
        val box = makeBoxCorners(
            pallet.x, pallet.y, pallet.z,
            pallet.lengthCm, pallet.heightCm, pallet.widthCm
        )
        val faces = box.faces()
        val frontmostFaceDepth = faces.minOfOrNull { face ->
            face.map { pt -> projector.projectWithDepth(pt).second }.average()
        } ?: Double.MAX_VALUE

        val hit = faces.any { face ->
            val projectedPoly = face.map { pt -> projector.project(pt) }
            pointInPolygon(tapPoint, projectedPoly)
        }
        if (hit) Pair(pallet, frontmostFaceDepth) else null
    }

    return candidates.minByOrNull { it.second }?.first
}

@Composable
fun LoadViewport3D(
    packer: LoadPacker3D,
    plan: LoadPlanResult,
    enableSnapping: Boolean = true,
    onPlanUpdated: (LoadPlanResult, ManualMoveOutcome?) -> Unit,
    modifier: Modifier = Modifier
) {
    val textMeasurer = rememberTextMeasurer()

    var camera by remember { mutableStateOf(ViewportCamera()) }
    var selectedPalletId by remember { mutableStateOf<String?>(null) }
    var activeMoveOutcome by remember { mutableStateOf<ManualMoveOutcome?>(null) }
    var dragStartAnchorPos by remember { mutableStateOf<Vec3?>(null) }
    var accumulatedXzDelta by remember { mutableStateOf(0.0 to 0.0) }
    var canvasSize by remember { mutableStateOf(androidx.compose.ui.geometry.Size.Zero) }

    val selectedPallet = plan.placedPallets.find { it.instanceId == selectedPalletId }

    val currentPlan by rememberUpdatedState(plan)
    val currentCamera by rememberUpdatedState(camera)
    val currentSelectedId by rememberUpdatedState(selectedPalletId)
    val currentSnapping by rememberUpdatedState(enableSnapping)

    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(LoggyDarkBg)
            .border(1.dp, Color(0xFF1E293B), RoundedCornerShape(14.dp))
    ) {
        ViewportToolbar(
            camera = camera,
            selectedPallet = selectedPallet,
            moveOutcome = activeMoveOutcome,
            onCameraChange = { camera = it },
            onRotateSelected = {
                val id = selectedPalletId ?: return@ViewportToolbar
                val outcome = packer.rotatePlacedPallet(
                    vehicle = plan.vehicle,
                    currentPlaced = plan.placedPallets,
                    instanceId = id
                ) ?: return@ViewportToolbar

                val updatedPlaced = plan.placedPallets.map {
                    if (it.instanceId == id) outcome.pallet else it
                }
                val updatedPlan = packer.recalculatePlan(
                    vehicle = plan.vehicle,
                    placedPallets = updatedPlaced,
                    unplacedPallets = plan.unplacedPallets,
                    existingRecommendation = plan.upgradeRecommendation
                )
                activeMoveOutcome = outcome
                onPlanUpdated(updatedPlan, outcome)
            },
            onToggleStackTier = {
                val pallet = selectedPallet ?: return@ViewportToolbar
                val targetY = if (pallet.y > 0.5) {
                    0.0
                } else {
                    plan.placedPallets
                        .filter { it.instanceId != pallet.instanceId && it.effectiveStackable }
                        .filter { other ->
                            (pallet.x < other.maxX - 0.1) && (pallet.x + pallet.lengthCm > other.x + 0.1) &&
                                (pallet.z < other.maxZ - 0.1) && (pallet.z + pallet.widthCm > other.z + 0.1)
                        }
                        .maxOfOrNull { it.maxY } ?: 0.0
                }

                val outcome = packer.proposeManualMove(
                    vehicle = plan.vehicle,
                    currentPlaced = plan.placedPallets,
                    instanceId = pallet.instanceId,
                    rawX = pallet.x,
                    rawY = targetY,
                    rawZ = pallet.z,
                    snapThresholdCm = if (enableSnapping) 8.0 else 0.0
                )
                val updatedPlaced = plan.placedPallets.map {
                    if (it.instanceId == pallet.instanceId) outcome.pallet else it
                }
                val updatedPlan = packer.recalculatePlan(
                    vehicle = plan.vehicle,
                    placedPallets = updatedPlaced,
                    unplacedPallets = plan.unplacedPallets,
                    existingRecommendation = plan.upgradeRecommendation
                )
                activeMoveOutcome = outcome
                onPlanUpdated(updatedPlan, outcome)
            }
        )

        activeMoveOutcome?.let { outcome ->
            if (!outcome.isValidPlacement && outcome.validationErrors.isNotEmpty()) {
                Surface(
                    color = Color(0xFF7F1D1D),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Text(
                        text = "Placement Warning: ${outcome.validationErrors.joinToString(" • ")}",
                        color = Color(0xFFFECACA),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                    )
                }
            }
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            // Soft faded Wellplast hero background in the upper-middle of the 3D viewport
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth(0.76f)
                    .fillMaxHeight(0.46f)
            ) {
                Image(
                    painter = painterResource(id = R.drawable.wellplast_bg),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .alpha(0.22f)
                )
                // Soft vignette fade on bottom & sides into LoggyDarkBg
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                0.0f to Color.Transparent,
                                0.55f to LoggyDarkBg.copy(alpha = 0.35f),
                                1.0f to LoggyDarkBg
                            )
                        )
                )
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.horizontalGradient(
                                0.0f to LoggyDarkBg,
                                0.22f to Color.Transparent,
                                0.78f to Color.Transparent,
                                1.0f to LoggyDarkBg
                            )
                        )
                )
            }

            // Soft seamless WP LogiPlan emblem in top-left of 3D viewport
            Image(
                painter = painterResource(id = R.drawable.wp_logo),
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(horizontal = 12.dp, vertical = 10.dp)
                    .size(width = 84.dp, height = 76.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .alpha(0.48f)
            )

            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    // 1. Touch Multi-finger Pinch-to-Zoom & 2-Finger Pan
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, zoomFactor, _ ->
                            if (zoomFactor != 1.0f || pan != Offset.Zero) {
                                camera = currentCamera.copy(
                                    zoom = (currentCamera.zoom * zoomFactor).coerceIn(0.35f, 3.5f),
                                    panOffset = if (zoomFactor != 1.0f) {
                                        currentCamera.panOffset + pan
                                    } else {
                                        currentCamera.panOffset
                                    }
                                )
                            }
                        }
                    }
                    // 2. Mouse Scroll Wheel Zoom for desktop/large-screen
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) {
                                val event = awaitPointerEvent()
                                if (event.type == PointerEventType.Scroll) {
                                    val scrollDeltaY = event.changes.firstOrNull()?.scrollDelta?.y ?: 0f
                                    if (scrollDeltaY != 0f) {
                                        val factor = if (scrollDeltaY < 0f) 1.1f else 0.9f
                                        camera = currentCamera.copy(
                                            zoom = (currentCamera.zoom * factor).coerceIn(0.35f, 3.5f)
                                        )
                                    }
                                }
                            }
                        }
                    }
                    // 3. Single-tap selection
                    .pointerInput(Unit) {
                        detectTapGestures(
                            onTap = { tapOffset ->
                                val projector = IsoProjector(
                                    vehicle = currentPlan.vehicle,
                                    camera = currentCamera,
                                    canvasSize = canvasSize
                                )
                                val hit = hitTestPallet(tapOffset, currentPlan.placedPallets, projector)
                                selectedPalletId = hit?.instanceId
                                if (hit == null) activeMoveOutcome = null
                            }
                        )
                    }
                    // 4. Single-finger / mouse drag for 3D Orbiting or Pallet Drag & Snapping
                    .pointerInput(Unit) {
                        detectDragGestures(
                            onDragStart = { startOffset ->
                                val projector = IsoProjector(
                                    vehicle = currentPlan.vehicle,
                                    camera = currentCamera,
                                    canvasSize = canvasSize
                                )
                                val hitPallet = hitTestPallet(startOffset, currentPlan.placedPallets, projector)
                                if (hitPallet != null) {
                                    selectedPalletId = hitPallet.instanceId
                                    dragStartAnchorPos = Vec3(hitPallet.x, hitPallet.y, hitPallet.z)
                                    accumulatedXzDelta = 0.0 to 0.0
                                } else {
                                    dragStartAnchorPos = null
                                }
                            },
                            onDrag = { change, dragAmount ->
                                change.consume()
                                val projector = IsoProjector(
                                    vehicle = currentPlan.vehicle,
                                    camera = currentCamera,
                                    canvasSize = canvasSize
                                )
                                val activeId = currentSelectedId
                                val startPos = dragStartAnchorPos

                                if (activeId != null && startPos != null) {
                                    val (dX, dZ) = projector.screenDeltaToXzDelta(dragAmount)
                                    val newDx = accumulatedXzDelta.first + dX
                                    val newDz = accumulatedXzDelta.second + dZ
                                    accumulatedXzDelta = newDx to newDz

                                    val outcome = packer.proposeManualMove(
                                        vehicle = currentPlan.vehicle,
                                        currentPlaced = currentPlan.placedPallets,
                                        instanceId = activeId,
                                        rawX = startPos.x + newDx,
                                        rawY = startPos.y,
                                        rawZ = startPos.z + newDz,
                                        snapThresholdCm = if (currentSnapping) 8.0 else 0.0
                                    )

                                    val updatedPlaced = currentPlan.placedPallets.map {
                                        if (it.instanceId == activeId) outcome.pallet else it
                                    }
                                    val updatedPlan = packer.recalculatePlan(
                                        vehicle = currentPlan.vehicle,
                                        placedPallets = updatedPlaced,
                                        unplacedPallets = currentPlan.unplacedPallets,
                                        existingRecommendation = currentPlan.upgradeRecommendation
                                    )
                                    activeMoveOutcome = outcome
                                    onPlanUpdated(updatedPlan, outcome)
                                } else {
                                    camera = currentCamera.copy(
                                        yawDeg = currentCamera.yawDeg + dragAmount.x * 0.45f,
                                        pitchDeg = (currentCamera.pitchDeg + dragAmount.y * 0.35f).coerceIn(5f, 85f)
                                    )
                                }
                            },
                            onDragEnd = {
                                dragStartAnchorPos = null
                                accumulatedXzDelta = 0.0 to 0.0
                            },
                            onDragCancel = {
                                dragStartAnchorPos = null
                                accumulatedXzDelta = 0.0 to 0.0
                            }
                        )
                    }
            ) {
                canvasSize = size
                val projector = IsoProjector(plan.vehicle, camera, size)

                drawVehicleFloorGrid(plan.vehicle, projector)

                val sortedPallets = plan.placedPallets.sortedByDescending { p ->
                    val center = Vec3(p.x + p.lengthCm / 2.0, p.y + p.heightCm / 2.0, p.z + p.widthCm / 2.0)
                    projector.projectWithDepth(center).second
                }

                val collidingSet = activeMoveOutcome?.collidingWithIds?.toSet() ?: emptySet()
                val movingInvalidId = activeMoveOutcome
                    ?.takeIf { !it.isValidPlacement }
                    ?.pallet?.instanceId

                for (pallet in sortedPallets) {
                    val isSelected = pallet.instanceId == selectedPalletId
                    val isColliding = pallet.instanceId in collidingSet || pallet.instanceId == movingInvalidId
                    draw3DPallet(
                        pallet = pallet,
                        projector = projector,
                        textMeasurer = textMeasurer,
                        isSelected = isSelected,
                        isColliding = isColliding
                    )
                }

                // Draw overflow pallets in a red staging bay behind the rear doors
                if (plan.unplacedPallets.isNotEmpty()) {
                    drawUnplacedStaging(plan.vehicle, plan.unplacedPallets, projector, textMeasurer)
                }

                drawVehicleWireframe(plan.vehicle, projector)
            }

            Text(
                text = "Scroll / Pinch to zoom • Drag empty space to orbit • Click & drag pallet to move • Tap pallet to rotate",
                color = Color(0xFF94A3B8),
                fontSize = 11.sp,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(10.dp)
                    .background(Color(0xCC020617), RoundedCornerShape(6.dp))
                    .padding(horizontal = 8.dp, vertical = 4.dp)
            )
        }
    }
}

@Composable
private fun ViewportToolbar(
    camera: ViewportCamera,
    selectedPallet: PlacedPallet?,
    moveOutcome: ManualMoveOutcome?,
    onCameraChange: (ViewportCamera) -> Unit,
    onRotateSelected: () -> Unit,
    onToggleStackTier: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(LoggyPanelBg)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ToolbarPillButton(
                text = "Isometric",
                isSelected = camera.yawDeg == -35f && camera.pitchDeg == 24f,
                onClick = { onCameraChange(ViewportCamera(yawDeg = -35f, pitchDeg = 24f, zoom = 1.0f)) }
            )
            ToolbarPillButton(
                text = "Top",
                isSelected = camera.pitchDeg >= 78f,
                onClick = { onCameraChange(camera.copy(yawDeg = 0f, pitchDeg = 82f, panOffset = Offset.Zero)) }
            )
            ToolbarPillButton(
                text = "Side",
                isSelected = camera.yawDeg == 0f && camera.pitchDeg <= 10f,
                onClick = { onCameraChange(camera.copy(yawDeg = 0f, pitchDeg = 6f, panOffset = Offset.Zero)) }
            )
            ToolbarPillButton(
                text = "Rear",
                isSelected = abs(camera.yawDeg - 90f) < 1f && camera.pitchDeg <= 15f,
                onClick = { onCameraChange(camera.copy(yawDeg = 90f, pitchDeg = 10f, panOffset = Offset.Zero)) }
            )
        }

        if (selectedPallet != null) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "#${selectedPallet.sequenceNumber} ${selectedPallet.name}",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )

                Button(
                    onClick = onRotateSelected,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = LoggyCardBg),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Icon(imageVector = Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Rotate 90°", fontSize = 11.sp, color = Color.White)
                }

                Button(
                    onClick = onToggleStackTier,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = LoggyCardBg),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Icon(imageVector = Icons.Default.SwapVert, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(if (selectedPallet.y > 0.5) "Drop Floor" else "Stack Top", fontSize = 11.sp, color = Color.White)
                }
            }
        } else if (moveOutcome?.snappedToFloor == true) {
            Text(
                text = "Snapped to Floor (Y = 0)",
                color = LoggyNeonGreen,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
private fun ToolbarPillButton(
    text: String,
    isSelected: Boolean,
    onClick: () -> Unit
) {
    OutlinedButton(
        onClick = onClick,
        modifier = Modifier.height(32.dp),
        shape = RoundedCornerShape(8.dp),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = if (isSelected) LoggyNeonGreen.copy(alpha = 0.2f) else LoggyCardBg,
            contentColor = if (isSelected) LoggyNeonGreen else Color.White
        ),
        border = androidx.compose.foundation.BorderStroke(
            width = 1.dp,
            color = if (isSelected) LoggyNeonGreen else Color(0xFF334155)
        ),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp)
    ) {
        Text(text = text, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

private fun DrawScope.drawVehicleFloorGrid(vehicle: VehicleSpec, projector: IsoProjector) {
    val floorColor = Color(0xFF0F172A)
    val gridColor = Color(0xFF1E293B)

    val f0 = projector.project(Vec3(0.0, 0.0, 0.0))
    val f1 = projector.project(Vec3(vehicle.lengthCm, 0.0, 0.0))
    val f2 = projector.project(Vec3(vehicle.lengthCm, 0.0, vehicle.widthCm))
    val f3 = projector.project(Vec3(0.0, 0.0, vehicle.widthCm))

    val floorPath = Path().apply {
        moveTo(f0.x, f0.y)
        lineTo(f1.x, f1.y)
        lineTo(f2.x, f2.y)
        lineTo(f3.x, f3.y)
        close()
    }
    drawPath(floorPath, color = floorColor)

    var x = 100.0
    while (x < vehicle.lengthCm) {
        val a = projector.project(Vec3(x, 0.0, 0.0))
        val b = projector.project(Vec3(x, 0.0, vehicle.widthCm))
        drawLine(gridColor, a, b, strokeWidth = 1f)
        x += 100.0
    }

    var z = 50.0
    while (z < vehicle.widthCm) {
        val a = projector.project(Vec3(0.0, 0.0, z))
        val b = projector.project(Vec3(vehicle.lengthCm, 0.0, z))
        drawLine(gridColor.copy(alpha = 0.6f), a, b, strokeWidth = 0.8f)
        z += 50.0
    }
}

private fun DrawScope.drawVehicleWireframe(vehicle: VehicleSpec, projector: IsoProjector) {
    val box = makeBoxCorners(0.0, 0.0, 0.0, vehicle.lengthCm, vehicle.heightCm, vehicle.widthCm)
    val edges = listOf(
        box.p000 to box.p100, box.p100 to box.p101, box.p101 to box.p001, box.p001 to box.p000,
        box.p010 to box.p110, box.p110 to box.p111, box.p111 to box.p011, box.p011 to box.p010,
        box.p000 to box.p010, box.p100 to box.p110, box.p101 to box.p111, box.p001 to box.p011
    )
    val frameColor = Color(0xFF64748B)
    for ((a, b) in edges) {
        drawLine(frameColor, projector.project(a), projector.project(b), strokeWidth = 1.6f)
    }
}

private fun DrawScope.draw3DPallet(
    pallet: PlacedPallet,
    projector: IsoProjector,
    textMeasurer: TextMeasurer,
    isSelected: Boolean,
    isColliding: Boolean
) {
    val baseColor = if (isColliding) Color(0xFFEF4444) else Color(pallet.colorHex)
    val topColor = baseColor.copy(alpha = 0.94f)
    val sideColorA = baseColor.copy(
        red = baseColor.red * 0.80f,
        green = baseColor.green * 0.80f,
        blue = baseColor.blue * 0.80f,
        alpha = 0.94f
    )
    val sideColorB = baseColor.copy(
        red = baseColor.red * 0.66f,
        green = baseColor.green * 0.66f,
        blue = baseColor.blue * 0.66f,
        alpha = 0.94f
    )
    val borderColor = when {
        isColliding -> Color(0xFFFDE047)
        isSelected -> Color.White
        else -> Color(0xFF0F172A).copy(alpha = 0.65f)
    }
    val strokeWidth = if (isSelected || isColliding) 2.8f else 1.2f

    val box = makeBoxCorners(
        pallet.x, pallet.y, pallet.z,
        pallet.lengthCm, pallet.heightCm, pallet.widthCm
    )

    // Sort all 6 faces back-to-front by average depth so any camera yaw (including Rear View) renders accurately
    val coloredFaces = listOf(
        listOf(box.p000, box.p100, box.p101, box.p001) to sideColorB, // Bottom
        listOf(box.p000, box.p010, box.p011, box.p001) to sideColorB, // Front (-X)
        listOf(box.p100, box.p110, box.p111, box.p101) to sideColorA, // Rear (+X)
        listOf(box.p000, box.p100, box.p110, box.p010) to sideColorB, // Left (-Z)
        listOf(box.p001, box.p101, box.p111, box.p011) to sideColorA, // Right (+Z)
        listOf(box.p010, box.p110, box.p111, box.p011) to topColor    // Top (+Y)
    ).sortedByDescending { (face, _) ->
        face.map { projector.projectWithDepth(it).second }.average()
    }.takeLast(3)

    for ((face, fill) in coloredFaces) {
        val pts = face.map { projector.project(it) }
        val path = Path().apply {
            moveTo(pts[0].x, pts[0].y)
            for (i in 1 until pts.size) lineTo(pts[i].x, pts[i].y)
            close()
        }
        drawPath(path, color = fill)
        drawPath(path, color = borderColor, style = Stroke(width = strokeWidth))
    }

    val topPts = listOf(box.p010, box.p110, box.p111, box.p011).map { projector.project(it) }
    val centerTop = Offset(
        x = topPts.map { it.x }.average().toFloat(),
        y = topPts.map { it.y }.average().toFloat()
    )

    if (projector.scale > 0.14f) {
        val label = if (pallet.isFragile) "#${pallet.sequenceNumber} !" else "#${pallet.sequenceNumber}"
        val layoutResult = textMeasurer.measure(
            text = label,
            style = TextStyle(
                color = Color.White,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold
            )
        )
        drawText(
            textLayoutResult = layoutResult,
            topLeft = Offset(
                centerTop.x - layoutResult.size.width / 2f,
                centerTop.y - layoutResult.size.height / 2f
            )
        )
    }
}

private fun DrawScope.drawUnplacedStaging(
    vehicle: VehicleSpec,
    unplaced: List<UnplacedPallet>,
    projector: IsoProjector,
    textMeasurer: TextMeasurer
) {
    var offsetX = vehicle.lengthCm + 45.0
    var offsetZ = 0.0
    var rowMaxLen = 0.0

    for ((idx, item) in unplaced.take(8).withIndex()) {
        if (offsetZ + item.widthCm > vehicle.widthCm && offsetZ > 0.0) {
            offsetZ = 0.0
            offsetX += rowMaxLen + 18.0
            rowMaxLen = 0.0
        }
        val ghost = PlacedPallet(
            instanceId = "overflow_$idx",
            sequenceNumber = idx + 1,
            templateId = item.templateId,
            name = item.name,
            x = offsetX,
            y = 0.0,
            z = offsetZ,
            lengthCm = item.lengthCm,
            widthCm = item.widthCm,
            heightCm = item.heightCm,
            weightKg = item.weightKg,
            isRotated = false,
            isStackable = false,
            colorHex = 0xFFDC2626
        )
        draw3DPallet(ghost, projector, textMeasurer, isSelected = false, isColliding = true)
        offsetZ += item.widthCm + 16.0
        rowMaxLen = maxOf(rowMaxLen, item.lengthCm)
    }
}
