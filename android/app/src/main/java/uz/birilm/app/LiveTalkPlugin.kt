package uz.birilm.app

import android.Manifest
import android.app.Activity
import android.media.projection.MediaProjectionManager
import android.os.Build
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Logger
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Jonli suhbatning WebView qila olmaydigan qismi: ekranni ulashish va suhbatni fonda ushlab turish.
 *
 * Android WebView'da `getDisplayMedia` yo'q. Shuning uchun ekran xonaga alohida ishtirokchi (`<userId>::screen`)
 * bo'lib ulanadi (`ScreenShare`); ovoz, kamera va qolgan hammasi WebView'da qoladi.
 */
@CapacitorPlugin(
    name = "LiveTalk",
    permissions = [Permission(alias = LiveTalkPlugin.NOTIFICATIONS, strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class LiveTalkPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var screen: ScreenShare

    override fun load() {
        screen = ScreenShare(context) { notifyListeners("screenStopped", JSObject()) }
        LiveTalkService.onStopScreen = { screen.end() }
    }

    @PluginMethod
    fun startTalk(call: PluginCall) {
        try {
            LiveTalkService.start(context, call.getString("title").orEmpty())
            call.resolve()
        } catch (error: RuntimeException) {
            // Ilova shu lahzada fonga o'tgan bo'lsa Android xizmatni boshlashga ruxsat bermaydi; suhbat baribir ishlaydi.
            call.reject("Suhbat xizmati boshlanmadi.", error)
        }
    }

    @PluginMethod
    fun stopTalk(call: PluginCall) {
        scope.launch {
            screen.stop()
            LiveTalkService.stop(context)
            call.resolve()
        }
    }

    /** `url` va `token` — ekran uchun alohida ruxsat. Foydalanuvchi rad etsa: `CANCELLED` kodi bilan qaytadi. */
    @PluginMethod
    fun startScreen(call: PluginCall) {
        if (call.getString("url").isNullOrEmpty() || call.getString("token").isNullOrEmpty()) {
            call.reject("url va token kerak.")
            return
        }
        // Ruxsat bo'lmasa ham ulashish ishlaydi, faqat «To'xtatish» bildirishnomasi ko'rinmaydi.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState(NOTIFICATIONS) == PermissionState.PROMPT) {
            requestPermissionForAlias(NOTIFICATIONS, call, "askScreen")
        } else {
            askScreen(call)
        }
    }

    @PermissionCallback
    private fun askScreen(call: PluginCall) {
        val manager = context.getSystemService(MediaProjectionManager::class.java)
        startActivityForResult(call, manager.createScreenCaptureIntent(), "screenAllowed")
    }

    @ActivityCallback
    private fun screenAllowed(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val permission = result.data
        if (result.resultCode != Activity.RESULT_OK || permission == null) {
            call.reject("Ekran ulashishga ruxsat berilmadi.", CANCELLED)
            return
        }
        scope.launch {
            try {
                screen.start(call.getString("url").orEmpty(), call.getString("token").orEmpty(), permission)
                call.resolve()
            } catch (error: Exception) {
                Logger.error("LiveTalk", "Ekran ulashilmadi", error)
                call.reject("Ekranni ulashib bo'lmadi. Qayta urinib ko'ring.", error)
            }
        }
    }

    @PluginMethod
    fun stopScreen(call: PluginCall) {
        scope.launch {
            screen.stop()
            call.resolve()
        }
    }

    override fun handleOnDestroy() {
        LiveTalkService.onStopScreen = null
        screen.release()
        scope.cancel()
        LiveTalkService.stop(context)
    }

    companion object {
        const val NOTIFICATIONS = "notifications"
        private const val CANCELLED = "CANCELLED"
    }
}
