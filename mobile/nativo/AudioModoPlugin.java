package br.com.arpol.sat;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

/**
 * CTA CYBER BOT — controla o modo de áudio do Android na conversa em tempo real.
 * chamada(): voz pelo alto-falante durante a conversa.
 * normal():  devolve o áudio ao modo normal quando a conversa termina (evita o app ficar "mudo").
 */
@CapacitorPlugin(name = "AudioModo")
public class AudioModoPlugin extends Plugin {

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @PluginMethod
    public void chamada(PluginCall call) {
        try {
            AudioManager am = audio();
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            if (Build.VERSION.SDK_INT >= 31) {
                List<AudioDeviceInfo> dispositivos = am.getAvailableCommunicationDevices();
                for (AudioDeviceInfo d : dispositivos) {
                    if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { am.setCommunicationDevice(d); break; }
                }
            } else {
                am.setSpeakerphoneOn(true);
            }
        } catch (Exception ignorado) { }
        call.resolve();
    }

    @PluginMethod
    public void normal(PluginCall call) {
        try {
            AudioManager am = audio();
            if (Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice();
            else am.setSpeakerphoneOn(false);
            am.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception ignorado) { }
        call.resolve();
    }
}
