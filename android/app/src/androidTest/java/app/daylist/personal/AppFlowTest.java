package app.daylist.personal;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDate;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Runs against the separate .uitest application, never the user's installed database. */
@RunWith(AndroidJUnit4.class)
public class AppFlowTest {
    protected ActivityScenario<MainActivity> scenario;
    protected WebView web;
    protected Context context;
    protected SharedPreferences preferences;
    protected final String today = LocalDate.now().toString();

    @Before public void launch() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("Tests must use -PuiTestBuild to protect personal records", "app.daylist.personal.uitest", context.getPackageName());
        preferences = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        if (!"verify".equals(InstrumentationRegistry.getArguments().getString("persistence"))) {
            context.stopService(new android.content.Intent(context,FocusMusicService.class));
            FocusTimer.replace(context,null,new JSONObject());
            FocusTimer.prefs(context).edit().clear().commit();
            context.getSystemService(android.app.NotificationManager.class).cancelAll();
            ReminderScheduler.setEnabled(context,false);
            context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).edit().clear().commit();
            context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).edit().clear().commit();
            assertTrue(preferences.edit().clear().commit());
            // Legacy regression scenarios deliberately keep their original module layout.
            // Rhythm090FlowTest enables and exercises the newly added modules separately.
            assertTrue(preferences.edit().putString("daylist.modules.v1", "{\"tasks\":true,\"calendar\":true,\"ledger\":true,\"tutoring\":false,\"fitness\":false,\"focus\":false,\"rhythm\":false,\"diary\":false}").commit());
            MeditationClock.sync(context,null,false);
            MeditationClock.prefs(context).edit().clear().commit();
            clearTestDocuments(new File(context.getFilesDir(), "documents"));
            ReminderScheduler.setEnabled(context,false);
            context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).edit().clear().commit();
            context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).edit().clear().commit();
        }
        scenario = ActivityScenario.launch(MainActivity.class);
        scenario.onActivity(activity -> web = activity.getBridge().getWebView());
        waitFor("document.querySelector('.topbar') !== null");
        assertEquals("true", String.valueOf(js("return document.documentElement.classList.contains('native-app');")));
    }

    @After public void close() { if (scenario != null) scenario.close(); }

    protected Object js(String source) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        String wrapped = "(function(){try{return JSON.stringify({value:(function(){" + source + "})()});}catch(e){return JSON.stringify({error:String(e)});}})()";
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> web.evaluateJavascript(wrapped, value -> { result.set(value); latch.countDown(); }));
        assertTrue("WebView script timed out", latch.await(8, TimeUnit.SECONDS));
        Object decoded = new JSONTokener(result.get()).nextValue();
        assertTrue("No response from WebView: " + result.get(), decoded instanceof String);
        JSONObject object = new JSONObject((String) decoded);
        if (object.has("error")) fail(object.getString("error"));
        return object.opt("value");
    }

    protected void waitFor(String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 10000;
        do {
            if (Boolean.TRUE.equals(js("return !!(" + expression + ");"))) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Timed out: " + expression + "\nPage: " + js("return document.body.innerText;"));
    }

    protected void click(String selector) throws Exception {
        waitFor("document.querySelector(" + JSONObject.quote(selector) + ") && !document.querySelector(" + JSONObject.quote(selector) + ").disabled");
        js("const list=document.querySelectorAll(" + JSONObject.quote(selector) + ");if(list.length!==1)throw Error('Ambiguous selector: '+list.length);const el=list[0];if(!el.getClientRects().length)throw Error('Hidden element');el.scrollIntoView({block:'center'});el.click();return true;");
    }

    protected void button(String label) throws Exception {
        waitFor("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()===" + JSONObject.quote(label) + "&&!b.disabled)");
        js("const buttons=Array.from(document.querySelectorAll('button')).filter(b=>b.textContent.trim()===" + JSONObject.quote(label) + ");if(buttons.length!==1)throw Error('Button count: '+buttons.length);buttons[0].scrollIntoView({block:'center'});buttons[0].click();return true;");
    }

    protected void undoLatestManual() throws Exception {
        click("button[aria-label='打开设置']");click(".operation-settings>summary");
        click(".operation-item:first-of-type>summary");click(".operation-item:first-of-type>button");
        button("确认仅撤销这次操作");waitFor("document.querySelector('.operation-item:first-of-type').textContent.includes('已撤销')");
        click(".sheet-header button");saved();
    }

    protected void fill(String selector, String value) throws Exception {
        waitFor("document.querySelector("+JSONObject.quote(selector)+") && !document.querySelector("+JSONObject.quote(selector)+").disabled");
        js("const el=document.querySelector(" + JSONObject.quote(selector) + ");if(!el)throw Error('Missing input');const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el," + JSONObject.quote(value) + ");el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true;");
    }

    protected void form() throws Exception { waitFor("document.querySelector('.record-form') !== null"); }
    protected void saved() throws Exception { waitFor("document.querySelector('[role=dialog]') === null"); }
    protected void submit() throws Exception { click(".record-form button[type=submit]"); }
    /** Bottom bar: 今天 + enabled modules; beyond six slots the rest sit behind 「更多」. */
    protected void page(String label) throws Exception {
        if(label.equals("今天"))click("button[aria-label='回到今天']");
        else {
            if(!Boolean.TRUE.equals(js("return [...document.querySelectorAll('nav.bottom-nav button')].some(b=>b.textContent.trim()==="+JSONObject.quote(label)+");"))){button("更多");waitFor("document.querySelector('.more-sheet')!==null");}
            button(label);
        }
        waitFor("document.querySelector('main').getAttribute('aria-label')===" + JSONObject.quote(label));
    }
    private void clearTestDocuments(File node) {
        File[] children = node.listFiles();
        if (children != null) for (File child : children) clearTestDocuments(child);
        if (node.exists()) assertTrue("Unable to clear isolated test documents", node.delete());
    }
    protected JSONObject issueStore() throws Exception {
        File document = new File(context.getFilesDir(), "documents/issues/store.json");
        return new JSONObject(document.exists()
            ? new String(Files.readAllBytes(document.toPath()), StandardCharsets.UTF_8)
            : preferences.getString("daylist.issueReports.v1", "{\"records\":[]}"));
    }
    /** Chat archive since the redesign: documents/chat/index.json plus one file per conversation. */
    protected JSONArray chatHistory() throws Exception {
        File index=new File(context.getFilesDir(),"documents/chat/index.json");
        if(!index.exists()){String legacy=preferences.getString("daylist.chatHistory.v1",null);return legacy==null?new JSONArray():new JSONArray(legacy);}
        JSONArray sessions=new JSONObject(new String(Files.readAllBytes(index.toPath()),StandardCharsets.UTF_8)).getJSONArray("sessions");
        java.util.List<JSONObject> rows=new java.util.ArrayList<>();
        for(int i=0;i<sessions.length();i++){JSONArray entries=new JSONArray(new String(Files.readAllBytes(new File(context.getFilesDir(),"documents/"+sessions.getJSONObject(i).getString("doc")+".json").toPath()),StandardCharsets.UTF_8));for(int j=0;j<entries.length();j++)rows.add(entries.getJSONObject(j));}
        rows.sort((a,b)->a.optString("at").compareTo(b.optString("at")));
        JSONArray result=new JSONArray();for(JSONObject row:rows)result.put(row);return result;
    }
    /** Raw saved text of every conversation document, for "must not contain" checks. */
    protected String chatHistoryText() throws Exception {
        File dir=new File(context.getFilesDir(),"documents/chat");StringBuilder text=new StringBuilder(preferences.getString("daylist.chatHistory.v1",""));
        File[] files=dir.listFiles();if(files!=null)for(File file:files)if(file.getName().endsWith(".json")&&!file.getName().equals("legacy-v1.json"))text.append(new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8));
        return text.toString();
    }
    protected JSONObject database() throws Exception { return new JSONObject(preferences.getString("daylist.database.v1", "{\"tasks\":[],\"events\":[],\"transactions\":[]}")); }
    protected String businessOnly(String raw)throws Exception {JSONObject value=new JSONObject(raw);value.remove("operationHistory");return value.toString();}
    protected void closeNativeShare()throws Exception {
        long deadline=SystemClock.elapsedRealtime()+10000;String activity="";
        do{
            try(android.os.ParcelFileDescriptor.AutoCloseInputStream input=new android.os.ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys activity activities"))){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int length;while((length=input.read(buffer))!=-1)bytes.write(buffer,0,length);activity=bytes.toString("UTF-8");}
            if(activity.matches("(?s).*ResumedActivity[^\\n]*(ChooserActivity|ResolverActivity).*"))break;
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        assertTrue("Native share chooser must open before Back",activity.matches("(?s).*ResumedActivity[^\\n]*(ChooserActivity|ResolverActivity).*"));
        try(android.os.ParcelFileDescriptor.AutoCloseInputStream input=new android.os.ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4"))){while(input.read()!=-1){}}
        // Instrumentation may have launched the share chooser in another task;
        // explicitly return to the still-running app before interacting with it.
        context.startActivity(new android.content.Intent(context,MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK|android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
        deadline=SystemClock.elapsedRealtime()+10000;
        do{
            try(android.os.ParcelFileDescriptor.AutoCloseInputStream input=new android.os.ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys activity activities"))){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int length;while((length=input.read(buffer))!=-1)bytes.write(buffer,0,length);activity=bytes.toString("UTF-8");}
            if(activity.matches("(?s).*ResumedActivity[^\\n]*app.daylist.personal.uitest/.*"))break;
            SystemClock.sleep(100);
        }while(SystemClock.elapsedRealtime()<deadline);
        assertTrue("App must resume after share",activity.matches("(?s).*ResumedActivity[^\\n]*app.daylist.personal.uitest/.*"));
        InstrumentationRegistry.getInstrumentation().waitForIdleSync();SystemClock.sleep(500);
    }
    protected JSONArray records(String name) throws Exception { return database().getJSONArray(name); }
    protected void newTask(String title) throws Exception {
        click("button[aria-label='新建记录']"); button("任务要做的事，先放进清单"); form();
        fill("input[name=title]", title); submit(); saved();
    }
    protected void newTransaction(String title, String amount, boolean income) throws Exception {
        click("button[aria-label='新建记录']"); button("账目记录一笔收入或支出"); form();
        if (income) button("收入");
        fill("input[name=title]", title); fill("input[name=amount]", amount); submit(); saved();
    }
    protected void screenshot(String name) throws Exception {
        js("window.scrollTo(0,0);return true;");
        screenshotVisible(name);
    }
    protected void screenshotVisible(String name) throws Exception {
        boolean fits = Boolean.TRUE.equals(js("return document.documentElement.scrollWidth<=window.innerWidth+1;"));
        if (!fits) {
            String layout = String.valueOf(js("return {width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+1}).slice(-40).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,text:e.textContent.slice(0,100)}))};"));
            Files.write(new File(context.getExternalFilesDir(null),name+"-overflow.json").toPath(),layout.getBytes(StandardCharsets.UTF_8));
        }
        assertTrue("No horizontal page overflow",fits);
        CountDownLatch rendered = new CountDownLatch(1);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> web.postVisualStateCallback(0, new WebView.VisualStateCallback() {
            @Override public void onComplete(long requestId) { rendered.countDown(); }
        }));
        assertTrue("WebView frame not rendered", rendered.await(5, TimeUnit.SECONDS));
        // A running clock/music animation need not ever make the whole Android message queue idle.
        // The bounded WebView visual callback above already confirms the requested frame.
        try { InstrumentationRegistry.getInstrumentation().getUiAutomation().waitForIdle(300, 3000); }
        catch (java.util.concurrent.TimeoutException continuousAnimation) { }
        // Allow Android's compositor to present the WebView frame before capturing.
        SystemClock.sleep(500);
        Bitmap shot = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
        assertNotNull(shot);
        try (FileOutputStream stream = new FileOutputStream(new File(context.getExternalFilesDir(null), name + ".png"))) { shot.compress(Bitmap.CompressFormat.PNG,100,stream); }
        shot.recycle();
    }

    protected void choose(String label, String value) throws Exception {
        click("button[aria-label='"+label+"']");
        waitFor("document.querySelector('[data-choice-dialog]')!==null");
        click("[role=option][data-value='"+value+"']");
        waitFor("document.querySelector('[data-choice-dialog]')===null");
    }

    @Test public void taskCreateEditCompleteDeleteAndUndo() throws Exception {
        assertEquals("none", js("return getComputedStyle(document.querySelector('.desktop-note')).display;"));
        newTask("自动化：准备周报");
        assertEquals("自动化：准备周报", records("tasks").getJSONObject(0).getString("title"));
        click(".task-row .row-main"); form();
        fill("input[name=title]", "自动化：周报已整理"); fill("input[name=due]", today); button("重要"); fill("textarea[name=note]", "核对其他字段保留"); submit(); saved();
        assertEquals("high", records("tasks").getJSONObject(0).getString("priority"));
        click("button[aria-label='完成：自动化：周报已整理']");
        waitFor("document.querySelector(\"button[aria-label='标为未完成：自动化：周报已整理']\")!==null");
        assertEquals("done", records("tasks").getJSONObject(0).getString("status"));
        undoLatestManual(); waitFor("document.querySelector(\"button[aria-label='完成：自动化：周报已整理']\")!==null");
        assertEquals("todo", records("tasks").getJSONObject(0).getString("status"));
        screenshot("task-passed");
        click(".task-row .row-main"); form(); button("删除这条记录"); button("确认删除？再次点击删除"); saved();
        assertEquals(0, records("tasks").length()); undoLatestManual();
        waitFor("document.querySelector('.task-row')!==null");
        assertEquals("核对其他字段保留", records("tasks").getJSONObject(0).getString("note"));
    }

    @Test public void ledgerAmountsTotalsEditAndUndo() throws Exception {
        newTransaction("自动化午餐", "28.10", false);
        newTransaction("自动化收入", "100.00", true);
        page("记账");
        waitFor("document.querySelector('.ledger-total').textContent.includes('28.10')");
        assertEquals(2810, records("transactions").getJSONObject(0).getInt("amountCents"));
        assertEquals("income", records("transactions").getJSONObject(1).getString("kind"));
        assertTrue(js("return document.querySelector('.ledger-bottom').innerText;").toString().contains("71.90"));
        js("Array.from(document.querySelectorAll('.transaction-row')).find(e=>e.innerText.includes('自动化午餐')).click();return true;"); form();
        fill("input[name=amount]", "30.25"); submit(); saved();
        assertEquals(3025, records("transactions").getJSONObject(0).getInt("amountCents"));
        undoLatestManual(); waitFor("document.querySelector('.ledger-total').textContent.includes('28.10')");
        assertEquals(2810, records("transactions").getJSONObject(0).getInt("amountCents"));
        screenshot("ledger-passed");
    }

    @Test public void scheduleInvalidRangeConflictAndCrossDay() throws Exception {
        page("日程"); button("添加日程"); form();
        fill("input[name=title]", "自动化跨日阅读"); fill("input[name=start]", today+"T23:00"); fill("input[name=end]", today+"T22:00"); submit();
        waitFor("document.querySelector('[role=alert]')!==null"); assertEquals(0, records("events").length());
        String tomorrow = LocalDate.now().plusDays(1).toString();
        fill("input[name=end]", tomorrow+"T01:00"); submit(); saved();
        waitFor("document.querySelectorAll('.event-row').length===1");
        fill("input[aria-label='选择日程日期']", tomorrow);
        waitFor("document.querySelector('.event-row').textContent.includes('自动化跨日阅读')");
        button("添加日程"); form(); fill("input[name=title]", "自动化重叠检查"); fill("input[name=start]", tomorrow+"T00:30"); fill("input[name=end]", tomorrow+"T01:30"); submit();
        waitFor("document.querySelector('.warning')!==null"); assertEquals(1, records("events").length());
        button("仍然保存"); saved(); assertEquals(2, records("events").length());
        waitFor("document.querySelectorAll('.event-row').length===2");
        screenshot("schedule-passed");
    }

    @Test public void assistantSettingsAndNoKeyGuard() throws Exception {
        button("助手"); waitFor("document.querySelector('.chat-sheet')!==null");
        fill("textarea[aria-label='对助手说']", "明天整理周报"); click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('button[aria-label=\"模型服务\"]')!==null");
        assertEquals("zhipu", js("return document.querySelector('button[aria-label=\"模型服务\"]').dataset.value;"));
        fill("input[type=password]", "test-fake-key-never-sent"); choose("模型服务", "deepseek");
        assertEquals("", js("return document.querySelector('input[type=password]').value;"));
        assertTrue(js("return document.querySelector('.model-details').innerText;").toString().contains("DeepSeek V4.1 Flash"));
        assertTrue(js("return document.querySelector('.model-details').innerText;").toString().contains("deepseek-flash"));
        choose("选择模型", "deepseek-v4-pro");
        assertTrue(js("return document.querySelector('.model-details').innerText;").toString().contains("DeepSeek V4 Pro"));
        assertFalse(js("return document.querySelector('.settings-form').innerText;").toString().contains("转到 Flash"));
        button("保存设置"); saved();
        assertTrue(preferences.getString("daylist.ai.v2", "").contains("deepseek-v4-pro"));
        click("button[aria-label='打开设置']"); waitFor("document.querySelector('.settings-form')!==null");
        assertEquals("deepseek-v4-pro",js("return document.querySelector('button[aria-label=\"选择模型\"]').dataset.value;"));
        for(String provider:new String[]{"qwen","minimax","mimo","kimi","doubao"}) {
            fill("input[type=password]", "test-fake-key-never-sent");
            choose("模型服务", provider);
            assertEquals("",js("return document.querySelector('input[type=password]').value;"));
            assertTrue(Boolean.TRUE.equals(js("return document.querySelector('button[aria-label=\"选择模型\"]').dataset.optionCount>=2;")));
        }
        choose("模型服务", "deepseek"); screenshot("model-selection-passed");
        choose("模型服务", "qwen");
        assertTrue(js("return document.querySelector('.model-details').innerText;").toString().contains("2025-12-01"));
        choose("选择模型", "qwen-flash");
        assertTrue(js("return document.querySelector('.model-details').innerText;").toString().contains("2025-07-28"));
        screenshot("qwen-model-versions-passed");
        choose("模型服务", "deepseek");
        fill("input[type=password]", "test-fake-key-never-sent");button("保存设置");saved();
        button("助手");waitFor("document.querySelector('.chat-sheet')!==null");
        assertTrue(js("return document.querySelector('.chat-subheader').innerText;").toString().contains("DeepSeek V4.1 Flash"));
        screenshot("chat-model-version-passed");click(".sheet-header button");saved();
        click("button[aria-label='打开设置']");waitFor("document.querySelector('.settings-form')!==null");
        choose("模型服务", "zhipu"); button("保存设置"); saved();
        assertTrue(preferences.getString("daylist.ai.v2", "").contains("glm-4.7-flash"));
        assertFalse(preferences.getAll().toString().contains("test-fake-key"));
        click("button[aria-label='打开设置']"); waitFor("document.querySelector('.settings-form')!==null"); screenshot("settings-passed");
    }

    @Test public void billingBalanceAndCustomPicker() throws Exception {
        assertTrue(js("return document.querySelector('.topbar-brand').innerText;").toString().contains("弦记"));
        click("button[aria-label='打开设置']");waitFor("document.querySelector('.settings-form')!==null");
        choose("模型服务", "deepseek");
        click("button[aria-label='选择模型']");waitFor("document.querySelector('[data-choice-dialog]')!==null");
        assertEquals(0, ((Number)js("return document.querySelectorAll('.settings-form select').length;")).intValue());
        assertTrue(js("return document.querySelector('.choice-panel').innerText;").toString().contains("0813"));
        screenshot("custom-model-picker-passed");
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        waitFor("document.querySelector('[data-choice-dialog]')===null && document.querySelector('.settings-form')!==null");
        fill("input[type=password]", "test-instrumentation-no-real-key");
        js("const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp'){if(method==='get')return Promise.resolve({status:200,data:{is_available:true,balance_infos:[{currency:'CNY',total_balance:'12.3456',granted_balance:'2',topped_up_balance:'10.3456'}]}});return Promise.resolve({status:200,data:{usage:{prompt_tokens:1000,completion_tokens:100,prompt_cache_hit_tokens:200,prompt_cache_miss_tokens:800},choices:[{finish_reason:'stop',message:{content:'连接成功'}}]}});}return original.call(this,plugin,method,options);};return true;");
        button("查询余额");waitFor("document.querySelector('.balance-result')!==null");
        assertTrue(js("return document.querySelector('.balance-result').innerText;").toString().contains("12.3456"));
        assertFalse(preferences.getAll().toString().contains("12.3456"));
        screenshot("balance-mock-passed");
        fill("input[type=password]", "test-new-account");waitFor("document.querySelector('.balance-result')===null");
        click(".pricing-settings>summary");fill("input[aria-label='输入单价']","1");fill("input[aria-label='缓存单价']","0.1");fill("input[aria-label='输出单价']","2");
        button("保存此模型单价");waitFor("document.querySelector('.pricing-content').innerText.includes('单价已保存')");
        assertTrue(preferences.getString("daylist.rates.v1", "").contains("deepseek/deepseek-flash"));
        button("测试连接");waitFor("document.querySelector('.settings-form').innerText.includes('连接成功，可以保存')");
        assertTrue(js("return document.querySelector('.usage-details').innerText;").toString().contains("0.001020"));
        button("保存设置");saved();
        button("助手");waitFor("document.querySelector('.chat-sheet')!==null");
        fill("textarea[aria-label='对助手说']","只回复你好");click("button[aria-label='发送给助手']");waitFor("document.querySelector('.chat-entry.assistant .usage-details')!==null");
        assertTrue(js("return document.querySelector('.usage-details').innerText;").toString().contains("0.001020"));
        screenshot("billing-mock-passed");
        click(".sheet-header button");saved();click("button[aria-label='打开设置']");waitFor("document.querySelector('.settings-form')!==null");
        click(".pricing-settings>summary");assertTrue(js("return document.querySelector('.rate-preview').innerText;").toString().contains("缓存 0.1"));
        button("恢复内置价格");waitFor("document.querySelector('.pricing-content').innerText.includes('已恢复内置价格')");
        assertFalse(preferences.getString("daylist.rates.v1", "").contains("deepseek/deepseek-flash"));
        assertFalse(preferences.getAll().toString().contains("test-new-account"));
        assertTrue(js("return document.querySelector('.version-note').innerText;").toString().contains("琴弦"));
    }

    @Test public void categoryEditingAndFilters() throws Exception {
        newTask("工作周报"); click(".task-row .row-main"); form(); fill("input[name=category]","工作"); submit(); saved();
        newTask("生活采购"); page("任务");
        choose("筛选任务分类","工作"); waitFor("document.querySelectorAll('.task-row').length===1");
        assertTrue(js("return document.querySelector('.task-list').innerText;").toString().contains("工作周报"));
        assertFalse(js("return document.querySelector('.task-list').innerText;").toString().contains("生活采购"));
        screenshot("task-category-passed");
        newTransaction("午餐", "28", false); newTransaction("收入", "100", true); page("记账");
        choose("筛选账目分类","餐饮"); waitFor("document.querySelectorAll('.transaction-row').length===1");
        assertTrue(js("return document.querySelector('.category-summary').innerText;").toString().contains("28.00"));
        // Since 0.8.0 the overview deliberately retains all categories; only detail totals are filtered.
        assertTrue(js("return document.querySelector('.ledger-bottom').innerText;").toString().contains("100.00"));
        assertFalse(js("return document.querySelector('.ledger-subtotal').innerText;").toString().contains("100.00"));
        screenshot("ledger-category-passed");
        page("日程"); button("添加日程"); form(); fill("input[name=title]","跑步"); fill("input[name=category]","运动"); fill("input[name=start]",today+"T19:00");fill("input[name=end]",today+"T20:00");submit();saved();
        button("添加日程"); form(); fill("input[name=title]","开会"); fill("input[name=category]","工作");fill("input[name=start]",today+"T09:00");fill("input[name=end]",today+"T10:00");submit();saved();
        choose("筛选日程分类","运动"); waitFor("document.querySelectorAll('.event-row').length===1");
        assertTrue(js("return document.querySelector('.event-row').innerText;").toString().contains("跑步")); screenshot("schedule-category-passed");
    }

    // Opt-in only: the stdin helper provisions a credential to this isolated app's protected files.
    @Test public void liveDeepSeekClassification() throws Exception {
        File keyFile=new File(context.getFilesDir(),"live-api-key");
        assertTrue("Provision the isolated test credential first",keyFile.exists());
        String key;
        try { key=new String(Files.readAllBytes(keyFile.toPath()),StandardCharsets.UTF_8).trim(); }
        finally { Files.deleteIfExists(keyFile.toPath()); }
        assertFalse(key.isEmpty());
        click("button[aria-label='打开设置']");waitFor("document.querySelector('.settings-form')!==null");
        choose("模型服务", "deepseek");
        choose("选择模型", "deepseek-flash");
        fill("input[type=password]",key);button("测试连接");
        waitForLive("document.querySelector('.settings-form').innerText.includes('连接成功，可以保存')");
        assertTrue(Boolean.TRUE.equals(js("return document.querySelector('.usage-details').dataset.costKnown==='true';")));
        button("查询余额");waitForLive("document.querySelector('.balance-result')!==null");
        assertTrue(Boolean.TRUE.equals(js("return document.querySelector('.balance-total').textContent.includes('CNY') || document.querySelector('.balance-total').textContent.includes('USD');")));
        button("保存设置");saved();
        assertFalse("Key must not be persisted",preferences.getAll().toString().contains(key));
        button("助手");waitFor("document.querySelector('.chat-sheet')!==null");
        fill("textarea[aria-label='对助手说']","今天午餐花了28元，地铁6元，工资到账8000元；明天要交项目周报；明天晚上7点到8点跑步。帮我分别记好并自动分类。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelector('.receipts')?.textContent.includes('已保存 5 项操作')");
        String tomorrow=LocalDate.now().plusDays(1).toString();
        assertEquals(3,records("transactions").length());assertEquals(1,records("tasks").length());assertEquals(1,records("events").length());
        for(int i=0;i<3;i++) {
            JSONObject record=records("transactions").getJSONObject(i);
            int amount=record.getInt("amountCents");
            assertEquals(today,record.getString("date"));
            assertTrue(amount==2800||amount==600||amount==800000);
            assertEquals(amount==2800?"餐饮":amount==600?"交通":"工资",record.getString("category"));
            assertEquals(amount==800000?"income":"expense",record.getString("kind"));
        }
        assertEquals("工作",records("tasks").getJSONObject(0).getString("category"));assertEquals(tomorrow,records("tasks").getJSONObject(0).getString("due"));
        JSONObject event=records("events").getJSONObject(0);assertEquals("运动",event.getString("category"));assertEquals(tomorrow+"T19:00",event.getString("start"));assertEquals(tomorrow+"T20:00",event.getString("end"));
        assertTrue(Boolean.TRUE.equals(js("return Number(document.querySelector('.usage-details').dataset.calls)>=2 && document.querySelector('.usage-details').dataset.costKnown==='true';")));
        screenshot("live-deepseek-classification-passed");
        fill("textarea[aria-label='对助手说']","把刚才的午餐金额改成32元，其他保持不变。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelectorAll('.receipts').length===2");
        assertEquals(3,records("transactions").length());
        boolean found=false;for(int i=0;i<3;i++){JSONObject record=records("transactions").getJSONObject(i);if(record.getString("category").equals("餐饮")){assertEquals(3200,record.getInt("amountCents"));found=true;}}
        assertTrue(found);screenshot("live-deepseek-update-passed");
        String before=database().toString();
        fill("textarea[aria-label='对助手说']","今天买咖啡花了一些钱，帮我记下来。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelectorAll('.chat-entry.assistant').length===3 && !document.querySelector('.chat-progress')");
        assertEquals("Missing amount must ask before saving",before,database().toString());
        click(".sheet-header button");saved();page("记账");screenshot("live-deepseek-ledger-passed");
        click("button[aria-label='打开设置']");waitFor("document.querySelector('.settings-form')!==null");
        choose("选择模型", "deepseek-v4-pro");button("测试连接");
        waitForLive("document.querySelector('.settings-form').innerText.includes('连接成功，可以保存')");
        button("保存设置");saved();assertTrue(preferences.getString("daylist.ai.v2","").contains("deepseek-v4-pro"));
        button("助手");waitFor("document.querySelector('.chat-sheet')!==null");
        fill("textarea[aria-label='对助手说']","查一下今天餐饮类的账单，总共花了多少钱？");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelector('.chat-entry.assistant') && !document.querySelector('.chat-progress')");
        assertTrue(js("return document.querySelector('.chat-entry.assistant').innerText;").toString().contains("32"));
        assertEquals(before,database().toString());screenshot("live-deepseek-pro-query-passed");
        try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"live-deepseek-result.json"))){output.write(database().toString(2).getBytes(StandardCharsets.UTF_8));}
        assertFalse(preferences.getAll().toString().contains(key));key=null;
    }

    protected void waitForLive(String expression) throws Exception {
        long deadline=SystemClock.elapsedRealtime()+240000;
        do {
            if(Boolean.TRUE.equals(js("return !!("+expression+");")))return;
            if(Boolean.TRUE.equals(js("return !!document.querySelector('.chat-entry.error, .settings-form [role=alert]');")))fail("Real API error: "+js("return document.querySelector('.chat-entry.error, .settings-form [role=alert]').innerText;"));
            SystemClock.sleep(300);
        }while(SystemClock.elapsedRealtime()<deadline);
        fail("Real model did not produce expected result. Page: "+js("return document.body.innerText;"));
    }

    @Test public void nativeBackupExport() throws Exception {
        newTask("自动化备份检查");
        File backup = new File(context.getCacheDir(), "弦记备份-"+today+".json");
        Files.deleteIfExists(backup.toPath());
        click("button[aria-label='打开设置']"); button("导出数据备份");
        long deadline=SystemClock.elapsedRealtime()+10000;
        while(!backup.exists() && SystemClock.elapsedRealtime()<deadline) SystemClock.sleep(100);
        assertTrue("Native Filesystem backup missing", backup.exists());
        JSONObject restored = new JSONObject(new String(Files.readAllBytes(backup.toPath()), StandardCharsets.UTF_8));
        assertEquals("自动化备份检查", restored.getJSONArray("tasks").getJSONObject(0).getString("title"));
        screenshot("backup-passed");
    }

    @Test public void assistantToolsAndRollbackWithMockService() throws Exception {
        click("button[aria-label='打开设置']"); waitFor("document.querySelector('.settings-form')!==null");
        fill("input[type=password]", "test-instrumentation-no-real-key"); button("保存设置"); saved();
        // Test-only network double. Native Preferences and the app's real UI/tool loop remain active.
        js("window.testHttpCalls=[];window.testHttpStep=0;const native=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp'){window.testHttpCalls.push(options);return window.testModelResponse(options);}return native.call(this,plugin,method,options);};window.testReply=function(name,args){return {status:200,data:{usage:{prompt_tokens:1000,completion_tokens:100,prompt_cache_hit_tokens:200,prompt_cache_miss_tokens:800},choices:[{finish_reason:name?'tool_calls':'stop',message:name?{content:null,tool_calls:[{id:'mock-'+window.testHttpCalls.length,type:'function',function:{name,arguments:JSON.stringify(args)}}]}:{content:'已处理并保存。'}}]}};};return true;");
        js("window.testModelResponse=async()=>{const step=window.testHttpStep++;if(step===0)return window.testReply('create_task',{title:'自动化助手任务',category:'工作'});if(step===1)return window.testReply('create_transaction',{title:'自动化助手午餐',amountCents:1234,kind:'expense',category:'餐饮',date:"+JSONObject.quote(today)+"});if(step===2)return window.testReply('create_event',{title:'自动化助手阅读',category:'学习',start:"+JSONObject.quote(today+"T15:00")+",end:"+JSONObject.quote(today+"T16:00")+"});return window.testReply();};return true;");
        button("助手"); waitFor("document.querySelector('.chat-sheet')!==null");
        fill("textarea[aria-label='对助手说']", "添加任务，记午餐 12.34 元，安排下午三点到四点阅读"); click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('.receipts')?.textContent.includes('已保存 3 项操作')");
        assertEquals(1, records("tasks").length()); assertEquals(1, records("events").length());
        assertEquals(1234, records("transactions").getJSONObject(0).getInt("amountCents"));
        assertTrue(Boolean.TRUE.equals(js("return window.testHttpCalls.length===4 && window.testHttpCalls.every(c=>c.url==='https://open.bigmodel.cn/api/paas/v4/chat/completions'&&c.data.model==='glm-4.7-flash');")));
        assertEquals("4",js("return document.querySelector('.usage-details').dataset.calls;"));
        assertTrue(js("return document.querySelector('.usage-details').innerText;").toString().contains("费用估算"));
        screenshot("assistant-execution-passed");
        js("window.testHttpStep=0;window.testModelResponse=async(options)=>{const step=window.testHttpStep++;if(step===0)return window.testReply('query_records',{kind:'task',search:'自动化助手任务'});if(step===1){const tool=options.data.messages.filter(m=>m.role==='tool').pop();const id=JSON.parse(tool.content).records[0].id;return window.testReply('update_task',{id,changes:{title:'自动化助手已修改'}});}return window.testReply();};return true;");
        fill("textarea[aria-label='对助手说']", "将刚才的任务改名为自动化助手已修改"); click("button[aria-label='发送给助手']");
        waitFor("document.querySelectorAll('.receipts').length===2");
        assertEquals("自动化助手已修改", records("tasks").getJSONObject(0).getString("title"));
        js("window.testHttpStep=0;window.testModelResponse=async()=>{if(window.testHttpStep++===0)return window.testReply('create_task',{title:'不应该保存',category:'工作'});throw Error('simulated network loss');};return true;");
        fill("textarea[aria-label='对助手说']", "测试请求中断回滚"); click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('.chat-entry.error')!==null");
        assertEquals(1, records("tasks").length());
        assertEquals("自动化助手已修改", records("tasks").getJSONObject(0).getString("title"));
        assertTrue(js("return document.querySelector('.chat-entry.error .usage-details').innerText;").toString().contains("已知部分估算"));
        screenshot("assistant-rollback-passed");
    }


    @Test public void nightModeAndSystemAppearance() throws Exception {
        newTask("夜间模式记录");
        String before = database().toString();
        click("button[aria-label='打开设置']"); choose("外观模式", "dark");
        waitFor("document.documentElement.dataset.theme==='dark'");
        waitFor("document.querySelector('[aria-label=\"外观模式\"]').dataset.value==='dark' && !document.querySelector('[aria-label=\"外观模式\"]').disabled");
        assertEquals("dark", preferences.getString("daylist.appearance.v1", ""));
        assertEquals("rgb(20, 21, 25)", js("return getComputedStyle(document.querySelector('.sheet')).backgroundColor;"));
        screenshot("night-settings"); click(".sheet-header button"); saved();
        assertEquals("rgb(20, 21, 25)", js("return getComputedStyle(document.querySelector('.phone-surface')).backgroundColor;"));
        screenshot("night-home"); page("记账"); screenshot("night-ledger");
        click("button[aria-label='新建记录']"); button("账目记录一笔收入或支出"); form(); screenshot("night-editor");
        click(".sheet-header button"); saved();
        click("button[aria-label='打开设置']"); choose("外观模式", "light");
        waitFor("document.documentElement.dataset.theme==='light'");
        assertEquals("rgb(255, 255, 255)", js("return getComputedStyle(document.querySelector('.sheet')).backgroundColor;"));
        choose("外观模式", "system");
        android.app.UiModeManager manager = (android.app.UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        int original = manager.getNightMode();
        try {
            shell("cmd uimode night yes"); waitFor("document.documentElement.dataset.theme==='dark'");
            choose("外观模式", "light"); waitFor("document.documentElement.dataset.theme==='light'");
            choose("外观模式", "system"); waitFor("document.documentElement.dataset.theme==='dark'");
            shell("cmd uimode night no"); waitFor("document.documentElement.dataset.theme==='light'");
            assertEquals("system", preferences.getString("daylist.appearance.v1", ""));
        } finally { shell("cmd uimode night " + (original == 2 ? "yes" : original == 1 ? "no" : original == 3 ? "custom" : "auto")); }
        assertEquals(before, database().toString());
    }

    protected void shell(String command) throws Exception {
        try (android.os.ParcelFileDescriptor descriptor = InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
             java.io.FileInputStream stream = new java.io.FileInputStream(descriptor.getFileDescriptor())) {
            byte[] buffer = new byte[1024]; while (stream.read(buffer) != -1) { }
        }
    }

    @Test public void ledgerPeriodsAndEmptyCategories() throws Exception {
        page("记账");
        choose("筛选账目分类", "医疗");
        waitFor("document.querySelector('.empty').innerText.includes('所选期间暂无此类收支')");
        assertTrue(js("return document.querySelector('.ledger-total').textContent;").toString().contains("0.00"));
        assertEquals(0, ((Number) js("return document.querySelectorAll('select').length;")).intValue());
        choose("筛选账目分类", "");
        String[] dates = {"2026-12-27", "2026-12-28", "2027-01-03", "2027-01-04"};
        for (int i=0;i<dates.length;i++) {
            click("button[aria-label='新建记录']"); button("账目记录一笔收入或支出"); form();
            fill("input[name=title]", "周期账目"+i);fill("input[name=amount]", "10.01");fill("input[name=date]",dates[i]);
            fill("input[name=category]",i==0?"历史自定分类":"餐饮");submit();saved();
        }
        button("周"); fill("input[aria-label='选择周内日期']", "2027-01-01");
        waitFor("document.querySelectorAll('.transaction-row').length===2");
        assertTrue(js("return document.querySelector('.ledger-total').innerText;").toString().contains("20.02"));
        assertTrue(js("return document.querySelector('.period-range').innerText;").toString().contains("2026-12-28 — 2027-01-03"));
        choose("筛选账目分类", "历史自定分类");
        waitFor("document.querySelectorAll('.transaction-row').length===0");
        assertTrue(js("return document.querySelector('.ledger-total').innerText;").toString().contains("20.02"));
        assertTrue(js("return document.querySelector('.ledger-subtotal').innerText;").toString().contains("支出 ¥0.00"));
        choose("筛选账目分类", ""); screenshot("ledger-week-boundary");
        button("年");fill("input[aria-label='记账年份']","2027");
        waitFor("document.querySelectorAll('.transaction-row').length===2");
        screenshot("ledger-year"); button("日");fill("input[aria-label='记账日期']","2027-01-04");
        waitFor("document.querySelectorAll('.transaction-row').length===1");
        assertTrue(js("return document.querySelector('.ledger-total').innerText;").toString().contains("10.01"));
        button("月");fill("input[aria-label='记账月份']","2026-12");
        waitFor("document.querySelectorAll('.transaction-row').length===2");
        screenshot("ledger-month");
        click("button[aria-label='筛选账目分类']"); screenshot("ledger-category-picker");
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        waitFor("document.querySelector('[data-choice-dialog]')===null");
    }

    @Test public void createPersistenceFixture() throws Exception {
        newTask("自动化：冷启动后仍然存在");
        click("button[aria-label='打开设置']"); choose("外观模式", "dark");
        waitFor("document.documentElement.dataset.theme==='dark'");
        assertEquals(1, records("tasks").length());
    }

    @Test public void verifyPersistenceAfterProcessRestart() throws Exception {
        assertEquals("verify", InstrumentationRegistry.getArguments().getString("persistence"));
        waitFor("document.documentElement.dataset.theme==='dark'");
        assertEquals("dark", preferences.getString("daylist.appearance.v1", ""));
        waitFor("document.body.innerText.includes('自动化：冷启动后仍然存在')");
        assertEquals("自动化：冷启动后仍然存在", records("tasks").getJSONObject(0).getString("title"));
        screenshot("persistence-passed");
    }

    protected JSONObject tutoring() throws Exception { return database().getJSONObject("tutoring"); }

    protected void enableTutoring() throws Exception {
        click("button[aria-label='打开设置']");
        if(!Boolean.TRUE.equals(js("return document.querySelector('[aria-label=\"家教辅导模块\"]').getAttribute('aria-checked')==='true';"))) click("[role=switch][aria-label='家教辅导模块']");
        waitFor("document.querySelector('[aria-label=\"家教辅导模块\"]').getAttribute('aria-checked')==='true' && !document.querySelector('[role=switch]').disabled");
        click(".sheet-header button");saved();
    }
    protected void startTutoringAssistant() throws Exception {
        enableTutoring();
        click("button[aria-label='打开设置']"); waitFor("document.querySelector('.settings-form')!==null");
        fill("input[type=password]", "test-instrumentation-no-real-key"); button("保存设置"); saved();
        try(java.io.InputStream stream=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("tutoring-service.js")) {
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
            byte[] buffer=new byte[4096];int count;while((count=stream.read(buffer))!=-1)bytes.write(buffer,0,count);
            js(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
        }
        button("助手");waitFor("document.querySelector('.chat-sheet')!==null");
    }

    protected void tutoringChat(String text, boolean expectFailure) throws Exception {
        int old=((Number)js("return document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length;")).intValue();
        fill("textarea[aria-label='对助手说']",text);click("button[aria-label='发送给助手']");
        waitFor("document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length==="+(old+1)+" && !document.querySelector('.chat-progress')");
        assertEquals(expectFailure,Boolean.TRUE.equals(js("return [...document.querySelectorAll('.chat-entry.assistant,.chat-entry.error')].pop().classList.contains('error');")));
    }

    /** Since 0.7.0 a reply's per-item undo list sits folded under its result card. */
    protected void openChatUndo() throws Exception {
        js("document.querySelectorAll('details.chat-undo').forEach(d=>d.open=true);return true;");
    }

    protected void undoLatestChatOperation() throws Exception {
        openChatUndo();
        js("const card=[...document.querySelectorAll('.chat-operations')].pop();const row=card&&[...card.querySelectorAll('.chat-operation')].find(e=>e.querySelector('button'));if(!row)throw Error('No undo operation');row.querySelector('button').click();return true;");
        button("确认撤销");waitFor("document.querySelector('.chat-operation-done')!==null && !document.querySelector('.chat-operation-confirm')");
    }

    protected void closeChat() throws Exception {click(".sheet-header button");saved();}

    @Test public void tutoringAssistantLifecycleAndIncomePeriods() throws Exception {
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);
        assertEquals(1,tutoring().getJSONArray("projects").length());assertEquals(0,records("transactions").length());
        JSONObject session=tutoring().getJSONArray("sessions").getJSONObject(0);
        assertEquals(90,session.getInt("actualMinutes"));assertEquals(22500,session.getInt("expectedCents"));
        assertEquals(15000,session.getInt("hourlyRateCents"));
        tutoringChat("收到课程费用100元",false);assertEquals(1,records("transactions").length());
        tutoringChat("档案调价为每小时200元",false);
        assertEquals(20000,tutoring().getJSONArray("projects").getJSONObject(0).getInt("hourlyRateCents"));
        assertEquals(15000,tutoring().getJSONArray("sessions").getJSONObject(0).getInt("hourlyRateCents"));
        tutoringChat("更正为120元元旦到账",false);
        assertEquals(1,records("transactions").length());assertEquals(12000,records("transactions").getJSONObject(0).getInt("amountCents"));
        assertEquals("2026-01-01",records("transactions").getJSONObject(0).getString("date"));
        tutoringChat("查询跨年周收入",false);screenshot("tutoring-chat-lifecycle");closeChat();page("辅导");
        assertTrue(js("return document.querySelector('[data-testid=outstanding]').textContent;").toString().contains("105.00"));
        choose("接单来源","研学长");assertEquals(0,((Number)js("return document.querySelectorAll('.tutor-project-row').length;")).intValue());
        choose("接单来源","校友转介");click(".tutor-project-row");screenshot("tutoring-project-detail");
        button("收入汇总");fill("input[aria-label='收入统计日期']","2026-01-01");
        for(String label:new String[]{"日","周","月","年"}){button(label);assertTrue(js("return document.querySelector('[data-testid=period-income]').textContent;").toString().contains("120.00"));}
        button("周");assertTrue(js("return document.querySelector('.tutor-income-card').innerText;").toString().contains("2025-12-29 — 2026-01-04"));screenshot("tutoring-cross-year-income");
        fill("input[aria-label='收入统计日期']","2026-01-05");assertTrue(js("return document.querySelector('[data-testid=period-income]').textContent;").toString().contains("0.00"));
    }

    @Test public void tutoringAssistantRollbackCorrectionAndUndo() throws Exception {
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);tutoringChat("收到课程费用100元",false);
        String before=database().toString();tutoringChat("测试超额收款",true);assertEquals(before,database().toString());
        tutoringChat("测试修改后网络中断",true);assertEquals(before,database().toString());
        tutoringChat("撤销错误收款",false);assertEquals(1,tutoring().getJSONArray("payments").length());button("确认删除这 1 项");waitFor("document.querySelector('.deletion-card').textContent.includes('已确认删除')");assertEquals(0,tutoring().getJSONArray("payments").length());assertEquals(0,records("transactions").length());
        undoLatestChatOperation();closeChat();
        assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(1,records("transactions").length());
        page("辅导");click(".tutor-project-row");screenshot("tutoring-correction-undo");
    }

    @Test public void tutoringMilestoneBackupRestoreAndRestartFixture() throws Exception {
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);tutoringChat("收到课程费用100元",false);tutoringChat("新增保研辅导并确认应收",false);
        assertEquals(2,tutoring().getJSONArray("projects").length());assertEquals(2,tutoring().getJSONArray("sessions").length());
        assertTrue(tutoring().getJSONArray("sessions").getJSONObject(1).isNull("start"));closeChat();
        String original=database().toString();
        File backup=new File(context.getCacheDir(),"弦记备份-"+today+".json");
        Files.deleteIfExists(backup.toPath());
        click("button[aria-label='打开设置']");button("导出数据备份");
        long deadline=SystemClock.elapsedRealtime()+10000;while(!backup.exists()&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(100);
        JSONObject contents=new JSONObject(new String(Files.readAllBytes(backup.toPath()),StandardCharsets.UTF_8));
        assertEquals(database().toString(),contents.toString());
        closeNativeShare();
        if(Boolean.TRUE.equals(js("return !!document.querySelector('.sheet-header button');")))click(".sheet-header button");saved();button("助手");waitFor("document.querySelector('.chat-composer')!==null");tutoringChat("档案调价为每小时200元",false);closeChat();
        String changed=database().toString();assertNotEquals(original,changed);
        click("button[aria-label='打开设置']");
        js("const input=document.querySelector('input[type=file]');const dt=new DataTransfer();dt.items.add(new File(["+JSONObject.quote(original)+"],'personal-backup.json',{type:'application/json'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
        waitFor("document.querySelector('.import-counts')!==null");screenshot("tutoring-backup-confirmation");button("用此备份恢复");saved();assertEquals(businessOnly(original),businessOnly(database().toString()));
        undoLatestManual();waitFor("!document.querySelector('.toast button:disabled')");assertEquals(businessOnly(changed),businessOnly(database().toString()));
        // Keep the fixture for process restart and later same-package upgrade verification.
        assertTrue(preferences.edit().putString("acceptance.expectedDatabase",database().toString()).commit());
        page("辅导");screenshot("tutoring-project-list");
    }

    @Test public void verifyTutoringPersistenceAfterRestart() throws Exception {
        assertEquals("verify",InstrumentationRegistry.getArguments().getString("persistence"));
        assertEquals(preferences.getString("acceptance.expectedDatabase",""),database().toString());
        page("辅导");assertEquals(2,((Number)js("return document.querySelectorAll('.tutor-project-row').length;")).intValue());
        assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(10000,records("transactions").getJSONObject(0).getInt("amountCents"));
        screenshot("tutoring-persistence-passed");
    }

    @Test public void tutoringManualConflictAndNativeBack() throws Exception {
        enableTutoring();
        page("辅导");button("建立辅导档案");form();fill("input[name=title]","手工备用档案");fill("input[name=student]","测试同学");
        choose("档案接单来源","__custom");fill("input[name=customSource]","学弟妹转介");fill("input[name=hourlyRate]","80");fill("textarea[name=plan]","自定义辅导计划");submit();saved();
        click(".tutor-project-row");button("添加事项");form();fill("input[name=title]","手工课程");fill("input[name=start]",today+"T09:00");fill("input[name=end]",today+"T10:30");
        choose("辅导事项状态","done");fill("input[name=actualMinutes]","90");button("按单价和分钟计算预计费用");assertEquals("120.00",js("return document.querySelector('input[name=expected]').value;"));submit();saved();
        button("记录收款");form();submit();saved();assertEquals(12000,records("transactions").getJSONObject(0).getInt("amountCents"));
        button("添加事项");form();fill("input[name=title]","重叠课程");fill("input[name=start]",today+"T10:00");fill("input[name=end]",today+"T11:00");submit();
        waitFor("document.querySelector('.record-form .warning')!==null");assertEquals(1,tutoring().getJSONArray("sessions").length());
        button("仍然保存辅导事项");saved();assertEquals(2,tutoring().getJSONArray("sessions").length());
        button("添加事项");form();InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();saved();
        assertEquals("辅导",js("return document.querySelector('main').getAttribute('aria-label');"));screenshot("tutoring-manual-flow");
    }


    protected void phonePortrait() throws Exception {
        // MuMu may reset rotation when starting an app; set it after Activity launch.
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("wm user-rotation lock 0").close();
        waitFor("innerWidth<=400 && screen.width<screen.height");
    }
    @Test public void tutoringNativeTouchAndKeyboard() throws Exception {
        phonePortrait();
        enableTutoring();
        page("辅导");button("建立辅导档案");form();
        JSONObject point=(JSONObject)js("const el=document.querySelector('input[name=title]');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:(r.left+r.width/2)*devicePixelRatio,y:(r.top+r.height/2)*devicePixelRatio};");
        int[] origin=new int[2];InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getLocationOnScreen(origin));
        int x=origin[0]+point.getInt("x"),y=origin[1]+point.getInt("y");
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input tap "+x+" "+y).close();
        waitFor("document.activeElement?.name==='title'");
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input text AndroidTouchTest").close();
        waitFor("document.querySelector('input[name=title]').value==='AndroidTouchTest'");
        // The keyboard may make the resized viewport shorter than its width.
        assertTrue("Phone portrait screen",Boolean.TRUE.equals(js("return screen.width<screen.height && innerWidth<=400;")));
        screenshot("tutoring-native-touch-keyboard");
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();SystemClock.sleep(300);
        assertTrue(Boolean.TRUE.equals(js("return document.querySelector('[data-testid=project-form]')!==null;")));
        fill("input[name=student]","原生触控测试");submit();saved();
        assertEquals("AndroidTouchTest",tutoring().getJSONArray("projects").getJSONObject(0).getString("title"));
    }

}
