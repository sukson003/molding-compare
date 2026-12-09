const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function xyz([x, y, z]) {
  return {
    x: 27.912813926 + 0.00092387953 * x + 0.00038268343 * y,
    y: -16.578503697 - 0.00038268343 * x + 0.00092387953 * y,
    z: 63.2 + z / 1000,
  };
}
function camFor(n) {
  let [a, b, f] = places[n];
  return {
    position: xyz(a),
    lookAt: xyz(b),
    upDirection: { x: 0, y: 0, z: 1 },
    fieldOfView: f,
    projectionType: 'perspective',
  };
}
const camOnly = (c) => ({
  position: c.position,
  lookAt: c.lookAt,
  upDirection: c.upDirection,
  projectionType: c.projectionType,
  fieldOfView: c.fieldOfView,
  orthoSize: c.orthoSize,
});
const delta = (a, b) =>
  Math.max(
    ...['position', 'lookAt', 'upDirection'].flatMap((k) =>
      ['x', 'y', 'z'].map((l) => Math.abs(a[k][l] - b[k][l])),
    ),
  );
// The SKP is in project coordinates. The IFC uses local metres in the viewer.
function convertCamera(camera, toLocal) {
  const origin = xyz([0, 0, 0]);
  const angle = (toLocal ? 1 : -1) * Math.PI / 8;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function convert(point, direction = false) {
    if (!point) return point;
    const shift = direction ? { x: 0, y: 0, z: 0 } : origin;
    const x = toLocal ? point.x - shift.x : point.x;
    const y = toLocal ? point.y - shift.y : point.y;
    return {
      x: cos * x - sin * y + (toLocal ? 0 : shift.x),
      y: sin * x + cos * y + (toLocal ? 0 : shift.y),
      z: point.z + (toLocal ? -shift.z : shift.z),
    };
  }
  return {
    ...camOnly(camera),
    position: convert(camera.position),
    lookAt: convert(camera.lookAt),
    upDirection: convert(camera.upDirection, true),
  };
}
async function projectCameras() {
  const cameras = await Promise.all(apis.map((api) => api.viewer.getCamera()));
  return [cameras[0], convertCamera(cameras[1], false)];
}
async function both(n) {
  ready = false;
  waiting = null;
  let cam = camFor(n);
  await Promise.all(apis.map((a, i) => a.viewer.setCamera(i === 1 ? convertCamera(cam, true) : cam, { animationTime: 0 })));
  await sleep(1500);
  let cs = await projectCameras();
  if (cs.some((c) => delta(cs[0], c) > 0.002) || Math.abs(cs[0].position.z - cam.position.z) > 0.02) {
    await Promise.all(apis.map((a, i) => a.viewer.setCamera(i === 1 ? convertCamera(cam, true) : cam, { animationTime: 1 })));
    await sleep(1800);
    cs = await projectCameras();
  }
  if (cs.some((c) => delta(cs[0], c) > 0.002)) throw Error('camera mismatch');
  ready = true;
}
const shareLinks = [
  "https://app31.connect.trimble.com/tc/api/2.0/s/gCJOegGI8tRtfFXQXXybNKgsMQEAgfAyopWik5ttvY6h5__OnaBNB4L1MH9aPh5M",
  "https://web.connect.trimble.com/projects/-1NpPaHttlo/viewer/3d/?projectId=-1NpPaHttlo&modelId=UKWWU-ADy_I"
];
const ids = ['HsXCIv_I0tA', 'UKWWU-ADy_I'];
const frames = [],
  apis = [];
let seq = 0,
  ready = false,
  waiting = null,
  busy = false;
