package co.mirrow.app;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.*;
import android.view.Display;
import java.nio.ByteBuffer;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

// Solo para Android 10. No se crea una superficie de captura al conceder el
// permiso. Se conecta una por fotograma solicitado y se suelta al recibirlo.
public final class ScreenSession extends Service {
    private static ScreenSession active;
    private static final String CHANNEL="mirrow.screen";
    private final Handler main=new Handler(Looper.getMainLooper());
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private Consumer<Bitmap> pending;
    private SharedPreferences prefs;
    private boolean listening;
    private final Runnable timeout=()->finishFrame(null);
    private final Runnable expiry=this::check;
    private final SharedPreferences.OnSharedPreferenceChangeListener changes=(s,k)->{
        if (k==null || "enabled".equals(k) || "session".equals(k) || "license".equals(k)) check();
    };
    private final BroadcastReceiver locked=new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { end(); }
    };
    private final MediaProjection.Callback stopped=new MediaProjection.Callback() {
        @Override public void onStop() { end(); }
    };

    static boolean running() { return active!=null; }
    static void stop(Context context) {
        if (active!=null) active.end();
    }
    static boolean request(Rect region, BooleanSupplier stillValid, Consumer<Bitmap> callback) {
        return active!=null && active.read(region,stillValid,callback);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if (Build.VERSION.SDK_INT!=29 || intent==null || "stop".equals(intent.getAction())) {
            end();
            return START_NOT_STICKY;
        }
        if (active==this) return START_NOT_STICKY;
        prefs=License.state(this);
        Intent consent=intent.getParcelableExtra("consent");
        if (consent==null || !prefs.getBoolean("enabled",false) || License.until(this)<=System.currentTimeMillis()) {
            end();
            return START_NOT_STICKY;
        }
        try {
            NotificationManager manager=getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Lectura visual",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop=PendingIntent.getService(this,9,new Intent(this,ScreenSession.class).setAction("stop"),
                    PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification note=new Notification.Builder(this,CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_view).setOngoing(true)
                .setContentTitle("Mirrow · Lectura visual")
                .setContentText("Pantalla compartida para leer YouTube. Toca para detener.")
                .setContentIntent(stop)
                .addAction(new Notification.Action.Builder(null,"Detener lectura visual",stop).build()).build();
            startForeground(12,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,consent);
            if (projection==null) { end(); return START_NOT_STICKY; }
            projection.registerCallback(stopped,main);
            registerReceiver(locked,new IntentFilter(Intent.ACTION_SCREEN_OFF));
            listening=true;
            active=this;
            prefs.registerOnSharedPreferenceChangeListener(changes);
            prefs.edit().putBoolean("screen_session",true).apply();
            check();
        } catch (RuntimeException unavailable) { end(); }
        return START_NOT_STICKY;
    }

    private void check() {
        main.removeCallbacks(expiry);
        long remaining=License.until(this)-System.currentTimeMillis();
        if (remaining<=0 || !prefs.getBoolean("enabled",false)) { end(); return; }
        main.postDelayed(expiry,remaining);
    }

    private boolean read(Rect area,BooleanSupplier valid,Consumer<Bitmap> callback) {
        if (projection==null || pending!=null || !valid.getAsBoolean()) return false;
        Display screen=getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
        if (screen==null) return false;
        Point size=new Point();
        screen.getRealSize(size);
        if (!new Rect(0,0,size.x,size.y).contains(area)) return false;
        pending=callback;
        try {
            int dpi=getResources().getDisplayMetrics().densityDpi;
            reader=ImageReader.newInstance(size.x,size.y,PixelFormat.RGBA_8888,2);
            reader.setOnImageAvailableListener(source->{
                if (source!=reader) return;
                Bitmap frame=null;
                try (Image image=source.acquireLatestImage()) {
                    if (image!=null && valid.getAsBoolean()) frame=crop(image,area);
                } catch (RuntimeException failure) { /* Mantener la detección directa. */ }
                finishFrame(frame);
            },main);
            if (display==null) {
                display=projection.createVirtualDisplay("Mirrow",size.x,size.y,dpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,reader.getSurface(),null,main);
                if (display==null) throw new IllegalStateException();
            } else {
                display.resize(size.x,size.y,dpi);
                display.setSurface(reader.getSurface());
            }
            main.postDelayed(timeout,1000);
            return true;
        } catch (RuntimeException failure) {
            finishFrame(null);
            end();
            return true;
        }
    }

    private static Bitmap crop(Image image, Rect area) {
        Image.Plane plane=image.getPlanes()[0];
        if (plane.getPixelStride()!=4 || image.getWidth()<area.right || image.getHeight()<area.bottom) return null;
        int rowBytes=area.width()*4;
        ByteBuffer src=plane.getBuffer().duplicate();
        ByteBuffer pixels=ByteBuffer.allocate(rowBytes*area.height());
        for (int row=area.top;row<area.bottom;row++) {
            int start=row*plane.getRowStride()+area.left*4;
            src.limit(start+rowBytes).position(start);
            pixels.put(src);
        }
        pixels.rewind();
        Bitmap bitmap=Bitmap.createBitmap(area.width(),area.height(),Bitmap.Config.ARGB_8888);
        bitmap.copyPixelsFromBuffer(pixels);
        return bitmap;
    }

    private void finishFrame(Bitmap frame) {
        main.removeCallbacks(timeout);
        Consumer<Bitmap> result=pending;
        pending=null;
        if (display!=null) try { display.setSurface(null); } catch (RuntimeException ignored) {}
        if (reader!=null) { reader.close(); reader=null; }
        if (result!=null) result.accept(frame);
        else if (frame!=null) frame.recycle();
    }

    private void end() {
        if (active==this) active=null;
        main.removeCallbacks(expiry);
        if (prefs!=null) {
            prefs.unregisterOnSharedPreferenceChangeListener(changes);
            prefs.edit().remove("screen_session").apply();
        }
        finishFrame(null);
        if (display!=null) { display.release(); display=null; }
        if (projection!=null) {
            projection.unregisterCallback(stopped);
            projection.stop();
            projection=null;
        }
        if (listening) { unregisterReceiver(locked); listening=false; }
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy() { end(); super.onDestroy(); }
}
