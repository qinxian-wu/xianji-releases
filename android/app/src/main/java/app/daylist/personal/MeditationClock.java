package app.daylist.personal;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import org.json.JSONObject;

/** Independent deadline; never changes focus sessions or the JS business database. */
final class MeditationClock {
    static final int END=6401;
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("XianjiMeditation",Context.MODE_PRIVATE); }
    static JSONObject state(Context c) { try{return new JSONObject(prefs(c).getString("state","{}"));}catch(Exception e){return new JSONObject();} }
    static int boot(Context c) { return Settings.Global.getInt(c.getContentResolver(),Settings.Global.BOOT_COUNT,0); }
    static PendingIntent alarm(Context c) { return PendingIntent.getBroadcast(c,END,new Intent(c,MeditationReceiver.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE); }
    static long remaining(Context c,JSONObject s) {
        return Math.max(0,s.optInt("boot")==boot(c)?s.optLong("endElapsed")-SystemClock.elapsedRealtime():s.optLong("endsAt")-System.currentTimeMillis());
    }
    static void save(Context c,JSONObject s) throws Exception { if(!prefs(c).edit().putString("state",s.toString()).commit())throw new java.io.IOException(); }
    static synchronized JSONObject sync(Context c,JSONObject requested,boolean vibrate) throws Exception {
        JSONObject s=state(c);
        if(requested==null||!"active".equals(requested.optString("status"))) {
            c.getSystemService(AlarmManager.class).cancel(alarm(c));
            if("active".equals(s.optString("status"))) { s.put("status","cancelled"); save(c,s); }
            return s;
        }
        String id=requested.optString("id");
        long start=requested.optLong("startedAt"),end=requested.optLong("endsAt");
        if(id.isEmpty()||end<=start||end-start>900000)throw new IllegalArgumentException();
        if(!id.equals(s.optString("id"))) {
            long left=Math.max(0,Math.min(end-start,end-System.currentTimeMillis()));
            s=new JSONObject(requested.toString()).put("endElapsed",SystemClock.elapsedRealtime()+left).put("boot",boot(c)).put("vibrate",vibrate);
            save(c,s);
        } else { s.put("vibrate",vibrate); save(c,s); }
        refresh(c); return state(c);
    }
    static synchronized void refresh(Context c) {
        JSONObject s=state(c);
        if(!"active".equals(s.optString("status")))return;
        long left=remaining(c,s);
        if(left==0){finish(c,s);return;}
        AlarmManager manager=c.getSystemService(AlarmManager.class);
        long end=SystemClock.elapsedRealtime()+left;
        try {
            if(FocusTimer.exact(c))manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,end,alarm(c));
            else manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,end,alarm(c));
        } catch(SecurityException e) { manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,end,alarm(c)); }
    }
    static synchronized JSONObject status(Context c) {
        JSONObject s=state(c);
        if("active".equals(s.optString("status"))&&remaining(c,s)==0){finish(c,s);s=state(c);}
        try { s.put("remainingMs","active".equals(s.optString("status"))?remaining(c,s):0).put("exact",FocusTimer.exact(c)); }catch(Exception ignored){}
        return s;
    }
    static void finish(Context c,JSONObject s) {
        if(!"active".equals(s.optString("status")))return;
        try { s.put("status","done"); save(c,s); }catch(Exception e){return;}
        c.getSystemService(AlarmManager.class).cancel(alarm(c));
        // Restore a completion receipt after process death, without ringing hours later.
        if(System.currentTimeMillis()-s.optLong("endsAt")>600000)return;
        boolean vibrate=s.optBoolean("vibrate");
        String channel="xianji-meditation-end-"+(vibrate?"vibrate":"quiet");
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        Uri sound=Uri.parse("android.resource://"+c.getPackageName()+"/raw/focus_bell");
        AudioAttributes attributes=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        if(Build.VERSION.SDK_INT>=26){NotificationChannel ch=new NotificationChannel(channel,"冥想结束",NotificationManager.IMPORTANCE_HIGH);ch.setSound(sound,attributes);ch.enableVibration(vibrate);if(vibrate)ch.setVibrationPattern(new long[]{0,60});nm.createNotificationChannel(ch);}
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(c,channel):new Notification.Builder(c);
        PendingIntent open=PendingIntent.getActivity(c,END,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        b.setSmallIcon(R.drawable.daylist_notification).setContentTitle("这段安静时间结束了").setContentText("慢慢睁开眼睛，按自己的节奏继续。").setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE);
        if(Build.VERSION.SDK_INT<26){b.setSound(sound,attributes);if(vibrate)b.setVibrate(new long[]{0,60});}
        try{nm.notify(END,b.build());}catch(SecurityException ignored){}
    }
}
