// Ajusta o projeto Android gerado pelo Capacitor:
//  - permissões de microfone, voz e instalação de atualizações
//  - plugin nativo de atualização (AtualizadorApk)
//  - número da versão (vem de web/versao.js)
const fs = require('fs');
const path = require('path');

const APP = 'android/app';
const PACOTE = 'br/com/arpol/sat';

// 1) AndroidManifest
const arqManifest = `${APP}/src/main/AndroidManifest.xml`;
let xml = fs.readFileSync(arqManifest, 'utf8');
const permissoes = [
  'android.permission.RECORD_AUDIO',
  'android.permission.INTERNET',
  'android.permission.REQUEST_INSTALL_PACKAGES',
];
for (const p of permissoes) {
  if (!xml.includes(`"${p}"`)) xml = xml.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
}
if (!xml.includes('android.speech.RecognitionService')) {
  xml = xml.replace('</manifest>', `    <queries>
        <intent><action android:name="android.speech.RecognitionService" /></intent>
        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>
    </queries>\n</manifest>`);
}
fs.writeFileSync(arqManifest, xml);

// 2) FileProvider precisa enxergar a pasta de cache (onde o .apk novo é salvo)
const arqPaths = `${APP}/src/main/res/xml/file_paths.xml`;
if (fs.existsSync(arqPaths)) {
  let p = fs.readFileSync(arqPaths, 'utf8');
  if (!p.includes('<cache-path')) p = p.replace('</paths>', '    <cache-path name="sat_cache" path="." />\n</paths>');
  fs.writeFileSync(arqPaths, p);
} else {
  fs.mkdirSync(path.dirname(arqPaths), { recursive: true });
  fs.writeFileSync(arqPaths, '<?xml version="1.0" encoding="utf-8"?>\n<paths>\n    <cache-path name="sat_cache" path="." />\n</paths>\n');
}
if (!xml.includes('androidx.core.content.FileProvider')) {
  xml = fs.readFileSync(arqManifest, 'utf8').replace('</application>', `    <provider android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider" android:exported="false" android:grantUriPermissions="true">
            <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />
        </provider>
    </application>`);
  fs.writeFileSync(arqManifest, xml);
}

// 3) Plugin nativo de atualização + registro na MainActivity
const dirJava = `${APP}/src/main/java/${PACOTE}`;
fs.copyFileSync('nativo/AtualizadorApkPlugin.java', `${dirJava}/AtualizadorApkPlugin.java`);
fs.writeFileSync(`${dirJava}/MainActivity.java`, `package br.com.arpol.sat;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtualizadorApkPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`);

// 4) Versão do app (ex.: "1" -> versionName "SAT V.1", versionCode 10000)
const versao = fs.readFileSync('../web/versao.js', 'utf8').match(/'([\d.]+)'/)[1];
const [a = 0, b = 0, c = 0] = versao.split('.').map(Number);
const codigo = a * 10000 + b * 100 + c;
const arqGradle = `${APP}/build.gradle`;
let g = fs.readFileSync(arqGradle, 'utf8');
g = g.replace(/versionCode\s+\d+/, `versionCode ${codigo}`).replace(/versionName\s+"[^"]*"/, `versionName "SAT V.${versao}"`);
// 5) Assinatura fixa: sempre a mesma chave (sem isso o Android recusa as atualizações)
if (!g.includes('SAT_ASSINATURA')) {
  g = g.replace(/android\s*\{/, `android {
    // SAT_ASSINATURA
    signingConfigs {
        debug {
            storeFile file(System.getenv("SAT_KEYSTORE") ?: "../../assinatura/sat.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }`);
}
fs.writeFileSync(arqGradle, g);

console.log(`Android ajustado: SAT V.${versao} (código ${codigo}), voz, atualização e permissões.`);
