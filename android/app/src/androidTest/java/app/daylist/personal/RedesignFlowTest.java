package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import org.json.*;
import org.junit.Test;

/**
 * 2026-10 redesign (Claude Code): Today tab and 「更多」 overflow, layered Android back,
 * record form without native selects, assistant Stop, global focus bar, immersive panels,
 * and chat history v2 migration. Written for the next authorized acceptance; not yet run.
 */
public class RedesignFlowTest extends WellnessFlowTest {
    private void back() throws Exception {
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
        SystemClock.sleep(350);
    }
    private void enableModules(String... labels) throws Exception {
        click("button[aria-label='打开设置']");
        for (String label : labels) {
            click("button[aria-label='" + label + "模块']");
            waitFor("document.querySelector('button[aria-label=\"" + label + "模块\"]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=\"" + label + "模块\"]').disabled");
        }
        click(".sheet-header button"); saved();
    }

    @Test public void todayTabOverflowAndLayeredBack() throws Exception {
        assertEquals("今天", js("return document.querySelector('main').getAttribute('aria-label');"));
        assertEquals("page", js("return document.querySelector(\"nav.bottom-nav button[aria-label='回到今天']\").getAttribute('aria-current');"));
        enableModules("家教辅导", "健身", "专注");
        assertEquals(6, ((Number) js("return document.querySelectorAll('nav.bottom-nav button').length;")).intValue());
        assertEquals("更多", js("return [...document.querySelectorAll('nav.bottom-nav button')].pop().textContent.trim();"));
        page("专注");
        assertEquals("page", js("return [...document.querySelectorAll('nav.bottom-nav button')].pop().getAttribute('aria-current');"));
        screenshot("redesign-overflow-focus");
        click("button[aria-label='打开设置']"); waitFor("document.querySelector('.settings-screen')!==null");
        click("button[aria-label='外观模式']"); waitFor("document.querySelector('[data-choice-dialog]')!==null");
        back(); waitFor("document.querySelector('[data-choice-dialog]')===null && document.querySelector('.settings-screen')!==null");
        back(); saved();
        back(); waitFor("document.querySelector('main').getAttribute('aria-label')==='今天'");
        assertEquals(Boolean.TRUE, js("return !document.querySelector('.desktop-note') || getComputedStyle(document.querySelector('.desktop-note')).display==='none';"));
    }

    @Test public void recordFormHasNoNativeSelectAndKeepsPriorityCategoryAndLink() throws Exception {
        click("button[aria-label='新建记录']"); button("任务要做的事，先放进清单"); form();
        assertEquals(0, ((Number) js("return document.querySelectorAll('.record-form select').length;")).intValue());
        fill("input[name=title]", "重设计样本任务");
        js("[...document.querySelectorAll('.record-form .chip-row .chip')].find(b=>b.textContent.trim()==='学习').click();return true;");
        button("重要"); submit(); saved();
        JSONObject task = records("tasks").getJSONObject(0);
        assertEquals("high", task.getString("priority"));
        assertEquals("学习", task.getString("category"));
        click("button[aria-label='新建记录']"); button("日程给一段时间安排好去处"); form();
        fill("input[name=title]", "关联样本日程");
        choose("关联任务", task.getString("id"));
        submit(); saved();
        assertEquals(task.getString("id"), records("events").getJSONObject(0).getString("taskId"));
        screenshot("redesign-record-form-saved");
    }

