package app.daylist.personal;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="Reminders", permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class RemindersPlugin extends Plugin {
    private JSObject status() {
        NotificationManager manager=(NotificationManager)getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        boolean permitted=manager.areNotificationsEnabled();
        if(Build.VERSION.SDK_INT>=26 && manager.getNotificationChannel(ReminderScheduler.CHANNEL)!=null) permitted &= manager.getNotificationChannel(ReminderScheduler.CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;
        boolean cardsGranted=manager.areNotificationsEnabled();
        if(Build.VERSION.SDK_INT>=26 && manager.getNotificationChannel(CalendarCards.CHANNEL)!=null)cardsGranted &= manager.getNotificationChannel(CalendarCards.CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;
        boolean taskCardsGranted=manager.areNotificationsEnabled();
        if(Build.VERSION.SDK_INT>=26 && manager.getNotificationChannel(TaskCards.CHANNEL)!=null)taskCardsGranted &= manager.getNotificationChannel(TaskCards.CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;
        return new JSObject().put("granted",permitted).put("enabled",ReminderScheduler.enabled(getContext())).put("cardsGranted",cardsGranted).put("calendarMode",CalendarCards.mode(getContext())).put("taskCardsGranted",taskCardsGranted).put("taskMode",TaskCards.mode(getContext()));
    }
    @PluginMethod public void getStatus(PluginCall call) {call.resolve(status());}
    @PluginMethod public void enable(PluginCall call) {
        if(Build.VERSION.SDK_INT>=33 && getPermissionState("notifications")!=PermissionState.GRANTED) requestPermissionForAlias("notifications",call,"permissionResult");
        else finishEnable(call);
    }
    @PermissionCallback private void permissionResult(PluginCall call) {finishEnable(call);}
    private void finishEnable(PluginCall call) {
        ReminderScheduler.createChannel(getContext());
        boolean granted=getContext().getSystemService(NotificationManager.class).areNotificationsEnabled();
        ReminderScheduler.setEnabled(getContext(),granted);
        call.resolve(status());
    }
    @PluginMethod public void disable(PluginCall call) {ReminderScheduler.setEnabled(getContext(),false);call.resolve(status());}
    @PluginMethod public void sync(PluginCall call) {
        JSArray items=call.getArray("items");
        if(items==null){call.reject("Missing reminders");return;}
        try {ReminderScheduler.replace(getContext(),items,call.getArray("cards",new JSArray()),call.getArray("tasks",new JSArray()));call.resolve();} catch(Exception ignored){call.reject("提醒同步失败，请稍后重试");}
    }
    @PluginMethod public void calendarMode(PluginCall call) {
        try{CalendarCards.setMode(getContext(),call.getString("mode","off"));call.resolve(status());}catch(Exception e){call.reject("日程通知卡设置未保存，请重试");}
    }
    @PluginMethod public void restoreCalendarCard(PluginCall call) {CalendarCards.restore(getContext());call.resolve(status());}
    @PluginMethod public void takeCalendarOpen(PluginCall call) {
        android.content.Intent intent=getActivity().getIntent();String day=intent.getStringExtra("calendarDay");call.resolve(new JSObject().put("day",day));
    }
    @PluginMethod public void clearCalendarOpen(PluginCall call) {android.content.Intent intent=getActivity().getIntent();if(java.util.Objects.equals(intent.getStringExtra("calendarDay"),call.getString("day")))intent.removeExtra("calendarDay");call.resolve();}
    @PluginMethod public void taskMode(PluginCall call) {
        try{TaskCards.setMode(getContext(),call.getString("mode","off"));call.resolve(status());}catch(Exception e){call.reject("任务通知卡设置未保存，请重试");}
    }
    @PluginMethod public void restoreTaskCard(PluginCall call) {TaskCards.restore(getContext());call.resolve(status());}
    @PluginMethod public void takeTaskOpen(PluginCall call) {call.resolve(new JSObject().put("day",getActivity().getIntent().getStringExtra("taskDay")));}
    @PluginMethod public void clearTaskOpen(PluginCall call) {android.content.Intent intent=getActivity().getIntent();if(java.util.Objects.equals(intent.getStringExtra("taskDay"),call.getString("day")))intent.removeExtra("taskDay");call.resolve();}
    @Override protected void handleOnNewIntent(android.content.Intent intent){
        if(intent.hasExtra("calendarDay"))notifyListeners("calendarOpen",new JSObject(),true);
        if(intent.hasExtra("taskDay"))notifyListeners("taskOpen",new JSObject(),true);
    }
    @PluginMethod public void openSettings(PluginCall call) {
        android.content.Intent intent=new android.content.Intent(Build.VERSION.SDK_INT>=26?android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS:android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        if(Build.VERSION.SDK_INT>=26)intent.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());
        else intent.setData(android.net.Uri.parse("package:"+getContext().getPackageName()));
        getActivity().startActivity(intent);call.resolve();
    }
}
