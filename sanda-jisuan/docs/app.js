(function(){
var KEY='sjc-done-v1';
var done={};try{done=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){done={}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(done))}catch(e){}}
function refresh(){
 document.querySelectorAll('.problem').forEach(function(c){
  var id=c.getAttribute('data-id');
  var cb=c.querySelector('.done-cb');if(!cb)return;
  cb.checked=!!done[id];
  c.classList.toggle('is-done',!!done[id]);
 });
 document.querySelectorAll('.part-h[data-sec]').forEach(function(el){
  var sec=el.getAttribute('data-sec');
  var tot=+el.getAttribute('data-total')||0;
  var dn=document.querySelectorAll('.problem[data-sec="'+sec+'"] .done-cb:checked').length;
  var bar=el.querySelector('.bar>i');if(bar)bar.style.width=(tot?dn/tot*100:0)+'%';
  var lab=el.querySelector('.done-label');if(lab)lab.textContent=dn+' / '+tot;
 });
 var doneSum=0,totalSum=0;
 document.querySelectorAll('.sec-card[data-sec]').forEach(function(el){
  var sec=el.getAttribute('data-sec');
  var tot=+el.getAttribute('data-total')||0;
  var dn=0;for(var k in done){if(k.indexOf(sec+'-')===0)dn++;}
  var bar=el.querySelector('.bar>i');if(bar)bar.style.width=(tot?dn/tot*100:0)+'%';
  var lab=el.querySelector('.done-label');if(lab)lab.textContent=dn+' / '+tot;
  doneSum+=dn;totalSum+=tot;
 });
 var t=document.getElementById('total-progress');
 if(t&&document.querySelector('.sec-card[data-sec]')){
  t.textContent=doneSum+' / '+totalSum;
  var b=document.querySelector('#total-bar>i');
  if(b)b.style.width=(totalSum?doneSum/totalSum*100:0)+'%';
 }
}
document.addEventListener('change',function(e){
 var cb=e.target.closest('.done-cb');if(!cb)return;
 var c=cb.closest('.problem');var id=c&&c.getAttribute('data-id');if(!id)return;
 if(cb.checked)done[id]=1;else delete done[id];save();refresh();
});
var exp=document.getElementById('btn-expand'),col=document.getElementById('btn-collapse');
function setAll(open){document.querySelectorAll('.problem details').forEach(function(d){d.open=open});}
if(exp)exp.addEventListener('click',function(){setAll(true)});
if(col)col.addEventListener('click',function(){setAll(false)});
refresh();
})();