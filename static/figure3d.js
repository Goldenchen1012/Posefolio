// Parametric female artist's mannequin for the heroine panel. Body proportions come from the
// catalog "figure" values (height, leg, waist, hips, bust, muscle, skin); hairstyles and hair
// colour are simple procedural shapes. Private options are never drawn.
import * as THREE from "./vendor/three.module.min.js";
import {el} from "./ui.js";

const DEFAULTS = {height:1, leg:1, waist:1, hips:1, bust:1, muscle:0, skin:"#f3e2d8"};
const VIEWS = {front:0, side:Math.PI/2, back:Math.PI, three:Math.PI/5};
const FRONT_SPHERE = Math.PI/2; // sphere phi that points at +z (the viewer)
const FRONT_LATHE = 0;          // lathe/cylinder phi that points at +z

// Side profile of the torso, hips -> waist -> chest -> shoulders. The mesh is scaled wider than
// it is deep (x 1.3, z 0.72) to read as a female torso.
function torsoCurve(H, legY, shoulder, p){
  const n = 0.004*H*p.muscle;
  const pts = [
    [0.0005, legY-0.012*H],
    [0.056*p.hips, legY-0.005*H],
    [0.067*p.hips, legY+0.055*H],
    [0.060*p.hips, legY+0.10*H],
    [0.047*p.waist, legY+0.155*H],
    [0.048*p.waist, legY+0.20*H],
    [0.058 + n, legY+0.255*H],
    [0.060 + n, legY+0.30*H],
    [0.056, legY+0.33*H],
    [0.074, shoulder-0.005*H],
    [0.066, shoulder+0.008*H],
    [0.030, shoulder+0.022*H],
    [0.0005, shoulder+0.028*H],
  ].map(([x,y])=>new THREE.Vector2(x*H, y));
  return new THREE.SplineCurve(pts).getPoints(56);
}

