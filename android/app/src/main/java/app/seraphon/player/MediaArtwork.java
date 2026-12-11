package app.seraphon.player;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.URL;

import javax.net.ssl.HttpsURLConnection;

final class MediaArtwork {
    private static final int MAX_BYTES = 2 * 1024 * 1024;

    static Bitmap load(Context context, String source) {
        try {
            byte[] bytes;
            if (source.startsWith("data:image/") && source.length() <= MAX_BYTES * 4 / 3) {
                int comma = source.indexOf(',');
                if (comma < 0 || !source.substring(0, comma).endsWith(";base64")) return null;
                bytes = Base64.decode(source.substring(comma + 1), Base64.DEFAULT);
            } else {
                URI url = new URI(source);
                String path = url.getPath();
                if (path != null && path.matches("/art/[a-zA-Z0-9_.-]+") &&
                    (url.getScheme() == null || "localhost".equals(url.getHost()))) {
                    try (InputStream input = context.getAssets().open("public" + path)) { bytes = read(input); }
                } else {
                    bytes = download(url);
                }
            }
            if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES) return null;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            if (options.outHeight <= 0 || options.outWidth <= 0) return null;
            options.inJustDecodeBounds = false;
            options.inSampleSize = 1;
            while (Math.max(options.outWidth, options.outHeight) / options.inSampleSize > 512) options.inSampleSize *= 2;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        } catch (Exception ignored) { return null; }
    }

    private static byte[] download(URI url) throws Exception {
        for (int redirect = 0; redirect <= 2; redirect++) {
            if (!"https".equalsIgnoreCase(url.getScheme()) || url.getHost() == null || url.getUserInfo() != null ||
                (url.getPort() != -1 && url.getPort() != 443)) return null;
            for (InetAddress address : InetAddress.getAllByName(url.getHost())) {
                if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() ||
                    address.isSiteLocalAddress() || address.isMulticastAddress()) return null;
                byte[] addressBytes = address.getAddress();
                if (addressBytes.length == 16 && (addressBytes[0] & 0xfe) == 0xfc) return null;
            }
            HttpsURLConnection connection = (HttpsURLConnection) new URL(url.toASCIIString()).openConnection();
            connection.setConnectTimeout(3500);
            connection.setReadTimeout(3500);
            connection.setInstanceFollowRedirects(false);
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String target = connection.getHeaderField("Location");
                    if (target == null) return null;
                    url = url.resolve(target);
                    continue;
                }
                String type = connection.getContentType();
                if (status != 200 || type == null || !type.startsWith("image/") || connection.getContentLength() > MAX_BYTES) return null;
                try (InputStream input = connection.getInputStream()) { return read(input); }
            } finally { connection.disconnect(); }
        }
        return null;
    }

    private static byte[] read(InputStream input) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] block = new byte[8192];
        for (int count; (count = input.read(block)) != -1;) {
            if (bytes.size() + count > MAX_BYTES || Thread.currentThread().isInterrupted()) return null;
            bytes.write(block, 0, count);
        }
        return bytes.toByteArray();
    }

    private MediaArtwork() {}
}
