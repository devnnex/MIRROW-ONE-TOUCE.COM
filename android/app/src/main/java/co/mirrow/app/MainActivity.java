package co.mirrow.app;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.accessibility.AccessibilityManager;
import android.widget.*;
import java.text.DateFormat;
import java.util.Date;

public final class MainActivity extends Activity {
    private static final int ACCENT = 0xffda410d, INK = 0xff1d1c1a, GRAY = 0xff625f5b;
    private SharedPreferences prefs;
    private LinearLayout column;
    private TextView status, info, plan, visualInfo;
    private Button power, permission, login, logout, sync;
    private DeviceAccount account;
    private Switch visual;
    private final Runnable expiryCheck = () -> { refresh(); account.sync(); };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = License.state(this);
        account = new DeviceAccount(this,message->{
            if (isDestroyed() || isFinishing()) return;
            if (message!=null) Toast.makeText(this,message,Toast.LENGTH_LONG).show();
            refresh();
        });
        ScrollView scroll = new ScrollView(this);
        column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(dp(23),dp(36),dp(23),dp(30));
        scroll.addView(column);
        scroll.setOnApplyWindowInsetsListener((view,insets)->{
            if (Build.VERSION.SDK_INT>=30) {
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            }
            return insets;
        });
        setContentView(scroll);
        text("▶▶  Mirrow",24,ACCENT,true);
        top(text("Detector de saltos",33,INK,true),35);
        status = text("",19,INK,true);
        top(status,23);
        info = text("",16,GRAY,false);
        power = button("",ACCENT,v->toggle());
        permission = button("Configurar accesibilidad",INK,v->explain());
        visual = new Switch(this);
        visual.setText("Lectura visual local");
        visual.setTextColor(INK);
        visual.setTextSize(17);
        visual.setMinHeight(dp(55));
        column.addView(visual);
        top(visual,15);
        boolean supported=Build.VERSION.SDK_INT>=34;
        visual.setEnabled(supported);
        visual.setChecked(supported && prefs.getBoolean("visual",false));
        visualInfo=text(supported ? "Lee imágenes de YouTube en memoria. Si el botón solo está dibujado, puede simular un toque al confirmar «Saltar» en dos lecturas del anuncio. No guarda ni envía imágenes." :
            "Tu versión usa los controles visibles. La lectura de imágenes requiere Android 14.",14,GRAY,false);
        visual.setOnCheckedChangeListener((v,enabled)->prefs.edit().putBoolean("visual",enabled).apply());
        top(text("Mi cuenta",22,INK,true),29);
        plan = text("",16,GRAY,false);
        login=button("Continuar con correo",ACCENT,v->{
            try { startActivity(account.signIn()); }
            catch(Exception unavailable) { Toast.makeText(this,"Necesitas un navegador y un servidor HTTPS disponible.",Toast.LENGTH_LONG).show(); }
        });
        sync=button("Actualizar mi plan",INK,v->account.sync());
        logout=button("Cerrar sesión en este teléfono",INK,v->new AlertDialog.Builder(this)
            .setTitle("Cerrar sesión").setMessage("El detector se detendrá. La sesión de tu navegador seguirá abierta.")
            .setNegativeButton("Cancelar",null).setPositiveButton("Cerrar sesión",(d,i)->account.logout()).show());
        if ("test".equals(BuildConfig.ENVIRONMENT)) top(text("Prueba con Wompi · Sin cargos reales",14,GRAY,false),18);
        if (saved==null) account.handle(getIntent().getData());
    }

    private boolean connected() {
        AccessibilityManager manager = getSystemService(AccessibilityManager.class);
        for (AccessibilityServiceInfo entry : manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK))
            if (entry.getResolveInfo().serviceInfo.packageName.equals(getPackageName())) return true;
        return false;
    }

    private void toggle() {
        if (prefs.getBoolean("enabled",false)) { prefs.edit().putBoolean("enabled",false).apply(); refresh(); return; }
        if (License.until(this) <= System.currentTimeMillis()) {
            Toast.makeText(this,"Inicia sesión y comprueba tu plan.",Toast.LENGTH_LONG).show();
            return;
        }
        if (!connected()) { explain(); return; }
        prefs.edit().putBoolean("enabled",true).apply();
        refresh();
    }

    private void explain() {
        new AlertDialog.Builder(this).setTitle("Acceso al reproductor")
          .setMessage(getString(R.string.service_description) +
              "\n\nAndroid otorga un permiso de accesibilidad amplio. Mirrow solo actúa en las dos apps indicadas. En Configuración, selecciona Mirrow y vuelve aquí para activar el detector.")
          .setNegativeButton("Cancelar",null)
          .setPositiveButton("Abrir ajustes",(d,which)->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))).show();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        account.handle(intent.getData());
    }

    @Override protected void onResume() { super.onResume(); refresh(); account.sync(); }
    @Override protected void onPause() {
        plan.removeCallbacks(expiryCheck);
        super.onPause();
    }
    private void refresh() {
        long until=License.until(this);
        long remaining=until-System.currentTimeMillis();
        boolean valid=remaining>0, granted=connected();
        plan.removeCallbacks(expiryCheck);
        if (valid) plan.postDelayed(expiryCheck, Math.min(remaining,900000L));
        boolean logged=prefs.contains("session");
        for(View control:new View[]{power,permission,visual,visualInfo})
            control.setVisibility(valid ? View.VISIBLE : View.GONE);
        login.setVisibility(valid ? View.GONE : View.VISIBLE);
        login.setText(logged ? "Revisar mi cuenta" : "Continuar con correo");
        logout.setVisibility(logged ? View.VISIBLE : View.GONE);
        sync.setVisibility(logged ? View.VISIBLE : View.GONE);
        visual.setChecked(prefs.getBoolean("visual",false) && Build.VERSION.SDK_INT>=34);
        boolean on=valid && granted && prefs.getBoolean("enabled",false);
        if (!on && prefs.getBoolean("enabled",false)) prefs.edit().putBoolean("enabled",false).apply();
        status.setText(valid ? (on ? "Activo" : "En pausa") + "   ·   " + prefs.getInt("count",0) + " saltos" :
            logged ? "Plan por confirmar" : "Bienvenido a Mirrow");
        info.setText(on ? "Abre YouTube o YouTube Music. Mirrow pulsará «Saltar» una vez cuando aparezca el botón." :
            !valid ? "Inicia sesión desde el navegador y elige un plan. Cuando aparezca tu confirmación, toca Continuar en la app." : !granted ? "Concede acceso a Mirrow en Accesibilidad." : "Todo listo para detectar «Saltar».");
        power.setText(on ? "Pausar detector" : "Activar detector");
        power.setEnabled(valid);
        power.setAlpha(valid ? 1f : .5f);
        permission.setText(granted ? "Administrar accesibilidad" : "Configurar accesibilidad");
        long paidUntil=prefs.getLong("until",0);
        String date=DateFormat.getDateTimeInstance(DateFormat.MEDIUM,DateFormat.SHORT).format(new Date(paidUntil));
        String membership=valid ? "Miembro Plus · Plan " + prefs.getString("plan","") + "\nVence el " + date :
            paidUntil>0 && paidUntil<=System.currentTimeMillis() ? "Plan vencido el " + date : "Conéctate a Internet para verificar tu plan.";
        plan.setText(logged ? prefs.getString("email","")+"\n"+membership :
            "Si ya pagaste, usa el mismo correo para recuperar tu plan. No necesitas volver a pagar.");
    }

    private int dp(int n) { return (int)(n * getResources().getDisplayMetrics().density+.5f); }
    private void top(View v,int margin) { ((LinearLayout.LayoutParams)v.getLayoutParams()).topMargin=dp(margin); }
    private TextView text(String s,int size,int color,boolean bold) {
        TextView t=new TextView(this);
        t.setText(s);t.setTextSize(size);t.setTextColor(color);
        t.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));
        t.setLetterSpacing(bold?-.03f:0);t.setLineSpacing(0,1.1f);
        column.addView(t);top(t,7);
        return t;
    }
    private Button button(String label,int color,View.OnClickListener action) {
        Button b=new Button(this);b.setText(label);b.setAllCaps(false);
        b.setTextSize(16);b.setTextColor(Color.WHITE);b.setGravity(Gravity.CENTER);
        GradientDrawable surface=new GradientDrawable();surface.setColor(color);surface.setCornerRadius(dp(28));
        b.setBackground(surface);b.setOnClickListener(action);
        column.addView(b,LinearLayout.LayoutParams.MATCH_PARENT,dp(53));top(b,15);
        return b;
    }
}
