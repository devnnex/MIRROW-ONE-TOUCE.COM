package co.mirrow.app;

import org.junit.Test;
import static org.junit.Assert.*;

public class MediaVolumeTest {
    private static class Music implements MediaVolume.Stream {
        int position=15,writes,minimum=0;
        String route="phone";
        public int level() {return position;}
        public int minimum() {return minimum;}
        public String output() {return route;}
        public void set(int value) {position=value; writes++;}
    }
    private final Music music=new Music();
    private final MediaVolume volume=new MediaVolume(music);

    @Test public void restoreOnceAfterAnyNumberOfAdFrames() {
        volume.update(false);
        assertEquals(0,music.writes);
        volume.update(true);
        volume.update(true);
        assertEquals(3,music.position);
        volume.update(false);
        volume.update(false);
        assertEquals(15,music.position);
        assertEquals(2,music.writes);
        music.position=8;
        volume.update(true);
        assertEquals(2,music.position);
        volume.update(false);
        assertEquals(8,music.position);
    }
    @Test public void manualChangesTakePriority() {
        volume.update(true);
        music.position=5;
        volume.update(true);
        volume.update(false);
        assertEquals(5,music.position);
        volume.update(true);
        music.position=0;
        volume.update(false);
        assertEquals(0,music.position);
    }
    @Test public void neverRaiseAnotherOutput() {
        volume.update(true);
        music.route="headphones";
        volume.update(false);
        assertEquals(3,music.position);
        assertEquals(1,music.writes);
    }
    @Test public void respectMinimumMuteAndMissingOutput() {
        for (int level:new int[]{0,1}) {
            music.position=level;
            volume.update(true); volume.update(false);
            assertEquals(level,music.position);
        }
        music.position=10;
        music.route=null;
        volume.update(true); volume.update(false);
        assertEquals(0,music.writes);
        music.route="phone";
        music.minimum=4;
        volume.update(true);
        assertEquals(4,music.position);
    }
    @Test public void deniedAdjustmentDoesNotInterruptDetector() {
        MediaVolume blocked=new MediaVolume(new Music(){
            @Override public void set(int level) { throw new SecurityException(); }
        });
        blocked.update(true);
        blocked.update(false);
    }
}
