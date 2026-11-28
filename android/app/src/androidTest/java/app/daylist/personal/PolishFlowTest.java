package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import android.os.SystemClock;
import android.view.inputmethod.InputMethodManager;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;

/** Regression tests for accidental dismissal, monthly recurrence and demo isolation. */
public class PolishFlowTest extends AppFlowTest {
    private void settings() throws Exception {click("button[aria-label='打开设置']");waitFor("document.querySelector('.module-settings')!==null");}
    private void confirmDiscard() throws Exception {waitFor("document.querySelector('[data-discard-confirmation]')!==null");}
    private void nativeBack() throws Exception {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
            ((InputMethodManager)context.getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(web.getWindowToken(),0);
            web.clearFocus();
        });
        SystemClock.sleep(250);
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
    }
    @Test public void unsavedRecordSurvivesEveryDismissPath() throws Exception {
        phonePortrait();
        click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();
        fill("input[name=title]","还没保存的任务");fill("textarea[name=note]","误触不能丢");
        click(".sheet-header button");confirmDiscard();assertEquals(0,records("tasks").length());
        screenshot("unsaved-record-confirmation");button("继续编辑");
        assertEquals("误触不能丢",js("return document.querySelector('textarea[name=note]').value;"));
        nativeBack();confirmDiscard();nativeBack();waitFor("document.querySelector('[data-discard-confirmation]')===null");
        js("document.querySelector('.scrim').click();return true;");confirmDiscard();button("继续编辑");
        js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return true;");confirmDiscard();button("继续编辑");submit();saved();
        assertEquals(1,records("tasks").length());assertEquals("误触不能丢",records("tasks").getJSONObject(0).getString("note"));
        click(".task-row .row-main");form();fill("input[name=title]","更改后放弃");click(".sheet-header button");confirmDiscard();button("放弃更改");saved();
        assertEquals("还没保存的任务",records("tasks").getJSONObject(0).getString("title"));
        click(".task-row .row-main");form();fill("input[name=title]","临时改动");fill("input[name=title]","还没保存的任务");click(".sheet-header button");saved();
        click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();click(".sheet-header button");saved();
    }
    @Test public void tutoringChoicesAndPaymentDraftAreProtected() throws Exception {
        phonePortrait();
        enableTutoring();page("辅导");button("建立辅导档案");form();choose("计费方式","manual");
        nativeBack();confirmDiscard();button("继续编辑");assertEquals("manual",js("return document.querySelector('[aria-label=计费方式]').dataset.value;"));
        click(".sheet-header button");confirmDiscard();button("放弃更改");saved();assertFalse("Discarded draft must not create a database",preferences.contains("daylist.database.v1"));
        startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);closeChat();page("辅导");click(".tutor-project-row");button("记录收款");form();
        fill("input[name=amount]","50.01");click(".sheet-header button");confirmDiscard();assertEquals(0,tutoring().getJSONArray("payments").length());
        button("继续编辑");assertEquals("50.01",js("return document.querySelector('input[name=amount]').value;"));submit();saved();
        assertEquals(5001,records("transactions").getJSONObject(0).getInt("amountCents"));
        assertEquals(1,tutoring().getJSONArray("payments").length());screenshot("protected-tutoring-payment-saved");
    }
    @Test public void editingMonthlyOccurrenceKeepsMonthEndAnchor() throws Exception {
        page("任务");button("添加任务");form();fill("input[name=title]","每月月底对账");fill("input[name=due]","2027-01-31");choose("重复安排","monthly");submit();saved();
        click("button[aria-label='完成：每月月底对账']");waitFor("document.querySelector('.task-row')?.innerText.includes('2027年2月28日')");
        assertEquals("2027-02-28",records("tasks").getJSONObject(1).getString("due"));
        click(".task-row .row-main");form();fill("textarea[name=note]","修改二月备注，仍在每月31日");submit();saved();
        assertEquals(31,records("tasks").getJSONObject(1).getJSONObject("repeat").getInt("anchorDay"));
        click("button[aria-label='完成：每月月底对账']");waitFor("document.querySelector('.task-row')?.innerText.includes('2027年3月31日')");assertEquals("2027-03-31",records("tasks").getJSONObject(2).getString("due"));
        click(".task-row .row-main");form();fill("input[name=due]","2027-03-20");submit();saved();assertEquals(20,records("tasks").getJSONObject(2).getJSONObject("repeat").getInt("anchorDay"));
        screenshot("monthly-anchor-edit-preserved");
    }
    @Test public void exampleModeCannotChangeRealReminders() throws Exception {
        newTask("真实提醒不能被示例替换");click(".task-row .row-main");form();fill("input[name=reminderAt]",java.time.LocalDate.now().plusDays(1)+"T09:00");submit();saved();
        settings();button("开启本机提醒");waitFor("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='关闭本机提醒'&&!b.disabled)");
        String original=context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).getString("items","");assertTrue(original.contains("真实提醒不能被示例替换"));
        String originalDb=database().toString();button("看看示例数据");saved();settings();waitFor("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='关闭本机提醒')");
        assertEquals(Boolean.TRUE,js("return Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='关闭本机提醒').disabled;"));
        js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='关闭本机提醒').click();return true;");
        assertEquals(original,context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE).getString("items",""));assertTrue(ReminderScheduler.enabled(context));assertEquals(originalDb,database().toString());
        screenshot("demo-reminders-isolated");click(".sheet-header button");saved();button("退出示例");settings();waitFor("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='关闭本机提醒')");
        assertEquals(Boolean.FALSE,js("return Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='关闭本机提醒').disabled;"));
    }
    @Test public void failedInstructionCanBeEditedWithoutResending() throws Exception {
        assistantToolsAndRollbackWithMockService();
        String original=(String)js("return Array.from(document.querySelectorAll('.chat-entry.user .chat-bubble')).slice(-1)[0].textContent;");
        String before=database().toString();
        js("window.retryNetworkCalls=0;window.testModelResponse=async()=>{window.retryNetworkCalls++;return window.testReply();};return true;");
        click(".chat-entry.error .retry-instruction");
        assertEquals(original,js("return document.querySelector('.chat-composer textarea').value;"));assertEquals(0,((Number)js("return window.retryNetworkCalls;")).intValue());assertEquals(before,database().toString());
        screenshot("failed-instruction-edit");
    }
}
