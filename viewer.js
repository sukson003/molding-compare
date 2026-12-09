const $ = (s) => document.querySelector(s),
  panels = [...document.querySelectorAll('section')],
  statusEl = $('#status'),
  say = (t) => (statusEl.textContent = t);
let sync = true,
  active = 0,
  remote = false,
  copyCamera = () => {},
  localReady = false;
$('#sync').onclick = () => {
  sync = !sync;
  $('#sync').classList.toggle('on', sync);
  $('#sync span').textContent = '시점 동기화 ' + (sync ? '켜짐' : '꺼짐');
  if (sync) copyCamera(active);
};
$('#fs').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
document.onfullscreenchange = () =>
  ($('#fs').textContent = document.fullscreenElement ? '화면 축소' : '전체 화면');
$('#close').onclick = () => $('#dlg').close();

const V = THREE.Vector3,
  views = [],
  preset = $('#preset');
const places = [
  [[540, -2590, 1470], [567, 350, 1790], 52],
  [[495, -765, 1840], [-130, 550, 2200], 42],
  [[-375, 2450, 1720], [-345, 200, 2245], 57],
  [[620, 3820, 1470], [220, 510, 2120], 55],
  [[1050, -3700, 1460], [500, 120, 1580], 59],
  [[1000, -140, 13200], [1000, 0, 2310], 51],
  [[185, 2140, 7500], [185, 2150, 2250], 54],
  [[452, -19, 2168], [530, 15, 2255], 32],
  [[-400, -3900, 1810], [1660, -1960, 650], 62],
];
let only = false,
  hide = false,
  plan = false;
