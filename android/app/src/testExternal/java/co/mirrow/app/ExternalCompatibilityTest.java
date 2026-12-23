package co.mirrow.app;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.Looper;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;
import android.widget.TextView;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlertDialog;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk={28,29,30,31,32,33,34,35,36,37},qualifiers="es-rCO-w360dp-h780dp")
public class ExternalCompatibilityTest {
    @Test @Config(shadows=CompatibilityTest.ActivePlan.class)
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
