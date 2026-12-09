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
    b.cam.quaternion.copy(a.cam.quaternion);
    scheduleDraw(j);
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
const pendingViews = new Set();
function scheduleDraw(i) {
  if (!pendingViews.size) {
    requestAnimationFrame(() => {
      if (!remote) pendingViews.forEach(draw);
      pendingViews.clear();
    });
  }
  pendingViews.add(i);
}
function update(i) {
  active = i;
  scheduleDraw(i);
  if (sync) align(i);
}
function bind(v, i) {
  const el = v.r.domElement;
  const camera = v.cam;
  const pointers = new Map();
  const clamp = THREE.MathUtils.clamp;
  // Preserve the model point under the gesture centre while zooming and panning.
  function transform(x, y, dx, dy, factor) {
    const rect = el.getBoundingClientRect();
    const offset = camera.position.clone().sub(v.t);
    const distance = offset.length();
    const next = clamp(distance * factor, 12, 42000);
    const scale = 2 * Math.tan(camera.fov * Math.PI / 360) / rect.height;
    const px = x - rect.left - rect.width / 2;
    const py = y - rect.top - rect.height / 2;
    const right = new V(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new V(0, 1, 0).applyQuaternion(camera.quaternion);
    v.t.addScaledVector(right, (px * (distance - next) - dx * next) * scale);
    v.t.addScaledVector(up, (dy * next - py * (distance - next)) * scale);
    camera.position.copy(v.t).addScaledVector(offset, next / distance);
    update(i);
  }
  el.oncontextmenu = (e) => e.preventDefault();
  el.onpointerdown = (e) => {
    if (pointers.size >= 2) return;
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
  };
  el.onpointermove = (e) => {
    const point = pointers.get(e.pointerId);
    if (!point) return;
    const { x, y, button } = point;
    const dx = e.clientX - x, dy = e.clientY - y;
    point.x = e.clientX;
    point.y = e.clientY;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p !== point);
      const before = Math.max(8, Math.hypot(x - other.x, y - other.y));
      const after = Math.max(8, Math.hypot(point.x - other.x, point.y - other.y));
      transform((x + other.x) / 2, (y + other.y) / 2, dx / 2, dy / 2, before / after);
    } else if (button || e.shiftKey) {
      transform(x, y, dx, dy, 1);
    } else {
      const offset = camera.position.clone().sub(v.t);
      const radius = offset.length();
      const speed = clamp(Math.PI / Math.min(el.clientWidth, el.clientHeight), 0.005, 0.011);
      const az = Math.atan2(offset.x, -offset.y) - dx * speed;
      const ph = clamp(Math.asin(offset.z / radius) + dy * speed, -1.568, 1.568);
      camera.position.set(radius * Math.cos(ph) * Math.sin(az),
        -radius * Math.cos(ph) * Math.cos(az), radius * Math.sin(ph)).add(v.t);
      camera.lookAt(v.t);
      update(i);
    }
  };
  el.onlostpointercapture = el.onpointercancel = el.onpointerup = (e) => pointers.delete(e.pointerId);
  window.addEventListener('blur', () => pointers.clear());
  el.onwheel = (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
    const speed = e.ctrlKey ? 0.01 : 0.0015;
    transform(e.clientX, e.clientY, 0, 0, Math.exp(clamp(e.deltaY * unit * speed, -0.35, 0.35)));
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
      camera.position.lerp(v.t, 0.38);
      camera.lookAt(v.t);
      update(i);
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
// The last bay had a flush cap and two full-height end panels. Match
// entire triangles so the rail directly below the cap keeps its front edge.
function openRearReveal(pos) {
  const cap = [2320, 3200], left = [2300, 2320], right = [3200, 3220];
  for (let j = 0; j < pos.length; j += 9) {
    const corner = (k, range, base) =>
      (pos[k] === 0 || pos[k] === -590) &&
      range.includes(pos[k + 1]) && (pos[k + 2] === base || pos[k + 2] === 2250);
    const part = (range, base) => corner(j, range, base) &&
      corner(j + 3, range, base) && corner(j + 6, range, base);
    if (part(cap, 2235)) {
      for (let k = j; k < j + 9; k += 3) {
        if (pos[k] === 0) pos[k] = -20;
        pos[k + 1] = pos[k + 1] === 2320 ? 2300 : 3220;
      }
    } else if (part(left, 0) || part(right, 0)) {
      for (let k = j; k < j + 9; k += 3) {
        if (pos[k + 2] === 2250) pos[k + 2] = 2235;
      }
    }
  }
}

// Front display unit (0–1100 mm). Keep the aisle face, shelves and doors fixed.
// Apply before computing normals and edges so both options use the same joins.
function fitDisplayUnit(pos, finish, option) {
  const wall = -716.04;
  const rearShift = wall + 600;
  const panelShift = wall + 530;
  for (let j = 0; j < pos.length; j += 3) {
    const x = pos[j], y = pos[j + 1], z = pos[j + 2];
    if (y > 1100) continue;
    // Align the second option's cap with the dark rail at X = 0.
    if (finish === 'c8a98b' && (z === 2235 || z === 2250) &&
        (y === 0 || y === 1100) && (x === 0 || x === -600)) {
      pos[j] = x === -600 ? wall : (option === '2' ? 0 : -20);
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

// Option 2: keep the wardrobe joint at Y=1100. Start at Y=22 to clear the
// vertical lip (Y <= 21.05). The horizontal flange begins at Z=2260.
// Translate the drawer split by half the reduction to keep equal fronts.
function fitSecondOption(pos) {
  for (let j = 0; j < pos.length; j += 3) {
    const y = pos[j + 1], z = pos[j + 2];
    // Lift the complete canopy and its underside trim. The uprights
    // share the contact elevation, so only their top vertices move.
    if ((y <= 1100 && z >= 2190) || z === 2250) pos[j + 2] += 10;
    if (y < 450) pos[j + 1] += 22;
    else if (y < 650) pos[j + 1] += 11;
  }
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
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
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
        if (h === 'c8a98b') openRearReveal(pos);
        fitDisplayUnit(pos, h, panels[i].dataset.option);
        if (panels[i].dataset.option === '2') fitSecondOption(pos);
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
    const endHeight = panels[i].dataset.option === '2' ? 1315 : 1305;
    const end = new THREE.Mesh(
      new THREE.BoxGeometry(113.04, 20, endHeight),
      new THREE.MeshLambertMaterial({color: 0xc8a98b}),
    );
    end.position.set(-646.52, 1090, 900 + endHeight / 2);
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
  if (location.hash === '#rear') {
    views.forEach((v, i) => {
      v.cam.position.set(155, 1280, 1930);
      v.t.set(-35, 2720, 2110);
      v.cam.fov = 25;
      v.cam.updateProjectionMatrix();
      draw(i);
    });
  } else if (location.hash === '#front') {
    views.forEach((v, i) => {
      v.cam.position.set(42, -360, 2080);
      v.t.set(-112, 800, 2405);
      v.cam.fov = 35;
      v.cam.updateProjectionMatrix();
      draw(i);
    });
  } else if (location.hash === '#joint' || location.hash === '#side') {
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
  say('●  1안 · 2안 비교');
}
document.querySelectorAll('nav .local').forEach((el) => (el.disabled = true));
init().catch((e) => {
  console.error(e);
  say('3D 로드 오류 · Chrome 권장');
});
