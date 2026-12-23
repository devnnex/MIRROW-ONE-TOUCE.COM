package co.mirrow.app;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.regex.Pattern;

// No se adquieren imágenes ni se generan gestos. La única acción posible es
// ACTION_CLICK en un control visible y habilitado de las dos apps permitidas.
public final class DetectorService extends AccessibilityService {
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Runnable scan=this::inspect;
    private final SkipCheck confirmation=new SkipCheck();
    private final Rules rules=new Rules();
    private static final Pattern END=Pattern.compile("(?:^|\\D)(?:0?0:0[01]|[01] ?(?:s|seg))$",Pattern.CASE_INSENSITIVE);
    private AudioManager audio;
    private MediaVolume volume;
    private SharedPreferences prefs;
    private long expires,lastScan;
    private int previousWindow=-1;
    private int resumeWindow=-1,resumeAttempts;
    private long lastResume;
    private final SharedPreferences.OnSharedPreferenceChangeListener listener=(state,key)->{
        if ("count".equals(key) || "last_skip".equals(key)) return;
        if (key==null || "license".equals(key) || "session".equals(key)) expires=License.until(this);
        if (!enabled()) reset();
        else schedule(0);
    };

    @Override protected void onServiceConnected() {
        prefs=License.state(this);
        audio=getSystemService(AudioManager.class);
        volume=MediaVolume.forMusic(audio);
        prefs.registerOnSharedPreferenceChangeListener(listener);
        expires=License.until(this);
        Activation.finish(this);
        if (enabled()) schedule(0);
    }

    private boolean enabled() {
        return prefs!=null && expires>System.currentTimeMillis() && Activation.active(prefs)
            && prefs.getBoolean("enabled",false) && !prefs.getBoolean(Activation.INTERNAL_ONLY,false);
    }

    private void schedule(long delay) {
        main.removeCallbacks(scan);
        main.postDelayed(scan,delay);
    }

