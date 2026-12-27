package kr.nagatda.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** 앱 화면(assets/www)을 띄우고, 화면이 부탁하는 폰 기능(걷기 재기, 사진, 날씨, 삼성헬스, 알림, 저장)을 처리한다. */
public class MainActivity extends Activity {
    private static final int REQ_EXPORT = 1001;
    private static final int REQ_IMPORT = 1002;
    private static final int REQ_CAMERA = 1003;
    private static final int REQ_PERM = 1100; // + 종류
    private static final int MAX_IMPORT_BYTES = 30 * 1024 * 1024;
    private static final String[] KINDS = {"loc", "step", "notif", "hc"};

    private WebView web;
    private boolean shown = false;
    private String pendingExport = null;
    private volatile String pickedText = null;
    private volatile String launchAction = null;
    /** 화면이 아직 안 떴거나 다시 만들어지는 동안 생긴 일. 화면이 takeEvents로 가져간다. */
    private static final List<JSONObject> EVENTS = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Reminders.channel(this);
        WalkService.channel(this);
        launchAction = openOf(getIntent());
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        makeWeb();
        Reminders.schedule(this);
        Steps.schedule(this);
        new Thread(() -> Photos.tidy(getApplicationContext())).start();
    }

    private void makeWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowContentAccess(false);
        float scale = getResources().getConfiguration().fontScale;
        s.setTextZoom(Math.max(85, Math.min(130, Math.round(scale * 100))));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                    // 열 수 있는 앱이 없으면 무시
                }
                return true;
            }

            /** 메모리가 모자라 화면을 그리는 쪽만 죽는 일이 있다. 그대로 두면 앱이 통째로 꺼지므로, 걷기 재기는 두고 화면만 새로 만든다. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != web) return true;
                ViewGroup p = (ViewGroup) web.getParent();
                if (p != null) p.removeView(web);
                web.destroy();
                web = null;
                if (shown && !isFinishing()) makeWeb();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        shown = true;
        if (web == null) makeWeb();
        Reminders.schedule(this);
        Steps.sample(this, () -> js("steps", Steps.days(this)));
        js("resume", "");
    }

    @Override
    protected void onPause() {
        shown = false;
        js("pause", "");
        super.onPause();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        String a = openOf(i);
        if (a != null) js("open", a);
    }

    private static String openOf(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
        if ("android.intent.action.VIEW_PERMISSION_USAGE".equals(i.getAction())) return "privacy";
        String a = i.getStringExtra("open");
        return a != null && a.matches("[a-z]{1,12}") ? a : null;
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        web = null;
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("(window.__handleBack && window.__handleBack()) ? '1' : '0'", v -> {
            if (v == null || !v.contains("1")) moveTaskToBack(true);
        });
    }

    /* ---------- 화면에 알리기 ---------- */
    private void js(String event, String arg) {
        final WebView w = web;
        if (w == null) return;
        final String code = "window.__native && window.__native(" + JSONObject.quote(event) + "," + JSONObject.quote(arg == null ? "" : arg) + ")";
        w.post(() -> {
            if (web != null) web.evaluateJavascript(code, null);
        });
    }

    /** 놓치면 안 되는 결과(사진 등). 화면이 다시 만들어져도 받아 갈 수 있게 쌓아 둔다. */
    private void event(String name, JSONObject data) {
        try {
            JSONObject o = new JSONObject();
            o.put("e", name);
            o.put("d", data);
            synchronized (EVENTS) {
                EVENTS.add(o);
            }
        } catch (Exception ignored) {
            // 빈 결과
        }
        js("events", "");
    }

    private static JSONObject obj(Object... kv) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i + 1 < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
        } catch (Exception ignored) {
            // 빈 결과
        }
        return o;
    }

    private static JSONObject parse(String s) {
        try {
            return new JSONObject(s == null || s.isEmpty() ? "{}" : s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /* ---------- 권한 ---------- */
    private boolean has(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean notifOk() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        return (Build.VERSION.SDK_INT < 33 || has(Manifest.permission.POST_NOTIFICATIONS)) && nm != null && nm.areNotificationsEnabled();
    }

    @SuppressWarnings("deprecation")
    private boolean locOn() {
        LocationManager lm = getSystemService(LocationManager.class);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled();
        try {
            return lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (Exception e) {
            return false;
        }
    }

    private String[] permsOf(String kind) {
        switch (kind) {
            case "loc":
                return new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
            case "step":
                return Build.VERSION.SDK_INT >= 29 ? new String[]{Manifest.permission.ACTIVITY_RECOGNITION} : new String[0];
            case "notif":
                return Build.VERSION.SDK_INT >= 33 ? new String[]{Manifest.permission.POST_NOTIFICATIONS} : new String[0];
            case "hc":
                return Health.supported(this) ? Health.PERMS : new String[0];
            default:
                return new String[0];
        }
    }

    private void ask(String kind) {
        String[] ps = permsOf(kind);
        boolean all = true;
        for (String p : ps) all &= has(p);
        if ("notif".equals(kind) && !notifOk() && all) {
            open(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
            return;
        }
        if (all || ps.length == 0) {
            js("perm", kind);
            return;
        }
        SharedPreferences sp = getSharedPreferences("app", MODE_PRIVATE);
        boolean asked = sp.getBoolean("asked_" + kind, false);
        if (asked && !shouldShowRequestPermissionRationale(ps[0])) {
            // 두 번 거절하면 안드로이드가 더 묻지 않는다: 설정 화면에서 직접 켜게 한다
            js("perm-settings", kind);
            if ("hc".equals(kind)) openHealth();
            else details();
            return;
        }
        sp.edit().putBoolean("asked_" + kind, true).apply();
        int i = 0;
        while (i < KINDS.length - 1 && !KINDS[i].equals(kind)) i++;
        requestPermissions(ps, REQ_PERM + i);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] ps, int[] rs) {
        super.onRequestPermissionsResult(code, ps, rs);
        int i = code - REQ_PERM;
        if (i >= 0 && i < KINDS.length) {
            if ("step".equals(KINDS[i])) Steps.sample(this, () -> js("steps", Steps.days(this)));
            js("perm", KINDS[i]);
        }
    }

    private boolean open(Intent i) {
        try {
            startActivity(i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private Uri pkg() {
        return Uri.parse("package:" + getPackageName());
    }

    private void details() {
        open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg()));
    }

    private void openHealth() {
        if (Build.VERSION.SDK_INT >= 34) {
            if (open(new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, getPackageName()))) return;
            if (open(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS"))) return;
        }
        details();
    }

    private void go(String what) {
        switch (what) {
            case "loc":
            case "step":
            case "notif":
            case "hc":
                ask(what);
                break;
            case "locon":
                if (!open(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))) details();
                break;
            case "battery":
                if (!open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg()))) details();
                break;
            case "exact":
                if (Build.VERSION.SDK_INT < 31 || !open(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg()))) details();
                break;
            case "hcset":
                openHealth();
                break;
            case "samsung":
                Intent i = getPackageManager().getLaunchIntentForPackage(Health.SAMSUNG);
                if (i == null || !open(i)) js("toast", "삼성헬스를 못 열었어요");
                break;
            default:
                details();
        }
    }

    /* ---------- 사진 ---------- */
    private void camera() {
        File f = new File(ShareProvider.dir(this), ShareProvider.CAM);
        f.delete();
        Uri uri = ShareProvider.uriFor(ShareProvider.CAM);
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        i.putExtra(MediaStore.EXTRA_OUTPUT, uri);
        i.setClipData(ClipData.newRawUri("photo", uri));
        i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getSharedPreferences("app", MODE_PRIVATE).edit().putLong("cam", System.currentTimeMillis()).apply();
        try {
            startActivityForResult(i, REQ_CAMERA);
        } catch (Exception e) {
            event("photo", obj("ok", false, "why", "none"));
        }
    }

    private void cameraDone(int result) {
        final File f = new File(ShareProvider.dir(this), ShareProvider.CAM);
        final long at = getSharedPreferences("app", MODE_PRIVATE).getLong("cam", 0);
        if (result != RESULT_OK && f.length() < 1000) {
            event("photo", obj("ok", false, "why", "cancel"));
            return;
        }
        js("photo-wait", "");
        new Thread(() -> {
            try {
                JSONObject o = Photos.take(getApplicationContext(), f, at);
                o.put("ok", true);
                event("photo", o);
            } catch (Exception e) {
                event("photo", obj("ok", false, "why", "fail"));
            }
        }).start();
    }

    /* ---------- 날씨 ---------- */
    private static final String WX = "https://api.open-meteo.com/v1/forecast?latitude=%.2f&longitude=%.2f"
            + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,snowfall,weather_code,wind_speed_10m,is_day"
            + "&hourly=temperature_2m,precipitation,snowfall,weather_code"
            + "&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset"
            + "&wind_speed_unit=ms&timezone=Asia%%2FSeoul&past_days=1&forecast_days=8";
    private static final String AIR = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=%.2f&longitude=%.2f&current=pm2_5,pm10&timezone=Asia%%2FSeoul";
    private volatile boolean wxBusy = false;
    private volatile boolean hcBusy = false;

    private void fetchWeather(double lat, double lon) {
        if (wxBusy) return;
        wxBusy = true;
        new Thread(() -> {
            JSONObject o = new JSONObject();
            try {
                JSONObject d = new JSONObject(Net.text(String.format(Locale.US, WX, lat, lon), 300 * 1024));
                try {
                    JSONObject a = new JSONObject(Net.text(String.format(Locale.US, AIR, lat, lon), 60 * 1024)).getJSONObject("current");
                    if (!a.isNull("pm2_5")) d.put("pm25", a.getDouble("pm2_5"));
                } catch (Exception ignored) {
                    // 미세먼지는 못 받아도 날씨는 쓴다
                }
                o = obj("ok", true, "t", System.currentTimeMillis(), "data", d);
            } catch (Exception e) {
                o = obj("ok", false);
            } finally {
                wxBusy = false;
            }
            js("weather", o.toString());
        }).start();
    }

    /* ---------- 새 버전 ---------- */
    private static final String UPDATE_BASE = "https://raw.githubusercontent.com/sshguh2577/nagatda-wa/dist/";
    private static final String UPDATE_FILE = "nagatda-wa-update.apk";
    private volatile boolean updateBusy = false;

    @SuppressWarnings("deprecation")
    private long versionCode() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    private void checkUpdate() {
        new Thread(() -> {
            JSONObject o;
            try {
                JSONObject n = new JSONObject(Net.text(UPDATE_BASE + "latest.json?t=" + System.currentTimeMillis(), 64 * 1024));
                o = obj("ok", true, "code", n.getLong("code"), "name", n.optString("name"), "note", n.optString("note"), "now", versionCode());
            } catch (Exception e) {
                o = obj("ok", false);
            }
            js("update", o.toString());
        }).start();
    }

    @SuppressWarnings("deprecation")
    private void downloadUpdate() {
        if (updateBusy) return;
        updateBusy = true;
        new Thread(() -> {
            File dir = ShareProvider.dir(this), tmp = new File(dir, UPDATE_FILE + ".part"), out = new File(dir, UPDATE_FILE);
            HttpURLConnection c = null;
            try {
                JSONObject n = new JSONObject(Net.text(UPDATE_BASE + "latest.json?t=" + System.currentTimeMillis(), 64 * 1024));
                String want = n.optString("sha256");
                c = Net.open(UPDATE_BASE + "nagatda-wa.apk?t=" + System.currentTimeMillis(), 30000);
                if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
                long total = c.getContentLengthLong(), done = 0;
                int last = -1;
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[16384];
                    int k;
                    while ((k = in.read(buf)) > 0) {
                        os.write(buf, 0, k);
                        md.update(buf, 0, k);
                        done += k;
                        int pct = total > 0 ? (int) (done * 100 / total) : 0;
                        if (pct != last) {
                            last = pct;
                            js("update-pct", String.valueOf(pct));
                        }
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format(Locale.US, "%02x", b));
                if (want.length() == 64 && !want.equalsIgnoreCase(hex.toString())) throw new IOException("hash");
                PackageInfo pi = getPackageManager().getPackageArchiveInfo(tmp.getAbsolutePath(), 0);
                if (pi == null || !getPackageName().equals(pi.packageName)) throw new IOException("bad apk");
                long code = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
                if (code <= versionCode()) {
                    tmp.delete();
                    js("update-done", "same");
                    return;
                }
                out.delete();
                if (!tmp.renameTo(out)) throw new IOException("rename");
                runOnUiThread(this::install);
            } catch (Exception e) {
                tmp.delete();
                js("update-done", "fail");
            } finally {
                if (c != null) c.disconnect();
                updateBusy = false;
            }
        }).start();
    }

    private void install() {
        File f = new File(ShareProvider.dir(this), UPDATE_FILE);
        if (!f.exists()) {
            js("update-done", "missing");
            return;
        }
        if (!getPackageManager().canRequestPackageInstalls()) {
            js("update-done", "permission");
            open(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, pkg()));
            return;
        }
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(ShareProvider.uriFor(UPDATE_FILE), "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        js("update-done", open(i) ? "installer" : "fail");
    }

    /* ---------- 파일 내보내기, 불러오기, 보내기 ---------- */
    private void export(String text, String name) {
        pendingExport = text;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(i, REQ_EXPORT);
        } catch (Exception e) {
            pendingExport = null;
            js("exported", "fail");
        }
    }

    private static String safeName(String n) {
        String s = String.valueOf(n).replaceAll("[^A-Za-z0-9가-힣._-]", "_");
        return s.startsWith(".") || ShareProvider.CAM.equals(s) ? "file-" + s : s;
    }

    private void shareBytes(byte[] b, String name, String text) {
        try {
            String safe = safeName(name);
            File f = new File(ShareProvider.dir(this), safe);
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(b);
            }
            Uri uri = ShareProvider.uriFor(safe);
            Intent s = new Intent(Intent.ACTION_SEND);
            s.setType(ShareProvider.mimeFor(safe));
            s.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null && !text.isEmpty()) s.putExtra(Intent.EXTRA_TEXT, text);
            s.setClipData(ClipData.newRawUri(safe, uri));
            s.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(s, "보낼 곳 고르기"));
            js("shared", "ok");
        } catch (Exception e) {
            js("shared", "fail");
        }
    }

    private void shareTextOut(String text) {
        Intent s = new Intent(Intent.ACTION_SEND);
        s.setType("text/plain");
        s.putExtra(Intent.EXTRA_TEXT, text);
        js("shared", open(Intent.createChooser(s, "보낼 곳 고르기")) ? "ok" : "fail");
    }

    private void pick() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        try {
            startActivityForResult(i, REQ_IMPORT);
        } catch (Exception e) {
            js("picked-fail", "");
        }
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignored) {
            // 이름을 못 읽어도 내용은 읽는다
        }
        return "file";
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_CAMERA) {
            cameraDone(res);
        } else if (req == REQ_EXPORT) {
            String text = pendingExport;
            pendingExport = null;
            if (res != RESULT_OK || data == null || data.getData() == null || text == null) {
                js("exported", "cancel");
                return;
            }
            try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                if (out == null) throw new IOException("no stream");
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.flush();
                js("exported", "ok");
            } catch (Exception e) {
                js("exported", "fail");
            }
        } else if (req == REQ_IMPORT) {
            if (res != RESULT_OK || data == null || data.getData() == null) return;
            try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                if (in == null) throw new IOException("no stream");
                pickedText = Storage.utf8(Storage.readBytes(in, MAX_IMPORT_BYTES));
                js("picked", nameOf(data.getData()));
            } catch (Exception e) {
                pickedText = null;
                js("picked-fail", "");
            }
        }
    }

    /* ---------- 화면에서 부르는 기능 ---------- */
    public class Bridge {
        private final MainActivity a = MainActivity.this;

        @JavascriptInterface
        public String loadData() {
            return Storage.read(a, "data.json");
        }

        @JavascriptInterface
        public boolean saveData(String json) {
            return Storage.saveData(a, json);
        }

        @JavascriptInterface
        public void saveRestorePoint(String json) {
            Storage.saveRestorePoint(a, json);
        }

        @JavascriptInterface
        public String listSnapshots() {
            return Storage.listSnapshots(a);
        }

        @JavascriptInterface
        public String loadSnapshot(String name) {
            return Storage.readSnapshot(a, name);
        }

        @JavascriptInterface
        public String takeEvents() {
            JSONArray r = new JSONArray();
            synchronized (EVENTS) {
                for (JSONObject o : EVENTS) r.put(o);
                EVENTS.clear();
            }
            return r.toString();
        }

        @JavascriptInterface
        public String takeLaunchAction() {
            String x = launchAction;
            launchAction = null;
            return x == null ? "" : x;
        }

        @JavascriptInterface
        public String status() {
            PowerManager pm = getSystemService(PowerManager.class);
            SensorManager sm = getSystemService(SensorManager.class);
            return obj("loc", has(Manifest.permission.ACCESS_FINE_LOCATION), "coarse", has(Manifest.permission.ACCESS_COARSE_LOCATION), "locOn", locOn(),
                    "step", WalkService.canStep(a), "stepSensor", sm != null && (sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null || sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null),
                    "notif", notifOk(), "exact", Reminders.canExact(a), "battery", pm != null && pm.isIgnoringBatteryOptimizations(getPackageName()),
                    "hc", Health.supported(a), "hcOk", Health.supported(a) && Health.granted(a), "samsung", Health.hasSamsung(a),
                    "sdk", Build.VERSION.SDK_INT, "maker", String.valueOf(Build.MANUFACTURER), "code", versionCode(), "name", versionName()).toString();
        }

        @JavascriptInterface
        public void request(String what) {
            runOnUiThread(() -> go(what));
        }

        /** arg = {kind:'out'|'in'|'brk', stride, floor, goal}. 돌려주는 값: ok, loc(위치 권한 없음), step(걸음 권한 없음), fail */
        @JavascriptInterface
        public String startWalk(String arg) {
            JSONObject o = parse(arg);
            boolean in = "in".equals(o.optString("kind")), loc = has(Manifest.permission.ACCESS_FINE_LOCATION), step = WalkService.canStep(a);
            if (in && !step) return "step";
            if (!in && !loc && !step) return "loc";
            Intent i = new Intent(a, WalkService.class);
            i.putExtra("kind", o.optString("kind", "out"));
            i.putExtra("stride", o.optDouble("stride", 0.7));
            i.putExtra("floor", o.optDouble("floor", 0));
            i.putExtra("goal", o.optDouble("goal", 0));
            WalkService.clear(a);
            return start(i);
        }

        private String start(Intent i) {
            try {
                startForegroundService(i);
                return "ok";
            } catch (Exception e) {
                return "fail";
            }
        }

        /** 폰이 앱을 꺼 버려서 재던 것이 끊겼을 때 이어서 잰다. */
        @JavascriptInterface
        public String resumeWalk() {
            JSONObject f = WalkService.saved(a);
            if (f == null || !f.optBoolean("on")) return "none";
            if (WalkService.live != null) return "ok";
            if (!has(Manifest.permission.ACCESS_FINE_LOCATION) && !WalkService.canStep(a)) return "loc";
            return start(new Intent(a, WalkService.class));
        }

        @JavascriptInterface
        public String walkState() {
            return WalkService.state(a).toString();
        }

        /** 끝내기. 결과는 events의 'walk'로 온다. */
        @JavascriptInterface
        public void stopWalk() {
            runOnUiThread(() -> {
                WalkService s = WalkService.live;
                if (s != null) {
                    s.finish(r -> event("walk", r == null ? obj("lost", true) : r));
                    return;
                }
                JSONObject f = WalkService.saved(a);
                WalkService.clear(a);
                if (f == null || !f.optBoolean("on")) {
                    event("walk", obj("lost", true));
                    return;
                }
                try { // 서비스는 죽었지만 적어 둔 데까지는 살린다
                    long t1 = f.optLong("t0") + f.optLong("sec") * 1000;
                    f.put("on", false);
                    f.put("t1", t1);
                    f.put("cut", true);
                    f.remove("lat0");
                    f.remove("lon0");
                } catch (Exception ignored) {
                    // 있는 그대로
                }
                event("walk", f);
            });
        }

        @JavascriptInterface
        public void cancelWalk() {
            runOnUiThread(() -> {
                WalkService s = WalkService.live;
                if (s != null) s.cancel();
                WalkService.clear(a);
            });
        }

        /** 오래 안 움직여서 저절로 끝난 기록. 한 번만 가져간다. */
        @JavascriptInterface
        public String takeLastWalk() {
            String s = Storage.read(a, "walk-last.json");
            if (!s.isEmpty()) Storage.write(a, "walk-last.json", "");
            return s;
        }

        @JavascriptInterface
        public void takePhoto() {
            runOnUiThread(MainActivity.this::camera);
        }

        @JavascriptInterface
        public String photo(String name, boolean thumb) {
            return Photos.dataUrl(a, name, thumb);
        }

        @JavascriptInterface
        public void deletePhoto(String name) {
            Photos.delete(a, name);
        }

        @JavascriptInterface
        public void weather(double lat, double lon) {
            fetchWeather(lat, lon);
        }

        @JavascriptInterface
        public void clock() {
            new Thread(() -> {
                long t = Net.serverTime();
                js("clock", obj("server", t, "local", System.currentTimeMillis()).toString());
            }).start();
        }

        @JavascriptInterface
        public void health(String arg) {
            if (hcBusy) return; // 앞에 물어본 것이 아직 안 끝났다
            hcBusy = true;
            JSONObject o = parse(arg);
            new Thread(() -> {
                String r = Health.read(a, o).toString();
                hcBusy = false;
                js("health", r);
            }).start();
        }

        @JavascriptInterface
        public String stepDays() {
            return Steps.days(a);
        }

        /** 지금 걸음 센서 값을 적고 'steps'로 하루 걸음을 다시 보낸다. */
        @JavascriptInterface
        public void sampleSteps() {
            runOnUiThread(() -> Steps.sample(a, () -> js("steps", Steps.days(a))));
        }

        @JavascriptInterface
        public void setAlarms(String json) {
            Reminders.set(a, json);
        }

        @JavascriptInterface
        public void testNotif() {
            Reminders.pop(a, 90, "알림이 잘 와요", "정한 시간에 이렇게 알려 드려요.", "home");
        }

        @JavascriptInterface
        public void vibrate(int ms) {
            WalkService.buzz(a, Math.max(10, Math.min(800, ms)));
        }

        @JavascriptInterface
        public void keepScreen(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** 위아래 시스템 막대 색을 화면에 맞춘다. dark = 아이콘을 어둡게 */
        @JavascriptInterface
        public void bars(String top, String bottom, boolean dark) {
            runOnUiThread(() -> {
                try {
                    getWindow().setStatusBarColor(Color.parseColor(top));
                    getWindow().setNavigationBarColor(Color.parseColor(bottom));
                    View d = getWindow().getDecorView();
                    int f = d.getSystemUiVisibility(), light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    d.setSystemUiVisibility(dark ? f | light : f & ~light);
                } catch (Exception ignored) {
                    // 색 이름이 잘못되면 그대로 둔다
                }
            });
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = getSystemService(ClipboardManager.class);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("나갔다와", text));
            });
        }

        @JavascriptInterface
        public void shareText(String text) {
            runOnUiThread(() -> shareTextOut(text));
        }

        @JavascriptInterface
        public void shareFile(String text, String name) {
            runOnUiThread(() -> shareBytes(text.getBytes(StandardCharsets.UTF_8), name, null));
        }

        /** 그림(data:image/...;base64,...)과 글을 함께 보낸다. */
        @JavascriptInterface
        public void shareImage(String dataUrl, String name, String text) {
            int p = dataUrl == null ? -1 : dataUrl.indexOf("base64,");
            if (p < 0) {
                js("shared", "fail");
                return;
            }
            final byte[] b = Base64.decode(dataUrl.substring(p + 7), Base64.DEFAULT);
            runOnUiThread(() -> shareBytes(b, name, text));
        }

        @JavascriptInterface
        public void exportFile(String text, String name) {
            runOnUiThread(() -> export(text, name));
        }

        @JavascriptInterface
        public void pickFile() {
            runOnUiThread(MainActivity.this::pick);
        }

        @JavascriptInterface
        public String takePickedText() {
            String t = pickedText;
            pickedText = null;
            return t == null ? "" : t;
        }

        @JavascriptInterface
        public void updateCheck() {
            checkUpdate();
        }

        @JavascriptInterface
        public void updateGet() {
            downloadUpdate();
        }

        @JavascriptInterface
        public void updateInstall() {
            runOnUiThread(MainActivity.this::install);
        }
    }
}
