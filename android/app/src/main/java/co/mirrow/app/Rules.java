package co.mirrow.app;

import java.text.Normalizer;
import java.util.regex.Pattern;

final class Rules {
    private static final Pattern SKIP = Pattern.compile(
        "^(?:saltar|omitir)(?: (?:(?:el |los )?anuncios?|publicidad))?(?:,? bot[oó]n)?$", Pattern.CASE_INSENSITIVE);

    static boolean target(CharSequence pkg) {
        return "com.google.android.youtube".contentEquals(String.valueOf(pkg)) ||
            "com.google.android.apps.youtube.music".contentEquals(String.valueOf(pkg));
    }

    static boolean matches(CharSequence value) {
        if (value == null || value.length() > 70) return false;
        String text = Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replaceAll("[\\u200B-\\u200F\\uFEFF]", "").trim().replaceAll("\\s+", " ");
        return SKIP.matcher(text).matches();
    }

    enum Capture { NONE, PROJECTION, DISPLAY, WINDOW }
    static Capture capture(int sdk, boolean visual, boolean projectionReady) {
        if (!visual) return Capture.NONE;
        if (sdk>=34) return Capture.WINDOW;
        if (sdk>=30) return Capture.DISPLAY;
        return sdk==29 && projectionReady ? Capture.PROJECTION : Capture.NONE;
    }

    static boolean labelled(CharSequence text, CharSequence description) {
        // Una cuenta atrás visible tiene prioridad sobre una etiqueta genérica.
        return text==null || text.toString().trim().isEmpty() ? matches(description) : matches(text);
    }

    static boolean frameValid(int capturedWindow, int activeWindow, long age, boolean sameBounds,
                              boolean playing, boolean unobscured) {
        return capturedWindow==activeWindow && age>=0 && age<=1600 && sameBounds && playing && unobscured;
    }

    private boolean pressed;
    private long absent = -1;
    private long lastClick = -1;
    private long seenAt = -1;
    private int seenX, seenY, seenWindow;
    boolean stableWord(int window, int x, int y, long now, int tolerance) {
        boolean stable = seenAt >= 0 && now - seenAt < 2300 && window == seenWindow
                && Math.abs(x - seenX) <= tolerance && Math.abs(y - seenY) <= tolerance;
        seenAt = now;
        seenWindow = window;
        seenX = x;
        seenY = y;
        return stable;
    }
    boolean allowed(long now) {
        if (absent >= 0 && now - absent >= 450) pressed = false;
        absent = -1;
        return !pressed && (lastClick < 0 || now - lastClick > 900);
    }
    void missing(long now) { if (absent < 0) absent = now; seenAt = -1; }
    void clicked(long now) { pressed = true; lastClick = now; }
}
