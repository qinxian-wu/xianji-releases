package app.daylist.personal;
import static org.junit.Assert.*;
import android.media.MediaPlayer;
import org.junit.Test;

/** Source-only scenarios for the next authorized collective acceptance. */
public class RefinementFlowTest extends WellnessFlowTest {
    @Test public void quietTaskActionsConfirmBeforeDeleteAndUndoInHistory() throws Exception {
        newTask("操作入口样本");assertEquals(Boolean.TRUE,js("return !document.querySelector('.toast');"));
        click("button[aria-label='更多操作：操作入口样本']");button("删除");assertEquals(1,records("tasks").length());
        button("保留这条记录");click(".sheet-header button");assertEquals(1,records("tasks").length());
        click("button[aria-label='更多操作：操作入口样本']");button("删除");button("确认删除");saved();
        assertEquals(0,records("tasks").length());assertEquals(Boolean.TRUE,js("return !document.querySelector('.toast');"));
        undoLatestManual();assertEquals(1,records("tasks").length());
    }
    @Test public void personalExerciseCatalogCustomEditRemovalDoesNotCreateWorkout() throws Exception {
        enable("健身");js("[...document.querySelectorAll('main .segmented button')].find(b=>b.textContent.includes('我的运动')).click();return true;");
        assertEquals(20,((Number)js("return document.querySelectorAll('main .exercise-library .record-actions-wrap').length;")).intValue());button("添加运动");button("自定义一个运动");
        fill("input[name=name]","自定义拉伸");fill("input[name=bodyPart]","放松");button("保存运动");saved();assertEquals(21,records("exerciseCatalog").length());
        click("button[aria-label='更多操作：自定义拉伸']");button("编辑");fill("input[name=name]","晚间拉伸");button("保存运动");saved();
        click("button[aria-label='更多操作：晚间拉伸']");button("移出我的运动");assertEquals(21,records("exerciseCatalog").length());button("确认移出我的运动");saved();
        assertEquals(20,records("exerciseCatalog").length());assertEquals(0,records("workouts").length());
    }
    @Test public void immersiveChangesMusicBackgroundAndPreservesTimer() throws Exception {
        enable("专注");focus("沉浸控制样本","25");button("沉浸时钟");button("背景音乐");
        click(".focus-stage-panel .focus-track-list button:nth-child(3)");button("播放音乐");
        waitFor("document.querySelector('.focus-stage-panel .focus-audio-controls>button').textContent.includes('停止音乐')");
        click(".focus-stage-panel .focus-track-list button:nth-child(4)");
        waitFor("document.querySelector('.focus-stage-panel .focus-track-list button:nth-child(4)').getAttribute('aria-pressed')==='true'");
        assertEquals("perspective",new org.json.JSONObject(preferences.getString("daylist.focus.config.v1","{}")).getString("music"));
        click("button[aria-label=收起专注选项]");button("更换背景");click(".focus-stage-panel button[aria-label=背景林间]");
        waitFor("document.querySelector('.focus-stage').style.backgroundImage.includes('forest.jpg')");click("button[aria-label=收起专注选项]");
        screenshot("immersive-refinement");click(".focus-stage .focus-primary-control");
        waitFor("document.querySelector('.focus-stage-header').textContent.includes('休息一下')");
        click("button[aria-label=退出沉浸时钟]");saved();assertEquals("paused",records("focusSessions").getJSONObject(0).getString("status"));
        button("继续");button("提前结束");assertEquals(1,records("focusSessions").length());
    }
    @Test public void allThreeMusicFilesAreFullLengthRecordings() {
        for(int id:new int[]{R.raw.focus_meditation,R.raw.focus_dream,R.raw.focus_perspective}){
            MediaPlayer player=MediaPlayer.create(context,id);assertNotNull(player);
            try { assertTrue("Each recording must exceed three minutes",player.getDuration()>180000); }
            finally { player.release(); }
        }
    }
}
