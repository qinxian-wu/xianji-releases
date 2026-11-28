package app.daylist.personal;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** WebView media queries follow the app theme; use Android configuration for system preference. */
@CapacitorPlugin(name = "Appearance")
public class AppearancePlugin extends Plugin {
    private JSObject systemTheme() {
        return new JSObject().put("dark", (getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
    }
    @PluginMethod public void getSystemTheme(PluginCall call) { call.resolve(systemTheme()); }
    @Override protected void handleOnConfigurationChanged(Configuration configuration) { notifyListeners("systemThemeChanged", systemTheme()); }
    @Override protected void handleOnResume() { notifyListeners("systemThemeChanged", systemTheme()); }
    @PluginMethod public void apply(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            int background = Color.parseColor(dark ? "#141519" : "#ffffff");
            Window window = getActivity().getWindow();
            window.getDecorView().setBackgroundColor(background);
            getBridge().getWebView().setBackgroundColor(background);
            // Android 15+ draws HTML behind transparent system bars.
            if (Build.VERSION.SDK_INT < 35) {
                window.setStatusBarColor(background);
                window.setNavigationBarColor(background);
            }
            WindowCompat.getInsetsController(window, window.getDecorView()).setAppearanceLightStatusBars(!dark);
            WindowCompat.getInsetsController(window, window.getDecorView()).setAppearanceLightNavigationBars(!dark);
            // A theme change during the immersive clock must not bring back light bars.
            if (getActivity() instanceof MainActivity && ((MainActivity) getActivity()).isFocusImmersive()) ((MainActivity) getActivity()).applyFocusImmersive();
            call.resolve();
        });
    }
    /** True full screen for the immersive focus clock; see MainActivity#setFocusImmersive. */
    @PluginMethod public void setImmersive(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        boolean keepAwake = Boolean.TRUE.equals(call.getBoolean("keepAwake", false));
        getActivity().runOnUiThread(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).setFocusImmersive(enabled, keepAwake);
            call.resolve();
        });
    }
}
