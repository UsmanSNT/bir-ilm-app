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
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Jonli suhbat davom etayotganini bildiruvchi foreground xizmat.
 *
 * Usiz Android ilova fonga o'tishi bilan mikrofonni o'chiradi va jarayonni to'xtatishi mumkin: ekranini ulashib,
 * boshqa ilovani ko'rsatayotgan odamning ovozi eshitilmay qolardi. Suhbatning o'zi WebView ichida ishlaydi.
 */
class LiveTalkService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP_SCREEN) {
            onStopScreen?.invoke()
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

        /** Bildirishnomadagi «To'xtatish» bosilganda; uni ekran ulashayotgan plagin o'rnatadi. */
        var onStopScreen: (() -> Unit)? = null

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
                .build()

        fun screenNotification(context: Context): Notification {
            val stop = PendingIntent.getService(
                context,
                1,
                Intent(context, LiveTalkService::class.java).setAction(ACTION_STOP_SCREEN),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            return builder(context)
                .setContentTitle(context.getString(R.string.live_screen_title))
                .setContentText(context.getString(R.string.live_screen_text))
                .addAction(0, context.getString(R.string.live_screen_stop), stop)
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
