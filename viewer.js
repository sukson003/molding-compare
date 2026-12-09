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
  views = [];
const places = [[[540, -2590, 1470], [567, 350, 1790], 52]];
const draw = (i) => {
  let v = views[i];
  v.cam.lookAt(v.t);
  v.cam.updateMatrixWorld();
  v.r.render(v.s, v.cam);
};
function align(i) {
  const a = views[i];
  views.forEach((b, j) => {
    if (i === j) return;
    b.cam.position.copy(a.cam.position);
    b.cam.fov = a.cam.fov;
    b.t.copy(a.t);
    b.cam.updateProjectionMatrix();
    draw(j);
  });
}
copyCamera = align;
function resetView() {
  const [position, target, fov] = [[325, -2590, 1470], [130, 350, 1790], 52];
  views.forEach((v, i) => {
    v.cam.position.set(...position);
    v.t.set(...target);
    v.cam.fov = fov;
    v.cam.updateProjectionMatrix();
    draw(i);
  });
}
$('#reset').onclick = resetView;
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
// Front display unit (0–1100 mm). Keep the aisle face, shelves and doors fixed.
// Apply before computing normals and edges so both options use the same joins.
function fitDisplayUnit(pos, finish) {
  const wall = -716.04;
  const rearShift = wall + 600;
  const panelShift = wall + 530;
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j], y = pos[j + 1], z = pos[j + 2];
    if (y > 1100) continue;
    // Recess the door face only. The side stays flush at Y = 0.
    if (finish === 'c8a98b' && (z === 2235 || z === 2250) &&
        (y === 0 || y === 1100) && (x === 0 || x === -600)) {
      pos[j] = x === 0 ? -20 : wall;
      continue;
    }
    // Extend the stone counter and perimeter of the wood canopy.
    if (x === -600 || (x === -575 && z >= 2205)) pos[j] = x + rearShift;
    // Move the thin back panel, its finish and both outlets as one assembly.
    if (z >= 900 && x >= -530 && x <= -505 &&
        ['e0cfb8', 'bfa88c', '735642'].includes(finish)) pos[j] = x + panelShift;
    // Extend the lower end panels and move their concealed supports.
    if (finish === 'c8a98b' && x === -530 && z <= 750) pos[j] = wall;
    if (finish === 'a78568' && x === -530 && z <= 750) pos[j] = x + rearShift;
  }
}

// X is perpendicular to the door faces. Y runs along the cabinet run and
// must stay identical to option 2, including the exposed end at Y = 0.
function offsetDoorFront(pos) {
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j], z = pos[j + 2];
    // Move doors, pulls, hinges, counter edge and top rail together.
    // Only long boards spanning the gap to the fixed back are shortened.
    if (x >= -90) pos[j] = x - 21;
    if (z === 2250) pos[j + 2] = 2260;
  }
}

// The projecting molding crosses the side of the unit. Cut its footprint
// out of the hidden 10 mm extension, retaining the full visible 15 mm fascia.
function notchTopStrip(pos) {
  const out = [];
  let removed = 0;
  for (let i = 0; i < pos.length; i += 9) {
    const tri = pos.subarray(i, i + 9);
    const strip = [0, 3, 6].every((j) =>
      (tri[j] === -41 || Math.abs(tri[j] + 716.04) < 0.001) &&
      (tri[j + 1] === 0 || tri[j + 1] === 1100) &&
      (tri[j + 2] === 2235 || tri[j + 2] === 2260));
    if (strip) removed++;
    else out.push(...tri);
  }
  if (removed !== 12) throw Error('상부 메지 형상 확인 필요');
  const profile = [[0,2235],[1100,2235],[1100,2260],[21.1,2260],[21.1,2250],[0,2250]];
  const points = [-716.04,-41].flatMap(x=>profile.map(([y,z])=>[x,y,z]));
  const face = (a,b,c) => out.push(...points[a],...points[b],...points[c]);
  for (const [a,b,c] of [[0,1,4],[0,4,5],[1,2,4],[2,3,4]]) {
    face(c,b,a);
    face(a+6,b+6,c+6);
  }
  for (let i=0; i<6; i++) {
    const j=(i+1)%6;
    face(i,j,j+6); face(i,j+6,i+6);
  }
  return new Float32Array(out);
}

async function init() {
  if (!window.moldingModels?.[0] || !window.moldingModels?.[1]) throw Error('모델 데이터 누락');
  // Reuse the missing bedroom furniture at its original coordinates. Keep each
  // option's cabinet, ceiling and molding independent, including layer visibility.
  const rightFurniture = new Set(
    window.moldingModels[1].filter(([kind]) => kind === 'f').map(([, , data]) => data),
  );
  const sharedFurniture = [];
  for (let i = 0; i < panels.length; i++) {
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
    if (i > 0) {
      for (const part of sharedFurniture) s.add(part.clone());
    }
    for (let [k, h, b] of window.moldingModels[Math.min(i, 1)]) {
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
      if (cabinet) {
        fitDisplayUnit(pos, h);
        if (i === 2) {
          offsetDoorFront(pos);
          if (h === 'c8a98b') pos = notchTopStrip(pos);
        }
      }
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
    // Close the exposed end between the extended back and the adjoining wardrobe.
    const end = new THREE.Mesh(
      new THREE.BoxGeometry(113.04, 20, 1305),
      new THREE.MeshLambertMaterial({color: 0xc8a98b}),
    );
    end.position.set(-646.52, 1090, 1552.5);
    end.geometry.computeBoundingBox();
    end.name = 'f';
    end.userData.cabinet = true;
    s.add(end);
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
  resetView();
  if (location.hash === '#joint' || location.hash === '#side') {
    const side = location.hash === '#side';
    views.forEach((v, i) => {
      v.cam.position.set(...(side ? [820, -25, 2160] : [345, -540, 2045]));
      v.t.set(...(side ? [-60, 0, 2185] : [-100, 180, 2220]));
      v.cam.fov = side ? 22 : 32;
      v.cam.updateProjectionMatrix();
      draw(i);
    });
  }
  localReady = true;
  document.querySelectorAll('nav .local').forEach((el) => (el.disabled = false));
  say('●  3개 안 비교');
}
document.querySelectorAll('nav .local').forEach((el) => (el.disabled = true));
init().catch((e) => {
  console.error(e);
  say('3D 로드 오류 · Chrome 권장');
});
