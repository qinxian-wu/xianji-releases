package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import java.time.LocalDate;
import org.json.*;
import org.junit.Test;

/** Synthetic everyday flows only. AppFlowTest validates the isolated package before setup. */
public class Everyday120AcceptanceTest extends Diary100AcceptanceTest {
    private void nativeBack120() throws Exception {
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
    }
    private void nativeTap120(String selector) throws Exception {
        String q=JSONObject.quote(selector);
        waitFor("document.querySelector("+q+") && !document.querySelector("+q+").disabled");
        js("document.querySelector("+q+").scrollIntoView({block:'center'});return true;");
        SystemClock.sleep(320);
        JSONObject point=(JSONObject)js("const e=document.querySelector("+q+"),r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Obscured control');return {x:x*devicePixelRatio,y:y*devicePixelRatio};");
        int[] origin=new int[2];
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getLocationOnScreen(origin));
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input tap "+(origin[0]+point.getInt("x"))+" "+(origin[1]+point.getInt("y"))).close();
    }
    private void layout120(String selector) throws Exception {
        assertEquals(Boolean.TRUE,js("const items=[...document.querySelectorAll("+JSONObject.quote(selector)+")];return items.length>0 && items.every(e=>e.getBoundingClientRect().right<=innerWidth+1 && e.scrollWidth<=e.clientWidth+2);"));
    }
    private void task120(String name,int offset) throws Exception {
        click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();
        fill("input[name=title]",name);fill("input[name=due]",LocalDate.now().plusDays(offset).toString());
        submit();saved();
    }
    @Test public void todayScopesResetStaleFiltersAndKeepUndatedTasks() throws Exception {
        phonePortrait();
        task120("合成逾期",-1);task120("合成今天",0);task120("合成将来",1);newTask("没有日期");
        page("任务");choose("筛选任务分类","工作");fill("input[aria-label=搜索任务]","不应沿用");
        click(".tab-filter button:nth-child(2)");page("今天");
        waitFor("document.querySelector('.today-tile strong').textContent.includes('3')");
        nativeTap120(".today-tile");
        waitFor("document.querySelectorAll('.task-list .task-row').length===3 && document.querySelector('.task-date-filter button').dataset.value==='inbox'");
        assertFalse(String.valueOf(js("return document.querySelector('.task-list').innerText;")).contains("合成将来"));
        choose("筛选任务日期","next");
        waitFor("document.querySelectorAll('.task-row').length===1 && document.querySelector('.task-row').innerText.includes('合成将来')");
        page("今天");click(".now-card.is-overdue");
        waitFor("document.querySelectorAll('.task-row').length===1 && document.querySelector('.task-row').innerText.includes('合成逾期')");
        page("今天");button("全部任务");waitFor("document.querySelectorAll('.task-row').length===4");
        screenshot("everyday120-tasks");
    }
    @Test public void plannerLinksTaskChecksDraftAndSupportsUndo() throws Exception {
        phonePortrait();newTask("准备读书分享");page("任务");click(".record-more");button("找空档安排");
        click("[aria-label=后一天]");button("60 分钟");
        String tomorrow=LocalDate.now().plusDays(1).toString();
        waitFor("document.querySelector('.plan-slot')?.innerText.includes('09:00')");
        screenshotVisible("everyday120-plan");nativeTap120(".plan-slot");form();
        assertEquals("准备读书分享",js("return document.querySelector('input[name=title]').value;"));
        assertEquals(tomorrow+"T08:00",js("return document.querySelector('input[name=start]').value;"));
        assertEquals(tomorrow+"T09:00",js("return document.querySelector('input[name=end]').value;"));
        assertEquals(0,records("events").length());
        fill("input[name=start]",tomorrow+"T08:15");nativeBack120();
        waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");
        submit();saved();
        waitFor("document.querySelector('main').getAttribute('aria-label')==='日程' && document.querySelector('.event-row')?.textContent.includes('准备读书分享')");
        JSONObject event=records("events").getJSONObject(0);
        assertEquals(records("tasks").getJSONObject(0).getString("id"),event.getString("taskId"));
        assertEquals(tomorrow+"T08:15",event.getString("start"));
        assertEquals("todo",records("tasks").getJSONObject(0).getString("status"));
        screenshot("everyday120-calendar");restart();
        assertEquals(1,records("events").length());undoLatestManual();
        assertEquals(0,records("events").length());assertEquals(1,records("tasks").length());
    }
    @Test public void plannerIgnoresCategoryHandlesFullRangeAndRechecksConflicts() throws Exception {
        phonePortrait();page("日程");button("列表");
        String tomorrow=LocalDate.now().plusDays(1).toString();
        fill("[aria-label=选择日程日期]",tomorrow);button("添加日程");form();
        fill("input[name=title]","已有安排");fill("input[name=start]",tomorrow+"T08:00");
        fill("input[name=end]",tomorrow+"T10:00");submit();saved();choose("筛选日程分类","运动");
        waitFor("!document.querySelector('.event-row')");click(".calendar-availability");
        waitFor("document.querySelector('.plan-slot')?.textContent.includes('10:00')");
        fill("[aria-label=查找结束]","10:00");waitFor("!!document.querySelector('.slot-empty')");
        fill("[aria-label=查找结束]","07:00");waitFor("!!document.querySelector('.time-planner [role=alert]')");
        fill("[aria-label=查找结束]","12:00");click(".plan-slot");form();
        fill("input[name=title]","手动改到冲突时间");fill("input[name=start]",tomorrow+"T09:30");submit();
        waitFor("document.querySelector('.record-form')?.innerText.includes('已有安排')");
        assertEquals(1,records("events").length());
        click(".sheet-header button");button("放弃更改");saved();
        page("今天");click(".today-tile:nth-child(2)");
        waitFor("document.querySelector('[aria-label=筛选日程分类]').dataset.value===''");
        assertEquals(LocalDate.now().toString(),js("return document.querySelector('.timetable-column.is-today').dataset.day;"));
    }
    @Test public void ledgerExactLookupAndTrendPreservePeriodAndCents() throws Exception {
        phonePortrait();newTransaction("合成 Coffee", "12.30",false);newTransaction("合成收入","12.30",true);
        String past=LocalDate.now().minusMonths(2).toString();
        click("button[aria-label='新建记录']");button("账目记录一笔收入或支出");form();
        fill("input[name=title]","历史 Coffee");fill("input[name=amount]","12.30");fill("input[name=date]",past);submit();saved();
        String before=database().toString();page("记账");nativeTap120(".lookup-open");
        fill("input[aria-label=搜索账目]"," ＣｏＦＦＥＥ   餐饮 ");fill("input[aria-label=精确金额]","12.3");
        waitFor("document.querySelectorAll('.lookup-entry').length===2 && document.querySelector('.lookup-totals').textContent.includes('24.60')");
        screenshotVisible("everyday120-lookup");button("本期");
        waitFor("document.querySelectorAll('.lookup-entry').length===1");
        fill("input[aria-label=精确金额]","¥");waitFor("!!document.querySelector('.lookup-sheet [role=alert]') && !document.querySelector('.lookup-entry')");
        button("重置");click(".lookup-kind button:nth-child(3)");
        waitFor("document.querySelectorAll('.lookup-entry').length===1 && document.querySelector('.lookup-totals').textContent.includes('收入 ¥12.30')");
        nativeBack120();saved();click(".spending-trend");
        waitFor("document.querySelectorAll('.trend-row').length===1");
        screenshotVisible("everyday120-trend");click(".trend-row");saved();
        waitFor("!!document.querySelector('[aria-label=记账日期]') && document.querySelectorAll('.transaction-row').length===2");
        fill("input[aria-label=记账日期]",past);button("记一笔");form();
        assertEquals(past,js("return document.querySelector('input[name=date]').value;"));
        closeSheet();assertEquals(before,database().toString());
    }
    @Test public void fragmentHistoryAndManualComposeSurviveRestartAndUndo() throws Exception {
        setup(false);
        fill("textarea[aria-label=随手记一句当下]","一条未提交的文字");page("任务");page("日记");
        assertEquals("一条未提交的文字",js("return document.querySelector('[aria-label=随手记一句当下]').value;"));
        fill("[aria-label=随手记一句当下]","昨天的合成片段");button("记一句");durable("昨天的合成片段");
        JSONObject db=database();
        String previous=LocalDate.now().minusDays(1).toString();
        db.getJSONObject("rhythm").getJSONArray("diaryFragments").getJSONObject(0).put("date",previous);
        assertTrue(preferences.edit().putString("daylist.database.v1",db.toString()).commit());
        restart();page("日记");fill("[aria-label=随手记一句当下]","今天的合成片段");button("记一句");durable("今天的合成片段");
        nativeTap120(".fragment-title button");
        fill("[aria-label=搜索碎片]",previous);waitFor("document.querySelectorAll('.pick-fragment').length===1");click(".pick-fragment");
        fill("[aria-label=搜索碎片]","今天的合成");click(".pick-fragment");fill("[aria-label=搜索碎片]","");
        waitFor("document.querySelector('.fragment-footer').innerText.includes('2 条')");screenshotVisible("everyday120-fragments");
        click(".fragment-footer .primary-button");
        waitFor("!!document.querySelector('textarea[aria-label=日记正文]')");
        String body=String.valueOf(js("return document.querySelector('[aria-label=日记正文]').value;"));
        assertTrue(body.contains(previous) && body.indexOf("昨天的合成")<body.indexOf("今天的合成"));
        fill("[aria-label=日记正文]",body+"\n整理完毕");nativeBack120();
        waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("保存日记");
        waitFor("!!document.querySelector('.diary-detail')");closeSheet();restart();
        assertEquals(2,records("diaries").getJSONObject(0).getJSONArray("sourceFragments").length());
        assertTrue(records("diaries").getJSONObject(0).getString("content").endsWith("整理完毕"));
        assertEquals(2,rhythm().getJSONArray("diaryFragments").length());
        page("日记");button("碎片回顾");button("只看未成篇");waitFor("!document.querySelector('.pick-fragment')");
        closeSheet();undoLatestManual();assertEquals(0,records("diaries").length());
        assertFalse(rhythm().getJSONArray("diaryFragments").getJSONObject(0).has("usedInDiaryId"));
        assertEquals(2,rhythm().getJSONArray("diaryFragments").length());
    }
    @Test public void fragmentDeleteRequiresConfirmationAndDemoKeepsDraftSeparate() throws Exception {
        setup(false);fill("[aria-label=随手记一句当下]","保留这条");button("记一句");durable("保留这条");
        click(".fragment-chip button");
        waitFor("!!document.querySelector('[role=dialog][aria-label=删除这条碎片？] .primary-button')");
        nativeBack120();saved();
        assertEquals(1,rhythm().getJSONArray("diaryFragments").length());
        button("碎片回顾");
        waitFor("document.querySelectorAll('.pick-fragment').length===1");
        click(".fragment-entry header button:last-child");
        waitFor("document.querySelectorAll('[role=dialog]').length===2");
        button("确认");
        waitFor("!document.querySelector('.fragment-entry')");closeSheet();assertEquals(0,rhythm().getJSONArray("diaryFragments").length());
        undoLatestManual();assertEquals(1,rhythm().getJSONArray("diaryFragments").length());
        fill("[aria-label=随手记一句当下]","内存草稿不进示例");click("button[aria-label=打开设置]");button("看看示例数据");saved();
        page("日记");assertEquals("",js("return document.querySelector('[aria-label=随手记一句当下]').value;"));
        fill("[aria-label=随手记一句当下]","示例草稿");button("退出示例");page("日记");
        assertEquals("内存草稿不进示例",js("return document.querySelector('[aria-label=随手记一句当下]').value;"));
        assertFalse(database().toString().contains("内存草稿"));
    }
    @Test public void largeTextDarkCoverPlanningAndDiaryStayInsidePhone() throws Exception {
        setup(false);click("button[aria-label=打开设置]");choose("外观模式","dark");closeSheet();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(130));
        try {
            page("今天");newTask("长标题".repeat(45));page("今天");
            layout120(".day-cover,.day-message,.today-tile,.day-links,.topbar");screenshot("everyday120-dark-home");
            nativeTap120(".day-links button:first-child");waitFor("!!document.querySelector('.time-planner')");
            layout120(".time-planner,.planner-date,.planner-range");screenshotVisible("everyday120-dark-plan");
            closeSheet();page("记账");click(".lookup-open");layout120(".lookup-controls,.lookup-range");screenshotVisible("everyday120-dark-ledger");
            closeSheet();page("日记");button("碎片回顾");layout120(".fragment-controls,.fragment-footer");screenshotVisible("everyday120-dark-fragments");
        }finally{InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(100));}
    }

    @Test public void retiredTimersLeaveNavigationPinsAndDataIntact() throws Exception {
        setup(false);newTask("保留的任务");String before=database().toString();
        assertTrue(preferences.edit().putString("daylist.navPins.v1","[\"diary\",\"focus\",\"tasks\",\"ledger\"]").commit());
        restart();
        waitFor("document.querySelectorAll('.bottom-nav button')[1]?.innerText.includes('日记')");
        assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('.bottom-nav button')].slice(1,4).map(b=>b.innerText.trim()).join(',')==='日记,任务,记账';"));
        page("今天");
        assertEquals(Boolean.TRUE,js("return !document.querySelector('.focus-bar,.focus-immersive-sheet')&&!document.body.innerText.includes('今日专注')"));
        click("button[aria-label='打开设置']");button("导航外观");
        waitFor("!!document.querySelector('.module-switches')");
        assertEquals(Boolean.TRUE,js("return !document.querySelector('[aria-label=专注模块]')&&!document.querySelector('.nav-pin-chips').innerText.includes('专注')"));
        screenshotVisible("everyday120-module-list");closeSheet();
        button("助手");button("复盘图");
        waitFor("!!document.querySelector('.review-scope')");
        assertEquals(Boolean.FALSE,js("return document.querySelector('.review-scope').innerText.includes('专注')"));
        assertEquals(before,database().toString());
    }

    @Test public void retiredAlarmCleanupLeavesOrdinaryReminderAlone() throws Exception {
        int flags=android.app.PendingIntent.FLAG_UPDATE_CURRENT|android.app.PendingIntent.FLAG_IMMUTABLE;
        int lookup=android.app.PendingIntent.FLAG_NO_CREATE|android.app.PendingIntent.FLAG_IMMUTABLE;
        android.content.Intent a=new android.content.Intent("app.daylist.FOCUS_TICK").setClassName(context,"app.daylist.personal.FocusReceiver");
        android.content.Intent b=new android.content.Intent().setClassName(context,"app.daylist.personal.MeditationReceiver");
        android.content.Intent c=new android.content.Intent(context,ReminderReceiver.class).setAction("app.daylist.REMIND")
            .setData(android.net.Uri.parse("xianji-reminder://record/synthetic120"));
        android.app.AlarmManager alarms=context.getSystemService(android.app.AlarmManager.class);
        android.app.NotificationManager nm=context.getSystemService(android.app.NotificationManager.class);
        android.app.PendingIntent[] tokens={android.app.PendingIntent.getBroadcast(context,6301,a,flags),
            android.app.PendingIntent.getBroadcast(context,6401,b,flags),android.app.PendingIntent.getBroadcast(context,0,c,flags)};
        try {
            for(android.app.PendingIntent pi:tokens)alarms.set(android.app.AlarmManager.ELAPSED_REALTIME,SystemClock.elapsedRealtime()+3600000,pi);
            nm.createNotificationChannel(new android.app.NotificationChannel("xianji-focus-clock","旧计时测试",2));
            nm.createNotificationChannel(new android.app.NotificationChannel("xianji-meditation-end-quiet","旧提示测试",2));
            assertNotNull(android.app.PendingIntent.getBroadcast(context,6301,a,lookup));
            assertNotNull(android.app.PendingIntent.getBroadcast(context,6401,b,lookup));
            assertNotNull(nm.getNotificationChannel("xianji-focus-clock"));
            restart();
            assertNull(android.app.PendingIntent.getBroadcast(context,6301,a,lookup));
            assertNull(android.app.PendingIntent.getBroadcast(context,6401,b,lookup));
            assertNotNull(android.app.PendingIntent.getBroadcast(context,0,c,lookup));
            assertNull(nm.getNotificationChannel("xianji-focus-clock"));
            assertNull(nm.getNotificationChannel("xianji-meditation-end-quiet"));
            assertNull(context.getPackageManager().resolveService(new android.content.Intent().setClassName(context,"app.daylist.personal.FocusMusicService"),0));
            assertTrue(context.getPackageManager().queryBroadcastReceivers(a,0).isEmpty());
            assertTrue(context.getPackageManager().queryBroadcastReceivers(b,0).isEmpty());
        } finally {
            for(android.app.PendingIntent pi:tokens){alarms.cancel(pi);pi.cancel();}
        }
    }
}
