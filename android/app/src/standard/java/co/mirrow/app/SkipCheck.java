package co.mirrow.app;

// Una pulsación aceptada por Android solo es un intento. Se necesita además
// la desaparición estable del anuncio y del botón en la misma reproducción.
final class SkipCheck {
    private int window=-1;
    private long at,clear=-1;
    void cancel() { window=-1; clear=-1; }
    void clicked(int id,long now,boolean separateAdSignal,boolean ending) {
        cancel();
        if (separateAdSignal && !ending) { window=id; at=now; }
    }
    boolean check(int id,long now,boolean button,boolean ad) {
        if (window<0 || window!=id || now<at || now-at>2400) { cancel(); return false; }
        if (button || ad) { clear=-1; return false; }
        if (clear<0) clear=now;
        if (now-clear<230) return false;
        cancel();
        return true;
    }
}
