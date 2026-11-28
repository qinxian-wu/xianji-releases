package app.daylist.personal;

import static org.junit.Assert.*;
import android.os.SystemClock;
import android.view.WindowManager;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.test.platform.app.InstrumentationRegistry;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import org.json.JSONArray;
import org.junit.Test;

/**
 * 0.7.0 completion of the Claude redesign: true full-screen immersive clock (status and
 * navigation bars hidden, screen kept awake only while a session runs), Today 「此刻」 card,
 * fitness category chips and grouped lists, and the folded per-item undo under a reply.
 * Written for the next authorized acceptance; not yet run.
 */
public class Completion070FlowTest extends WellnessFlowTest {
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");

    private void back() throws Exception {
        InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("input keyevent 4").close();
        SystemClock.sleep(350);
    }

    /** status bar visible, navigation bar visible, FLAG_KEEP_SCREEN_ON, MainActivity immersive flag. */
    private boolean[] chrome() {
        boolean[] state = new boolean[4];
        scenario.onActivity(activity -> {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
            state[0] = insets != null && insets.isVisible(WindowInsetsCompat.Type.statusBars());
            state[1] = insets != null && insets.isVisible(WindowInsetsCompat.Type.navigationBars());
            state[2] = (activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0;
            state[3] = activity.isFocusImmersive();
        });
        return state;
    }

    private void waitChrome(boolean immersive, boolean awake) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 6000;
        boolean[] s;
        do {
            s = chrome();
            // Some emulators have no navigation bar at all, so only "hidden" is asserted for it.
            boolean bars = immersive ? !s[0] && !s[1] : s[0];
            if (bars && s[2] == awake && s[3] == immersive) return;
            SystemClock.sleep(150);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("System chrome: status=" + s[0] + " nav=" + s[1] + " keepAwake=" + s[2] + " immersive=" + s[3]);
    }

    @Test public void immersiveHidesSystemBarsAndKeepsScreenAwakeOnlyWhileRunning() throws Exception {
        enable("专注");
        waitChrome(false, false);
        focus("全屏样本", "25");
        button("沉浸时钟"); waitFor("document.querySelector('.focus-immersive-sheet')!==null");
        waitChrome(true, true);
        screenshot("immersive-true-fullscreen");

        // Paused: still full screen, but the screen may sleep again.
        click(".focus-primary-control");
        waitFor("document.querySelector('.focus-status-pill').textContent.includes('休息一下')");
        waitChrome(true, false);
        click(".focus-primary-control");
        waitFor("document.querySelector('.focus-status-pill').textContent.includes('正在专注')");
        waitChrome(true, true);

        // Leaving restores the bars and never stops the timer.
        click("button[aria-label=退出沉浸时钟]"); saved();
        waitChrome(false, false);
        assertEquals("active", records("focusSessions").getJSONObject(0).getString("status"));

        // Opt-out of keep-awake is honoured; Android back also restores the bars.
        button("偏好");
        click("input[aria-label=沉浸时保持屏幕常亮]");
        waitFor("!document.querySelector('input[aria-label=沉浸时保持屏幕常亮]').checked");
        assertFalse(new org.json.JSONObject(preferences.getString("daylist.focus.config.v1", "{}")).getBoolean("keepScreenOn"));
        button("计时"); button("沉浸时钟"); waitFor("document.querySelector('.focus-immersive-sheet')!==null");
        waitChrome(true, false);
        back(); saved();
        waitChrome(false, false);
        assertEquals("active", records("focusSessions").getJSONObject(0).getString("status"));
    }

    @Test public void todayNowCardPrefersUpcomingEventThenOverdueTasks() throws Exception {
        assertEquals(Boolean.TRUE, js("return !document.querySelector('.now-card');"));
        click("button[aria-label='新建记录']"); button("任务要做的事，先放进清单"); form();
        fill("input[name=title]", "此刻逾期样本"); fill("input[name=due]", java.time.LocalDate.now().minusDays(2).toString());
        submit(); saved();
        waitFor("document.querySelector('.now-card.is-overdue')?.textContent.includes('此刻逾期样本')");

        LocalDateTime start = LocalDateTime.now().plusMinutes(30);
        click("button[aria-label='新建记录']"); button("日程给一段时间安排好去处"); form();
        fill("input[name=title]", "此刻日程样本");
        fill("input[name=start]", start.format(MINUTE)); fill("input[name=end]", start.plusMinutes(60).format(MINUTE));
        submit(); saved();
        waitFor("document.querySelector('.now-card.is-soon')?.textContent.includes('此刻日程样本')");
        screenshot("today-now-card");
        click(".now-card");
        waitFor("document.querySelector('main').getAttribute('aria-label')==='日程'");
    }

    private void nativeScreenshot(String name) throws Exception {
        // Let the 250 ms immersive transition and asynchronous theme application finish.
        SystemClock.sleep(500);
        android.graphics.Bitmap bitmap = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
        assertNotNull(bitmap);
        try (java.io.FileOutputStream output = new java.io.FileOutputStream(new java.io.File(context.getExternalFilesDir(null), name + ".png"))) {
            bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, output);
        } finally { bitmap.recycle(); }
    }

