package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.*;
import org.junit.Test;

public class Maintenance046UpgradeTest extends MaintenanceUpgradeTest {
    private void save(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String read(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    @Test public void captureReleased045()throws Exception{
        assertEquals("0.4.5",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);assertTrue(tutoring().getJSONArray("payments").length()>0);newTask("0.4.5末次添加的升级样本");save("maintenance046-before.json",new JSONObject(preferences.getAll()).toString());save("maintenance046-keys.json",keys());screenshot("upgrade046-released045-fixture");
    }
    @Test public void verify046PreservesOldAndNewStores()throws Exception{
        assertEquals("0.4.6",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);JSONObject before=new JSONObject(read("maintenance046-before.json"));Iterator<String> fields=before.keys();while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals(field,before.get(field),preferences.getAll().get(field));}assertEquals(read("maintenance046-keys.json"),keys());
        JSONArray backups=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));boolean found=false;for(int i=0;i<backups.length();i++){JSONObject backup=backups.getJSONObject(i);if(backup.getString("reason").equals("升级前备份")&&read("recovery/"+backup.getString("id")+".json").equals(before.getString("daylist.database.v1")))found=true;}assertTrue(found);assertEquals("off",CalendarCards.mode(context));
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".sheet-header button");saved();button("助手");button("复盘图");button("生成可视化复盘");waitFor("document.querySelector('.review-image')!==null");button("常用指令");waitFor("document.querySelector('.template-row')!==null");button("添加常用指令");fill("form[data-protect-draft] input","升级后模板");fill("form[data-protect-draft] textarea","合成模板内容保留");button("保存指令");waitFor("!document.querySelector('form[data-protect-draft]')");js("[...document.querySelectorAll('.sheet')].at(-1).querySelector('.sheet-header button').click();return true;");closeChat();waitFor("!document.querySelector('.sheet')");
        CalendarCards.setMode(context,"today");save("maintenance046-after.json",new JSONObject(preferences.getAll()).toString());screenshot("upgrade046-report-template-preserved");
    }
    @Test public void verify046Reinstall()throws Exception{
        assertEquals(read("maintenance046-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("maintenance046-keys.json"),keys());assertEquals("today",CalendarCards.mode(context));click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");screenshot("upgrade046-reinstall-keeps-key");
    }
}
