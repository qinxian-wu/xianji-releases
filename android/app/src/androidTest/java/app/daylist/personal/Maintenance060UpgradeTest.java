package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import org.json.*;
import org.junit.Test;

/**
 * 0.5.0 → redesign over-the-top install on the marked VM1 only (see MaintenanceUpgradeTest).
 * capture runs on the released 0.5.0 APK; verify / reinstall on the new APK.
 * Chat and issue reports migrate to verified documents. The chat archive: 'daylist.chatHistory.v1' moves to
 * files/documents/chat with a verbatim legacy copy; every other preference must be identical.
 */
public class Maintenance060UpgradeTest extends UpgradeFlowTest {
    private void save(String n, String v) throws Exception { Files.write(new File(context.getFilesDir(), n).toPath(), v.getBytes(StandardCharsets.UTF_8)); }
    private String read(String n) throws Exception { return new String(Files.readAllBytes(new File(context.getFilesDir(), n).toPath()), StandardCharsets.UTF_8); }
    private String keys() { return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys", Context.MODE_PRIVATE).getAll()).toString(); }
    @SuppressWarnings("deprecation")
    private long versionCode() throws Exception { return context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionCode; }

    @Test public void seedReleased050ThroughUi() throws Exception {
        assertEquals("0.5.0", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        // Reuse the marked VM1 synthetic installation; append fixtures without clearing old records.
        if (!records("tasks").toString().contains("旧版任务：升级后保留")) newTask("旧版任务：升级后保留");
        if (!records("transactions").toString().contains("旧版消费")) newTransaction("旧版消费", "18.39", false);
        if (!records("transactions").toString().contains("旧版收入")) newTransaction("旧版收入", "1234.56", true);
        if (!records("events").toString().contains("旧版关联日程")) {
        page("日程"); button("添加日程"); form();
        fill("input[name=title]", "旧版关联日程");
        fill("select[name=taskId]", records("tasks").getJSONObject(0).getString("id"));
        submit(); saved();
        }
        if (!database().has("tutoring") || tutoring().getJSONArray("payments").length() == 0) {
            startTutoringAssistant(); tutoringChat("建立课程档案并完成首次辅导", false);
            tutoringChat("收到课程费用100元", false); closeChat();
        }
        click("button[aria-label='打开设置']");
        for (String label : new String[]{"健身", "专注"}) {
            if (!Boolean.TRUE.equals(js("return document.querySelector('button[aria-label=\""+label+"模块\"]').getAttribute('aria-checked')==='true';")))
                click("button[aria-label='" + label + "模块']");
            waitFor("document.querySelector('button[aria-label=\"" + label + "模块\"]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=\"" + label + "模块\"]').disabled");
        }
        choose("外观模式", "dark");
        fill("input[type=password]", "upgrade-synthetic-secret");
        if (!Boolean.TRUE.equals(js("return document.querySelector('.checkbox-setting input').checked;"))) click(".checkbox-setting input");
        button("保存设置"); saved();
        if (!records("workouts").toString().contains("旧版慢跑")) {
        page("健身"); button("记录训练"); form(); fill("input[name=title]", "旧版慢跑");
        fill("input[aria-label='运动1名称']", "慢跑"); fill("input[name=duration]", "30"); submit(); saved();
        }
        page("专注"); click("main .add-inline"); form(); fill("input[name=title]", "旧版刷题"); submit(); saved();
        button("提前结束");
        button("常用"); button("新建常用计时"); form(); fill("input[name=title]", "旧版常用计时"); submit(); saved();
        assertTrue(records("workouts").length() > 0);
        assertTrue(records("focusSessions").length() > 0);
        assertTrue(tutoring().getJSONArray("payments").length() > 0);
        // Old feedback format, including tester and a manual note, is migrated verbatim.
        JSONObject user = new JSONObject().put("id", "upgrade-feedback-user").put("at", "2026-10-11T02:00:00.000Z").put("text", "升级样本问题");
        JSONObject reply = new JSONObject().put("id", "upgrade-feedback-reply").put("at", "2026-10-11T02:00:01.000Z").put("text", "升级样本答复").put("role", "assistant");
        JSONObject report = new JSONObject().put("id", "upgrade-feedback").put("sessionId", "upgrade-feedback-session").put("recordedAt", "2026-10-11T02:00:02.000Z").put("appVersion", "0.5.0").put("platform", "android").put("kind", "manual").put("provider", "deepseek").put("model", "deepseek-flash").put("user", user).put("assistant", reply).put("savedOperations", 0).put("note", "保存的补充说明");
        JSONObject issues = new JSONObject().put("schemaVersion", 1).put("collectionId", "upgrade-feedback-store").put("testerName", "合成升级测试").put("records", new JSONArray().put(report));
        assertTrue(preferences.edit().putString("daylist.issueReports.v1", issues.toString()).commit());
        assertTrue("Encrypted key must actually exist", !keys().equals("{}"));
        screenshot("upgrade060-seeded-original050");
    }

    @Test public void captureReleased050() throws Exception {
        assertEquals("0.5.0", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        newTask("0.5.0至新版覆盖升级样本");
        // A synthetic two-conversation archive in the 0.5.0 format, next to whatever the fixture already holds.
        JSONObject config = new JSONObject().put("provider", "deepseek").put("model", "deepseek-flash");
        JSONArray history = new JSONArray(preferences.getString("daylist.chatHistory.v1", "[]"));
        history.put(new JSONObject().put("id", "upgrade-060-a").put("sessionId", "upgrade-060-s1").put("at", "2026-10-11T02:00:00.000Z").put("config", config).put("role", "user").put("text", "升级前的会话一"));
        history.put(new JSONObject().put("id", "upgrade-060-b").put("sessionId", "upgrade-060-s2").put("at", "2026-10-11T03:00:00.000Z").put("config", config).put("role", "user").put("text", "升级前的会话二"));
        assertTrue(preferences.edit().putString("daylist.chatHistory.v1", history.toString()).commit());
        save("maintenance060-before.json", new JSONObject(preferences.getAll()).toString());
        save("maintenance060-keys.json", keys());
        screenshot("upgrade060-original050");
    }

    @Test public void verifyUpgradeMigratesChatAndKeepsEverythingElse() throws Exception {
        assertTrue("New build must have a higher versionCode", versionCode() > 15);
        JSONObject before = new JSONObject(read("maintenance060-before.json"));
        Iterator<String> fields = before.keys();
        while (fields.hasNext()) {
            String field = fields.next();
            if (!field.equals("daylist.dataAppVersion") && !field.equals("daylist.recovery.v1") && !field.equals("daylist.chatHistory.v1") && !field.equals("daylist.issueReports.v1"))
                assertEquals(field, before.get(field), preferences.getAll().get(field));
        }
        assertEquals(read("maintenance060-keys.json"), keys());
        // Chat: migrated, verbatim legacy copy kept, nothing lost.
        assertNull(preferences.getString("daylist.chatHistory.v1", null));
        assertEquals("2", preferences.getString("daylist.chatStore.version", ""));
        String legacy = before.getString("daylist.chatHistory.v1");
        assertEquals(legacy, read("documents/chat/legacy-v1.json"));
        JSONArray old = new JSONArray(legacy), now = chatHistory();
        assertEquals(old.length(), now.length());
        for (int i = 0; i < old.length(); i++) {
            String id = old.getJSONObject(i).getString("id");
            boolean found = false;
            for (int j = 0; j < now.length(); j++) if (now.getJSONObject(j).getString("id").equals(id) && now.getJSONObject(j).getString("text").equals(old.getJSONObject(i).getString("text"))) found = true;
            assertTrue("Missing chat entry " + id, found);
        }
        if (before.has("daylist.issueReports.v1")) {
            click("button[aria-label='打开设置']");
            waitFor("document.querySelector('.issue-settings')!==null && !document.querySelector('.issue-settings').textContent.includes('读取中')");
            assertNull(preferences.getString("daylist.issueReports.v1", null));
            assertEquals(before.getString("daylist.issueReports.v1"), read("documents/issues/legacy-v1.json"));
            assertEquals(new JSONObject(before.getString("daylist.issueReports.v1")).getJSONArray("records").toString(), issueStore().getJSONArray("records").toString());
            click(".sheet-header button"); saved();
        }
        // Pre-upgrade snapshot exists and is kept in the pinned bucket.
        JSONArray backups = new JSONArray(preferences.getString("daylist.recovery.v1", "[]"));
        boolean found = false;
        for (int i = 0; i < backups.length(); i++) {
            JSONObject b = backups.getJSONObject(i);
            if (b.getString("reason").equals("升级前备份") && read("recovery/" + b.getString("id") + ".json").equals(before.getString("daylist.database.v1"))) found = true;
        }
        assertTrue(found);
        JSONObject afterDb = database(), beforeDb = new JSONObject(before.getString("daylist.database.v1"));
        for (String table : new String[]{"tasks", "events", "transactions", "tutoring", "categoryCatalog", "workouts", "exerciseCatalog", "focusSessions", "focusTemplates", "focusCategories"})
            assertEquals(table, beforeDb.opt(table) == null ? null : beforeDb.get(table).toString(), afterDb.opt(table) == null ? null : afterDb.get(table).toString());
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        click(".sheet-header button"); saved();
        button("助手"); waitFor("document.querySelector('.chat-sheet')!==null");
        button("历史对话");
        waitFor("[...document.querySelectorAll('.conversation-select strong')].some(e=>e.textContent==='升级前的会话二')");
        js("[...document.querySelectorAll('.conversation-select')].find(e=>e.querySelector('strong').textContent==='升级前的会话二').click();return true;");
        waitFor("!document.querySelector('.conversation-sheet') && document.querySelector('.chat-entry.user').textContent.includes('升级前的会话二')");
        closeChat();
        screenshot("upgrade060-migrated-history-and-records");
        save("maintenance060-after.json", new JSONObject(preferences.getAll()).toString());
    }

    @Test public void verifyReinstallKeepsState() throws Exception {
        assertEquals(read("maintenance060-after.json"), new JSONObject(preferences.getAll()).toString());
        assertEquals(read("maintenance060-keys.json"), keys());
        assertEquals("2", preferences.getString("daylist.chatStore.version", ""));
        assertTrue(chatHistory().length() >= 2);
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        screenshot("upgrade060-reinstall");
    }
}
