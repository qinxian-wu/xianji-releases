package app.daylist.personal;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Iterator;
import org.json.*;
import org.junit.Test;
import org.junit.Before;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;

/** Same-certificate instrumentation verifies the actual non-debuggable release, only on marked VM1. */
public class Maintenance061ReleaseTest extends Native046AcceptanceTest {
    @Override @Before public void launch() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.daylist.personal", context.getPackageName());
        assertEquals("isolated-vm1", InstrumentationRegistry.getArguments().getString("upgradeGuard"));
        assertTrue(new File(context.getFilesDir(), "upgrade-test-device").exists());
        preferences = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        scenario = ActivityScenario.launch(MainActivity.class);
        scenario.onActivity(a -> web = a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null");
    }
    private void save(String name, String value) throws Exception { Files.write(new File(context.getFilesDir(), name).toPath(), value.getBytes(StandardCharsets.UTF_8)); }
    private String read(String name) throws Exception { return new String(Files.readAllBytes(new File(context.getFilesDir(), name).toPath()), StandardCharsets.UTF_8); }
    private String keys() { return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys", Context.MODE_PRIVATE).getAll()).toString(); }
    private void hashFiles(File directory, String prefix, JSONObject result) throws Exception {
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File file : files) {
            String path = prefix + file.getName();
            if (file.isDirectory()) hashFiles(file, path + "/", result);
            else {
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file.toPath()));
                StringBuilder hex = new StringBuilder();
                for (byte b : digest) hex.append(String.format("%02x", b & 255));
                result.put(path, hex.toString());
            }
        }
    }
    private JSONObject documentHashes() throws Exception {
        JSONObject result = new JSONObject();
        hashFiles(new File(context.getFilesDir(), "documents"), "documents/", result);
        return result;
    }
    private void assertSame(JSONObject expected, JSONObject actual) throws Exception {
        assertEquals(expected.length(), actual.length());
        Iterator<String> names = expected.keys();
        while (names.hasNext()) { String name = names.next(); assertEquals(name, expected.get(name), actual.get(name)); }
    }
    @Test public void captureReleased060() throws Exception {
        assertEquals("0.6.0", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertTrue(records("tasks").length() > 0);
        assertTrue(chatHistory().length() > 0);
        assertFalse(keys().equals("{}"));
        save("public061-before.json", new JSONObject(preferences.getAll()).toString());
        save("public061-keys.json", keys());
        save("public061-documents.json", documentHashes().toString());
        screenshot("public061-original060");
    }
    @Test public void verifyReleaseUpgradeAndNativeWrite() throws Exception {
        assertEquals("0.6.1", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        JSONObject before = new JSONObject(read("public061-before.json"));
        Iterator<String> fields = before.keys();
        while (fields.hasNext()) {
            String field = fields.next();
            if (!field.equals("daylist.dataAppVersion") && !field.equals("daylist.recovery.v1"))
                assertEquals(field, before.get(field), preferences.getAll().get(field));
        }
        assertEquals(read("public061-keys.json"), keys());
        assertSame(new JSONObject(read("public061-documents.json")), documentHashes());
        JSONArray backups = new JSONArray(preferences.getString("daylist.recovery.v1", "[]"));
        boolean backedUp = false;
        for (int i = 0; i < backups.length(); i++) {
            JSONObject row = backups.getJSONObject(i);
            if (row.getString("reason").equals("升级前备份") && read("recovery/" + row.getString("id") + ".json").equals(before.getString("daylist.database.v1"))) backedUp = true;
        }
        assertTrue(backedUp);
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        click(".sheet-header button"); saved();
        int count = records("tasks").length();
        newTask("公开发布包：保存与重启样本");
        assertEquals(count + 1, records("tasks").length());
        button("助手"); button("历史对话");
        waitFor("document.querySelectorAll('.conversation-select').length>=2");
        screenshot("public061-history-and-native-bridge");
        click(".conversation-sheet .sheet-header button"); closeChat();
        save("public061-after.json", new JSONObject(preferences.getAll()).toString());
    }
    @Test public void captureFinalReleaseState() throws Exception {
        assertEquals("0.6.1", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        save("public061-after.json", new JSONObject(preferences.getAll()).toString());
        save("public061-documents.json", documentHashes().toString());
    }
    @Test public void verifyReleaseReinstall() throws Exception {
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        assertSame(new JSONObject(read("public061-after.json")), new JSONObject(preferences.getAll()));
        assertEquals(read("public061-keys.json"), keys());
        assertSame(new JSONObject(read("public061-documents.json")), documentHashes());
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        screenshot("public061-reinstalled-key-preserved");
    }
    @Test public void publicFeedbackSaveAndRealExports() throws Exception {
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        int oldCount = issueStore().getJSONArray("records").length();
        String before = database().toString();
        // Substitute only remote HTTP responses. Storage and export plugins remain real.
        js("window.publicIssueFailure=true;const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options){if(plugin==='CapacitorHttp')return Promise.resolve(window.publicIssueFailure?{status:503,data:{error:{message:'synthetic public tester failure'}}}:{status:200,data:{choices:[{finish_reason:'stop',message:{content:'可以在助手里打开复盘图。'}}]}});const result=original.call(this,plugin,method,options);return plugin==='DocumentExport'?result.then(value=>{window.actualExport=value;return value;}):result;};return true;");
        button("助手");
        fill("textarea[aria-label='对助手说']", "公开版自动问题记录合成测试"); click("button[aria-label='发送给助手']");
        waitFor("!document.querySelector('.chat-progress') && document.querySelector('.issue-report-action')?.textContent.includes('已记录问题')");
        assertEquals(oldCount + 1, issueStore().getJSONArray("records").length());
        js("window.publicIssueFailure=false;return true;");
        fill("textarea[aria-label='对助手说']", "请说明复盘入口"); click("button[aria-label='发送给助手']");
        waitFor("!document.querySelector('.chat-progress') && document.querySelectorAll('.issue-report-action').length>=2");
        js("[...document.querySelectorAll('.issue-report-action')].pop().click();return true;");
        waitFor("[...document.querySelectorAll('.issue-report-action')].pop().textContent.includes('已记录问题')");
        assertEquals(oldCount + 2, issueStore().getJSONArray("records").length());
        closeChat(); click("button[aria-label='打开设置']"); click(".issue-settings>summary");
        fill("input[aria-label='测试人员昵称']", "公开试用合成测试员");
        click(".issue-item:first-of-type>summary");
        fill(".issue-item:first-of-type textarea[aria-label='问题补充说明']", "公开包也保留保存与导出反馈能力");
        button("保存全部更改");
        waitFor("document.querySelector('.issue-settings').dataset.unsavedFeedback==='false'");
        assertEquals("公开试用合成测试员", issueStore().getString("testerName"));
        for (String format : new String[]{"json", "txt"}) {
            js("window.actualExport=null;return true;");
            button(format.equals("json") ? "导出 JSON" : "导出汇总（文本）");
            saveNative("xianji-public061-feedback-" + System.currentTimeMillis() + "." + format);
            waitFor("window.actualExport?.saved===true");
            android.net.Uri uri = android.net.Uri.parse(js("return window.actualExport.uri;").toString());
            String content;
            try (InputStream input = context.getContentResolver().openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                assertNotNull(input); byte[] buffer = new byte[8192]; int size;
                while ((size = input.read(buffer)) != -1) output.write(buffer, 0, size);
                content = new String(output.toByteArray(), StandardCharsets.UTF_8);
            }
            assertTrue(content.contains("公开试用合成测试员"));
            assertTrue(content.contains("公开包也保留保存与导出反馈能力"));
            assertTrue(content.contains("公开版自动问题记录合成测试"));
            assertTrue(content.contains("请说明复盘入口"));
            assertFalse(content.contains("upgrade-synthetic-secret"));
            if (format.equals("json")) assertEquals(oldCount + 2, new JSONObject(content).getJSONArray("records").length());
            // Only the document created above for this test is removed.
            assertTrue(android.provider.DocumentsContract.deleteDocument(context.getContentResolver(), uri));
        }
        assertEquals(before, database().toString());
        screenshot("public061-feedback-saved-and-exported");
    }

}
