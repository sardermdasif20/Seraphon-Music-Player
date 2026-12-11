package app.seraphon.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import androidx.core.content.ContextCompat;

import java.lang.ref.WeakReference;
import java.util.Objects;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

public final class MediaPlaybackService extends Service {
    private static final String CHANNEL = "seraphon_playback";
    private static final int NOTIFICATION = 4601;
    private static final String VOL_DOWN = "app.seraphon.player.VOLUME_DOWN";
    private static final String VOL_UP = "app.seraphon.player.VOLUME_UP";
    private static final String DISMISS = "app.seraphon.player.DISMISS";
    private static WeakReference<AndroidMediaPlugin> listener = new WeakReference<>(null);
    private static MediaPlaybackService active;
    private static Snapshot latest;
    private static boolean starting;

    static final class Snapshot {
        final String title, artist, album, cover, phase;
        final long duration, position;
        final float speed;

        Snapshot(String title, String artist, String album, String cover, long duration, long position, float speed, String phase) {
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.cover = cover;
            this.duration = duration;
            this.position = position;
            this.speed = speed;
            this.phase = phase;
        }

        boolean audible() { return "playing".equals(phase) || "buffering".equals(phase); }
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService artworkWorker = Executors.newSingleThreadExecutor();
    private Future<?> artworkTask;
    private MediaSession session;
    private NotificationManager notifications;
    private PowerManager.WakeLock wakeLock;
    private Snapshot current;
    private Bitmap artwork;
    private boolean foreground;

    static void attach(AndroidMediaPlugin plugin) {
        listener = new WeakReference<>(plugin);
    }

    static void detach(Context context, AndroidMediaPlugin plugin) {
        if (listener.get() != plugin) return;
        listener.clear();
        latest = null;
        context.stopService(new Intent(context, MediaPlaybackService.class));
    }

    static void present(Context context, Snapshot snapshot) {
        latest = snapshot;
        if (active != null) {
            active.render(snapshot);
        } else if (snapshot.audible() && !starting) {
            starting = true;
            try { ContextCompat.startForegroundService(context, new Intent(context, MediaPlaybackService.class)); }
            catch (RuntimeException e) { starting = false; throw e; }
        }
    }

    static void dispatch(Context context, String command, long position) {
        if (command == null) return;
        AndroidMediaPlugin plugin = listener.get();
        switch (command) {
            case VOL_DOWN:
            case VOL_UP:
                AudioManager audio = context.getSystemService(AudioManager.class);
                if (audio != null) {
                    boolean raise = VOL_UP.equals(command);
                    try {
                        audio.adjustStreamVolume(AudioManager.STREAM_MUSIC, raise ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, 0);
                        if (plugin != null) plugin.publishVolume(raise);
                    } catch (SecurityException ignored) { }
                }
                break;
            case DISMISS:
                if (plugin != null) plugin.command("pause", -1);
                context.stopService(new Intent(context, MediaPlaybackService.class));
                break;
            case "play": case "pause": case "toggle": case "next": case "previous": case "seek":
                if (plugin != null) plugin.command(command, position);
                break;
            default:
                break;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        active = this;
        notifications = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Seraphon playback", NotificationManager.IMPORTANCE_LOW);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            notifications.createNotificationChannel(channel);
        }
        PowerManager power = getSystemService(PowerManager.class);
        if (power != null) {
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Seraphon:Playback");
            wakeLock.setReferenceCounted(false);
        }
        session = new MediaSession(this, "Seraphon");
        session.setPlaybackToLocal(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        session.setSessionActivity(openApp());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { send("play"); }
            @Override public void onPause() { send("pause"); }
            @Override public void onStop() { send("pause"); }
            @Override public void onSkipToNext() { send("next"); }
            @Override public void onSkipToPrevious() { send("previous"); }
            @Override public void onSeekTo(long position) { dispatch(MediaPlaybackService.this, "seek", position); }
            @Override public void onCustomAction(String action, android.os.Bundle extras) { send(action); }
        }, main);
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        starting = false;
        Snapshot snapshot = latest;
        if (snapshot == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!foreground) enterForeground(notification(snapshot));
        render(snapshot);
        return START_NOT_STICKY;
    }

