package kr.nagatda.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.util.Base64;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.regex.Pattern;

/** 찍은 사진을 줄여서 폰 안에 두고, 어제 사진과 견줄 수 있게 '지문'을 만든다. */
final class Photos {
    private static final Pattern NAME = Pattern.compile("^\\d{8}-\\d{6}\\.jpg$");
    private static final int BIG = 1280, SMALL = 320;

    private Photos() {
    }

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "photos");
        d.mkdirs();
        return d;
    }

    static JSONObject take(Context c, File rawFile, long launchedAt) throws Exception {
        if (!rawFile.exists() || rawFile.length() < 1000) throw new Exception("empty");
        long now = System.currentTimeMillis();
        JSONObject o = new JSONObject();
        o.put("sha", sha(rawFile));
        int turn = 0;
        String exif = "none";
        try {
            ExifInterface ex = new ExifInterface(rawFile.getAbsolutePath());
            switch (ex.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
                case 3: turn = 180; break;
                case 6: turn = 90; break;
                case 8: turn = 270; break;
                default: break;
            }
            String when = ex.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL);
            if (when == null) when = ex.getAttribute(ExifInterface.TAG_DATETIME);
            if (when != null) {
                Date d = new SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US).parse(when);
                if (d != null) exif = when(d.getTime(), launchedAt, now);
            }
        } catch (Exception ignored) {
            // 날짜 정보가 없는 사진
        }
        o.put("exif", exif);
        BitmapFactory.Options b = new BitmapFactory.Options();
        b.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(rawFile.getAbsolutePath(), b);
        int side = Math.max(b.outWidth, b.outHeight);
        if (side <= 0) throw new Exception("not image");
        BitmapFactory.Options r = new BitmapFactory.Options();
        r.inSampleSize = 1;
        while (side / (r.inSampleSize * 2) >= BIG) r.inSampleSize *= 2;
        Bitmap bm = BitmapFactory.decodeFile(rawFile.getAbsolutePath(), r);
        if (bm == null) throw new Exception("decode");
        double k = Math.min(1.0, BIG / (double) Math.max(bm.getWidth(), bm.getHeight()));
        Matrix m = new Matrix();
        m.postScale((float) k, (float) k);
        m.postRotate(turn);
        Bitmap big = Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), m, true);
        String name = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date(now)) + ".jpg";
        write(big, new File(dir(c), name), 82);
        double s = SMALL / (double) Math.max(big.getWidth(), big.getHeight());
        Bitmap small = Bitmap.createScaledBitmap(big, Math.max(1, (int) (big.getWidth() * s)), Math.max(1, (int) (big.getHeight() * s)), true);
        write(small, new File(dir(c), "t-" + name), 76);
        double[] sd = new double[1];
        o.put("dh", dhash(small, sd));
        o.put("sd", Math.round(sd[0] * 10) / 10.0);
        o.put("name", name);
        o.put("t", now);
        o.put("w", big.getWidth());
        o.put("h", big.getHeight());
        rawFile.delete();
        return o;
    }

    /**
     * 사진 속 시각을 본다. 카메라를 연 때부터 지금까지면 ok(앞뒤 2분은 봐준다).
     * 카메라마다 시간대를 다르게 적기도 해서, 시간대만큼 딱 떨어지게 어긋난 것도 ok로 친다. 하루 넘게 다르면 off, 그 밖에는 odd.
     */
    static String when(long t, long launchedAt, long now) {
        final long slack = 120000, half = 30 * 60000L;
        if (t >= launchedAt - slack && t <= now + slack) return "ok";
        long d = t - now;
        if (Math.abs(d) > 26 * 3600000L) return "off";
        long r = Math.abs(d) % half;
        long open = Math.max(0, now - launchedAt) + slack;
        return Math.abs(d) <= 15 * 3600000L && (r <= open || half - r <= open) ? "ok" : "odd";
    }

    private static void write(Bitmap b, File f, int q) throws Exception {
        try (FileOutputStream out = new FileOutputStream(f)) {
            b.compress(Bitmap.CompressFormat.JPEG, q, out);
        }
    }

    private static String sha(File f) throws Exception {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) d.update(buf, 0, n);
        }
        StringBuilder s = new StringBuilder();
        byte[] h = d.digest();
        for (int i = 0; i < 12; i++) s.append(String.format(Locale.US, "%02x", h[i]));
        return s.toString();
    }

    /** 사진을 가로 9칸, 세로 8칸으로 뭉개고 옆 칸보다 밝은지를 0과 1로 적는다(64자리). 비슷한 사진은 값도 비슷하다. */
    static String dhash(Bitmap b, double[] sdOut) {
        int w = b.getWidth(), h = b.getHeight();
        int[] px = new int[w * h];
        b.getPixels(px, 0, w, 0, 0, w, h);
        double[] sum = new double[72];
        int[] cnt = new int[72];
        double all = 0, sq = 0;
        for (int y = 0; y < h; y++) {
            int cy = Math.min(7, y * 8 / h);
            for (int x = 0; x < w; x++) {
                int p = px[y * w + x];
                double g = 0.299 * ((p >> 16) & 255) + 0.587 * ((p >> 8) & 255) + 0.114 * (p & 255);
                int i = cy * 9 + Math.min(8, x * 9 / w);
                sum[i] += g;
                cnt[i]++;
                all += g;
                sq += g * g;
            }
        }
        double n = Math.max(1, px.length), mean = all / n;
        sdOut[0] = Math.sqrt(Math.max(0, sq / n - mean * mean));
        StringBuilder out = new StringBuilder();
        int nib = 0, k = 0;
        for (int y = 0; y < 8; y++) {
            for (int x = 0; x < 8; x++) {
                double a = sum[y * 9 + x] / Math.max(1, cnt[y * 9 + x]), c = sum[y * 9 + x + 1] / Math.max(1, cnt[y * 9 + x + 1]);
                nib = (nib << 1) | (a > c ? 1 : 0);
                if (++k % 4 == 0) {
                    out.append(Integer.toHexString(nib));
                    nib = 0;
                }
            }
        }
        return out.toString();
    }

    /** 화면에 보여 줄 사진. 앱 안에서만 쓴다. */
    static String dataUrl(Context c, String name, boolean thumb) {
        if (name == null || !NAME.matcher(name).matches()) return "";
        File f = new File(dir(c), (thumb ? "t-" : "") + name);
        if (!f.exists()) return "";
        try (InputStream in = new FileInputStream(f)) {
            return "data:image/jpeg;base64," + Base64.encodeToString(Storage.readBytes(in, 6 * 1024 * 1024), Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    static void delete(Context c, String name) {
        if (name == null || !NAME.matcher(name).matches()) return;
        new File(dir(c), name).delete();
        new File(dir(c), "t-" + name).delete();
    }

    /** 400일 넘은 큰 사진은 지우고 작은 사진만 남긴다. */
    static void tidy(Context c) {
        File[] fs = dir(c).listFiles();
        if (fs == null) return;
        long old = System.currentTimeMillis() - 400L * 86400000L;
        for (File f : fs) if (!f.getName().startsWith("t-") && f.lastModified() < old) f.delete();
    }
}
