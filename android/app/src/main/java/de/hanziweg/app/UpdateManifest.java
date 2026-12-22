package de.hanziweg.app;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Unterschriebene Update-Liste eines Releases (update.json, erzeugt von scripts/SignUpdate.java).
 * Dasselbe Format prüft am Desktop desktop/src-tauri/src/updater.rs.
 */
final class UpdateManifest {

    /** Fehler mit einer Meldung, die so angezeigt werden kann */
    static final class UpdateException extends Exception {

        UpdateException(String message) {
            super(message);
        }
    }

    interface Progress {
        void at(long done);
    }

    final String version;
    final int build;
    final String file;
    final long size;
    final String sha256;

    private UpdateManifest(JSONObject payload) throws JSONException {
        version = payload.getString("version");
        build = payload.getInt("build");
        JSONObject apk = payload.getJSONObject("files").getJSONObject("android");
        file = apk.getString("file");
        size = apk.getLong("size");
        sha256 = apk.getString("sha256");
    }

    static UpdateManifest parse(String raw, PublicKey key) throws UpdateException {
        try {
            JSONObject envelope = new JSONObject(raw);
            String payload = envelope.getString("payload");
            Signature s = Signature.getInstance("SHA256withRSA");
            s.initVerify(key);
            s.update(payload.getBytes(StandardCharsets.UTF_8));
            if (!s.verify(unhex(envelope.getString("sig")))) throw new GeneralSecurityException();
            JSONObject content = new JSONObject(payload);
            UpdateManifest m = new UpdateManifest(content);
            boolean ok =
                "de.hanziweg.app".equals(content.getString("app")) && m.version.matches("[0-9.]+") && m.file.matches("[A-Za-z0-9_-][A-Za-z0-9._-]*");
            if (!ok) throw new UpdateException("Die Update-Liste ist beschädigt.");
            return m;
        } catch (GeneralSecurityException e) {
            throw new UpdateException("Die Signatur der Update-Liste stimmt nicht. Es wurde nichts geladen.");
        } catch (JSONException | IllegalArgumentException e) {
            throw new UpdateException("Die Update-Liste ist beschädigt.");
        }
    }

    /** Liest bis zum Ende, schreibt nach out (oder nirgendwohin bei null) und vergleicht Größe und Prüfsumme */
    void copyChecked(InputStream in, OutputStream out, Progress progress) throws IOException, UpdateException {
        MessageDigest md;
        try {
            md = MessageDigest.getInstance("SHA-256");
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
        byte[] buf = new byte[1 << 16];
        long done = 0;
        for (int n; done <= size && (n = in.read(buf)) > 0; ) {
            done += n;
            md.update(buf, 0, n);
            if (out != null) out.write(buf, 0, n);
            if (progress != null) progress.at(done);
        }
        if (done != size || !MessageDigest.isEqual(md.digest(), unhex(sha256))) {
            throw new UpdateException("Die Prüfsumme stimmt nicht. Die Datei wurde verworfen.");
        }
    }

    private static byte[] unhex(String s) {
        if (s.length() % 2 != 0) throw new IllegalArgumentException();
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(s.substring(2 * i, 2 * i + 2), 16);
        return out;
    }
}
