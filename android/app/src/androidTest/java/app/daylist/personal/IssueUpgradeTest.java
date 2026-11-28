package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.io.FileOutputStream;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.graphics.Bitmap;
import androidx.test.platform.app.InstrumentationRegistry;
import android.view.accessibility.AccessibilityNodeInfo;
import android.net.Uri;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Test;

/** Inherits the production package, disposable VM1 marker and argument guards. Never clears storage. */
public class IssueUpgradeTest extends MaintenanceUpgradeTest {
    private void save(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String read(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    private void nativeShareAndCancel(String label,String suffix)throws Exception{
        button(label);
        long deadline=SystemClock.elapsedRealtime()+10000;String activity="";
        do{
            try(ParcelFileDescriptor.AutoCloseInputStream input=new ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys activity activities"))){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int length;while((length=input.read(buffer))!=-1)bytes.write(buffer,0,length);activity=bytes.toString("UTF-8");}
            if(activity.matches("(?s).*ResumedActivity[^\\n]*(ChooserActivity|ResolverActivity).*"))break;
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        assertTrue("System share chooser did not open",activity.matches("(?s).*ResumedActivity[^\\n]*(ChooserActivity|ResolverActivity).*"));
        Bitmap screen=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();assertNotNull(screen);
        try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"issues-native-share-"+suffix+".png"))){screen.compress(Bitmap.CompressFormat.PNG,100,output);}screen.recycle();
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
        waitFor("document.querySelector('.issue-settings').dataset.feedbackSaving==='false'");
        assertEquals(1,issueStore().getJSONArray("records").length());
        File[] files=context.getCacheDir().listFiles((dir,name)->name.startsWith("弦记问题记录-")&&name.endsWith("."+suffix));assertNotNull(files);assertTrue(files.length>0);
        String content=new String(Files.readAllBytes(files[files.length-1].toPath()),StandardCharsets.UTF_8);assertTrue(content.contains("升级验收测试员"));assertTrue(content.contains("同包重装后也应保留"));assertFalse(content.contains("upgrade-synthetic-secret"));
    }
    private void saveDocument(String label,String suffix)throws Exception{
        js("window.savedDocumentUri='';if(!window.observeDocumentExport){const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){const result=previous.call(this,plugin,method,options);return plugin==='DocumentExport'?result.then(value=>{window.savedDocumentUri=value.uri||'';return value;}):result;};window.observeDocumentExport=true;}return true;");
        button(label);long deadline=SystemClock.elapsedRealtime()+10000;AccessibilityNodeInfo save=null;
        while(save==null&&SystemClock.elapsedRealtime()<deadline){
            AccessibilityNodeInfo root=InstrumentationRegistry.getInstrumentation().getUiAutomation().getRootInActiveWindow();
            if(root!=null&&root.getPackageName()!=null&&root.getPackageName().toString().contains("documentsui"))for(String text:new String[]{"保存","Save","SAVE"})for(AccessibilityNodeInfo node:root.findAccessibilityNodeInfosByText(text))if(node.getText()!=null&&node.getText().toString().equals(text)&&node.isClickable()&&node.isEnabled())save=node;
            if(save==null)SystemClock.sleep(100);
        }
        Bitmap screen=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();assertNotNull(screen);try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"issues-native-save-"+suffix+".png"))){screen.compress(Bitmap.CompressFormat.PNG,100,output);}screen.recycle();
        if(suffix.equals("cancel")){
            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
            waitFor("document.querySelector('.issue-settings').dataset.feedbackSaving==='false'");
            assertTrue(js("return document.querySelector('.issue-settings').textContent;").toString().contains("已取消导出"));assertEquals(1,issueStore().getJSONArray("records").length());return;
        }
        if(save!=null)assertTrue(save.performAction(AccessibilityNodeInfo.ACTION_CLICK));
        else{
            // MuMu's accessibility cache can omit the external picker while instrumentation is active.
            // Fallback is restricted to the inspected 393x852 VM1 screen: android:id/button1
            // bounds [291,804][379,852] in artifacts/issue-save-window.xml, labelled 保存.
            String activity;try(ParcelFileDescriptor.AutoCloseInputStream input=new ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys activity activities"))){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int length;while((length=input.read(buffer))!=-1)bytes.write(buffer,0,length);activity=bytes.toString("UTF-8");}
            assertTrue("Must be the system document picker",activity.matches("(?s).*ResumedActivity[^\\n]*com.android.documentsui[^\\n]*.*"));
            Bitmap current=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();assertNotNull(current);assertEquals(393,current.getWidth());assertEquals(852,current.getHeight());current.recycle();
            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input tap 335 828").close();
        }
        waitFor("!!window.savedDocumentUri && document.querySelector('.issue-settings').dataset.feedbackSaving==='false'");
        String content;try(java.io.InputStream input=context.getContentResolver().openInputStream(Uri.parse(js("return window.savedDocumentUri;").toString()))){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int length;while((length=input.read(buffer))!=-1)bytes.write(buffer,0,length);content=bytes.toString("UTF-8");}
        assertTrue(content.contains("升级验收测试员"));assertTrue(content.contains("同包重装后也应保留"));assertFalse(content.contains("upgrade-synthetic-secret"));if(suffix.equals("json"))assertEquals(1,new JSONObject(content).getJSONArray("records").length());
        assertTrue(js("return document.querySelector('.issue-settings').textContent;").toString().contains("文件已导出"));
    }
    @Test public void restoreCaptured042ForFinalCandidate()throws Exception{
        assertEquals("0.4.2",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject before=new JSONObject(read("issues-before.json"));assertTrue(before.getString("daylist.database.v1").contains("更新后新任务"));
        android.content.SharedPreferences.Editor edit=preferences.edit().clear();Iterator<String> fields=before.keys();while(fields.hasNext()){String field=fields.next();edit.putString(field,before.getString(field));}assertTrue(edit.commit());assertEquals(read("issues-keys.json"),keys());
    }
    @Test public void captureReleased042()throws Exception{
        assertEquals("0.4.2",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(records("tasks").length()>0);assertTrue(tutoring().getJSONArray("payments").length()>0);
        save("issues-before.json",new JSONObject(preferences.getAll()).toString());save("issues-keys.json",keys());
    }
    @Test public void verify043UpgradeAndCollectFeedback()throws Exception{
        assertEquals("0.4.3",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject before=new JSONObject(read("issues-before.json"));Iterator<String> fields=before.keys();
        while(fields.hasNext()){String field=fields.next();if(!field.equals("daylist.dataAppVersion")&&!field.equals("daylist.recovery.v1"))assertEquals("Changed persisted field: "+field,before.get(field),preferences.getAll().get(field));}
        assertEquals(read("issues-keys.json"),keys());assertEquals("0.4.3",preferences.getString("daylist.dataAppVersion",""));
        JSONObject backup=new JSONArray(preferences.getString("daylist.recovery.v1","[]")).getJSONObject(0);assertEquals("升级前备份",backup.getString("reason"));
        assertEquals(before.getString("daylist.database.v1"),read("recovery/"+backup.getString("id")+".json"));
        int oldCount=records("tasks").length();newTask("0.4.3 更新后新任务");assertEquals(oldCount+1,records("tasks").length());
        js("const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp')return Promise.resolve({status:200,data:{choices:[{finish_reason:'stop',message:{content:'当前没有自动整理外部课表的功能，无法执行。'}}]}});return previous.call(this,plugin,method,options);};return true;");
        button("助手");tutoringChat("升级验收：尝试整理外部课表",false);waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");closeChat();
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".issue-settings>summary");fill("input[aria-label='测试人员昵称']","升级验收测试员");button("保存昵称");
        click(".issue-item>summary");fill("textarea[aria-label='问题补充说明']","同包重装后也应保留这条问答及备注");button("保存说明");waitFor("document.querySelector('.issue-settings').dataset.feedbackSaving==='false'");
        choose("外观模式","light");js("document.querySelector('.issue-settings').scrollIntoView({block:'start'});return true;");screenshot("issues-043-light");
        saveDocument("导出 JSON","json");saveDocument("导出汇总（文本）","txt");saveDocument("导出 JSON","cancel");nativeShareAndCancel("分享汇总","txt");
        save("issues-after.json",new JSONObject(preferences.getAll()).toString());screenshot("issues-043-upgrade");
    }
    @Test public void verify043ReinstallPreservesFeedbackAndKey()throws Exception{
        assertEquals(read("issues-after.json"),new JSONObject(preferences.getAll()).toString());assertEquals(read("issues-keys.json"),keys());
        JSONObject store=issueStore();assertEquals("升级验收测试员",store.getString("testerName"));assertEquals(1,store.getJSONArray("records").length());
        assertEquals("同包重装后也应保留这条问答及备注",store.getJSONArray("records").getJSONObject(0).getString("note"));
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");click(".issue-settings>summary");click(".issue-item>summary");assertTrue(js("return document.querySelector('.issue-item').textContent;").toString().contains("升级验收：尝试整理外部课表"));screenshot("issues-043-reinstalled");
    }
}
