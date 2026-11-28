package app.daylist.personal;
import static org.junit.Assert.*;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import org.json.*;
import org.junit.Test;

/** Explicit authorized real-service acceptance. No HTTP substitution or credentials in evidence. */
public class Assistant046LiveTest extends AppFlowTest {
    @Test public void continueRealDeletionAfterRepair() throws Exception {
        assertEquals("verify", androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("persistence"));
        File file=new File(context.getFilesDir(),"live-api-key"); assertTrue(file.exists()); String key;
        try { key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim(); } finally { Files.deleteIfExists(file.toPath()); }
        click("button[aria-label='打开设置']"); fill("input[type=password]",key); button("保存设置"); saved();
        button("助手"); button("历史对话"); click(".conversation-select");
        waitFor("document.querySelectorAll('.chat-entry').length>0 && !document.querySelector('.conversation-sheet')");
        try {
            int count;
            if (!"true".equals(androidx.test.platform.app.InstrumentationRegistry.getArguments().getString("phoneOnly"))) {
            count=((Number)js("return document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length;")).intValue();
            fill("textarea[aria-label='对助手说']","删除刚才的合成紫竹清单任务，请提供待确认清单。"); click("button[aria-label='发送给助手']");
            long until=android.os.SystemClock.elapsedRealtime()+240000;
            while(android.os.SystemClock.elapsedRealtime()<until && !Boolean.TRUE.equals(js("return !document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length>"+count+";"))) android.os.SystemClock.sleep(300);
            assertTrue(js("return [...document.querySelectorAll('.chat-entry.assistant,.chat-entry.error')].pop().classList.contains('assistant');").equals(true));
            waitFor("document.querySelector('.deletion-card button')!==null"); assertEquals(1,records("tasks").length());
            screenshot("live060-first-delete-card-after-repair");
            button("确认删除这 1 项"); waitFor("!document.querySelector('.deletion-card button')"); assertEquals(0,records("tasks").length());
            undoLatestChatOperation(); assertEquals(1,records("tasks").length()); assertEquals("done",records("tasks").getJSONObject(0).getString("status"));
            }
            count=((Number)js("return document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length;")).intValue();
            fill("textarea[aria-label='对助手说']","帮我在手机时钟中设置每天早上7点30分的闹钟，标题合成复习提醒，请准备手机联动入口，我自己在时钟里确认。"); click("button[aria-label='发送给助手']");
            long until=android.os.SystemClock.elapsedRealtime()+240000;
            while(android.os.SystemClock.elapsedRealtime()<until && !Boolean.TRUE.equals(js("return !document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length>"+count+";"))) android.os.SystemClock.sleep(300);
            waitFor("document.querySelector('.phone-action-card')!==null"); assertEquals(1,records("events").length());
            screenshot("live060-phone-and-independent-undo"); closeChat();
            scenario.recreate(); scenario.onActivity(a->web=a.getBridge().getWebView()); waitFor("document.querySelector('.topbar')!==null");
            button("助手"); button("历史对话"); click(".conversation-select"); waitFor("document.querySelector('.phone-action-card')!==null");
            assertEquals(3,((Number)js("return document.querySelectorAll('.draft-row').length;")).intValue());
        } finally {
            String history=chatHistory().toString(2); assertFalse(history.contains(key));
            Files.write(new File(context.getExternalFilesDir(null),"live060-repaired-conversation.json").toPath(),history.getBytes(StandardCharsets.UTF_8));
        }
    }
    private void send(String text,int ignored)throws Exception{int count=((Number)js("return document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length;")).intValue()+1;fill("textarea[aria-label='对助手说']",text);click("button[aria-label='发送给助手']");waitForLive("!document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length==="+count);assertEquals("Real service returned an error",0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());}
    private void mode(boolean execute)throws Exception{js("const box=document.querySelector('.chat-mode-panel input');if(box.checked!=="+execute+")box.click();return true;");waitFor("document.querySelector('.chat-mode-panel input').checked==="+execute+" && !document.querySelector('.chat-mode-panel input').disabled");}
    @Test public void livePhoneCardAfterPlainChat()throws Exception{
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue(file.exists());String key;try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();button("助手");mode(false);String before=database().toString();
        try{
            send("弦记的日程通知卡如何开启？简短介绍就好。",0);mode(true);
            send("帮我在手机时钟中设置每天早上7点30分的闹钟，标题‘合成复习提醒’，请准备可点击的手机联动入口，我自己在时钟里确认。",0);waitFor("document.querySelector('.phone-action-card')!==null");assertEquals(Boolean.TRUE,js("return document.querySelector('.phone-action-card').textContent.includes('待打开');"));assertEquals(before,database().toString());
            JSONArray entries=chatHistory();JSONObject payload=entries.getJSONObject(entries.length()-1).getJSONArray("phoneActions").getJSONObject(0).getJSONObject("payload");assertEquals("alarm",payload.getString("kind"));assertEquals(7,payload.getInt("hour"));assertEquals(30,payload.getInt("minute"));assertEquals(7,payload.getJSONArray("days").length());screenshot("live046-phone-confirmed");
            closeChat();scenario.recreate();scenario.onActivity(activity->web=activity.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");button("历史对话");click(".conversation-select");waitFor("document.querySelector('.phone-action-card')!==null");assertEquals(before,database().toString());
        }finally{String history=chatHistoryText();assertFalse(history.contains(key));Files.write(new File(context.getExternalFilesDir(null),"live046-phone.json").toPath(),history.getBytes(StandardCharsets.UTF_8));}
    }
    @Test public void liveChatGuideDraftExecutionDeletionPhoneAndHistory()throws Exception{
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue(file.exists());String key;try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();button("助手");mode(false);String before=database().toString();
        js("const original=window.Capacitor.nativePromise;window.liveRequests=[];window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp'&&method==='post')window.liveRequests.push({hasTools:!!options.data?.tools});return original.call(this,plugin,method,options);};return true;");
        try {
            send("请用Markdown简短说明：弦记怎样生成复盘图片和开启日程通知卡？我现在只问用法，不操作记录。",1);assertEquals(before,database().toString());assertEquals(Boolean.TRUE,js("return window.liveRequests.length===1 && !window.liveRequests[0].hasTools;"));String answer=String.valueOf(js("return document.querySelector('.chat-entry.assistant').textContent;"));assertTrue(answer.contains("复盘"));assertTrue(answer.contains("通知"));
            mode(true);button("整理草稿");String tomorrow=java.time.LocalDate.now().plusDays(1).toString();
            send("请整理三条新增记录："+tomorrow+"需要完成工作任务‘合成紫竹清单’；"+tomorrow+"14:00至15:00安排‘合成青山会议’；今天午餐实际花费12.50元，账目名‘合成测试午餐’。",2);
            assertEquals(before,database().toString());waitFor("document.querySelectorAll('.draft-row').length===3");button("确认将选中 3 条入库");waitFor("[...document.querySelectorAll('.draft-row')].every(row=>row.textContent.includes('已保存过'))");assertEquals(1,records("tasks").length());assertEquals(1,records("events").length());assertEquals(1250,records("transactions").getJSONObject(0).getInt("amountCents"));
            send("把任务‘合成紫竹清单’标为已完成，直接操作。",3);assertEquals("done",records("tasks").getJSONObject(0).getString("status"));
            send("删除刚才的‘合成紫竹清单’这个任务。",4);waitFor("document.querySelector('.deletion-card button')!==null");assertEquals(1,records("tasks").length());button("确认删除这 1 项");waitFor("!document.querySelector('.chat-progress') && !document.querySelector('.deletion-card button')");assertEquals(0,records("tasks").length());undoLatestChatOperation();assertEquals(1,records("tasks").length());assertEquals("done",records("tasks").getJSONObject(0).getString("status"));
            int count=((Number)js("return document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length;")).intValue();
            send("帮我在手机时钟中设置每天早上7点30分的闹钟，标题‘合成复习提醒’，请准备可点击的手机联动入口，我自己在时钟里确认。",count+1);waitFor("document.querySelector('.phone-action-card')!==null");assertEquals(Boolean.TRUE,js("return document.querySelector('.phone-action-card').textContent.includes('待打开');"));assertEquals(1,records("events").length());screenshot("live046-chat-draft-delete-phone");
            closeChat();scenario.recreate();scenario.onActivity(activity->web=activity.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");button("历史对话");click(".conversation-select");waitFor("document.querySelector('.phone-action-card')!==null");assertEquals(3,((Number)js("return document.querySelectorAll('.draft-row').length;")).intValue());assertEquals(1,records("tasks").length());
        } finally {
            String history=chatHistoryText();assertFalse(history.contains(key));Files.write(new File(context.getExternalFilesDir(null),"live046-conversation.json").toPath(),history.getBytes(StandardCharsets.UTF_8));
        }
    }
}
