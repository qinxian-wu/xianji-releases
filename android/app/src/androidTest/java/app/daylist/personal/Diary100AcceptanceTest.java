package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.*;
import org.junit.Test;

/** Synthetic native WebView regressions for diary 2.0; no real model requests. */
public class Diary100AcceptanceTest extends AppFlowTest {
    protected void restart() throws Exception { restart(false); }
    private void restart(boolean firstRhythmLaunch) throws Exception {
        scenario.recreate(); scenario.onActivity(a -> web=a.getBridge().getWebView());
        waitFor("!!document.querySelector('.topbar')");
        // React opens the daily note after the first render. Wait for it before touching settings.
        if(firstRhythmLaunch) waitFor("!!document.querySelector('.anchor-popup')");
        if(firstRhythmLaunch || Boolean.TRUE.equals(js("return !!document.querySelector('.anchor-popup');"))) {
            click(".anchor-popup .primary-button"); waitFor("!document.querySelector('.anchor-popup')");
        }
    }
    protected void setup(boolean key) throws Exception {
        phonePortrait();
        preferences.edit().putString("daylist.modules.v1","{\"tasks\":true,\"calendar\":true,\"ledger\":true,\"tutoring\":true,\"fitness\":true,\"focus\":true,\"rhythm\":true,\"diary\":true}").commit();
        restart(true);
        if(key) { click("button[aria-label='打开设置']"); choose("模型服务","deepseek"); choose("选择模型","deepseek-flash"); fill("input[type=password]","synthetic-diary100-key"); if(!Boolean.TRUE.equals(js("return document.querySelector('.settings-form .checkbox-setting input').checked;")))click(".settings-form .checkbox-setting input"); button("保存设置"); saved(); }
        page("日记");
    }
    protected JSONObject rhythm() throws Exception { return database().getJSONObject("rhythm"); }
    protected JSONArray drafts() throws Exception { JSONArray a=rhythm().optJSONArray("diaryDraftSessions"); return a==null?new JSONArray():a; }
    private JSONObject idea() throws Exception { return rhythm().getJSONArray("diaryIdeas").getJSONObject(0); }
    private void back() throws Exception { InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close(); }
    protected void closeSheet() throws Exception { click(".sheet-header button"); saved(); }
    private void ideaTab() throws Exception { click("[aria-label='日记与灵感切换'] button:nth-child(2)"); }
    protected void diaryTab() throws Exception { click("[aria-label='日记与灵感切换'] button:first-child"); }
    protected void durable(String needle) throws Exception {
        long end=SystemClock.elapsedRealtime()+4000;
        while(!preferences.getString("daylist.database.v1", "").contains(needle) && SystemClock.elapsedRealtime()<end)SystemClock.sleep(60);
        assertTrue(needle,preferences.getString("daylist.database.v1", "").contains(needle));
    }
    protected void mockAi() throws Exception {
        js("window.requests=[];window.replyNumber=0;window.jsonReply={title:'合成音频点子',content:'先录一条练习音频',tags:['合成'],nextStep:'录制十秒'};const promise=Capacitor.nativePromise,callback=Capacitor.nativeCallback;Capacitor.nativeCallback=function(p,m,o,cb){if(p==='AiStream'&&m==='addListener'){window.streamCallback=cb;return 'diary100';}return callback.call(this,p,m,o,cb);};Capacitor.nativePromise=function(p,m,o){if(p==='CapacitorHttp'){window.requests.push(typeof o.data==='string'?JSON.parse(o.data):o.data);return Promise.resolve({status:200,data:{usage:{prompt_tokens:80,completion_tokens:20,prompt_cache_hit_tokens:10},choices:[{finish_reason:'stop',message:{content:JSON.stringify(window.jsonReply)}}]}});}if(p==='AiStream'&&m==='start'){window.requests.push(JSON.parse(o.body));const n=++window.replyNumber;return new Promise(resolve=>{const send=(content,finish)=>window.streamCallback({id:o.id,line:'data: '+JSON.stringify({choices:[{delta:{content},finish_reason:finish}],usage:{prompt_tokens:120,completion_tokens:30,prompt_cache_hit_tokens:20}})});setTimeout(()=>send('合成回复'+n,null),80);window.finishStream=()=>{send('完成','stop');window.streamCallback({id:o.id,line:'data: [DONE]'});resolve();};if(!window.holdStream)setTimeout(window.finishStream,200);});}if(p==='AiStream'&&m==='cancel'){window.finishStream?.();return Promise.resolve();}if(p==='AiStream'&&m==='removeListener')return Promise.resolve();return promise.call(this,p,m,o);};return true;");
    }
    protected void send(String label,String text) throws Exception {
        fill("textarea[aria-label='"+label+"']",text); button("发送");
        waitFor("![...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='停止') && [...document.querySelectorAll('.diary-message.assistant')].some(b=>b.textContent.includes('完成'))");
        durable(text);
    }
    private void quickIdea() throws Exception {
        ideaTab();button("＋ 速记一条灵感");fill("input[aria-label=灵感标题]","合成音频点子");fill("textarea[aria-label=灵感内容]","先录一条练习音频");button("保存灵感");waitFor("!!document.querySelector('.idea-detail-actions')");durable("合成音频点子");
    }

