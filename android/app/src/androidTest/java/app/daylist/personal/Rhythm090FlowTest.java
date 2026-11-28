package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import android.app.NotificationManager;
import android.view.WindowManager;
import androidx.lifecycle.Lifecycle;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.*;
import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;

/** New feature acceptance uses synthetic records in the isolated .uitest package. */
public class Rhythm090FlowTest extends AppFlowTest {
    private String beforeLaunchMeditationStatus;
    @Override @org.junit.Before public void launch() throws Exception {
        beforeLaunchMeditationStatus=MeditationClock.state(InstrumentationRegistry.getInstrumentation().getTargetContext()).optString("status");
        super.launch();
    }
    private void enableNew() throws Exception {
        phonePortrait();
        click("button[aria-label='打开设置']");
        click("button[aria-label='日记模块']");
        waitFor("document.querySelector('button[aria-label=日记模块]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=日记模块]').disabled");
        click("button[aria-label='生活节律模块']");
        waitFor("document.querySelector('.anchor-popup')!==null");
        assertEquals(3,((Number)js("return document.querySelectorAll('.anchor-popup .anchor-paper').length;")).intValue());
        click(".anchor-popup .primary-button");
        waitFor("!document.querySelector('.anchor-popup')");
        click(".sheet-header button"); saved();
    }
    private JSONObject rhythm() throws Exception { return database().getJSONObject("rhythm"); }
    private void diary(String text) throws Exception {
        page("日记");button("＋ 写一篇日记");
        fill("textarea[aria-label=日记正文]",text);fill("input[aria-label=日记标签输入]","合成标签，散步");
        button("保存日记");waitFor("document.querySelector('.diary-detail')!==null");
    }
    private void closeDetail() throws Exception {click(".diary-detail .sheet-header button");saved();}
    private void fakeKey() throws Exception {
        click("button[aria-label='打开设置']"); choose("模型服务","deepseek"); choose("选择模型","deepseek-flash");
        fill("input[type=password]","synthetic-diary-key"); button("保存设置");saved();
    }
    @Test public void anchorsColdStartFrequencyAndThemes() throws Exception {
        click("button[aria-label='打开设置']");choose("外观模式","light");click(".sheet-header button");saved();
        enableNew();page("节律");choose("醒目小纸条弹出频率","always");
        waitFor("document.querySelector('button[aria-label=醒目小纸条弹出频率]').textContent.includes('每次')");
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());
        waitFor("!!document.querySelector('.anchor-popup')");screenshotVisible("rhythm090-anchor-light");
        button("去编辑纸条");saved();waitFor("document.querySelector('main').getAttribute('aria-label')==='节律'");
        button("＋ 纸条");fill("textarea[aria-label=纸条内容]","合成锚点：慢慢安排今天");choose("纸张底色","lilac");button("保存纸条");saved();
        assertEquals(4,rhythm().getJSONArray("anchors").length());
        choose("醒目小纸条弹出频率","daily");
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");
        assertFalse(Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');")));
        click("button[aria-label='打开设置']");choose("外观模式","dark");waitFor("document.documentElement.dataset.theme==='dark'");click(".sheet-header button");saved();page("节律");screenshotVisible("rhythm090-anchor-dark");
    }
    @Test public void financeLedgerUndoBudgetAndSafeResets() throws Exception {
        enableNew();page("节律");button("+1h 授课");waitFor("document.querySelector('.finance-hero strong').textContent.includes('120.00')");
        button("+2h 授课");waitFor("document.querySelector('.finance-hero strong').textContent.includes('360.00')");assertEquals(2,records("transactions").length());
        button("撤销上一笔");waitFor("document.querySelector('.finance-hero strong').textContent.includes('120.00')");assertEquals(1,records("transactions").length());
        button("自定义收支");choose("收支类型","extra");fill("input[aria-label=收支金额]","20.25");button("保存收支");saved();
        waitFor("document.querySelector('.finance-hero strong').textContent.includes('99.75')");
        button("预算设置");fill("input[aria-label=房租]","1800");button("保存预算");saved();assertEquals(180000,rhythm().getJSONObject("budget").getInt("rent"));
        button("新的一周");button("确认");saved();assertEquals(2,records("transactions").length());
        button("开启新月");button("确认");saved();waitFor("document.querySelector('.finance-hero strong').textContent.includes('0.00')");assertEquals(2,records("transactions").length());
        screenshotVisible("rhythm090-finance");
    }
    @Test public void weeklyTemplatesEditCompletionAndNativeBackDraft() throws Exception {
        enableNew();page("节律");button("一周节律");choose("套用日模板","quiet");button("确认");saved();
        button("＋ 添加日程块");fill("input[aria-label=日程块标题]","合成安静时段");fill("input[aria-label=日程块开始时间]","10:00");fill("input[aria-label=日程块结束时间]","10:30");
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
        waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("保存日程块");saved();
        click("button[aria-label='完成 合成安静时段']");waitFor("document.querySelector('button[aria-label=\"取消完成 合成安静时段\"]')!==null");
        assertTrue(rhythm().getJSONArray("days").toString().contains("合成安静时段"));screenshotVisible("rhythm090-week");
        choose("套用日模板","earning");button("取消");saved();assertTrue(rhythm().getJSONArray("days").toString().contains("合成安静时段"));
    }
    @Test public void careCustomItemsAndNativeMeditationDeadline() throws Exception {
        enableNew();page("节律");button("今日回血");
        click(".rhythm-card:first-of-type .care-row:first-of-type .care-toggle");
        button("＋ 项目");fill("textarea[aria-label=温和清单名称]","合成休息项目");button("保存项目");saved();assertEquals(6,rhythm().getJSONArray("careItems").length());
        button("5 分钟");button("开始冥想");waitFor("document.querySelector('[role=timer]').textContent!=='00:00'");
        long deadline=SystemClock.elapsedRealtime()+5000;while(!"active".equals(MeditationClock.state(context).optString("status"))&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(100);
        JSONObject state=MeditationClock.state(context);assertEquals("active",state.getString("status"));
        long initial=MeditationClock.remaining(context,state);assertTrue(initial>290000);
        // Wall-clock projection changes do not change the elapsedRealtime countdown.
        state.put("endsAt",state.getLong("endsAt")+3600000);assertTrue(Math.abs(initial-MeditationClock.remaining(context,state))<1000);
        // Accelerate the native deadline for deterministic background delivery acceptance.
        state.put("endElapsed",SystemClock.elapsedRealtime()+2000).put("endsAt",System.currentTimeMillis()+2000);MeditationClock.save(context,state);MeditationClock.refresh(context);
        scenario.moveToState(Lifecycle.State.CREATED);SystemClock.sleep(3500);scenario.moveToState(Lifecycle.State.RESUMED);
        waitFor("document.querySelector('.rhythm-card').textContent.includes('今日低刺激') && [...document.querySelectorAll('button')].some(b=>b.textContent==='开始冥想')");
        assertEquals("done",rhythm().getJSONObject("meditation").getJSONObject("session").getString("status"));
        assertEquals(1,rhythm().getJSONObject("meditation").getJSONArray("completedIds").length());
        scenario.onActivity(a->assertEquals(0,a.getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
        assertEquals("done",MeditationClock.status(context).getString("status"));
        NotificationManager notifications=context.getSystemService(NotificationManager.class);
        assertTrue(java.util.Arrays.stream(notifications.getActiveNotifications()).anyMatch(n->n.getId()==MeditationClock.END));
        android.app.NotificationChannel channel=notifications.getNotificationChannel("xianji-meditation-end-quiet");
        assertNotNull(channel.getSound());assertTrue(channel.getSound().toString().endsWith("/raw/focus_bell"));assertFalse(channel.shouldVibrate());
        screenshotVisible("rhythm090-restore");
    }
    @Test public void diarySnapshotSearchRestartAndWeeklyBackup() throws Exception {
        enableNew();page("节律");button("+1h 授课");waitFor("document.querySelector('.finance-hero strong').textContent.includes('120.00')");
        diary("合成日记：今天散步后轻松一些。");
        assertEquals(12000,records("diaries").getJSONObject(0).getJSONObject("dailySnapshot").getInt("netCents"));
        closeDetail();fill("input[aria-label=搜索日记]","找不到的词");assertEquals(0,((Number)js("return document.querySelectorAll('.diary-row').length;")).intValue());
        fill("input[aria-label=搜索日记]","散步");waitFor("document.querySelectorAll('.diary-row').length===1");click(".diary-row");
        button("编辑日记");fill("textarea[aria-label=日记正文]","合成日记：修改后保留标签和快照。");button("保存日记");waitFor("!!document.querySelector('.diary-detail')");closeDetail();
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");page("日记");click(".diary-row");waitFor("document.querySelector('.diary-content').textContent.includes('修改后')");
        assertTrue(WeeklyBackupManager.backup(context,false));JSONArray items=WeeklyBackupManager.status(context).getJSONArray("items");
        JSONObject backup=new JSONObject(WeeklyBackupManager.read(context,items.getJSONObject(0).getString("id")));
        assertEquals(records("diaries").toString(),backup.getJSONArray("diaries").toString());assertEquals(rhythm().toString(),backup.getJSONObject("rhythm").toString());
        screenshotVisible("rhythm090-diary");
    }
    @Test public void diarySummaryStreamingStopAndClearAreDurable() throws Exception {
        enableNew();fakeKey();diary("合成日记：今天工作后散步，心情平稳。");
        // Test substitute exists only inside instrumentation and never enters a production asset.
        js("window.streamCallback=null;window.diaryRequests=[];const promise=Capacitor.nativePromise,callback=Capacitor.nativeCallback;Capacitor.nativeCallback=function(p,m,o,cb){if(p==='AiStream'&&m==='addListener'){window.streamCallback=cb;return 'diary-stream-test';}return callback.call(this,p,m,o,cb);};Capacitor.nativePromise=function(p,m,o){if(p==='CapacitorHttp')return Promise.resolve({status:200,data:{choices:[{finish_reason:'stop',message:{content:JSON.stringify({summary:'合成摘要：散步带来平静。',keyEvents:['散步','平静']})}}]}});if(p==='AiStream'&&m==='start'){window.diaryRequests.push(JSON.parse(o.body));return new Promise(resolve=>{const send=(content,reason)=>window.streamCallback({id:o.id,line:'data: '+JSON.stringify({choices:[{delta:{content},finish_reason:reason}]})});setTimeout(()=>send('合成流式',null),100);window.endDiary=()=>{send('回复','stop');window.streamCallback({id:o.id,line:'data: [DONE]'});resolve();};if(!window.holdDiary)setTimeout(window.endDiary,500);});}if(p==='AiStream'&&m==='cancel'){window.endDiary?.();return Promise.resolve();}if(p==='AiStream'&&m==='removeListener')return Promise.resolve();return promise.call(this,p,m,o);};return true;");
        button("用已有 AI 提炼摘要");waitFor("document.querySelector('.diary-detail').textContent.includes('合成摘要：散步')");
        button("与 AI 聊聊 / 梳理思绪");button("温和情绪梳理");waitFor("document.querySelector('.diary-chat').textContent.includes('合成流式回复') && ![...document.querySelectorAll('button')].some(b=>b.textContent==='停止回复')");
        assertEquals(2,records("diaries").getJSONObject(0).getJSONArray("chatHistory").length());
        assertEquals(Boolean.FALSE,js("return JSON.stringify(window.diaryRequests[0]).includes('netCents');"));
        js("window.holdDiary=true;return true;");fill("textarea[aria-label='日记 AI 提问']","合成追问");button("发送");waitFor("document.querySelector('.diary-chat [aria-live=polite]') && [...document.querySelectorAll('button')].some(b=>b.textContent==='停止回复')");SystemClock.sleep(300);button("停止回复");
        waitFor("![...document.querySelectorAll('button')].some(b=>b.textContent==='停止回复')");
        assertEquals("interrupted",records("diaries").getJSONObject(0).getJSONArray("chatHistory").getJSONObject(3).getString("status"));
        button("清空重聊");button("确认");waitFor("document.querySelectorAll('.diary-message').length===0");
        assertEquals(0,records("diaries").getJSONObject(0).getJSONArray("chatHistory").length());assertTrue(records("diaries").getJSONObject(0).getString("content").contains("合成日记"));
        // Failed durable write must leave the reply visible, guard closing, and allow a local retry.
        js("window.holdDiary=false;window.failDiarySave=true;const native=Capacitor.nativePromise;Capacitor.nativePromise=function(p,m,o){if(window.failDiarySave&&p==='Preferences'&&m==='set'&&o.key==='daylist.database.v1'&&JSON.parse(o.value).diaries?.[0]?.chatHistory?.some(m=>m.role==='assistant'))return Promise.reject(new Error('synthetic diary disk failure'));return native.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='日记 AI 提问']","合成存储失败恢复");button("发送");
        waitFor("document.querySelector('[data-unsaved-reply]')?.textContent.includes('合成流式回复')");
        assertEquals(1,records("diaries").getJSONObject(0).getJSONArray("chatHistory").length());
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
        waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");
        js("window.failDiarySave=false;return true;");button("重试保存回复");waitFor("!document.querySelector('[data-unsaved-reply]')");
        assertEquals(2,records("diaries").getJSONObject(0).getJSONArray("chatHistory").length());
        assertEquals("interrupted",records("diaries").getJSONObject(0).getJSONArray("chatHistory").getJSONObject(1).getString("status"));
    }
    @Test public void diaryAndRhythmBackupRestore() throws Exception {
        enableNew();page("节律");button("+2h 授课");waitFor("document.querySelector('.finance-hero strong').textContent.includes('240.00')");
        diary("合成备份日记：恢复正文、快照、摘要与关联对话。");
        JSONObject original=database(),entry=original.getJSONArray("diaries").getJSONObject(0);
        entry.put("aiSummary","合成摘要").put("aiKeyEvents",new JSONArray().put("备份"));
        entry.put("chatHistory",new JSONArray().put(new JSONObject().put("id","backup-chat").put("role","assistant").put("content","合成回复，仅用于备份恢复测试").put("at","2026-11-28T00:00:00.000Z").put("status","complete").put("references",new JSONArray())));
        button("删除日记");button("确认");saved();assertEquals(0,records("diaries").length());
        click("button[aria-label='打开设置']");
        js("const input=document.querySelector('input[type=file]');const files=new DataTransfer();files.items.add(new File(["+JSONObject.quote(original.toString())+"],'synthetic-rhythm-backup.json',{type:'application/json'}));input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
        waitFor("!!document.querySelector('.import-counts')");button("用此备份恢复");saved();
        assertEquals(businessOnly(original.toString()),businessOnly(database().toString()));
        assertTrue(WeeklyBackupManager.backup(context,false));JSONArray items=WeeklyBackupManager.status(context).getJSONArray("items");
        JSONObject backup=new JSONObject(WeeklyBackupManager.read(context,items.getJSONObject(0).getString("id")));
        assertEquals(entry.toString(),backup.getJSONArray("diaries").getJSONObject(0).toString());
        assertEquals(original.getJSONObject("rhythm").toString(),backup.getJSONObject("rhythm").toString());
    }
    @Test public void seedMeditationProcessRestart() throws Exception {
        enableNew();page("节律");button("今日回血");button("5 分钟");button("开始冥想");
        waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent==='结束本次冥想')");
        JSONObject state=MeditationClock.state(context);
        assertEquals("active",state.getString("status"));
        state.put("endElapsed",SystemClock.elapsedRealtime()+20000).put("endsAt",System.currentTimeMillis()+20000);
        MeditationClock.save(context,state);MeditationClock.refresh(context);
        Files.write(new File(context.getFilesDir(),"meditation-restart-id").toPath(),state.getString("id").getBytes(StandardCharsets.UTF_8));
        assertTrue(MeditationClock.remaining(context,state)>19000);
    }
    @Test public void verifyMeditationProcessRestart() throws Exception {
        assertEquals("verify",InstrumentationRegistry.getArguments().getString("persistence"));
        assertEquals("Receiver finished before Activity and JS startup", "done", beforeLaunchMeditationStatus);
        String id=new String(Files.readAllBytes(new File(context.getFilesDir(),"meditation-restart-id").toPath()),StandardCharsets.UTF_8);
        // The receiver completed while no Activity was open; JS now consumes its persistent receipt once.
        assertEquals("done",MeditationClock.state(context).getString("status"));
        page("节律");button("今日回血");waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent==='开始冥想')");
        assertEquals(id,rhythm().getJSONObject("meditation").getJSONArray("completedIds").getString(0));
        assertEquals(1,rhythm().getJSONObject("meditation").getJSONArray("completedIds").length());
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");
        assertEquals(1,rhythm().getJSONObject("meditation").getJSONArray("completedIds").length());
        Files.delete(new File(context.getFilesDir(),"meditation-restart-id").toPath());
    }
    @Test public void diaryLiveNativeStreamAndSummary() throws Exception {
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue("Authorized test key required",file.isFile());
        String key;try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        enableNew();click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();
        diary("合成测试日记：我今天整理了书桌，又散步十分钟，现在心情平稳。这是软件验收样本。");
        button("用已有 AI 提炼摘要");waitLong("document.querySelector('.diary-detail').textContent.includes('用已有 AI 提炼摘要') && !document.querySelector('.error-text')");
        assertFalse(records("diaries").getJSONObject(0).getString("aiSummary").isEmpty());
        button("与 AI 聊聊 / 梳理思绪");fill("textarea[aria-label='日记 AI 提问']","请用两句话回应这篇合成日记，并只建议一件很小的事。");button("发送");
        waitLong("document.querySelector('.diary-message.assistant') && ![...document.querySelectorAll('button')].some(b=>b.textContent==='停止回复')");
        JSONArray messages=records("diaries").getJSONObject(0).getJSONArray("chatHistory");assertEquals(2,messages.length());assertEquals("complete",messages.getJSONObject(1).getString("status"));
        assertFalse(database().toString().contains(key));screenshotVisible("rhythm090-live-synthetic");
    }
    private void waitLong(String expression)throws Exception{long end=SystemClock.elapsedRealtime()+150000;while(SystemClock.elapsedRealtime()<end){if(Boolean.TRUE.equals(js("return !!("+expression+");")))return;SystemClock.sleep(300);}fail("Live diary request did not complete; private response not included in assertion");}
}
