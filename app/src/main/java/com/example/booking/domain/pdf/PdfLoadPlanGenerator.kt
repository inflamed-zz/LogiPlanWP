package com.example.booking.domain.pdf

import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.example.booking.R
import com.example.booking.data.model.LoadPlanResult
import com.example.booking.data.model.PalletOrderItem
import com.example.booking.data.model.PlacedPallet
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object PdfLoadPlanGenerator {

    fun generateAndSharePdf(
        context: Context,
        loadPlanResult: LoadPlanResult,
        clientName: String,
        orderNumber: String,
        palletOrderItems: List<PalletOrderItem>
    ): File? {
        val pdfDocument = PdfDocument()

        val pageWidth = 595 // A4 Width in points
        val pageHeight = 842 // A4 Height in points

        val textPaint = Paint().apply { isAntiAlias = true }
        val fillPaint = Paint().apply { isAntiAlias = true; style = Paint.Style.FILL }
        val strokePaint = Paint().apply { isAntiAlias = true; style = Paint.Style.STROKE }

        // ================= PAGE 1: Executive Summary & Schematics =================
        val pageInfo1 = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, 1).create()
        val page1 = pdfDocument.startPage(pageInfo1)
        val canvas1 = page1.canvas

        drawPage1Header(context, canvas1, loadPlanResult, clientName, orderNumber, pageWidth, textPaint, fillPaint)
        drawTopDownSchematic(canvas1, loadPlanResult, 36f, 210f, 523f, 150f, textPaint, fillPaint, strokePaint)
        drawSideElevationSchematic(canvas1, loadPlanResult, 36f, 400f, 523f, 150f, textPaint, fillPaint, strokePaint)
        drawPage1Footer(canvas1, 36f, 600f, 523f, textPaint, strokePaint)

        pdfDocument.finishPage(page1)

        // ================= PAGE 2: Cargo Manifest Table & Warehouse Sign-off =================
        val pageInfo2 = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, 2).create()
        val page2 = pdfDocument.startPage(pageInfo2)
        val canvas2 = page2.canvas

        drawPage2ManifestTable(canvas2, loadPlanResult.placedPallets, pageWidth, textPaint, fillPaint, strokePaint)

        pdfDocument.finishPage(page2)

        return try {
            val fileName = "LoadPlan_${orderNumber.replace("-", "_")}.pdf"
            val file = File(context.cacheDir, fileName)
            val outputStream = FileOutputStream(file)
            pdfDocument.writeTo(outputStream)
            pdfDocument.close()
            outputStream.close()

            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val shareIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/pdf")
                flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK
            }
            context.startActivity(Intent.createChooser(shareIntent, "Open PDF Load Plan"))

            file
        } catch (e: Exception) {
            e.printStackTrace()
            pdfDocument.close()
            null
        }
    }

    private fun drawPage1Header(
        context: Context,
        canvas: Canvas,
        packing: LoadPlanResult,
        clientName: String,
        orderNo: String,
        pageWidth: Int,
        textPaint: Paint,
        fillPaint: Paint
    ) {
        fillPaint.color = Color.parseColor("#0B121F")
        canvas.drawRect(0f, 0f, pageWidth.toFloat(), 65f, fillPaint)

        val logoBitmap = BitmapFactory.decodeResource(context.resources, R.drawable.wp_logo)
        if (logoBitmap != null) {
            canvas.drawBitmap(logoBitmap, null, RectF(20f, 10f, 66f, 54f), null)
        }
        textPaint.color = Color.parseColor("#38D9F5")
        textPaint.textSize = 14f
        textPaint.isFakeBoldText = true
        canvas.drawText("3D LOAD PLAN & CARGO MANIFEST", 76f, 32f, textPaint)

        textPaint.color = Color.WHITE
        textPaint.textSize = 10f
        textPaint.isFakeBoldText = false
        val dateFormat = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.getDefault())
        canvas.drawText("Date: ${dateFormat.format(Date())}  |  Order: $orderNo", 76f, 50f, textPaint)

        fillPaint.color = Color.parseColor("#F3F4F6")
        canvas.drawRoundRect(RectF(24f, 75f, 571f, 195f), 10f, 10f, fillPaint)

        textPaint.color = Color.parseColor("#1F2937")
        textPaint.textSize = 11f
        textPaint.isFakeBoldText = true
        canvas.drawText("Client / Consignee: $clientName", 36f, 96f, textPaint)
        canvas.drawText("Vehicle: ${packing.vehicle.name}", 36f, 114f, textPaint)

        textPaint.isFakeBoldText = false
        canvas.drawText("Inner Specs: ${packing.vehicle.lengthCm.toInt()} x ${packing.vehicle.widthCm.toInt()} x ${packing.vehicle.heightCm.toInt()} cm", 36f, 130f, textPaint)
        canvas.drawText("Total Weight: ${packing.totalWeightKg.toInt()} kg / ${packing.vehicle.maxPayloadKg.toInt()} kg (${"%.1f".format(packing.weightUtilizationPercent)}%)", 36f, 146f, textPaint)
        canvas.drawText("Volume Used: ${"%.2f".format(packing.usedVolumeM3)} m³ / ${"%.2f".format(packing.vehicle.totalVolumeM3)} m³ (${"%.1f".format(packing.volumeUtilizationPercent)}%)", 36f, 162f, textPaint)
        canvas.drawText("Loading Meters (LDM): ${"%.2f".format(packing.usedLoadingMeters)} m / ${"%.2f".format(packing.vehicle.totalLoadingMeters)} m", 36f, 178f, textPaint)

        val statusText = if (packing.isOverweight) "OVERWEIGHT WARNING" else if (!packing.fitsCompletely) "OVERFLOW DETECTED" else "OPTIMAL LOAD"
        val statusBg = if (packing.isOverweight || !packing.fitsCompletely) Color.parseColor("#EF4444") else Color.parseColor("#10B981")

        fillPaint.color = statusBg
        canvas.drawRoundRect(RectF(380f, 90f, 555f, 120f), 6f, 6f, fillPaint)

        textPaint.color = Color.WHITE
        textPaint.textSize = 9f
        textPaint.isFakeBoldText = true
        canvas.drawText(statusText, 392f, 108f, textPaint)
    }

    private fun drawTopDownSchematic(
        canvas: Canvas,
        packing: LoadPlanResult,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        textPaint: Paint,
        fillPaint: Paint,
        strokePaint: Paint
    ) {
        textPaint.color = Color.parseColor("#1F2937")
        textPaint.textSize = 12f
        textPaint.isFakeBoldText = true
        canvas.drawText("1. Top-Down Floor Plan View (Loading Length x Width)", x, y - 8f, textPaint)

        strokePaint.color = Color.parseColor("#374151")
        strokePaint.strokeWidth = 2f
        fillPaint.color = Color.parseColor("#FAFAFA")

        canvas.drawRect(x, y, x + width, y + height, fillPaint)
        canvas.drawRect(x, y, x + width, y + height, strokePaint)

        val scaleX = width / packing.vehicle.lengthCm.toFloat()
        val scaleZ = height / packing.vehicle.widthCm.toFloat()

        strokePaint.color = Color.parseColor("#E5E7EB")
        strokePaint.strokeWidth = 1f
        strokePaint.pathEffect = DashPathEffect(floatArrayOf(4f, 4f), 0f)

        var gridX = 200f
        while (gridX < packing.vehicle.lengthCm) {
            val gx = x + gridX * scaleX
            canvas.drawLine(gx, y, gx, y + height, strokePaint)
            gridX += 200f
        }
        strokePaint.pathEffect = null

        packing.placedPallets.forEach { pallet ->
            val px = x + pallet.x.toFloat() * scaleX
            val pz = y + pallet.z.toFloat() * scaleZ
            val pw = pallet.lengthCm.toFloat() * scaleX
            val ph = pallet.widthCm.toFloat() * scaleZ

            fillPaint.color = pallet.colorHex.toInt()
            fillPaint.alpha = 220
            canvas.drawRect(px, pz, px + pw, pz + ph, fillPaint)

            strokePaint.color = Color.parseColor("#1E293B")
            strokePaint.strokeWidth = 1f
            canvas.drawRect(px, pz, px + pw, pz + ph, strokePaint)

            textPaint.color = Color.WHITE
            textPaint.textSize = 9f
            textPaint.isFakeBoldText = true
            canvas.drawText("#${pallet.sequenceNumber}", px + 4f, pz + 12f, textPaint)
        }
    }

    private fun drawSideElevationSchematic(
        canvas: Canvas,
        packing: LoadPlanResult,
        x: Float,
        y: Float,
        width: Float,
        height: Float,
        textPaint: Paint,
        fillPaint: Paint,
        strokePaint: Paint
    ) {
        textPaint.color = Color.parseColor("#1F2937")
        textPaint.textSize = 12f
        textPaint.isFakeBoldText = true
        canvas.drawText("2. Side Elevation View (Stacked Heights & Ceiling Clearance)", x, y - 8f, textPaint)

        strokePaint.color = Color.parseColor("#374151")
        strokePaint.strokeWidth = 2f
        fillPaint.color = Color.parseColor("#FAFAFA")

        canvas.drawRect(x, y, x + width, y + height, fillPaint)
        canvas.drawRect(x, y, x + width, y + height, strokePaint)

        val scaleX = width / packing.vehicle.lengthCm.toFloat()
        val scaleH = height / packing.vehicle.heightCm.toFloat()

        packing.placedPallets.forEach { pallet ->
            val px = x + pallet.x.toFloat() * scaleX
            val py = y + height - (pallet.maxY.toFloat() * scaleH)
            val pw = pallet.lengthCm.toFloat() * scaleX
            val ph = pallet.heightCm.toFloat() * scaleH

            fillPaint.color = pallet.colorHex.toInt()
            fillPaint.alpha = 220
            canvas.drawRect(px, py, px + pw, py + ph, fillPaint)

            strokePaint.color = Color.parseColor("#1E293B")
            strokePaint.strokeWidth = 1f
            canvas.drawRect(px, py, px + pw, py + ph, strokePaint)

            textPaint.color = Color.WHITE
            textPaint.textSize = 8f
            textPaint.isFakeBoldText = true
            canvas.drawText("#${pallet.sequenceNumber}", px + 4f, py + 11f, textPaint)
        }
    }

    private fun drawPage1Footer(
        canvas: Canvas,
        x: Float,
        y: Float,
        width: Float,
        textPaint: Paint,
        strokePaint: Paint
    ) {
        strokePaint.color = Color.parseColor("#E5E7EB")
        strokePaint.strokeWidth = 1f
        canvas.drawLine(x, y, x + width, y, strokePaint)

        textPaint.color = Color.parseColor("#6B7280")
        textPaint.textSize = 9f
        textPaint.isFakeBoldText = false
        canvas.drawText("Generated by LogiPlanWP • Page 1 of 2", x, y + 16f, textPaint)
    }

    private fun drawPage2ManifestTable(
        canvas: Canvas,
        placedPallets: List<PlacedPallet>,
        pageWidth: Int,
        textPaint: Paint,
        fillPaint: Paint,
        strokePaint: Paint
    ) {
        fillPaint.color = Color.parseColor("#1E3A8A")
        canvas.drawRect(0f, 0f, pageWidth.toFloat(), 55f, fillPaint)

        textPaint.color = Color.WHITE
        textPaint.textSize = 14f
        textPaint.isFakeBoldText = true
        canvas.drawText("WAREHOUSE CARGO MANIFEST & LOADING CHECKLIST", 24f, 34f, textPaint)

        val startX = 24f
        var currentY = 80f
        val tableWidth = 547f

        fillPaint.color = Color.parseColor("#F1F5F9")
        canvas.drawRect(startX, currentY, startX + tableWidth, currentY + 24f, fillPaint)

        strokePaint.color = Color.parseColor("#CBD5E1")
        strokePaint.strokeWidth = 1f
        canvas.drawRect(startX, currentY, startX + tableWidth, currentY + 24f, strokePaint)

        textPaint.color = Color.parseColor("#0F172A")
        textPaint.textSize = 9f
        textPaint.isFakeBoldText = true

        canvas.drawText("CHECK", startX + 6f, currentY + 16f, textPaint)
        canvas.drawText("SEQ #", startX + 50f, currentY + 16f, textPaint)
        canvas.drawText("CARGO ITEM / DESCRIPTION", startX + 95f, currentY + 16f, textPaint)
        canvas.drawText("DIMENSIONS (L×W×H)", startX + 280f, currentY + 16f, textPaint)
        canvas.drawText("STACK", startX + 410f, currentY + 16f, textPaint)
        canvas.drawText("WEIGHT", startX + 475f, currentY + 16f, textPaint)

        currentY += 24f

        placedPallets.forEachIndexed { index, pallet ->
            fillPaint.color = if (index % 2 == 0) Color.WHITE else Color.parseColor("#F8FAFC")
            canvas.drawRect(startX, currentY, startX + tableWidth, currentY + 22f, fillPaint)
            canvas.drawRect(startX, currentY, startX + tableWidth, currentY + 22f, strokePaint)

            strokePaint.color = Color.parseColor("#94A3B8")
            canvas.drawRect(startX + 12f, currentY + 4f, startX + 24f, currentY + 16f, strokePaint)

            textPaint.color = Color.parseColor("#334155")
            textPaint.textSize = 9f
            textPaint.isFakeBoldText = false

            canvas.drawText("#${pallet.sequenceNumber}", startX + 50f, currentY + 15f, textPaint)

            val truncatedName = if (pallet.name.length > 28) pallet.name.take(26) + "..." else pallet.name
            canvas.drawText(truncatedName, startX + 95f, currentY + 15f, textPaint)

            canvas.drawText("${pallet.lengthCm.toInt()} × ${pallet.widthCm.toInt()} × ${pallet.heightCm.toInt()} cm", startX + 280f, currentY + 15f, textPaint)

            canvas.drawText(if (pallet.isStackable) "YES" else "NO", startX + 410f, currentY + 15f, textPaint)

            canvas.drawText("${pallet.weightKg.toInt()} kg", startX + 475f, currentY + 15f, textPaint)

            currentY += 22f

            if (currentY > 700f) return@forEachIndexed
        }

        currentY += 30f
        fillPaint.color = Color.parseColor("#F1F5F9")
        canvas.drawRoundRect(RectF(startX, currentY, startX + tableWidth, currentY + 90f), 8f, 8f, fillPaint)

        textPaint.color = Color.parseColor("#0F172A")
        textPaint.textSize = 10f
        textPaint.isFakeBoldText = true
        canvas.drawText("WAREHOUSE LOADING SIGN-OFF & VERIFICATION", startX + 16f, currentY + 22f, textPaint)

        strokePaint.color = Color.parseColor("#94A3B8")
        strokePaint.strokeWidth = 1f

        canvas.drawLine(startX + 16f, currentY + 65f, startX + 240f, currentY + 65f, strokePaint)
        textPaint.textSize = 8f
        textPaint.isFakeBoldText = false
        canvas.drawText("Forklift Loader / Warehouse Signature", startX + 16f, currentY + 78f, textPaint)

        canvas.drawLine(startX + 280f, currentY + 65f, startX + 520f, currentY + 65f, strokePaint)
        canvas.drawText("Truck Driver / Carrier Signature & Date", startX + 280f, currentY + 78f, textPaint)
    }
}
