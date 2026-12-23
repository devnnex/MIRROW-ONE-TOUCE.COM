package co.mirrow.app;

import android.content.Intent;
import android.content.SharedPreferences;

final class PlaybackMode {
    static void refresh(MainActivity app, SharedPreferences prefs, boolean plus) {
        if (!plus) {
            if (prefs.getBoolean("enabled",false) || prefs.contains(Activation.PENDING)) Activation.pause(app);
            return;
        }
        if (app.findViewById(R.id.external)==null)
            app.link("Control de la app externa de YouTube",R.id.external,
                v->app.startActivity(new Intent(app, ExternalActivity.class)));
    }
}
