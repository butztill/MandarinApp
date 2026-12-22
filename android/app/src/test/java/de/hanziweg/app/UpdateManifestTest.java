package de.hanziweg.app;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.util.Arrays;
import org.junit.Test;

/** Dieselbe Beispiel-Liste prüft auch der Desktop-Updater (tests/fixtures/update) */
public class UpdateManifestTest {

    private static final Path DIR = Paths.get("../../tests/fixtures/update");

    private static String signed() throws Exception {
        return new String(Files.readAllBytes(DIR.resolve("update.json")), StandardCharsets.UTF_8);
    }

    /** PKCS#1 mit 2048 Bit: Modulus ab Byte 9 (256 Byte), danach der Exponent */
    private static PublicKey key() throws Exception {
        byte[] der = Files.readAllBytes(DIR.resolve("key.der"));
        BigInteger modulus = new BigInteger(1, Arrays.copyOfRange(der, 9, 265));
        BigInteger exponent = new BigInteger(1, Arrays.copyOfRange(der, 267, der.length));
        return KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(modulus, exponent));
    }

    private static void assertRejected(String raw, PublicKey key) {
        assertThrows(UpdateManifest.UpdateException.class, () -> UpdateManifest.parse(raw, key));
    }

    @Test
    public void echteSignaturGilt() throws Exception {
        UpdateManifest m = UpdateManifest.parse(signed(), key());
        assertEquals(99, m.build);
        assertEquals("1.99", m.version);
        assertEquals("HanziWeg-1.99.apk", m.file);
    }

    @Test
    public void veraenderteListeFaelltDurch() throws Exception {
        assertRejected(signed().replace("1.99", "1.98"), key());
        assertRejected(signed(), KeyPairGenerator.getInstance("RSA").generateKeyPair().getPublic());
        assertRejected("{}", key());
        assertRejected("kein JSON", key());
    }

    @Test
    public void pruefsumme() throws Exception {
        UpdateManifest m = UpdateManifest.parse(signed(), key());
        byte[] apk = "Test HanziWeg-1.99.apk\n".getBytes(StandardCharsets.UTF_8);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        m.copyChecked(new ByteArrayInputStream(apk), out, null);
        assertArrayEquals(apk, out.toByteArray());
        for (byte[] wrong : new byte[][] { "Test HanziWeg-1.98.apk\n".getBytes(), Arrays.copyOf(apk, 10), Arrays.copyOf(apk, 40), {} }) {
            assertThrows(UpdateManifest.UpdateException.class, () -> m.copyChecked(new ByteArrayInputStream(wrong), null, null));
        }
    }
}
