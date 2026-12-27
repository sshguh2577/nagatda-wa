package kr.nagatda.app;

import android.annotation.TargetApi;
import android.content.Context;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsGroupedByPeriodResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.ExerciseSessionType;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/**
 * 삼성 헬스가 '헬스 커넥트'에 넘겨준 걸음과 운동 기록을 읽는다. 읽기만 하고 쓰지 않는다.
 * 안드로이드 14부터는 헬스 커넥트가 폰에 들어 있어서 따로 깔 것이 없다.
 */
@TargetApi(34)
final class Health {
    static final String[] PERMS = {
            "android.permission.health.READ_STEPS",
            "android.permission.health.READ_EXERCISE"
    };
    static final String SAMSUNG = "com.sec.android.app.shealth";

    private Health() {
    }

    static boolean supported(Context c) {
        return Build.VERSION.SDK_INT >= 34 && c.getSystemService(HealthConnectManager.class) != null;
    }

    static boolean granted(Context c) {
        return Build.VERSION.SDK_INT >= 34 && c.checkSelfPermission(PERMS[0]) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean hasSamsung(Context c) {
        try {
            c.getPackageManager().getPackageInfo(SAMSUNG, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private interface Ask<T> {
        void go(OutcomeReceiver<T, HealthConnectException> r);
    }

    private static <T> T wait(Ask<T> a) throws Exception {
        CompletableFuture<T> f = new CompletableFuture<>();
        a.go(new OutcomeReceiver<T, HealthConnectException>() {
            @Override
            public void onResult(T v) {
                f.complete(v);
            }

            @Override
            public void onError(HealthConnectException e) {
                f.completeExceptionally(e);
            }
        });
        return f.get(20, TimeUnit.SECONDS);
    }

    private static final Executor NOW = Runnable::run;

    private static AggregateRecordsRequest.Builder<Long> steps(android.health.connect.TimeRangeFilter t, String pkg) {
        AggregateRecordsRequest.Builder<Long> b = new AggregateRecordsRequest.Builder<Long>(t).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL);
        if (pkg != null) b.addDataOriginsFilter(new DataOrigin.Builder().setPackageName(pkg).build());
        return b;
    }

    /**
     * 날마다의 걸음을 읽는다. 삼성헬스는 하루 걸음을 0시~23시 59분짜리 기록 하나로 넘기기도 해서,
     * 새벽 4시로 자르면 숫자가 쪼개진다. 그래서 여기서는 달력 날짜(0시~24시)로 세고, 오늘도 자정까지로 잡아 통째로 읽는다.
     */
    private static void daily(HealthConnectManager m, LocalDate from, boolean sh, JSONObject days, String name) throws Exception {
        LocalDateTime a = from.atStartOfDay(), z = LocalDate.now().plusDays(1).atStartOfDay();
        if (!a.isBefore(z)) return;
        AggregateRecordsRequest<Long> q = steps(new LocalTimeRangeFilter.Builder().setStartTime(a).setEndTime(z).build(), sh ? SAMSUNG : null).build();
        List<AggregateRecordsGroupedByPeriodResponse<Long>> rs = wait(r -> m.aggregateGroupByPeriod(q, Period.ofDays(1), NOW, r));
        for (AggregateRecordsGroupedByPeriodResponse<Long> g : rs) {
            Long v = g.get(StepsRecord.STEPS_COUNT_TOTAL);
            if (v == null) continue;
            String k = g.getStartTime().toLocalDate().toString();
            JSONObject d = days.optJSONObject(k);
            if (d == null) {
                d = new JSONObject();
                days.put(k, d);
            }
            d.put(name, v);
        }
    }

    /** 그 시간대에 짧게 나뉜 기록이 있는지. 하루짜리 기록 하나뿐이면 걷는 동안의 걸음은 알 수 없다. */
    private static boolean fine(HealthConnectManager m, TimeInstantRangeFilter t, String pkg) throws Exception {
        ReadRecordsRequestUsingFilters<StepsRecord> q = new ReadRecordsRequestUsingFilters.Builder<>(StepsRecord.class).setTimeRangeFilter(t)
                .addDataOrigins(new DataOrigin.Builder().setPackageName(pkg).build()).setPageSize(50).build();
        ReadRecordsResponse<StepsRecord> r = wait(x -> m.readRecords(q, NOW, x));
        for (StepsRecord s : r.getRecords()) if (s.getEndTime().getEpochSecond() - s.getStartTime().getEpochSecond() <= 7200) return true;
        return false;
    }

    /**
     * arg = {"from":"2026-12-20", "windows":[[시작,끝],...]}
     * 결과 = {"ok":true, "days":{"2026-12-28":{"all":6120,"sh":6010}}, "windows":[걸음 또는 null], "sessions":[{type,t0,t1,app}]}
     */
    static JSONObject read(Context c, JSONObject arg) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            if (!supported(c)) {
                o.put("why", "none");
                return o;
            }
            if (!granted(c)) {
                o.put("why", "perm");
                return o;
            }
            HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
            LocalDate from = LocalDate.parse(arg.getString("from"));
            JSONObject days = new JSONObject();
            daily(m, from, false, days, "all");
            daily(m, from, true, days, "sh");
            o.put("days", days);
            JSONArray win = arg.optJSONArray("windows"), out = new JSONArray();
            for (int i = 0; win != null && i < win.length() && i < 12; i++) {
                JSONArray w = win.getJSONArray(i);
                TimeInstantRangeFilter t = new TimeInstantRangeFilter.Builder().setStartTime(Instant.ofEpochMilli(w.getLong(0))).setEndTime(Instant.ofEpochMilli(w.getLong(1))).build();
                String pkg = arg.optString("pkg", SAMSUNG);
                Long v = null;
                if (fine(m, t, pkg)) {
                    AggregateRecordsRequest<Long> q = steps(t, pkg).build();
                    AggregateRecordsResponse<Long> r = wait(x -> m.aggregate(q, NOW, x));
                    v = r.get(StepsRecord.STEPS_COUNT_TOTAL);
                }
                out.put(v == null ? JSONObject.NULL : v);
            }
            o.put("windows", out);
            JSONArray ses = new JSONArray();
            if (c.checkSelfPermission(PERMS[1]) == PackageManager.PERMISSION_GRANTED) {
                TimeInstantRangeFilter t = new TimeInstantRangeFilter.Builder()
                        .setStartTime(Instant.now().minusSeconds(8 * 86400L)).setEndTime(Instant.now()).build();
                ReadRecordsRequestUsingFilters<ExerciseSessionRecord> q = new ReadRecordsRequestUsingFilters.Builder<>(ExerciseSessionRecord.class).setTimeRangeFilter(t).setPageSize(200).build();
                ReadRecordsResponse<ExerciseSessionRecord> r = wait(x -> m.readRecords(q, NOW, x));
                for (ExerciseSessionRecord s : r.getRecords()) {
                    JSONObject e = new JSONObject();
                    e.put("type", typeOf(s.getExerciseType()));
                    e.put("t0", s.getStartTime().toEpochMilli());
                    e.put("t1", s.getEndTime().toEpochMilli());
                    String pkg = s.getMetadata().getDataOrigin().getPackageName();
                    e.put("sh", SAMSUNG.equals(pkg));
                    ses.put(e);
                }
            }
            o.put("sessions", ses);
            o.put("ok", true);
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("why", "fail");
                Throwable t = e.getCause() != null ? e.getCause() : e;
                o.put("msg", String.valueOf(t.getMessage()));
            } catch (Exception ignored) {
                // 빈 결과
            }
        }
        return o;
    }

    private static String typeOf(int t) {
        switch (t) {
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_BIKING:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_BIKING_STATIONARY:
                return "bike";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_HIKING:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_ROCK_CLIMBING:
                return "hike";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING_TREADMILL:
                return "tread";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_SWIMMING_POOL:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_SWIMMING_OPEN_WATER:
                return "swim";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_BADMINTON:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_BASKETBALL:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_SOCCER:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_BASEBALL:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_TABLE_TENNIS:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_TENNIS:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_VOLLEYBALL:
                return "ball";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_STAIR_CLIMBING:
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_STAIR_CLIMBING_MACHINE:
                return "stair";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_WALKING:
                return "walk";
            case ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING:
                return "run";
            default:
                return "etc";
        }
    }
}
