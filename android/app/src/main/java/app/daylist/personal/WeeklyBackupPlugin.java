package app.daylist.personal;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name="WeeklyBackup")
public class WeeklyBackupPlugin extends Plugin {
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private void resolveStatus(PluginCall call){try{call.resolve(new JSObject(WeeklyBackupManager.status(getContext()).toString()));}catch(Exception ignored){call.reject("备份状态读取失败");}}
    @PluginMethod public void getStatus(PluginCall call){io.execute(()->resolveStatus(call));}
    @PluginMethod public void setEnabled(PluginCall call){io.execute(()->{try{WeeklyBackupManager.setEnabled(getContext(),call.getBoolean("enabled",true));resolveStatus(call);}catch(Exception ignored){call.reject("备份设置保存失败");}});}
    @PluginMethod public void backupNow(PluginCall call){io.execute(()->{if(WeeklyBackupManager.backup(getContext(),false))resolveStatus(call);else call.reject("备份未完成，旧备份仍保留，请检查可用空间");});}
    @PluginMethod public void readBackup(PluginCall call){io.execute(()->{try{call.resolve(new JSObject().put("raw",WeeklyBackupManager.read(getContext(),call.getString("id",""))));}catch(Exception ignored){call.reject("备份文件无法读取，旧文件仍保留");}});}
    @PluginMethod public void chooseFolder(PluginCall call){
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try{startActivityForResult(call,intent,"folderSelected");}catch(Exception ignored){call.reject("无法打开文件夹选择器");}
    }
    @ActivityCallback private void folderSelected(PluginCall call,ActivityResult result){
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK||result.getData()==null||result.getData().getData()==null){resolveStatus(call);return;}
        try{
            Uri uri=result.getData().getData();int flags=result.getData().getFlags()&(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if((flags&Intent.FLAG_GRANT_WRITE_URI_PERMISSION)==0)throw new IllegalStateException();
            getContext().getContentResolver().takePersistableUriPermission(uri,flags);
            if(!WeeklyBackupManager.prefs(getContext()).edit().putString("folder",uri.toString()).putLong("lastExternalAt",0).commit())throw new IllegalStateException();
            resolveStatus(call);
        }catch(Exception ignored){call.reject("文件夹授权失败，请选择可写入的独立文件夹");}
    }
    @PluginMethod public void forgetFolder(PluginCall call){
        String folder=WeeklyBackupManager.prefs(getContext()).getString("folder","");
        if(!WeeklyBackupManager.prefs(getContext()).edit().remove("folder").putLong("lastExternalAt",0).commit()){call.reject("设置未能保存");return;}
        try{if(!folder.isEmpty())getContext().getContentResolver().releasePersistableUriPermission(Uri.parse(folder),Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);}catch(Exception ignored){}
        resolveStatus(call);
    }
    @Override protected void handleOnDestroy(){io.shutdown();}
}
