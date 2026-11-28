package app.daylist.personal;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.AtomicFile;
import androidx.work.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.TimeUnit;

/** Separate weekly index prevents background work from racing the JS recovery index. */
public final class WeeklyBackupManager {
    private static final String WORK="xianji-weekly-backup", NOW="xianji-weekly-catchup";
    private static final long WEEK=TimeUnit.DAYS.toMillis(7);
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("XianjiWeeklyBackup",Context.MODE_PRIVATE);}
    static boolean enabled(Context c){return prefs(c).getBoolean("enabled",true);}
    static void schedule(Context c){
        WorkManager manager=WorkManager.getInstance(c);
        if(!enabled(c)){manager.cancelUniqueWork(WORK);manager.cancelUniqueWork(NOW);return;}
        manager.enqueueUniquePeriodicWork(WORK,ExistingPeriodicWorkPolicy.KEEP,new PeriodicWorkRequest.Builder(WeeklyBackupWorker.class,7,TimeUnit.DAYS).setInitialDelay(7,TimeUnit.DAYS).build());
        if(System.currentTimeMillis()-prefs(c).getLong("lastLocalAt",0)>=WEEK)manager.enqueueUniqueWork(NOW,ExistingWorkPolicy.KEEP,new OneTimeWorkRequest.Builder(WeeklyBackupWorker.class).build());
    }
    static synchronized void setEnabled(Context c,boolean value)throws IOException{
        if(!prefs(c).edit().putBoolean("enabled",value).commit())throw new IOException("Cannot save setting");schedule(c);
    }
    static synchronized JSONObject status(Context c)throws JSONException{
        SharedPreferences p=prefs(c);
        return new JSONObject().put("enabled",enabled(c)).put("folderSelected",!p.getString("folder","").isEmpty())
            .put("lastLocalAt",p.getLong("lastLocalAt",0)).put("lastExternalAt",p.getLong("lastExternalAt",0))
            .put("error",p.getString("error","")).put("items",new JSONArray(p.getString("items","[]")));
    }
    private static File payload(Context c,String id)throws IOException{
        if(!id.matches("[a-f0-9-]{36}"))throw new IOException("Invalid backup id");
        return new File(new File(c.getFilesDir(),"weekly-backups"),id+".json");
    }
    static synchronized String read(Context c,String id)throws Exception{
        JSONArray items=new JSONArray(prefs(c).getString("items","[]"));boolean found=false;
        for(int i=0;i<items.length();i++)if(id.equals(items.getJSONObject(i).getString("id")))found=true;
        if(!found)throw new IOException("Backup missing");
        return new String(new AtomicFile(payload(c,id)).readFully(),StandardCharsets.UTF_8);
    }
    static synchronized boolean backup(Context c,boolean automatic){
        if(automatic&&!enabled(c))return true;
        SharedPreferences p=prefs(c);
        try{
            String raw=c.getSharedPreferences("CapacitorStorage",Context.MODE_PRIVATE).getString("daylist.database.v1",null);
            if(raw==null)return true; // No invented empty backup and no credentials/settings copied.
            JSONObject db=new JSONObject(raw);JSONArray tasks=db.getJSONArray("tasks"),events=db.getJSONArray("events"),transactions=db.getJSONArray("transactions");
            JSONObject tutoring=db.optJSONObject("tutoring");
            String id=UUID.randomUUID().toString();long at=System.currentTimeMillis();
            File path=payload(c,id);if(!path.getParentFile().isDirectory()&&!path.getParentFile().mkdirs())throw new IOException("Cannot create directory");
            AtomicFile file=new AtomicFile(path);FileOutputStream stream=null;
            try{stream=file.startWrite();stream.write(raw.getBytes(StandardCharsets.UTF_8));file.finishWrite(stream);}catch(Exception e){if(stream!=null)file.failWrite(stream);throw e;}
            JSONObject item=new JSONObject().put("id",id).put("at",at).put("tasks",tasks.length()).put("events",events.length()).put("transactions",transactions.length())
                .put("tutoringProjects",tutoring==null?0:tutoring.getJSONArray("projects").length()).put("reason",automatic?"每周自动备份":"手动周备份");
            JSONArray old=new JSONArray(p.getString("items","[]")),next=new JSONArray().put(item);
            for(int i=0;i<Math.min(7,old.length());i++)next.put(old.getJSONObject(i));
            if(!p.edit().putString("items",next.toString()).putLong("lastLocalAt",at).putString("error","").commit())throw new IOException("Cannot save index");
            for(int i=7;i<old.length();i++){try{new AtomicFile(payload(c,old.getJSONObject(i).getString("id"))).delete();}catch(Exception ignored){}}
            String folder=p.getString("folder","");
            if(!folder.isEmpty()){
                try{
                    Uri tree=Uri.parse(folder);Uri parent=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
                    String name="弦记备份-"+new SimpleDateFormat("yyyy-MM-dd-HHmmss",Locale.ROOT).format(new Date(at))+"-"+id.substring(0,8)+".json";
                    Uri target=DocumentsContract.createDocument(c.getContentResolver(),parent,"application/json",name);
                    if(target==null)throw new IOException("Cannot create backup file");
                    try(OutputStream output=c.getContentResolver().openOutputStream(target,"w")){if(output==null)throw new IOException("Cannot write backup file");output.write(raw.getBytes(StandardCharsets.UTF_8));}
                    catch(Exception failed){try{DocumentsContract.deleteDocument(c.getContentResolver(),target);}catch(Exception ignored){}throw failed;}
                    p.edit().putLong("lastExternalAt",at).commit();
                }catch(Exception ignored){p.edit().putString("error","本机周备份已保存，但独立文件备份失败。请检查文件夹授权或可用空间后点立即备份。").commit();}
            }
            return true;
        }catch(Exception ignored){p.edit().putString("error","本次每周备份未完成，已有备份仍保留。请检查可用空间后重试。").commit();return false;}
    }
}
