package app.daylist.personal;
import static org.junit.Assert.*;
import android.app.NotificationManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.*;
import java.util.function.Predicate;
import org.json.*;
import org.junit.Test;

/** Real system picker and unavailable-app paths; never substitutes the export bridge. */
public class Native046AcceptanceTest extends AssistantFlowTest {
    private AccessibilityNodeInfo find(AccessibilityNodeInfo node,Predicate<AccessibilityNodeInfo> match){if(node==null)return null;if(match.test(node))return node;for(int i=0;i<node.getChildCount();i++){AccessibilityNodeInfo result=find(node.getChild(i),match);if(result!=null)return result;}return null;}
    protected AccessibilityNodeInfo nativeNode(Predicate<AccessibilityNodeInfo> match)throws Exception{android.app.UiAutomation automation=InstrumentationRegistry.getInstrumentation().getUiAutomation();android.accessibilityservice.AccessibilityServiceInfo info=automation.getServiceInfo();info.flags|=android.accessibilityservice.AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS|android.accessibilityservice.AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;info.eventTypes=android.view.accessibility.AccessibilityEvent.TYPES_ALL_MASK;info.packageNames=null;automation.setServiceInfo(info);long end=SystemClock.elapsedRealtime()+12000;do{AccessibilityNodeInfo node=find(automation.getRootInActiveWindow(),match);if(node==null)for(android.view.accessibility.AccessibilityWindowInfo window:automation.getWindows()){if(!window.isActive()&&!window.isFocused())continue;node=find(window.getRoot(),match);if(node!=null)break;}if(node!=null)return node;SystemClock.sleep(150);}while(SystemClock.elapsedRealtime()<end);AccessibilityNodeInfo root=InstrumentationRegistry.getInstrumentation().getUiAutomation().getRootInActiveWindow();StringBuilder tree=new StringBuilder();dump(root,tree);java.nio.file.Files.write(new File(context.getExternalFilesDir(null),"native-control-failure.txt").toPath(),tree.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));android.graphics.Bitmap shot=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"native-control-failure.png"))){shot.compress(android.graphics.Bitmap.CompressFormat.PNG,100,output);}shot.recycle();throw new AssertionError("Native control not found: "+tree);}
    private void dump(AccessibilityNodeInfo node,StringBuilder tree){if(node==null)return;tree.append(node.getPackageName()).append(" | ").append(node.getClassName()).append(" | ").append(node.getText()).append(" | ").append(node.getContentDescription()).append(" | ").append(node.getViewIdResourceName()).append("\n");for(int i=0;i<node.getChildCount();i++)dump(node.getChild(i),tree);}
    protected void nativeClick(AccessibilityNodeInfo node){while(node!=null&&!node.isClickable())node=node.getParent();assertNotNull(node);assertTrue(node.performAction(AccessibilityNodeInfo.ACTION_CLICK));}
    protected void saveNative(String filename)throws Exception{
        String root=InstrumentationRegistry.getArguments().getString("exportRootLabel");
        if(root!=null&&!root.isEmpty()) {
            nativeClick(nativeNode(node->"显示根目录".equals(String.valueOf(node.getContentDescription()))||"Show roots".equals(String.valueOf(node.getContentDescription()))));
            nativeClick(nativeNode(node->root.equals(String.valueOf(node.getText()))));
        }
        AccessibilityNodeInfo name=nativeNode(node->"android.widget.EditText".equals(String.valueOf(node.getClassName()))&&String.valueOf(node.getPackageName()).contains("documentsui"));Bundle text=new Bundle();text.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,filename);assertTrue(name.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,text));
        nativeClick(nativeNode(node->node.isEnabled()&&("保存".equals(String.valueOf(node.getText()))||"SAVE".equals(String.valueOf(node.getText()))||"Save".equals(String.valueOf(node.getText())))));
    }
    @Test public void exportCancellationPreservesDataAndRemovesTemporaryPayload()throws Exception{
        String before=database().toString();File directory=new File(context.getCacheDir(),"document-exports");int count=directory.list()==null?0:directory.list().length;
        js("window.cancelledExport=null;window.Capacitor.nativePromise('DocumentExport','saveFile',{name:'synthetic-cancel.txt',mime:'text/plain',data:'合成取消导出'}).then(r=>window.cancelledExport=r);return true;");
        nativeNode(n->"android.widget.EditText".equals(String.valueOf(n.getClassName()))&&String.valueOf(n.getPackageName()).contains("documentsui"));
        InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);
        waitFor("window.cancelledExport?.saved===false");assertEquals(before,database().toString());assertEquals(count,directory.list()==null?0:directory.list().length);
    }
    @Test public void actualLargeTextAndJsonExportsKeepBytes()throws Exception{
        File initialDirectory=new File(context.getCacheDir(),"document-exports");int existingFiles=initialDirectory.list()==null?0:initialDirectory.list().length;String before=database().toString();for(String mime:new String[]{"text/plain","application/json"}){
            js("window.exportText="+(mime.equals("text/plain")?"'合成问题记录\\n'.repeat(120000)":"JSON.stringify({schema:'synthetic-export',notes:['合成文本','取消不改数据']})")+";window.actualExport=null;window.Capacitor.nativePromise('DocumentExport','saveFile',{name:'xianji-test.txt',mime:"+JSONObject.quote(mime)+",data:window.exportText}).then(result=>window.actualExport=result);return true;");
            saveNative("xianji-046-"+System.currentTimeMillis()+(mime.equals("text/plain")?".txt":".json"));waitFor("window.actualExport?.saved===true");String uri=String.valueOf(js("return window.actualExport.uri;"));String expected=String.valueOf(js("return window.exportText;"));
            try(InputStream input=context.getContentResolver().openInputStream(android.net.Uri.parse(uri));ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[8192];int read;while((read=input.read(buffer))!=-1)output.write(buffer,0,read);assertEquals(expected,new String(output.toByteArray(),java.nio.charset.StandardCharsets.UTF_8));}
            assertTrue(android.provider.DocumentsContract.deleteDocument(context.getContentResolver(),android.net.Uri.parse(uri)));
        }assertEquals(before,database().toString());File directory=new File(context.getCacheDir(),"document-exports");assertNotNull(directory.list());assertEquals("Successful exports must remove temporary payloads",existingFiles,directory.list().length);
    }
    private android.service.notification.StatusBarNotification card(){for(android.service.notification.StatusBarNotification item:context.getSystemService(NotificationManager.class).getActiveNotifications())if(CalendarCards.TAG.equals(item.getTag()))return item;return null;}
    @Test public void calendarDrawerClickPreservesEditing()throws Exception{
        click("button[aria-label='打开设置']");button("开启本机提醒");waitFor("document.querySelector('.settings-content').textContent.includes('关闭本机提醒')");click(".sheet-header button");saved();String day=java.time.LocalDate.now().plusDays(2).toString();
        ReminderScheduler.replace(context,new JSONArray(),new JSONArray().put(new JSONObject().put("id","draft-navigation").put("title","通知定位样本").put("start",day+"T09:00").put("end",day+"T10:00")));CalendarCards.setMode(context,"always");
        click("button[aria-label='新建记录']");button("任务要做的事，先放进清单");form();fill("input[name=title]","通知点击时尚未保存的任务");
        InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);AccessibilityNodeInfo title=nativeNode(node->String.valueOf(node.getText()).contains("1 项日程未结束"));InstrumentationRegistry.getInstrumentation().getUiAutomation().waitForIdle(300,5000);SystemClock.sleep(500);
        android.graphics.Bitmap shot=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"calendar-drawer-visible-046.png"))){shot.compress(android.graphics.Bitmap.CompressFormat.PNG,100,output);}shot.recycle();nativeClick(title);
        waitFor("document.visibilityState==='visible' && document.querySelector('.calendar-toolbar input')?.value==='"+day+"'");assertEquals("通知点击时尚未保存的任务",js("return document.querySelector('input[name=title]').value;"));assertEquals(0,records("tasks").length());screenshot("calendar-click-preserves-draft");ReminderScheduler.setEnabled(context,false);
    }
    @Test public void systemCalendarCardDrawerAndAutomaticEndRefresh()throws Exception{
        click("button[aria-label='打开设置']");button("开启本机提醒");waitFor("document.querySelector('.settings-content').textContent.includes('关闭本机提醒')");click(".sheet-header button");saved();
        java.time.LocalDateTime now=java.time.LocalDateTime.now();java.time.LocalDateTime end=now.plusMinutes(1).withSecond(0).withNano(0);if(java.time.Duration.between(now,end).getSeconds()<20)end=end.plusMinutes(1);java.time.format.DateTimeFormatter format=java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");
        JSONArray items=new JSONArray();items.put(new JSONObject().put("id","end-soon").put("title","即将结束的合成日程").put("start",now.minusMinutes(5).format(format)).put("end",end.format(format)));items.put(new JSONObject().put("id","later").put("title","通知抽屉合成日程").put("start",now.plusMinutes(5).format(format)).put("end",now.plusHours(1).format(format)));
        ReminderScheduler.replace(context,new JSONArray(),items);CalendarCards.setMode(context,"always");assertNotNull(card());assertTrue(card().getNotification().extras.getString("android.title").contains("2 项"));
        InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS);
        nativeNode(node->String.valueOf(node.getText()).contains("2 项日程未结束"));InstrumentationRegistry.getInstrumentation().getUiAutomation().waitForIdle(300,5000);SystemClock.sleep(500);android.graphics.Bitmap capture=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"calendar-system-drawer-046.png"))){capture.compress(android.graphics.Bitmap.CompressFormat.PNG,100,output);}capture.recycle();
        nativeClick(nativeNode(node->"收起".equals(String.valueOf(node.getText()))));long wait=SystemClock.elapsedRealtime()+5000;while(card()!=null&&SystemClock.elapsedRealtime()<wait)SystemClock.sleep(100);assertNull(card());
        InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);CalendarCards.restore(context);assertNotNull(card());InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_HOME);
        // No calls to refresh/receiver inside this wait: only the actual Android alarm may update it.
        wait=SystemClock.elapsedRealtime()+160000;while(SystemClock.elapsedRealtime()<wait){if(card()!=null&&card().getNotification().extras.getString("android.title").contains("1 项"))break;SystemClock.sleep(500);}assertNotNull(card());assertTrue("OS must remove the expired entry",card().getNotification().extras.getString("android.title").contains("1 项"));assertTrue(card().getNotification().extras.getString("android.text").contains("通知抽屉合成日程"));
        context.startActivity(new android.content.Intent(context,MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK|android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));waitFor("document.visibilityState==='visible'");ReminderScheduler.setEnabled(context,false);assertNull(card());
    }
    @Test public void actualPngPickerSaveReadbackAndCancel()throws Exception{
        newTransaction("PNG合成午餐","28.50",false);startTutoringAssistant();String before=database().toString();button("复盘图");button("生成可视化复盘");waitFor("document.querySelector('.review-image')!==null");
        // Observe only the real bridge result, including the granted document URI.
        js("const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){const result=original.call(this,plugin,method,options);return plugin==='DocumentExport'?result.then(value=>{window.actualExport=value;return value;}):result;};return true;");
        button("导出 PNG 图片");saveNative("xianji-review-046-"+System.currentTimeMillis()+".png");
        waitFor("window.actualExport?.saved===true");String uri=String.valueOf(js("return window.actualExport.uri;"));byte[] bytes;
        try(InputStream input=context.getContentResolver().openInputStream(android.net.Uri.parse(uri));ByteArrayOutputStream output=new ByteArrayOutputStream()){assertNotNull(input);byte[] buffer=new byte[8192];int read;while((read=input.read(buffer))!=-1)output.write(buffer,0,read);bytes=output.toByteArray();}
        assertTrue(bytes.length>1000);assertEquals(137,bytes[0]&255);assertEquals(80,bytes[1]&255);android.graphics.Bitmap bitmap=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length);assertNotNull(bitmap);assertEquals(960,bitmap.getWidth());assertTrue(bitmap.getHeight()>700);bitmap.recycle();
        try(FileOutputStream output=new FileOutputStream(new File(context.getExternalFilesDir(null),"actual-review-046.png"))){output.write(bytes);}screenshot("review-png-saved-native");
        js("window.actualExport=null;return true;");button("导出 PNG 图片");nativeNode(node->"android.widget.EditText".equals(String.valueOf(node.getClassName()))&&String.valueOf(node.getPackageName()).contains("documentsui"));InstrumentationRegistry.getInstrumentation().getUiAutomation().waitForIdle(300,5000);SystemClock.sleep(400);for(int attempt=0;attempt<5&&!Boolean.TRUE.equals(js("return window.actualExport?.saved===false;"));attempt++){nativeNode(node->String.valueOf(node.getPackageName()).contains("documentsui"));InstrumentationRegistry.getInstrumentation().getUiAutomation().performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK);SystemClock.sleep(500);}waitFor("window.actualExport?.saved===false");assertEquals(before,database().toString());assertEquals(Boolean.TRUE,js("return !!document.querySelector('.review-image');"));
        assertTrue("Delete only our exported synthetic test document",android.provider.DocumentsContract.deleteDocument(context.getContentResolver(),android.net.Uri.parse(uri)));
    }
    @Test public void missingPhoneAppsExplainAndRecordFailure()throws Exception{
        startTutoringAssistant();String before=database().toString();
        service("const i=data.messages.map(m=>m.role).lastIndexOf('user');if(!data.messages.slice(i+1).some(m=>m.role==='tool'))return window.assistantTool('prepare_phone_action',{action:{kind:'alarm',title:'缺少时钟的合成测试',hour:7,minute:30,days:[]}});return window.assistantReply('已准备闹钟卡片，点击后在时钟应用核对。');");
        tutoringChat("设一个7点半的手机闹钟",false);click(".phone-action-card .phone-action-buttons button");waitFor("document.querySelector('.phone-action-card').textContent.includes('打开失败')");assertTrue(js("return document.querySelector('.phone-action-card').textContent;").toString().contains("没有可接收"));assertEquals(before,database().toString());waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");assertTrue(issueStore().toString().contains("没有可接收"));screenshot("phone-no-clock-explained");
    }
}
