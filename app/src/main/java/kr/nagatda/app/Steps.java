package kr.nagatda.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * 폰 걸음 센서로 하루 걸음을 따로 센다(삼성헬스와 견주려고).
 * 센서는 폰이 켜진 뒤부터의 총 걸음만 알려 주므로, 알림 때와 앱을 열 때, 새벽 4시에 값을 적어 두고 그 차이를 하루 걸음으로 친다.
 */
final class Steps {
    private static final String FILE = "steps.json";
    private static final Object LOCK = new Object();

    private Steps() {
    }

    static LocalDate day(long ms) {
        return LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), ZoneId.systemDefault()).minusHours(4).toLocalDate();
    }

    private static JSONObject load(Context c) {
        try {
            String s = Storage.read(c, FILE);
            return s.isEmpty() ? new JSONObject() : new JSONObject(s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** {"2026-12-28":{"n":5120,"p":1}} p = 중간에 빈 구간이 있어 정확하지 않음 */
    static String days(Context c) {
        JSONObject d = load(c).optJSONObject("days");
        return d == null ? "{}" : d.toString();
    }

    /** 지금 센서 값을 한 번 읽어 적는다. 끝나면(또는 4초 안에 값이 안 오면) after를 부른다. */
    static void sample(Context c0, Runnable after) {
        final Context c = c0.getApplicationContext();
        final Handler h = new Handler(Looper.getMainLooper());
        final SensorManager sm = c.getSystemService(SensorManager.class);
        final Sensor s = sm == null || !WalkService.canStep(c) ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) {
            if (after != null) after.run();
            return;
        }
        final boolean[] end = {false};
        final SensorEventListener[] l = new SensorEventListener[1];
        final Runnable stop = () -> {
            if (end[0]) return;
            end[0] = true;
            sm.unregisterListener(l[0]);
            if (after != null) after.run();
        };
        l[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent e) {
                if (end[0]) return;
                add(c, e.values[0], System.currentTimeMillis());
                stop.run();
            }

            @Override
            public void onAccuracyChanged(Sensor x, int a) {
            }
        };
        sm.registerListener(l[0], s, SensorManager.SENSOR_DELAY_NORMAL, h);
        h.postDelayed(stop, 4000);
    }

    static void add(Context c, float v, long now) {
        synchronized (LOCK) {
            try {
                JSONObject o = load(c);
                long boot = now - SystemClock.elapsedRealtime();
                JSONObject days = o.optJSONObject("days");
                if (days == null) days = new JSONObject();
                long t = o.optLong("t", 0);
                if (t > 0 && now >= t) {
                    boolean same = Math.abs(o.optLong("boot") - boot) < 120000 && v >= o.optDouble("v", 0);
                    double d = same ? v - o.optDouble("v", 0) : v; // 다시 켜졌으면 켜진 뒤의 걸음만
                    LocalDate a = day(t), b = day(now);
                    boolean cross = !a.equals(b);
                    boolean early = cross && a.plusDays(1).equals(b) && LocalDateTime.ofInstant(Instant.ofEpochMilli(now), ZoneId.systemDefault()).getHour() < 7;
                    put(days, early ? a : b, d, cross && !early || !same);
                    if (cross && !early) put(days, a, 0, true);
                } else if (t == 0) {
                    put(days, day(now), 0, true); // 처음 깐 날은 깐 뒤의 걸음만 안다
                }
                String old = day(now).minusDays(60).toString();
                java.util.List<String> drop = new java.util.ArrayList<>();
                for (java.util.Iterator<String> it = days.keys(); it.hasNext(); ) {
                    String k = it.next();
                    if (k.compareTo(old) < 0) drop.add(k);
                }
                for (String k : drop) days.remove(k);
                o.put("days", days);
                o.put("boot", boot);
                o.put("v", v);
                o.put("t", now);
                Storage.write(c, FILE, o.toString());
            } catch (Exception ignored) {
                // 다음에 다시 적는다
            }
        }
    }

    private static void put(JSONObject days, LocalDate k, double d, boolean partial) throws Exception {
        JSONObject o = days.optJSONObject(k.toString());
        if (o == null) o = new JSONObject();
        o.put("n", o.optInt("n") + (int) Math.round(Math.max(0, d)));
        if (partial) o.put("p", 1);
        days.put(k.toString(), o);
    }

    /** 새벽 4시마다 하루를 나눈다. */
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        Intent i = new Intent(c, ReminderReceiver.class);
        i.setAction("kr.nagatda.app.STEPS");
        PendingIntent p = PendingIntent.getBroadcast(c, 2, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        LocalDateTime n = LocalDateTime.now(), t = n.toLocalDate().atTime(4, 0);
        if (!t.isAfter(n)) t = t.plusDays(1);
        long at = t.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        try {
            if (Reminders.canExact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        }
    }
}
