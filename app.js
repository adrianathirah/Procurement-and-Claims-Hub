/* ===== config ===== */
const CATS=["Office","Travel","IT","Food","Maintenance","Other"];
const TABS=[["Procurement","Procurement","cart"],["Claim","Claims","card"],["Overview","Overview","chart"]];
const KEY="pch_v1";
/* Seed settings: fill in so every copy shares the same approvers and email service. */
const SEED={approvers:[{name:"",email:"",pin:""},{name:"",email:"",pin:""}],mail:{service:"",template:"",key:"",siteUrl:""},urgentDays:21,lowLimit:50};
const SORTS={
  urgent:(a,b)=>(!!b.urgent-!!a.urgent)||(b.date||"").localeCompare(a.date||"")||(b.created||0)-(a.created||0),
  old:(a,b)=>(a.date||"").localeCompare(b.date||"")||(a.created||0)-(b.created||0),
  high:(a,b)=>b.total-a.total,
  low:(a,b)=>a.total-b.total
};
/* ===== utils ===== */
const $=i=>document.getElementById(i);
function keep(e){e.setAttribute("translate","no");return e}
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
const fmt=n=>"RM "+Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const safeUrl=u=>/^https:\/\//i.test(u||"")?u:"";
const iso=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
const today=()=>iso(new Date());
const mkey=r=>(r.date||iso(new Date(r.created||Date.now()))).slice(0,7);
const curMon=()=>today().slice(0,7);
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
    const urgent=r.type!=="Procurement"?false:status==="Pending"&&r.need?daysUntil(r.need)<=urgentDays():!!r.urgent;
    return Object.assign({},r,{urgent:urgent,qty:qty,total:qty*Number(r.price||0)+Number(r.ship||0),cat:r.cat||"Other",status:status,reason:d.reason||"",apBy:d.ap||"",state:paid?"Done":status})});
  persist();
}
/* ---------- writes ---------- */
/* Rules: purchased/reimbursed entries are locked. Rejected entries cannot be approved: the requester must resubmit. */
function decide(id,status,reason,paid){
  const old=decs[id]||{};
  if(old.paid&&!(status==="Approved"&&paid)){toast("Already "+(doneWord((rows.find(x=>x.id===id)||{}).type)).toLowerCase()+": this entry is locked.","err");return Promise.resolve()}
  if(old.status==="Rejected"){toast("Rejected entries must be resubmitted by the requester first.","err");return Promise.resolve()}
  const v={status:status,reason:reason||"",paid:!!paid,ap:approver?approver.name:"",at:Date.now()};
  const r=rows.find(x=>x.id===id);
  if(r&&(status!==(old.status||"Pending")||!!paid!==!!old.paid))notify("decision",r,{what:paid?doneWord(r.type):status,reason:v.reason});
  decs[id]=v;recompute();render();return Promise.resolve();
}
function del(id){raw=raw.filter(r=>r.id!==id);delete decs[id];delete cmts[id];notes=notes.filter(n=>n.eid!==id);sel.delete(id);recompute();render();toast("Deleted")}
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
    L.appendChild(e);return}
  vis.forEach(r=>{
    const it=el("div","item "+r.state+(r.urgent?" urg":""));
    if(isChecker&&r.state==="Pending"&&tab==="Claim"){const c=el("input","chk");c.type="checkbox";c.checked=sel.has(r.id);c.onchange=()=>{c.checked?sel.add(r.id):sel.delete(r.id);drawList()};it.appendChild(c)}
    let th;
    const shot=r.pic||(r.opts&&r.opts.length?chosenOpt(r).pic:"");
    if(shot){th=el("img","th");th.src=shot;th.alt=r.item||"";th.onclick=()=>zoom(shot)}
    else{th=el("div","th");th.appendChild(ic(tab==="Claim"?"card":"package"))}
    const mid=el("div","mid");
    mid.appendChild(keep(el("div","t",r.item)));
    const meta=el("div","m");
    if(r.urgent)meta.appendChild(ib("span","badge b-urg","flame","Urgent"));
    meta.appendChild(ib("span","badge b-"+r.state,{Pending:"clock",Approved:"circlecheck",Rejected:"ban",Done:"flag"}[r.state],r.state==="Done"?doneWord(r.type):r.state==="Approved"?"Approved · awaiting "+(r.type==="Claim"?"reimbursement":"purchase"):r.state));
    meta.appendChild(ib("span","badge b-cat cat-"+r.cat,CATICON[r.cat]||"tag",r.cat));
    if(dups.has(r.id))meta.appendChild(ib("span","badge b-dup","alert","Possible duplicate"));
    mid.appendChild(meta);
    const who=el("div","who"),av=el("span","av",(r.by||"?").trim().slice(0,1).toUpperCase());
    av.style.setProperty("--h",String([...(r.by||"")].reduce((a,c)=>a+c.charCodeAt(0),0)*37%360));
    who.appendChild(av);who.appendChild(keep(el("span",null,[r.by,r.date].filter(Boolean).join(" · "))));mid.appendChild(who);
    if(r.type==="Procurement"&&r.purpose)mid.appendChild(factsBox(r));
    if(r.opts&&r.opts.length){const co=chosenOpt(r);mid.appendChild(ib("div","m nt",co.type==="store"?"store":"globe","Recommended: "+co.where+" · "+fmt(r.total)+" · "+(Number(co.days)===0?"same day":co.days+" day(s)")));if(openT.has(r.id))mid.appendChild(compareTable(r))}
    if(r.note)mid.appendChild(keep(ib("div","m nt","note",r.note)));
    if(r.state==="Rejected"&&r.reason){const w=el("div","why");w.appendChild(el("b",null,"Reason for rejection"));w.appendChild(keep(el("span",null,r.reason)));mid.appendChild(w)}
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
    if((isChecker&&r.state!=="Done")||(mine2&&r.state==="Pending")){const e=ib("button",null,"pencil","Edit");e.onclick=()=>openForm(r);acts.appendChild(e)}
    if(isChecker||(mine2&&r.state==="Pending")){
      const d=ib("button","no","trash","Delete");
      d.onclick=()=>{if(confirm(r.state==="Done"?"This is already "+doneWord(r.type).toLowerCase()+". Deleting removes it from totals and the finance export, and cannot be undone. Delete?":"Delete this entry? This cannot be undone."))del(r.id)};
      acts.appendChild(d);
    }
    if(r.opts&&r.opts.length){const b=ib("button",null,"table","Compare options");b.onclick=()=>{openT.has(r.id)?openT.delete(r.id):openT.add(r.id);drawList()};acts.appendChild(b)}
    if(r.state==="Approved"||r.state==="Done"){const b=ib("button",null,"repeat","Reorder");b.onclick=()=>openForm(r,"reorder");acts.appendChild(b)}
    const list=(cmts[r.id]||[]).slice().sort((a,b)=>a.at-b.at);
    const cb=ib("button",null,"comment",String(list.length));cb.onclick=()=>{openC.has(r.id)?openC.delete(r.id):openC.add(r.id);drawList()};acts.appendChild(cb);
    mid.appendChild(acts);
    const pr=el("div","pr");pr.appendChild(el("div","price",fmt(r.total)));
    if(r.qty>1||r.ship)pr.appendChild(el("div","m",r.qty+" × "+fmt(r.price)+(r.ship?" + "+fmt(r.ship)+" delivery":"")));
    it.appendChild(th);it.appendChild(mid);it.appendChild(pr);
    if(openC.has(r.id)){
      const cm=el("div","cm");
      list.forEach(c=>{const d=el("div","c"+(c.chk?" chk2":""));d.appendChild(el("small",null,(c.chk?"Approver"+(c.who?" · "+c.who:""):"Requester")+" · "+new Date(c.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));d.appendChild(keep(el("span",null,c.text)));cm.appendChild(d)});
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
  const m=$("mon").value,q=s=>'"'+String(s==null?"":s).replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"';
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
/* ===== red highlight for missing or wrong boxes ===== */
function clearMarks(box){box.querySelectorAll(".ferr").forEach(e=>e.remove());box.querySelectorAll(".invalid").forEach(e=>{e.classList.remove("invalid");e.removeAttribute("aria-invalid")})}
function mark(id,msg){
  const f=$(id);f.classList.add("invalid");f.setAttribute("aria-invalid","true");
  const card=f.closest(".opt"),row=f.parentElement.classList.contains("row")?f.parentElement:null;
  const after=card?null:row||f;
  if(card){if(!card.querySelector(".ferr"))card.appendChild(el("p","ferr",msg))}
  else if(!(after.nextElementSibling&&after.nextElementSibling.classList.contains("ferr")))after.insertAdjacentElement("afterend",el("p","ferr",msg));
}
function showBad(box,list){
  clearMarks(box);list.forEach(x=>mark(x[0],x[1]));
  const first=box.querySelector(".invalid");
  if(first){first.scrollIntoView({block:"center"});first.focus({preventScroll:true})}
}
const MAIL=/^\S+@\S+\.\S+$/;
/* Every problem in the entry form, in screen order */
function checkForm(){
  const out=[],bad=(id,msg)=>out.push([id,msg||"This is required."]),P=tab!=="Claim",val=id=>$(id).value.trim();
  const need=id=>{if(!val(id))bad(id)};
  const count=(id,required,min)=>{const v=val(id);if(v===""){if(required)bad(id)}else if(!(+v>=min))bad(id,min?"Enter 1 or more.":"This cannot be less than 0.")};
  const email=()=>{if(val("f_email")&&!MAIL.test(val("f_email")))bad("f_email","Enter a valid email, or leave it empty.")};
  need("f_item");
  if(!P){
    count("f_qty",true,1);count("f_price",true,0);need("f_by");email();
    if(val("f_link")&&!safeUrl(val("f_link")))bad("f_link","The link must start with https://");
    return out;
  }
  const total=pickedTotal(),low=isLow(total),utype=val("f_utype"),use=val("f_use");
  count("f_stock",!(low||utype==="once"),0);
  if(utype==="monthly")count("f_month",!low,0);
  if(utype==="periodic"){const req=!low||!!val("f_pqty")||!!val("f_pmon");count("f_pqty",req,1);count("f_pmon",req,1)}
  need("f_purpose");count("f_qty",true,1);
  const n=daysUntil(use),old=editId&&rows.find(x=>x.id===editId);
  if(!use)bad("f_use");
  else if(n<0&&(!old||old.state==="Rejected"||old.need!==use))bad("f_use","Pick today or a later date.");
  if(use&&n<=urgentDays()&&!val("f_urgwhy"))bad("f_urgwhy","It is urgent. Write a short reason.");
  const L=readOpts(),started=L.filter(optStarted),single=!low&&$("f_single").checked;
  const three=!low&&!single&&(lowLimit()===0||total!=null);
  L.forEach(o=>{
    if(!(optStarted(o)||three||(o.i===0&&!started.length)))return;
    const msg=!optStarted(o)&&three?"Add 3 shops, or tick “only one supplier”.":"Fill in the boxes in red.",num=v=>v!==""&&+v>=0;
    if(!o.where)bad("o"+o.i+"_where",msg);
    if(!num(o.price))bad("o"+o.i+"_price",msg);
    if(!num(o.days))bad("o"+o.i+"_days",msg);
    if(o.link&&!safeUrl(o.link))bad("o"+o.i+"_link","The link must start with https://");
  });
  if(single&&!val("f_singlewhy"))bad("f_singlewhy");
  const ck=document.querySelector('input[name="rec"]:checked');
  if(started.length>1&&!(ck&&started.some(o=>o.i===+ck.value)))started.forEach(o=>bad("rec"+o.i,"Tick the one you recommend."));
  else if(started.length===1&&ck&&started[0].i!==+ck.value)bad("rec"+ck.value,"Tick the one you recommend.");
  if(!low)need("f_recwhy");
  need("f_by");email();
  return out;
}
let tried=false;
/* After the first Save, the red marks update while the person types */
function recheck(){if(!tried)return;const list=checkForm();clearMarks($("dlg"));list.forEach(x=>mark(x[0],x[1]));$("err").textContent=list.length?"Please fill in the boxes marked in red.":""}
$("dlg").addEventListener("input",recheck);$("dlg").addEventListener("change",recheck);
["rdlg","ldlg","sdlg"].forEach(d=>$(d).addEventListener("input",e=>{
  const f=e.target;if(!f.classList.contains("invalid"))return;
  f.classList.remove("invalid");f.removeAttribute("aria-invalid");
  const a=f.parentElement.classList.contains("row")?f.parentElement:f;
  if(!a.querySelector(".invalid")&&a.nextElementSibling&&a.nextElementSibling.classList.contains("ferr"))a.nextElementSibling.remove();
}));
/* ===== reject dialog ===== */
function openReject(r){rejId=r.id;$("rwho").textContent=r.item+" · "+fmt(r.total);$("r_reason").value="";$("rerr").textContent="";clearMarks($("rdlg"));$("rdlg").showModal()}
$("rsave").onclick=()=>{const why=$("r_reason").value.trim();if(!why){showBad($("rdlg"),[["r_reason","Please write a reason."]]);return}decide(rejId,"Rejected",why,false);$("rdlg").close()};
$("rcancel").onclick=()=>$("rdlg").close();
/* ===== entry form ===== */
const FV=id=>$(id).value.trim();
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k)||"";localStorage.setItem(k,v)}catch(e){return""}};
const DEFDAYS=[["shopee",5,"online"],["lazada",5,"online"],["pinduoduo",30,"online"],["pdd",30,"online"],["mr diy",0,"store"],["mrdiy",0,"store"]];
const opPics=["","",""];
function showPic(i){const u=opPics[i];$("o"+i+"_pp").hidden=!u;if(u)$("o"+i+"_img").src=u;else $("o"+i+"_img").removeAttribute("src")}
const readOpts=()=>[0,1,2].map(i=>{const g=k=>$("o"+i+"_"+k).value.trim();return{i:i,pic:opPics[i],type:g("type"),where:g("where"),link:g("link"),price:g("price"),ship:g("ship"),days:g("days"),note:g("note")}});
const optStarted=o=>!!(o.where||o.link||o.price||o.days||o.note||o.pic);
const optDone=o=>o.where&&o.price!==""&&!isNaN(+o.price)&&+o.price>=0&&o.days!==""&&!isNaN(+o.days)&&+o.days>=0;
const optNum=o=>({i:o.i,type:o.type,where:o.where,link:o.link,price:+o.price,ship:+o.ship||0,days:+o.days,note:o.note,pic:o.pic||""});
function updUtype(){if(tab==="Claim")return;const u=$("f_utype").value;$("w_month").hidden=u!=="monthly";$("w_per").hidden=u!=="periodic"}
/* Urgency depends only on the Date of Usage */
function updUrg(){
  if(tab==="Claim")return;
  const n=daysUntil($("f_use").value),lim=urgentDays(),u=n!=null&&n<=lim,b=$("f_urginfo");
  b.hidden=n==null;b.textContent="";
  if(n!=null){b.className="flag pf "+(u?"warn":"ok");b.appendChild(ic(u?"alert":"circlecheck"));b.appendChild(document.createTextNode(u?"Needed in "+n+" day(s): URGENT (limit "+lim+" days). Please give a short reason.":"Needed in "+n+" day(s): not urgent. Plan early and choose the cheapest option."))}
  $("w_urg").hidden=!u;
}
let showAll=false;
function pickedTotal(){
  const L=readOpts(),rr=document.querySelector('input[name="rec"]:checked'),has=o=>o&&o.price!==""&&+o.price>=0;
  const o=rr&&has(L[+rr.value])?L[+rr.value]:L.find(has);
  return o?(parseInt($("f_qty").value)||1)*+o.price+(+o.ship||0):null;
}
function updShops(){
  if(tab==="Claim")return;
  const lim=lowLimit(),t=pickedTotal(),low=isLow(t),need3=lim===0||(t!=null&&!low),L=readOpts(),once=$("f_utype").value==="once";
  [1,2].forEach(i=>$("opt"+i).hidden=!(need3||showAll||optStarted(L[i])));
  $("moreopt").hidden=!($("opt1").hidden||$("opt2").hidden);
  $("l_single").hidden=!need3;$("w_single").hidden=!need3||!$("f_single").checked;
  $("w_why").hidden=low;
  $("shopinfo").textContent=low?"Under "+fmt(lim)+": 1 shop is enough. Stock questions are optional.":need3?"Please compare 3 shops or platforms.":"Type the price. Under "+fmt(lim)+" needs only 1 shop.";
  const lab=(id,text,opt)=>$(id).textContent=text+(opt?" (optional)":" *");
  lab("l_stock","Current stock quantity",low||once);lab("l_month","How many are used per month?",low);
  lab("l_pqty","Quantity used each time",low);lab("l_pmon","Used every how many months?",low);
}
$("moreopt").onclick=()=>{showAll=true;updShops()};
function updSingle(){updShops()}
function draftEntry(){
  const rr=document.querySelector('input[name="rec"]:checked'),n=daysUntil($("f_use").value);
  return{qty:parseInt($("f_qty").value)||1,need:$("f_use").value,date:today(),urgent:n!=null&&n<=urgentDays(),
    opts:readOpts().filter(optDone).map(optNum),rec:rr?+rr.value:(readOpts().filter(optDone).length===1?readOpts().filter(optDone)[0].i:null),recWhy:FV("f_recwhy")};
}
function updPrev(){
  updShops();
  if(tab==="Claim"){const n=(parseInt($("f_qty").value)||0)*(parseFloat($("f_price").value)||0);$("f_tot").textContent=n?"Total: "+fmt(n):"";return}
  const d=draftEntry(),box=$("o_prev");box.textContent="";
  if(d.opts.length>=2)box.appendChild(compareTable(d));else if(!isLow(pickedTotal()))box.appendChild(el("p","m","Fill in at least two options to see the comparison table."));
  const c=d.opts.find(o=>o.i===d.rec);
  $("f_tot").textContent=c?"Total for your pick: "+fmt(d.qty*c.price+c.ship)+" ("+d.qty+" × "+fmt(c.price)+(c.ship?" + "+fmt(c.ship)+" delivery":"")+")":"";
}
["f_qty","f_price","f_use","f_recwhy"].forEach(i=>$(i).addEventListener("input",()=>{updUrg();updPrev()}));
$("w_opts").addEventListener("input",updPrev);$("w_opts").addEventListener("change",updPrev);
$("f_utype").onchange=()=>{updUtype();updShops()};$("f_single").onchange=updSingle;
[0,1,2].forEach(i=>$("o"+i+"_where").addEventListener("input",()=>{
  const v=$("o"+i+"_where").value.toLowerCase(),m=DEFDAYS.find(x=>v.includes(x[0]));
  if(m){$("o"+i+"_type").value=m[2];if($("o"+i+"_days").value==="")$("o"+i+"_days").value=m[1]}
}));
function fillOpts(r){
  [0,1,2].forEach(i=>{const o=((r&&r.opts)||[]).find(x=>x.i===i)||{};
    $("o"+i+"_type").value=o.type||"online";$("o"+i+"_where").value=o.where||"";$("o"+i+"_link").value=o.link||"";
    $("o"+i+"_price").value=o.price!=null?o.price:"";$("o"+i+"_ship").value=o.ship||"";$("o"+i+"_days").value=o.days!=null?o.days:"";$("o"+i+"_note").value=o.note||"";
    opPics[i]=o.pic||(r&&r.pic&&r.rec===i?r.pic:"");$("o"+i+"_pic").value="";showPic(i)});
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
  fillOpts(P?r:null);showAll=false;
  $("f_cat").value=r?r.cat:"Office";
  $("f_date").value=keep&&!(rj&&P)?(r.date||""):today();
  $("f_by").value=r?r.by||"":LS("pch_name");$("f_email").value=r?r.email||"":LS("pch_email");
  $("f_link").value=r&&!P?r.link||"":"";$("f_note").value=keep?r.note||"":"";
  $("f_pic").value="";$("f_rec").value="";$("err").textContent="";
  $("prev").hidden=!pic;if(pic)$("prev").src=pic;
  $("rprev").hidden=!rec;if(rec)$("rprev").src=rec;
  tried=false;clearMarks($("dlg"));updUtype();updUrg();updSingle();updPrev();$("dlg").showModal();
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
[0,1,2].forEach(i=>{
  $("o"+i+"_pic").onchange=function(){if(this.files[0])shrink(this.files[0],420,.6,u=>{opPics[i]=u;showPic(i);updPrev();recheck()})};
  $("o"+i+"_rm").onclick=()=>{opPics[i]="";$("o"+i+"_pic").value="";showPic(i);updPrev();recheck()};
  $("o"+i+"_img").onclick=()=>zoom(opPics[i]);
});
function zoom(u){$("big").src=u;$("imgd").showModal()}
$("f_rec").onchange=function(){if(this.files[0])shrink(this.files[0],900,.6,u=>{rec=u;$("rprev").src=u;$("rprev").hidden=false})};
$("save").onclick=()=>{
  const P=tab!=="Claim",e=m=>{$("err").textContent=m};
  const item=FV("f_item"),qty=parseInt($("f_qty").value),by=FV("f_by"),email=FV("f_email");
  const problems=checkForm();tried=true;
  if(problems.length){showBad($("dlg"),problems);return e("Please fill in the boxes marked in red.")}
  clearMarks($("dlg"));e("");
  let d;
  if(P){
    const stock=parseFloat($("f_stock").value),use=$("f_use").value,utype=$("f_utype").value,purpose=FV("f_purpose");
    const low=isLow(pickedTotal()),num=id=>$(id).value===""?null:parseFloat($(id).value);
    let monthly=null,pqty=null,pmon=null;
    if(utype==="once")monthly=0;
    if(utype==="monthly")monthly=num("f_month");
    if(utype==="periodic"){pqty=num("f_pqty");pmon=num("f_pmon");if(pqty!==null&&pmon!==null)monthly=Math.round(pqty/pmon*100)/100}
    const n=daysUntil(use),urgent=n!=null&&n<=urgentDays();
    const single=!low&&$("f_single").checked,started=readOpts().filter(optStarted);
    const rr=document.querySelector('input[name="rec"]:checked')||{value:started[0].i};
    const opts=started.map(optNum),ch=opts.find(o=>o.i===+rr.value);
    d={item:item,qty:qty,price:ch.price,ship:ch.ship,link:ch.link,cat:$("f_cat").value,urgent:urgent,date:$("f_date").value,by:by,email:email,note:"",pic:"",receipt:"",
      stock:isNaN(stock)?null:stock,utype:utype,monthly:monthly,pqty:pqty,pmon:pmon,purpose:purpose,need:use,brand:FV("f_brand"),specs:FV("f_specs"),
      urgWhy:urgent?FV("f_urgwhy"):"",opts:opts,rec:+rr.value,recWhy:FV("f_recwhy"),single:single,singleWhy:single?FV("f_singlewhy"):""};
  }else{
    const price=parseFloat($("f_price").value),link=FV("f_link");
    d={item:item,qty:qty,price:price,cat:$("f_cat").value,urgent:false,date:$("f_date").value,by:by,email:email,link:link,note:FV("f_note"),pic:pic,receipt:rec};
  }
  if(JSON.stringify(d).length>400000)return e("Images are too big. Remove one and try again.");
  if(!editId){
    const k=item.toLowerCase(),lk=(d.link||"").toLowerCase();
    const dup=raw.find(r=>Date.now()-new Date(r.date||r.created).getTime()<30*864e5&&((r.item||"").trim().toLowerCase()===k||(lk&&(r.link||"").trim().toLowerCase()===lk)));
    if(dup&&!confirm("Something similar was already requested: “"+dup.item+"” by "+(dup.by||"?")+" on "+(dup.date||"?")+".\nSave anyway?"))return;
  }
  LS("pch_name",by);LS("pch_email",email);
  let created=null;
  const resub=!!editId&&!isChecker&&!!decs[editId]&&decs[editId].status==="Rejected";
  if(resub){d.prevReason=decs[editId].reason||"";delete decs[editId]}
  if(editId)raw=raw.map(r=>r.id===editId?Object.assign({},r,d):r);
  else{created=Object.assign({id:"l"+Date.now(),type:tab,uid:myId,created:Date.now()},d);raw.push(created)}
  recompute();$("dlg").close();render();
  const nid=created?created.id:resub?editId:null,rr2=nid&&rows.find(x=>x.id===nid);
  if(rr2)notify("new",rr2);
  toast(created?"Saved. Waiting for approval.":resub?"Resubmitted. Waiting for approval.":"Saved");
};
$("cancel").onclick=()=>$("dlg").close();
$("imgx").onclick=()=>$("imgd").close();
$("add").onclick=()=>openForm(null);
$("rv").onclick=()=>{review=!review;sel.clear();render()};
["q","fs","fc","so"].forEach(i=>$(i).oninput=drawList);
CATS.forEach(c=>{[$("f_cat"),$("fc")].forEach(s=>{const o=el("option",null,c);o.value=c;s.appendChild(o)})});
/* ===== approver helpers ===== */
const APPG=["Press Needs review (oldest first).","Open the request. Approve, Reject with a reason, or ask in the comments.","After buying or paying, press Mark purchased / reimbursed."];
const LET="ABC";
function daysUntil(s){if(!s)return null;const a=new Date(s+"T00:00:00"),b=new Date();b.setHours(0,0,0,0);return Math.round((a-b)/864e5)}
function urgentDays(){let n=NaN;try{n=parseInt((JSON.parse(localStorage.getItem("pch_conf")||"{}")).urgentDays)}catch(e){}return n>=0?n:SEED.urgentDays}
function lowLimit(){let n=NaN;try{n=parseFloat((JSON.parse(localStorage.getItem("pch_conf")||"{}")).lowLimit)}catch(e){}return n>=0?n:SEED.lowLimit}
const isLow=total=>total!=null&&total<lowLimit();
function usageText(r){return r.utype==="once"?"One-time need":r.utype==="periodic"?(r.pqty?r.pqty+" every "+r.pmon+" month(s)":""):(r.monthly!=null?r.monthly+" per month":"")}
function chosenOpt(r){const L=r.opts||[];return L.find(o=>o.i===r.rec)||L[0]}
function needFlags(r){
  const f=[];if(r.type!=="Procurement"||r.stock==null)return f;
  const s=Number(r.stock)||0,q=r.qty||0;
  if(r.utype==="once"){
    f.push(["info","One-time need: not a regular item. Check the purpose."]);
    if(s>=q)f.push(["warn","Existing stock ("+s+") already covers the quantity ordered ("+q+")."]);
    return f;
  }
  if(r.monthly==null)return f;
  const m=Number(r.monthly)||0;
  if(m<=0){f.push(["warn","No usage recorded. Check why this is needed."]);return f}
  const now=s/m,after=(s+q)/m;
  f.push([now>=2?"warn":"ok","Stock now covers "+now.toFixed(1)+" month(s) of use."+(now>=2?" Is the order needed yet?":"")]);
  f.push([after>6?"warn":"ok","After this order: "+after.toFixed(1)+" month(s) of stock."+(after>6?" That is a large order.":"")]);
  return f;
}
function factsBox(r){
  const b=el("div","facts"),add=(k,v,wide)=>{if(v===""||v==null)return;const d=el("div",wide?"w":"");d.appendChild(el("small",null,k));d.appendChild(keep(el("span",null,String(v))));b.appendChild(d)};
  add("Current stock",r.stock);add("Usage",tr(usageText(r)));add("Order qty",r.qty);add("Date of usage",r.need);add("Preferred brand",r.brand);
  add("Purpose",r.purpose,1);if(r.urgent)add("Why urgent",r.urgWhy,1);add("Why this option",r.recWhy,1);add("Other specs",r.specs,1);
  if(r.prevReason&&r.state==="Pending")add("Resubmitted. Rejected before because",r.prevReason,1);
  if(r.single)add("Only one supplier",r.singleWhy||tr("Yes"),1);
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
  /* Rank: arrives in time first, then cheapest, then fastest. If urgent and late anyway, speed comes before price. */
  const order=L.slice().sort((a,b)=>(b.inTime-a.inTime)||(!a.inTime&&r.urgent?a.days-b.days:0)||(a.total-b.total)||(a.days-b.days));
  return{L:L,cheapest:cheapest,fastest:fastest,order:order,sug:order[0]};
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
    const k=P.order.findIndex(x=>x.i===o.i);
    if(L.length>1)tags.appendChild(el("span","tg rank"+k,["Best","2nd","3rd"][k]));
    if(o.i===P.cheapest.i)tags.appendChild(el("span","tg c","Cheapest"));
    if(o.i===P.fastest.i)tags.appendChild(el("span","tg f","Fastest"));
    th.appendChild(tags);hr.appendChild(th)});
  t.appendChild(hr);
  const row=(label,fn,cls)=>{const tr=document.createElement("tr");tr.appendChild(el("th","rl",label));
    L.forEach(o=>{const td=document.createElement("td"),v=fn(o);if(v!=null&&typeof v==="object")td.appendChild(v);else td.textContent=v==null?"":String(v);const c=cls?cls(o):"";if(c)td.className=c;tr.appendChild(td)});t.appendChild(tr)};
  row("Where",o=>keep(ib("span","wh",o.type==="store"?"store":"globe",o.where)));
  if(L.some(o=>o.pic))row("Picture",o=>{if(!o.pic)return"-";const im=el("img","opth");im.src=o.pic;im.alt="";im.onclick=()=>zoom(o.pic);return im});
  row("Price × qty",o=>fmt(o.price)+" × "+(r.qty||1));
  row("Delivery / travel",o=>fmt(o.ship||0));
  const top=Math.max.apply(null,L.map(o=>o.total))||1;
  row("Total",o=>{const w=el("div");w.appendChild(el("div",null,fmt(o.total)));const bar=el("div","cbar");bar.style.width=Math.max(4,o.total/top*100)+"%";w.appendChild(bar);return w},o=>"tot"+(o.i===P.cheapest.i?" best":""));
  row("Arrives in",o=>Number(o.days)===0?"Same day":o.days+" day(s)",o=>o.i===P.fastest.i?"fast":"");
  if(r.need)row("In time for "+r.need+"?",o=>o.inTime?"Yes":"No, too late",o=>o.inTime?"":"late");
  row("Notes",o=>keep(el("span",null,o.note||"-")));
  row("Link",o=>{const u=safeUrl(o.link);if(!u)return"-";const a=ib("a","lk","external","Open");a.href=u;a.target="_blank";a.rel="noopener noreferrer";return a});
  tw.appendChild(t);wrap.appendChild(tw);
  const sm=el("div","osum"),add=(k,txt,i0)=>{const d=el("div","flag "+k);d.appendChild(ic(i0));d.appendChild(document.createTextNode(txt));sm.appendChild(d)};
  const B=P.sug,N=P.order[1];
  add("ok","Best: "+onm(B)+", "+fmt(B.total)+", "+dtxt(B)+(B.inTime?". Cheapest that arrives in time.":"."),"circlecheck");
  if(N){const diff=N.total-B.total;add("info","2nd: "+onm(N)+", "+fmt(Math.abs(diff))+(diff<0?" cheaper":" more")+", "+dtxt(N)+(N.inTime?".":", too late."),"tag")}
  if(!B.inTime)add("warn","No option arrives before the date of usage.","alert");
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
  $("m_urgent").value=urgentDays();$("m_limit").value=lowLimit();$("m_service").value=m.service||"";$("m_template").value=m.template||"";$("m_key").value=m.key||"";$("m_site").value=m.siteUrl||"";
  $("sdt").textContent=first?"Set up the two approvers":"Settings";$("serr").textContent="";clearMarks($("sdlg"));$("sdlg").showModal();
}
function readSettings(){
  const A=[0,1].map(i=>({name:FV("a"+i+"_name"),email:FV("a"+i+"_email"),pin:$("a"+i+"_pin").value.trim()}));
  return{A:A,M:{service:FV("m_service"),template:FV("m_template"),key:FV("m_key"),siteUrl:FV("m_site")},U:parseInt($("m_urgent").value),L:parseFloat($("m_limit").value)};
}
$("ssave").onclick=()=>{
  const x=readSettings(),A=x.A,e=m=>{$("serr").textContent=m};
  const bad=[];
  A.forEach((a,i)=>{
    if(!a.name)bad.push(["a"+i+"_name","This is required."]);
    else if(i===1&&a.name.toLowerCase()===A[0].name.toLowerCase())bad.push(["a1_name","Choose a different name."]);
    if(a.email&&!MAIL.test(a.email))bad.push(["a"+i+"_email","Check this email."]);
    if(a.pin.length<4)bad.push(["a"+i+"_pin","At least 4 characters."]);
  });
  showBad($("sdlg"),bad);
  if(bad.length)return e("Please fill in the boxes marked in red.");
  try{localStorage.setItem("pch_appr",JSON.stringify(A));localStorage.setItem("pch_mail",JSON.stringify(x.M));localStorage.setItem("pch_conf",JSON.stringify({urgentDays:x.U>=0?x.U:urgentDays(),lowLimit:x.L>=0?x.L:lowLimit()}))}catch(err){return e("Could not save in this browser.")}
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
  approvers().forEach((a,i)=>{const o=keep(el("option",null,a.name));o.value=i;s.appendChild(o)});
  $("l_pin").value="";$("lerr").textContent="";clearMarks($("ldlg"));$("ldlg").showModal();$("l_pin").focus();
}
$("lgo").onclick=()=>{
  const A=approvers(),i=+$("l_who").value,a=A[i];
  if(!a||$("l_pin").value!==a.pin){showBad($("ldlg"),[["l_pin","Wrong PIN."]]);return}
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
  sm.appendChild(keep(el("div","t",r.item)));
  sm.appendChild(el("div","m",fmt(r.total)+" ("+r.qty+" × "+fmt(r.price)+") · requested by "+r.by));
  if(r.type==="Procurement"&&r.purpose)sm.appendChild(factsBox(r));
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
const PN=n=>'<span class="pin">'+n+'</span>';
const P_=n=>n?PN(n):'';
const TABSW=n=>'<div class="w-tabs"><i class="on">Procurement'+P_(n)+'</i><i>Claims</i><i>Overview</i></div>';
const BTNS=a=>'<div class="w-btns">'+a.map(b=>'<i class="'+(b[1]||'')+'">'+b[0]+P_(b[2])+'</i>').join('')+'</div>';
const CARDW=(extra,n)=>'<div class="w-card"><div class="w-th"></div><div class="w-mid"><b>A4 paper (box of 5)'+P_(n)+'</b><div><em class="k-wa">Pending</em><em>Office</em></div>'+(extra||BTNS([["Compare options"],["Edit"]]))+'</div><div class="w-pr"><b>RM 65.00</b></div></div>';
const FLD=(a,b,n)=>'<div class="w-f"><small>'+a+'</small><span>'+b+'</span>'+P_(n)+'</div>';
const OPTW=(on,n,w,p,a,b)=>'<div class="w-opt'+(on?' on':'')+'"><b><u>'+P_(a)+'</u>Option '+n+' · '+w+'</b><span>'+p+'</span>'+P_(b)+'</div>';
const GP=[
 {k:"Start",t:"Welcome",s:"Everything starts from this screen.",
  w:()=>'<div class="wf"><div class="w-hero"><b>Procurement &amp; Claims Hub</b><span class="w-q">?'+PN(1)+'</span><div class="w-pills"><i>Approver login'+PN(2)+'</i><i>Updates'+PN(3)+'</i><i>Auto'+PN(4)+'</i></div></div>'+TABSW(5)+CARDW()+'</div>',
  l:["Help: opens this guide.","Approver login: for the two approvers only.","Updates: decisions and questions.","Light or dark screen.","Tabs: Procurement = to buy. Claims = already paid. Overview = totals."]},
 {k:"New request",t:"Add a request",s:"Three steps to start.",
  w:()=>'<div class="wf">'+TABSW(1)+'<div class="w-bar"><span class="w-in">Search…</span><span class="w-btn">+ Add procurement'+PN(2)+'</span></div>'+CARDW(null,3)+'</div>',
  l:["Open the Procurement tab.","Press Add procurement.","Your request appears here with its status."]},
 {k:"The form",t:"Fill in the form",s:"Fields marked * are needed.",
  w:()=>'<div class="wf">'+FLD("Product name *","A4 paper",1)+'<div class="w-r">'+FLD("Current stock *","2",2)+FLD("How used *","Every month")+'</div>'+FLD("Purpose *","Printing for the admin team",3)+'<div class="w-r">'+FLD("Order qty *","4")+FLD("Date of usage *","20 Dec",4)+'</div></div>',
  l:["What you need.","What you have now, and how much you use.","What it is for, and which team.","The day you need it."]},
 {k:"3 options",t:"Compare shops",s:"Under RM "+lowLimit()+": 1 shop is enough. Otherwise give 3.",
  w:()=>'<div class="wf">'+OPTW(1,"A","Mr DIY (local store)","RM 62 + RM 3 delivery · same day",1,2)+OPTW(0,"B","Shopee","RM 58 + RM 6 delivery · 4 days")+OPTW(0,"C","Pinduoduo","RM 44 + RM 4.50 delivery · 30 days")+FLD("Why this option? *","Cheapest that arrives in time",3)+'</div>',
  l:["Tick the one you recommend.","For each: shop, price, delivery cost, days to arrive. Paste the link if online.","One line why. Only one supplier? Tick that box and explain."]},
 {k:"Urgent?",t:"Urgent or not",s:"The date of usage decides. You do not choose.",
  w:()=>'<div class="wf"><div class="w-line"><div class="w-zone u">URGENT'+PN(1)+'</div><div class="w-zone n">NOT URGENT'+PN(2)+'</div></div><div class="w-ticks"><span>Today</span><span>'+urgentDays()+' days</span><span>Later</span></div></div>',
  l:["Needed within "+urgentDays()+" days: urgent. Write a short reason.","Needed later: not urgent."]},
 {k:"Best option",t:"See the best option",s:"The table ranks your options for you.",
  w:()=>'<div class="wf"><table class="w-t2"><tr><th></th><th>A · Mr DIY<br><em>2nd</em></th><th>B · Shopee<br><em class="k-ok">Best'+PN(1)+'</em></th><th>C · PDD<br><em>3rd</em></th></tr><tr><th>Total</th><td>RM 251</td><td>RM 238</td><td class="best">RM 180.50'+PN(2)+'</td></tr><tr><th>Arrives</th><td class="fast">Same day'+PN(3)+'</td><td>4 days</td><td>30 days</td></tr><tr><th>In time?</th><td>Yes</td><td>Yes</td><td class="late">No'+PN(4)+'</td></tr></table></div>',
  l:["Best: the cheapest that arrives in time.","Green: cheapest price.","Blue: fastest.","Red: arrives too late."]},
 {k:"Track",t:"Follow your request",s:"The coloured label shows where it is.",
  w:()=>'<div class="wf"><div class="w-flow"><span class="st k-wa">Pending'+PN(1)+'</span><i class="ar"></i><span class="st k-ok">Approved'+PN(2)+'</span><i class="ar"></i><span class="st k-dn">Purchased'+PN(3)+'</span></div></div>',
  l:["Waiting for an approver.","Waiting to be bought.","Done and locked."]},
 {k:"Rejected",t:"If it is rejected",s:"Fix it and send it again.",
  w:()=>'<div class="wf"><div class="w-card no"><div class="w-th"></div><div class="w-mid"><b>A4 paper (box of 5)</b><div><em class="k-no">Rejected</em></div><div class="w-sum k-no">Reason: price too high'+PN(1)+'</div>'+BTNS([["Resubmit","k-ac",2]])+'</div></div></div>',
  l:["Read the reason.","Press Resubmit. Your old answers are filled in. Change only what is needed, then Save."]},
 {k:"Claims",t:"Claim money back",s:"For money you already paid for the company.",
  w:()=>'<div class="wf">'+FLD("Item *","Grab to client meeting",1)+'<div class="w-r">'+FLD("Quantity *","1")+FLD("Unit price (RM) *","38.50")+'</div>'+FLD("Receipt photo","receipt.jpg",2)+'</div>',
  l:["Open Claims, press Add claim.","Attach the receipt photo. After payment it shows Reimbursed."]},
 {k:"Buttons",btn:1},
 {k:"Review",a:1,t:"Approver: review",s:"Oldest requests come first.",
  w:()=>'<div class="wf"><div class="w-bar"><span class="w-btn">Needs review (2)'+PN(1)+'</span></div>'+CARDW(BTNS([["Approve","k-ok",3],["Reject","k-no"],["Compare options","",2]]))+'</div>',
  l:["Shows only waiting requests.","See all options side by side.","Approve, or Reject with a reason."]},
 {k:"Finish",a:1,t:"Approver: after buying",s:"Mark it and it is locked.",
  w:()=>'<div class="wf">'+CARDW(BTNS([["Mark purchased","k-dn",1]]))+'<div class="w-flow"><span class="st k-ok">Approved</span><i class="ar"></i><span class="st k-dn">Purchased · locked'+PN(2)+'</span></div></div>',
  l:["Press after the item is bought or paid.","It can no longer be rejected or changed."]}
];
const BT=[
 ["plus","Add","Starts a new request or claim.","Next to the search bar."],
 ["table","Compare options","Shows all options side by side with the best one marked.","On the request card."],
 ["comment","Comment","Opens the chat about a request. The number is how many messages.","On the request card."],
 ["pencil","Edit","Changes your request while it is still Pending.","On the request card."],
 ["trash","Delete","Removes your request while it is still Pending. Approvers can delete any entry.","On the request card."],
 ["repeat","Resubmit","Opens a rejected request with your old answers. Change what is needed and Save.","On a Rejected card."],
 ["repeat","Reorder","Copies an earlier request as a new one.","On approved or purchased cards."],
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
  ["bset","exp","rv","bkp","rst","wipe","settings"].forEach(i=>$(i).hidden=!isChecker);
  isChecker?setBtn("login","logout","Log out"):setBtn("login","lock","Approver login");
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

/* ===== language: English / Bahasa Melayu ===== */
const MS=new Map(`Procurement & Claims Hub|Hab Pembelian & Tuntutan
Every request in one place: item, price, photo and a link to check.|Semua permohonan di satu tempat: barang, harga, gambar dan pautan.
You can add requests and comments. Only the two approvers can approve (use Approver login).|Anda boleh buat permohonan dan komen. Hanya dua pelulus boleh meluluskan (guna Log masuk pelulus).
Approver login|Log masuk pelulus
Log out|Log keluar
Settings|Tetapan
Updates|Kemas kini
Auto|Auto
Light|Cerah
Dark|Gelap
Switch theme|Tukar tema
How to use this site|Cara guna laman ini
Procurement|Pembelian
Claims|Tuntutan bayaran
Overview|Ringkasan
Total|Jumlah
Pending|Menunggu
Approved|Diluluskan
Approved (awaiting)|Lulus (belum selesai)
Approved · awaiting purchase|Lulus · belum dibeli
Approved · awaiting reimbursement|Lulus · belum dibayar
Purchased|Sudah dibeli
Reimbursed|Sudah dibayar balik
Purchased / Reimbursed|Dibeli / Dibayar balik
Rejected|Ditolak
Search item, name, note…|Cari barang, nama, nota…
All status|Semua status
All categories|Semua kategori
Sort|Susun
Urgent / newest|Segera / terbaru
Oldest first|Paling lama dahulu
Highest price|Harga tertinggi
Lowest price|Harga terendah
Add procurement|Tambah pembelian
Add claim|Tambah tuntutan
+ Add entry|+ Tambah
Office|Pejabat
Travel|Perjalanan
IT|IT
Food|Makanan
Maintenance|Penyelenggaraan
Other|Lain-lain
Nothing here yet. Click the Add button to start.|Belum ada apa-apa. Tekan butang Tambah untuk mula.
No matches.|Tiada padanan.
Nothing waiting for review|Tiada yang menunggu semakan
Urgent|Segera
Possible duplicate|Mungkin berulang
Open link|Buka pautan
Receipt|Resit
Approve|Lulus
Reject|Tolak
Edit|Ubah
Delete|Padam
Resubmit|Hantar semula
Reorder|Pesan semula
Compare options|Banding pilihan
Completed and locked|Selesai dan dikunci
Waiting for the requester to resubmit|Menunggu pemohon hantar semula
Mark purchased|Tanda sudah dibeli
Mark reimbursed|Tanda sudah dibayar
Reason for rejection|Sebab ditolak
Reason for rejection *|Sebab ditolak *
Select all pending|Pilih semua yang menunggu
Clear|Kosongkan
Send|Hantar
Reply…|Balas…
Ask a question, e.g. any cheaper option?|Tanya soalan, cth. ada yang lebih murah?
Requester|Pemohon
Existing stock|Stok sedia ada
Usage|Penggunaan
Order qty|Kuantiti pesanan
Date of usage|Tarikh diperlukan
Preferred brand|Jenama pilihan
Purpose|Tujuan
Why urgent|Sebab segera
Why this option|Sebab pilihan ini disyorkan
Other specs|Spesifikasi lain
Only one supplier|Hanya satu pembekal
Resubmitted. Rejected before because|Dihantar semula. Dulu ditolak kerana
Yes|Ya
No, too late|Tidak, terlambat
One-time need|Sekali sahaja
One-time need: not a regular item. Check the purpose.|Keperluan sekali sahaja, bukan barang biasa. Semak tujuan.
No usage recorded. Check why this is needed.|Tiada penggunaan direkod. Semak kenapa diperlukan.
Option A|Pilihan A
Option B|Pilihan B
Option C|Pilihan C
Where|Kedai
Price × qty|Harga × kuantiti
Delivery / travel|Penghantaran / perjalanan
Arrives in|Sampai dalam
Notes|Nota
Link|Pautan
Open|Buka
Same day|Hari sama
same day|hari sama
Requester's pick|Pilihan pemohon
Best|Terbaik
2nd|Ke-2
3rd|Ke-3
Cheapest|Termurah
Fastest|Terpantas
No option arrives before the date of usage.|Tiada pilihan sampai sebelum tarikh diperlukan.
New procurement request|Permohonan pembelian baru
New claim|Tuntutan baru
Edit procurement request|Ubah permohonan pembelian
Edit claim|Ubah tuntutan
Resubmit procurement request|Hantar semula permohonan pembelian
Resubmit claim|Hantar semula tuntutan
Fields with * are needed. Small orders need only 1 shop. Order early.|Ruang bertanda * wajib diisi. Pesanan kecil hanya perlu 1 kedai. Hantar permohonan lebih awal.
1. What do you need?|1. Apa yang anda perlukan?
2. Where to buy?|2. Beli di mana?
3. About you|3. Maklumat anda
Product Name *|Nama barang *
Item *|Barang *
Order Quantity *|Kuantiti pesanan *
Quantity *|Kuantiti *
How many do you have now? *|Berapa yang ada sekarang? *
How many do you have now? (optional)|Berapa yang ada sekarang? (pilihan)
How many are used per month? *|Kadar penggunaan sebulan? *
How many are used per month? (optional)|Kadar penggunaan sebulan? (pilihan)
Quantity used each time *|Kuantiti setiap kali guna *
Quantity used each time (optional)|Kuantiti setiap kali guna (pilihan)
Used every how many months? *|Diguna setiap berapa bulan? *
Used every how many months? (optional)|Diguna setiap berapa bulan? (pilihan)
How is it used? *|Bagaimana ia digunakan? *
Every month|Setiap bulan
Every few months|Setiap beberapa bulan
What is it for? *|Tujuan pembelian? *
What is it for, and which team will use it?|Untuk apa, dan pasukan mana yang guna?
Unit price (RM) *|Harga seunit (RM) *
Date of Usage *|Tarikh diperlukan *
Why is it urgent? *|Kenapa segera? *
One short reason, so the approver can decide quickly|Satu sebab ringkas supaya pelulus cepat buat keputusan
Date of expense|Tarikh perbelanjaan
More details (optional): preferred brand, other specs|Butiran lanjut (pilihan): jenama, spesifikasi
Preferred Brand|Jenama pilihan
Other Required Specs|Spesifikasi lain
Size, colour, model, certificate…|Saiz, warna, model, sijil…
Tick if you recommend it|Tanda jika anda syorkan
Platform or store *|Platform atau kedai *
Online|Dalam talian
Local store|Kedai setempat
Unit price RM *|Harga seunit RM *
Delivery RM|Penghantaran RM
Days to arrive *|Hari untuk sampai *
Link (optional for stores)|Pautan (pilihan bagi kedai)
Note: quality / stock|Nota: kualiti / stok
+ Add another shop|+ Tambah kedai lain
Only one supplier is available for this item|Hanya ada satu pembekal untuk barang ini
Why only one supplier?|Kenapa hanya satu pembekal?
Why this option? *|Sebab pilihan ini disyorkan? *
One line, e.g. cheapest that arrives in time|Satu ayat, cth. paling murah dan tiba tepat pada masanya
Please compare 3 shops or platforms.|Sila bandingkan 3 kedai atau platform.
Fill in at least two options to see the comparison table.|Sila isikan sekurang-kurangnya dua pilihan untuk memaparkan jadual perbandingan.
Requested By *|Pemohon *
Your email (for updates)|E-mel anda (untuk kemas kini)
Note (optional)|Nota (pilihan)
Category|Kategori
Link (optional)|Pautan (pilihan)
Picture (optional)|Gambar (pilihan)
Receipt photo (optional)|Gambar resit (pilihan)
Cancel|Batal
Save|Simpan
Close|Tutup
Back|Kembali
Next|Seterusnya
Reject entry|Tolak permohonan
e.g. Price too high, please get a cheaper quote|cth. Harga tinggi, cari yang lebih murah
Please write a reason.|Sila tulis sebab.
Approve this request?|Luluskan permohonan ini?
Message to the requester (optional)|Mesej kepada pemohon (pilihan)
Only the two approvers can approve or reject.|Hanya dua pelulus boleh lulus atau tolak.
Approver|Pelulus
PIN|PIN
Log in|Log masuk
Wrong PIN.|PIN salah.
No updates yet.|Belum ada kemas kini.
Product name, quantity and Requested by are required.|Nama barang, kuantiti dan nama pemohon wajib diisi.
Item, quantity and Requested by are required.|Barang, kuantiti dan nama pemohon wajib diisi.
Enter a valid email address or leave it empty.|Masukkan e-mel yang sah atau biarkan kosong.
Existing stock quantity is required (type 0 if you have none).|Stok sedia ada wajib diisi (taip 0 jika tiada).
Stock cannot be less than 0.|Stok tidak boleh kurang daripada 0.
Monthly consume quantity is required.|Penggunaan sebulan wajib diisi.
Enter the quantity used each time and how many months between uses.|Isi kuantiti setiap kali guna dan jarak bulan.
Purpose is required.|Tujuan wajib diisi.
Date of usage is required.|Tarikh diperlukan wajib diisi.
Date of usage is in the past. Pick today or a later date.|Tarikh sudah lepas. Pilih hari ini atau selepasnya.
This request is urgent. Please write a short reason.|Permohonan ini segera. Sila tulis sebab ringkas.
Add at least one shop with its price and days to arrive.|Tambah sekurang-kurangnya satu kedai dengan harga dan hari sampai.
Please give at least 3 options from different shops or platforms. If only one supplier exists, tick the box and explain.|Sila beri sekurang-kurangnya 3 pilihan daripada kedai berbeza. Jika hanya ada satu pembekal, tandakan kotak dan jelaskan.
Please explain why there is only one supplier.|Sila jelaskan kenapa hanya satu pembekal.
Tick the option you recommend.|Tandakan pilihan yang anda syorkan.
Please say in one line why you chose that option.|Nyatakan dalam satu ayat kenapa pilih itu.
A valid unit price is required.|Harga seunit yang sah wajib diisi.
Link must start with https://|Pautan mesti bermula dengan https://
Images are too big. Remove one and try again.|Gambar terlalu besar. Buang satu dan cuba lagi.
Could not read that image.|Gambar itu tidak dapat dibaca.
Delete this entry? This cannot be undone.|Padam permohonan ini? Tidak boleh dikembalikan.
Please re-check the prices and delivery time of each option.|Sila semak semula harga dan masa penghantaran setiap pilihan.
Saved. Waiting for approval.|Disimpan. Menunggu kelulusan.
Resubmitted. Waiting for approval.|Dihantar semula. Menunggu kelulusan.
Saved|Disimpan
Deleted|Dipadam
All data cleared|Semua data dikosongkan
Settings saved|Tetapan disimpan
Rejected entries must be resubmitted by the requester first.|Yang ditolak mesti dihantar semula oleh pemohon dahulu.
Press Needs review (oldest first).|Tekan Perlu disemak (paling lama dahulu).
Open the request. Approve, Reject with a reason, or ask in the comments.|Buka permohonan. Lulus, Tolak dengan sebab, atau tanya di ruang komen.
After buying or paying, press Mark purchased / reimbursed.|Selepas beli atau bayar, tekan Tanda sudah dibeli / dibayar.
Set budgets|Tetapkan bajet
Backup|Sandaran
Restore|Pulihkan
Clear all data|Kosongkan semua data
Export approved (CSV)|Eksport yang lulus (CSV)
Print|Cetak
All months|Semua bulan
Budget used this month|Bajet digunakan bulan ini
Spending by month|Belanja mengikut bulan
By category|Mengikut kategori
By person|Mengikut orang
Charts count approved spending only (including purchased/reimbursed).|Carta hanya mengira perbelanjaan yang telah diluluskan (termasuk yang sudah dibeli atau dibayar balik).
Data is saved in this browser only. Use Backup and Restore to move data to another computer or share it.|Data disimpan dalam pelayar ini sahaja. Gunakan Sandaran & Pulihkan untuk memindahkan data ke komputer lain atau kongsi data.
No approved spending yet.|Belum ada belanja diluluskan.
Pick a month to see budget usage.|Pilih bulan untuk lihat penggunaan bajet.
No budgets set yet.|Bajet belum ditetapkan.
No budgets set. Click “Set budgets”.|Bajet belum ditetapkan. Tekan “Tetapkan bajet”.
Monthly budget per category (RM)|Bajet bulanan setiap kategori (RM)
Leave empty for no limit.|Biarkan kosong jika tiada had.
Save budgets|Simpan bajet
Set up the two approvers|Sediakan dua pelulus
Exactly two people can approve. Each needs a name and a PIN. Emails are used for notifications.|Tepat dua orang boleh meluluskan. Setiap seorang perlu nama dan PIN. E-mel digunakan untuk makluman.
Approver 1|Pelulus 1
Approver 2|Pelulus 2
Name|Nama
Email|E-mel
PIN (at least 4 characters)|PIN (sekurang-kurangnya 4 aksara)
Urgent limit|Had segera
One shop is enough below (RM)|Satu kedai cukup jika di bawah (RM)
Default 50. Type 0 to always need 3|Asal 50. Taip 0 untuk sentiasa perlu 3
Urgent if needed within … days (default 21)|Segera jika diperlukan dalam … hari (asal 21)
Email notifications (EmailJS)|Makluman e-mel (EmailJS)
Create a free account at emailjs.com, add an email service and a template that uses {{to_email}}, {{subject}} and {{message}}. Then paste the IDs here. Leave empty to use only the bell.|Buat akaun percuma di emailjs.com, tambah servis e-mel dan templat yang guna {{to_email}}, {{subject}} dan {{message}}. Kemudian tampal ID di sini. Biarkan kosong untuk guna loceng sahaja.
Service ID|ID servis
Template ID|ID templat
Public key|Kunci awam
Website address people should open (optional)|Alamat laman web (pilihan)
Send test email|Hantar e-mel ujian
Both approvers need a name.|Kedua-dua pelulus perlu nama.
The two approvers must be different people.|Dua pelulus mesti orang berbeza.
Each PIN needs at least 4 characters.|Setiap PIN perlu sekurang-kurangnya 4 aksara.
Check the email addresses.|Semak alamat e-mel.
Shortcuts:|Pintasan:
search ·|cari ·
new entry|tambah baru
Order qty *|Kuantiti pesanan *
Printing for the admin team|Cetakan untuk pasukan admin
This is required.|Wajib diisi.
Enter 1 or more.|Masukkan 1 atau lebih.
This cannot be less than 0.|Tidak boleh kurang daripada 0.
Enter a valid email, or leave it empty.|Masukkan e-mel yang sah, atau biarkan kosong.
Pick today or a later date.|Pilih hari ini atau selepasnya.
It is urgent. Write a short reason.|Ini segera. Tulis sebab ringkas.
Fill in the boxes in red.|Isi kotak berwarna merah.
The link must start with https://|Pautan mesti bermula dengan https://
Add 3 shops, or tick “only one supplier”.|Tambah 3 kedai, atau tandakan “hanya satu pembekal”.
Please fill in the boxes marked in red.|Sila isi kotak yang bertanda merah.
Choose a different name.|Pilih nama yang berbeza.
At least 4 characters.|Sekurang-kurangnya 4 aksara.
Check this email.|Semak e-mel ini.
Current stock quantity *|Kuantiti stok semasa *
Current stock quantity (optional)|Kuantiti stok semasa (pilihan)
Current stock|Stok semasa
Current stock *|Stok semasa *
Picture|Gambar
Remove picture|Buang gambar
Start|Mula
Welcome|Selamat datang
Everything starts from this screen.|Semuanya bermula di skrin ini.
Help: opens this guide.|Bantuan: buka panduan ini.
Approver login: for the two approvers only.|Log masuk pelulus: untuk dua pelulus sahaja.
Updates: decisions and questions.|Kemas kini: keputusan dan soalan.
Light or dark screen.|Skrin cerah atau gelap.
Tabs: Procurement = to buy. Claims = already paid. Overview = totals.|Tab: Pembelian = nak beli. Tuntutan bayaran = sudah bayar. Ringkasan = jumlah.
Search…|Cari…
+ Add procurement|+ Tambah pembelian
New request|Permohonan baru
Add a request|Buat permohonan
Three steps to start.|Tiga langkah untuk mula.
Open the Procurement tab.|Buka tab Pembelian.
Press Add procurement.|Tekan Tambah pembelian.
Your request appears here with its status.|Permohonan anda muncul di sini bersama statusnya.
The form|Borang
Fill in the form|Isi borang
Fields marked * are needed.|Ruang bertanda * wajib diisi.
Product name *|Nama barang *
Stock now *|Stok sekarang *
How used *|Cara guna *
Purpose *|Tujuan *
Date of usage *|Tarikh diperlukan *
What you need.|Barang yang diperlukan.
What you have now, and how much you use.|Stok semasa, dan kadar penggunaan.
What it is for, and which team.|Kegunaan, dan untuk pasukan mana.
The day you need it.|Tarikh diperlukan.
3 options|3 pilihan
Compare shops|Banding kedai
Why this option?|Sebab pilihan ini disyorkan?
Cheapest that arrives in time|Paling murah dan tiba tepat pada masanya
Tick the one you recommend.|Tandakan pilihan yang disyorkan.
For each: shop, price, delivery cost, days to arrive. Paste the link if online.|Untuk setiap satu: kedai, harga, kos penghantaran, tempoh sampai. Letak pautan jika beli online.
One line why. Only one supplier? Tick that box and explain.|Sebab ringkas (1 ayat). Hanya satu pembekal? Tandakan kotak tersebut dan nyatakan sebab.
Urgent?|Segera?
Urgent or not|Segera atau tidak
The date of usage decides. You do not choose.|Tarikh diperlukan yang tentukan. Anda tidak perlu pilih.
URGENT|SEGERA
NOT URGENT|TIDAK SEGERA
Today|Hari ini
Later|Kemudian
Needed later: not urgent.|Untuk kegunaan kemudian: tidak segera.
Best option|Pilihan terbaik
See the best option|Lihat pilihan terbaik
The table ranks your options for you.|Jadual menyusun pilihan anda.
Arrives|Sampai
In time?|Sempat?
No|Tidak
Best: the cheapest that arrives in time.|Terbaik: Paling murah dan tiba tepat pada masanya.
Green: cheapest price.|Hijau: harga termurah.
Blue: fastest.|Biru: Penghantaran terpantas.
Red: arrives too late.|Merah: lambat sampai.
Track|Status
Follow your request|Ikuti permohonan anda
The coloured label shows where it is.|Label berwarna menunjukkan kedudukannya.
Waiting for an approver.|Menunggu pelulus.
Waiting to be bought.|Menunggu dibeli.
Done and locked.|Selesai dan dikunci.
If it is rejected|Jika ditolak
Fix it and send it again.|Betulkan dan hantar semula.
Reason: price too high|Sebab: harga terlalu tinggi
Read the reason.|Baca sebabnya.
Press Resubmit. Your old answers are filled in. Change only what is needed, then Save.|Tekan Hantar semula. Jawapan lama sudah terisi. Ubah yang perlu sahaja, kemudian Simpan.
Claim money back|Tuntut balik wang
For money you already paid for the company.|Untuk wang yang anda sudah bayar bagi pihak syarikat.
Receipt photo|Gambar resit
Open Claims, press Add claim.|Buka Tuntutan bayaran, tekan Tambah tuntutan.
Attach the receipt photo. After payment it shows Reimbursed.|Lampirkan gambar resit. Selepas dibayar, statusnya Sudah dibayar balik.
Buttons|Butang
Tap a button name to see what it does.|Tekan nama butang untuk lihat fungsinya.
All buttons|Semua butang
Outlined buttons are for approvers only.|Butang bergaris untuk pelulus sahaja.
Add|Tambah
Comment|Komen
Needs review|Perlu disemak
Backup / Restore|Sandaran / Pulihkan
Export|Eksport
Starts a new request or claim.|Mula permohonan atau tuntutan baru.
Shows all options side by side with the best one marked.|Papar semua pilihan bersebelahan, yang terbaik ditanda.
Opens the chat about a request. The number is how many messages.|Buka perbualan tentang permohonan. Nombor ialah bilangan mesej.
Changes your request while it is still Pending.|Ubah permohonan semasa masih Menunggu.
Removes your request while it is still Pending. Approvers can delete any entry.|Padam permohonan semasa masih Menunggu. Pelulus boleh memadam mana-mana rekod.
Opens a rejected request with your old answers. Change what is needed and Save.|Membuka semula permohonan yang ditolak berserta maklumat asal. Kemas kini mana yang perlu dan Simpan.
Copies an earlier request as a new one.|Salin permohonan lama sebagai yang baru.
Opens the product page in a new tab.|Buka halaman barang di tab baru.
Shows the receipt photo of a claim.|Papar gambar resit tuntutan.
Shows answers, questions and decisions.|Papar jawapan, soalan dan keputusan.
Shows only pending requests, oldest first.|Papar yang menunggu sahaja, paling lama dahulu.
Approves with an optional message.|Luluskan, mesej tidak wajib.
Rejects. A reason is required and the requester must resubmit.|Tolak. Sebab wajib dan pemohon mesti hantar semula.
Finishes the request. It is then locked.|Selesaikan permohonan. Selepas itu dikunci.
Saves all data to a file, or loads it back.|Simpan semua data ke fail, atau muat semula.
Downloads approved items as a CSV for finance.|Muat turun yang lulus sebagai CSV untuk kewangan.
Next to the search bar.|Di sebelah bar carian.
On the request card.|Pada kad permohonan.
On a Rejected card.|Pada kad Ditolak.
On approved or purchased cards.|Pada kad yang lulus atau sudah dibeli.
On the claim card.|Pada kad tuntutan.
Top of the page.|Di bahagian atas.
On a Pending card.|Pada kad Menunggu.
On a Pending or Approved card.|Pada kad Menunggu atau Diluluskan.
On an Approved card.|Pada kad Diluluskan.
Overview tab.|Tab Ringkasan.
Review|Semakan
Approver: review|Pelulus: semak
Oldest requests come first.|Yang paling lama dahulu.
Shows only waiting requests.|Papar yang menunggu sahaja.
See all options side by side.|Lihat semua pilihan bersebelahan.
Approve, or Reject with a reason.|Lulus, atau Tolak dengan sebab.
Finish|Selesai
Approver: after buying|Pelulus: selepas beli
Mark it and it is locked.|Tandakan dan ia dikunci.
Purchased · locked|Sudah dibeli · dikunci
Press after the item is bought or paid.|Tekan selepas barang dibeli atau dibayar.
It can no longer be rejected or changed.|Tidak boleh ditolak atau diubah lagi.`.split("\n").map(l=>l.split("|")));
const w_=s=>MS.get(s)||s;
const days_=s=>s.replace(/(\d+) day\(s\)/g,"$1 hari").replace(/same day/g,"hari sama");
/* Sentences with numbers or names inside. Typed text is carried over unchanged. */
const PAT=[
 [/^(\d+) to review$/,"$1 perlu disemak"],[/^Needs review \((\d+)\)$/,"Perlu disemak ($1)"],
 [/^Approve selected \((\d+)\)$/,"Lulus yang dipilih ($1)"],[/^Approve (\d+) entries\?$/,"Luluskan $1 permohonan?"],
 [/^Approver desk · (.*): review, approve or reject requests\.$/,"Meja pelulus · $1: semak, lulus atau tolak permohonan."],
 [/^Approver desk: (\d+) requests? waiting for you$/,"Meja pelulus: $1 permohonan menunggu anda"],
 [/^Approver( · .*? · | · )(.*)$/,(m,a,b)=>"Pelulus"+a+b],[/^Requester · (.*)$/,"Pemohon · $1"],
 [/^Recommended: (.*) · (RM [\d,.]+) · (.*)$/,(m,a,b,c)=>"Disyorkan: "+a+" · "+b+" · "+days_(c)],
 [/^(Approved|Rejected|Purchased|Reimbursed) by (.*)$/,(m,a,b)=>w_(a)+" oleh "+b],
 [/^(.*) \+ (RM [\d,.]+) delivery$/,"$1 + $2 penghantaran"],
 [/^(\S+) per month$/,"$1 sebulan"],[/^(\S+) every (\S+) month\(s\)$/,"$1 setiap $2 bulan"],
 [/^(\d+) day\(s\)$/,"$1 hari"],
 [/^Stock now covers (\S+) month\(s\) of use\.(.*)$/,(m,a,b)=>"Stok sekarang cukup untuk "+a+" bulan."+(b?" Perlu pesan sekarang?":"")],
 [/^After this order: (\S+) month\(s\) of stock\.(.*)$/,(m,a,b)=>"Selepas pesanan ini: stok "+a+" bulan."+(b?" Pesanan yang besar.":"")],
 [/^Existing stock \((.*)\) already covers the quantity ordered \((.*)\)\.$/,"Stok sedia ada ($1) sudah cukup untuk kuantiti dipesan ($2)."],
 [/^Option ([ABC])$/,"Pilihan $1"],[/^Option ([ABC]) · (.*)$/,(m,a,b)=>"Pilihan "+a+" · "+b.replace("(local store)","(kedai setempat)")],
 [/^Best: Option ([ABC]) (.*)$/,(m,a,b)=>"Terbaik: Pilihan "+a+" "+days_(b).replace("Cheapest that arrives in time","Paling murah dan tiba tepat pada masanya")],
 [/^2nd: Option ([ABC]) (.*)$/,(m,a,b)=>"Ke-2: Pilihan "+a+" "+days_(b).replace(" cheaper"," lebih murah").replace(" more,"," lebih mahal,").replace("too late","terlambat")],
 [/^The requester chose Option ([ABC]) (.*?) instead\.(?: Reason: (.*))?$/,(m,a,b,c)=>"Pemohon pilih Pilihan "+a+" "+b+"."+(c?" Sebab: "+c:"")],
 [/^In time for (.*)\?$/,"Sempat sebelum $1?"],
 [/^Needed in (-?\d+) day\(s\): URGENT \(limit (\d+) days\)\. Please give a short reason\.$/,"Diperlukan dalam $1 hari: SEGERA (had $2 hari). Sila beri sebab ringkas."],
 [/^Needed in (\d+) day\(s\): not urgent\..*$/,"Diperlukan dalam $1 hari: tidak segera. Rancang awal dan pilih yang termurah."],
 [/^Total for your pick: (.*?)( \+ (RM [\d,.]+) delivery\))?$/,(m,a,b,c)=>"Jumlah pilihan anda: "+a+(b?" + "+c+" penghantaran)":"")],
 [/^Total: (.*)$/,"Jumlah: $1"],
 [/^Under (RM [\d,.]+): 1 shop is enough\. Stock questions are optional\.$/,"Bawah $1: 1 kedai sudah cukup. Soalan stok tidak wajib."],
 [/^Type the price\. Under (RM [\d,.]+) needs only 1 shop\.$/,"Masukkan anggaran harga. Bawah $1 hanya perlu 1 pilihan kedai."],
 [/^Under RM (\S+): 1 shop is enough\. Otherwise give 3\.$/,"Bawah RM $1: 1 kedai cukup. Jika tidak, beri 3."],
 [/^Needed within (\d+) days: urgent\. Write a short reason\.$/,"Diperlukan dalam $1 hari: segera. Tulis sebab ringkas."],
 [/^(\d+) days$/,"$1 hari"],[/^RM (\S+) \+ RM (\S+) delivery · (.*)$/,(m,a,b,c)=>"RM "+a+" + RM "+b+" hantar · "+c.replace("same day","hari sama").replace("days","hari")],
 [/^Where: (.*)$/,(m,a)=>"Lokasi: "+w_(a)],
 [/^Rejected: (.*)\. Change what is needed, then press Save to resubmit\.$/,"Ditolak: $1. Ubah yang perlu, kemudian tekan Simpan untuk hantar semula."],
 [/^Reorder: (.*)$/,"Pesan semula: $1"],
 [/^Option ([ABC]) is incomplete.*$/,"Pilihan $1 belum lengkap: perlu kedai, harga dan bilangan hari."],
 [/^Option ([ABC]): the link must start with https:\/\/$/,"Pilihan $1: pautan mesti bermula dengan https://"],
 [/^Something similar was already requested: (.*) by (.*) on (.*)\.\nSave anyway\?$/,"Barang serupa sudah dimohon: $1 oleh $2 pada $3.\nSimpan juga?"],
 [/^This is already (purchased|reimbursed)\..*$/,"Ini sudah selesai. Jika dipadam, ia hilang daripada jumlah dan eksport kewangan, dan tidak boleh dikembalikan. Padam?"],
 [/^Already (purchased|reimbursed): this entry is locked\.$/,"Sudah selesai: permohonan ini dikunci."],
 [/^Clear ALL (\d+) requests[\s\S]*$/,"Kosongkan SEMUA $1 permohonan dan tuntutan, berserta komen, kemas kini dan bajet?\n\nTidak boleh dikembalikan. Nama pelulus, PIN dan tetapan disimpan."],
 [/^Replace all current data with this backup\?$/,"Gantikan semua data dengan sandaran ini?"],
 [/^(RM .*\)) · requested by (.*)$/,"$1 · pemohon: $2"],
 [/^(Version \d+ ·) Shortcuts:$/,"$1 Pintasan:"],
 [/^Welcome, (.*)$/,"Selamat datang, $1"],
 [/^New procurement request: (.*)$/,"Permohonan pembelian baru: $1"],[/^New claim request: (.*)$/,"Tuntutan baru: $1"],
 [/^Your (procurement|claim) request is (\w+): (.*)$/,(m,a,b,c)=>(a==="claim"?"Tuntutan":"Permohonan pembelian")+" anda "+w_(b[0].toUpperCase()+b.slice(1)).toLowerCase()+": "+c],
 [/^Question from the approver: (.*)$/,"Soalan daripada pelulus: $1"],[/^Reply from (.*)$/,"Balasan daripada $1"]
];
let lang="en";try{lang=localStorage.getItem("pch_lang")||"en"}catch(e){}
function tr(s){
  if(lang!=="ms"||!s)return s;
  const k=String(s).trim();let o=MS.get(k);
  if(o===undefined)for(const p of PAT)if(p[0].test(k)){o=k.replace(p[0],p[1]);break}
  return o===undefined?s:String(s).replace(k,()=>o);
}
function trNode(n){
  const p=n.parentElement;if(!p||p.closest('[translate="no"],script,style,textarea'))return;
  if(n._out!==n.nodeValue)n._en=n.nodeValue;
  const v=tr(n._en);n._out=v;if(n.nodeValue!==v)n.nodeValue=v;
}
const ATTRS=["placeholder","title","aria-label"];
function trEl(e){
  if(e.closest('[translate="no"]'))return;
  ATTRS.forEach(a=>{const cur=e.getAttribute(a);if(cur==null)return;e._a=e._a||{};const m=e._a[a]=e._a[a]||{};
    if(m.out!==cur)m.en=cur;m.out=tr(m.en);if(cur!==m.out)e.setAttribute(a,m.out)});
}
function trTree(root){
  if(root.nodeType===3)return trNode(root);
  if(root.nodeType!==1)return;
  trEl(root);root.querySelectorAll("*").forEach(trEl);
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))trNode(n);
}
new MutationObserver(list=>list.forEach(m=>{
  if(m.type==="childList")m.addedNodes.forEach(trTree);
  else if(m.type==="characterData")trNode(m.target);
  else trEl(m.target);
})).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
const askEn=window.confirm.bind(window);window.confirm=msg=>askEn(tr(msg));
function setLang(l){lang=l;try{localStorage.setItem("pch_lang",l)}catch(e){}document.documentElement.lang=l;$("lang").textContent=l==="ms"?"English":"Bahasa Melayu";render();trTree(document.body)}
$("lang").onclick=()=>setLang(lang==="ms"?"en":"ms");
loadStore();myId=getMe();
try{const ai=sessionStorage.getItem("pch_in"),a=ai!==null?approvers()[+ai]:null;if(a){approver=Object.assign({i:+ai},a);isChecker=true}}catch(e){}
recompute();setRole();render();
$("login").onclick=()=>{
  if(isChecker){logout();return}
  if(approvers().length<2){openSettings(true);return}
  openLogin();
};
$("bkp").onclick=()=>dl(new Blob([JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets,notes:notes})],{type:"application/json"}),"procurement-backup-"+today()+".json");
$("rst").onclick=()=>$("rstf").click();
$("wipe").onclick=()=>{
  if(!isChecker||!confirm("Clear ALL "+raw.length+" requests and claims, with their comments, updates and budgets?\n\nThis cannot be undone. Approver names, PINs and settings are kept."))return;
  raw=[];decs={};cmts={};budgets={};notes=[];sel.clear();openC.clear();openT.clear();Object.keys(drafts).forEach(k=>delete drafts[k]);
  recompute();render();toast("All data cleared");
};
$("rstf").onchange=function(){const f=this.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=()=>{try{const x=JSON.parse(rd.result);if(!Array.isArray(x.raw))throw 0;if(!confirm("Replace all current data with this backup?"))return;
    raw=x.raw;decs=x.decs||{};cmts=x.cmts||{};budgets=x.budgets||{};notes=x.notes||[];recompute();render()}catch(e){toast("That is not a valid backup file.")}};
  rd.readAsText(f);this.value=""};setLang(lang);
