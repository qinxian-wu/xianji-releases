package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import org.junit.Test;

/** Explicit acceptance scenario; drive the real Android folder picker on disposable VM1. */
public class WeeklyBackupFlowTest extends AppFlowTest {
    private String content(Uri uri)throws Exception{
        try(InputStream input=context.getContentResolver().openInputStream(uri);ByteArrayOutputStream output=new ByteArrayOutputStream()){
            assertNotNull(input);byte[] chunk=new byte[4096];int count;while((count=input.read(chunk))!=-1)output.write(chunk,0,count);return output.toString(StandardCharsets.UTF_8.name());
        }
    }
    @Test public void externalFolderRestoreAndPermissionLoss()throws Exception{
        assertEquals("vm1-folder-picker",androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("folderGuard"));
        WeeklyBackupManager.setEnabled(context,false);
        WeeklyBackupManager.prefs(context).edit().remove("folder").putString("items","[]").putLong("lastExternalAt",0).commit();
        newTask("独立文件夹备份样本");String original=database().toString();
        click("button[aria-label='打开设置']");click(".weekly-backup-settings>summary");button("选择独立备份文件夹（推荐）");
        long deadline=SystemClock.elapsedRealtime()+180000;
        while(WeeklyBackupManager.prefs(context).getString("folder","").isEmpty()&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(200);
        String folder=WeeklyBackupManager.prefs(context).getString("folder","");assertFalse("Choose the isolated acceptance folder in the system picker",folder.isEmpty());
        button("立即备份一次");waitFor("!document.querySelector('.weekly-backup-settings .setting-action').disabled && document.querySelector('.weekly-backup-settings').textContent.includes('手动周备份')");
        assertTrue(WeeklyBackupManager.status(context).getLong("lastExternalAt")>0);
        Uri tree=Uri.parse(folder), children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));Uri exported=null;
        try(Cursor cursor=context.getContentResolver().query(children,new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME},null,null,null)){
            assertNotNull(cursor);while(cursor.moveToNext())if(cursor.getString(1).startsWith("弦记备份-")){Uri candidate=DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));if(new JSONObject(content(candidate)).toString().equals(original))exported=candidate;}
        }
        assertNotNull("Actual exported JSON must equal the saved database",exported);String exportedRaw=content(exported);
        assertFalse(exportedRaw.contains("apiKey"));assertFalse(exportedRaw.contains("daylist.chatHistory"));screenshot("weekly-external-file-saved");
        click(".sheet-header button");saved();newTask("备份之后新增的样本");assertEquals(2,records("tasks").length());
        click("button[aria-label='打开设置']");click(".weekly-backup-settings>summary");
        js("[...document.querySelectorAll('.weekly-backup-settings .setting-action')].find(e=>e.textContent.includes('手动周备份')).click();return true;");waitFor("document.querySelector('.weekly-backup-settings .recovery-confirm')!==null");
        assertEquals(2,records("tasks").length());button("确认恢复这份周备份");waitFor("!document.querySelector('.weekly-backup-settings .recovery-confirm')");assertEquals(businessOnly(original),businessOnly(database().toString()));
        click(".sheet-header button");saved();newTask("外部JSON导入前样本");click("button[aria-label='打开设置']");
        js("const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File(["+JSONObject.quote(exportedRaw)+"],'external-weekly.json',{type:'application/json'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
        waitFor("document.querySelector('.import-content')!==null");assertEquals(2,records("tasks").length());button("用此备份恢复");saved();assertEquals(businessOnly(original),businessOnly(database().toString()));
        context.getContentResolver().releasePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        // The picker also grants temporary access for the activity lifetime.
        // A separate instrumentation process verifies access loss after restart.
        assertTrue(context.getContentResolver().getPersistedUriPermissions().stream().noneMatch(permission->permission.getUri().equals(tree)));
    }
    @Test public void permissionLossAfterRestartKeepsLocalBackup()throws Exception{
        assertEquals("vm1-folder-picker",androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("folderGuard"));
        assertEquals("verify",androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("persistence"));
        String original=database().toString();assertFalse(WeeklyBackupManager.prefs(context).getString("folder","").isEmpty());
        assertTrue(WeeklyBackupManager.backup(context,false));assertTrue(WeeklyBackupManager.status(context).getString("error").contains("独立文件备份失败"));
        JSONObject latest=WeeklyBackupManager.status(context).getJSONArray("items").getJSONObject(0);assertEquals(original,new JSONObject(WeeklyBackupManager.read(context,latest.getString("id"))).toString());
        click("button[aria-label='打开设置']");click(".weekly-backup-settings>summary");waitFor("document.querySelector('.weekly-backup-settings').textContent.includes('独立文件备份失败')");screenshot("weekly-permission-loss-local-preserved");
        button("停止备份到该文件夹（已有文件保留）");waitFor("document.querySelector('.weekly-backup-settings').textContent.includes('选择独立备份文件夹')");
        String previousIndex=WeeklyBackupManager.prefs(context).getString("items","");
        java.io.File blocked=java.io.File.createTempFile("blocked-backup-root",".tmp",context.getCacheDir());
        android.content.Context blockedContext=new android.content.ContextWrapper(context){@Override public java.io.File getFilesDir(){return blocked;}};
        try{assertFalse(WeeklyBackupManager.backup(blockedContext,false));assertEquals(previousIndex,WeeklyBackupManager.prefs(context).getString("items",""));assertEquals(original,new JSONObject(WeeklyBackupManager.read(context,latest.getString("id"))).toString());}finally{assertTrue(blocked.delete());}
    }
}
