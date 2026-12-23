package co.mirrow.app;

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import java.util.Arrays;

// Solo para el control externo, bajo autorización de la persona. El reproductor
// integrado modifica el volumen del video en la página y no usa esta clase.
final class MediaVolume {
    static final String OPT_IN="external_ad_volume";
    interface Stream {
        int level();
        int minimum();
        String output();
        void set(int value);
    }

    static MediaVolume forMusic(AudioManager audio) {
        return new MediaVolume(new Stream() {
            private final int music=AudioManager.STREAM_MUSIC;
            private final AudioAttributes media=new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
            public int level() {
                if (audio.isVolumeFixed() || audio.isStreamMute(music) || audio.getMode()!=AudioManager.MODE_NORMAL) return 0;
                return audio.getStreamVolume(music);
            }
            public int minimum() { return audio.getStreamMinVolume(music); }
            public String output() {
                // Antes de Android 13 solo hay inventario de salidas conectadas.
                // Cualquier cambio invalida la restauración en ese dispositivo.
                AudioDeviceInfo[] outputs=Build.VERSION.SDK_INT>=33 ?
                    audio.getAudioDevicesForAttributes(media).toArray(new AudioDeviceInfo[0]) :
                    audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
                if (outputs.length==0) return null;
                int[] ids=new int[outputs.length];
                for (int i=0;i<ids.length;i++) ids[i]=outputs[i].getId();
                Arrays.sort(ids);
                return Arrays.toString(ids);
            }
            public void set(int value) { audio.setStreamVolume(music,value,0); }
        });
    }

    private final Stream stream;
    private boolean ad;
    private int original,lowered;
    private String route;

    MediaVolume(Stream stream) { this.stream=stream; }

    void update(boolean showing) {
        if (!showing && !ad) return;
        try {
            if (ad) {
                // Si se cambió de salida, se silenció o se movió el deslizador,
                // nunca subir el nivel ni volver a reducirlo durante el anuncio.
                if (route!=null && (stream.level()!=lowered || !route.equals(stream.output()))) route=null;
                if (!showing && route!=null) stream.set(original);
                return;
            }
            original=stream.level();
            if (original<=1) return;
            lowered=Math.max(Math.max(1,stream.minimum()),Math.round(original*0.2f));
            if (lowered>=original) return;
            route=stream.output();
            if (route!=null && stream.level()==original) stream.set(lowered);
            else route=null;
        } catch (RuntimeException unavailable) {
            // Android o la salida de audio restringen el ajuste.
            route=null;
        } finally {
            ad=showing;
            if (!ad) route=null;
        }
    }
}
