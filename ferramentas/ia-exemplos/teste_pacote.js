// Rode dentro de server/:  env -u SUPABASE_URL -u SUPABASE_KEY SAT_DATA_DIR=/tmp/x node teste_pacote.js
// Esperado: 1ª aplicação acrescenta; 2ª devolve null (não duplica).
const imp=require('./lib/implantacao.js');const fs=require('fs');
(async()=>{
  const pkg=JSON.parse(fs.readFileSync('dados/SEU-PACOTE.json','utf8'));
  await imp.criar({nome:'WTNU',modelo:'estrutura'},'t');
  // simula um projeto que já tem alguns ativos e pavimentos escritos de outro jeito
  await imp.editarDados('wtnu',d=>{d.pav.push(['1º ANDAR','1º Andar','já existia']);d.at.push({p:'1º ANDAR',l:'',t:'FC1-1P-01',d:'',s:'XYZ999',te:'FANCOIL',f:'HVAC',c:'Arpol',st:'',v:'',r:'cadastro antigo',o:'',a:''});},'t');
  const a0=(await imp.obter('wtnu')).dados;console.log('antes',a0.at.length,a0.pav.length,a0.prem.length,a0.rows.length);
  console.log(await imp.aplicarImp('wtnu',pkg));
  console.log(await imp.aplicarImp('wtnu',pkg));
  const d=(await imp.obter('wtnu')).dados;
  console.log('depois',d.at.length,d.pav.length,d.prem.length,d.rows.length,!!d.emp.img,d.emp);
  console.log(d.pav.map(p=>p[0]).join(' | '));
  console.log(d.at.find(a=>a.t==='FC1-1P-01'));
  console.log(d.at.filter(a=>a.p==='1º PAVIMENTO').length, d.at.filter(a=>a.p==='1º ANDAR').length);
  console.log(d.at.find(a=>a.t==='WT-UR-1SS-02'));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
