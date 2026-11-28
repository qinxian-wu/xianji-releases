package app.daylist.personal;

import static org.junit.Assert.*;
import java.time.LocalDate;
import org.junit.Test;

/** Two-week navigation regression, written but pending this batch's test confirmation. */
public class CalendarWeeksFlowTest extends AppFlowTest {
    @Test public void twoWeeksStayVisibleWhilePlanningNextWeek()throws Exception{
        page("日程");LocalDate current=LocalDate.now(),monday=current.minusDays(current.getDayOfWeek().getValue()-1);String next=monday.plusDays(7).toString();
        assertEquals(2,((Number)js("return document.querySelectorAll('.calendar-week-row').length;")).intValue());
        assertEquals(14,((Number)js("return document.querySelectorAll('.week-strip button').length;")).intValue());
        assertEquals(monday.toString(),js("return document.querySelector('.calendar-week-row').dataset.weekStart;"));
        assertEquals("本周",js("return document.querySelector('.calendar-week-heading strong').textContent;"));
        assertEquals("下周",js("return document.querySelectorAll('.calendar-week-heading strong')[1].textContent;"));
        click(".week-strip button[data-day='"+next+"']");waitFor("document.querySelector('.calendar-toolbar input').value==='"+next+"'");
        assertEquals(monday.toString(),js("return document.querySelector('.calendar-week-row').dataset.weekStart;"));
        assertEquals(1,((Number)js("return document.querySelectorAll('.week-strip button[aria-pressed=true]').length;")).intValue());
        button("添加日程");form();assertTrue(js("return document.querySelector('input[name=start]').value;").toString().startsWith(next));
        fill("input[name=title]","下周跨日规划样本");fill("input[name=start]",next+"T23:00");fill("input[name=end]",monday.plusDays(8)+"T01:00");submit();saved();
        waitFor("document.querySelector(\".week-strip button[data-day='"+next+"'] .has-events\")!==null");
        assertEquals(Boolean.TRUE,js("return !!document.querySelector(\".week-strip button[data-day='"+monday.plusDays(8)+"'] .has-events\");"));
        click("button[aria-label='下一周']");waitFor("document.querySelector('.calendar-week-row').dataset.weekStart==='"+next+"'");
        click("button[aria-label='上一周']");waitFor("document.querySelector('.calendar-week-row').dataset.weekStart==='"+monday+"'");
        // Date input and external selection must reveal distant dates while retaining two rows.
        fill("input[aria-label='选择日程日期']","2040-06-01");waitFor("document.querySelector('.calendar-toolbar input').value==='2040-06-01'");
        fill("input[aria-label='选择日程日期']","2026-12-31");waitFor("document.querySelector('.calendar-week-row').dataset.weekStart==='2026-12-28'");
        click(".week-strip button[data-day='2027-01-04']");assertEquals("2026-12-28",js("return document.querySelector('.calendar-week-row').dataset.weekStart;"));
        assertTrue(js("return document.querySelector('.calendar-week-heading').textContent;").toString().contains("2027.01.03"));
        fill("input[aria-label='选择日程日期']","2028-02-29");waitFor("document.querySelector('.week-strip button[data-day=\"2028-02-29\"]')?.getAttribute('aria-pressed')==='true'");
        button("回到今天");waitFor("document.querySelector('.calendar-week-row').dataset.weekStart==='"+monday+"' && document.querySelector('.calendar-toolbar input').value==='"+today+"'");
        assertEquals(1,records("events").length());screenshot("calendar-current-and-next-week");
    }
}
