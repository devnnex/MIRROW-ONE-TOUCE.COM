package co.mirrow.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.*;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

// El detector vive solo en esta pantalla. No hay puente de JavaScript hacia
// Android, comunicación de credenciales ni permisos de captura.
public final class PlayerActivity extends Activity {
    private static final String HOME="https://m.youtube.com/?hl=es";
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Runnable poll=this::scan;
    private final Runnable sync=this::synchronize;
    private DeviceAccount account;
    private SharedPreferences prefs;
    private long until;
    private boolean visible,paused,failed,scanning,reduced;
    private String script;
    private WebView player;
    private TextView toggle,summary;
    private LinearLayout content,problem;
    private FrameLayout frame;
    private ProgressBar progress;
    private View full;
    private WebChromeClient.CustomViewCallback fullCallback;
    private int count;
    private final SharedPreferences.OnSharedPreferenceChangeListener changed=(s,key)->{
        if (key==null || "session".equals(key) || "license".equals(key)) validatePlan();
        if (Activation.MASTER.equals(key)) { paused=!Activation.active(prefs); update(); }
    };

    static boolean allowed(Uri uri,boolean consent) {
        if (uri==null || !"https".equals(uri.getScheme())) return false;
        String host=uri.getEncodedAuthority();
        return "m.youtube.com".equals(host) || "www.youtube.com".equals(host) ||
            "youtube.com".equals(host) || (consent && "consent.youtube.com".equals(host));
    }

    static void clearBrowserData() {
        if (WebView.getCurrentWebViewPackage()==null) return;
        try {
            CookieManager.getInstance().removeAllCookies(null);
            WebStorage.getInstance().deleteAllData();
        } catch (RuntimeException ignored) { /* WebView sin proveedor. */ }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs=License.state(this);
        if (!validatePlan()) return;
        account=new DeviceAccount(this,ignored->{ if (visible) validatePlan(); });
        paused=!Activation.active(prefs);
        frame=new FrameLayout(this);
        MainActivity.insets(frame);
        content=new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        frame.addView(content);
        setContentView(frame);
        LinearLayout bar=new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        content.addView(bar,-1,-2);
        bar.addView(control("‹  Mirrow",v->finish()));
        summary=new TextView(this);
        summary.setId(R.id.player_status);
        summary.setGravity(Gravity.CENTER);
        summary.setTextSize(14);
        bar.addView(summary,new LinearLayout.LayoutParams(0,-2,1));
        toggle=control("",v->{
            if (!validatePlan()) return;
            if (Activation.active(prefs)) Activation.pause(this);
            else if (!prefs.getBoolean(Activation.INTERNAL_ONLY,false) && Activation.connected(this))
                Activation.enable(this);
            else Activation.integrated(this,prefs.getBoolean(Activation.INTERNAL_ONLY,false));
            paused=!Activation.active(prefs);
            update();
        });
        toggle.setId(R.id.player_toggle);
        bar.addView(toggle);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        content.addView(progress,-1,dp(3));
        problem=new LinearLayout(this);
        problem.setOrientation(LinearLayout.VERTICAL);
        problem.setGravity(Gravity.CENTER);
        problem.setPadding(dp(24),dp(24),dp(24),dp(24));
        problem.setVisibility(View.GONE);
        content.addView(problem,-1,-1);
        attach();
    }

