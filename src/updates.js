// Only automatic loopback checks fetch the release's version file. Manual
// checks and the standalone HTML use GitHub's public, CORS-enabled API.
const Updates=(()=>{
  const releases='https://github.com/hazlema/mooncut/releases/latest';
  const api='https://api.github.com/repos/hazlema/mooncut/releases/latest';
  const local=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
  const key='mooncut.updates.';
  const valid=tag=>typeof tag==='string'&&/^v\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(tag);
  function read(name){
    try{return localStorage.getItem(key+name)}catch{return null}
  }
  function automatic(){
    // Keep automated browser runs offline and out of the usage tally.
    const saved=read('auto');
    return saved===null?!navigator.webdriver:saved==='true';
  }
  let latest=read('latest'),checking=false,failed=false;
  function newer(){
    if(!valid(latest))return false;
    const current=mooncutVersion.split('.').map(Number);
    for(const [i,n] of latest.slice(1).split('.').map(Number).entries()){
      if(n!==current[i])return n>current[i];
    }
    return false;
  }
  // Keep an available update visible across launches. Only claim to be
  // current after a successful check in this session.
  if(!newer())latest=null;
  function label(){return newer()?'Mooncut '+latest+' available':'Check for updates…'}
  function render(){
    $('#welcomeUpdates').textContent=label();
    $('#project').classList.toggle('hasUpdate',newer());
    const status=$('#versionStatus');
    if(!status)return;
    status.textContent=checking?'Checking GitHub…':failed?'Couldn’t check GitHub. Try again later.':
      newer()?'Mooncut '+latest+' is available.':valid(latest)?'You’re up to date.':'Check GitHub for a newer release.';
    $('#checkVersion').disabled=checking;
    $('#autoUpdates').disabled=checking;
  }
  async function check(automatic){
    if(checking)return;
    checking=true;failed=false;render();
    try{
      const options={credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(10000)};
      let response;
      if(automatic&&local)response=await fetch('updates',{...options,method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      // Releases before the version file was introduced have no manifest.
      if(!response||response.status===404)response=await fetch(api,options);
      if(!response.ok)throw Error();
      const release=await response.json();
      if(release.draft||release.prerelease||!valid(release.tag_name))throw Error();
      latest=release.tag_name;
      try{localStorage.setItem(key+'latest',latest)}catch{}
      if(automatic&&newer()&&!dialog.open)toast('Mooncut '+latest+' is available. See the … menu for updates.');
    }catch{failed=true}
    finally{checking=false;render()}
  }
  function daily(){
    if(!automatic()||checking)return;
    const today=new Date().toISOString().slice(0,10);
    if(read('day')===today)return;
    // Reserve the day before the request so failures and reloads don't loop.
    try{localStorage.setItem(key+'day',today)}catch{return}
    check(true);
  }
  function open(){
    popup('Mooncut v'+mooncutVersion,
      '<section class="updates"><p id="versionStatus" role="status"></p>'+
      (window.mooncutDesktop?'<div class="group"><input id="releaseUrl" readonly aria-label="GitHub releases" value="'+releases+'"><button class="outline" id="copyRelease">Copy link</button></div>':
        '<a class="lav" target="_blank" rel="noopener noreferrer" href="'+releases+'">View latest release on GitHub ↗</a>')+
      '<hr><label><input type="checkbox" id="autoUpdates">Check on startup once a day</label>'+
      '<p>GitHub receives your IP address. Mooncut sends no project data or device ID. '+
      (local?'GitHub counts downloads of the version file during automatic checks. This helps us estimate usage. ':'')+
      'Updates are installed manually.</p></section>',
      [['Close',()=>dialog.close()],['Check now',()=>check(false)]]);
    dialog.querySelector('.foot button:last-child').id='checkVersion';
    const auto=$('#autoUpdates'),copy=$('#copyRelease'),url=$('#releaseUrl');
    auto.checked=automatic();
    auto.onchange=()=>{
      try{localStorage.setItem(key+'auto',String(auto.checked))}
      catch{auto.checked=!auto.checked;$('#versionStatus').textContent='Allow local storage to save this preference.';return}
      if(auto.checked)daily();
    };
    if(copy)copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(url.value);copy.textContent='Copied'}
      catch{url.focus();url.select();if(document.execCommand('copy'))copy.textContent='Copied'}
    };
    render();
  }
  function start(){
    $('#welcomeUpdates').onclick=open;
    render();daily();
  }
  return {start,open,label};
})();
