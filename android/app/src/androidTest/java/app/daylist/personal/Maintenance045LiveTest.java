package app.daylist.personal;
import static org.junit.Assert.*;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import org.json.*;
import org.junit.Test;

/** Explicitly invoked only with the authorized key, consumed once from the isolated test sandbox. */
public class Maintenance045LiveTest extends AppFlowTest {
    private void send(String text,int count)throws Exception{fill("textarea[aria-label='对助手说']",text);click("button[aria-label='发送给助手']");waitForLive("!document.querySelector('.chat-progress') && document.querySelectorAll('.chat-entry.assistant,.chat-entry.error').length==="+count);assertEquals(0,((Number)js("return document.querySelectorAll('.chat-entry.error').length;")).intValue());}
    @Test public void liveDeepSeekCreateHistoricalHoursPaymentAndSourceRename()throws Exception{
        File file=new File(context.getFilesDir(),"live-api-key");assertTrue(file.exists());String key;try{key=new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8).trim();}finally{Files.deleteIfExists(file.toPath());}
        enableTutoring();click("button[aria-label='打开设置']");choose("模型服务","deepseek");choose("选择模型","deepseek-flash");fill("input[type=password]",key);button("保存设置");saved();button("助手");
        send("直接建立一份保研辅导档案：学生测试青禾，档案名称合成深蓝辅导，来源研学长，按小时收费，每小时200元，计划每周复习。",1);assertEquals(1,tutoring().getJSONArray("projects").length());
        send("确认了。继续在刚才那个档案下补录昨天已完成的课程，事项叫合成历史课时，实际150分钟，按200元每小时应收500元。具体几点不记得，只记录日期和实际分钟，不猜起止时间。500元今天已经全额到账，登记收款。",2);
        JSONArray sessions=tutoring().getJSONArray("sessions");assertEquals(1,sessions.length());JSONObject session=sessions.getJSONObject(0);assertEquals("done",session.getString("status"));assertEquals(150,session.getInt("actualMinutes"));assertTrue(session.isNull("start"));assertTrue(session.isNull("end"));assertEquals(java.time.LocalDate.now().minusDays(1).toString(),session.getString("due"));assertEquals(50000,session.getInt("expectedCents"));assertEquals(1,tutoring().getJSONArray("payments").length());assertEquals(1,records("transactions").length());assertEquals(50000,records("transactions").getJSONObject(0).getInt("amountCents"));
        String before=database().toString();send("只查询刚才档案的已完成课时、已到账和待收金额，不要修改任何记录。",3);assertEquals(before,database().toString());
        send("把接单来源研学长改名为合成研学来源，同步现有档案的来源，保留课时和收款。",4);assertEquals("合成研学来源",tutoring().getJSONArray("projects").getJSONObject(0).getString("organization"));assertEquals(sessions.toString(),tutoring().getJSONArray("sessions").toString());assertEquals(1,records("transactions").length());screenshot("live045-execution-receipts");
        String history=chatHistoryText();assertFalse(history.contains(key));Files.write(new File(context.getExternalFilesDir(null),"live045-conversation.json").toPath(),history.getBytes(StandardCharsets.UTF_8));
    }
}
