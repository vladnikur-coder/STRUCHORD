const { chromeOptions } = require('./helpers/chrome-options'); // учитывает process.env.PUPPETEER_EXECUTABLE_PATH и Chrome (macOS) / Chromium (Linux)
/* Оба угла: углы меняют рамку панели по горизонтали и высоту клавиш по вертикали, но не ширину/плотность клавиш. */
const assert=require('assert'),puppeteer=require('puppeteer');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await puppeteer.launch(await chromeOptions({ args: ['--no-sandbox'] }));try{
 for(const [width,height,scale] of [[1920,1080,100],[1440,900,125],[1280,720,150]]){
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width,height});
  await page.evaluateOnNewDocument(s=>{localStorage.setItem('struchord-default-instrument','keys');localStorage.setItem('struchord-ui-scale',String(s));},scale);
  await page.goto(process.env.STRUCHORD_URL||'http://127.0.0.1:8000/STRUCHORD.html');
  await page.evaluate(()=>{startNewSongFromHome();for(let i=0;i<12;i++){addSection('Verse');sections.at(-1).squares[0].events[0].chord='F#';}StruChordTracks.setTrackKeyboardSize(1,25);StruChordKeys.open();});
  await wait(200);await page.evaluate(()=>scrollTo(0,1000));await wait(100);
  const measure=()=>page.evaluate(()=>{const p=document.querySelector('#b39KeysPanel'),s=p.querySelector('svg');
    return {p:p.getBoundingClientRect().toJSON(),s:s.getBoundingClientRect().toJSON(),key:s.querySelector('rect[data-key-color="white"]').getBoundingClientRect().toJSON(),pare:s.getAttribute('preserveAspectRatio'),bar:document.querySelector('.transport-bar').getBoundingClientRect().toJSON(),swaps:window.__swaps||0};});
  await page.evaluate(()=>{window.__swaps=0;new MutationObserver(()=>window.__swaps++).observe(document.querySelector('.b39-keys-body'),{childList:true});});
  const drag=async(selector,dx,dy)=>{await page.evaluate(()=>{window.__swaps=0;});const r=await page.$eval(selector,e=>e.getBoundingClientRect().toJSON());await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();
    await page.mouse.move(r.x+r.width/2+dx,r.y+r.height/2+dy,{steps:10});const during=await measure();await page.mouse.up();await wait(100);return {during,after:await measure()};};
  const tag=`${width}/${scale}%`,before=await measure(),song=await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave()));
  let r=await drag('.b39-keys-resize--bottom-right',60,50),a=r.after;assert.equal(r.during.swaps,0,`${tag}: нет перерисовок при движении`);assert.equal(a.swaps,1,`${tag}: ровно одна перерисовка на отпускании`);
  assert(Math.abs(a.p.left-before.p.left+60)<2 && Math.abs(a.p.right-before.p.right-60)<2,`${tag}: правый угол расширяет рамку симметрично`);assert(Math.abs(a.p.width-(before.p.width+120))<2,`${tag}: ширина рамки выросла на 2*dx`);
  assert(Math.abs(a.p.bottom-before.p.bottom-50)<2 && Math.abs(a.key.height-before.key.height-50)<2,`${tag}: высота рамки и высота клавиш растут на dy`);
  assert(Math.abs(a.key.width-before.key.width)<.2 && Math.abs(r.during.key.width-before.key.width)<.2,`${tag}: ширина клавиш НЕ меняется от правого нижнего угла ${JSON.stringify({before:before.key.width,now:a.key.width})}`);
  assert.equal(a.pare,null,`${tag}: после жеста нет preserveAspectRatio=none`);
  assert(Math.abs(r.during.p.bottom-before.p.bottom-50)<2 && Math.abs(r.during.p.right-before.p.right-60)<2,`${tag}: углы следуют за указателем`);assert(Math.abs(a.bar.height-before.bar.height)<.5);
  assert.equal(await page.evaluate(()=>JSON.stringify(StruChordTracks.exportForSave())),song);

  const previous=a;r=await drag('.b39-keys-resize--bottom-left',-40,30);a=r.after;assert.equal(r.during.swaps,0,`${tag}: левый угол — нет перерисовок при движении`);assert(a.swaps<=1);
  assert(Math.abs(a.p.left-previous.p.left+40)<2 && Math.abs(a.p.right-previous.p.right-40)<2,`${tag}: левый угол симметричен`);
  assert(Math.abs(a.key.height-previous.key.height-30)<2,`${tag}: левый угол меняет высоту клавиш на dy`);
  assert(Math.abs(a.key.width-previous.key.width)<.2 && Math.abs(r.during.key.width-previous.key.width)<.2,`${tag}: левый угол не меняет ширину/плотность клавиш`);

  // Чисто горизонтальная тяга угла (без вертикального смещения): только рамка окна, ни высоты клавиш, ни их ширины, ни перерисовок.
  const preH=a;r=await drag('.b39-keys-resize--bottom-left',-30,0);a=r.after;
  assert(Math.abs(a.p.left-(preH.p.left-30))<2 && Math.abs(a.p.right-(preH.p.right+30))<2,`${tag}: угол по горизонтали меняет ширину рамки панели`);
  assert(Math.abs(a.key.width-preH.key.width)<.2 && Math.abs(a.key.height-preH.key.height)<1,`${tag}: угол по горизонтали не меняет размер клавиш`);
  assert.equal(r.during.swaps,0,`${tag}: чисто горизонтальный жест угла без перерисовок`);

  await page.focus('.b39-keys-resize--bottom-right');await page.keyboard.press('ArrowDown');await wait(60);let b=await measure();assert(b.key.height>a.key.height,`${tag}: стрелка вниз растит высоту клавиш`);assert(Math.abs(b.key.width-a.key.width)<.2,`${tag}: стрелка вниз не меняет ширину клавиш`);
  const remPx=16*scale/100;
  await page.keyboard.press('ArrowRight');await wait(60);a=await measure();
  assert(Math.abs(a.p.width-(b.p.width+remPx))<2,`${tag}: стрелка вправо на угле меняет ширину окна панели`);
  assert(Math.abs(a.key.width-b.key.width)<.2 && Math.abs(a.key.height-b.key.height)<.2,`${tag}: стрелка вправо на угле НЕ меняет ни ширину, ни высоту клавиш`);

  const beforeRange=a;await page.click('#b39KeysSettingsToggle');await page.select('#b39KeysTrackSize','37');await wait(80);b=await measure();
  assert(Math.abs(beforeRange.key.width-b.key.width)<.2 && Math.abs(beforeRange.key.height-b.key.height)<.2,`${tag}: диапазон не меняет размер клавиш`);await page.click('#b39KeysSettingsToggle');
  await page.evaluate(()=>{StruChordKeys.close();StruChordKeys.open();});await wait(80);a=await measure();
  assert(Math.abs(b.key.width-a.key.width)<.2 && Math.abs(b.key.height-a.key.height)<.2,`${tag}: размер сохраняется в сессии`);assert.deepStrictEqual(errors,[]);await page.close();
 }
 console.log('B-39: оба нижних угла — рамка панели меняется симметрично, высота по dy, плотность и ширина клавиш неизменны, 0 перерисовок при движении — OK');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
