/* ===== config ===== */
/* Settings: edit these to change categories, tabs or the storage key */
const CATS=["Office","Travel","IT","Food","Maintenance","Other"];
const TABS=[["Procurement","Procurement","cart"],["Claim","Claims","card"],["Repurchase","Repurchase","repeat"],["Overview","Overview","chart"]];
const SFILT=["","Pending","Approved","Done","Rejected"]; /* what each stat card filters to */
const CATICON={Office:"building",Travel:"plane",IT:"laptop",Food:"utensils",Maintenance:"wrench",Other:"tag"};
const KEY="pch_v1";
const SORTS={
  urgent:(a,b)=>(!!b.urgent-!!a.urgent)||(b.date||"").localeCompare(a.date||"")||(b.created||0)-(a.created||0),
  old:(a,b)=>(a.date||"").localeCompare(b.date||"")||(a.created||0)-(b.created||0),
  high:(a,b)=>b.total-a.total,
  low:(a,b)=>a.total-b.total
};

/* ===== utils ===== */
/* Small helpers */
const $=i=>document.getElementById(i);
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
/* Icons: ico(name) -> <svg> from the sprite in index.html; withIco/ib/bdg build labelled nodes */
function ico(n){const NS="http://www.w3.org/2000/svg",s=document.createElementNS(NS,"svg"),u=document.createElementNS(NS,"use");s.setAttribute("class","ic");s.setAttribute("aria-hidden","true");u.setAttribute("href","#i-"+n);s.appendChild(u);return s}
function withIco(node,n,txt){node.textContent="";node.appendChild(ico(n));if(txt!=null&&txt!=="")node.appendChild(document.createTextNode(txt));return node}
function ib(cls,n,txt){return withIco(el("button",cls),n,txt)}
function bdg(cls,n,txt){return withIco(el("span","badge ib "+cls),n,txt)}
const fmt=n=>"RM "+Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const safeUrl=u=>/^https:\/\//i.test(u||"")?u:"";
const mkey=r=>(r.date||new Date(r.created||Date.now()).toISOString().slice(0,10)).slice(0,7);
const curMon=()=>new Date().toISOString().slice(0,7);
const doneWord=t=>t==="Claim"?"Reimbursed":"Purchased";
function dl(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function toast(msg,kind){const t=el("div","toast"+(kind==="err"?" err":""),msg);$("toasts").appendChild(t);setTimeout(()=>t.remove(),kind==="err"?5000:2600)}

/* ===== store ===== */
/* State + storage. persist()/loadStore() are the only places that touch localStorage,
   so replacing them is all you need to plug in a real backend (see README). */
let raw=[],decs={},cmts={},budgets={},rows=[];
let col=null,dcol=null,ccol=null,bcol=null,local=true;
let isChecker=false,myId="",tab="Procurement",review=false,editId=null,rejId=null,pic="",rec="",ftype="Procurement",isAgain=false;
const sel=new Set(),openC=new Set(),drafts={};
let warned=false;
function persist(){try{localStorage.setItem(KEY,JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets}))}catch(e){if(!warned){warned=true;toast("Browser storage is full or blocked. Download a backup and remove some pictures.","err")}}}
function loadStore(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s){raw=s.raw||[];decs=s.decs||{};cmts=s.cmts||{};budgets=s.budgets||{}}}catch(e){}}
function getMe(){try{let i=localStorage.getItem("pch_me");if(!i){i="u"+Math.random().toString(36).slice(2);localStorage.setItem("pch_me",i)}return i}catch(e){return"u0"}}
function recompute(){
  rows=raw.map(r=>{const d=decs[r.id]||{},qty=r.qty||1,status=d.status||"Pending",paid=!!d.paid&&status==="Approved";
    return Object.assign({},r,{qty:qty,total:qty*Number(r.price||0),cat:r.cat||"Other",status:status,reason:d.reason||"",state:paid?"Done":status})});
  persist();
}
/* ---------- writes ---------- */
const fail=e=>toast("Could not save: "+(e&&e.message||e),"err");
function decide(id,status,reason,paid){
  const v={status:status,reason:reason||"",paid:!!paid};
  if(local){decs[id]=v;recompute();render();return Promise.resolve()}
  return dcol.doc(id).set(Object.assign({by:myId,at:Date.now()},v)).catch(fail);
}
function del(id){
  if(local){raw=raw.filter(r=>r.id!==id);recompute();render();return}
  col.doc(id).delete().catch(fail);
}
function overMsg(r){
  const b=Number(budgets[r.cat]||0);if(!b)return"";
  const m=mkey(r),spent=rows.filter(x=>x.id!==r.id&&x.cat===r.cat&&mkey(x)===m&&(x.state==="Approved"||x.state==="Done")).reduce((a,x)=>a+x.total,0);
  return spent+r.total>b?r.cat+" budget for "+m+" would reach "+fmt(spent+r.total)+" of "+fmt(b)+".":"";
}
function approve(r){const w=overMsg(r);if(w&&!confirm(w+" Approve anyway?"))return;decide(r.id,"Approved","",false)}
function postComment(id,text){
  const c={eid:id,text:text,chk:isChecker,uid:myId,at:Date.now()};
  if(local){(cmts[id]=cmts[id]||[]).push(c);persist();render();return}
  ccol.add(c).catch(fail);
}


