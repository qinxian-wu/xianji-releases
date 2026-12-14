package app.daylist.personal;

import static org.junit.Assert.*;
import androidx.test.platform.app.InstrumentationRegistry;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.json.*;
import org.junit.Test;

/** Synthetic .uitest fixtures only. Written, not executed until this batch is confirmed. */
public class Maintenance045FlowTest extends AppFlowTest {
    private void reload()throws Exception{scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");}
    private void fixture()throws Exception{
        try(java.io.InputStream input=InstrumentationRegistry.getInstrumentation().getContext().getAssets().open("maintenance-045.json")){
            java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[4096];int n;while((n=input.read(buffer))!=-1)bytes.write(buffer,0,n);
            String data=new String(bytes.toByteArray(),StandardCharsets.UTF_8).replace("@DAY@",today).replace("@PREV@",LocalDate.now().minusDays(1).toString());
            assertTrue(preferences.edit().putString("daylist.database.v1",data).commit());
        }
        reload();enableTutoring();
    }
    private void ring(String title)throws Exception{click(".distribution-card[aria-label='"+title+"'] .distribution-toggle button:last-child");waitFor("document.querySelector('.distribution-card[aria-label=\""+title+"\"] svg')!==null");}
    private String total(String title)throws Exception{return js("return document.querySelector('.distribution-card[aria-label=\""+title+"\"] .distribution-center strong').textContent;").toString();}
    private void chartShot(String title,String name)throws Exception{js("document.querySelector('.distribution-card[aria-label=\""+title+"\"]').scrollIntoView({block:'center'});return true;");screenshotVisible(name);}
    private void legend(String title,String name)throws Exception{js("const root=document.querySelector('.distribution-card[aria-label=\""+title+"\"]');const row=[...root.querySelectorAll('.distribution-legend button')].find(b=>b.querySelector('span').textContent.startsWith("+JSONObject.quote(name)+"));if(!row)throw Error('Missing legend');row.click();return true;");}
    private void reply(String text)throws Exception{js("window.maintenanceReply="+JSONObject.quote(text)+";if(!window.maintenanceMock){const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp'){window.maintenanceCalls=(window.maintenanceCalls||0)+1;return Promise.resolve({status:200,data:{choices:[{finish_reason:'stop',message:{content:window.maintenanceReply}}]}});}return previous.call(this,plugin,method,options);};window.maintenanceMock=true;}return true;");}

    @Test public void distributionsFilterAndClipWithEmptyPeriodAndThemes()throws Exception{
        fixture();phonePortrait();click("button[aria-label='打开设置']");choose("外观模式","light");click(".sheet-header button");saved();page("记账");ring("支出分类分布");assertEquals("¥30.00",total("支出分类分布"));
        assertEquals(2,((Number)js("return new Set([...document.querySelectorAll('.distribution-ring circle[role=button]')].map(c=>c.getAttribute('stroke'))).size;")).intValue());
        legend("支出分类分布","餐饮");waitFor("document.querySelector('.ledger-subtotal').textContent.includes('20.00')");assertEquals("¥30.00",total("支出分类分布"));
        assertFalse(js("return document.querySelector('main').textContent;").toString().contains("合成交通"));
        button("返回收支总览");waitFor("document.querySelectorAll('.transaction-row').length===4");
        button("收入分类");assertEquals("¥1,050.00",total("收入分类分布"));
        legend("收入分类分布","辅导收入");waitFor("document.querySelectorAll('.transaction-row').length===1 && document.querySelector('.ledger-subtotal').textContent.includes('50.00')");
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        waitFor("document.querySelectorAll('.transaction-row').length===4 && document.querySelector('.ledger-total').textContent.includes('30.00')");
        for(String period:new String[]{"日","周","年","月"}){button(period);assertEquals("¥30.00",total("支出分类分布"));}
        click("button[aria-label='下一月']");assertEquals("¥0.00",total("支出分类分布"));assertFalse(js("return document.querySelector('main').innerHTML;").toString().contains("NaN"));
        click("button[aria-label='上一月']");chartShot("支出分类分布","distribution-ledger-light");
        page("任务");ring("任务完成分布");assertEquals("2 件",total("任务完成分布"));legend("任务完成分布","已完成");waitFor("document.querySelector('.task-list').textContent.includes('合成完成')&&!document.querySelector('.task-list').textContent.includes('合成待办')");
        page("日程");button("列表");ring("日程时间分布");assertEquals("1.5 小时",total("日程时间分布"));
        click("button[aria-label='打开设置']");choose("外观模式","dark");click(".sheet-header button");saved();chartShot("日程时间分布","distribution-calendar-dark");
    }
    @Test public void tutoringDistributionsOnlyCountMinutesAndReceivedIncome()throws Exception{
        fixture();page("辅导");click(".tutoring-hours-panel>summary");ring("已完成课时分布");assertEquals("1.5 小时",total("已完成课时分布"));
        choose("课时图表分组","category");legend("已完成课时分布","保研辅导");assertTrue(js("return document.querySelector('.distribution-details').textContent;").toString().contains("90 分钟"));
        button("收入汇总");ring("收入到账分布");assertEquals("¥1,050.00",total("收入到账分布"));legend("收入到账分布","校友转介");assertEquals(1,((Number)js("return document.querySelectorAll('.tutor-receipt').length;")).intValue());
        choose("收入图表分组","category");assertEquals(2,((Number)js("return document.querySelectorAll('.tutor-receipt').length;")).intValue());
        click("button[aria-label='打开设置']");click("[aria-label='记账模块']");waitFor("document.querySelector('[aria-label=\"记账模块\"]').getAttribute('aria-checked')==='false'");click(".sheet-header button");saved();
        assertEquals("¥50.00",total("收入到账分布"));assertEquals(1,((Number)js("return document.querySelectorAll('.tutor-receipt').length;")).intValue());chartShot("收入到账分布","distribution-tutoring-income");
    }
    @Test public void sourceMergePreservesLinksAndHistoricalLessonEditPreservesUnknownTime()throws Exception{
        fixture();newTask("来源合并前的无关合成任务");page("辅导");String sessions=tutoring().getJSONArray("sessions").toString(),payments=tutoring().getJSONArray("payments").toString(),transactions=records("transactions").toString();
        click(".tutoring-source-settings>summary");js("[...document.querySelectorAll('.tutoring-source-row')].find(r=>r.firstElementChild.textContent.startsWith('校友转介')).querySelector('button').click();return true;");form();fill("input[name=sourceName]","研学长");button("保存并合并来源");saved();
        assertEquals("研学长",tutoring().getJSONArray("projects").getJSONObject(0).getString("organization"));assertEquals(sessions,tutoring().getJSONArray("sessions").toString());assertEquals(payments,tutoring().getJSONArray("payments").toString());assertEquals(transactions,records("transactions").toString());
        assertFalse(tutoring().getJSONArray("sources").toString().contains("校友转介"));
        js("[...document.querySelectorAll('.tutoring-source-row')].find(r=>r.firstElementChild.textContent.startsWith('保研人')).querySelectorAll('button')[1].click();return true;");button("确认删除来源");
        click(".tutor-project-row");click(".tutor-session-main");form();assertEquals(today,js("return document.querySelector('[name=due]').value;"));assertEquals(Boolean.TRUE,js("return !document.querySelector('[name=start]')&&!document.querySelector('[name=reminderAt]');"));fill("textarea[name=note]","补录日期和分钟，保持未知时钟");submit();saved();
        assertTrue(tutoring().getJSONArray("sessions").getJSONObject(0).isNull("start"));assertEquals(90,tutoring().getJSONArray("sessions").getJSONObject(0).getInt("actualMinutes"));reload();assertFalse(tutoring().getJSONArray("sources").toString().contains("保研人"));
    }
    @Test public void feedbackSaveAndCloseFailureKeepsDraftAndRetryPersists()throws Exception{
        startTutoringAssistant();reply("好的。");tutoringChat("合成反馈指令",false);click(".issue-report-action");waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");closeChat();
        click("button[aria-label='打开设置']");click(".issue-settings>summary");click(".issue-item>summary");fill("input[aria-label='测试人员昵称']","测试员合成");fill("textarea[aria-label='问题补充说明']","保存按钮和关闭一起检查");
        js("window.failMaintenanceSave=true;const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='DocumentStore'&&method==='write'&&options.name==='issues/store'&&window.failMaintenanceSave){window.failMaintenanceSave=false;return Promise.reject(Error('synthetic full'));}return previous.call(this,plugin,method,options);};return true;");
        click(".sheet-header button");button("保存并关闭");waitFor("document.querySelector('[data-discard-confirmation] .error-text')!==null");assertEquals("保存按钮和关闭一起检查",js("return document.querySelector('textarea[aria-label=\"问题补充说明\"]').value;"));
        JSONObject old=issueStore();assertEquals("",old.getString("testerName"));assertEquals("",old.getJSONArray("records").getJSONObject(0).getString("note"));
        button("保存并关闭");saved();JSONObject next=issueStore();assertEquals("测试员合成",next.getString("testerName"));assertEquals("保存按钮和关闭一起检查",next.getJSONArray("records").getJSONObject(0).getString("note"));
        click("button[aria-label='打开设置']");click(".issue-settings>summary");fill("input[aria-label='测试人员昵称']","修改后的合成昵称");button("保存全部更改");waitFor("document.querySelector('.issue-settings').dataset.unsavedFeedback==='false'");
    }
    @Test public void falseCreatedReplyHasNoWriteAndIsRecordedAfterBoundedRepair()throws Exception{
        startTutoringAssistant();String before=database().toString();reply("已建立辅导档案。应用确认已保存的操作回执：[]");tutoringChat("确认建立测试同学的保研辅导档案，自接单每小时200元",true);
        assertEquals(before,database().toString());assertEquals(2,((Number)js("return window.maintenanceCalls;")).intValue());waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");
        JSONObject report=issueStore().getJSONArray("records").getJSONObject(0);assertEquals(0,report.getInt("savedOperations"));assertTrue(report.getJSONObject("assistant").getString("modelOutput").contains("已建立"));
        reply("请补充学生姓名。");tutoringChat("再安排一个辅导",false);assertEquals("0",js("return [...document.querySelectorAll('.execution-state')].pop().dataset.savedOperations;"));
    }
    @Test public void illustratedGuideIsReadableAndLeavesSettingsAndDataUnchanged()throws Exception{
        fixture();phonePortrait();String before=database().toString();click("button[aria-label='打开设置']");choose("外观模式","light");click(".guide-entry");waitFor("document.querySelector('[data-guide-chapter=start]')!==null");screenshot("guide-overview-light");
        int chapters=((Number)js("return document.querySelectorAll('.guide-chapters button').length;")).intValue();assertEquals(10,chapters);
        assertEquals(Boolean.TRUE,js("const t=document.querySelector('.guide-chapters').innerText;return t.includes('日记与节律') && !t.includes('专注');"));
        for(int i=1;i<chapters;i++){click(".guide-next");waitFor("document.querySelector('.guide-footer>span').textContent.startsWith('"+(i+1)+" /')");assertTrue(((Number)js("return document.querySelectorAll('.guide-steps>li').length;")).intValue()>=3);assertEquals(Boolean.TRUE,js("return document.querySelector('.guide-illustration svg,.guide-donut')!==null || document.querySelector('.guide-illustration').textContent.length>20;"));}
        assertTrue(js("return document.querySelector('.guide-content').textContent;").toString().contains("保存并关闭"));click(".guide-next");waitFor("document.querySelector('.guide-sheet')===null");assertTrue(Boolean.TRUE.equals(js("return !!document.querySelector('.settings-content');")));
        choose("外观模式","dark");click(".guide-entry");js("document.querySelectorAll('.guide-chapters button')[3].click();return true;");waitFor("document.querySelector('[data-guide-chapter=ledger]')!==null");screenshot("guide-ledger-dark");
        js("document.querySelectorAll('.guide-chapters button')[8].click();return true;");assertTrue(js("return document.querySelector('.guide-content').textContent;").toString().contains("不含 Key、聊天、附件和问题记录"));shell("input keyevent 4");waitFor("document.querySelector('.guide-sheet')===null");assertEquals(before,database().toString());
    }
}
