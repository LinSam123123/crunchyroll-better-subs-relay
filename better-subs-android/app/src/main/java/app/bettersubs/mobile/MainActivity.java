package app.bettersubs.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity {
    static final String HOME = "https://www.crunchyroll.com/";
    static final String PANEL = "https://appassets.androidplatform.net/assets/index.html";
    static final int SUB = 1, VIDEO = 2, EXPORT = 3;
    final Handler handler = new Handler(Looper.getMainLooper());
    final ExecutorService io = Executors.newSingleThreadExecutor();
    final TranslatorEngine engine = new TranslatorEngine();
    final ExtensionNetwork network = new ExtensionNetwork(this);
    boolean full;
    ScriptHandler injected;
    ValueCallback<Uri[]> picker;
    String documentId="";
    FrameLayout root, stage;
    WebView web, panel;
    VideoView movie;
    TextView caption;
    View fullscreen;
    boolean immersive;
    OrientationEventListener rotation;
    boolean foreground, playerVisible, landscape, suppressAuto, pendingFull;
    int candidate=-1;
    int previousOrientation, previousCutout, previousBarBehavior;
    double captionGap;
    WebChromeClient.CustomViewCallback exit;
    boolean expanded, local, ready, destroyed, wantsPlay;
    String pendingExport;
    volatile int generation;
    int dp(int n) { return Math.round(n*getResources().getDisplayMetrics().density); }
    FrameLayout.LayoutParams size(int w,int h,int gravity) {
        return new FrameLayout.LayoutParams(w,h,gravity);
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        full=getPreferences(0).getBoolean("full",true);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xff161719);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,i)->{
                if(immersive){
                    v.setPadding(0,0,0,0);
                    return WindowInsets.CONSUMED;
                }
                var edges=i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        stage = new FrameLayout(this);
        var params = size(-1,-1,Gravity.TOP);
        params.bottomMargin=dp(60);
        root.addView(stage,params);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        stage.addView(web);
        movie = new VideoView(this);
        movie.setVisibility(View.GONE);
        movie.setMediaController(new MediaController(this));
        movie.setOnErrorListener((mp,a,b)->{error("该视频无法播放，请尝试 MP4 文件"); return true;});
        stage.addView(movie,size(-1,-1,Gravity.CENTER));
        caption = new TextView(this);
        caption.setGravity(Gravity.CENTER);
        caption.setTextColor(Color.WHITE);
        caption.setShadowLayer(5,1,2,Color.BLACK);
        caption.setBackgroundColor(0x88000000);
        caption.setPadding(dp(8),dp(2),dp(8),dp(2));
        caption.setVisibility(View.GONE);
        stage.addView(caption,size(-2,-2,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL));
        stage.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if(b-t!=ob-ot && caption.getVisibility()==View.VISIBLE) positionCaption();
        });
        panel = new WebView(this);
        panel.setBackgroundColor(0xff161719);
        root.addView(panel,size(-1,dp(60),Gravity.BOTTOM));
        rotation=new OrientationEventListener(this){
            @Override public void onOrientationChanged(int degrees){
                if(degrees==ORIENTATION_UNKNOWN) return;
                int tilt=Math.abs(degrees%180-90);
                int next=tilt<28?1:tilt>62?0:-1;
                if(next==candidate) return;
                candidate=next;
                handler.removeCallbacks(confirmRotation);
                if(next!=-1) handler.postDelayed(confirmRotation,350);
            }
        };
        setupPlayer();
        setupPanel();
    }
    void setupPanel() {
        var loader = new WebViewAssetLoader.Builder().addPathHandler("/assets/",
            new WebViewAssetLoader.AssetsPathHandler(this)).build();
        panel.getSettings().setJavaScriptEnabled(true);
        panel.getSettings().setDomStorageEnabled(true);
        panel.getSettings().setAllowFileAccess(false);
        panel.getSettings().setAllowContentAccess(false);
        panel.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r){
                Uri uri=r.getUrl();
                if(r.isForMainFrame())return true;
                return !"https".equals(uri.getScheme()) || !"appassets.androidplatform.net".equals(uri.getAuthority()) ||
                    uri.getPath()==null || !uri.getPath().matches("/assets/extension/(popup|subtitles|translation|work|help)\\.html");
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r){
                var res = loader.shouldInterceptRequest(r.getUrl());
                if(res==null)return new WebResourceResponse("text/plain","utf-8",null);
                if("text/html".equals(res.getMimeType())) {
                    res.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                        "default-src 'none'; img-src 'self' data:; script-src 'self'; style-src 'self' 'unsafe-inline'; "+
                        "frame-src 'self'; base-uri 'none'; form-action 'none'"));
                }
                return res;
            }
            @Override public void onPageFinished(WebView v,String url){
                if (!PANEL.equals(url) || ready) return;
                ready=true;
                edition();
                emit(msg("init","key",engine.hasKey(MainActivity.this)));
                String shared=getIntent().getStringExtra(Intent.EXTRA_TEXT);
                web.loadUrl(shared!=null && trusted(Uri.parse(shared.trim())) ? shared.trim() : HOME);
                if (!hooks) error("请更新 Android System WebView 以识别在线播放字幕");
            }
        });
        panel.setWebChromeClient(new PickerChrome());
        panel.addJavascriptInterface(new Object(){
            @JavascriptInterface public String seal(String slot,String text){return engine.protect(slot,text,true);}
            @JavascriptInterface public String unseal(String slot,String text){return engine.protect(slot,text,false);}
            @JavascriptInterface public void post(String data){
                runOnUiThread(()->{
                    if (destroyed || !PANEL.equals(panel.getUrl())) return;
                    try { action(new JSONObject(data)); }
                    catch (Exception e){ error("操作失败，请检查设置"); }
                });
            }
        },"Phone");
        panel.loadUrl(PANEL);
    }
    class PickerChrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> callback,FileChooserParams params){
            if(picker!=null)picker.onReceiveValue(null);
            picker=callback;
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            try{startActivityForResult(intent,4);}
            catch(Exception e){picker=null;callback.onReceiveValue(null);}
            return true;
        }
    }
    void edition(){emit(msg("edition","full",full&&!local,"pref",full));}
    boolean hooks;
    boolean trusted(Uri u) {
        String host = u.getHost();
        return "https".equals(u.getScheme()) && u.getUserInfo()==null && u.getPort()==-1 &&
            host!=null && (host.equals("crunchyroll.com") || host.endsWith(".crunchyroll.com"));
    }
    void setupPlayer() {
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowContentAccess(false);
        s.setAllowFileAccess(false);
        // Desktop UA enables playback; keep the layout tied to the actual phone width.
        s.setUseWideViewPort(false);
        s.setLoadWithOverviewMode(false);
        s.setSupportZoom(false);
        String version=s.getUserAgentString().replaceFirst(".*Chrome/([0-9.]+).*","$1");
        if (version.matches("[0-9.]+")) s.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"+version+" Safari/537.36");
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
                Uri u=req.getUrl();
                String path=u.getPath();
                if("www.crunchyroll.com".equals(u.getHost()) && path!=null &&
                    path.matches("/__better_subs__/lib/octopus/(subtitles-octopus-worker\\.(js|wasm)|(Arimo|Cousine|Tinos-Regular)\\.ttf)")){
                    String type=path.endsWith(".js")?"application/javascript":path.endsWith(".wasm")?"application/wasm":"font/ttf";
                    try{return new WebResourceResponse(type,null,getAssets().open("extension/"+path.substring("/__better_subs__/".length())));}
                    catch(IOException ignored){}
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r) {
                return r.isForMainFrame() && !trusted(r.getUrl());
            }
            @Override public void onPageStarted(WebView w,String url,android.graphics.Bitmap icon) {
                playerVisible=false;
                if (!local) leaveFull();
                documentId="";
                emit(msg("extension","kind","reset"));
                if (!local) emit(msg("episode","episode",""));
            }
            @Override public void onReceivedError(WebView w,WebResourceRequest r,WebResourceError e) {
                if (r.isForMainFrame() && !local) error("页面加载失败，请检查网络或刷新");
            }
        });
        web.setWebChromeClient(new PickerChrome(){
            @Override public void onPermissionRequest(PermissionRequest r) {
                if (trusted(r.getOrigin()) && Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID))
                    r.grant(new String[]{PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID});
                else r.deny();
            }
            @Override public void onShowCustomView(View view,CustomViewCallback callback){
                if (fullscreen!=null || local) {callback.onCustomViewHidden();return;}
                fullscreen=view;
                exit=callback;
                stage.addView(view,size(-1,-1,Gravity.CENTER));
                caption.bringToFront();
                enterFull();
            }
            @Override public void onHideCustomView(){ if(fullscreen!=null) leaveFull(); }
        });
        hooks=WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
            && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
        if (!hooks) return;
        var origin=Collections.singleton("https://www.crunchyroll.com");
        WebViewCompat.addWebMessageListener(web,"BetterEvents",origin,(view,message,source,main,reply)->{
            if (!main || local || message.getType()!=WebMessageCompat.TYPE_STRING) return;
            try {
                String text=message.getData();
                if (text==null || text.length()>12*1024*1024) return;
                JSONObject obj=new JSONObject(text);
                switch (obj.getString("type")) {
                    case "playerVisible":
                        playerVisible=obj.getBoolean("visible");
                        if(playerVisible) autoFull();
                        break;
                    case "screenToggle":
                        if(immersive) leaveFull();
                        else if(foreground && playerVisible) requestFull();
                        break;
                    case "screenClosed":
                        if(immersive && fullscreen==null) leaveFull();
                        break;
                    case "extension":
                        if(!full || !obj.optString("pageId").matches("[a-f0-9-]{36}"))return;
                        if("hello".equals(obj.optString("kind")))documentId=obj.getString("pageId");
                        if(!documentId.equals(obj.getString("pageId")))return;
                        if("export".equals(obj.optString("kind"))){
                            String filename=obj.optString("filename").replaceAll("[\\\\/:*?\"<>|]","_");
                            if(filename.matches(".{1,180}\\.(srt|txt|ass|vtt|json|csv)") && obj.optString("text").length()<=8388608){
                                pendingExport=obj.optString("text");
                                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/plain")
                                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,filename),EXPORT);
                            }
                            return;
                        }
                        obj.put("pageUrl",view.getUrl());
                        emit(obj);
                        break;
                    case "clock": case "episode": case "tracks": case "track": case "failed":
                        if(!full)emit(obj);
                }
            } catch (JSONException ignored) {}
        });
        inject();
    }
    void inject(){
        if(!hooks)return;
        if(injected!=null)injected.remove();
        try {
            StringBuilder js=new StringBuilder();
            js.append(read(getAssets().open("extension/screen.js"))).append("\n");
            for (String path:full?new String[]{"extension/player-full.js"}:new String[]{"vendor/playback-api.js","vendor/sub-suppression.js","player.js"})
                js.append(read(getAssets().open(path))).append("\n");
            injected=WebViewCompat.addDocumentStartJavaScript(web,js.toString(),Collections.singleton("https://www.crunchyroll.com"));
        } catch (IOException e){ hooks=false; }
    }
    final Runnable confirmRotation=()->{
        if(!foreground || candidate<0) return;
        boolean wide=candidate==1;
        if(wide==landscape) return;
        landscape=wide;
        suppressAuto=false;
        if(wide) autoFull();
        else leaveFull();
    };
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        if(!rotation.canDetectOrientation()){
            candidate=config.orientation==Configuration.ORIENTATION_LANDSCAPE?1:0;
            confirmRotation.run();
        }
        if(immersive) systemBars();
    }
    void autoFull(){
        if(foreground && landscape && !suppressAuto && !expanded && !isInMultiWindowMode()
                && (local || playerVisible)) requestFull(true);
    }
    void requestFull(){ requestFull(false); }
    void requestFull(boolean automatic){
        if (immersive || expanded || pendingFull) return;
        if (local) { enterFull(); return; }
        pendingFull=true;
        web.evaluateJavascript("window.BetterScreen?.enter() === true",result->{
            pendingFull=false;
            if (destroyed || local || immersive) return;
            if (expanded || !foreground || (automatic && (!landscape || suppressAuto || !playerVisible))){
                web.evaluateJavascript("window.BetterScreen?.leave()",null);
                return;
            }
            if ("true".equals(result)) enterFull();
            else if(!automatic) error("请先打开剧集，等播放器加载后再全屏");
        });
    }
    void enterFull(){
        if(immersive) return;
        previousOrientation=getRequestedOrientation();
        if(Build.VERSION.SDK_INT>=30 && getWindow().getInsetsController()!=null)
            previousBarBehavior=getWindow().getInsetsController().getSystemBarsBehavior();
        immersive=true;
        if(expanded) emit(msg("close"));
        panel.setVisibility(View.GONE);
        stage.setLayoutParams(size(-1,-1,Gravity.CENTER));
        root.setPadding(0,0,0,0);
        root.setBackgroundColor(Color.BLACK);
        if(Build.VERSION.SDK_INT>=28){
            var attrs=getWindow().getAttributes();
            previousCutout=attrs.layoutInDisplayCutoutMode;
            attrs.layoutInDisplayCutoutMode=Build.VERSION.SDK_INT>=30 ?
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS :
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attrs);
        }
        systemBars();
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
    }
    void systemBars(){
        if(Build.VERSION.SDK_INT>=30){
            var controller=getWindow().getInsetsController();
            if(controller==null) return;
            if(immersive){
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }else{
                controller.setSystemBarsBehavior(previousBarBehavior);
                controller.show(WindowInsets.Type.systemBars());
            }
        }else{
            getWindow().getDecorView().setSystemUiVisibility(immersive ?
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN |
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION : 0);
        }
        root.requestApplyInsets();
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(focused && immersive) systemBars();
    }
    void leaveFull(){
        if (!immersive) return;
        suppressAuto=landscape;
        immersive=false;
        if(fullscreen!=null){
            stage.removeView(fullscreen);
            fullscreen=null;
            var callback=exit;
            exit=null;
            callback.onCustomViewHidden();
        }
        if(!local) web.evaluateJavascript("window.BetterScreen?.leave()",null);
        if(Build.VERSION.SDK_INT>=28){
            var attrs=getWindow().getAttributes();
            attrs.layoutInDisplayCutoutMode=previousCutout;
            getWindow().setAttributes(attrs);
        }
        root.setBackgroundColor(0xff161719);
        var params=size(-1,-1,Gravity.TOP);
        params.bottomMargin=dp(60);
        stage.setLayoutParams(params);
        panel.setVisibility(View.VISIBLE);
        systemBars();
        setRequestedOrientation(previousOrientation);
    }
    void positionCaption(){
        int height=stage.getHeight();
        var lp=size(-2,-2,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin=Math.max(dp(4),Math.min(height-dp(40),(int)(height*captionGap)));
        caption.setLayoutParams(lp);
    }
    void expand(boolean on){
        if(on) leaveFull();
        expanded=on;
        panel.setLayoutParams(size(-1,on?-1:dp(60),Gravity.BOTTOM));
        if (on) panel.requestFocus();
        else { web.requestFocus(); autoFull(); }
    }
    JSONObject msg(String type,Object... fields){
        JSONObject obj=new JSONObject();
        try{
            obj.put("type",type);
            for(int i=0;i<fields.length;i+=2) obj.put((String)fields[i],fields[i+1]);
        }catch(JSONException ignored){}
        return obj;
    }
    void emit(JSONObject obj){
        runOnUiThread(()->{
            if(ready && !destroyed) panel.evaluateJavascript("window.receive(JSON.parse("+JSONObject.quote(obj.toString())+"))",null);
        });
    }
    void error(String text){emit(msg("error","text",text));}
    void player(String js){
        if (!local && hooks) web.evaluateJavascript("window.BetterPlayer && window.BetterPlayer."+js,null);
    }
    void action(JSONObject a) throws Exception {
        switch (a.getString("cmd")) {
            case "http" -> network.submit(a);
            case "abort" -> network.abort(a.getString("id"));
            case "ml" -> io.execute(()->{
                String id=a.optString("id");
                try{emit(msg("service","id",id,"text",engine.local(this,a)));}
                catch(Exception e){emit(msg("service","id",id,"error",true));}
            });
            case "browser" -> {
                Uri u=Uri.parse(a.getString("url"));
                if("https".equals(u.getScheme()))startActivity(new Intent(Intent.ACTION_VIEW,u));
            }
            case "plugin" -> {
                JSONObject packet=a.getJSONObject("packet");
                if(!local && full && !documentId.isEmpty() && documentId.equals(packet.getString("pageId")))
                    web.evaluateJavascript("window.BetterMobile?.(JSON.parse("+JSONObject.quote(packet.toString())+"))",null);
            }
            case "edition" -> {
                full=a.getBoolean("full");
                getPreferences(0).edit().putBoolean("full",full).apply();
                inject();
                edition();
                if(local)online();else web.reload();
            }
            case "expand" -> expand(a.getBoolean("on"));
            case "fullscreen" -> requestFull();
            case "open" -> {
                String url=a.optString("url",HOME).trim();
                if (!trusted(Uri.parse(url))) { error("请填写 Crunchyroll 的 HTTPS 链接");return; }
                online();
                web.loadUrl(url);
                emit(msg("close"));
            }
            case "refresh" -> {online();web.reload();emit(msg("close"));}
            case "seek" -> {
                double t=a.getDouble("time");
                if (local) movie.seekTo((int)(1000*t)); else player("seek("+t+")");
            }
            case "load" -> player("load("+JSONObject.quote(a.getString("episode"))+","+
                JSONObject.quote(a.getString("lang"))+","+a.getInt("token")+")");
            case "overlay" -> player("setOverlay("+a.getBoolean("on")+")");
            case "caption" -> {
                String text=a.getString("text");
                caption.setVisibility(text.isEmpty()?View.GONE:View.VISIBLE);
                if(text.isEmpty()) return;
                caption.setText(text);
                caption.setTextSize(a.getInt("size"));
                captionGap=a.getDouble("gap");
                positionCaption();
            }
            case "video","subtitle","export" -> {
                boolean save=a.has("text"), video=a.getString("cmd").equals("video");
                Intent intent=new Intent(save?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(save?"application/x-subrip":video?"video/*":"*/*");
                if(save){
                    pendingExport=a.getString("text");
                    intent.putExtra(Intent.EXTRA_TITLE,"BetterSubs.srt");
                }
                startActivityForResult(intent,save?EXPORT:video?VIDEO:SUB);
            }
            case "key" -> {
                engine.setKey(this,a.getString("url"),a.getString("key"));
                emit(msg("saved","key",engine.hasKey(this)));
            }
            case "cancel" -> { generation++;engine.cancel(); }
            case "translate" -> {
                int ticket=++generation;
                io.execute(()->{
                    if (ticket!=generation) return;
                    int token=a.optInt("token");
                    try{
                        JSONArray rows=engine.batch(this,a);
                        if(ticket==generation) emit(msg("result","token",token,"rows",rows));
                    }catch(Exception e){
                        if(ticket==generation) emit(msg("failure","token",token,"text",
                            e instanceof TranslatorEngine.Failure?e.getMessage():
                            a.optString("engine").equals("local")?"本地翻译失败，请检查模型下载和可用空间":"翻译失败，请检查网络、接口和返回格式"));
                    }
                });
            }
        }
    }
    static String read(InputStream in)throws IOException{
        try(in; var out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];
            for(int n;(n=in.read(buf))!=-1;){
                if(out.size()+n>8388608) throw new IOException();
                out.write(buf,0,n);
            }
            return out.toString("UTF-8");
        }
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==4 && picker!=null){
            Uri picked=result==RESULT_OK && data!=null?data.getData():null;
            picker.onReceiveValue(picked!=null && "content".equals(picked.getScheme())?new Uri[]{picked}:null);
            picker=null;
            return;
        }
        if(result!=RESULT_OK || data==null || data.getData()==null) return;
        Uri uri=data.getData();
        if(!"content".equals(uri.getScheme())) return;
        if(code==VIDEO){
            leaveFull();
            web.loadUrl("about:blank");
            local=true;
            edition();
            web.setVisibility(View.GONE);
            movie.setVisibility(View.VISIBLE);
            movie.setVideoURI(uri);
            movie.start();
            emit(msg("episode","episode","local-"+System.nanoTime()));
            emit(msg("close"));
            handler.removeCallbacks(tick);
            handler.post(tick);
            return;
        }
        io.execute(()->{
            try{
                if(code==EXPORT){
                    try(var out=getContentResolver().openOutputStream(uri,"wt")){
                        out.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                    }
                    pendingExport=null;
                    emit(msg("notice","text","已导出 SRT"));
                }else if(code==SUB){
                    String name="本地字幕";
                    try(var c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
                        if(c!=null && c.moveToFirst()) name=c.getString(0);
                    }
                    emit(msg("file","name",name,"text",read(getContentResolver().openInputStream(uri))));
                }
            }catch(Exception e){error("文件读写失败，字幕请使用 8 MB 以内的 UTF-8 文件");}
        });
    }
    final Runnable tick=new Runnable(){
        public void run(){
            if(!local || destroyed) return;
            emit(msg("clock","time",movie.getCurrentPosition()/1000.0,"bottom",1,"height",1));
            handler.postDelayed(this,100);
        }
    };
    void online(){
        leaveFull();
        if (!local) return;
        local=false;
        edition();
        movie.stopPlayback();
        movie.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(HOME);
        emit(msg("episode","episode",""));
    }
    @Override public void onBackPressed(){
        if(expanded) emit(msg("close"));
        else if(immersive) leaveFull();
        else if(local) online();
        else if(web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
    @Override protected void onPause(){
        foreground=false;
        rotation.disable();
        handler.removeCallbacks(confirmRotation);
        candidate=-1;
        super.onPause();
        web.onPause();
        if(local){
            wantsPlay=movie.isPlaying();
            movie.pause();
            handler.removeCallbacks(tick);
        }else web.evaluateJavascript("document.querySelector('video')?.pause()",null);
    }
    @Override protected void onResume(){
        super.onResume();
        foreground=true;
        if(rotation.canDetectOrientation()) rotation.enable();
        else {
            candidate=getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE?1:0;
            confirmRotation.run();
        }
        web.onResume();
        if(local){
            if(wantsPlay) movie.start();
            handler.removeCallbacks(tick);
            handler.post(tick);
        }
    }
    @Override protected void onDestroy(){
        destroyed=true;
        generation++;
        handler.removeCallbacksAndMessages(null);
        engine.cancel();
        network.close();
        io.shutdownNow();
        engine.close();
        movie.stopPlayback();
        stage.removeAllViews();
        root.removeAllViews();
        panel.destroy();
        web.destroy();
        super.onDestroy();
    }
}
