package uz.birilm.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Jonli suhbat davom etayotganini bildiruvchi foreground xizmat.
 *
 * Usiz Android ilova fonga o'tishi bilan mikrofonni o'chiradi va jarayonni to'xtatishi mumkin: ekranini ulashib,
 * boshqa ilovani ko'rsatayotgan odamning ovozi eshitilmay qolardi. Suhbatning o'zi WebView ichida ishlaydi.
 *
 * Oxirgi ilovalar tozalanganda ham xizmat to'xtamaydi (`stopWithTask="false"`): suhbat sahifasini MainActivity saqlab qoladi,
 * undan bildirishnomadagi «Tark etish» bilan chiqiladi.
 */
class LiveTalkService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        isRunning = true
    }

    override fun onDestroy() {
        isRunning = false
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP_SCREEN) {
            onStopScreen?.invoke()
            return START_NOT_STICKY
        }
        if (intent?.action == ACTION_LEAVE) {
            onLeave?.invoke()
            // Sahifa odatda o'zi chiqadi va xizmatni to'xtatadi; javob bermasa ham suhbat shu yerda tugaydi.
            Handler(Looper.getMainLooper()).postDelayed({
                MainActivity.releaseHeldTalk()
                stopSelf()
            }, LEAVE_TIMEOUT_MS)
            return START_NOT_STICKY
        }
        val notification = talkNotification(this, intent?.getStringExtra(EXTRA_TITLE).orEmpty())
        try {
            ServiceCompat.startForeground(this, TALK_NOTIFICATION_ID, notification, foregroundType())
        } catch (error: RuntimeException) {
            // Ilova shu lahzada fonga o'tgan: Android mikrofon turini rad etadi. Ilova yiqilmasin — faqat tinglash qoladi.
            Log.w("LiveTalk", "Mikrofonli xizmat boshlanmadi", error)
            startListeningOnly(notification)
        }
        return START_NOT_STICKY
    }

    private fun startListeningOnly(notification: Notification) {
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0
        try {
            ServiceCompat.startForeground(this, TALK_NOTIFICATION_ID, notification, type)
        } catch (error: RuntimeException) {
            Log.w("LiveTalk", "Suhbat xizmati boshlanmadi", error)
            stopSelf()
        }
    }

    /** Mikrofon turi faqat ruxsat berilganda mumkin (Android 14+ aks holda xato beradi); bo'lmasa — tinglash. */
    private fun foregroundType(): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return 0
        val canRecord = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val playback = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
        return if (canRecord) playback or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else playback
    }

    companion object {
        const val SCREEN_NOTIFICATION_ID = 4102
        private const val TALK_NOTIFICATION_ID = 4101
        private const val CHANNEL_ID = "live-talk"
        private const val EXTRA_TITLE = "title"
        private const val ACTION_STOP_SCREEN = "uz.birilm.app.STOP_SCREEN"
        private const val ACTION_LEAVE = "uz.birilm.app.LEAVE_TALK"
        private const val LEAVE_TIMEOUT_MS = 3_000L

        /** Suhbat ketyapti. */
        @JvmStatic
        var isRunning = false
            private set

        /** Bildirishnomadagi «To'xtatish» bosilganda; uni ekran ulashayotgan plagin o'rnatadi. */
        var onStopScreen: (() -> Unit)? = null

        /** Bildirishnomadagi «Tark etish» bosilganda. */
        var onLeave: (() -> Unit)? = null

        /** Ilova ekranda turganda chaqiriladi. Mikrofonga ruxsat berilgach qayta chaqirilsa, xizmat turi yangilanadi. */
        fun start(context: Context, title: String) {
            val intent = Intent(context, LiveTalkService::class.java).putExtra(EXTRA_TITLE, title)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, LiveTalkService::class.java))
        }

        private fun talkNotification(context: Context, title: String): Notification =
            builder(context)
                .setContentTitle(title.ifEmpty { context.getString(R.string.live_talk_title) })
                .setContentText(context.getString(R.string.live_talk_text))
                .addAction(0, context.getString(R.string.live_talk_leave), command(context, 2, ACTION_LEAVE))
                .build()

        private fun command(context: Context, requestCode: Int, action: String): PendingIntent = PendingIntent.getService(
            context,
            requestCode,
            Intent(context, LiveTalkService::class.java).setAction(action),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        fun screenNotification(context: Context): Notification {
            return builder(context)
                .setContentTitle(context.getString(R.string.live_screen_title))
                .setContentText(context.getString(R.string.live_screen_text))
                .addAction(0, context.getString(R.string.live_screen_stop), command(context, 1, ACTION_STOP_SCREEN))
                .build()
        }

        private fun builder(context: Context): NotificationCompat.Builder {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.live_talk_channel), NotificationManager.IMPORTANCE_LOW)
                context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
            }
            val open = PendingIntent.getActivity(
                context,
                0,
                Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE,
            )
            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_live)
                .setContentIntent(open)
                .setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        }
    }
}
