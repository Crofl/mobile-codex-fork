package dev.mobilecodex.app;

import android.app.Application;
import android.content.Context;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.io.*;
import java.util.List;
import java.nio.file.*;
import static org.junit.Assert.*;
import static dev.mobilecodex.app.core.Json.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=29,application=Application.class)
public class ProviderSettingsTest {
    private Context context;
    private ProviderSettings settings;
    @Before public void setup(){
        context=RuntimeEnvironment.getApplication();
        context.getSharedPreferences("provider-defaults-v1",0).edit().clear().commit();
        settings=new ProviderSettings(context);
    }
    @After public void cleanup(){context.getSharedPreferences("provider-defaults-v1",0).edit().clear().commit();}
    @Test public void defaultsAreIndependentAndAliasesCannotCollide()throws Exception{
        settings.saveDefault(obj("provider","codex","name","GPT","alias","gptchat","model","m1","effort","high","fastMode",true));
        settings.saveDefault(obj("provider","claude","name","Claude","alias","reviewer","model","m2","effort","low","fastMode",true));
        ProviderSettings restored=new ProviderSettings(context);
        assertEquals("m1",restored.preference("codex").getString("model"));
        assertTrue(restored.preference("codex").getBoolean("fastMode"));
        assertFalse(restored.preference("claude").getBoolean("fastMode"));
        assertThrows(IOException.class,()->settings.saveDefault(obj("provider","agy","alias","reviewer")));
        assertThrows(IOException.class,()->settings.saveDefault(obj("provider","agy","alias","codex")));
        assertEquals("m2",restored.preference("claude").getString("model"));
    }
    @Test public void localModelSettingsAreRemovedAndOldLocalDefaultsAreDropped()throws Exception{
        assertEquals(List.of("codex","claude","agy"),ProviderSettings.PROVIDERS);
        assertThrows(IOException.class,()->settings.saveDefault(obj("provider","local","model","model-a")));
        context.getSharedPreferences("provider-defaults-v1",0).edit()
            .putString("defaults",obj("local",obj("model","old","alias","","name","Local")).toString()).commit();
        ProviderSettings restored=new ProviderSettings(context);
        assertFalse(restored.defaults().has("local"));
        assertEquals("Claude",restored.preference("claude").getString("name"));
    }
    @Test public void cliInstructionsUseFixedFilesAndCompareBeforeSave()throws Exception{
        ProviderInstructions instructions=new ProviderInstructions(context);
        Path path=ProviderInstructions.target(context.getFilesDir(),"claude");
        Files.deleteIfExists(path);
        JSONObject start=instructions.read("claude");
        assertEquals("missing",start.getString("revision"));
        JSONObject saved=instructions.save("claude","Hello",start.getString("revision"));
        assertEquals("Hello",saved.getString("content"));
        assertThrows(IOException.class,()->instructions.save("claude","stale",start.getString("revision")));
        assertEquals("Hello",instructions.read("claude").getString("content"));
        assertThrows(IOException.class,()->ProviderInstructions.target(context.getFilesDir(),"../other"));
        Path outside=Files.createTempFile("instruction-outside",".md");
        try{
            Files.delete(path);Files.createSymbolicLink(path,outside);
            assertThrows(IOException.class,()->instructions.read("claude"));
        }finally{Files.deleteIfExists(path);Files.deleteIfExists(outside);}
    }
    @Test public void widgetPreferenceIsPersisted(){
        assertTrue(settings.widgets());
        try{settings.setWidgets(false);}catch(IOException e){throw new AssertionError(e);}
        assertFalse(new ProviderSettings(context).widgets());
    }
}
