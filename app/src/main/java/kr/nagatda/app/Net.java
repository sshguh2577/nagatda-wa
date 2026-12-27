package kr.nagatda.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** 날씨와 새 버전, 인터넷 시각을 받을 때만 쓴다. 기록은 보내지 않는다. */
final class Net {
    private Net() {
    }

    static HttpURLConnection open(String url, int readMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(readMs);
        c.setRequestProperty("Cache-Control", "no-cache");
        c.setInstanceFollowRedirects(true);
        return c;
    }

    static String text(String url, int max) throws IOException {
        HttpURLConnection c = open(url, 15000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    bo.write(buf, 0, n);
                    if (bo.size() > max) throw new IOException("too large");
                }
                return new String(bo.toByteArray(), StandardCharsets.UTF_8).trim();
            }
        } finally {
            c.disconnect();
        }
    }

    /** 인터넷 시각(밀리초). 못 받으면 0. 폰 시계를 바꿔 출석하는 것을 막는 데 쓴다. */
    static long serverTime() {
        String[] urls = {"https://www.google.com/generate_204", "https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0"};
        for (String u : urls) {
            HttpURLConnection c = null;
            try {
                c = open(u, 8000);
                c.setRequestMethod("HEAD");
                c.getResponseCode();
                long d = c.getHeaderFieldDate("Date", 0);
                if (d > 0) return d;
            } catch (Exception ignored) {
                // 다음 주소로
            } finally {
                if (c != null) c.disconnect();
            }
        }
        return 0;
    }
}
