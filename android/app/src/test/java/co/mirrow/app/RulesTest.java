package co.mirrow.app;
import org.junit.Test;
import static org.junit.Assert.*;

public class RulesTest {
    @Test public void onlyYouTube() {
        assertTrue(Rules.target("com.google.android.youtube"));
        assertTrue(Rules.target("com.google.android.apps.youtube.music"));
        assertFalse(Rules.target("com.google.android.youtube.example"));
        assertFalse(Rules.target(null));
    }
    @Test public void labels() {
        assertTrue(Rules.matches(" SALTAR "));
        assertTrue(Rules.matches("Saltar los anuncios"));
        assertTrue(Rules.matches("Omitir anuncio"));
        assertTrue(Rules.labelled(null,"Saltar anuncio, botón"));
        assertFalse(Rules.labelled("Saltar en 5","Saltar"));
        assertFalse(Rules.matches("Omitir introducción"));
        assertFalse(Rules.matches("Saltar en 3"));
        assertFalse(Rules.matches("Saltar al siguiente"));
        assertFalse(Rules.matches(null));
    }
    @Test public void captureModes() {
        for(int sdk=29;sdk<=37;sdk++) {
            assertEquals(Rules.Capture.NONE,Rules.capture(sdk,false,true));
            assertEquals(sdk==29 ? Rules.Capture.PROJECTION : sdk<34 ? Rules.Capture.DISPLAY : Rules.Capture.WINDOW,
                Rules.capture(sdk,true,true));
        }
        assertEquals(Rules.Capture.NONE,Rules.capture(29,true,false));
        assertEquals(Rules.Capture.NONE,Rules.capture(28,true,true));
    }
    @Test public void rejectStaleOrUnsafeFrames() {
        assertTrue(Rules.frameValid(5,5,200,true,true,true));
        assertFalse(Rules.frameValid(5,6,200,true,true,true));
        assertFalse(Rules.frameValid(5,5,1601,true,true,true));
        assertFalse(Rules.frameValid(5,5,-1,true,true,true));
        assertFalse(Rules.frameValid(5,5,200,false,true,true));
        assertFalse(Rules.frameValid(5,5,200,true,false,true));
        assertFalse(Rules.frameValid(5,5,200,true,true,false));
    }
    @Test public void permissionRequestMustBeRecentAndFromSameBoot() {
        assertTrue(Activation.pending(5,299999,10,10));
        assertFalse(Activation.pending(5,300005,10,10));
        assertFalse(Activation.pending(5,10,10,11));
        assertFalse(Activation.pending(5,3,10,10));
        assertFalse(Activation.pending(-1,0,10,10));
    }
    @Test public void appearance() {
        Rules r=new Rules();
        assertTrue(r.allowed(1000));
        r.clicked(1000);
        assertFalse(r.allowed(4000));
        r.missing(4100);
        assertFalse(r.allowed(4300));
        r.missing(4500);
        assertTrue(r.allowed(5100));
    }
    @Test public void ocrRequiresSameWindowAndPosition() {
        Rules rules=new Rules();
        assertFalse(rules.stableWord(2,510,180,0,5));
        assertFalse(rules.stableWord(3,510,180,900,5));
        assertFalse(rules.stableWord(3,510,245,1800,5));
        assertTrue(rules.stableWord(3,511,245,2700,5));
        rules.missing(3100);
        assertFalse(rules.stableWord(3,511,245,3700,5));
        assertFalse(rules.stableWord(3,511,245,8800,5));
    }
}
