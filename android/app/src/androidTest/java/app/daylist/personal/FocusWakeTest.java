package app.daylist.personal;
import static org.junit.Assert.*;
import android.os.*;
import android.app.*;
import org.json.*;
import org.junit.Test;
public class FocusWakeTest extends Native046AcceptanceTest {
    @Test public void elapsedSilentFocusCanWakeLockedVmWithoutVibration()throws Exception{
        long now=System.currentTimeMillis();FocusTimer.replace(context,new JSONObject().put("id","wake-vm1").put("title","合成亮屏测试").put("start",now).put("end",now+7000).put("status","active"),new JSONObject().put("sound","silent").put("wakeScreen",true));
        try{shell("input keyevent 223");SystemClock.sleep(500);PowerManager power=context.getSystemService(PowerManager.class);assertFalse("Screen must first be off",power.isInteractive());long end=SystemClock.elapsedRealtime()+15000;while(!power.isInteractive()&&SystemClock.elapsedRealtime()<end)SystemClock.sleep(150);assertTrue("Actual alarm should wake VM1",power.isInteractive());nativeClick(nativeNode(n->"知道了".equals(String.valueOf(n.getText()))));NotificationChannel ch=context.getSystemService(NotificationManager.class).getNotificationChannel("xianji-focus-end-silent");assertFalse(ch.shouldVibrate());assertNull(ch.getSound());}
        finally{shell("input keyevent 224");FocusTimer.replace(context,null,new JSONObject());context.getSystemService(NotificationManager.class).cancel(FocusTimer.END);}
    }
}
