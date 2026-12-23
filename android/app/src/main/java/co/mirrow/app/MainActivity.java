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
    private TextView message, detail, membership;
    private EditText email,password;
    private Button action;
    private DeviceAccount account;
    private String screen="";
    private boolean visible;
    private final Runnable check=()->{ refresh(); account.sync(); };
    private final Runnable redraw=this::refresh;
    private final SharedPreferences.OnSharedPreferenceChangeListener updated=(s,k)->{
        if (visible && !"count".equals(k)) {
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
        String next=plus ? "plus" : prefs.contains("session") ? "plan" : "login";
        if (!next.equals(screen)) {
            if (password!=null) {
                password.setText("");
                getSystemService(InputMethodManager.class).hideSoftInputFromWindow(password.getWindowToken(),0);
            }
            email=null; password=null;
            screen=next;
            column.removeAllViews();
            scroll.scrollTo(0,0);
            TextView brand=text("Mirrow",24,INK,true,0);
            android.graphics.drawable.Drawable logo=getDrawable(R.drawable.mark);
            logo.setBounds(0,0,dp(34),dp(34));
            brand.setCompoundDrawables(logo,null,null,null);
            brand.setCompoundDrawablePadding(dp(10));
            brand.setGravity(Gravity.CENTER_VERTICAL);
            if ("login".equals(screen)) loginScreen();
            else memberScreen(plus);
            message=text("",15,ACCENT,false,10);
            message.setVisibility(View.GONE);
            message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        }
        if ("login".equals(screen)) {
            action.setEnabled(!account.busy());
            action.setText(account.busy() ? "Conectando…" : "Iniciar sesión");
        } else {
            long until=prefs.getLong("until",0);
            String date=DateFormat.getDateInstance(DateFormat.LONG).format(new Date(until));
            boolean stale=until>now && !plus;
            String line=plus ? "Plan "+prefs.getString("plan","")+" · Vence el "+date :
                stale ? "Conéctate para validar tu plan." : until>0 ? "Tu plan venció el "+date : "Tu cuenta aún no tiene un plan activo.";
            membership.setText(prefs.getString("email","")+"\n"+line);
            if (plus) {
                action.setEnabled(true);
            } else {
                detail.setText(stale ? "Tu plan necesita una verificación. Revisa tu conexión a Internet." :
                    "Si acabas de pagar, actualiza tu plan para comprobar la aprobación de Wompi.");
                action.setText(account.busy() ? "Verificando…" : "Actualizar mi plan");
                action.setEnabled(!account.busy());
                findViewById(R.id.plans).setVisibility(stale ? View.GONE : View.VISIBLE);
            }
        }
        PlaybackMode.refresh(this,prefs,plus);
        scroll.removeCallbacks(check);
        if (plus && visible) scroll.postDelayed(check,Math.min(remaining,900000L));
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

    private void memberScreen(boolean plus) {
        TextView badge=text(plus ? "Miembro Plus" : "Mi cuenta",15,plus ? GREEN : GRAY,true,46);
        badge.setBackground(shape(plus ? 0xffe6f4eb : 0xfff1eeeb,22));
        badge.setPadding(dp(15),dp(7),dp(15),dp(7));
        badge.getLayoutParams().width=LinearLayout.LayoutParams.WRAP_CONTENT;
        text(plus ? "Todo listo" : "Tu plan",34,INK,true,18);
        detail=text(plus ? "Abre YouTube aquí y elige un video. Mirrow baja el volumen del anuncio, pulsa «Saltar» o «Skip» cuando aparece y restaura el volumen al terminar." : "",17,GRAY,false,8);
        if (plus) {
            action=primary("Activar Mirrow",R.id.activate,v->{
                if (!v.isEnabled()) return;
                if (License.until(this)>System.currentTimeMillis()) {
                    v.setEnabled(false);
                    startActivity(new Intent(this,PlayerActivity.class));
                }
                else { refresh(); account.sync(); }
            });
            text("Solo en Mirrow · Sin permisos adicionales",14,GREEN,false,10).setGravity(Gravity.CENTER);
        } else {
            action=primary("Actualizar mi plan",R.id.activate,v->{
                message.setVisibility(View.GONE);
                account.sync(); refresh();
            });
            link("Ver planes y pagar",R.id.plans,v->purchase());
        }
        membership=text("",15,GRAY,false,34);
        membership.setBackground(shape(0xfff2efea,18));
        membership.setPadding(dp(16),dp(14),dp(16),dp(14));
        link("Mi cuenta",View.NO_ID,v->options());
        if ("test".equals(BuildConfig.ENVIRONMENT)) text("Prueba de Wompi · Sin cobros reales",13,GRAY,false,10);
    }

    private void options() {
        new AlertDialog.Builder(this).setTitle("Mi cuenta")
            .setItems(new String[]{"Actualizar mi plan","Cerrar sesión"},(d,i)->{
                if (i==0) { account.sync(); refresh(); }
                else new AlertDialog.Builder(this).setTitle("¿Cerrar sesión?")
                    .setMessage("Mirrow dejará de detectar saltos en este teléfono.")
                    .setNegativeButton("Cancelar",null)
                    .setPositiveButton("Cerrar sesión",(dialog,which)->{
                        account.logout();
                        PlayerActivity.clearBrowserData();
                    }).show();
            }).show();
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
        prefs.unregisterOnSharedPreferenceChangeListener(updated);
        scroll.removeCallbacks(check);
        scroll.removeCallbacks(redraw);
        super.onPause();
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
