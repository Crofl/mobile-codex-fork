package dev.mobilecodex.app;

import android.app.Application;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 29, application = Application.class)
public class AccountProfilesTest {
    private Context context;
    private File codexHome, auth, store;
    private final Map<String,String> secretValues = new HashMap<>();
    private final AccountProfiles.SecretStore secretStore = new AccountProfiles.SecretStore() {
        public String put(String name, String value) { String ref = UUID.randomUUID().toString().replace("-", ""); secretValues.put(ref, value); return ref; }
        public String get(String ref) { return secretValues.get(ref); }
        public boolean contains(String ref) { return secretValues.containsKey(ref); }
        public void delete(String ref) { secretValues.remove(ref); }
    };
    private AccountProfiles profiles() throws Exception { return new AccountProfiles(codexHome, context.getFilesDir(), secretStore); }

    @Before public void before() throws Exception {
        context = RuntimeEnvironment.getApplication(); codexHome = new File(context.getFilesDir(), ".codex");
        auth = new File(codexHome, "auth.json"); store = new File(context.getFilesDir(), "account-profiles");
        remove(store); secretValues.clear(); Files.deleteIfExists(auth.toPath()); codexHome.mkdirs();
    }
    @After public void after() throws Exception { remove(store); Files.deleteIfExists(auth.toPath()); }

    @Test public void profilesSwitchAtomicallyAndExposeNoTokens() throws Exception {
        writeAuth("one@example.test", "subject-one", "workspace-one", "secret-one");
        AccountProfiles profiles = profiles();
        JSONObject first = profiles.saveCurrent(new JSONObject().put("email", "one@example.test").put("planType", "pro"));
        String firstKey = first.getString("key");
        writeAuth("one@example.test", "subject-one", "workspace-one", "rotated-secret");
        assertEquals(firstKey, profiles.saveCurrent(new JSONObject().put("email", "one@example.test").put("planType", "pro")).getString("key"));

        writeAuth("two@example.test", "subject-two", "workspace-two", "secret-two");
        String secondKey = profiles.saveCurrent(new JSONObject().put("email", "two@example.test").put("planType", "plus")).getString("key");
        JSONArray listed = profiles.list(); assertEquals(2, listed.length());
        assertFalse(listed.toString().contains("secret-one")); assertFalse(listed.toString().contains("secret-two"));
        profiles.switchTo(firstKey);
        assertTrue(accessToken().endsWith(".rotated-secret"));
        assertEquals(firstKey, profiles.activeKey());
        assertEquals(secondKey, profiles.delete(secondKey).getString("key"));
        assertEquals(1, profiles.list().length());
    }

    @Test public void doesNotImposeFixedProfileCountLimit() throws Exception {
        AccountProfiles profiles = profiles();
        for (int i = 1; i <= 128; i++) {
            writeAuth("user" + i + "@example.test", "subject-" + i, "workspace-" + i, "secret-" + i);
            profiles.saveCurrent(new JSONObject().put("email", "user" + i + "@example.test"));
        }
        assertEquals(128, profiles.list().length());
        writeAuth("user129@example.test", "subject-129", "workspace-129", "secret-129");
        profiles.saveCurrent(new JSONObject().put("email", "user129@example.test"));
        assertEquals(129, profiles.list().length());
    }

    @Test public void activeProfileRestoresAfterInterruptedAddLogin() throws Exception {
        writeAuth("restore@example.test", "subject", "workspace", "secret");
        AccountProfiles profiles = profiles();
        String key = profiles.saveCurrent(new JSONObject().put("email", "restore@example.test")).getString("key");
        Files.delete(auth.toPath());
        AccountProfiles reopened = profiles();
        assertEquals(key, reopened.activeKey()); assertTrue(auth.isFile());
        assertTrue(accessToken().endsWith(".secret"));
    }

