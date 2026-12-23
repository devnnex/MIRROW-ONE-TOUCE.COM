package co.mirrow.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import org.json.JSONObject;

final class License {
    static SharedPreferences state(Context context) {
        return context.getSharedPreferences("mirrow", Context.MODE_PRIVATE);
    }

    static long verify(String value, String device) {
        if (value == null || device == null || value.length() > 2048) return 0;
        try {
            String[] parts = value.split("\\.", -1);
            if (parts.length != 2) return 0;
            Signature validator = Signature.getInstance("SHA256withECDSA");
            byte[] key = Base64.decode(BuildConfig.PUBLIC_KEY, Base64.DEFAULT);
            validator.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(key)));
            validator.update(parts[0].getBytes(StandardCharsets.US_ASCII));
            if (!validator.verify(Base64.decode(parts[1], Base64.URL_SAFE))) return 0;
            JSONObject json = new JSONObject(new String(Base64.decode(parts[0], Base64.URL_SAFE), StandardCharsets.UTF_8));
            if (!BuildConfig.SITE.equals(json.getString("origin")) ||
                !BuildConfig.ENVIRONMENT.equals(json.getString("environment")) ||
                !"android".equals(json.getString("platform")) ||
                !device.equals(json.getString("device"))) return 0;
            return json.getLong("until");
        } catch (Exception invalid) { return 0; }
    }

    static long until(Context context) {
        SharedPreferences prefs = state(context);
        if (!prefs.contains("session")) return 0;
        return verify(prefs.getString("license", ""), prefs.getString("device",null));
    }
}
