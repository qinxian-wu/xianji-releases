package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.*;
import org.junit.Test;
public class Maintenance050UpgradeTest extends MaintenanceUpgradeTest {
    private void save(String n,String v)throws Exception{Files.write(new File(context.getFilesDir(),n).toPath(),v.getBytes(StandardCharsets.UTF_8));}
    private String read(String n)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),n).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    @Test public void captureReleased046()throws Exception{
        assertEquals("0.4.6",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);assertTrue(tutoring().getJSONArray("payments").length()>0);newTask("0.4.6至0.5.0覆盖升级样本");save("maintenance050-before.json",new JSONObject(preferences.getAll()).toString());save("maintenance050-keys.json",keys());screenshot("upgrade050-original046");
    }
    @Test public void verify050UpgradeAndAddNewModules()throws Exception{
        assertEquals("0.5.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);JSONObject before=new JSONObject(read("maintenance050-before.json"));Iterator<String> fields=before.keys();while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals(field,before.get(field),preferences.getAll().get(field));}assertEquals(read("maintenance050-keys.json"),keys());
        JSONArray backups=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));boolean found=false;for(int i=0;i<backups.length();i++){JSONObject b=backups.getJSONObject(i);if(b.getString("reason").equals("升级前备份")&&read("recovery/"+b.getString("id")+".json").equals(before.getString("daylist.database.v1")))found=true;}assertTrue(found);
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");assertEquals("false",js("return document.querySelector('button[aria-label=健身模块]').getAttribute('aria-checked');"));assertEquals("false",js("return document.querySelector('button[aria-label=专注模块]').getAttribute('aria-checked');"));click("button[aria-label='专注模块']");waitFor("document.querySelector('button[aria-label=专注模块]').getAttribute('aria-checked')==='true'");click(".sheet-header button");saved();page("专注");button("常用");button("新建常用计时");form();fill("input[name=title]","升级后常用计时");submit();saved();assertEquals(1,records("focusTemplates").length());
        JSONObject afterDb=database(),beforeDb=new JSONObject(before.getString("daylist.database.v1"));for(String table:new String[]{"tasks","events","transactions","tutoring","categoryCatalog"})assertEquals(table,beforeDb.get(table).toString(),afterDb.get(table).toString());
        save("maintenance050-after.json",new JSONObject(preferences.getAll()).toString());screenshot("upgrade050-new-template-old-data-retained");
    }
    @Test public void verify050Reinstall()throws Exception{
        assertEquals(read("maintenance050-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("maintenance050-keys.json"),keys());click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");assertEquals(1,records("focusTemplates").length());screenshot("upgrade050-reinstall-key-template");
    }
}