    @Test public void assistantCompletionWaitsForDurableReplyBeforeRestart() throws Exception {
        startTutoringAssistant();
        js("const original=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(p,m,o){if(!window.heldReply&&p==='DocumentStore'&&m==='write'&&o.name.startsWith('chat/s-')&&JSON.parse(o.text).some(e=>e.role==='assistant')){window.heldReply=true;return new Promise((resolve,reject)=>{window.releaseReply=()=>original.call(this,p,m,o).then(resolve,reject);});}return original.call(this,p,m,o);};return true;");
        fill("textarea[aria-label='对助手说']", "建立课程档案并完成首次辅导"); click("button[aria-label='发送给助手']");
        waitFor("typeof window.releaseReply==='function'");
        assertEquals("Request must remain pending while the final reply cannot be stored", Boolean.TRUE, js("return !!document.querySelector('.chat-progress');"));
        assertEquals(0, ((Number) js("return document.querySelectorAll('.chat-entry.assistant').length;")).intValue());
        js("window.releaseReply();return true;");
        waitFor("!document.querySelector('.chat-progress') && !!document.querySelector('.receipts')");
        closeChat(); scenario.recreate(); scenario.onActivity(a -> web = a.getBridge().getWebView());
        waitFor("document.querySelector('.topbar')!==null"); button("助手"); button("历史对话");
        waitFor("document.querySelector('.conversation-select')!==null"); click(".conversation-select");
        waitFor("document.querySelector('.receipts')?.textContent.includes('辅导档案')");
        assertEquals(1, tutoring().getJSONArray("projects").length()); screenshot("assistant070-durable-reply-restored");
    }

