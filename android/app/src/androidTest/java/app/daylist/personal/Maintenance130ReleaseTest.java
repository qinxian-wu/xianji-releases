package app.daylist.personal;

import static org.junit.Assert.*;
import java.io.File;
import org.json.JSONObject;
import org.junit.Test;

/** Only the existing guarded synthetic installation. Never replaces its database. */
public class Maintenance130ReleaseTest extends Maintenance120ReleaseTest {
    @Override protected File captureFile(String name) {
        return new File(context.getFilesDir(), "upgrade130-"+name+".json");
    }

    @Test public void captureExisting120() throws Exception {
        checkVersion("0.12.0",24);
        assertTrue(records("tasks").toString().contains("升级合成"));
        assertTrue(records("diaries").toString().contains("升级合成碎片整理 0.12.0"));
        assertTrue(new JSONObject(keys()).has("deepseek"));
        keyReadable();
        capture("before");
    }

    private void openWeek() throws Exception {
        page("日程");
        waitFor("document.querySelector('.calendar-modes [aria-pressed=true]')?.textContent==='日程表'");
        assertEquals(98, ((Number)js("return document.querySelectorAll('.timetable-cell').length;")).intValue());
        assertEquals(today, js("return document.querySelector('.timetable-column.is-today').dataset.day;"));
    }

    @Test public void verify130UpgradeAndCalendar() throws Exception {
        checkVersion("0.13.0",25);
        compareSnapshot("before",true);
        openWeek();
        click(".timetable-head [aria-current=date]");
        waitFor("document.querySelector('.calendar-toolbar input')?.value==='"+today+"'");
        button("日程表");
        waitFor("document.querySelectorAll('.timetable-column').length===7");
        capture("after");
    }

    @Test public void verify130Reinstall() throws Exception {
        checkVersion("0.13.0",25);
        compareSnapshot("after",false);
        openWeek();
    }
}
