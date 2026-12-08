(function(){
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------------- sticky header state + scroll progress ---------------- */
  var nav = document.querySelector('.nav');
  var bar = document.querySelector('.nav-progress');
  var ticking = false;
  function onScroll(){
    if(ticking) return;
    ticking = true;
    requestAnimationFrame(function(){
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      if(nav) nav.classList.toggle('scrolled', y > 8);
      if(bar){
        var h = document.documentElement.scrollHeight - window.innerHeight;
        var p = h > 0 ? Math.min(1, Math.max(0, y / h)) : 0;
        bar.style.transform = 'scaleX(' + p + ')';
      }
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, {passive:true});
  onScroll();

  /* ---------------- reveal on scroll, staggered ---------------- */
  var els = [].slice.call(document.querySelectorAll('.rv'));
  if(reduce){
    els.forEach(function(e){ e.classList.add('in'); });
  } else if('IntersectionObserver' in window){
    var io = new IntersectionObserver(function(entries){
      var batch = entries.filter(function(e){ return e.isIntersecting; });
      batch.forEach(function(e, i){
        var el = e.target;
        el.style.transitionDelay = (Math.min(i, 5) * 70) + 'ms';
        el.classList.add('in');
        io.unobserve(el);
      });
    }, {threshold:0.14, rootMargin:'0px 0px -60px 0px'});
    els.forEach(function(e){ io.observe(e); });
  } else {
    els.forEach(function(e){ e.classList.add('in'); });
  }

  /* ---------------- count-up numbers ---------------- */
  function countUp(el){
    var target = parseInt(String(el.dataset.n || el.textContent).replace(/\D/g, ''), 10);
    if(!target || target > 99){ return; }
    var start = null, dur = 720;
    function frame(t){
      if(start === null) start = t;
      var k = Math.min(1, (t - start) / dur);
      var eased = 1 - Math.pow(1 - k, 3);
      var v = String(Math.round(target * eased));
      el.textContent = v.length < 2 ? '0' + v : v;
      if(k < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  var nums = [].slice.call(document.querySelectorAll('.step .n, .svc-num'));
  if(!reduce && 'IntersectionObserver' in window && nums.length){
    var io2 = new IntersectionObserver(function(entries){
      entries.forEach(function(e){
        if(e.isIntersecting){ countUp(e.target); io2.unobserve(e.target); }
      });
    }, {threshold:0.6});
    nums.forEach(function(n){
      if(/^\s*\d+\s*$/.test(n.textContent)){
        n.dataset.n = n.textContent.trim();
        n.textContent = '00';
        io2.observe(n);
      }
    });
  }

  /* ---------------- hero circuit motion graphics ---------------- */
  if(reduce){
    [].slice.call(document.querySelectorAll('.hero-art svg')).forEach(function(svg){
      try{ if(svg.pauseAnimations) svg.pauseAnimations(); }catch(err){}
      var pulses = svg.querySelectorAll('.pulse');
      for(var i = 0; i < pulses.length; i++){ pulses[i].style.display = 'none'; }
    });
  }

  /* ---------------- data-driven bits ---------------- */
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
      var extra=list.filter(function(l){var x=(l.label||'').toLowerCase();return l.url && !known.some(function(k){return x.indexOf(k)>-1;});});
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

  function starRow(n){
    var out = '';
    for(var i = 1; i <= 5; i++){ out += '<span class="' + (i <= n ? 'on' : 'off') + '">\u2605</span>'; }
    return out;
  }

  function applyReviews(list){
    var grid = document.getElementById('reviewsGrid');
    var empty = document.getElementById('reviewsEmpty');
    if(!grid) return;
    if(!list || !list.length){ if(empty) empty.hidden = false; return; }
    grid.innerHTML = list.map(function(r){
      return '<article class="review rv in">' +
        '<div class="stars" aria-label="' + (r.stars || 5) + ' من 5">' + starRow(r.stars || 5) + '</div>' +
        '<blockquote>' + esc(r.text) + '</blockquote>' +
        '<div class="who"><b>' + esc(r.name) + '</b>' + (r.role ? '<span>' + esc(r.role) + '</span>' : '') + '</div>' +
        '</article>';
    }).join('');
    grid.hidden = false;
    if(empty) empty.hidden = true;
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
      teaserGrid.innerHTML=list.slice(0,6).map(function(w){return workCard(w,false)}).join('');
      teaser.hidden=false;
    }
  }

  fetch('/api/data',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(d){
    if(!d) return;
    applyPhones(d.phones); applyLinks(d.links); applyWorks(d.works); applyReviews(d.reviews);
  }).catch(function(){});

  /* ---------------- nav scroll-spy (home sections) ---------------- */
  var navLinks = [].slice.call(document.querySelectorAll('.links a'));
  var spySecs = [].slice.call(document.querySelectorAll('section[data-nav]'));
  function setActive(href){
    navLinks.forEach(function(a){
      a.classList.toggle('on', a.getAttribute('href') === href);
    });
  }
  if(spySecs.length && navLinks.length){
    var spyTick = false;
    function spy(){
      if(spyTick) return;
      spyTick = true;
      requestAnimationFrame(function(){
        var y = (window.pageYOffset || document.documentElement.scrollTop || 0);
        var line = y + (nav ? nav.offsetHeight : 64) + Math.round(window.innerHeight * 0.30);
        var cur = spySecs[0].getAttribute('data-nav');
        for(var i=0;i<spySecs.length;i++){
          var el = spySecs[i];
          if(el.hidden || !el.offsetParent) continue;
          if(el.offsetTop <= line) cur = el.getAttribute('data-nav');
        }
        setActive(cur);
        spyTick = false;
      });
    }
    window.addEventListener('scroll', spy, {passive:true});
    window.addEventListener('resize', spy);
    spy();
  }

})();
