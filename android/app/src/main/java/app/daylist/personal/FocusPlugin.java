package app.daylist.personal;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
@CapacitorPlugin(name="FocusTimer",permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class FocusPlugin extends Plugin {
    JSObject status(){return new JSObject().put("notifications",getContext().getSystemService(NotificationManager.class).areNotificationsEnabled()).put("exact",FocusTimer.exact(getContext())).put("fullScreen",FocusTimer.fullScreen(getContext())).put("musicPlaying",FocusMusicService.playing).put("musicError",FocusTimer.prefs(getContext()).getString("musicError",""));}
    @PluginMethod public void getStatus(PluginCall call){call.resolve(status());}
    @PluginMethod public void sync(PluginCall call){try{FocusTimer.replace(getContext(),call.getObject("timer"),call.getObject("config",new JSObject()));call.resolve();}catch(Exception e){call.reject("专注提醒同步失败，请重新打开应用");}}
    @PluginMethod public void requestNotifications(PluginCall call){if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED)requestPermissionForAlias("notifications",call,"permissionResult");else{FocusTimer.refresh(getContext());call.resolve(status());}}
    @PermissionCallback private void permissionResult(PluginCall call){FocusTimer.refresh(getContext());call.resolve(status());}
    @PluginMethod public void openPermission(PluginCall call){
        String kind=call.getString("kind","");Intent i;
        if("exact".equals(kind)&&Build.VERSION.SDK_INT>=31)i=new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getContext().getPackageName()));
        else if("fullScreen".equals(kind)&&Build.VERSION.SDK_INT>=34)i=new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,Uri.parse("package:"+getContext().getPackageName()));
        else if(Build.VERSION.SDK_INT>=26)i=new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());
        else i=new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getContext().getPackageName()));
        try{getActivity().startActivity(i);call.resolve();}catch(Exception e){call.reject("当前系统没有这个设置入口，请在系统设置中管理弦记的提醒权限");}
    }
    @PluginMethod public void playMusic(PluginCall call){
        String track=call.getString("track","");if(!java.util.Arrays.asList("meditation","dream","perspective").contains(track)){call.reject("请选择可用音乐");return;}if(!FocusTimer.running(getContext())){call.reject("请先开始专注计时");return;}
        Intent i=new Intent(getContext(),FocusMusicService.class).putExtra("track",track).putExtra("volume",call.getFloat("volume",.35f));
        try{if(Build.VERSION.SDK_INT>=26)getContext().startForegroundService(i);else getContext().startService(i);call.resolve();}catch(Exception e){call.reject("音乐未能开始，请回到专注页面重试");}
    }
    @PluginMethod public void setMusicVolume(PluginCall call){
        if(!FocusMusicService.playing){call.resolve();return;}
        Intent i=new Intent(getContext(),FocusMusicService.class).setAction("volume").putExtra("volume",call.getFloat("volume",.35f));
        try{getContext().startService(i);call.resolve();}catch(Exception e){call.reject("音乐音量未能调整，请重试");}
    }
    @PluginMethod public void stopMusic(PluginCall call){getContext().stopService(new Intent(getContext(),FocusMusicService.class));call.resolve();}
    @PluginMethod public void takeOpen(PluginCall call){call.resolve(new JSObject().put("open",getActivity().getIntent().getBooleanExtra("focusOpen",false)));}
    @PluginMethod public void clearOpen(PluginCall call){getActivity().getIntent().removeExtra("focusOpen");call.resolve();}
    @Override protected void handleOnNewIntent(Intent intent){if(intent.getBooleanExtra("focusOpen",false))notifyListeners("focusOpen",new JSObject(),true);}
    @Override protected void handleOnResume(){FocusTimer.refresh(getContext());}
}
