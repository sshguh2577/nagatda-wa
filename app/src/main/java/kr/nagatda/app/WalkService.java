package kr.nagatda.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONObject;

import java.util.Locale;

/**
 * 나가 있는 동안 걸음과 거리를 잰다. 화면을 꺼도 계속 잰다(알림줄에 떠 있는 동안).
 * 거리는 GPS로 몇 초마다 찍은 위치를 이어서 재고, 걸음은 폰의 걸음 센서가 센 값을 쓴다.
 * 위치 좌표는 재는 동안에만 폰 안에 두고, 끝나면 지운다. 남기는 것은 거리와 걸음, 시간뿐이다.
 */
public class WalkService extends Service implements SensorEventListener, LocationListener {
    static final String CH = "walk";
    static final int NID = 7;
    static final String FILE = "walk.json";
    private static final long SAVE_MS = 10000;
    private static final long NUDGE_MS = 15 * 60000L;
    private static final long AUTO_END_MS = 40 * 60000L;
    private static final long MAX_MS = 6 * 3600000L;

    static volatile WalkService live;

    interface Done {
        void done(JSONObject result);
    }

    private final Handler h = new Handler(Looper.getMainLooper());
    private SensorManager sm;
    private LocationManager lm;
    private PowerManager.WakeLock wl;

    private String kind = "out";
    private long t0, e0;
    private long boot;
    private float base = -1, now = -1;
    private int before;
    private int det;
    private boolean useDetector;
    private double dist, run, fast, max, from = -1;
    private int fixes, weak;
    private float acc = -1;
    private long fixAt;
    private boolean mock, cut;
    private double lat0, lon0, latL, lonL;
    private float accL;
    private long nanoL;
    private boolean hasFirst;
    private long movedAt;
    private boolean nudged;
    private double stride = 0.7;
    private double floorM, goalM;
    private boolean floorSaid, goalSaid;
    private Done onDone;
    private boolean ending;

