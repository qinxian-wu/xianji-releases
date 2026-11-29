package app.daylist.personal;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

/** SSE companion to CapacitorHttp. Shares the existing provider endpoints; never logs payloads or keys. */
@CapacitorPlugin(name="AiStream")
public class AiStreamPlugin extends Plugin {
    private final Map<String,HttpURLConnection> active = new ConcurrentHashMap<>();
    private final Set<String> cancelled = ConcurrentHashMap.newKeySet();
    private final ExecutorService workers = Executors.newCachedThreadPool();
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList("open.bigmodel.cn","api.deepseek.com","dashscope.aliyuncs.com","api.minimax.cn","api.xiaomimimo.com","api.moonshot.cn","ark.cn-beijing.volces.com"));
    @PluginMethod public void start(PluginCall call) {
        final String id=call.getString("id",""), url=call.getString("url",""), key=call.getString("key",""), body=call.getString("body","");
        try {
            URL target=new URL(url);
            if(!"https".equals(target.getProtocol())||!HOSTS.contains(target.getHost())||id.isEmpty()||key.isEmpty()||body.length()>800000) throw new IllegalArgumentException();
        } catch(Exception e) { call.reject("模型请求参数无效"); return; }
        workers.execute(() -> {
            HttpURLConnection connection=null;
            try {
                if(cancelled.remove(id)) throw new IOException();
                connection=(HttpURLConnection)new URL(url).openConnection();
                active.put(id,connection);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestMethod("POST"); connection.setDoOutput(true);
                connection.setConnectTimeout(20000); connection.setReadTimeout(120000);
                connection.setRequestProperty("Content-Type","application/json");
                connection.setRequestProperty("Accept","text/event-stream");
                connection.setRequestProperty("Authorization","Bearer "+key);
                if(cancelled.contains(id)) throw new IOException();
                try(OutputStream out=connection.getOutputStream()) { out.write(body.getBytes(StandardCharsets.UTF_8)); }
                int status=connection.getResponseCode();
                if(status<200||status>=300) { call.reject("模型服务请求失败（"+status+"），请检查 Key、额度或稍后重试"); return; }
                long deadline=android.os.SystemClock.elapsedRealtime()+300000;
                int length=0;
                try(BufferedReader reader=new BufferedReader(new InputStreamReader(connection.getInputStream(),StandardCharsets.UTF_8))) {
                    String line;
                    while((line=reader.readLine())!=null) {
                        if(cancelled.contains(id)||android.os.SystemClock.elapsedRealtime()>deadline) throw new IOException();
                        length+=line.length(); if(length>2000000) throw new IOException();
                        if(line.startsWith("data:")) notifyListeners("chunk",new JSObject().put("id",id).put("line",line));
                    }
                }
                call.resolve();
            } catch(Exception e) { call.reject("连接中断或请求已停止，收到的内容仍保留"); }
            finally { active.remove(id); cancelled.remove(id); if(connection!=null)connection.disconnect(); }
        });
    }
    @PluginMethod public void cancel(PluginCall call) {
        String id=call.getString("id",""); cancelled.add(id);
        HttpURLConnection connection=active.get(id); if(connection!=null) workers.execute(connection::disconnect);
        call.resolve();
    }
    @Override protected void handleOnDestroy() { for(HttpURLConnection connection:active.values())connection.disconnect(); workers.shutdownNow(); }
}
