package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Before;
import org.junit.Test;

/** Does not clear data. Only run against the marked disposable VM1 installation. */
public class MaintenanceUpgradeTest extends AppFlowTest {
    @Override @Before public void launch() throws Exception {
        context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.daylist.personal",context.getPackageName());
        assertEquals("isolated-vm1",InstrumentationRegistry.getArguments().getString("upgradeGuard"));
        assertTrue(new File(context.getFilesDir(),"upgrade-test-device").exists());
        preferences=context.getSharedPreferences("CapacitorStorage",Context.MODE_PRIVATE);
        assertTrue("Existing 0.4.0 fixtures required",preferences.contains("daylist.database.v1"));
        scenario=ActivityScenario.launch(MainActivity.class);scenario.onActivity(a->web=a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null");
    }
    private void save(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String read(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    @Test public void captureReleased040()throws Exception{
        assertEquals("0.4.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(records("tasks").length()>0);assertTrue(tutoring().getJSONArray("payments").length()>0);
        save("maintenance-before.json",new JSONObject(preferences.getAll()).toString());save("maintenance-keys.json",keys());
        screenshot("maintenance-040-before");
    }
    @Test public void verify041Upgrade()throws Exception{
        assertEquals("0.4.1",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject before=new JSONObject(read("maintenance-before.json"));Iterator<String> fields=before.keys();
        while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals("Changed persisted field: "+field,before.get(field),preferences.getAll().get(field));}
        assertEquals(read("maintenance-keys.json"),keys());assertEquals("0.4.1",preferences.getString("daylist.dataAppVersion",""));
        JSONObject backup=new JSONArray(preferences.getString("daylist.recovery.v1","[]")).getJSONObject(0);assertEquals("升级前备份",backup.getString("reason"));
        assertEquals(before.getString("daylist.database.v1"),read("recovery/"+backup.getString("id")+".json"));
        int oldCount=records("tasks").length();newTask("0.4.1 更新后新任务");assertEquals(oldCount+1,records("tasks").length());
        save("maintenance-after.json",new JSONObject(preferences.getAll()).toString());screenshot("maintenance-041-preserved");
    }
    @Test public void verify041Reinstall()throws Exception{
        assertEquals(read("maintenance-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("maintenance-keys.json"),keys());
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        screenshot("maintenance-041-reinstalled");
    }
    @Test public void captureReleased041()throws Exception{
        assertEquals("0.4.1",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(records("tasks").length()>0);assertTrue(tutoring().getJSONArray("payments").length()>0);
        save("reading-before.json",new JSONObject(preferences.getAll()).toString());save("reading-keys.json",keys());
    }
    @Test public void verify042Upgrade()throws Exception{
        assertEquals("0.4.2",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject before=new JSONObject(read("reading-before.json"));Iterator<String> fields=before.keys();
        while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals("Changed persisted field: "+field,before.get(field),preferences.getAll().get(field));}
        assertEquals(read("reading-keys.json"),keys());assertEquals("0.4.2",preferences.getString("daylist.dataAppVersion",""));
        JSONObject backup=new JSONArray(preferences.getString("daylist.recovery.v1","[]")).getJSONObject(0);assertEquals("升级前备份",backup.getString("reason"));
        assertEquals(before.getString("daylist.database.v1"),read("recovery/"+backup.getString("id")+".json"));
        int oldCount=records("tasks").length();newTask("0.4.2 更新后新任务");assertEquals(oldCount+1,records("tasks").length());
        click("button[aria-label='打开设置']");click(".about-settings>summary");assertEquals("3325981408",js("return document.querySelector('.contact-qq').textContent;"));
        save("reading-after.json",new JSONObject(preferences.getAll()).toString());screenshot("reading-042-preserved");
    }
    @Test public void verify042Reinstall()throws Exception{
        assertEquals(read("reading-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("reading-keys.json"),keys());
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        screenshot("reading-042-reinstalled");
    }
}
