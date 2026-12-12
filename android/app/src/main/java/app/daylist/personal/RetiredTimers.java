package app.daylist.personal;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Remove only the two pre-0.12 alarms and their own notifications. Never edit the business archive. */
final class RetiredTimers {
    private RetiredTimers() {}

    static void cleanUp(Context context) {
        cancel(context, 6301, "FocusReceiver", "app.daylist.FOCUS_TICK");
        cancel(context, 6401, "MeditationReceiver", null);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (int id : new int[] {6301, 6302, 6303, 6401}) manager.cancel(id);
        if (Build.VERSION.SDK_INT >= 26) {
            for (NotificationChannel channel : manager.getNotificationChannels()) {
                String id = channel.getId();
                if (id.startsWith("xianji-focus-") || id.startsWith("xianji-meditation-end-")) {
                    manager.deleteNotificationChannel(id);
                }
            }
        }
    }

    private static void cancel(Context context, int request, String name, String action) {
        // The component names of explicit PendingIntents are independent of the test application ID.
        Intent intent = new Intent(action).setClassName(context, "app.daylist.personal." + name);
        PendingIntent existing = PendingIntent.getBroadcast(context, request, intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (existing != null) {
            context.getSystemService(AlarmManager.class).cancel(existing);
            existing.cancel();
        }
    }
}
