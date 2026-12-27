package kr.nagatda.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 폰을 껐다 켜거나, 앱을 업데이트하거나, 시간이 바뀌면 알람을 다시 건다. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c0, Intent i) {
        final Context c = c0.getApplicationContext();
        Reminders.schedule(c);
        Steps.schedule(c);
        final PendingResult r = goAsync();
        Steps.sample(c, r::finish);
    }
}
