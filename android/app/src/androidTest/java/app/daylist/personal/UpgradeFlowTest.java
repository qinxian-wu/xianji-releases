package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Before;
import org.junit.Test;

/** Explicit opt-in on an empty disposable device, against the actual released APK. Never clears data. */
public class UpgradeFlowTest extends AppFlowTest {
    @Override @Before public void launch() throws Exception {
        context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.daylist.personal",context.getPackageName());
        assertEquals("isolated-vm1",InstrumentationRegistry.getArguments().getString("upgradeGuard"));
        assertTrue("Dedicated test device marker required",new File(context.getFilesDir(),"upgrade-test-device").exists());
        preferences=context.getSharedPreferences("CapacitorStorage",Context.MODE_PRIVATE);
        scenario=ActivityScenario.launch(MainActivity.class);scenario.onActivity(a->web=a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null");
    }
    private void saveFile(String name,String value)throws Exception{Files.write(new File(context.getFilesDir(),name).toPath(),value.getBytes(StandardCharsets.UTF_8));}
    private String readFile(String name)throws Exception{return new String(Files.readAllBytes(new File(context.getFilesDir(),name).toPath()),StandardCharsets.UTF_8);}
    @Test public void seedReleased030ThroughUi() throws Exception {
        assertEquals("0.3.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        assertFalse("Do not overwrite an existing database",preferences.contains("daylist.database.v1"));
        newTask("升级样本：旧任务");click(".task-row .row-main");form();fill("input[name=due]",today);fill("input[name=category]","旧自定义类别");button("重要");fill("textarea[name=note]","备注必须保留");submit();saved();
        click("button[aria-label='完成：升级样本：旧任务']");waitFor("document.querySelector(\"button[aria-label='标为未完成：升级样本：旧任务']\")!==null");
        page("日程");button("添加日程");form();fill("input[name=title]","升级样本：关联跨日安排");fill("input[name=start]",today+"T23:00");fill("input[name=end]",java.time.LocalDate.now().plusDays(1)+"T01:00");fill("input[name=category]","旧安排分类");choose("关联任务",records("tasks").getJSONObject(0).getString("id"));fill("textarea[name=note]","关联关系不能丢");submit();saved();
        newTransaction("升级样本：支出小数","18.39",false);newTransaction("升级样本：收入","1234.56",true);
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-v4-pro");
        click(".pricing-settings>summary");fill("input[aria-label='输入单价']","2");fill("input[aria-label='输出单价']","3");fill("input[aria-label='缓存单价']","0.1");button("保存此模型单价");button("保存设置");saved();
        saveFile("upgrade-before.json",new JSONObject().put("database",database()).put("ai",preferences.getString("daylist.ai.v2","")).put("rates",preferences.getString("daylist.rates.v1","")).toString());
        screenshot("upgrade-030-seeded");
    }
    private void containsOriginal(Object old,Object current)throws Exception{
        if(old instanceof JSONObject){JSONObject a=(JSONObject)old,b=(JSONObject)current;Iterator<String> keys=a.keys();while(keys.hasNext()){String key=keys.next();assertTrue("Missing field "+key,b.has(key));containsOriginal(a.get(key),b.get(key));}}
        else if(old instanceof JSONArray){JSONArray a=(JSONArray)old,b=(JSONArray)current;assertEquals(a.length(),b.length());for(int i=0;i<a.length();i++)containsOriginal(a.get(i),b.get(i));}
        else assertEquals(old,current);
    }
    @Test public void verifyUpgradeAndCreateNewFeatureFixture() throws Exception {
        assertEquals("0.4.0",context.getPackageManager().getPackageInfo(context.getPackageName(),0).versionName);
        JSONObject original=new JSONObject(readFile("upgrade-before.json"));containsOriginal(original.getJSONObject("database"),database());
        assertEquals(original.getString("ai"),preferences.getString("daylist.ai.v2",""));assertEquals(original.getString("rates"),preferences.getString("daylist.rates.v1",""));
        assertFalse(new JSONArray(preferences.getString("daylist.recovery.v1","[]")).length()==0);
        assertEquals(3,((Number)js("return document.querySelectorAll('nav button').length;")).intValue());
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);tutoringChat("收到课程费用100元",false);closeChat();
        click("button[aria-label='打开设置']");choose("外观模式","dark");fill("input[type=password]","upgrade-synthetic-secret");click(".checkbox-setting input");button("保存设置");saved();
        waitFor("document.documentElement.dataset.theme==='dark'");
        newTask("升级后新增事项");
        saveFile("upgrade-after.json",new JSONObject(preferences.getAll()).toString());
        saveFile("upgrade-encrypted.json",new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString());
        screenshot("upgrade-040-preserved");
    }
    @Test public void verifySameApkReinstall() throws Exception {
        assertEquals(readFile("upgrade-after.json"),new JSONObject(preferences.getAll()).toString());
        assertEquals(readFile("upgrade-encrypted.json"),new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getAll()).toString());
        assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(3,records("transactions").length());
        click("button[aria-label='打开设置']");waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        screenshot("upgrade-reinstall-preserved");
    }
}
