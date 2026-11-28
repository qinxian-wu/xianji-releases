package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Test;

/** Only the existing disposable VM1 production fixture; no storage reset. */
public class DeletionUpgradeTest extends MaintenanceUpgradeTest {
    private void save(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String read(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    @Test public void captureReleased043()throws Exception{
        assertEquals("0.4.3",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);assertTrue(records("tasks").length()>0);assertTrue(tutoring().getJSONArray("payments").length()>0);assertTrue(issueStore().getJSONArray("records").length()>0);
        save("deletion-before.json",new JSONObject(preferences.getAll()).toString());save("deletion-keys.json",keys());
    }
    @Test public void verify044Upgrade()throws Exception{
        assertEquals("0.4.4",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);JSONObject before=new JSONObject(read("deletion-before.json"));Iterator<String> fields=before.keys();
        while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals("Changed persisted field: "+field,before.get(field),preferences.getAll().get(field));}
        assertEquals(read("deletion-keys.json"),keys());assertEquals("0.4.4",preferences.getString("daylist.dataAppVersion",""));JSONObject backup=new JSONArray(preferences.getString("daylist.recovery.v1","[]")).getJSONObject(0);assertEquals("升级前备份",backup.getString("reason"));assertEquals(before.getString("daylist.database.v1"),read("recovery/"+backup.getString("id")+".json"));
        int count=records("tasks").length();newTask("0.4.4升级后测试任务");assertEquals(count+1,records("tasks").length());click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");screenshot("delete-044-upgrade-settings");save("deletion-after.json",new JSONObject(preferences.getAll()).toString());
    }
    @Test public void verify044Reinstall()throws Exception{
        assertEquals(read("deletion-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("deletion-keys.json"),keys());click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".issue-settings>summary");waitFor("document.querySelector('input[aria-label=\"测试人员昵称\"]').value==='升级验收测试员'");screenshot("delete-044-reinstalled");
    }
}