    /* ---------- 바깥에서 부르는 것 ---------- */
    static boolean has(Context c, String p) {
        return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean canStep(Context c) {
        return Build.VERSION.SDK_INT < 29 || has(c, Manifest.permission.ACTIVITY_RECOGNITION);
    }

    /** 지금 상태. 재는 중이 아니면 {"on":false}. 기록은 남았는데 서비스가 죽어 있으면 lost. */
    static JSONObject state(Context c) {
        WalkService s = live;
        try {
            if (s != null && !s.ending) return s.snap();
            JSONObject f = saved(c);
            JSONObject o = new JSONObject();
            if (f != null && f.optBoolean("on")) {
                o.put("on", true);
                o.put("lost", s == null);
                o.put("kind", f.optString("kind", "out"));
                o.put("t0", f.optLong("t0"));
                o.put("dist", Math.round(f.optDouble("dist", 0)));
                o.put("steps", f.optInt("steps"));
                o.put("sec", (System.currentTimeMillis() - f.optLong("t0")) / 1000);
                return o;
            }
            o.put("on", false);
            return o;
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static JSONObject saved(Context c) {
        try {
            String s = Storage.read(c, FILE);
            return s.isEmpty() ? null : new JSONObject(s);
        } catch (Exception e) {
            return null;
        }
    }

    static void clear(Context c) {
        Storage.write(c, FILE, "");
    }

    /** 끝낸다. 걸음 센서의 마지막 값을 잠깐 기다렸다가 결과를 준다. */
    void finish(Done d) {
        if (ending) return;
        onDone = d;
        ending = true;
        if (sm != null) sm.flush(this);
        h.postDelayed(() -> end(false), 1300);
    }

    void cancel() {
        ending = true;
        clear(this);
        stopSelf();
    }

    /* ---------- 서비스 ---------- */
    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    static void channel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "걷는 중", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("나가 있는 동안 거리와 시간을 보여 줘요");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
    }

    private boolean goForeground() {
        channel(this);
        Notification n = note(null);
        if (Build.VERSION.SDK_INT < 29) {
            startForeground(NID, n);
            return true;
        }
        boolean loc = !"in".equals(kind) && has(this, Manifest.permission.ACCESS_FINE_LOCATION);
        boolean step = canStep(this);
        int[] tries;
        int L = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
        int H = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH : 0;
        if (loc && step) tries = new int[]{L | H, L, H};
        else if (loc) tries = new int[]{L};
        else tries = new int[]{H};
        for (int t : tries) {
            try {
                startForeground(NID, n, t);
                return true;
            } catch (Exception ignored) {
                // 권한이나 상황이 안 맞으면 다음 방식으로
            }
        }
        return false;
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        JSONObject f = saved(this);
        boolean fresh = i != null && i.hasExtra("kind");
        if (live == this && t0 > 0) return START_STICKY; // 이미 재는 중
        if (fresh) {
            kind = i.getStringExtra("kind");
            stride = i.getDoubleExtra("stride", 0.7);
            floorM = i.getDoubleExtra("floor", 0);
            goalM = i.getDoubleExtra("goal", 0);
            t0 = System.currentTimeMillis();
            e0 = SystemClock.elapsedRealtime();
            movedAt = t0;
        } else if (f != null && f.optBoolean("on")) {
            restore(f);
        } else {
            stopSelf();
            return START_NOT_STICKY;
        }
        boot = bootTime();
        if (!goForeground()) {
            save();
            stopSelf();
            return START_NOT_STICKY;
        }
        live = this;
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null) {
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nagatda:walk");
            wl.acquire(MAX_MS);
        }
        listen();
        save();
        h.postDelayed(tick, 5000);
        return START_STICKY;
    }

    private static long bootTime() {
        return System.currentTimeMillis() - SystemClock.elapsedRealtime();
    }

    /** 중간에 끊겼던 기록을 이어 받는다. 폰을 껐다 켠 게 아니면 그동안의 걸음도 센서 값으로 되찾는다. */
    private void restore(JSONObject f) {
        kind = f.optString("kind", "out");
        t0 = f.optLong("t0");
        e0 = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - t0);
        stride = f.optDouble("stride", 0.7);
        floorM = f.optDouble("floor", 0);
        goalM = f.optDouble("goal", 0);
        dist = f.optDouble("dist", 0);
        run = f.optDouble("run", 0);
        fast = f.optDouble("fast", 0);
        max = f.optDouble("max", 0);
        fixes = f.optInt("fixes");
        weak = f.optInt("weak");
        mock = f.optBoolean("mock");
        cut = true;
        floorSaid = f.optBoolean("floorSaid");
        goalSaid = f.optBoolean("goalSaid");
        if (f.has("lat0")) {
            lat0 = f.optDouble("lat0");
            lon0 = f.optDouble("lon0");
            hasFirst = true;
        }
        // 너무 오래 끊겨 있었으면 마지막으로 적은 때까지만 친다
        long now = System.currentTimeMillis(), last = t0 + f.optLong("sec") * 1000;
        movedAt = now - last > AUTO_END_MS ? last : now;
        boolean same = Math.abs(f.optLong("boot") - bootTime()) < 60000;
        if (same && f.optDouble("base", -1) >= 0) {
            base = (float) f.optDouble("base");
            before = f.optInt("before");
        } else {
            before = f.optInt("steps");
        }
    }