/* ===== list ===== */
/* Tabs, entry cards, comments, bulk actions */
/* ---------- tabs ---------- */
function drawTabs(){
  const tb=$("tabs");tb.textContent="";
  TABS.forEach(t=>{
    const b=ib("tab"+(tab===t[0]?" on":""),t[2],t[1]);
    if(t[0]!=="Overview"){
      const rpt=t[0]==="Repurchase",n=rpt?templates().length:rows.filter(r=>r.type===t[0]).length,p=rpt?0:rows.filter(r=>r.type===t[0]&&r.state==="Pending").length;
      const i=el("i",p&&isChecker?"w":"",p&&isChecker?p+" to review":String(n));b.appendChild(i);
    }
    b.onclick=()=>{tab=t[0];review=false;sel.clear();render()};tb.appendChild(b);
  });
}
function render(){drawTabs();const ov=tab==="Overview",rp=tab==="Repurchase";$("lv").hidden=ov||rp;$("rp").hidden=!rp;$("ov").hidden=!ov;ov?drawOverview():rp?drawRepurchase():drawList()}

/* ---------- list ---------- */
function drawList(){
  const mine=rows.filter(r=>r.type===tab);
  const q=$("q").value.toLowerCase(),fs=$("fs").value,fc=$("fc").value;
  let vis=mine.filter(r=>(review?r.state==="Pending":(!fs||r.state===fs))&&(!fc||r.cat===fc)&&(!q||[r.item,r.by,r.note,r.reason,r.cat].join(" ").toLowerCase().includes(q)));
  vis.sort(review?SORTS.old:(SORTS[$("so").value]||SORTS.urgent));
  const sum=s=>mine.filter(r=>!s||r.state===s).reduce((a,r)=>a+r.total,0);
  const st=$("stats");st.textContent="";
  const cnt=s=>mine.filter(r=>!s||r.state===s).length;
  [["Total",sum(),cnt()],["Pending",sum("Pending"),cnt("Pending")],["Approved (awaiting)",sum("Approved"),cnt("Approved")],[doneWord(tab),sum("Done"),cnt("Done")],["Rejected",sum("Rejected"),cnt("Rejected")]].forEach((x,i)=>{
    const d=el("div","stat s"+i),si=el("div","si");si.appendChild(ico(["wallet","clock","check-circle","flag","x-circle"][i]));d.appendChild(si);d.appendChild(el("span",null,x[0]));d.appendChild(el("b",null,fmt(x[1])));d.appendChild(el("small",null,x[2]+(x[2]===1?" entry":" entries")));
    const v=SFILT[i];d.setAttribute("role","button");d.tabIndex=0;d.title="Show: "+x[0];
    if(!review&&fs===v)d.classList.add("on");
    const go=()=>{$("fs").value=v;review=false;sel.clear();drawList()};
    d.onclick=go;d.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go()}};
    st.appendChild(d)});
  withIco($("add"),"plus","Add "+(tab==="Claim"?"claim":"procurement"));
  const pend=mine.filter(r=>r.state==="Pending").length;
  const rv=$("rv");rv.textContent="Needs review ("+pend+")";rv.className="rv"+(review?" on":"");
  /* duplicates */
  const seen={},dups=new Set();
  rows.slice().sort((a,b)=>(a.created||0)-(b.created||0)).forEach(r=>{
    [ "i:"+(r.item||"").trim().toLowerCase(), r.link?"l:"+r.link.trim().toLowerCase():"" ].forEach(k=>{if(!k)return;if(seen[k]&&seen[k]!==r.id)dups.add(r.id);else seen[k]=r.id});
  });
  /* bulk bar */
  const bk=$("bulk");bk.textContent="";
  if(isChecker&&pend){
    bk.hidden=false;
    const all=el("button",null,"Select all pending");all.onclick=()=>{mine.filter(r=>r.state==="Pending").forEach(r=>sel.add(r.id));render()};bk.appendChild(all);
    if(sel.size){
      const ap=ib("p","check","Approve selected ("+sel.size+")");
      ap.onclick=()=>{if(!confirm("Approve "+sel.size+" entries?"))return;Promise.all([...sel].map(id=>decide(id,"Approved","",false))).then(()=>{sel.clear();render()})};
      bk.appendChild(ap);const cl=el("button",null,"Clear");cl.onclick=()=>{sel.clear();render()};bk.appendChild(cl);
    }
  }else bk.hidden=true;
  const L=$("list");L.textContent="";
  if(!vis.length){
    const e=el("div","empty",review?"Nothing waiting for review.":(fs&&!q&&!fc&&mine.length)?"Nothing here. No "+({Pending:"pending",Approved:"approved (awaiting)",Done:doneWord(tab).toLowerCase(),Rejected:"rejected"})[fs]+" entries.":mine.length?"No matches.":"Nothing here yet. Click the Add button to start.");const ei=el("div","ei");ei.appendChild(ico("inbox"));e.insertBefore(ei,e.firstChild);
    if(!raw.length){e.appendChild(document.createElement("br"));const b=el("button",null,"Load sample data");b.style.marginTop="10px";b.onclick=loadSample;e.appendChild(b)}
    L.appendChild(e);return}
  vis.forEach(r=>{
    const it=el("div","item "+r.state+(r.urgent?" urg":""));
    if(isChecker&&r.state==="Pending"){const c=el("input","chk");c.type="checkbox";c.checked=sel.has(r.id);c.onchange=()=>{c.checked?sel.add(r.id):sel.delete(r.id);drawList()};it.appendChild(c)}
    let th;
    if(r.pic){th=el("img","th");th.src=r.pic;th.alt=r.item||"";th.onclick=()=>{$("big").src=r.pic;$("imgd").showModal()}}
    else{th=el("div","th");th.appendChild(ico(tab==="Claim"?"card":"box"))}
    const mid=el("div","mid");
    {const t=el("div","t",r.item);t.appendChild(el("span","qty","Qty "+r.qty));mid.appendChild(t)}
    const meta=el("div","m");
    if(r.urgent)meta.appendChild(bdg("b-urg","flame","Urgent"));
    meta.appendChild(el("span","badge b-"+r.state,r.state==="Done"?doneWord(r.type):r.state==="Approved"?"Approved · awaiting "+(r.type==="Claim"?"reimbursement":"purchase"):r.state));
    meta.appendChild(bdg("b-cat cat-"+r.cat,CATICON[r.cat]||"tag",r.cat));
    if(dups.has(r.id))meta.appendChild(bdg("b-dup","alert-triangle","Possible duplicate"));
    mid.appendChild(meta);
    const who=el("div","who"),av=el("span","av",(r.by||"?").trim().slice(0,1).toUpperCase());
    av.style.setProperty("--h",String([...(r.by||"")].reduce((a,c)=>a+c.charCodeAt(0),0)*37%360));
    who.appendChild(av);who.appendChild(document.createTextNode([r.by,r.date].filter(Boolean).join(" · ")));mid.appendChild(who);
    if(r.note)mid.appendChild(withIco(el("div","m"),"note",r.note));
    if(r.state==="Rejected"&&r.reason){const w=el("div","why");w.appendChild(el("b",null,"Reason for rejection"));w.appendChild(document.createTextNode(r.reason));mid.appendChild(w)}
    const u=safeUrl(r.link);
    if(u){const a=el("a","link","Open link");a.appendChild(ico("external"));a.href=u;a.target="_blank";a.rel="noopener noreferrer";mid.appendChild(a)}
    if(r.receipt){const b=withIco(el("a","link r"),"receipt","Receipt");b.href="#";b.onclick=e=>{e.preventDefault();$("big").src=r.receipt;$("imgd").showModal()};mid.appendChild(b)}
    const acts=el("div","acts");
    if(isChecker){
      if(r.state==="Pending"||r.state==="Rejected"){const b=ib("ok","check","Approve");b.onclick=()=>approve(r);acts.appendChild(b)}
      if(r.state==="Pending"||r.state==="Approved"||r.state==="Done"){const b=ib("no","x","Reject");b.onclick=()=>openReject(r);acts.appendChild(b)}
      if(r.state==="Approved"){const b=ib("dn","flag","Mark "+doneWord(r.type).toLowerCase());b.onclick=()=>decide(r.id,"Approved","",true);acts.appendChild(b)}
      if(r.state==="Done"){const b=ib(null,"undo","Undo "+doneWord(r.type).toLowerCase());b.onclick=()=>decide(r.id,"Approved","",false);acts.appendChild(b)}
      if(r.state==="Rejected"||r.state==="Approved"){const b=ib(null,"clock","Pending");b.onclick=()=>decide(r.id,"Pending","",false);acts.appendChild(b)}
    }
    if(isChecker||(r.uid&&r.uid===myId&&r.state==="Pending")){
      const e=ib(null,"pencil","Edit");e.onclick=()=>openForm(r);acts.appendChild(e);
      const d=ib(null,"trash","Delete");d.onclick=()=>{if(confirm("Delete this entry?"))del(r.id)};acts.appendChild(d);
    }
    const list=(cmts[r.id]||[]).slice().sort((a,b)=>a.at-b.at);
    const cb=ib(null,"message",String(list.length));cb.onclick=()=>{openC.has(r.id)?openC.delete(r.id):openC.add(r.id);drawList()};acts.appendChild(cb);
    mid.appendChild(acts);
    const hp=Number(r.price)>0,pr=el("div","pr");pr.appendChild(el("div","price"+(hp?"":" none"),hp?fmt(r.total):"No price yet"));
    if(hp)pr.appendChild(el("div","m",fmt(r.price)+" × "+r.qty));
    it.appendChild(th);it.appendChild(mid);it.appendChild(pr);
    if(openC.has(r.id)){
      const cm=el("div","cm");
      list.forEach(c=>{const d=el("div","c"+(c.chk?" chk2":""));d.appendChild(el("small",null,(c.chk?"Procurement":"Submitter")+" · "+new Date(c.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));d.appendChild(document.createTextNode(c.text));cm.appendChild(d)});
      const row=el("div","row"),inp=document.createElement("input");inp.placeholder=isChecker?"Ask a question, e.g. any cheaper option?":"Reply…";inp.maxLength=300;inp.value=drafts[r.id]||"";
      inp.oninput=()=>{drafts[r.id]=inp.value};
      const send=ib("p","send","Send");send.style.flex="none";
      const go=()=>{const t=inp.value.trim();if(!t)return;drafts[r.id]="";inp.blur();postComment(r.id,t)};
      send.onclick=go;inp.onkeydown=e=>{if(e.key==="Enter")go()};
      row.appendChild(inp);row.appendChild(send);cm.appendChild(row);it.appendChild(cm);
    }
    L.appendChild(it);
  });
}