    @Test public void addLoginPreparationIsolatesAuthWithoutChangingActiveProfile() throws Exception {
        writeAuth("restore@example.test", "subject", "workspace", "secret");
        AccountProfiles profiles = profiles();
        String key = profiles.saveCurrent(new JSONObject().put("email", "restore@example.test")).getString("key");
        writeAuth("restore@example.test", "subject", "workspace", "rotated-secret");
        byte[] latest = Files.readAllBytes(auth.toPath());
        profiles.prepareAddLogin(new JSONObject().put("email", "restore@example.test"));
        assertTrue(auth.isFile());
        assertEquals(key, profiles.activeKey());
        assertTrue(profiles.hasPendingAddLogin());
        assertNotNull(profiles.pendingLoginHome());
        assertFalse(new File(profiles.pendingLoginHome(), "auth.json").isFile());
        AccountProfiles reopened = profiles();
        assertTrue(auth.isFile());
        assertEquals(key, reopened.activeKey());
        assertFalse(reopened.hasPendingAddLogin());
        assertArrayEquals(latest, Files.readAllBytes(auth.toPath()));
        File profileDir = new File(store, "profiles/" + key);
        assertFalse(new File(profileDir, "auth.json").exists());
        JSONObject savedMetadata = new JSONObject(new String(Files.readAllBytes(new File(profileDir, "profile.json").toPath()), StandardCharsets.UTF_8));
        assertArrayEquals(latest, secretStore.get(savedMetadata.getString("secretRef")).getBytes(StandardCharsets.UTF_8));
        assertFalse(new String(Files.readAllBytes(new File(profileDir, "profile.json").toPath()), StandardCharsets.UTF_8).contains("rotated-secret"));
    }

    @Test public void missingLiveAuthUsesTheMarkedSnapshotWithoutReidentifyingIt() throws Exception {
        AccountProfiles profiles = profiles();
        // An opaque saved login has no claims to match against a later account/read result.
        Files.write(auth.toPath(), new JSONObject().put("access_token", "opaque-test-value").toString().getBytes(StandardCharsets.UTF_8));
        String active = profiles.saveCurrent(new JSONObject()).getString("key");
        writeAuth("other@example.test", "other", "other-workspace", "other-secret");
        JSONObject otherAccount = new JSONObject().put("email", "other@example.test").put("planType", "pro");
        String other = profiles.saveCurrent(otherAccount).getString("key");
        profiles.switchTo(active);
        profiles.markNeedsLogin(active);
        File metadata = new File(store, "profiles/" + active + "/profile.json");
        JSONObject savedMetadata = new JSONObject(new String(Files.readAllBytes(metadata.toPath()), StandardCharsets.UTF_8));
        String activeRef = savedMetadata.getString("secretRef");
        JSONObject otherMetadata = new JSONObject(new String(Files.readAllBytes(new File(store, "profiles/" + other + "/profile.json").toPath()), StandardCharsets.UTF_8));
        String otherRef = otherMetadata.getString("secretRef");
        byte[] original = secretStore.get(activeRef).getBytes(StandardCharsets.UTF_8);
        byte[] otherOriginal = secretStore.get(otherRef).getBytes(StandardCharsets.UTF_8);
        byte[] marked = Files.readAllBytes(metadata.toPath());
        Files.delete(auth.toPath());

        assertEquals(active, profiles.prepareAddLogin(otherAccount).getString("key"));
        assertEquals(active, profiles.activeKey());
        assertFalse(new File(profiles.pendingLoginHome(), "auth.json").exists());
        profiles.restorePreparedAddLogin();
        assertFalse(profiles.hasPendingAddLogin());
        assertArrayEquals(marked, Files.readAllBytes(metadata.toPath()));
        assertArrayEquals(original, Files.readAllBytes(auth.toPath()));
        assertArrayEquals(original, secretStore.get(activeRef).getBytes(StandardCharsets.UTF_8));
        assertArrayEquals(otherOriginal, secretStore.get(otherRef).getBytes(StandardCharsets.UTF_8));
    }

    @Test public void unavailableActiveSnapshotNeverFallsBackToAnotherProfile() throws Exception {
        AccountProfiles profiles = profiles();
        writeAuth("other@example.test", "other", "one", "other-secret");
        String other = profiles.saveCurrent(new JSONObject()).getString("key");
        writeAuth("active@example.test", "active", "two", "active-secret");
        String active = profiles.saveCurrent(new JSONObject()).getString("key");
        JSONObject activeMetadata = new JSONObject(new String(Files.readAllBytes(new File(store, "profiles/" + active + "/profile.json").toPath()), StandardCharsets.UTF_8));
        JSONObject otherMetadata = new JSONObject(new String(Files.readAllBytes(new File(store, "profiles/" + other + "/profile.json").toPath()), StandardCharsets.UTF_8));
        String activeRef = activeMetadata.getString("secretRef"), otherRef = otherMetadata.getString("secretRef");
        byte[] otherOriginal = secretStore.get(otherRef).getBytes(StandardCharsets.UTF_8);
        Files.delete(auth.toPath());
        secretStore.delete(activeRef);
        assertThrows(java.io.IOException.class, () -> profiles.prepareAddLogin(new JSONObject()));
        assertFalse(auth.exists());
        assertFalse(profiles.hasPendingAddLogin());
        assertEquals(active, profiles.activeKey());
        assertArrayEquals(otherOriginal, secretStore.get(otherRef).getBytes(StandardCharsets.UTF_8));
    }

