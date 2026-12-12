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
}
