package app.daylist.personal;
import android.content.*;
public class ReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) RetiredTimers.cleanUp(context);
        if(CalendarCards.REFRESH.equals(intent.getAction())) CalendarCards.refresh(context);
        else if(CalendarCards.HIDE.equals(intent.getAction())) CalendarCards.hide(context,intent);
        else if(TaskCards.REFRESH.equals(intent.getAction())) TaskCards.refresh(context);
        else if(TaskCards.HIDE.equals(intent.getAction())) TaskCards.hide(context,intent);
        else if("app.daylist.REMIND".equals(intent.getAction())) ReminderScheduler.deliver(context,intent);
        else ReminderScheduler.reschedule(context);
    }
}
