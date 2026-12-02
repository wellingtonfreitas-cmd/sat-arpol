// Ajusta o projeto Android gerado pelo Capacitor:
//  - permissões de microfone, voz e instalação de atualizações
//  - plugin nativo de atualização (AtualizadorApk)
//  - número da versão (vem de web/versao.js)
const fs = require('fs');
const path = require('path');

const APP = 'android/app';
// SAT_LOJA=play gera a versão da Google Play: sem atualizador próprio (a Play Store atualiza),
// mirando o Android 16 (API 36) e assinada com a chave de upload.
const LOJA = process.env.SAT_LOJA || '';
const PACOTE = 'br/com/arpol/sat';

// 1) AndroidManifest
const arqManifest = `${APP}/src/main/AndroidManifest.xml`;
let xml = fs.readFileSync(arqManifest, 'utf8');
const permissoes = [
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.INTERNET',
  ...(LOJA === 'play' ? [] : ['android.permission.REQUEST_INSTALL_PACKAGES']),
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
if (LOJA === 'play') xml = xml.replace(/\s*<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"\s*\/>/g, '');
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

// 3) Plugins nativos + registro na MainActivity
//    AudioModo: em todas as versões (som normal depois da conversa em tempo real)
//    AtualizadorApk: só na instalação direta (a Play Store não permite autoatualização)
const dirJava = `${APP}/src/main/java/${PACOTE}`;
fs.copyFileSync('nativo/AudioModoPlugin.java', `${dirJava}/AudioModoPlugin.java`);
if (LOJA !== 'play') fs.copyFileSync('nativo/AtualizadorApkPlugin.java', `${dirJava}/AtualizadorApkPlugin.java`);
fs.writeFileSync(`${dirJava}/MainActivity.java`, `package br.com.arpol.sat;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AudioModoPlugin.class);
${LOJA !== 'play' ? '        registerPlugin(AtualizadorApkPlugin.class);\n' : ''}        super.onCreate(savedInstanceState);
    }
}
`);

// 4) Versão do app (ex.: "1" -> versionName "SAT V.1", versionCode 10000)
const versao = fs.readFileSync('../web/versao.js', 'utf8').match(/'([\d.]+)'/)[1];
const [a = 0, b = 0, c = 0] = versao.split('.').map(Number);
const codigo = a * 10000 + b * 100 + c;
const arqGradle = `${APP}/build.gradle`;
let g = fs.readFileSync(arqGradle, 'utf8');
g = g.replace(/versionCode\s+\d+/, `versionCode ${codigo}`).replace(/versionName\s+"[^"]*"/, `versionName "CTA V.${versao}"`);
// 5b) Versão da Play Store: canal "play", Android 16 e assinatura de upload (release)
if (LOJA === 'play') {
  fs.writeFileSync('www/loja.js', "window.SAT_LOJA = 'play';\n");
  const lojaAndroid = `${APP}/src/main/assets/public`;
  if (fs.existsSync(lojaAndroid)) fs.writeFileSync(`${lojaAndroid}/loja.js`, "window.SAT_LOJA = 'play';\n");
  const vars = 'android/variables.gradle';
  if (fs.existsSync(vars)) {
    let v = fs.readFileSync(vars, 'utf8');
    v = v.replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 36').replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 36');
    fs.writeFileSync(vars, v);
  }
  const raiz = 'android/build.gradle';
  let r = fs.readFileSync(raiz, 'utf8');
  r = r.replace(/com\.android\.tools\.build:gradle:[\d.]+/, 'com.android.tools.build:gradle:8.9.1');
  fs.writeFileSync(raiz, r);
  if (!g.includes('SAT_UPLOAD')) {
    g = g.replace(/android\s*\{/, `android {
    // SAT_UPLOAD
    signingConfigs {
        release {
            storeFile file("../../assinatura/upload.keystore")
            storePassword System.getenv("SAT_UPLOAD_SENHA") ?: new File(rootDir, "../assinatura/upload.senha").text.trim()
            keyAlias "sat-upload"
            keyPassword System.getenv("SAT_UPLOAD_SENHA") ?: new File(rootDir, "../assinatura/upload.senha").text.trim()
        }
    }`);
    g = g.replace(/buildTypes\s*\{\s*release\s*\{/, 'buildTypes {\n        release {\n            signingConfig signingConfigs.release');
  }
  console.log('Versão Play Store: API 36, sem atualizador próprio, assinatura de upload.');
}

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
