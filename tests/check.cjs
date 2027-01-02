const { chromium } = require("playwright");
const { spawn, execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const work="tests/results";
fs.mkdirSync(work,{recursive:true});
const py=spawn(process.env.PYTHON||"python",["tests/test_server.py"],{stdio:["ignore","pipe","inherit"],windowsHide:true});
(async()=>{
  let browser;
  try {
    const port=await new Promise((resolve,reject)=>{py.stdout.once("data",x=>resolve(+x.toString().trim()));py.once("exit",()=>reject(Error("Server unavailable")))});
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
    const page=await browser.newPage({viewport:{width:1440,height:940},acceptDownloads:true});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e);console.error(e)});
    page.on("console",m=>{if(m.type()==="error")console.error(m.text())});
    const go=async(url)=>page.goto(url,{waitUntil:"networkidle"});
    const click=s=>page.locator(s).first().click();
    const wait=s=>page.locator(s).first().waitFor({state:"visible"});
    const shot=name=>page.screenshot({path:work+"/"+name+".png"});
    const download=async(s,file)=>{
      const [d]=await Promise.all([page.waitForEvent("download"),click(s)]);
      await d.saveAs(work+"/"+file);
    };
    page.setDefaultTimeout(10000);
    const currentPrompt=()=>page.inputValue("#prompt");
    const single="single subject, single continuous photograph, one person in frame";
    const fixedSubject="solo, 1 adult woman, young adult woman, 24 years old, Japanese";
    const person=fixedSubject+", fair and luminous skin";
    function checkSubject(text){
      assert.ok(text.includes(fixedSubject),text);
      for(const tag of fixedSubject.split(", "))assert.equal(text.split(tag).length,2);
      assert.doesNotMatch(text,/aged 22-26|26-35|Middle Eastern|\bfemale\b/);
    }
    // Exercise bilingual and incomplete reference fields without changing the stored poses.
    await page.route("**/api/library",async route=>{
      const response=await route.fetch(),data=await response.json();
      Object.assign(data.poses[0],{sceneNote:"玻璃溫室，窗光",scenePrompt:"a glass greenhouse, window light",
        outfit:"青綠色棉質外套",outfitPrompt:"a teal cotton jacket",
        subjectPrompt:"female, aged 26-35, Middle Eastern, fair skin, short copper hair"});
      Object.assign(data.poses[1],{sceneNote:"山中茶屋，暖光",outfit:"白色亞麻襯衫"});
      Object.assign(data.poses[2],{scenePrompt:"a garden terrace",outfitPrompt:"a red summer dress"});
      Object.assign(data.poses[4],{category:"坐姿",prompt:"kneeling, shins folded back beneath the thighs, torso leaning to the left of the frame, arms spread apart to either side, look at the camera",
        outfitPrompt:"a blue dress",scenePrompt:"indoor hotel room, natural light, eye-level, warm tones"});
      Object.assign(data.poses[5],{category:"半身",name:"半身＋上身前俯",tags:["直視鏡頭","微笑"],
        prompt:"Clothing and setting: single, young adult female; a green dress; outdoor park",
        description:"服裝與場景　單人，年輕成年女性；綠洋裝；公園",outfitPrompt:"a blue swimsuit",
        scenePrompt:"a sunny beach"});
      Object.assign(data.poses[6],{category:"斜倚",name:"斜倚＋雙手靠攏",tags:["雙手靠攏","直視鏡頭","平靜"],
        prompt:"Single, young adult woman, 24 years old, Japanese, light makeup; cotton blouse; on a beach, natural light, eye level, cool tone",
        description:"單人，年輕成年女性，24歲，日本人，淡妝；棉襯衫；戶外海灘，自然光，平視，冷調",
        outfitPrompt:"a cotton shirt",scenePrompt:"outdoor beach, natural light, eye-level, cool tones"});
      Object.assign(data.poses[7],{outfitPrompt:"a sweater",scenePrompt:"a balcony",prompt:"She leans against a railing; her hands gently touch the top rail; she smiles."});
      Object.assign(data.poses[8],{category:"躺姿",name:"側躺枕臂",tags:["側躺","枕臂","地面"],
        prompt:"Lying on one side, head positioned on the left side of the frame, resting the head on the arm below, elbow bent, forearm pulled toward the head, slight tilt of the head, looking directly at the camera. Dark curly hair in a ponytail, light makeup; red cotton dress; outdoor park, natural light, eye level, warm",
        description:"側躺，手臂枕在頭下。深棕色捲髮馬尾，淡妝；紅色棉洋裝；戶外公園，自然光，平視，溫暖",
        outfitPrompt:"a yellow shirt",scenePrompt:"outdoor park, natural light, eye-level, warm tones"});
      Object.assign(data.poses[9],{category:"俯臥",name:"俯臥回眸",tags:["俯臥","床上","回眸"],
        prompt:"Lie prone with the head on the right of the frame and hips resting on the surface. Extend both legs toward frame left with one knee slightly bent and the ankles loosely crossed. Bend the near elbow and rest the forearm forward on the surface, fingers relaxed.",
        outfitPrompt:"a cotton shirt",scenePrompt:"indoor bedroom, natural light, eye-level, warm tones"});
      await route.fulfill({response,json:data});
    },{times:1});
    await go("http://127.0.0.1:"+port+"/");
    await wait(".tile");
    assert.equal(await page.innerText("#all"),"知識圖庫");
    assert.equal(await page.innerText("#heading"),"知識圖庫");
    assert.equal(await page.locator("#libraryTabs [role=tab]").count(),3);
    assert.ok(await page.isVisible("#poseLibrary"));
    assert.ok(!await page.isVisible("#character"));
    assert.ok(!await page.isVisible("#roleLibrary"));
    // The heroine prompt block is checked in its own section below; keep the
    // format tests on the built-in subject.
    await page.waitForSelector("#charUsePrompt",{state:"attached"});
    await page.evaluate(()=>{const b=document.querySelector("#charUsePrompt");b.checked=false;b.dispatchEvent(new Event("change"))});
    await page.waitForFunction(()=>document.querySelector("#charPromptPreview").textContent.includes("不會寫入"));
    assert.match(await page.innerText("#sceneStatus"),/不含場景/);
    assert.equal(await page.inputValue("#scene"),"original");
    assert.equal(await page.isChecked("#usePoseScene"),false);
    assert.doesNotMatch(await currentPrompt(),/greenhouse/);
    assert.match(await page.innerText("#poseScenePreview"),/玻璃溫室/);
    assert.equal(await page.isChecked("#usePoseOutfit"),false);
    assert.match(await page.innerText("#poseOutfitPreview"),/青綠色棉質外套/);
    await page.selectOption("#wear","custom");await page.fill("#custom","a blue scarf");
    await page.check("#usePoseOutfit");
    assert.equal(await page.inputValue("#wear"),"pose");
    assert.equal(await page.isVisible("#custom"),false);
    assert.match(await currentPrompt(),/wearing a teal cotton jacket/);
    assert.doesNotMatch(await currentPrompt(),/blue scarf|copper hair|greenhouse/);
    await page.uncheck("#usePoseOutfit");
    assert.equal(await page.inputValue("#wear"),"custom");
    assert.equal(await page.inputValue("#custom"),"a blue scarf");
    assert.match(await currentPrompt(),/blue scarf/);
    await page.selectOption("#wear","pose");
    assert.equal(await page.isChecked("#usePoseOutfit"),true);
    await page.selectOption("#scene","custom");await page.fill("#customScene","custom location");
    await page.check("#usePoseScene");
    assert.equal(await page.inputValue("#scene"),"pose");
    assert.equal(await page.isChecked("#preserve"),false);
    assert.equal(await page.isVisible("#customScene"),false);
    assert.equal(await page.isDisabled("#photoAngle"),true);
    await page.setViewportSize({width:390,height:844});
    await page.locator("#poseSceneChoice").evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await shot("pose-scene");
    await page.setViewportSize({width:1440,height:940});
    for(const mode of ["turbo","natural","multi"]){
      await page.selectOption("#promptMode",mode);
      const text=await currentPrompt();
      assert.equal(text.split(single).length,2);
      assert.match(text,/bent knees/);
      assert.equal(text.split("a glass greenhouse, window light").length,2);
      assert.equal(text.split("a teal cotton jacket").length,2);
      assert.doesNotMatch(text,/blue scarf|青綠色|copper hair|original outfit/);
      assert.doesNotMatch(text,/original setting|custom location|玻璃溫室|match the original photograph|framing of image 1/);
    }
    await page.selectOption("#promptMode","compact");
    assert.match(await currentPrompt(),/a glass greenhouse.*She kneels.*one palm on the floor.*back of a chair/);
    assert.match(await currentPrompt(),/wearing a teal cotton jacket.*a glass greenhouse, window light/);
    await page.locator(".tile").nth(4).click();
    const shortSample="Photorealistic full-body photograph of a single 24-year-old Japanese woman with fair luminous skin, wearing a blue dress. "+
      "The setting is an elegant hotel room with a made bed and bedside lamps, soft natural window light, warm tones. "+
      "Leave room around the subject to show the surroundings. "+
      "She is kneeling on both knees on a soft carpet, her lower legs folded naturally behind her. "+
      "She gently leans her upper body to the left, extending both arms slightly outward for balance, looking directly at the camera. "+
      "Centered composition, entire figure visible, realistic skin texture, eye-level photography, 50mm f/2.8.";
    assert.equal(await currentPrompt(),shortSample);
    await page.locator(".tile").nth(5).click();
    await page.selectOption("#photoFrame","three-quarter length shot");
    assert.ok(await page.isVisible("#motionNotice"));
    const portrait=await currentPrompt();
    assert.match(portrait,/She is leaning slightly forward, looking directly at the camera with a soft smile/);
    assert.match(portrait,/top of her head.*above her knees.*entire head visible.*space above her hair/);
    assert.equal(portrait.split("a sunny beach").length,2);
    assert.equal(portrait.split("a blue swimsuit").length,2);
    for(const mode of ["turbo","natural","multi","compact"]){
      await page.selectOption("#promptMode",mode);
      assert.doesNotMatch(await currentPrompt(),/Clothing and setting|young adult female|green dress|outdoor park|服裝與場景/i);
      assert.match(await currentPrompt(),/leaning slightly forward/i);
    }
    await page.check("#legacyPrompt");
    assert.match(await currentPrompt(),/Target pose: leaning slightly forward/);
    await page.uncheck("#legacyPrompt");
    await click("#detail");
    await click("#save");
    await wait("#toast:has-text('動作欄只有外貌')");
    assert.ok(await page.isVisible("#editor"));
    await click("#editor .close");
    await page.selectOption("#photoFrame","auto");
    await page.locator(".tile").nth(6).click();
    await page.waitForSelector("#motionNotice:visible");
    assert.match(await page.innerText("#motionNotice"),/名稱與標籤/);
    for(const mode of ["turbo","natural","multi","compact"]){
      await page.selectOption("#promptMode",mode);
      const text=await currentPrompt();
      assert.match(text,/leaning slightly to one side, holding both hands together, looking directly at the camera/i);
      for(const word of ["Japanese","24","cotton shirt","beach","cool tones"])assert.equal(text.split(word).length,2,mode+" "+word+": "+text);
      assert.doesNotMatch(text,/cotton blouse|light makeup|年輕成年女性|on a beach|source photo/);
    }
    await page.locator(".tile").nth(7).click();
    assert.equal(await page.isVisible("#motionNotice"),false);
    assert.match(await currentPrompt(),/She leans against a railing; her hands gently touch the top rail; she smiles/);
    await page.locator(".tile").nth(8).click();
    assert.match(await page.innerText("#frameHint"),/16:9.*3:2/);
    assert.match(await page.innerText("#motionNotice"),/已略過/);
    for(const mode of ["turbo","natural","multi","compact"]){
      await page.selectOption("#promptMode",mode);
      const text=await currentPrompt();
      assert.match(text,/head to toes.*both feet/i);
      assert.match(text,/head on the left and both legs extending naturally to the right.*bent lower arm/i);
      assert.ok(text.indexOf("both feet")<text.indexOf("bent lower arm"));
      assert.equal(text.toLowerCase().split("outdoor park").length,2);
      assert.doesNotMatch(text,/red cotton dress|makeup|ponytail|reclining portrait/);
      if(mode!=="multi"){
        assert.match(text,/35mm f\/2.8/);
        assert.match(text,/outdoor park.*green grass beneath her.*leafy trees.*winding path.*head to toes/i);
        for(const term of ["natural light,","eye-level","warm tones"])assert.equal(text.split(term).length,2);
      }else assert.doesNotMatch(text,/green grass|leafy trees/);
      if(mode==="turbo")assert.match(text,/^wide full-body shot, an outdoor park/);
      if(mode==="compact")assert.match(text,/wide horizontal full-body photograph.*camera is far enough back/);
    }
    const parkPrompt=await currentPrompt();
    await page.locator(".tile").nth(9).click();
    for(const mode of ["turbo","natural","compact"]){
      await page.selectOption("#promptMode",mode);
      const text=await currentPrompt();
      assert.match(text,/bedroom.*sheets.*pillows.*headboard.*curtained window.*head to toes.*both feet/i);
      assert.match(text,/prone on the bed.*head on the right.*hips resting on the sheets/i);
      assert.match(text,/both legs toward frame left.*ankles loosely crossed.*forearm forward on the sheets/i);
      assert.doesNotMatch(text,/the surface|green grass|winding path/);
      assert.equal(text.split("bedroom").length,2);
    }
    await page.selectOption("#scene","beach");
    assert.match(await currentPrompt(),/sandy beach.*prone with the head/);
    assert.doesNotMatch(await currentPrompt(),/bedroom|on the bed|on the sheets/);
    await page.selectOption("#scene","custom");
    await page.check("#usePoseScene");
    await page.locator(".tile").nth(8).click();
    assert.equal(await currentPrompt(),parkPrompt);
    await page.selectOption("#scene","beach");
    assert.match(await currentPrompt(),/sandy beach.*ocean waves.*head to toes/);
    assert.doesNotMatch(await currentPrompt(),/outdoor park|green grass|leafy trees/);
    await page.selectOption("#scene","original");
    assert.doesNotMatch(await currentPrompt(),/sandy beach|outdoor park|green grass|leafy trees/);
    await page.selectOption("#scene","custom");
    await page.fill("#customScene","outdoor park, natural light, eye-level, warm tones");
    assert.match(await currentPrompt(),/outdoor park.*head to toes/i);
    assert.doesNotMatch(await currentPrompt(),/green grass|leafy trees/);
    await page.fill("#customScene","custom location");
    await page.check("#usePoseScene");
    assert.equal(await currentPrompt(),parkPrompt);
    await click("#advanced > summary");await click("#photoSettings > summary");
    await page.selectOption("#photoLens","85mm f/1.8");
    await page.fill("#extra","Both knees bent, ankles crossed.");
    assert.match(await currentPrompt(),/85mm f\/1.8.*Both knees bent, ankles crossed/);
    assert.doesNotMatch(await currentPrompt(),/35mm|both legs extending/);
    await page.fill("#extra","");
    await page.selectOption("#photoLens","auto");
    await click("#photoSettings > summary");await click("#advanced > summary");
    await page.selectOption("#photoFrame","half-body shot");
    assert.doesNotMatch(await currentPrompt(),/both legs extending|both feet/);
    assert.match(await currentPrompt(),/outdoor park.*leafy trees.*lying on one side/i);
    assert.match(await page.innerText("#sceneStatus"),/建議布景/);
    assert.doesNotMatch(await page.innerText("#frameHint"),/16:9/);
    await page.selectOption("#photoFrame","auto");
    // A translated caption and a selected expression describe a single pose.
    const station=await page.evaluate(async()=>{
      const {buildPrompt,subjectMotion}=await import("/static/prompts.js");
      const {heroineBlocks,stripExpression}=await import("/static/heroine.js");
      const {options}=await (await fetch("/api/characters")).json();
      const camera={style:"photorealistic editorial portrait",texture:"realistic skin texture",lens:"auto",frame:"auto"};
      const pose={category:"倚牆",prompt:"Woman leaning against a wall with her back to the side, holding a black small bag, looking at the camera, with a faint smile on her face."};
      const settings={age:"18-21",hair:"twinTails",hairColor:"ashBlonde",makeup:"smoky"};
      const make=(mode,expression)=>buildPrompt({mode,pose,camera,setting:"tiled wall, train car, platform edge safety line, natural light, side view",poseScene:true,
        heroine:heroineBlocks({...settings,expression},options),outfit:"a blue dress"});
      return {
        modes:["turbo","compact","natural","multi"].map(mode=>make(mode,"overShoulder")),
        original:make("turbo","pose"),raw:pose.prompt,
        middle:stripExpression(subjectMotion("A woman sits by a window, looking straight ahead with a calm expression, left hand resting on her knee.")),
        first:stripExpression("Look straight into the lens with a playful smile, lifting a ribbon with one hand."),
        clause:stripExpression(subjectMotion("Lying on her side, the woman leans on a pillow and smiles, holding a book.")),
        end:stripExpression("Tilt the head slightly and look directly at the camera with a soft, subtle smile.")
      };
    });
    for(const text of station.modes){
      assert.equal(text.match(/\bwoman\b/gi)?.length,1,text);
      assert.equal(text.match(/\bsmile\b/gi)?.length,1,text);
      assert.match(text,/ash blonde hair tied in pigtails/);
      assert.match(text,/leaning sideways against a wall, holding a black small bag/i);
      assert.match(text,/looking back over her shoulder at the camera with a slight smile/i);
      assert.match(text,/train car, platform edge safety line/);
      assert.doesNotMatch(text,/twin tails|looking at the camera|faint smile|back to the side|[,;]\s*[,;.]/i);
    }
    assert.match(station.modes[0],/solo, 1 adult woman, 20 years old, Japanese, fresh youthful look/);
    assert.match(station.modes[0],/three-quarter length shot/);
    assert.match(station.modes[1],/She is looking back over her shoulder/);
    assert.match(station.original,/looking at the camera, with a faint smile on her face/);
    assert.match(station.raw,/^Woman leaning/);
    assert.equal(station.middle,"sitting by a window, left hand resting on her knee.");
    assert.equal(station.first,"lifting a ribbon with one hand.");
    assert.equal(station.clause,"Lying on her side, leaning on a pillow, holding a book.");
    assert.equal(station.end,"Tilt the head slightly.");
    // Exercise each category and ensure a specific reference scene survives exactly once.
    const {results,plain:genericStudio}=await page.evaluate(async()=>{
      const {buildPrompt}=await import("/static/prompts.js");
      const camera={style:"photorealistic editorial portrait",texture:"realistic skin texture",lens:"auto",frame:"auto"};
      const pose={name:"蜷坐",tags:["蜷坐"],description:"坐在木地板上",prompt:"Sit on the floor with both knees drawn close to the chest."};
      const results=[];
      for(const category of ["站姿","彎腰","坐姿","斜倚","倚牆","跪姿","躺姿","蹲姿","半身","特寫","其他"]){
        for(const mode of ["turbo","compact","natural"]){
          const base={mode,camera,pose:{...pose,category},poseScene:true};
          results.push(buildPrompt({...base,setting:"a dark wooden floor, a white table, wood paneling"}));
        }
      }
      return {results,plain:buildPrompt({mode:"turbo",camera,pose:{...pose,category:"坐姿"},poseScene:true,setting:"indoor photo studio, warm light, eye-level, warm tones"})};
    });
    assert.equal(results.length,33);
    for(const text of results){
      assert.equal(text.split("white table").length,2);
      assert.match(text,/wooden floor, a white table, wood paneling[\s\S]*on the wooden floor/i);
    }
    assert.match(genericStudio,/wooden floor.*wall paneling.*side table.*on the wooden floor/);
    await page.locator(".tile").nth(4).click();
    assert.equal(await page.isVisible("#motionNotice"),false);
    assert.equal(await currentPrompt(),shortSample);
    await page.uncheck("#usePoseScene");
    assert.match(await currentPrompt(),/custom location/);
    assert.doesNotMatch(await currentPrompt(),/carpet|hotel room|window light|eye-level/);
    await page.check("#usePoseScene");
    await page.locator(".tile").first().click();
    await click("#advanced > summary");await page.check("#useLook");
    assert.match(await currentPrompt(),/a single 24-year-old Japanese woman with fair skin, short copper hair/);
    assert.doesNotMatch(await currentPrompt(),/female|26-35|Middle Eastern/);
    for(const mode of ["turbo","natural","multi"]){
      await page.selectOption("#promptMode",mode);
      checkSubject(await currentPrompt());
      assert.match(await currentPrompt(),/fair skin, short copper hair/);
    }
    await page.check("#legacyPrompt");
    checkSubject(await currentPrompt());
    await page.uncheck("#useLook");await click("#advanced > summary");
    assert.match(await currentPrompt(),/Replace the setting of image 1.*greenhouse/);
    assert.match(await currentPrompt(),/Dress the person in a teal cotton jacket/);
    assert.doesNotMatch(await currentPrompt(),/Keep the exact setting|outfit, or setting|original outfit/);
    await page.uncheck("#legacyPrompt");
    await click("#advanced > summary");await page.uncheck("#useRef");
    assert.match(await currentPrompt(),/greenhouse/);
    assert.doesNotMatch(await currentPrompt(),/image 2/);
    assert.match(await currentPrompt(),/teal cotton jacket/);
    await page.selectOption("#wear","cloth");await page.setInputFiles("#clothFile","assets/8.jpg");
    assert.equal(await page.isChecked("#usePoseOutfit"),false);
    assert.match(await currentPrompt(),/outfit from image 2/);
    await page.check("#usePoseOutfit");
    assert.equal(await page.isVisible("#clothBlock"),false);
    await page.selectOption("#promptMode","compact");
    await click("#useExample");await wait("#targetPreview");
    await download("#bundle","outfit-text.zip");
    const kit=execFileSync("python",["-X","utf8","-c",
      "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.namelist()==['1-person.jpg','prompt.txt']; sys.stdout.buffer.write(z.read('prompt.txt'))",
      work+"/outfit-text.zip"],{encoding:"utf8",windowsHide:true});
    assert.equal(kit.trim().replaceAll("\r\n","\n"),await currentPrompt());
    assert.match(kit,/a single 24-year-old Japanese woman.*teal cotton jacket.*greenhouse.*original photo/);
    assert.doesNotMatch(kit,/Negative prompt|duplicate face|image [123]/);
    await click("#settings");await page.fill("#key","local-browser-test");await click("#prefSave");
    await click("#generate");await wait("#confirmGen[open]");
    assert.equal(await page.locator("#uploads figure").count(),1);
    assert.match(await page.innerText("#confirmMode"),/Krea 2 Turbo 精簡模式/);
    await click("#send");await wait("#result[open]");await click("#result .close");
    await page.selectOption("#promptMode","multi");
    await page.uncheck("#usePoseOutfit");
    assert.ok(await page.isVisible("#clothPreview"));
    assert.match(await currentPrompt(),/outfit from image 2/);
    await page.selectOption("#wear","custom");await page.check("#usePoseOutfit");
    await page.uncheck("#usePoseScene");
    assert.equal(await page.inputValue("#scene"),"custom");
    assert.equal(await page.inputValue("#customScene"),"custom location");
    assert.match(await currentPrompt(),/custom location/);
    await page.selectOption("#scene","pose");
    assert.equal(await page.isChecked("#usePoseScene"),true);
    await page.check("#preserve");
    assert.equal(await page.isChecked("#usePoseScene"),false);
    assert.doesNotMatch(await currentPrompt(),/greenhouse/);
    await page.check("#usePoseScene");await page.selectOption("#scene","beach");
    assert.equal(await page.isChecked("#usePoseScene"),false);
    await page.check("#usePoseScene");
    await page.locator(".tile").nth(1).click();
    assert.match(await currentPrompt(),/山中茶屋，暖光/);
    assert.match(await currentPrompt(),/白色亞麻襯衫/);
    assert.doesNotMatch(await currentPrompt(),/teal cotton jacket/);
    assert.doesNotMatch(await currentPrompt(),/greenhouse|sandy beach/);
    await page.locator(".tile").nth(2).click();
    assert.match(await currentPrompt(),/garden terrace/);
    assert.match(await page.innerText("#poseScenePreview"),/garden terrace/);
    assert.match(await page.innerText("#poseOutfitPreview"),/a red summer dress/);
    assert.match(await currentPrompt(),/a red summer dress/);
    await page.locator(".tile").nth(3).click();
    assert.equal(await page.isDisabled("#usePoseOutfit"),true);
    assert.equal(await page.isChecked("#usePoseOutfit"),false);
    assert.match(await currentPrompt(),/blue scarf/);
    assert.doesNotMatch(await currentPrompt(),/red summer dress/);
    assert.equal(await page.isDisabled("#usePoseScene"),true);
    assert.equal(await page.isChecked("#usePoseScene"),false);
    assert.equal(await page.inputValue("#scene"),"beach");
    assert.match(await currentPrompt(),/sandy beach/);
    assert.doesNotMatch(await currentPrompt(),/garden terrace/);
    await page.locator(".tile").first().click();
    await page.check("#usePoseOutfit");await page.selectOption("#wearCat","dress");
    assert.equal(await page.isChecked("#usePoseOutfit"),false);
    await page.check("#usePoseOutfit");await page.check("#usePoseScene");await click("#reset");
    assert.equal(await page.isChecked("#usePoseOutfit"),false);
    assert.equal(await page.isChecked("#usePoseScene"),false);
    assert.equal(await page.inputValue("#scene"),"original");
    await page.reload({waitUntil:"networkidle"});
    assert.equal(await page.inputValue("#scene"),"original");
    assert.equal(await page.locator("#scene optgroup").count(),6);
    assert.equal(await page.locator("#scene optgroup option").count(),30);
    assert.equal(await page.inputValue("#promptMode"),"turbo");
    assert.equal(await page.locator("#promptMode option").count(),4);
    assert.equal(await page.innerText('#promptMode option[value="compact"]'),"Krea 2 Turbo 精簡模式");
    assert.ok(await page.isChecked("#singleSubject"));
    assert.equal(await page.inputValue("#photoFrame"),"auto");
    assert.equal(await page.isDisabled("#photoFrame"),false);
    const defaultNegative=await page.inputValue("#negativePrompt");
    const negatives=defaultNegative.split(", ");
    assert.equal(new Set(negatives).size,negatives.length);
    for(const term of ["minor","childlike body","extra fingers","malformed hands","cropped head",
        "3d render","airbrushed skin","exposed genitals","duplicate people","multiple people",
        "extra arms","extra hands","detached hands","fused hands","duplicate face","oversized face","double exposure","collage","inset portrait","overlapping portraits"]){
      assert.ok(negatives.includes(term),term);
    }
    const turbo=await currentPrompt();
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{
      writeText:async value=>{window.copiedText=value}
    }}));
    // Single-field tools must receive the plain prompt even with the full set of exclusions enabled.
    assert.equal(await page.isVisible("#advanced #prompt"),false);
    assert.ok(await page.isVisible("#copyPositive"));
    assert.ok(await page.isVisible("#copyHint"));
    await click("#copyPositive");
    const plain=await page.evaluate(()=>window.copiedText);
    assert.equal(plain,turbo);
    assert.doesNotMatch(plain,/positive prompt:|negative prompt:|two women|foreground face|collage/i);
    assert.match(await page.innerText("#toast"),/已複製正向/);
    const turboIntro="photorealistic, ultra detailed, realistic skin texture, 8k, (photorealistic:1.30), (raw photo:1.20), (natural lighting:1.10), solo, 1 adult woman";
    checkSubject(turbo);
    assert.equal(turbo.split(single).length,2);
    assert.match(turbo,/full-body shot, entire pose in frame, bent knees/);
    assert.doesNotMatch(turbo,/skin pores:|waist-up|lighting and framing/);
    await page.uncheck("#singleSubject");
    assert.ok(!(await currentPrompt()).includes(single));
    assert.doesNotMatch(await page.inputValue("#negativePrompt"),/double exposure|oversized face/);
    assert.match(await page.inputValue("#negativePrompt"),/bad anatomy/);
    await page.check("#singleSubject");
    assert.equal(await currentPrompt(),turbo);
    assert.equal(await page.inputValue("#negativePrompt"),defaultNegative);
    for(const [title,expected] of [
      ["側躺倚桌",/^wide full-body shot.*head to toes.*both feet.*knees loosely bent.*35mm/],
      ["晾衣互動",/full-body shot.*head to feet/],
      ["咬布條特寫",/close-up portrait.*eyes in sharp focus.*85mm/],
      ["舉手遮陽",/waist-up portrait, entire head visible, both shoulders visible.*85mm/]
    ]){
      await click(".tile:has-text('"+title+"')");
      assert.match(await currentPrompt(),expected);
    }
    await page.selectOption("#photoFrame","full-body shot");
    await click(".tile:has-text('咬布條特寫')");
    assert.match(await currentPrompt(),/full-body shot.*50mm/);
    assert.doesNotMatch(await currentPrompt(),/close-up portrait|waist-up portrait/);
    await page.selectOption("#photoFrame","");
    assert.doesNotMatch(await currentPrompt(),/source photo|original outfit|original setting/);
    await click("#useExample");await wait("#targetPreview");
    assert.match(await currentPrompt(),/source photo.*original outfit.*lighting and framing/);
    await click("#targetPreview .icon");
    assert.doesNotMatch(await currentPrompt(),/full-body shot|close-up portrait/);
    await page.selectOption("#photoFrame","auto");
    await click(".tile:has-text('跪姿倚靠椅背')");
    assert.equal(await currentPrompt(),turbo);
    assert.ok(turbo.startsWith(turboIntro+", young adult woman, 24 years old, Japanese, fair and luminous skin, "));
    assert.match(turbo,/50mm f\/2.8/);
    assert.doesNotMatch(turbo,/source photo|original outfit|original setting|wearing false/);
    assert.doesNotMatch(turbo,/image [123]|\n|watermark/);
    await page.locator("#studio").evaluate(e=>e.scrollTop=e.scrollHeight);
    await shot("modes");
    await page.selectOption("#promptMode","compact");
    const compact=await currentPrompt();
    assert.match(compact,/^Photorealistic full-body photograph of a single 24-year-old Japanese woman/);
    assert.match(compact,/Centered composition, entire figure visible, unobstructed foreground, realistic skin texture, 50mm f\/2.8\.$/);
    assert.doesNotMatch(compact,/original|source|photo:|8k|solo|single subject|image \d|two women|extra face|negative prompt/i);
    assert.ok(compact.length<turbo.length);
    assert.match(await page.innerText("#modeHint"),/複製正向/);
    await click("#copyPositive");
    assert.equal(await page.evaluate(()=>window.copiedText),compact);
    await page.uncheck("#singleSubject");
    assert.match(await currentPrompt(),/of a 24-year-old Japanese woman/);
    await page.check("#singleSubject");
    await page.selectOption("#photoFrame","half-body shot");
    assert.match(await currentPrompt(),/waist-up photograph.*both shoulders.*85mm f\/1.8/);
    await page.selectOption("#photoFrame","auto");
    await click("#useExample");await wait("#targetPreview");
    assert.match(await currentPrompt(),/her original outfit.*face and hairstyle match the original photo.*original setting and lighting/);
    await click("#targetPreview .icon");
    assert.equal(await currentPrompt(),compact);
    await click("#advanced > summary");
    assert.ok(await page.isVisible("#photoSettings"));
    await click("#photoSettings > summary");
    await page.selectOption("#skinTexture","realistic skin texture with visible pores");
    assert.match(await currentPrompt(),/with visible pores/);
    assert.doesNotMatch(await currentPrompt(),/skin pores:/);
    await page.selectOption("#skinTexture","realistic skin texture");
    await click("#photoSettings > summary");
    await page.fill("#extra","Soft highlights.");
    assert.ok((await currentPrompt()).endsWith("Soft highlights."));
    await page.fill("#extra","");
    await page.fill("#prompt",compact+" Custom edit.");
    await page.check("#legacyPrompt");
    assert.match(await currentPrompt(),/^Edit image 1/);
    await page.uncheck("#legacyPrompt");
    assert.equal(await currentPrompt(),compact+" Custom edit.");
    await click("#advanced > summary");
    await page.setViewportSize({width:390,height:844});
    await page.locator("#promptMode").evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await shot("compact");
    await page.setViewportSize({width:1440,height:940});
    await page.selectOption("#promptMode","turbo");
    assert.equal(await currentPrompt(),turbo);
    await page.selectOption("#promptMode","compact");
    assert.equal(await currentPrompt(),compact+" Custom edit.");
    await page.selectOption("#promptMode","natural");
    const natural=await currentPrompt();
    checkSubject(natural);
    assert.ok(natural.startsWith(person+", "+single+"\n\n"));
    assert.match(natural,/including the bent knees/);
    assert.match(natural,/This is a photorealistic editorial portrait\. They kneel /);
    assert.doesNotMatch(natural,/original photograph|source photograph|They wear/);
    await click("#useExample");await wait("#targetPreview");
    assert.match(await currentPrompt(),/face and hairstyle match the source photograph\. They wear .+\. They kneel /);
    await click("#targetPreview .icon");
    assert.equal(await currentPrompt(),natural);
    assert.doesNotMatch(natural,/image [123]|Target pose|photorealistic:1.30/);
    await click("#advanced > summary");
    assert.equal(await page.isChecked("#useLook"),false);
    assert.equal(await page.isVisible("#subjectHint"),true);
    await page.check("#useLook");
    assert.equal(await currentPrompt(),natural);
    await page.uncheck("#useLook");
    await page.fill("#prompt",natural+" My draft.");
    await page.check("#legacyPrompt");
    assert.equal(await page.isDisabled("#promptMode"),true);
    assert.equal(await page.isVisible("#composition"),false);
    assert.doesNotMatch(await currentPrompt(),/single continuous photograph|full-body shot/);
    assert.doesNotMatch(await page.inputValue("#negativePrompt"),/multiple faces|double exposure/);
    assert.equal(await page.isVisible("#negativePrompt"),true);
    const legacy=await currentPrompt();
    assert.match(legacy,/^Edit image 1 into one natural photograph/);
    assert.match(legacy,/Keep the exact setting/);
    assert.doesNotMatch(legacy,/photorealistic:1.30|aged 22-26|24 years old/);
    assert.equal(await page.isVisible("#subjectHint"),false);
    assert.match(legacy,/Use image 2 only for the pose and gesture/);
    assert.match(legacy,/Keep the original outfit, including details and accessories\./);
    await page.uncheck("#legacyPrompt");
    assert.equal(await page.inputValue("#promptMode"),"natural");
    assert.equal(await currentPrompt(),natural+" My draft.");
    await page.selectOption("#promptMode","turbo");
    assert.equal(await currentPrompt(),turbo);
    await click("#photoSettings > summary");
    assert.equal(await page.isDisabled("#photoAngle"),true);
    assert.equal(await page.isDisabled("#photoLight"),true);
    await page.selectOption("#skinTexture","realistic skin texture with visible pores");
    assert.equal((await currentPrompt()).split("(skin pores:1.15)").length,2);
    await page.selectOption("#promptMode","natural");
    assert.match(await currentPrompt(),/visible pores/);
    assert.doesNotMatch(await currentPrompt(),/skin pores:1.15/);
    await page.selectOption("#promptMode","turbo");
    await page.selectOption("#skinTexture","realistic skin texture");
    assert.doesNotMatch(await currentPrompt(),/skin pores:1.15/);
    await page.selectOption("#photoLens","85mm f/1.8");
    assert.match(await currentPrompt(),/85mm f\/1\.8/);
    await page.selectOption("#scene","beach");
    assert.equal(await page.isChecked("#preserve"),false);
    assert.match(await page.inputValue("#prompt"),/sandy beach/);
    assert.doesNotMatch(await page.inputValue("#prompt"),/Keep the exact setting/);
    assert.equal(await page.isDisabled("#photoLight"),true);
    await page.selectOption("#photoFrame","half-body shot");
    await page.selectOption("#photoAngle","eye-level view");
    assert.match(await currentPrompt(),/waist-up portrait.*eye-level view/);
    await page.check("#preserve");
    assert.match(await currentPrompt(),/waist-up portrait/);
    assert.doesNotMatch(await currentPrompt(),/lighting and framing|eye-level view/);
    assert.equal(await page.inputValue("#photoFrame"),"half-body shot");
    assert.equal(await page.inputValue("#scene"),"original");
    assert.doesNotMatch(await page.inputValue("#prompt"),/sandy beach/);
    await page.uncheck("#preserve");
    assert.equal(await page.inputValue("#scene"),"free");
    assert.equal(await page.inputValue("#photoFrame"),"half-body shot");
    assert.doesNotMatch(await page.inputValue("#prompt"),/Keep the exact setting|Replace the setting/);
    await page.selectOption("#photoLight","soft window light");
    assert.match(await currentPrompt(),/soft window light/);
    await page.locator("#photoSettings").scrollIntoViewIfNeeded();await shot("photo-settings");
    await page.selectOption("#scene","custom");await wait("#customScene");
    await click("#copy");await wait("#toast:has-text('請先填寫自訂場景描述')");
    await page.fill("#customScene","海邊的木屋");
    const checkCopy=async()=>{
      const positive=await currentPrompt(),negative=await page.inputValue("#negativePrompt");
      await click("#copy");
      assert.equal(await page.evaluate(()=>window.copiedText),
        "Positive prompt:\n"+positive+"\n\nNegative prompt:\n"+negative);
      assert.match(await page.innerText("#toast"),/已複製正負兩段/);
      assert.equal(await currentPrompt(),positive);
    };
    assert.match(await currentPrompt(),/海邊的木屋/);
    await checkCopy();
    await click("#copyNegative");
    assert.equal(await page.evaluate(()=>window.copiedText),defaultNegative);
    assert.match(await page.innerText("#toast"),/已複製負向/);
    const customText=await currentPrompt()+"\npersonal edits";
    await page.fill("#prompt",customText);
    await page.uncheck("#singleSubject");
    await page.fill("#negativePrompt","negative copy test\nsecond line, collage");
    await page.check("#singleSubject");
    assert.equal((await page.inputValue("#negativePrompt")).split("collage").length,2);
    await page.uncheck("#singleSubject");
    assert.equal(await page.inputValue("#negativePrompt"),"negative copy test\nsecond line, collage");
    await page.check("#singleSubject");
    assert.equal(await currentPrompt(),customText);
    await page.fill("#negativePrompt","negative copy test\nsecond line");
    await checkCopy();
    await click("#copyPositive");
    assert.equal(await page.evaluate(()=>window.copiedText),customText);
    await click("#copyNegative");
    assert.equal(await page.evaluate(()=>window.copiedText),"negative copy test\nsecond line");
    assert.doesNotMatch(await currentPrompt(),/negative copy test/);
    await page.selectOption("#promptMode","natural");
    await click("#advanced > summary");await checkCopy();await click("#advanced > summary");
    await page.selectOption("#promptMode","multi");
    assert.equal(await page.isVisible("#photoSettings"),false);
    assert.equal(await page.isVisible("#negativeBlock"),true);
    await checkCopy();
    assert.match(await currentPrompt(),/海邊的木屋/);
    assert.ok((await currentPrompt()).includes(person));
    assert.doesNotMatch(await currentPrompt(),/photorealistic:1.30/);
    assert.doesNotMatch(await currentPrompt(),/85mm|soft window light/);
    await page.check("#legacyPrompt");
    await checkCopy();
    await page.uncheck("#legacyPrompt");
    assert.equal(await page.inputValue("#negativePrompt"),"negative copy test\nsecond line");
    await page.check("#legacyPrompt");
    await click("#copyPositive");
    assert.equal(await page.evaluate(()=>window.copiedText),await currentPrompt());
    await click("#reset");
    assert.equal(await page.inputValue("#promptMode"),"turbo");
    assert.equal(await page.isChecked("#legacyPrompt"),false);
    assert.ok(await page.isChecked("#singleSubject"));
    assert.equal(await page.inputValue("#photoFrame"),"auto");
    assert.equal(await currentPrompt(),turbo);
    assert.equal(await page.inputValue("#negativePrompt"),defaultNegative);
    assert.equal(await page.inputValue("#scene"),"original");
    assert.equal(await page.inputValue("#customScene"),"");
    assert.equal(await page.isVisible("#customScene"),false);
    await click("#settings");
    assert.equal(await page.inputValue("#mode"),"@dual");
    assert.equal(await page.isVisible("#modelRow"),false);
    await click("#prefs .close");
    await shot("desktop");
    assert.equal(await page.locator(".card").count(),10);
    await page.setViewportSize({width:390,height:844});await shot("mobile");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await click("#chips button:has-text('倚牆')");
    await wait("#empty");await click("#all");
    await click("#chips button:has-text('斜倚')");
    await wait("#empty");await click("#all");
    await click("#chips button:has-text('蹲姿')");
    await wait("#empty");await click("#all");
    await click("#chips button:has-text('躺姿')");
    assert.equal(await page.locator(".card").count(),1);
    await click("#styleFilters button:has-text('枕臂')");await wait("#empty");
    await click("#styleFilters button:has-text('側躺')");
    await click(".tile");await click("#detail");
    assert.equal(await page.inputValue("select[name='category']"),"躺姿");
    await click("#poseTags button:has-text('枕臂')");
    assert.match(await page.inputValue("input[name='tags']"),/枕臂.*側躺/);
    await click("#poseTags button:has-text('半躺')");
    assert.match(await page.inputValue("input[name='tags']"),/半躺/);
    await click("#cancel");
    for(const term of ["躺姿","臥姿","側躺","側臥"]){
      await page.fill("#query",term);
      assert.equal(await page.locator(".card").count(),1);
    }
    await click("#all");
    await click("#chips button:has-text('彎腰')");
    await wait("#empty");await click("#all");
    await click(".tile");await click("#mobile");await page.waitForTimeout(650);await shot("narrow");
    await click("#advanced > summary");await click("#photoSettings > summary");
    await page.locator("#photoSettings").scrollIntoViewIfNeeded();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await shot("mobile-settings");await click("#advanced > summary");
    await page.setViewportSize({width:1280,height:780});await page.evaluate(()=>window.scrollTo(0,0));
    await click("#detail");await click("#bones");await shot("detail");
    await click("#cancel");await click(".heart");await wait(".heart.on");await click("#favs");
    assert.equal(await page.locator(".card").count(),1);
    await click("#all");
    await click("#add");
    assert.equal(await page.innerText("#editTitle"),"新增姿勢");
    await click("#pickPoseRole");await wait("#poseRoleLibrary");
    await page.fill("#poseRoleQuery","日系");await click("#poseRoleCards .primary");
    assert.match(await page.innerText("#poseRoleStatus"),/日系清新/);
    await page.setInputFiles("#batchFile",["static/example.png","assets/6.jpg"]);
    await wait("#save:not(:disabled)");await shot("batch");
    assert.match(await page.innerText("#poseRoleStatus"),/日系清新/);
    await click("#editPoseRole");await wait("#poseRoleEditor");
    await page.fill("#poseRoleName","短髮角色");
    await click('#poseRoleFields [data-key="hair"] [data-value="bob"]');
    await click("#applyPoseRole");
    assert.match(await page.innerText("#poseRoleStatus"),/短髮角色/);
    assert.equal(await page.innerText("#currentRole"),"未套用");
    await wait("#evidence");
    await click("#evidence summary");
    assert.match(await page.innerText("#evidence"),/手拿噴霧瓶/);
    assert.equal(await page.locator("#queue button").count(),2);
    assert.ok((await page.locator("textarea[name='description']").inputValue()).length);
    // Translate drafts without loading a real vision model or changing the user's library.
    const translations={"雙手叉腰":"both hands on hips","黑色長髮":"long black hair","白襯衫":"white shirt",
      "咖啡廳":"cafe","坐在椅子上":"sitting on a chair","室內窗光":"indoor window light"};
    const calls=[];
    let release;
    const delayed=new Promise(resolve=>{release=resolve});
    let failOnce=true;
    await page.route("**/api/translate",async route=>{
      const {field,text}=route.request().postDataJSON();
      calls.push([field,text]);
      if(text==="坐在椅子上")await delayed;
      if(text==="室內窗光"&&failOnce){
        failOnce=false;
        return route.fulfill({status:503,json:{error:"翻譯逾時"}});
      }
      await route.fulfill({json:{english:translations[text]}});
    });
    const field=name=>page.locator('#editForm [name="'+name+'"]');
    assert.ok(await page.isChecked("#autoTranslate"));
    const picks=page.locator("#visualChoices input");
    const previous=await Promise.all(["name","category","description","prompt","tags"].map(k=>field(k).inputValue()));
    assert.equal(await picks.count(),2);
    await picks.nth(0).check();
    assert.equal(await field("name").inputValue(),"坐姿＋直視鏡頭");
    assert.equal(await field("category").inputValue(),"坐姿");
    await picks.nth(1).check();
    assert.equal(await picks.nth(0).isChecked(),false);
    assert.equal(await field("name").inputValue(),"半身＋直視鏡頭");
    assert.equal(await field("category").inputValue(),"半身");
    assert.deepEqual(await Promise.all(["description","prompt","tags"].map(k=>field(k).inputValue())),previous.slice(2));
    await click("#queue button:nth-child(2)");
    assert.equal(await page.isVisible("#visualSuggestions"),false);
    await click("#queue button:nth-child(1)");
    assert.ok(await picks.nth(1).isChecked());
    await picks.nth(1).uncheck();
    assert.deepEqual(await Promise.all(["name","category"].map(k=>field(k).inputValue())),previous.slice(0,2));
    await picks.nth(1).check();
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.locator("#editor").evaluate(e=>e.scrollWidth<=e.clientWidth));
    await click("#editPoseRole");
    assert.equal(await page.inputValue("#poseRoleName"),"短髮角色");
    assert.ok(await page.locator("#poseRoleDialog").evaluate(e=>e.scrollWidth<=e.clientWidth));
    await page.fill("#poseRoleName","取消草稿");await shot("pose-role-narrow");
    await page.keyboard.press("Escape");
    assert.match(await page.innerText("#poseRoleStatus"),/短髮角色/);
    await click("#newCategory");await page.fill("#categoryName","全部");
    await click("#categoryForm .primary");assert.ok(await page.isVisible("#categoryDialog"));
    await page.fill("#categoryName","  窗邊回眸  ");await click("#categoryForm .primary");
    assert.equal(await page.isVisible("#categoryDialog"),false);
    await page.setViewportSize({width:1280,height:780});
    assert.equal(await field("category").inputValue(),"窗邊回眸");
    assert.ok(!await picks.nth(1).isChecked());
    await field("name").fill("窗邊回眸＋微笑");
    await picks.nth(0).check();await picks.nth(0).uncheck();
    assert.equal(await field("name").inputValue(),"窗邊回眸＋微笑");
    assert.equal(await field("category").inputValue(),"窗邊回眸");
    await click("#newCategory");await page.fill("#categoryName","窗邊回眸");await click("#categoryForm .primary");
    assert.equal(await field("category").locator("option[value='窗邊回眸']").count(),1);
    assert.equal(await field("subject").inputValue(),"單人，年輕成年女性，24歲，日本人，白皙透光，長髮");
    assert.equal(await field("subjectPrompt").inputValue(),person+", long hair");
    await field("description").fill("雙手");
    await field("description").fill("雙手叉腰");
    await field("subject").fill("黑色長髮");
    await field("outfit").fill("白襯衫");
    await field("sceneNote").fill("咖啡廳");
    assert.ok(await page.isDisabled("#save"));
    await click("#queue button:nth-child(2)");
    await wait("#save:not(:disabled)");
    assert.equal(await field("prompt").inputValue(),"");
    await click("#queue button:nth-child(1)");
    assert.equal(calls.length,4);
    for(const [name,value] of Object.entries({prompt:"both hands on hips",subjectPrompt:"long black hair",
        outfitPrompt:"white shirt",scenePrompt:"cafe"}))assert.equal(await field(name).inputValue(),value);
    const started=page.waitForRequest(r=>r.url().endsWith("/api/translate"));
    await field("description").fill("坐在椅子上");await started;
    await field("prompt").fill("seated on a chair, custom");
    release();
    await field("sceneNote").fill("室內窗光");
    await wait(".promptHead .error");
    assert.equal(await field("scenePrompt").inputValue(),"cafe");
    await click("#save");assert.ok(await page.isVisible("#editor"));
    await click(".promptHead button:visible");await wait("#save:not(:disabled)");
    assert.equal(await field("scenePrompt").inputValue(),"indoor window light");
    assert.equal(await field("prompt").inputValue(),"seated on a chair, custom");
    await field("outfit").fill("");await wait("#save:not(:disabled)");
    assert.equal(await field("outfitPrompt").inputValue(),"");
    await page.uncheck("#autoTranslate");
    await field("subject").fill("深色長髮");
    assert.ok(await page.isEnabled("#save"));
    await page.check("#autoTranslate");
    await page.fill("input[name='name']","測試姿勢");await click("#save");await wait(".tile:has-text('測試姿勢')");
    assert.equal(await page.locator(".card").count(),11);
    await click("#chips button:has-text('窗邊回眸')");
    await page.reload({waitUntil:"networkidle"});
    assert.equal(await page.locator("#chips .active").innerText(),"窗邊回眸");
    assert.equal(await page.locator(".card").count(),1);
    await click(".tile:has-text('測試姿勢')");
    assert.match(await page.innerText("#poseRolePreview"),/短髮角色/);
    assert.ok(!await page.isChecked("#usePoseRole"));
    await page.check("#usePoseRole");
    assert.match(await currentPrompt(),/in a short bob cut/);
    assert.ok(await page.isDisabled("#useLook"));
    await page.uncheck("#usePoseRole");
    assert.equal(await page.innerText("#currentRole"),"未套用");
    await page.check("#usePoseScene");
    assert.match(await currentPrompt(),/indoor window light/);
    assert.doesNotMatch(await currentPrompt(),/long black hair/);
    await click("#advanced > summary");await page.check("#useLook");
    assert.match(await currentPrompt(),/indoor window light/);
    assert.ok((await currentPrompt()).includes(person+", long black hair"));
    await page.uncheck("#useLook");await click("#advanced > summary");
    await click("#detail");
    assert.equal(await page.innerText("#editTitle"),"編輯姿勢");
    await click("#editPoseRole");
    assert.equal(await page.inputValue("#poseRoleName"),"短髮角色");
    assert.equal(await page.locator('#poseRoleFields [data-key="hair"] .current').getAttribute("data-value"),"bob");
    await page.fill("#poseRoleName","更新後的角色");await click("#applyPoseRole");
    assert.equal(await field("category").inputValue(),"窗邊回眸");
    assert.equal(await page.locator("#poseNames option[value='測試姿勢']").count(),1);
    assert.equal(await field("prompt").inputValue(),"seated on a chair, custom");
    assert.equal(await field("subjectPrompt").inputValue(),"long black hair");
    assert.equal(await field("scenePrompt").inputValue(),"indoor window light");
    await field("description").fill("雙手叉腰");await wait("#save:not(:disabled)");
    assert.equal(await field("prompt").inputValue(),"both hands on hips");
    await click("#reanalyze");await wait("#reanalyze:has-text('還原辨識前內容')");
    await wait("#evidence");
    await picks.nth(1).check();
    assert.equal(await field("category").inputValue(),"半身");
    await click("#reanalyze");
    assert.equal(await field("category").inputValue(),"窗邊回眸");
    assert.equal(await page.isVisible("#evidence"),false);
    assert.equal(await page.inputValue("input[name='name']"),"測試姿勢");
    await click("#reanalyze");await wait("#reanalyze:has-text('還原辨識前內容')");
    await picks.nth(1).check();
    await field("outfitPrompt").fill("a white linen shirt");
    await click("#save");await wait(".tile:has-text('半身＋直視鏡頭')");
    assert.equal(await page.isChecked("#usePoseScene"),false);
    assert.doesNotMatch(await currentPrompt(),/indoor window light/);
    await click(".tile:has-text('半身＋直視鏡頭')");
    assert.match(await page.innerText("#poseRolePreview"),/更新後的角色/);
    await click("#detail");await click("#clearPoseRole");await click("#save");
    await page.waitForSelector("#editor",{state:"hidden"});
    await page.waitForSelector("#poseRoleChoice",{state:"hidden"});
    await click("#advanced > summary");await page.check("#useLook");
    assert.ok((await currentPrompt()).includes(person+", long hair"));
    checkSubject(await currentPrompt());
    assert.doesNotMatch(await currentPrompt(),/white linen shirt/);
    await page.check("#usePoseOutfit");
    assert.equal((await currentPrompt()).match(/Japanese/g).length,1);
    assert.match(await currentPrompt(),/long hair.*wearing a white linen shirt.*85mm/);
    assert.doesNotMatch(await currentPrompt(),/original outfit|unchanged facial features/);
    await page.selectOption("#wear","custom");
    await page.fill("#custom","a blue jacket");
    assert.match(await currentPrompt(),/wearing a blue jacket/);
    assert.doesNotMatch(await currentPrompt(),/white linen shirt/);
    await page.selectOption("#promptMode","multi");
    assert.doesNotMatch(await currentPrompt(),/white linen shirt|original outfit|Keep the outfit/);
    await click("#reset");
    await click("#detail");
    assert.equal(await field("name").inputValue(),"半身＋直視鏡頭");
    assert.equal(await field("category").inputValue(),"半身");
    assert.equal(await page.isVisible("#visualSuggestions"),false);
    await field("name").fill("測試姿勢");
    await page.fill("input[name='tags']","");
    await page.selectOption("select[name='category']","躺姿");
    await click("#poseTags button:has-text('俯臥')");
    await click("#poseTags button:has-text('前臂支撐')");
    assert.match(await page.inputValue("input[name='tags']"),/前臂支撐.*俯臥/);
    await page.fill("input[name='tags']","俯躺、前臂支撐");
    await click("#save");await wait(".tile:has-text('俯躺')");
    await click("#chips button:has-text('躺姿')");
    await click("#styleFilters button:has-text('俯臥')");
    for(const term of ["俯臥","俯躺","趴臥","趴躺","俯臥 前臂支撐"]){
      await page.fill("#query",term);
      assert.equal(await page.locator(".card").count(),1);
    }
    await go("http://127.0.0.1:"+port+"/?category=躺姿&style=俯躺");
    assert.equal(await page.locator("#styleFilters [aria-pressed=true]").innerText(),"俯臥");
    assert.equal(await page.locator("#chosen strong").innerText(),"測試姿勢");
    await click("#all");await click("#detail");
    await page.fill("input[name='tags']","");
    await page.selectOption("select[name='category']","坐姿");
    await click("#poseTags button:has-text('椅坐')");
    await click("#poseTags button:has-text('托腮')");
    await click("#poseTags button:has-text('蜷坐')");
    assert.doesNotMatch(await page.inputValue("input[name='tags']"),/椅坐/);
    await click("#save");await wait(".tile:has-text('蜷坐')");
    await click("#chips button:has-text('坐姿')");
    await click("#styleFilters button:has-text('盤腿坐')");await wait("#empty");
    await click("#styleFilters button:has-text('蜷坐')");
    assert.equal(new URL(page.url()).searchParams.get("style"),"蜷坐");
    await page.fill("#query","抱膝坐 托腮");
    assert.equal(await page.locator(".card").count(),1);
    await click("#all");
    assert.equal(await page.locator(".card").count(),11);
    assert.equal(await page.locator("#styleFilters").isVisible(),false);
    assert.equal(new URL(page.url()).search,"");
    await go("http://127.0.0.1:"+port+"/?category=坐姿&style=蜷坐");
    assert.equal(await page.locator("#styleFilters [aria-pressed=true]").innerText(),"蜷坐");
    assert.equal(await page.locator("#chosen strong").innerText(),"測試姿勢");
    await click("#all");await click("#detail");
    await page.selectOption("select[name='category']","跪姿");
    await click("#poseTags button:has-text('俯身跪')");
    await click("#poseTags button:has-text('前臂支撐')");
    await click("#save");await wait(".tile:has-text('前臂支撐')");
    await click("#chips button:has-text('跪姿')");
    await click("#styleFilters button:has-text('俯身跪')");
    assert.equal(await page.locator(".card").count(),1);
    await page.fill("#query","彎腰");await wait("#empty");
    await page.fill("#query","跪姿俯身 肘撐");
    assert.equal(await page.locator(".card").count(),1);
    await click("#styleFilters button:has-text('前臂支撐')");
    await page.reload({waitUntil:"networkidle"});
    assert.equal(await page.locator("#styleFilters [aria-pressed=true]").innerText(),"前臂支撐");
    assert.equal(await page.locator("#chosen strong").innerText(),"測試姿勢");
    await click("#all");await click("#detail");
    await page.selectOption("select[name='category']","蹲姿");
    await click("#poseTags button:has-text('低蹲')");
    await click("#save");await wait(".tile:has-text('低蹲')");
    await click("#chips button:has-text('蹲姿')");
    for(const term of ["蹲姿","下蹲","蹲下","低蹲"]){
      await page.fill("#query",term);
      assert.equal(await page.locator(".card").count(),1);
    }
    await click("#all");await click("#detail");
    await page.selectOption("select[name='category']","斜倚");
    await click("#poseTags button:has-text('枕手')");
    await click("#save");await wait(".tile:has-text('枕手')");
    await click("#chips button:has-text('斜倚')");
    for(const term of ["斜倚","斜靠","側倚","側靠","倚靠","枕手"]){
      await page.fill("#query",term);
      assert.equal(await page.locator(".card").count(),1);
    }
    await click("#all");await click("#detail");
    await page.selectOption("select[name='category']","倚牆");
    await click("#poseTags button:has-text('探頭')");
    await click("#save");await wait(".tile:has-text('探頭')");
    await click("#chips button:has-text('倚牆')");
    for(const term of ["倚牆","靠牆","扶牆","倚墙","探頭"]){
      await page.fill("#query",term);
      assert.equal(await page.locator(".card").count(),1);
    }
    await click("#all");await click("#detail");
    await page.selectOption("select[name='category']","彎腰");
    await click("#poseTags button:has-text('扶物')");
    await page.fill("input[name='name']","測試二");await click("#save");await wait(".tile:has-text('測試二')");
    await page.reload({waitUntil:"networkidle"});
    await page.fill("#query","俯身 扶物");assert.equal(await page.locator(".card").count(),1);
    await page.fill("#query","測試二");assert.equal(await page.locator(".card").count(),1);
    await click("#manage");await download("#legacy","legacy.json");
    assert.equal(JSON.parse(fs.readFileSync(work+"/legacy.json")).pose.length,1);
    await download("#data a","backup.zip");await click("#data .close");
    await click("#detail");page.once("dialog",d=>d.accept());await click("#remove");await wait("#empty");await click("#manage");
    await page.setInputFiles("#restoreFile",work+"/backup.zip");await wait("#restoreStatus:has-text('新增 1')");await click("#data .close");
    await page.selectOption("#scene","cafe");
    await click("#example");
    await page.locator("#comparison img").evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
    await shot("example");await click("#try");
    await wait("#targetPreview");
    assert.equal(await page.inputValue("#scene"),"original");
    assert.match(await page.inputValue("#prompt"),/powder-blue/);
    await page.selectOption("#scene","beach");
    await download("#bundle","kit.zip");
    const packed=execFileSync("python",["-X","utf8","-c",
      "import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read('prompt.txt'))",
      work+"/kit.zip"],{encoding:"utf8",windowsHide:true});
    assert.equal(packed.trim(),await currentPrompt());
    assert.ok(packed.startsWith("a sandy beach"));
    assert.ok(packed.includes(turboIntro));
    assert.ok(packed.includes(person));
    assert.ok(packed.includes(single));
    assert.doesNotMatch(packed,/skin pores:|oversized face|double exposure/);
    assert.doesNotMatch(packed,/watermark|image [123]/);
    await page.selectOption("#promptMode","compact");
    await page.selectOption("#wear","cloth");await page.setInputFiles("#clothFile","assets/8.jpg");
    assert.match(await currentPrompt(),/wearing the outfit in the clothing reference.*sandy beach/);
    assert.doesNotMatch(await currentPrompt(),/powder-blue|original setting|image 3/);
    await page.selectOption("#promptMode","multi");
    assert.match(await currentPrompt(),/image 2 only for the pose[\s\S]*outfit from image 3/);
    await click("#advanced > summary");await page.uncheck("#useRef");
    assert.match(await currentPrompt(),/outfit from image 2/);
    assert.doesNotMatch(await currentPrompt(),/image 3|image 2 only for the pose/);
    await page.check("#useRef");
    await page.check("#legacyPrompt");assert.match(await currentPrompt(),/Edit image 1[\s\S]*outfit from image 3/);
    await page.uncheck("#legacyPrompt");
    await click("#settings");await page.fill("#key","local-browser-test");await click("#prefSave");
    await click("#generate");await wait("#confirmGen[open]");
    assert.match(await page.innerText("#confirmScene"),/海灘/);
    assert.match(await page.innerText("#confirmMode"),/FLUX 3.1 多圖編輯模式/);
    assert.equal(await page.locator("#uploads figure").count(),3);
    await click("#send");await wait("#viewResult");await wait("#result[open]");
    assert.match(await page.innerText("#caption"),/海灘/);
    assert.equal(await page.locator("#comparison figure").count(),3);
    await click("#result .close");
    // All three views share one library. Changing views must not clear the studio or pose filters.
    await page.fill("#query","跪姿");
    const chosen = await page.innerText("#chosen");
    await click("#rolesTab");await wait("#roleCards .roleCard");
    assert.equal(await page.innerText("#roleCount"),"1");
    assert.equal(await page.isVisible("#poseLibrary"),false);
    await page.fill("#roleQuery","不符合");
    await wait("#clearRoleQuery");await click("#clearRoleQuery");
    await click("#roleManage");await wait("#data[open]");await click("#data .close");
    await click("#newRole");await wait("#character");
    assert.equal(await page.inputValue("#charSelect"),"");
    assert.equal(await page.isVisible("#roleLibrary"),false);
    await click("#poseTab");
    assert.equal(await page.inputValue("#query"),"跪姿");
    assert.equal(await page.innerText("#chosen"),chosen);
    await click("#characterOpen");await wait("#character");
    // 3D mannequin: it must render, and dragging must rotate it.
    await page.waitForSelector("#character canvas.figCanvas");
    assert.equal(await page.locator("#character .figurePlaceholder").count(),0);
    const fig = page.locator("#character canvas.figCanvas");
    const still = async()=>{await page.waitForTimeout(300);await fig.screenshot();return fig.screenshot()};
    const before = await still();
    const cbox = await fig.boundingBox();
    await page.mouse.move(cbox.x+cbox.width/2, cbox.y+cbox.height/2); await page.mouse.down();
    await page.mouse.move(cbox.x+cbox.width/2+80, cbox.y+cbox.height/2, {steps:5}); await page.mouse.up();
    assert.ok(!before.equals(await still()), "3D 剪影拖曳後應旋轉");
    await click('#character [data-key="hair"] .thumb[data-value="bob"]');
    await page.selectOption('#character [data-key="bust"] select',"f");
    await click('#character [data-key="expression"] .thumb[data-value="laugh"]');
    await click("#character >> text=儲存角色");
    await page.fill("#charNameInput","測試女主角");
    await click("#charNameForm button[type=submit]");
    await page.waitForFunction(()=>document.querySelector("#charSelect").selectedOptions[0].textContent==="測試女主角");
    await page.locator("#character").screenshot({path:work+"/characters.png"});
    await click("#rolesTab");
    assert.equal(await page.innerText("#roleCount"),"2");
    await page.fill("#roleQuery","測試 鮑伯");
    assert.equal(await page.locator(".roleCard").count(),1);
    await click(".applyRole");
    assert.match(await page.innerText("#currentRole"),/測試女主角/);
    await click(".roleCard .pair button:first-child");
    assert.equal(await page.isChecked("#charUsePrompt"),true);
    await page.uncheck("#charUsePrompt");
    await page.reload({waitUntil:"networkidle"});
    assert.equal(await page.$eval("#charSelect",s=>s.selectedOptions[0].textContent),"測試女主角");
    assert.equal(await page.$eval('#character [data-key="bust"] select',s=>s.value),"f");
    assert.match(await page.innerText("#character .charSummary"),/鮑伯短髮・深棕.*F 罩杯以上/);
    assert.ok(await page.isVisible("#characterOpen"));
    assert.equal(await page.isVisible("#character"),false);
    // Heroine → image prompt in every mode, switching back to the pose view each time.
    const heroineSet=async fn=>{
      await click("#characterTab");await wait("#character");
      await fn();
      await click("#poseTab");await wait("#poseLibrary");
    };
    await page.setInputFiles("#targetFile","assets/2.jpg");await wait("#targetPreview");
    await page.locator(".tile:has-text('跪姿倚靠椅背')").click();
    await page.selectOption("#scene","original");
    const byMode=async mode=>{await page.selectOption("#promptMode",mode);return currentPrompt()};
    await heroineSet(()=>page.check("#charUsePrompt"));
    let heroPrompt=await byMode("turbo");
    assert.match(heroPrompt,/solo, 1 adult woman, 24 years old, Japanese, single subject/);
    assert.match(heroPrompt,/dark brown hair in a short bob cut, natural light makeup with soft rosy cheeks, tall slender, 170cm, long legs, slim waist, very large F-cup breasts, soft smooth body, fair luminous skin/);
    assert.match(heroPrompt,/unchanged facial features from the source photo/);
    assert.equal(heroPrompt.match(/\bwoman\b/gi).length,1);
    assert.match(heroPrompt,/turning the head over the shoulder, laughing openly/);
    assert.doesNotMatch(heroPrompt,/looking at the camera|24-year-old/);
    assert.equal(heroPrompt.match(/\b24 years old\b/g).length,1);
    heroPrompt=await byMode("compact");
    assert.match(heroPrompt,/^Photorealistic .* of a single 24-year-old Japanese woman, /);
    assert.match(heroPrompt,/She has dark brown hair in a short bob cut\. She wears natural light makeup/);
    assert.match(heroPrompt,/Her face matches the original photo\./);
    heroPrompt=await byMode("natural");
    assert.match(heroPrompt,/^solo, 1 adult woman, 24 years old, Japanese, single subject/);
    assert.match(heroPrompt,/Her facial features match the source photograph\..*Her figure is tall slender, 170cm, long legs, slim waist, very large F-cup breasts, soft smooth body\. She has fair luminous skin\..*She wears natural light makeup.*She is laughing openly\./);
    heroPrompt=await byMode("multi");
    assert.match(heroPrompt,/^Create one realistic photograph of the adult in image 1\. Keep the face\.\nAppearance: solo, 1 adult woman, 24 years old, Japanese, .*dark brown hair in a short bob cut/);
    assert.match(heroPrompt,/\nExpression: laughing openly\.\n/);
    assert.doesNotMatch(heroPrompt,/Pose: [^\n]*looking at the camera/);
    await page.check("#legacyPrompt");heroPrompt=await currentPrompt();await page.uncheck("#legacyPrompt");
    assert.match(heroPrompt,/Preserve facial identity\.\n/);
    assert.match(heroPrompt,/Change only the pose, outfit and hairstyle/);
    assert.match(heroPrompt,/Heroine look: dark brown hair in a short bob cut.*\nExpression: laughing openly\.\n/);
    // "沿用參考姿勢表情" leaves the pose wording alone
    await heroineSet(()=>click('#character [data-key="expression"] .thumb[data-value="pose"]'));
    heroPrompt=await byMode("multi");
    assert.doesNotMatch(heroPrompt,/Expression:/);
    assert.match(heroPrompt,/Turn the head over the shoulder to look into the camera/);
    await heroineSet(()=>click('#character [data-key="expression"] .thumb[data-value="laugh"]'));
    // scope "只髮型、髮色、妝容、表情" leaves skin and figure to the source photo
    await heroineSet(()=>page.selectOption("#charScope","look"));
    assert.doesNotMatch(await byMode("turbo"),/F-cup breasts|fair luminous skin/);
    await heroineSet(()=>page.selectOption("#charScope","all"));
    // private options apply only to NSFW outfits and lift the genital exclusion
    assert.match(await page.inputValue("#negativePrompt"),/exposed genitals/);
    await page.selectOption("#wearCat","nsfw");
    await page.selectOption("#wear",{label:"只穿蕾絲內褲"});
    heroPrompt=await byMode("turbo");
    assert.match(heroPrompt,/wearing topless, wearing only black lace panties, small, soft pink nipples, a natural triangle-shaped patch of pubic hair/);
    assert.match(heroPrompt,/consenting adult over 18/);
    assert.doesNotMatch(await page.inputValue("#negativePrompt"),/exposed genitals/);
    await page.selectOption("#wearCat","all");
    assert.match(await page.inputValue("#wear"),/^Keep the original outfit/);
    assert.match(await page.inputValue("#negativePrompt"),/exposed genitals/);
    assert.doesNotMatch(await byMode("turbo"),/nipples|consenting adult/);
    // the generate confirmation names the heroine
    await click("#settings");await page.fill("#key","local-browser-test");await click("#prefSave");
    await click("#generate");await wait("#confirmGen[open]");
    assert.match(await page.innerText("#confirmHeroine"),/測試女主角/);
    await page.keyboard.press("Escape");
    await heroineSet(()=>page.uncheck("#charUsePrompt"));
    assert.match(await byMode("turbo"),/solo, 1 adult woman, young adult woman, 24 years old, Japanese/);
    await heroineSet(()=>page.check("#charUsePrompt"));
    // Hand and leg options in the pose editor replace only their own clauses.
    await heroineSet(()=>page.uncheck("#charUsePrompt"));
    const seed={description:"雙膝跪地，小腿向後收。身體前傾，一手撐地，另一手輕搭椅背。頭部轉向鏡頭，視線越過肩側。",
      prompt:"Kneel on both knees with the shins folded back. Lean forward in three-quarter profile, brace one palm on the floor and rest the other hand on the back of a chair. Turn the head over the shoulder to look into the camera."};
    const editorPose=async()=>{await click("#detail");await wait("#editor[open]")};
    const editorFields=()=>page.evaluate(()=>({description:document.querySelector('[name=description]').value,prompt:document.querySelector('[name=prompt]').value}));
    const storedPose=()=>page.evaluate(async()=>{const r=await (await fetch("/api/library")).json();return r.poses.find(p=>p.name==="跪姿倚靠椅背")});
    await editorPose();
    assert.deepEqual(await editorFields(),seed);
    await click("#limbs > summary");
    assert.equal(await page.isVisible("#limbRestore"),false);
    assert.match(await page.innerText("#limbNote"),/沿用原圖動作/);
    await page.selectOption("#limb-hands-left",{label:"撫摸鎖骨"});
    let limbPrompt=(await editorFields()).prompt;
    assert.match(limbPrompt,/^Kneel on both knees with the shins folded back\./);
    assert.match(limbPrompt,/Lean forward in three-quarter profile\./);
    assert.doesNotMatch(limbPrompt,/palm on the floor|back of a chair/);
    assert.match(limbPrompt,/Lightly touching her left collarbone with her fingertips\.$/);
    let limbZh=(await editorFields()).description;
    assert.doesNotMatch(limbZh,/一手撐地|另一手/);
    assert.match(limbZh,/頭部轉向鏡頭，視線越過肩側。左手指尖輕撫左側鎖骨。$/);
    // Only the hand clauses go; the kneeling legs stay as photographed.
    assert.match(await page.innerText("#limbNote"),/已移除 2 段.*請確認另一邊/);
    assert.equal(await page.isVisible("#limbRestore"),true);
    // 雙手 sets and locks both sides; picking one side again unlocks them.
    await page.selectOption("#limb-hands-both",{label:"交叉抱胸"});
    assert.equal(await page.isDisabled("#limb-hands-left"),true);
    limbPrompt=(await editorFields()).prompt;
    assert.doesNotMatch(limbPrompt,/collarbone/);
    assert.match(limbPrompt,/Crossing her arms over her chest\.$/);
    await page.selectOption("#limb-legs-left",{label:"單膝曲起"});
    assert.match((await editorFields()).prompt,/Bending her left knee with her left foot flat on the surface\.$/);
    assert.match((await editorFields()).description,/左膝，左腳踩在面上。$/);
    // 半身 cannot show the legs: options are disabled and the choice is dropped.
    await page.selectOption("#editCategory",{label:"半身"});
    await page.waitForFunction(()=>!document.querySelector("#limbNote").textContent.includes("單膝"));
    assert.equal(await page.isVisible("#limbLegsHint"),true);
    assert.equal(await page.locator("#limb-legs-left option:not([disabled])").count(),1);
    assert.doesNotMatch((await editorFields()).prompt,/Bending her left knee/);
    await page.selectOption("#editCategory",{label:"跪姿"});
    assert.equal(await page.isVisible("#limbLegsHint"),false);
    await page.selectOption("#limb-legs-left",{label:"單膝曲起"});
    await click("#save");
    await page.waitForFunction(()=>!document.querySelector("#editor").open);
    let saved=await storedPose();
    assert.deepEqual(saved.limbs.hands,{left:"arms-crossed",right:"arms-crossed"});
    assert.equal(saved.limbs.legs.left,"knee-bend");
    assert.deepEqual(saved.limbs.original,seed);
    assert.match(saved.prompt,/Crossing her arms over her chest\. Bending her left knee/);
    // A chosen leg position switches the automatic framing to the full body.
    await page.waitForFunction(()=>document.querySelector("#photoFrame").options[0].text==="自動 · 全身");
    await page.selectOption("#promptMode","turbo");
    assert.match(await currentPrompt(),/Bending her left knee with her left foot flat on the surface/);
    await page.fill("#query","撫摸鎖骨");
    assert.equal(await page.locator("#count").innerText(),"0");
    await page.fill("#query","交叉抱胸");
    assert.equal(await page.locator("#count").innerText(),"1");
    await page.fill("#query","");
    // Reopening shows the stored choices; 還原原圖動作 returns the photo's own pose.
    await editorPose();
    assert.equal(await page.inputValue("#limb-hands-both"),"arms-crossed");
    assert.equal(await page.inputValue("#limb-legs-left"),"knee-bend");
    assert.match(await page.innerText("#limbNote"),/已套用：雙手 交叉抱胸、左腿 單膝曲起/);
    await click("#limbRestore");
    assert.deepEqual(await editorFields(),seed);
    assert.match(await page.innerText("#limbNote"),/已還原原圖動作/);
    assert.equal(await page.isVisible("#limbRestore"),false);
    await click("#save");
    await page.waitForFunction(()=>!document.querySelector("#editor").open);
    saved=await storedPose();
    assert.equal(saved.limbs,undefined);
    assert.deepEqual({description:saved.description,prompt:saved.prompt},seed);
    await page.waitForFunction(()=>document.querySelector("#photoFrame").options[0].text==="自動 · 屈膝全身");
    await heroineSet(()=>page.check("#charUsePrompt"));
    await click("#manage");await wait("#data[open]");
    await download("#charExport","characters.json");
    await page.setInputFiles("#charImportFile",work+"/characters.json");
    await page.waitForFunction(()=>document.querySelector("#charImportStatus").textContent.includes("位"));
    assert.match(await page.evaluate(()=>document.querySelector("#charImportStatus").textContent),/新增 0 位，更新 0 位，略過 2 位/);
    await page.click("#data .close");
    await page.setViewportSize({width:390,height:844});
    await click("#characterTab");await wait("#character");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await click('#character [data-key="hair"] .thumb[data-value="bun"]');
    const actionBox=await page.locator("#character .charActions").boundingBox();
    assert.ok(actionBox.y>=0 && actionBox.y+actionBox.height<=844);
    await shot("role-edit-mobile");
    await click("#rolesTab");await wait("#roleCards");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    await shot("role-library");
    page.once("dialog",d=>d.dismiss());
    await click(".applyRole");
    await click("#characterTab");
    assert.match(await page.innerText(".charSummary"),/丸子頭/);
    await click("#character .charActions button:has-text('更新')");
    await page.waitForFunction(()=>document.querySelector(".charStatus").textContent==="");
    await click("#rolesTab");await page.fill("#roleQuery","丸子頭");
    await wait(".roleCard.selected");
    assert.equal(await page.locator(".roleCard").count(),1);
    await click(".roleCard .pair button:first-child");
    page.once("dialog",d=>d.accept());
    await click("#character .charActions .danger");
    await page.waitForFunction(()=>document.querySelector("#roleCount").textContent==="1");
    await click("#rolesTab");await wait(".roleCard.selected");
    await click("#favs");
    assert.equal(await page.isVisible("#libraryTabs"),false);
    assert.ok(await page.isVisible("#poseLibrary"));
    await click("#all");await wait("#libraryTabs");
    await page.locator("#poseTab").press("ArrowRight");
    await wait("#character");
    await page.locator("#characterTab").press("End");
    await wait("#roleLibrary");
    await page.setViewportSize({width:1440,height:940});
    await shot("role-desktop");
    await click("#characterTab");await wait("#character canvas");
    await shot("role-edit-desktop");
    // Both photos are valid drafts. An explicit library copy survives cancelling the batch.
    await click("#poseTab");await click("#add");
    let draftIndex=0;
    await page.route("**/api/analyze",route=>route.fulfill({json:{
      id:"mock-"+(++draftIndex),points:[],
      draft:{name:"批次",category:"站姿",tags:[],description:"站立",prompt:"standing",note:""}
    }}),{times:2});
    await click("#pickPoseRole");await click("#poseRoleCards .pair button:first-child");
    await page.fill("#poseRoleName","批次角色");await click("#applyPoseRole");
    await page.setInputFiles("#batchFile",["static/example.png","assets/6.jpg"]);
    await wait("#save:not(:disabled)");
    assert.match(await page.innerText("#poseRoleStatus"),/批次角色/);
    await click("#clearPoseRole");await click("#queue button:nth-child(2)");
    assert.match(await page.innerText("#poseRoleStatus"),/批次角色/);
    await click("#editPoseRole");await click("#saveRoleCopy");
    await page.fill("#charNameInput","測試副本");await click("#charNameForm button[type=submit]");
    await page.waitForFunction(()=>document.querySelector("#roleCount").textContent==="2");
    await click("#applyPoseRole");
    assert.match(await page.innerText("#poseRoleStatus"),/測試副本/);
    await click("#queue button:nth-child(1)");
    assert.equal(await page.isVisible("#clearPoseRole"),false);
    page.once("dialog",d=>d.accept());await click("#cancel");
    await click("#rolesTab");assert.match(await page.innerText("#roleCards"),/測試副本/);
    await go(require("node:url").pathToFileURL(path.resolve("krea2-prompt-generatorV0.5.html")).href);
    await page.setInputFiles("#cfile",work+"/legacy.json");
    await page.waitForFunction(()=>Array.from(document.querySelector("#pose").options).some(o=>o.text.includes("測試二")));
    assert.equal(errors.length,0);
    // Use a real row in the disposable test DB, so this also tests PUT validation.
    await go("http://127.0.0.1:"+port+"/");
    const fixture=await storedPose();
    const libraryUrl="http://127.0.0.1:"+port+"/api/library";
    const readFixture=async()=>(await (await page.request.get(libraryUrl)).json()).poses.find(p=>p.id===fixture.id);
    const openFixture=async name=>{
      await page.reload({waitUntil:"networkidle"});
      await page.locator(".tile").filter({hasText:name}).first().click();
    };
    const seedFixture=async fields=>{
      const res=await page.request.put("http://127.0.0.1:"+port+"/api/poses/"+fixture.id,{
        headers:{"X-Posefolio":"1"},data:{...fixture,...fields,limbs:undefined}
      });
      assert.ok(res.ok(),await res.text());
      await openFixture(fields.name);
    };
    for(const category of ["半身","特寫"]){
      const name=category==="半身"?"半身＋上身前俯":"特寫＋直視鏡頭";
      const original={description:"服裝與場景　單人，年輕成年女性；綠洋裝；公園",
        prompt:"Clothing and setting: single, young adult female; a green dress; outdoor park"};
      await seedFixture({...original,name,category,tags:["直視鏡頭","微笑"]});
      await editorPose();await click("#limbs > summary");
      for(const side of ["left","right","both"])assert.ok(await page.isDisabled("#limb-legs-"+side));
      await page.selectOption("#limb-hands-right",{label:"比 V"});
      await page.selectOption("#limb-hands-left",{label:"托腮"});
      const edited=await editorFields();
      assert.match(edited.description,/用左手托住下巴。右手在臉旁比出勝利手勢。/);
      assert.match(edited.prompt,/Resting her chin on her left palm\. Making a peace sign with her right hand near her face\./);
      assert.doesNotMatch(edited.prompt,/clothing|green dress|park/i);
      if(category==="半身")assert.match(edited.prompt,/leaning slightly forward/i);
      await click("#save");await page.waitForFunction(()=>!document.querySelector("#editor").open);
      const updated=await readFixture();
      assert.equal(updated.prompt,edited.prompt);
      assert.deepEqual(updated.limbs.original,original);
      assert.deepEqual(updated.limbs.hands,{left:"chin-palm",right:"peace"});
      assert.deepEqual(updated.limbs.legs,{left:null,right:null});
      await openFixture(name);
      assert.equal(await page.innerText("#photoFrame option:first-child"),"自動 · 半身");
      assert.match(await currentPrompt(),/her open left palm, elbow pointing down, while her right hand holds only the index and middle fingers/);
      await page.selectOption("#photoFrame","full-body shot");
      assert.match(await currentPrompt(),/her open left palm, elbow pointing down, while her right hand holds only the index and middle fingers.*elbow angled outward/);
      await editorPose();await click("#limbs > summary");
      assert.equal(await page.inputValue("#limb-hands-right"),"peace");
      assert.equal(await page.inputValue("#limb-hands-left"),"chin-palm");
      await click("#limbRestore");assert.deepEqual(await editorFields(),original);
      await click("#save");await page.waitForFunction(()=>!document.querySelector("#editor").open);
      const restored=await readFixture();
      assert.equal(restored.limbs,undefined);
      assert.equal(restored.prompt,original.prompt);
    }
    // Previously saved left-V / right-chin captions also get one coordinated gesture.
    const beachMotion="Standing upright, torso straight, head slightly tilted, looking directly at the camera, with a gentle smile. Making a peace sign with her left hand near her face. Resting her chin on her right palm.";
    await seedFixture({name:"海邊比 V 托腮",category:"站姿",tags:["歪頭"],prompt:beachMotion,
      description:"頭微歪，左手比 V，右手托腮。",scenePrompt:"beach, ocean, sky, natural light, front view"});
    await page.check("#usePoseScene");
    await page.selectOption("#photoFrame","auto");
    assert.equal(await page.innerText("#photoFrame option:first-child"),"自動 · 全身");
    const beachAuto=await byMode("turbo");
    assert.match(beachAuto,/full-body shot.*head to feet.*both bent arms.*50mm/);
    assert.match(await page.innerText("#frameHint"),/比 V 的手肘朝外.*托腮的手肘朝下/);
    const checkFrontHands=text=>{
      assert.equal(text.match(/index and middle fingers/g)?.length,1,text);
      assert.match(text,/open palm on the left side of the frame.*hand on the right side of the frame holds only the index and middle fingers up and apart/);
      assert.doesNotMatch(text,/peace sign|V sign|forearms apart|resting her chin|space around the hands/i);
    };
    await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{
      writeText:async text=>{window.copiedText=text}
    }}));
    await page.selectOption("#photoFrame","half-body shot");
    for(const mode of ["natural","compact","multi","turbo"]){
      const text=await byMode(mode);
      checkFrontHands(text);
      assert.match(text,/elbows in frame below shoulder level/);
      assert.match(text,/elbow pointing down/);
      assert.doesNotMatch(text,/full-body|long legs|170cm/i);
      assert.ok(await page.isVisible("#handSteps"));
    }
    const waist=await currentPrompt();
    assert.match(waist,/waist-up portrait.*85mm/);
    await click("#copyPositive");
    assert.equal(await page.evaluate(()=>window.copiedText),waist);
    await click("#advanced > summary");
    const draftHands=waist+", gentle sea breeze";
    await page.fill("#prompt",draftHands);
    await click("#handSteps > summary");
    await click("#copyHandBase");
    const firstPass=await page.evaluate(()=>window.copiedText);
    assert.equal(firstPass,draftHands.replace("holds only the index and middle fingers up and apart beside her temple, remaining fingers curled","forms a loose fist beside her temple"));
    assert.match(firstPass,/open palm on the left side.*hand on the right side of the frame forms a loose fist/);
    await click("#copyHandEdit");
    const secondPass=await page.evaluate(()=>window.copiedText);
    assert.match(secondPass,/only the masked fist.*index and middle fingers.*outside the mask/);
    assert.doesNotMatch(secondPass,/beach|portrait/);
    assert.equal(await currentPrompt(),draftHands);
    await page.fill("#prompt","A custom hand pose.");
    assert.equal(await page.isVisible("#handSteps"),false);
    await page.fill("#prompt",waist);
    await page.check("#legacyPrompt");
    assert.equal(await page.isVisible("#handSteps"),false);
    await page.uncheck("#legacyPrompt");
    assert.equal(await page.isVisible("#handSteps"),true);
    await page.selectOption("#photoFrame","close-up portrait");
    assert.match(await page.innerText("#frameHint"),/手腕.*半身/);
    for(const mode of ["turbo","natural","compact","multi"]){
      const text=await byMode(mode);
      checkFrontHands(text);
      assert.doesNotMatch(text,/elbow/);
      assert.match(text,/beach, ocean, sky/);
      assert.match(text,/close-up/i);
      assert.match(text,/wrists/);
      assert.doesNotMatch(text,/near her face|resting her chin|waist-up|long legs|170cm/i);
    }
    const closeHands=await byMode("turbo");
    await click("#copyPositive");
    assert.equal(await page.evaluate(()=>window.copiedText),closeHands);
    await page.selectOption("#photoFrame","full-body shot");
    assert.equal(await currentPrompt(),beachAuto);
    for(const mode of ["natural","compact","multi","turbo"]){
      const text=await byMode(mode);
      checkFrontHands(text);
      assert.match(text,/elbow pointing down.*elbow angled outward/);
      assert.doesNotMatch(text,/waist-up|close-up/i);
      assert.match(text,/beach, ocean, sky/);
      assert.match(text,/head to feet.*both bent arms/);
      await click("#copyPositive");
      assert.equal(await page.evaluate(()=>window.copiedText),text);
    }
    await checkCopy();
    await editorPose();
    await click("#copyPose");
    assert.match(await page.evaluate(()=>window.copiedText),/open right palm.*her left hand holds only the index and middle fingers/);
    assert.equal((await editorFields()).prompt,beachMotion);
    assert.equal((await readFixture()).prompt,beachMotion);
    await click("#cancel");
    // A comma-joined summary pasted in front of motion must not add a second woman.
    await seedFixture({name:"摘要動作",category:"站姿",tags:["直視鏡頭","微笑"],
      prompt:"Single, young adult woman, 24 years old, Japanese, pale, translucent, long dark brown curled hair, light makeup, black cotton underwear, on a beach, natural light, eye level, cool tone. Standing upright, sweeping her hair behind her right ear.",
      description:"單人，年輕成年女性，24歲，日本人，白皙透光，深棕色捲髮長髮，淡妝，黑色棉內衣，戶外海灘，自然光，平視，冷調.站直，用右手把耳邊的頭髮撥到耳後。",
      outfit:"黑色棉內衣",outfitPrompt:"black cotton lingerie",scene:"水岸步道",scenePrompt:"a riverside boardwalk, natural light, eye-level"});
    await page.waitForSelector("#motionNotice:visible");
    assert.equal(await page.isVisible("#handSteps"),false);
    assert.match(await page.innerText("#motionNotice"),/已略過/);
    for(const mode of ["turbo","natural","multi","compact"]){
      await page.selectOption("#promptMode",mode);
      const text=await currentPrompt();
      assert.doesNotMatch(text,/Single, young adult woman|curled hair|, light makeup,|light makeup, black|on a beach|black cotton underwear|cool tone/i,mode+": "+text);
      assert.match(text,/sweeping her hair behind her right ear/);
    }
    // The editor offers the cleanup and saving applies it to both fields.
    await click("#detail");
    assert.ok(await page.isVisible("#cleanPose"));
    await shot("editor-clean-pose");
    await click("#save");
    await wait("#toast:has-text('已更新姿勢')");
    const savedMessy=await readFixture();
    assert.equal(savedMessy.prompt,"Standing upright, sweeping her hair behind her right ear.");
    assert.equal(savedMessy.description,"站直，用右手把耳邊的頭髮撥到耳後。");
    assert.equal(savedMessy.outfitPrompt,"black cotton lingerie");
    assert.equal(errors.length,0);
    console.log("Playwright checks passed");
  } finally { if(browser)await browser.close();py.kill() }
})().catch(e=>{console.error(e);process.exitCode=1});
