package de.hanziweg.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import de.hanziweg.app.UpdateManifest.UpdateException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Updater für die Android-App: sucht nach einer neuen Version und lädt sie erst auf Knopfdruck. Die APK muss in der
 * unterschriebenen Update-Liste stehen und ihre Prüfsumme stimmen. Installieren tut Android selbst, mit eigener
 * Rückfrage; dabei prüft das System noch einmal, dass die APK denselben Signierschlüssel hat wie die installierte App.
 */
@CapacitorPlugin(name = "HanziUpdate")
public class UpdatePlugin extends Plugin {

    private static final String RELEASES = "https://github.com/butztill/MandarinApp/releases";

    private interface Task {
        JSObject run() throws Exception;
    }

    /** Eigener Faden, damit ein langer Download die anderen Plugins (Sprachausgabe) nicht aufhält */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    /** geladen und geprüft, wartet auf „Installieren“ */
    private UpdateManifest ready;

    @PluginMethod
    public void info(PluginCall call) {
        run(call, () -> {
            int build = currentBuild();
            return new JSObject().put("build", build).put("version", "1." + build).put("target", "android");
        });
    }

    @PluginMethod
    public void check(PluginCall call) {
        run(call, () -> {
            UpdateManifest m = newer();
            JSObject res = new JSObject();
            if (m == null) {
                // Schon aktuell: die APK vom letzten Update wird nicht mehr gebraucht
                deleteAll(dir());
                return res;
            }
            return res.put("update", describe(m));
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        run(call, () -> {
            // Die Liste hier noch einmal holen und prüfen, statt sich auf die Oberfläche zu verlassen
            UpdateManifest m = newer();
            if (m == null) throw new UpdateException("Du hast schon die neueste Version.");
            File apk = new File(dir(), m.file);
            // Android beendet die App manchmal, wenn man ihr das Installieren erlaubt: dann nicht noch einmal laden
            if (!isIntact(m, apk)) {
                deleteAll(dir());
                fetch(m, apk);
            }
            ready = m;
            return describe(m);
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        run(call, () -> {
            File apk = ready == null ? null : new File(dir(), ready.file);
            if (apk == null || !isIntact(ready, apk)) throw new UpdateException("Die geladene Datei fehlt. Bitte noch einmal laden.");
            Context ctx = getContext();
            if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
                Uri self = Uri.parse("package:" + ctx.getPackageName());
                getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, self));
                return new JSObject().put("needsPermission", true);
            }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);
            return new JSObject();
        });
    }

    private void run(PluginCall call, Task task) {
        worker.execute(() -> {
            try {
                call.resolve(task.run());
            } catch (UpdateException e) {
                call.reject(e.getMessage());
            } catch (IOException e) {
                call.reject("Keine Verbindung zu GitHub.");
            } catch (Exception e) {
                call.reject("Update fehlgeschlagen: " + e.getMessage());
            }
        });
    }

    private static JSObject describe(UpdateManifest m) {
        return new JSObject().put("build", m.build).put("version", m.version).put("size", m.size);
    }

    /** Neueste Liste, falls sie neuer ist als die installierte Version; sonst null */
    private UpdateManifest newer() throws Exception {
        HttpURLConnection con = open(RELEASES + "/latest/download/update.json");
        try {
            // Release ohne Update-Liste
            if (con.getResponseCode() == 404) return null;
            requireOk(con);
            ByteArrayOutputStream raw = new ByteArrayOutputStream();
            try (InputStream in = con.getInputStream()) {
                byte[] buf = new byte[8192];
                for (int n; raw.size() < 256 * 1024 && (n = in.read(buf)) > 0; ) raw.write(buf, 0, n);
            }
            UpdateManifest m = UpdateManifest.parse(raw.toString("UTF-8"), ownKey());
            int current = currentBuild();
            return current > 0 && m.build > current ? m : null;
        } finally {
            con.disconnect();
        }
    }

    private void fetch(UpdateManifest m, File apk) throws IOException, UpdateException {
        HttpURLConnection con = open(RELEASES + "/download/v" + m.version + "/" + m.file);
        try {
            requireOk(con);
            int[] last = { 0 };
            try (InputStream in = con.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                m.copyChecked(in, out, (done) -> {
                    int percent = (int) ((done * 100) / Math.max(1, m.size));
                    if (percent == last[0]) return;
                    last[0] = percent;
                    notifyListeners("progress", new JSObject().put("share", percent / 100.0));
                });
            }
        } catch (IOException | UpdateException e) {
            deleteAll(dir());
            throw e;
        } finally {
            con.disconnect();
        }
    }

    private static boolean isIntact(UpdateManifest m, File apk) throws IOException {
        if (!apk.isFile()) return false;
        try (InputStream in = new FileInputStream(apk)) {
            m.copyChecked(in, null, null);
            return true;
        } catch (UpdateException e) {
            return false;
        }
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        return con;
    }

    private static void requireOk(HttpURLConnection con) throws IOException, UpdateException {
        int code = con.getResponseCode();
        if (code != 200) throw new UpdateException("GitHub antwortet mit Fehler " + code + ".");
    }

    private File dir() {
        File dir = new File(getContext().getCacheDir(), "update");
        dir.mkdirs();
        return dir;
    }

    private static void deleteAll(File dir) {
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) f.delete();
    }

    /** Build-Nummer aus der Version 1.<Nummer>; 0 bei selbst gebauten Versionen */
    private int currentBuild() throws PackageManager.NameNotFoundException {
        String name = packageInfo(0).versionName;
        return Integer.parseInt(name.substring(name.indexOf('.') + 1));
    }

    /** Öffentlicher Schlüssel aus dem Zertifikat, mit dem diese App signiert ist */
    @SuppressWarnings("deprecation")
    private PublicKey ownKey() throws Exception {
        Signature[] certs = Build.VERSION.SDK_INT >= 28
            ? packageInfo(PackageManager.GET_SIGNING_CERTIFICATES).signingInfo.getApkContentsSigners()
            : packageInfo(PackageManager.GET_SIGNATURES).signatures;
        InputStream der = new ByteArrayInputStream(certs[0].toByteArray());
        return CertificateFactory.getInstance("X.509").generateCertificate(der).getPublicKey();
    }

    private PackageInfo packageInfo(int flags) throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), flags);
    }
}
