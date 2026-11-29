package app.daylist.personal;
import static org.junit.Assert.*;
import org.json.*;
import org.junit.Test;

/** Synthetic current-version checks; inherited launch enforces the isolated package. */
public class Diary110AcceptanceTest extends Diary100AcceptanceTest {
    @Test public void longFragmentsAndDiaryPersistWithNewLimits() throws Exception {
        setup(false);String fragment="合成段落。\n".repeat(666)+"最后一段";
        assertEquals(4000,fragment.length());
        assertEquals(4000,((Number)js("return document.querySelector('[aria-label=随手记一句当下]').maxLength;")).intValue());
        fill("textarea[aria-label=随手记一句当下]",fragment);button("记一句");durable("最后一段");
        assertEquals(fragment,rhythm().getJSONArray("diaryFragments").getJSONObject(0).getString("text"));
        restart();page("日记");assertEquals(fragment,rhythm().getJSONArray("diaryFragments").getJSONObject(0).getString("text"));
        button("＋ 写一篇日记");String content="长".repeat(199999)+"末";
        fill("textarea[aria-label=日记正文]",content);button("保存日记");waitFor("!!document.querySelector('.diary-detail')");
        assertEquals(content,records("diaries").getJSONObject(0).getString("content"));closeSheet();restart();page("日记");
        assertEquals(content,records("diaries").getJSONObject(0).getString("content"));
        assertEquals(content,new JSONObject(preferences.getString("daylist.database.v1","")).getJSONArray("diaries").getJSONObject(0).getString("content"));
        assertEquals(Boolean.TRUE,js("const el=document.querySelector('.fragment-chip>span');return el.textContent.length===4000 && el.scrollHeight>el.clientHeight && el.clientHeight<250;"));
        screenshotVisible("diary110-long-content");
    }
    @Test public void reasoningStagesBillingAndExpandedPersonas() throws Exception {
        setup(true);mockAi();button("与 AI 聊今天");
        assertEquals(14,((Number)js("return document.querySelectorAll('.persona-strip button').length;")).intValue());
        assertEquals(16000,((Number)js("return document.querySelector('textarea[aria-label=对话写日记输入框]').maxLength;")).intValue());
        send("对话写日记输入框","合成长对话"+"字".repeat(12000));
        assertEquals(Boolean.TRUE,js("return window.requests.length===2 && window.requests.every(r=>r.thinking.type==='enabled' && r.reasoning_effort==='high' && r.max_tokens===16000);") );
        JSONObject answer=drafts().getJSONObject(0).getJSONArray("messages").getJSONObject(1);
        assertEquals(2,answer.getJSONArray("charges").length());assertEquals("合成回复2完成",answer.getString("content"));
        assertEquals(Boolean.FALSE,js("return document.querySelector('.diary-message.assistant').textContent.includes('合成回复1完成');"));
        closeSheet();restart();page("日记");button("继续与 AI 聊今天");
        waitFor("document.querySelector('.diary-message.assistant .usage-details')?.dataset.calls==='2'");screenshotVisible("diary110-personas-usage");
        assertEquals(Boolean.TRUE,js("const form=document.querySelector('.rhythm-form'),right=form.getBoundingClientRect().right;return form.scrollWidth<=form.clientWidth+1 && [...document.querySelectorAll('.diary-message')].every(el=>el.getBoundingClientRect().right<=right+1 && el.scrollWidth<=el.clientWidth+1);"));
        js("document.querySelector('.diary-message.assistant').scrollIntoView({block:'center'});return true;");screenshotVisible("diary110-final-reply-usage");
    }
    @Test public void removedSavingsCardAndNativeLongTextLayout() throws Exception {
        setup(false);page("节律");assertEquals(Boolean.FALSE,js("return document.body.textContent.includes('省钱换时间') || !!document.querySelector('[aria-label=省钱金额滑块]');"));
        page("日记");fill("textarea[aria-label=随手记一句当下]","多段合成文字\n第二段仍然可编辑");
        assertEquals(Boolean.TRUE,js("const el=document.querySelector('textarea[aria-label=随手记一句当下]');return el.rows>=3 && el.scrollWidth<=el.clientWidth+2;"));
        button("记一句");durable("第二段仍然可编辑");click(".diary-studio-btn");
        assertEquals(Boolean.TRUE,js("return document.querySelector('[role=dialog]').textContent.includes('耐心思辨者');"));screenshotVisible("diary110-persona-studio");
    }
}
