package app.daylist.personal;
import static org.junit.Assert.*;
import android.app.*;
import android.content.*;
import android.os.*;
import android.service.notification.StatusBarNotification;
import org.json.*;
import org.junit.*;
import java.time.Instant;

public class WellnessFlowTest extends AppFlowTest {
    void enable(String label)throws Exception{click("button[aria-label='打开设置']");click("button[aria-label='"+label+"模块']");waitFor("document.querySelector('button[aria-label=\""+label+"模块\"]').getAttribute('aria-checked')==='true'");click(".sheet-header button");saved();page(label);}
    void choice(String label,String value)throws Exception{click("button[aria-label='"+label+"']");click("[role=option][data-value='"+value+"']");}
    @Test public void workoutLibraryRecordEditStatisticsAndUndo()throws Exception{
        enable("健身");button("记录训练");form();fill("input[name=title]","有氧加力量");fill("input[name=duration]","45");fill("input[aria-label='运动1名称']","慢跑");choice("运动1分类","有氧训练");fill("input[aria-label='运动1运动分钟']","20");fill("input[aria-label='运动1距离 km']","3");submit();saved();assertEquals(1,records("workouts").length());assertEquals(45,records("workouts").getJSONObject(0).getInt("durationMinutes"));
        button("环形图");waitFor("document.querySelector('.distribution-ring svg')!==null");screenshot("fitness-chart");click(".wellness-record");fill("input[name=title]","改名保留指标");submit();saved();assertEquals(3,records("workouts").getJSONObject(0).getJSONArray("exercises").getJSONObject(0).getInt("distanceKm"));undoLatestManual();waitFor("document.querySelector('.wellness-record').textContent.includes('有氧加力量')");assertEquals("有氧加力量",records("workouts").getJSONObject(0).getString("title"));
        js("[...document.querySelectorAll('main .segmented button')].find(b=>b.textContent.includes('我的运动')).click();return true;");fill("input[aria-label='搜索运动']","蛙泳");waitFor("document.querySelectorAll('.exercise-library .record-actions-content>button').length===1");click(".exercise-library .record-actions-content>button");form();assertEquals("蛙泳",js("return document.querySelector('input[aria-label=运动1名称]').value;"));screenshot("fitness-library-form");
    }
    @Test public void selectiveReviewOnlyIncludesTasksAndKeepsSavedScope()throws Exception{
        newTask("范围复盘样本");button("助手");button("复盘图");button("清空选择");assertEquals(Boolean.TRUE,js("return document.querySelector('.productivity-panel>.primary-button').disabled;"));js("[...document.querySelectorAll('.review-scope label')].find(l=>l.textContent.trim()==='任务').querySelector('input').click();return true;");button("生成可视化复盘");waitFor("document.querySelector('.review-image')!==null");String svg=js("return decodeURIComponent(document.querySelector('.review-image').src.split(',').slice(1).join(','));").toString();assertTrue(svg.contains("复盘范围：任务"));assertTrue(svg.contains("本期到期任务"));assertFalse(svg.contains("专注分类"));assertFalse(svg.contains("支出分类分布"));assertFalse(svg.contains("日程安排时间分布"));screenshot("review-task-only");
    }
}