/* ===== repurchase ===== */
/* Past orders, one per item, with a one-tap Repurchase that opens the form pre-filled */
function templates(){
  const m={};
  rows.filter(r=>r.state!=="Rejected").sort((a,b)=>(a.created||0)-(b.created||0)).forEach(r=>{
    const k=r.type+"|"+(r.item||"").trim().toLowerCase(),t=m[k]||(m[k]={last:r,n:0});t.last=r;t.n++});
  return Object.keys(m).map(k=>m[k]).sort((a,b)=>(b.last.created||0)-(a.last.created||0));
}
function drawRepurchase(){
  const q=$("rq").value.toLowerCase(),L=$("rl"),all=templates();L.textContent="";
  const T=all.filter(t=>!q||[t.last.item,t.last.by,t.last.cat].join(" ").toLowerCase().includes(q));
  if(!T.length){
    const e=el("div","empty",all.length?"No matches.":"No past orders yet. Items you request will appear here so you can order them again in one tap.");
    const ei=el("div","ei");ei.appendChild(ico("inbox"));e.insertBefore(ei,e.firstChild);L.appendChild(e);return}
  T.forEach(t=>{
    const r=t.last,it=el("div","item rp");let th;
    if(r.pic){th=el("img","th");th.src=r.pic;th.alt=r.item||"";th.onclick=()=>{$("big").src=r.pic;$("imgd").showModal()}}
    else{th=el("div","th");th.appendChild(ico(r.type==="Claim"?"card":"box"))}
    const mid=el("div","mid"),ti=el("div","t",r.item);ti.appendChild(el("span","qty","Qty "+r.qty));mid.appendChild(ti);
    const meta=el("div","m");
    meta.appendChild(bdg("b-cat cat-"+r.cat,CATICON[r.cat]||"tag",r.cat));
    meta.appendChild(bdg("b-cat cat-Other",r.type==="Claim"?"card":"cart",r.type==="Claim"?"Claim":"Procurement"));
    meta.appendChild(bdg("b-Done","repeat","Ordered "+t.n+(t.n>1?" times":" time")));
    mid.appendChild(meta);
    mid.appendChild(el("div","m","Last: "+[r.date,r.by].filter(Boolean).join(" · ")));
    const acts=el("div","acts"),b=ib("p","repeat","Repurchase");b.onclick=()=>openForm(r,true);acts.appendChild(b);mid.appendChild(acts);
    const hp=Number(r.price)>0,pr=el("div","pr");pr.appendChild(el("div","price"+(hp?"":" none"),hp?fmt(r.total):"No price yet"));
    if(hp)pr.appendChild(el("div","m",fmt(r.price)+" × "+r.qty));
    it.appendChild(th);it.appendChild(mid);it.appendChild(pr);L.appendChild(it);
  });
}


