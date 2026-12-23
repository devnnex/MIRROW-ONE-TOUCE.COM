package co.mirrow.app;

import java.text.Normalizer;
import java.util.regex.Pattern;

final class Rules {
    private static final Pattern SKIP = Pattern.compile(
        "^(?:(?:saltar|omitir)(?: (?:(?:el |los )?anuncios?|publicidad))?|skip(?: (?:the )?(?:ads?|advertisements?))?)(?:,? (?:bot[oó]n|button))?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern RESUME = Pattern.compile("^(?:reproducir ahora|play now)$",Pattern.CASE_INSENSITIVE);
    private static final Pattern AD_TIMER = Pattern.compile(
        "(?iu)^(?:(?:anuncios?|publicidad|patrocinado|ads?|advertisement|sponsored)\\s*[·:|•-]?\\s*"+
        "(?:\\d+\\s+(?:de|of)\\s+\\d+|\\d{1,2}:\\d{2}|\\d+\\s*(?:s|sec|seg))"+
        "(?:\\s*[·:|•-]?\\s*\\d{1,2}:\\d{2})?|"+
        "(?:skip(?: ads?)? in|(?:saltar|omitir)(?: anuncios?)? en) \\d+(?: ?(?:s|segundos?|seconds?))?)$");
    private static final Pattern AD_VIEW = Pattern.compile(
        "(?i)^(?:ad_(?:skip_button|countdown|time_remaining|duration_remaining|skip_countdown|skip_text|skip_timer|progress_text)|skip_ad_button)$");

    static boolean adIndicator(String id,CharSequence text,CharSequence description) {
        if (id!=null && AD_VIEW.matcher(id.substring(id.lastIndexOf('/')+1)).matches()) return true;
        return timer(text) || timer(description);
    }

    private static boolean timer(CharSequence label) {
        return label!=null && label.length()<=70 && AD_TIMER.matcher(label.toString().trim()).matches();
    }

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

    static boolean resumeMatches(CharSequence value) {
        if (value==null || value.length()>70) return false;
        String text=Normalizer.normalize(value,Normalizer.Form.NFKC)
            .replaceAll("[\\u200B-\\u200F\\uFEFF]","").trim().replaceAll("\\s+"," ");
        return RESUME.matcher(text).matches();
    }

    static boolean resumeLabelled(CharSequence text,CharSequence description) {
        return text==null || text.toString().trim().isEmpty() ? resumeMatches(description) : resumeMatches(text);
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
