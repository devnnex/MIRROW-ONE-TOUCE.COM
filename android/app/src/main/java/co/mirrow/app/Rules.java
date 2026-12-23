package co.mirrow.app;

import java.text.Normalizer;
import java.util.regex.Pattern;

final class Rules {
    private static final Pattern SKIP = Pattern.compile(
        "^saltar(?: (?:(?:el |los )?anuncios?|publicidad))?$", Pattern.CASE_INSENSITIVE);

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