    @Test public void stoppingAssistantSavesNothingAndIsNotCollectedAsIssue() throws Exception {
        startTutoringAssistant();
        String before = database().toString();
        js("const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){if(p==='CapacitorHttp'){window.stuckCalls=(window.stuckCalls||0)+1;return new Promise(()=>{});}return previous.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='对助手说']", "今天午餐 30 元，帮我记一下");
        click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('button[aria-label=\"停止回复\"]')!==null");
        waitFor("window.stuckCalls===1");
        click("button[aria-label='停止回复']");
        waitFor("!document.querySelector('.chat-progress') && [...document.querySelectorAll('.chat-entry.error')].pop()?.textContent.includes('已停止')");
        assertEquals(before, database().toString());
        assertFalse(js("return [...document.querySelectorAll('.chat-entry.error')].pop().querySelector('.issue-report-action').textContent;").toString().contains("已记录"));
        fill("textarea[aria-label='对助手说']", "第二次也停止");
        click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('button[aria-label=\"停止回复\"]')!==null");
        waitFor("window.stuckCalls===2");
        closeChat();
        waitFor("document.querySelector('.assistant-running-bar')!==null");
        screenshot("redesign-assistant-running-bar");
        js("[...document.querySelectorAll('.assistant-running-bar button')].find(b=>b.textContent.trim()==='停止').click();return true;");
        waitFor("document.querySelector('.assistant-running-bar')===null");
        assertEquals(before, database().toString());
        assertEquals(2, ((Number) js("return window.stuckCalls;")).intValue());
    }

    @Test public void focusBarControlsTimerAndImmersiveBackClosesPanelFirst() throws Exception {
        enable("专注"); focus("全局计时样本", "25");
        page("今天"); waitFor("document.querySelector('.focus-bar')!==null");
        screenshot("redesign-focus-bar");
        click("button[aria-label='暂停专注']");
        waitFor("document.querySelector(\"button[aria-label='继续专注']\")!==null");
        assertEquals("paused", records("focusSessions").getJSONObject(0).getString("status"));
        click(".focus-bar-main"); waitFor("document.querySelector('.focus-immersive-sheet')!==null");
        button("背景音乐"); waitFor("document.querySelector('.focus-stage-panel')!==null");
        back(); waitFor("document.querySelector('.focus-stage-panel')===null && document.querySelector('.focus-immersive-sheet')!==null");
        back(); waitFor("document.querySelector('.focus-immersive-sheet')===null");
        assertEquals(1, records("focusSessions").length());
        assertEquals("paused", records("focusSessions").getJSONObject(0).getString("status"));
        page("专注"); waitFor("document.querySelector('.focus-bar')===null");
    }

