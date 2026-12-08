/* ===== config ===== */
const CATS=["Office","Travel","IT","Food","Maintenance","Other"];
const TABS=[["Procurement","Procurement","cart"],["Claim","Claims","card"],["Overview","Overview","chart"]];
const KEY="pch_v1";
/* Seed settings: fill in so every copy shares the same approvers and email service. */
const SEED={approvers:[{name:"",email:"",pin:""},{name:"",email:"",pin:""}],mail:{service:"",template:"",key:"",siteUrl:""},urgentDays:21};
const SORTS={
  urgent:(a,b)=>(!!b.urgent-!!a.urgent)||(b.date||"").localeCompare(a.date||"")||(b.created||0)-(a.created||0),
  old:(a,b)=>(a.date||"").localeCompare(b.date||"")||(a.created||0)-(b.created||0),
  high:(a,b)=>b.total-a.total,
  low:(a,b)=>a.total-b.total
};
/* ===== utils ===== */
const $=i=>document.getElementById(i);
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
const fmt=n=>"RM "+Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const safeUrl=u=>/^https:\/\//i.test(u||"")?u:"";
const mkey=r=>(r.date||new Date(r.created||Date.now()).toISOString().slice(0,10)).slice(0,7);
const curMon=()=>new Date().toISOString().slice(0,7);
const doneWord=t=>t==="Claim"?"Reimbursed":"Purchased";
function dl(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
const NS="http://www.w3.org/2000/svg";
const CATICON={Office:"building",Travel:"plane",IT:"laptop",Food:"utensils",Maintenance:"hammer",Other:"tag"};
function ic(name){const s=document.createElementNS(NS,"svg");s.setAttribute("class","ic");s.setAttribute("aria-hidden","true");const u=document.createElementNS(NS,"use");u.setAttribute("href","#i-"+name);s.appendChild(u);return s}
function ib(tag,cls,icon,text){const e=el(tag,cls);if(icon)e.appendChild(ic(icon));if(text!=null)e.appendChild(document.createTextNode(text));return e}
function setBtn(id,icon,text){const b=$(id);b.textContent="";b.appendChild(ic(icon));b.appendChild(document.createTextNode(text))}
function toast(msg,kind){const t=el("div","toast"+(kind==="err"?" err":""),msg);$("toasts").appendChild(t);setTimeout(()=>t.remove(),kind==="err"?5000:2600)}
/* ===== store ===== */
let raw=[],decs={},cmts={},budgets={},notes=[],rows=[];
let approver=null;
let local=true;
let isChecker=false,myId="",tab="Procurement",review=false,editId=null,rejId=null,pic="",rec="";
const sel=new Set(),openC=new Set(),openT=new Set(),drafts={};
let warned=false;
function persist(){try{localStorage.setItem(KEY,JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets,notes:notes}))}catch(e){if(!warned){warned=true;toast("Browser storage is full or blocked. Download a backup and remove some pictures.","err")}}}
function loadStore(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s){raw=s.raw||[];decs=s.decs||{};cmts=s.cmts||{};budgets=s.budgets||{};notes=s.notes||[]}}catch(e){}}
function getMe(){try{let i=localStorage.getItem("pch_me");if(!i){i="u"+Math.random().toString(36).slice(2);localStorage.setItem("pch_me",i)}return i}catch(e){return"u0"}}
function recompute(){
  rows=raw.map(r=>{const d=decs[r.id]||{},qty=r.qty||1,status=d.status||"Pending",paid=!!d.paid&&status==="Approved";
    return Object.assign({},r,{qty:qty,total:qty*Number(r.price||0)+Number(r.ship||0),cat:r.cat||"Other",status:status,reason:d.reason||"",apBy:d.ap||"",state:paid?"Done":status})});
  persist();
}
/* ---------- writes ---------- */
/* Rules: purchased/reimbursed entries are locked. Rejected entries cannot be approved: the requester must resubmit. */
function decide(id,status,reason,paid){
  const old=decs[id]||{};
  if(old.paid&&!(status==="Approved"&&paid)){toast("Already "+(doneWord((rows.find(x=>x.id===id)||{}).type)).toLowerCase()+": this entry is locked.","err");return Promise.resolve()}
  if(old.status==="Rejected"&&status==="Approved"){toast("Rejected entries must be resubmitted by the requester first.","err");return Promise.resolve()}
  const v={status:status,reason:reason||"",paid:!!paid,ap:approver?approver.name:"",at:Date.now()};
  const r=rows.find(x=>x.id===id);
  if(r&&(status!==(old.status||"Pending")||!!paid!==!!old.paid))notify("decision",r,{what:paid?doneWord(r.type):status,reason:v.reason});
  decs[id]=v;recompute();render();return Promise.resolve();
}
function del(id){raw=raw.filter(r=>r.id!==id);recompute();render()}
function overMsg(r){
  const b=Number(budgets[r.cat]||0);if(!b)return"";
  const m=mkey(r),spent=rows.filter(x=>x.id!==r.id&&x.cat===r.cat&&mkey(x)===m&&(x.state==="Approved"||x.state==="Done")).reduce((a,x)=>a+x.total,0);
  return spent+r.total>b?r.cat+" budget for "+m+" would reach "+fmt(spent+r.total)+" of "+fmt(b)+".":"";
}
function postComment(id,text){
  const c={eid:id,text:text,chk:isChecker,who:approver?approver.name:"",uid:myId,at:Date.now()};
  (cmts[id]=cmts[id]||[]).push(c);persist();
  const r=rows.find(x=>x.id===id);if(r)notify("comment",r,{text:text,chk:isChecker});
  render();
}
/* ===== list ===== */
function drawTabs(){
  const tb=$("tabs");tb.textContent="";
  TABS.forEach(t=>{
    const b=ib("button","tab"+(tab===t[0]?" on":""),t[2],t[1]);
    if(t[0]!=="Overview"){
      const n=rows.filter(r=>r.type===t[0]).length,p=rows.filter(r=>r.type===t[0]&&r.state==="Pending").length;
      b.appendChild(el("i",p&&isChecker?"w":"",p&&isChecker?p+" to review":String(n)));
    }
    b.onclick=()=>{tab=t[0];review=false;sel.clear();render()};tb.appendChild(b);
  });
}
function render(){drawTabs();drawBell();const ov=tab==="Overview";$("lv").hidden=ov;$("ov").hidden=!ov;ov?drawOverview():drawList()}
function drawList(){
  const mine=rows.filter(r=>r.type===tab);
  drawDesk();
  const q=$("q").value.toLowerCase(),fs=$("fs").value,fc=$("fc").value;
  let vis=mine.filter(r=>(review?r.state==="Pending":(!fs||r.state===fs))&&(!fc||r.cat===fc)&&(!q||[r.item,r.by,r.note,r.reason,r.cat].join(" ").toLowerCase().includes(q)));
  vis.sort(review?SORTS.old:(SORTS[$("so").value]||SORTS.urgent));
  const sum=s=>mine.filter(r=>!s||r.state===s).reduce((a,r)=>a+r.total,0);
  const st=$("stats");st.textContent="";
  [["Total",sum()],["Pending",sum("Pending")],["Approved (awaiting)",sum("Approved")],[doneWord(tab),sum("Done")],["Rejected",sum("Rejected")]].forEach((x,i)=>{
    const d=el("div","stat s"+i);const si=el("div","si");si.appendChild(ic(["wallet","clock","circlecheck","flag","ban"][i]));d.appendChild(si);d.appendChild(el("span",null,x[0]));d.appendChild(el("b",null,fmt(x[1])));st.appendChild(d)});
  setBtn("add","plus","Add "+(tab==="Claim"?"claim":"procurement"));
  const pend=mine.filter(r=>r.state==="Pending").length;
  const rv=$("rv");rv.textContent="Needs review ("+pend+")";rv.className="rv"+(review?" on":"");
  const seen={},dups=new Set();
  rows.slice().sort((a,b)=>(a.created||0)-(b.created||0)).forEach(r=>{
    ["i:"+(r.item||"").trim().toLowerCase(),r.link?"l:"+r.link.trim().toLowerCase():""].forEach(k=>{if(!k)return;if(seen[k]&&seen[k]!==r.id)dups.add(r.id);else seen[k]=r.id});
  });
  const bk=$("bulk");bk.textContent="";
  if(isChecker&&pend&&tab==="Claim"){
    bk.hidden=false;
    const all=el("button",null,"Select all pending");all.onclick=()=>{mine.filter(r=>r.state==="Pending").forEach(r=>sel.add(r.id));render()};bk.appendChild(all);
    if(sel.size){
      const ap=ib("button","p","check","Approve selected ("+sel.size+")");
      ap.onclick=()=>{if(!confirm("Approve "+sel.size+" entries?"))return;[...sel].forEach(id=>decide(id,"Approved","",false));sel.clear();render()};
      bk.appendChild(ap);const cl=el("button",null,"Clear");cl.onclick=()=>{sel.clear();render()};bk.appendChild(cl);
    }
  }else bk.hidden=true;
  const L=$("list");L.textContent="";
  if(!vis.length){
    const e=el("div","empty");e.appendChild(ic("inbox"));e.appendChild(document.createTextNode(review?"Nothing waiting for review":mine.length?"No matches.":"Nothing here yet. Click the Add button to start."));
    if(!raw.length){e.appendChild(document.createElement("br"));const b=el("button",null,"Load sample data");b.style.marginTop="10px";b.onclick=loadSample;e.appendChild(b)}
    L.appendChild(e);return}
  vis.forEach(r=>{
    const it=el("div","item "+r.state+(r.urgent?" urg":""));
    if(isChecker&&r.state==="Pending"&&tab==="Claim"){const c=el("input","chk");c.type="checkbox";c.checked=sel.has(r.id);c.onchange=()=>{c.checked?sel.add(r.id):sel.delete(r.id);drawList()};it.appendChild(c)}
    let th;
    if(r.pic){th=el("img","th");th.src=r.pic;th.alt=r.item||"";th.onclick=()=>{$("big").src=r.pic;$("imgd").showModal()}}
    else{th=el("div","th");th.appendChild(ic(tab==="Claim"?"card":"package"))}
    const mid=el("div","mid");
    mid.appendChild(el("div","t",r.item));
    const meta=el("div","m");
    if(r.urgent)meta.appendChild(ib("span","badge b-urg","flame","Urgent"));
    meta.appendChild(ib("span","badge b-"+r.state,{Pending:"clock",Approved:"circlecheck",Rejected:"ban",Done:"flag"}[r.state],r.state==="Done"?doneWord(r.type):r.state==="Approved"?"Approved · awaiting "+(r.type==="Claim"?"reimbursement":"purchase"):r.state));
    meta.appendChild(ib("span","badge b-cat cat-"+r.cat,CATICON[r.cat]||"tag",r.cat));
    if(dups.has(r.id))meta.appendChild(ib("span","badge b-dup","alert","Possible duplicate"));
    mid.appendChild(meta);
    const who=el("div","who"),av=el("span","av",(r.by||"?").trim().slice(0,1).toUpperCase());
    av.style.setProperty("--h",String([...(r.by||"")].reduce((a,c)=>a+c.charCodeAt(0),0)*37%360));
    who.appendChild(av);who.appendChild(document.createTextNode([r.by,r.date].filter(Boolean).join(" · ")));mid.appendChild(who);
    if(r.type==="Procurement"&&r.stock!=null)mid.appendChild(factsBox(r));
    if(r.opts&&r.opts.length){const co=chosenOpt(r);mid.appendChild(ib("div","m nt",co.type==="store"?"store":"globe","Recommended: "+co.where+" · "+fmt(r.total)+" · "+(Number(co.days)===0?"same day":co.days+" day(s)")));if(openT.has(r.id))mid.appendChild(compareTable(r))}
    if(r.note)mid.appendChild(ib("div","m nt","note",r.note));
    if(r.state==="Rejected"&&r.reason){const w=el("div","why");w.appendChild(el("b",null,"Reason for rejection"));w.appendChild(document.createTextNode(r.reason));mid.appendChild(w)}
    if(r.apBy&&r.state!=="Pending")mid.appendChild(ib("div","m nt","shield",(r.state==="Rejected"?"Rejected":r.state==="Done"?doneWord(r.type):"Approved")+" by "+r.apBy));
    const u=safeUrl(r.link);
    if(u){const a=ib("a","link","external","Open link");a.href=u;a.target="_blank";a.rel="noopener noreferrer";mid.appendChild(a)}
    if(r.receipt){const b=ib("a","link r","receipt","Receipt");b.href="#";b.onclick=e=>{e.preventDefault();$("big").src=r.receipt;$("imgd").showModal()};mid.appendChild(b)}
    const acts=el("div","acts"),mine2=r.uid&&r.uid===myId;
    if(isChecker){
      if(r.state==="Pending"){const b=ib("button","ok","check","Approve");b.onclick=()=>openApprove(r);acts.appendChild(b)}
      if(r.state==="Pending"||r.state==="Approved"){const b=ib("button","no","x","Reject");b.onclick=()=>openReject(r);acts.appendChild(b)}
      if(r.state==="Approved"){const b=ib("button","dn","flag","Mark "+doneWord(r.type).toLowerCase());b.onclick=()=>decide(r.id,"Approved","",true);acts.appendChild(b)}
      if(r.state==="Approved"){const b=ib("button",null,"undo","Pending");b.onclick=()=>decide(r.id,"Pending","",false);acts.appendChild(b)}
      if(r.state==="Done")acts.appendChild(ib("span","m nt","lock","Completed and locked"));
      if(r.state==="Rejected")acts.appendChild(ib("span","m nt","clock","Waiting for the requester to resubmit"));
    }
    if(r.state==="Rejected"&&mine2&&!isChecker){const b=ib("button","p","repeat","Resubmit");b.onclick=()=>openForm(r);acts.appendChild(b)}
    if((isChecker&&r.state!=="Done")||(mine2&&r.state==="Pending")){
      const e=ib("button",null,"pencil","Edit");e.onclick=()=>openForm(r);acts.appendChild(e);
      const d=ib("button",null,"trash","Delete");d.onclick=()=>{if(confirm("Delete this entry?"))del(r.id)};acts.appendChild(d);
    }
    if(r.opts&&r.opts.length){const b=ib("button",null,"table","Compare options");b.onclick=()=>{openT.has(r.id)?openT.delete(r.id):openT.add(r.id);drawList()};acts.appendChild(b)}
    if(r.state!=="Pending"){const b=ib("button",null,"repeat","Reorder");b.onclick=()=>openForm(r,"reorder");acts.appendChild(b)}
    const list=(cmts[r.id]||[]).slice().sort((a,b)=>a.at-b.at);
    const cb=ib("button",null,"comment",String(list.length));cb.onclick=()=>{openC.has(r.id)?openC.delete(r.id):openC.add(r.id);drawList()};acts.appendChild(cb);
    mid.appendChild(acts);
    const pr=el("div","pr");pr.appendChild(el("div","price",fmt(r.total)));
    if(r.qty>1||r.ship)pr.appendChild(el("div","m",r.qty+" × "+fmt(r.price)+(r.ship?" + "+fmt(r.ship)+" delivery":"")));
    it.appendChild(th);it.appendChild(mid);it.appendChild(pr);
    if(openC.has(r.id)){
      const cm=el("div","cm");
      list.forEach(c=>{const d=el("div","c"+(c.chk?" chk2":""));d.appendChild(el("small",null,(c.chk?"Approver"+(c.who?" · "+c.who:""):"Requester")+" · "+new Date(c.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));d.appendChild(document.createTextNode(c.text));cm.appendChild(d)});
      const row=el("div","row"),inp=document.createElement("input");inp.placeholder=isChecker?"Ask a question, e.g. any cheaper option?":"Reply…";inp.maxLength=300;inp.value=drafts[r.id]||"";
      inp.oninput=()=>{drafts[r.id]=inp.value};
      const send=el("button","p","Send");send.style.flex="none";
      const go=()=>{const t=inp.value.trim();if(!t)return;drafts[r.id]="";inp.blur();postComment(r.id,t)};
      send.onclick=go;inp.onkeydown=e=>{if(e.key==="Enter")go()};
      row.appendChild(inp);row.appendChild(send);cm.appendChild(row);it.appendChild(cm);
    }
    L.appendChild(it);
  });
}
/* ===== overview ===== */
function barRows(box,pairs){
  box.textContent="";
  if(!pairs.length){box.appendChild(el("p","m","No approved spending yet."));return}
  const mx=Math.max.apply(null,pairs.map(p=>p[1]))||1;
  pairs.forEach(p=>{const r=el("div","hr");r.appendChild(el("span",null,p[0]));const t=el("div","tr"),f=el("div");f.style.width=Math.max(3,p[1]/mx*100)+"%";t.appendChild(f);r.appendChild(t);r.appendChild(el("span",null,fmt(p[1])));box.appendChild(r)});
}
function drawOverview(){
  const ms=new Set(raw.map(mkey));ms.add(curMon());
  const sm=$("mon"),prev=sm.dataset.init?sm.value:curMon();
  sm.textContent="";const all=el("option",null,"All months");all.value="";sm.appendChild(all);
  [...ms].sort().reverse().forEach(m=>{const o=el("option",null,m);o.value=m;sm.appendChild(o)});
  sm.value=[...ms].includes(prev)||prev===""?prev:curMon();sm.dataset.init="1";
  const m=sm.value,ap=rows.filter(r=>r.state==="Approved"||r.state==="Done"),inM=ap.filter(r=>!m||mkey(r)===m);
  const bx=$("buds");bx.textContent="";
  const act=CATS.filter(c=>Number(budgets[c]||0)>0);
  if(!m)bx.appendChild(el("p","m","Pick a month to see budget usage."));
  else if(!act.length)bx.appendChild(el("p","m",isChecker?"No budgets set. Click “Set budgets”.":"No budgets set yet."));
  else act.forEach(c=>{
    const b=Number(budgets[c]),sp=rows.filter(r=>r.cat===c&&mkey(r)===m&&(r.state==="Approved"||r.state==="Done")).reduce((a,r)=>a+r.total,0),
      pd=rows.filter(r=>r.cat===c&&mkey(r)===m&&r.state==="Pending").reduce((a,r)=>a+r.total,0),pc=sp/b;
    const w=el("div","br"),lb=el("div","lb");
    lb.appendChild(el("b",null,c));lb.appendChild(el("span",null,fmt(sp)+" of "+fmt(b)+" ("+Math.round(pc*100)+"%)"+(pc>=1?" · Over budget":pc>=.8?" · Near limit":"")+(pd?" · "+fmt(pd)+" pending":"")));
    const tr=el("div","track"),f=el("div","fill"+(pc>=1?" o":pc>=.8?" w":""));f.style.width=Math.min(100,pc*100)+"%";
    const f2=el("div","fill pd");f2.style.width=Math.min(100-Math.min(100,pc*100),pd/b*100)+"%";
    tr.appendChild(f);tr.appendChild(f2);w.appendChild(lb);w.appendChild(tr);bx.appendChild(w);
  });
  const agg=(list,key)=>{const o={};list.forEach(r=>{const k=key(r)||"—";o[k]=(o[k]||0)+r.total});return Object.keys(o).map(k=>[k,o[k]])};
  barRows($("c1"),agg(ap,mkey).sort((a,b)=>a[0]<b[0]?-1:1).slice(-6));
  barRows($("c2"),agg(inM,r=>r.cat).sort((a,b)=>b[1]-a[1]));
  barRows($("c3"),agg(inM,r=>(r.by||"").trim()).sort((a,b)=>b[1]-a[1]).slice(0,8));
}
$("mon").onchange=drawOverview;
$("exp").onclick=()=>{
  const m=$("mon").value,q=s=>'"'+String(s==null?"":s).replace(/"/g,'""')+'"';
  const list=rows.filter(r=>(r.state==="Approved"||r.state==="Done")&&(!m||mkey(r)===m)).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
  if(!list.length){toast("No approved entries for that month.");return}
  const lines=[["Date","Type","Category","Item","Qty","Unit price (RM)","Total (RM)","Requested by","Status","Approved by","Purpose","Existing stock","Monthly use","Date of usage","Preferred brand","Other specs","Usage","Urgent reason","Chosen where","Delivery (RM)","Arrives in (days)","Why this option","Link","Note"].join(",")];
  list.forEach(r=>{const o=r.opts&&r.opts.length?chosenOpt(r):null;lines.push([r.date,r.type,r.cat,r.item,r.qty,Number(r.price).toFixed(2),r.total.toFixed(2),r.by,r.state==="Done"?doneWord(r.type):"Approved",r.apBy,r.purpose,r.stock,r.monthly,r.need,r.brand,r.specs,usageText(r),r.urgWhy,o?o.where:"",r.ship,o?o.days:"",r.recWhy,r.link,r.note].map(q).join(","))});
  dl(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}),"approved-"+(m||"all")+".csv");
  toast("Exported "+list.length+" entries");
};
$("bset").onclick=()=>{const b=$("binputs");b.textContent="";
  CATS.forEach(c=>{b.appendChild(el("label",null,c));const i=document.createElement("input");i.type="number";i.min="0";i.step="1";i.id="bg_"+c;i.value=budgets[c]||"";b.appendChild(i)});
  $("bdlg").showModal()};
