package app.daylist.personal;
import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

public class WeeklyBackupWorker extends Worker {
    public WeeklyBackupWorker(@NonNull Context context,@NonNull WorkerParameters parameters){super(context,parameters);}
    @NonNull @Override public Result doWork(){
        return WeeklyBackupManager.backup(getApplicationContext(),true)?Result.success():getRunAttemptCount()<3?Result.retry():Result.failure();
    }
}
