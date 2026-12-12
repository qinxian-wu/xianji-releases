package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Before;
import org.junit.Test;
import org.json.*;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Iterator;

/** Original official 0.8.0 -> 0.9.0 -> identical reinstall; never clears business data. */
public class Maintenance090ReleaseTest extends AssistantFlowTest {
    @Override @Before public void launch() throws Exception {
        context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.daylist.personal",context.getPackageName());
        assertEquals("isolated-vm1",InstrumentationRegistry.getArguments().getString("upgradeGuard"));
        preferences=context.getSharedPreferences("CapacitorStorage",Context.MODE_PRIVATE);
        File marker=new File(context.getFilesDir(),"upgrade-test-device");
        if(!marker.exists() && "true".equals(InstrumentationRegistry.getArguments().getString("seedEmpty090"))) {
            assertEquals("0.8.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
            assertFalse("Never mark a pre-existing business installation",preferences.contains("daylist.database.v1"));
            assertTrue(marker.createNewFile());
        }
        assertTrue("Confirmed empty isolated installation marker required",marker.isFile());
        scenario=ActivityScenario.launch(MainActivity.class);scenario.onActivity(a->web=a.getBridge().getWebView());
        waitFor("!!document.querySelector('.topbar')");
    }
    private void put(String name,String text)throws Exception{Files.write(new File(context.getFilesDir(),"upgrade090-"+name).toPath(),text.getBytes(StandardCharsets.UTF_8));}
    private String get(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),"upgrade090-"+name).toPath()),StandardCharsets.UTF_8);}
    private String keys(){return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString();}
    private void hashes(File root,String prefix,JSONObject result)throws Exception{
        File[] files=root.listFiles();if(files==null)return;
        for(File file:files){if(file.isDirectory())hashes(file,prefix+file.getName()+"/",result);else{StringBuilder hex=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file.toPath())))hex.append(String.format("%02x",b&255));result.put(prefix+file.getName(),hex.toString());}}
    }
    private JSONObject documents()throws Exception{
        JSONObject result=new JSONObject();hashes(new File(context.getFilesDir(),"documents"),"documents/",result);
        String custom=new JSONObject(preferences.getString("daylist.focus.config.v1","{}")).optString("customImage","");
        if(!custom.isEmpty()) { assertTrue(custom.startsWith("focus-background-"));File image=new File(context.getFilesDir(),custom);assertTrue(image.isFile());StringBuilder hex=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(image.toPath())))hex.append(String.format("%02x",b&255));result.put(custom,hex.toString()); }
        return result;
    }
    private void contains(Object before,Object after)throws Exception{
        if(before instanceof JSONObject){JSONObject a=(JSONObject)before,b=(JSONObject)after;for(Iterator<String> keys=a.keys();keys.hasNext();){String k=keys.next();assertTrue("Missing field: "+k,b.has(k));contains(a.get(k),b.get(k));}}
        else if(before instanceof JSONArray){JSONArray a=(JSONArray)before,b=(JSONArray)after;assertEquals(a.length(),b.length());for(int i=0;i<a.length();i++)contains(a.get(i),b.get(i));}
        else assertEquals(before,after);
    }
    private void keyReadable()throws Exception{click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");waitFor("[...document.querySelectorAll('textarea')].some(t=>t.value.includes('合成规则：回复简短并保留日期'))");click(".sheet-header button");saved();}
    @Test public void seedAndCaptureOriginal080()throws Exception{
        assertEquals("0.8.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
        assertFalse("Fresh official synthetic fixture only",preferences.contains("daylist.database.v1"));
        newTask("0.9升级合成任务");newTransaction("升级合成收入","321.45",true);newTransaction("升级合成支出","23.45",false);
        page("日程");button("添加日程");form();fill("input[name=title]","升级合成日程");fill("input[name=start]",today+"T19:00");fill("input[name=end]",today+"T20:00");submit();saved();
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);tutoringChat("收到课程费用100元",false);closeChat();
        click("button[aria-label='打开设置']");
        for(String label:new String[]{"健身","专注"}) {
            if(!Boolean.TRUE.equals(js("return document.querySelector('button[aria-label=\""+label+"模块\"]').getAttribute('aria-checked')==='true';")))click("button[aria-label='"+label+"模块']");
            waitFor("document.querySelector('button[aria-label=\""+label+"模块\"]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=\""+label+"模块\"]').disabled");
        }
        click(".sheet-header button");saved();page("健身");button("记录训练");form();fill("input[name=title]","升级合成拉伸");fill("input[name=duration]","20");fill("input[aria-label='运动1名称']","拉伸");submit();saved();
        page("专注");click("main .add-inline");form();fill("input[name=title]","升级合成专注");fill("input[name=duration]","25");submit();waitFor("!document.querySelector('.record-form')");button("提前结束");waitFor("document.querySelector('.focus-clock-card').textContent.includes('已结束')");
        button("偏好");
        js("const c=document.createElement('canvas');c.width=600;c.height=800;c.getContext('2d').fillRect(0,0,600,800);c.toBlob(b=>{const d=new DataTransfer();d.items.add(new File([b],'upgrade090.png',{type:'image/png'}));const i=document.querySelector('input[aria-label=选择专注背景图片]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));},'image/png');return true;");
        waitFor("document.querySelector('.focus-options').textContent.includes('我的图片')");
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]","upgrade-synthetic-secret");
        js("const panel=[...document.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent==='助手个人规则');panel.open=true;panel.querySelector('textarea').setAttribute('aria-label','升级合成个人规则');return true;");
        fill("textarea[aria-label=升级合成个人规则]","合成规则：回复简短并保留日期");button("保存规则");waitFor("document.body.textContent.includes('已保存，下一条消息生效')");
        waitFor("!document.querySelector('.settings-form .checkbox-setting input').disabled");
        if(!Boolean.TRUE.equals(js("return document.querySelector('.settings-form .checkbox-setting input').checked;")))click(".settings-form .checkbox-setting input");
        waitFor("document.querySelector('.settings-form .checkbox-setting input').checked");button("保存设置");saved();
        assertTrue("Encrypted synthetic credential must exist before upgrading",context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).contains("deepseek"));
        service("return window.assistantReply('这是升级验收的合成回复，无需业务操作。');");button("助手");
        js("const input=document.querySelector('.chat-mode-panel input');if(input.checked)input.click();return true;");
        fill("textarea[aria-label='对助手说']","合成升级聊天样本，保留此对话。");click("button[aria-label='发送给助手']");waitFor("!!document.querySelector('.chat-entry.assistant') && !document.querySelector('.chat-progress')");
        assertEquals(Boolean.TRUE,js("return JSON.stringify(window.assistantRequests.at(-1).messages).includes('合成规则：回复简短并保留日期');"));
        js("[...document.querySelectorAll('.issue-report-action')].at(-1).click();return true;");waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");
        closeChat();keyReadable();assertTrue(chatHistory().length()>0);assertTrue(issueStore().getJSONArray("records").length()>0);
        put("before-db.json",database().toString());put("before-prefs.json",new JSONObject(preferences.getAll()).toString());put("keys.json",keys());put("files.json",documents().toString());screenshotVisible("upgrade090-original080");
    }
    @Test public void verify090UpgradeDataKeyAndNewDiary()throws Exception{
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
        contains(new JSONObject(get("before-db.json")),database());
        JSONArray recoveries=new JSONArray(preferences.getString("daylist.recovery.v1","[]"));boolean exact=false;
        for(int i=0;i<recoveries.length();i++){JSONObject item=recoveries.getJSONObject(i);File f=new File(context.getFilesDir(),"recovery/"+item.getString("id")+".json");if(item.getString("reason").equals("升级前备份")&&new JSONObject(new String(Files.readAllBytes(f.toPath()),StandardCharsets.UTF_8)).toString().equals(get("before-db.json")))exact=true;}
        assertTrue("Exact original database recovery copy",exact);assertEquals(get("keys.json"),keys());contains(new JSONObject(get("files.json")),documents());
        JSONObject original=new JSONObject(get("before-prefs.json"));for(Iterator<String> keys=original.keys();keys.hasNext();){String k=keys.next();if(!k.equals("daylist.database.v1")&&!k.equals("daylist.recovery.v1")&&!k.equals("daylist.dataAppVersion"))assertEquals(k,original.get(k),preferences.getAll().get(k));}
        if(Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');"))){click(".anchor-popup .primary-button");waitFor("!document.querySelector('.anchor-popup')");}
        keyReadable();page("日记");button("＋ 写一篇日记");fill("textarea[aria-label=日记正文]","覆盖升级后新增的合成日记");button("保存日记");waitFor("!!document.querySelector('.diary-detail')");
        assertEquals(32145,records("diaries").getJSONObject(0).getJSONObject("dailySnapshot").getInt("netCents"));
        click(".diary-detail .sheet-header button");saved();put("after-db.json",database().toString());put("after-prefs.json",new JSONObject(preferences.getAll()).toString());put("after-keys.json",keys());screenshotVisible("upgrade090-new-diary");
    }
    @Test public void verify090SameApkReinstall()throws Exception{
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertEquals(get("after-db.json"),database().toString());contains(new JSONObject(get("after-prefs.json")),new JSONObject(preferences.getAll()));
        assertEquals(get("after-keys.json"),keys());contains(new JSONObject(get("files.json")),documents());keyReadable();page("日记");click(".diary-row");waitFor("document.querySelector('.diary-content').textContent.includes('覆盖升级后新增')");screenshotVisible("upgrade090-reinstall");
    }
    @Test public void verifyOriginalKeyFixtureWasEncrypted()throws Exception{
        assertTrue("Original captured 0.8.0 fixture contained no encrypted DeepSeek key",new JSONObject(get("keys.json")).has("deepseek"));
        assertTrue("Current native vault contains the original provider",context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).contains("deepseek"));
    }
    @Test public void captureCurrentReleaseForReinstall()throws Exception{
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertTrue(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).contains("deepseek"));
        keyReadable();page("日记");
        if(records("diaries").length()==0){button("＋ 写一篇日记");fill("textarea[aria-label=日记正文]","覆盖升级后新增的合成日记");button("保存日记");waitFor("!!document.querySelector('.diary-detail')");click(".diary-detail .sheet-header button");saved();}
        put("after-db.json",database().toString());put("after-prefs.json",new JSONObject(preferences.getAll()).toString());put("after-keys.json",keys());
    }
    @Test public void archiveSyntheticFixtureEvidence()throws Exception{
        File[] files=context.getFilesDir().listFiles((dir,name)->name.startsWith("upgrade090-"));assertNotNull(files);
        JSONObject evidence=new JSONObject();
        for(File file:files)evidence.put(file.getName(),new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8));
        evidence.put("current-db.json",database().toString()).put("current-prefs.json",new JSONObject(preferences.getAll()).toString()).put("current-encrypted-synthetic-key.json",keys());
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        try(java.util.zip.GZIPOutputStream gzip=new java.util.zip.GZIPOutputStream(bytes)){gzip.write(evidence.toString().getBytes(StandardCharsets.UTF_8));}
        android.os.Bundle status=new android.os.Bundle();status.putString("syntheticFixtureBase64",android.util.Base64.encodeToString(bytes.toByteArray(),android.util.Base64.NO_WRAP));
        InstrumentationRegistry.getInstrumentation().sendStatus(0,status);
    }
    @Test public void verifyReleaseNativePluginsAndCurrentKey()throws Exception{
        assertEquals("0.9.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertEquals(0,context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE);
        if(Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');"))){click(".anchor-popup .primary-button");waitFor("!document.querySelector('.anchor-popup')");}
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");
        waitFor("!document.querySelector('.settings-form .checkbox-setting input').disabled");
        fill("input[type=password]","upgrade-synthetic-secret");
        if(!Boolean.TRUE.equals(js("return document.querySelector('.settings-form .checkbox-setting input').checked;")))click(".settings-form .checkbox-setting input");
        waitFor("document.querySelector('.settings-form .checkbox-setting input').checked");button("保存设置");saved();
        assertTrue(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).contains("deepseek"));
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");keyReadable();
        js("window.releaseBridgeChecks={};Capacitor.nativePromise('Meditation','status',{}).then(s=>window.releaseBridgeChecks.timer=s);Capacitor.nativePromise('AiStream','start',{id:'release-probe',url:'https://api.deepseek.com/chat/completions',key:'',body:'{}'}).catch(e=>window.releaseBridgeChecks.stream=e.message);return true;");
        waitFor("window.releaseBridgeChecks.timer && window.releaseBridgeChecks.stream==='模型请求参数无效'");
        page("节律");button("今日回血");
        if(Boolean.TRUE.equals(js("return [...document.querySelectorAll('button')].some(b=>b.textContent==='结束本次冥想');"))){button("结束本次冥想");button("确认");waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent==='开始冥想')");}
        button("5 分钟");button("开始冥想");waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent==='结束本次冥想')");
        assertEquals("active",new JSONObject(context.getSharedPreferences("XianjiMeditation", Context.MODE_PRIVATE).getString("state","{}")).getString("status"));button("结束本次冥想");button("确认");waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent==='开始冥想')");
        assertEquals("cancelled",database().getJSONObject("rhythm").getJSONObject("meditation").getJSONObject("session").getString("status"));
    }
}
