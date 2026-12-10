const $=id=>document.getElementById(id);
const native=Boolean(window.quiet);
let previewStore={photos:[],favorites:[],history:[],rotation:0,online:false,current:null,walls:{},effect:'auto',sound:true,weather:{ok:false,city:'',temp:null,low:null,high:null,code:null,wind:0,text:'界面预览读不到天气',suggested:'off'},categories:window.QUIET_TOPICS.view(),blind:window.QUIET_TOPICS.blindFor(new Date()),screens:[],version:'0.1.3',platform:'win32'};
const api=window.quiet||{
 state:async()=>previewStore,
 favorite:async id=>{previewStore.favorites=previewStore.favorites.includes(id)?previewStore.favorites.filter(x=>x!==id):[...previewStore.favorites,id];return previewStore;},
 set:async()=>{throw Error('界面预览模式：请在 Windows 桌面应用中设置壁纸');},
 download:async()=>{throw Error('请在 Windows 桌面应用中下载壁纸');},
 import:async()=>{throw Error('请在 Windows 桌面应用中导入图片');},
 search:async()=>{throw Error('Unsplash 在线图库尚未配置');},
 feedback:async()=>{throw Error('请在桌面应用中提交反馈');},
 settings:async v=>{previewStore.rotation=v;return previewStore;},
 atmosphere:async v=>{if(v.effect!=null)previewStore.effect=v.effect;if(v.sound!=null)previewStore.sound=v.sound;return previewStore;},
 weather:async()=>{throw Error('界面预览读不到天气');},
 checkUpdate:async()=>({current:'0.1.3',version:'0.1.3',available:false,notes:''}),
 installUpdate:async()=>{throw Error('请在桌面应用中更新');},
 open:async url=>{window.open(url,'_blank','noopener');},hide:async()=>{throw Error('界面预览模式没有系统托盘');},summon:async()=>{throw Error('请在桌面应用中召唤清洁工');},onUpdate:()=>{},onNotice:()=>{},onPresence:()=>{}
};
let state,view='discover',category='全部',selected=null,heroId,onlinePhotos=[],page=1,pages=0,query='全部',busy=false,toastTimer,requestId=0;
let slides=[],slide=0,slideKey='',slideTimer,fadeToken=0;
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('visible');if(typeof el.showPopover==='function'&&!el.matches(':popover-open'))el.showPopover();clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.classList.remove('visible');if(typeof el.hidePopover==='function'&&el.matches(':popover-open'))el.hidePopover();},4500);}
async function action(fn){try{return await fn();}catch(e){toast(e.message);}}
function source(p){return p.source==='builtin'?'内置原创插画':p.source==='local'?'本地图片':'Unsplash';}
function lookup(id){return [...(state?.photos||[]),...onlinePhotos].find(p=>p.id===id);}
function inUse(id){return state.current===id||Object.values(state.walls||{}).includes(id);}
function attribution(url){const u=new URL(url);u.searchParams.set('utm_source','quiet_wall');u.searchParams.set('utm_medium','referral');return u.href;}
function openPreview(id){selected=id;const p=lookup(id);$('previewImage').src=p.url;$('previewTitle').textContent=p.title;$('previewMeta').textContent=`${p.width} × ${p.height} · ${source(p)}`;$('authorLink').textContent=p.source==='unsplash'?`Photo by ${p.author} on Unsplash ↗`:p.author;$('authorLink').disabled=p.source!=='unsplash';updateFav();$('preview').showModal();}
function updateFav(){if(selected)$('previewFavorite').textContent=state.favorites.includes(selected)?'♥ 已收藏':'♡ 收藏';}
function paintDots(){const box=$('heroDots');box.replaceChildren(...slides.map((p,index)=>{const b=document.createElement('button');b.type='button';b.classList.toggle('on',index===slide);b.setAttribute('aria-label',`第 ${index+1} 张，${p.title}`);b.onclick=()=>{slide=index;paintSlide(true);startSlides();};return b;}));}
function paintSlide(animate){
 const p=slides[slide];if(!p)return;
 const token=++fadeToken;
 const img=$('heroImage');
 const apply=()=>{
  if(token!==fadeToken)return;
  heroId=p.id;img.src=p.url;img.alt=p.title;
  $('heroTitle').textContent=p.title;
  $('heroAuthor').textContent=p.source==='unsplash'?`${p.author} · Unsplash`:p.author;
  $('heroTag').textContent=p.source==='unsplash'?'UNSPLASH':'QUIET ORIGINALS';
  $('heroResolution').textContent=`${p.width} × ${p.height}`;
  paintDots();img.classList.remove('fading');
 };
 if(!animate){apply();return;}
 img.classList.add('fading');
 setTimeout(apply,280);
}
function setSlides(photos){
 const next=(photos||[]).filter(Boolean).slice(0,6);
 if(!next.length)return;
 const key=next.map(p=>p.id).join('|');
 if(key===slideKey)return;
 slideKey=key;slides=next;slide=0;paintSlide(false);startSlides();
}
function startSlides(){clearInterval(slideTimer);if(slides.length<2)return;slideTimer=setInterval(()=>{slide=(slide+1)%slides.length;paintSlide(true);},5600);}
function paintTabs(){
 const items=(state&&state.categories)||window.QUIET_TOPICS.view();
 const tabs=$('tabs');
 const key=items.map(item=>item.id).join('|');
 if(tabs.dataset.key!==key){
  tabs.dataset.key=key;
  tabs.replaceChildren(...items.map(item=>{const b=document.createElement('button');b.dataset.category=item.id;b.textContent=item.label;b.onclick=()=>{category=item.id;$('search').value='';query=category;if(native&&state?.online)searchOnline();else render();};return b;}));
 }
 tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('selected',b.dataset.category===category));
}
function paintScreens(){
 const list=state?.screens||[];
 const multiple=list.length>1;
 for(const id of ['heroScreen','previewScreen']){
  const el=$(id);if(!el)continue;
  const current=el.value||'all';
  el.hidden=!multiple;
  if(!multiple){el.replaceChildren();continue;}
  const options=[{id:'all',label:'全部屏幕'},...list.map(item=>({id:item.id,label:`${item.label} · ${item.width}×${item.height}`}))];
  el.replaceChildren(...options.map(item=>{const opt=document.createElement('option');opt.value=item.id;opt.textContent=item.label;return opt;}));
  el.value=options.some(item=>item.id===current)?current:'all';
 }
 if($('screenStatus'))$('screenStatus').textContent=list.length?list.map(item=>`${item.label} ${item.width}×${item.height}`).join('，'):'没有检测到屏幕';
}
function paintVersion(){
 const name=state?.platform==='darwin'?'MACOS':'WINDOWS';
 if(state?.version)$('appVersion').textContent=state.version;
 $('platformName').textContent=`QUIET FOR ${name}`;
 if($('versionStatus')&&state?.version)$('versionStatus').textContent=`当前版本 ${state.version}`;
}
function paintTools(){
 const box=$('effectGrid');
 if(box.dataset.ready!=='1'){
  box.dataset.ready='1';
  box.replaceChildren(...window.QUIET_ATMOSPHERE.choices.map(([id,label,copy])=>{const b=document.createElement('button');b.type='button';b.className='effect-card';b.dataset.effect=id;const title=document.createElement('b');title.textContent=label;const text=document.createElement('span');text.textContent=copy;b.append(title,text);b.onclick=()=>action(()=>changeAtmosphere({effect:id}));return b;}));
 }
 const current=state?.effect||'auto';
 box.querySelectorAll('.effect-card').forEach(b=>{const on=b.dataset.effect===current;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');});
 const weather=state?.weather||{};
 const scene=window.QUIET_ATMOSPHERE.resolve(current,weather,new Date());
 const range=Number.isFinite(weather.low)&&Number.isFinite(weather.high)?`今日 ${weather.low}° – ${weather.high}°。`:'';
 $('weatherPlace').textContent=weather.city||(weather.ok?'当前位置':weather.text==='正在读取天气'?'正在读取天气':'未读到位置');
 $('weatherText').textContent=weather.ok?`${weather.text} · 风 ${Number(weather.wind||0).toFixed(1)} m/s`:(weather.text||'正在读取天气');
 $('weatherTemp').textContent=Number.isFinite(weather.temp)?`${weather.temp}°`:'--°';
 $('effectNow').textContent=current==='auto'?(weather.ok?`${range}跟随天气，桌面上是${window.QUIET_ATMOSPHERE.label(scene)}。`:'还没有读到天气，可以先自己选一种特效。'):`${range}你选了${window.QUIET_ATMOSPHERE.label(current)}，桌面上是${window.QUIET_ATMOSPHERE.label(scene)}。`;
 $('soundState').textContent=state?.sound===false?'声音关着':'声音很轻地开着';
 $('soundToggle').textContent=state?.sound===false?'打开声音':'关闭声音';
 $('soundToggle').setAttribute('aria-pressed',state?.sound===false?'false':'true');
 const line={rain:'穿着雨衣雨靴，把积水清走',snow:'开着铲雪车，把积雪铲走',christmas:'扮成圣诞老人，驾麋鹿雪橇，带着礼物',leaves:'拿着扫帚，把落叶扫走',wind:'拿着掸子，把尘土掸走',haze:'拿着抹布，把雾气擦开'}[scene]||'';
 $('cleanerState').textContent=line||'桌面安静的时候，没有要打扫的';
 $('summonCleaner').textContent='召唤清洁工';
 const card=document.querySelector('.weather-card');
 const photo=$('weatherPhoto');
 const tone=window.QUIET_ATMOSPHERE.skyTone(weather.code);
 if(card){card.classList.toggle('has-photo',Boolean(weather.photo));card.dataset.tone=tone||'';}
 if(photo)photo.style.backgroundImage=weather.photo?`url("${String(weather.photo).replace(/["\\()]/g,'')}")`:'';
 const credit=$('weatherCredit');
 if(credit){credit.hidden=!weather.photoBy;credit.textContent=weather.photoBy?`照片 · ${weather.photoBy} / Unsplash`:'';}
}
async function changeAtmosphere(patch){const next={effect:state.effect||'auto',sound:state.sound!==false,...patch};apply(await api.atmosphere(next));}
function apply(s){state=s;$('favCount').textContent=s.favorites.length;$('rotation').value=String(s.rotation);$('rotationQuick').value=String(s.rotation);$('apiStatus').textContent=s.online?'在线接口已配置':'未连接 · 本地图库可正常使用';paintVersion();paintScreens();render();updateFav();}
function card(p){
 const article=document.createElement('article');article.className='card';
 const image=document.createElement('div');image.className='card-image';image.tabIndex=0;image.setAttribute('role','button');image.setAttribute('aria-label',`预览 ${p.title}`);image.onclick=()=>openPreview(p.id);image.onkeydown=e=>{if(e.target===image&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openPreview(p.id);}};
 const img=document.createElement('img');img.src=p.url;img.alt=p.title;img.loading='lazy';img.onerror=()=>{img.alt='图片加载失败，请检查网络';};image.append(img);
 const fav=document.createElement('button');fav.className='favorite'+(state.favorites.includes(p.id)?' saved':'');fav.textContent=state.favorites.includes(p.id)?'♥':'♡';fav.setAttribute('aria-label',state.favorites.includes(p.id)?'取消收藏':'收藏壁纸');fav.onclick=e=>{e.stopPropagation();action(async()=>apply(await api.favorite(p.id)));};image.append(fav);
 const badge=document.createElement('span');badge.className='badge';badge.textContent=inUse(p.id)?'正在使用':source(p);image.append(badge);
 const meta=document.createElement('div');meta.className='card-meta';const text=document.createElement('div'),title=document.createElement('h3'),author=document.createElement(p.source==='unsplash'?'button':'p');title.textContent=p.title;author.textContent=p.source==='unsplash'?`${p.author} / Unsplash ↗`:p.author;if(p.source==='unsplash'){author.className='link';author.onclick=()=>action(()=>api.open(attribution(p.profile)));}text.append(title,author);const size=document.createElement('span');size.textContent=p.width>=3840?'4K':`${p.width} × ${p.height}`;meta.append(text,size);article.append(image,meta);return article;
}
function localDiscover(){return state.photos.filter(p=>!category||category==='全部'||category==='盲盒'||p.category===category);}
function render(){
 const titles={discover:['给桌面，一点留白。','把喜欢的风景，留在每一次打开电脑的瞬间。','发现壁纸'],favorites:['把喜欢，留在眼前。','一份属于自己的风景收藏。','我的收藏'],history:['风景，来过的痕迹。','回看最近使用过的桌面壁纸。','最近使用'],local:['你的风景，自有天地。','导入自己的照片，在桌面上继续旅行。','本地图库'],tools:['让天气，落在整个桌面上。','雨雪会积在程序坞和窗口边缘。可以召唤清洁工来打扫，鼠标照常能点。','工具']};
 $('heading').textContent=titles[view][0];$('subtitle').textContent=titles[view][1];$('crumb').textContent=titles[view][2];document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 const tools=view==='tools';
 $('hero').hidden=view!=='discover';$('tools').hidden=!tools;$('grid').hidden=tools;$('collectionHead').hidden=tools;$('searchForm').hidden=tools;
 if(tools){$('empty').hidden=true;$('loadMore').hidden=true;$('sourceNotice').hidden=true;paintTools();return;}
 paintTabs();
 let photos=state.photos;
 if(view==='favorites')photos=state.favorites.map(lookup).filter(Boolean);
 else if(view==='history')photos=state.history.map(x=>lookup(x.id)).filter(Boolean);
 else if(view==='local')photos=photos.filter(p=>p.source==='local');
 else if(!native)photos=localDiscover();
 else photos=onlinePhotos;
 if(view!=='discover'){const q=$('search').value.trim().toLowerCase();if(q)photos=photos.filter(p=>[p.title,p.author,p.category].join(' ').toLowerCase().includes(q));}
 $('grid').replaceChildren(...photos.map(card));$('count').textContent=view==='discover'&&busy&&!photos.length?'正在寻找风景…':`${photos.length} 张壁纸`;$('empty').hidden=photos.length>0||(view==='discover'&&busy);$('emptyImport').hidden=view==='discover';$('emptyText').textContent=view==='favorites'?'点击图片右上角的爱心，收集喜欢的风景。':view==='history'?'设置过的壁纸会出现在这里。':view==='local'?'支持 JPG、PNG 和 WebP。原图会复制到应用本地目录。':view==='discover'?'没有找到对应的风景，试试其他分类或关键词。':'没有匹配的壁纸，试试其他关键词。';
 const blind=state.blind&&category==='盲盒'?`今日盲盒 · ${state.blind.name}。同一天打开都是这一组，明天会换。`:'';
 $('sourceNotice').hidden=view!=='discover';$('sourceNotice').textContent=blind?(state.online?`${blind}图片来自 Unsplash。`:`${blind}在线图片暂时连不上，连上之后会按这个词找风景。`):state.online?'图片来自 Unsplash · 点击作者姓名可查看摄影师主页。自动切换会沿用当前这一组风景。':'Unsplash 暂未连接，暂时无法加载在线壁纸。';$('loadMore').hidden=!(view==='discover'&&native&&page<pages);
 if(view==='discover')setSlides(native?onlinePhotos:photos);
}
async function searchOnline(append=false){if(busy&&append)return;busy=true;const token=++requestId;const term=query;const next=append?page+1:1;if(!append){onlinePhotos=[];page=1;pages=0;}$('loadMore').disabled=true;render();try{const result=await api.search(term,next);if(token!==requestId)return;page=next;pages=result.pages;if(result.blind)state.blind=result.blind;onlinePhotos=append?[...onlinePhotos,...result.photos.filter(p=>!onlinePhotos.some(x=>x.id===p.id))]:result.photos;}catch(e){if(token===requestId)toast(e.message);}finally{if(token===requestId){busy=false;$('loadMore').disabled=false;render();}}}
function targetFor(button){const select=button?.id==='previewSet'?$('previewScreen'):$('heroScreen');return select&&!select.hidden?select.value||'all':'all';}
async function set(id,button){if(!id)return;button.disabled=true;const original=button.textContent;button.textContent='正在设置…';try{const target=targetFor(button);apply(await api.set(id,target));const screen=(state.screens||[]).find(item=>item.id===target);toast(target==='all'||!screen?'已换上全部屏幕':`已换上${screen.label}`);}catch(e){toast(e.message);}finally{button.disabled=false;button.textContent=original;}}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{view=b.dataset.view;$('search').value='';render();});
$('searchForm').onsubmit=e=>{e.preventDefault();if(view==='discover'&&native&&state?.online){const text=$('search').value.trim();if(text){category='';query=text;}else query=category||'全部';searchOnline();}else render();};
$('search').oninput=()=>{if(view!=='discover')render();};
$('loadMore').onclick=()=>searchOnline(true);
async function importImages(){await action(async()=>{apply(await api.import());view='local';$('search').value='';render();});}
$('import').onclick=importImages;$('emptyImport').onclick=importImages;$('hide').onclick=()=>action(()=>api.hide());
$('settingsButton').onclick=()=>$('settings').showModal();$('closeSettings').onclick=()=>$('settings').close();$('closePreview').onclick=()=>$('preview').close();
function rotationToast(){const name={30:'30 分钟',60:'1 小时',240:'4 小时',1440:'1 天'}[state.rotation];toast(state.rotation?`已开启自动切换，每 ${name}更换一张`:'已关闭自动切换');}
async function changeRotation(value){apply(await api.settings(Number(value)));rotationToast();}
$('soundToggle').onclick=()=>action(()=>changeAtmosphere({sound:state.sound===false}));
$('summonCleaner').onclick=()=>action(async()=>{
 const scene=window.QUIET_ATMOSPHERE.resolve(state?.effect||'auto',state?.weather||{},new Date());
 if(scene==='off'){toast('现在没什么要打扫的');return;}
 await api.summon();
 const arrived={rain:'清洁工穿上雨衣雨靴来了',snow:'铲雪车出发了',christmas:'圣诞老人驾着麋鹿雪橇来了',leaves:'清洁工拿着扫帚来了',wind:'清洁工拿着掸子来了',haze:'清洁工拿着抹布来了'};
 toast(arrived[scene]||'清洁工来了');
});
$('weatherRefresh').onclick=()=>action(async()=>{const b=$('weatherRefresh');b.disabled=true;try{apply(await api.weather());}finally{b.disabled=false;}});
$('rotation').onchange=e=>action(()=>changeRotation(e.target.value));
$('rotationQuick').onchange=e=>action(()=>changeRotation(e.target.value));
$('visitUnsplash').onclick=()=>action(()=>api.open('https://unsplash.com/?utm_source=quiet_wall&utm_medium=referral'));
$('authorHome').onclick=()=>action(()=>api.open('https://www.ilovedsy.com/'));
$('openFeedback').onclick=()=>$('feedback').showModal();$('closeFeedback').onclick=()=>$('feedback').close();
$('sendFeedback').onclick=()=>action(async()=>{const b=$('sendFeedback');b.disabled=true;try{await api.feedback($('feedbackText').value,$('feedbackContact').value);$('feedbackText').value='';$('feedbackContact').value='';$('feedback').close();toast('已发给作者，谢谢');}finally{b.disabled=false;}});
$('authorLink').onclick=()=>{const p=lookup(selected);if(p.profile)action(()=>api.open(attribution(p.profile)));};
$('previewFavorite').onclick=()=>action(async()=>apply(await api.favorite(selected)));
$('previewDownload').onclick=()=>action(async()=>{const b=$('previewDownload');b.disabled=true;b.textContent='正在下载…';try{if(await api.download(selected))toast('图片已保存');}finally{b.disabled=false;b.textContent='↓ 下载';}});
$('previewSet').onclick=()=>set(selected,$('previewSet'));$('heroSet').onclick=()=>set(heroId,$('heroSet'));$('heroPreview').onclick=()=>openPreview(heroId);
for(const id of ['heroScreen','previewScreen'])$(id).onchange=()=>{const value=$(id).value;for(const other of ['heroScreen','previewScreen'])if($(other).value!==value)$(other).value=value;};
$('hero').onmouseenter=()=>clearInterval(slideTimer);$('hero').onmouseleave=()=>startSlides();
async function promptUpdate(force){const button=$('checkUpdate');const status=$('versionStatus');if(force&&button){button.disabled=true;button.textContent='正在检查…';}if(force&&status)status.textContent='正在检查更新…';try{const info=await api.checkUpdate();if(!info.available){if(force){if(status)status.textContent=`已是最新版本 ${info.current}`;toast(`已是最新版本 ${info.current}`);}return;}$('updateText').textContent=info.notes?`新版本 ${info.version} 可以安装。${info.notes}`:`新版本 ${info.version} 可以安装。下载完成后会打开安装包。`;if(status)status.textContent=`可以更新到 ${info.version}`;if($('settings')?.open)$('settings').close();if(!$('update').open)$('update').showModal();}catch(e){if(force){if(status)status.textContent=e.message;toast(e.message);}}finally{if(force&&button){button.disabled=false;button.textContent='检查更新';}}}
$('checkUpdate').onclick=()=>promptUpdate(true);
$('updateLater').onclick=()=>$('update').close();
$('updateNow').onclick=()=>action(async()=>{const b=$('updateNow');b.disabled=true;const original=b.textContent;b.textContent='正在下载…';try{await api.installUpdate();$('update').close();toast('安装包已打开，按提示完成后重新打开栖景');}finally{b.disabled=false;b.textContent=original;}});
api.onUpdate(apply);api.onNotice(toast);
if(!native){previewStore.photos=[['mountain','山色入梦','山野'],['coast','潮汐之间','海岸'],['dunes','风的形状','极简'],['forest','山林来信','山野'],['sunset','日落之后','海岸'],['moon','月白','极简']].map(([id,title,cat])=>({id,title,category:cat,author:'Quiet Studio',source:'builtin',width:3840,height:2160,url:`../assets/${id}.jpg`}));previewStore.screens=[{id:'main',label:'主屏幕',width:3840,height:2160,primary:true},{id:'side',label:'屏幕 2',width:1920,height:1080,primary:false}];}
setInterval(()=>{if(!native||view!=='discover'||category!=='盲盒'||!state?.blind)return;const now=new Date();const day=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;if(day!==state.blind.day)searchOnline();},60000);
action(async()=>{const initial=await api.state();if(initial.topic&&(window.QUIET_TOPICS.view().some(item=>item.id===initial.topic))){category=initial.topic;query=category;}apply(initial);setSlides((state.photos||[]).slice(0,6));if(native&&state.online)await searchOnline();if(native)promptUpdate(false);});
