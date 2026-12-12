package app.daylist.personal;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override protected void onNewIntent(android.content.Intent intent) {
        // Preserve launch identity and pending navigation on ordinary launcher/share returns.
        // A new notification tap selects one target; it supersedes the other card's target.
        if(intent.hasExtra("calendarDay")){getIntent().removeExtra("taskDay");getIntent().putExtra("calendarDay",intent.getStringExtra("calendarDay"));}
        if(intent.hasExtra("taskDay")){getIntent().removeExtra("calendarDay");getIntent().putExtra("taskDay",intent.getStringExtra("taskDay"));}
        super.onNewIntent(intent);
    }
    @Override public void onCreate(android.os.Bundle savedInstanceState) {
        String appearance=getSharedPreferences("CapacitorStorage",MODE_PRIVATE).getString("daylist.appearance.v1","system");
        boolean systemDark=(getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
        if("dark".equals(appearance)||("system".equals(appearance)&&systemDark))setTheme(R.style.AppTheme_NoActionBarLaunchDark);
        registerPlugin(AppearancePlugin.class);
        registerPlugin(RemindersPlugin.class);
        registerPlugin(PhoneActionsPlugin.class);
        registerPlugin(SecretVaultPlugin.class);
        registerPlugin(WeeklyBackupPlugin.class);
        registerPlugin(DeviceClipboardPlugin.class);
        registerPlugin(DocumentExportPlugin.class);
        registerPlugin(DocumentStorePlugin.class);
        registerPlugin(AiStreamPlugin.class);
        super.onCreate(savedInstanceState);
        RetiredTimers.cleanUp(this);
        WeeklyBackupManager.schedule(this);
    }
}
