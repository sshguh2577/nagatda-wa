package kr.nagatda.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 알림. 언제 무엇을 띄울지는 화면 쪽(core.js)이 7일치를 미리 계산해 alarms.json에 적어 둔다.
 * 여기서는 가장 가까운 것 하나만 알람으로 걸고, 울리면 띄운 뒤 다음 것을 건다.
 */
final class Reminders {
    static final String CH = "remind";
    private static final String FILE = "alarms.json";
    private static final long LATE = 30 * 60000L;

    private Reminders() {
    }

    static void channel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "나갈 시간 알림", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("나갈 시간과 낮 산책, 출석 마감을 알려 줘요");
            nm.createNotificationChannel(ch);
        }
    }

    static void set(Context c, String json) {
        Storage.write(c, FILE, json);
        schedule(c);
    }

    private static JSONArray list(Context c) {
        try {
            String s = Storage.read(c, FILE);
            return s.isEmpty() ? new JSONArray() : new JSONArray(s);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    static boolean canExact(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    private static PendingIntent alarm(Context c) {
        Intent i = new Intent(c, ReminderReceiver.class);
        i.setAction("kr.nagatda.app.REMIND");
        return PendingIntent.getBroadcast(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        PendingIntent p = alarm(c);
        am.cancel(p);
        long now = System.currentTimeMillis(), best = Long.MAX_VALUE;
        JSONArray a = list(c);
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            long at = o == null ? 0 : o.optLong("at");
            if (at > now + 1000 && at < best) best = at;
        }
        if (best == Long.MAX_VALUE) return;
        try {
            if (canExact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p);
        }
    }

    static void fire(Context c) {
        long now = System.currentTimeMillis();
        SharedPreferences sp = c.getSharedPreferences("app", Context.MODE_PRIVATE);
        long last = sp.getLong("fired", 0);
        JSONArray a = list(c);
        boolean walking = WalkService.live != null;
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            long at = o.optLong("at");
            if (at <= last || at > now + 30000 || at < now - LATE) continue;
            if (walking && !"report".equals(o.optString("open"))) continue; // 이미 걷는 중이면 나가라고 하지 않는다
            pop(c, 10 + Math.abs(o.optString("open").hashCode() % 5), o.optString("title"), o.optString("text"), o.optString("open"));
        }
        sp.edit().putLong("fired", now + 30000).apply();
        schedule(c);
    }

    static void pop(Context c, int id, String title, String text, String open) {
        channel(c);
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra("open", open);
        PendingIntent pi = PendingIntent.getActivity(c, 200 + id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setColor(0xFF0B7A4B)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        try {
            nm.notify(id, n);
        } catch (SecurityException ignored) {
            // 알림 권한이 없으면 조용히 넘어간다
        }
    }
}
