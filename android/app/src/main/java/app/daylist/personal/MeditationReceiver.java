package app.daylist.personal;
import android.content.*;
public class MeditationReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c,Intent intent){MeditationClock.refresh(c);}
}
