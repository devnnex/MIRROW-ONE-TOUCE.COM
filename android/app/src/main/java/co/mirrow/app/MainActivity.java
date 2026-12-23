package co.mirrow.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import java.text.DateFormat;
import java.util.Date;

public final class MainActivity extends Activity {
    static final int ACCENT=0xffc93708, INK=0xff1d1c1a, GRAY=0xff605d59, GREEN=0xff126443;
    private SharedPreferences prefs;
    private LinearLayout column;
    private ScrollView scroll;
    private TextView message;
    private DetectorPanel panel;
    private AlertDialog profile;
    private EditText email,password;
    private Button action;
    private DeviceAccount account;
    private String screen="";
    private boolean visible;
    private final Runnable check=()->{ refresh(); account.sync(); };
    private final Runnable redraw=this::refresh;
    private final SharedPreferences.OnSharedPreferenceChangeListener updated=(s,k)->{
        if (visible) {
            scroll.removeCallbacks(redraw);
            scroll.post(redraw);
        }
    };

    static void insets(View view) {
        if (Build.VERSION.SDK_INT>=30) {
            view.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|
                    WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return insets;
            });
        }
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        prefs=License.state(this);
        prefs.edit().remove("auto_after_login").apply();
        account=new DeviceAccount(this,error->{
            if (isDestroyed() || isFinishing() || !visible) return;
            refresh();
            if (error!=null) notice(error);
        });
        scroll=new ScrollView(this);
        scroll.setFillViewport(true);
        insets(scroll);
        column=new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(dp(24),dp(24),dp(24),dp(24));
        scroll.addView(column);
        setContentView(scroll);
        if (saved==null) handleReturn(getIntent());
        refresh();
    }

    private void refresh() {
        long now=System.currentTimeMillis(), remaining=License.until(this)-now;
        boolean plus=remaining>0;
        String next=plus || prefs.contains("session") ? "member" : "login";
        if (!next.equals(screen)) {
            if (password!=null) {
                password.setText("");
                getSystemService(InputMethodManager.class).hideSoftInputFromWindow(password.getWindowToken(),0);
            }
            email=null; password=null;
            if (panel!=null) { panel.close(); panel=null; }
            if (profile!=null) profile.dismiss();
            screen=next;
            column.removeAllViews();
            scroll.scrollTo(0,0);
            if ("login".equals(screen)) {
                TextView brand=text("Mirrow",24,INK,true,0);
                android.graphics.drawable.Drawable logo=getDrawable(R.drawable.mark);
                logo.setBounds(0,0,dp(34),dp(34));
                brand.setCompoundDrawables(logo,null,null,null);
                brand.setCompoundDrawablePadding(dp(10));
                brand.setGravity(Gravity.CENTER_VERTICAL);
                loginScreen();
            } else panel=new DetectorPanel(this,column);
            message=text("",15,ACCENT,false,10);
            message.setVisibility(View.GONE);
            message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        }
        if (panel==null) {
            action.setEnabled(!account.busy());
            action.setText(account.busy() ? "Conectando…" : "Iniciar sesión");
        } else if (visible) panel.resume();
        else panel.update();
        PlaybackMode.refresh(this,prefs,plus);
        scroll.removeCallbacks(check);
        if (plus && visible) scroll.postDelayed(check,Math.min(remaining,900000L));
        if (profile!=null && profile.isShowing()) profile.setMessage(profileInfo());
    }

    private void loginScreen() {
        text("Entra a Mirrow",32,INK,true,44);
        text("Usa el correo de tu compra. Tu plan se recupera automáticamente.",17,GRAY,false,10);
        email=field("Correo electrónico",R.id.email,InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,View.AUTOFILL_HINT_USERNAME);
        email.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        password=field("Contraseña",R.id.password,InputType.TYPE_TEXT_VARIATION_PASSWORD,View.AUTOFILL_HINT_PASSWORD);
        password.setImeOptions(EditorInfo.IME_ACTION_DONE);
        password.setOnEditorActionListener((v,id,event)->{
            if (id!=EditorInfo.IME_ACTION_DONE) return false;
            submit(); return true;
        });
        action=primary("Iniciar sesión",R.id.sign_in,v->submit());
        link("Crear cuenta o elegir un plan",R.id.plans,v->purchase());
        text("El registro y el pago se abren en el navegador. Mirrow nunca te pedirá datos de tu tarjeta en la app.",14,GRAY,false,12);
    }

    private void submit() {
        if (account.busy()) return;
        String user=email.getText().toString().trim();
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(user).matches()) {
            email.setError("Escribe un correo válido."); email.requestFocus(); return;
        }
        if (password.length()<10 || password.length()>128) {
            password.setError("Usa entre 10 y 128 caracteres."); password.requestFocus(); return;
        }
        message.setVisibility(View.GONE);
        account.login(user,password.getText().toString());
        refresh();
    }

    private String profileInfo() {
        long until=prefs.getLong("until",0), now=System.currentTimeMillis();
        DateFormat fmt=DateFormat.getDateTimeInstance(DateFormat.LONG,DateFormat.SHORT,new java.util.Locale("es","CO"));
        String plan=prefs.getString("plan","");
        String status=License.until(this)>now ? "Miembro Plus · Plan "+plan+"\nVence el "+fmt.format(new Date(until))
            : until>now ? "Conéctate a Internet para verificar tu plan."
            : until>0 ? "Tu plan venció el "+fmt.format(new Date(until)) : "Sin plan activo";
        return prefs.getString("email","")+"\n\n"+status+
            ("test".equals(BuildConfig.ENVIRONMENT) ? "\n\nPrueba de Wompi · Sin cobros reales" : "");
    }

    void planOptions() {
        new AlertDialog.Builder(this).setTitle("Mi membresía").setMessage(profileInfo())
            .setPositiveButton("Actualizar",(d,i)->{account.sync();refresh();})
            .setNegativeButton("Cerrar",null)
            .setNeutralButton("Ver planes",(d,i)->purchase()).show();
    }

    void options() {
        AlertDialog.Builder dialog=new AlertDialog.Builder(this).setTitle("Mi perfil").setMessage(profileInfo())
            .setPositiveButton("Cerrar",null)
            .setNegativeButton("Cerrar sesión",(d,i)->new AlertDialog.Builder(this).setTitle("¿Cerrar sesión?")
                .setMessage("Se pausará Mirrow y se eliminarán los datos locales de esta cuenta.")
                .setNegativeButton("Cancelar",null)
                .setPositiveButton("Cerrar sesión",(confirm,which)->{
                    Activation.pause(this);
                    account.logout();
                    PlayerActivity.clearBrowserData();
                }).show());
        LinearLayout actions=new LinearLayout(this);
        actions.setOrientation(LinearLayout.VERTICAL);
        actions.setPadding(dp(20),dp(6),dp(20),0);
        if (License.until(this)>System.currentTimeMillis()) {
            boolean both=Activation.connected(this) && !prefs.getBoolean(Activation.INTERNAL_ONLY,false);
            profileAction(actions,both ? "Usar solo el reproductor integrado" : "Activar también en la app de YouTube",v->{
                profile.dismiss();
                if (panel==null) return;
                if (!both) panel.requestExternal();
                else if (Activation.active(prefs)) Activation.integrated(this,true);
                else prefs.edit().putBoolean(Activation.INTERNAL_ONLY,true).apply();
                refresh();
            });
        } else profileAction(actions,"Ver planes",v->{profile.dismiss();purchase();});
        profileAction(actions,"Actualizar mi plan",v->{ account.sync();refresh(); });
        profile=dialog.setView(actions).show();
    }

    private void profileAction(LinearLayout parent,String title,View.OnClickListener tap) {
        Button button=new Button(this,null,android.R.attr.borderlessButtonStyle);
        button.setText(title); button.setAllCaps(false); button.setTextSize(16);
        button.setTextColor(ACCENT); button.setGravity(Gravity.CENTER_VERTICAL);
        button.setFilterTouchesWhenObscured(true); button.setMinHeight(dp(48));
        button.setOnClickListener(tap); parent.addView(button,-1,-2);
    }

    private void purchase() {
        if (account.busy()) { notice("Estamos revisando tu cuenta. Espera un momento."); return; }
        try { startActivity(account.purchase()); }
        catch (Exception error) { notice("Revisa que tengas un navegador disponible para crear tu cuenta o pagar."); }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleReturn(intent);
        refresh();
    }
    private void handleReturn(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;
        account.handle(intent.getData());
        // No conservar el código de intercambio en el intent de la pantalla.
        setIntent(new Intent(this,MainActivity.class));
    }
    @Override protected void onResume() {
        super.onResume();
        visible=true;
        prefs.registerOnSharedPreferenceChangeListener(updated);
        account.sync();
        refresh();
    }
    @Override protected void onPause() {
        visible=false;
        if (panel!=null) panel.pause();
        prefs.unregisterOnSharedPreferenceChangeListener(updated);
        scroll.removeCallbacks(check);
        scroll.removeCallbacks(redraw);
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (panel!=null) panel.close();
        if (profile!=null) profile.dismiss();
        super.onDestroy();
    }

    private void notice(String value) { message.setText(value); message.setVisibility(View.VISIBLE); }
    private int dp(int n) {return Math.round(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable shape(int color,int radius) {
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(color); bg.setCornerRadius(dp(radius)); return bg;
    }
    private void add(View v,int margin) {
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
        lp.topMargin=dp(margin);
        column.addView(v,lp);
    }
    private TextView text(String value,int size,int color,boolean bold,int top) {
        TextView t=new TextView(this);
        t.setText(value); t.setTextColor(color); t.setTextSize(size);
        t.setTypeface(Typeface.create("sans-serif",bold?Typeface.BOLD:Typeface.NORMAL));
        t.setLetterSpacing(bold ? -.025f : 0); t.setLineSpacing(0,1.13f);
        add(t,top); return t;
    }
    private EditText field(String name,int id,int variation,String hint) {
        TextView label=text(name,15,INK,true,18);
        label.setLabelFor(id);
        EditText input=new EditText(this);
        input.setId(id); input.setSingleLine(true);
        input.setSaveEnabled(false);
        input.setFilterTouchesWhenObscured(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | variation);
        input.setAutofillHints(hint);
        input.setTextColor(INK); input.setTextSize(17);
        input.setMinHeight(dp(54)); input.setPadding(dp(14),dp(10),dp(14),dp(10));
        GradientDrawable bg=shape(Color.WHITE,14);
        bg.setStroke(dp(1),0xffc9c4be);
        input.setBackground(bg);
        input.setOnFocusChangeListener((v,focused)->bg.setStroke(dp(focused?2:1),focused?ACCENT:0xffc9c4be));
        add(input,6);
        return input;
    }
    private Button primary(String title,int id,View.OnClickListener tap) {
        Button button=new Button(this);
        button.setFilterTouchesWhenObscured(true);
        button.setId(id); button.setText(title); button.setTextSize(18);
        button.setAllCaps(false); button.setTextColor(Color.WHITE);
        button.setTypeface(Typeface.DEFAULT_BOLD); button.setBackground(shape(ACCENT,30));
        button.setPadding(dp(12),dp(12),dp(12),dp(12)); button.setMinHeight(dp(58));
        button.setOnClickListener(tap); add(button,26); return button;
    }
    void link(String title,int id,View.OnClickListener tap) {
        TextView button=text(title,16,ACCENT,true,6);
        button.setFilterTouchesWhenObscured(true);
        button.setId(id); button.setGravity(Gravity.CENTER);
        button.setMinHeight(dp(48)); button.setOnClickListener(tap);
    }
}
