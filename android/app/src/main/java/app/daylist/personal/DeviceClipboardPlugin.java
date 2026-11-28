package app.daylist.personal;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="DeviceClipboard")
public class DeviceClipboardPlugin extends Plugin {
    @PluginMethod public void writeText(PluginCall call){
        String text=call.getString("text","");
        if(text.isEmpty()||text.length()>1000){call.reject("复制内容无效");return;}
        try{((ClipboardManager)getContext().getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("弦记",text));call.resolve();}
        catch(Exception ignored){call.reject("未能复制，请长按号码复制");}
    }
}
