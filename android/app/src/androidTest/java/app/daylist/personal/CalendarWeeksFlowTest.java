package app.daylist.personal;

import static org.junit.Assert.*;
import java.time.LocalDate;
import org.junit.Test;

/** Timetable and original daily-list navigation on the isolated test application. */
public class CalendarWeeksFlowTest extends AppFlowTest {
    @Test public void defaultWeekGridAddsOpensAndKeepsNightInList() throws Exception {
        page("日程");
        waitFor("document.querySelector('.calendar-modes [aria-pressed=true]')?.textContent==='日程表'");
        assertEquals(7, ((Number)js("return document.querySelectorAll('.timetable-column').length;")).intValue());
        assertEquals(98, ((Number)js("return document.querySelectorAll('.timetable-cell').length;")).intValue());
        assertEquals("09:00/23:00", js("const ticks=document.querySelectorAll('.timetable-axis span');return ticks[0].innerText+'/'+ticks[ticks.length-1].innerText;"));
        String column = ".timetable-column[data-day='"+today+"']";
        click(column+" .timetable-cell:first-child");form();
        assertEquals(today+"T09:00", js("return document.querySelector('[name=start]').value;"));
        assertEquals(today+"T10:00", js("return document.querySelector('[name=end]').value;"));
        assertEquals(0,records("events").length());
        fill("input[name=title]","晨间阅读");fill("input[name=start]",today+"T09:30");submit();saved();
        waitFor("document.querySelector('.timetable-block')?.innerText.includes('晨间阅读')");
        assertEquals(Boolean.TRUE, js("const a=document.querySelector('.timetable-column.is-today'), b=a.querySelector('.timetable-block').getBoundingClientRect(), h=a.getBoundingClientRect().height/14;return Math.abs(b.height-h/2)<1 && Math.abs(b.top-a.getBoundingClientRect().top-h/2)<1 && document.documentElement.scrollWidth<=innerWidth+1;"));
        click(column+" .timetable-cell:first-child");
        waitFor("document.querySelector('.timetable-details')?.innerText.includes('09:30 – 10:00')");
        click(".timetable-details button[data-tone]");form();
        fill("input[name=title]","阅读笔记");submit();saved();
        waitFor("document.querySelector('.timetable-block')?.textContent.includes('阅读笔记')");
        click("[aria-label=下一周]");waitFor("!document.querySelector('.timetable-block')");
        click("[aria-label=回到本周]");waitFor("!!document.querySelector('.timetable-block')");
        click(column+" .timetable-cell:nth-child(14)");form();
        assertEquals(today+"T22:00",js("return document.querySelector('[name=start]').value;"));
        assertEquals(today+"T23:00",js("return document.querySelector('[name=end]').value;"));
        fill("input[name=title]","深夜安排");fill("input[name=start]",today+"T23:00");fill("input[name=end]",today+"T23:30");submit();saved();
        waitFor("document.querySelectorAll('.event-row').length===2");
        page("今天");page("日程");
        waitFor("document.querySelectorAll('.timetable-block').length===1");
        assertEquals("阅读笔记",js("return document.querySelector('.timetable-block strong').textContent;"));
        screenshotVisible("default-week-grid");
        click(".timetable-head [aria-current=date]");
        waitFor("document.querySelectorAll('.event-row').length===2");
        assertEquals(2,records("events").length());
    }

    @Test public void twoWeeksStayVisibleWhilePlanningNextWeek()throws Exception{
        page("日程");button("列表");LocalDate current=LocalDate.now(),monday=current.minusDays(current.getDayOfWeek().getValue()-1);String next=monday.plusDays(7).toString();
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