    @Test public void stagedSwitchDoesNotPublishUntilCommitAndRollbackRestoresLiveAuth() throws Exception {
        writeAuth("one@example.test", "subject-one", "workspace-one", "secret-one");
        AccountProfiles profiles = profiles();
        String first = profiles.saveCurrent(new JSONObject().put("email", "one@example.test")).getString("key");
        writeAuth("two@example.test", "subject-two", "workspace-two", "secret-two");
        String second = profiles.saveCurrent(new JSONObject().put("email", "two@example.test")).getString("key");
        profiles.switchTo(first);
        profiles.stageSwitch(second);
        assertEquals(first, profiles.activeKey());
        assertTrue(accessToken().endsWith(".secret-two"));
        profiles.rollbackStagedSwitch();
        assertEquals(first, profiles.activeKey());
        assertTrue(accessToken().endsWith(".secret-one"));
        profiles.stageSwitch(second); profiles.commitStagedSwitch(second);
        assertEquals(second, profiles.activeKey());
        assertTrue(accessToken().endsWith(".secret-two"));
    }

    @Test public void rejectsTraversalAndCurrentProfileDeletion() throws Exception {
        writeAuth("safe@example.test", "subject", "workspace", "secret");
        AccountProfiles profiles = profiles();
        String key = profiles.saveCurrent(new JSONObject().put("email", "safe@example.test")).getString("key");
        try { profiles.switchTo("../auth"); fail("traversal must fail"); } catch (java.io.IOException expected) { }
        try { profiles.delete(key); fail("active deletion must fail"); } catch (java.io.IOException expected) { assertTrue(expected.getMessage().contains("로그아웃")); }
    }

    @Test public void migratesLegacyPlaintextProfileIntoKeystoreReferenceAndRestoresActiveAuth() throws Exception {
        File directory = new File(store, "profiles/legacy-profile");
        assertTrue(directory.mkdirs());
        writeAuth("legacy@example.test", "legacy-subject", "legacy-account", "legacy-secret");
        byte[] legacy = Files.readAllBytes(auth.toPath());
        Files.write(new File(directory, "auth.json").toPath(), legacy);
        Files.delete(auth.toPath());
        Files.write(new File(directory, "profile.json").toPath(), new JSONObject()
            .put("email", "legacy@example.test").put("planType", "pro")
            .put("accountId", "legacy-account").put("subject", "legacy-subject").toString().getBytes(StandardCharsets.UTF_8));
        File active = new File(store, "active");
        assertTrue(active.getParentFile().isDirectory() || active.getParentFile().mkdirs());
        Files.write(active.toPath(), "legacy-profile".getBytes(StandardCharsets.UTF_8));

        AccountProfiles migrated = profiles();
        File savedAuth = new File(directory, "auth.json");
        assertFalse(savedAuth.exists());
        assertTrue(auth.isFile());
        assertEquals("legacy-profile", migrated.activeKey());
        JSONObject metadata = new JSONObject(new String(Files.readAllBytes(new File(directory, "profile.json").toPath()), StandardCharsets.UTF_8));
        assertEquals(1, metadata.getInt("schemaVersion"));
        String reference = metadata.getString("secretRef");
        assertTrue(secretStore.contains(reference));
        assertArrayEquals(legacy, secretStore.get(reference).getBytes(StandardCharsets.UTF_8));
        assertEquals(1, migrated.list().length());
    }

    private void writeAuth(String email, String subject, String accountId, String secret) throws Exception {
        JSONObject claims = new JSONObject().put("email", email).put("sub", subject)
            .put("https://api.openai.com/auth", new JSONObject().put("chatgpt_account_id", accountId).put("chatgpt_plan_type", "pro"));
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(claims.toString().getBytes(StandardCharsets.UTF_8));
        JSONObject value = new JSONObject().put("tokens", new JSONObject().put("id_token", "x." + encoded + ".y")
            .put("access_token", "x." + Base64.getUrlEncoder().withoutPadding().encodeToString("{}".getBytes(StandardCharsets.UTF_8)) + "." + secret)
            .put("account_id", accountId));
        Files.write(auth.toPath(), value.toString().getBytes(StandardCharsets.UTF_8));
    }
    private String accessToken() throws Exception {
        JSONObject value = new JSONObject(new String(Files.readAllBytes(auth.toPath()), StandardCharsets.UTF_8));
        return value.getJSONObject("tokens").getString("access_token");
    }
    private static void remove(File value) {
        File[] children = value.listFiles(); if (children != null) for (File child : children) remove(child);
        value.delete();
    }
}
