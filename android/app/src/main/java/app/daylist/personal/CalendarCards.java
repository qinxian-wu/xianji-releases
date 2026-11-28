package app.daylist.personal;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import org.json.*;
import java.text.*;
import java.util.*;

/** A silent calendar summary, scheduled by the OS without a resident service. */
final class CalendarCards {
    static final String CHANNEL="xianji-calendar-cards", TAG="calendar-summary";
    static final String REFRESH="app.daylist.CALENDAR_REFRESH", HIDE="app.daylist.CALENDAR_HIDE";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("XianjiReminders",Context.MODE_PRIVATE);}
    static String mode(Context c){return prefs(c).getString("calendarMode","off");}
    static void createChannel(Context c){
        if(Build.VERSION.SDK_INT>=26){NotificationChannel channel=new NotificationChannel(CHANNEL,"日程通知卡",NotificationManager.IMPORTANCE_LOW);channel.setDescription("静音显示尚未结束的日程，可随时收起");channel.setShowBadge(false);c.getSystemService(NotificationManager.class).createNotificationChannel(channel);}
    }
    static long time(String value){
        try{SimpleDateFormat format=new SimpleDateFormat("yyyy-MM-dd'T'HH:mm",Locale.US);format.setLenient(false);ParsePosition pos=new ParsePosition(0);Date date=format.parse(value,pos);if(date==null||pos.getIndex()!=value.length()||value.length()!=16)throw new IllegalArgumentException();return date.getTime();}catch(Exception e){throw new IllegalArgumentException("日程时间无效");}
    }
    static void validate(JSONArray items)throws Exception{
        if(items.length()>150000)throw new IllegalArgumentException();
        Set<String> ids=new HashSet<>();
        for(int i=0;i<items.length();i++){JSONObject item=items.getJSONObject(i);String id=item.getString("id"),title=item.getString("title");if(id.isEmpty()||!ids.add(id)||title.trim().isEmpty()||title.length()>160||time(item.getString("start"))>=time(item.getString("end")))throw new IllegalArgumentException();}
    }
    static void setMode(Context c,String mode){
        if(!Arrays.asList("off","today","always").contains(mode))throw new IllegalArgumentException();
        if(!prefs(c).edit().putString("calendarMode",mode).remove("calendarHidden").commit())throw new IllegalStateException();
        refresh(c);
    }
    private static PendingIntent pending(Context c,String action,String signature){
        Intent intent=new Intent(c,ReminderReceiver.class).setAction(action).setData(Uri.parse("xianji-calendar://"+action));
        if(signature!=null)intent.putExtra("signature",signature);
        return PendingIntent.getBroadcast(c,0,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static void hide(Context c,Intent intent){
        String signature=intent.getStringExtra("signature");
        if(signature!=null&&signature.equals(prefs(c).getString("calendarVisible",""))){prefs(c).edit().putString("calendarHidden",signature).apply();c.getSystemService(NotificationManager.class).cancel(TAG,0);}
    }
    static void restore(Context c){prefs(c).edit().remove("calendarHidden").apply();refresh(c);}
    static List<JSONObject> visible(JSONArray items,String mode,long now){
        Calendar tomorrow=Calendar.getInstance();tomorrow.setTimeInMillis(now);tomorrow.set(Calendar.HOUR_OF_DAY,0);tomorrow.set(Calendar.MINUTE,0);tomorrow.set(Calendar.SECOND,0);tomorrow.set(Calendar.MILLISECOND,0);tomorrow.add(Calendar.DATE,1);
        List<JSONObject> rows=new ArrayList<>();
        for(int i=0;i<items.length();i++){JSONObject row=items.optJSONObject(i);try{if(time(row.getString("end"))>now&&("always".equals(mode)||"today".equals(mode)&&time(row.getString("start"))<tomorrow.getTimeInMillis()))rows.add(row);}catch(Exception ignored){}}
        rows.sort(Comparator.comparingLong(row->time(row.optString("start"))));return rows;
    }
    static void refresh(Context c){
        AlarmManager alarms=c.getSystemService(AlarmManager.class);NotificationManager notifications=c.getSystemService(NotificationManager.class);
        alarms.cancel(pending(c,REFRESH,null));
        if(!ReminderScheduler.enabled(c)||"off".equals(mode(c))){notifications.cancel(TAG,0);return;}
        JSONArray items;try{items=new JSONArray(prefs(c).getString("calendarItems","[]"));}catch(Exception e){notifications.cancel(TAG,0);return;}
        long now=System.currentTimeMillis();List<JSONObject> rows=visible(items,mode(c),now);
        Calendar midnight=Calendar.getInstance();midnight.setTimeInMillis(now);midnight.add(Calendar.DATE,1);midnight.set(Calendar.HOUR_OF_DAY,0);midnight.set(Calendar.MINUTE,0);midnight.set(Calendar.SECOND,0);midnight.set(Calendar.MILLISECOND,0);
        long next=midnight.getTimeInMillis();boolean future=false;
        for(int i=0;i<items.length();i++){JSONObject row=items.optJSONObject(i);try{long start=time(row.getString("start")),end=time(row.getString("end"));if(end>now){future=true;next=Math.min(next,end);if(start>now)next=Math.min(next,start);}}catch(Exception ignored){}}
        if(future)alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,pending(c,REFRESH,null));
        if(rows.isEmpty()){notifications.cancel(TAG,0);prefs(c).edit().remove("calendarVisible").apply();return;}
        // Keep a stable dismiss key across ordinary DB saves; changes and new periods may show a new card.
        StringBuilder signature=new StringBuilder(mode(c)+new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date(now)));
        for(JSONObject row:rows)signature.append(row.toString()).append(time(row.optString("start"))<=now);
        String fingerprint;try{byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(signature.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));fingerprint=android.util.Base64.encodeToString(digest,android.util.Base64.NO_WRAP);}catch(Exception e){return;}
        prefs(c).edit().putString("calendarVisible",fingerprint).apply();
        if(fingerprint.equals(prefs(c).getString("calendarHidden",""))){notifications.cancel(TAG,0);return;}
        createChannel(c);
        String day=rows.get(0).optString("start").substring(0,10);String today=new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date(now));if(day.compareTo(today)<0)day=today;
        Intent launch=new Intent(c,MainActivity.class).setAction("app.daylist.OPEN_CALENDAR").putExtra("calendarDay",day).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent open=PendingIntent.getActivity(c,901,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        Notification.InboxStyle style=new Notification.InboxStyle();
        for(JSONObject row:rows.subList(0,Math.min(4,rows.size())))style.addLine(line(row,now));
        style.setSummaryText(rows.size()>4?"还有 "+(rows.size()-4)+" 项 · 点击查看":"点击查看日程 · 收起不删除记录");
        builder.setSmallIcon(R.drawable.daylist_notification).setContentTitle(("today".equals(mode(c))?"今天":"接下来")+" · "+rows.size()+" 项日程未结束").setContentText(line(rows.get(0),now)).setStyle(style).setContentIntent(open).setOngoing(true).setAutoCancel(false).setOnlyAlertOnce(true).setShowWhen(false).setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_REMINDER).setDeleteIntent(pending(c,HIDE,fingerprint)).addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"收起",pending(c,HIDE,fingerprint)).build());
        if(Build.VERSION.SDK_INT>=26){long lastEnd=rows.stream().mapToLong(row->time(row.optString("end"))).max().orElse(now);builder.setTimeoutAfter(Math.max(1,lastEnd-now));}
        try{notifications.notify(TAG,0,builder.build());}catch(SecurityException ignored){}
    }
    private static String line(JSONObject row,long now){String start=row.optString("start"),end=row.optString("end");return (time(start)<=now?"进行中 · ":start.substring(5,10)+" ")+start.substring(11)+"–"+(start.substring(0,10).equals(end.substring(0,10))?end.substring(11):end.substring(5).replace('T',' '))+"  "+row.optString("title");}
}
