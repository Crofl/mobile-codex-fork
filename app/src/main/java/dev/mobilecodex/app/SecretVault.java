package dev.mobilecodex.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * App-private credential vault for OAuth account tokens and model-provider API keys.
 * The AES key never leaves Android Keystore; files contain only AES-GCM ciphertext.
 */
final class SecretVault {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "mobile-codex-account-secrets-v1";
    private static final int VERSION = 1;
    private static final int IV_LENGTH = 12;
    private static final int MAX_VALUE_BYTES = 1024 * 1024;
    private static final int MAX_ENCODED_BYTES = 2 + IV_LENGTH + 16 + MAX_VALUE_BYTES;
    private final File directory;

    SecretVault(File filesDir) throws IOException {
        directory = new File(filesDir, "secure-secrets");
        Files.createDirectories(directory.toPath());
        directory.setReadable(false, false); directory.setWritable(false, false); directory.setExecutable(false, false);
        directory.setReadable(true, true); directory.setWritable(true, true); directory.setExecutable(true, true);
        if (!Files.isDirectory(directory.toPath(), LinkOption.NOFOLLOW_LINKS))
            throw new IOException("Secret storage directory is invalid");
    }

    synchronized String put(String name, String value) throws IOException {
        if (name == null || name.isBlank() || name.length() > 160 || value == null)
            throw new IOException("Invalid secret value");
        byte[] plaintext = value.getBytes(StandardCharsets.UTF_8);
        if (plaintext.length == 0 || plaintext.length > MAX_VALUE_BYTES)
            throw new IOException("Secret value size is invalid");
        String reference = reference(name);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            cipher.updateAAD(reference.getBytes(StandardCharsets.UTF_8));
            byte[] encrypted = cipher.doFinal(plaintext);
            byte[] iv = cipher.getIV();
            if (iv == null || iv.length != IV_LENGTH) throw new GeneralSecurityException("Unexpected AES-GCM IV");
            byte[] output = new byte[2 + iv.length + encrypted.length];
            output[0] = VERSION;
            output[1] = (byte) iv.length;
            System.arraycopy(iv, 0, output, 2, iv.length);
            System.arraycopy(encrypted, 0, output, 2 + iv.length, encrypted.length);
            writeAtomic(file(reference), output);
            Arrays.fill(plaintext, (byte) 0);
            return reference;
        } catch (GeneralSecurityException error) {
            throw new IOException("Could not encrypt model-provider secret", error);
        } finally {
            Arrays.fill(plaintext, (byte) 0);
        }
    }

    synchronized String get(String reference) throws IOException {
        File source = file(reference);
        if (!source.isFile()) return null;
        // Bound the read before allocating memory for a possibly corrupted vault file.
        if (Files.size(source.toPath()) > MAX_ENCODED_BYTES)
            throw new IOException("Stored secret size is invalid");
        byte[] encoded = Files.readAllBytes(source.toPath());
        if (encoded.length < 2 + IV_LENGTH + 16 || encoded.length > MAX_ENCODED_BYTES
                || encoded[0] != VERSION || (encoded[1] & 0xff) != IV_LENGTH)
            throw new IOException("Stored secret format is invalid");
        byte[] iv = Arrays.copyOfRange(encoded, 2, 2 + IV_LENGTH);
        byte[] ciphertext = Arrays.copyOfRange(encoded, 2 + IV_LENGTH, encoded.length);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            cipher.updateAAD(reference.getBytes(StandardCharsets.UTF_8));
            byte[] plaintext = cipher.doFinal(ciphertext);
            try { return new String(plaintext, StandardCharsets.UTF_8); }
            finally { Arrays.fill(plaintext, (byte) 0); }
        } catch (GeneralSecurityException error) {
            throw new IOException("Could not decrypt model-provider secret", error);
        } finally {
            Arrays.fill(encoded, (byte) 0);
            Arrays.fill(ciphertext, (byte) 0);
            Arrays.fill(iv, (byte) 0);
        }
    }

    synchronized boolean contains(String reference) throws IOException {
        return file(reference).isFile();
    }

    synchronized void delete(String reference) throws IOException {
        Files.deleteIfExists(file(reference).toPath());
    }

    private File file(String reference) throws IOException {
        if (reference == null || !reference.matches("[a-f0-9]{64}"))
            throw new IOException("Invalid secret reference");
        return new File(directory, reference + ".bin");
    }

    private static String reference(String name) throws IOException {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(name.getBytes(StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder(64);
            for (byte value : digest) result.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
            Arrays.fill(digest, (byte) 0);
            return result.toString();
        } catch (GeneralSecurityException error) {
            throw new IOException("Could not derive secret reference", error);
        }
    }

    private SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        java.security.Key existing = store.getKey(KEY_ALIAS, null);
        if (existing instanceof SecretKey secret) return secret;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }

    private static void writeAtomic(File target, byte[] data) throws IOException {
        File temporary = new File(target.getParentFile(), target.getName() + ".tmp");
        Files.write(temporary.toPath(), data);
        temporary.setReadable(false, false); temporary.setWritable(false, false);
        temporary.setReadable(true, true); temporary.setWritable(true, true);
        try {
            Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (java.nio.file.AtomicMoveNotSupportedException error) {
            Files.move(temporary.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING);
        } finally { Files.deleteIfExists(temporary.toPath()); }
    }
}