const draw = (i) => {
  let v = views[i];
  v.cam.lookAt(v.t);
  v.cam.updateMatrixWorld();
  v.r.render(v.s, v.cam);
};
function align(i) {
  if (!views[1]) return;
  let a = views[i],
    b = views[1 - i];
  b.cam.position.copy(a.cam.position);
  b.cam.fov = a.cam.fov;
  b.t.copy(a.t);
  b.cam.updateProjectionMatrix();
  draw(1 - i);
}
copyCamera = align;
function layers() {
  views.forEach((v, i) => {
    v.s.children.forEach((o) => {
      if (o.isMesh || o.isLineSegments)
        o.visible = plan
          ? o.userData.trim || (!hide && !only && o.userData.cabinet)
          : only
            ? o.name === 'm'
            : !(hide && (o.name === 'f' || o.userData.cabinet));
    });
    draw(i);
  });
  $('#only').classList.toggle('on', only);
  $('#hide').classList.toggle('on', hide);
  $('#hide').textContent = hide ? '가구 보이기' : '가구 숨기기';
  $('#only').textContent = only ? '객실 보이기' : '몰딩만 보기';
}
function pose(n) {
  let [a, b, f] = places[n];
  views.forEach((v, i) => {
    v.cam.position.set(...a);
    v.t.set(...b);
    v.cam.fov = f;
    v.cam.updateProjectionMatrix();
  });
  plan = n === 6;
  document.body.classList.toggle('detail', n === 7);
  $('#groove').classList.toggle('on', n === 7);
  $('.note').textContent =
    n === 7 ? 'FCU 전면 홈　폭 10 mm · 깊이 10 mm' : '가구 뒤 벽선 ↔ 가구 앞선　약 715 mm';
  $('#plan').classList.toggle('on', plan);
  hide = n === 2;
  only = n === 5;
  layers();
}
$('#groove').onclick = () => {
  preset.selectedIndex = preset.selectedIndex === 7 ? 0 : 7;
  pose(preset.selectedIndex);
};
$('#plan').onclick = () => {
  preset.selectedIndex = plan ? 0 : 6;
  pose(preset.selectedIndex);
};
preset.onchange = () => pose(preset.selectedIndex);
$('#reset').onclick = () => {
  preset.selectedIndex = 0;
  pose(0);
};
$('#only').onclick = () => {
  only = !only;
  if (!only && preset.selectedIndex === 5) {
    preset.selectedIndex = 0;
    pose(0);
  } else layers();
};
$('#hide').onclick = () => {
  if (only) {
    only = false;
    hide = false;
    if (preset.selectedIndex === 5) {
      preset.selectedIndex = 0;
      pose(0);
    }
  } else hide = !hide;
  layers();
};
function update(i) {
  active = i;
  draw(i);
  if (sync) align(i);
}
function bind(v, i) {
  const el = v.r.domElement,
    p = new Map();
  let gap = 0;
  const dist = () => {
    let [a, b] = [...p.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const zoom = (z) => {
    let d = v.cam.position.clone().sub(v.t);
    v.cam.position
      .copy(v.t)
      .addScaledVector(d, THREE.MathUtils.clamp(d.length() * z, 12, 42000) / d.length());
    update(i);
  };
  el.oncontextmenu = (e) => e.preventDefault();
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId);
    p.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    if (p.size === 2) gap = dist();
  };
  el.onpointermove = (e) => {
    const a = p.get(e.pointerId);
    if (!a) return;
    let dx = e.clientX - a.x,
      dy = e.clientY - a.y;
    a.x = e.clientX;
    a.y = e.clientY;
    if (p.size === 2) {
      let d = dist();
      if (d > 0 && gap > 0) zoom(gap / d);
      gap = d;
      dx /= 2;
      dy /= 2;
    }
    const c = v.cam,
      d = c.position.clone().sub(v.t);
    if (a.b || e.shiftKey || p.size === 2) {
      let m = (d.length() * 2 * Math.tan((c.fov * Math.PI) / 360)) / el.clientHeight;
      let off = new V()
        .setFromMatrixColumn(c.matrixWorld, 0)
        .multiplyScalar(-dx * m)
        .addScaledVector(new V().setFromMatrixColumn(c.matrixWorld, 1), dy * m);
      v.t.add(off);
      c.position.add(off);
    } else {
      let l = d.length(),
        az = Math.atan2(d.x, -d.y) - dx * 0.005,
        ph = THREE.MathUtils.clamp(Math.asin(d.z / l) + dy * 0.005, -1.568, 1.568);
      c.position
        .set(l * Math.cos(ph) * Math.sin(az), -l * Math.cos(ph) * Math.cos(az), l * Math.sin(ph))
        .add(v.t);
    }
    update(i);
  };
  el.onlostpointercapture = el.onpointercancel = el.onpointerup = (e) => p.delete(e.pointerId);
  el.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(Math.max(-0.35, Math.min(0.35, e.deltaY * 0.0012))));
  };
  el.ondblclick = (e) => {
    let r = el.getBoundingClientRect(),
      ray = new THREE.Raycaster();
    ray.setFromCamera(
      { x: (2 * (e.clientX - r.left)) / r.width - 1, y: 1 - (2 * (e.clientY - r.top)) / r.height },
      v.cam,
    );
    let hit = ray.intersectObjects(
      v.s.children.filter((o) => o.isMesh && o.visible && o.name !== 'g'),
    )[0];
    if (hit) {
      v.t.copy(hit.point);
      zoom(0.62);
    }
  };
}
// The three ceiling levels and the 10 mm recess are in model coordinates (mm).
function trimSurface() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: `varying vec3 N;varying vec3 P;
 void main(){N=normal;P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 N;varying vec3 P;
 void main(){
 vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
 float level=P.z<2350.?2250.:(P.z<2500.?2420.:2600.);
 float z=clamp((P.z-level)/10.,0.,1.);
 float light=dot(n,normalize(vec3(-.52,.83,.12)));
 vec3 wall=mix(vec3(.055,.31,.69),vec3(.16,.54,.95),.5+.5*light);
 wall*=1.-.26*z;
 vec3 face=mix(vec3(.29,.67,1.),vec3(.018,.115,.31),smoothstep(.0,1.,z));
 if(n.z>0.)face=vec3(.11,.47,1.);
 vec3 col=mix(wall,face,abs(n.z));
 float dist=length(cameraPosition-P);
 col=mix(col,vec3(.015,.385,1.),.57*smoothstep(450.,2200.,dist));
 gl_FragColor=vec4(col,1.);
 }`,
  });
}
function trimEdges() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying float a;void main(){vec4 v=modelViewMatrix*vec4(position,1.);a=-v.z;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying float a;void main(){gl_FragColor=vec4(.014,.08,.24,.62*(1.-smoothstep(230.,1450.,a)));}`,
  });
}
async function init() {
  if (!window.moldingModels?.[0] || !window.moldingModels?.[1]) throw Error('모델 데이터 누락');
  // Reuse the missing bedroom furniture at its original coordinates. Keep each
  // option's cabinet, ceiling and molding independent, including layer visibility.
  const rightFurniture = new Set(
    window.moldingModels[1].filter(([kind]) => kind === 'f').map(([, , data]) => data),
  );
  const sharedFurniture = [];
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Scene(),
      r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }),
      cam = new THREE.PerspectiveCamera(53, 1, 1.5, 65000);
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.setClearColor(0xe9edf2);
    cam.up.set(0, 0, 1);
    panels[i].append(r.domElement);
    const v = { s, r, cam, t: new V() };
    views.push(v);
    bind(v, i);
    let light = new THREE.DirectionalLight(0xfff7ef, 0.29);
    light.position.set(4, -6, 9);
    s.add(light);
    let l2 = new THREE.DirectionalLight(0xfffaf4, 0.24);
    l2.position.set(-3, 2, -4);
    s.add(l2);
    s.add(new THREE.AmbientLight(0xffffff, 0.7));
    if (i === 1) {
      for (const part of sharedFurniture) s.add(part.clone());
    }
    for (let [k, h, b] of window.moldingModels[i]) {
      const share = i === 0 && k === 'f' && !rightFurniture.has(b);
      let trim = k === 'a',
        cabinet = k === 'w' || k === 'h';
      k = trim ? 'm' : k === 'w' ? 'f' : k === 'h' ? 'g' : k;
      let stream = new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])
        .stream()
        .pipeThrough(new DecompressionStream('gzip'));
      let pos = Float32Array.from(
        new Int32Array(await new Response(stream).arrayBuffer()),
        (x) => x / 100,
      );
      let g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.computeVertexNormals();
      let mat =
        k === 'm'
          ? trimSurface()
          : new THREE.MeshLambertMaterial({
              color: parseInt(h, 16),
              side: THREE.DoubleSide,
              transparent: k === 'g',
              opacity: k === 'g' ? 0.15 : 1,
              depthWrite: k !== 'g',
              polygonOffset: true,
              polygonOffsetFactor: 1,
              polygonOffsetUnits: 1,
            });
      let o = new THREE.Mesh(g, mat);
      o.name = k;
      g.computeBoundingBox();
      o.userData.cabinet = cabinet;
      o.userData.trim = trim;
      s.add(o);
      if (share) sharedFurniture.push(o);
      if (pos.length < 220000) {
        let edges = new THREE.LineSegments(
          new THREE.EdgesGeometry(g, 34),
          k === 'm'
            ? trimEdges()
            : new THREE.LineBasicMaterial({
                color: 0x39291f,
                transparent: true,
                opacity: k === 'g' ? 0.13 : 0.3,
              }),
        );
        edges.name = k;
        edges.userData.cabinet = o.userData.cabinet;
        edges.userData.trim = trim;
        s.add(edges);
        if (share) sharedFurniture.push(edges);
      }
    }
    new ResizeObserver(() => {
      if (remote) return;
      let w = panels[i].clientWidth,
        h = panels[i].clientHeight;
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      r.setSize(w, h, false);
      draw(i);
    }).observe(panels[i]);
  }
  pose(0);
  localReady = true;
  document.querySelectorAll('nav .local').forEach((el) => (el.disabled = false));
  say('●  V2 모델 비교');
}
document.querySelectorAll('nav .local').forEach((el) => (el.disabled = true));
init().catch((e) => {
  console.error(e);
  say('3D 로드 오류 · Chrome 권장');
});
