package app.daylist.personal;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;

/** Native notification projection; the business records remain in the JS database. */
final class FocusTimer {
    static final int CARD=6301,END=6302,MUSIC=6303;
    static final String TICK="app.daylist.FOCUS_TICK",CHANNEL="xianji-focus-clock";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("XianjiFocus",Context.MODE_PRIVATE);}
    static JSONObject timer(Context c){try{return new JSONObject(prefs(c).getString("timer","{}"));}catch(Exception e){return new JSONObject();}}
    static JSONObject config(Context c){try{return new JSONObject(prefs(c).getString("config","{}"));}catch(Exception e){return new JSONObject();}}
    static boolean exact(Context c){return Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();}
    static boolean fullScreen(Context c){return Build.VERSION.SDK_INT<34||c.getSystemService(NotificationManager.class).canUseFullScreenIntent();}
    static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,6301,new Intent(c,FocusReceiver.class).setAction(TICK),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static PendingIntent open(Context c){return PendingIntent.getActivity(c,6301,new Intent(c,MainActivity.class).putExtra("focusOpen",true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
    static String token(JSONObject t){return t.optString("id")+":"+t.optLong("end");}
    static boolean running(Context c){JSONObject t=timer(c);long now=System.currentTimeMillis();return !"paused".equals(t.optString("status"))&&t.optLong("start")<=now&&t.optLong("end")>now;}
    static void replace(Context c,JSONObject next,JSONObject config)throws Exception{
        if(next!=null){if(next.optString("id").isEmpty()||next.optString("title").isEmpty()||next.optString("title").length()>160||next.getLong("end")<next.getLong("start")||!java.util.Arrays.asList("active","scheduled","paused").contains(next.optString("status")))throw new IllegalArgumentException();}
        // Deliver an elapsed old deadline once before a foreground save removes it.
        JSONObject old=timer(c);if(!"paused".equals(old.optString("status"))&&old.optLong("end")>0&&old.optLong("end")<=System.currentTimeMillis())finish(c,old);
        if(!prefs(c).edit().putString("timer",next==null?"{}":next.toString()).putString("config",config.toString()).commit())throw new IllegalStateException();
        refresh(c);
    }
    static void refresh(Context c){
        AlarmManager alarms=c.getSystemService(AlarmManager.class);NotificationManager nm=c.getSystemService(NotificationManager.class);alarms.cancel(alarm(c));
        JSONObject t=timer(c);long now=System.currentTimeMillis(),end=t.optLong("end"),start=t.optLong("start");
        if(t.optString("id").isEmpty()){nm.cancel(CARD);c.stopService(new Intent(c,FocusMusicService.class));return;}
        if("paused".equals(t.optString("status"))){nm.cancel(CARD);c.stopService(new Intent(c,FocusMusicService.class));return;}
        if(end<=now){nm.cancel(CARD);finish(c,t);return;}
        long next=start>now?start:end;
        try{if(exact(c))alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm(c));else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm(c));}catch(SecurityException e){alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm(c));}
        if(Build.VERSION.SDK_INT>=26){NotificationChannel channel=new NotificationChannel(CHANNEL,"专注计时",NotificationManager.IMPORTANCE_LOW);channel.setSound(null,null);channel.enableVibration(false);channel.setShowBadge(false);nm.createNotificationChannel(channel);}
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,CHANNEL):new Notification.Builder(c);
        b.setSmallIcon(R.drawable.daylist_notification).setContentTitle(t.optString("title")).setContentIntent(open(c)).setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_PROGRESS).setShowWhen(true).setWhen(start>now?start:end);
        if(start>now)b.setContentText("已预约专注 · 点击查看");else b.setContentText("专注中 · 点击暂停或结束").setUsesChronometer(true).setChronometerCountDown(true);
        try{nm.notify(CARD,b.build());}catch(SecurityException ignored){}
        if(!running(c))c.stopService(new Intent(c,FocusMusicService.class));
    }
    static void finish(Context c,JSONObject t){
        c.stopService(new Intent(c,FocusMusicService.class));String token=token(t);if(token.equals(prefs(c).getString("finished","")))return;
        // Old overdue records after a force-stop/reboot are retained without late ringing.
        boolean recent=System.currentTimeMillis()-t.optLong("end")<=600000;
        if(!prefs(c).edit().putString("finished",token).commit()||!recent)return;
        JSONObject options=config(c);String sound=options.optString("sound","bell"),channel="xianji-focus-end-"+sound;
        Uri uri="silent".equals(sound)?null:"system".equals(sound)?RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION):Uri.parse("android.resource://"+c.getPackageName()+"/raw/"+("digital".equals(sound)?"focus_digital":"focus_bell"));
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        AudioAttributes attrs=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        if(Build.VERSION.SDK_INT>=26){NotificationChannel ch=new NotificationChannel(channel,"专注结束 · "+("silent".equals(sound)?"无声":"system".equals(sound)?"系统提示":"digital".equals(sound)?"电子提示":"轻铃"),NotificationManager.IMPORTANCE_HIGH);ch.setSound(uri,attrs);ch.enableVibration(false);ch.setShowBadge(false);nm.createNotificationChannel(ch);}
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,channel):new Notification.Builder(c);
        b.setSmallIcon(R.drawable.daylist_notification).setContentTitle("专注时间到").setContentText(t.optString("title")+" · 辛苦了，休息一下").setContentIntent(open(c)).setAutoCancel(true).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PRIVATE).setPriority(Notification.PRIORITY_HIGH).setDefaults(0);
        if(Build.VERSION.SDK_INT<26&&uri!=null)b.setSound(uri,attrs);
        if(options.optBoolean("wakeScreen",false)&&fullScreen(c)){PendingIntent screen=PendingIntent.getActivity(c,6302,new Intent(c,FocusAlarmActivity.class).putExtra("title",t.optString("title")),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);b.setFullScreenIntent(screen,true);}
        try{nm.notify(END,b.build());}catch(SecurityException ignored){}
    }
}