    @SuppressLint("SetJavaScriptEnabled") // El reproductor web de YouTube lo requiere.
    private void attach() {
        if (player!=null) return;
        failed=false;
        problem.setVisibility(View.GONE);
        try {
            if (WebView.getCurrentWebViewPackage()==null) {
                showError("Actualiza Android System WebView o Chrome para ver videos aquí."); return;
            }
            try (InputStream input=getAssets().open("player.js")) {
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                byte[] buffer=new byte[4096];
                int length;
                while ((length=input.read(buffer))!=-1) bytes.write(buffer,0,length);
                script=new String(bytes.toByteArray(),StandardCharsets.UTF_8);
            }
            player=new WebView(this);
            player.setId(R.id.player);
            player.setSaveEnabled(false);
            WebSettings options=player.getSettings();
            options.setAllowFileAccess(false);
            options.setAllowContentAccess(false);
            options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            options.setGeolocationEnabled(false);
            options.setSafeBrowsingEnabled(true);
            options.setDomStorageEnabled(true);
            options.setJavaScriptCanOpenWindowsAutomatically(false);
            options.setJavaScriptEnabled(true);
            options.setMediaPlaybackRequiresUserGesture(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(player,false);
            player.setDownloadListener((url,agent,disposition,mime,bytes)->
                Toast.makeText(this,"Las descargas están desactivadas en el reproductor.",Toast.LENGTH_SHORT).show());
            player.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (!request.isForMainFrame()) return false;
                    if (allowed(request.getUrl(),true)) return false;
                    Toast.makeText(PlayerActivity.this,"Aquí puedes ver videos públicos de YouTube. Este enlace no está disponible.",Toast.LENGTH_SHORT).show();
                    return true;
                }
                @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                    if (view!=player) return;
                    if (!allowed(Uri.parse(url),true)) {
                        view.stopLoading();
                        showError("Este enlace no es de YouTube. Vuelve al inicio para elegir otro video.");
                    } else progress.setVisibility(View.VISIBLE);
                }
                @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error) {
                    if (request.isForMainFrame() && view==player)
                        showError("No se pudo abrir YouTube. Revisa tu conexión e inténtalo de nuevo.");
                }
                @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail) {
                    if (player==view) {
                        player=null;
                        content.removeView(view);
                        view.destroy();
                        showError("La vista de video se cerró. Puedes abrirla de nuevo.");
                    }
                    return true;
                }
            });
            player.setWebChromeClient(new WebChromeClient(){
                @Override public void onPermissionRequest(android.webkit.PermissionRequest request) {
                    request.deny();
                }
                @Override public boolean onShowFileChooser(WebView view,
                        android.webkit.ValueCallback<Uri[]> callback,FileChooserParams params) {
                    callback.onReceiveValue(null);
                    return true;
                }
                @Override public void onProgressChanged(WebView view,int value) {
                    progress.setProgress(value);
                    if (value==100) progress.setVisibility(View.INVISIBLE);
                }
                @Override public void onShowCustomView(View view,CustomViewCallback callback) {
                    if (full!=null) { callback.onCustomViewHidden(); return; }
                    full=view; fullCallback=callback;
                    frame.addView(view,-1,-1);
                    view.setBackgroundColor(Color.BLACK);
                }
                @Override public void onHideCustomView() { hideFull(); }
            });
            content.addView(player,new LinearLayout.LayoutParams(-1,0,1));
            player.loadUrl(HOME);
            update();
        } catch (RuntimeException | java.io.IOException unavailable) {
            showError("No pudimos iniciar el reproductor. Comprueba que Android System WebView esté actualizado.");
        }
    }

    private void showError(String message) {
        failed=true;
        releaseAudio();
        hideFull();
        if (player!=null) { player.onPause(); player.setVisibility(View.GONE); }
        progress.setVisibility(View.INVISIBLE);
        problem.removeAllViews();
        problem.setVisibility(View.VISIBLE);
        TextView label=new TextView(this);
        label.setText(message); label.setTextSize(17); label.setGravity(Gravity.CENTER);
        problem.addView(label);
        problem.addView(control("Volver a intentar",v->{ releasePlayer(); attach(); }));
        update();
    }

    private void update() {
        if (paused || failed) releaseAudio();
        toggle.setText(paused ? "Activar" : "Pausar");
        toggle.setVisibility(failed ? View.INVISIBLE : View.VISIBLE);
        showStatus();
        main.removeCallbacks(poll);
        if (visible && !paused && !failed && player!=null) main.post(poll);
    }

    private void showStatus() {
        String active=count==0 ? "Activo" : count==1 ? "1 salto" : count+" saltos";
        summary.setText(failed ? "" : paused ? "En pausa" : reduced ? "Volumen bajo" : active);
        summary.setTextColor(paused ? MainActivity.GRAY : MainActivity.GREEN);
    }

    void receiveStatus(String result) {
        if (result==null || result.length()>100) return;
        try {
            JSONObject state=new JSONObject(result);
            boolean skipped=state.getBoolean("skipped"), lower=state.getBoolean("reduced");
            if (!skipped && lower==reduced) return;
            if (skipped) { count++; Activation.confirmed(this); }
            reduced=lower;
            showStatus();
        } catch (JSONException invalid) { /* La página pudo cambiar durante la consulta. */ }
    }

    private boolean validatePlan() {
        until=License.until(this);
        if (until>System.currentTimeMillis()) return true;
        releaseAudio();
        if (!isFinishing()) {
            Toast.makeText(this,"Revisa la vigencia de tu plan en Mirrow.",Toast.LENGTH_SHORT).show();
            finish();
        }
        return false;
    }

    private void synchronize() {
        main.removeCallbacks(sync);
        if (!visible || !validatePlan()) return;
        account.sync();
        main.postDelayed(sync,Math.max(1,Math.min(900000L,until-System.currentTimeMillis())));
    }

    private void scan() {
        if (!visible || isFinishing() || paused || failed || player==null) return;
        if (System.currentTimeMillis()>=until && !validatePlan()) return;
        String url=player.getUrl();
        if (hasWindowFocus() && url!=null && allowed(Uri.parse(url),false)) {
            WebView current=player;
            scanning=true;
            current.evaluateJavascript(script,result->{
                if (scanning && current==player && visible && !paused && !failed && !isFinishing())
                    receiveStatus(result);
            });
        } else releaseAudio();
        main.postDelayed(poll,220);
    }

    private void releaseAudio() {
        if (reduced) { reduced=false; showStatus(); }
        if (!scanning || player==null) return;
        scanning=false;
        String url=player.getUrl();
        if (url!=null && allowed(Uri.parse(url),false)) {
            player.evaluateJavascript("(()=>{const s=window[Symbol.for('co.mirrow.skip')];if(s)s.release()})()",null);
        }
    }

    private void hideFull() {
        if (full==null) return;
        frame.removeView(full); full=null;
        WebChromeClient.CustomViewCallback callback=fullCallback;
        fullCallback=null;
        callback.onCustomViewHidden();
    }
    private TextView control(String title,View.OnClickListener action) {
        TextView link=new TextView(this);
        link.setText(title); link.setTextSize(16);
        link.setTextColor(MainActivity.ACCENT);
        link.setPadding(dp(14),dp(12),dp(14),dp(12));
        link.setGravity(Gravity.CENTER); link.setMinHeight(dp(52));
        link.setOnClickListener(action); return link;
    }
    private int dp(int n) {return Math.round(n*getResources().getDisplayMetrics().density);}

    @Override protected void onResume() {
        super.onResume();
        if (isFinishing() || !validatePlan()) return;
        paused=!Activation.active(prefs);
        visible=true;
        prefs.registerOnSharedPreferenceChangeListener(changed);
        if (player!=null && !failed) player.onResume();
        synchronize();
        update();
    }
    @Override protected void onPause() {
        visible=false;
        releaseAudio();
        prefs.unregisterOnSharedPreferenceChangeListener(changed);
        main.removeCallbacksAndMessages(null);
        if (player!=null) player.onPause();
        super.onPause();
    }
    @Override public void onBackPressed() {
        if (full!=null) hideFull();
        else if (player!=null && !failed && player.canGoBack()) player.goBack();
        else finish();
    }
    private void releasePlayer() {
        releaseAudio();
        hideFull();
        if (player!=null) {
            content.removeView(player);
            player.destroy();
            player=null;
        }
    }
    @Override protected void onDestroy() {
        releasePlayer(); super.onDestroy();
    }
}
