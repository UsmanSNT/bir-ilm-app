package uz.birilm.app;

import android.annotation.SuppressLint;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Suhbat ketayotganda ilova oynasi yopilsa (oxirgi ilovalarni tozalash, xotira yetishmasligi), suhbat ishlab turgan
     * sahifa yo'q qilinmay shu yerda saqlanadi: ovoz ham, mikrofon ham uzilmaydi. Jarayonni LiveTalkService ushlab turadi.
     * Ilova qayta ochilganda yangi sahifa suhbatga o'zi qaytadi, eskisi esa yopiladi.
     */
    @SuppressLint("StaticFieldLeak")
    private static Bridge held;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        releaseHeldTalk();
        registerPlugin(LiveTalkPlugin.class);
        super.onCreate(savedInstanceState);
        // Uch tugmali navigatsiyada Android panel ortiga yarim shaffof parda qo'yadi.
        // Uni o'chiramiz: panel to'liq shaffof, ilova kontenti uning ostida ko'rinadi.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }
    }

    @Override
    public void onDestroy() {
        if (bridge != null && !isChangingConfigurations() && LiveTalkService.isRunning()) {
            releaseHeldTalk();
            held = bridge;
            // BridgeActivity sahifani shu maydon orqali yo'q qiladi (onDestroy va onDetachedFromWindow).
            bridge = null;
        }
        super.onDestroy();
    }

    /** Oynasiz qolgan suhbat sahifasini yopadi. Asosiy oqimda chaqiriladi; saqlangan sahifa bo'lmasa — hech narsa qilmaydi. */
    static void releaseHeldTalk() {
        Bridge old = held;
        if (old == null) return;
        held = null;
        old.onDestroy();
        old.onDetachedFromWindow();
    }
}
