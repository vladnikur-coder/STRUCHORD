const { chromeOptions } = require('./helpers/chrome-options'); // учитывает process.env.PUPPETEER_EXECUTABLE_PATH и Chrome (macOS) / Chromium (Linux)
/* Реальные движения мыши: ресайз окна панели симметрично рамке, плотность клавиш от краёв не меняется, сессия и горячий путь. */
const assert=require('assert'),puppeteer=require('puppeteer');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await puppeteer.launch(await chromeOptions({ args: ['--no-sandbox'] }));try{
 for(const [width,height,scale] of [[1440,900,125],[1280,720,125],[1920,1080,100]]){
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width,height});
  await page.evaluateOnNewDocument(s=>{localStorage.setItem('struchord-default-instrument','keys');localStorage.setItem('struchord-ui-scale',String(s));},scale);
  await page.goto(process.env.STRUCHORD_URL||'http://127.0.0.1:8000/STRUCHORD.html');
  await page.evaluate(()=>{startNewSongFromHome();for(let i=0;i<15;i++){addSection('Verse');sections.at(-1).squares[0].events[0].chord='F#';}StruChordTracks.setTrackKeyboardSize(1,25);StruChordKeys.open();});
  await wait(250);await page.evaluate(()=>scrollTo(0,1200));await wait(130);
  const measure=()=>page.evaluate(()=>{const p=document.querySelector('#b39KeysPanel'),svg=p.querySelector('svg'),body=p.querySelector('.b39-keys-body'),bar=document.querySelector('.transport-bar');
    return {panel:p.getBoundingClientRect().toJSON(),svg:svg.getBoundingClientRect().toJSON(),key:svg.querySelector('rect[data-key-color="white"]').getBoundingClientRect().toJSON(),bar:bar.getBoundingClientRect().toJSON(),pageWidth:document.documentElement.scrollWidth,bodyWidth:body.clientWidth,scrollWidth:body.scrollWidth,scrollLeft:body.scrollLeft,overflow:getComputedStyle(p).overflowY,userSized:p.classList.contains('is-user-sized'),pare:svg.getAttribute('preserveAspectRatio'),swaps:window.__resizeSwaps||0};});
  await page.evaluate(()=>{window.__resizeSwaps=0;new MutationObserver(()=>window.__resizeSwaps++).observe(document.querySelector('.b39-keys-body'),{childList:true});});
  const drag=async (selector,dx,dy)=>{await page.evaluate(()=>{window.__resizeSwaps=0;});const box=await page.$eval(selector,e=>e.getBoundingClientRect().toJSON()),x=box.left+box.width/2,y=box.top+box.height/2;await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:12});const during=await measure();await page.mouse.up();await wait(100);return {during,after:await measure()};};
  const before=await measure(),song=await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave())),lsBefore=await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort()));
  assert.equal(before.userSized,false,'до ресайза панель обычная');
  let r=await drag('.b39-keys-resize--right',80,0),a=r.after,tag=`${width}x${height}/${scale}%`;
  assert.equal(r.during.swaps,0,`${tag}: SVG не пересоздаётся на pointermove`);assert(a.swaps<=1,`${tag}: не больше одной перерисовки после отпускания`);
  assert(Math.abs(a.panel.left-(before.panel.left-80))<2 && Math.abs(a.panel.right-(before.panel.right+80))<2,`${tag}: зеркальное расширение окна справа ${JSON.stringify({before:before.panel,after:a.panel})}`);
  assert(Math.abs(r.during.key.width-before.key.width)<.2 && Math.abs(a.key.width-before.key.width)<.2,`${tag}: ширина клавиш не меняется от правого края ${JSON.stringify({before:before.key.width,during:r.during.key.width,after:a.key.width})}`);
  assert(Math.abs(a.svg.width-before.svg.width)<.5 && Math.abs(a.key.height-before.key.height)<1,`${tag}: ширина SVG и высота клавиш не меняются от правого края`);
  assert(Math.abs(r.during.panel.height-before.panel.height)<1,`${tag}: по горизонтали не меняется высота во время жеста`);
  assert(Math.abs(a.bar.height-before.bar.height)<.5 && a.pageWidth<=width+1,`${tag}: плеер и ширина страницы`);
  assert.equal(await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave())),song,`${tag}: изменение вида не меняет песню`);

  const preDown=await measure();
  r=await drag('.b39-keys-resize--bottom',0,90);a=r.after;assert.equal(r.during.swaps,0,`${tag}: при вертикальном жесте нет перерисовок при движении`);
  assert(Math.abs(a.panel.bottom-preDown.panel.bottom-90)<2,`${tag}: нижний край следует за мышью`);
  assert(Math.abs(a.panel.left-preDown.panel.left)<1 && Math.abs(a.panel.right-preDown.panel.right)<1,`${tag}: ширина окна от нижнего края не меняется`);
  assert(Math.abs(a.key.height-preDown.key.height-90)<2 && Math.abs(a.key.width-preDown.key.width)<.5,`${tag}: нижний край растит высоту клавиш, их ширину не меняет`);assert.equal(a.overflow,'visible');

  const preLeft=await measure();
  r=await drag('.b39-keys-resize--left',-40,0);a=r.after;
  assert(Math.abs(a.panel.left-(preLeft.panel.left-40))<2 && Math.abs(a.panel.right-(preLeft.panel.right+40))<2,`${tag}: зеркальное расширение окна слева`);
  assert(Math.abs(a.key.width-preLeft.key.width)<.2 && Math.abs(r.during.key.width-preLeft.key.width)<.2,`${tag}: ширина клавиш не меняется от левого края`);
  assert(Math.abs(a.key.height-preLeft.key.height)<1,`${tag}: высота клавиш не меняется от левого края`);

  // Стрелки боковой ручки: меняют ширину окна панели, а не ширину клавиш.
  const preKeys={w:a.key.width,h:a.key.height,p:a.panel.width};
  await page.focus('.b39-keys-resize--right');await page.keyboard.press('ArrowLeft');await wait(80);
  let kb=await measure();
  assert(Math.abs(kb.panel.width-(preKeys.p-16*scale/100))<2 && Math.abs(kb.key.width-preKeys.w)<.2 && Math.abs(kb.key.height-preKeys.h)<.5,`${tag}: ArrowLeft меняет ширину рамки панели, не плотность клавиш ${JSON.stringify({beforeW:preKeys.p,nowW:kb.panel.width,keyW:kb.key.width})}`);

  // Настройки, переключение диапазона и собственная горизонтальная прокрутка при суженной рамке.
  await page.click('#b39KeysSettingsToggle');await page.select('#b39KeysTrackSize','88');await page.click('#b39KeysSettingsToggle');let big=await measure();
  const songAfterRange=await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave()));
  assert(Math.abs(big.key.width-before.key.width)<.5 && Math.abs(big.key.height-preKeys.h)<1,'размер изображения (плотность клавиш) сохраняется при смене диапазона');
  // Сужаем окно панели за правый край под 88 клавишами: клавиши не сжимаются, окно меняет ширину, длинная клавиатура прокручивается внутри него.
  r=await drag('.b39-keys-resize--right',-140,0);let narrow=r.after;
  assert(narrow.panel.width<big.panel.width-50,`${tag}: окно панели сузилось от движения правого края влево`);
  assert(Math.abs(narrow.key.width-big.key.width)<.2 && Math.abs(narrow.key.width-before.key.width)<.5,`${tag}: при сужении окна плотность/ширина клавиш не уменьшается`);
  assert(narrow.scrollWidth>narrow.bodyWidth,`${tag}: длинная клавиатура прокручивается внутри суженного окна (${narrow.scrollWidth} > ${narrow.bodyWidth})`);
  let scroll=await page.evaluate(()=>{const x=document.querySelector('.b39-keys-body');x.scrollLeft=x.scrollWidth;return x.scrollLeft});assert(scroll>0,'длинная клавиатура прокручивается');
  assert(narrow.pageWidth<=width+1,`${tag}: страница без горизонтальной прокрутки`);
  assert.equal(await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave())),songAfterRange,`${tag}: ресайзы окна после смены диапазона не меняют песню`);
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.keys(localStorage).sort())),lsBefore,`${tag}: ресайзы окна не пишут ключи localStorage`);

  const savedWidth=narrow.panel.width,savedHeight=narrow.key.height;await page.evaluate(()=>{StruChordKeys.close();StruChordKeys.open();});await wait(100);let afterReopen=await measure();
  assert(Math.abs(afterReopen.panel.width-savedWidth)<2 && Math.abs(afterReopen.key.height-savedHeight)<1,'размер рамки и высота клавиш сохраняются в текущей сессии');
  assert(Math.abs(afterReopen.key.width-before.key.width)<.5,'плотность клавиш сохраняется в сессии');

  // Ручки доступны с клавиатуры: нижний край растит только высоту.
  await page.focus('.b39-keys-resize--bottom');await page.keyboard.press('ArrowDown');await wait(100);
  const afterArrowDown=await measure();assert(afterArrowDown.key.height>savedHeight,'стрелка вниз увеличивает высоту');assert(Math.abs(afterArrowDown.key.width-before.key.width)<.5,'стрелка вниз не меняет ширину клавиш');
  assert.deepStrictEqual(errors,[]);await page.close();
 }
 // Перезагрузка — новая сессия, ни ширина рамки, ни высота и плотность клавиш в localStorage или песне не хранятся.
 const p=await browser.newPage();await p.setViewport({width:1440,height:900});await p.evaluateOnNewDocument(()=>{localStorage.setItem('struchord-default-instrument','keys');
  localStorage.setItem('struchord-ui-scale','125');});await p.goto(process.env.STRUCHORD_URL||'http://127.0.0.1:8000/STRUCHORD.html');await p.evaluate(()=>{startNewSongFromHome();addSection('Verse');
  sections[0].squares[0].events[0].chord='C';StruChordKeys.open();});await wait(200);
 const side=await p.$eval('.b39-keys-resize--right',e=>e.getBoundingClientRect().toJSON());await p.mouse.move(side.x+side.width/2,side.y+side.height/2);await p.mouse.down();
 await p.mouse.move(side.x+side.width/2+60,side.y+side.height/2,{steps:5});await p.mouse.up();await wait(80);
 const rect=await p.$eval('.b39-keys-resize--bottom',e=>e.getBoundingClientRect().toJSON());await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await p.mouse.down();
 await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2+60,{steps:5});await p.mouse.up();await wait(100);
 assert(await p.$eval('#b39KeysPanel svg rect[data-key-color="white"]',e=>e.getBoundingClientRect().height)>170);
 assert(Math.abs(await p.$eval('#b39KeysPanel svg rect[data-key-color="white"]',e=>e.getBoundingClientRect().width)-35)<1,'ширина белой клавиши стандартная (28*1.25=35px) и не изменилась от правого края');
 p.on('dialog',dialog=>dialog.accept());await p.reload({waitUntil:'domcontentloaded'});await p.evaluate(()=>{startNewSongFromHome();addSection('Verse');sections[0].squares[0].events[0].chord='C';StruChordKeys.open();});
 await wait(200);
 const fresh=await p.evaluate(()=>{const k=document.querySelector('#b39KeysPanel svg rect[data-key-color="white"]').getBoundingClientRect();return {w:k.width,h:k.height,userSized:document.querySelector('#b39KeysPanel').classList.contains('is-user-sized')};});
 assert(Math.abs(fresh.h-125)<1 && !fresh.userSized,'после перезагрузки обычная высота и рамка не user-sized');assert(Math.abs(fresh.w-35)<1,'после перезагрузки обычная ширина клавиш');await p.close();
 console.log('B-39: изменение окна панели за края, фиксированная плотность клавиш, прокрутка, сессия и горячий путь — OK');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
