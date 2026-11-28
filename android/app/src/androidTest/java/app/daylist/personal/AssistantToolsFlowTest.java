package app.daylist.personal;

import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;

/** Written for the new assistant batch. Do not run before its test confirmation. */
public class AssistantToolsFlowTest extends AssistantFlowTest {
    private void mode(boolean execute)throws Exception{
        js("const box=document.querySelector('.chat-mode-panel input');if(box.checked!=="+execute+")box.click();return true;");
        waitFor("document.querySelector('.chat-mode-panel input').checked==="+execute+" && !document.querySelector('.chat-mode-panel input').disabled");
    }
    private void clearNotice()throws Exception{js("document.querySelector('.toast button[aria-label=\"关闭提示\"]')?.click();return true;");}
    @Test public void chatOnlyHasNoToolsAndRestoresSessionChoice()throws Exception{
        startTutoringAssistant();clearNotice();mode(false);String before=database().toString();
        service("return window.assistantReply('## 学习建议\\n\\n先复习基础。');");tutoringChat("纯聊天样本",false);
        assertEquals(Boolean.TRUE,js("return window.assistantRequests.every(r=>!('tools' in r)&&!('tool_choice' in r));"));assertEquals(before,database().toString());assertEquals(Boolean.TRUE,js("return !document.querySelector('.execution-state') && !!document.querySelector('.assistant-markdown h2,.chat-bubble h2');"));
        tutoringChat("确认删除",false);assertEquals(before,database().toString());
        button("新对话");mode(true);button("历史对话");waitFor("document.querySelector('.conversation-select')!==null");click(".conversation-select");waitFor("!document.querySelector('.conversation-sheet')");assertEquals(Boolean.FALSE,js("return document.querySelector('.chat-mode-panel input').checked;"));screenshot("assistant-chat-mode");
        closeChat();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");button("历史对话");waitFor("document.querySelector('.conversation-select')!==null");click(".conversation-select");waitFor("!document.querySelector('.conversation-sheet')");assertEquals(Boolean.FALSE,js("return document.querySelector('.chat-mode-panel input').checked;"));
    }
    @Test public void switchingOffCancelsPendingDeletionAndUnexpectedToolsCannotWrite()throws Exception{
        newTask("权限样本");startTutoringAssistant();clearNotice();
        service("const i=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(i+1).filter(m=>m.role==='tool');if(!results.length)return window.assistantTool('query_records',{kind:'task'});if(results.length===1)return window.assistantTool('request_delete_records',{items:[{kind:'task',id:JSON.parse(results[0].content).records[0].id}]});return window.assistantReply('请确认删除。');");
        tutoringChat("删除权限样本",false);mode(false);waitFor("!document.querySelector('.deletion-card button')");assertEquals(1,records("tasks").length());
        service("return window.assistantTool('create_task',{title:'禁止写入',category:'工作'},'准备操作');");tutoringChat("你好",true);assertEquals(1,records("tasks").length());assertTrue(js("return document.querySelector('.chat-entry.error').textContent;").toString().contains("关闭执行权限"));mode(true);assertEquals(0,((Number)js("return document.querySelectorAll('.deletion-card button').length;")).intValue());
    }
    @Test public void assistantUndoLivesInChatAndSurvivesClosing()throws Exception{
        startTutoringAssistant();clearNotice();service("const i=data.messages.map(m=>m.role).lastIndexOf('user');if(!data.messages.slice(i+1).some(m=>m.role==='tool'))return window.assistantTool('create_task',{title:'对话撤销样本',category:'工作'});return window.assistantReply('任务已新增。');");
        tutoringChat("新增对话撤销样本",false);waitFor("document.querySelector('.chat-operation button')!==null");assertEquals(Boolean.TRUE,js("return !document.querySelector('.toast');"));closeChat();assertEquals(Boolean.TRUE,js("return !document.querySelector('.toast') && !document.querySelector('.chat-operations');"));button("助手");undoLatestChatOperation();assertEquals(0,records("tasks").length());assertEquals(Boolean.TRUE,js("return !document.querySelector('.toast');"));screenshot("undo-inside-conversation");
    }
    @Test public void draftPreviewEditsAndCommitDoNotDuplicate()throws Exception{
        startTutoringAssistant();clearNotice();service("return window.assistantReply(JSON.stringify({rows:[{kind:'task',title:'整理原稿',category:'工作'}],notes:[]}));");button("整理草稿");tutoringChat("明天整理原稿",false);assertEquals(0,records("tasks").length());waitFor("document.querySelector('.draft-card')!==null");click(".draft-row>button");waitFor("document.querySelectorAll('.productivity-panel input').length>0");fill(".productivity-panel input","编辑后的草稿");button("保存草稿更改");waitFor("document.querySelector('.draft-row').textContent.includes('编辑后的草稿')");button("确认将选中 1 条入库");waitFor("document.querySelector('.draft-row').textContent.includes('已保存过')");assertEquals(1,records("tasks").length());assertEquals("编辑后的草稿",records("tasks").getJSONObject(0).getString("title"));assertEquals(Boolean.TRUE,js("return document.querySelector('.draft-card>.primary-button').disabled;"));undoLatestChatOperation();assertEquals(0,records("tasks").length());screenshot("draft-preview-saved-undo");
    }
    @Test public void visualReviewIsLocalAndProducesPngWithoutApiCall()throws Exception{
        startTutoringAssistant();clearNotice();String before=database().toString();service("throw Error('Review must not call API');");button("复盘图");button("生成可视化复盘");waitFor("document.querySelector('.review-image')!==null");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());assertEquals(before,database().toString());
        js("const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='DocumentExport'){window.reviewExport=options;return Promise.resolve({saved:false});}return previous.call(this,plugin,method,options);};return true;");button("导出 PNG 图片");waitFor("!!window.reviewExport");assertEquals("image/png",js("return window.reviewExport.mime;"));assertEquals("iVBORw0KGgo",js("return window.reviewExport.data.slice(0,11);"));assertEquals(before,database().toString());screenshot("review-png-preview");
        button("让助手解读");waitFor("document.querySelector('.chat-mode-panel input').checked===false");assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());assertTrue(js("return document.querySelector('.chat-composer textarea').value;").toString().contains("本地统计"));
    }
    @Test public void templateSaveAndUseOnlyFillsComposer()throws Exception{
        startTutoringAssistant();service("throw Error('Template must not send');");button("常用指令");waitFor("document.querySelector('.template-row')!==null");button("添加常用指令");waitFor("document.querySelectorAll('.productivity-panel input').length>0");fill(".productivity-panel input","测试模板");fill(".productivity-panel textarea","帮我梳理【工作内容】，先提出建议。");button("保存指令");waitFor("[...document.querySelectorAll('.template-row strong')].some(e=>e.textContent==='测试模板')");
        js("[...document.querySelectorAll('.template-row>button')].find(e=>e.textContent.includes('测试模板')).click();return true;");waitFor("document.querySelectorAll('.sheet').length===1");assertTrue(js("return document.querySelector('.chat-composer textarea').value;").toString().contains("【工作内容】"));assertEquals(0,((Number)js("return window.assistantRequests.length;")).intValue());assertTrue(preferences.getString("daylist.promptTemplates.v1","").contains("测试模板"));
    }
}