    private void listen() {
        sm = getSystemService(SensorManager.class);
        if (sm != null && canStep(this)) {
            Sensor s = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (s == null) {
                s = sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
                useDetector = s != null;
            }
            if (s != null) sm.registerListener(this, s, SensorManager.SENSOR_DELAY_NORMAL, 0);
        }
        lm = getSystemService(LocationManager.class);
        if (lm != null && !"in".equals(kind) && has(this, Manifest.permission.ACCESS_FINE_LOCATION)) {
            try {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000, 0f, this, Looper.getMainLooper());
            } catch (Exception ignored) {
                // GPS가 없는 기기: 걸음으로만 잰다
            }
        }
    }

    private final Runnable tick = new Runnable() {
        private long savedAt;

        @Override
        public void run() {
            if (ending) return;
            long t = System.currentTimeMillis();
            say();
            if (t - savedAt >= SAVE_MS) {
                savedAt = t;
                save();
            }
            long idle = t - movedAt;
            if (idle > AUTO_END_MS || t - t0 > MAX_MS) {
                end(true);
                return;
            }
            if (idle > NUDGE_MS && !nudged) {
                nudged = true;
                Reminders.pop(WalkService.this, 71, "아직 밖이에요?", "15분 동안 걸음이 없었어요. 다녀왔으면 앱에서 '다녀왔어요'를 눌러 주세요.", "walk");
            }
            h.postDelayed(this, 5000);
        }
    };

    /* ---------- 걸음 ---------- */
    @Override
    public void onSensorChanged(SensorEvent e) {
        step(e.values[0]);
    }

    /** v = 폰이 켜진 뒤부터의 총 걸음. 한 걸음씩만 알려 주는 센서면 부를 때마다 하나씩 센다. */
    void step(float v) {
        int was = steps();
        if (useDetector) {
            det++;
        } else {
            if (base < 0) base = v;
            if (v < base) { // 폰이 다시 켜졌다
                before = was;
                base = v;
            }
            now = v;
        }
        if (steps() > was) moved();
    }

    @Override
    public void onAccuracyChanged(Sensor s, int a) {
    }

    private int steps() {
        return useDetector ? before + det : before + (base >= 0 && now >= base ? Math.round(now - base) : 0);
    }

    private void moved() {
        movedAt = System.currentTimeMillis();
        nudged = false;
    }

    /* ---------- 위치 ---------- */
    @Override
    public void onLocationChanged(Location l) {
        if (l == null || ending) return;
        if (Build.VERSION.SDK_INT >= 31 ? l.isMock() : l.isFromMockProvider()) mock = true;
        acc = l.hasAccuracy() ? l.getAccuracy() : 99;
        if (acc > 30) {
            weak++;
            return;
        }
        fixes++;
        fixAt = System.currentTimeMillis();
        long nano = l.getElapsedRealtimeNanos();
        if (!hasFirst) {
            hasFirst = true;
            lat0 = l.getLatitude();
            lon0 = l.getLongitude();
        }
        float[] r = new float[1];
        Location.distanceBetween(lat0, lon0, l.getLatitude(), l.getLongitude(), r);
        from = r[0];
        if (from > max) max = from;
        if (nanoL == 0) {
            keep(l, nano);
            return;
        }
        Location.distanceBetween(latL, lonL, l.getLatitude(), l.getLongitude(), r);
        double d = r[0], dt = (nano - nanoL) / 1e9;
        if (dt <= 0) return;
        // 가만히 있어도 위치는 몇 m씩 흔들린다. 그 흔들림보다 많이 움직였을 때만 더한다
        double min = Math.max(4, Math.min(acc, accL) * 0.6);
        if (d < min) return;
        double v = d / dt;
        if (v > 12 && dt < 6) return; // 갑자기 튄 위치는 버린다
        if (v > 5) fast += d; // 시속 18km 넘는 구간은 차나 자전거로 본다
        else {
            dist += d;
            if (v > 2) run += d; // 시속 7.2km 넘으면 달리기
            moved();
        }
        keep(l, nano);
    }

    private void keep(Location l, long nano) {
        latL = l.getLatitude();
        lonL = l.getLongitude();
        accL = acc;
        nanoL = nano;
    }

    @Override
    public void onStatusChanged(String p, int s, Bundle b) {
    }

    @Override
    public void onProviderEnabled(String p) {
    }

    @Override
    public void onProviderDisabled(String p) {
    }

    /* ---------- 알림줄과 저장 ---------- */
    private double meters() {
        return !"in".equals(kind) && fixes >= 5 ? dist : steps() * stride;
    }

    private void say() {
        double m = meters();
        String pop = null;
        if (floorM > 0 && !floorSaid && m >= floorM) {
            floorSaid = true;
            pop = String.format(Locale.KOREA, "출석 거리 %.1fkm를 넘었어요", floorM / 1000);
        }
        if (goalM > 0 && !goalSaid && m >= goalM) {
            goalSaid = true;
            pop = String.format(Locale.KOREA, "오늘 목표 %.1fkm를 다 걸었어요", goalM / 1000);
        }
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) {
            try {
                nm.notify(NID, note(pop));
            } catch (SecurityException ignored) {
                // 알림 권한이 없어도 재는 것은 계속된다
            }
        }
        if (pop != null) buzz(this, 350);
    }

    static void buzz(Context c, long ms) {
        Vibrator v = c.getSystemService(Vibrator.class);
        if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
    }

    private Notification note(String pop) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("open", "walk");
        PendingIntent pi = PendingIntent.getActivity(this, 107, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long min = Math.max(0, System.currentTimeMillis() - t0) / 60000;
        String title = "in".equals(kind) ? "실내에서 걷는 중" : "밖에서 걷는 중";
        String text = String.format(Locale.KOREA, "%.2fkm, %d분, %,d걸음", meters() / 1000, min, steps());
        Notification.Builder b = new Notification.Builder(this, CH)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(pop != null ? pop : title)
                .setContentText(text)
                .setColor(0xFF0B7A4B)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private JSONObject snap() throws Exception {
        long t = System.currentTimeMillis();
        JSONObject o = new JSONObject();
        o.put("on", true);
        o.put("kind", kind);
        o.put("t0", t0);
        o.put("sec", (SystemClock.elapsedRealtime() - e0) / 1000);
        o.put("steps", steps());
        o.put("dist", Math.round(dist));
        o.put("run", Math.round(run));
        o.put("fast", Math.round(fast));
        o.put("max", Math.round(max));
        o.put("from", hasFirst && from >= 0 ? Math.round(from) : -1);
        o.put("fixes", fixes);
        o.put("weak", weak);
        o.put("acc", Math.round(acc));
        o.put("fixAge", fixAt == 0 ? -1 : (t - fixAt) / 1000);
        o.put("mock", mock);
        o.put("cut", cut);
        o.put("idle", (t - movedAt) / 1000);
        o.put("step", sm != null && canStep(this) && (sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null || sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null));
        return o;
    }

    private void save() {
        try {
            JSONObject o = snap();
            o.put("boot", boot);
            o.put("base", base);
            o.put("before", before);
            o.put("stride", stride);
            o.put("floor", floorM);
            o.put("goal", goalM);
            o.put("floorSaid", floorSaid);
            o.put("goalSaid", goalSaid);
            o.put("dist", dist);
            o.put("run", run);
            o.put("fast", fast);
            o.put("max", max);
            if (hasFirst) {
                o.put("lat0", lat0);
                o.put("lon0", lon0);
            }
            Storage.write(this, FILE, o.toString());
        } catch (Exception ignored) {
            // 다음 번에 다시 저장한다
        }
    }

    /** auto = 오래 안 움직여서 저절로 끝냄. 이때는 마지막으로 움직인 때까지만 친다. */
    private void end(boolean auto) {
        ending = true;
        JSONObject o = null;
        try {
            o = snap();
            long t1 = auto ? movedAt : System.currentTimeMillis();
            o.put("on", false);
            o.put("t1", t1);
            o.put("sec", Math.max(1, (t1 - t0) / 1000));
            o.put("auto", auto);
        } catch (Exception ignored) {
            // 아래에서 null로 처리
        }
        Storage.write(this, FILE, "");
        if (o != null) Storage.write(this, "walk-last.json", o.toString());
        if (auto) Reminders.pop(this, 71, "걷기를 끝냈어요", "40분 동안 움직임이 없어서 마지막으로 걸은 때까지만 적었어요.", "walk");
        if (onDone != null) onDone.done(o);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        h.removeCallbacksAndMessages(null);
        if (sm != null) sm.unregisterListener(this);
        if (lm != null) lm.removeUpdates(this);
        if (wl != null && wl.isHeld()) wl.release();
        if (live == this) live = null;
        super.onDestroy();
    }
}
