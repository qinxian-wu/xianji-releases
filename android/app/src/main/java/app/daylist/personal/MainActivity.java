package app.daylist.personal;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.view.ViewCompat;
import androidx.core.graphics.Insets;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** Matches the immersive layer's backdrop so no light band shows around a cutout. */
    private static final int IMMERSIVE_BACKGROUND = Color.parseColor("#0d1412");
    private boolean immersive;
    private boolean focusAwake, meditationAwake;
    void setMeditationAwake(boolean enabled) { meditationAwake=enabled; applyAwake(); }
    private void applyAwake() {
        if(focusAwake||meditationAwake)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    private Integer normalCutoutMode;
    private String immersiveInsets;

    @Override protected void onNewIntent(android.content.Intent intent) {
        // Preserve launch identity and pending navigation on ordinary launcher/share returns.
        // A new notification tap selects one target; it supersedes the other card's target.
        if(intent.hasExtra("calendarDay")){getIntent().removeExtra("taskDay");getIntent().putExtra("calendarDay",intent.getStringExtra("calendarDay"));}
        if(intent.hasExtra("taskDay")){getIntent().removeExtra("calendarDay");getIntent().putExtra("taskDay",intent.getStringExtra("taskDay"));}
        if(intent.hasExtra("focusOpen")){getIntent().removeExtra("calendarDay");getIntent().removeExtra("taskDay");getIntent().putExtra("focusOpen",true);}
        if(intent.hasExtra("calendarDay")||intent.hasExtra("taskDay"))getIntent().removeExtra("focusOpen");
        super.onNewIntent(intent);
    }
    @Override public void onCreate(android.os.Bundle savedInstanceState) {
        String appearance=getSharedPreferences("CapacitorStorage",MODE_PRIVATE).getString("daylist.appearance.v1","system");
        boolean systemDark=(getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
        if("dark".equals(appearance)||("system".equals(appearance)&&systemDark))setTheme(R.style.AppTheme_NoActionBarLaunchDark);
        registerPlugin(AppearancePlugin.class);
        registerPlugin(RemindersPlugin.class);
        registerPlugin(FocusPlugin.class);
        registerPlugin(PhoneActionsPlugin.class);
        registerPlugin(SecretVaultPlugin.class);
        registerPlugin(WeeklyBackupPlugin.class);
        registerPlugin(DeviceClipboardPlugin.class);
        registerPlugin(DocumentExportPlugin.class);
        registerPlugin(DocumentStorePlugin.class);
        registerPlugin(AiStreamPlugin.class);
        registerPlugin(MeditationPlugin.class);
        super.onCreate(savedInstanceState);
        WeeklyBackupManager.schedule(this);
    }

    /**
     * Immersive focus clock: hides the status and navigation bars (a swipe from the edge shows
     * them briefly), draws into the display cutout and optionally keeps the screen awake. The
     * state lives here so it can be restored whenever Android or another plugin resets the bars.
     */
    void setFocusImmersive(boolean enabled, boolean keepAwake) {
        boolean entering = !immersive && enabled;
        boolean leaving = immersive && !enabled;
        immersive = enabled;
        if (entering) {
            // While immersive, consume both the bar insets and the cutout object before
            // DecorView fits its content root. Clearing margins after layout causes a loop.
            ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
                applyImmersiveInsets();
                view.setPadding(0, 0, 0, 0);
                WindowInsetsCompat full = new WindowInsetsCompat.Builder(insets)
                    .setInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(), Insets.NONE)
                    .setDisplayCutout(null).build();
                return ViewCompat.onApplyWindowInsets(view, full);
            });
        }
        focusAwake = enabled && keepAwake;
        applyAwake();
        applyFocusImmersive();
        if (leaving) {
            immersiveInsets = null;
            // Restore Capacitor's normal CSS/keyboard inset handling. Its load method
            // reinstalls this listener; the JS caller then reapplies the selected theme.
            com.getcapacitor.PluginHandle systemBars = getBridge().getPlugin("SystemBars");
            if (systemBars != null) systemBars.getInstance().load();
            ViewCompat.requestApplyInsets(getWindow().getDecorView());
        }
    }

    boolean isFocusImmersive() { return immersive; }

    private void applyImmersiveInsets() {
        View decor = getWindow().getDecorView();
        WindowInsetsCompat windowInsets = ViewCompat.getRootWindowInsets(decor);
        if (windowInsets == null || getBridge() == null) return;
        Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());
        if (Build.VERSION.SDK_INT >= 29) {
            android.view.DisplayCutout physical = getWindowManager().getDefaultDisplay().getCutout();
            if (physical != null) cutout = Insets.of(physical.getSafeInsetLeft(), physical.getSafeInsetTop(), physical.getSafeInsetRight(), physical.getSafeInsetBottom());
        }
        String values = cutout.left + "," + cutout.top + "," + cutout.right + "," + cutout.bottom;
        if (!values.equals(immersiveInsets)) {
            immersiveInsets = values;
            // Android pixels / browser devicePixelRatio = CSS pixels, including zoomed emulators.
            getBridge().getWebView().evaluateJavascript("(()=>{const s=document.documentElement.style;const p=devicePixelRatio;"
                + "s.setProperty('--focus-safe-left',(" + cutout.left + "/p)+'px');"
                + "s.setProperty('--focus-safe-top',(" + cutout.top + "/p)+'px');"
                + "s.setProperty('--focus-safe-right',(" + cutout.right + "/p)+'px');"
                + "s.setProperty('--focus-safe-bottom',(" + cutout.bottom + "/p)+'px');})()", null);
        }
    }

    void applyFocusImmersive() {
        Window window = getWindow();
        View decor = window.getDecorView();
        // Cutout mode alone still lets Android inset the content frame on older versions.
        // Normal Capacitor screens retain their original system-window fitting behavior.
        WindowCompat.setDecorFitsSystemWindows(window, !immersive);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            if (normalCutoutMode == null) normalCutoutMode = attributes.layoutInDisplayCutoutMode;
            int wanted = !immersive ? normalCutoutMode
                : Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            if (attributes.layoutInDisplayCutoutMode != wanted) {
                attributes.layoutInDisplayCutoutMode = wanted;
                window.setAttributes(attributes);
            }
        }
        if (immersive) {
            decor.setBackgroundColor(IMMERSIVE_BACKGROUND);
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            // Bars revealed by a swipe float over a dark photo: use light icons.
            bars.setAppearanceLightStatusBars(false);
            bars.setAppearanceLightNavigationBars(false);
            bars.hide(WindowInsetsCompat.Type.systemBars());
            applyImmersiveInsets();
        } else {
            bars.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override public void onResume() {
        super.onResume();
        if (immersive) applyFocusImmersive();
    }
    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Dialogs, pickers and returning from other apps can bring the bars back.
        if (hasFocus && immersive) applyFocusImmersive();
    }
    @Override public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Plugins restyle the bars on rotation or theme changes; restore immersive afterwards.
        if (immersive) getWindow().getDecorView().post(() -> { if (immersive) applyFocusImmersive(); });
    }
}
