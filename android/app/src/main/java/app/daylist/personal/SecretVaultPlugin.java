package app.daylist.personal;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

@CapacitorPlugin(name="SecretVault")
public class SecretVaultPlugin extends Plugin {
    private String provider(PluginCall call){String value=call.getString("provider","");if(!value.matches("zhipu|deepseek|qwen|minimax|mimo|kimi|doubao"))throw new IllegalArgumentException();return value;}
    private android.content.SharedPreferences prefs(){return getContext().getSharedPreferences("XianjiEncryptedKeys",Context.MODE_PRIVATE);}
    private SecretKey key(boolean create)throws Exception{
        String alias=getContext().getPackageName()+".ai.credentials.v1";
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(!store.containsAlias(alias)){
            if(!create)throw new IllegalStateException();
            KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
            return generator.generateKey();
        }
        return (SecretKey)store.getKey(alias,null);
    }
    @PluginMethod public void getKey(PluginCall call){
        try{
            String provider=provider(call),encrypted=prefs().getString(provider,null);
            if(encrypted==null){call.resolve(new JSObject().put("key",""));return;}
            JSONObject record=new JSONObject(encrypted);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(record.getString("iv"),Base64.NO_WRAP)));
            cipher.updateAAD(provider.getBytes(StandardCharsets.UTF_8));
            String plain=new String(cipher.doFinal(Base64.decode(record.getString("ciphertext"),Base64.NO_WRAP)),StandardCharsets.UTF_8);
            call.resolve(new JSObject().put("key",plain));
        }catch(Exception ignored){call.reject("无法解密已保存的 Key，请重新填写或删除本机 Key");}
    }
    @PluginMethod public void setKey(PluginCall call){
        try{
            String provider=provider(call),plain=call.getString("key","").trim();if(plain.isEmpty()||plain.length()>4096)throw new IllegalArgumentException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key(true));cipher.updateAAD(provider.getBytes(StandardCharsets.UTF_8));
            String encrypted=Base64.encodeToString(cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
            JSONObject record=new JSONObject().put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).put("ciphertext",encrypted);
            if(!prefs().edit().putString(provider,record.toString()).commit())throw new IllegalStateException();call.resolve();
        }catch(Exception ignored){call.reject("Key 未能安全保存，请重试");}
    }
    @PluginMethod public void removeKey(PluginCall call){try{if(!prefs().edit().remove(provider(call)).commit())throw new IllegalStateException();call.resolve();}catch(Exception ignored){call.reject("本机 Key 删除失败，请重试");}}
}
