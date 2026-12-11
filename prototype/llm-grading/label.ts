import { writeFileSync } from "node:fs";
import { loadAnswers, loadPrompts, P } from "./data.ts";

export function buildLabelUi(): string {
  const data = JSON.stringify({ prompts: loadPrompts(), answers: loadAnswers() }).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>PROTOTYPE 49 labeling</title>
<style>body{font:15px system-ui;max-width:760px;margin:2rem auto;padding:0 1rem}.card{border:1px solid #888;border-radius:8px;padding:1rem;margin:1rem 0}
.ans{background:#8881;padding:.6rem;border-radius:6px;white-space:pre-wrap}label{display:block;margin:.3rem 0}.bar{position:sticky;top:0;background:Canvas;padding:.5rem 0;border-bottom:1px solid #888}
.done{border-color:#2a2}button{font:inherit;padding:.3rem .8rem}</style></head><body>
<div class="bar"><b>PROTOTYPE 49: label answers.</b> <span id="count"></span> <button id="dl">Download labels.json</button>
<div>Tick each rubric item the answer clearly meets. Then pick the overall verdict. Save the file as <code>prototype/llm-grading/labels.json</code>.</div></div>
<div id="root"></div>
<script>
const D=${data};const STORE="proto49-labels";let L={};try{L=JSON.parse(localStorage.getItem(STORE)||"{}")}catch(e){}
const save=()=>{try{localStorage.setItem(STORE,JSON.stringify(L))}catch(e){}};
function render(){const root=document.getElementById("root");root.innerHTML="";let n=0;
D.answers.forEach(a=>{const p=D.prompts.find(x=>x.id===a.promptId);const l=L[a.id]||{overall:null,items:p.rubric.map(()=>false)};
const done=l.overall!==null;if(done)n++;const c=document.createElement("div");c.className="card"+(done?" done":"");
const h=document.createElement("div");h.innerHTML="<b></b><p class=ans></p>";h.querySelector("b").textContent=p.question;h.querySelector("p").textContent=a.text;c.append(h);
p.rubric.forEach((r,i)=>{const lb=document.createElement("label");const cb=document.createElement("input");cb.type="checkbox";cb.checked=l.items[i];
cb.onchange=()=>{l.items[i]=cb.checked;L[a.id]=l;save()};lb.append(cb," "+r);c.append(lb)});
const ov=document.createElement("div");["pass","fail"].forEach(v=>{const b=document.createElement("button");b.textContent="Overall: "+v;b.style.marginRight=".5rem";
b.style.fontWeight=l.overall===v?"700":"400";b.onclick=()=>{l.overall=v;L[a.id]=l;save();render()};ov.append(b)});c.append(ov);root.append(c)});
document.getElementById("count").textContent=n+" of "+D.answers.length+" labeled (need 20 or more)"}
document.getElementById("dl").onclick=()=>{const out={};D.answers.forEach(a=>{if(L[a.id]&&L[a.id].overall)out[a.id]=L[a.id]});
const u=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{type:"application/json"}));const e=document.createElement("a");e.href=u;e.download="labels.json";e.click()};
render();
</script></body></html>`;
  writeFileSync(P("label.out.html"), html);
  return P("label.out.html");
}
