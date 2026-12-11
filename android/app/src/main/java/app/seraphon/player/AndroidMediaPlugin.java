package app.seraphon.player;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidMedia")
public final class AndroidMediaPlugin extends Plugin {
    private static final String VOLUME_CHANGED = "android.media.VOLUME_CHANGED_ACTION";
    private AudioManager audio;
    private boolean watching;
    private double lastVolume = -1;

    private final BroadcastReceiver volumeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", AudioManager.STREAM_MUSIC) == AudioManager.STREAM_MUSIC) {
                publishVolume(false);
            }
        }
    };

    @Override
    public void load() {
        audio = getContext().getSystemService(AudioManager.class);
        getActivity().setVolumeControlStream(AudioManager.STREAM_MUSIC);
        ContextCompat.registerReceiver(getContext(), volumeReceiver, new IntentFilter(VOLUME_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED);
        watching = true;
        MediaPlaybackService.attach(this);
    }

    @Override
    protected void handleOnResume() {
        publishVolume(false);
    }

    @Override
    protected void handleOnDestroy() {
        if (watching) getContext().unregisterReceiver(volumeReceiver);
        watching = false;
        MediaPlaybackService.detach(getContext(), this);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        String phase = call.getString("phase", "paused");
        MediaPlaybackService.Snapshot snapshot = new MediaPlaybackService.Snapshot(
            label(call.getString("title"), "Seraphon"),
            label(call.getString("artist"), ""),
            label(call.getString("album"), ""),
            call.getString("cover", ""),
            milliseconds(call.getDouble("duration", 0d)),
            milliseconds(call.getDouble("position", 0d)),
            Math.max(.25f, Math.min(4f, call.getDouble("speed", 1d).floatValue())),
            phase
        );
        getActivity().runOnUiThread(() -> {
            try {
                MediaPlaybackService.present(getContext(), snapshot);
                call.resolve();
            } catch (IllegalStateException | SecurityException e) {
                call.reject("Android could not start the media service.");
            }
        });
    }

    @PluginMethod
    public void getVolume(PluginCall call) {
        if (audio == null) { call.reject("Media volume is unavailable."); return; }
        call.resolve(volumeState(false));
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        double requested = call.getDouble("volume", -1d);
        if (audio == null || (Double.isNaN(requested) || Double.isInfinite(requested)) || requested < 0 || requested > 1) {
            call.reject("Enter a volume between zero and one.");
            return;
        }
        try {
            audio.setStreamVolume(AudioManager.STREAM_MUSIC,
                (int)Math.round(requested * audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)), 0);
            call.resolve(volumeState(false));
        } catch (SecurityException e) {
            call.reject("Android is limiting media volume changes.");
        }
    }

    void command(String action, long position) {
        JSObject event = new JSObject().put("action", action);
        if (position >= 0) event.put("position", position / 1000d);
        notifyListeners("command", event);
    }

    void publishVolume(boolean raise) {
        if (audio == null) return;
        JSObject state = volumeState(raise);
        double volume = state.optDouble("volume", 0d);
        if (volume > lastVolume && lastVolume >= 0) state.put("raise", true);
        lastVolume = volume;
        notifyListeners("volume", state);
    }

    private JSObject volumeState(boolean raise) {
        int max = Math.max(1, audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
        return new JSObject().put("volume", audio.getStreamVolume(AudioManager.STREAM_MUSIC) / (double)max).put("raise", raise);
    }

    private static long milliseconds(double value) {
        return !Double.isNaN(value) && !Double.isInfinite(value) ? (long)Math.max(0, Math.min(value * 1000, Long.MAX_VALUE / 2d)) : 0;
    }

    private static String label(String value, String fallback) {
        if (value == null || value.trim().isEmpty()) return fallback;
        return value.substring(0, Math.min(value.length(), 300));
    }
}