/* ===== overview ===== */
/* Overview tab: budgets, charts, CSV export */
/* ---------- overview ---------- */
function barRows(box,pairs,money){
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
  /* budgets */
  const bx=$("buds");bx.textContent="";
  const act=CATS.filter(c=>Number(budgets[c]||0)>0);
  if(!m)bx.appendChild(el("p","m","Pick a month to see budget usage."));
  else if(!act.length)bx.appendChild(el("p","m",isChecker?"No budgets set. Click “Set budgets”.":"No budgets set yet."));
  else act.forEach(c=>{
    const b=Number(budgets[c]),sp=rows.filter(r=>r.cat===c&&mkey(r)===m&&(r.state==="Approved"||r.state==="Done")).reduce((a,r)=>a+r.total,0),
      pd=rows.filter(r=>r.cat===c&&mkey(r)===m&&r.state==="Pending").reduce((a,r)=>a+r.total,0),pc=sp/b;
    const w=el("div","br"),lb=el("div","lb");
    lb.appendChild(el("b",null,c));const sp2=el("span",null,fmt(sp)+" of "+fmt(b)+" ("+Math.round(pc*100)+"%)");if(pc>=.8)sp2.appendChild(withIco(el("span","wn "+(pc>=1?"o":"w")),pc>=1?"alert-octagon":"alert-triangle",pc>=1?"Over budget":"Near limit"));if(pd)sp2.appendChild(document.createTextNode(" · "+fmt(pd)+" pending"));lb.appendChild(sp2);
    const tr=el("div","track"),f=el("div","fill"+(pc>=1?" o":pc>=.8?" w":""));f.style.width=Math.min(100,pc*100)+"%";
    const f2=el("div","fill pd");f2.style.width=Math.min(100-Math.min(100,pc*100),pd/b*100)+"%";
    tr.appendChild(f);tr.appendChild(f2);w.appendChild(lb);w.appendChild(tr);bx.appendChild(w);
  });
  /* charts */
  const agg=(list,key)=>{const o={};list.forEach(r=>{const k=key(r)||"—";o[k]=(o[k]||0)+r.total});return Object.keys(o).map(k=>[k,o[k]])};
  const bymonth=agg(ap,mkey).sort((a,b)=>a[0]<b[0]?-1:1).slice(-6);
  barRows($("c1"),bymonth);
  barRows($("c2"),agg(inM,r=>r.cat).sort((a,b)=>b[1]-a[1]));
  barRows($("c3"),agg(inM,r=>(r.by||"").trim()).sort((a,b)=>b[1]-a[1]).slice(0,8));
}
$("mon").onchange=drawOverview;
$("exp").onclick=()=>{
  const m=$("mon").value,q=s=>'"'+String(s==null?"":s).replace(/"/g,'""')+'"';
  const list=rows.filter(r=>(r.state==="Approved"||r.state==="Done")&&(!m||mkey(r)===m)).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
  if(!list.length){toast("No approved entries for that month.");return}
  const lines=[["Date","Type","Category","Item","Qty","Unit price (RM)","Total (RM)","Requested by","Status","Link","Note"].join(",")];
  list.forEach(r=>lines.push([r.date,r.type,r.cat,r.item,r.qty,Number(r.price).toFixed(2),r.total.toFixed(2),r.by,r.state==="Done"?doneWord(r.type):"Approved",r.link,r.note].map(q).join(",")));
  dl(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}),"approved-"+(m||"all")+".csv");
  toast("Exported "+list.length+" entries");
};

