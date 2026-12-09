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
async function both(n) {
  ready = false;
  waiting = null;
  let cam = camFor(n);
  await Promise.all(apis.map((a) => a.viewer.setCamera(cam, { animationTime: 0 })));
  await sleep(1500);
  let cs = await Promise.all(apis.map((a) => a.viewer.getCamera()));
  if (cs.some((c) => delta(cs[0], c) > 0.002) || Math.abs(cs[0].position.z - cam.position.z) > 0.02) {
    await Promise.all(apis.map((a) => a.viewer.setCamera(cam, { animationTime: 1 })));
    await sleep(1800);
    cs = await Promise.all(apis.map((a) => a.viewer.getCamera()));
  }
  if (cs.some((c) => delta(cs[0], c) > 0.002)) throw Error('camera mismatch');
  ready = true;
}
const shareLinks = [
  "https://app31.connect.trimble.com/tc/api/2.0/s/gCJOegGI8tRtfFXQXXybNKgsMQEAgfAyopWik5ttvY6h5__OnaBNB4L1MH9aPh5M",
  "https://app31.connect.trimble.com/tc/api/2.0/s/8wRGHgGrTFh2jbWclwzIVpTHB3_vWA6m6UBvTKa60L72Umfy2c0J-D9sAAKUctan",
  "https://app31.connect.trimble.com/tc/api/2.0/s/hJM1ufZGh_jo2u_sMAAoZp8npUxD67n2IPE3mPnAl4zjeybUH53SaG_EwmcFM8DO"
];
const ids = ['HsXCIv_I0tA', 'VzpXSWa4CAw', 'MshA71qUfnc'];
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
        if (index !== src) return api.viewer.setCamera(camOnly(c), { animationTime: 1 });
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
  if (shareLinks.length === 3) {
    panels[2].classList.remove('local');
    document.body.classList.add('three-remote');
    $('.remote-note').textContent = 'Trimble 원본 1안 · 2안 · 3안';
  }
  $('#tc').textContent = '웹 비교로 돌아가기';
  say('Trimble 연결 중');
  $('#sync').disabled = true;
  $('#sync span').textContent = '동기화 확인 중';
  panels.slice(0, shareLinks.length).forEach((p, i) => {
    let c = p.querySelector('canvas');
    if (c) c.hidden = true;
    if (c) c.style.display = 'none';
    let frame = document.createElement('iframe');
    frame.title = i + 1 + '안 Trimble Connect';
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
        const u = new URL('https://web.connect.trimble.com/projects/-1NpPaHttlo/viewer/3d/');
        u.search = new URLSearchParams({
          modelId: ids[i],
          origin: 'app31.connect.trimble.com',
          stoken: shareLinks[i].split('/').pop(),
        });
        f.src = u;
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
          if (m.length === 1 || m.some((x) => x.id === ids[i]))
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
    let last = await Promise.all(apis.map((a) => a.viewer.getCamera())),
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
        const cs = await Promise.all(apis.map((a) => a.viewer.getCamera()));
        if (ready && sync && !busy && cs.some((c) => change(cs[0], c))) {
          const moves = cs.map((c, i) => change(c, last[i]));
          const hover = frames.findIndex((f) => f.matches(':hover'));
          if (hover >= 0) active = hover;
          else if (moves.filter(Boolean).length === 1) active = moves.indexOf(true);
          await send(active, cs[active]);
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
      '공유 뷰어에서 카메라 연결을 확인하지 못했습니다. 상단의 웹 비교로 돌아가기를 누르면 모든 모델을 같은 시점에서 비교할 수 있습니다. 각 화면의 Trimble 원본 링크로도 열 수 있습니다.',
    );
  }
}
$('#tc').onclick = connectTC;
