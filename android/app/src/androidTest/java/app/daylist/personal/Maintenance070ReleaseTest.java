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

/** Actual 0.6.1 -> 0.7.0 release upgrade. Inherits the marked-VM1 guard and never clears data. */
public class Maintenance070ReleaseTest extends Maintenance061ReleaseTest {
    private void save070(String name, String value) throws Exception {
        Files.write(new File(context.getFilesDir(), "acceptance070-" + name).toPath(), value.getBytes(StandardCharsets.UTF_8));
    }
    private String read070(String name) throws Exception {
        return new String(Files.readAllBytes(new File(context.getFilesDir(), "acceptance070-" + name).toPath()), StandardCharsets.UTF_8);
    }
    private String keys070() {
        return new JSONObject(context.getSharedPreferences("XianjiEncryptedKeys", Context.MODE_PRIVATE).getAll()).toString();
    }
    private String digest(File file) throws Exception {
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file.toPath()))) hex.append(String.format("%02x", b & 255));
        return hex.toString();
    }
    private void hashDocuments(File directory, String prefix, JSONObject result) throws Exception {
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.isDirectory()) hashDocuments(file, prefix + file.getName() + "/", result);
            else result.put(prefix + file.getName(), digest(file));
        }
    }
    private JSONObject hashes070() throws Exception {
        JSONObject result = new JSONObject();
        hashDocuments(new File(context.getFilesDir(), "documents"), "documents/", result);
        JSONObject config = new JSONObject(preferences.getString("daylist.focus.config.v1", "{}"));
        String custom = config.optString("customImage", "");
        assertTrue(custom.startsWith("focus-background-"));
        File image = new File(context.getFilesDir(), custom);
        assertTrue(image.isFile());
        result.put(custom, digest(image));
        return result;
    }
    private void same070(JSONObject before, JSONObject after) throws Exception {
        assertEquals(before.length(), after.length());
        for (Iterator<String> names = before.keys(); names.hasNext();) {
            String name = names.next(); assertEquals(name, before.get(name), after.get(name));
        }
    }
    private void keyIsReadable() throws Exception {
        click("button[aria-label='打开设置']");
        waitFor("document.querySelector('input[type=password]').value==='upgrade-synthetic-secret'");
        click(".sheet-header button"); saved();
    }
    @Test public void seedAndCaptureReleased061() throws Exception {
        assertEquals("0.6.1", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        assertTrue(records("tasks").length() > 0);
        assertTrue(chatHistory().length() > 0);
        assertTrue(issueStore().getJSONArray("records").length() > 0);
        keyIsReadable();
        newTask("0.6.1 至 0.7.0 覆盖升级合成样本");
        click("button[aria-label='打开设置']");
        if (!Boolean.TRUE.equals(js("return document.querySelector('button[aria-label=专注模块]').getAttribute('aria-checked')==='true';"))) {
            click("button[aria-label='专注模块']");
            waitFor("document.querySelector('button[aria-label=专注模块]').getAttribute('aria-checked')==='true' && !document.querySelector('button[aria-label=专注模块]').disabled");
        }
        click(".sheet-header button"); saved(); page("专注"); button("偏好");
        // Synthetic image input; native storage is real. System picker is covered separately.
        js("const c=document.createElement('canvas');c.width=600;c.height=800;c.getContext('2d').fillRect(0,0,600,800);c.toBlob(b=>{const d=new DataTransfer();d.items.add(new File([b],'upgrade070.png',{type:'image/png'}));const i=document.querySelector('input[aria-label=选择专注背景图片]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));},'image/png');return true;");
        waitFor("document.querySelector('.focus-options').textContent.includes('我的图片')");
        JSONObject config = new JSONObject(preferences.getString("daylist.focus.config.v1", "{}"));
        assertFalse(config.has("keepScreenOn"));
        save070("before.json", new JSONObject(preferences.getAll()).toString());
        save070("keys.json", keys070());
        save070("files.json", hashes070().toString());
        screenshot("upgrade070-original061");
    }
    @Test public void verify070UpgradeAndDefault() throws Exception {
        assertEquals("0.7.0", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        JSONObject before = new JSONObject(read070("before.json"));
        for (Iterator<String> names = before.keys(); names.hasNext();) {
            String name = names.next();
            if (!name.equals("daylist.dataAppVersion") && !name.equals("daylist.recovery.v1")) assertEquals(name, before.get(name), preferences.getAll().get(name));
        }
        assertEquals(read070("keys.json"), keys070());
        same070(new JSONObject(read070("files.json")), hashes070());
        JSONArray backups = new JSONArray(preferences.getString("daylist.recovery.v1", "[]"));
        boolean found = false;
        for (int i = 0; i < backups.length(); i++) {
            JSONObject row = backups.getJSONObject(i);
            File file = new File(context.getFilesDir(), "recovery/" + row.getString("id") + ".json");
            if (row.getString("reason").equals("升级前备份") && new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8).equals(before.getString("daylist.database.v1"))) found = true;
        }
        assertTrue("Exact pre-upgrade business snapshot", found);
        keyIsReadable(); page("专注"); button("偏好");
        waitFor("document.querySelector('input[aria-label=沉浸时保持屏幕常亮]').checked");
        JSONObject oldConfig = new JSONObject(before.getString("daylist.focus.config.v1"));
        click("input[aria-label=沉浸时保持屏幕常亮]");
        waitFor("!document.querySelector('input[aria-label=沉浸时保持屏幕常亮]').checked");
        click("input[aria-label=沉浸时保持屏幕常亮]");
        waitFor("document.querySelector('input[aria-label=沉浸时保持屏幕常亮]').checked");
        JSONObject newConfig = new JSONObject(preferences.getString("daylist.focus.config.v1", "{}"));
        assertTrue(newConfig.getBoolean("keepScreenOn")); newConfig.remove("keepScreenOn"); same070(oldConfig, newConfig);
        button("计时"); button("沉浸时钟");
        waitFor("document.querySelector('.focus-stage').style.backgroundImage.includes('data:image/jpeg')");
        screenshot("upgrade070-custom-background-preserved");
        click("button[aria-label=退出沉浸时钟]"); saved();
        save070("after.json", new JSONObject(preferences.getAll()).toString());
    }
    @Test public void verify070Reinstall() throws Exception {
        assertEquals("0.7.0", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        assertEquals(0, context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE);
        same070(new JSONObject(read070("after.json")), new JSONObject(preferences.getAll()));
        assertEquals(read070("keys.json"), keys070());
        same070(new JSONObject(read070("files.json")), hashes070());
        keyIsReadable(); screenshot("upgrade070-reinstall");
    }
}