/* ---------- budgets dialog ---------- */
$("bset").onclick=()=>{const b=$("binputs");b.textContent="";
  CATS.forEach(c=>{b.appendChild(el("label",null,c));const i=document.createElement("input");i.type="number";i.min="0";i.step="1";i.id="bg_"+c;i.value=budgets[c]||"";b.appendChild(i)});
  $("bdlg").showModal()};
$("bcancel").onclick=()=>$("bdlg").close();
$("bsave").onclick=()=>{
  const v={};CATS.forEach(c=>{const n=parseFloat($("bg_"+c).value);v[c]=n>0?n:0});
  if(local){budgets=v;persist();$("bdlg").close();render();return}
  bcol.doc("main").set(v).then(()=>$("bdlg").close()).catch(fail);
};


/* ===== dialogs ===== */
/* Reject dialog and add/edit form */
/* ---------- reject dialog ---------- */
function openReject(r){rejId=r.id;$("rwho").textContent=r.item+" · "+fmt(r.total);$("r_reason").value="";$("rerr").textContent="";$("rdlg").showModal()}
$("rsave").onclick=()=>{const why=$("r_reason").value.trim();if(!why){$("rerr").textContent="Please write a reason.";return}decide(rejId,"Rejected",why,false);$("rdlg").close()};
$("rcancel").onclick=()=>$("rdlg").close();

