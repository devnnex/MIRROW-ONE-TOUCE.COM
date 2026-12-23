package co.mirrow.app;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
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
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final int ACCENT=0xffcd3909, INK=0xff1d1c1a, GRAY=0xff625f5b, GREEN=0xff116b43;
    private static final int SCREEN_PERMISSION=41;
    private SharedPreferences prefs;
    private LinearLayout column;
    private TextView status, info, plan, detail, visual, help;
    private Button power;
    private DeviceAccount account;
    private boolean visible, connecting;
    private AlertDialog prompt;
    private final Runnable expiryCheck=()->{ refresh(); account.sync(); };
    private final Runnable redraw=this::refresh;
    private final SharedPreferences.OnSharedPreferenceChangeListener changed=(s,k)->{
        if (visible && !"count".equals(k)) {
            power.removeCallbacks(redraw);
            power.post(redraw);
        }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs=License.state(this);
        account=new DeviceAccount(this,message->{
            if (isDestroyed() || isFinishing()) return;
            if (message!=null) toast(message);
            if (visible) refresh();
        });
        ScrollView scroll=new ScrollView(this);
        column=new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(dp(24),dp(28),dp(24),dp(26));
        scroll.addView(column);
        scroll.setOnApplyWindowInsetsListener((view,insets)->{
            if (Build.VERSION.SDK_INT>=30) {
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            }
            return insets;
        });
        setContentView(scroll);
        TextView brand=text("Mirrow",24,INK,true);
        android.graphics.drawable.Drawable logo=getDrawable(R.drawable.mark);
        logo.setBounds(0,0,dp(32),dp(32));
        brand.setCompoundDrawables(logo,null,null,null);
        brand.setCompoundDrawablePadding(dp(10));
        brand.setGravity(Gravity.CENTER_VERTICAL);
        status=text("",16,ACCENT,true);
        top(status,dp(48));
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        text("Detector de saltos",32,INK,true);
        info=text("",17,GRAY,false);
        power=new Button(this);
        power.setId(R.id.activate);
        power.setAllCaps(false);
        power.setTextSize(18);
        power.setTextColor(Color.WHITE);
        power.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        power.setOnClickListener(v->toggle());
        power.setPadding(dp(12),dp(12),dp(12),dp(12));
        power.setMinHeight(dp(58));
        column.addView(power,LinearLayout.LayoutParams.MATCH_PARENT,LinearLayout.LayoutParams.WRAP_CONTENT);
        top(power,dp(28));
        detail=text("",14,GRAY,false);
        detail.setGravity(Gravity.CENTER);
        detail.setPadding(0,dp(4),0,dp(8));
        visual=link("",v->changeVisual());
        help=link("Ayuda para activar Mirrow",v->help());
        TextView label=text("Mi cuenta",20,INK,true);
        top(label,dp(32));
        plan=text("",16,GRAY,false);
        link("Opciones de cuenta",v->accountOptions());
        if ("test".equals(BuildConfig.ENVIRONMENT)) top(text("Prueba con Wompi · Sin cargos reales",14,GRAY,false),dp(14));
        if (saved==null) account.handle(getIntent().getData());
    }

    private boolean connected() {
        AccessibilityManager manager=getSystemService(AccessibilityManager.class);
        for (AccessibilityServiceInfo entry : manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            if (entry.getResolveInfo()!=null && entry.getResolveInfo().serviceInfo!=null &&
                entry.getResolveInfo().serviceInfo.packageName.equals(getPackageName())) return true;
        }
        return false;
    }

    private void signIn(boolean activate) {
        try {
            prefs.edit().putLong("auto_after_login",activate ? System.currentTimeMillis()+3600000L : 0).apply();
            startActivity(account.signIn());
        } catch(Exception unavailable) {
            prefs.edit().remove("auto_after_login").apply();
            toast("Abre Mirrow con conexión a Internet y un navegador disponible.");
        }
    }

    private void toggle() {
        if (connected() && prefs.getBoolean("enabled",false) || Activation.waiting(this)) {
            Activation.pause(this);
            refresh();
            return;
        }
        if (License.until(this)<=System.currentTimeMillis()) { signIn(true); return; }
        begin();
    }

    private void begin() {
        if (connected() && prefs.getBoolean(Activation.EXPLAINED,false)) {
            prefs.edit().putBoolean("enabled",true).apply();
            refresh();
            return;
        }
        if (prompt!=null && prompt.isShowing()) return;
        boolean screenshot=Build.VERSION.SDK_INT>=30;
        String message="Android concede un permiso amplio para leer la pantalla y realizar acciones. Mirrow lo usa para detectar y pulsar «Saltar» en YouTube y YouTube Music.";
        if (screenshot) message+="\n\n"+visualNotice()+" También puedes elegir solo los botones.";
        if (!connected()) message+="\n\nEn Accesibilidad busca Mirrow en las apps o servicios instalados y habilítalo. Mirrow quedará activo al conceder el permiso.";
        AlertDialog.Builder builder=new AlertDialog.Builder(this)
            .setTitle("Permitir los saltos automáticos")
            .setMessage(message)
            .setNegativeButton("Cancelar",null)
            .setPositiveButton(screenshot ? "Con lectura visual" : "Continuar",(d,i)->grant(screenshot));
        if (screenshot) builder.setNeutralButton("Solo botones",(d,i)->grant(false));
        prompt=builder.show();
    }

    private void grant(boolean autoRead) {
        if (License.until(this)<=System.currentTimeMillis()) { refresh(); return; }
        Activation.request(this,autoRead);
        if (connected()) { Activation.finish(this); refresh(); }
        else {
            try { startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)); }
            catch (RuntimeException unavailable) {
                Activation.pause(this);
                toast("Abre Ajustes y busca Accesibilidad. Selecciona Mirrow.");
            }
        }
    }

    private String visualNotice() {
        if (Build.VERSION.SDK_INT>=34)
            return "Si falta la etiqueta del botón, Mirrow analiza imágenes de la ventana de YouTube en el teléfono. No las guarda ni las envía.";
        if (Build.VERSION.SDK_INT>=30)
            return "Si falta la etiqueta, Android entrega imágenes de la pantalla completa. Mirrow comprueba que YouTube esté al frente y analiza su área en memoria. No guarda ni envía imágenes.";
        return "Android 10 comparte la pantalla completa durante la sesión. Mirrow pide imágenes al detectar YouTube al frente y las analiza en el teléfono. No las guarda ni las envía. Para terminar, usa la notificación o pausa Mirrow.";
    }

    private void changeVisual() {
        if (Build.VERSION.SDK_INT==29) {
            if (ScreenSession.running()) { ScreenSession.stop(this); refresh(); return; }
            if (!prefs.getBoolean("enabled",false) || !connected()) { toast("Primero activa Mirrow."); return; }
        } else if (prefs.getBoolean("visual",false)) {
            prefs.edit().putBoolean("visual",false).apply();
            refresh();
            return;
        }
        new AlertDialog.Builder(this).setTitle("Lectura visual opcional")
            .setMessage(visualNotice()).setNegativeButton("Cancelar",null)
            .setPositiveButton("Continuar",(d,i)->{
                if (Build.VERSION.SDK_INT>=30) prefs.edit().putBoolean("visual",true).apply();
                else try {
                    MediaProjectionManager manager=getSystemService(MediaProjectionManager.class);
                    startActivityForResult(manager.createScreenCaptureIntent(),SCREEN_PERMISSION);
                } catch (RuntimeException blocked) { toast("La lectura de botones sigue disponible."); }
            }).show();
    }

    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if (Build.VERSION.SDK_INT!=29 || code!=SCREEN_PERMISSION || result!=RESULT_OK || data==null ||
            !prefs.getBoolean("enabled",false) || !connected() || License.until(this)<=System.currentTimeMillis()) return;
        try { startForegroundService(new Intent(this,ScreenSession.class).putExtra("consent",data)); }
        catch (RuntimeException unavailable) { toast("Android no permitió compartir. Seguimos usando los botones."); }
    }

    private void help() {
        String maker=(Build.MANUFACTURER+" "+Build.BRAND).toLowerCase(Locale.ROOT);
        String hint=maker.contains("honor") || maker.contains("huawei") ?
            "En Honor, busca «Accesibilidad» en Ajustes y revisa los servicios instalados. MagicOS puede restringir permisos para apps externas." :
            maker.contains("xiaomi") || maker.contains("redmi") || maker.contains("poco") ?
            "En Redmi y Xiaomi, busca «Accesibilidad» en Ajustes y revisa las aplicaciones descargadas o los servicios instalados." :
            "En Ajustes, busca «Accesibilidad» y abre las aplicaciones o servicios instalados.";
        String message=hint+"\n\nSi Android bloquea el permiso, revisa el aviso de seguridad en la información de Mirrow. Actívalo solo si confías en la app."+
            "\n\nPara detectar «Saltar», deja YouTube en español al frente, con el teléfono desbloqueado y el video en reproducción. Si el botón no se lee, prueba la lectura visual."+
            "\n\n"+Build.MANUFACTURER+" "+Build.MODEL+" · Android "+Build.VERSION.RELEASE;
        new AlertDialog.Builder(this).setTitle("Ayuda para tu teléfono").setMessage(message)
            .setNegativeButton("Cerrar",null)
            .setNeutralButton("Info de la app",(d,i)->open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()))))
            .setPositiveButton("Accesibilidad",(d,i)->open(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))).show();
    }

    private void open(Intent intent) {
        try { startActivity(intent); } catch (RuntimeException e) { toast("Abre Ajustes desde tu teléfono."); }
    }

    private void accountOptions() {
        if (!prefs.contains("session")) { signIn(false); return; }
        new AlertDialog.Builder(this).setTitle("Mi cuenta")
          .setItems(new String[]{"Actualizar mi plan","Ver mi perfil","Cerrar sesión en este teléfono"},(d,i)->{
            if (i==0) account.sync();
            if (i==1) open(new Intent(Intent.ACTION_VIEW,Uri.parse(BuildConfig.SITE+"/app?perfil=1")));
            if (i==2) new AlertDialog.Builder(this).setTitle("Cerrar sesión")
                .setMessage("El detector se detendrá. La sesión de tu navegador seguirá abierta.")
                .setNegativeButton("Cancelar",null).setPositiveButton("Cerrar sesión",(dialog,which)->account.logout()).show();
          }).show();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        account.handle(intent.getData());
    }
    @Override protected void onResume() {
        super.onResume();
        visible=true;
        prefs.registerOnSharedPreferenceChangeListener(changed);
        refresh();
        account.sync();
    }
    @Override protected void onPause() {
        visible=false;
        prefs.unregisterOnSharedPreferenceChangeListener(changed);
        plan.removeCallbacks(expiryCheck);
        power.removeCallbacks(redraw);
        super.onPause();
    }
    private void refresh() {
        if (!visible) return;
        long now=System.currentTimeMillis(), remaining=License.until(this)-now;
        boolean valid=remaining>0, logged=prefs.contains("session"), granted=connected();
        boolean pending=valid && Activation.waiting(this);
        if (pending && granted) { Activation.finish(this); pending=false; }
        if (!valid && prefs.getBoolean("enabled",false)) Activation.pause(this);
        plan.removeCallbacks(expiryCheck);
        if (valid) plan.postDelayed(expiryCheck, Math.min(remaining,900000L));
        boolean on=valid && granted && prefs.getBoolean("enabled",false);
        if (valid && !pending && !granted && prefs.getBoolean("enabled",false)) {
            // Al volver de Ajustes, algunos fabricantes tardan en anunciar el servicio.
            if (!connecting) {
                connecting=true;
                power.postDelayed(()->{
                    connecting=false;
                    if (visible && !connected() && !Activation.waiting(this)) Activation.pause(this);
                    refresh();
                },1800);
            }
        }
        if (pending) { power.removeCallbacks(redraw); power.postDelayed(redraw,700); }
        boolean enhanced=Build.VERSION.SDK_INT==29 ? ScreenSession.running() : prefs.getBoolean("visual",false);
        status.setText(on ? "Activo   ·   "+prefs.getInt("count",0)+" saltos" :
            pending ? "Esperando permiso" : valid ? "En pausa" : logged ? "Revisa tu plan" : "Bienvenido");
        status.setTextColor(on ? GREEN : ACCENT);
        info.setText(on ? "Abre YouTube o YouTube Music y reproduce un video. Mirrow pulsará «Saltar» cuando esté disponible." :
            !valid ? "Entra con tu correo para activar Mirrow. Si ya tienes Plus, tu plan se recupera al iniciar sesión." :
            pending ? "En Accesibilidad, busca Mirrow y activa su servicio. Pulsa Ayuda si no lo encuentras." :
            !granted ? "La primera vez, Android te pedirá que habilites Mirrow en Accesibilidad." :
            "Todo listo para detectar «Saltar» en YouTube y YouTube Music.");
        power.setText(on ? "Pausar Mirrow" : pending ? "Cancelar activación" : "Activar Mirrow");
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(on || pending ? INK : ACCENT);
        bg.setCornerRadius(dp(32));
        power.setBackground(bg);
        power.setMinHeight(dp(58));
        detail.setText(!valid ? "Necesitas un plan activo" : (enhanced ? "Botones y lectura visual" : "Lectura de botones")+
            " · Android "+Build.VERSION.RELEASE);
        visual.setText(enhanced ? "Desactivar lectura visual" : "Añadir lectura visual");
        visual.setVisibility(on ? View.VISIBLE : View.GONE);
        help.setVisibility(valid ? View.VISIBLE : View.GONE);
        long paidUntil=prefs.getLong("until",0);
        String date=DateFormat.getDateTimeInstance(DateFormat.MEDIUM,DateFormat.SHORT).format(new Date(paidUntil));
        String membership=valid ? "Miembro Plus · Plan "+prefs.getString("plan","")+"\nVence el "+date :
            paidUntil>0 && paidUntil<=now ? "Plan vencido el "+date : "Conéctate a Internet para verificar tu plan.";
        plan.setText(logged ? prefs.getString("email","")+"\n"+membership : "Crea una cuenta o usa la que ya tienes.");
        if (valid && prefs.contains("auto_after_login")) {
            long deadline=prefs.getLong("auto_after_login",0);
            prefs.edit().remove("auto_after_login").apply();
            if (deadline>now && !on && !pending) begin();
        }
    }
    private void toast(String s) { Toast.makeText(this,s,Toast.LENGTH_LONG).show(); }
    private int dp(int n) { return Math.round(n*getResources().getDisplayMetrics().density); }
    private void top(View v,int margin) { ((LinearLayout.LayoutParams)v.getLayoutParams()).topMargin=margin; }
    private TextView text(String s,int size,int color,boolean bold) {
        TextView t=new TextView(this);
        t.setText(s);t.setTextSize(size);t.setTextColor(color);
        t.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));
        t.setLetterSpacing(bold?-.03f:0);t.setLineSpacing(0,1.12f);
        column.addView(t);top(t,dp(8));
        return t;
    }
    private TextView link(String s,View.OnClickListener listener) {
        TextView t=text(s,15,ACCENT,true);
        t.setGravity(Gravity.CENTER_VERTICAL);
        t.setMinHeight(dp(48));
        t.setOnClickListener(listener);
        top(t,0);
        return t;
    }
}
