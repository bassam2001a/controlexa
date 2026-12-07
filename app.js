(function(){
  // reveal on scroll
  var els=document.querySelectorAll('.rv');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(en){
      en.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});
    },{threshold:0.12,rootMargin:'0px 0px -40px 0px'});
    els.forEach(function(e){io.observe(e)});
  } else { els.forEach(function(e){e.classList.add('in')}); }

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});}

  function applyPhones(list){
    if(!list||!list.length) return;
    var raw=String(list[0].value||'').replace(/\D/g,'');
    if(!raw) return;
    var local = raw.charAt(0)==='0' ? raw : '0'+raw;
    var intl = raw.charAt(0)==='0' ? raw.slice(1) : raw;
    document.querySelectorAll('a[href^="tel:"]').forEach(function(a){a.setAttribute('href','tel:+20'+intl);});
    document.querySelectorAll('a[href*="wa.me/"]').forEach(function(a){a.setAttribute('href','https://wa.me/20'+intl);});
    document.querySelectorAll('[data-tel-text]').forEach(function(el){el.textContent='اتصل '+local;});
    document.querySelectorAll('.phone-big').forEach(function(el){el.textContent=local;});
  }

  function applyLinks(list){
    if(!list||!list.length) return;
    list.forEach(function(l){
      var label=(l.label||'').toLowerCase(), url=l.url||'';
      if(!url) return;
      ['facebook','youtube','tiktok'].forEach(function(k){
        if(label.indexOf(k)>-1){
          document.querySelectorAll('[data-social="'+k+'"]').forEach(function(a){a.setAttribute('href',url);});
        }
      });
    });
    var box=document.getElementById('extraLinks');
    if(box){
      var known=['facebook','youtube','tiktok'];
      var extra=list.filter(function(l){var x=(l.label||'').toLowerCase();return l.url && !known.some(function(k){return x.indexOf(k)>-1});});
      box.innerHTML=extra.map(function(l){
        return '<a class="card rv in" href="'+esc(l.url)+'" target="_blank" rel="noopener"><h3>'+esc(l.label||'لينك')+'</h3><p>'+esc(l.url.replace(/^https?:\/\//,'').slice(0,40))+'</p></a>';
      }).join('');
    }
  }

  function workCard(w,lazy){
    return '<article class="work rv in">'+
      (w.img?'<div class="work-img"><img src="'+esc(w.img)+'" alt="'+esc(w.title||'')+'"'+(lazy?' loading="lazy"':'')+'></div>':'')+
      '<div class="work-body"><h3>'+esc(w.title||'')+'</h3>'+(w.desc?'<p>'+esc(w.desc)+'</p>':'')+'</div></article>';
  }

  function applyWorks(list){
    var grid=document.getElementById('worksGrid');
    var empty=document.getElementById('worksEmpty');
    var teaser=document.getElementById('worksTeaser');
    var teaserGrid=document.getElementById('worksTeaserGrid');
    if(!list||!list.length){
      if(empty) empty.hidden=false;
      return;
    }
    if(grid){grid.innerHTML=list.map(function(w){return workCard(w,true)}).join('');}
    if(empty) empty.hidden=true;
    if(teaser&&teaserGrid&&list.length){
      teaserGrid.innerHTML=list.slice(0,3).map(function(w){return workCard(w,false)}).join('');
      teaser.hidden=false;
    }
  }

  fetch('/api/data',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(d){
    if(!d) return;
    applyPhones(d.phones); applyLinks(d.links); applyWorks(d.works);
  }).catch(function(){});
})();
