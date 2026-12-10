const {app,BrowserWindow,ipcMain,dialog,shell,Tray,Menu,nativeImage,session,screen} = require('electron');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {randomUUID, createHash} = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const os = require('node:os');
const guard = require('./guards.cjs');
const topics = require('./topics.js');
const fit = require('./fit.cjs');
const release = require('./version.cjs');
const screens = require('./screens.cjs');
const atmosphere = require('./atmosphere.js');
const desktop = require('./desktop.cjs');
const surfaces = require('./surfaces.cjs');
const run = promisify(execFile);
let win,tray,timer,weatherTimer,overlays,surfaceWatch,quitting=false,working=false,updating=false;
let state={favorites:[],history:[],photos:[],rotation:0,current:null,walls:{},topic:'全部',rotationQuery:topics.queries['全部'],effect:'auto',sound:true};
let weatherNow={ok:false,city:'',temp:null,low:null,high:null,code:null,wind:0,text:'正在读取天气',at:0};
let stateFile,mediaDir,screensNow=[];
let saveQueue=Promise.resolve();
const remote=new Map();
let feed=[],feedQuery='';
const apiBase=process.env.QUIET_API||(app.isPackaged?'https://wallpaper.fqsdtech.com':'http://127.0.0.1:8787');
let enabled=false;
let deviceId,sessionId,sessionStarted,usageTimer,usageFlushed=false;
const root=path.join(__dirname,'..');
const bundled=require('./bundled.json').map(p=>({...p,path:path.join(root,'assets',p.file),source:'builtin',author:'Quiet Studio'}));
function allPhotos(){return [...bundled,...state.photos,...remote.values()];}
function photo(id){const p=allPhotos().find(x=>x.id===id);if(!p)throw Error('图片不存在，请重新加载');return p;}
function display(p){return {...p,path:undefined,url:p.path?pathToFileURL(p.path).href:p.url};}
function snapshot(){const weather={...weatherNow,suggested:weatherNow.ok?atmosphere.suggestedEffect(weatherNow,new Date()):'off'};return {favorites:state.favorites,history:state.history,current:state.current,walls:state.walls||{},rotation:state.rotation,topic:state.topic||'全部',effect:state.effect||'auto',sound:state.sound!==false,weather,online:enabled,photos:[...bundled,...state.photos].map(display),categories:topics.view(),blind:topics.blindFor(new Date()),screens:screensNow,version:app.getVersion(),platform:process.platform};}
function save(){const data=JSON.stringify(state,null,2);saveQueue=saveQueue.catch(()=>{}).then(async()=>{await fs.writeFile(stateFile+'.tmp',data);await fs.rename(stateFile+'.tmp',stateFile);});return saveQueue;}
async function service(pathname,options={}){const res=await fetch(guard.serviceURL(apiBase,pathname),{method:options.method||'GET',headers:{'Content-Type':'application/json',Accept:'application/json'},body:options.body,signal:AbortSignal.timeout(20000)});const data=await res.json().catch(()=>({}));if(!res.ok)throw Error(data.error||`连接作者服务器失败（${res.status}）`);return data;}
async function refreshOnline(){try{enabled=Boolean((await service('/api/health')).unsplash);}catch{enabled=false;}}
function machine(){return {deviceId,sessionId,appVersion:app.getVersion(),platform:process.platform,arch:process.arch,osVersion:os.release(),cpu:(os.cpus()?.[0]?.model||'未知处理器').slice(0,120),memoryGb:Math.round(os.totalmem()/1024/1024/1024),locale:app.getLocale(),elapsedSec:Math.round((Date.now()-sessionStarted)/1000)};}
function safeProfile(value){try{return value?guard.externalURL(value):'';}catch{return '';}}
async function ping(){if(!deviceId)return;try{await service('/api/usage',{method:'POST',body:JSON.stringify(machine())});}catch{}}
function queryFor(raw){if(raw==='盲盒')return topics.blindFor(new Date()).query;return (topics.queries[raw]||raw||topics.queries['全部']).slice(0,100);}
function knownTopic(raw){return Boolean(topics.queries[raw]||raw==='盲盒');}
async function search(query,page){
 if(!enabled)throw Error('作者服务器上的 Unsplash 还没有就绪。可以先导入图片，或打开 Unsplash 网站选图。');
 const raw=String(query||'全部').slice(0,100);
 const mapped=queryFor(raw);
 const pageNo=Math.min(100,Math.max(1,Number(page)||1));
 const category=knownTopic(raw)?raw:'';
 const data=await service(`/api/search?query=${encodeURIComponent(mapped)}&page=${pageNo}&category=${encodeURIComponent(category)}`);
 const photos=(data.photos||[]).map(x=>({...x,url:guard.imageURL(x.url),full:guard.imageURL(x.full),profile:safeProfile(x.profile),source:'unsplash'}));
 for(const p of photos)remote.set(p.id,p);
 if(pageNo===1){
  feed=photos;feedQuery=mapped;
  const nextRotation=raw==='盲盒'?'盲盒':mapped;
  const topicChanged=knownTopic(raw)&&state.topic!==raw,queryChanged=state.rotationQuery!==nextRotation;
  state.rotationQuery=nextRotation;if(knownTopic(raw))state.topic=raw;if(topicChanged||queryChanged)await save();
 }
 return {photos:photos.map(display),pages:data.pages||0,blind:topics.blindFor(new Date())};
}
async function rotateOnce(){
 const blind=state.topic==='盲盒'||state.rotationQuery==='盲盒';
 const expected=blind?topics.blindFor(new Date()).query:(state.rotationQuery||topics.queries[state.topic]||topics.queries['全部']);
 if(feed.length<2||feedQuery!==expected){const key=blind?'盲盒':(Object.keys(topics.queries).find(name=>topics.queries[name]===expected)||expected);await search(key,1);}
 if(feed.length<2)throw Error('当前分类的壁纸还不够，稍后再试');
 const index=feed.findIndex(p=>p.id===state.current);
 const next=feed[(index<0?0:index+1)%feed.length];
 if(!next||next.id===state.current)throw Error('当前分类只有一张可切换的壁纸');
 return setWallpaper(next.id,'all');
}
async function localFile(p){
 if(p.source==='builtin'){const target=path.join(mediaDir,p.id+'.jpg');await fs.writeFile(target,await fs.readFile(p.path));return target;}
 if(p.path)return p.path;
 const target=path.join(mediaDir,p.id.replace(/[^a-zA-Z0-9_-]/g,'_')+'.jpg');
 try{await fs.access(target);return target;}catch{}
 const u=new URL(guard.imageURL(p.full));u.searchParams.set('w','3840');u.searchParams.set('fm','jpg');u.searchParams.set('q','90');
 const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!res.ok||!res.headers.get('content-type')?.startsWith('image/'))throw Error('图片下载失败');
 const chunks=[];let total=0;
 for await(const chunk of res.body){total+=chunk.length;if(total>60*1024*1024)throw Error('图片超过 60 MB');chunks.push(chunk);}
 const bytes=Buffer.concat(chunks);if(nativeImage.createFromBuffer(bytes).isEmpty())throw Error('图片格式无法识别');
 await fs.writeFile(target,bytes);return target;
}
async function track(p){if(p.source==='unsplash'){if(!enabled)throw Error('Unsplash 未连接');await service('/api/track',{method:'POST',body:JSON.stringify({id:p.id})});}}
function wallpaperScript(){return app.isPackaged?path.join(process.resourcesPath,'app.asar.unpacked','src','wallpaper.ps1'):path.join(__dirname,'wallpaper.ps1');}
function runPowerShell(env){return run('powershell.exe',['-STA','-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',wallpaperScript()],{env:{...process.env,...env},windowsHide:true,timeout:30000,maxBuffer:1024*1024});}
function parseMonitors(stdout){const data=JSON.parse(String(stdout||'').trim()||'[]');const list=Array.isArray(data)?data:[data];return list.filter(item=>item&&typeof item.id==='string'&&item.id.length<500&&!/[\r\n]/.test(item.id)&&item.right>item.left&&item.bottom>item.top);}
async function detectScreens(){
 if(process.platform==='win32'){
  try{const {stdout}=await runPowerShell({QUIET_ACTION:'list',QUIET_IMAGE:'',QUIET_MONITOR:''});const monitors=parseMonitors(stdout);if(monitors.length)return screens.describe(monitors,screen.getAllDisplays(),screen.getPrimaryDisplay().id);}catch{}
 }
 if(process.platform==='darwin'||process.platform==='win32')return screens.fromElectron(screen.getAllDisplays(),screen.getPrimaryDisplay().id);
 return [];
}
async function refreshScreens(){try{screensNow=await detectScreens();}catch{screensNow=[];}if(win&&!win.webContents.isLoading())win.webContents.send('updated',snapshot());}
async function renderForScreen(sourcePath,item,dest){
 const image=nativeImage.createFromPath(sourcePath);
 if(image.isEmpty())throw Error('图片格式无法识别');
 const size=image.getSize();
 const crop=fit.coverCrop(size.width,size.height,item.width,item.height);
 const fitted=image.crop({x:crop.x,y:crop.y,width:crop.width,height:crop.height}).resize({width:crop.targetWidth,height:crop.targetHeight,quality:'best'});
 if(fitted.isEmpty())throw Error('图片格式无法识别');
 await fs.writeFile(dest,fitted.toPNG());
}
async function macSet(local,which){
 if(!/^[1-9]\d?$/.test(which))throw Error('没有找到这块屏幕');
 const lines=['on run argv','set imageFile to POSIX file (item 1 of argv)','set which to item 2 of argv','tell application "System Events"','set picture of desktop (which as integer) to imageFile','end tell','end run'];
 await run('osascript',[...lines.flatMap(line=>['-e',line]),'--',local,which],{timeout:30000});
}
function screenFile(item){return `screen-${createHash('sha1').update(String(item.id)).digest('hex').slice(0,16)}-${Date.now()}`;}
async function forgetOldScreens(keep){
 const stems=new Set(keep.map(file=>path.basename(file,path.extname(file))));
 const prefixes=new Set([...stems].map(stem=>stem.slice(0,'screen-'.length+16)));
 const entries=await fs.readdir(mediaDir).catch(()=>[]);
 await Promise.all(entries.filter(name=>{
  const stem=path.basename(name,path.extname(name));
  const prefix=stem.slice(0,'screen-'.length+16);
  return /^screen-[0-9a-f]{16}(?:-\d+)?\.(png|bmp)$/i.test(name)&&prefixes.has(prefix)&&!stems.has(stem);
 }).map(name=>fs.rm(path.join(mediaDir,name),{force:true}).catch(()=>{})));
}
async function applyDesktop(local,chosen){
 if(process.platform==='win32'){
  const made=[];
  for(const item of chosen){
   const dest=path.join(mediaDir,`${screenFile(item)}.png`);
   await renderForScreen(local,item,dest);
   await runPowerShell({QUIET_ACTION:'set',QUIET_IMAGE:dest,QUIET_MONITOR:item.id});
   made.push(dest);
  }
  await forgetOldScreens(made);
  return;
 }
 if(process.platform==='darwin'){
  for(const item of chosen){const dest=path.join(mediaDir,`screen-${createHash('sha1').update(String(item.id)).digest('hex').slice(0,16)}.png`);await renderForScreen(local,item,dest);await macSet(dest,String(item.index));}
  return;
 }
 throw Error('设置桌面壁纸目前支持 Windows 和 macOS');
}
async function setWallpaper(id,target){
 if(working)throw Error('正在切换壁纸，请稍候');
 working=true;
 try{
  const p=photo(id);
  const where=target==null||target===''?'all':String(target);
  if(!screensNow.length)await refreshScreens();
  const chosen=where==='all'?screensNow:screensNow.filter(item=>item.id===where);
  if(!chosen.length)throw Error('没有找到这块屏幕');
  if(process.platform==='win32'&&chosen.some(item=>!String(item.id).startsWith('\\\\?\\')))throw Error('没有找到这块屏幕');
  await track(p);const local=await localFile(p);await applyDesktop(local,chosen);
  state.current=id;if(!state.walls||typeof state.walls!=='object'||Array.isArray(state.walls))state.walls={};
  for(const item of chosen)state.walls[item.id]=id;
  state.history=[{id,at:new Date().toISOString()},...state.history.filter(x=>x.id!==id)].slice(0,100);
  if(p.source==='unsplash'&&!state.photos.some(x=>x.id===id))state.photos.push(p);
  await save();win?.webContents.send('updated',snapshot());return snapshot();
 }finally{working=false;}
}
async function fetchPinned(url,accept){
 let current=url;
 for(let hop=0;hop<4;hop+=1){
  const res=await fetch(current,{redirect:'manual',signal:AbortSignal.timeout(120000)});
  if(res.status>=300&&res.status<400){const location=res.headers.get('location');if(!location)throw Error('更新地址无效');current=accept(new URL(location,current).href);continue;}
  if(!res.ok)throw Error(String(current).includes('/download/version.json')?'还没有发布更新信息':'没有查到更新');
  return res;
 }
 throw Error('更新地址无效');
}
async function checkUpdate(){
 const res=await fetchPinned(release.manifestURL(),release.allowedManifest);
 let data;try{data=await res.json();}catch{throw Error('没有查到更新');}
 const remoteVersion=String(data.version||'');
 const notes=String(data.notes||'').replace(/[<>]/g,'').slice(0,400);
 return {current:app.getVersion(),version:remoteVersion,notes,available:release.isNewer(remoteVersion,app.getVersion())};
}
async function installUpdate(){
 if(updating)throw Error('正在下载更新');
 updating=true;
 const dest=path.join(app.getPath('temp'),release.installerName(process.platform));
 try{
  const res=await fetchPinned(release.installerURL(process.platform),value=>release.allowedDownload(value,process.platform));
  const file=await fs.open(dest,'w');
  let total=0;
  try{
   for await(const chunk of res.body){total+=chunk.length;if(total>250*1024*1024)throw Error('更新包过大');await file.write(chunk);}
  }finally{await file.close();}
  const head=Buffer.alloc(1);const handle=await fs.open(dest,'r');try{await handle.read(head,0,1,0);}finally{await handle.close();}
  if(total<1024*1024||head[0]===0x3c)throw Error('没有下载到安装包');
  const opened=await shell.openPath(dest);if(opened)throw Error('没能打开安装包');
  return true;
 }catch(error){await fs.rm(dest,{force:true}).catch(()=>{});throw error;}finally{updating=false;}
}
function schedule(){clearInterval(timer);if(state.rotation)timer=setInterval(async()=>{if(working)return;try{await rotateOnce();}catch(e){win?.webContents.send('notice',e.message);}},state.rotation*60000);}
function pushDesktop(){if(!overlays)return;const choice=state.effect||'auto';const weather=weatherNow.ok?weatherNow:{ok:false};const scene=atmosphere.resolve(choice,weather,new Date());overlays.sync({scene,wind:Number(weatherNow.wind)||0,density:atmosphere.intensity(choice,weather,scene),audible:state.sound!==false});}
function publish(){if(win&&!win.webContents.isDestroyed()&&!win.webContents.isLoading())win.webContents.send('updated',snapshot());pushDesktop();}
function presence(visible){if(win&&!win.webContents.isDestroyed()&&!win.webContents.isLoading())win.webContents.send('presence',visible);}
async function skyPhoto(weather){if(!enabled||!weather||!weather.ok)return weather;const query=atmosphere.skyQuery(weather.code);if(!query)return weather;try{const data=await service(`/api/search?query=${encodeURIComponent(query)}&page=1&category=`);const list=Array.isArray(data.photos)?data.photos:[];const photo=list.find(item=>item&&item.url);if(!photo)return weather;return {...weather,photo:guard.imageURL(photo.url),photoBy:String(photo.author||'').replace(/[<>]/g,'').slice(0,80)};}catch{return weather;}}
async function refreshWeather(manual){try{weatherNow={...await skyPhoto(await atmosphere.fetchWeather()),at:Date.now()};}catch(error){const message=error&&error.message?error.message:'暂时读不到天气';if(!weatherNow.ok)weatherNow={ok:false,city:'',temp:null,low:null,high:null,code:null,wind:0,text:message,at:Date.now()};publish();if(manual)throw Error(message);return snapshot();}publish();return snapshot();}
function handle(name,fn){ipcMain.handle(name,async(e,...args)=>{if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('Invalid sender');try{return {ok:true,value:await fn(...args)};}catch(err){return {ok:false,error:err.message};}});}
function show(){win.show();win.focus();}
app.whenReady().then(async()=>{
 mediaDir=path.join(app.getPath('userData'),'images');stateFile=path.join(app.getPath('userData'),'state.json');await fs.mkdir(mediaDir,{recursive:true});
 try{const stored=JSON.parse(await fs.readFile(stateFile,'utf8'));if(Array.isArray(stored.photos)&&Array.isArray(stored.favorites)&&Array.isArray(stored.history))state={...state,...stored};const migrated=state.rotation===180;if(migrated)state.rotation=240;if(!knownTopic(state.topic))state.topic='全部';if(!state.rotationQuery)state.rotationQuery=topics.queries[state.topic]||topics.queries['全部'];if(!state.walls||typeof state.walls!=='object'||Array.isArray(state.walls))state.walls={};try{state.effect=atmosphere.effectChoice(state.effect||'auto');}catch{state.effect='auto';}if(typeof state.sound!=='boolean')state.sound=true;guard.interval(state.rotation);if(migrated)await save();}catch{state.rotation=0;}
 for(const p of state.photos)if(p.source==='unsplash')remote.set(p.id,p);
 win=new BrowserWindow({width:1280,height:850,minWidth:960,minHeight:660,title:'栖景 Quiet',backgroundColor:'#f7f8f6',icon:path.join(root,'assets/icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 win.on('close',e=>{if(!quitting){e.preventDefault();win.hide();}});
win.on('hide',()=>presence(false));win.on('show',()=>presence(true));
 handle('state',()=>snapshot());handle('search',search);
 handle('favorite',async id=>{const p=photo(id);state.favorites=state.favorites.includes(id)?state.favorites.filter(x=>x!==id):[...state.favorites,id];if(p.source==='unsplash'&&!state.photos.some(x=>x.id===id))state.photos.push(p);await save();return snapshot();});
 handle('set',(id,target)=>setWallpaper(id,target));
 handle('download',async id=>{const p=photo(id);const result=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),`Quiet-${p.id}${p.path?path.extname(p.path):'.jpg'}`)});if(result.canceled)return false;await track(p);await fs.copyFile(await localFile(p),result.filePath);return true;});
 handle('import',async()=>{const selected=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:[{name:'图片',extensions:['jpg','jpeg','png','webp']}]});if(selected.canceled)return snapshot();for(const file of selected.filePaths){const stat=await fs.stat(file);if(stat.size>60*1024*1024)throw Error('单张图片不能超过 60 MB');const img=nativeImage.createFromPath(file);if(img.isEmpty())throw Error('无法读取图片：'+path.basename(file));const id=randomUUID(),dest=path.join(mediaDir,id+'.png');await fs.writeFile(dest,img.toPNG());state.photos.push({id,title:path.basename(file,path.extname(file)),path:dest,source:'local',author:'本地图片',category:'我的图片',...img.getSize()});await save();}return snapshot();});
 handle('open',url=>shell.openExternal(guard.externalURL(url)));
 handle('settings',async value=>{state.rotation=guard.interval(value);await save();schedule();return snapshot();});
