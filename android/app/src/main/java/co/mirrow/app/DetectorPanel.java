package co.mirrow.app;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.GradientDrawable;
import android.provider.Settings;
import android.view.View;
import android.widget.ImageButton;
import android.widget.TextView;
import android.widget.Toast;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

final class DetectorPanel {
    private final MainActivity app;
    private final SharedPreferences prefs;
    private final ImageButton power;
    private final TextView state,title,hint,profile,player,count,last;
    private final Runnable reconnect=this::update;
    private AlertDialog prompt;
    private boolean visible;

    DetectorPanel(MainActivity activity,android.widget.LinearLayout column) {
        app=activity;
        prefs=License.state(app);
        app.getLayoutInflater().inflate(R.layout.detector_panel,column,true);
        power=column.findViewById(R.id.activate);
        state=column.findViewById(R.id.detector_state);
        title=column.findViewById(R.id.detector_title);
        hint=column.findViewById(R.id.detector_hint);
        profile=column.findViewById(R.id.profile);
        player=column.findViewById(R.id.open_player);
        count=column.findViewById(R.id.confirmed_count);
        last=column.findViewById(R.id.last_skip_time);
        column.findViewById(R.id.skip_stats).setBackground(shape(0xfff1eee9,18));
        power.setOnClickListener(v->toggle());
        player.setOnClickListener(v->{
            if (!licensed()) { app.planOptions(); return; }
            app.startActivity(new Intent(app,PlayerActivity.class));
        });
        profile.setOnClickListener(v->app.options());
    }

    private boolean licensed() { return License.until(app)>System.currentTimeMillis(); }
    private int dp(int n) { return Math.round(n*app.getResources().getDisplayMetrics().density); }
    private GradientDrawable shape(int color,int radius) {
        GradientDrawable drawable=new GradientDrawable();
        drawable.setCornerRadius(dp(radius));
        drawable.setColor(color);
        return drawable;
    }

    private void toggle() {
        if (!licensed()) { app.planOptions(); return; }
        if (Activation.active(prefs) || Activation.waiting(app)) Activation.pause(app);
        else if (prefs.getBoolean(Activation.INTERNAL_ONLY,false)) Activation.integrated(app,true);
        else if (Activation.connected(app)) Activation.enable(app);
        else requestExternal();
        update();
    }

    void requestExternal() {
        if (!licensed() || prompt!=null && prompt.isShowing()) return;
        if (Activation.connected(app)) { Activation.enable(app); update(); return; }
        prompt=new AlertDialog.Builder(app).setTitle("Usar también la app de YouTube")
            .setMessage("Para pulsar «Saltar», «Skip» o «Reproducir ahora» en YouTube y YouTube Music, Android pide Accesibilidad. Este permiso permite leer controles y actuar sobre ellos. Mirrow solo lo usa en esas apps, sin tomar capturas.\n\nDurante los anuncios ajusta el volumen multimedia del teléfono. Lo restaura si no cambias el nivel ni la salida.\n\nEn Accesibilidad, elige Mirrow y activa el servicio. Puedes pausarlo aquí cuando quieras.")
            .setPositiveButton("Abrir Accesibilidad",(d,i)->{
                if (!licensed()) return;
                Activation.integrated(app,false);
                Activation.request(app,false);
                try { app.startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); }
                catch (RuntimeException error) {
                    Activation.integrated(app,true);
                    Toast.makeText(app,"Solo está activo el reproductor integrado.",Toast.LENGTH_LONG).show();
                }
                update();
            })
            .setNegativeButton("Solo en Mirrow",(d,i)->{ Activation.integrated(app,true); update(); })
            .setNeutralButton("Cancelar",null).show();
    }

    void resume() { visible=true; update(); }
    void pause() { visible=false; power.removeCallbacks(reconnect); }
    void close() { pause(); if (prompt!=null) prompt.dismiss(); }

    void update() {
        power.removeCallbacks(reconnect);
        boolean plus=licensed();
        boolean allowed=plus && Activation.connected(app);
        if (!plus) {
            if (prompt!=null) prompt.dismiss();
            if (Activation.active(prefs) || prefs.contains(Activation.PENDING)) Activation.pause(app);
        } else if (allowed && Activation.waiting(app)) Activation.finish(app);
        boolean pending=plus && Activation.waiting(app);
        boolean active=plus && Activation.active(prefs);
        boolean external=active && allowed && prefs.getBoolean("enabled",false);
        boolean onlyHere=active && !external;
        if (visible && active && !prefs.getBoolean(Activation.INTERNAL_ONLY,false))
            power.postDelayed(reconnect,pending ? 650 : 2000);
        String status=!plus ? "Sin plan" : !active ? "En pausa" : onlyHere ? "Solo aquí" : "Activo";
        state.setText(app.getString(R.string.status_dot,status));
        state.setTextColor(active ? 0xff0b6b43 : MainActivity.GRAY);
        state.setBackground(shape(active ? 0xffe0f4ea : 0xffedeae6,24));
        GradientDrawable circle=shape(active ? 0xff138453 : 0xffb9b5ae,80);
        circle.setShape(GradientDrawable.OVAL);
        circle.setStroke(dp(10),active ? 0xffd9f2e4 : 0xffedeae6);
        power.setBackground(circle);
        power.setActivated(active);
        String label=!plus ? "Ver mi plan" : active ? "Pausar Mirrow" : "Activar Mirrow";
        power.setContentDescription(label);
        title.setText(!plus ? "Revisa tu plan" : active ? "Mirrow activo" : label);
        String copy;
        if (!plus) copy="Toca el botón para revisar tu membresía y recuperar el acceso.";
        else if (pending) copy="El reproductor integrado está activo. Esperando el permiso de Android para YouTube.";
        else if (external) copy="Ya puedes abrir YouTube o YouTube Music. Mirrow baja el volumen, pulsa «Saltar» o «Skip» y reanuda si aparece «Reproducir ahora».";
        else if (onlyHere) copy="Volumen y saltos activos en el reproductor integrado. Para añadir la app de YouTube, entra en Mi perfil.";
        else if (prefs.getBoolean(Activation.INTERNAL_ONLY,false)) copy="Activa los saltos y el ajuste de volumen en el reproductor de Mirrow.";
        else copy="Baja el volumen de anuncios, pulsa «Saltar» o «Skip» y reanuda si aparece «Reproducir ahora».";
        hint.setText(copy);
        count.setText(String.valueOf(prefs.getInt("count",0)));
        long time=prefs.getLong("last_skip",0);
        last.setText(time>0 ? new SimpleDateFormat("HH:mm",Locale.ROOT).format(new Date(time)) : "—");
        profile.setText(plus ? "Mi perfil · Plus" : "Mi perfil");
        player.setEnabled(plus);
        player.setAlpha(plus ? 1f : .45f);
    }
}
