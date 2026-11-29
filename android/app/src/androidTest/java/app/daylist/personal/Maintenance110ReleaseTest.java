package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import org.json.*;
import org.junit.Test;

/** Reuses the established isolated marker and prior synthetic installation; never clears data. */
public class Maintenance110ReleaseTest extends Maintenance100ReleaseTest {
    private void put110(String n,String v)throws Exception{Files.write(new File(context.getFilesDir(),"upgrade110-"+n).toPath(),v.getBytes(StandardCharsets.UTF_8));}
    private String get110(String n)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),"upgrade110-"+n).toPath()),StandardCharsets.UTF_8);}
    private void capture(String prefix)throws Exception{put110(prefix+"-db",database().toString());put110(prefix+"-prefs",new JSONObject(preferences.getAll()).toString());put110(prefix+"-keys",keys());put110(prefix+"-files",documents().toString());}
    private void version110()throws Exception{android.content.pm.PackageInfo i=context.getPackageManager().getPackageInfo(context.getPackageName(),0);assertEquals("0.11.0",i.versionName);assertEquals(23L,i.getLongVersionCode());assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);}
    @Test public void captureExisting100BeforeUpgrade()throws Exception{
        assertEquals("0.10.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(records("tasks").toString().contains("升级合成"));assertTrue(database().getJSONObject("rhythm").getJSONArray("diaryIdeas").length()>0);keyReadable();capture("before");
    }
    @Test public void verify110UpgradeDataKeyAndLongDiary()throws Exception{
        version110();assertEquals(get110("before-db"),database().toString());assertEquals(get110("before-keys"),keys());compareObjects(new JSONObject(get110("before-files")),documents());
        JSONObject prefs=new JSONObject(get110("before-prefs"));prefs.remove("daylist.recovery.v1");prefs.remove("daylist.dataAppVersion");compareObjects(prefs,new JSONObject(preferences.getAll()));
        String raw=new JSONObject(get110("before-prefs")).getString("daylist.database.v1");boolean exact=false;JSONArray copies=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));
        for(int n=0;n<copies.length();n++){JSONObject c=copies.getJSONObject(n);if(c.getString("reason").equals("升级前备份") && new String(Files.readAllBytes(new File(context.getFilesDir(),"recovery/"+c.getString("id")+".json").toPath()),StandardCharsets.UTF_8).equals(raw))exact=true;}
        assertTrue("Original pre-upgrade backup required",exact);keyReadable();page("日记");click("[aria-label='日记与灵感切换'] button:first-child");
        String text="升级长段".repeat(999)+"结束";fill("textarea[aria-label=随手记一句当下]",text);button("记一句");waitFor("document.querySelector('[aria-label=随手记一句当下]').value===''");
        assertTrue(database().getJSONObject("rhythm").getJSONArray("diaryFragments").toString().contains(text));
        button("＋ 写一篇日记");fill("textarea[aria-label=日记正文]","升级".repeat(30000)+"合成结尾");button("保存日记");waitFor("!!document.querySelector('.diary-detail')");click(".diary-detail .sheet-header button");saved();capture("after");screenshotVisible("release110-long-diary");
    }
    @Test public void verify110IdenticalReinstall()throws Exception{
        version110();assertEquals(get110("after-db"),database().toString());assertEquals(get110("after-keys"),keys());compareObjects(new JSONObject(get110("after-files")),documents());compareObjects(new JSONObject(get110("after-prefs")),new JSONObject(preferences.getAll()));keyReadable();
    }
}
