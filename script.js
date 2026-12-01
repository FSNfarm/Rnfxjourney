const $ = id => document.getElementById(id);
const today = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Jayapura'}).format(new Date());
const usd = new Intl.NumberFormat('id-ID', {style:'currency', currency:'USD'});
function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); }
  catch { return []; }
}
const tradeKey = 'aurum-backtest-v1';
let trades = read(tradeKey);
let period = 'day';
let editing = null;
const form = $('tradeForm');
$('date').value = today;
function save(key, records) {
  try { localStorage.setItem(key, JSON.stringify(records)); return true; }
  catch { $('status').textContent = 'Browser gagal menyimpan data.'; return false; }
}
function profit(t) {
  const value = (t.exit - t.entry) * t.size * (t.side === 'BUY' ? 1 : -1) - t.fee;
  return Math.round(value * 100) / 100;
}
function visibleTrades() {
  const length = {day:10, month:7, year:4}[period];
  const prefix = ($('date').value || today).slice(0,length);
  return trades.filter(t => t.date.startsWith(prefix) && (!$('method').value || t.method === $('method').value)).sort((a,b) => b.date.localeCompare(a.date));
}
function render() {
  const list = visibleTrades();
  renderRisk(list);
  const total = list.reduce((sum,t)=>sum + profit(t),0);
  $('pnl').textContent = usd.format(total);
  $('pnl').className = 'metric ' + (total > 0 ? 'pos' : total < 0 ? 'neg' : '');
  $('count').textContent = list.length;
  $('win').textContent = list.length ? (100 * list.filter(t=>profit(t)>0).length / list.length).toFixed(1) + '%' : '—';
  $('fees').textContent = usd.format(list.reduce((sum,t)=>sum+t.fee,0));
  const date = $('date').value || today;
  const options = {year:'numeric', timeZone:'UTC'};
  if(period !== 'year') options.month = 'long';
  if(period === 'day') options.day = 'numeric';
  $('periodLabel').textContent = new Intl.DateTimeFormat('id-ID',options).format(new Date(date+'T00:00:00Z'));
  const body = $('trades');
  body.replaceChildren();
  if (!list.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = 11;
    cell.textContent = 'Belum ada trade yang ditutup pada periode ini.';
  }
  for (const t of list) {
    const row = body.insertRow();
    [t.date,t.method,t.side,t.entry,t.exit,t.size,usd.format(profit(t)),usd.format(initialRisk(t)),number(inR(t)),t.note || '—'].forEach((value,index) => {
      const cell = row.insertCell();
      cell.textContent = value;
      if(index === 6) cell.className = profit(t) < 0 ? 'neg' : profit(t) > 0 ? 'pos' : '';
      if(index === 9) cell.className = 'notes';
    });
    const actions = row.insertCell();
    for (const [name, action] of [['Edit',()=>openTrade(t)],['Hapus',()=>{
      if(!confirm('Hapus trade ini dari jurnal?')) return;
      const remaining = trades.filter(x=>x.id!==t.id);
      if(save(tradeKey,remaining)){trades=remaining;renderMethods();render();}
    }]]) {
      const button = document.createElement('button');
      button.textContent = name;
      button.onclick = action;
      actions.append(button,' ');
    }
  }
}
function openTrade(t) {
  editing = t?.id ?? null;
  form.reset();
  $('formTitle').textContent = t ? 'Edit trade' : 'Catat trade';
  form.elements.date.value = $('date').value || today;
  if(t) for(const key of ['date','side','entry','exit','size','fee','note','method','balance','limit','stop','target']) form.elements[key].value=t[key] || (key === "fee" ? 0 : "");
  if (!t) form.elements.method.value = $('method').value;
  previewRisk();
  $('tradeDialog').showModal();
}
$('add').onclick=()=>openTrade();
$('close').onclick=()=>$('tradeDialog').close();
form.onsubmit = event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  for(const key of ['entry','exit','size','fee','balance','limit','stop','target']) data[key]=Number(data[key]);
  data.method = data.method.trim();
  const side = data.side === 'BUY' ? 1 : -1;
  const validStop = (data.entry-data.stop)*side > 0;
  const validTarget = !data.target || (data.target-data.entry)*side > 0;
  if (!data.method || !validStop || !validTarget) {
    $('preview').textContent = 'Isi nama metode. Untuk BUY, stop di bawah entry dan target di atas entry. Untuk SELL, berlaku sebaliknya.';
    return;
  }
  data.id = editing || crypto.randomUUID();
  data.order = trades.find(t=>t.id===editing)?.order ?? Date.now();
  if(!Number.isFinite(profit(data))) return;
  const updated = editing ? trades.map(t=>t.id===editing?data:t) : [...trades,data];
  if(!save(tradeKey,updated)) return;
  trades=updated;
  renderMethods();
  if ($("method").value) $("method").value = data.method;
  $('date').value=data.date;
  $('tradeDialog').close();
  $('status').textContent='Trade tersimpan.';
  render();
};
$('date').onchange=render;
document.querySelectorAll('[data-period]').forEach(button=>button.onclick=()=>{
  period=button.dataset.period;
  document.querySelectorAll('[data-period]').forEach(item=>item.setAttribute('aria-pressed',item===button));
  render();
});
$('export').onclick=()=>{
  const rows=[['tanggal_tutup_WIT','metode','posisi','entry_USD','exit_USD','stop_USD','target_USD','ukuran_oz','biaya_USD','modal_USD','batas_risiko_persen','risiko_awal_USD','pnl_bersih_USD','hasil_R','catatan']];
  for(const t of visibleTrades()) rows.push([t.date,t.method,t.side,t.entry,t.exit,t.stop,t.target || "",t.size,t.fee,t.balance,t.limit,initialRisk(t),profit(t),inR(t),t.note]);
  const csv=rows.map(row=>row.map(value=>{
    let s=String(value);
    if(typeof value==='string' && /^[\s]*[=+@-]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='aurum-'+period+'-'+($('date').value||today)+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
const fields = form.elements;
const number = (n, digits=2) => new Intl.NumberFormat('id-ID', {maximumFractionDigits:digits}).format(n);
const initialRisk = t => Math.abs(t.entry - t.stop) * t.size + t.fee;
const inR = t => profit(t) / initialRisk(t);

function renderRisk(list) {
  const risks = list.map(t => 100 * initialRisk(t) / t.balance);
  const wins = list.filter(t => profit(t) > 0).length;
  const losses = list.filter(t => profit(t) < 0).length;
  const over = list.filter((t,i) => risks[i] > t.limit).length;
  const planned = list.filter(t=>t.target > 0);
  let net = 0, peak = 0, drawdown = 0;
  for (const trade of [...list].reverse().sort((a,b)=>a.date.localeCompare(b.date)||a.order-b.order)) {
    net += profit(trade);
    peak = Math.max(peak,net);
    drawdown = Math.max(drawdown,peak-net);
  }
  $('risk').textContent = list.length ? 'Risiko awal tertinggi: '+number(Math.max(...risks))+'% modal · '+over+' melebihi batas pribadi' : 'Risiko awal: —';
  $('rr').textContent = planned.length ? 'Rata-rata target: '+number(planned.reduce((sum,t)=>sum+(Math.abs(t.target-t.entry)*t.size-t.fee)/initialRisk(t),0)/planned.length)+' R' : 'Rata-rata target: —';
  $('expectancy').textContent = list.length ? 'Expectancy: '+number(list.reduce((sum,t)=>sum+inR(t),0)/list.length)+' R/trade' : 'Expectancy: —';
  $('drawdown').textContent = 'Drawdown maksimum: '+(list.length ? usd.format(drawdown) : '—');
  $('breakdown').textContent = 'Menang '+wins+' · Kalah '+losses+' · Impas '+(list.length-wins-losses);
}
function renderMethods() {
  const select = $('method');
  const selected = select.value;
  select.replaceChildren(new Option('Semua metode',''));
  for (const name of [...new Set(trades.map(t=>t.method))].sort()) select.add(new Option(name,name));
  if ([...select.options].some(option=>option.value===selected)) select.value=selected;
}
function previewRisk() {
  const entry=+fields.entry.value, stop=+fields.stop.value, size=+fields.size.value;
  const fee=+fields.fee.value, balance=+fields.balance.value, limit=+fields.limit.value;
  const risk=Math.abs(entry-stop)*size+fee;
  if (!(entry && stop && size && balance && limit)) {
    $('preview').textContent='';
    return;
  }
  const pct = risk/balance*100;
  $('preview').textContent='Risiko awal '+usd.format(risk)+' ('+number(pct)+'% modal)'+(pct>limit?' · Melebihi batas pribadi.':'');
}
form.addEventListener('input',previewRisk);
$('method').onchange=render;
renderMethods();
render();
