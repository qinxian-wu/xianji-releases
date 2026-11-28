package app.daylist.personal;

import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;

public class OperationHistoryFlowTest extends AssistantFlowTest {
    private String latestOperation()throws Exception{return database().getJSONArray("operationHistory").getJSONObject(0).getString("id");}
    private void settingsHistory()throws Exception{click("button[aria-label='打开设置']");click(".operation-settings>summary");}
    private void selectOperation(String id)throws Exception{click(".operation-item[data-operation-id='"+id+"']>summary");click(".operation-item[data-operation-id='"+id+"'] .text-button");button("确认仅撤销这次操作");waitFor("!document.querySelector('.operation-confirm button:disabled')");}
    private String state(String id)throws Exception{JSONArray list=database().getJSONArray("operationHistory");for(int i=0;i<list.length();i++)if(list.getJSONObject(i).getString("id").equals(id))return list.getJSONObject(i).getString("state");throw new Exception("Operation missing");}
    @Test public void undoEarlierCreationKeepsLaterTaskAndSurvivesRestart()throws Exception{
        newTask("七点半创建的任务");String earlier=latestOperation();newTask("七点三十五必须保留的任务");String later=latestOperation();settingsHistory();choose("外观模式","light");selectOperation(earlier);
        waitFor("document.querySelector('.toast').textContent.includes('已撤销此次操作')");assertEquals(1,records("tasks").length());assertEquals("七点三十五必须保留的任务",records("tasks").getJSONObject(0).getString("title"));assertEquals("undone",state(earlier));assertEquals("applied",state(later));js("document.querySelector('.operation-settings').scrollIntoView({block:'start'});return true;");screenshot("undo-earlier-keeps-later-light");click(".sheet-header button");saved();
        String before=database().toString();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");assertEquals(before,database().toString());settingsHistory();assertTrue(js("return document.querySelector('.operation-item[data-operation-id=\""+earlier+"\"]').textContent;").toString().contains("已撤销"));choose("外观模式","dark");js("document.querySelector('.operation-settings').scrollIntoView({block:'start'});return true;");screenshot("undo-history-dark-restarted");
    }
    @Test public void restoreEarlierDeletionKeepsLaterTask()throws Exception{
        newTask("误删原任务");click(".task-row .row-main");form();button("删除这条记录");button("确认删除？再次点击删除");saved();String deleted=latestOperation();newTask("删除后新增保留");settingsHistory();selectOperation(deleted);waitFor("document.querySelector('.toast').textContent.includes('已撤销此次操作')");assertEquals(2,records("tasks").length());assertEquals("误删原任务",records("tasks").getJSONObject(0).getString("title"));assertEquals("删除后新增保留",records("tasks").getJSONObject(1).getString("title"));screenshot("undo-old-delete-keeps-new-task");
    }
    @Test public void conflictingLaterEditRefusesUndoWithoutChangingAnything()throws Exception{
        newTask("后来修改的任务");String created=latestOperation();click(".task-row .row-main");form();fill("input[name=title]","后来修改必须保留");submit();saved();String before=database().toString();settingsHistory();selectOperation(created);waitFor("document.querySelector('.operation-settings .error-text')!==null");assertTrue(js("return document.querySelector('.operation-settings .error-text').textContent;").toString().contains("后来已被修改"));assertEquals(before,database().toString());assertEquals("applied",state(created));screenshot("undo-conflict-preserves-later-edit");
    }
    @Test public void twoAssistantActionsCanUndoOneAndContinueConversation()throws Exception{
        startTutoringAssistant();service("const user=data.messages.filter(m=>m.role==='user').pop().content;if(user==='现在还剩什么')return window.assistantReply('已重新核对当前记录。');const start=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(start+1).filter(m=>m.role==='tool');if(results.length<2)return window.assistantTool('create_task',{title:'独立事项'+(results.length+1),category:'工作'});return window.assistantReply('已新增两项独立任务。');");
        tutoringChat("新增独立事项1和独立事项2",false);assertEquals(2,records("tasks").length());JSONArray operations=database().getJSONArray("operationHistory");assertEquals(2,operations.length());String first=operations.getJSONObject(1).getString("id");waitFor("document.querySelectorAll('.chat-operation').length===2");openChatUndo();click(".chat-operation[data-operation-id='"+first+"'] button");button("确认撤销");waitFor("document.querySelector('.chat-operation-confirm')===null");assertEquals(1,records("tasks").length());assertEquals("独立事项2",records("tasks").getJSONObject(0).getString("title"));screenshot("undo-one-of-two-assistant-actions");assertEquals(2,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());tutoringChat("现在还剩什么",false);assertEquals(Boolean.TRUE,js("return JSON.stringify(window.assistantRequests.at(-1).messages).includes('单独撤销');"));
    }
}
