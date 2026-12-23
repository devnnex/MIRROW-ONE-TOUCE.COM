package co.mirrow.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.view.accessibility.AccessibilityManager;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

final class Activation {
    static final String MASTER = "detector_active";
    static final String INTERNAL_ONLY = "internal_only";
    static final String PENDING = "activation_requested";
    static final String BOOT = "activation_boot";
    static final String EXPLAINED = "activation_explained";
    private static final long WAIT = 5 * 60_000L;

    private Activation() {}

    static boolean connected(Context context) {
        AccessibilityManager manager=context.getSystemService(AccessibilityManager.class);
        if (manager==null) return false;
        for (AccessibilityServiceInfo entry:manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            var info=entry.getResolveInfo();
            if (info!=null && info.serviceInfo!=null && context.getPackageName().equals(info.serviceInfo.packageName)
                    && DetectorService.class.getName().equals(info.serviceInfo.name)) return true;
        }
        return false;
    }

    static void enable(Context context) {
        if (License.until(context)<=System.currentTimeMillis()) return;
        License.state(context).edit().remove(PENDING).remove(BOOT)
            .putBoolean(MASTER,true).putBoolean(INTERNAL_ONLY,false)
            .putBoolean("enabled",true).putBoolean(MediaVolume.OPT_IN,true).apply();
    }

    static boolean active(SharedPreferences prefs) {
        return prefs.getBoolean(MASTER,prefs.getBoolean("enabled",false));
    }

    static void integrated(Context context,boolean remember) {
        if (License.until(context)<=System.currentTimeMillis()) return;
        License.state(context).edit().remove(PENDING).remove(BOOT).putBoolean(MASTER,true)
            .putBoolean(INTERNAL_ONLY,remember).putBoolean("enabled",false)
            .putBoolean(MediaVolume.OPT_IN,false).apply();
    }

    static void confirmed(Context context) {
        SharedPreferences prefs=License.state(context);
        if (active(prefs) && License.until(context)>System.currentTimeMillis())
            prefs.edit().putInt("count",prefs.getInt("count",0)+1)
                .putLong("last_skip",System.currentTimeMillis()).apply();
    }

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
        enable(context);
    }

    static void pause(Context context) {
        License.state(context).edit().remove(PENDING).remove(BOOT).putBoolean(MASTER,false).putBoolean("enabled",false)
            .putBoolean(MediaVolume.OPT_IN,false).apply();
    }
}
