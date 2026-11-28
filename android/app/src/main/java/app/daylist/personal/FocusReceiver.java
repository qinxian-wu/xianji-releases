package app.daylist.personal;
import android.content.*;
public class FocusReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){FocusTimer.refresh(context);}
}
