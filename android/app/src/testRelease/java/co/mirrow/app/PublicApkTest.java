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
    @Test public void internetIsTheOnlyPermission() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        PackageInfo info=app.getPackageManager().getPackageInfo(app.getPackageName(),
            PackageManager.GET_PERMISSIONS | PackageManager.GET_ACTIVITIES | PackageManager.GET_SERVICES |
            PackageManager.GET_RECEIVERS | PackageManager.GET_PROVIDERS | PackageManager.MATCH_DISABLED_COMPONENTS);
        assertArrayEquals(new String[]{"android.permission.INTERNET"},info.requestedPermissions);
        assertEquals(2,info.activities.length);
        for (var activity:info.activities)
            assertEquals(MainActivity.class.getName().equals(activity.name),activity.exported);
        assertTrue(info.services==null || info.services.length==0);
        assertTrue(info.receivers==null || info.receivers.length==0);
        assertTrue(info.providers==null || info.providers.length==0);
        assertEquals(0,info.applicationInfo.flags & (ApplicationInfo.FLAG_USES_CLEARTEXT_TRAFFIC |
            ApplicationInfo.FLAG_ALLOW_BACKUP | ApplicationInfo.FLAG_DEBUGGABLE));
    }

    @Test public void upgradeRemovesOldModesAndPreservesMembership() {
        var prefs=License.state(RuntimeEnvironment.getApplication());
        prefs.edit().putBoolean("enabled",true).putBoolean("visual",true)
            .putLong("activation_requested",90000).putInt("activation_boot",3)
            .putBoolean("activation_explained",true).putBoolean("external_ad_volume",true)
            .putString("email","user@example.org").putString("plan","Anual").apply();
        try (var controller=Robolectric.buildActivity(MainActivity.class).setup()) {
            assertEquals("user@example.org",prefs.getString("email",null));
            assertEquals("Anual",prefs.getString("plan",null));
            for (String key:new String[]{"enabled","visual","activation_requested","activation_boot",
                    "activation_explained","external_ad_volume"}) assertFalse(prefs.contains(key));
        }
    }
}
