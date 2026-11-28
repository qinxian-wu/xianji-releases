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

/** Existing guarded synthetic 0.9.0 installation only. Never seeds, clears or removes data. */
public class Maintenance091ReleaseTest extends Maintenance090ReleaseTest {
    @Override @Before public void launch() throws Exception {
        assertNull("This batch cannot create a new upgrade marker", InstrumentationRegistry.getArguments().getString("seedEmpty090"));
        super.launch();
        assertTrue(new File(context.getFilesDir(), "upgrade090-keys.json").isFile());
        if(Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');"))) {
            click(".anchor-popup .primary-button");waitFor("!document.querySelector('.anchor-popup')");
        }
    }
    private void put(String name,String text)throws Exception { Files.write(new File(context.getFilesDir(),"upgrade091-"+name).toPath(),text.getBytes(StandardCharsets.UTF_8)); }
    private String get(String name)throws Exception { return new String(Files.readAllBytes(new File(context.getFilesDir(),"upgrade091-"+name).toPath()),StandardCharsets.UTF_8); }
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
        assertEquals("0.9.1",info.versionName);assertEquals(21L,info.getLongVersionCode());
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
    }
    @Test public void captureExisting090BeforeUiUpgrade()throws Exception {
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(database().getJSONArray("tasks").toString().contains("升级合成"));
        assertTrue(database().getJSONArray("diaries").length()>0);assertTrue(new JSONObject(keys()).has("deepseek"));
        keyReadable();put("before-db.json",database().toString());put("before-prefs.json",new JSONObject(preferences.getAll()).toString());put("before-keys.json",keys());put("before-files.json",documents().toString());
    }
    @Test public void recordBaseline090DocumentPickerOutcome()throws Exception {
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        String before=database().toString();
        js("window.baselineExport=null;Capacitor.nativePromise('DocumentExport','saveFile',{name:'synthetic-baseline090.txt',mime:'text/plain',data:'合成旧版导出对照'}).then(r=>window.baselineExport=r).catch(e=>window.baselineExport={error:e.message});return true;");
        Native046AcceptanceTest picker=new Native046AcceptanceTest();picker.context=context;picker.web=web;picker.saveNative("xianji-baseline090-"+System.currentTimeMillis()+".txt");
        waitFor("window.baselineExport!==null");
        JSONObject outcome=new JSONObject().put("version","0.9.0").put("result",js("return window.baselineExport;"));
        Files.write(new File(context.getExternalFilesDir(null),"baseline090-document-picker.json").toPath(),outcome.toString().getBytes(StandardCharsets.UTF_8));
        assertEquals(before,database().toString());
    }
    @Test public void verify091UpgradePreservesDataAndKey()throws Exception {
        assertCurrentVersion();assertEquals(get("before-db.json"),database().toString());assertEquals(get("before-keys.json"),keys());compareObjects(new JSONObject(get("before-files.json")),documents());
        JSONObject original=new JSONObject(get("before-prefs.json"));original.remove("daylist.recovery.v1");original.remove("daylist.dataAppVersion");compareObjects(original,new JSONObject(preferences.getAll()));
        boolean exact=false;JSONArray copies=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));
        String originalRaw=new JSONObject(get("before-prefs.json")).getString("daylist.database.v1");
        for(int i=0;i<copies.length();i++) { JSONObject copy=copies.getJSONObject(i);if(!copy.getString("reason").equals("升级前备份"))continue;File file=new File(context.getFilesDir(),"recovery/"+copy.getString("id")+".json");if(new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).equals(originalRaw))exact=true; }
        assertTrue("Exact pre-upgrade recovery copy is required",exact);keyReadable();
        page("节律");assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('.rhythm-tabs button')].every(b=>getComputedStyle(b).textAlign==='center');"));screenshotVisible("release091-rhythm");
        page("日记");click(".diary-row");waitFor("!!document.querySelector('.diary-content')");screenshotVisible("release091-diary");click(".diary-detail .sheet-header button");saved();
        put("after-db.json",database().toString());put("after-prefs.json",new JSONObject(preferences.getAll()).toString());put("after-keys.json",keys());put("after-files.json",documents().toString());
    }
    @Test public void verify091IdenticalReinstall()throws Exception {
        assertCurrentVersion();assertEquals(get("after-db.json"),database().toString());assertEquals(get("after-keys.json"),keys());compareObjects(new JSONObject(get("after-prefs.json")),new JSONObject(preferences.getAll()));compareObjects(new JSONObject(get("after-files.json")),documents());keyReadable();
    }
}
