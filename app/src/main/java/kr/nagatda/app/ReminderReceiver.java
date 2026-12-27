package kr.nagatda.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 정한 시각이 되면 알림을 띄우고 다음 알람을 건다. 그때마다 걸음 센서 값도 적어 둔다. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c0, Intent i) {
        final Context c = c0.getApplicationContext();
        final PendingResult r = goAsync();
        if (i != null && "kr.nagatda.app.STEPS".equals(i.getAction())) Steps.schedule(c);
        else Reminders.fire(c);
        Steps.sample(c, r::finish);
    }
}
