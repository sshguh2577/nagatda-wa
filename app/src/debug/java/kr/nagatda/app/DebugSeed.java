package kr.nagatda.app;

import android.annotation.TargetApi;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.ExerciseSessionType;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;
import android.util.Log;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/** 시험용: 헬스 커넥트에 걸음을 넣어 앱이 하루씩 잘 읽는지 본다. */
@TargetApi(34)
public class DebugSeed extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String what = i.getStringExtra("what");
        if ("walk".equals(what)) { // 가상 폰에는 걸음 센서가 없어서 값을 대신 넣는다
            WalkService s = WalkService.live;
            if (s != null) s.step(i.getFloatExtra("v", 0));
            return;
        }
        if ("day".equals(what)) {
            Steps.add(c, i.getFloatExtra("v", 0), System.currentTimeMillis());
            return;
        }
        if ("exif".equals(what)) {
            long n = System.currentTimeMillis(), h = 3600000L;
            Log.i("NagatdaSeed", "exif " + Photos.when(n - 5000, n - 9000, n) + " " + Photos.when(n - 9 * h - 4000, n - 9000, n) + " " + Photos.when(n - 40 * 60000L, n - 9000, n) + " " + Photos.when(n - 30 * h, n - 9000, n) + " " + Photos.when(n + 9 * h, n - 9000, n));
            return;
        }
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        LocalDate d = LocalDate.now().minusDays(1);
        List<Record> r = new ArrayList<>();
        r.add(steps(d, 2, 700)); // 어제 새벽 2시
        r.add(steps(d, 9, 3000)); // 어제 아침
        r.add(steps(d, 23, 500)); // 어제 밤
        r.add(new ExerciseSessionRecord.Builder(new Metadata.Builder().build(), at(d, 10), at(d, 10).plusSeconds(2700), ExerciseSessionType.EXERCISE_SESSION_TYPE_BIKING).build());
        // 삼성헬스처럼 하루를 기록 하나로 넣은 날(그저께)
        r.add(new StepsRecord.Builder(new Metadata.Builder().build(), at(d.minusDays(1), 0), at(d.minusDays(1), 0).plusSeconds(86340), 5000).build());
        send(m, r);
        // 오늘 것은 끝나는 때가 아직 오지 않은 시각이다
        List<Record> t = new ArrayList<>();
        t.add(new StepsRecord.Builder(new Metadata.Builder().build(), at(d.plusDays(1), 0), at(d.plusDays(1), 0).plusSeconds(86340), 1234).build());
        send(m, t);
    }

    private static void send(HealthConnectManager m, List<Record> r) {
        m.insertRecords(r, Runnable::run, new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
            @Override
            public void onResult(InsertRecordsResponse x) {
                Log.i("NagatdaSeed", "ok " + x.getRecords().size());
            }

            @Override
            public void onError(HealthConnectException e) {
                Log.e("NagatdaSeed", "fail " + e.getMessage());
            }
        });
    }

    private static Instant at(LocalDate d, int h) {
        return d.atTime(h, 0).atZone(ZoneId.systemDefault()).toInstant();
    }

    private static StepsRecord steps(LocalDate d, int h, long n) {
        return new StepsRecord.Builder(new Metadata.Builder().build(), at(d, h), at(d, h).plusSeconds(1200), n).build();
    }
}
