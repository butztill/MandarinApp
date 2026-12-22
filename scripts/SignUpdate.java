import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.cert.Certificate;
import java.security.interfaces.RSAPublicKey;
import java.util.*;

/**
 * Erzeugt die unterschriebene Update-Liste (update.json) für ein Release:
 *
 *   java scripts/SignUpdate.java <Build-Nummer> <Ordner mit allen Dateien> <Ziel update.json> <öffentlicher Schlüssel>
 *
 * Unterschrieben wird mit dem Signierschlüssel der Android-App, aus denselben Umgebungsvariablen wie beim
 * APK-Bau (ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD).
 * Der öffentliche Schlüssel (desktop/src-tauri/update-key.der) muss dazu passen, sonst bricht das Programm ab:
 * Die installierten Apps würden das Update sonst ablehnen.
 */
public class SignUpdate {
    /** Dateiname im Release → Paketart in update.json (%s = Build-Nummer) */
    private static final String[][] FILES = {
        {"android", "HanziWeg-1.%s.apk"},
        {"arch", "hanzi-weg-1.%s.0-1-x86_64.pkg.tar.zst"},
        {"arch-kompakt", "hanzi-weg-kompakt-1.%s.0-1-x86_64.pkg.tar.zst"},
        {"appimage", "HanziWeg-1.%s-x86_64.AppImage"},
        {"appimage-kompakt", "HanziWeg-1.%s-kompakt-x86_64.AppImage"},
        {"windows", "HanziWeg-Setup-1.%s.exe"},
        {"windows-kompakt", "HanziWeg-Setup-1.%s-kompakt.exe"},
        {"portable", "HanziWeg-1.%s-Windows-portable.zip"},
        {"portable-kompakt", "HanziWeg-1.%s-kompakt-Windows-portable.zip"},
    };

    public static void main(String[] a) throws Exception {
        int build = Integer.parseInt(a[0]);
        Path dir = Paths.get(a[1]);

        StringBuilder files = new StringBuilder();
        for (String[] f : FILES) {
            Path p = dir.resolve(String.format(f[1], build));
            if (!Files.isRegularFile(p)) throw new IllegalStateException("Datei fehlt im Release: " + p);
            if (files.length() > 0) files.append(',');
            files.append(String.format("\"%s\":{\"file\":\"%s\",\"size\":%d,\"sha256\":\"%s\"}", f[0], p.getFileName(), Files.size(p), sha256(p)));
        }
        String payload = String.format("{\"app\":\"de.hanziweg.app\",\"version\":\"1.%d\",\"build\":%d,\"files\":{%s}}", build, build, files);

        String storePw = System.getenv("ANDROID_KEYSTORE_PASSWORD");
        String keyPw = env("ANDROID_KEY_PASSWORD", storePw);
        String alias = env("ANDROID_KEY_ALIAS", "hanziweg");
        KeyStore ks = KeyStore.getInstance(new File(System.getenv("ANDROID_KEYSTORE_PATH")), storePw.toCharArray());
        PrivateKey key = (PrivateKey) ks.getKey(alias, keyPw.toCharArray());
        Certificate cert = ks.getCertificate(alias);
        if (key == null || cert == null) throw new IllegalStateException("Schlüssel nicht im Keystore: " + alias);
        if (!Arrays.equals(pkcs1((RSAPublicKey) cert.getPublicKey()), Files.readAllBytes(Paths.get(a[3]))))
            throw new IllegalStateException(a[3] + " passt nicht zum Signierschlüssel");

        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        Signature s = Signature.getInstance("SHA256withRSA");
        s.initSign(key);
        s.update(bytes);
        String sig = HexFormat.of().formatHex(s.sign());
        Files.writeString(Paths.get(a[2]), "{\"payload\":\"" + payload.replace("\"", "\\\"") + "\",\"sig\":\"" + sig + "\"}\n");
        System.out.println(payload);
    }

    private static String env(String name, String fallback) {
        String v = System.getenv(name);
        return v == null || v.isEmpty() ? fallback : v;
    }

    private static String sha256(Path p) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = Files.newInputStream(p)) {
            byte[] buf = new byte[1 << 17];
            for (int n; (n = in.read(buf)) > 0; ) md.update(buf, 0, n);
        }
        return HexFormat.of().formatHex(md.digest());
    }

    /** RSAPublicKey nach PKCS#1: die letzten Bytes des X.509-Formats, dessen Vorspann bei RSA fest 24 Byte lang ist */
    private static byte[] pkcs1(RSAPublicKey k) {
        byte[] x509 = k.getEncoded();
        return Arrays.copyOfRange(x509, 24, x509.length);
    }
}
