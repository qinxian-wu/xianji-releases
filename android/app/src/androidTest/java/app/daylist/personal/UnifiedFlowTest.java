package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.Intent;
import android.app.NotificationManager;
import android.os.SystemClock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import org.json.JSONObject;
import org.json.JSONArray;
import org.junit.Test;

/** Feature acceptance against an isolated app, using the real bridge, storage and UI. */
public class UnifiedFlowTest extends AppFlowTest {
    @Test public void liveDeepSeekUnifiedWorkflow() throws Exception {
        // Reuses the opt-in credential and tests both ordinary records and the new module.
        liveDeepSeekClassification();
        enableTutoring();settings();choose("选择模型","deepseek-flash");button("保存设置");saved();button("助手");
        fill("textarea[aria-label='对助手说']","建立课程辅导档案：测试小禾数学，学生测试小禾，自接单，每小时150元；今天10点到11点30分的函数课已经完成，实际上课90分钟，预计应收225元，还没有收款。请建立档案和这次辅导事项，不要另建普通任务、日程或收入。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelector('.chat-entry.assistant') && !document.querySelector('.chat-progress')");
        assertEquals(1,tutoring().getJSONArray("projects").length());assertEquals(1,tutoring().getJSONArray("sessions").length());assertEquals(22500,tutoring().getJSONArray("sessions").getJSONObject(0).getInt("expectedCents"));assertEquals(0,tutoring().getJSONArray("payments").length());
        fill("textarea[aria-label='对助手说']","测试小禾刚才那次函数课，今天已实际收到100元，剩余待收，帮我记录。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelectorAll('.chat-entry.assistant').length===2 && !document.querySelector('.chat-progress')");assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(10000,tutoring().getJSONArray("payments").getJSONObject(0).getInt("amountCents"));assertEquals(4,records("transactions").length());
        fill("textarea[aria-label='对助手说']","刚才小禾那笔到账填错了，实际到账是120元，日期不变，请更正原收款，不要新增一笔。");click("button[aria-label='发送给助手']");
        waitForLive("document.querySelectorAll('.chat-entry.assistant').length===3 && !document.querySelector('.chat-progress')");assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(12000,tutoring().getJSONArray("payments").getJSONObject(0).getInt("amountCents"));assertEquals(4,records("transactions").length());
        screenshot("live-deepseek-tutoring-correction");closeChat();settings();switchModule("家教辅导",false);click(".sheet-header button");saved();
        String before=database().toString();button("助手");fill("textarea[aria-label='对助手说']","给测试小禾再添加一节明天10点到11点的家教课。");click("button[aria-label='发送给助手']");waitForLive("document.querySelector('.chat-entry.assistant') && !document.querySelector('.chat-progress')");assertEquals(before,database().toString());
        screenshot("live-deepseek-disabled-module");
    }
    private void settings() throws Exception {click("button[aria-label='打开设置']");waitFor("document.querySelector('.module-settings')!==null");}
    private void switchModule(String name,boolean enabled) throws Exception {
        click("[role=switch][aria-label='"+name+"模块']");
        waitFor("document.querySelector('[role=switch][aria-label=\""+name+"模块\"]').getAttribute('aria-checked')==='"+enabled+"' && !document.querySelector('[role=switch]').disabled");
    }
    private void bridge(String plugin,String method,String options) throws Exception {
        js("window.nativeCheck=null;window.Capacitor.nativePromise("+JSONObject.quote(plugin)+","+JSONObject.quote(method)+","+options+").then(value=>window.nativeCheck={ok:true,value},error=>window.nativeCheck={ok:false,error:String(error)});return true;");
        waitFor("window.nativeCheck!==null");assertTrue(js("return window.nativeCheck.ok;").equals(true));
    }
    @Test public void modulesNavigationPersistenceAndNoDataLoss() throws Exception {
        newTask("模块关闭后必须保留");String before=database().toString();
        assertEquals(4,((Number)js("return document.querySelectorAll('nav button').length;")).intValue());
        settings();switchModule("家教辅导",true);screenshot("modules-four-settings");click(".sheet-header button");saved();
        assertEquals(5,((Number)js("return document.querySelectorAll('nav button').length;")).intValue());
        page("任务");settings();switchModule("任务",false);click(".sheet-header button");saved();
        assertFalse(js("return document.querySelector('main').getAttribute('aria-label');").equals("任务"));
        settings();switchModule("日程",false);switchModule("记账",false);click(".sheet-header button");saved();
        assertEquals(2,((Number)js("return document.querySelectorAll('nav button').length;")).intValue());page("辅导");screenshot("modules-tutoring-only");
        click("button[aria-label='新建记录']");assertFalse(js("return document.querySelector('.quick-options').innerText;").toString().contains("要做的事"));click(".sheet-header button");saved();
        settings();switchModule("家教辅导",false);click(".sheet-header button");saved();
        waitFor("document.querySelector('.modules-empty')!==null && !document.querySelector('nav')");
        assertEquals(before,database().toString());screenshot("modules-all-off");
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.modules-empty')!==null");
        settings();switchModule("任务",true);click(".sheet-header button");saved();page("任务");waitFor("document.querySelector('.task-row').textContent.includes('模块关闭后必须保留')");
        assertEquals(before,database().toString());screenshot("modules-one-restored");
    }
    @Test public void encryptedKeyNativeRoundtripAndRemoval() throws Exception {
        settings();choose("模型服务","deepseek");fill("input[type=password]","instrumentation-fake-secret-only");click(".checkbox-setting input");button("保存设置");saved();
        String encrypted=context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).getString("deepseek","");
        assertFalse(encrypted.isEmpty());assertFalse(encrypted.contains("instrumentation-fake-secret-only"));assertFalse(preferences.getAll().toString().contains("instrumentation-fake-secret-only"));
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");
        settings();waitFor("document.querySelector('.checkbox-setting input').checked && document.querySelector('input[type=password]').value==='instrumentation-fake-secret-only'");
        choose("模型服务","qwen");waitFor("document.querySelector('input[type=password]').value===''");
        choose("模型服务","deepseek");waitFor("document.querySelector('input[type=password]').value==='instrumentation-fake-secret-only'");
        click(".checkbox-setting input");button("保存设置");saved();assertFalse(context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).contains("deepseek"));
        bridge("SecretVault","setKey","{provider:'qwen',key:'synthetic-key'}");
        context.getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE).edit().putString("qwen","broken").commit();
        settings();choose("模型服务","qwen");waitFor("document.querySelector('.settings-form').textContent.includes('已保存的 Key 无法读取')");
        fill("input[type=password]","synthetic-replacement");click(".checkbox-setting input");button("保存设置");saved();
        bridge("SecretVault","getKey","{provider:'qwen'}");assertEquals("synthetic-replacement",js("return window.nativeCheck.value.key;"));
    }
    @Test public void automaticRecoveryAndRepeatTaskUndo() throws Exception {
        newTask("需要找回的记录");click(".task-row .row-main");form();button("删除这条记录");button("确认删除？再次点击删除");saved();assertEquals(0,records("tasks").length());
        settings();click(".recovery-settings:not(.weekly-backup-settings)>summary");js("const b=[...document.querySelectorAll('.recovery-settings:not(.weekly-backup-settings) .setting-action')].find(b=>b.textContent.includes('已删除'));if(!b)throw Error('backup missing');b.click();return true;");
        waitFor("document.querySelector('.recovery-confirm')!==null");button("确认替换当前记录");waitFor("!document.querySelector('.recovery-confirm')");click(".sheet-header button");saved();assertEquals(1,records("tasks").length());
        click(".task-row .row-main");form();fill("input[name=due]",today);choose("重复安排","daily");submit();saved();
        page("任务");click(".tab-filter button:nth-child(3)");click("button[aria-label='完成：需要找回的记录']");waitFor("document.querySelectorAll('.task-row').length===2");assertEquals(2,records("tasks").length());
        undoLatestManual();waitFor("document.querySelector('.toast').textContent.includes('已撤销')");assertEquals(1,records("tasks").length());assertEquals("todo",records("tasks").getJSONObject(0).getString("status"));
        screenshot("recovery-repeat-undo");
    }
    @Test public void reminderScheduleDisableAndActualDelivery() throws Exception {
        // Actual inexact alarm on the isolated device; no change to the host clock.
        String at=LocalDateTime.now().plusMinutes(1).withSecond(0).withNano(0).format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm"));
        newTask("自动化到期提醒");click(".task-row .row-main");form();fill("input[name=reminderAt]",at);submit();saved();
        settings();button("开启本机提醒");waitFor("document.querySelector('.settings-content').textContent.includes('关闭本机提醒')");
        JSONArray items=new JSONArray(context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).getString("items","[]"));assertEquals(1,items.length());
        switchModule("任务",false);waitForNativeItems(0);switchModule("任务",true);waitForNativeItems(1);click(".sheet-header button");saved();
        // Exercise receiver dispatch directly; the real device reboot is checked separately.
        new ReminderReceiver().onReceive(context,new Intent(Intent.ACTION_BOOT_COMPLETED));
        androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME);
        NotificationManager manager=context.getSystemService(NotificationManager.class);long end=SystemClock.elapsedRealtime()+150000;
        while(manager.getActiveNotifications().length==0&&SystemClock.elapsedRealtime()<end)SystemClock.sleep(500);
        assertTrue("System must deliver actual scheduled notification",manager.getActiveNotifications().length>0);
        assertEquals("自动化到期提醒",manager.getActiveNotifications()[0].getNotification().extras.getString("android.title"));
        context.startActivity(new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));waitFor("document.visibilityState==='visible'");
        settings();switchModule("任务",false);waitForNativeItems(0);assertEquals(0,manager.getActiveNotifications().length);screenshot("reminder-module-disabled");
    }
    @Test public void historyArchiveRestoreAndClearConfirmation() throws Exception {
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);closeChat();
        waitFor("!document.querySelector('.chat-progress')");
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");
        button("助手");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());button("历史对话");waitFor("document.querySelector('.conversation-select')!==null");click(".conversation-select");waitFor("document.querySelector('.chat-entry.assistant .receipts')!==null");assertTrue(js("return document.querySelector('.receipts').innerText;").toString().contains("辅导档案"));
        button("新对话");closeChat();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");
        button("助手");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());closeChat();
        settings();click(".history-settings>summary");waitFor("document.querySelectorAll('.history-entry').length===2");screenshot("history-archive-fees");
        button("清空已保存的助手历史");assertTrue(chatHistory().length()>0);button("确认清空？再次点击删除全部历史");waitFor("document.querySelectorAll('.history-entry').length===0");assertEquals(0,chatHistory().length());assertEquals(1,tutoring().getJSONArray("projects").length());
    }
    @Test public void repeatedCalendarBatchAndUndo() throws Exception {
        page("日程");button("列表");button("添加日程");form();fill("input[name=title]","每周复盘");choose("重复安排","weekly");fill("input[name=repeatCount]","3");submit();saved();
        assertEquals(3,records("events").length());String series=records("events").getJSONObject(0).getString("seriesId");assertFalse(series.isEmpty());for(int i=1;i<3;i++)assertEquals(series,records("events").getJSONObject(i).getString("seriesId"));
        undoLatestManual();waitFor("document.querySelectorAll('.event-row').length===0");assertEquals(0,records("events").length());
    }
    @Test public void disabledModuleAgentCallRollsBackOnAndroid() throws Exception {
        settings();switchModule("任务",false);fill("input[type=password]","synthetic-test-only");button("保存设置");saved();
        js("const native=window.Capacitor.nativePromise;window.Capacitor.nativePromise=(plugin,method,options)=>plugin==='CapacitorHttp'?Promise.resolve({status:200,data:{choices:[{finish_reason:'tool_calls',message:{tool_calls:[{id:'1',type:'function',function:{name:'create_task',arguments:JSON.stringify({title:'不应写入',category:'工作'})}}]}}]}}):native.call(window.Capacitor,plugin,method,options);return true;");
        button("助手");fill("textarea[aria-label='对助手说']","帮我处理一条记录");click("button[aria-label='发送给助手']");waitFor("document.querySelector('.chat-entry.error')!==null");assertTrue(js("return document.querySelector('.chat-entry.error').innerText;").toString().contains("模块已关闭"));assertEquals(0,records("tasks").length());screenshot("disabled-agent-guard");
    }
    private void waitForNativeItems(int count) throws Exception {long deadline=SystemClock.elapsedRealtime()+8000;do{if(new JSONArray(context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).getString("items","[]")).length()==count)return;SystemClock.sleep(100);}while(SystemClock.elapsedRealtime()<deadline);fail("Unexpected native reminder count");}
}
