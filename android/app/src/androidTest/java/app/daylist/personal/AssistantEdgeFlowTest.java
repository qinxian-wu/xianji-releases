package app.daylist.personal;
import static org.junit.Assert.*;
import org.junit.Test;

public class AssistantEdgeFlowTest extends AssistantFlowTest {
    private void closeTop()throws Exception{js("const s=[...document.querySelectorAll('.sheet')].at(-1);s.querySelector('.sheet-header button').click();return true;");}
    @Test public void templateAndDraftEditsSurviveCloseAndNativeBack()throws Exception{
        startTutoringAssistant();button("常用指令");waitFor("document.querySelector('.template-row')!==null");button("添加常用指令");fill("form[data-protect-draft] input","未保存模板");fill("form[data-protect-draft] textarea","需要保留的合成文字");closeTop();waitFor("document.querySelector('[data-discard-confirmation]')!==null");button("继续编辑");assertEquals("需要保留的合成文字",js("return document.querySelector('form[data-protect-draft] textarea').value;"));button("保存指令");waitFor("!document.querySelector('form[data-protect-draft]')");closeTop();
        service("return window.assistantReply(JSON.stringify({rows:[{kind:'task',title:'保护草稿',category:'工作'}],notes:[]}));");button("整理草稿");tutoringChat("整理保护草稿",false);click(".draft-row>button");fill("form[data-protect-draft] input","草稿修改后");
        js("window.dispatchEvent(new Event('daylist:close-sheet'));return true;");waitFor("document.querySelector('[data-discard-confirmation]')!==null");button("继续编辑");assertEquals("草稿修改后",js("return document.querySelector('form[data-protect-draft] input').value;"));button("保存草稿更改");waitFor("document.querySelector('.draft-row').textContent.includes('草稿修改后')");assertEquals(0,records("tasks").length());screenshot("protected-template-and-draft");
    }
    @Test public void chatModeFailureRetainsModeAndTemplatesPersist()throws Exception{
        startTutoringAssistant();
        service("return window.assistantReply('正常聊天样本');");tutoringChat("你好",false);
        js("const orig=window.Capacitor.nativePromise;window.failChatSave=true;window.Capacitor.nativePromise=function(plugin,method,options){if(window.failChatSave&&plugin==='DocumentStore'&&method==='write'&&String(options.name).startsWith('chat/'))return Promise.reject(Error('合成保存失败'));return orig.call(this,plugin,method,options);};document.querySelector('.chat-mode-panel input').click();return true;");
        waitFor("document.querySelector('.chat-sheet').textContent.includes('切换未保存')");assertEquals(Boolean.TRUE,js("return document.querySelector('.chat-mode-panel input').checked;"));
        js("window.failChatSave=false;document.querySelector('.chat-mode-panel input').click();return true;");waitFor("!document.querySelector('.chat-mode-panel input').checked");
        button("常用指令");waitFor("document.querySelector('.template-row')!==null");button("添加常用指令");fill("form[data-protect-draft] input","持久化模板");fill("form[data-protect-draft] textarea","持久化模板内容");button("保存指令");waitFor("!document.querySelector('form[data-protect-draft]')");closeTop();closeChat();
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");button("常用指令");waitFor("document.querySelector('.productivity-panel').textContent.includes('持久化模板')");
    }
}
