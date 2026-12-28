package uz.birilm.app

import android.content.Context
import android.content.Intent
import io.livekit.android.AudioOptions
import io.livekit.android.ConnectOptions
import io.livekit.android.LiveKit
import io.livekit.android.LiveKitOverrides
import io.livekit.android.RoomOptions
import io.livekit.android.audio.NoAudioHandler
import io.livekit.android.events.RoomEvent
import io.livekit.android.events.collect
import io.livekit.android.room.Room
import io.livekit.android.room.participant.VideoTrackPublishDefaults
import io.livekit.android.room.track.LocalVideoTrackOptions
import io.livekit.android.room.track.VideoCaptureParameter
import io.livekit.android.room.track.VideoEncoding
import io.livekit.android.room.track.screencapture.ScreenCaptureParams
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout

/**
 * Telefon ekranini jonli suhbat xonasiga uzatadi: xonaga faqat ekran uzata oladigan alohida ishtirokchi bo'lib ulanadi.
 *
 * Hamma chaqiruv asosiy oqimda. `onEnded` — ulashish bizdan tashqarida tugaganda: tizim tugmasi, bildirishnoma,
 * server so'zni olgani yoki suhbat tugagani.
 */
class ScreenShare(private val context: Context, private val onEnded: () -> Unit) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var room: Room? = null

    /** `permission` — tizim oynasida foydalanuvchi bergan ruxsat. Uzatish boshlangach qaytadi, bo'lmasa — xato. */
    suspend fun start(url: String, token: String, permission: Intent) {
        stop()
        val next = createRoom()
        room = next
        scope.launch {
            next.events.collect { event -> if (event is RoomEvent.Disconnected) ended(next) }
        }
        try {
            withTimeout(CONNECT_TIMEOUT_MS) {
                next.connect(url, token, ConnectOptions(autoSubscribe = false))
                val published = next.localParticipant.setScreenShareEnabled(
                    true,
                    ScreenCaptureParams(
                        mediaProjectionPermissionResultData = permission,
                        notificationId = LiveTalkService.SCREEN_NOTIFICATION_ID,
                        notification = LiveTalkService.screenNotification(context),
                        onStop = { scope.launch { ended(next) } },
                    ),
                )
                check(published) { "Ekran treki e'lon qilinmadi." }
            }
            check(room === next) { "Ulashish to'xtatildi." }
        } catch (error: Exception) {
            if (room === next) stop()
            throw error
        }
    }

    fun stop() {
        val current = room ?: return
        room = null
        current.disconnect()
        current.release()
    }

    fun release() {
        stop()
        scope.cancel()
    }

    private fun ended(which: Room) {
        if (room !== which) return
        stop()
        onEnded()
    }

    /** Tashqaridan to'xtatish (bildirishnomadagi tugma): boshqa qism ham xabar topadi. */
    fun end() {
        room?.let(::ended)
    }

    private fun createRoom(): Room = LiveKit.create(
        appContext = context.applicationContext,
        options = RoomOptions(
            dynacast = true,
            screenShareTrackCaptureDefaults = LocalVideoTrackOptions(
                isScreencast = true,
                // 0×0 — ekranning o'z o'lchami; telefon aylantirilsa ham moslashadi.
                captureParams = VideoCaptureParameter(0, 0, SCREEN_FPS),
            ),
            screenShareTrackPublishDefaults = VideoTrackPublishDefaults(
                videoEncoding = VideoEncoding(SCREEN_BITRATE, SCREEN_FPS),
                simulcast = true,
            ),
        ),
        // Ovoz WebView'niki: bu ulanish telefonning ovoz rejimiga tegmasin.
        overrides = LiveKitOverrides(
            audioOptions = AudioOptions(
                audioHandler = NoAudioHandler(),
                disableCommunicationModeWorkaround = true,
                disableAudioPrewarming = true,
            ),
        ),
    )

    private companion object {
        const val CONNECT_TIMEOUT_MS = 20_000L
        const val SCREEN_FPS = 15
        const val SCREEN_BITRATE = 2_500_000
    }
}
