package co.mirrow.app;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.Looper;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;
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
import org.robolectric.util.ReflectionHelpers;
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
    public void grantOnceThenToggle() {
        try (var controller=Robolectric.buildActivity(ExternalActivity.class).setup()) {
            ExternalActivity app=controller.get();
            android.widget.CheckBox volume=app.findViewById(R.id.external_volume);
            assertFalse(volume.isChecked());
            volume.performClick();
            assertTrue(License.state(app).getBoolean(MediaVolume.OPT_IN,false));
            volume.performClick();
            assertFalse(License.state(app).getBoolean(MediaVolume.OPT_IN,true));
            TextView power=app.findViewById(R.id.activate);
            assertTrue(power.performClick());
            AlertDialog prompt=ShadowAlertDialog.getLatestAlertDialog();
            assertNotNull(prompt);
            assertTrue(prompt.getButton(AlertDialog.BUTTON_POSITIVE).performClick());
            shadowOf(Looper.getMainLooper()).idle();
            Intent settings=shadowOf(app).getNextStartedActivity();
            assertEquals(Settings.ACTION_ACCESSIBILITY_SETTINGS,settings.getAction());
            assertTrue(Activation.waiting(app));
            assertFalse(License.state(app).getBoolean("enabled",false));
            controller.pause();
            AccessibilityManager manager=app.getSystemService(AccessibilityManager.class);
            AccessibilityServiceInfo service=new AccessibilityServiceInfo();
            ResolveInfo info=new ResolveInfo();
            info.serviceInfo=new ServiceInfo();
            info.serviceInfo.packageName=app.getPackageName();
            ReflectionHelpers.setField(service,"mResolveInfo",info);
            shadowOf(manager).setEnabledAccessibilityServiceList(java.util.List.of(service));
            controller.resume();
            assertFalse(Activation.waiting(app));
            assertEquals("Pausar control externo",power.getText().toString());
            power.performClick();
            assertFalse(License.state(app).getBoolean("enabled",false));
            power.performClick();
            assertTrue(License.state(app).getBoolean("enabled",false));
            assertNull(shadowOf(app).getNextStartedActivity());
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
            assertNull(shadowOf(app).getNextStartedActivity());
            assertNull(ShadowAlertDialog.getLatestAlertDialog());
            assertFalse(Activation.waiting(app));
            assertFalse(License.state(app).getBoolean("enabled",false));
            assertFalse(ScreenSession.running());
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
            assertNull(shadowOf(app).getNextStartedActivity());
            assertFalse(ScreenSession.running());
            assertFalse(Activation.waiting(app));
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
            assertFalse(Activation.waiting(app));
        }
    }

    @Test public void permissionAloneCannotGrantPlus() {
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            MainActivity app=controller.get();
            assertEquals(Build.VERSION.SDK_INT==29,app.getResources().getBoolean(R.bool.allow_screen_session));
            Activation.request(app,true);
            assertTrue(Activation.waiting(app));
            assertEquals(Build.VERSION.SDK_INT>=30,License.state(app).getBoolean("visual",false));
            Activation.finish(app);
            assertFalse(License.state(app).getBoolean("enabled",false));
            Activation.pause(app);
            assertFalse(Activation.waiting(app));
            assertFalse(ScreenSession.running());
        }
    }

    @Test public void systemBarsAndFloatingOverlays() {
        Rect screen=new Rect(0,0,1080,2400);
        assertTrue(DetectorService.removeBar(screen,new Rect(0,0,1080,80),200));
        assertTrue(DetectorService.removeBar(screen,new Rect(0,2340,1080,2400),200));
        assertEquals(new Rect(0,80,1080,2340),screen);
        assertFalse(DetectorService.removeBar(screen,new Rect(15,600,1050,680),200));
        assertFalse(DetectorService.removeBar(screen,new Rect(0,80,1080,1100),200));
        assertTrue(DetectorService.removeBar(screen,new Rect(980,0,1080,2400),200));
        assertEquals(new Rect(0,80,980,2340),screen);
    }
}
