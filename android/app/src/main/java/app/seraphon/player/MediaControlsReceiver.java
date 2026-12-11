package app.seraphon.player;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class MediaControlsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        MediaPlaybackService.dispatch(context, intent.getAction(), -1);
    }
}
