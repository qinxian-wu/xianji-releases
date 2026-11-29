package app.daylist.personal;
import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;

public class Batch110AcceptanceTest extends AssistantFlowTest {
    private void assertRowsEqual(String original,JSONArray actual)throws Exception{JSONArray expected=new JSONArray(original);assertEquals(expected.length(),actual.length());for(int i=0;i<expected.length();i++){JSONObject a=expected.getJSONObject(i),b=actual.getJSONObject(i);assertEquals(a.length(),b.length());java.util.Iterator<String> keys=a.keys();while(keys.hasNext()){String key=keys.next();assertEquals(key,a.get(key),b.get(key));}}}
    protected void seedBatch() throws Exception {
        newTask("批量分类前置合成样本");
        JSONObject db=database();JSONArray rows=new JSONArray();
        for(int i=0;i<35;i++)rows.put(new JSONObject().put("id","batch-"+i).put("title","合成账目"+i).put("kind","expense").put("amountCents",1000+i).put("date",today).put("category","原类别"+(i%15)).put("note","保留备注"+i).put("createdAt","2026-11-30T00:00:00.000Z").put("updatedAt","2026-11-30T00:00:00.000Z"));
        db.put("transactions",rows);assertTrue(preferences.edit().putString("daylist.database.v1",db.toString()).commit());
        scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");
        click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]","synthetic-batch-key");button("保存设置");saved();
    }
    @Test public void bulkCategoriesCommitUndoAndRestart() throws Exception {
        seedBatch();String original=records("transactions").toString();
        service("const start=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(start+1).filter(m=>m.role==='tool');if(!results.length)return window.assistantTool('query_records',{kind:'transaction',limit:100});if(results.length===1)return window.assistantTool('batch_reclassify_transactions',{ids:JSON.parse(results[0].content).records.map(r=>r.id),category:'合成统一分类'});return window.assistantReply('已创建合成统一分类，并修改35笔账目分类。');");
        button("助手");fill("textarea[aria-label='对助手说']","把这35笔账目全部放进合成统一分类");click("button[aria-label='发送给助手']");waitFor("!!document.querySelector('.receipts') && !document.querySelector('.chat-progress')");
        JSONArray rows=records("transactions");assertEquals(35,rows.length());
        for(int i=0;i<35;i++){JSONObject row=rows.getJSONObject(i);assertEquals("合成统一分类",row.getString("category"));assertEquals(1000+i,row.getInt("amountCents"));assertEquals("保留备注"+i,row.getString("note"));}
        screenshot("batch110-receipt");undoLatestChatOperation();assertRowsEqual(original,records("transactions"));closeChat();scenario.recreate();scenario.onActivity(a->web=a.getBridge().getWebView());waitFor("!!document.querySelector('.topbar')");assertRowsEqual(original,records("transactions"));
    }
    @Test public void bulkFailureDoesNotCommitPartialChanges() throws Exception {
        seedBatch();String original=records("transactions").toString();
        service("const start=data.messages.map(m=>m.role).lastIndexOf('user');const results=data.messages.slice(start+1).filter(m=>m.role==='tool');if(!results.length)return window.assistantTool('query_records',{kind:'transaction',limit:100});if(results.length===1)return window.assistantTool('batch_reclassify_transactions',{ids:JSON.parse(results[0].content).records.map(r=>r.id),category:'失败不应保留'});throw Error('synthetic connection failure after staging');");
        button("助手");fill("textarea[aria-label='对助手说']","批量调整这35笔账目分类");click("button[aria-label='发送给助手']");waitFor("!!document.querySelector('.chat-entry.error') && !document.querySelector('.chat-progress')");assertRowsEqual(original,records("transactions"));screenshot("batch110-rollback");
    }
    /** Authorized live model on synthetic ledger rows, no response substitution. */
    @Test public void liveDeepSeekBulkClassification() throws Exception {
        java.io.File file=new java.io.File(context.getFilesDir(),"live-api-key");assertTrue("Authorized isolated key required",file.isFile());String key;
        try{key=new String(java.nio.file.Files.readAllBytes(file.toPath()),java.nio.charset.StandardCharsets.UTF_8).trim();}finally{java.nio.file.Files.deleteIfExists(file.toPath());}
        seedBatch();click("button[aria-label='打开设置']");fill("input[type=password]",key);button("保存设置");saved();button("助手");
        fill("textarea[aria-label='对助手说']","这是合成软件测试账本。请查询本机所有35笔支出账目，把它们全部移到新分类“合成统一分类”，金额、标题、日期和备注不变。请直接执行，完成后简短说明。");click("button[aria-label='发送给助手']");
        long end=android.os.SystemClock.elapsedRealtime()+300000;while(android.os.SystemClock.elapsedRealtime()<end){if(Boolean.TRUE.equals(js("return !document.querySelector('.chat-progress') && (!!document.querySelector('.receipts') || !!document.querySelector('.chat-entry.error'));")))break;android.os.SystemClock.sleep(250);}
        assertEquals("Expected successful live classification",Boolean.TRUE,js("return !!document.querySelector('.receipts') && !document.querySelector('.chat-entry.error');"));
        JSONArray rows=records("transactions");assertEquals(35,rows.length());for(int i=0;i<35;i++){JSONObject row=rows.getJSONObject(i);assertEquals("合成统一分类",row.getString("category"));assertEquals(1000+i,row.getInt("amountCents"));assertEquals("保留备注"+i,row.getString("note"));}
        JSONObject evidence=new JSONObject().put("records",35).put("retainedFields",true).put("calls",js("return Number(document.querySelector('.chat-entry.assistant .usage-details').dataset.calls);")).put("charges",chatHistory().getJSONObject(chatHistory().length()-1).getJSONArray("charges"));
        java.nio.file.Files.write(new java.io.File(context.getExternalFilesDir(null),"batch110-live-result.json").toPath(),evidence.toString(2).getBytes(java.nio.charset.StandardCharsets.UTF_8));screenshot("batch110-live");
    }

}
