package app.daylist.personal;

import static org.junit.Assert.*;
import android.app.*;
import android.content.*;
import android.os.SystemClock;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.service.notification.StatusBarNotification;
import java.time.*;
import java.time.format.DateTimeFormatter;
import org.json.*;
import org.junit.Test;

/** Pending the user's batch test confirmation. Uses only the isolated .uitest app. */
public class PhoneIntegrationFlowTest extends AssistantFlowTest {
    private JSONObject event(String id,String title,String start,String end)throws Exception{return new JSONObject().put("id",id).put("title",title).put("start",start).put("end",end);}
    private String date(LocalDateTime time){return time.format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm"));}
    private StatusBarNotification card(){for(StatusBarNotification item:context.getSystemService(NotificationManager.class).getActiveNotifications())if(CalendarCards.TAG.equals(item.getTag()))return item;return null;}
    private StatusBarNotification awaitCard(java.util.function.Predicate<StatusBarNotification> expected) {
        long deadline=SystemClock.elapsedRealtime()+3000;
        StatusBarNotification current;
        do { current=card(); if(expected.test(current))return current; SystemClock.sleep(50); } while(SystemClock.elapsedRealtime()<deadline);
        fail("System notification did not reach the expected state within 3 seconds"); return current;
    }
    private void notifications()throws Exception{click("button[aria-label='打开设置']");button("开启本机提醒");waitFor("document.querySelector('.settings-content').textContent.includes('关闭本机提醒')");click(".sheet-header button");saved();}
    @Test public void calendarCardRangeIncludesCrossDayButExcludesEnded()throws Exception{
        long now=CalendarCards.time("2026-12-31T23:00");JSONArray items=new JSONArray().put(event("cross","跨日","2026-12-30T23:00","2027-01-01T01:00")).put(event("end","已结束","2026-12-31T22:00","2026-12-31T23:00")).put(event("next","明年","2027-01-01T09:00","2027-01-01T10:00"));
        assertEquals(1,CalendarCards.visible(items,"today",now).size());assertEquals(2,CalendarCards.visible(items,"always",now).size());assertEquals(0,CalendarCards.visible(items,"off",now).size());
        assertEquals(1,CalendarCards.visible(items,"today",CalendarCards.time("2027-01-01T01:00")).size());
    }
    @Test public void calendarCardPersistsUpdatesHidesAndDisables()throws Exception{
        notifications();LocalDateTime now=LocalDateTime.now();JSONArray items=new JSONArray().put(event("a","通知卡合成日程",date(now.plusMinutes(30)),date(now.plusHours(2))));
        ReminderScheduler.replace(context,new JSONArray(),items);CalendarCards.setMode(context,"always");StatusBarNotification visible=awaitCard(c->c!=null);assertEquals(NotificationManager.IMPORTANCE_LOW,context.getSystemService(NotificationManager.class).getNotificationChannel(CalendarCards.CHANNEL).getImportance());assertTrue((visible.getNotification().flags&Notification.FLAG_ONGOING_EVENT)!=0);
        String signature=CalendarCards.prefs(context).getString("calendarVisible","");new ReminderReceiver().onReceive(context,new Intent(CalendarCards.HIDE).putExtra("signature",signature));awaitCard(c->c==null);
        ReminderScheduler.replace(context,new JSONArray(),items);assertNull("Unrelated save must respect dismissed card",card());CalendarCards.restore(context);awaitCard(c->c!=null);
        items.getJSONObject(0).put("title","修改后的日程");ReminderScheduler.replace(context,new JSONArray(),items);awaitCard(c->c!=null&&c.getNotification().extras.getString(Notification.EXTRA_TEXT).contains("修改后的日程"));
        new ReminderReceiver().onReceive(context,new Intent(Intent.ACTION_BOOT_COMPLETED));awaitCard(c->c!=null);
        ReminderScheduler.replace(context,new JSONArray(),new JSONArray());awaitCard(c->c==null);ReminderScheduler.replace(context,new JSONArray(),items);awaitCard(c->c!=null);ReminderScheduler.setEnabled(context,false);awaitCard(c->c==null);
    }
    @Test public void calendarCardClickOpensCorrectDay()throws Exception{
        notifications();String day=LocalDate.now().plusDays(2).toString();JSONArray items=new JSONArray().put(event("a","跳转样本",day+"T09:00",day+"T10:00"));ReminderScheduler.replace(context,new JSONArray(),items);CalendarCards.setMode(context,"always");assertNotNull(card());
        card().getNotification().contentIntent.send();waitFor("document.querySelector('.calendar-toolbar input')?.value==='"+day+"'");assertNotNull(card());screenshot("calendar-notification-navigation");
    }
    @Test public void deliveredReminderSurvivesUnrelatedSync()throws Exception{
        notifications();String at=date(LocalDateTime.now().minusMinutes(2));JSONObject reminder=new JSONObject().put("id","due").put("title","保留已送达提醒").put("at",at).put("kind","task");JSONArray items=new JSONArray().put(reminder);ReminderScheduler.replace(context,items,new JSONArray());
        new ReminderReceiver().onReceive(context,new Intent("app.daylist.REMIND").putExtra("id","due").putExtra("at",at));assertEquals(1,context.getSystemService(NotificationManager.class).getActiveNotifications().length);
        ReminderScheduler.replace(context,new JSONArray(items.toString()),new JSONArray());assertEquals(1,context.getSystemService(NotificationManager.class).getActiveNotifications().length);
        ReminderScheduler.replace(context,new JSONArray(),new JSONArray());assertEquals(0,context.getSystemService(NotificationManager.class).getActiveNotifications().length);
    }
    @Test public void nativePhoneIntentsHaveExactWhitelistedFields()throws Exception{
        Intent alarm=PhoneActionsPlugin.intentFor(new JSONObject().put("kind","alarm").put("title","合成闹钟").put("hour",7).put("minute",30).put("days",new JSONArray().put(2).put(6)));
        assertEquals(AlarmClock.ACTION_SET_ALARM,alarm.getAction());assertFalse(alarm.getBooleanExtra(AlarmClock.EXTRA_SKIP_UI,true));assertEquals(7,alarm.getIntExtra(AlarmClock.EXTRA_HOUR,-1));assertEquals(2,alarm.getIntegerArrayListExtra(AlarmClock.EXTRA_DAYS).size());
        Intent calendar=PhoneActionsPlugin.intentFor(event("unused","合成日历","2026-10-12T09:00","2026-10-12T10:00").put("kind","calendar").put("note","合成备注"));assertEquals(Intent.ACTION_INSERT,calendar.getAction());assertEquals(CalendarContract.Events.CONTENT_URI,calendar.getData());assertEquals(CalendarCards.time("2026-10-12T09:00"),calendar.getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,0));
        Intent note=PhoneActionsPlugin.intentFor(new JSONObject().put("kind","note").put("title","合成备忘").put("text","合成内容"));assertEquals(Intent.ACTION_SEND,note.getAction());assertEquals("text/plain",note.getType());assertNull(note.getPackage());assertNull(note.getComponent());
        try{PhoneActionsPlugin.intentFor(new JSONObject().put("kind","alarm").put("title","非法").put("hour",25).put("minute",0));fail("Invalid hour accepted");}catch(IllegalArgumentException expected){}
        try{PhoneActionsPlugin.intentFor(new JSONObject().put("kind","alarm").put("title","非法日期").put("hour",7).put("minute",0).put("date",LocalDate.now().plusDays(5).toString()));fail("Arbitrary future date accepted");}catch(IllegalArgumentException expected){}
    }
    @Test public void assistantPhoneCardRequiresTapAndKeepsAttemptState()throws Exception{
        startTutoringAssistant();String before=database().toString();
        js("const original=window.Capacitor.nativePromise;window.phoneCalls=0;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='PhoneActions'){window.phoneCalls++;window.phoneSent=options;return Promise.resolve({opened:true});}return original.call(this,plugin,method,options);};return true;");
        service("const i=data.messages.map(m=>m.role).lastIndexOf('user');if(!data.messages.slice(i+1).some(m=>m.role==='tool'))return window.assistantTool('prepare_phone_action',{action:{kind:'note',title:'合成备忘',text:'样本正文'}});return window.assistantReply('已准备备忘录卡片，点击后选择接收应用。');");
        tutoringChat("把样本正文发到手机备忘录",false);assertEquals(0,((Number)js("return window.phoneCalls;")).intValue());assertEquals(before,database().toString());click(".phone-action-card .phone-action-buttons button");waitFor("document.querySelector('.phone-action-card').textContent.includes('已打开入口')");assertEquals(1,((Number)js("return window.phoneCalls;")).intValue());assertEquals(before,database().toString());
        click(".phone-action-card .phone-action-buttons button");assertEquals(1,((Number)js("return window.phoneCalls;")).intValue());assertTrue(js("return document.querySelector('.phone-action-card').textContent;").toString().contains("可能重复"));
        js("document.querySelector('.chat-mode-panel input').click();return true;");waitFor("!document.querySelector('.chat-mode-panel input').checked");assertEquals(Boolean.TRUE,js("return document.querySelector('.phone-action-card .phone-action-buttons button').disabled;"));screenshot("phone-handoff-truthful-state");
    }
}
