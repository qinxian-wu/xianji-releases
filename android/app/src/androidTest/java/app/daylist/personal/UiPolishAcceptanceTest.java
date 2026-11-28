package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;

/** Device-level regressions for the frozen Gemini UI handoff, using only synthetic data. */
public class UiPolishAcceptanceTest extends AppFlowTest {
    private void enableAll() throws Exception {
        phonePortrait();
        click("button[aria-label='打开设置']");
        for (String name : new String[]{"家教辅导", "健身", "专注", "日记", "生活节律"}) {
            String selector = "button[aria-label='" + name + "模块']";
            click(selector);
            waitFor("document.querySelector("+JSONObject.quote(selector)+").getAttribute('aria-checked')==='true' && !document.querySelector("+JSONObject.quote(selector)+").disabled");
            if (name.equals("生活节律")) {
                waitFor("!!document.querySelector('.anchor-popup')");
                click(".anchor-popup .primary-button");
                waitFor("!document.querySelector('.anchor-popup')");
            }
        }
        click(".sheet-header button"); saved();
    }

    private void theme(String value) throws Exception {
        click("button[aria-label='打开设置']"); choose("外观模式", value);
        waitFor("document.documentElement.dataset.theme==="+JSONObject.quote(value));
        click(".sheet-header button"); saved();
    }

