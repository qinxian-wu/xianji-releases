package app.daylist.personal;

import android.util.AtomicFile;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Small JSON documents (chat archive index and one file per conversation) kept outside
 * SharedPreferences, so large histories are no longer rewritten on every business save.
 * AtomicFile writes a complete new file and renames it into place; a crash mid-write keeps
 * the previous version.
 */
@CapacitorPlugin(name = "DocumentStore")
public class DocumentStorePlugin extends Plugin {
    private static final Object LOCK = new Object();
    private static final int MAX_BYTES = 32 * 1024 * 1024;

    private File file(PluginCall call) {
        String name = call.getString("name", "");
        if (name == null || !name.matches("[A-Za-z0-9][A-Za-z0-9_-]{0,95}(/[A-Za-z0-9][A-Za-z0-9_-]{0,95}){0,2}")) {
            throw new IllegalArgumentException("Invalid document name");
        }
        return new File(new File(getContext().getFilesDir(), "documents"), name + ".json");
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            File target = file(call);
            synchronized (LOCK) {
                AtomicFile atomic = new AtomicFile(target);
                if (!target.exists() && !new File(target.getPath() + ".bak").exists()) {
                    JSObject empty = new JSObject();
                    empty.put("text", org.json.JSONObject.NULL);
                    call.resolve(empty);
                    return;
                }
                JSObject result = new JSObject();
                result.put("text", new String(atomic.readFully(), StandardCharsets.UTF_8));
                call.resolve(result);
            }
        } catch (Exception ignored) {
            call.reject("本机文件读取失败");
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        try {
            File target = file(call);
            String text = call.getString("text");
            if (text == null) throw new IllegalArgumentException("Missing text");
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (bytes.length > MAX_BYTES) throw new IllegalArgumentException("Document too large");
            synchronized (LOCK) {
                File parent = target.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IllegalStateException("Cannot create directory");
                AtomicFile atomic = new AtomicFile(target);
                FileOutputStream stream = null;
                try {
                    stream = atomic.startWrite();
                    stream.write(bytes);
                    atomic.finishWrite(stream);
                } catch (Exception failure) {
                    // Roll back before another writer can acquire the document lock.
                    if (stream != null) atomic.failWrite(stream);
                    throw failure;
                }
            }
            call.resolve();
        } catch (Exception ignored) {
            call.reject("本机文件保存失败，请检查可用空间后重试");
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            File target = file(call);
            synchronized (LOCK) {
                new AtomicFile(target).delete();
            }
            call.resolve();
        } catch (Exception ignored) {
            call.reject("本机文件删除失败");
        }
    }
}
