package com.example.booking.ui.graphics3d

import androidx.compose.ui.geometry.Offset
import kotlin.math.cos
import kotlin.math.sin

data class Vector3D(
    val x: Float,
    val y: Float,
    val z: Float
) {
    operator fun plus(v: Vector3D) = Vector3D(x + v.x, y + v.y, z + v.z)
    operator fun minus(v: Vector3D) = Vector3D(x - v.x, y - v.y, z - v.z)
    operator fun times(scalar: Float) = Vector3D(x * scalar, y * scalar, z * scalar)
}

data class ProjectedPoint2D(
    val screenOffset: Offset,
    val depthZ: Float
)

class Matrix4x4 {
    private val m = FloatArray(16)

    init {
        setIdentity()
    }

    fun setIdentity() {
        for (i in 0..15) m[i] = 0f
        m[0] = 1f
        m[5] = 1f
        m[10] = 1f
        m[15] = 1f
    }

    companion object {
        fun createRotationX(angleRad: Float): Matrix4x4 {
            val mat = Matrix4x4()
            val c = cos(angleRad)
            val s = sin(angleRad)
            mat.m[5] = c
            mat.m[6] = -s
            mat.m[9] = s
            mat.m[10] = c
            return mat
        }

        fun createRotationY(angleRad: Float): Matrix4x4 {
            val mat = Matrix4x4()
            val c = cos(angleRad)
            val s = sin(angleRad)
            mat.m[0] = c
            mat.m[2] = s
            mat.m[8] = -s
            mat.m[10] = c
            return mat
        }

        fun createRotationZ(angleRad: Float): Matrix4x4 {
            val mat = Matrix4x4()
            val c = cos(angleRad)
            val s = sin(angleRad)
            mat.m[0] = c
            mat.m[1] = -s
            mat.m[4] = s
            mat.m[5] = c
            return mat
        }
    }

    fun transform(v: Vector3D): Vector3D {
        val rx = v.x * m[0] + v.y * m[4] + v.z * m[8] + m[12]
        val ry = v.x * m[1] + v.y * m[5] + v.z * m[9] + m[13]
        val rz = v.x * m[2] + v.y * m[6] + v.z * m[10] + m[14]
        return Vector3D(rx, ry, rz)
    }

    fun multiply(other: Matrix4x4): Matrix4x4 {
        val result = Matrix4x4()
        for (row in 0..3) {
            for (col in 0..3) {
                var sum = 0f
                for (k in 0..3) {
                    sum += this.m[row * 4 + k] * other.m[k * 4 + col]
                }
                result.m[row * 4 + col] = sum
            }
        }
        return result
    }
}
