package dev.mobilecodex.app;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

/** Exercises the pre-allocation size guard without requiring an Android Keystore provider. */
public class SecretVaultTest {
    @Test public void oversizedCiphertextIsRejectedByFileSizeGuardBeforeRead() throws Exception {
        Path root = Files.createTempDirectory("secret-vault-size-guard-");
        try {
            SecretVault vault = new SecretVault(root.toFile());
            String reference = "a".repeat(64);
            Path stored = root.resolve("secure-secrets").resolve(reference + ".bin");
            // MAX_ENCODED_BYTES = 2 + 12-byte IV + 16-byte GCM tag + 1 MiB.
            Files.write(stored, new byte[1024 * 1024 + 31]);
            try {
                vault.get(reference);
                fail("oversized ciphertext must be rejected");
            } catch (IOException expected) {
                assertEquals("Stored secret size is invalid", expected.getMessage());
            }
        } finally {
            try (var paths = Files.walk(root)) {
                paths.sorted(Comparator.reverseOrder()).map(Path::toFile).forEach(File::delete);
            }
        }
    }
}
