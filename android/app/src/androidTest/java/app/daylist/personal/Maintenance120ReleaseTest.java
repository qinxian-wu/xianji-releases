package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.pm.ApplicationInfo;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.*;
import org.junit.Test;

/** Existing marked, synthetic release installation only. Inherited guard forbids seeding. */
public class Maintenance120ReleaseTest extends Maintenance100ReleaseTest {
    protected File captureFile(String name) {
        return new File(context.getFilesDir(), "upgrade120-"+name+".json");
    }
    protected void capture(String name) throws Exception {
        JSONObject value=new JSONObject().put("db",database()).put("prefs",new JSONObject(preferences.getAll()))
            .put("keys",keys()).put("documents",documents());
        Files.write(captureFile(name).toPath(), value.toString().getBytes(StandardCharsets.UTF_8));
    }
    protected void checkVersion(String version,long code) throws Exception {
        android.content.pm.PackageInfo info=context.getPackageManager().getPackageInfo(context.getPackageName(),0);
        assertEquals(version,info.versionName);assertEquals(code,info.getLongVersionCode());
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
    }
    private void compare(String name,boolean upgrade) throws Exception {
        checkVersion("0.12.0",24);
        android.app.NotificationManager nm=context.getSystemService(android.app.NotificationManager.class);
        assertFalse(nm.getNotificationChannels().stream().anyMatch(ch->ch.getId().startsWith("xianji-focus-")||ch.getId().startsWith("xianji-meditation-end-")));
        assertTrue(java.util.Arrays.stream(nm.getActiveNotifications()).noneMatch(n->n.getId()==6301||n.getId()==6302||n.getId()==6303||n.getId()==6401));
        compareSnapshot(name,upgrade);
    }
    protected void compareSnapshot(String name,boolean upgrade) throws Exception {
        JSONObject old=new JSONObject(new String(Files.readAllBytes(captureFile(name).toPath()), StandardCharsets.UTF_8));
        assertTrue("Synthetic business database changed",old.getJSONObject("db").toString().equals(database().toString()));
        assertTrue("Encrypted settings changed",old.getString("keys").equals(keys()));
        compareObjects(old.getJSONObject("documents"),documents());
        JSONObject saved=old.getJSONObject("prefs");
        if(upgrade) {
            saved.remove("daylist.dataAppVersion");saved.remove("daylist.recovery.v1");
            boolean found=false;
            JSONArray copies=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));
            for(int n=0;n<copies.length();n++) {
                JSONObject entry=copies.getJSONObject(n);
                if(!"升级前备份".equals(entry.getString("reason"))) continue;
                byte[] bytes=Files.readAllBytes(new File(context.getFilesDir(),"recovery/"+entry.getString("id")+".json").toPath());
                if(saved.getString("daylist.database.v1").equals(new String(bytes,StandardCharsets.UTF_8))) found=true;
            }
            assertTrue("Original database bytes not found in pre-upgrade recovery",found);
        }
        compareObjects(saved,new JSONObject(preferences.getAll()));keyReadable();
    }
    @Test public void captureExisting110() throws Exception {
        checkVersion("0.11.0",23);
        assertTrue(records("tasks").toString().contains("升级合成"));
        assertTrue(records("diaries").toString().contains("合成结尾"));
        assertTrue(database().getJSONObject("rhythm").getJSONArray("diaryFragments").length()>0);
        assertTrue(new JSONObject(keys()).has("deepseek"));
        keyReadable();capture("before");
    }
    @Test public void verify120UpgradeAndAssembleOldFragment() throws Exception {
        compare("before",true);
        page("日记");click("[aria-label='日记与灵感切换'] button:first-child");button("碎片回顾");
        fill("[aria-label=搜索碎片]","升级长段");
        waitFor("document.querySelectorAll('.pick-fragment').length===1");
        click(".pick-fragment");click(".fragment-footer button");
        waitFor("document.querySelector('[aria-label=日记正文]')?.value.includes('升级长段')");
        int count=records("diaries").length();
        fill("[aria-label=日记正文]","升级合成碎片整理 0.12.0");button("保存日记");
        waitFor("!!document.querySelector('.diary-detail')");click(".diary-detail .sheet-header button");saved();
        assertEquals(count+1,records("diaries").length());
        assertEquals(1,records("diaries").getJSONObject(count).getJSONArray("sourceFragments").length());
        assertTrue(database().getJSONObject("rhythm").getJSONArray("diaryFragments").toString().contains("升级长段"));
        page("今天");click(".day-links button:first-child");waitFor("!!document.querySelector('.time-planner')");
        click(".sheet-header button");saved();page("记账");click(".lookup-open");
        fill("[aria-label=精确金额]","¥");waitFor("!!document.querySelector('.lookup-sheet [role=alert]')");
        click(".sheet-header button");saved();capture("after");
    }
    @Test public void verify120IdenticalReinstall() throws Exception {
        compare("after",false);
        assertTrue(records("diaries").toString().contains("升级合成碎片整理 0.12.0"));
        assertTrue(records("diaries").toString().contains("合成结尾"));
    }
}