    @Test public void diaryAndIdeaDraftsStaySeparateThroughComposeAndRestart() throws Exception {
        setup(true);mockAi();ideaTab();button("与 AI 聊个新 Idea");send("灵感对话输入框","合成创意专属上下文");closeSheet();
        diaryTab();fill("[aria-label=随手记一句当下]","合成午后散步碎片");button("记一句");durable("合成午后散步碎片");button("与 AI 聊今天");
        assertEquals(Boolean.FALSE,js("return document.querySelector('[role=dialog]').textContent.includes('合成创意专属上下文');"));
        send("对话写日记输入框","合成日记专属上下文");assertEquals(2,drafts().length());closeSheet();restart();page("日记");mockAi();button("继续与 AI 聊今天");
        waitFor("document.querySelector('[role=dialog]').textContent.includes('合成日记专属上下文')");
        js("window.jsonReply={notes:['合成散步细节']};return true;");click(".captured-notes-tray summary");button("从对话中捕捉新细节");waitFor("document.querySelector('.captured-notes-tray').textContent.includes('合成散步细节')");
        js("window.jsonReply={content:'合成成篇正文，散步后轻松一些。',moodScore:4,tags:['散步'],highlights:['散步']};return true;");button("用我的语气整理成今日日记");waitFor("!!document.querySelector('.compose-preview-card')");
        back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("保存为新日记");waitFor("!!document.querySelector('.diary-detail')");durable("合成成篇正文");
        assertEquals(1,drafts().length());assertEquals("idea",drafts().getJSONObject(0).getString("kind"));assertEquals(4,records("diaries").getJSONObject(0).getJSONArray("charges").length());
        assertTrue(rhythm().getJSONArray("diaryFragments").getJSONObject(0).has("usedInDiaryId"));screenshotVisible("diary100-compose");
        closeSheet();ideaTab();button("继续聊刚才的 Idea");waitFor("document.querySelector('[role=dialog]').textContent.includes('合成创意专属上下文')");
    }

    @Test public void existingIdeaKeepsLiveTurnsContextAndAccurateBilling() throws Exception {
        setup(true);quickIdea();button("继续和 AI 碰撞");mockAi();send("灵感对话输入框","第一轮合成追问");send("灵感对话输入框","第二轮合成追问");
        assertEquals(4,idea().getJSONArray("chatHistory").length());assertEquals(Boolean.TRUE,js("return JSON.stringify(window.requests[2]).includes('合成回复2完成');"));
        assertEquals(120,idea().getJSONArray("chatHistory").getJSONObject(1).getJSONArray("charges").getJSONObject(0).getJSONObject("usage").getInt("input"));
        button("整理并更新这条灵感");waitFor("!!document.querySelector('.compose-preview-card')");button("保存更新");waitFor("!!document.querySelector('.idea-detail-actions')");
        waitFor("document.querySelector('.usage-details')?.dataset.calls==='5'");button("继续和 AI 碰撞");button("整理并更新这条灵感");waitFor("!!document.querySelector('.compose-preview-card')");button("保存更新");
        waitFor("document.querySelector('.idea-detail-actions') && document.querySelector('.usage-details')?.dataset.calls==='6'");
        click("[aria-label=切换灵感状态] button:nth-child(2)");waitFor("document.querySelector('.idea-status-pill').textContent==='展开中'");button("转为一条待办任务");durable("灵感落地");assertEquals(1,records("tasks").length());screenshotVisible("diary100-idea-billing");
        closeSheet();restart();page("日记");ideaTab();click(".idea-card");assertEquals(4,idea().getJSONArray("chatHistory").length());assertEquals("exploring",idea().getString("status"));
    }

