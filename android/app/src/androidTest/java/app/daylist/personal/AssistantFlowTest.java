package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import org.json.*;
import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;

/** Pending 0.4.2 acceptance. Never run until the user confirms this batch. */
public class AssistantFlowTest extends AppFlowTest {
    protected void service(String body)throws Exception{
        js("window.assistantRequests=[];window.assistantCounter=0;window.assistantReply=text=>({status:200,data:{usage:{prompt_tokens:100,completion_tokens:80},choices:[{finish_reason:'stop',message:{content:text}}]}});window.assistantTool=(name,args,content='')=>({status:200,data:{usage:{prompt_tokens:100,completion_tokens:80},choices:[{finish_reason:'tool_calls',message:{content,tool_calls:[{id:'test-'+(++window.assistantCounter),type:'function',function:{name,arguments:JSON.stringify(args)}}]}}]}});const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin!=='CapacitorHttp')return previous.call(this,plugin,method,options);window.assistantRequests.push(options.data);return Promise.resolve((function(data){"+body+"})(options.data));};return true;");
    }
    private void selectConversation(String title)throws Exception{
        button("历史对话");waitFor("document.querySelector('.conversation-select')!==null");
        js("const row=[...document.querySelectorAll('.conversation-select')].find(e=>e.querySelector('strong').textContent==="+JSONObject.quote(title)+");if(!row)throw Error('Conversation missing');row.click();return true;");
        waitFor("!document.querySelector('.conversation-sheet')");
    }
    @Test public void failureOutputAndFollowupContextSurvive()throws Exception{
        startTutoringAssistant();String before=database().toString();
        service("const user=data.messages.filter(m=>m.role==='user').pop().content;if(data.tool_choice==='none')return window.assistantReply('这次没有保存。首次应收110元，申请未到账应记待收款，请补充每课时多长。');if(user==='可以')return window.assistantReply('收到，请补充每课时分钟数与上课时间。');return window.assistantTool('apply_tutoring_salary',{},'首次课预计 **110 元**，准备登记申请。');");
        tutoringChat("电工技术首次两课时55元时薪，日常140元，已申请尚未打款",true);
        assertTrue(js("return document.querySelector('.failure-explanation').textContent;").toString().contains("110"));click(".failure-output>summary");assertTrue(js("return document.querySelector('.failure-output').textContent;").toString().contains("110"));assertEquals(before,database().toString());
        tutoringChat("可以",false);assertEquals(Boolean.TRUE,js("const request=window.assistantRequests.at(-1);return request.messages.some(m=>m.role==='user'&&m.content.includes('电工技术'))&&request.messages.some(m=>m.role==='assistant'&&m.content.includes('每课时多长'));"));
        assertEquals(before,database().toString());screenshot("assistant-failure-explained");
    }
    @Test public void conversationsKeepMultipleTurnsAndResumeAfterRestart()throws Exception{
        startTutoringAssistant();service("return window.assistantReply('收到：'+data.messages.filter(m=>m.role==='user').map(m=>m.content).join('，'));");
        tutoringChat("上午安排",false);tutoringChat("上午第二步",false);button("新对话");waitFor("document.querySelectorAll('.chat-entry').length===0");tutoringChat("下午安排",false);
        selectConversation("上午安排");assertEquals(4,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());tutoringChat("接着上午",false);
        assertEquals(Boolean.TRUE,js("const text=JSON.stringify(window.assistantRequests.at(-1).messages);return text.includes('上午第二步')&&!text.includes('下午安排');"));
        closeChat();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());
        selectConversation("上午安排");assertEquals(6,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());button("历史对话");waitFor("document.querySelectorAll('.conversation-row').length===2");screenshot("saved-whole-conversations");
        click("button[aria-label='删除对话：下午安排']");button("确认删除对话");waitFor("document.querySelectorAll('.conversation-row').length===1");assertEquals(6,chatHistory().length());
    }
    @Test public void taskCompletionAndDeletionRequireOnlyDeletionConfirmation()throws Exception{
        newTask("测试助手任务");startTutoringAssistant();
        service("const user=data.messages.filter(m=>m.role==='user').pop().content;if(user==='可以')return window.assistantReply('请点击确认删除或回复确认删除。');const start=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(start+1).filter(m=>m.role==='tool');if(!results.length)return window.assistantTool('query_records',{kind:'task',search:'测试助手任务'});if(results.length===1){const id=JSON.parse(results[0].content).records[0].id;return user.includes('完成')?window.assistantTool('update_task',{id,changes:{status:'done'}}):window.assistantTool('request_delete_records',{items:[{kind:'task',id}]});}return window.assistantReply(user.includes('完成')?'已标记完成':'请确认待删除清单。');");
        tutoringChat("标记测试助手任务已完成",false);assertEquals("done",records("tasks").getJSONObject(0).getString("status"));
        tutoringChat("删除测试助手任务",false);assertEquals(1,records("tasks").length());tutoringChat("可以",false);assertEquals(1,records("tasks").length());
        button("确认删除这 1 项");waitFor("document.querySelector('.deletion-card').textContent.includes('已确认删除')");assertEquals(0,records("tasks").length());assertTrue(preferences.getString("daylist.recovery.v1","").contains("删除"));
        screenshot("assistant-delete-confirmed");undoLatestChatOperation();closeChat();assertEquals(1,records("tasks").length());assertEquals("done",records("tasks").getJSONObject(0).getString("status"));
        button("助手");tutoringChat("删除测试助手任务",false);button("取消删除");waitFor("!document.querySelector('.deletion-card button')");assertEquals(1,records("tasks").length());
        tutoringChat("删除测试助手任务",false);int calls=((Number)js("return window.assistantRequests.length;")).intValue();tutoringChat("确认删除",false);assertEquals(0,records("tasks").length());assertEquals(calls,((Number)js("return window.assistantRequests.length;")).intValue());
    }
    @Test public void weeklyBackupsRotateReadAndExcludeSecrets()throws Exception{
        WeeklyBackupManager.setEnabled(context,false);WeeklyBackupManager.prefs(context).edit().putString("items","[]").remove("folder").commit();
        newTask("每周备份测试记录");preferences.edit().putString("secret-fixture","must-not-be-exported").commit();
        for(int i=0;i<10;i++)assertTrue(WeeklyBackupManager.backup(context,false));
        JSONObject status=WeeklyBackupManager.status(context);JSONArray items=status.getJSONArray("items");assertEquals(8,items.length());
        String raw=WeeklyBackupManager.read(context,items.getJSONObject(0).getString("id"));assertEquals(database().toString(),new JSONObject(raw).toString());assertFalse(raw.contains("must-not-be-exported"));
        WeeklyBackupManager.setEnabled(context,true);assertFalse(androidx.work.WorkManager.getInstance(context).getWorkInfosForUniqueWork("xianji-weekly-backup").get().isEmpty());
        click("button[aria-label='打开设置']");click(".weekly-backup-settings>summary");waitFor("document.querySelector('.weekly-backup-settings').textContent.includes('关闭每周自动备份')");screenshot("weekly-backup-settings");
        WeeklyBackupManager.setEnabled(context,false);
    }
    @Test public void liveDeepSeekTrialRateAndUnpaidSalary()throws Exception{
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue("Provision authorized disposable credential after approval",file.exists());String key;
        try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        enableTutoring();click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();button("助手");
        fill("textarea[aria-label='对助手说']","建立两个课程辅导档案，学生都叫测试小禾，来源自接单，长期时薪都是140元。今天电工技术9点到11点已上完2小时，这是首次课，本次优惠时薪55元，应收110元；电工电子技术14点到16点已上完2小时，按正常时薪应收280元。这两节课都已申请薪资，但尚未打款，登记为已完成待收款，不要记到账收入。");click("button[aria-label='发送给助手']");
        waitForLive("!document.querySelector('.chat-progress') && !!document.querySelector('.chat-entry.assistant,.chat-entry.error')");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());
        assertEquals(2,tutoring().getJSONArray("projects").length());JSONArray sessions=tutoring().getJSONArray("sessions");assertEquals(2,sessions.length());int total=0;for(int i=0;i<2;i++){assertEquals("done",sessions.getJSONObject(i).getString("status"));total+=sessions.getJSONObject(i).getInt("expectedCents");}assertEquals(39000,total);assertEquals(0,tutoring().getJSONArray("payments").length());assertEquals(0,records("transactions").length());
        for(int i=0;i<2;i++)assertEquals(14000,tutoring().getJSONArray("projects").getJSONObject(i).getInt("hourlyRateCents"));
        String before=database().toString();fill("textarea[aria-label='对助手说']","可以。只告诉我刚才总共待收多少钱，不要改记录。");click("button[aria-label='发送给助手']");waitForLive("document.querySelectorAll('.chat-entry.assistant').length===2 && !document.querySelector('.chat-progress')");assertEquals(before,database().toString());assertTrue(js("return [...document.querySelectorAll('.chat-entry.assistant')].pop().textContent;").toString().contains("390"));screenshot("live-trial-rate-unpaid-followup");
        fill("textarea[aria-label='对助手说']","修改刚才电工技术档案的计划为每周复习一次。然后在这个已有档案下登记今天18点到19点已完成的一小时课程，本次特别约定应收1000元，不改变档案长期时薪，今天1000元已实际到账。请登记这次课程并收款，其他两节仍未到账。");click("button[aria-label='发送给助手']");
        waitForLive("!document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length===3");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());
        assertEquals(3,tutoring().getJSONArray("sessions").length());assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(1,records("transactions").length());
        JSONObject paid=tutoring().getJSONArray("payments").getJSONObject(0);assertEquals(100000,paid.getInt("amountCents"));assertEquals(records("transactions").getJSONObject(0).getString("id"),paid.getString("transactionId"));assertEquals(100000,records("transactions").getJSONObject(0).getInt("amountCents"));
        boolean updated=false;for(int i=0;i<2;i++){JSONObject project=tutoring().getJSONArray("projects").getJSONObject(i);assertEquals(14000,project.getInt("hourlyRateCents"));if(project.getString("title").contains("电工技术")){assertTrue(project.getString("plan").contains("每周"));updated=true;}}assertTrue(updated);screenshot("live-existing-project-payment-once");
    }
}
