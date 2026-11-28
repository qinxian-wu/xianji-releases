package app.daylist.personal;
import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.MediaSession;
import android.os.*;
public class FocusMusicService extends Service {
    static volatile boolean playing=false;
    private MediaPlayer player;private MediaSession session;private AudioManager audio;private AudioFocusRequest request;
    private final Handler handler=new Handler(Looper.getMainLooper());private boolean registered;
    private final BroadcastReceiver noisy=new BroadcastReceiver(){public void onReceive(Context c,Intent i){stopSelf();}};
    private final AudioManager.OnAudioFocusChangeListener focus=change->{if(change<0)stopSelf();};
    @Override public IBinder onBind(Intent i){return null;}
    @Override public int onStartCommand(Intent i,int flags,int id){
        if(i==null||"stop".equals(i.getAction())||!FocusTimer.running(this)){stopSelf();return START_NOT_STICKY;}
        if("volume".equals(i.getAction())){if(player!=null){float v=Math.max(0,Math.min(1,i.getFloatExtra("volume",.35f)));player.setVolume(v,v);}else stopSelf();return START_NOT_STICKY;}
        releasePlayer();String track=i.getStringExtra("track"),channel="xianji-focus-music";
        NotificationManager nm=getSystemService(NotificationManager.class);if(Build.VERSION.SDK_INT>=26){NotificationChannel ch=new NotificationChannel(channel,"专注背景音乐",NotificationManager.IMPORTANCE_LOW);ch.setSound(null,null);ch.enableVibration(false);nm.createNotificationChannel(ch);}
        PendingIntent stop=PendingIntent.getService(this,6303,new Intent(this,FocusMusicService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        session=new MediaSession(this,"弦记专注音乐");session.setCallback(new MediaSession.Callback(){@Override public void onStop(){stopSelf();}@Override public void onPause(){stopSelf();}});session.setActive(true);
        Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,channel):new Notification.Builder(this);
        b.setSmallIcon(R.drawable.daylist_notification).setContentTitle("弦记 · 专注背景音乐").setContentText("点击返回专注；结束计时自动停止").setContentIntent(FocusTimer.open(this)).setOngoing(true).addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause,"停止音乐",stop).build()).setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0));
        startForeground(FocusTimer.MUSIC,b.build());
        try{
            AudioAttributes attrs=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();audio=getSystemService(AudioManager.class);
            int accepted;if(Build.VERSION.SDK_INT>=26){request=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs).setOnAudioFocusChangeListener(focus,handler).build();accepted=audio.requestAudioFocus(request);}else accepted=audio.requestAudioFocus(focus,AudioManager.STREAM_MUSIC,AudioManager.AUDIOFOCUS_GAIN);
            if(accepted!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED)throw new IllegalStateException();
            int resource="dream".equals(track)?R.raw.focus_dream:"perspective".equals(track)?R.raw.focus_perspective:"meditation".equals(track)?R.raw.focus_meditation:0;if(resource==0)throw new IllegalArgumentException();
            player=new MediaPlayer();player.setAudioAttributes(attrs);android.content.res.AssetFileDescriptor fd=getResources().openRawResourceFd(resource);player.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());fd.close();player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);player.setLooping(true);float volume=Math.max(0,Math.min(1,i.getFloatExtra("volume",.35f)));player.setVolume(volume,volume);player.setOnErrorListener((p,w,e)->{FocusTimer.prefs(this).edit().putString("musicError","音乐播放中断，请重试").apply();stopSelf();return true;});player.prepare();player.start();playing=true;FocusTimer.prefs(this).edit().remove("musicError").apply();
            if(!registered){IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);if(Build.VERSION.SDK_INT>=33)registerReceiver(noisy,filter,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(noisy,filter);registered=true;}
            handler.removeCallbacksAndMessages(null);handler.postDelayed(new Runnable(){public void run(){if(!FocusTimer.running(FocusMusicService.this)){stopSelf();return;}handler.postDelayed(this,1000);}},1000);
        }catch(Exception e){FocusTimer.prefs(this).edit().putString("musicError","背景音乐未能播放，请返回专注页面重试").apply();stopSelf();}
        return START_NOT_STICKY;
    }
    private void releasePlayer(){playing=false;if(player!=null){player.release();player=null;}if(session!=null){session.release();session=null;}if(audio!=null){if(Build.VERSION.SDK_INT>=26&&request!=null)audio.abandonAudioFocusRequest(request);else audio.abandonAudioFocus(focus);}request=null;}
    @Override public void onDestroy(){handler.removeCallbacksAndMessages(null);releasePlayer();if(registered)unregisterReceiver(noisy);stopForeground(true);super.onDestroy();}
}
