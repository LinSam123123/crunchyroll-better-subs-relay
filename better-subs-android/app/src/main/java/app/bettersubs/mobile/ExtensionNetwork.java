package app.bettersubs.mobile;

import android.util.Base64;
import org.json.JSONObject;
import java.io.InputStream;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class ExtensionNetwork {
    final MainActivity app;
    final ExecutorService workers=Executors.newFixedThreadPool(6);
    final Map<String,HttpURLConnection> requests=new ConcurrentHashMap<>();
    final Set<String> active=ConcurrentHashMap.newKeySet();
    ExtensionNetwork(MainActivity app){this.app=app;}
    void submit(JSONObject task){
        String id=task.optString("id");
        active.add(id);
        workers.execute(()->run(id,task));
    }
    void abort(String id){
        active.remove(id);
        HttpURLConnection c=requests.remove(id);
        if(c!=null)new Thread(c::disconnect).start();
    }
    void close(){
        for(String id:active)abort(id);
        workers.shutdownNow();
    }
    private void run(String id,JSONObject task){
        HttpURLConnection c=null;
        try{
            URI target=new URI(task.getString("url"));
            String host=target.getHost();
            if(host==null || target.getUserInfo()!=null)throw new SecurityException();
            boolean assrt=host.endsWith(".assrt.net") || host.equals("assrt.net");
            boolean secure="https".equals(target.getScheme());
            if(!secure && !("http".equals(target.getScheme()) &&
                (assrt || host.equals("localhost") || host.equals("127.0.0.1"))))throw new SecurityException();
            c=(HttpURLConnection)target.toURL().openConnection();
            requests.put(id,c);
            if(!active.contains(id))return;
            c.setConnectTimeout(20000);
            c.setReadTimeout(180000);
            c.setUseCaches(false);
            c.setInstanceFollowRedirects(false);
            JSONObject headers=task.getJSONObject("headers");
            for(Iterator<String> it=headers.keys();it.hasNext();){
                String h=it.next().toLowerCase(Locale.ROOT);
                if(h.equals("cookie") || h.equals("host") || h.equals("proxy-authorization")
                    || (h.equals("authorization") && !secure && assrt))throw new SecurityException();
                c.setRequestProperty(h,headers.getString(h));
            }
            if("POST".equals(task.getString("method"))){
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                byte[] body=task.getString("body").getBytes(UTF_8);
                c.setFixedLengthStreamingMode(body.length);
                try(var out=c.getOutputStream()){out.write(body);}
            }
            int status=c.getResponseCode();
            if(status>=300 && status<400)throw new SecurityException();
            JSONObject response=new JSONObject();
            for(var h:c.getHeaderFields().entrySet()){
                if(h.getKey()!=null && !h.getKey().equalsIgnoreCase("Set-Cookie") && !h.getValue().isEmpty())
                    response.put(h.getKey(),h.getValue().get(0));
            }
            app.emit(app.msg("service","id",id,"status",status,"headers",response));
            try(InputStream in=status>=400?c.getErrorStream():c.getInputStream()){
                byte[] buf=new byte[49152];
                int total=0;
                while(in!=null && active.contains(id)){
                    int n=in.read(buf);
                    if(n<0)break;
                    if((total+=n)>20*1024*1024)throw new IllegalArgumentException();
                    app.emit(app.msg("service","id",id,"chunk",Base64.encodeToString(buf,0,n,Base64.NO_WRAP)));
                }
            }
            app.emit(app.msg("service","id",id,"done",true));
        }catch(Exception e){
            app.emit(app.msg("service","id",id,"error",true));
        }finally{
            requests.remove(id);
            active.remove(id);
            if(c!=null)c.disconnect();
        }
    }
}