handle('atmosphere',async value=>{const next=value&&typeof value==='object'?value:{};if(next.effect!=null)state.effect=atmosphere.effectChoice(next.effect);if(next.sound!=null)state.sound=Boolean(next.sound);await save();pushDesktop();return snapshot();});
handle('weather',()=>refreshWeather(true));
 handle('summon',()=>{overlays?.summon();return true;});
 handle('feedback',async(message,contact)=>{const text=String(message||'').trim();if(text.length<2||text.length>2000)throw Error('请填写 2 到 2000 字的建议');await service('/api/feedback',{method:'POST',body:JSON.stringify({...machine(),message:text,contact:String(contact||'').trim().slice(0,120)})});return true;});
 handle('checkUpdate',checkUpdate);handle('installUpdate',installUpdate);
 handle('hide',()=>win.hide());
 tray=new Tray(nativeImage.createFromPath(path.join(root,'assets/icon.png')).resize({width:24,height:24}));tray.setToolTip('栖景 Quiet · 让桌面安静下来');
 tray.setContextMenu(Menu.buildFromTemplate([{label:'打开栖景',click:show},{label:'下一张壁纸',click:async()=>{try{await rotateOnce();}catch(e){show();win.webContents.send('notice',e.message);}}},{type:'separator'},{label:'退出',click:()=>{quitting=true;app.quit();}}]));tray.on('double-click',show);
 const deviceFile=path.join(app.getPath('userData'),'device.json');
 try{deviceId=JSON.parse(await fs.readFile(deviceFile,'utf8')).id;}catch{}
 if(!/^[0-9a-f-]{36}$/i.test(deviceId||'')){deviceId=randomUUID();await fs.writeFile(deviceFile,JSON.stringify({id:deviceId}));}
 sessionId=randomUUID();sessionStarted=Date.now();
 overlays=desktop.create();
 surfaceWatch=surfaces.watch(overlays);
 screen.on('display-added',()=>{refreshScreens();pushDesktop();});screen.on('display-removed',()=>{refreshScreens();pushDesktop();});screen.on('display-metrics-changed',()=>{refreshScreens();pushDesktop();});
 await refreshScreens();
 await refreshOnline();
 refreshWeather(false);weatherTimer=setInterval(()=>refreshWeather(false),30*60*1000);
 await win.loadFile(path.join(__dirname,'index.html'));schedule();ping();usageTimer=setInterval(ping,60000);
});
app.on('before-quit',event=>{quitting=true;clearInterval(timer);clearInterval(weatherTimer);clearInterval(usageTimer);surfaceWatch?.stop();overlays?.close();if(!usageFlushed){usageFlushed=true;event.preventDefault();ping().finally(()=>app.quit());}});
app.on('window-all-closed',()=>{});
if(process.env.QUIET_USER_DATA)app.setPath('userData',process.env.QUIET_USER_DATA);
const lock=app.requestSingleInstanceLock();if(!lock)app.quit();else app.on('second-instance',()=>win&&show());
