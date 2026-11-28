package app.daylist.personal;

import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;

/** 0.4.4 user-authorized acceptance; inherits the isolated application guard. */
public class DeletionFlowTest extends AssistantFlowTest {
    private void textualService()throws Exception{
        service("const user=data.messages.filter(m=>m.role==='user').pop().content;if(!data.messages[0].content.includes('应用校验发现'))return window.assistantReply('请确认删除周报测试。');const last=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(last+1).filter(m=>m.role==='tool');if(!results.length)return window.assistantTool('query_records',{kind:'task',search:'周报测试'});if(results.length===1)return window.assistantTool('request_delete_records',{items:[{kind:'task',id:JSON.parse(results[0].content).records[0].id}]});return window.assistantReply('请确认删除。');");
    }
    @Test public void firstRequestRepairsTextAndConsecutiveCardsStaySafe()throws Exception{
        newTask("周报测试");startTutoringAssistant();textualService();
        tutoringChat("删除周报测试",false);assertEquals(1,records("tasks").length());assertEquals(1,((Number)js("return document.querySelectorAll('.chat-entry.user').length;")).intValue());waitFor("document.querySelector('.deletion-card button')!==null");
        assertEquals(4,((Number)js("return window.assistantRequests.length;")).intValue());waitFor("document.querySelector('.chat-progress')===null");JSONArray history=chatHistory();assertEquals(4,history.getJSONObject(history.length()-1).getJSONArray("charges").length());
        screenshot("delete-first-request-card");button("取消删除");assertEquals(1,records("tasks").length());
        tutoringChat("删除周报测试",false);tutoringChat("删除周报测试",false);assertEquals(2,((Number)js("return document.querySelectorAll('.deletion-card button').length;")).intValue());
        int calls=((Number)js("return window.assistantRequests.length;")).intValue();tutoringChat("确认删除",false);assertEquals(calls,((Number)js("return window.assistantRequests.length;")).intValue());assertEquals(0,records("tasks").length());undoLatestChatOperation();closeChat();assertEquals(1,records("tasks").length());
    }
    @Test public void repeatedTextAndOfflineFailureKeepRecordsAndAllowFollowup()throws Exception{
        newTask("周报测试");startTutoringAssistant();service("const user=data.messages.filter(m=>m.role==='user').pop().content;return window.assistantReply(user==='你好'?'你好，可以继续交流。':'请确认删除周报测试。');");
        tutoringChat("删除周报测试",true);assertEquals(2,((Number)js("return window.assistantRequests.length;")).intValue());assertEquals(1,records("tasks").length());assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card').length;")).intValue());
        waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");assertTrue(js("return document.querySelector('.chat-entry.error').textContent;").toString().contains("未能生成删除确认清单"));tutoringChat("你好",false);assertTrue(js("return [...document.querySelectorAll('.chat-entry.assistant')].pop().textContent;").toString().contains("继续交流"));
        service("if(data.messages[0].content.includes('应用校验发现'))throw Error('synthetic network failure');return window.assistantReply('请确认删除周报测试。');");tutoringChat("删除周报测试",true);assertEquals(1,records("tasks").length());assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card').length;")).intValue());screenshot("delete-failure-explained");
    }
    @Test public void clarificationDoesNotMakeCardAndChangedRecordCannotBeDeleted()throws Exception{
        newTask("周报测试");startTutoringAssistant();service("return window.assistantReply(data.messages.filter(m=>m.role==='user').pop().content.includes('不存在')?'没有找到匹配的任务。':'请说明要删工作周报还是学习周报。');");
        tutoringChat("删除周报",false);tutoringChat("删除不存在的任务",false);assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card').length;")).intValue());assertEquals(2,((Number)js("return window.assistantRequests.length;")).intValue());
        textualService();tutoringChat("删除周报测试",false);closeChat();page("任务");click(".task-row .row-main");form();fill("input[name=title]","周报测试后来修改");submit();saved();button("助手");button("确认删除这 1 项");waitFor("document.querySelector('.chat-entry.error')!==null");assertEquals("周报测试后来修改",records("tasks").getJSONObject(0).getString("title"));assertTrue(js("return document.querySelector('.chat-entry.error').textContent;").toString().contains("已经变化"));screenshot("delete-stale-record-protected");
    }
    @Test public void liveDeepSeekFirstDeleteAndAmbiguousFollowup()throws Exception{
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue(file.exists());String key;try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        newTask("测试删除红叶周报");newTask("测试删除蓝天周报");click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();button("助手");
        liveChat("请删除任务：测试删除红叶周报。",1);waitFor("document.querySelector('.deletion-card button')!==null");assertEquals(2,records("tasks").length());assertEquals(1,((Number)js("return document.querySelectorAll('.chat-entry.user').length;")).intValue());assertTrue(js("return document.querySelector('.deletion-card').textContent;").toString().contains("红叶周报"));screenshot("live-delete-first-request");button("取消删除");
        liveChat("删掉一条周报任务。",3);assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card button').length;")).intValue());assertEquals(2,records("tasks").length());
        liveChat("就删蓝天的那条。",4);waitFor("document.querySelectorAll('.deletion-card button').length===2");assertTrue(js("return [...document.querySelectorAll('.deletion-card')].pop().textContent;").toString().contains("蓝天周报"));button("确认删除这 1 项");waitFor("document.querySelectorAll('.deletion-card button').length===0");assertEquals(1,records("tasks").length());assertEquals("测试删除红叶周报",records("tasks").getJSONObject(0).getString("title"));
        liveChat("请删除名为完全不存在紫色记录的任务。",6);assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card button').length;")).intValue());assertEquals(1,records("tasks").length());screenshot("live-delete-clarification-and-missing");
    }
    private void liveChat(String text,int assistantCount)throws Exception{
        fill("textarea[aria-label='对助手说']",text);click("button[aria-label='发送给助手']");waitForLive("!document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length==="+assistantCount);assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());
    }
}
