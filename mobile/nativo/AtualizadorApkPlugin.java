package br.com.arpol.sat;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * S.A.T — baixa o novo .apk e abre o instalador do Android.
 * (O Android sempre pede para o usuário tocar em "Instalar"; isso é uma regra de segurança do sistema.)
 */
@CapacitorPlugin(name = "AtualizadorApk")
public class AtualizadorApkPlugin extends Plugin {

    @PluginMethod
    public void baixarEInstalar(PluginCall call) {
        final String endereco = call.getString("url");
        final String token = call.getString("token", "");
        if (endereco == null) { call.reject("Endereço da atualização ausente"); return; }

        // Na primeira vez, o Android exige liberar "Instalar apps desconhecidos" para o S.A.T
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent ajustes = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            ajustes.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(ajustes);
            call.reject("PERMISSAO_INSTALAR");
            return;
        }

        new Thread(() -> {
            HttpURLConnection con = null;
            try {
                File pasta = new File(getContext().getCacheDir(), "atualizacao");
                if (!pasta.exists()) pasta.mkdirs();
                File destino = new File(pasta, "SAT-atualizacao.apk");
                if (destino.exists()) destino.delete();

                con = (HttpURLConnection) new URL(endereco).openConnection();
                con.setInstanceFollowRedirects(true);
                con.setConnectTimeout(20000);
                con.setReadTimeout(60000);
                if (token != null && !token.isEmpty()) con.setRequestProperty("Authorization", "Bearer " + token);
                int status = con.getResponseCode();
                if (status != 200) throw new Exception("servidor respondeu " + status);

                long total = con.getContentLengthLong();
                long recebido = 0;
                int ultimo = -1;
                byte[] buffer = new byte[64 * 1024];
                try (InputStream in = con.getInputStream(); OutputStream out = new FileOutputStream(destino)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                        recebido += n;
                        int pct = total > 0 ? (int) (recebido * 100 / total) : -1;
                        if (pct != ultimo) {
                            ultimo = pct;
                            JSObject p = new JSObject();
                            p.put("pct", pct);
                            notifyListeners("progresso", p);
                        }
                    }
                }
                if (recebido < 1_000_000) throw new Exception("arquivo de atualização inválido");

                Uri uri = FileProvider.getUriForFile(getContext(),
                        getContext().getPackageName() + ".fileprovider", destino);
                Intent instalar = new Intent(Intent.ACTION_VIEW);
                instalar.setDataAndType(uri, "application/vnd.android.package-archive");
                instalar.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(instalar);
                call.resolve();
            } catch (Exception e) {
                call.reject("Falha no download: " + e.getMessage());
            } finally {
                if (con != null) con.disconnect();
            }
        }).start();
    }
}
