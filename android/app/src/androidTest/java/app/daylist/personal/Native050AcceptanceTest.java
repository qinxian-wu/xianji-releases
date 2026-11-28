package app.daylist.personal;
import static org.junit.Assert.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.media.MediaPlayer;
import android.graphics.*;
import java.io.*;
import org.json.*;
import org.junit.Test;

public class Native050AcceptanceTest extends Native046AcceptanceTest {
    @Test public void allPackagedFocusAudioDecode()throws Exception{
        for(int id:new int[]{R.raw.focus_dream,R.raw.focus_perspective,R.raw.focus_meditation,R.raw.focus_bell,R.raw.focus_digital}){MediaPlayer player=MediaPlayer.create(context,id);assertNotNull(player);assertTrue(player.getDuration()>1000);player.release();}
    }
    private void enableFocus()throws Exception{click("button[aria-label='打开设置']");click("button[aria-label='专注模块']");waitFor("document.querySelector('button[aria-label=专注模块]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=专注模块]').disabled");click(".sheet-header button");saved();page("专注");}
    private Uri sample(String name,String mime,byte[] bytes)throws Exception{ContentValues values=new ContentValues();values.put(MediaStore.Downloads.DISPLAY_NAME,name);values.put(MediaStore.Downloads.MIME_TYPE,mime);values.put(MediaStore.Downloads.RELATIVE_PATH,"Download");values.put(MediaStore.Downloads.IS_PENDING,1);Uri uri=context.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);try(OutputStream out=context.getContentResolver().openOutputStream(uri)){out.write(bytes);}values.clear();values.put(MediaStore.Downloads.IS_PENDING,0);context.getContentResolver().update(uri,values,null,null);return uri;}
    private void tap(String selector)throws Exception{
        js("document.querySelector("+JSONObject.quote(selector)+").scrollIntoView({block:'center'});return true;");SystemClock.sleep(250);
        JSONObject point=(JSONObject)js("const r=document.querySelector("+JSONObject.quote(selector)+").getBoundingClientRect();return {x:(r.left+r.width/2)*devicePixelRatio,y:(r.top+r.height/2)*devicePixelRatio};");int[] origin=new int[2];androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getLocationOnScreen(origin));shell("input tap "+(origin[0]+point.getInt("x"))+" "+(origin[1]+point.getInt("y")));
    }
    private boolean clickableAncestor(android.view.accessibility.AccessibilityNodeInfo node) {
        while(node != null) { if(node.isClickable()) return true; node=node.getParent(); }
        return false;
    }
    private void pick(String name)throws Exception{
        // Android 15 first offers Photo Picker for images; use its Browse route to pick our named synthetic file.
        android.view.accessibility.AccessibilityNodeInfo navigation=nativeNode(node->"显示根目录".equals(String.valueOf(node.getContentDescription()))||"Show roots".equals(String.valueOf(node.getContentDescription()))||"更多选项".equals(String.valueOf(node.getContentDescription()))||"More options".equals(String.valueOf(node.getContentDescription())));
        String description=String.valueOf(navigation.getContentDescription());nativeClick(navigation);
        if(description.equals("更多选项")||description.equals("More options")) {
            nativeClick(nativeNode(node->String.valueOf(node.getText()).contains("浏览")||String.valueOf(node.getText()).toLowerCase().contains("browse")));
            nativeClick(nativeNode(node->"显示根目录".equals(String.valueOf(node.getContentDescription()))||"Show roots".equals(String.valueOf(node.getContentDescription()))));
        }nativeClick(nativeNode(node->("下载".equals(String.valueOf(node.getText()))||"Downloads".equals(String.valueOf(node.getText())))&&clickableAncestor(node)));androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().getUiAutomation().waitForIdle(300,3000);SystemClock.sleep(400);android.view.accessibility.AccessibilityNodeInfo item=nativeNode(node->name.equals(String.valueOf(node.getText()))||String.valueOf(node.getContentDescription()).startsWith(name+","));android.graphics.Rect bounds=new android.graphics.Rect();item.getBoundsInScreen(bounds);assertTrue("File item enabled="+item.isEnabled()+" bounds="+bounds,item.isEnabled()&&!bounds.isEmpty());shell("input tap "+bounds.centerX()+" "+bounds.centerY());SystemClock.sleep(600);android.graphics.Bitmap capture=androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();try(FileOutputStream out=new FileOutputStream(new File(context.getExternalFilesDir(null),"picker-after-touch.png"))){capture.compress(Bitmap.CompressFormat.PNG,100,out);}capture.recycle();}
    @Test public void actualBackgroundAndAttachmentPickersRetainPrivateFiles()throws Exception{
        String filename="xianji-focus-sample-"+System.currentTimeMillis()+".png";Bitmap bitmap=Bitmap.createBitmap(600,800,Bitmap.Config.ARGB_8888);new Canvas(bitmap).drawColor(Color.rgb(42,67,88));ByteArrayOutputStream bytes=new ByteArrayOutputStream();bitmap.compress(Bitmap.CompressFormat.PNG,100,bytes);bitmap.recycle();Uri uri=sample(filename,"image/png",bytes.toByteArray());String textname="xianji-note-"+System.currentTimeMillis()+".txt";Uri txt=sample(textname,"text/plain","合成附件：明天阅读半小时。".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        try{enableFocus();button("偏好");js("[...document.querySelectorAll('.focus-options button')].find(b=>b.textContent==='从相册选择背景').setAttribute('data-native-pick','background');return true;");tap("[data-native-pick=background]");pick(filename);waitFor("document.querySelector('.focus-options').textContent.includes('我的图片')");JSONObject config=new JSONObject(preferences.getString("daylist.focus.config.v1","{}"));assertEquals("custom",config.getString("background"));assertTrue(new File(context.getFilesDir(),config.getString("customImage")).exists());button("计时");button("沉浸时钟");waitFor("document.querySelector('.focus-stage').style.backgroundImage.includes('data:image/jpeg')");screenshot("custom-focus-background");click("button[aria-label=退出沉浸时钟]");saved();button("助手");click("button[aria-label='添加图片或附件']");tap(".attachment-option:nth-child(2)");pick(textname);waitFor("document.querySelector('.attachment-chip')!==null");click(".attachment-preview-button");waitFor("document.querySelector('.attachment-preview-content pre')?.textContent.includes('明天阅读半小时')");screenshot("native-file-picked-text");assertEquals(0,records("tasks").length());}
        finally{context.getContentResolver().delete(uri,null,null);context.getContentResolver().delete(txt,null,null);}
    }
    @Test public void focusReviewPngNativeExportAndAllAudioDecode()throws Exception{
        enableFocus();button("助手");button("复盘图");button("清空选择");js("[...document.querySelectorAll('.review-scope label')].find(l=>l.textContent.trim()==='专注').querySelector('input').click();return true;");button("生成可视化复盘");waitFor("!!document.querySelector('.review-image')");js("const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){const result=original.call(this,p,m,o);return p==='DocumentExport'?result.then(v=>{window.actualExport=v;return v;}):result;};return true;");button("导出 PNG 图片");saveNative("xianji-focus-review-"+System.currentTimeMillis()+".png");waitFor("window.actualExport?.saved===true");Uri uri=Uri.parse(String.valueOf(js("return window.actualExport.uri;")));try(InputStream in=context.getContentResolver().openInputStream(uri)){Bitmap image=BitmapFactory.decodeStream(in);assertNotNull(image);assertEquals(960,image.getWidth());try(FileOutputStream out=new FileOutputStream(new File(context.getExternalFilesDir(null),"focus-review-export-050.png"))){image.compress(Bitmap.CompressFormat.PNG,100,out);}image.recycle();}android.provider.DocumentsContract.deleteDocument(context.getContentResolver(),uri);
        for(int id:new int[]{R.raw.focus_dream,R.raw.focus_perspective,R.raw.focus_meditation,R.raw.focus_bell,R.raw.focus_digital}){MediaPlayer player=MediaPlayer.create(context,id);assertNotNull(player);assertTrue(player.getDuration()>1000);player.release();}
    }
}
