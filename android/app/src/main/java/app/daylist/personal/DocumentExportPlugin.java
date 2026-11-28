package app.daylist.personal;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.OutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Save user-requested text or locally drawn PNG through the document picker. */
@CapacitorPlugin(name="DocumentExport")
public class DocumentExportPlugin extends Plugin {
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private File pendingFile(PluginCall call){
        String id=call.getString("pendingExport","");
        if(!id.matches("[a-f0-9-]{36}"))throw new IllegalArgumentException();
        return new File(new File(getContext().getCacheDir(),"document-exports"),id);
    }
    private void discard(PluginCall call){try{pendingFile(call).delete();}catch(Exception ignored){}}
    @PluginMethod public void saveFile(PluginCall call){
        String name=call.getString("name",""),data=call.getString("data"),mime=call.getString("mime","");
        boolean image=mime.equals("image/png")&&"base64".equals(call.getString("encoding"));
        if(name.isEmpty()||name.length()>180||name.contains("/")||name.contains("\\")||data==null||data.length()>30000000||!(image||mime.equals("application/json")||mime.equals("text/plain"))){call.reject("导出文件格式不正确");return;}
        byte[] bytes;
        try{bytes=image?Base64.decode(data,Base64.DEFAULT):data.getBytes(StandardCharsets.UTF_8);if(image){int[] signature={137,80,78,71,13,10,26,10};if(bytes.length<8)throw new IllegalArgumentException();for(int i=0;i<8;i++)if((bytes[i]&255)!=signature[i])throw new IllegalArgumentException();}}catch(Exception ignored){call.reject("PNG图片内容无效");return;}
        // Capacitor serializes pending calls into Activity state. Large strings there
        // exceed Android's Binder limit when the document picker backgrounds this app.
        // Persist only a private random token, which also survives Activity recreation.
        try{
            File directory=new File(getContext().getCacheDir(),"document-exports");if(!directory.exists()&&!directory.mkdirs())throw new IllegalStateException();
            File[] stale=directory.listFiles();if(stale!=null)for(File file:stale)if(file.isFile()&&file.getName().matches("[a-f0-9-]{36}")&&System.currentTimeMillis()-file.lastModified()>7L*24*60*60*1000)file.delete();
            call.getData().put("pendingExport",java.util.UUID.randomUUID().toString());
            try(FileOutputStream output=new FileOutputStream(pendingFile(call))){output.write(bytes);}
            call.getData().remove("data");
        }catch(Exception ignored){discard(call);call.reject("导出临时文件未能保存，请检查设备可用空间后重试");return;}
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name);
        try{startActivityForResult(call,intent,"documentSelected");}catch(Exception ignored){discard(call);call.reject("无法打开系统文件选择器，请检查设备文件管理器");}
    }
    @ActivityCallback private void documentSelected(PluginCall call,ActivityResult result){
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK||result.getData()==null||result.getData().getData()==null){discard(call);call.resolve(new JSObject().put("saved",false));return;}
        io.execute(()->{
            try{
                try(FileInputStream input=new FileInputStream(pendingFile(call));OutputStream output=getContext().getContentResolver().openOutputStream(result.getData().getData(),"wt")){
                    if(output==null)throw new IllegalStateException();byte[] buffer=new byte[8192];int length;while((length=input.read(buffer))!=-1)output.write(buffer,0,length);output.flush();
                }
                call.resolve(new JSObject().put("saved",true).put("uri",result.getData().getData().toString()));
            }catch(Exception ignored){call.reject("文件未能完整保存，请检查位置和可用空间后重新导出；本机原记录仍保留");}finally{discard(call);}
        });
    }
    @Override protected void handleOnDestroy(){io.shutdown();}
}
