package co.mirrow.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.function.Consumer;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

// Correo y contraseña viajan por HTTPS solo a Mirrow. El almacenamiento
// local conserva la sesión cifrada, nunca la contraseña ni datos de cobro.
final class DeviceAccount {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final String KEY = "mirrow.android.session";
    private final SharedPreferences prefs;
    private final Consumer<String> notify;
    private int generation;
    private boolean busy;

    DeviceAccount(Context context, Consumer<String> notify) {
        this.prefs = License.state(context);
        this.notify = notify;
    }

    private static String encode(byte[] data) {
        return Base64.encodeToString(data, Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
    }

    private static String random() {
        byte[] data = new byte[32];
        new SecureRandom().nextBytes(data);
        return encode(data);
    }

    private static byte[] digest(String text) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.US_ASCII));
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey)store.getKey(KEY,null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    private static String seal(String secret) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        return encode(cipher.getIV()) + "." + encode(cipher.doFinal(secret.getBytes(StandardCharsets.US_ASCII)));
    }

    private static String unseal(String value) throws Exception {
        String[] parts = value.split("\\.");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.URL_SAFE)));
        return new String(cipher.doFinal(Base64.decode(parts[1],Base64.URL_SAFE)),StandardCharsets.US_ASCII);
    }

    Intent purchase() throws Exception {
        String verifier=random(), state=random();
        Uri url = Uri.parse(BuildConfig.SITE+"/acceso").buildUpon()
            .appendQueryParameter("state",state).appendQueryParameter("challenge",encode(digest(verifier))).build();
        if (!"https".equals(url.getScheme())) throw new IllegalStateException();
        prefs.edit().putString("verifier",verifier).putString("state",state)
            .putLong("deadline",System.currentTimeMillis()+3600000).apply();
        return new Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE);
    }

    void handle(Uri uri) {
        if (uri==null || !"co.mirrow.app".equals(uri.getScheme()) || !"cuenta".equals(uri.getAuthority())
                || !"/volver".equals(uri.getPath())) return;
        String code=uri.getQueryParameter("code"), verifier=prefs.getString("verifier",null);
        if (code==null || !code.matches("[A-Za-z0-9_-]{43}") || verifier==null ||
            prefs.getLong("deadline",0)<=System.currentTimeMillis() ||
            !prefs.getString("state","").equals(uri.getQueryParameter("state"))) {
            notify.accept("Por seguridad, inicia sesión otra vez desde esta app.");
            return;
        }
        prefs.edit().remove("verifier").remove("state").remove("deadline").apply();
        load("exchange",code,verifier);
    }

    private static final class SignedOut extends Exception {}
    private static final class RateLimit extends Exception {}

    private static JSONObject request(String action, String token, JSONObject body) throws Exception {
        HttpsURLConnection http = (HttpsURLConnection)new URL(BuildConfig.SITE+"/api/android/"+action).openConnection();
        try {
            http.setConnectTimeout(12000);
            http.setReadTimeout(22000);
            http.setInstanceFollowRedirects(false);
            http.setUseCaches(false);
            if (token!=null) http.setRequestProperty("Authorization","Bearer "+token);
            if (body!=null) {
                http.setRequestMethod("POST");
                http.setRequestProperty("Content-Type","application/json");
                http.setDoOutput(true);
                try(OutputStream out=http.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            }
            int status=http.getResponseCode();
            if (status==429) throw new RateLimit();
            if (status==401 || status==403) throw new SignedOut();
            if (status!=200) throw new java.io.IOException();
            try (InputStream stream = http.getInputStream()) {
                byte[] data = new byte[8192];
                int size=0,n;
                while (size<data.length && (n=stream.read(data,size,data.length-size))>0) size+=n;
                if (size==data.length) throw new java.io.IOException();
                return new JSONObject(new String(data,0,size,StandardCharsets.UTF_8));
            }
        } finally { http.disconnect(); }
    }

    boolean busy() { return busy; }

    void sync() { if (!busy && prefs.contains("session")) load("status",null,null); }

    void login(String email,String password) {
        if (!busy && !prefs.contains("session")) {
            prefs.edit().remove("state").remove("deadline").remove("verifier").apply();
            load("login",email,password);
        }
    }

    private void load(String action,String first,String second) {
        boolean sync="status".equals(action);
        int check=++generation;
        busy=true;
        String stored=prefs.getString("session",null);
        worker.execute(()->{
            try {
                String token;
                JSONObject response;
                if (!sync) {
                    JSONObject credentials="login".equals(action)
                        ? new JSONObject().put("email",first).put("password",second)
                        : new JSONObject().put("code",first).put("verifier",second);
                    response=request(action,null,credentials);
                    token=response.getString("token");
                } else {
                    try { token=unseal(stored); } catch (Exception invalid) { throw new SignedOut(); }
                    response=request("status",token,null);
                }
                if (!BuildConfig.ENVIRONMENT.equals(response.getString("environment"))) throw new java.io.IOException();
                StringBuilder hash=new StringBuilder();
                for (byte b:digest(token)) hash.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
                String device=hash.toString();
                String ticket=response.optString("ticket","");
                boolean plus=response.getBoolean("plus");
                if (plus && License.verify(ticket,device)<=System.currentTimeMillis()) throw new java.io.IOException();
                SharedPreferences.Editor changes=prefs.edit().putString("device",device)
                    .putString("session",sync ? stored : seal(token))
                    .putString("email",response.getString("email"))
                    .putString("plan",response.optString("plan","")).putLong("until",response.getLong("until"));
                if (plus) changes.putString("license",ticket);
                else changes.remove("license").remove(Activation.PENDING).putBoolean("enabled",false);
                main.post(()->{
                    if (check!=generation) return;
                    busy=false;
                    if (!java.util.Objects.equals(stored,prefs.getString("session",null))) return;
                    if (!sync && !device.equals(prefs.getString("device",null))) {
                        changes.remove(Activation.PENDING).remove(Activation.EXPLAINED).remove(MediaVolume.OPT_IN)
                            .putBoolean("enabled",false).putBoolean("visual",false).putInt("count",0);
                    }
                    changes.apply();
                    notify.accept(null);
                });
            } catch (Exception error) {
                main.post(()->{
                    if (check!=generation) return;
                    busy=false;
                    if (!java.util.Objects.equals(stored,prefs.getString("session",null))) return;
                    if (error instanceof SignedOut) {
                        if (sync) clear();
                        notify.accept("login".equals(action) ? "Revisa tu correo y contraseña." :
                            "Tu sesión venció. Vuelve a ingresar con tu correo.");
                    } else if (error instanceof RateLimit) notify.accept("Demasiados intentos. Espera unos minutos.");
                    else notify.accept("No pudimos conectar con Mirrow. Revisa tu conexión e inténtalo de nuevo.");
                });
            }
        });
    }

    private void clear() {
        generation++;
        busy=false;
        prefs.edit().remove("session").remove("device").remove("email").remove("plan").remove("until")
            .remove("state").remove("deadline").remove("verifier").remove("license")
            .remove(Activation.PENDING).remove(Activation.EXPLAINED).remove("auto_after_login").remove(MediaVolume.OPT_IN)
            .putBoolean("enabled",false).putBoolean("visual",false).putInt("count",0).apply();
    }

    void logout() {
        String stored=prefs.getString("session",null);
        clear();
        notify.accept("Sesión de la app cerrada.");
        worker.execute(()->{
            try { request("logout",unseal(stored),new JSONObject()); } catch (Exception ignored) {}
        });
    }
}