/* ---------- entry form ---------- */
function showTotal(){const n=(parseInt($("f_qty").value)||0)*(parseFloat($("f_price").value)||0);$("f_tot").textContent=n?"Total: "+fmt(n):""}
/* Price field works like a bank keypad: digits fill in from the cents (1 -> 0.01, 15 -> 0.15, 1500 -> 15.00) */
function maskPrice(i){const d=i.value.replace(/\D/g,"").replace(/^0+/,"").slice(0,9);i.value=d?(parseInt(d,10)/100).toFixed(2):""}
$("f_qty").oninput=showTotal;
$("f_price").oninput=function(){maskPrice(this);showTotal()};
$("f_price").onpaste=e=>{e.preventDefault();const n=parseFloat(((e.clipboardData||window.clipboardData).getData("text")||"").replace(/[^\d.]/g,""));if(!isNaN(n)){$("f_price").value=Math.min(n,9999999.99).toFixed(2);showTotal()}};
function openForm(r,again){
  const ed=!!r&&!again;isAgain=!!again;ftype=again?r.type:tab;
  editId=ed?r.id:null;pic=r?(r.pic||""):"";rec=ed?(r.receipt||""):"";
  $("dt").textContent=(again?"Repurchase ":ed?"Edit ":"Add ")+(ftype==="Claim"?"claim":"procurement");
  $("f_item").value=r?r.item:"";$("f_qty").value=r?r.qty:1;$("f_price").value=r&&Number(r.price)?Number(r.price).toFixed(2):"";
  $("f_cat").value=r?r.cat:"Office";$("f_urg").value=ed&&r.urgent?"Urgent":"Normal";
  $("f_date").value=ed?r.date:new Date().toISOString().slice(0,10);
  $("f_by").value=r?r.by||"":"";$("f_link").value=r?r.link||"":"";$("f_note").value=r?r.note||"":"";
  $("f_pic").value="";$("f_rec").value="";$("err").textContent="";
  $("prev").hidden=!pic;if(pic)$("prev").src=pic;
  $("rcw").hidden=ftype!=="Claim";$("rprev").hidden=!rec;if(rec)$("rprev").src=rec;
  showTotal();$("dlg").showModal();
  if(again){$("f_qty").focus();$("f_qty").select()}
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
  const item=$("f_item").value.trim(),qty=parseInt($("f_qty").value),price=parseFloat($("f_price").value)||0,by=$("f_by").value.trim(),link=$("f_link").value.trim();
  if(!item||!(qty>=1)||!by){$("err").textContent="Item, quantity and Requested by are required.";return}
  if(link&&!safeUrl(link)){$("err").textContent="Link must start with https://";return}
  const d={item:item,qty:qty,price:price,cat:$("f_cat").value,urgent:$("f_urg").value==="Urgent",date:$("f_date").value,by:by,link:link,note:$("f_note").value.trim(),pic:pic,receipt:ftype==="Claim"?rec:""};
  if(JSON.stringify(d).length>235000){$("err").textContent="Images are too big. Remove one and try again.";return}
  if(!editId&&!isAgain){
    const k=item.toLowerCase(),lk=link.toLowerCase();
    const dup=raw.find(r=>Date.now()-new Date(r.date||r.created).getTime()<30*864e5&&((r.item||"").trim().toLowerCase()===k||(lk&&(r.link||"").trim().toLowerCase()===lk)));
    if(dup&&!confirm("Something similar was already requested: “"+dup.item+"” by "+(dup.by||"?")+" on "+(dup.date||"?")+".\nSave anyway?"))return;
  }
  if(local){
    if(editId)raw=raw.map(r=>r.id===editId?Object.assign({},r,d):r);else raw.push(Object.assign({id:"l"+Date.now(),type:ftype,uid:myId,created:Date.now()},d));
    recompute();$("dlg").close();if(!editId){$("fs").value="";if(isAgain){tab=ftype;review=false;toast("Added as pending")}}render();return;
  }
  const p=editId?col.doc(editId).update(d):col.add(Object.assign({type:ftype,uid:myId,created:Date.now()},d));
  p.then(()=>$("dlg").close()).catch(e=>{$("err").textContent="Could not save: "+(e&&e.message||e)});
};
$("cancel").onclick=()=>$("dlg").close();
$("imgx").onclick=()=>$("imgd").close();
$("add").onclick=()=>openForm(null);
$("rv").onclick=()=>{review=!review;sel.clear();render()};
["q","fs","fc","so"].forEach(i=>$(i).oninput=drawList);
$("rq").oninput=drawRepurchase;
CATS.forEach(c=>{[$("f_cat"),$("fc")].forEach(s=>{const o=el("option",null,c);o.value=c;s.appendChild(o)})});


