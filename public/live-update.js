/* Live update: register SW (network-first) + poll app-version.json; reload once when server version changes. */
(function(){
  if('serviceWorker' in navigator && location.protocol==='https:'){
    navigator.serviceWorker.register('/sw.js').catch(function(){});
    var refreshing=false;
    navigator.serviceWorker.addEventListener('controllerchange',function(){ if(!refreshing){refreshing=true;} });
  }
  var KEY='nhw_app_version';
  function check(){
    fetch('/app-version.json?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
      if(!d||!d.version) return;
      var cur=null; try{cur=localStorage.getItem(KEY)}catch(e){}
      if(cur && cur!==d.version){ try{localStorage.setItem(KEY,d.version)}catch(e){} location.reload(); }
      else { try{localStorage.setItem(KEY,d.version)}catch(e){} }
    }).catch(function(){});
  }
  check(); setInterval(check,60000);
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) check(); });
})();
