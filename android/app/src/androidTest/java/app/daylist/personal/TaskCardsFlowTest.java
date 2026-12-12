package app.daylist.personal;

import static org.junit.Assert.*;
import android.app.*;
import android.content.*;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import java.time.LocalDate;
import org.json.*;
import org.junit.Test;

/** Written for the next confirmed batch. Never run against the user's production installation. */
public class TaskCardsFlowTest extends AppFlowTest {
    private JSONObject task(String id,String title,String due,String priority)throws Exception{return new JSONObject().put("id",id).put("title",title).put("due",due).put("priority",priority);}
    private StatusBarNotification card(String tag){for(StatusBarNotification row:context.getSystemService(NotificationManager.class).getActiveNotifications())if(tag.equals(row.getTag()))return row;return null;}
    private void waitCard(boolean present)throws Exception { waitCard(TaskCards.TAG,present); }
    private void waitCard(String tag, boolean present)throws Exception {
        long until=SystemClock.elapsedRealtime()+10000;
        while ((card(tag)!=null)!=present && SystemClock.elapsedRealtime()<until) SystemClock.sleep(100);
        assertEquals(tag,present,card(tag)!=null);
    }
    private void enable()throws Exception{click("button[aria-label='打开设置']");button("开启本机提醒");waitFor("document.querySelector('.settings-content').textContent.includes('关闭本机提醒')");click(".sheet-header button");saved();}
    private void addDue(String title,String due)throws Exception{click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();fill("input[name=title]",title);fill("input[name=due]",due);submit();saved();}

    @Test public void taskCardDatesPrioritiesAndMidnight()throws Exception{
        JSONArray rows=new JSONArray().put(task("normal","年底普通","2026-12-31","normal")).put(task("important","年底重要","2026-12-31","high")).put(task("new-year","明年","2027-01-01","normal")).put(task("past","昨天","2026-12-30","normal"));
        long now=CalendarCards.time("2026-12-31T23:59");TaskCards.validate(rows);
        assertEquals(2,TaskCards.visible(rows,"today",now).size());assertEquals("important",TaskCards.visible(rows,"today",now).get(0).getString("id"));
        assertEquals(0,TaskCards.visible(rows,"off",now).size());long midnight=TaskCards.nextMidnight(now);assertEquals(CalendarCards.time("2027-01-01T00:00"),midnight);
        assertEquals("new-year",TaskCards.visible(rows,"today",midnight).get(0).getString("id"));
        assertEquals(CalendarCards.time("2028-02-29T00:00"),TaskCards.nextMidnight(CalendarCards.time("2028-02-28T23:59")));
        for(String invalid:new String[]{"2026-02-29","2026-13-01","2026-1-01","2026-10-11extra"})try{TaskCards.validate(new JSONArray().put(task("bad","非法日期",invalid,"normal")));fail(invalid);}catch(IllegalArgumentException expected){}
    }

