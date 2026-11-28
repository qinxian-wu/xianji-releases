package app.daylist.personal;

import android.content.*;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.*;
import java.util.ArrayList;

@CapacitorPlugin(name="PhoneActions")
public class PhoneActionsPlugin extends Plugin {
    static Intent intentFor(JSONObject action)throws Exception{
        String kind=action.getString("kind"),title=action.getString("title");
        if(title.trim().isEmpty()||title.length()>160)throw new IllegalArgumentException();
        if("alarm".equals(kind)){
            int hour=integer(action,"hour"),minute=integer(action,"minute");if(hour<0||hour>23||minute<0||minute>59)throw new IllegalArgumentException();
            String date=action.optString("date","");if(!date.isEmpty()&&!"null".equals(date)){java.util.Calendar next=java.util.Calendar.getInstance();long now=next.getTimeInMillis();next.set(java.util.Calendar.HOUR_OF_DAY,hour);next.set(java.util.Calendar.MINUTE,minute);next.set(java.util.Calendar.SECOND,0);next.set(java.util.Calendar.MILLISECOND,0);if(next.getTimeInMillis()<=now)next.add(java.util.Calendar.DATE,1);if(!new java.text.SimpleDateFormat("yyyy-MM-dd",java.util.Locale.US).format(next.getTime()).equals(date)||action.optJSONArray("days")!=null&&action.getJSONArray("days").length()>0)throw new IllegalArgumentException();}
            Intent intent=new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_MESSAGE,title).putExtra(AlarmClock.EXTRA_HOUR,hour).putExtra(AlarmClock.EXTRA_MINUTES,minute).putExtra(AlarmClock.EXTRA_SKIP_UI,false);
            JSONArray days=action.optJSONArray("days");if(days!=null&&days.length()>0){if(days.length()>7)throw new IllegalArgumentException();ArrayList<Integer> values=new ArrayList<>();for(int i=0;i<days.length();i++){double raw=days.getDouble(i);int day=(int)raw;if(raw!=day||day<1||day>7)throw new IllegalArgumentException();if(!values.contains(day))values.add(day);}intent.putIntegerArrayListExtra(AlarmClock.EXTRA_DAYS,values);}
            return intent;
        }
        if("calendar".equals(kind)){
            long start=CalendarCards.time(action.getString("start")),end=CalendarCards.time(action.getString("end"));String note=action.optString("note","");if(end<=start||note.length()>2000)throw new IllegalArgumentException();
            return new Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE,title).putExtra(CalendarContract.Events.DESCRIPTION,note).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,start).putExtra(CalendarContract.EXTRA_EVENT_END_TIME,end);
        }
        if("note".equals(kind)){String text=action.getString("text");if(text.trim().isEmpty()||text.length()>4000)throw new IllegalArgumentException();return new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TITLE,title).putExtra(Intent.EXTRA_SUBJECT,title).putExtra(Intent.EXTRA_TEXT,title+"\n\n"+text);}
        throw new IllegalArgumentException();
    }
    private static int integer(JSONObject action,String name)throws Exception{double value=action.getDouble(name);if(!Double.isFinite(value)||value!=(int)value)throw new IllegalArgumentException();return (int)value;}
    @PluginMethod public void open(PluginCall call){
        final Intent intent;final boolean share;
        try{JSONObject action=call.getObject("action");if(action==null)throw new IllegalArgumentException();intent=intentFor(action);share="note".equals(action.getString("kind"));}catch(Exception e){call.reject("手机联动内容不完整或格式有误，请重新准备");return;}
        getActivity().runOnUiThread(()->{
            try{getActivity().startActivity(share?Intent.createChooser(intent,"发送到备忘录或其他应用"):intent);call.resolve(new JSObject().put("opened",true));}
            catch(ActivityNotFoundException e){call.reject("手机没有可接收此操作的应用，请安装或启用对应的时钟、日历或备忘录应用");}
            catch(Exception e){call.reject("系统未能打开目标应用，请检查后重试；没有确认外部保存结果");}
        });
    }
}