    private void nativeTap(String selector) throws Exception {
        waitFor("document.querySelector("+JSONObject.quote(selector)+") && !document.querySelector("+JSONObject.quote(selector)+").disabled");
        js("document.querySelector("+JSONObject.quote(selector)+").scrollIntoView({block:'center'}); return true;");
        SystemClock.sleep(250);
        JSONObject point=(JSONObject)js("const el=document.querySelector("+JSONObject.quote(selector)+"); const r=el.getBoundingClientRect(); const x=r.left+r.width/2,y=r.top+r.height/2; if(!el.contains(document.elementFromPoint(x,y)))throw Error('Target is obscured'); return {x:x*devicePixelRatio,y:y*devicePixelRatio};");
        int[] origin=new int[2];
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getLocationOnScreen(origin));
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input tap "+(origin[0]+point.getInt("x"))+" "+(origin[1]+point.getInt("y"))).close();
    }

    private void assertCenteredTabs() throws Exception {
        assertEquals(Boolean.TRUE, js("return [...document.querySelectorAll('.rhythm-tabs button')].every(b=>{const r=b.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(b);const t=range.getBoundingClientRect();return Math.abs((r.left+r.right-t.left-t.right)/2)<2 && t.left>=r.left && t.right<=r.right;});"));
    }

    @Test public void allModulesThemesAndHomeTilesRemainUsable() throws Exception {
        enableAll(); newTask("合成界面验收：保留任务与新增模块的阅读层次");
        page("今天");
        assertEquals(6, ((Number)js("return document.querySelectorAll('.today-tile').length;")).intValue());
        assertEquals("6", js("return document.querySelector('.today-tiles').dataset.count;"));
        assertEquals(Boolean.TRUE, js("const r=[...document.querySelectorAll('.today-tile')].map(e=>e.getBoundingClientRect());return r[0].top===r[1].top&&r[1].top===r[2].top&&r[3].top>r[0].top;"));
        String before=database().toString();
        String[] pages={"今天","任务","日程","记账","辅导","健身","专注","节律","日记"};
        String[] names={"today","tasks","calendar","ledger","tutoring","fitness","focus","rhythm","diary"};
        for(String appearance:new String[]{"light","dark"}) {
            theme(appearance);
            for(int i=0;i<pages.length;i++) {
                page(pages[i]);
                if(pages[i].equals("节律")) assertCenteredTabs();
                screenshotVisible("ui-polish-"+names[i]+"-"+appearance);
            }
            click("button[aria-label='打开设置']");
            screenshotVisible("ui-polish-settings-"+appearance);
            click(".sheet-header button"); saved();
        }
        assertEquals("Appearance and navigation must preserve business records", before, database().toString());
        scenario.recreate(); scenario.onActivity(a->web=a.getBridge().getWebView());
        waitFor("!!document.querySelector('.topbar')");
        assertEquals("dark",js("return document.documentElement.dataset.theme;"));
        assertEquals(before,database().toString());
    }

    @Test public void centeredTabsAndRelocatedActionsAcceptNativeTouches() throws Exception {
        enableAll(); theme("light"); page("节律"); assertCenteredTabs();
        nativeTap(".rhythm-tabs button:nth-child(2)");
        waitFor("!!document.querySelector('.rhythm-week')"); assertCenteredTabs();
        String target=String.valueOf(js("return document.querySelector('.rhythm-week button:nth-child(2)').getAttribute('aria-label');"));
        nativeTap(".rhythm-week button:nth-child(2)");
        waitFor("document.querySelector('.rhythm-week button.selected').getAttribute('aria-label')==="+JSONObject.quote(target));
        screenshotVisible("ui-polish-week-native-touch");
        nativeTap(".rhythm-tabs button:nth-child(3)");
        waitFor("!!document.querySelector('.care-list')");
        nativeTap(".care-list .care-row:first-child .care-toggle");
        waitFor("document.querySelector('.care-list .care-row:first-child .care-toggle').getAttribute('aria-pressed')==='true'");
        nativeTap(".care-list .care-row:first-child .care-toggle");
        waitFor("document.querySelector('.care-list .care-row:first-child .care-toggle').getAttribute('aria-pressed')==='false'");
        nativeTap(".duration-options button:first-child");
        waitFor("document.querySelector('.duration-options button:first-child').getAttribute('aria-pressed')==='true'");
        screenshotVisible("ui-polish-meditation-controls");
        nativeTap(".rhythm-tabs button:first-child");
        waitFor("!!document.querySelector('.finance-primary-actions')");
        nativeTap(".finance-primary-actions button:first-child");
        waitFor("document.querySelector('.finance-hero strong').textContent.includes('120.00')");
        nativeTap(".finance-utility-actions button:first-child");
        waitFor("document.querySelector('.finance-hero strong').textContent.includes('0.00')");
        long persistedDeadline=SystemClock.elapsedRealtime()+3000;
        while(records("transactions").length()!=0 && SystemClock.elapsedRealtime()<persistedDeadline)SystemClock.sleep(50);
        assertEquals(0,records("transactions").length());
    }

    @Test public void largerTextNewPagesAndNestedDraftRemainReachable() throws Exception {
        enableAll(); theme("dark");
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(130));
        try {
            page("节律"); assertCenteredTabs(); screenshotVisible("ui-polish-large-rhythm");
            button("一周节律"); screenshotVisible("ui-polish-large-week");
            button("今日回血"); screenshotVisible("ui-polish-large-care");
            page("日记"); button("＋ 写一篇日记");
            fill("textarea[aria-label=日记正文]","合成大字体日记：检查新布局仍保留完整正文和草稿。");
            fill("input[aria-label=日记标签输入]","合成长标签，界面验收");
            button("保存日记"); waitFor("!!document.querySelector('.diary-detail')");
            screenshotVisible("ui-polish-large-diary-detail");
            button("编辑日记");
            fill("textarea[aria-label=日记正文]","尚未保存的合成修改，不应因样式调整丢失。");
            InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
            waitFor("!!document.querySelector('[data-discard-confirmation]')");
            screenshotVisible("ui-polish-large-draft-confirmation");
            button("继续编辑");
            assertEquals("尚未保存的合成修改，不应因样式调整丢失。",js("return document.querySelector('textarea[aria-label=日记正文]').value;"));
            button("保存日记");waitFor("!!document.querySelector('.diary-detail')");
            assertTrue(database().getJSONArray("diaries").toString().contains("尚未保存的合成修改"));
        } finally {
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.getSettings().setTextZoom(100));
        }
    }
}