    @Test public void taskCardCoexistsHidesAndUpdatesWithoutLosingCalendar()throws Exception{
        enable();assertEquals("off",TaskCards.mode(context));JSONArray tasks=new JSONArray();for(int i=0;i<5;i++)tasks.put(task("task-"+i,"合成任务"+i,today,i==4?"high":"normal"));
        JSONArray events=new JSONArray().put(new JSONObject().put("id","calendar").put("title","保留日程").put("start",LocalDate.now().plusDays(1)+"T09:00").put("end",LocalDate.now().plusDays(1)+"T10:00"));
        ReminderScheduler.replace(context,new JSONArray(),events,tasks);CalendarCards.setMode(context,"always");TaskCards.setMode(context,"today");
        assertNotNull(card(TaskCards.TAG));assertNotNull(card(CalendarCards.TAG));Notification notification=card(TaskCards.TAG).getNotification();
        assertEquals(4,notification.extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES).length);assertTrue(notification.extras.getString(Notification.EXTRA_TEXT).contains("合成任务4"));
        assertEquals(NotificationManager.IMPORTANCE_LOW,context.getSystemService(NotificationManager.class).getNotificationChannel(TaskCards.CHANNEL).getImportance());
        String signature=TaskCards.prefs(context).getString("taskVisible","");new ReminderReceiver().onReceive(context,new Intent(TaskCards.HIDE).putExtra("signature",signature));waitCard(false);assertNull(card(TaskCards.TAG));assertNotNull(card(CalendarCards.TAG));
        JSONArray reversed=new JSONArray();for(int i=4;i>=0;i--)reversed.put(tasks.getJSONObject(i));ReminderScheduler.replace(context,new JSONArray(),events,reversed);assertNull("Reordering must respect hiding",card(TaskCards.TAG));
        TaskCards.restore(context);assertNotNull(card(TaskCards.TAG));tasks.getJSONObject(4).put("title","已改名的任务");ReminderScheduler.replace(context,new JSONArray(),events,tasks);assertTrue(card(TaskCards.TAG).getNotification().extras.getString(Notification.EXTRA_TEXT).contains("已改名"));
        new ReminderReceiver().onReceive(context,new Intent(Intent.ACTION_BOOT_COMPLETED));assertNotNull(card(TaskCards.TAG));assertNotNull(card(CalendarCards.TAG));
        TaskCards.setMode(context,"off");waitCard(false);assertNull(card(TaskCards.TAG));assertNotNull(card(CalendarCards.TAG));TaskCards.setMode(context,"today");assertNotNull(card(TaskCards.TAG));
        ReminderScheduler.replace(context,new JSONArray(),events,new JSONArray());waitCard(false);assertNull(card(TaskCards.TAG));assertNotNull(card(CalendarCards.TAG));
        ReminderScheduler.replace(context,new JSONArray(),events,tasks);ReminderScheduler.setEnabled(context,false);
        // Android propagates each notification cancellation independently.
        waitCard(false);waitCard(CalendarCards.TAG,false);
        assertNull(card(TaskCards.TAG));assertNull(card(CalendarCards.TAG));
    }

    @Test public void taskCardValidationIsAtomicAndLegacySyncKeepsTasks()throws Exception{
        JSONArray tasks=new JSONArray().put(task("a","原任务",today,"normal"));ReminderScheduler.replace(context,new JSONArray(),new JSONArray(),tasks);
        String saved=TaskCards.prefs(context).getString("taskItems","");
        try{ReminderScheduler.replace(context,new JSONArray(),new JSONArray(),new JSONArray().put(tasks.getJSONObject(0)).put(tasks.getJSONObject(0)));fail("Duplicate accepted");}catch(IllegalArgumentException expected){}
        assertEquals(saved,TaskCards.prefs(context).getString("taskItems",""));ReminderScheduler.replace(context,new JSONArray(),new JSONArray());assertEquals(saved,TaskCards.prefs(context).getString("taskItems",""));
    }

    @Test public void taskCardUiCompletionRescheduleAndModuleSwitch()throws Exception{
        enable();addDue("今天的卡片任务",today);addDue("明天的任务",LocalDate.now().plusDays(1).toString());
        click("button[aria-label='打开设置']");click("button[aria-label='任务通知卡']");click("[role=option][data-value=today]");waitCard(true);click(".sheet-header button");saved();
        // Notification tap clears a stale text filter and limits the list to today's todo tasks.
        page("任务");fill("input[aria-label='搜索任务']","不会匹配");card(TaskCards.TAG).getNotification().contentIntent.send();waitFor("document.querySelector('.task-date-filter button')?.dataset.value==='today' && document.querySelectorAll('.task-row').length===1");
        assertEquals("",js("return document.querySelector('input[aria-label=搜索任务]').value;"));click("button[aria-label='完成：今天的卡片任务']");waitCard(false);assertEquals(2,records("tasks").length());
        undoLatestManual();waitCard(true);click(".task-row .row-main");form();fill("input[name=due]",LocalDate.now().plusDays(1).toString());submit();saved();waitCard(false);
        undoLatestManual();waitCard(true);click("button[aria-label='打开设置']");click("button[aria-label='任务模块']");waitCard(false);assertEquals(2,records("tasks").length());click("button[aria-label='任务模块']");waitCard(true);click(".sheet-header button");saved();
        page("任务");click(".task-row .row-main");form();button("删除这条记录");button("确认删除？再次点击删除");saved();waitCard(false);assertEquals(1,records("tasks").length());
        screenshot("today-task-card-filter");
    }

    @Test public void taskCardClickPreservesDraftAndLaunchIdentity()throws Exception{
        enable();addDue("卡片定位任务",today);TaskCards.setMode(context,"today");waitCard(true);
        click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();fill("input[name=title]","尚未保存的草稿");
        card(TaskCards.TAG).getNotification().contentIntent.send();waitFor("document.querySelector('main').getAttribute('aria-label')==='任务' && document.querySelector('.task-date-filter button')?.dataset.value==='today'");
        assertEquals("尚未保存的草稿",js("return document.querySelector('input[name=title]').value;"));assertEquals(1,records("tasks").length());
        scenario.onActivity(activity->assertEquals(Intent.ACTION_MAIN,activity.getIntent().getAction()));submit();saved();assertEquals(2,records("tasks").length());screenshot("task-notification-preserved-draft");
    }
}
