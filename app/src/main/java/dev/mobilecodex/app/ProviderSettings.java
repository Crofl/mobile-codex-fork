package dev.mobilecodex.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.IOException;
import java.util.*;
import org.json.*;
import static dev.mobilecodex.app.core.Json.*;
import static dev.mobilecodex.app.core.Texts.t;

/** Explicit app-local defaults; never touches account credentials. Local model inference was removed. */
final class ProviderSettings {
    static final List<String> PROVIDERS=List.of("codex","claude","agy");
    // "local" stays reserved so an old "@local" mention can never be claimed as a new alias.
    private static final Set<String> RESERVED=Set.of("codex","claude","gemini","agy","antigravity","local","all","everyone","file","app");
    private final SharedPreferences prefs;
    ProviderSettings(Context context){prefs=context.getSharedPreferences("provider-defaults-v1",0);removeLocalLeftovers();}
    private JSONObject read(String key){return parse(prefs.getString(key,"{}"));}
    private void write(String key,JSONObject value)throws IOException{
        if(!prefs.edit().putString(key,value.toString()).commit())throw new IOException(t("설정을 저장하지 못했습니다."));
    }
    /** Drops defaults and endpoints saved by the removed local-model feature. Nothing else is touched. */
    private void removeLocalLeftovers(){
        try{
            JSONObject all=defaults();
            boolean changed=all.has("local");
            if(changed){all.remove("local");write("defaults",all);}
            if(prefs.contains("local")||changed)prefs.edit().remove("local").commit();
        }catch(Exception ignored){}
    }
    static String label(String provider){return switch(provider){case "codex"->"Codex";case "claude"->"Claude";case "agy"->"Gemini";default->throw new IllegalArgumentException("Unknown provider");};}
    JSONObject defaults(){return read("defaults");}
    JSONObject preference(String provider){
        if(!PROVIDERS.contains(provider))throw new IllegalArgumentException("Unknown provider");
        JSONObject value=defaults().optJSONObject(provider);
        return value==null?obj("name",label(provider),"alias","","model","","effort","","fastMode",false):value;
    }
    static String bounded(String value,int max)throws IOException{
        String text=value==null?"":value.trim();
        if(text.length()>max||text.codePoints().anyMatch(c->Character.isISOControl(c)||Character.getType(c)==Character.FORMAT))
            throw new IOException(t("설정 값이 올바르지 않습니다."));
        return text;
    }
    JSONObject saveDefault(JSONObject args)throws Exception{
        String provider=args.getString("provider");
        if(!PROVIDERS.contains(provider))throw new IOException(t("지원하지 않는 에이전트입니다."));
        JSONObject current=preference(provider);
        String name=bounded(args.optString("name",current.optString("name")),40);
        String alias=bounded(args.optString("alias",current.optString("alias")),32).toLowerCase(Locale.ROOT);
        String model=bounded(args.optString("model",current.optString("model")),256);
        String effort=bounded(args.optString("effort",current.optString("effort")),32);
        if(!alias.isBlank()&&(!alias.matches("[a-z][a-z0-9_-]{0,31}")||RESERVED.contains(alias)))
            throw new IOException(t("호출명은 예약어가 아닌 영문 이름으로 입력해 주세요."));
        if(!effort.isBlank()&&!Set.of("none","minimal","low","medium","high","xhigh","max","ultra").contains(effort))
            throw new IOException(t("추론 강도가 올바르지 않습니다."));
        if(model.equals("chatgpt-web:gpt-6-pro"))throw new IOException(t("지원하지 않는 모델입니다."));
        JSONObject all=defaults();
        for(String other:PROVIDERS){JSONObject row=all.optJSONObject(other);
            if(!other.equals(provider)&&!alias.isBlank()&&row!=null&&alias.equalsIgnoreCase(row.optString("alias")))
                throw new IOException(t("이미 사용 중인 호출명입니다."));}
        all.put(provider,obj("name",name.isBlank()?label(provider):name,"alias",alias,"model",model,"effort",effort,
            "fastMode",provider.equals("codex")&&args.optBoolean("fastMode",current.optBoolean("fastMode"))));
        write("defaults",all);return all;
    }
    JSONObject delegation(){return obj("enabled",prefs.getBoolean("quota-delegation-enabled",false),"threshold",Math.max(1,Math.min(50,prefs.getInt("quota-delegation-threshold",10))));}
    JSONObject saveDelegation(JSONObject args)throws Exception{
        int threshold=args.getInt("threshold");
        if(threshold<1||threshold>50)throw new IOException(t("자동 위임 기준은 1~50% 사이여야 합니다."));
        if(!prefs.edit().putBoolean("quota-delegation-enabled",args.getBoolean("enabled")).putInt("quota-delegation-threshold",threshold).commit())
            throw new IOException(t("설정을 저장하지 못했습니다."));
        return delegation();
    }
    boolean widgets(){return prefs.getBoolean("widgets",true);}
    void setWidgets(boolean enabled)throws IOException{if(!prefs.edit().putBoolean("widgets",enabled).commit())throw new IOException(t("설정을 저장하지 못했습니다."));}
}
