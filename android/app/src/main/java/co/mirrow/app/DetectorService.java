package co.mirrow.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.app.KeyguardManager;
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
    private static final Pattern AD = Pattern.compile("(?iu)\\b(anuncio|anuncios|patrocinado|publicidad)\\b");
    private SharedPreferences prefs;
    private TextRecognizer recognizer;
    private long expires, lastRead, lastScan;
    private boolean busy;
    private int visited;
    private final Runnable scan = this::inspect;
    private final SharedPreferences.OnSharedPreferenceChangeListener listener = (settings,key) -> {
        if (key == null || "license".equals(key) || "session".equals(key)) expires = License.until(this);
        if ("enabled".equals(key) || "license".equals(key)) schedule(0);
    };

    @Override protected void onServiceConnected() {
        prefs = License.state(this);
        prefs.registerOnSharedPreferenceChangeListener(listener);
        expires = License.until(this);
        schedule(0);
    }

    private boolean enabled() {
        return prefs != null && expires > System.currentTimeMillis() && prefs.getBoolean("enabled", false);
    }

    private void schedule(long delay) {
        main.removeCallbacks(scan);
        if (enabled()) main.postDelayed(scan,delay);
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || !Rules.target(event.getPackageName()) || !enabled()) return;
        if (SystemClock.elapsedRealtime() - lastScan >= 220) schedule(0);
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
        if (root == null) return; // El siguiente evento de YouTube vuelve a iniciar el detector.
        schedule(650);
        if (!getSystemService(AudioManager.class).isMusicActive()) return;
        visited = 0;
        AccessibilityNodeInfo direct = search(root, null, 0);
        if (direct != null) {
            click(direct, root.getWindowId());
            return;
        }
        if (Build.VERSION.SDK_INT >= 34 && prefs.getBoolean("visual", false)) {
            if (!busy && lastScan - lastRead >= 900) capture(root);
        } else rules.missing(lastScan);
    }

    private static boolean blank(CharSequence s) { return s == null || s.toString().trim().isEmpty(); }

    // Se permite pulsar un control que Android identifica como interactivo.
    // Un título, subtítulo o palabra dibujada fuera de un botón se descarta.
    private AccessibilityNodeInfo search(AccessibilityNodeInfo node, Rect word, int depth) {
        if (node == null || depth > 36 || ++visited > 550) return null;
        if (node.isVisibleToUser() && Rules.target(node.getPackageName())) {
            CharSequence text = node.getText(), description = node.getContentDescription();
            boolean label = Rules.matches(text) || (blank(text) && Rules.matches(description));
            if (word == null && label) {
                AccessibilityNodeInfo button = node;
                for (int i=0; button != null && i<3; i++, button=button.getParent()) {
                    if (!button.isVisibleToUser()) break;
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
        if (button.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            counted(now);
        }
    }

    private void counted(long now) {
        rules.clicked(now);
        prefs.edit().putInt("count", prefs.getInt("count",0)+1).apply();
    }

    private void tapPaintedButton(int id, Rect bounds, Rect word) {
        int x = word.centerX(), y = word.centerY();
        long now = SystemClock.elapsedRealtime();
        // Evita comentarios y títulos. Se exigen dos lecturas en la misma
        // posición durante un anuncio y se vuelve a verificar la ventana.
        if (!bounds.contains(word) || x < bounds.centerX() ||
                (bounds.height()>bounds.width() && y>bounds.centerY()) ||
                now-lastRead>1100 || !rules.stableWord(id,x,y,now,Math.max(5,word.height()/2))) return;
        AccessibilityNodeInfo root = currentWindow();
        if (root==null || root.getWindowId()!=id || !prefs.getBoolean("visual",false) ||
                !getSystemService(AudioManager.class).isMusicActive() || !rules.allowed(now)) return;
        Path path = new Path();
        path.moveTo(x,y);
        GestureDescription tap = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path,0,55)).build();
        if (dispatchGesture(tap,null,null)) counted(now);
    }

    @android.annotation.TargetApi(34)
    private void capture(AccessibilityNodeInfo root) {
        int id = root.getWindowId();
        Rect bounds = new Rect();
        root.getBoundsInScreen(bounds);
        if (bounds.isEmpty()) return;
        busy = true;
        lastRead = SystemClock.elapsedRealtime();
        try {
            takeScreenshotOfWindow(id, getMainExecutor(), new TakeScreenshotCallback() {
                @Override public void onFailure(int errorCode) {
                    // Una ventana protegida no se puede leer.
                    busy = false;
                    rules.missing(SystemClock.elapsedRealtime());
                }
                @Override public void onSuccess(ScreenshotResult result) {
                    Bitmap image = null;
                    boolean queued = false;
                    try (HardwareBuffer buffer = result.getHardwareBuffer()) {
                        if (!enabled() || !prefs.getBoolean("visual",false)) return;
                        Bitmap pixels = Bitmap.wrapHardwareBuffer(buffer,result.getColorSpace());
                        if (pixels == null) return;
                        try { image = pixels.copy(Bitmap.Config.ARGB_8888,false); }
                        finally { pixels.recycle(); }
                        if (image == null) return;
                        if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                        recognize(image,id,bounds);
                        queued = true;
                        image = null; // Se libera al finalizar el OCR.
                        return;
                    } catch (RuntimeException ignored) {
                        if (image != null) image.recycle();
                    } finally {
                        if (!queued) busy = false;
                    }
                }
            });
        } catch (RuntimeException denied) { busy = false; }
    }

    private void recognize(Bitmap image, int id, Rect bounds) {
        recognizer.process(InputImage.fromBitmap(image,0)).addOnCompleteListener(getMainExecutor(),task -> {
            try {
                AccessibilityNodeInfo root = currentWindow();
                if (root == null || root.getWindowId() != id || !prefs.getBoolean("visual",false)
                    || !task.isSuccessful() || SystemClock.elapsedRealtime() - lastRead > 2500) return;
                Rect activeBounds = new Rect();
                root.getBoundsInScreen(activeBounds);
                if (!bounds.equals(activeBounds)) return;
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
                        if (control != null) { click(control,id); return; }
                        if (AD.matcher(task.getResult().getText()).find()) {
                            tapPaintedButton(id,bounds,word);
                            return;
                        }
                    }
                }
                rules.missing(SystemClock.elapsedRealtime());
            } finally { image.recycle(); busy = false; }
        });
    }

    @Override public void onInterrupt() { main.removeCallbacks(scan); }
    @Override public void onDestroy() {
        main.removeCallbacks(scan);
        if (prefs != null) prefs.unregisterOnSharedPreferenceChangeListener(listener);
        prefs = null;
        if (recognizer != null) recognizer.close();
        super.onDestroy();
    }
}
