package co.mirrow.app;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk={28,29,30,31,32,33,34,35,36,37})
public class PublicApkTest {
    @Test public void onlyPlayerAndBoundDetector() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        PackageInfo info=app.getPackageManager().getPackageInfo(app.getPackageName(),
            PackageManager.GET_PERMISSIONS | PackageManager.GET_ACTIVITIES | PackageManager.GET_SERVICES |
            PackageManager.GET_RECEIVERS | PackageManager.GET_PROVIDERS | PackageManager.MATCH_DISABLED_COMPONENTS);
        assertArrayEquals(new String[]{"android.permission.INTERNET","android.permission.MODIFY_AUDIO_SETTINGS"},info.requestedPermissions);
        assertEquals(2,info.activities.length);
        for (var activity:info.activities)
            assertEquals(MainActivity.class.getName().equals(activity.name),activity.exported);
        assertEquals(1,info.services.length);
        assertEquals(DetectorService.class.getName(),info.services[0].name);
        assertEquals(android.Manifest.permission.BIND_ACCESSIBILITY_SERVICE,info.services[0].permission);
        try (var definition=app.getResources().getXml(R.xml.detector)) {
            while (definition.next()!=org.xmlpull.v1.XmlPullParser.START_TAG)
                assertNotEquals(org.xmlpull.v1.XmlPullParser.END_DOCUMENT,definition.getEventType());
            String android="http://schemas.android.com/apk/res/android";
            assertEquals("com.google.android.youtube,com.google.android.apps.youtube.music",definition.getAttributeValue(android,"packageNames"));
            assertFalse(definition.getAttributeBooleanValue(android,"canTakeScreenshot",true));
            assertFalse(definition.getAttributeBooleanValue(android,"canPerformGestures",true));
        }
        assertTrue(info.receivers==null || info.receivers.length==0);
        assertTrue(info.providers==null || info.providers.length==0);
        assertEquals(0,info.applicationInfo.flags & (ApplicationInfo.FLAG_USES_CLEARTEXT_TRAFFIC |
            ApplicationInfo.FLAG_ALLOW_BACKUP | ApplicationInfo.FLAG_DEBUGGABLE));
    }

    @Test public void expiredPlanPausesBothModes() {
        var prefs=License.state(RuntimeEnvironment.getApplication());
        prefs.edit().putBoolean("enabled",true).putBoolean("visual",true)
            .putBoolean(Activation.MASTER,true).putBoolean(MediaVolume.OPT_IN,true).apply();
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            assertFalse(Activation.active(prefs));
            assertFalse(prefs.getBoolean(MediaVolume.OPT_IN,true));
            assertFalse(prefs.getBoolean("enabled",true));
            assertFalse(prefs.contains("visual"));
        }
    }

    @Test public void countersNeedIndependentEvidence() {
        SkipCheck pending=new SkipCheck();
        pending.clicked(4,100,true,false);
        assertFalse(pending.check(4,180,false,true));
        assertFalse(pending.check(4,350,false,false));
        assertTrue(pending.check(4,670,false,false));
        assertFalse(pending.check(4,910,false,false));
        pending.clicked(4,1000,false,false);
        assertFalse(pending.check(4,1300,false,false));
        assertFalse(pending.check(4,1700,false,false));
        pending.clicked(4,2000,true,false);
        assertFalse(pending.check(4,2350,true,true));
        assertFalse(pending.check(5,2680,false,false));
        assertFalse(pending.check(5,2990,false,false));
        pending.clicked(4,3000,true,true);
        assertFalse(pending.check(4,3200,false,false));
        assertFalse(pending.check(4,3600,false,false));
    }
}