// Hair is built around a head of radius r centred at (0, hy). Curtains are partial lathes that
// leave a gap at the face.
function hair(id, hy, r, color){
  const mat = new THREE.MeshStandardMaterial({color, roughness:.72, metalness:0, side:THREE.DoubleSide});
  const parts = [];
  const add = (geo, pos, rot, scale)=>{
    const m = new THREE.Mesh(geo, mat);
    if(pos)m.position.set(...pos);
    if(rot)m.rotation.set(...rot);
    if(scale)m.scale.set(...scale);
    parts.push(m);
  };
  const sphere = ()=>new THREE.SphereGeometry(r, 24, 16);
  const cap = ()=>{
    add(new THREE.SphereGeometry(r*1.07, 36, 20, 0, Math.PI*2, 0, 1.72), [0, hy+r*0.03, -r*0.03], [-0.28,0,0]);
  };
  // A sheet that hugs the back of the head and spreads towards the shoulders, so it never reads
  // as a cape wrapped round the chest when the figure is seen at an angle.
  const curtain = (len, amp=0, spread=1.3, start=-0.5, bottom=1.5)=>{
    const W = 24, D = 22, pos = [], idx = [];
    for(let j=0;j<=D;j++){
      const v = j/D, s = Math.sin(Math.min(1, v*1.4)*Math.PI/2);
      const half = 0.5 + (spread/2 - 0.5)*s;
      const d = Math.min(1, v*1.6); const ease = d*d*(3 - 2*d);
      const flare = (0.95 + (bottom - 0.95)*ease)*(1 + amp*Math.sin(v*Math.PI*5));
      for(let i=0;i<=W;i++){
        const phi = (i/W*2 - 1)*half;
        pos.push(Math.sin(phi)*r*flare, start + len*v, Math.cos(phi)*r*flare - 0.1*r*ease);
      }
    }
    for(let j=0;j<D;j++)for(let i=0;i<W;i++){
      const a = j*(W+1) + i, b = a + W + 1;
      idx.push(a, b, a+1, a+1, b, b+1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    g.translate(0, hy, 0);
    parts.push(new THREE.Mesh(g, mat));
  };
  const strand = (len, w, pos, rot)=>add(new THREE.CapsuleGeometry(w, len, 6, 16), pos, rot);
  const braid = (from, to, n, w)=>{
    for(let i=0;i<=n;i++){
      const t = i/n, bulge = 1 - 0.45*t;
      add(sphere(), [from[0]+(to[0]-from[0])*t, from[1]+(to[1]-from[1])*t, from[2]+(to[2]-from[2])*t], null,
        [w*bulge*(i%2 ? 1 : 0.82), w*0.7*bulge, w*bulge*(i%2 ? 0.82 : 1)]);
    }
  };
  const bangs = (wispy)=>{
    if(wispy){
      for(const [dx,dy] of [[-0.48,0.12],[-0.16,0.04],[0.2,0.1],[0.5,0.18]])
        add(sphere(), [dx*r, hy+r*0.42+dy*r, r*0.80], [0.6,0,dx*0.6], [0.2,0.42,0.16]);
    }else{
      add(new THREE.SphereGeometry(r*1.075, 28, 12, FRONT_SPHERE-0.85, 1.7, 0.2, 0.42), [0, hy+r*0.03, -r*0.03], [-0.28,0,0]);
    }
  };
  const tie = (x,y,z)=>{ if(x!==undefined) add(new THREE.SphereGeometry(r*0.2, 12, 8), [x,y,z], null, [1,0.7,1]); };
  switch(id){
    case "highPonytail":
      cap(); bangs(true);
      tie(0, hy+r*0.95, -r*0.75);
      strand(r*3.4, r*0.36, [0, hy-r*0.55, -r*1.25], [0.55,0,0]);
      break;
    case "lowPonytail":
      cap(); bangs(false);
      tie(0, hy-r*0.75, -r*0.95);
      strand(r*2.6, r*0.32, [0, hy-r*2.0, -r*1.1], [0.15,0,0]);
      break;
    case "twinTails":
      cap(); bangs(true);
      for(const s of [-1,1]){
        tie(s*r*1.15, hy+r*0.45, -r*0.35);
        strand(r*2.6, r*0.32, [s*r*1.35, hy-r*0.85, -r*0.45], [0.2,0,s*0.35]);
      }
      break;
    case "bun":
      cap(); bangs(true);
      add(sphere(), [0, hy+r*1.08, -r*0.55], null, [0.5,0.48,0.5]);
      break;
    case "updo":
      cap(); bangs(false);
      add(sphere(), [0, hy+r*0.2, -r*1.12], null, [0.58,0.5,0.42]);
      break;
    case "bob":
      cap();
      add(new THREE.CylinderGeometry(r*1.12, r*1.02, r*1.3, 36, 1, true, FRONT_LATHE+1.0, Math.PI*2-2.0), [0, hy-r*0.5, -r*0.03]);
      bangs(true);
      break;
    case "shoulderIn":
      cap(); bangs(true);
      curtain(r*2.3, 0, 1.1, -0.5, 1.3);
      for(const s of [-1,1]) strand(r*1.6, r*0.3, [s*r*0.95, hy-r*1.9, r*0.15], [0.1,0,s*0.05]);
      break;
    case "midAir":
      cap(); bangs(true); curtain(r*2.8, 0, 1.3, -0.5, 1.6);
      break;
    case "waistLong":
      cap(); bangs(true); curtain(r*4.3, 0, 1.45, -0.5, 1.75);
      break;
    case "bigWaves":
      cap(); bangs(false); curtain(r*4.6, 0.14, 1.6, -0.6, 1.9);
      break;
    case "mediumWaves":
      cap(); bangs(true); curtain(r*3.1, 0.12, 1.4, -0.5, 1.7);
      break;
    case "hime":
      cap(); bangs(false); curtain(r*4.3, 0, 1.3, -0.5, 1.65);
      for(const s of [-1,1]) strand(r*2.1, r*0.24, [s*r*0.92, hy-r*1.15, r*0.42], [0,0,s*0.06]);
      break;
    case "sideBraid":
      cap(); bangs(true);
      braid([r*0.75, hy+r*0.1, -r*0.7], [r*0.7, hy-r*2.6, r*0.45], 9, r*0.24);
      break;
    case "twinBraids":
      cap(); bangs(true);
      for(const s of [-1,1]) braid([s*r*0.95, hy+r*0.1, -r*0.5], [s*r*0.85, hy-r*2.4, r*0.35], 9, r*0.22);
      break;
    case "centerLong":
      cap(); curtain(r*4.4, 0, 1.35, -0.5, 1.7);
      break;
    case "messyLong":
      cap(); curtain(r*4.3, 0.09, 1.6, -0.6, 1.85);
      add(sphere(), [r*0.25, hy+r*0.95, -r*0.25], null, [0.5,0.42,0.5]);
      break;
    default:
      cap(); bangs(true); curtain(r*3.8, 0, 1.4, -0.5, 1.7);
  }
  return parts;
}

export function figure3d(container, catalog){
  const root = el("div", "figWrap");
  const canvas = el("canvas", "figCanvas");
  canvas.setAttribute("aria-label", "3D 女主角人型剪影，可拖曳旋轉");
  const controls = el("div", "figControls");
  const viewButtons = Object.entries({front:"正面", back:"背面", three:"45°"}).map(([key,label])=>{
    const b = el("button", "figView", label); b.type = "button"; b.dataset.view = key;
    b.onclick = ()=>setView(key);
    return b;
  });
  const spin = el("label", "check figSpin");
  const spinBox = el("input"); spinBox.type = "checkbox"; spinBox.id = container.id === "poseFigure" ? "poseFigSpin" : "figSpin";
  spin.append(spinBox, document.createTextNode("自動旋轉"));
  controls.append(...viewButtons, spin);
  const hint = el("small", "figHint", "拖曳旋轉、滾輪縮放、雙擊歸位");
  root.append(canvas, controls, hint);
  container.replaceChildren(root);

  let renderer;
  try{
    renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
  }catch(e){
    root.replaceChildren(el("div", "figurePlaceholder", "無法顯示 3D"), el("small", "", "此瀏覽器未開啟 WebGL，設定仍會儲存並套用。"));
    return {update(){}};
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d3cc, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(1.4, 2.4, 2.4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(-1.8, 1, -2); scene.add(rim);

  const body = new THREE.Group();
  const turn = new THREE.Group(); turn.add(body); scene.add(turn);
  let built = [], target = {yaw:VIEWS.front, pitch:0.04}, yaw = target.yaw, pitch = target.pitch, zoom = 1;
  let spinOn = false, dirty = true, alive = true, height = 1.7, frame = 0;
  const outlineMat = new THREE.MeshBasicMaterial({color:0x24382f, side:THREE.BackSide});
  outlineMat.onBeforeCompile = s=>{
    s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed += normal * 0.0035;");
  };
  const skinMat = new THREE.MeshStandardMaterial({color:0xf3e2d8, roughness:.84, metalness:0});

  function dispose(){
    for(const {geometry:g} of built) g.dispose();
    built = [];
    body.clear();
  }
  function mesh(geo, pos, rot, scale){
    const m = new THREE.Mesh(geo, skinMat);
    if(pos) m.position.set(...pos);
    if(rot) m.rotation.set(...rot);
    if(scale) m.scale.set(...scale);
    const o = new THREE.Mesh(geo, outlineMat); m.add(o);
    body.add(m); built.push(m, o);
    return m;
  }
  const capsule = (r, len)=>new THREE.CapsuleGeometry(r, len, 8, 20);

  function build(s, hairOpt, hairColor){
    dispose();
    const p = {...DEFAULTS};
    for(const g of catalog.body){
      const o = g.options.find(o=>o.id === s[g.key]);
      if(o?.figure) Object.assign(p, o.figure);
    }
    const H = 1.70*p.height, r = 0.067*H;
    const legY = 0.44*H*Math.max(0.9, p.leg);
    const shoulder = legY + 0.345*H;
    const extra = p.muscle*0.003*H;
    skinMat.color.set(p.skin || DEFAULTS.skin);
    mesh(new THREE.LatheGeometry(torsoCurve(H, legY, shoulder, p), 40), null, null, [1.3, 1, 0.72]);
    // buttocks and breasts are separate soft volumes on top of the lathe
    const hipR = 0.046*H*p.hips;
    for(const side of [-1, 1]){
      mesh(new THREE.SphereGeometry(hipR, 24, 16), [side*0.033*H, legY+0.03*H, -0.025*H], null, [1, 0.82, 0.78]);
    }
    const bw = 0.031*H*p.bust;
    if(p.bust > 0.8){
      for(const side of [-1, 1]){
        mesh(new THREE.SphereGeometry(bw, 26, 18), [side*0.03*H, legY+0.262*H, 0.032*H], null, [1, 0.98, 0.82]);
      }
    }
    // neck and head
    mesh(new THREE.CylinderGeometry(0.024*H, 0.03*H, 0.07*H, 20), [0, shoulder+0.02*H, -0.004*H]);
    const hy = shoulder + 0.055*H + r*0.95;
    mesh(new THREE.SphereGeometry(r, 40, 28), [0, hy, 0], null, [0.9, 1.12, 1]);
    // arms hang from the shoulders with a slight outward angle
    const armLen = 0.31*H, armR = 0.024*H + extra*0.6, jointX = 0.093*H;
    for(const side of [-1, 1]){
      mesh(new THREE.SphereGeometry(armR*1.15, 16, 12), [side*jointX, shoulder-0.01*H, 0]);
      mesh(capsule(armR, armLen), [side*(jointX + 0.022*H), shoulder - armLen/2 - 0.02*H, 0.004*H], [0, 0, side*0.14]);
      mesh(new THREE.SphereGeometry(armR*0.85, 16, 12), [side*(jointX + 0.046*H), shoulder - armLen - 0.02*H, 0.008*H], null, [1, 1.25, 0.8]);
    }
    // legs: thigh, calf and foot
    const hipX = 0.039*H, thighR = 0.039*H + extra, calfR = 0.029*H + extra*0.5;
    const thighHalf = 0.25*legY + thighR, thighTop = legY + 0.035*H, thighBot = thighTop - 2*thighHalf;
    const calfTop = thighBot + 0.05*H, calfLen = Math.max(0.02*H, calfTop - 0.03*H - 2*calfR);
    for(const side of [-1, 1]){
      mesh(capsule(thighR, thighHalf*2), [side*hipX, thighTop - thighHalf, 0], null, [1, 1, 0.95]);
      mesh(capsule(calfR, calfLen), [side*hipX, 0.03*H + calfR + calfLen/2, 0.002*H]);
      mesh(new THREE.BoxGeometry(0.046*H, 0.024*H, 0.1*H), [side*hipX, 0.012*H, 0.024*H], null, [1, 1, 1]);
    }
    const hairMat = hairColor;
    for(const part of hair(hairOpt.id, hy, r, hairMat)){
      body.add(part); built.push(part);
    }
    height = hy + r*1.12;
    turn.position.y = -height/2;
    fit();
  }

  function fit(){
    const fov = camera.fov*Math.PI/180, h = height, w = h*0.46;
    const dist = Math.max(h/2/Math.tan(fov/2), w/2/Math.tan(fov/2)/camera.aspect)*1.1;
    camera.position.set(0, 0, dist*zoom);
    camera.lookAt(0, 0, 0);
  }

  function resize(){
    const rect = container.getBoundingClientRect();
    const w = Math.max(120, rect.width), h = Math.max(160, rect.height);
    renderer.setSize(w, h, false);
    camera.aspect = w/h; camera.updateProjectionMatrix(); fit();
    dirty = true;
  }

  function render(){
    if(!dirty) return;
    dirty = false;
    yaw += (target.yaw - yaw)*0.25; pitch += (target.pitch - pitch)*0.25;
    if(Math.abs(target.yaw - yaw) < 0.001 && Math.abs(target.pitch - pitch) < 0.001 && !spinOn){
      yaw = target.yaw; pitch = target.pitch; dirty = true;
    }else dirty = true;
    turn.rotation.y = yaw; turn.rotation.x = pitch;
    renderer.render(scene, camera);
  }
  // Only run rAF while the figure is on screen and the tab is visible.
  let visible = true;
  function loop(){
    cancelAnimationFrame(frame);
    if(!alive || !visible || document.hidden) return;
    if(spinOn) target.yaw += 0.01;
    render();
    frame = requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", loop);
  function setView(key){
    target.yaw = yaw + shortest(yaw, VIEWS[key]); target.pitch = 0.04; zoom = 1; dirty = true; fit();
    viewButtons.forEach(b=>b.classList.toggle("current", b.dataset.view === key));
  }
  function shortest(from, to){
    let d = (to - from) % (Math.PI*2);
    if(d > Math.PI) d -= Math.PI*2; if(d < -Math.PI) d += Math.PI*2;
    return d;
  }

  let drag = null;
  canvas.addEventListener("pointerdown", e=>{drag = {x:e.clientX, y:e.clientY, yaw, pitch}; canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener("pointermove", e=>{
    if(!drag) return;
    target.yaw = drag.yaw + (e.clientX - drag.x)*0.012;
    target.pitch = Math.max(-0.5, Math.min(0.5, drag.pitch + (e.clientY - drag.y)*0.006));
    viewButtons.forEach(b=>b.classList.remove("current"));
    dirty = true;
  });
  const end = ()=>drag = null;
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("dblclick", ()=>{zoom = 1; setView("front")});
  canvas.addEventListener("wheel", e=>{
    e.preventDefault();
    zoom = Math.max(0.55, Math.min(1.6, zoom*(1 + Math.sign(e.deltaY)*0.08)));
    fit(); dirty = true;
  }, {passive:false});
  spinBox.onchange = ()=>{spinOn = spinBox.checked; if(spinOn){viewButtons.forEach(b=>b.classList.remove("current")); loop()}};
  new ResizeObserver(()=>resize()).observe(container);
  new IntersectionObserver(([e])=>{ visible = e.isIntersecting; if(visible) loop()}).observe(canvas);
  resize(); setView("front"); loop();

  return {
    update(settings){
      const hairGroup = catalog.groups.find(g=>g.key === "hair");
      const hairOpt = hairGroup.options.find(o=>o.id === settings.hair) || {id:"default"};
      const colorOpt = catalog.groups.find(g=>g.key === "hairColor").options.find(o=>o.id === settings.hairColor);
      build(settings, hairOpt, new THREE.Color(colorOpt?.color || "#3a2417"));
      dirty = true;
    },
    dispose(){alive = false; cancelAnimationFrame(frame); dispose(); renderer.dispose();}
  };
}
