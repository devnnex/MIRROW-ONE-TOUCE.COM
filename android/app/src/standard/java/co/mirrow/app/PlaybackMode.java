package co.mirrow.app;

import android.content.SharedPreferences;

// Al actualizar desde la beta anterior se conserva la cuenta, pero se
// descartan las preferencias que habilitaban el control de otras apps.
final class PlaybackMode {
    static void refresh(MainActivity app, SharedPreferences prefs, boolean plus) {
        if (prefs.contains("enabled") || prefs.contains("visual") || prefs.contains("activation_requested")
                || prefs.contains("activation_explained") || prefs.contains("external_ad_volume")) {
            prefs.edit().remove("enabled").remove("visual").remove("activation_requested")
                .remove("activation_boot").remove("activation_explained").remove("external_ad_volume").apply();
        }
    }
}
