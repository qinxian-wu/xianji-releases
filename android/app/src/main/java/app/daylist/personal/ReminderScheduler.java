package app.daylist.personal;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.text.SimpleDateFormat;
import java.util.*;

final class ReminderScheduler {
    static final String CHANNEL="xianji-record-reminders";
    private static SharedPreferences prefs(Context context){return context.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE);}
    static boolean enabled(Context context){return prefs(context).getBoolean("enabled",false);}
    static void createChannel(Context context){if(Build.VERSION.SDK_INT>=26){NotificationChannel channel=new NotificationChannel(CHANNEL,"事务到期提醒",NotificationManager.IMPORTANCE_DEFAULT);channel.setDescription("你在弦记中设置的到期提醒");context.getSystemService(NotificationManager.class).createNotificationChannel(channel);}}
    static JSONArray items(Context context){try{return new JSONArray(prefs(context).getString("items","[]"));}catch(Exception ignored){return new JSONArray();}}
    private static PendingIntent pending(Context context,JSONObject item){Intent intent=new Intent(context,ReminderReceiver.class).setAction("app.daylist.REMIND").setData(Uri.parse("xianji-reminder://record/"+Uri.encode(item.optString("id"))));intent.putExtra("id",item.optString("id"));intent.putExtra("at",item.optString("at"));return PendingIntent.getBroadcast(context,0,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    private static void cancel(Context context,JSONArray old){AlarmManager manager=context.getSystemService(AlarmManager.class);for(int i=0;i<old.length();i++){JSONObject item=old.optJSONObject(i);if(item!=null){manager.cancel(pending(context,item));context.getSystemService(NotificationManager.class).cancel(item.optString("id"),0);}}}
    static void replace(Context context,JSONArray next,JSONArray cards)throws Exception{
        replace(context,next,cards,new JSONArray(prefs(context).getString("taskItems","[]")));
    }
    static void replace(Context context,JSONArray next,JSONArray cards,JSONArray tasks)throws Exception{
        CalendarCards.validate(cards);
        TaskCards.validate(tasks);
        if(next.length()>150000)throw new IllegalArgumentException();
        for(int i=0;i<next.length();i++){JSONObject item=next.getJSONObject(i);if(item.getString("id").isEmpty()||item.getString("title").length()>160)throw new IllegalArgumentException();epoch(item);}
        JSONArray old=items(context);
        if(!prefs(context).edit().putString("items",next.toString()).putString("calendarItems",cards.toString()).putString("taskItems",tasks.toString()).commit())throw new IllegalStateException();
        // Rescheduling an unchanged record must not remove an already delivered notification.
        Set<String> unchanged=new HashSet<>();for(int i=0;i<next.length();i++)unchanged.add(next.getJSONObject(i).toString());
        for(int i=0;i<old.length();i++){JSONObject before=old.getJSONObject(i);context.getSystemService(AlarmManager.class).cancel(pending(context,before));if(!unchanged.contains(before.toString()))context.getSystemService(NotificationManager.class).cancel(before.optString("id"),0);}
        schedule(context);
    }
    static void reschedule(Context context){cancel(context,items(context));schedule(context);}
    static void setEnabled(Context context,boolean value){prefs(context).edit().putBoolean("enabled",value).apply();if(value)schedule(context);else {cancel(context,items(context));CalendarCards.refresh(context);TaskCards.refresh(context);}}
    static void schedule(Context context){
        CalendarCards.refresh(context);
        TaskCards.refresh(context);
        if(!enabled(context))return;
        createChannel(context);
        JSONArray array=items(context);List<JSONObject> upcoming=new ArrayList<>();long now=System.currentTimeMillis();
        for(int i=0;i<array.length();i++){JSONObject item=array.optJSONObject(i);try{if(epoch(item)>now)upcoming.add(item);}catch(Exception ignored){}}
        upcoming.sort(Comparator.comparingLong(ReminderScheduler::epoch));
        AlarmManager alarms=context.getSystemService(AlarmManager.class);
        for(JSONObject item:upcoming.subList(0,Math.min(64,upcoming.size())))alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,epoch(item),pending(context,item));
    }
    private static long epoch(JSONObject item){try{SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm",Locale.US);format.setLenient(false);return format.parse(item.getString("at")).getTime();}catch(Exception ignored){throw new IllegalArgumentException();}}
    static void deliver(Context context,Intent intent){
        if(!enabled(context))return;
        JSONArray saved=items(context);
        for(int i=0;i<saved.length();i++){
            JSONObject item=saved.optJSONObject(i);
            if(item==null||!item.optString("id").equals(intent.getStringExtra("id"))||!item.optString("at").equals(intent.getStringExtra("at")))continue;
            createChannel(context);
            Intent launch=new Intent(context,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent open=PendingIntent.getActivity(context,0,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(context,CHANNEL):new Notification.Builder(context);
            builder.setSmallIcon(R.drawable.daylist_notification).setContentTitle(item.optString("title")).setContentText(item.optString("kind").equals("task")?"任务提醒 · 打开弦记查看":item.optString("kind").equals("tutoring")?"家教辅导提醒 · 打开弦记查看":"日程提醒 · 打开弦记查看").setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE);
            try{context.getSystemService(NotificationManager.class).notify(item.optString("id"),0,builder.build());}catch(SecurityException ignored){}
            break;
        }
        schedule(context);
    }
}
