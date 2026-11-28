package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Iterator;
import org.json.*;
import org.junit.Before;
import org.junit.Test;

/** Existing guarded synthetic 0.9.1 installation only. Never seeds, clears or removes data. */
public class Maintenance100ReleaseTest extends Maintenance090ReleaseTest {
    @Override @Before public void launch() throws Exception {
        assertNull("This batch cannot create a new upgrade marker", InstrumentationRegistry.getArguments().getString("seedEmpty090"));
        super.launch();
        assertTrue(new File(context.getFilesDir(), "upgrade090-keys.json").isFile());
        if(Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');"))) {
            click(".anchor-popup .primary-button");waitFor("!document.querySelector('.anchor-popup')");
        }
    }
    private void put(String name,String text)throws Exception { Files.write(new File(context.getFilesDir(),"upgrade100-"+name).toPath(),text.getBytes(StandardCharsets.UTF_8)); }
    private String get(String name)throws Exception { return new String(Files.readAllBytes(new File(context.getFilesDir(),"upgrade100-"+name).toPath()),StandardCharsets.UTF_8); }
    private String keys() { return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString(); }
    private void hashes(File file,String name,JSONObject result)throws Exception {
        if(file.isDirectory()) { File[] children=file.listFiles();assertNotNull(children);for(File child:children)hashes(child,name+"/"+child.getName(),result); }
        else if(file.isFile()) { StringBuilder hex=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file.toPath())))hex.append(String.format("%02x",b&255));result.put(name,hex.toString()); }
    }
    private JSONObject documents()throws Exception {
        JSONObject result=new JSONObject();hashes(new File(context.getFilesDir(),"documents"),"documents",result);
        String image=new JSONObject(preferences.getString("daylist.focus.config.v1","{}")).optString("customImage","");
        assertTrue("Existing synthetic background required",image.startsWith("focus-background-"));
        assertTrue(new File(context.getFilesDir(),image).isFile());hashes(new File(context.getFilesDir(),image),image,result);return result;
    }
    private void keyReadable()throws Exception {
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        waitFor("[...document.querySelectorAll('textarea')].some(t=>t.value.includes('合成规则：回复简短并保留日期'))");
        click(".sheet-header button");saved();
    }
    private void compareObjects(JSONObject expected,JSONObject actual)throws Exception {
        for(Iterator<String> names=expected.keys();names.hasNext();) { String name=names.next();assertTrue(name,actual.has(name));assertEquals(name,expected.get(name).toString(),actual.get(name).toString()); }
    }
    private void assertCurrentVersion()throws Exception {
        android.content.pm.PackageInfo info=context.getPackageManager().getPackageInfo(context.getPackageName(),0);
        assertEquals("0.10.0",info.versionName);assertEquals(22L,info.getLongVersionCode());
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
    }
    @Test public void captureExisting091BeforeDiaryUpgrade()throws Exception {
        assertEquals("0.9.1",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(database().getJSONArray("tasks").toString().contains("升级合成"));
        assertTrue(database().getJSONArray("diaries").length()>0);assertTrue(new JSONObject(keys()).has("deepseek"));
        keyReadable();put("before-db.json",database().toString());put("before-prefs.json",new JSONObject(preferences.getAll()).toString());put("before-keys.json",keys());put("before-files.json",documents().toString());
    }
    @Test public void verify0100UpgradePreservesDataAndKey()throws Exception {
        assertCurrentVersion();assertEquals(get("before-db.json"),database().toString());assertEquals(get("before-keys.json"),keys());compareObjects(new JSONObject(get("before-files.json")),documents());
        JSONObject original=new JSONObject(get("before-prefs.json"));original.remove("daylist.recovery.v1");original.remove("daylist.dataAppVersion");compareObjects(original,new JSONObject(preferences.getAll()));
        boolean exact=false;JSONArray copies=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));
        String originalRaw=new JSONObject(get("before-prefs.json")).getString("daylist.database.v1");
        for(int i=0;i<copies.length();i++) { JSONObject copy=copies.getJSONObject(i);if(!copy.getString("reason").equals("升级前备份"))continue;File file=new File(context.getFilesDir(),"recovery/"+copy.getString("id")+".json");if(new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).equals(originalRaw))exact=true; }
        assertTrue("Exact pre-upgrade recovery copy is required",exact);keyReadable();
        page("节律");assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('.rhythm-tabs button')].every(b=>getComputedStyle(b).textAlign==='center');"));screenshotVisible("release100-rhythm");
        page("日记");click(".diary-row");waitFor("!!document.querySelector('.diary-content')");screenshotVisible("release100-diary");click(".diary-detail .sheet-header button");saved();
        page("日记");click("[aria-label='日记与灵感切换'] button:nth-child(2)");button("＋ 速记一条灵感");fill("input[aria-label=灵感标题]","升级合成灵感 0.10.0");fill("textarea[aria-label=灵感内容]","保留旧资料并记录新的想法");button("保存灵感");waitFor("!!document.querySelector('.idea-detail-actions')");click(".sheet-header button");saved();
        click("[aria-label='日记与灵感切换'] button:first-child");fill("input[aria-label=随手记一句当下]","升级后合成碎片");button("记一句");waitFor("document.querySelector('input[aria-label=随手记一句当下]').value===''");
        click(".diary-studio-btn");button("导入 JSON / SOUL.md");fill("textarea[aria-label=性格卡导入文本]","# 升级合成搭子\n保留原话，轻声提问。");button("解析并保存性格卡");waitFor("document.querySelector('[role=dialog]').textContent.includes('升级合成搭子') && !document.querySelector('textarea[aria-label=性格卡导入文本]')");button("成篇规则");button("自然润色");button("保存成篇规则");waitFor("document.querySelector('[role=dialog]').textContent.includes('规则已保存')");click(".sheet-header button");saved();
        click("button[aria-label='打开设置']");button("导航外观");js("[...document.querySelectorAll('.nav-pin-chips button')].find(b=>b.textContent.trim()==='日记').click();return true;");waitFor("document.querySelector('.nav-pin-chips .is-pinned')!==null");click(".sheet-header button");saved();
        assertTrue(database().getJSONObject("rhythm").getJSONArray("diaryIdeas").toString().contains("升级合成灵感"));screenshotVisible("release100-new-diary");
        put("after-db.json",database().toString());put("after-prefs.json",new JSONObject(preferences.getAll()).toString());put("after-keys.json",keys());put("after-files.json",documents().toString());
    }
    @Test public void verify0100IdenticalReinstall()throws Exception {
        assertCurrentVersion();assertEquals(get("after-db.json"),database().toString());assertEquals(get("after-keys.json"),keys());compareObjects(new JSONObject(get("after-prefs.json")),new JSONObject(preferences.getAll()));compareObjects(new JSONObject(get("after-files.json")),documents());keyReadable();
    }
}