    private void send(String action) { dispatch(this, action, -1); }

    private void enterForeground(Notification notification) {
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTIFICATION, notification);
        foreground = true;
    }

    private void render(Snapshot snapshot) {
        boolean metadataChanged = current == null || !Objects.equals(snapshot.title, current.title) ||
            !Objects.equals(snapshot.artist, current.artist) || !Objects.equals(snapshot.album, current.album) ||
            snapshot.duration != current.duration;
        boolean coverChanged = current == null || !Objects.equals(snapshot.cover, current.cover);
        current = snapshot;
        if (coverChanged) loadArtwork(snapshot.cover);
        if (metadataChanged || coverChanged) updateMetadata(snapshot);
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE |
            PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP;
        if (snapshot.duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        int phase = "playing".equals(snapshot.phase) ? PlaybackState.STATE_PLAYING
            : "buffering".equals(snapshot.phase) ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .addCustomAction(VOL_DOWN, "Volume down", R.drawable.ic_seraphon_volume_down)
            .addCustomAction(VOL_UP, "Volume up", R.drawable.ic_seraphon_volume_up)
            .setState(phase, snapshot.position, phase == PlaybackState.STATE_PLAYING ? snapshot.speed : 0f, SystemClock.elapsedRealtime())
            .build());

        Notification notification = notification(snapshot);
        if (snapshot.audible()) {
            if (!foreground) enterForeground(notification);
            else notifications.notify(NOTIFICATION, notification);
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } else {
            if (foreground) stopForeground(false);
            foreground = false;
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            notifications.notify(NOTIFICATION, notification);
        }
    }

    private void loadArtwork(String cover) {
        if (artworkTask != null) artworkTask.cancel(true);
        artwork = null;
        if (cover == null || cover.isEmpty()) return;
        artworkTask = artworkWorker.submit(() -> {
            Bitmap result = MediaArtwork.load(getApplicationContext(), cover);
            if (result != null) main.post(() -> {
                if (active != this || current == null || !cover.equals(current.cover)) return;
                artwork = result;
                updateMetadata(current);
                notifications.notify(NOTIFICATION, notification(current));
            });
        });
    }

    private void updateMetadata(Snapshot state) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, state.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, state.artist).putString(MediaMetadata.METADATA_KEY_ALBUM, state.album);
        if (state.duration > 0) metadata.putLong(MediaMetadata.METADATA_KEY_DURATION, state.duration);
        if (artwork != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
        session.setMetadata(metadata.build());
    }

    private Notification notification(Snapshot state) {
        boolean audible = state.audible();
        Notification.Builder note = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        note.setSmallIcon(R.drawable.ic_seraphon_media).setContentTitle(state.title).setContentText(state.artist)
            .setContentIntent(openApp()).setDeleteIntent(action(DISMISS)).setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(audible).setCategory(Notification.CATEGORY_TRANSPORT)
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2))
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous track", action("previous")).build())
            .addAction(new Notification.Action.Builder(audible ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                audible ? "Pause" : "Play", action(audible ? "pause" : "play")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next track", action("next")).build())
            .addAction(new Notification.Action.Builder(R.drawable.ic_seraphon_volume_down, "Vol -", action(VOL_DOWN)).build())
            .addAction(new Notification.Action.Builder(R.drawable.ic_seraphon_volume_up, "Vol +", action(VOL_UP)).build());
        if (artwork != null) note.setLargeIcon(artwork);
        return note.build();
    }

    private PendingIntent action(String verb) {
        return PendingIntent.getBroadcast(this, verb.hashCode(), new Intent(this, MediaControlsReceiver.class).setAction(verb),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        send("pause");
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (active == this) { active = null; latest = null; }
        starting = false;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        artworkWorker.shutdownNow();
        session.setActive(false);
        session.release();
        notifications.cancel(NOTIFICATION);
        super.onDestroy();
    }
}