/* ===== app ===== */
/* Startup: role, theme, login, backup, sample data, shortcuts */
function setRole(){
  withIco($("role"),isChecker?"check-circle":"info",isChecker?"Procurement access: you can approve, reject and manage budgets.":"You can add entries and comment. Approval and rejection are done by the procurement person (log in above).");
  ["bset","exp","rv","bkp","rst"].forEach(i=>$(i).hidden=!isChecker);
  withIco($("login"),isChecker?"log-out":"lock",isChecker?"Log out":"Procurement login");
}
function loadSample(){
  const m=curMon(),d=n=>m+"-"+String(n).padStart(2,"0"),now=Date.now();
  const S=(i,type,item,qty,price,cat,by,day,urgent,link)=>({id:"s"+i,type:type,item:item,qty:qty,price:price,cat:cat,by:by,date:d(day),urgent:!!urgent,link:link||"",note:"",pic:"",receipt:"",uid:myId,created:now-i*1000});
  raw=[S(1,"Procurement","A4 paper (box of 5 reams)",4,59.9,"Office","Aisyah",3),S(2,"Procurement","Wireless mouse",3,45,"IT","Daniel",5,true,"https://example.com/mouse"),S(3,"Procurement","Office chair",2,320,"Office","Mei Ling",8),S(4,"Claim","Grab to client meeting",1,38.5,"Travel","Hafiz",4),S(5,"Claim","Team lunch",1,186,"Food","Aisyah",6),S(6,"Claim","Parking fees",1,24,"Travel","Daniel",9)];
  decs={s1:{status:"Approved",reason:"",paid:true},s3:{status:"Rejected",reason:"Please get a cheaper quote",paid:false},s4:{status:"Approved",reason:"",paid:false},s5:{status:"Approved",reason:"",paid:true}};
  cmts={};recompute();render();toast("Sample data loaded");
}
const THEMES=["auto","light","dark"];let theme="auto";
function applyTheme(t){const r=document.documentElement;t==="auto"?r.removeAttribute("data-theme"):r.setAttribute("data-theme",t);withIco($("theme"),({auto:"contrast",light:"sun",dark:"moon"})[t],({auto:"Auto",light:"Light",dark:"Dark"})[t])}
try{theme=localStorage.getItem("pch_theme")||"auto"}catch(e){}
applyTheme(theme);
$("theme").onclick=()=>{theme=THEMES[(THEMES.indexOf(theme)+1)%3];try{localStorage.setItem("pch_theme",theme)}catch(e){}applyTheme(theme)};
$("prt").onclick=()=>window.print();
document.addEventListener("keydown",e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||tab==="Overview"||tab==="Repurchase")return;
  const t=e.target.tagName;if(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||document.querySelector("dialog[open]"))return;
  if(e.key==="/"){e.preventDefault();$("q").focus()}
  else if(e.key==="n"||e.key==="N"){e.preventDefault();openForm(null)}
});
loadStore();local=true;myId=getMe();
try{isChecker=sessionStorage.getItem("pch_in")==="1"}catch(e){}
recompute();setRole();render();
$("login").onclick=()=>{
  if(isChecker){isChecker=false;try{sessionStorage.removeItem("pch_in")}catch(e){}setRole();render();return}
  let pin=null;try{pin=localStorage.getItem("pch_pin")}catch(e){}
  if(!pin){const n=prompt("First time: create a procurement PIN (at least 4 characters).");if(!n||n.length<4)return;try{localStorage.setItem("pch_pin",n)}catch(e){}pin=n}
  else{const t=prompt("Enter procurement PIN");if(t!==pin){if(t!==null)alert("Wrong PIN.");return}}
  isChecker=true;try{sessionStorage.setItem("pch_in","1")}catch(e){}setRole();render();
};
$("bkp").onclick=()=>dl(new Blob([JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets})],{type:"application/json"}),"procurement-backup-"+new Date().toISOString().slice(0,10)+".json");
$("rst").onclick=()=>$("rstf").click();
$("rstf").onchange=function(){const f=this.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=()=>{try{const x=JSON.parse(rd.result);if(!Array.isArray(x.raw))throw 0;if(!confirm("Replace all current data with this backup?"))return;
    raw=x.raw;decs=x.decs||{};cmts=x.cmts||{};budgets=x.budgets||{};recompute();render()}catch(e){alert("That is not a valid backup file.")}};
  rd.readAsText(f);this.value=""};
/* entrance animation plays once; later redraws stay still */
setTimeout(()=>document.body.classList.add("ready"),900);
