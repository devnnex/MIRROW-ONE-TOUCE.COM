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
    public void integratedOnlyNeverRequiresSettingsAndHonorsPause() {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            View power=app.findViewById(R.id.activate);
            assertEquals("Activar Mirrow",power.getContentDescription());
            assertFalse(power.isActivated());
            assertTrue(power.performClick());
            ShadowAlertDialog.getLatestAlertDialog().getButton(android.app.AlertDialog.BUTTON_NEGATIVE).performClick();
            shadowOf(android.os.Looper.getMainLooper()).idle();
            assertTrue(power.isActivated());
            assertTrue(Activation.active(License.state(app)));
            assertFalse(License.state(app).getBoolean("enabled",false));
            assertTrue(power.performClick());
            assertFalse(power.isActivated());
            assertTrue(power.performClick());
            assertTrue(power.isActivated());
            assertNull(shadowOf(app).getNextStartedActivity());
            assertTrue(app.findViewById(R.id.open_player).performClick());
            Intent player=shadowOf(app).getNextStartedActivity();
            assertEquals(PlayerActivity.class.getName(),player.getComponent().getClassName());
            assertTrue(Activation.active(License.state(app)));
        }
    }

    private void permission(MainActivity app,boolean granted) {
        var manager=app.getSystemService(android.view.accessibility.AccessibilityManager.class);
        var service=new android.accessibilityservice.AccessibilityServiceInfo();
        var info=new android.content.pm.ResolveInfo();
        info.serviceInfo=new android.content.pm.ServiceInfo();
        info.serviceInfo.packageName=app.getPackageName();
        info.serviceInfo.name=DetectorService.class.getName();
        org.robolectric.util.ReflectionHelpers.setField(service,"mResolveInfo",info);
        shadowOf(manager).setEnabledAccessibilityServiceList(granted ? java.util.List.of(service) : java.util.List.of());
    }

    @Test @Config(shadows=ActivePlan.class)
    public void oneGrantCombinedToggleAndProfile() {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            var prefs=License.state(app);
            View power=app.findViewById(R.id.activate);
            assertTrue(power.performClick());
            ShadowAlertDialog.getLatestAlertDialog().getButton(android.app.AlertDialog.BUTTON_POSITIVE).performClick();
            shadowOf(android.os.Looper.getMainLooper()).idle();
            assertEquals(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS,shadowOf(app).getNextStartedActivity().getAction());
            assertTrue(Activation.waiting(app));
            controller.pause();
            permission(app,true);
            controller.resume();
            assertTrue(power.isActivated());
            assertTrue(prefs.getBoolean("enabled",false));
            assertTrue(prefs.getBoolean(MediaVolume.OPT_IN,false));
            assertFalse(Activation.waiting(app));
            assertTrue(power.performClick());
            assertFalse(power.isActivated());
            assertFalse(prefs.getBoolean("enabled",true));
            assertFalse(prefs.getBoolean(MediaVolume.OPT_IN,true));
            controller.pause().resume();
            assertTrue(power.performClick());
            assertTrue(power.isActivated());
            assertTrue(prefs.getBoolean(MediaVolume.OPT_IN,false));
            assertNull(shadowOf(app).getNextStartedActivity());
            Activation.confirmed(app);
            prefs.edit().putString("email","m@example.org").putString("plan","mensual")
                .putLong("until",System.currentTimeMillis()+9999999).apply();
            controller.pause().resume();
            assertEquals("1",((TextView)app.findViewById(R.id.confirmed_count)).getText());
            assertTrue(app.findViewById(R.id.profile).performClick());
            String profile=visibleText(ShadowAlertDialog.getLatestAlertDialog().getWindow().getDecorView());
            assertTrue(profile.contains("Miembro Plus") && profile.contains("m@example.org") && profile.contains("Vence el"));
            ShadowAlertDialog.getLatestAlertDialog().dismiss();
            controller.pause();
            permission(app,false);
            controller.resume();
            assertTrue(((TextView)app.findViewById(R.id.detector_state)).getText().toString().contains("Solo aquí"));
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
        Activation.integrated(org.robolectric.RuntimeEnvironment.getApplication(),true);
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
            assertFalse(Activation.active(License.state(app)));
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
