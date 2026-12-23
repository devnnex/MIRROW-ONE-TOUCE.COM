package co.mirrow.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.shadows.ShadowWebView;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk={28,29,30,31,32,33,34,35,36,37},qualifiers="es-rCO-w360dp-h780dp")
public class CompatibilityTest {
    // Sustituye solo la vigencia en la prueba de interfaz, sin crear sesiones
    // de servidor, firmar permisos ni llamar a Wompi.
    @Implements(value=License.class,isInAndroidSdk=false)
    public static class ActivePlan {
        @Implementation protected static long until(Context context) {
            return System.currentTimeMillis()+60_000;
        }
    }

    @Test @Config(shadows=ActivePlan.class)
    public void oneTapUsesPrivatePlayerWithoutSettings() {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            TextView power=app.findViewById(R.id.activate);
            assertEquals("Activar Mirrow",power.getText().toString());
            assertNull(shadowOf(app).getNextStartedActivity());
            assertTrue(power.performClick());
            Intent player=shadowOf(app).getNextStartedActivity();
            assertEquals(PlayerActivity.class.getName(),player.getComponent().getClassName());
            power.performClick();
            assertNull(shadowOf(app).getNextStartedActivity());
            assertNull(ShadowAlertDialog.getLatestAlertDialog());
            assertFalse(License.state(app).getBoolean("enabled",false));
        }
    }

    @Test public void expiredPlayerCannotOpen() {
        try (var controller=Robolectric.buildActivity(PlayerActivity.class).create()) {
            assertTrue(controller.get().isFinishing());
            assertNull(controller.get().findViewById(R.id.player));
        }
    }

    @Test @Config(shadows=ActivePlan.class)
    public void activePlayerOpensMobileYouTube() {
        ShadowWebView.setCurrentWebViewPackage(new android.content.pm.PackageInfo());
        try (var controller=Robolectric.buildActivity(PlayerActivity.class).setup()) {
            PlayerActivity app=controller.get();
            android.webkit.WebView web=app.findViewById(R.id.player);
            assertNotNull(web);
            assertEquals("https://m.youtube.com/?hl=es",shadowOf(web).getLastLoadedUrl());
            assertTrue(web.getSettings().getJavaScriptEnabled());
            assertFalse(web.getSettings().getAllowFileAccess());
            assertFalse(web.getSettings().getAllowContentAccess());
            assertEquals(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW,web.getSettings().getMixedContentMode());
            assertFalse(web.getSettings().getJavaScriptCanOpenWindowsAutomatically());
            TextView status=app.findViewById(R.id.player_status);
            assertEquals("Activo",status.getText().toString());
            app.receiveStatus("{\"skipped\":false,\"reduced\":true}");
            assertEquals("Volumen bajo",status.getText().toString());
            app.receiveStatus("true");
            app.receiveStatus("{\"skipped\":true,\"reduced\":false}");
            assertEquals("1 salto",status.getText().toString());
            app.receiveStatus("{\"skipped\":false,\"reduced\":true}");
            assertTrue(app.findViewById(R.id.player_toggle).performClick());
            assertEquals("En pausa",status.getText().toString());
            assertTrue(app.findViewById(R.id.player_toggle).performClick());
            assertEquals("1 salto",status.getText().toString());
            assertNull(shadowOf(app).getNextStartedActivity());
        }
    }

    @Test public void onlyYouTubeAndConsent() {
        for (String url:new String[]{"https://m.youtube.com/watch?v=abc","https://www.youtube.com/","https://youtube.com/"})
            assertTrue(PlayerActivity.allowed(android.net.Uri.parse(url),false));
        for (String url:new String[]{"https://youtube.com.example.org/","http://m.youtube.com","file:///video",
                "https://youtube.com@other.example","intent://youtube.com","https://m.youtube.com:9090"})
            assertFalse(PlayerActivity.allowed(android.net.Uri.parse(url),true));
        android.net.Uri consent=android.net.Uri.parse("https://consent.youtube.com");
        assertFalse(PlayerActivity.allowed(consent,false));
        assertTrue(PlayerActivity.allowed(consent,true));
    }

    private static String visibleText(View view) {
        if (view.getVisibility()!=View.VISIBLE) return "";
        if (view instanceof TextView t) return t.getText().toString()+"\n";
        StringBuilder text=new StringBuilder();
        if (view instanceof ViewGroup group) {
            for(int i=0;i<group.getChildCount();i++) text.append(visibleText(group.getChildAt(i)));
        }
        return text.toString();
    }

    @Test public void signedOutLaunch() {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            String text=visibleText(app.getWindow().getDecorView());
            assertTrue("SDK "+Build.VERSION.SDK_INT, text.contains("Mirrow"));
            assertFalse(text.contains("Miembro Plus"));
            assertFalse(text.contains("Importar activación"));
            assertFalse(License.state(app).getBoolean("enabled",false));
            assertNull(app.findViewById(R.id.activate));
            assertNotNull(app.findViewById(R.id.email));
            assertNotNull(app.findViewById(R.id.password));
            assertTrue((app.getWindow().getAttributes().flags & android.view.WindowManager.LayoutParams.FLAG_SECURE)!=0);
            for (int id:new int[]{R.id.password,R.id.email,R.id.sign_in,R.id.plans}) {
                assertTrue(app.findViewById(id).getFilterTouchesWhenObscured());
            }
            assertFalse(app.findViewById(R.id.password).isSaveEnabled());
            assertFalse(app.findViewById(R.id.email).isSaveEnabled());
            assertTrue(app.findViewById(R.id.sign_in).performClick());
            assertNull(shadowOf(app).getNextStartedActivity());
            assertTrue(app.findViewById(R.id.plans).performClick());
            Intent browser=shadowOf(app).getNextStartedActivity();
            assertEquals(Intent.ACTION_VIEW,browser.getAction());
            assertEquals("https",browser.getScheme());
            assertEquals("/acceso",browser.getData().getPath());
            assertEquals(43,browser.getData().getQueryParameter("challenge").length());
            assertEquals(License.state(app).getString("state",null),browser.getData().getQueryParameter("state"));
            assertNull(browser.getData().getQueryParameter("verifier"));
        }
    }

    @Test public void rejectsUnexpectedPaymentReturns() throws Exception {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            android.content.SharedPreferences prefs=License.state(app);
            DeviceAccount account=new DeviceAccount(app,message->{});
            String state=account.purchase().getData().getQueryParameter("state");
            String verifier=prefs.getString("verifier",null);
            assertNotNull(verifier);
            String base="co.mirrow.app://cuenta/volver?code="+"a".repeat(43)+"&state=";
            for (String url:new String[]{base+"wrong",base+state+"#link",base+state+"&state="+state,
                    base+state+"&code=other",base.replace("cuenta","%63uenta")+state,
                    base.replace("volver","%76olver")+state,"co.mirrow.app:opaque"}) {
                account.handle(android.net.Uri.parse(url));
                assertFalse(account.busy());
                assertEquals(verifier,prefs.getString("verifier",null));
                assertFalse(prefs.contains("session"));
            }
            prefs.edit().putLong("deadline",System.currentTimeMillis()-100).apply();
            account.handle(android.net.Uri.parse(base+state));
            assertFalse(account.busy());
            assertFalse(prefs.contains("session"));
        }
    }
}
