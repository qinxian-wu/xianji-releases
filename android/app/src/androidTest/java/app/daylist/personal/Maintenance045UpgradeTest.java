package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.*;
import org.junit.Test;

/** Guarded existing VM1 production fixture; inherits protection against user installations. */
public class Maintenance045UpgradeTest extends MaintenanceUpgradeTest {
    private void save(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String read(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    @Test public void captureReleased044WithLegacySource()throws Exception{
        assertEquals("0.4.4",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        enableTutoring();page("辅导");button("建立辅导档案");form();fill("input[name=title]","来源迁移合成档案");fill("input[name=student]","升级测试同学");choose("档案接单来源","江南研学长");submit();saved();
        assertTrue(tutoring().getJSONArray("projects").toString().contains("江南研学长"));assertTrue(tutoring().getJSONArray("payments").length()>0);assertTrue(new JSONObject(preferences.getString("daylist.issueReports.v1","{}")).getJSONArray("records").length()>0);
        save("maintenance045-before.json",new JSONObject(preferences.getAll()).toString());save("maintenance045-keys.json",keys());
    }
    @Test public void verify045UpgradeMigrationAndPreservation()throws Exception{
        assertEquals("0.4.5",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject before=new JSONObject(read("maintenance045-before.json")),old=new JSONObject(before.getString("daylist.database.v1")),now=database();Iterator<String> fields=before.keys();
        while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.database.v1")&&!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals(field,before.get(field),preferences.getAll().get(field));}
        for(String field:new String[]{"tasks","events","transactions","categoryCatalog"})assertEquals(field,old.get(field).toString(),now.get(field).toString());
        JSONObject oldTutor=old.getJSONObject("tutoring"),newTutor=now.getJSONObject("tutoring");for(String field:new String[]{"sessions","payments"})assertEquals(field,oldTutor.get(field).toString(),newTutor.get(field).toString());
        JSONArray projects=oldTutor.getJSONArray("projects"),newProjects=newTutor.getJSONArray("projects");assertEquals(projects.length(),newProjects.length());
        for(int i=0;i<projects.length();i++){JSONObject a=new JSONObject(projects.getJSONObject(i).toString()),b=new JSONObject(newProjects.getJSONObject(i).toString());if(a.getString("organization").equals("江南研学长")){a.put("organization","研学长");a.remove("updatedAt");b.remove("updatedAt");}assertEquals(a.toString(),b.toString());}
        assertTrue(now.getBoolean("tutoringSourceNameUpdated"));assertFalse(newTutor.getJSONArray("sources").toString().contains("江南研学长"));assertTrue(newTutor.getJSONArray("sources").toString().contains("研学长"));
        JSONArray history=now.getJSONArray("operationHistory");assertTrue(history.getJSONObject(0).getString("label").contains("合并接单来源"));JSONArray prior=old.getJSONArray("operationHistory");for(int i=0;i<Math.min(prior.length(),199);i++)assertEquals(prior.get(i).toString(),history.get(i+1).toString());
        JSONArray backups=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));boolean found=false;for(int i=0;i<backups.length();i++){JSONObject b=backups.getJSONObject(i);if(b.getString("reason").equals("升级前备份")&&read("recovery/"+b.getString("id")+".json").equals(before.getString("daylist.database.v1")))found=true;}assertTrue("Original database must have an upgrade backup",found);assertEquals(read("maintenance045-keys.json"),keys());
        newTask("0.4.5覆盖升级后合成任务");click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".guide-entry");screenshot("upgrade045-guide-and-key-preserved");save("maintenance045-after.json",new JSONObject(preferences.getAll()).toString());
    }
    @Test public void verify045ReinstallPreservesEverything()throws Exception{
        assertEquals(read("maintenance045-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("maintenance045-keys.json"),keys());click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".issue-settings>summary");waitFor("document.querySelector('input[aria-label=\"测试人员昵称\"]').value==='升级验收测试员'");screenshot("upgrade045-reinstalled");
    }
}
