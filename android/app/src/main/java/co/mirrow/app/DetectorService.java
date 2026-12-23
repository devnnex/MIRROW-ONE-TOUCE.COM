package co.mirrow.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Path;
import android.graphics.Rect;
import android.hardware.HardwareBuffer;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.Display;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.List;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.regex.Pattern;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

public final class DetectorService extends AccessibilityService {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Rules rules = new Rules();
    private static final Pattern AD = Pattern.compile("(?iu)\\b(anuncios?|patrocinado|publicidad|ads?|advertisements?|sponsored)\\b");
    private SharedPreferences prefs;
    private MediaVolume volume;
    private boolean adIndicator, listening;
    private int visualWindow=-1;
    private long visualUntil;
    private final BroadcastReceiver locked = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { stopAudio(); }
    };
    private TextRecognizer recognizer;
    private long expires, lastRead, lastScan;
    private boolean busy;
    private int visited, generation;
    private final Runnable scan = this::inspect;
    private final SharedPreferences.OnSharedPreferenceChangeListener listener = (settings,key) -> {
        if (key == null || "license".equals(key) || "session".equals(key)) expires = License.until(this);
        if (!enabled() || !settings.getBoolean(MediaVolume.OPT_IN,false)) stopAudio();
        if (!"count".equals(key)) {
            generation++;
            schedule(0);
        }
    };

    @Override protected void onServiceConnected() {
        prefs = License.state(this);
        volume = MediaVolume.forMusic(getSystemService(AudioManager.class));
        if (!listening) {
            registerReceiver(locked,new IntentFilter(Intent.ACTION_SCREEN_OFF));
            listening=true;
        }
        prefs.registerOnSharedPreferenceChangeListener(listener);
        expires = License.until(this);
        Activation.finish(this);
        schedule(0);
    }

    private boolean enabled() {
        return prefs != null && expires > System.currentTimeMillis() && prefs.getBoolean("enabled", false);
    }

    private void schedule(long delay) {
        main.removeCallbacks(scan);
        if (enabled()) main.postDelayed(scan,delay);
    }

    private void stopAudio() {
        visualUntil=0;
        adIndicator=false;
        if (volume!=null) volume.update(false);
    }

    private void updateAudio(int windowId) {
        boolean visualAd = mode()!=Rules.Capture.NONE && visualWindow==windowId &&
            SystemClock.elapsedRealtime()<visualUntil;
        volume.update(enabled() && prefs.getBoolean(MediaVolume.OPT_IN,false) && (adIndicator || visualAd));
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || !Rules.target(event.getPackageName()) || !enabled()) return;
        if (SystemClock.elapsedRealtime() - lastScan >= 120) schedule(0);
    }

    private AccessibilityNodeInfo currentWindow() {
        if (!enabled() || !getSystemService(PowerManager.class).isInteractive()
                || getSystemService(KeyguardManager.class).isKeyguardLocked()) return null;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        return root != null && Rules.target(root.getPackageName()) ? root : null;
    }

    private void inspect() {
        lastScan = SystemClock.elapsedRealtime();
        AccessibilityNodeInfo root = currentWindow();
        if (root == null) { stopAudio(); return; }
        schedule(450);
        if (!getSystemService(AudioManager.class).isMusicActive()) { stopAudio(); return; }
        adIndicator = false;
        visited = 0;
        AccessibilityNodeInfo direct = search(root, null, 0);
        if (direct!=null) { adIndicator=true; visualUntil=0; }
        updateAudio(root.getWindowId());
        if (direct != null) {
            if (busy) generation++;
            click(direct, root.getWindowId());
            return;
        }
        Rules.Capture mode = mode();
        if (mode == Rules.Capture.NONE) rules.missing(lastScan);
        else if (!busy && lastScan - lastRead >= 900) capture(root, mode);
    }

    private static boolean blank(CharSequence s) { return s == null || s.toString().trim().isEmpty(); }

    // Se permite pulsar un control que Android identifica como interactivo.
    // Un título, subtítulo o palabra dibujada fuera de un botón se descarta.
    private AccessibilityNodeInfo search(AccessibilityNodeInfo node, Rect word, int depth) {
        if (node == null || depth > 36 || ++visited > 550) return null;
        if (node.isVisibleToUser() && Rules.target(node.getPackageName())) {
            CharSequence text = node.getText(), description = node.getContentDescription();
            if (word==null && !adIndicator && Rules.adIndicator(node.getViewIdResourceName(),text,description))
                adIndicator=true;
            boolean label = Rules.labelled(text, description);
            if (word == null && label) {
                AccessibilityNodeInfo button = node;
                for (int i=0; button != null && i<3; i++, button=button.getParent()) {
                    if (!button.isVisibleToUser() || !button.isEnabled() || !Rules.target(button.getPackageName())) break;
                    if (button.isClickable() && isButton(button, true)) return button;
                }
            } else if (word != null && blank(text) && blank(description) &&
                    node.isClickable() && isButton(node, false)) {
                Rect box = new Rect();
                node.getBoundsInScreen(box);
                if (box.contains(word.centerX(), word.centerY()) && box.height() <= word.height()*5
                        && box.width() <= word.width()*6) return node;
            }
        }
        int count = node.getChildCount();
        for (int i=0; i<count && visited<550; i++) {
            AccessibilityNodeInfo button = search(node.getChild(i), word, depth+1);
            if (button != null) return button;
        }
        return null;
    }

    private boolean isButton(AccessibilityNodeInfo node, boolean labelled) {
        String id = String.valueOf(node.getViewIdResourceName());
        String cls = String.valueOf(node.getClassName());
        if (id.contains("skip") || cls.endsWith("Button")) return true;
        if (!labelled || node.getChildCount() > 3) return false;
        Rect box = new Rect();
        node.getBoundsInScreen(box);
        float dp = getResources().getDisplayMetrics().density;
        return !box.isEmpty() && box.height() <= 80 * dp && box.width() <= 245 * dp;
    }

    private void click(AccessibilityNodeInfo button, int windowId) {
        AccessibilityNodeInfo root = currentWindow();
        long now = SystemClock.elapsedRealtime();
        if (root == null || root.getWindowId() != windowId || button.getWindowId() != windowId ||
            !Rules.target(button.getPackageName()) || !button.refresh() || !button.isVisibleToUser() ||
            !rules.allowed(now) || !button.isEnabled() || !button.isClickable() ||
            !getSystemService(AudioManager.class).isMusicActive()) return;
        if (button.performAction(AccessibilityNodeInfo.ACTION_CLICK)) { rules.clicked(now); return; }
        // Algunos controles publican ACTION_CLICK pero devuelven false. Solo
        // en ese caso se admite un gesto en el centro del botón verificado.
        Rect box=new Rect();
        button.getBoundsInScreen(box);
        root=currentWindow();
        if (root==null || root.getWindowId()!=windowId || box.isEmpty()) return;
        Rect area=clearRegion(root);
        if (area!=null && area.contains(box) && box.width()<=area.width()/2 &&
            box.height()<=area.height()/4 && getSystemService(AudioManager.class).isMusicActive()) {
            tap(box.centerX(),box.centerY(),now);
        }
    }

    private Rules.Capture mode() {
        boolean session = ScreenSession.running();
        boolean visual = Build.VERSION.SDK_INT == 29 ? session : prefs != null && prefs.getBoolean("visual",false);
        return Rules.capture(Build.VERSION.SDK_INT,visual,session);
    }

    // getWindows() solo enumera las ventanas interactivas de la pantalla principal.
    // Excluir las barras del sistema y descartar ventanas cubiertas o flotantes.
    static boolean removeBar(Rect region, Rect bar, int maxThickness) {
        if (bar.left <= region.left && bar.right >= region.right && bar.height() <= maxThickness) {
            if (bar.top <= region.top) region.top = bar.bottom;
            else if (bar.bottom >= region.bottom) region.bottom = bar.top;
            else return false;
        } else if (bar.top <= region.top && bar.bottom >= region.bottom && bar.width() <= maxThickness) {
            if (bar.left <= region.left) region.left = bar.right;
            else if (bar.right >= region.right) region.right = bar.left;
            else return false;
        } else return false;
        return !region.isEmpty();
    }

    private Rect clearRegion(AccessibilityNodeInfo root) {
        List<AccessibilityWindowInfo> windows = getWindows();
        AccessibilityWindowInfo target = null;
        for (AccessibilityWindowInfo window : windows) {
            if (window.getId() == root.getWindowId()) target = window;
        }
        if (target == null || !target.isActive() || !target.isFocused() || target.isInPictureInPictureMode()
                || target.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) return null;
        Rect region = new Rect(), box = new Rect();
        root.getBoundsInScreen(region);
        target.getBoundsInScreen(box);
        if (!region.intersect(box)) return null;
        int thickness = Math.round(80 * getResources().getDisplayMetrics().density);
        for (AccessibilityWindowInfo window : windows) {
            if (window.getLayer() <= target.getLayer()) continue;
            window.getBoundsInScreen(box);
            if (!Rect.intersects(region,box)) continue;
            if (window.getType() != AccessibilityWindowInfo.TYPE_SYSTEM || !removeBar(region,box,thickness)) return null;
        }
        return region;
    }

    private final class Frame {
        final int id, version = generation;
        final long started = SystemClock.elapsedRealtime();
        final Rect area, window = new Rect();
        final Rules.Capture kind;

        Frame(AccessibilityNodeInfo root, Rect area, Rules.Capture kind) {
            this.id = root.getWindowId();
            this.area = area;
            this.kind = kind;
            root.getBoundsInScreen(window);
        }

        AccessibilityNodeInfo current() {
            if (version != generation || kind != mode()) return null;
            AccessibilityNodeInfo root = currentWindow();
            if (root == null) return null;
            Rect bounds = new Rect();
            root.getBoundsInScreen(bounds);
            boolean valid = Rules.frameValid(id,root.getWindowId(),SystemClock.elapsedRealtime()-started,
                    window.equals(bounds),getSystemService(AudioManager.class).isMusicActive(),area.equals(clearRegion(root)));
            return valid ? root : null;
        }
    }

    private void tapPaintedButton(Frame frame, Rect word) {
        int x = word.centerX(), y = word.centerY();
        long now = SystemClock.elapsedRealtime();
        Rect bounds = frame.area;
        if (!bounds.contains(word) || x < bounds.centerX() ||
                (bounds.height()>bounds.width() && y>bounds.centerY()) ||
                !rules.stableWord(frame.id,x,y,now,Math.max(5,word.height()/2)) ||
                frame.current()==null || !rules.allowed(now)) return;
        tap(x,y,now);
    }

    private void tap(int x,int y,long now) {
        Path path = new Path();
        path.moveTo(x,y);
        GestureDescription tap = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path,0,55)).build();
        if (dispatchGesture(tap,null,null)) rules.clicked(now);
    }

    private void capture(AccessibilityNodeInfo root, Rules.Capture kind) {
        Rect area = clearRegion(root);
        if (area == null || area.isEmpty()) return;
        Frame frame = new Frame(root,area,kind);
        busy = true;
        lastRead = frame.started;
        try {
            if (Build.VERSION.SDK_INT>=30) screenshot(frame);
            else if (!ScreenSession.request(area,()->frame.current()!=null,bitmap->process(frame,bitmap))) busy=false;
        } catch (RuntimeException denied) { busy=false; }
    }

    @androidx.annotation.RequiresApi(30)
    private void screenshot(Frame frame) {
        TakeScreenshotCallback resultHandler = new TakeScreenshotCallback() {
            @Override public void onFailure(int errorCode) {
                // Una captura denegada no significa que el botón haya desaparecido.
                busy = false;
            }
            @Override public void onSuccess(ScreenshotResult result) {
                Bitmap image = null;
                try (HardwareBuffer buffer = result.getHardwareBuffer()) {
                    if (frame.current() != null) {
                        Bitmap pixels = Bitmap.wrapHardwareBuffer(buffer,result.getColorSpace());
                        if (pixels != null) {
                            try {
                                Rect crop = new Rect(frame.area);
                                if (frame.kind == Rules.Capture.WINDOW) {
                                    crop.offset(-frame.window.left,-frame.window.top);
                                    if (pixels.getWidth()!=frame.window.width() || pixels.getHeight()!=frame.window.height()) return;
                                }
                                if (!new Rect(0,0,pixels.getWidth(),pixels.getHeight()).contains(crop)) return;
                                Bitmap region = Bitmap.createBitmap(pixels,crop.left,crop.top,crop.width(),crop.height());
                                try { image = region.copy(Bitmap.Config.ARGB_8888,false); }
                                finally { if (region!=pixels) region.recycle(); }
                            } finally { pixels.recycle(); }
                        }
                    }
                } catch (RuntimeException unavailable) {
                    // La detección de botones sigue activa si falla el controlador gráfico.
                } finally { process(frame,image); }
            }
        };
        if (Build.VERSION.SDK_INT >= 34) takeScreenshotOfWindow(frame.id,getMainExecutor(),resultHandler);
        else takeScreenshot(Display.DEFAULT_DISPLAY,getMainExecutor(),resultHandler);
    }

    private void process(Frame frame, Bitmap image) {
        if (image == null) { busy=false; return; }
        try {
            if (frame.current() != null) {
                if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                recognize(image,frame);
                return;
            }
        } catch (RuntimeException unavailable) { /* Mantener la lectura de botones. */ }
        image.recycle();
        busy=false;
    }

    private void recognize(Bitmap image, Frame frame) {
        Rect bounds=frame.area;
        recognizer.process(InputImage.fromBitmap(image,0)).addOnCompleteListener(getMainExecutor(),task -> {
            try {
                AccessibilityNodeInfo root = frame.current();
                if (root == null || !task.isSuccessful()) return;
                boolean adContext=AD.matcher(task.getResult().getText()).find();
                visualWindow=frame.id;
                visualUntil=0;
                for (Text.TextBlock block:task.getResult().getTextBlocks()) {
                    for (Text.Line line:block.getLines()) {
                        if (Rules.adIndicator(null,line.getText(),null) ||
                                (adContext && Rules.matches(line.getText()))) {
                            visualUntil=SystemClock.elapsedRealtime()+1650;
                        }
                    }
                }
                updateAudio(frame.id);
                for (Text.TextBlock block : task.getResult().getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        Rect r = line.getBoundingBox();
                        if (r == null || !Rules.matches(line.getText())) continue;
                        float sx = (float)bounds.width()/image.getWidth();
                        float sy = (float)bounds.height()/image.getHeight();
                        Rect word = new Rect(bounds.left + Math.round(r.left*sx),bounds.top + Math.round(r.top*sy),
                                bounds.left + Math.round(r.right*sx),bounds.top + Math.round(r.bottom*sy));
                        visited = 0;
                        AccessibilityNodeInfo control = search(root, word, 0);
                        if (control != null) {
                            if (frame.current()!=null) {
                                visualUntil=SystemClock.elapsedRealtime()+1650;
                                updateAudio(frame.id);
                                click(control,frame.id);
                            }
                            return;
                        }
                        if (adContext) {
                            tapPaintedButton(frame,word);
                            return;
                        }
                    }
                }
                rules.missing(SystemClock.elapsedRealtime());
            } finally { image.recycle(); busy = false; }
        });
    }

    @Override public void onInterrupt() { generation++; main.removeCallbacks(scan); stopAudio(); }
    @Override public boolean onUnbind(android.content.Intent intent) {
        disconnect();
        return super.onUnbind(intent);
    }
    private void disconnect() {
        onInterrupt();
        if (listening) { unregisterReceiver(locked); listening=false; }
        ScreenSession.stop(this);
        if (prefs != null) prefs.unregisterOnSharedPreferenceChangeListener(listener);
        prefs = null;
        if (recognizer != null) { recognizer.close(); recognizer=null; }
    }
    @Override public void onDestroy() {
        disconnect();
        super.onDestroy();
    }
}
