package co.mirrow.app;

import android.content.SharedPreferences;

// La versión pública solo lee los controles accesibles de YouTube.
final class PlaybackMode {
    static void refresh(MainActivity app, SharedPreferences prefs, boolean plus) {
        if (prefs.contains("visual")) prefs.edit().remove("visual").apply();
        if (!plus && (prefs.getBoolean("enabled",false) || prefs.contains(Activation.PENDING)))
            Activation.pause(app);
    }
}
