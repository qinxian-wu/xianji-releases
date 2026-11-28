package app.daylist.personal;

import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;

/** Written for the next confirmed batch. Uses only the guarded .uitest package and synthetic conversations. */
public class IssueReportsFlowTest extends AppFlowTest {
    private void reply(String text)throws Exception{
        js("window.issueReply="+JSONObject.quote(text)+";if(!window.issueMock){const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp')return Promise.resolve({status:200,data:{choices:[{finish_reason:'stop',message:{content:window.issueReply}}]}});return previous.call(this,plugin,method,options);};window.issueMock=true;}return true;");
    }
    private JSONArray issues()throws Exception{return issueStore().getJSONArray("records");}

    @Test public void unsupportedPairSurvivesChatDeletionAndExportsWithTester()throws Exception{
        phonePortrait();click("button[aria-label='打开设置']");choose("外观模式","light");click(".sheet-header button");saved();startTutoringAssistant();String before=database().toString();
        reply("当前可用工具里没有看到创建课时事项这一接口，因此无法写入。请手动新增。");
        tutoringChat("登记首次两课时110元，已申请尚未到账",false);
        waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");
        assertEquals(1,issues().length());assertEquals(before,database().toString());
        closeChat();click("button[aria-label='打开设置']");click(".issue-settings>summary");
        fill("input[aria-label='测试人员昵称']","测试员甲");button("保存昵称");click(".issue-item>summary");
        fill("textarea[aria-label='问题补充说明']","期望自动登记课时并记待收110元。");
        assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('button')].find(b=>b.textContent==='导出汇总（文本）').disabled;"));
        click(".sheet-header button");waitFor("document.querySelector('[data-discard-confirmation]')!==null");button("继续编辑");
        assertEquals("期望自动登记课时并记待收110元。",js("return document.querySelector('[aria-label=问题补充说明]').value;"));button("保存说明");
        waitFor("!document.querySelector('.issue-settings').dataset.feedbackSaving || document.querySelector('.issue-settings').dataset.feedbackSaving==='false'");
        js("document.querySelector('.issue-settings').scrollIntoView({block:'start'});return true;");screenshot("issue-report-preview-light");
        // Real Capacitor file writing into cache; the system save dialog is separately tested on the production package.
        js("window.issueShares=[];const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='DocumentExport'){window.issueShares.push(options);return previous.call(this,'Filesystem','writeFile',{path:options.name,data:options.data,directory:'CACHE',encoding:'utf8'}).then(()=>({saved:true}));}return previous.call(this,plugin,method,options);};return true;");
        button("导出 JSON");waitFor("window.issueShares.length===1");
        File[] json=context.getCacheDir().listFiles((dir,name)->name.startsWith("弦记问题记录-")&&name.endsWith(".json"));assertNotNull(json);assertTrue(json.length>0);
        JSONObject report=new JSONObject(new String(Files.readAllBytes(json[json.length-1].toPath()),StandardCharsets.UTF_8));
        assertEquals("测试员甲",report.getString("testerName"));assertEquals(1,report.getJSONArray("records").length());assertTrue(report.getJSONArray("records").getJSONObject(0).getString("note").contains("110"));assertFalse(report.toString().contains("test-instrumentation-no-real-key"));
        button("导出汇总（文本）");waitFor("window.issueShares.length===2");
        File[] text=context.getCacheDir().listFiles((dir,name)->name.startsWith("弦记问题记录-")&&name.endsWith(".txt"));assertNotNull(text);assertTrue(text.length>0);
        assertTrue(new String(Files.readAllBytes(text[text.length-1].toPath()),StandardCharsets.UTF_8).contains("助手回复"));
        click(".history-settings>summary");button("清空已保存的助手历史");button("确认清空？再次点击删除全部历史");assertEquals(1,issues().length());
        click(".sheet-header button");saved();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("document.querySelector('.topbar')!==null");
        click("button[aria-label='打开设置']");choose("外观模式","dark");click(".issue-settings>summary");waitFor("document.querySelector('.issue-item')!==null");click(".issue-item>summary");screenshot("issue-report-preview-dark");
        assertTrue(js("return document.querySelector('.issue-item').textContent;").toString().contains("首次两课时110元"));button("删除问题记录");assertEquals(1,issues().length());button("取消");button("删除问题记录");button("确认删除这条问题记录");waitFor("!document.querySelector('.issue-item')");assertEquals(0,issues().length());assertEquals(before,database().toString());
    }

    @Test public void manualAndNetworkReportsKeepCorrectPairAndDoNotDuplicate()throws Exception{
        startTutoringAssistant();reply("请补充上课时间和金额，我再登记。");tutoringChat("安排辅导",false);assertEquals(0,issues().length());
        reply("好的。");tutoringChat("为什么还是没有新增？",false);assertEquals(0,issues().length());
        js("[...document.querySelectorAll('.issue-report-action')].pop().click();return true;");waitFor("[...document.querySelectorAll('.issue-report-action')].pop().textContent.includes('已记录问题')");
        assertEquals(1,issues().length());assertEquals("为什么还是没有新增？",issues().getJSONObject(0).getJSONObject("user").getString("text"));
        js("[...document.querySelectorAll('.issue-report-action')].pop().click();return true;");waitFor("document.querySelector('.issue-settings')!==null");assertEquals(1,issues().length());js("[...document.querySelectorAll('.sheet')].at(-1).querySelector('.sheet-header button').click();return true;");waitFor("document.querySelector('.issue-settings')===null && document.querySelector('.chat-sheet')!==null");
        js("const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp')return Promise.resolve({status:503,data:{error:{message:'synthetic service unavailable'}}});return previous.call(this,plugin,method,options);};return true;");
        tutoringChat("重新登记辅导",true);waitFor("[...document.querySelectorAll('.issue-report-action')].pop().textContent.includes('已记录问题')");assertEquals(2,issues().length());assertEquals("error",issues().getJSONObject(1).getString("kind"));assertEquals("重新登记辅导",issues().getJSONObject(1).getJSONObject("user").getString("text"));
    }

    @Test public void feedbackWriteFailureDoesNotUndoSuccessfulBusinessCommit()throws Exception{
        startTutoringAssistant();
        js("window.failFeedbackOnce=true;const previous=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='DocumentStore'&&method==='write'&&options.name==='issues/store'&&window.failFeedbackOnce){window.failFeedbackOnce=false;return Promise.reject(Error('synthetic feedback write failure'));}const result=previous.call(this,plugin,method,options);if(plugin==='CapacitorHttp')return result.then(response=>{const msg=response.data?.choices?.[0]?.message;if(msg&&!msg.tool_calls)msg.content=(msg.content||'')+'。当前没有额外导出课表的功能。';return response;});return result;};return true;");
        tutoringChat("建立课程档案并完成首次辅导",false);assertEquals(1,tutoring().getJSONArray("projects").length());assertEquals(1,tutoring().getJSONArray("sessions").length());assertEquals(0,issues().length());
        String committed=database().toString();waitFor("document.querySelector('.issue-save-error').textContent.includes('尚未保存')");assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());
        button("重试保存问题记录");waitFor("document.querySelector('.issue-report-action').textContent.includes('已记录问题')");assertEquals(1,issues().length());assertTrue(issues().getJSONObject(0).getInt("savedOperations")>0);assertEquals(committed,database().toString());
    }
}
