package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.ClipboardManager;
import android.content.Context;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;

/** Real WebView rendering and clipboard; only model HTTP responses are simulated. */
public class ReadingFlowTest extends AppFlowTest {
    private static final String REPLY="```markdown\n## 今日安排\n\n**重点**：先完成周报。\n保留这一行换行。\n\n1. 整理资料\n   - 核对数据\n2. 提交周报\n\n> 劳逸结合\n\n| 类别 | 金额 | 日期 | 备注 | 状态 | 来源 |\n| --- | ---: | --- | --- | --- | --- |\n| 餐饮 | 28.00 | 2026-10-10 | 午餐 | 已记录 | 手动 |\n\n- [x] 完成资料整理\n- [ ] 等待反馈\n\n~~~json\n{\"title\":\"这是一段需要横向滑动查看的很长很长很长很长的代码内容\",\"amount\":28}\n~~~\n\n[帮助](https://example.com/help)\n```";
    private void mockReply(String content)throws Exception{
        js("window.readingReply="+JSONObject.quote(content)+";if(!window.readingMockInstalled){const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp'){window.readingRequest=options.data;return Promise.resolve({status:200,data:{usage:{prompt_tokens:100,completion_tokens:80},choices:[{finish_reason:'stop',message:{role:'assistant',content:window.readingReply}}]}});}return previous.call(this,plugin,method,options);};window.readingMockInstalled=true;}return true;");
    }
    @Test public void markdownChatHistoryAndOriginalAreConsistent()throws Exception{
        phonePortrait();click("button[aria-label='打开设置']");choose("外观模式","light");click(".sheet-header button");saved();startTutoringAssistant();tutoringChat("建立课程档案并完成首次辅导",false);
        String before=database().toString();mockReply(REPLY);tutoringChat("**请整理一下**",false);
        waitFor("document.querySelector('.chat-entry.assistant h2')!==null");
        assertEquals("今日安排",js("return document.querySelector('.chat-entry.assistant h2').textContent;"));
        assertEquals(1,((Number)js("return document.querySelectorAll('.chat-entry.assistant table').length;")).intValue());
        assertEquals(Boolean.TRUE,js("return !!document.querySelector('.chat-entry.assistant strong') && !!document.querySelector('.chat-entry.assistant ol ul') && !!document.querySelector('.chat-entry.assistant blockquote') && !!document.querySelector('.chat-entry.assistant pre code');"));
        assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('.message-markdown input')].every(e=>e.disabled);"));
        assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.user strong').length;")).intValue());
        assertEquals(Boolean.TRUE,js("const e=document.querySelector('.message-table-scroll');return e.scrollWidth>e.clientWidth && e.getBoundingClientRect().right<=innerWidth;"));
        assertEquals(Boolean.TRUE,js("const e=document.querySelector('.message-markdown pre');return e.scrollWidth>e.clientWidth && e.getBoundingClientRect().right<=innerWidth;"));
        js("document.querySelector('.chat-entry.assistant h2').scrollIntoView({block:'start'});return true;");screenshot("markdown-chat-light");
        js("[...document.querySelectorAll('.message-source-toggle')].pop().click();return true;");waitFor("document.querySelector('.message-source')!==null");assertEquals(REPLY,js("return document.querySelector('.message-source').textContent;"));
        button("返回排版");waitFor("!document.querySelector('.message-source')");
        mockReply("这是一段普通文本\n保留第二行");tutoringChat("继续",false);
        assertEquals(Boolean.TRUE,js("return window.readingRequest.messages.some(m=>m.role==='assistant'&&m.content==="+JSONObject.quote(REPLY)+");"));
        assertEquals(Boolean.TRUE,js("return !![...document.querySelectorAll('.chat-entry.assistant')].pop().querySelector('br');"));assertEquals(before,database().toString());
        assertTrue(chatHistoryText().contains("```markdown"));closeChat();
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");button("助手");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry').length;")).intValue());button("历史对话");waitFor("document.querySelector('.conversation-select')!==null");click(".conversation-select");waitFor("document.querySelector('.chat-entry.assistant h2')!==null");assertEquals(Boolean.TRUE,js("return !!document.querySelector('.receipts');"));closeChat();
        click("button[aria-label='打开设置']");choose("外观模式","dark");waitFor("document.documentElement.dataset.theme==='dark'");
        click(".history-settings>summary");assertEquals(0,((Number)js("return document.querySelectorAll('.history-entry .assistant-message').length;")).intValue());
        js("const entry=[...document.querySelectorAll('.history-entry')].find(e=>e.querySelector('summary').textContent.includes('```markdown'));entry.querySelector('summary').click();return true;");waitFor("document.querySelector('.history-entry h2')!==null");
        assertEquals("History links follow the current theme's readable body text",js("return getComputedStyle(document.body).color;"),js("return getComputedStyle(document.querySelector('.history-entry .message-markdown a')).color;"));
        js("document.querySelector('.history-entry[open]').scrollIntoView({block:'start'});return true;");screenshot("markdown-history-dark");
        click(".history-entry .message-source-toggle");assertEquals(REPLY,js("return document.querySelector('.message-source').textContent;"));assertEquals(before,database().toString());
    }
    @Test public void aboutContactCanBeCopiedWithoutChangingSettings()throws Exception{
        phonePortrait();click("button[aria-label='打开设置']");choose("外观模式","light");waitFor("!document.querySelector('input[type=password]').disabled");fill("input[type=password]","unsaved-synthetic-key");
        String before=new JSONObject(preferences.getAll()).toString();click(".about-settings>summary");
        assertEquals("3325981408",js("return document.querySelector('.contact-qq').textContent;"));assertTrue(js("return document.querySelector('.about-content').textContent;").toString().contains("琴弦"));
        click(".about-copy");waitFor("document.querySelector('.about-copy-status')?.textContent.includes('已复制')");
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->assertEquals("3325981408",((ClipboardManager)context.getSystemService(Context.CLIPBOARD_SERVICE)).getPrimaryClip().getItemAt(0).getText().toString()));
        assertEquals("unsaved-synthetic-key",js("return document.querySelector('input[type=password]').value;"));assertEquals(before,new JSONObject(preferences.getAll()).toString());
        screenshot("about-contact-light");choose("外观模式","dark");js("document.querySelector('.about-settings').scrollIntoView({block:'center'});return true;");screenshot("about-contact-dark");
    }
}