    @Test public void legacyChatArchiveMigratesOnLaunchAndStaysResumable() throws Exception {
        JSONObject config = new JSONObject().put("provider", "deepseek").put("model", "deepseek-flash");
        JSONArray legacy = new JSONArray()
            .put(new JSONObject().put("id", "m1").put("sessionId", "morning").put("at", "2026-10-01T01:00:00.000Z").put("config", config).put("role", "user").put("text", "上午安排"))
            .put(new JSONObject().put("id", "m2").put("sessionId", "morning").put("at", "2026-10-01T01:00:05.000Z").put("config", config).put("role", "assistant").put("text", "好的，已了解"))
            .put(new JSONObject().put("id", "e1").put("sessionId", "evening").put("at", "2026-10-01T12:00:00.000Z").put("config", config).put("role", "user").put("text", "晚上记账"));
        String raw = legacy.toString();
        deleteRecursively(new File(context.getFilesDir(), "documents/chat"));
        assertTrue(preferences.edit().putString("daylist.chatHistory.v1", raw).remove("daylist.chatStore.version").commit());
        scenario.recreate(); scenario.onActivity(a -> web = a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null");
        waitFor("true"); SystemClock.sleep(800);
        assertNull(preferences.getString("daylist.chatHistory.v1", null));
        assertEquals("2", preferences.getString("daylist.chatStore.version", ""));
        assertEquals(raw, new String(Files.readAllBytes(new File(context.getFilesDir(), "documents/chat/legacy-v1.json").toPath()), StandardCharsets.UTF_8));
        assertEquals(3, chatHistory().length());
        button("助手"); waitFor("document.querySelector('.chat-sheet')!==null");
        button("历史对话"); waitFor("document.querySelectorAll('.conversation-row').length===2");
        js("[...document.querySelectorAll('.conversation-select')].find(e=>e.querySelector('strong').textContent==='上午安排').click();return true;");
        waitFor("!document.querySelector('.conversation-sheet') && document.querySelectorAll('.chat-entry').length===2");
        screenshot("redesign-migrated-history");
    }

    @Test public void assistantWaitAllowsManualTaskAndStopKeepsIt() throws Exception {
        startTutoringAssistant();
        js("const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){if(p==='CapacitorHttp')return new Promise(()=>{});return previous.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='对助手说']", "帮我查看今天的任务");
        click("button[aria-label='发送给助手']");
        waitFor("document.querySelector('button[aria-label=\"停止回复\"]')!==null");
        closeChat();
        newTask("等待助手期间手动保存的任务");
        String manual = database().toString();
        assertTrue(manual.contains("等待助手期间手动保存的任务"));
        js("[...document.querySelectorAll('.assistant-running-bar button')].find(b=>b.textContent.trim()==='停止').click();return true;");
        waitFor("document.querySelector('.assistant-running-bar')===null");
        assertEquals(manual, database().toString());
    }

    @Test public void priorityOnlyDraftHasProtectionAndRevertingItIsClean() throws Exception {
        click("button[aria-label='新建记录']"); button("任务要做的事，先放进清单"); form();
        button("重要"); back();
        waitFor("document.querySelector('[data-discard-confirmation]')!==null");
        button("继续编辑"); button("普通"); back(); saved();
        assertEquals(0, records("tasks").length());
    }

    @Test public void assistantCommitMergesUnrelatedManualWrite() throws Exception {
        startTutoringAssistant();
        js("const native=window.Capacitor.nativePromise;let step=0;window.Capacitor.nativePromise=function(p,m,o){if(p!=='CapacitorHttp')return native.call(this,p,m,o);const reply=()=>({status:200,data:{choices:[{finish_reason:step++===0?'tool_calls':'stop',message:step===1?{content:null,tool_calls:[{id:'merge-one',type:'function',function:{name:'create_transaction',arguments:JSON.stringify({title:'助手餐费',amountCents:2550,date:'" + today + "',kind:'expense',category:'餐饮'})}}]}:{content:'已登记餐费。'}}]}});if(step===0)return new Promise(resolve=>window.releaseAssistant=()=>resolve(reply()));return Promise.resolve(reply());};return true;");
        fill("textarea[aria-label='对助手说']", "帮我记录午餐25.50元"); click("button[aria-label='发送给助手']");
        waitFor("!!window.releaseAssistant"); closeChat(); newTask("网络等待时保留的手动任务");
        js("window.releaseAssistant();return true;"); waitFor("!document.querySelector('.assistant-running-bar')");
        button("助手"); waitFor("document.querySelector('.chat-entry.assistant .receipts')!==null");
        assertEquals(1, records("tasks").length()); assertEquals(1, records("transactions").length());
        assertEquals(2550, records("transactions").getJSONObject(0).getInt("amountCents"));
        undoLatestChatOperation();
        assertEquals(1, records("tasks").length()); assertEquals(0, records("transactions").length());
        screenshot("redesign-concurrent-merge-and-independent-undo");
    }

    @Test public void assistantQueryConflictKeepsManualEditAndExplains() throws Exception {
        newTask("待修改样本");
        String id = records("tasks").getJSONObject(0).getString("id");
        startTutoringAssistant();
        js("const native=window.Capacitor.nativePromise;let step=0;window.Capacitor.nativePromise=function(p,m,o){if(p!=='CapacitorHttp')return native.call(this,p,m,o);const current=step++;const reply={status:200,data:{choices:[{finish_reason:current<2?'tool_calls':'stop',message:current<2?{content:null,tool_calls:[{id:'conflict-'+current,type:'function',function:{name:current===0?'query_records':'update_task',arguments:JSON.stringify(current===0?{kind:'task'}:{id:" + JSONObject.quote(id) + ",changes:{title:'助手迟到改名'}})}}]}:{content:'已更新任务。'}}]}};return current===1?new Promise(resolve=>window.releaseConflict=()=>resolve(reply)):Promise.resolve(reply);};return true;");
        fill("textarea[aria-label='对助手说']", "把待修改样本改名为助手迟到改名"); click("button[aria-label='发送给助手']");
        waitFor("!!window.releaseConflict"); closeChat(); page("任务"); click(".task-row .row-main"); form();
        fill("input[name=title]", "手动保存的新名称"); submit(); saved();
        String manual = database().toString(); js("window.releaseConflict();return true;"); waitFor("!document.querySelector('.assistant-running-bar')");
        button("助手"); waitFor("document.querySelector('.chat-entry.error')!==null");
        assertEquals(manual, database().toString());
        assertTrue(js("return document.querySelector('.chat-entry.error').textContent;").toString().contains("本轮未保存"));
        screenshot("redesign-query-conflict-keeps-manual-record");
    }

    @Test public void moduleSwitchCancelsWaitingTurnAndLateReplyCannotWrite() throws Exception {
        startTutoringAssistant(); String before = database().toString();
        js("const native=window.Capacitor.nativePromise;window.lateCalls=0;window.Capacitor.nativePromise=function(p,m,o){if(p!=='CapacitorHttp')return native.call(this,p,m,o);window.lateCalls++;return new Promise(resolve=>window.releaseLate=()=>resolve({status:200,data:{choices:[{finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:'late',type:'function',function:{name:'create_task',arguments:JSON.stringify({title:'不应保存的迟到任务',category:'工作'})}}]}}]}}));};return true;");
        fill("textarea[aria-label='对助手说']", "新增一项工作任务"); click("button[aria-label='发送给助手']");
        waitFor("!!window.releaseLate"); closeChat();
        click("button[aria-label='打开设置']"); click("button[aria-label='任务模块']");
        waitFor("document.querySelector('button[aria-label=任务模块]').getAttribute('aria-checked')==='false' && !document.querySelector('button[aria-label=任务模块]').disabled");
        click(".sheet-header button"); saved();
        waitFor("!document.querySelector('.assistant-running-bar')");
        js("window.releaseLate();return true;"); SystemClock.sleep(500);
        button("助手"); waitFor("document.querySelector('.chat-sheet')!==null");
        assertEquals(0, ((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());
        assertEquals(before, database().toString()); assertEquals(1, ((Number)js("return window.lateCalls;")).intValue());
        assertTrue(chatHistoryText().contains("已停止"));
        assertEquals(0, issueStore().getJSONArray("records").length());
        screenshot("redesign-cancelled-turn-does-not-mix-conversations");
    }

    @Test public void largeTextScreensAndUnsavedFormStayUsable() throws Exception {
        String title = "长标题检查：整理课程安排与本周学习资料，保留全部内容并继续复习";
        newTask(title);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> web.getSettings().setTextZoom(130));
        try {
            page("任务"); screenshot("redesign-large-text-tasks");
            click(".task-row .row-main"); form(); fill("textarea[name=note]", "长备注：".repeat(90));
            screenshot("redesign-large-text-editor"); back();
            waitFor("document.querySelector('[data-discard-confirmation]')!==null"); button("继续编辑");
            assertEquals("长备注：".repeat(90), js("return document.querySelector('textarea[name=note]').value;"));
            submit(); saved();
            screenshot("redesign-large-text-saved-note");
            click("button[aria-label='打开设置']"); choose("外观模式", "light");
            screenshot("redesign-large-text-settings-light"); click(".sheet-header button"); saved();
            button("助手"); screenshot("redesign-large-text-assistant-light"); closeChat();
        } finally {
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> web.getSettings().setTextZoom(100));
        }
    }

    private void deleteRecursively(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteRecursively(child);
        file.delete();
    }
}