    @Test public void immersiveSurvivesBackgroundPickerRotationAndTheme() throws Exception {
        android.app.UiModeManager manager = (android.app.UiModeManager) context.getSystemService(android.content.Context.UI_MODE_SERVICE);
        int original = manager.getNightMode();
        enable("专注"); focus("全屏生命周期样本", "25"); button("沉浸时钟"); waitChrome(true, true);
        try {
            // Android 15 on this emulator does not expose the old swipe/insets assertion.
            // Verify the real notification drawer lifecycle explicitly; this is not a swipe/auto-hide test.
            android.app.UiAutomation automation=InstrumentationRegistry.getInstrumentation().getUiAutomation();
            assertTrue(automation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS));
            long drawerDeadline=SystemClock.elapsedRealtime()+5000;boolean drawer=false;
            do { android.view.accessibility.AccessibilityNodeInfo root=automation.getRootInActiveWindow();drawer=root!=null&&"com.android.systemui".equals(String.valueOf(root.getPackageName()));if(!drawer)SystemClock.sleep(100); } while(!drawer&&SystemClock.elapsedRealtime()<drawerDeadline);
            assertTrue("System notification drawer is visible",drawer);
            nativeScreenshot("immersive070-system-drawer");
            back(); waitChrome(true, true);
            shell("input keyevent 3"); SystemClock.sleep(500);
            context.startActivity(new android.content.Intent(context, MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
            waitFor("document.visibilityState==='visible' && !!document.querySelector('.focus-immersive-sheet')");
            waitChrome(true, true);
            // Use a real touch to open Android's file picker, then cancel it.
            button("更换背景");
            js("document.querySelector('.focus-upload').scrollIntoView({block:'center'});return true;");
            SystemClock.sleep(300);
            org.json.JSONObject point = (org.json.JSONObject) js("const r=document.querySelector('.focus-upload').getBoundingClientRect();return {x:(r.left+r.width/2)*devicePixelRatio,y:(r.top+r.height/2)*devicePixelRatio};");
            int[] origin = new int[2]; InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> web.getLocationOnScreen(origin));
            shell("input tap " + (origin[0] + point.getInt("x")) + " " + (origin[1] + point.getInt("y")));
            SystemClock.sleep(900); nativeScreenshot("immersive070-system-picker"); back();
            waitFor("document.visibilityState==='visible'"); waitChrome(true, true); back();
            scenario.onActivity(a -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE));
            waitFor("innerWidth>innerHeight"); waitChrome(true, true); nativeScreenshot("immersive070-landscape");
            scenario.onActivity(a -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            waitFor("innerHeight>innerWidth"); waitChrome(true, true);
            shell("cmd uimode night yes"); waitFor("document.documentElement.dataset.theme==='dark'"); waitChrome(true, true);
            click("button[aria-label=退出沉浸时钟]"); saved(); waitChrome(false, false);
            boolean[] light = new boolean[1];
            scenario.onActivity(a -> light[0] = androidx.core.view.WindowCompat.getInsetsController(a.getWindow(), a.getWindow().getDecorView()).isAppearanceLightStatusBars());
            assertFalse("Dark page must have light status icons", light[0]);
            shell("cmd uimode night no"); waitFor("document.documentElement.dataset.theme==='light'");
            button("沉浸时钟"); waitChrome(true, true); nativeScreenshot("immersive070-portrait");
            click("button[aria-label=退出沉浸时钟]"); saved(); waitChrome(false, false);
            scenario.onActivity(a -> light[0] = androidx.core.view.WindowCompat.getInsetsController(a.getWindow(), a.getWindow().getDecorView()).isAppearanceLightStatusBars());
            assertTrue("Light page must have dark status icons", light[0]);
            nativeScreenshot("immersive070-exit-light");
        } finally {
            shell("cmd statusbar collapse");
            scenario.onActivity(a -> a.setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
            shell("cmd uimode night " + (original == 2 ? "yes" : original == 1 ? "no" : original == 3 ? "custom" : "auto"));
        }
    }

    @Test public void immersiveCornerCutoutHasFullBackgroundAndSafeExit() throws Exception {
        // The acceptance runner verifies all cutout overlays are disabled before this test.
        try {
            shell("cmd statusbar collapse");
            scenario.close();
            shell("cmd overlay enable --user 0 com.android.internal.display.cutout.emulation.corner");
            // Enabling a developer overlay can restart the Activity; configure the device first.
            SystemClock.sleep(1500); scenario = androidx.test.core.app.ActivityScenario.launch(MainActivity.class);
            scenario.onActivity(a -> web = a.getBridge().getWebView());
            waitFor("document.querySelector('.topbar')!==null");
            enable("专注"); focus("刘海适配合成样本", "25"); button("沉浸时钟"); waitChrome(true, true);
            nativeScreenshot("immersive070-corner-cutout");
            android.graphics.Rect[] cutout = new android.graphics.Rect[1]; int[] location = new int[2];
            scenario.onActivity(a -> {
                // Query the physical display: an inset listener may consume the window's copy.
                android.view.DisplayCutout c = a.getWindowManager().getDefaultDisplay().getCutout();
                web.getLocationOnScreen(location);
                StringBuilder trace = new StringBuilder("cutout=" + c + " attributes=" + a.getWindow().getAttributes() + "\n");
                android.view.View v = web;
                while (v != null) {
                    int[] p = new int[2]; v.getLocationOnScreen(p);
                    trace.append(v.getClass().getName()).append(" xy=").append(p[0]).append(",").append(p[1]).append(" size=").append(v.getWidth()).append(",").append(v.getHeight()).append(" padding=").append(v.getPaddingLeft()).append(",").append(v.getPaddingTop()).append(",").append(v.getPaddingRight()).append(",").append(v.getPaddingBottom()).append("\n");
                    v = v.getParent() instanceof android.view.View ? (android.view.View) v.getParent() : null;
                }
                try { java.nio.file.Files.write(new java.io.File(context.getExternalFilesDir(null), "cutout070-geometry.txt").toPath(), trace.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
                catch (java.io.IOException e) { throw new RuntimeException(e); }
                assertNotNull("Simulated cutout must be present", c);
                assertFalse(c.getBoundingRects().isEmpty()); cutout[0] = c.getBoundingRects().get(0);
                assertEquals(WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS, a.getWindow().getAttributes().layoutInDisplayCutoutMode);
            });
            nativeScreenshot("immersive070-corner-cutout");
            assertEquals("WebView reaches the screen top", 0, location[1]);
            org.json.JSONObject bounds = (org.json.JSONObject) js("const r=document.querySelector('button[aria-label=退出沉浸时钟]').getBoundingClientRect();const s=document.querySelector('.focus-stage').getBoundingClientRect();return {l:r.left*devicePixelRatio,t:r.top*devicePixelRatio,r:r.right*devicePixelRatio,b:r.bottom*devicePixelRatio,top:s.top};");
            android.graphics.Rect exit = new android.graphics.Rect(location[0]+bounds.getInt("l"), location[1]+bounds.getInt("t"), location[0]+bounds.getInt("r"), location[1]+bounds.getInt("b"));
            assertFalse("Exit must not overlap the simulated cutout", android.graphics.Rect.intersects(exit, cutout[0]));
            assertEquals(0, bounds.getInt("top")); nativeScreenshot("immersive070-corner-cutout");
            click("button[aria-label=退出沉浸时钟]"); saved(); waitChrome(false, false);
            nativeScreenshot("immersive070-cutout-exit");
        } finally { shell("cmd overlay disable --user 0 com.android.internal.display.cutout.emulation.corner"); }
    }

    @Test public void physicalKeepAwakeAndPauseRespectSystemTimeout() throws Exception {
        String timeout = android.provider.Settings.System.getString(context.getContentResolver(), "screen_off_timeout");
        String plugged = android.provider.Settings.Global.getString(context.getContentResolver(), "stay_on_while_plugged_in");
        android.os.PowerManager power = context.getSystemService(android.os.PowerManager.class);
        enable("专注");
        try {
            shell("settings put global stay_on_while_plugged_in 0");
            shell("settings put system screen_off_timeout 5000"); shell("input keyevent 224");
            SystemClock.sleep(18000);
            org.junit.Assume.assumeFalse("VM1 must actually auto-sleep without the app keep-awake flag; otherwise physical timing is unverified", power.isInteractive());
            shell("input keyevent 224"); shell("wm dismiss-keyguard");
            focus("系统息屏时长样本", "25"); button("沉浸时钟"); waitChrome(true, true);
            SystemClock.sleep(18000); assertTrue("Running immersive clock stays lit past the system timeout", power.isInteractive());
            click(".focus-primary-control"); waitChrome(true, false);
            SystemClock.sleep(18000); assertFalse("Paused clock follows system sleep", power.isInteractive());
        } finally {
            shell("input keyevent 224"); shell("wm dismiss-keyguard");
            shell(timeout == null ? "settings delete system screen_off_timeout" : "settings put system screen_off_timeout " + timeout);
            shell(plugged == null ? "settings delete global stay_on_while_plugged_in" : "settings put global stay_on_while_plugged_in " + plugged);
        }
    }

    @Test public void fitnessChipsFilterAndListsAreGrouped() throws Exception {
        // Fresh defaults are in memory until the first business save.
        newTask("运动筛选持久化前置样本");
        enable("健身");
        js("[...document.querySelectorAll('main .segmented button')].find(b=>b.textContent.includes('我的运动')).click();return true;");
        waitFor("document.querySelectorAll('main .exercise-section').length>1");
        assertEquals(0, ((Number) js("return document.querySelectorAll('main select').length;")).intValue());
        JSONArray catalog = records("exerciseCatalog");
        int cardio = 0;
        for (int i = 0; i < catalog.length(); i++) if ("有氧训练".equals(catalog.getJSONObject(i).getString("category"))) cardio++;
        assertTrue(cardio > 0);
        js("[...document.querySelectorAll('.exercise-chips .chip')].find(b=>b.textContent.trim()==='有氧训练').click();return true;");
        waitFor("document.querySelectorAll('main .exercise-library .record-actions-wrap').length===" + cardio);
        js("[...document.querySelectorAll('.exercise-chips .chip')].find(b=>b.textContent.trim()==='全部').click();return true;");
        waitFor("document.querySelectorAll('main .exercise-library .record-actions-wrap').length===" + catalog.length());
        button("添加运动");
        waitFor("document.querySelectorAll('.exercise-add-panel .list-group-label').length>1");
        closeTopSheet();
        screenshot("fitness-grouped-library");
    }

    private void closeTopSheet() throws Exception {
        js("[...document.querySelectorAll('.sheet')].at(-1).querySelector('.sheet-header button').click();return true;");
        saved();
    }
}