    @Test public void newDialogDraftBackStopAndFailedSaveRemainRecoverable() throws Exception {
        setup(true);mockAi();button("与 AI 聊今天");fill("textarea[aria-label=对话写日记输入框]","合成未发送");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");fill("textarea[aria-label=对话写日记输入框]","");click(".captured-notes-tray summary");fill("input[aria-label=手动补记一条细节]","合成手记");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("记下");waitFor("document.querySelector('input[aria-label=手动补记一条细节]').value===''");closeSheet();
        ideaTab();button("与 AI 聊个新 Idea");fill("textarea[aria-label=灵感对话输入框]","合成输入草稿");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");
        js("window.failSave=true;const original=Capacitor.nativePromise;Capacitor.nativePromise=function(p,m,o){if(window.failSave&&p==='Preferences'&&m==='set'&&o.key==='daylist.database.v1'&&JSON.parse(o.value).rhythm?.diaryDraftSessions?.some(s=>s.kind==='idea'&&s.messages.some(m=>m.role==='assistant')))return Promise.reject(new Error('synthetic disk failure'));return original.call(this,p,m,o);};return true;");
        button("发送");waitFor("!!document.querySelector('[data-unsaved-reply]')");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");js("window.failSave=false;return true;");button("重试保存回复");waitFor("!document.querySelector('[data-unsaved-reply]')");
        js("window.holdStream=true;return true;");fill("textarea[aria-label=灵感对话输入框]","合成停止请求");button("发送");waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='停止')");SystemClock.sleep(250);button("停止");waitFor("![...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='停止')");durable("合成停止请求");
        JSONObject d=null;for(int i=0;i<drafts().length();i++)if(drafts().getJSONObject(i).optString("kind").equals("idea"))d=drafts().getJSONObject(i);
        assertNotNull(d);assertEquals(4,d.getJSONArray("messages").length());assertEquals("interrupted",d.getJSONArray("messages").getJSONObject(3).getString("status"));screenshotVisible("diary100-stop-recovery");
    }

    @Test public void studioImportRulesMemoryValidationAndDraftGuards() throws Exception {
        setup(false);click(".diary-studio-btn");button("导入 JSON / SOUL.md");fill("textarea[aria-label=性格卡导入文本]","# 合成慢聊搭子\n说话简短，只问具体细节。");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("解析并保存性格卡");durable("合成慢聊搭子");assertEquals(1,rhythm().getJSONArray("diaryPersonas").length());
        button("成篇规则");button("自然润色");fill("textarea[aria-label=自定义日记成篇规则]",String.join("\n",java.util.Collections.nCopies(1,"每次保留具体事情")));back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");
        StringBuilder tooMany=new StringBuilder();for(int i=0;i<21;i++)tooMany.append("合成规则").append(i).append('\n');fill("textarea[aria-label=自定义日记成篇规则]",tooMany.toString());button("保存成篇规则");waitFor("!!document.querySelector('.error-text')");assertFalse(rhythm().has("diaryWritingRules"));
        fill("textarea[aria-label=自定义日记成篇规则]","每次保留具体事情");button("保存成篇规则");durable("每次保留具体事情");button("表达记忆");fill("input[aria-label=新增表达习惯记忆]","合成习惯：短句");button("添加");waitFor("document.querySelector('input[aria-label=新增表达习惯记忆]').value===''");screenshotVisible("diary100-studio-memory");closeSheet();restart();page("日记");click(".diary-studio-btn");button("成篇规则");assertEquals("natural",rhythm().getJSONObject("diaryWritingRules").getString("fidelity"));assertEquals(1,rhythm().getJSONObject("diaryWritingRules").getJSONArray("styleMemories").length());closeSheet();
    }

    @Test public void navigationPinsAndSettingsGroupsPersistWithoutDataLoss() throws Exception {
        setup(false);String before=database().toString();click("button[aria-label='打开设置']");button("导航外观");assertEquals(Boolean.FALSE,js("return !!document.querySelector('input[type=password]');"));
        for(String label:new String[]{"日记","节律","任务","健身","辅导"}){js("const b=[...document.querySelectorAll('.nav-pin-chips button')].find(b=>b.textContent.trim()==="+JSONObject.quote(label)+");if(!b)throw Error('missing pin');b.click();return true;");waitFor("![...document.querySelectorAll('.nav-pin-chips button')].some(b=>b.disabled)");}
        assertEquals("[\"rhythm\",\"tasks\",\"fitness\",\"tutoring\"]",preferences.getString("daylist.navPins.v1",""));button("AI 与性格");waitFor("!!document.querySelector('input[type=password]')");assertEquals(Boolean.FALSE,js("return !!document.querySelector('.module-switches');"));button("数据记录");waitFor("!!document.querySelector('.operation-settings')");screenshotVisible("diary100-settings-groups");closeSheet();restart();assertEquals(Boolean.TRUE,js("return document.querySelector('nav.bottom-nav').textContent.includes('节律');"));assertEquals(before,database().toString());
    }

    @Test public void legacyRhythmBlocksStayEditableWithoutTimerShortcuts() throws Exception {
        setup(false);page("节律");button("一周节律");choose("套用日模板","quiet");button("确认");saved();
        JSONObject db=database(),r=db.getJSONObject("rhythm");JSONArray blocks=new JSONArray();
        blocks.put(new JSONObject().put("id","test-meditation").put("start","08:00").put("end","08:10").put("title","合成冥想 10分钟").put("hint","").put("category","anchor").put("done",false));
        blocks.put(new JSONObject().put("id","test-work").put("start","23:00").put("end","23:45").put("title","合成授课准备").put("hint","先整理讲义").put("category","work").put("done",false));
        r.put("days",new JSONArray().put(new JSONObject().put("date",today).put("kind","quiet").put("blocks",blocks)));
        assertTrue(preferences.edit().putString("daylist.database.v1",db.toString()).commit());
        restart();page("节律");button("一周节律");
        waitFor("!!document.querySelector(\"[aria-label='编辑 合成授课准备']\")");
        assertEquals(Boolean.TRUE,js("return ![...document.querySelectorAll('button')].some(b=>/去专注|去冥想/.test(b.textContent));"));
        click("[aria-label='编辑 合成冥想 10分钟']");
        assertEquals("合成冥想 10分钟",js("return document.querySelector('[aria-label=日程块标题]').value;"));closeSheet();
        button("记课时");waitFor("!!document.querySelector('.finance-primary-actions')");
        assertTrue(rhythm().getJSONArray("days").toString().contains("先整理讲义"));
    }

    @Test public void characterCardFileExportAndDiary2BackupRoundTrip() throws Exception {
        setup(false);quickIdea();closeSheet();diaryTab();fill("[aria-label=随手记一句当下]","合成备份碎片");button("记一句");durable("合成备份碎片");click(".diary-studio-btn");
        String card="{\"spec\":\"chara_card_v3\",\"spec_version\":\"3.0\",\"data\":{\"name\":\"合成导出卡\",\"personality\":\"保留具体事件\",\"first_mes\":\"今天看到了什么\"}}";
        js("const input=document.querySelector('input[type=file]');const files=new DataTransfer();files.items.add(new File(["+JSONObject.quote(card)+"],'synthetic-card.json',{type:'application/json'}));input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");
        waitFor("document.querySelector('textarea[aria-label=性格卡导入文本]')?.value.includes('合成导出卡')");button("解析并保存性格卡");durable("合成导出卡");
        js("const article=[...document.querySelectorAll('.persona-card')].find(a=>a.textContent.includes('合成导出卡'));[...article.querySelectorAll('button')].find(b=>b.textContent.includes('导出 V3')).click();return true;");closeNativeShare();
        java.io.File exported=new java.io.File(context.getCacheDir(),"合成导出卡-chara-v3.json");assertTrue(exported.isFile());JSONObject exportedCard=new JSONObject(new String(java.nio.file.Files.readAllBytes(exported.toPath()),java.nio.charset.StandardCharsets.UTF_8));assertEquals("chara_card_v3",exportedCard.getString("spec"));assertEquals("保留具体事件",exportedCard.getJSONObject("data").getString("personality"));closeSheet();
        JSONObject original=database();JSONObject r=original.getJSONObject("rhythm");JSONObject msg=new JSONObject().put("id","backup-message").put("role","assistant").put("content","合成持久对话").put("at",today+"T00:00:00.000Z").put("status","complete").put("references",new JSONArray()).put("personaId","calm-friend");
        JSONObject charge=new JSONObject().put("usage",new JSONObject().put("input",12).put("output",3).put("cached",0)).put("min",0.0001).put("max",0.0001).put("currency","CNY").put("note","合成计费");msg.put("charge",charge);
        r.put("diaryDraftSessions",new JSONArray().put(new JSONObject().put("id","draft-idea").put("kind","idea").put("date",today).put("personaId","calm-friend").put("messages",new JSONArray().put(msg)).put("capturedNotes",new JSONArray()).put("charges",new JSONArray().put(charge)).put("createdAt",today).put("updatedAt",today)));
        r.getJSONArray("diaryIdeas").getJSONObject(0).put("chatHistory",new JSONArray().put(msg)).put("charges",new JSONArray().put(charge));
        click("button[aria-label='打开设置']");
        js("const input=document.querySelector('input[type=file]');const dt=new DataTransfer();dt.items.add(new File(["+JSONObject.quote(original.toString())+"],'synthetic-diary2-backup.json',{type:'application/json'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;");waitFor("!!document.querySelector('.import-counts')");button("用此备份恢复");saved();assertJsonEquals(new JSONObject(businessOnly(original.toString())),new JSONObject(businessOnly(database().toString())));
        assertTrue(WeeklyBackupManager.backup(context,false));JSONArray copies=WeeklyBackupManager.status(context).getJSONArray("items");JSONObject restored=new JSONObject(WeeklyBackupManager.read(context,copies.getJSONObject(0).getString("id")));assertJsonEquals(r,restored.getJSONObject("rhythm"));restart();assertJsonEquals(r,rhythm());
    }

    @Test public void newPagesLargeTextDarkThemeNativeTouchesStayUsable() throws Exception {
        setup(false);click("button[aria-label='打开设置']");choose("外观模式","dark");closeSheet();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(130));
        try {
            nativeTap("[aria-label='日记与灵感切换'] button:nth-child(2)");waitFor("!!document.querySelector('input[aria-label=搜索灵感]')");screenshotVisible("diary100-large-dark-ideas");
            nativeTap(".diary-entry-actions .secondary-button");fill("input[aria-label=灵感标题]","合成大字灵感");fill("textarea[aria-label=灵感内容]","检查长内容与返回提示仍可操作。");back();waitFor("!!document.querySelector('[data-discard-confirmation]')");button("继续编辑");button("保存灵感");waitFor("!!document.querySelector('.idea-detail-actions')");screenshotVisible("diary100-large-dark-detail");closeSheet();
            nativeTap(".diary-studio-btn");nativeTap("[aria-label='性格与规则分区'] button:nth-child(2)");waitFor("!!document.querySelector('[aria-label=成篇保真度]')");screenshotVisible("diary100-large-dark-rules");
            assertEquals(Boolean.TRUE,js("return [...document.querySelectorAll('.sheet input,.sheet textarea')].filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().right<=innerWidth+1);") );
        } finally { InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(100)); }
    }

    private void nativeTap(String selector) throws Exception {
        waitFor("document.querySelector("+JSONObject.quote(selector)+") && !document.querySelector("+JSONObject.quote(selector)+").disabled");
        js("document.querySelector("+JSONObject.quote(selector)+").scrollIntoView({block:'center'});return true;");SystemClock.sleep(200);
        JSONObject point=(JSONObject)js("const el=document.querySelector("+JSONObject.quote(selector)+"),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(!el.contains(document.elementFromPoint(x,y)))throw Error('Obscured native tap');return {x:x*devicePixelRatio,y:y*devicePixelRatio};");
        int[] origin=new int[2];InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getLocationOnScreen(origin));
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input tap "+(origin[0]+point.getInt("x"))+" "+(origin[1]+point.getInt("y"))).close();
    }

    private void assertJsonEquals(Object expected,Object actual) throws Exception {
        if(expected instanceof JSONObject){assertTrue(actual instanceof JSONObject);JSONObject a=(JSONObject)expected,b=(JSONObject)actual;assertEquals(a.length(),b.length());java.util.Iterator<String> keys=a.keys();while(keys.hasNext()){String key=keys.next();assertTrue(key,b.has(key));assertJsonEquals(a.get(key),b.get(key));}}
        else if(expected instanceof JSONArray){assertTrue(actual instanceof JSONArray);JSONArray a=(JSONArray)expected,b=(JSONArray)actual;assertEquals(a.length(),b.length());for(int i=0;i<a.length();i++)assertJsonEquals(a.get(i),b.get(i));}
        else if(expected instanceof Number && actual instanceof Number)assertEquals(((Number)expected).doubleValue(),((Number)actual).doubleValue(),0);
        else assertEquals(expected,actual);
    }

    /** Explicit optional live acceptance: one two-pass native chat and one composition (three requests). */
    @Test public void liveNativeDiaryCompositionAndUsage() throws Exception {
        java.io.File file=new java.io.File(context.getFilesDir(),"live-api-key");assertTrue("Authorized key required",file.isFile());
        String key;try { key=new String(java.nio.file.Files.readAllBytes(file.toPath()),java.nio.charset.StandardCharsets.UTF_8).trim(); } finally { java.nio.file.Files.deleteIfExists(file.toPath()); }
        setup(false);click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();
        js("window.liveReasoningChars=0;window.liveBodies=[];const originalCallback=Capacitor.nativeCallback,originalPromise=Capacitor.nativePromise;Capacitor.nativeCallback=function(p,m,o,cb){if(p==='AiStream'&&m==='addListener')return originalCallback.call(this,p,m,o,e=>{try{if(e.line?.startsWith('data:')&&!e.line.includes('[DONE]'))window.liveReasoningChars+=(JSON.parse(e.line.slice(5)).choices?.[0]?.delta?.reasoning_content||'').length;}catch{}cb(e);});return originalCallback.call(this,p,m,o,cb);};Capacitor.nativePromise=function(p,m,o){if(p==='AiStream'&&m==='start'){const b=JSON.parse(o.body);window.liveBodies.push({model:b.model,thinking:b.thinking,effort:b.reasoning_effort});}return originalPromise.call(this,p,m,o);};return true;");
        button("与 AI 聊今天");String persona=InstrumentationRegistry.getArguments().getString("livePersona","静水老友");js("[...document.querySelectorAll('.persona-strip button')].find(b=>b.textContent.trim()==="+JSONObject.quote(persona)+").click();return true;");
        fill("textarea[aria-label=对话写日记输入框]","这是一份虚构软件测试样本：方案拖了几天，今天终于写了开头，又觉得自己没做多少。现在只想聊聊，不想要任务清单。请用两三句中文回应。");button("发送");
        waitLiveSafe("document.querySelector('.diary-message.assistant') && ![...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='停止')");
        JSONArray messages=drafts().getJSONObject(0).getJSONArray("messages");assertEquals(2,messages.length());JSONObject reply=messages.getJSONObject(1);assertEquals("complete",reply.getString("status"));assertTrue(reply.getJSONArray("charges").getJSONObject(0).getJSONObject("usage").getInt("input")>0);
        assertEquals(2,reply.getJSONArray("charges").length());assertEquals(Boolean.TRUE,js("return window.liveReasoningChars>0 && window.liveBodies.length===2 && window.liveBodies.every(b=>b.thinking.type==='enabled'&&b.effort==='high');"));
        button("用我的语气整理成今日日记");waitLiveSafe("!!document.querySelector('.compose-preview-card')");button("保存为新日记");waitFor("!!document.querySelector('.diary-detail')");
        JSONObject entry=records("diaries").getJSONObject(0);assertEquals("dialogue",entry.getString("mode"));assertEquals(3,entry.getJSONArray("charges").length());assertFalse(database().toString().contains(key));
        JSONObject evidence=new JSONObject().put("calls",3).put("charges",entry.getJSONArray("charges")).put("nativeStream",true).put("compositionSaved",true).put("reasoningChars",js("return window.liveReasoningChars;")).put("reply",reply.getString("content")).put("persona",persona);
        java.nio.file.Files.write(new java.io.File(context.getExternalFilesDir(null),"diary100-live-result.json").toPath(),evidence.toString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8));screenshotVisible("diary100-live-composed");
    }
    private void waitLiveSafe(String expression) throws Exception {
        long end=SystemClock.elapsedRealtime()+660000;
        while(SystemClock.elapsedRealtime()<end){if(Boolean.TRUE.equals(js("return !!("+expression+");")))return;SystemClock.sleep(250);}
        fail("Native live request did not complete; no response or credential in failure message");
    }
}
