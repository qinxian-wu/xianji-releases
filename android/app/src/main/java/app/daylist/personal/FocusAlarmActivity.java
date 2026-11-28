package app.daylist.personal;
import android.app.Activity;
import android.os.*;
import android.view.*;
import android.widget.*;
public class FocusAlarmActivity extends Activity {
    @Override public void onCreate(Bundle state){super.onCreate(state);
        if(Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setGravity(Gravity.CENTER);root.setPadding(40,40,40,40);root.setBackgroundColor(0xff181a20);
        TextView title=new TextView(this);title.setText("专注时间到");title.setTextColor(0xffffffff);title.setTextSize(30);root.addView(title);
        TextView hint=new TextView(this);hint.setText("辛苦了，休息一下");hint.setTextColor(0xffbcbcc4);hint.setTextSize(18);hint.setPadding(0,28,0,48);root.addView(hint);
        Button close=new Button(this);close.setText("知道了");close.setOnClickListener(v->finish());root.addView(close);setContentView(root);
        new Handler(Looper.getMainLooper()).postDelayed(()->{if(!isFinishing())finish();},60000);
    }
}
