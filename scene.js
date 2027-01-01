// Everything that is drawn: table, mat, light, camera, and all pieces as one mesh.
window.Scene3 = (canvas) => {
  const T = THREE, THICK = 0.13, FOV = 32, touch = matchMedia('(pointer:coarse)').matches;
  const gl = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; gl.shadowMap.autoUpdate = false;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(FOV, 1, 1, 400);
  scene.background = new T.Color(0x2a1d14);

  // Light: one big window to the upper left, a soft room around it.
  const dir = new T.Vector3(-0.55, 1, -0.5).normalize();
  const sun = new T.DirectionalLight(0xfff4e4, 2.95), sunAt = new T.Object3D();
  sun.castShadow = true; sun.target = sunAt; sun.shadow.mapSize.setScalar(touch ? 2048 : 4096);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 2.5;
  scene.add(sun, sunAt, new T.HemisphereLight(0xffffff, 0xb9a48f, 1.5));
  const ax = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize(), ay = new T.Vector3().crossVectors(dir, ax);
  {
    const room = new T.Scene(), box = (c, i, s, p) => { const m = new T.Mesh(new T.BoxGeometry(...s), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(...p); room.add(m); };
    box(0x8a7f74, 0.35, [20, 12, 20], [0, 2, 0]); box(0xfff3df, 4.5, [0.2, 4, 6], [-9, 4, -3]); box(0xe6eeff, 3, [6, 0.2, 3], [3, 7.5, -4]);
    const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(room, 0.035).texture;
  }

  // Tileable noise for wood, slate and felt.
  const noise = (seed) => {
    const r = Jigsaw.rng(seed), g = Float32Array.from({ length: 65536 }, r);
    return (x, y, px, py) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
      const a = g[y0 * 256 + x0], b = g[y0 * 256 + x1], c = g[y1 * 256 + x0], d = g[y1 * 256 + x1];
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
  };
  const paint = (w, h, fn) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) { const p = fn(i / w, j / h); d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255; }
    x.putImageData(im, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = gl.capabilities.getMaxAnisotropy(); return t;
  };
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const wood = (dark, light, seed) => {
    const n = noise(seed), planks = 5, shift = Array.from({ length: planks }, Jigsaw.rng(seed + 1));
    return paint(1024, 1024, (u, v) => {
      const p = Math.floor(v * planks), f = v * planks - p, s = shift[p];
      const bend = n(u * 4 + s * 9, v * 10, 4, 10) * 0.55;
      const ring = 0.5 + 0.5 * Math.sin((f * 3 + bend * 2.4 + s * 6) * 9);
      const fine = n(u * 16, v * 250, 16, 250), pore = n(u * 40, v * 255, 40, 255);
      let t = 0.16 + ring * 0.24 + fine * 0.32 + (s - 0.5) * 0.3 + n(u * 3, v * 5, 3, 5) * 0.16;
      if (pore > 0.84) t -= 0.13;
      if (f < 0.012 || f > 0.992) t -= 0.4;
      return mix(dark, light, Math.max(0, Math.min(1, t)));
    });
  };
  const TABLES = {
    walnut: { make: () => wood([44, 26, 16], [139, 92, 58], 4), mat: 0x2b3437, rough: 0.52 },
    oak: { make: () => wood([150, 108, 66], [226, 188, 140], 11), mat: 0x3d4347, rough: 0.6 },
    slate: { make: () => { const n = noise(21); return paint(1024, 1024, (u, v) => { const t = n(u * 6, v * 6, 6, 6) * 0.5 + n(u * 30, v * 24, 30, 24) * 0.3 + n(u * 200, v * 200, 200, 200) * 0.2; return mix([46, 50, 54], [88, 93, 97], t); }); }, mat: 0x23272b, rough: 0.75 }
  };
  const table = new T.Mesh(new T.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ roughness: 0.55, envMapIntensity: 0.5 }));
  table.receiveShadow = true; scene.add(table);
  const fn = noise(33), felt = paint(256, 256, (u, v) => { const t = 205 + 50 * (fn(u * 128, v * 128, 128, 128) * 0.6 + fn(u * 60, v * 250, 60, 250) * 0.4); return [t, t, t]; });
  felt.repeat.set(0.4, 0.4);
  const matM = new T.MeshStandardMaterial({ map: felt, roughness: 1, envMapIntensity: 0.25 });
  const made = {};
  const setTable = (k) => {
    const t = TABLES[k], m = made[k] || (made[k] = t.make());
    m.repeat.set(34, 34); table.material.map = m; table.material.roughness = t.rough; table.material.needsUpdate = true; matM.color.set(t.mat); api.dirty = true;
  };
  const rr = (w, h, r, C = T.Shape) => { const s = new C(); s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); return s; };

  // Each piece reads its own position, turn, tilt, glow and scale from a small texture,
  // so 500 pieces and their shadows cost one draw call each.
  const HEAD = `
    attribute float aId; uniform highp sampler2D uD; varying float vH; varying float vGlow; varying vec2 vP;
    mat3 pieceR(vec4 a, vec4 b){ float c=cos(a.w),s=sin(a.w),cx=cos(b.x),sx=sin(b.x),cz=cos(b.y),sz=sin(b.y);
      return mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx)*mat3(cz,sz,0.,-sz,cz,0.,0.,0.,1.)*mat3(c,0.,s,0.,1.,0.,-s,0.,c); }
    #define ROW(r) texelFetch(uD, ivec2(int(aId+.5),r), 0)
  `;
  const BEGIN = `vec4 pa=ROW(0), pb=ROW(1); vec3 transformed=pieceR(pa,pb)*(position*pb.w)+pa.xyz; vH=position.y; vGlow=pb.z; vP=position.xz;`;
  const U = { uD: { value: null }, uSweep: { value: -1 } };
  const mat = new T.MeshStandardMaterial({ roughness: 0.56, envMapIntensity: 0.55 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = HEAD + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=pieceR(ROW(0),ROW(1))*normal;').replace('#include <begin_vertex>', BEGIN);
    s.fragmentShader = 'varying float vH; varying float vGlow; varying vec2 vP; uniform float uSweep;\n' + s.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float card = 1. - smoothstep(${(THICK - 0.05).toFixed(3)}, ${(THICK - 0.035).toFixed(3)}, vH);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50,.47,.42), card);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // linen-press finish, faded out before it can shimmer
          vec2 w = vP*150.; float fade = (1.-smoothstep(.6,2.2,max(fwidth(w.x),fwidth(w.y))))*(1.-card);
          vec2 g = vec2(cos(w.x)*(.6+.4*sin(w.y*.5)), cos(w.y)*(.6+.4*sin(w.x*.5)))*.10*fade;
          normal = normalize(normal + (viewMatrix*vec4(g.x,0.,g.y,0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += (diffuseColor.rgb*.5+vec3(.16))*vGlow;
        float band = vMapUv.x*.8+vMapUv.y*.35-uSweep; totalEmissiveRadiance += vec3(1.,.96,.88)*.42*exp(-band*band*90.);`);
  };
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = HEAD + s.vertexShader.replace('#include <begin_vertex>', BEGIN); };
  let mesh, matMesh, edgeMesh, ghost, data, tex;

  function build(puz, picture) {
    for (const m of [mesh, matMesh, edgeMesh, ghost]) if (m) { scene.remove(m); m.geometry.dispose(); }
    tex?.dispose(); U.uD.value?.dispose();
    const { pieces: P, W, H } = puz, N = P.length;
    let nv = 0, ni = 0;
    for (const p of P) { const n = p.poly.length; nv += n * 4; ni += ((n - 2) + n * 6) * 3; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), ids = new Float32Array(nv), ix = new Uint32Array(ni);
    let v = 0, k = 0;
    const RING = [[0.024, 0, 0.25, 1], [0.008, 0.008, 0.75, 0.7], [0, 0.026, 1, 0.1], [0, THICK, 1, 0]];
    P.forEach((p, id) => {
      const q = p.poly, n = q.length, base = v, nx = [], nz = [], ms = [];
      for (let i = 0; i < n; i++) {
        const a = q[(i + n - 1) % n], b = q[i], c = q[(i + 1) % n];
        let ux = b[0] - a[0], uz = b[1] - a[1], wx = c[0] - b[0], wz = c[1] - b[1]; const l = Math.hypot(ux, uz) || 1, m = Math.hypot(wx, wz) || 1;
        ux /= l; uz /= l; wx /= m; wz /= m;
        let ox = uz + wz, oz = -ux - wx; const o = Math.hypot(ox, oz) || 1; ox /= o; oz /= o; // outward for clockwise outlines
        nx.push(ox); nz.push(oz); ms.push(Math.min(1.5, 1 / Math.max(0.3, ox * uz - oz * ux)));
      }
      const capPts = [];
      for (const [inset, drop, out, upn] of RING) for (let i = 0; i < n; i++, v++) {
        const x = q[i][0] - nx[i] * inset * ms[i], z = q[i][1] - nz[i] * inset * ms[i], L = Math.hypot(out, upn);
        if (inset === 0.024) capPts.push(new T.Vector2(x, z));
        pos.set([x, THICK - drop, z], v * 3); nor.set([nx[i] * out / L, upn / L, nz[i] * out / L], v * 3);
        uv.set([(x + p.hx) / W + 0.5, (z + p.hz) / H + 0.5], v * 2); ids[v] = id;
      }
      for (let i = 0; i < n; i++) { nor.set([0, 1, 0], (base + i) * 3); }
      for (const f of T.ShapeUtils.triangulateShape(capPts, [])) {
        const [a, b, c] = f, A = capPts[a], B = capPts[b], C = capPts[c], s = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        ix[k++] = base + a; ix[k++] = base + (s > 0 ? c : b); ix[k++] = base + (s > 0 ? b : c);
      }
      for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = base + r * n + i, b = base + r * n + j, c = a + n, d = b + n;
        ix.set([a, b, c, b, d, c], k); k += 6;
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('aId', new T.BufferAttribute(ids, 1)); g.setIndex(new T.BufferAttribute(ix.subarray(0, k), 1));
    data = new Float32Array(N * 8);
    const dt = new T.DataTexture(data, N, 2, T.RGBAFormat, T.FloatType); U.uD.value = dt;
    tex = new T.CanvasTexture(picture); tex.flipY = false; tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = gl.capabilities.getMaxAnisotropy();
    mat.map = tex; mat.needsUpdate = true;
    mesh = new T.Mesh(g, mat); mesh.customDepthMaterial = depth; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    const flat = (shape, m, y) => { const a = new T.Mesh(new T.ShapeGeometry(shape, 8).rotateX(-Math.PI / 2), m); a.position.y = y; scene.add(a); return a; };
    matMesh = flat(rr(W / 2 + 1.1, H / 2 + 1.1, 0.5), matM, 0.006); matMesh.receiveShadow = true;
    const ring = rr(W / 2 + 0.07, H / 2 + 0.07, 0.04); ring.holes.push(rr(W / 2 + 0.03, H / 2 + 0.03, 0.03, T.Path));
    edgeMesh = flat(ring, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false }), 0.012);
    ghost = new T.Mesh(new T.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.22, depthWrite: false }));
    const gu = ghost.geometry.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setY(i, 1 - gu.getY(i));
    ghost.position.y = 0.012; ghost.visible = false; scene.add(mesh, ghost); api.dirty = true;
    return data;
  }

  const view = { x: 0, z: 0, d: 40, tilt: 0.3, az: 0, ox: 0, oy: 0 };
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  let VW = 1, VH = 1;
  const api = {
    THICK, view, cam, dirty: true, build, setTable, touch, TABLES,
    get w() { return VW; }, get h() { return VH; },
    get data() { return data; },
    ghost(on) { if (ghost) ghost.visible = on; api.dirty = true; },
    sweep(v) { U.uSweep.value = v; api.dirty = true; },
    resize() { VW = innerWidth; VH = innerHeight; gl.setSize(VW, VH, false); cam.aspect = VW / VH; api.place(); },
    place() {
      const { x, z, d, tilt: t, az } = view;
      cam.position.set(x + d * Math.sin(t) * Math.sin(az), d * Math.cos(t), z + d * Math.sin(t) * Math.cos(az));
      cam.up.set(-Math.sin(az), 0.0001, -Math.cos(az)); cam.lookAt(x, 0, z);
      cam.near = Math.max(0.5, d * 0.2); cam.far = d * 6 + 50;
      cam.setViewOffset(VW, VH, view.ox, view.oy, VW, VH); cam.updateMatrixWorld();
      // Shadow frustum follows the view, snapped to whole texels so shadows never crawl.
      const ext = Math.pow(1.2, Math.ceil(Math.log(d * Math.tan((FOV * Math.PI) / 360) * Math.hypot(1, Math.max(0.6, cam.aspect)) * (1.15 + t * 0.5) + 1) / Math.log(1.2)));
      const px = (2 * ext) / sun.shadow.mapSize.x, c = new T.Vector3(x, 0, z), a = Math.round(c.dot(ax) / px) * px, b = Math.round(c.dot(ay) / px) * px;
      sunAt.position.copy(ax).multiplyScalar(a).addScaledVector(ay, b); sun.position.copy(sunAt.position).addScaledVector(dir, 120); sunAt.updateMatrixWorld();
      const sc = sun.shadow.camera; if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 20; sc.far = 260; sc.updateProjectionMatrix(); sun.shadow.bias = -0.00006 * ext / 10; sun.shadow.normalBias = 0.006 + ext * 0.0006; }
      api.dirty = true;
    },
    ground(px, py, y = 0) {
      ndc.set((px / VW) * 2 - 1, 1 - (py / VH) * 2); ray.setFromCamera(ndc, cam);
      const o = ray.ray.origin, v = ray.ray.direction, t = (y - o.y) / v.y; return { x: o.x + v.x * t, z: o.z + v.z * t };
    },
    screen(x, y, z) { const p = new T.Vector3(x, y, z).project(cam); return { x: (p.x + 1) / 2 * VW, y: (1 - p.y) / 2 * VH }; },
    // Distance at which a w by h area fits inside the free part of the screen.
    fit(w, h, fw = VW, fh = VH) { const k = Math.tan((FOV * Math.PI) / 360) * 2; return Math.max((h / k) * (VH / fh), (w / k) * (VH / fw)) * 1.04; },
    draw() { if (!api.dirty) return; api.dirty = false; if (U.uD.value) U.uD.value.needsUpdate = true; gl.shadowMap.needsUpdate = true; gl.render(scene, cam); }
  };
  return api;
};
