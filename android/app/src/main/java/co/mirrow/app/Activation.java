package co.mirrow.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

final class Activation {
    static final String PENDING = "activation_requested";
    static final String BOOT = "activation_boot";
    static final String EXPLAINED = "activation_explained";
    private static final long WAIT = 5 * 60_000L;

    private Activation() {}

    static boolean pending(long start, long now, int boot, int currentBoot) {
        return start >= 0 && now >= start && now - start < WAIT && boot == currentBoot;
    }

    static int boot(Context context) {
        return Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
    }

    static void request(Context context, boolean visual) {
        License.state(context).edit().putBoolean(EXPLAINED,true)
            .putBoolean("visual",visual && Build.VERSION.SDK_INT>=30)
            .putInt(BOOT,boot(context)).putLong(PENDING,SystemClock.elapsedRealtime()).apply();
    }

    static boolean waiting(Context context) {
        SharedPreferences prefs=License.state(context);
        return prefs.contains(PENDING) && pending(prefs.getLong(PENDING,-1),SystemClock.elapsedRealtime(),
            prefs.getInt(BOOT,-2),boot(context));
    }

    // Completa una solicitud reciente tanto al volver de Ajustes como si el
    // sistema conecta el servicio antes de que la persona vuelva a Mirrow.
    static void finish(Context context) {
        if (!waiting(context) || License.until(context)<=System.currentTimeMillis()) return;
        License.state(context).edit().remove(PENDING).remove(BOOT).putBoolean("enabled",true).apply();
    }

    static void pause(Context context) {
        License.state(context).edit().remove(PENDING).remove(BOOT).putBoolean("enabled",false).apply();
    }
}