    private void reset() {
        main.removeCallbacks(scan);
        confirmation.cancel();
        rules.missing(SystemClock.elapsedRealtime());
        previousWindow=-1;
        resumeWindow=-1;
        resumeAttempts=0;
        lastResume=0;
        if (volume!=null) volume.update(false);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event!=null && Rules.target(event.getPackageName()) && enabled() &&
                SystemClock.elapsedRealtime()-lastScan>=90) schedule(0);
    }

    private AccessibilityNodeInfo currentWindow() {
        if (!enabled() || !getSystemService(PowerManager.class).isInteractive()
                || getSystemService(KeyguardManager.class).isKeyguardLocked()) return null;
        AccessibilityNodeInfo root=getRootInActiveWindow();
        return root!=null && Rules.target(root.getPackageName()) ? root : null;
    }

    static final class Controls {
        AccessibilityNodeInfo button,label,resumeButton,resumeLabel;
        boolean ad,ending;
        int visited;

        void inspect(AccessibilityNodeInfo node,int depth) {
            if (node==null || depth>36 || ++visited>550 || !Rules.target(node.getPackageName())) return;
            if (node.isVisibleToUser()) {
                CharSequence text=node.getText(), description=node.getContentDescription();
                String id=node.getViewIdResourceName();
                if (Rules.adIndicator(id,text,description)) {
                    // El identificador del propio botón no confirma que acabara un anuncio.
                    if (!Rules.labelled(text,description) && (id==null || !id.contains("skip_button")
                            && !id.contains("skip_ad_button"))) {
                        ad=true;
                        if (ending(text) || ending(description)) ending=true;
                    }
                }
                if (button==null && node.isEnabled() && Rules.labelled(text,description)) {
                    AccessibilityNodeInfo candidate=node;
                    for (int i=0; candidate!=null && i<3; i++,candidate=candidate.getParent()) {
                        if (!candidate.isVisibleToUser() || !candidate.isEnabled()
                                || !Rules.target(candidate.getPackageName())) break;
                        if (candidate.isClickable() && (String.valueOf(candidate.getClassName()).endsWith("Button")
                                || String.valueOf(candidate.getViewIdResourceName()).contains("skip")
                                || candidate.getChildCount()<=3)) {
                            button=candidate; label=node; ad=true; break;
                        }
                    }
                }
                if (resumeButton==null && node.isEnabled() && Rules.resumeLabelled(text,description)) {
                    AccessibilityNodeInfo candidate=node;
                    for (int i=0; candidate!=null && i<3; i++,candidate=candidate.getParent()) {
                        if (!candidate.isVisibleToUser() || !candidate.isEnabled()
                                || !Rules.target(candidate.getPackageName())) break;
                        if (candidate.isClickable() && (String.valueOf(candidate.getClassName()).endsWith("Button")
                                || candidate.getChildCount()<=3)) {
                            resumeButton=candidate;
                            resumeLabel=node;
                            break;
                        }
                    }
                }
            }
            for (int i=0; i<node.getChildCount() && visited<550; i++) inspect(node.getChild(i),depth+1);
        }
        private boolean ending(CharSequence text) {
            return text!=null && text.length()<=70 && END.matcher(text).find();
        }
        boolean click(int window) {
            return button!=null && button.getWindowId()==window && label.getWindowId()==window
                && label.refresh() && button.refresh() && Rules.target(label.getPackageName())
                && Rules.target(button.getPackageName()) && label.isEnabled() && label.isVisibleToUser()
                && Rules.labelled(label.getText(),label.getContentDescription())
                && button.isVisibleToUser() && button.isClickable() && button.isEnabled()
                && button.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
        boolean clickResume(int window) {
            return resumeButton!=null && resumeLabel!=null && resumeButton.getWindowId()==window
                && resumeLabel.getWindowId()==window && resumeLabel.refresh() && resumeButton.refresh()
                && Rules.target(resumeLabel.getPackageName()) && Rules.target(resumeButton.getPackageName())
                && resumeLabel.isEnabled() && resumeLabel.isVisibleToUser()
                && Rules.resumeLabelled(resumeLabel.getText(),resumeLabel.getContentDescription())
                && resumeButton.isVisibleToUser() && resumeButton.isClickable() && resumeButton.isEnabled()
                && resumeButton.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }
    }

    private void inspect() {
        lastScan=SystemClock.elapsedRealtime();
        try {
            AccessibilityNodeInfo root=currentWindow();
            if (root==null) { reset(); return; }
            int id=root.getWindowId();
            if (id!=previousWindow) { reset(); previousWindow=id; }
            schedule(280);
            Controls controls=new Controls();
            controls.inspect(root,0);
            if (controls.resumeButton==null || audio.isMusicActive()) {
                resumeWindow=-1;
                resumeAttempts=0;
            } else {
                volume.update(false);
                if (resumeWindow!=id) { resumeWindow=id; resumeAttempts=0; }
                if (resumeAttempts<3 && (resumeAttempts==0 || lastScan-lastResume>=1400)) {
                    AccessibilityNodeInfo current=currentWindow();
                    if (current!=null && current.getWindowId()==id && controls.clickResume(id)) {
                        resumeAttempts++;
                        lastResume=lastScan;
                        confirmation.cancel();
                        return;
                    }
                }
            }
            if (!audio.isMusicActive()) {
                volume.update(false);
                confirmation.cancel();
                rules.missing(lastScan);
                return;
            }
            resumeWindow=-1;
            resumeAttempts=0;
            boolean button=controls.button!=null;
            boolean ad=controls.ad || button;
            volume.update(ad && prefs.getBoolean(MediaVolume.OPT_IN,false));
            if (confirmation.check(id,lastScan,button,controls.ad)) Activation.confirmed(this);
            if (!button) { rules.missing(lastScan); return; }
            if (!rules.allowed(lastScan)) return;
            AccessibilityNodeInfo current=currentWindow();
            if (current==null || current.getWindowId()!=id || !audio.isMusicActive()) { reset(); return; }
            if (controls.click(id)) {
                rules.clicked(lastScan);
                confirmation.clicked(id,lastScan,controls.ad,controls.ending);
            }
        } catch (RuntimeException changed) {
            // La vista o el servicio pueden desaparecer al cambiar de app.
            reset();
        }
    }

    @Override public void onInterrupt() { reset(); }
    @Override public boolean onUnbind(android.content.Intent intent) {
        disconnect();
        return super.onUnbind(intent);
    }
    private void disconnect() {
        reset();
        if (prefs!=null) prefs.unregisterOnSharedPreferenceChangeListener(listener);
        prefs=null;
    }
    @Override public void onDestroy() { disconnect(); super.onDestroy(); }
}
