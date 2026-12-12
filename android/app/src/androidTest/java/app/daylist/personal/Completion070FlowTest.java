package app.daylist.personal;

import static org.junit.Assert.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import org.json.JSONArray;
import org.junit.Test;

public class Completion070FlowTest extends WellnessFlowTest {
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");


    @Test public void todayNowCardPrefersUpcomingEventThenOverdueTasks() throws Exception {
        assertEquals(Boolean.TRUE, js("return !document.querySelector('.now-card');"));
        click("button[aria-label='新建记录']"); button("任务要做的事，先放进清单"); form();
        fill("input[name=title]", "此刻逾期样本"); fill("input[name=due]", java.time.LocalDate.now().minusDays(2).toString());
        submit(); saved();
        waitFor("document.querySelector('.now-card.is-overdue')?.textContent.includes('此刻逾期样本')");

        LocalDateTime start = LocalDateTime.now().plusMinutes(30);
        click("button[aria-label='新建记录']"); button("日程给一段时间安排好去处"); form();
        fill("input[name=title]", "此刻日程样本");
        fill("input[name=start]", start.format(MINUTE)); fill("input[name=end]", start.plusMinutes(60).format(MINUTE));
        submit(); saved();
        waitFor("document.querySelector('.now-card.is-soon')?.textContent.includes('此刻日程样本')");
        screenshot("today-now-card");
        click(".now-card");
        waitFor("document.querySelector('main').getAttribute('aria-label')==='日程'");
    }

    @Test public void assistantCompletionWaitsForDurableReplyBeforeRestart() throws Exception {
        startTutoringAssistant();
        js("const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){if(!window.heldReply&&p==='DocumentStore'&&m==='write'&&o.name.startsWith('chat/s-')&&JSON.parse(o.text).some(e=>e.role==='assistant')){window.heldReply=true;return new Promise((resolve,reject)=>{window.releaseReply=()=>original.call(this,p,m,o).then(resolve,reject);});}return original.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='对助手说']", "建立课程档案并完成首次辅导"); click("button[aria-label='发送给助手']");
        waitFor("typeof window.releaseReply==='function'");
        assertEquals("Request must remain pending while the final reply cannot be stored", Boolean.TRUE, js("return !!document.querySelector('.chat-progress');"));
        assertEquals(0, ((Number) js("return document.querySelectorAll('.chat-entry.assistant').length;")).intValue());
        js("window.releaseReply();return true;");
        waitFor("!document.querySelector('.chat-progress') && !!document.querySelector('.receipts')");
        closeChat(); scenario.recreate(); scenario.onActivity(a -> web = a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null"); button("助手"); button("历史对话");
        waitFor("document.querySelector('.conversation-select')!==null"); click(".conversation-select");
        waitFor("document.querySelector('.receipts')?.textContent.includes('辅导档案')");
        assertEquals(1, tutoring().getJSONArray("projects").length()); screenshot("assistant070-durable-reply-restored");
    }

    @Test public void fitnessChipsFilterAndListsAreGrouped() throws Exception {
        // Fresh defaults are in memory until the first business save.
        newTask("运动筛选持久化前置样本");
        enable("健身");
        js("[...document.querySelectorAll('main .segmented button')].find(b=>b.textContent.includes('我的运动')).click();return true;");
        waitFor("document.querySelectorAll('main .exercise-section').length>1");
        assertEquals(0, ((Number) js("return document.querySelectorAll('main select').length;")).intValue());
        JSONArray catalog = records("exerciseCatalog");
        int cardio = 0;
        for (int i = 0; i < catalog.length(); i++) if ("有氧训练".equals(catalog.getJSONObject(i).getString("category"))) cardio++;
        assertTrue(cardio > 0);
        js("[...document.querySelectorAll('.exercise-chips .chip')].find(b=>b.textContent.trim()==='有氧训练').click();return true;");
        waitFor("document.querySelectorAll('main .exercise-library .record-actions-wrap').length===" + cardio);
        js("[...document.querySelectorAll('.exercise-chips .chip')].find(b=>b.textContent.trim()==='全部').click();return true;");
        waitFor("document.querySelectorAll('main .exercise-library .record-actions-wrap').length===" + catalog.length());
        button("添加运动");
        waitFor("document.querySelectorAll('.exercise-add-panel .list-group-label').length>1");
        closeTopSheet();
        screenshot("fitness-grouped-library");
    }

    private void closeTopSheet() throws Exception {
        js("[...document.querySelectorAll('.sheet')].at(-1).querySelector('.sheet-header button').click();return true;");
        saved();
    }
}