$("bcancel").onclick=()=>$("bdlg").close();
$("bsave").onclick=()=>{const v={};CATS.forEach(c=>{const n=parseFloat($("bg_"+c).value);v[c]=n>0?n:0});budgets=v;persist();$("bdlg").close();render()};
/* ===== reject dialog ===== */
function openReject(r){rejId=r.id;$("rwho").textContent=r.item+" · "+fmt(r.total);$("r_reason").value="";$("rerr").textContent="";$("rdlg").showModal()}
$("rsave").onclick=()=>{const why=$("r_reason").value.trim();if(!why){$("rerr").textContent="Please write a reason.";return}decide(rejId,"Rejected",why,false);$("rdlg").close()};
$("rcancel").onclick=()=>$("rdlg").close();
/* ===== entry form ===== */
const FV=id=>$(id).value.trim();
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k)||"";localStorage.setItem(k,v)}catch(e){return""}};
const DEFDAYS=[["shopee",5,"online"],["lazada",5,"online"],["pinduoduo",30,"online"],["pdd",30,"online"],["mr diy",0,"store"],["mrdiy",0,"store"]];
const readOpts=()=>[0,1,2].map(i=>{const g=k=>$("o"+i+"_"+k).value.trim();return{i:i,type:g("type"),where:g("where"),link:g("link"),price:g("price"),ship:g("ship"),days:g("days"),note:g("note")}});
const optStarted=o=>!!(o.where||o.link||o.price||o.days||o.note);
const optDone=o=>o.where&&o.price!==""&&!isNaN(+o.price)&&+o.price>=0&&o.days!==""&&!isNaN(+o.days)&&+o.days>=0;
const optNum=o=>({i:o.i,type:o.type,where:o.where,link:o.link,price:+o.price,ship:+o.ship||0,days:+o.days,note:o.note});
function updUtype(){if(tab==="Claim")return;const u=$("f_utype").value;$("w_month").hidden=u!=="monthly";$("w_per").hidden=u!=="periodic"}
/* Urgency depends only on the Date of Usage */
function updUrg(){
  if(tab==="Claim")return;
  const n=daysUntil($("f_use").value),lim=urgentDays(),u=n!=null&&n<=lim,b=$("f_urginfo");
  b.hidden=n==null;b.textContent="";
  if(n!=null){b.className="flag pf "+(u?"warn":"ok");b.appendChild(ic(u?"alert":"circlecheck"));b.appendChild(document.createTextNode(u?"Needed in "+n+" day(s): URGENT (limit "+lim+" days). Please give a short reason.":"Needed in "+n+" day(s): not urgent. Plan early and choose the cheapest option."))}
  $("w_urg").hidden=!u;
}
function updSingle(){if(tab==="Claim")return;$("w_single").hidden=!$("f_single").checked}
function draftEntry(){
  const rr=document.querySelector('input[name="rec"]:checked'),n=daysUntil($("f_use").value);
  return{qty:parseInt($("f_qty").value)||1,need:$("f_use").value,date:new Date().toISOString().slice(0,10),urgent:n!=null&&n<=urgentDays(),
    opts:readOpts().filter(optDone).map(optNum),rec:rr?+rr.value:null,recWhy:FV("f_recwhy")};
}
function updPrev(){
  if(tab==="Claim"){const n=(parseInt($("f_qty").value)||0)*(parseFloat($("f_price").value)||0);$("f_tot").textContent=n?"Total: "+fmt(n):"";return}
  const d=draftEntry(),box=$("o_prev");box.textContent="";
  if(d.opts.length>=2)box.appendChild(compareTable(d));else box.appendChild(el("p","m","Fill in at least two options to see the comparison table."));
  const c=d.opts.find(o=>o.i===d.rec);
  $("f_tot").textContent=c?"Total for your pick: "+fmt(d.qty*c.price+c.ship)+" ("+d.qty+" × "+fmt(c.price)+(c.ship?" + "+fmt(c.ship)+" delivery":"")+")":"";
}
["f_qty","f_price","f_use","f_recwhy"].forEach(i=>$(i).addEventListener("input",()=>{updUrg();updPrev()}));
$("w_opts").addEventListener("input",updPrev);$("w_opts").addEventListener("change",updPrev);
$("f_utype").onchange=updUtype;$("f_single").onchange=updSingle;
[0,1,2].forEach(i=>$("o"+i+"_where").addEventListener("input",()=>{
  const v=$("o"+i+"_where").value.toLowerCase(),m=DEFDAYS.find(x=>v.includes(x[0]));
  if(m){$("o"+i+"_type").value=m[2];if($("o"+i+"_days").value==="")$("o"+i+"_days").value=m[1]}
}));
function fillOpts(r){
  [0,1,2].forEach(i=>{const o=((r&&r.opts)||[]).find(x=>x.i===i)||{};
    $("o"+i+"_type").value=o.type||"online";$("o"+i+"_where").value=o.where||"";$("o"+i+"_link").value=o.link||"";
    $("o"+i+"_price").value=o.price!=null?o.price:"";$("o"+i+"_ship").value=o.ship||"";$("o"+i+"_days").value=o.days!=null?o.days:"";$("o"+i+"_note").value=o.note||""});
  document.querySelectorAll('input[name="rec"]').forEach(x=>x.checked=!!r&&r.rec===+x.value);
}
/* Opens a new form, an edit, a reorder, or a resubmit (edit of a rejected entry by its requester) */
function openForm(r,mode){
  const re=mode==="reorder",keep=!!r&&!re,P=tab!=="Claim",rj=keep&&r.state==="Rejected"&&!isChecker;
  editId=keep?r.id:null;pic=r?(r.pic||""):"";rec=keep?(r.receipt||""):"";
  document.querySelectorAll("#dlg .pf").forEach(e=>e.hidden=!P);
  document.querySelectorAll("#dlg .cf").forEach(e=>e.hidden=P);
  $("fhint").hidden=!P;
  const fn=$("f_rejnote");fn.hidden=!rj;fn.textContent="";
  if(rj){fn.appendChild(ic("alert"));fn.appendChild(document.createTextNode("Rejected: "+(r.reason||"no reason given")+". Change what is needed, then press Save to resubmit."))}
  $("dt").textContent=re?"Reorder: "+r.item:(rj?"Resubmit ":keep?"Edit ":"New ")+(P?"procurement request":"claim");
  $("l_item").textContent=P?"Product Name *":"Item *";$("l_qty").textContent=P?"Order Quantity *":"Quantity *";
  $("f_item").value=r?r.item:"";$("f_qty").value=r?r.qty:1;$("f_price").value=r&&!P?r.price:"";
  $("f_stock").value=keep&&r.stock!=null?r.stock:"";
  $("f_utype").value=(r&&r.utype)||"monthly";
  $("f_month").value=r&&(r.utype||"monthly")==="monthly"&&r.monthly!=null?r.monthly:"";
  $("f_pqty").value=r&&r.pqty||"";$("f_pmon").value=r&&r.pmon||"";
  $("f_purpose").value=r?r.purpose||"":"";$("f_use").value=keep?r.need||"":"";$("f_brand").value=r?r.brand||"":"";
  $("f_urgwhy").value=r?r.urgWhy||"":"";$("f_specs").value=r?r.specs||"":"";
  $("f_single").checked=!!(r&&r.single);$("f_singlewhy").value=r?r.singleWhy||"":"";$("f_recwhy").value=r?r.recWhy||"":"";
  fillOpts(P?r:null);
  $("f_cat").value=r?r.cat:"Office";$("f_urg").value=r&&r.urgent?"Urgent":"Normal";
  $("f_date").value=keep?(r.date||""):new Date().toISOString().slice(0,10);
  $("f_by").value=r?r.by||"":LS("pch_name");$("f_email").value=r?r.email||"":LS("pch_email");
  $("f_link").value=r&&!P?r.link||"":"";$("f_note").value=keep?r.note||"":"";
  $("f_pic").value="";$("f_rec").value="";$("err").textContent="";
  $("prev").hidden=!pic;if(pic)$("prev").src=pic;
  $("rprev").hidden=!rec;if(rec)$("rprev").src=rec;
  updUtype();updUrg();updSingle();updPrev();$("dlg").showModal();
  if(re&&P)toast("Please re-check the prices and delivery time of each option.");
}
function shrink(f,max,q,cb){
  const rd=new FileReader();
  rd.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement("canvas");
    c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext("2d").drawImage(im,0,0,c.width,c.height);cb(c.toDataURL("image/jpeg",q))};
    im.onerror=()=>{$("err").textContent="Could not read that image."};im.src=rd.result};
  rd.readAsDataURL(f);
}
$("f_pic").onchange=function(){if(this.files[0])shrink(this.files[0],420,.65,u=>{pic=u;$("prev").src=u;$("prev").hidden=false})};
$("f_rec").onchange=function(){if(this.files[0])shrink(this.files[0],900,.6,u=>{rec=u;$("rprev").src=u;$("rprev").hidden=false})};
$("save").onclick=()=>{
  const P=tab!=="Claim",e=m=>{$("err").textContent=m};
  const item=FV("f_item"),qty=parseInt($("f_qty").value),by=FV("f_by"),email=FV("f_email");
  if(!item||!(qty>=1)||!by)return e((P?"Product name":"Item")+", quantity and Requested by are required.");
  if(email&&!/^\S+@\S+\.\S+$/.test(email))return e("Enter a valid email address or leave it empty.");
  let d;
  if(P){
    const stock=parseFloat($("f_stock").value),use=$("f_use").value,utype=$("f_utype").value,purpose=FV("f_purpose");
    if(isNaN(stock)||stock<0)return e("Existing stock quantity is required (type 0 if you have none).");
    let monthly=0,pqty=null,pmon=null;
    if(utype==="monthly"){monthly=parseFloat($("f_month").value);if(isNaN(monthly)||monthly<0)return e("Monthly consume quantity is required.")}
    if(utype==="periodic"){pqty=parseFloat($("f_pqty").value);pmon=parseFloat($("f_pmon").value);if(!(pqty>0)||!(pmon>=1))return e("Enter the quantity used each time and how many months between uses.");monthly=Math.round(pqty/pmon*100)/100}
    if(!purpose)return e("Purpose is required.");
    if(!use)return e("Date of usage is required.");
    const n=daysUntil(use),urgent=n!=null&&n<=urgentDays();
    if(urgent&&!FV("f_urgwhy"))return e("This request is urgent. Please write a short reason.");
    const single=$("f_single").checked,started=readOpts().filter(optStarted);
    for(const o of started){if(!optDone(o))return e("Option "+LET[o.i]+" is incomplete: it needs a platform or store, a price and the number of days.");if(o.link&&!safeUrl(o.link))return e("Option "+LET[o.i]+": the link must start with https://")}
    if(started.length<(single?1:3))return e("Please give at least 3 options from different shops or platforms. If only one supplier exists, tick the box and explain.");
    if(single&&!FV("f_singlewhy"))return e("Please explain why there is only one supplier.");
    const rr=document.querySelector('input[name="rec"]:checked');
    if(!rr||!started.some(o=>o.i===+rr.value))return e("Tick the option you recommend.");
    if(!FV("f_recwhy"))return e("Please say in one line why you chose that option.");
    const opts=started.map(optNum),ch=opts.find(o=>o.i===+rr.value);
    d={item:item,qty:qty,price:ch.price,ship:ch.ship,link:ch.link,cat:$("f_cat").value,urgent:urgent,date:$("f_date").value,by:by,email:email,note:"",pic:pic,receipt:"",
      stock:stock,utype:utype,monthly:monthly,pqty:pqty,pmon:pmon,purpose:purpose,need:use,brand:FV("f_brand"),specs:FV("f_specs"),
      urgWhy:urgent?FV("f_urgwhy"):"",opts:opts,rec:+rr.value,recWhy:FV("f_recwhy"),single:single,singleWhy:single?FV("f_singlewhy"):""};
  }else{
    const price=parseFloat($("f_price").value),link=FV("f_link");
    if(isNaN(price)||price<0)return e("A valid unit price is required.");
    if(link&&!safeUrl(link))return e("Link must start with https://");
    d={item:item,qty:qty,price:price,cat:$("f_cat").value,urgent:$("f_urg").value==="Urgent",date:$("f_date").value,by:by,email:email,link:link,note:FV("f_note"),pic:pic,receipt:rec};
  }
  if(JSON.stringify(d).length>235000)return e("Images are too big. Remove one and try again.");
  if(!editId){
    const k=item.toLowerCase(),lk=(d.link||"").toLowerCase();
    const dup=raw.find(r=>Date.now()-new Date(r.date||r.created).getTime()<30*864e5&&((r.item||"").trim().toLowerCase()===k||(lk&&(r.link||"").trim().toLowerCase()===lk)));
    if(dup&&!confirm("Something similar was already requested: “"+dup.item+"” by "+(dup.by||"?")+" on "+(dup.date||"?")+".\nSave anyway?"))return;
  }
  LS("pch_name",by);LS("pch_email",email);
  let created=null;
  const resub=!!editId&&!isChecker&&!!decs[editId]&&decs[editId].status==="Rejected";
  if(resub)delete decs[editId];
  if(editId)raw=raw.map(r=>r.id===editId?Object.assign({},r,d):r);
  else{created=Object.assign({id:"l"+Date.now(),type:tab,uid:myId,created:Date.now()},d);raw.push(created)}
  recompute();$("dlg").close();render();
  const nid=created?created.id:resub?editId:null,rr2=nid&&rows.find(x=>x.id===nid);
  if(rr2)notify("new",rr2);
  toast(created?"Request sent to the approvers":resub?"Resubmitted to the approvers":"Saved");
};
$("cancel").onclick=()=>$("dlg").close();
$("imgx").onclick=()=>$("imgd").close();
$("add").onclick=()=>openForm(null);
$("rv").onclick=()=>{review=!review;sel.clear();render()};
["q","fs","fc","so"].forEach(i=>$(i).oninput=drawList);
CATS.forEach(c=>{[$("f_cat"),$("fc")].forEach(s=>{const o=el("option",null,c);o.value=c;s.appendChild(o)})});
/* ===== approver helpers ===== */
const APPG=["Open the Procurement or Claims tab and click Needs review. The oldest requests come first.","Read the Purpose. If urgent, read the short reason. That is usually enough.","Click Compare options to see every option side by side. The site suggests one.","Check the stock facts: months of stock now and after the order.","Not clear? Click the comment button and ask.","Click Approve (add an optional message) or Reject (write the reason).","After the item is bought or paid, click Mark purchased / reimbursed. Then it is locked.","Use Overview to check budgets, then Export approved items for finance."];
const LET="ABC";
function daysUntil(s){if(!s)return null;const a=new Date(s+"T00:00:00"),b=new Date();b.setHours(0,0,0,0);return Math.round((a-b)/864e5)}
function urgentDays(){let n=NaN;try{n=parseInt((JSON.parse(localStorage.getItem("pch_conf")||"{}")).urgentDays)}catch(e){}return n>=0?n:SEED.urgentDays}
function usageText(r){return r.utype==="once"?"One-time need":r.utype==="periodic"?r.pqty+" every "+r.pmon+" month(s)":(r.monthly!=null?r.monthly+" per month":"")}
function chosenOpt(r){const L=r.opts||[];return L.find(o=>o.i===r.rec)||L[0]}
function needFlags(r){
  const f=[];if(r.type!=="Procurement"||r.stock==null)return f;
  const s=Number(r.stock)||0,q=r.qty||0;
  if(r.utype==="once"){
    f.push(["info","One-time need: not a regular item. Check the purpose."]);
    if(s>=q)f.push(["warn","Existing stock ("+s+") already covers the quantity ordered ("+q+")."]);
    return f;
  }
  const m=Number(r.monthly)||0;
  if(m<=0){f.push(["warn","No usage recorded. Check why this is needed."]);return f}
  const now=s/m,after=(s+q)/m;
  f.push([now>=2?"warn":"ok","Stock now covers "+now.toFixed(1)+" month(s) of use."+(now>=2?" Is the order needed yet?":"")]);
  f.push([after>6?"warn":"ok","After this order: "+after.toFixed(1)+" month(s) of stock."+(after>6?" That is a large order.":"")]);
  return f;
}
function factsBox(r){
  const b=el("div","facts"),add=(k,v,wide)=>{if(v===""||v==null)return;const d=el("div",wide?"w":"");d.appendChild(el("small",null,k));d.appendChild(el("span",null,String(v)));b.appendChild(d)};
  add("Existing stock",r.stock);add("Usage",usageText(r));add("Order qty",r.qty);add("Date of usage",r.need);add("Preferred brand",r.brand);
  add("Purpose",r.purpose,1);if(r.urgent)add("Why urgent",r.urgWhy,1);add("Why this option",r.recWhy,1);add("Other specs",r.specs,1);
  if(r.single)add("Only one supplier",r.singleWhy||"Yes",1);
  needFlags(r).forEach(f=>{const d=el("div","flag "+f[0]);d.appendChild(ic(f[0]==="ok"?"circlecheck":f[0]==="info"?"note":"alert"));d.appendChild(document.createTextNode(f[1]));b.appendChild(d)});
  return b;
}
/* ---------- option comparison + summary ---------- */
function optCalc(r){
  const base=r.date?new Date(r.date+"T00:00:00"):new Date();base.setHours(0,0,0,0);
  const need=r.need?new Date(r.need+"T00:00:00"):null;
  return(r.opts||[]).map(o=>{const total=(r.qty||1)*Number(o.price||0)+Number(o.ship||0),arr=new Date(base.getTime()+Number(o.days||0)*864e5);return Object.assign({},o,{total:total,inTime:!need||arr<=need})});
}
function optPick(r){
  const L=optCalc(r);if(!L.length)return null;
  const cheapest=L.reduce((a,b)=>b.total<a.total?b:a);
  const fastest=L.reduce((a,b)=>(b.days<a.days||(b.days===a.days&&b.total<a.total))?b:a);
  const ok=L.filter(o=>o.inTime),bestIn=ok.length?ok.reduce((a,b)=>b.total<a.total?b:a):null;
  return{L:L,cheapest:cheapest,fastest:fastest,bestIn:bestIn,sug:r.urgent?(bestIn||fastest):(bestIn||cheapest)};
}
const onm=o=>"Option "+LET[o.i]+" ("+o.where+")";
const dtxt=o=>Number(o.days)===0?"same day":o.days+" day(s)";
function compareTable(r){
  const wrap=el("div","cmp"),P=optPick(r);if(!P)return wrap;
  const L=P.L,tw=el("div","tbl"),t=document.createElement("table"),hr=document.createElement("tr");
  hr.appendChild(el("th",null,""));
  L.forEach(o=>{const th=el("th",o.i===r.rec?"rec":"");th.appendChild(el("div",null,"Option "+LET[o.i]));
    const tags=el("div","tags");
    if(o.i===r.rec)tags.appendChild(ib("span","tg r","check","Requester's pick"));
    if(o.i===P.sug.i)tags.appendChild(ib("span","tg c","circlecheck","Best"));
    if(o.i===P.cheapest.i)tags.appendChild(el("span","tg c","Cheapest"));
    if(o.i===P.fastest.i)tags.appendChild(el("span","tg f","Fastest"));
    th.appendChild(tags);hr.appendChild(th)});
  t.appendChild(hr);
  const row=(label,fn,cls)=>{const tr=document.createElement("tr");tr.appendChild(el("th","rl",label));
    L.forEach(o=>{const td=document.createElement("td"),v=fn(o);if(v!=null&&typeof v==="object")td.appendChild(v);else td.textContent=v==null?"":String(v);const c=cls?cls(o):"";if(c)td.className=c;tr.appendChild(td)});t.appendChild(tr)};
  row("Where",o=>ib("span","wh",o.type==="store"?"store":"globe",o.where));
  row("Price × qty",o=>fmt(o.price)+" × "+(r.qty||1));
  row("Delivery / travel",o=>fmt(o.ship||0));
  row("Total",o=>fmt(o.total),o=>"tot"+(o.i===P.cheapest.i?" best":""));
  row("Arrives in",o=>Number(o.days)===0?"Same day":o.days+" day(s)",o=>o.i===P.fastest.i?"fast":"");
  if(r.need)row("In time for "+r.need+"?",o=>o.inTime?"Yes":"No, too late",o=>o.inTime?"":"late");
  row("Notes",o=>o.note||"-");
  row("Link",o=>{const u=safeUrl(o.link);if(!u)return"-";const a=ib("a","lk","external","Open");a.href=u;a.target="_blank";a.rel="noopener noreferrer";return a});
  tw.appendChild(t);wrap.appendChild(tw);
  const sm=el("div","osum"),add=(k,txt,i0)=>{const d=el("div","flag "+k);d.appendChild(ic(i0));d.appendChild(document.createTextNode(txt));sm.appendChild(d)};
  add("ok","Best choice: "+onm(P.sug)+" at "+fmt(P.sug.total)+", "+dtxt(P.sug)+(r.urgent?" (urgent: cheapest that arrives in time).":" (not urgent: cheapest that arrives in time)."),"circlecheck");
  add("info","Cheapest: "+onm(P.cheapest)+" at "+fmt(P.cheapest.total)+(P.cheapest.inTime?".":", but it arrives too late."),"tag");
  add("info","Fastest: "+onm(P.fastest)+", "+dtxt(P.fastest)+", "+fmt(P.fastest.total)+".","flag");
  if(r.need&&!P.bestIn)add("warn","No option arrives before the date of usage.","alert");
  if(r.rec!=null&&r.rec!==P.sug.i){const c=L.find(o=>o.i===r.rec);if(c)add("warn","The requester chose "+onm(c)+" instead."+(r.recWhy?" Reason: "+r.recWhy:""),"alert")}
  wrap.appendChild(sm);return wrap;
}
/* ---------- approvers, settings ---------- */
function loadAppr(){try{const s=JSON.parse(localStorage.getItem("pch_appr")||"null");if(Array.isArray(s)&&s.length===2)return s}catch(e){}return SEED.approvers}
function approvers(){return loadAppr().filter(a=>a&&a.name&&a.pin)}
function mailCfg(){let o={};try{o=JSON.parse(localStorage.getItem("pch_mail")||"{}")}catch(e){}return Object.assign({},SEED.mail,o)}
let setupFirst=false;
function openSettings(first){
  setupFirst=!!first;const A=loadAppr(),m=mailCfg();
  [0,1].forEach(i=>{const a=A[i]||{};$("a"+i+"_name").value=a.name||"";$("a"+i+"_email").value=a.email||"";$("a"+i+"_pin").value=a.pin||""});
  $("m_urgent").value=urgentDays();$("m_service").value=m.service||"";$("m_template").value=m.template||"";$("m_key").value=m.key||"";$("m_site").value=m.siteUrl||"";
  $("sdt").textContent=first?"Set up the two approvers":"Settings";$("serr").textContent="";$("sdlg").showModal();
}
function readSettings(){
  const A=[0,1].map(i=>({name:FV("a"+i+"_name"),email:FV("a"+i+"_email"),pin:$("a"+i+"_pin").value.trim()}));
  return{A:A,M:{service:FV("m_service"),template:FV("m_template"),key:FV("m_key"),siteUrl:FV("m_site")},U:parseInt($("m_urgent").value)};
}
$("ssave").onclick=()=>{
  const x=readSettings(),A=x.A,e=m=>{$("serr").textContent=m};
  if(A.some(a=>!a.name))return e("Both approvers need a name.");
  if(A[0].name.toLowerCase()===A[1].name.toLowerCase())return e("The two approvers must be different people.");
  if(A.some(a=>a.pin.length<4))return e("Each PIN needs at least 4 characters.");
  if(A.some(a=>a.email&&!/^\S+@\S+\.\S+$/.test(a.email)))return e("Check the email addresses.");
  try{localStorage.setItem("pch_appr",JSON.stringify(A));localStorage.setItem("pch_mail",JSON.stringify(x.M));if(x.U>=0)localStorage.setItem("pch_conf",JSON.stringify({urgentDays:x.U}))}catch(err){return e("Could not save in this browser.")}
  if(approver){const a=approvers()[approver.i];if(a)approver=Object.assign({i:approver.i},a)}
  $("sdlg").close();setRole();render();toast("Settings saved");
  if(setupFirst)openLogin();
};
$("stest").onclick=()=>{
  const x=readSettings(),to=x.A[0].email||x.A[1].email;
  if(!to)return($("serr").textContent="Type at least one approver email to send the test to.");
  $("serr").textContent="Sending…";
  sendMail(to,"Test email from Procurement & Claims Hub","If you can read this, email notifications are working.",x.M).then(ok=>{$("serr").textContent=ok?"Test email sent to "+to+". Check the inbox (and spam).":""});
};
$("scancel").onclick=()=>$("sdlg").close();
$("settings").onclick=()=>openSettings(false);
function openLogin(){
  const s=$("l_who");s.textContent="";
  approvers().forEach((a,i)=>{const o=el("option",null,a.name);o.value=i;s.appendChild(o)});
  $("l_pin").value="";$("lerr").textContent="";$("ldlg").showModal();$("l_pin").focus();
}
$("lgo").onclick=()=>{
  const A=approvers(),i=+$("l_who").value,a=A[i];
  if(!a||$("l_pin").value!==a.pin){$("lerr").textContent="Wrong PIN.";return}
  approver=Object.assign({i:i},a);isChecker=true;try{sessionStorage.setItem("pch_in",String(i))}catch(e){}
  $("ldlg").close();setRole();render();toast("Welcome, "+a.name);
};
$("l_pin").onkeydown=e=>{if(e.key==="Enter")$("lgo").click()};
$("lcancel").onclick=()=>$("ldlg").close();
function logout(){approver=null;isChecker=false;try{sessionStorage.removeItem("pch_in")}catch(e){}setRole();render()}
/* ---------- approve dialog (no checklist) ---------- */
let apId=null;
function openApprove(r){
  apId=r.id;const sm=$("v_sum");sm.textContent="";
  sm.appendChild(el("div","t",r.item));
  sm.appendChild(el("div","m",fmt(r.total)+" ("+r.qty+" × "+fmt(r.price)+") · requested by "+r.by));
  if(r.type==="Procurement"&&r.stock!=null)sm.appendChild(factsBox(r));
  if(r.opts&&r.opts.length)sm.appendChild(compareTable(r));
  const w=overMsg(r);if(w){const d=el("div","flag warn");d.appendChild(ic("alert"));d.appendChild(document.createTextNode(w));sm.appendChild(d)}
  $("v_msg").value="";$("vdlg").showModal();
}
$("vok").onclick=()=>{const m=FV("v_msg");decide(apId,"Approved","",false);if(m)postComment(apId,m);$("vdlg").close()};
$("vcancel").onclick=()=>$("vdlg").close();
let deskOpen=true;
function drawDesk(){
  const d=$("desk");d.textContent="";d.hidden=!isChecker;if(!isChecker)return;
  const n=rows.filter(r=>r.state==="Pending").length;
  const det=document.createElement("details");det.open=deskOpen;det.ontoggle=()=>{deskOpen=det.open};
  det.appendChild(ib("summary",null,"shield","Approver desk: "+n+" request"+(n===1?"":"s")+" waiting for you"));
  const ol=el("ol");APPG.forEach(t=>ol.appendChild(el("li",null,t)));det.appendChild(ol);d.appendChild(det);
}
/* ---------- notifications (bell + email) ---------- */
const readKey=()=>"pch_read_"+(isChecker?"approver":myId);
const mineNotes=()=>notes.filter(n=>isChecker?n.to==="approver":n.to===myId);
function lastRead(){try{return+localStorage.getItem(readKey())||0}catch(e){return 0}}
function drawBell(){const n=mineNotes().filter(x=>x.at>lastRead()).length,b=$("bn");b.hidden=!n;b.textContent=n>9?"9+":String(n)}
$("bell").onclick=()=>{
  const box=$("nlist");box.textContent="";const L=mineNotes().slice().reverse(),lr=lastRead();
  if(!L.length)box.appendChild(el("p","m","No updates yet."));
  L.slice(0,40).forEach(n=>{const d=el("div","nl"+(n.at>lr?" new":""));d.appendChild(el("b",null,n.text));d.appendChild(el("small",null,new Date(n.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));box.appendChild(d)});
  try{localStorage.setItem(readKey(),String(Date.now()))}catch(e){}
  $("ndlg").showModal();drawBell();
};
$("nclose").onclick=()=>$("ndlg").close();
function addNote(to,text,eid){notes.push({id:"n"+Date.now()+Math.random().toString(36).slice(2,5),at:Date.now(),to:to,text:text,eid:eid});if(notes.length>200)notes.shift();persist();drawBell()}
function sendMail(to,subject,message,cfg){
  const c=cfg||mailCfg();if(!c.service||!c.template||!c.key){if(cfg)toast("Fill in the EmailJS Service ID, Template ID and Public key first.","err");return Promise.resolve(false)}
  return fetch("https://api.emailjs.com/api/v1.0/email/send",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({service_id:c.service,template_id:c.template,user_id:c.key,template_params:{to_email:to,subject:subject,message:message}})})
   .then(r=>{if(!r.ok)throw new Error("email service replied "+r.status);return true})
   .catch(e=>{toast("Email not sent: "+e.message,"err");$("serr")&&($("serr").textContent="Email not sent: "+e.message);return false});
}
function notify(kind,r,x){
  x=x||{};let subj,body,toReq=false,toApp=false;
  const sum=r.item+" ("+fmt(r.total)+", requested by "+r.by+")";
  if(kind==="new"){toApp=true;subj="New "+r.type.toLowerCase()+" request: "+r.item;body="A new "+r.type.toLowerCase()+" request needs your review.\n\n"+sum+(r.purpose?"\nPurpose: "+r.purpose:"")}
  else if(kind==="decision"){toReq=true;subj="Your "+r.type.toLowerCase()+" request is "+x.what.toLowerCase()+": "+r.item;body="Your request "+sum+" is now: "+x.what+"."+(x.reason?"\nReason: "+x.reason:"")+(approver?"\nBy: "+approver.name:"")}
  else{
    if(x.chk){toReq=true;subj="Question from the approver: "+r.item;body="The approver wrote:\n\""+x.text+"\"\n\nPlease open the website and reply."}
    else{toApp=true;subj="Reply from "+r.by+": "+r.item;body=r.by+" wrote:\n\""+x.text+"\""}
  }
  const site=mailCfg().siteUrl;if(site)body+="\n\nOpen the website: "+site;
  addNote(toApp?"approver":r.uid,subj,r.id);
  const to=[];if(toReq&&r.email)to.push(r.email);if(toApp)approvers().forEach(a=>{if(a.email)to.push(a.email)});
  to.forEach(t=>sendMail(t,subj,body));
}
/* ===== help guide: flip-page guide with pictures ===== */
const PN=(n,l,t)=>'<span class="pin" style="left:'+l+'%;top:'+t+'%">'+n+'</span>';
const TABSW='<div class="w-tabs"><i class="on">Procurement</i><i>Claims</i><i>Overview</i></div>';
const CARDW=(extra)=>'<div class="w-card"><div class="w-th"></div><div class="w-mid"><b>A4 paper (box of 5)</b><div><em>Pending</em><em>Office</em></div>'+(extra||'<div class="w-btns"><i>Compare options</i><i>Edit</i><i>0</i></div>')+'</div><div class="w-pr"><b>RM 65.00</b></div></div>';
const FLD=(a,b)=>'<div class="w-f"><small>'+a+'</small><span>'+b+'</span></div>';
const OPTW=(on,n,w,p)=>'<div class="w-opt'+(on?' on':'')+'"><b><u></u>Option '+n+' · '+w+'</b><span>'+p+'</span></div>';
const GP=[
 {k:"Start",t:"Welcome",s:"Three tabs and four small buttons. That is all you need.",
  w:()=>'<div class="wf"><div class="w-hero"><div><b>Procurement &amp; Claims Hub</b><div class="w-pills"><i>Approver login</i><i>Updates</i><i>Auto</i></div></div><span class="w-q">?</span></div>'+TABSW+CARDW()+PN(1,94,12)+PN(2,15,36)+PN(3,35,36)+PN(4,50,36)+PN(5,50,50)+'</div>',
  l:["Help (?): opens this guide any time.","Approver login: only for the two approvers.","Updates (bell): answers and questions about your requests.","Theme: switch light or dark.","Tabs: Procurement = things to buy. Claims = money you already spent. Overview = totals."]},
 {k:"New request",t:"Add a request",s:"Two clicks to start.",
  w:()=>'<div class="wf">'+TABSW+'<div class="w-bar"><span class="w-in">Search…</span><span class="w-in sm">All status</span><span class="w-btn">+ Add procurement</span></div>'+CARDW()+PN(1,17,14)+PN(2,85,37)+PN(3,50,80)+'</div>',
  l:["Open the Procurement tab.","Press + Add procurement. The form opens.","Your requests show here, each with a coloured status."]},
 {k:"The form",t:"Fill in the form",s:"Every field marked * is needed. Nothing else.",
  w:()=>'<div class="wf"><div class="w-form">'+FLD("Product name *","A4 paper")+'<div class="w-r">'+FLD("Stock now *","2")+FLD("How used *","Every month")+'</div>'+FLD("Purpose *","Printing for the admin team")+'<div class="w-r">'+FLD("Order qty *","4")+FLD("Date of usage *","20 Dec")+'</div>'+FLD("Options *","A · B · C below")+'</div>'+PN(1,95,10)+PN(2,95,27)+PN(3,95,44)+PN(4,95,62)+PN(5,95,80)+'</div>',
  l:["Product name: exactly what you need.","Stock you have now, and how often you use it.","Purpose: one line, what for and which team.","Date of Usage: the day you need it. This decides Urgent or not.","Options: give 3 choices (next page)."]},
 {k:"3 options",t:"Give 3 options",s:"Different shops, so the approver can see the best deal.",
  w:()=>'<div class="wf"><div class="w-form">'+OPTW(1,"A","Mr DIY (local store)","RM 62 + RM 3 delivery · same day")+OPTW(0,"B","Shopee","RM 58 + RM 6 delivery · 4 days")+OPTW(0,"C","Pinduoduo","RM 44 + RM 4.50 delivery · 30 days")+FLD("Why this option? *","Cheapest that arrives in time")+'</div>'+PN(1,6,10)+PN(2,94,24)+PN(3,94,46)+PN(4,94,92)+'</div>',
  l:["Tick the option you recommend.","Each option: shop, price, delivery cost and days to arrive.","Use different shops. Shopee is fast. Pinduoduo is cheap but takes about 1 month. Local stores like Mr DIY can be fastest and cheapest.","Write one line why. Only one supplier exists? Tick that box and explain."]},
 {k:"Urgent?",t:"Urgent or not",s:"You do not choose. The date of usage decides.",
  w:()=>'<div class="wf"><div class="w-line"><div class="w-zone u" style="flex:0 0 40%">URGENT</div><div class="w-zone n">NOT URGENT</div></div><div class="w-ticks"><span>Today</span><span>'+urgentDays()+' days</span><span>Later</span></div>'+'<div class="w-sum k-wa">Needed in 7 days: URGENT. Write one short reason.</div><div class="w-sum" style="margin-top:6px">Needed in 40 days: not urgent. Choose the cheapest.</div>'+PN(1,20,16)+PN(2,70,16)+PN(3,50,82)+'</div>',
  l:["Needed within "+urgentDays()+" days: URGENT. Add a short reason.","Needed later: not urgent. Take the cheapest option.","The site shows this message as soon as you pick the date."]},
 {k:"Best option",t:"See the best option",s:"A table at the end shows the winner.",
  w:()=>'<div class="wf"><table class="w-t2"><tr><th></th><th>A · Mr DIY</th><th>B · Shopee</th><th>C · PDD</th></tr><tr><th>Total</th><td>RM 65</td><td>RM 64</td><td class="best">RM 48.50</td></tr><tr><th>Arrives</th><td class="fast">Same day</td><td>4 days</td><td>30 days</td></tr><tr><th>In time?</th><td>Yes</td><td>Yes</td><td class="late">No</td></tr></table><div class="w-sum">Best choice: Option B, RM 64, 4 days</div>'+PN(1,92,32)+PN(2,40,48)+PN(3,92,64)+PN(4,50,88)+'</div>',
  l:["Green = cheapest.","Blue = fastest.","Red = too late for your date of usage.","The line at the bottom names the best choice: cheapest one that arrives in time."]},
 {k:"Track",t:"Follow your request",s:"The coloured badge tells you where it is.",
  w:()=>'<div class="wf"><div class="w-flow"><span class="st k-wa">Pending</span><i class="ar"></i><span class="st k-ok">Approved</span><i class="ar"></i><span class="st k-dn">Purchased</span></div><div class="w-flow"><span class="st k-no">Rejected</span><span class="m">then Resubmit, back to Pending</span></div>'+CARDW()+PN(1,13,18)+PN(2,45,18)+PN(3,82,18)+PN(4,13,42)+'</div>',
  l:["Pending: waiting for an approver.","Approved: waiting to be bought.","Purchased: done. It is now locked.","Rejected: read the reason on the card, then resubmit."]},
 {k:"Rejected",t:"If it is rejected",s:"Fix it and send it again. You cannot skip this step.",
  w:()=>'<div class="wf"><div class="w-card" style="border-left-color:var(--no)"><div class="w-th"></div><div class="w-mid"><b>A4 paper (box of 5)</b><div><em class="k-no">Rejected</em></div><div class="w-sum k-no">Reason: price too high, find a cheaper quote</div><div class="w-btns"><i class="k-ac">Resubmit</i></div></div></div>'+PN(1,50,38)+PN(2,22,70)+PN(3,22,92)+'</div>',
  l:["The reason is shown on the card.","Press Resubmit. The form opens with your old answers.","Change only what is needed and Save. It goes back to Pending. A rejected request cannot be approved until you resubmit."]},
 {k:"Claims",t:"Claim money back",s:"For money you already paid for the company.",
  w:()=>'<div class="wf"><div class="w-form">'+FLD("Item *","Grab to client meeting")+'<div class="w-r">'+FLD("Quantity *","1")+FLD("Unit price (RM) *","38.50")+'</div>'+FLD("Receipt photo","receipt.jpg")+'</div>'+PN(1,95,12)+PN(2,95,50)+PN(3,95,88)+'</div>',
  l:["Open the Claims tab, press Add claim.","Enter the amount and attach a photo of the receipt.","The approver checks it. After payment it shows Reimbursed."]},
 {k:"Buttons",btn:1},
 {k:"Review",a:1,t:"Approver: review",s:"Start from Needs review. Oldest first.",
  w:()=>'<div class="wf"><div class="w-desk"><b>Approver desk: 2 requests waiting</b></div><div class="w-bar"><span class="w-btn">Needs review (2)</span></div>'+CARDW('<div class="w-btns"><i class="k-ok">Approve</i><i class="k-no">Reject</i><i>Compare options</i></div>')+PN(1,22,32)+PN(2,70,76)+PN(3,34,76)+'</div>',
  l:["Needs review shows only pending requests.","Compare options: price, speed and arrival side by side.","Approve or Reject. Not clear? Use the comment button to ask."]},
 {k:"Decide",a:1,t:"Approver: decide",s:"One screen, one click.",
  w:()=>'<div class="wf"><div class="w-dlg"><b>Approve this request?</b>'+FLD("Request","A4 paper · RM 64.00 · Aisyah")+'<div class="w-sum">Best choice: Option B, RM 64, 4 days</div>'+FLD("Message (optional)","Please buy today")+'<div class="w-btns"><i>Cancel</i><i class="k-ok">Approve</i></div></div>'+PN(1,95,42)+PN(2,95,62)+PN(3,95,88)+'</div>',
  l:["The best option is already worked out for you.","Add a message if you want.","Press Approve. Reject needs a written reason, and then the requester must resubmit."]},
 {k:"Finish",a:1,t:"Approver: after buying",s:"Mark it, and it is locked.",
  w:()=>'<div class="wf">'+CARDW('<div class="w-btns"><i class="k-dn">Mark purchased</i><i>Pending</i></div>')+'<div class="w-flow"><span class="st k-ok">Approved</span><i class="ar"></i><span class="st k-dn">Purchased · locked</span></div>'+PN(1,28,28)+PN(2,70,64)+'</div>',
  l:["After the item is bought or paid, press Mark purchased.","From then on it cannot be rejected or undone. Use Overview and Export for finance."]}
];
const BT=[
 ["plus","Add","Starts a new request or claim.","Next to the search bar."],
 ["table","Compare options","Shows all options side by side with the best one marked.","On the request card."],
 ["comment","Comment","Opens the chat about a request. The number is how many messages.","On the request card."],
 ["pencil","Edit","Changes your request while it is still Pending.","On the request card."],
 ["trash","Delete","Removes your request while it is still Pending.","On the request card."],
 ["repeat","Resubmit","Opens a rejected request with your old answers. Change what is needed and Save.","On a Rejected card."],
 ["repeat","Reorder","Copies an earlier request as a new one.","On approved, rejected or purchased cards."],
 ["external","Open link","Opens the product page in a new tab.","On the request card."],
 ["receipt","Receipt","Shows the receipt photo of a claim.","On the claim card."],
 ["bell","Updates","Shows answers, questions and decisions.","Top of the page."],
 ["clock","Needs review","Shows only pending requests, oldest first.","Next to the search bar.",1],
 ["check","Approve","Approves with an optional message.","On a Pending card.",1],
 ["x","Reject","Rejects. A reason is required and the requester must resubmit.","On a Pending or Approved card.",1],
 ["flag","Mark purchased","Finishes the request. It is then locked.","On an Approved card.",1],
 ["database","Backup / Restore","Saves all data to a file, or loads it back.","Overview tab.",1],
 ["download","Export","Downloads approved items as a CSV for finance.","Overview tab.",1]
];
let gi=0,gdir=1,gbtn=null;
const gPages=()=>GP.filter(p=>!p.a||isChecker);
function drawGuide(){
  const P=gPages();gi=Math.max(0,Math.min(P.length-1,gi));const p=P[gi];
  const tb=$("gtabs");tb.textContent="";
  P.forEach((x,i)=>{const b=el("button",i===gi?"on":"",x.k);b.onclick=()=>{gdir=i<gi?-1:1;gi=i;gbtn=null;drawGuide()};tb.appendChild(b)});
  const on=tb.querySelector(".on");if(on&&on.scrollIntoView)on.scrollIntoView({inline:"center",block:"nearest"});
  const st=$("gstage");st.textContent="";const pg=el("div","gpage"+(gdir<0?" l":""));
  if(p.btn){
    if(!gbtn){
      pg.appendChild(el("h3",null,"Buttons"));pg.appendChild(el("p","sub","Tap a button name to see what it does."));
      const ch=el("div","bchips");BT.filter(b=>!b[4]||isChecker).forEach(b=>{const c=ib("button","bchip"+(b[4]?" ap":""),b[0],b[1]);c.onclick=()=>{gbtn=b;drawGuide()};ch.appendChild(c)});
      pg.appendChild(ch);if(isChecker)pg.appendChild(el("p","m","Outlined buttons are for approvers only."));
    }else{
      const bk=ib("button",null,"chevl","All buttons");bk.onclick=()=>{gbtn=null;drawGuide()};pg.appendChild(bk);
      const d=el("div","bdet");d.appendChild(ic(gbtn[0]));pg.appendChild(d);
      pg.appendChild(el("h3",null,gbtn[1]));pg.appendChild(el("p","bwhat",gbtn[2]));pg.appendChild(ib("div","flag info","search","Where: "+gbtn[3]));
    }
  }else{
    pg.appendChild(el("h3",null,p.t));pg.appendChild(el("p","sub",p.s));
    const w=el("div");w.innerHTML=p.w();pg.appendChild(w);
    const ol=el("ol","leg");p.l.forEach((t,i)=>{const li=el("li");li.appendChild(el("span","n",String(i+1)));li.appendChild(document.createTextNode(t));ol.appendChild(li)});pg.appendChild(ol);
  }
  st.appendChild(pg);st.scrollTop=0;
  const dots=$("gdots");dots.textContent="";P.forEach((x,i)=>dots.appendChild(el("i",i===gi?"on":"")));
  $("gprev").disabled=gi===0;$("gnext").disabled=gi===P.length-1;
}
function gStep(d){gdir=d;gi+=d;gbtn=null;drawGuide()}
$("gprev").onclick=()=>gStep(-1);$("gnext").onclick=()=>gStep(1);
$("help").onclick=()=>{gi=0;gdir=1;gbtn=null;drawGuide();$("gdlg").showModal()};
$("gclose").onclick=()=>$("gdlg").close();
let gx=0;
$("gstage").addEventListener("touchstart",e=>{gx=e.touches[0].clientX},{passive:true});
$("gstage").addEventListener("touchend",e=>{const d=e.changedTouches[0].clientX-gx;if(Math.abs(d)>60){if(d<0&&!$("gnext").disabled)gStep(1);else if(d>0&&!$("gprev").disabled)gStep(-1)}});
$("gdlg").addEventListener("keydown",e=>{if(e.key==="ArrowRight"&&!$("gnext").disabled)gStep(1);else if(e.key==="ArrowLeft"&&!$("gprev").disabled)gStep(-1)});
/* ===== app startup ===== */
function setRole(){
  document.body.classList.toggle("approver",isChecker);
  $("role").textContent=isChecker?"Approver desk · "+approver.name+": review, approve or reject requests.":"You can add requests and comments. Only the two approvers can approve (use Approver login).";
  ["bset","exp","rv","bkp","rst","settings"].forEach(i=>$(i).hidden=!isChecker);
  isChecker?setBtn("login","logout","Log out"):setBtn("login","lock","Approver login");
}
function loadSample(){
  const m=curMon(),d=n=>m+"-"+String(n).padStart(2,"0"),now=Date.now(),use=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
  const base=(i,type,item,qty,price,cat,by,day)=>({id:"s"+i,type:type,item:item,qty:qty,price:price,cat:cat,by:by,date:d(day),urgent:false,link:"",note:"",pic:"",receipt:"",email:"",uid:myId,created:now-i*1000});
  const P=(i,item,qty,cat,by,day,o)=>Object.assign(base(i,"Procurement",item,qty,0,cat,by,day),{utype:"monthly"},o);
  const O=(i,type,where,price,ship,days,note,link)=>({i:i,type:type,where:where,price:price,ship:ship,days:days,note:note||"",link:link||""});
  raw=[P(1,"A4 paper (box of 5 reams)",4,"Office","Aisyah",3,{stock:2,monthly:6,purpose:"Daily printing for the admin team",need:use(7),urgent:true,urgWhy:"Printer paper runs out this week",brand:"Double A",specs:"80gsm, white",rec:1,recWhy:"Cheapest option that arrives in time",
      opts:[O(0,"store","Mr DIY Alor Gajah",62,3,0,"In stock, checked on shelf"),O(1,"online","Shopee",58,6,4,"Official store, 4.8 stars","https://example.com/a4"),O(2,"online","Pinduoduo (PDD)",44,4.5,30,"Cheapest but slow")]}),
    P(2,"Wireless mouse",3,"IT","Daniel",5,{stock:0,monthly:1,purpose:"Replace broken mice for the design team",need:use(40),brand:"Logitech",specs:"",rec:2,recWhy:"Not urgent, cheapest",
      opts:[O(0,"online","Shopee",45,5,5,"Logitech official"),O(1,"store","Mr DIY Melaka",49,6,0,"In stock"),O(2,"online","Pinduoduo (PDD)",32,4,30,"Generic brand, cheaper")]}),
    P(3,"Cleaning event supplies",1,"Maintenance","Mei Ling",8,{stock:0,utype:"once",monthly:0,purpose:"Annual office cleaning day",need:use(30),brand:"",specs:"Gloves, bags, disinfectant",rec:0,recWhy:"One shop has everything",single:true,singleWhy:"Local store has all items in one trip",
      opts:[O(0,"store","Mr DIY Alor Gajah",120,0,0,"All items in stock")]}),
    base(4,"Claim","Grab to client meeting",1,38.5,"Travel","Hafiz",4),base(5,"Claim","Team lunch",1,186,"Food","Aisyah",6),base(6,"Claim","Parking fees",1,24,"Travel","Daniel",9)];
  raw.forEach(x=>{if(x.opts){const c=chosenOpt(x);x.price=c.price;x.ship=c.ship;x.link=c.link||""}});
  decs={s1:{status:"Approved",reason:"",paid:true,ap:"Sample approver"},s3:{status:"Rejected",reason:"Please split into two smaller requests.",paid:false,ap:"Sample approver"},s4:{status:"Approved",reason:"",paid:false,ap:"Sample approver"},s5:{status:"Approved",reason:"",paid:true,ap:"Sample approver"}};
  cmts={};notes=[];recompute();render();toast("Sample data loaded");
}
const THEMES=["auto","light","dark"];let theme="auto";
function applyTheme(t){const r=document.documentElement;t==="auto"?r.removeAttribute("data-theme"):r.setAttribute("data-theme",t);setBtn("theme",({auto:"contrast",light:"sun",dark:"moon"})[t],({auto:"Auto",light:"Light",dark:"Dark"})[t])}
try{theme=localStorage.getItem("pch_theme")||"auto"}catch(e){}
applyTheme(theme);
$("theme").onclick=()=>{theme=THEMES[(THEMES.indexOf(theme)+1)%3];try{localStorage.setItem("pch_theme",theme)}catch(e){}applyTheme(theme)};
$("prt").onclick=()=>window.print();
document.addEventListener("keydown",e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||tab==="Overview")return;
  const t=e.target.tagName;if(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||document.querySelector("dialog[open]"))return;
  if(e.key==="/"){e.preventDefault();$("q").focus()}
  else if(e.key==="n"||e.key==="N"){e.preventDefault();openForm(null)}
});
loadStore();myId=getMe();
try{const ai=sessionStorage.getItem("pch_in"),a=ai!==null?approvers()[+ai]:null;if(a){approver=Object.assign({i:+ai},a);isChecker=true}}catch(e){}
recompute();setRole();render();
$("login").onclick=()=>{
  if(isChecker){logout();return}
  if(approvers().length<2){openSettings(true);return}
  openLogin();
};
$("bkp").onclick=()=>dl(new Blob([JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets,notes:notes})],{type:"application/json"}),"procurement-backup-"+new Date().toISOString().slice(0,10)+".json");
$("rst").onclick=()=>$("rstf").click();
$("rstf").onchange=function(){const f=this.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=()=>{try{const x=JSON.parse(rd.result);if(!Array.isArray(x.raw))throw 0;if(!confirm("Replace all current data with this backup?"))return;
    raw=x.raw;decs=x.decs||{};cmts=x.cmts||{};budgets=x.budgets||{};notes=x.notes||[];recompute();render()}catch(e){toast("That is not a valid backup file.")}};
  rd.readAsText(f);this.value=""};
