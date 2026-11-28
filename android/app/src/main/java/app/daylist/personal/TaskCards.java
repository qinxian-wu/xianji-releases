package app.daylist.personal;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.text.*;
import java.util.*;

/** Today's unfinished tasks, independent of per-record reminder times and calendar cards. */
final class TaskCards {
    static final String CHANNEL="xianji-task-cards", TAG="task-summary";
    static final String REFRESH="app.daylist.TASK_REFRESH", HIDE="app.daylist.TASK_HIDE";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE);}
    static String mode(Context c){return prefs(c).getString("taskMode","off");}
    static void createChannel(Context c){
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel channel=new NotificationChannel(CHANNEL,"今日任务通知卡",NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("静音显示今天截止且未完成的任务，可随时收起");channel.setShowBadge(false);
            c.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }
    private static String day(long now){return new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date(now));}
    static long nextMidnight(long now){
        Calendar next=Calendar.getInstance();next.setTimeInMillis(now);next.add(Calendar.DATE,1);
        next.set(Calendar.HOUR_OF_DAY,0);next.set(Calendar.MINUTE,0);next.set(Calendar.SECOND,0);next.set(Calendar.MILLISECOND,0);
        return next.getTimeInMillis();
    }
    static void validate(JSONArray items)throws Exception{
        if(items.length()>150000)throw new IllegalArgumentException();
        Set<String> ids=new HashSet<>();
        for(int i=0;i<items.length();i++){
            JSONObject row=items.getJSONObject(i);String id=row.getString("id"),title=row.getString("title"),due=row.getString("due");
            // Validate at noon, like the JS date schema: some zones skip midnight at DST changes.
            SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm",Locale.US);format.setLenient(false);ParsePosition pos=new ParsePosition(0);Date parsed=format.parse(due+"T12:00",pos);
            if(id.isEmpty()||!ids.add(id)||title.trim().isEmpty()||title.length()>160||!due.matches("\\d{4}-\\d{2}-\\d{2}")||parsed==null||pos.getIndex()!=16||!Arrays.asList("normal","high").contains(row.getString("priority")))throw new IllegalArgumentException();
        }
    }
    static void setMode(Context c,String mode){
        if(!Arrays.asList("off","today").contains(mode))throw new IllegalArgumentException();
        if(!prefs(c).edit().putString("taskMode",mode).remove("taskHidden").commit())throw new IllegalStateException();
        refresh(c);
    }
    private static PendingIntent pending(Context c,String action,String signature){
        Intent intent=new Intent(c,ReminderReceiver.class).setAction(action).setData(Uri.parse("xianji-tasks://"+action));
        if(signature!=null)intent.putExtra("signature",signature);
        return PendingIntent.getBroadcast(c,0,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static void hide(Context c,Intent intent){
        String signature=intent.getStringExtra("signature");
        if(signature!=null&&signature.equals(prefs(c).getString("taskVisible",""))){prefs(c).edit().putString("taskHidden",signature).apply();c.getSystemService(NotificationManager.class).cancel(TAG,0);}
    }
    static void restore(Context c){prefs(c).edit().remove("taskHidden").apply();refresh(c);}
    static List<JSONObject> visible(JSONArray items,String mode,long now){
        List<JSONObject> rows=new ArrayList<>();if(!"today".equals(mode))return rows;String today=day(now);
        for(int i=0;i<items.length();i++){JSONObject row=items.optJSONObject(i);if(row!=null&&today.equals(row.optString("due")))rows.add(row);}
        rows.sort(Comparator.<JSONObject>comparingInt(row->"high".equals(row.optString("priority"))?0:1).thenComparing(row->row.optString("id")));
        return rows;
    }
    static void refresh(Context c){
        AlarmManager alarms=c.getSystemService(AlarmManager.class);NotificationManager notifications=c.getSystemService(NotificationManager.class);
        alarms.cancel(pending(c,REFRESH,null));
        if(!ReminderScheduler.enabled(c)||!"today".equals(mode(c))){notifications.cancel(TAG,0);return;}
        JSONArray items;try{items=new JSONArray(prefs(c).getString("taskItems","[]"));}catch(Exception e){notifications.cancel(TAG,0);return;}
        long now=System.currentTimeMillis(),midnight=nextMidnight(now);String today=day(now);
        // Schedule even when today's list is empty, so future tasks appear on their day.
        for(int i=0;i<items.length();i++){JSONObject row=items.optJSONObject(i);if(row!=null&&row.optString("due").compareTo(today)>=0){alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,midnight,pending(c,REFRESH,null));break;}}
        List<JSONObject> rows=visible(items,mode(c),now);
        if(rows.isEmpty()){notifications.cancel(TAG,0);prefs(c).edit().remove("taskVisible").apply();return;}
        JSONArray contents=new JSONArray();
        for(JSONObject row:rows)contents.put(new JSONArray().put(row.optString("id")).put(row.optString("title")).put(row.optString("due")).put(row.optString("priority")));
        String fingerprint;
        try{byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest((today+contents).getBytes(java.nio.charset.StandardCharsets.UTF_8));fingerprint=android.util.Base64.encodeToString(digest,android.util.Base64.NO_WRAP);}catch(Exception e){return;}
        prefs(c).edit().putString("taskVisible",fingerprint).apply();
        if(fingerprint.equals(prefs(c).getString("taskHidden",""))){notifications.cancel(TAG,0);return;}
        createChannel(c);
        Intent launch=new Intent(c,MainActivity.class).setAction("app.daylist.OPEN_TASKS").putExtra("taskDay",today).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open=PendingIntent.getActivity(c,902,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        Notification.InboxStyle style=new Notification.InboxStyle();
        for(JSONObject row:rows.subList(0,Math.min(4,rows.size())))style.addLine(line(row));
        style.setSummaryText(rows.size()>4?"还有 "+(rows.size()-4)+" 项 · 点击查看今日待办":"今天截止 · 点击查看 · 收起不删除任务");
        builder.setSmallIcon(R.drawable.daylist_notification).setContentTitle("今天 · "+rows.size()+" 项任务待完成").setContentText(line(rows.get(0))).setStyle(style).setContentIntent(open)
            .setOngoing(true).setAutoCancel(false).setOnlyAlertOnce(true).setShowWhen(false).setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_REMINDER)
            .setDeleteIntent(pending(c,HIDE,fingerprint)).addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"收起",pending(c,HIDE,fingerprint)).build());
        if(Build.VERSION.SDK_INT>=26)builder.setTimeoutAfter(Math.max(1,midnight-now));
        try{notifications.notify(TAG,0,builder.build());}catch(SecurityException ignored){}
    }
    private static String line(JSONObject row){return ("high".equals(row.optString("priority"))?"重要 · ":"待办 · ")+row.optString("title");}
}