panels.slice(0, shareLinks.length).forEach((p, i) => {
  let a = document.createElement('a');
  a.href = shareLinks[i];
  a.className = 'source';
  a.target = '_blank';
  a.rel = 'noreferrer noopener';
  a.textContent = 'Trimble 원본 ↗';
  p.append(a);
});
function fail(msg) {
  $('#error').textContent = msg;
  $('#dlg').showModal();
}
async function send(i, cam) {
  if (!ready || !sync) return;
  waiting = [i, cam];
  if (busy) return;
  busy = true;
  try {
    while (waiting && sync && ready) {
      const [src, c] = waiting;
      waiting = null;
      await Promise.all(apis.map((api, index) => {
        if (index !== src) return api.viewer.setCamera(convertCamera(c, index === 1), { animationTime: 1 });
      }));
    }
  } catch (e) {
    say('시점 연결 중단');
    ready = false;
    fail(
      'Trimble에서 카메라를 제어할 수 없습니다. 웹 비교로 돌아가면 모든 화면을 함께 조작할 수 있습니다.',
    );
  } finally {
    busy = false;
  }
}
async function connectTC() {
  if (remote) {
    location.reload();
    return;
  }
  active = Math.min(active, shareLinks.length - 1);
  remote = true;
  document.body.classList.add('remote');
  $('#tc').textContent = '웹 비교로 돌아가기';
  say('Trimble 연결 중');
  $('#sync').disabled = true;
  $('#sync span').textContent = '동기화 확인 중';
  panels.slice(0, shareLinks.length).forEach((p, i) => {
    let c = p.querySelector('canvas');
    if (c) c.hidden = true;
    if (c) c.style.display = 'none';
    let frame = document.createElement('iframe');
    frame.title = p.dataset.option + '안 Trimble Connect';
    frame.allow = 'fullscreen';
    frame.referrerPolicy = 'no-referrer';
    p.onmouseenter =
      p.onpointerenter =
      frame.onmouseenter =
      frame.onpointerenter =
        () => (active = i);
    frames.push(frame);
    p.append(frame);
  });
  const limit = (p, t) =>
    Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(Error('timeout')), t))]);
  try {
    await limit(
      new Promise((ok, no) => {
        let script = document.createElement('script');
        script.src =
          'https://components.connect.trimble.com/trimble-connect-workspace-api/index.js';
        script.onload = ok;
        script.onerror = no;
        document.head.append(script);
      }),
      12000,
    );
    await Promise.all(
      frames.map(async (f, i) => {
        const loaded = new Promise((resolve) => (f.onload = resolve));
        const link = new URL(shareLinks[i]);
        if (link.hostname === 'web.connect.trimble.com') {
          f.src = link.href;
        } else {
          const viewer = new URL('https://web.connect.trimble.com/projects/-1NpPaHttlo/viewer/3d/');
          viewer.search = new URLSearchParams({
            modelId: ids[i],
            origin: link.hostname,
            stoken: link.pathname.split('/').pop(),
          });
          f.src = viewer.href;
        }
        await limit(loaded, 110000);
        apis[i] = await TrimbleConnectWorkspace.connect(
          f,
          (event, arg) => {
            if (
              event === 'viewer.onCameraChanged' &&
              ready &&
              sync &&
              !arg.origin?.isSelf &&
              arg.data &&
              frames[i].matches(':hover')
            ) {
              active = i;
              send(i, arg.data);
            }
          },
          20000,
        );
      }),
    );
    const get = async (i) => {
      for (let n = 0; n < 80; n++) {
        try {
          let m = await limit(apis[i].viewer.getModels(), 4000);
          if (m.some((x) => x.id === ids[i]))
            return await apis[i].viewer.getCamera();
        } catch {}
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw Error('no model');
    };
    await Promise.all(frames.map((_, i) => get(i)));
    say('전실 시점 정렬 중');
    await sleep(4800);
    await both(0);
    $('#reset').style.display = 'inline-block';
    $('#reset').textContent = '전실 정면';
    $('#reset').onclick = () => both(0).catch(() => say('정렬 실패'));
    let last = await projectCameras(),
      checking = false;
    const change = (a, b) =>
      delta(a, b) > 0.00001 ||
      Math.abs(a.orthoSize - b.orthoSize) > 0.00001 ||
      Math.abs(a.fieldOfView - b.fieldOfView) > 0.00001 ||
      a.projectionType !== b.projectionType;
    setInterval(async () => {
      if (!ready || !sync || checking || busy) return;
      checking = true;
      try {
        const cs = await projectCameras();
        if (ready && sync && !busy && cs.some((c) => change(cs[0], c))) {
          const moves = cs.map((c, i) => change(c, last[i]));
          const hover = frames.findIndex((f) => f.matches(':hover'));
          if (hover >= 0) active = hover;
          else if (moves.filter(Boolean).length === 1) active = moves.indexOf(true);
          await send(active, active === 1 ? convertCamera(cs[active], true) : cs[active]);
        }
        last = cs;
      } catch {
      } finally {
        checking = false;
      }
    }, 140);
    ready = true;
    sync = true;
    $('#sync').disabled = false;
    $('#sync').classList.add('on');
    $('#sync span').textContent = '시점 동기화 켜짐';
    say('●  Trimble Connect');
    copyCamera = async (i) => send(i, await apis[i].viewer.getCamera());
  } catch (e) {
    say('Trimble 동기화 미연결');
    $('#sync span').textContent = '동기화 미연결';
    $('#sync').classList.remove('on');
    fail(
      'Trimble 연결을 확인하지 못했습니다. 2안은 프로젝트 계정으로 Trimble에 로그인한 후 다시 열어 주세요. 상단의 웹 비교로 돌아가기를 누르면 모든 모델을 같은 시점에서 비교할 수 있습니다. 각 화면의 Trimble 원본 링크로도 열 수 있습니다.',
    );
  }
}
$('#tc').onclick = connectTC;
