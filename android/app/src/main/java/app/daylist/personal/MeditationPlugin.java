package app.daylist.personal;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.media.MediaPlayer;

@CapacitorPlugin(name="Meditation")
public class MeditationPlugin extends Plugin {
    private MediaPlayer preview;
    @PluginMethod public void sync(PluginCall call){try{call.resolve(JSObject.fromJSONObject(MeditationClock.sync(getContext(),call.getObject("session"),Boolean.TRUE.equals(call.getBoolean("vibrate",false)))));}catch(Exception e){call.reject("冥想系统计时未同步，请重试");}}
    @PluginMethod public void status(PluginCall call){try{call.resolve(JSObject.fromJSONObject(MeditationClock.status(getContext())));}catch(Exception e){call.reject("冥想状态读取失败");}}
    @PluginMethod public void keepAwake(PluginCall call){boolean enabled=Boolean.TRUE.equals(call.getBoolean("enabled",false));getActivity().runOnUiThread(()->{((MainActivity)getActivity()).setMeditationAwake(enabled);call.resolve();});}
    @PluginMethod public void preview(PluginCall call){getActivity().runOnUiThread(()->{try{if(preview!=null)preview.release();preview=MediaPlayer.create(getContext(),R.raw.focus_bell);preview.setVolume(.35f,.35f);preview.setOnCompletionListener(p->{p.release();if(preview==p)preview=null;});preview.start();call.resolve();}catch(Exception e){call.reject("试音未能播放，请检查媒体音量");}});}
    @Override protected void handleOnDestroy(){if(preview!=null){preview.release();preview=null;}}
}
