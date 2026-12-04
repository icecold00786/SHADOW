import * as THREE from "three";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/FBXLoader.js";
import { clone as cloneSkeleton } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/SkeletonUtils.js";
import { SkyfallKairoAnimation } from "./skyfall-kairo-animation.js";

/* ===== SKYFALL 3D ARENA ===== */
const canvas = document.getElementById("skyfallCanvas");
if (!canvas) {
  console.error("SKYFALL canvas missing");
} else {
  const wrap = document.getElementById("skyfallArenaWrap");

  const TILE_GAP = 1.08;
  const FLOOR_GAP = 3.1;
  const GRID_SIZE = 741;
  const GRID_MAX = GRID_SIZE - 1;
  const WORLD_SIZE_METERS = 50000;
  const WORLD_GRID_SIZE = Math.ceil(WORLD_SIZE_METERS / TILE_GAP);
  const WORLD_GRID_MAX = WORLD_GRID_SIZE - 1;
  const GRID_CENTER = WORLD_GRID_MAX * TILE_GAP * 0.5;
  const WORLD_OFFSET_GRID = (GRID_CENTER - 399.6) / TILE_GAP;
  function outerTerrainHeightAt(wx, wz) {
  const edge = Math.max(Math.abs(wx), Math.abs(wz));

  if (edge <= 16000) return 0;

  const t = Math.max(0, Math.min(1, (edge - 16000) / 9000));
  const smooth = t * t * (3 - 2 * t);

  return -8 * smooth;
}

  const TILE_PALETTE = [
    0x16c8e8, 0x3478f6, 0x7652ed,
    0xd84bdc, 0x16bfa5, 0xe0ae38
  ];

  const scene = new THREE.Scene();

  const skyGeometry = new THREE.SphereGeometry(80, 48, 32);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vDir;\nvoid main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: [
      'varying vec3 vDir;',
      'float hash(vec3 p){p=fract(p*0.3183099+vec3(0.1));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}',
      'float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}',
      'void main(){',
      'vec3 d=normalize(vDir);',
      'float h=max(d.y,0.0);',
      'vec3 sky=mix(vec3(0.72,0.82,0.91),vec3(0.12,0.39,0.72),pow(h,0.48));',
      'float n=noise(d*5.0)*0.55+noise(d*11.0)*0.30+noise(d*23.0)*0.15;',
      'float cloud=smoothstep(0.49,0.68,n)*smoothstep(0.08,0.20,d.y);',
      'vec3 cloudColor=mix(vec3(0.48,0.57,0.66),vec3(1.0,0.97,0.91),smoothstep(0.55,0.82,n));',
      'sky=mix(sky,cloudColor,cloud*0.88);',
      'vec3 sunDir=normalize(vec3(-0.45,0.48,-0.72));',
      'float sun=pow(max(dot(d,sunDir),0.0),420.0);',
      'float glow=pow(max(dot(d,sunDir),0.0),18.0);',
      'sky+=vec3(1.0,0.76,0.48)*(sun*1.2+glow*0.16);',
      'gl_FragColor=vec4(sky,1.0);',
      '}'
    ].join('\n')
  });

  const skyDome = new THREE.Mesh(skyGeometry, skyMaterial);
  skyDome.position.set(GRID_CENTER, 0, GRID_CENTER);
  skyDome.renderOrder = -1000;
  scene.add(skyDome);

  scene.fog = new THREE.Fog(0x9bbbd2, 250, 420);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 420);

  window.skyfallSetGraphicsQuality = function(level) {
    const profiles = {
      low: {near:120, far:260},
      medium: {near:250, far:420},
      high: {near:350, far:600}
    };
    const selected = profiles[String(level).toLowerCase()] || profiles.medium;
    scene.fog.near = selected.near;
    scene.fog.far = selected.far;
    camera.far = selected.far;
    camera.updateProjectionMatrix();
  };
  camera.position.set(GRID_CENTER + 9, 10, GRID_CENTER + 13);
  camera.lookAt(GRID_CENTER, -4.6, GRID_CENTER);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene.add(new THREE.HemisphereLight(0xb9e7ff, 0x14202c, 2));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(8, 12, 7);
  scene.add(keyLight);

  const blueLight = new THREE.PointLight(0x19aaff, 35, 20);
  blueLight.position.set(-3, 2, 5);
  scene.add(blueLight);

  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x24c878,
    roughness: 0.55,
    metalness: 0.08
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xffd52a,
    roughness: 0.4,
    emissive: 0x493600
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf2f7ff,
    roughness: 0.35,
    emissive: 0x263849
  });
  const brokenMat = new THREE.MeshStandardMaterial({
    color: 0x263746,
    transparent: true,
    opacity: 0.12
  });

  const tileGeometry = new THREE.BoxGeometry(0.98, 0.14, 0.98);
  const tileMap = new Map();
  const floorPlatforms = [];
  const platformEdgeDebris = [];

  function spawnPlatformEdgeDebris(f,x,z,power=1) {
    const platform=floorPlatforms[f];
    if(!platform)return;

    const count=Math.max(3,Math.min(9,Math.round(3+power*6)));
    const baseY=floorY(f)-0.055;

    for(let i=0;i<count;i++){
      const side=i%4;
      const offset=(Math.random()-0.5)*1.8;
      const edgeMin = -TILE_GAP * 0.67;
      const edgeMax = GRID_MAX * TILE_GAP + TILE_GAP * 0.67;
      const px=side<2 ? x+offset : (side===2 ? edgeMin : edgeMax);
      const pz=side>=2 ? z+offset : (side===0 ? edgeMin : edgeMax);

      const mesh=new THREE.Mesh(
        new THREE.BoxGeometry(
          0.07+Math.random()*0.11,
          0.05+Math.random()*0.09,
          0.07+Math.random()*0.11
        ),
        new THREE.MeshStandardMaterial({
          color:0x527080,
          roughness:0.9,
          metalness:0.08
        })
      );

      mesh.position.set(px,baseY,pz);
      scene.add(mesh);
      debrisPieces.push({
        mesh,
        velocity:new THREE.Vector3(
          (Math.random()-0.5)*1.8,
          0.5+Math.random()*1.3,
          (Math.random()-0.5)*1.8
        ),
        spin:new THREE.Vector3(
          Math.random()*7,
          Math.random()*7,
          Math.random()*7
        ),
        bounce:0.22,
        bounceCount:0,
        sourceFloorY:baseY+0.055,
        airDrag:0.22,
        gravityScale:1.1,
        life:0.65+Math.random()*0.35,
        maxLife:1,
        fade:true
      });
    }
  }
  const players = [];
  const fallAnimations = new Map();
  const recoveryAnimations = new Map();
  const debrisPieces = [];
const impactWaves = [];
  const skyfallClock = new THREE.Clock();
  let cameraFollowOffset = 0;
  let cameraShake = 0;
  let cameraShakeTime = 0;
  let cameraImpactX = 0;
  let cameraImpactZ = 0;
  let cameraTrackX = GRID_CENTER;
  let cameraTrackZ = GRID_CENTER;
  let cameraOrbitYaw=0;
  let cameraZoom = 1;
  let cameraCombatBlend = 0;
  let cameraAimBlend = 0;
  let cameraRecoil = 0;
  const cameraBlockers=[];
  const cameraRaycaster=new THREE.Raycaster();
  const cameraTarget=new THREE.Vector3();
  const cameraDesired=new THREE.Vector3();
  const cameraDirection=new THREE.Vector3();
  let cameraCollisionDistance=5.35;




  function tileKey(f, x, z) {
    return `${f}:${x}:${z}`;
  }

  function floorY(f) {
    return -f * FLOOR_GAP;
  }

  function makeTile(f, x, z) {
    const group = new THREE.Group();
    group.position.set(x * TILE_GAP, floorY(f), z * TILE_GAP);

    const baseMaterial = greenMat.clone();
    baseMaterial.color.setHex(
      TILE_PALETTE[(x * 3 + z * 5 + f * 2) % TILE_PALETTE.length]
    );
    baseMaterial.emissive.setHex(
      TILE_PALETTE[(x * 3 + z * 5 + f * 2) % TILE_PALETTE.length]
    );
    baseMaterial.emissiveIntensity = 0.10;
    const mesh = new THREE.Mesh(tileGeometry, baseMaterial);
    group.add(mesh);

    const wet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.78),
      new THREE.MeshBasicMaterial({
        color: 0x65dcff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    wet.rotation.x = -Math.PI / 2;
    wet.position.y = 0.105;
    wet.visible = false;
    wet.renderOrder = 3;
    group.add(wet);

    const cracks = new THREE.Group();
    const crackMat = new THREE.LineBasicMaterial({
      color: 0x8cecff,
      transparent: true,
      opacity: 0.15,
      depthWrite: false
    });

    const crackPaths = [
      [[-0.38, 0.09, -0.35], [-0.08, 0.09, -0.04], [-0.3, 0.09, 0.34]],
      [[-0.08, 0.09, -0.04], [0.28, 0.09, -0.28], [0.38, 0.09, 0.12]],
      [[-0.08, 0.09, -0.04], [0.16, 0.09, 0.36]]
    ];

    for (const path of crackPaths) {
      const points = path.map(v => new THREE.Vector3(...v));
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        crackMat
      );
      cracks.add(line);
    }

    cracks.visible = false;
    group.add(cracks);
    scene.add(group);

    tileMap.set(tileKey(f, x, z), {
      group, mesh, cracks, wet, baseMaterial, wetUntil: 0, lastState: "green",
      crackMaterial: crackMat,
      crackPulse: 0,
      impactUntil: 0,
      impactPower: 0,
      impactBaseY: group.position.y,
      shockUntil: 0,
      shockPower: 0,
      shockStart: 0
    });
  }

  function syncTileWindow(playerData) { /* permanent ground: no breakable tiles */ }

  const floorGlowColors = [0x19cfff];

  // Rich natural meadow: mixed grass, soil, gravel, stones and wild plants.
  const groundCanvas = document.createElement("canvas");
  groundCanvas.width = 1024;
  groundCanvas.height = 1024;
  const groundCtx = groundCanvas.getContext("2d");
  const groundPixels = groundCtx.createImageData(1024, 1024);

  let groundSeed = 824731;
  function groundRandom() {
    groundSeed = (groundSeed * 1664525 + 1013904223) >>> 0;
    return groundSeed / 4294967296;
  }
  function groundClamp(v) {
    return Math.max(0, Math.min(255, Math.round(v)));
  }
  function makePatches(count, minRadius, maxRadius) {
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({
        x: groundRandom() * 1024,
        y: groundRandom() * 1024,
        rx: minRadius + groundRandom() * (maxRadius - minRadius),
        ry: minRadius + groundRandom() * (maxRadius - minRadius),
        strength: 0.65 + groundRandom() * 0.35
      });
    }
    return out;
  }
  const greenPatches = makePatches(17, 65, 145);
  const deepPatches = makePatches(15, 45, 100);
  const yellowPatches = makePatches(14, 55, 125);
  const gravelPatches = makePatches(19, 18, 65);
  const barePatches = makePatches(13, 25, 85);

  function patchAmount(x, y, patches) {
    let amount = 0;
    for (const p of patches) {
      const dx = (x - p.x) / p.rx;
      const dy = (y - p.y) / p.ry;
      const d = dx * dx + dy * dy;
      if (d < 2.0) {
        const v = Math.exp(-d * 2.0) * p.strength;
        if (v > amount) amount = v;
      }
    }
    return amount;
  }

  for (let y = 0; y < 1024; y++) {
    for (let x = 0; x < 1024; x++) {
      const i = (y * 1024 + x) * 4;
      const grain = (groundRandom() - 0.5) * 19;
      const broad = Math.sin(x * 0.018 + Math.sin(y * 0.011)) *
        Math.cos(y * 0.021 + x * 0.006);
      const fine = Math.sin(x * 0.11 + y * 0.073) *
        Math.cos(y * 0.095 - x * 0.061);

      const green = patchAmount(x, y, greenPatches);
      const deep = patchAmount(x, y, deepPatches);
      const yellow = patchAmount(x, y, yellowPatches);
      const gravel = patchAmount(x, y, gravelPatches);
      const bare = patchAmount(x, y, barePatches);

      let grass = 0.25 + broad * 0.08 + fine * 0.035 + green * 0.58 - bare * 0.24;
      grass = Math.max(0.04, Math.min(0.78, grass));

      const soilR = 112 + grain + broad * 8;
      const soilG = 99 + grain * 0.82 + broad * 7;
      const soilB = 76 + grain * 0.60 + broad * 5;

      const grassR = 91 + grain * 0.55;
      const grassG = 119 + grain * 0.72;
      const grassB = 65 + grain * 0.42;

      let r = soilR + (grassR - soilR) * grass;
      let g = soilG + (grassG - soilG) * grass;
      let b = soilB + (grassB - soilB) * grass;

      const yellowMix = yellow * 0.68;
      r += (159 - r) * yellowMix;
      g += (151 - g) * yellowMix;
      b += (91 - b) * yellowMix;

      const deepMix = deep * 0.78;
      r += (43 - r) * deepMix;
      g += (79 - g) * deepMix;
      b += (39 - b) * deepMix;

      const stoneMix = gravel * 0.48;
      r += (112 - r) * stoneMix;
      g += (111 - g) * stoneMix;
      b += (103 - b) * stoneMix;

      groundPixels.data[i] = groundClamp(r);
      groundPixels.data[i + 1] = groundClamp(g);
      groundPixels.data[i + 2] = groundClamp(b);
      groundPixels.data[i + 3] = 255;
    }
  }
  groundCtx.putImageData(groundPixels, 0, 0);

  // Fine grass blades and dry grass mixed across the terrain.
  for (let i = 0; i < 42000; i++) {
    const x = groundRandom() * 1024;
    const y = groundRandom() * 1024;
    const deep = patchAmount(x, y, deepPatches);
    const yellow = patchAmount(x, y, yellowPatches);
    const green = patchAmount(x, y, greenPatches);
    const choice = groundRandom();

    if (deep > 0.22 && choice < 0.58) {
      groundCtx.strokeStyle = "rgba(34,67,34,0.48)";
    } else if (yellow > 0.22 && choice < 0.7) {
      groundCtx.strokeStyle = "rgba(190,169,91,0.48)";
    } else if (green > 0.12 && choice < 0.78) {
      groundCtx.strokeStyle = "rgba(112,145,69,0.48)";
    } else {
      groundCtx.strokeStyle = choice < 0.5
        ? "rgba(91,75,52,0.36)"
        : "rgba(153,132,96,0.34)";
    }

    groundCtx.lineWidth = 0.8 + groundRandom() * 1.5;
    groundCtx.beginPath();
    groundCtx.moveTo(x, y);
    groundCtx.lineTo(
      x + (groundRandom() - 0.5) * 7,
      y - 2 - groundRandom() * 7
    );
    groundCtx.stroke();
  }

  // Small natural pebbles with subtle shadows and highlights.
  for (let i = 0; i < 620; i++) {
    const x = groundRandom() * 1024;
    const y = groundRandom() * 1024;
    const size = 0.8 + groundRandom() * 3.2;
    const shade = Math.floor(92 + groundRandom() * 72);

    groundCtx.fillStyle = "rgba(49,43,35,0.20)";
    groundCtx.beginPath();
    groundCtx.ellipse(x + 0.8, y + 1, size * 1.15, size * 0.72, groundRandom(), 0, Math.PI * 2);
    groundCtx.fill();

    groundCtx.fillStyle = "rgba(" + shade + "," + shade + "," + (shade - 5) + ",0.78)";
    groundCtx.beginPath();
    groundCtx.ellipse(x, y, size, size * (0.48 + groundRandom() * 0.35), groundRandom() * 2, 0, Math.PI * 2);
    groundCtx.fill();

    groundCtx.strokeStyle = "rgba(220,211,190,0.28)";
    groundCtx.lineWidth = 0.6;
    groundCtx.beginPath();
    groundCtx.moveTo(x - size * 0.4, y - size * 0.2);
    groundCtx.lineTo(x + size * 0.35, y - size * 0.35);
    groundCtx.stroke();
  }

  // Occasional tiny wild plants and clover-like leaves.
  for (let i = 0; i < 230; i++) {
    const x = groundRandom() * 1024;
    const y = groundRandom() * 1024;
    const size = 1.2 + groundRandom() * 2.5;

    groundCtx.strokeStyle = "rgba(49,83,39,0.72)";
    groundCtx.lineWidth = 0.9;
    groundCtx.beginPath();
    groundCtx.moveTo(x, y + size * 2);
    groundCtx.lineTo(x + (groundRandom() - 0.5) * size, y - size);
    groundCtx.stroke();

    for (let leaf = 0; leaf < 3; leaf++) {
      groundCtx.fillStyle = leaf === 1
        ? "rgba(115,143,69,0.76)"
        : "rgba(76,112,53,0.76)";
      groundCtx.beginPath();
      groundCtx.ellipse(
        x + (groundRandom() - 0.5) * size * 2,
        y - size * 0.35 + (groundRandom() - 0.5) * size,
        size * 0.65,
        size * 0.34,
        groundRandom(),
        0,
        Math.PI * 2
      );
      groundCtx.fill();
    }
  }

  // A few tiny dry leaves and natural twig fragments.
  for (let i = 0; i < 420; i++) {
    const x = groundRandom() * 1024;
    const y = groundRandom() * 1024;
    groundCtx.fillStyle = groundRandom() > 0.5
      ? "rgba(153,112,61,0.55)"
      : "rgba(125,91,55,0.48)";
    groundCtx.beginPath();
    groundCtx.ellipse(x, y, 1 + groundRandom() * 2.2, 0.5 + groundRandom(), groundRandom() * 3, 0, Math.PI * 2);
    groundCtx.fill();
  }

  const groundTexture = new THREE.CanvasTexture(groundCanvas);
  groundTexture.colorSpace = THREE.SRGBColorSpace;
  groundTexture.wrapS = THREE.RepeatWrapping;
  groundTexture.wrapT = THREE.RepeatWrapping;
  groundTexture.repeat.set(5, 5);
  groundTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const groundTopMaterial = new THREE.MeshStandardMaterial({
    map: groundTexture,
    color: 0xffffff,
    roughness: 1,
    metalness: 0
  });
  const groundSoilMaterial = new THREE.MeshStandardMaterial({
    color: 0x493c2b,
    roughness: 1,
    metalness: 0
  });

  // 50km WORLD TERRAIN: flat 32km center, smooth 8m outer slope.
  const worldGroundTexture = groundTexture.clone();
  worldGroundTexture.repeat.set(312.5, 312.5);
  worldGroundTexture.needsUpdate = true;

  const worldGroundMaterial = new THREE.MeshStandardMaterial({
    map: worldGroundTexture,
    color: 0xffffff,
    roughness: 1,
    metalness: 0
  });

  const worldTerrainGeometry = new THREE.BufferGeometry();
  const WORLD_SEGMENTS = 250;
  const WORLD_STEP = 200;
  const WORLD_VERTICES = WORLD_SEGMENTS + 1;
  const worldPositions = [];
  const worldUvs = [];

  for (let j = 0; j <= WORLD_SEGMENTS; j++) {
    const z = -25000 + j * WORLD_STEP;

    for (let i = 0; i <= WORLD_SEGMENTS; i++) {
      const x = -25000 + i * WORLD_STEP;
      worldPositions.push(x, outerTerrainHeightAt(x, z), z);
      worldUvs.push(i / WORLD_SEGMENTS, j / WORLD_SEGMENTS);
    }
  }

  const worldIndices = [];

  for (let j = 0; j < WORLD_SEGMENTS; j++) {
    for (let i = 0; i < WORLD_SEGMENTS; i++) {
      // Leave the original 800m arena completely uncovered.
      if (i >= 123 && i < 127 && j >= 123 && j < 127) continue;

      const a = j * WORLD_VERTICES + i;
      const b = a + 1;
      const c = a + WORLD_VERTICES;
      const d = c + 1;

      worldIndices.push(a, c, b, b, c, d);
    }
  }

  worldTerrainGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(worldPositions, 3)
  );
  worldTerrainGeometry.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(worldUvs, 2)
  );
  worldTerrainGeometry.setIndex(worldIndices);
  worldTerrainGeometry.computeVertexNormals();

  const worldTerrain = new THREE.Mesh(
    worldTerrainGeometry,
    worldGroundMaterial
  );
  worldTerrain.position.set(GRID_CENTER, 0, GRID_CENTER);
  worldTerrain.receiveShadow = true;
  scene.add(worldTerrain);

  const singleFloor = new THREE.Mesh(
    new THREE.BoxGeometry(800, 2.4, 800),
    [
      groundSoilMaterial,
      groundSoilMaterial,
      groundTopMaterial,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      }),
      groundSoilMaterial,
      groundSoilMaterial
    ]
  );
  // Top surface remains exactly at character foot level (y=0).
  singleFloor.position.set(GRID_CENTER, -1.2, GRID_CENTER);
  scene.add(singleFloor);

  // NATURAL SUNKEN CANAL AND POND
  // Cut openings into the ground surface so water sits below ground level.
  const groundSurfaceTexture = groundTexture.clone();
  groundSurfaceTexture.repeat.set(5 / 800, 5 / 800);
  groundSurfaceTexture.needsUpdate = true;

  const groundSurfaceMaterial = groundTopMaterial.clone();
  groundSurfaceMaterial.map = groundSurfaceTexture;
  groundTopMaterial.transparent = true;
  groundTopMaterial.opacity = 0;
  groundTopMaterial.depthWrite = false;

  const terrainShape = new THREE.Shape();
  terrainShape.moveTo(-400, -400);
  terrainShape.lineTo(400, -400);
  terrainShape.lineTo(400, 400);
  terrainShape.lineTo(-400, 400);
  terrainShape.closePath();

  function makeWaterwayShape(points, halfWidth) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(p => new THREE.Vector3(p[0], 0, p[1])),
      false,
      'catmullrom',
      0.35
    );
    const samples = curve.getPoints(90);
    const left = [];
    const right = [];

    for (let i = 0; i < samples.length; i++) {
      const prev = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      left.push([samples[i].x + nx * halfWidth, -(samples[i].z + nz * halfWidth)]);
      right.push([samples[i].x - nx * halfWidth, -(samples[i].z - nz * halfWidth)]);
    }

    const shape = new THREE.Shape();
    shape.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i < left.length; i++) shape.lineTo(left[i][0], left[i][1]);
    for (let i = right.length - 1; i >= 0; i--) shape.lineTo(right[i][0], right[i][1]);
    shape.closePath();
    return shape;
  }

  const canalPath = [
    [-145, -125], [-112, -104], [-83, -77],
    [-54, -48], [-20, -29], [15, -16],
    [48, 2], [72, 29], [91, 58], [111, 83]
  ];

  const canalCutShape = makeWaterwayShape(canalPath, 25);
  terrainShape.holes.push(new THREE.Path(canalCutShape.getPoints(100)));

  const pondCut = new THREE.Path();
  pondCut.absellipse(145, -112, 38, 29, 0, Math.PI * 2, false, 0);
  terrainShape.holes.push(pondCut);

  const sunkenGroundTop = new THREE.Mesh(
    new THREE.ShapeGeometry(terrainShape, 2),
    groundSurfaceMaterial
  );
  sunkenGroundTop.rotation.x = -Math.PI / 2;
  sunkenGroundTop.position.set(GRID_CENTER, 0.006, GRID_CENTER);
  sunkenGroundTop.renderOrder = 1;
  scene.add(sunkenGroundTop);

  const canalWaterMaterial = new THREE.MeshStandardMaterial({
    color: 0x69c9ec,
    roughness: 0.2,
    metalness: 0.08,
    transparent: true,
    opacity: 0.88,
    depthWrite: true,
    side: THREE.DoubleSide
  });

  canalWaterMaterial.userData.waveUniforms = { time: { value: 0 } };
  canalWaterMaterial.onBeforeCompile = shader => {
    shader.uniforms.uCanalTime = canalWaterMaterial.userData.waveUniforms.time;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uCanalTime;'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float waveA = sin(gl_FragCoord.x * 0.035 + uCanalTime * 1.3);
      float waveB = sin(gl_FragCoord.y * 0.045 - uCanalTime * 0.9);
      float shimmer = (waveA + waveB) * 0.035;
      diffuseColor.rgb += vec3(shimmer * 0.45, shimmer * 0.8, shimmer);
      `
    );
  };;
  const pondWaterMaterial = canalWaterMaterial.clone();
  pondWaterMaterial.color.setHex(0x607b78);
  pondWaterMaterial.opacity = 0.78;
  pondWaterMaterial.depthWrite = false;

  // 50km OCEAN SURFACE — keep the existing 800m arena uncovered.
  const oceanWaterMaterial = canalWaterMaterial.clone();
  oceanWaterMaterial.color.setHex(0x174d70);
  oceanWaterMaterial.roughness = 0.26;
  oceanWaterMaterial.metalness = 0.12;
  oceanWaterMaterial.transparent = false;
  oceanWaterMaterial.opacity = 1;
  oceanWaterMaterial.depthWrite = true;

  const oceanShape = new THREE.Shape();
  oceanShape.moveTo(-25000, -25000);
  oceanShape.lineTo(25000, -25000);
  oceanShape.lineTo(25000, 25000);
  oceanShape.lineTo(-25000, 25000);
  oceanShape.closePath();

  const oceanArenaOpening = new THREE.Path();
  oceanArenaOpening.moveTo(-400, -400);
  oceanArenaOpening.lineTo(-400, 400);
  oceanArenaOpening.lineTo(400, 400);
  oceanArenaOpening.lineTo(400, -400);
  oceanArenaOpening.closePath();
  oceanShape.holes.push(oceanArenaOpening);

  const oceanSurface = new THREE.Mesh(
    new THREE.ShapeGeometry(oceanShape, 1),
    oceanWaterMaterial
  );
  oceanSurface.rotation.x = -Math.PI / 2;
  oceanSurface.position.set(GRID_CENTER, -0.18, GRID_CENTER);
  oceanSurface.renderOrder = 0;
  scene.add(oceanSurface);

  // Old upper canal water surface removed.




  // 15 CONTINUOUS NATURAL STEPS AROUND THE COMPLETE CANAL PERIMETER
  const canalBankCurve = new THREE.CatmullRomCurve3(
    canalPath.map(p => new THREE.Vector3(p[0], 0, p[1])),
    false, 'catmullrom', 0.35
  );
  const canalBankSamples = canalBankCurve.getPoints(120);
  const bankPositions = [];
  const bankIndices = [];

  const STEP_COUNT = 15;
  const STEP_WIDTH = 0.8;
  const STEP_DROP = 0.36;

  function makeCanalContour(distance) {
    const left = [];
    const right = [];

    for (let i = 0; i < canalBankSamples.length; i++) {
      const p = canalBankSamples[i];
      const prev = canalBankSamples[Math.max(0, i - 1)];
      const next = canalBankSamples[Math.min(canalBankSamples.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      left.push([p.x + nx * distance, p.z + nz * distance]);
      right.push([p.x - nx * distance, p.z - nz * distance]);
    }

    return left.concat(right.reverse());
  }

  function addCanalStepQuad(a, b, c, d) {
    const n = bankPositions.length / 3;
    bankPositions.push(...a, ...b, ...c, ...d);
    bankIndices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  function canalWorldPoint(point, y) {
    return [GRID_CENTER + point[0], y, GRID_CENTER + point[1]];
  }

  for (let step = 0; step < STEP_COUNT; step++) {
    const outerDistance = 25 - step * STEP_WIDTH;
    const innerDistance = 25 - (step + 1) * STEP_WIDTH;
    const topY = -step * STEP_DROP;
    const lowerY = -(step + 1) * STEP_DROP;

    const outer = makeCanalContour(outerDistance);
    const inner = makeCanalContour(innerDistance);

    for (let i = 0; i < outer.length; i++) {
      const next = (i + 1) % outer.length;

      // Horizontal tread, continuously wrapping around both sides and both ends.
      addCanalStepQuad(
        canalWorldPoint(outer[i], topY),
        canalWorldPoint(outer[next], topY),
        canalWorldPoint(inner[next], topY),
        canalWorldPoint(inner[i], topY)
      );

      // Vertical riser at the inner edge of each step.
      addCanalStepQuad(
        canalWorldPoint(inner[i], topY),
        canalWorldPoint(inner[next], topY),
        canalWorldPoint(inner[next], lowerY),
        canalWorldPoint(inner[i], lowerY)
      );
    }
  }

  const canalBankGeometry = new THREE.BufferGeometry();
  canalBankGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(bankPositions, 3)
  );
  canalBankGeometry.setIndex(bankIndices);
  canalBankGeometry.computeVertexNormals();

  const canalBankMaterial = new THREE.MeshStandardMaterial({
    color: 0x756044,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide
  });

  const canalBanks = new THREE.Mesh(canalBankGeometry, canalBankMaterial);
  canalBanks.renderOrder = 1;
  scene.add(canalBanks);

  const canalBed = new THREE.Mesh(
    new THREE.ShapeGeometry(makeWaterwayShape(canalPath, 13), 32),
    groundSoilMaterial.clone()
  );
  canalBed.rotation.x = -Math.PI / 2;
  canalBed.position.set(GRID_CENTER, -5.4, GRID_CENTER);
  canalBed.renderOrder = 1;
  scene.add(canalBed);

  // Old canal water volume removed; new water will be built later.



  const pondWaterShape = new THREE.Shape();
  pondWaterShape.absellipse(145, -112, 33, 24, 0, Math.PI * 2, false, 0);
  const pondWater = new THREE.Mesh(
    new THREE.ShapeGeometry(pondWaterShape, 32),
    pondWaterMaterial
  );
  pondWater.rotation.x = -Math.PI / 2;
  pondWater.position.set(GRID_CENTER, -0.38, GRID_CENTER);
  pondWater.renderOrder = 2;
  scene.add(pondWater);



  // SKYFALL_TEST_COLONY_HOUSE
  // First playable-house structure: away from canal and pond.
  const testHouse = new THREE.Group();
  testHouse.name = 'SKYFALL_TEST_COLONY_HOUSE';
  testHouse.position.set((580 + WORLD_OFFSET_GRID) * TILE_GAP, 0, (580 + WORLD_OFFSET_GRID) * TILE_GAP);
  const aimWallBlockers=[];

  // HOUSE_PROCEDURAL_PLASTER_TEXTURE
  // Lightweight natural plaster variation for concrete surfaces.
  const housePlasterCanvas = document.createElement('canvas');
  housePlasterCanvas.width = 512;
  housePlasterCanvas.height = 512;

  const housePlasterCtx = housePlasterCanvas.getContext('2d');
  const housePlasterPixels = housePlasterCtx.createImageData(512,512);

  let houseTextureSeed = 731927;
  function houseTextureRandom(){
    houseTextureSeed = (houseTextureSeed * 1664525 + 1013904223) >>> 0;
    return houseTextureSeed / 4294967296;
  }

  for(let i=0;i<512*512;i++){
    const x=i%512;
    const y=Math.floor(i/512);
    const n=houseTextureRandom();

    const broad =
      Math.sin(x*0.018+Math.sin(y*0.012)*1.7)*5.0 +
      Math.cos(y*0.021+Math.sin(x*0.009)*1.3)*3.8;

    const medium =
      Math.sin(x*0.075+y*0.031)*2.2 +
      Math.cos(y*0.063-x*0.027)*1.8;

    const grain=(n-0.5)*13;
    const shade=Math.max(0,Math.min(255,220+broad+medium+grain));
    const warm=(n-0.5)*3.5;
    const p=i*4;

    housePlasterPixels.data[p]=shade+warm;
    housePlasterPixels.data[p+1]=shade;
    housePlasterPixels.data[p+2]=shade-warm;
    housePlasterPixels.data[p+3]=255;
  }
  housePlasterCtx.putImageData(housePlasterPixels,0,0);

  const housePlasterTexture = new THREE.CanvasTexture(housePlasterCanvas);
  housePlasterTexture.colorSpace = THREE.SRGBColorSpace;
  housePlasterTexture.wrapS = THREE.RepeatWrapping;
  housePlasterTexture.wrapT = THREE.RepeatWrapping;
  housePlasterTexture.repeat.set(2,2);
  housePlasterTexture.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());

  const houseConcrete = new THREE.MeshStandardMaterial({
    color: 0xaaa18e, map: housePlasterTexture, roughness: 0.96, metalness: 0
  });
  const houseDarkConcrete = new THREE.MeshStandardMaterial({
    color: 0x756e61, map: housePlasterTexture, roughness: 1, metalness: 0
  });
  // HOUSE_PROCEDURAL_BRICK_TEXTURE
  // Repeating clay-brick pattern with visible mortar joints.
  const houseBrickCanvas = document.createElement('canvas');
  houseBrickCanvas.width = 512;
  houseBrickCanvas.height = 512;
  const houseBrickCtx = houseBrickCanvas.getContext('2d');

  // Warm beige mortar, closer to the surrounding natural plaster.
  houseBrickCtx.fillStyle = '#aa9b87';
  houseBrickCtx.fillRect(0,0,512,512);

  let brickSeed = 918273;
  function brickRandom(){
    brickSeed = (brickSeed * 1664525 + 1013904223) >>> 0;
    return brickSeed / 4294967296;
  }

  for(let row=0;row<16;row++){
    const offset = row%2 ? -32 : 0;
    for(let col=-1;col<9;col++){
      const x=col*64+offset+3;
      const y=row*32+2;
      // Muted terracotta with subtle variation between individual bricks.
      const shade=Math.floor(112+brickRandom()*30);
      const red=shade;
      const green=Math.floor(shade*0.75);
      const blue=Math.floor(shade*0.62);

      houseBrickCtx.fillStyle='rgb('+red+','+green+','+blue+')';
      houseBrickCtx.fillRect(x,y,59,27);

      // Soft dusty wash helps the brick sit naturally against the plaster.
      houseBrickCtx.fillStyle='rgba(205,184,155,0.08)';
      houseBrickCtx.fillRect(x+1,y+1,57,25);

      houseBrickCtx.fillStyle='rgba(255,225,195,0.10)';
      houseBrickCtx.fillRect(x+3,y+3,53,2);

      // Very subtle irregular dusty weathering near brick edges.
      for(let mark=0;mark<7;mark++){
        const edgeX=x+2+brickRandom()*55;
        const edgeY=brickRandom()>0.5
          ? y+2+brickRandom()*3
          : y+22+brickRandom()*3;
        const markW=1.5+brickRandom()*5;
        const markH=1+brickRandom()*2;
        houseBrickCtx.fillStyle='rgba(218,199,174,0.10)';
        houseBrickCtx.fillRect(edgeX,edgeY,markW,markH);
      }
    }
  }

  const houseBrickTexture = new THREE.CanvasTexture(houseBrickCanvas);
  houseBrickTexture.colorSpace = THREE.SRGBColorSpace;
  houseBrickTexture.wrapS = THREE.RepeatWrapping;
  houseBrickTexture.wrapT = THREE.RepeatWrapping;
  houseBrickTexture.repeat.set(1,1);
  houseBrickTexture.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());

  const houseBrick = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: houseBrickTexture, roughness: 1, metalness: 0
  });
  const houseFloorMat = new THREE.MeshStandardMaterial({
    color: 0x887f70, roughness: 1, metalness: 0
  });

  function houseBox(w,h,d,x,y,z,material=houseConcrete){
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w,h,d), material
    );
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    testHouse.add(mesh);
    return mesh;
  }

  function houseWallX(z,y,width,height,thickness=0.34,x=0,material=houseConcrete){
    const mesh=houseBox(width,height,thickness,x,y,z,material);
    aimWallBlockers.push(mesh);
  }

  function houseWallZ(x,y,depth,height,thickness=0.34,z=0,material=houseConcrete){
    const mesh=houseBox(thickness,height,depth,x,y,z,material);
    aimWallBlockers.push(mesh);
  }

  function houseFrontWall(z,baseY,openDoor=true){
    const h=3.05, mid=baseY+h/2;
    if(!openDoor){
      houseWallX(z,mid,20,h,0.34,0,houseConcrete);
      return;
    }
    const door=2.5;
    houseWallX(z,mid,8.75,h,0.34,-5.625);
    houseWallX(z,mid,8.75,h,0.34,5.625);
    houseWallX(z,baseY+2.68,door,0.74,0.34,0,houseDarkConcrete);
  }

  function houseBackWall(z,baseY){
    const h=3.05, mid=baseY+h/2;
    houseWallX(z,mid,6.4,h,0.34,-6.8);
    houseWallX(z,mid,6.4,h,0.34,6.8);
    houseWallX(z,baseY+0.48,7.2,0.96,0.34,0,houseBrick);
    houseWallX(z,baseY+2.58,7.2,0.94,0.34,0);
  }

  // Single open doorway frame; no door or shutter.
  function houseDoorFrame(z,baseY){
    houseBox(0.16,3.05,0.52,-1.25,baseY+1.525,z,houseDarkConcrete);
    houseBox(0.16,3.05,0.52,1.25,baseY+1.525,z,houseDarkConcrete);
    houseBox(2.66,0.16,0.52,0,baseY+2.97,z,houseDarkConcrete);
  }

  // Open side peek-window frames; no glass or shutters.
  function houseSideWindowFrames(x,baseY){
    for(const [a,b] of [[-4.4,-2.0],[2.0,4.4]]){
      houseBox(0.48,1.13,0.16,x,baseY+1.525,a,houseDarkConcrete);
      houseBox(0.48,1.13,0.16,x,baseY+1.525,b,houseDarkConcrete);
      houseBox(0.48,0.14,b-a,x,baseY+1.00,(a+b)/2,houseDarkConcrete);
      houseBox(0.48,0.14,b-a,x,baseY+2.05,(a+b)/2,houseDarkConcrete);
    }
  }

  // Open rear peek-window frame; no glass or shutters.
  function houseBackWindowFrame(z,baseY){
    houseBox(0.16,1.15,0.48,-3.6,baseY+1.535,z,houseDarkConcrete);
    houseBox(0.16,1.15,0.48,3.6,baseY+1.535,z,houseDarkConcrete);
    houseBox(7.35,0.14,0.48,0,baseY+1.00,z,houseDarkConcrete);
    houseBox(7.35,0.14,0.48,0,baseY+2.07,z,houseDarkConcrete);
  }

  function houseSideWall(x,baseY){
    const h=3.05;
    const openings=[[-4.4,-2.0],[2.0,4.4]];
    let cursor=-8;
    for(const [a,b] of openings){
      const len=a-cursor;
      if(len>0) houseWallZ(x,baseY+h/2,len,h,0.34,cursor+len/2);
      houseWallZ(x,baseY+0.48,b-a,0.96,0.34,(a+b)/2,houseBrick);
      houseWallZ(x,baseY+2.57,b-a,0.96,0.34,(a+b)/2);
      cursor=b;
    }
    if(cursor<8){
      const len=8-cursor;
      houseWallZ(x,baseY+h/2,len,h,0.34,cursor+len/2);
    }
  }

  // HOUSE_INTERIOR_STONE_TILES
  // Subtle warm stone tile pattern for interior floors.
  const houseTileCanvas = document.createElement('canvas');
  houseTileCanvas.width = 512;
  houseTileCanvas.height = 512;
  const houseTileCtx = houseTileCanvas.getContext('2d');

  houseTileCtx.fillStyle = '#a99f8d';
  houseTileCtx.fillRect(0,0,512,512);

  let tileSeed = 582731;
  function houseTileRandom(){
    tileSeed = (tileSeed * 1664525 + 1013904223) >>> 0;
    return tileSeed / 4294967296;
  }

  for(let y=0;y<512;y+=64){
    for(let x=0;x<512;x+=64){
      const shade = Math.floor(151+houseTileRandom()*17);
      const r = shade;
      const g = Math.floor(shade*0.96);
      const b = Math.floor(shade*0.88);

      const gradient = houseTileCtx.createLinearGradient(
        x+2,y+2,x+62,y+62
      );
      gradient.addColorStop(0,'rgb('+Math.min(255,r+5)+','+
        Math.min(255,g+5)+','+Math.min(255,b+5)+')');
      gradient.addColorStop(1,'rgb('+Math.max(0,r-5)+','+
        Math.max(0,g-5)+','+Math.max(0,b-5)+')');

      houseTileCtx.fillStyle=gradient;
      houseTileCtx.fillRect(x+2,y+2,60,60);

      for(let mark=0;mark<95;mark++){
        const px=x+3+houseTileRandom()*58;
        const py=y+3+houseTileRandom()*58;
        const tone=houseTileRandom()>0.5?255:65;
        houseTileCtx.fillStyle='rgba('+tone+','+tone+','+tone+',0.045)';
        houseTileCtx.fillRect(px,py,1.2,1.2);
      }
    }
  }

  const houseTileTexture = new THREE.CanvasTexture(houseTileCanvas);
  houseTileTexture.colorSpace = THREE.SRGBColorSpace;
  houseTileTexture.wrapS = THREE.RepeatWrapping;
  houseTileTexture.wrapT = THREE.RepeatWrapping;
  houseTileTexture.repeat.set(2,2);
  houseTileTexture.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());

  const houseInteriorTileMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: houseTileTexture,
    roughness: 0.92,
    metalness: 0
  });

  // Ground-floor tile surface.
  houseBox(19.55,0.025,15.55,0,0.172,0,houseInteriorTileMat);

  // Upper-floor tile surfaces, preserving the stairwell opening.
  houseBox(1.65,0.025,15.55,-9.0,3.432,0,houseInteriorTileMat);
  houseBox(9.65,0.025,15.55,5.0,3.432,0,houseInteriorTileMat);
  houseBox(7.65,0.025,2.85,-4.0,3.432,-6.375,houseInteriorTileMat);
  houseBox(7.65,0.025,9.55,-4.0,3.432,3.025,houseInteriorTileMat);
  houseBox(0.55,0.025,2.45,-0.36,3.432,-3.35,houseInteriorTileMat);

  // Ground-floor slab and exterior walls.
  houseBox(20,0.28,16,0,0.02,0,houseFloorMat);
  houseFrontWall(8,0.16);
  houseBackWall(-8,0.16);
  houseSideWall(-10,0.16);
  houseSideWall(10,0.16);
  houseDoorFrame(8,0.16);
  // HOUSE_ENTRANCE_STEPS
  // Broad, low concrete entrance steps outside the ground-floor doorway.
  const houseEntranceStepMat = new THREE.MeshStandardMaterial({
    color: 0xaaa18f,
    map: housePlasterTexture,
    roughness: 0.97,
    metalness: 0
  });

  // Raised threshold directly at the open doorway.
  houseBox(2.72,0.06,0.42,0,0.15,8.22,houseEntranceStepMat);

  // Two shallow steps descending toward the front yard.
  houseBox(3.05,0.16,0.52,0,0.08,8.68,houseEntranceStepMat);
  houseBox(3.38,0.16,0.58,0,0.00,9.20,houseEntranceStepMat);
  // HOUSE_ENTRANCE_STEP_EDGE_DETAILS
  // Thin decorative stone lines, flush with each step surface.
  const houseEntranceEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x958b79,
    roughness: 1,
    metalness: 0
  });

  // Threshold edge details.
  for(const x of [-1.3425,1.3425]){
    houseBox(0.035,0.008,0.38,x,0.184,8.22,houseEntranceEdgeMat);
  }

  // First step edge details.
  for(const x of [-1.5075,1.5075]){
    houseBox(0.035,0.008,0.48,x,0.164,8.68,houseEntranceEdgeMat);
  }

  // Outer step edge details.
  for(const x of [-1.6725,1.6725]){
    houseBox(0.035,0.008,0.54,x,0.084,9.20,houseEntranceEdgeMat);
  }


  houseBackWindowFrame(-8,0.16);
  houseSideWindowFrames(-10,0.16);
  houseSideWindowFrames(10,0.16);

  // Ground-floor interior room divider with a wide passage.
  // Ground-floor divider removed: keep the entire hall open.
  // Front-center divider wall removed for a clear entrance path.
  // Ground-floor divider header removed: open hall.

  // Upper-floor slab: split around the stairwell opening.
  // Upper floor slab, with stairwell opening aligned to staircase.
  houseBox(2.0,0.28,16,-9.0,3.28,0,houseFloorMat);
  houseBox(10.0,0.28,16,5.0,3.28,0,houseFloorMat);
  houseBox(8.0,0.28,3.25,-4.0,3.28,-6.375,houseFloorMat);
  houseBox(8.0,0.28,9.95,-4.0,3.28,3.025,houseFloorMat);
  // Small upper landing connecting the final stair to the upper floor.
  houseBox(0.72,0.28,2.8,-0.36,3.28,-3.35,houseFloorMat);

  // Upper-floor exterior walls, with open peek apertures.
  houseFrontWall(8,3.42,false);
  houseBackWall(-8,3.42);
  houseSideWall(-10,3.42);
  houseSideWall(10,3.42);

  houseBackWindowFrame(-8,3.42);
  houseSideWindowFrames(-10,3.42);
  houseSideWindowFrames(10,3.42);

  // Upper-floor internal cover/divider, leaving a passage.
  houseWallZ(3.2,5.0,5.6,2.9,0.26,-5.0,houseBrick);
  houseWallZ(3.2,5.0,5.6,2.9,0.26,5.0,houseBrick);
  houseWallZ(3.2,5.95,4.4,0.8,0.26,0,houseConcrete);

  // HOUSE_STAIR_TREAD_FINISH
  // Subtle stone finish on each open staircase tread.
  const houseStairTreadMat = new THREE.MeshStandardMaterial({
    color: 0x756b59,
    roughness: 0.96,
    metalness: 0
  });

  // HOUSE_INTERIOR_PLASTER
  // Warm matte plaster finish on both faces of interior divider walls.
  const houseInteriorPlasterMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc9,
    map: housePlasterTexture,
    roughness: 0.98,
    metalness: 0
  });



  // Ground-floor divider walls.
  for(const z of []){
    for(const x of [-0.15,0.15]){
      houseBox(0.035,2.92,5.62,x,1.68,z,houseInteriorPlasterMat);
    }
  }

  // Upper-floor divider walls.
  for(const z of [-5.0,5.0]){
    for(const x of [3.05,3.35]){
      houseBox(0.035,2.78,5.42,x,5.0,z,houseInteriorPlasterMat);
    }
  }

  // Solid stepped staircase leading from ground floor to upper floor.
  for(let i=0;i<16;i++){
    const rise=0.16+(i+1)*(3.26/16);
    houseBox(0.46,rise,2.25,-7.25+i*0.42,rise/2,-3.35,houseDarkConcrete);
    houseBox(0.46,0.035,2.27,-7.25+i*0.42,rise+0.005,-3.35,houseStairTreadMat);
  }

  // One solid plaster side wall alongside the staircase.
  // The opposite side and overhead remain completely open.
  const stairSideWall=houseBox(6.76,3.26,0.18,-4.10,1.79,-4.565,houseConcrete);
  aimWallBlockers.push(stairSideWall);

  // Open staircase: one side wall only; no railing or overhead obstruction.

  // HOUSE_CEILING_FINISH
  // Thin matte plaster finish beneath the existing ceiling slabs.
  const houseCeilingMat = new THREE.MeshStandardMaterial({
    color: 0xfff4df,
    map: housePlasterTexture,
    roughness: 0.99,
    metalness: 0,
    emissive: 0x665b43,
    emissiveIntensity: 0.24
  });

  // Ground-floor ceiling: underside of the upper-floor slab sections.
  houseBox(1.88,0.025,15.75,-9.0,3.125,0,houseCeilingMat);
  houseBox(9.88,0.025,15.75,5.0,3.125,0,houseCeilingMat);
  houseBox(7.88,0.025,3.0,-4.0,3.125,-6.375,houseCeilingMat);
  houseBox(7.88,0.025,9.7,-4.0,3.125,3.025,houseCeilingMat);
  houseBox(0.62,0.025,2.65,-0.36,3.125,-3.35,houseCeilingMat);

  // Upper-floor ceiling: underside of the existing roof slab.
  houseBox(19.65,0.025,15.65,0,6.445,0,houseCeilingMat);

  // HOUSE_RECESSED_LIGHTS
  // Small warm recessed ceiling fixtures; no hanging parts.
  const houseLightTrimMat = new THREE.MeshStandardMaterial({
    color: 0xaaa18e,
    roughness: 0.82,
    metalness: 0.08
  });

  const houseWarmLightMat = new THREE.MeshStandardMaterial({
    color: 0xffe2a8,
    emissive: 0xffbd62,
    emissiveIntensity: 0.55,
    roughness: 0.38,
    metalness: 0
  });

  function houseRecessedLight(x,y,z){
    const trim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16,0.16,0.035,20),
      houseLightTrimMat
    );
    trim.position.set(x,y,z);
    testHouse.add(trim);

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105,0.105,0.018,20),
      houseWarmLightMat
    );
    lens.position.set(x,y-0.021,z);
    testHouse.add(lens);
  }

  // Ground-floor lights: only ceiling sections with full overhead slabs.
  for(const z of [-5.8,0,5.8]){
    houseRecessedLight(-9.0,3.105,z);
    houseRecessedLight(5.0,3.105,z);
  }
  for(const z of [-6.2,6.2]){
    houseRecessedLight(-4.0,3.105,z);
  }

  // Upper-floor ceiling lights.
  for(const x of [-7.0,0,7.0]){
    for(const z of [-5.8,0,5.8]){
      houseRecessedLight(x,6.425,z);
    }
  }

  // HOUSE_CEILING_BEAMS
  // Shallow RCC ceiling beams; stairwell remains completely open.
  const houseCeilingBeamMat = new THREE.MeshStandardMaterial({
    color: 0xb8b1a3,
    map: housePlasterTexture,
    roughness: 0.98,
    metalness: 0
  });

  // Ground-floor ceiling beams, stopping before the stairwell.
  houseBox(0.22,0.12,15.5,-8.0,3.035,0,houseCeilingBeamMat);
  houseBox(0.22,0.12,15.5,9.0,3.035,0,houseCeilingBeamMat);

  // Short transverse beams on the broad ceiling sections only.
  for(const z of [-6.0,0.0,6.0]){
    houseBox(1.8,0.12,0.22,-9.0,3.035,z,houseCeilingBeamMat);
    houseBox(9.8,0.12,0.22,5.0,3.035,z,houseCeilingBeamMat);
  }

  // Upper-floor ceiling beams beneath the roof slab.
  for(const z of [-6.0,0.0,6.0]){
    houseBox(19.4,0.12,0.22,0,6.355,z,houseCeilingBeamMat);
  }
  houseBox(0.22,0.12,15.2,-9.0,6.355,0,houseCeilingBeamMat);
  houseBox(0.22,0.12,15.2,9.0,6.355,0,houseCeilingBeamMat);

  // Roof slab and low parapet: visible cover around the upper level.
  houseBox(20,0.32,16,0,6.62,0,houseDarkConcrete);
  houseBox(20,0.9,0.34,0,7.22,-8,houseConcrete);
  houseBox(20,0.9,0.34,0,7.22,8,houseConcrete);
  houseBox(0.34,0.9,16,-10,7.22,0,houseConcrete);
  houseBox(0.34,0.9,16,10,7.22,0,houseConcrete);

  // HOUSE_PARAPET_WEATHERING
  // Very subtle rain marks on the parapet faces, away from the roof walkway.
  const houseParapetWeatherMat = new THREE.MeshStandardMaterial({
    color: 0x918979,
    map: housePlasterTexture,
    roughness: 1,
    transparent: true,
    opacity: 0.16,
    depthWrite: false
  });

  for(const p of [
    [-7.2,7.02,0.34,0.42],[-3.4,7.12,0.22,0.34],
    [2.8,7.00,0.28,0.48],[7.1,7.10,0.36,0.38]
  ]){
    houseBox(p[2],p[3],0.012,p[0],p[1],-8.176,houseParapetWeatherMat);
    houseBox(p[2],p[3],0.012,p[0],p[1],8.176,houseParapetWeatherMat);
  }

  for(const x of [-10.176,10.176]){
    for(const p of [
      [-5.8,7.02,0.34,0.42],[-2.0,7.12,0.22,0.34],
      [2.4,7.00,0.28,0.48],[5.8,7.10,0.36,0.38]
    ]){
      houseBox(0.012,p[3],p[2],x,p[1],p[0],houseParapetWeatherMat);
    }
  }

  // HOUSE_ROOF_COPING_DETAILS
  // Slightly overhanging RCC caps along all four parapet walls.
  const houseRoofCopingMat = new THREE.MeshStandardMaterial({
    color: 0xb0a795,
    map: housePlasterTexture,
    roughness: 0.98,
    metalness: 0
  });

  houseBox(20.38,0.14,0.58,0,7.74,-8,houseRoofCopingMat);
  houseBox(20.38,0.14,0.58,0,7.74,8,houseRoofCopingMat);
  houseBox(0.58,0.14,15.55,-10,7.74,0,houseRoofCopingMat);
  houseBox(0.58,0.14,15.55,10,7.74,0,houseRoofCopingMat);

  // HOUSE_ROOFTOP_WATER_TANK
  // Compact rooftop plastic water tank on a raised concrete plinth.
  const houseTankBaseMat = new THREE.MeshStandardMaterial({
    color: 0x928a7a,
    roughness: 0.98
  });

  const houseTankMat = new THREE.MeshStandardMaterial({
    color: 0x30383b,
    roughness: 0.72,
    metalness: 0.04
  });

  const houseTankLidMat = new THREE.MeshStandardMaterial({
    color: 0x454d50,
    roughness: 0.78
  });

  // Rear-left roof corner, safely inside the parapet.
  houseBox(2.5,0.22,2.5,-7.0,6.89,-5.0,houseTankBaseMat);

  const houseWaterTank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92,0.98,2.05,24,1,false),
    houseTankMat
  );
  houseWaterTank.position.set(-7.0,8.025,-5.0);
  testHouse.add(houseWaterTank);

  const houseWaterTankLid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.94,0.94,0.10,24),
    houseTankLidMat
  );
  houseWaterTankLid.position.set(-7.0,9.10,-5.0);
  testHouse.add(houseWaterTankLid);

  // Small raised circular lid cap.
  const houseTankCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25,0.25,0.10,16),
    houseTankLidMat
  );
  houseTankCap.position.set(-7.0,9.195,-5.0);
  testHouse.add(houseTankCap);

  // HOUSE_ROOF_MAINTENANCE
  // Low concrete service platform beside the rooftop water tank.
  const houseRoofServiceMat = new THREE.MeshStandardMaterial({
    color: 0x9d9585,
    map: housePlasterTexture,
    roughness: 0.98,
    metalness: 0
  });

  houseBox(3.8,0.10,2.0,-3.35,6.73,-5.0,houseRoofServiceMat);

  // Two narrow raised inspection slabs.

  // HOUSE_TANK_DETAILS
  // Subtle moulded reinforcement ribs around the plastic tank.
  const houseTankRibMat = new THREE.MeshStandardMaterial({
    color: 0x41494b,
    roughness: 0.76,
    metalness: 0.03
  });

  for(const y of [7.41,7.98,8.55]){
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(0.94,0.035,8,32),
      houseTankRibMat
    );
    rib.rotation.x = Math.PI/2;
    rib.position.set(-7.0,y,-5.0);
    testHouse.add(rib);
  }

  // Small side outlet and short downward pipe.
  const houseTankPipeMat = new THREE.MeshStandardMaterial({
    color: 0x777b78,
    roughness: 0.68,
    metalness: 0.18
  });

  const tankOutlet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075,0.075,0.34,12),
    houseTankPipeMat
  );
  tankOutlet.rotation.z = Math.PI/2;
  tankOutlet.position.set(-5.92,7.41,-5.0);
  testHouse.add(tankOutlet);

  const tankDownPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055,0.055,0.52,12),
    houseTankPipeMat
  );
  tankDownPipe.position.set(-5.76,7.13,-5.0);
  testHouse.add(tankDownPipe);

  // HOUSE_ROOF_VENTILATION
  // Compact roof vent with a weather cap, away from the open roof route.
  const houseRoofVentMat = new THREE.MeshStandardMaterial({
    color: 0x77766e,
    roughness: 0.82,
    metalness: 0.12
  });

  const houseRoofVentBaseMat = new THREE.MeshStandardMaterial({
    color: 0xaaa18f,
    map: housePlasterTexture,
    roughness: 0.98
  });

  houseBox(0.72,0.12,0.72,7.0,6.84,-6.0,houseRoofVentBaseMat);

  const houseRoofVentCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.19,0.025,8,24),
    houseRoofVentBaseMat
  );
  houseRoofVentCollar.rotation.x = Math.PI/2;
  houseRoofVentCollar.position.set(7.0,6.91,-6.0);
  testHouse.add(houseRoofVentCollar);

  const houseRoofVent = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13,0.15,1.05,16),
    houseRoofVentMat
  );
  houseRoofVent.position.set(7.0,7.425,-6.0);
  testHouse.add(houseRoofVent);

  const houseRoofVentCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25,0.25,0.10,16),
    houseRoofVentMat
  );
  houseRoofVentCap.position.set(7.0,7.975,-6.0);
  testHouse.add(houseRoofVentCap);

  // HOUSE_WALL_WEATHERING
  // Soft, irregular aged-plaster marks near exterior wall bases.
  const houseWeatheringMat = new THREE.MeshStandardMaterial({
    color: 0xaaa08e,
    map: housePlasterTexture,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });

  function houseWeatherMark(w,h,x,y,z,side='front'){
    const mark = houseBox(
      side==='side'?0.018:w,
      h,
      side==='side'?w:0.018,
      x,y,z,
      houseWeatheringMat
    );
    mark.rotation.z = (Math.random()-0.5)*0.10;
    mark.rotation.y = (Math.random()-0.5)*0.035;
  }

  // Front facade: keep the entrance clear.
  for(const p of [
    [-8.0,0.52,1.15,0.30],[-6.2,0.61,0.72,0.42],
    [-4.5,0.49,0.55,0.24],[4.4,0.55,0.68,0.32],
    [6.4,0.62,0.95,0.38],[8.1,0.50,0.48,0.25]
  ]){
    houseWeatherMark(p[2],p[3],p[0],p[1],8.185);
  }

  // HOUSE_ENTRANCE_GROUND_WEATHERING
  // Subtle worn-concrete marks immediately outside the entrance steps.
  for(const p of [
    [-0.92,0.055,0.46,0.10],
    [0.78,0.052,0.38,0.085]
  ]){
    const mark = houseBox(p[2],0.006,p[3],p[0],p[1],9.62,houseWeatheringMat);
    mark.rotation.y = (Math.random()-0.5)*0.08;
  }

  // Rear facade.
  for(const p of [
    [-8.0,0.52,1.2,0.30],[-5.2,0.60,1.0,0.38],
    [0,0.50,1.4,0.26],[5.3,0.58,0.9,0.34],
    [8.0,0.49,1.1,0.28]
  ]){
    houseWeatherMark(p[2],p[3],p[0],p[1],-8.185);
  }

  // Side facades: below the open window sills.
  for(const x of [-10.185,10.185]){
    for(const p of [
      [-6.1,0.53,0.95,0.30],[-3.0,0.61,0.72,0.38],
      [0.2,0.49,1.15,0.25],[3.4,0.58,0.82,0.34],
      [6.2,0.51,0.68,0.28]
    ]){
      houseWeatherMark(p[3],p[2],x,p[1],p[0],'side');
    }
  }

  // HOUSE_WINDOW_SILLS
  // Shallow concrete sill ledges beneath open side peek windows.
  const houseWindowSillMat = new THREE.MeshStandardMaterial({
    color: 0xb5ad9d,
    map: housePlasterTexture,
    roughness: 0.97,
    metalness: 0
  });

  for(const baseY of [0.16,3.42]){
    for(const x of [-10,10]){
      for(const z of [-3.2,3.2]){
        // Narrow ledge projects outward without closing the opening.
        houseBox(0.62,0.12,2.55,x+(x<0?-0.24:0.24),baseY+1.00,z,houseWindowSillMat);
      }
    }

    // Rear wide peek opening sill.
    houseBox(7.45,0.12,0.48,0,baseY+1.00,-8.24,houseWindowSillMat);
  }

  // HOUSE_ENTRANCE_WALL_LIGHTS
  // Compact outdoor wall lanterns beside both open entrances.
  const houseLanternBodyMat = new THREE.MeshStandardMaterial({
    color: 0x393b38,
    roughness: 0.72,
    metalness: 0.32
  });

  const houseLanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffd99a,
    emissive: 0xffa94d,
    emissiveIntensity: 0.65,
    roughness: 0.45
  });

  for(const baseY of [0.16,3.42]){
    for(const x of [-1.85,1.85]){
      const lampY = baseY + 2.12;

      houseBox(0.34,0.10,0.12,x,lampY+0.34,8.28,houseLanternBodyMat);
      houseBox(0.28,0.42,0.10,x,lampY,8.30,houseLanternGlassMat);
      houseBox(0.38,0.07,0.16,x,lampY-0.24,8.30,houseLanternBodyMat);
      houseBox(0.38,0.07,0.16,x,lampY+0.24,8.30,houseLanternBodyMat);
      houseBox(0.07,0.42,0.14,x-0.17,lampY,8.30,houseLanternBodyMat);
      houseBox(0.07,0.42,0.14,x+0.17,lampY,8.30,houseLanternBodyMat);
    }
  }

  // Exposed brick corner bands add natural material variation.
  for(const x of [-9.72,9.72]){
    for(const z of [-7.72,7.72]){
      houseBox(0.42,1.1,0.42,x,0.72,z,houseBrick);
      houseBox(0.42,1.1,0.42,x,3.98,z,houseBrick);
    }
  }

  // HOUSE_FRONT_BRICK_ACCENTS
  // Small exposed-brick facade panels between RCC vertical accents.
  for(const y of [1.68,4.94]){
    for(const x of [-5.9,5.9]){
      houseBox(1.25,1.35,0.08,x,y,8.205,houseBrick);
    }
  }

  // HOUSE_REAR_BRICK_ACCENTS
  // Matching brick panels on solid wall sections beside rear peek openings.
  for(const y of [1.68,4.94]){
    for(const x of [-7.8,7.8]){
      houseBox(1.25,1.35,0.08,x,y,-8.205,houseBrick);
    }
  }

  // HOUSE_RCC_FACADE_PILLARS
  const housePillarMat = new THREE.MeshStandardMaterial({
    color: 0x968f81, roughness: 0.97, metalness: 0
  });

  // HOUSE_FLOOR_RCC_SEPARATION_BAND
  // Slim warm-concrete band following the exterior upper-floor slab edge.
  houseBox(20.0,0.12,0.08,0,3.30,8.205,housePillarMat);
  houseBox(20.0,0.12,0.08,0,3.30,-8.205,housePillarMat);
  houseBox(0.08,0.12,16.0,-10.205,3.30,0,housePillarMat);
  houseBox(0.08,0.12,16.0,10.205,3.30,0,housePillarMat);

  // Subtle vertical RCC facade strips at the four corners.
  for(const x of [-9.78,9.78]){
    for(const z of [-7.82,7.82]){
      houseBox(0.22,2.95,0.22,x,1.68,z,housePillarMat);
      houseBox(0.22,2.95,0.22,x,4.94,z,housePillarMat);
    }
  }

  // Narrow vertical accents on the front facade, away from the doorway.
  for(const x of [-7.8,-4.0,4.0,7.8]){
    houseBox(0.12,2.9,0.12,x,1.68,8.19,housePillarMat);
    houseBox(0.12,2.9,0.12,x,4.94,8.19,housePillarMat);
  }

  // HOUSE_SIDE_BRICK_ACCENTS
  // Small exterior brick panels between the two open peek-windows.
  for(const y of [1.68,4.94]){
    for(const x of [-10.205,10.205]){
      houseBox(0.08,1.35,1.25,x,y,0,houseBrick);
    }
  }

  // HOUSE_WINDOW_CHAJJAS
  const houseChajjaMat = new THREE.MeshStandardMaterial({
    color: 0xaaa391, roughness: 0.96, metalness: 0
  });

  for(const baseY of [0.16,3.42]){
    // Projecting sunshades above both side peek-window openings.
    for(const x of [-10.28,10.28]){
      for(const z of [-3.2,3.2]){
        houseBox(0.78,0.13,2.62,x,baseY+2.20,z,houseChajjaMat);
      }
    }

    // Continuous sunshade above the rear peek-window.
    houseBox(7.65,0.13,0.78,0,baseY+2.20,-8.28,houseChajjaMat);
  }

  // HOUSE_RAISED_PLINTH_DETAILS
  // Continuous low RCC foundation around the house exterior.
  const housePlinthMat = new THREE.MeshStandardMaterial({
    color: 0x827d70,
    roughness: 0.98,
    metalness: 0
  });

  // Split front plinth around the open entrance.
  houseBox(8.73,0.34,0.48,-5.725,0.17,8.02,housePlinthMat);
  houseBox(8.73,0.34,0.48,5.725,0.17,8.02,housePlinthMat);
  houseBox(20.18,0.34,0.48,0,0.17,-8.02,housePlinthMat);
  houseBox(0.48,0.34,15.55,-10.02,0.17,0,housePlinthMat);
  houseBox(0.48,0.34,15.55,10.02,0.17,0,housePlinthMat);

  // HOUSE_RAINWATER_DRAINPIPES
  // Two restrained PVC rainwater downpipes at rear exterior corners.
  const houseDrainPipeMat = new THREE.MeshStandardMaterial({
    color: 0x625f56,
    roughness: 0.82,
    metalness: 0
  });

  for(const x of [-9.72,9.72]){
    // Vertical pipe along the rear wall.
    houseBox(0.13,7.05,0.13,x,3.67,-8.28,houseDrainPipeMat);

    // Short outlet bend near ground level.
    houseBox(0.13,0.13,0.55,x,0.22,-8.05,houseDrainPipeMat);
  }

  // HOUSE_DRAIN_OUTLET_WEATHERING
  // Faint damp marks directly below the rear rainwater outlets.
  const houseDrainDampMat = new THREE.MeshStandardMaterial({
    color: 0x625f55,
    map: housePlasterTexture,
    roughness: 1,
    transparent: true,
    opacity: 0.20,
    depthWrite: false
  });

  for(const x of [-9.72,9.72]){
    houseBox(0.52,0.025,0.018,x,0.025,-8.275,houseDrainDampMat);
    houseBox(0.30,0.018,0.018,x+0.10,0.055,-8.275,houseDrainDampMat);
  }

  // HOUSE_DRAINPIPE_CLAMPS
  // Small metal brackets securing each rainwater downpipe.
  const houseDrainClampMat = new THREE.MeshStandardMaterial({
    color: 0x77766f,
    roughness: 0.72,
    metalness: 0.28
  });

  for(const x of [-9.72,9.72]){
    for(const y of [0.75,2.8,4.9,6.85]){
      houseBox(0.22,0.075,0.20,x,y,-8.34,houseDrainClampMat);
    }

    // Rounded-looking lower elbow connector.
    const drainElbow = new THREE.Mesh(
      new THREE.TorusGeometry(0.16,0.065,8,16,Math.PI/2),
      houseDrainPipeMat
    );
    drainElbow.rotation.y = Math.PI/2;
    drainElbow.position.set(x,0.34,-8.16);
    testHouse.add(drainElbow);
  }

  // HOUSE_FACADE_BELT_DETAILS
  // Continuous architectural band between the two storeys.
  const houseFacadeBand = new THREE.MeshStandardMaterial({
    color: 0xb8ad98, roughness: 0.94, metalness: 0
  });

  // Front and rear horizontal separation bands.
  houseBox(20.15,0.13,0.16,0,3.31,8.08,houseFacadeBand);
  houseBox(20.15,0.13,0.16,0,3.31,-8.08,houseFacadeBand);

  // Both side separation bands.
  houseBox(0.16,0.13,16.15,-10.08,3.31,0,houseFacadeBand);
  houseBox(0.16,0.13,16.15,10.08,3.31,0,houseFacadeBand);

  // HOUSE_INTERIOR_SKIRTING
  // Dark stone skirting along the interior perimeter walls.
  const houseSkirtingMat = new THREE.MeshStandardMaterial({
    color: 0x655f53,
    roughness: 0.96,
    metalness: 0
  });

  for(const baseY of [0.16,3.42]){
    const trimY = baseY + 0.13;

    // Front wall: keep the central entrance completely open.
    for(const x of [-5.625,5.625]){
      houseBox(8.75,0.18,0.12,x,trimY,7.78,houseSkirtingMat);
    }

    // Rear wall: follow the solid sections and low peek sill.
    houseBox(6.4,0.18,0.12,-6.8,trimY,-7.78,houseSkirtingMat);
    houseBox(7.2,0.18,0.12,0,trimY,-7.78,houseSkirtingMat);
    houseBox(6.4,0.18,0.12,6.8,trimY,-7.78,houseSkirtingMat);

    // Both side walls: low trim beneath the open peek gaps.
    for(const x of [-9.78,9.78]){
      houseBox(0.12,0.18,15.6,x,trimY,0,houseSkirtingMat);
    }
  }

  // Matching stone skirting along the staircase side wall.
  houseBox(6.70,0.16,0.12,-4.10,0.24,-4.565,houseSkirtingMat);

  // HOUSE_INTERIOR_CORNICE
  // Slim plaster trim at the wall-ceiling junctions.
  const houseCorniceMat = new THREE.MeshStandardMaterial({
    color: 0xc9bda8,
    map: housePlasterTexture,
    roughness: 0.97,
    metalness: 0
  });

  // HOUSE_UPPER_FRONT_WALL_MATCHING_TRIM
  // Interior skirting and upper cornice on the newly closed upper front wall.
  houseBox(19.96,0.18,0.12,0,3.55,7.78,houseSkirtingMat);
  houseBox(19.96,0.10,0.16,0,6.33,7.78,houseCorniceMat);

  for(const baseY of [0.16,3.42]){
    const topY = baseY + 2.91;

    // Front wall: leave the central entrance clear.
    for(const x of [-5.625,5.625]){
      houseBox(8.75,0.10,0.16,x,topY,7.78,houseCorniceMat);
    }

    // Rear wall: follow the solid side sections.
    houseBox(6.4,0.10,0.16,-6.8,topY,-7.78,houseCorniceMat);
    houseBox(6.4,0.10,0.16,6.8,topY,-7.78,houseCorniceMat);

    // Side walls: short sections around the open peek gaps.
    for(const x of [-9.78,9.78]){
      for(const z of [-6.0,0.0,6.0]){
        houseBox(0.16,0.10,3.0,x,topY,z,houseCorniceMat);
      }
    }
  }

  // HOUSE_ROOM_OPENING_FRAMES
  // Single stone trim fitted to the actual passage openings.
  const houseRoomFrameMat = new THREE.MeshStandardMaterial({
    color: 0x9b907d,
    roughness: 0.96,
    metalness: 0
  });

  // Ground-floor passage frame removed: entire hall remains open.

  // Upper-floor passage: opening height about 2.0m.
  for(const z of [-2.2,2.2]){
    houseBox(0.34,1.96,0.12,3.2,4.53,z,houseRoomFrameMat);
  }
  houseBox(0.34,0.14,4.4,3.2,5.57,0,houseRoomFrameMat);

  scene.add(testHouse);

  floorPlatforms[0] = singleFloor;
  singleFloor.userData.impactBaseY = singleFloor.position.y;
  singleFloor.userData.damageUntil = 0;
  singleFloor.userData.damagePower = 0;

  const energyStrips = [];
  const atmosphereLights = [
    new THREE.PointLight(floorGlowColors[0], 5.0, 18, 2)
  ];
  atmosphereLights[0].position.set(GRID_CENTER, 1.5, GRID_CENTER);
  scene.add(atmosphereLights[0]);

  // Removed obsolete multi-floor pillar geometry.

  function makePlayer(color) {
    const group = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.23, 0.55, 4, 8),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.42,
        metalness: 0.15
      })
    );
    body.position.y = 0.48;
    group.add(body);

    const chestPivot=new THREE.Group();
    chestPivot.position.set(0,0.73,0);
    group.add(chestPivot);

    const chestArmor=new THREE.Mesh(
      new THREE.SphereGeometry(0.235,16,12),
      new THREE.MeshStandardMaterial({
        color:0x263d50,
        roughness:0.48,
        metalness:0.22
      })
    );
    chestArmor.scale.set(1.0,0.78,0.72);
    chestArmor.position.y=0.015;
    chestPivot.add(chestArmor);
    chestArmor.visible=false;

    const chestCore=new THREE.Mesh(
      new THREE.BoxGeometry(0.12,0.19,0.035),
      new THREE.MeshStandardMaterial({
        color:0x087fa8,
        metalness:0.55,
        roughness:0.28,
        emissive:0x063b55,
        emissiveIntensity:0.28
      })
    );
    chestCore.position.set(0,0.015,0.17);
    chestPivot.add(chestCore);
    chestCore.visible=false;

    // Realistic tactical jacket made from cloth
    const jacketMaterial=new THREE.MeshStandardMaterial({
      color:0x26313b,roughness:0.94,metalness:0
    });
    const jacketSeamMaterial=new THREE.MeshStandardMaterial({
      color:0x53606a,roughness:0.9
    });
    // Natural human torso: broad shoulders, shaped chest and tapered waist
    const torsoGeometry=new THREE.BufferGeometry();
    const torsoRings=[
      {y:-0.235,rx:0.155,rz:0.112},
      {y:-0.185,rx:0.170,rz:0.120},
      {y:-0.105,rx:0.188,rz:0.130},
      {y:-0.025,rx:0.215,rz:0.140},
      {y:0.055,rx:0.245,rz:0.148},
      {y:0.125,rx:0.258,rz:0.142},
      {y:0.185,rx:0.220,rz:0.122},
      {y:0.225,rx:0.145,rz:0.098}
    ];
    const torsoVertices=[];
    const torsoIndices=[];
    const torsoSegments=32;

    for(const ring of torsoRings){
      for(let j=0;j<torsoSegments;j++){
        const a=j/torsoSegments*Math.PI*2;
        torsoVertices.push(
          Math.cos(a)*ring.rx,
          ring.y,
          Math.sin(a)*ring.rz
        );
      }
    }

    for(let r=0;r<torsoRings.length-1;r++){
      for(let j=0;j<torsoSegments;j++){
        const a=r*torsoSegments+j;
        const b=r*torsoSegments+(j+1)%torsoSegments;
        const c=(r+1)*torsoSegments+(j+1)%torsoSegments;
        const d=(r+1)*torsoSegments+j;
        torsoIndices.push(a,d,b,b,d,c);
      }
    }

    torsoGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(torsoVertices,3)
    );
    torsoGeometry.setIndex(torsoIndices);
    torsoGeometry.computeVertexNormals();

    const jacket=new THREE.Mesh(torsoGeometry,jacketMaterial);
    jacket.position.set(0,-0.005,0.005);
    chestPivot.add(jacket);
    // Natural athletic chest and tapered waist under the cloth jacket
    for(const side of [-1,1]){
      const chestContour=new THREE.Mesh(
        new THREE.SphereGeometry(0.125,16,12),
        jacketMaterial
      );
      chestContour.scale.set(1,0.68,0.34);
      chestContour.position.set(side*0.105,0.045,0.145);
      chestPivot.add(chestContour);
      chestContour.visible=false;
    }

    const waistShape=new THREE.Mesh(
      new THREE.SphereGeometry(0.205,18,14),
      jacketMaterial
    );
    waistShape.scale.set(0.88,0.82,0.72);
    waistShape.position.set(0,-0.145,0.015);
    chestPivot.add(waistShape);
    waistShape.visible=false;

    // Subtle shoulder-to-chest fabric seams
    for(const side of [-1,1]){
      const seam=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.003,0.16,3,6),
        jacketSeamMaterial
      );
      seam.position.set(side*0.17,0.105,0.142);
      seam.rotation.z=side*-0.48;
      chestPivot.add(seam);

      // Natural shoulder yoke seam on the jacket
      const yokeSeam=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0028,0.12,3,8),
        jacketSeamMaterial
      );
      yokeSeam.position.set(side*0.15,0.15,0.095);
      yokeSeam.rotation.z=side*-0.35;
      chestPivot.add(yokeSeam);
    }


    // Front zipper and collar
    const zipper=new THREE.Mesh(
      new THREE.BoxGeometry(0.009,0.30,0.012),
      jacketSeamMaterial
    );
    zipper.position.set(0,-0.015,0.197);
    chestPivot.add(zipper);

    for(const side of [-1,1]){
      const collar=new THREE.Mesh(
        new THREE.BoxGeometry(0.095,0.075,0.035),
        jacketMaterial
      );
      collar.position.set(side*0.052,0.155,0.17);
      collar.rotation.z=side*-0.20;
      chestPivot.add(collar);

      const pocket=new THREE.Mesh(
        new THREE.BoxGeometry(0.105,0.105,0.018),
        jacketSeamMaterial
      );
      pocket.position.set(side*0.125,-0.035,0.176);
      chestPivot.add(pocket);

      const pocketFlap=new THREE.Mesh(
        new THREE.BoxGeometry(0.112,0.025,0.022),
        jacketMaterial
      );
      pocketFlap.position.set(side*0.125,0.015,0.19);
      chestPivot.add(pocketFlap);

      // Subtle natural jacket folds
      for(let i=0;i<2;i++){
        const fold=new THREE.Mesh(
          new THREE.BoxGeometry(0.006,0.10,0.008),
          jacketSeamMaterial
        );
        fold.position.set(side*(0.075+i*0.035),-0.12,0.185);
        fold.rotation.z=side*0.12;
        chestPivot.add(fold);
      }
    }

    group.userData.skyfallChest=chestPivot;

    const legMaterial = new THREE.MeshStandardMaterial({
      color:0x30363d,
      roughness:0.96,
      metalness:0
    });

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.125, 0.34, 0.02);
    const leftLegMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.073, 0.25, 5, 10),
      legMaterial
    );
    leftLegMesh.position.y = -0.16;
    leftLeg.add(leftLegMesh);
    group.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.125, 0.34, 0.02);
    const rightLegMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.073, 0.25, 5, 10),
      legMaterial
    );

    // Tailored trouser seams and cargo pockets
    const trouserSeamMaterial=new THREE.MeshStandardMaterial({
      color:0x59616a,roughness:0.96
    });
    function addTrouserDetails(leg,side){
      const pocket=new THREE.Mesh(
        new THREE.BoxGeometry(0.105,0.115,0.025),
        legMaterial
      );
      pocket.position.set(side*0.065,-0.13,0.067);
      leg.add(pocket);

      const flap=new THREE.Mesh(
        new THREE.BoxGeometry(0.108,0.022,0.03),
        trouserSeamMaterial
      );
      flap.position.set(side*0.065,-0.075,0.075);
      leg.add(flap);

      const outerSeam=new THREE.Mesh(
        new THREE.BoxGeometry(0.007,0.24,0.008),
        trouserSeamMaterial
      );
      outerSeam.position.set(side*0.068,-0.16,0.066);
      leg.add(outerSeam);

      for(let i=0;i<2;i++){
        const fold=new THREE.Mesh(
          new THREE.BoxGeometry(0.075,0.009,0.009),
          trouserSeamMaterial
        );
        fold.position.set(side*0.012,-0.245+i*0.025,0.064);
        fold.rotation.z=side*0.08;
        leg.add(fold);
      }
    }
    addTrouserDetails(leftLeg,-1);
    addTrouserDetails(rightLeg,1);
    rightLegMesh.position.y = -0.16;
    rightLeg.add(rightLegMesh);
    group.add(rightLeg);

    const bootMaterial = new THREE.MeshStandardMaterial({
      color:0x18232d,
      roughness:0.72,
      metalness:0.12
    });
    const soleMaterial = new THREE.MeshStandardMaterial({
      color:0x080d13,
      roughness:0.9
    });
    function makeTacticalBoot(){
      const foot=new THREE.Group();
      foot.position.set(0,-0.29,0.055);

      const sole=new THREE.Mesh(
        new THREE.BoxGeometry(0.155,0.035,0.29),
        soleMaterial
      );
      sole.position.set(0,-0.065,0.035);
      foot.add(sole);

      const boot=new THREE.Mesh(
        new THREE.BoxGeometry(0.145,0.105,0.255),
        bootMaterial
      );
      boot.position.set(0,-0.012,0.025);
      foot.add(boot);

      const toe=new THREE.Mesh(
        new THREE.SphereGeometry(1,12,8),
        bootMaterial
      );
      toe.scale.set(0.071,0.049,0.085);
      toe.position.set(0,-0.018,0.135);
      foot.add(toe);

      const heel=new THREE.Mesh(
        new THREE.BoxGeometry(0.12,0.07,0.075),
        bootMaterial
      );
      heel.position.set(0,-0.005,-0.095);
      foot.add(heel);

      return foot;
    }

    const leftFoot=makeTacticalBoot();
    const rightFoot=makeTacticalBoot();
    leftLeg.add(leftFoot);
    rightLeg.add(rightFoot);

    const kneeMaterial=new THREE.MeshStandardMaterial({
      color:0x263746,roughness:0.58,metalness:0.18
    });
    function makeLowerLeg(){
      const pivot=new THREE.Group();
      pivot.position.y=-0.19;

      const knee=new THREE.Mesh(
        new THREE.SphereGeometry(0.070,16,12),
        kneeMaterial
      );
      knee.position.y=0.015;
      pivot.add(knee);

      const calf=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.062,0.18,5,10),
        legMaterial
      );
      calf.position.y=-0.105;
      pivot.add(calf);

      const shinGuard=new THREE.Mesh(
        new THREE.BoxGeometry(0.095,0.15,0.035),
        kneeMaterial
      );
      shinGuard.position.set(0,-0.105,0.061);
      pivot.add(shinGuard);

      return pivot;
    }
    const leftCalf=makeLowerLeg();
    const rightCalf=makeLowerLeg();
    leftLeg.add(leftCalf);
    rightLeg.add(rightCalf);

    const armMaterial = new THREE.MeshStandardMaterial({
      color:0x26313b,
      roughness:0.94,
      metalness:0
    });

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.30, 0.76, 0.04);
    const leftArmMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.071, 0.24, 5, 10),
      armMaterial
    );
    leftArmMesh.position.y = -0.08;
    leftArm.add(leftArmMesh);
    group.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.30, 0.76, 0.04);
    const rightArmMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.071, 0.24, 5, 10),
      armMaterial
    );
    rightArmMesh.position.y = -0.08;
    rightArm.add(rightArmMesh);
    group.add(rightArm);

    const muscleMaterial=new THREE.MeshStandardMaterial({
      color,
      roughness:0.58,
      metalness:0.06
    });

    function addArmMuscles(arm){
      const bicep=new THREE.Mesh(
        new THREE.SphereGeometry(0.075,12,10),
        muscleMaterial
      );
      bicep.position.set(0,-0.105,0.045);
      bicep.scale.set(0.82,1.18,0.72);
      arm.add(bicep);

      const tricep=new THREE.Mesh(
        new THREE.SphereGeometry(0.071,12,10),
        muscleMaterial
      );
      tricep.position.set(0,-0.115,-0.038);
      tricep.scale.set(0.78,1.12,0.68);
      arm.add(tricep);

      return {bicep,tricep};
    }

    const leftArmMuscles=addArmMuscles(leftArm);
    const rightArmMuscles=addArmMuscles(rightArm);

    // Keep upper-arm anatomy covered by natural cloth sleeves
    for(const muscles of [leftArmMuscles,rightArmMuscles]){
      muscles.bicep.visible=false;
      muscles.tricep.visible=false;
    }

    const sleeveDetailMaterial=new THREE.MeshStandardMaterial({
      color:0x59616a,roughness:0.96,metalness:0
    });

    function addSleeveFolds(arm){
      for(let i=0;i<3;i++){
        const fold=new THREE.Mesh(
          new THREE.TorusGeometry(0.073-i*0.003,0.0035,5,18),
          sleeveDetailMaterial
        );
        fold.position.set(0,-0.17-i*0.035,0);
        fold.rotation.x=Math.PI/2;
        arm.add(fold);
      }
    }
    addSleeveFolds(leftArm);
    addSleeveFolds(rightArm);

    const shoulderJointMaterial=new THREE.MeshStandardMaterial({
      color:0x263d50,
      roughness:0.5,
      metalness:0.24
    });
    const shoulderTrimMaterial=new THREE.MeshStandardMaterial({
      color:0x087fa8,
      roughness:0.32,
      metalness:0.48,
      emissive:0x063b55,
      emissiveIntensity:0.16
    });

    function addShoulderJoint(arm,side){
      const joint=new THREE.Mesh(
        new THREE.SphereGeometry(0.105,14,12),
        shoulderJointMaterial
      );
      joint.position.set(0,0.015,0.015);
      joint.scale.set(1,0.88,0.92);
      arm.add(joint);

      const pad=new THREE.Mesh(
        new THREE.SphereGeometry(0.105,14,10),
        shoulderTrimMaterial
      );
      pad.position.set(side*0.012,0.045,0.045);
      pad.scale.set(1.08,0.48,0.78);
      arm.add(pad);
      return {joint,pad};
    }

    const leftShoulder=addShoulderJoint(leftArm,-1);
    const rightShoulder=addShoulderJoint(rightArm,1);

    // Remove hard sci-fi shoulder armor
    for(const shoulder of [leftShoulder,rightShoulder]){
      shoulder.joint.visible=false;
      shoulder.pad.visible=false;
    }

    const shoulderClothMaterial=new THREE.MeshStandardMaterial({
      color:0x26313b,roughness:0.96,metalness:0
    });
    for(const arm of [leftArm,rightArm]){
      const shoulderCap=new THREE.Mesh(
        new THREE.SphereGeometry(0.092,16,12),
        shoulderClothMaterial
      );
      shoulderCap.scale.set(1.12,0.92,1.02);
      shoulderCap.position.set(0,0.015,0.012);
      arm.add(shoulderCap);

      // Natural rounded upper-arm cloth sleeve
      const upperSleeve = new THREE.Mesh(
        new THREE.SphereGeometry(0.078, 20, 16),
        shoulderClothMaterial
      );
      upperSleeve.scale.set(1.08, 1.55, 1.02);
      upperSleeve.position.set(0, -0.105, 0.008);
      arm.add(upperSleeve);

      // Soft shoulder-to-sleeve fabric transition
      const sleeveSeam = new THREE.Mesh(
        new THREE.TorusGeometry(0.079, 0.0028, 6, 20),
        sleeveDetailMaterial
      );
      sleeveSeam.position.set(0, -0.025, 0.008);
      sleeveSeam.rotation.x = Math.PI / 2;
      arm.add(sleeveSeam);
    }

    function makeForearm(){
      const pivot=new THREE.Group();
      pivot.position.y=-0.20;
      const elbow=new THREE.Mesh(
        new THREE.SphereGeometry(0.078,10,8),
        armMaterial
      );
      pivot.add(elbow);
      const forearm=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.058,0.17,5,10),
        armMaterial
      );
      forearm.position.y=-0.105;
      pivot.add(forearm);

      // Natural tapered forearm cloth silhouette
      const forearmShape = new THREE.Mesh(
        new THREE.SphereGeometry(0.066, 18, 14),
        armMaterial
      );
      forearmShape.scale.set(0.96, 1.48, 0.92);
      forearmShape.position.set(0, -0.105, 0.006);
      pivot.add(forearmShape);

      // Soft rounded elbow transition
      const elbowShape = new THREE.Mesh(
        new THREE.SphereGeometry(0.071, 16, 12),
        armMaterial
      );
      elbowShape.scale.set(0.96, 0.82, 0.90);
      elbowShape.position.set(0, 0.005, 0.006);
      pivot.add(elbowShape);

      const forearmMuscle=new THREE.Mesh(
        new THREE.SphereGeometry(0.061,12,10),
        armMaterial
      );
      forearmMuscle.position.set(0,-0.105,0.035);
      forearmMuscle.scale.set(0.82,1.35,0.72);
      pivot.add(forearmMuscle);

      const wristJoint=new THREE.Mesh(
        new THREE.SphereGeometry(0.061,12,10),
        armMaterial
      );
      wristJoint.position.set(0,-0.225,0.025);
      wristJoint.scale.set(1,0.82,0.9);
      pivot.add(wristJoint);

      const wristGuard=new THREE.Mesh(
        new THREE.TorusGeometry(0.061,0.012,8,16),
        shoulderTrimMaterial
      );
      wristGuard.position.set(0,-0.205,0.025);
      wristGuard.rotation.x=Math.PI/2;
      pivot.add(wristGuard);
      wristGuard.visible=false;

      // Soft fabric creases around the forearm
      for(let i=0;i<2;i++){
        const crease=new THREE.Mesh(
          new THREE.TorusGeometry(0.061-i*0.003,0.003,5,16),
          sleeveDetailMaterial
        );
        crease.position.set(0,-0.13-i*0.045,0);
        crease.rotation.x=Math.PI/2;
        pivot.add(crease);
      }

      return pivot;
    }

    const leftElbow=makeForearm();
    const rightElbow=makeForearm();
    leftArm.add(leftElbow);
    rightArm.add(rightElbow);

    const gloveMaterial = new THREE.MeshStandardMaterial({
      color:0xc58e70,metalness:0,roughness:0.88
    });

    function makeGloveHand(side){
      const hand=new THREE.Group();
      const palm=new THREE.Mesh(
        new THREE.SphereGeometry(0.075,16,12),
        gloveMaterial
      );
      palm.scale.set(0.88,0.78,0.62);
      palm.position.set(0,-0.355,0.085);
      hand.add(palm);

      const fingers=[];
      const fingerLengths=[0.078,0.098,0.09,0.072];
      for(let i=0;i<4;i++){
        const finger=new THREE.Group();
        finger.position.set((i-1.5)*0.034,-0.39,0.135);
        const length=fingerLengths[i];

        const proximal=new THREE.Mesh(
          new THREE.CapsuleGeometry(0.013,length*0.29,4,8),
          gloveMaterial
        );
        proximal.position.y=-length*0.22;
        finger.add(proximal);

        const distal=new THREE.Mesh(
          new THREE.CapsuleGeometry(0.011,length*0.22,4,8),
          gloveMaterial
        );
        distal.position.set(0,-length*0.57,0.002);
        finger.add(distal);
        finger.userData.distalJoint=distal;

        const knuckle=new THREE.Mesh(
          new THREE.SphereGeometry(0.014,8,8),
          gloveMaterial
        );
        knuckle.position.y=-length*0.40;
        finger.add(knuckle);

        hand.add(finger);
        fingers.push(finger);
      }
      hand.userData.fingers=fingers;

      const thumb=new THREE.Group();
      thumb.position.set(side*0.068,-0.35,0.12);

      const thumbBase=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.018,0.045,5,9),
        gloveMaterial
      );
      thumbBase.rotation.z=side*-0.72;
      thumbBase.position.set(side*0.012,-0.018,0.005);
      thumb.add(thumbBase);

      const thumbTip=new THREE.Mesh(
        new THREE.SphereGeometry(0.018,10,8),
        gloveMaterial
      );
      thumbTip.position.set(side*0.038,-0.048,0.018);
      thumb.add(thumbTip);

      const thumbJoint=new THREE.Mesh(
        new THREE.SphereGeometry(0.016,10,8),
        gloveMaterial
      );
      thumbJoint.position.set(side*0.024,-0.031,0.012);
      thumb.add(thumbJoint);

      thumb.rotation.z=side*0.42;
      hand.add(thumb);
      hand.userData.thumb=thumb;
      return hand;
    }

    const leftHand=makeGloveHand(-1);
    const rightHand=makeGloveHand(1);
    leftHand.position.y=0.20;
    rightHand.position.y=0.425;
    leftElbow.add(leftHand);
    rightElbow.add(rightHand);

    const neckPivot=new THREE.Group();
    neckPivot.position.set(0,0.88,0);
    group.add(neckPivot);

    const neck=new THREE.Mesh(
      new THREE.CylinderGeometry(0.055,0.065,0.17,16),
      new THREE.MeshStandardMaterial({
        color:0x263746,
        roughness:0.62,
        metalness:0.16
      })
    );
    neck.position.y=0.015;
    neckPivot.add(neck);

    const neckCollar=new THREE.Mesh(
      new THREE.TorusGeometry(0.095,0.025,8,16),
      new THREE.MeshStandardMaterial({
        color:0x087fa8,
        metalness:0.45,
        roughness:0.35
      })
    );
    neckCollar.rotation.x=Math.PI/2;
    neckCollar.position.y=-0.055;
    neckPivot.add(neckCollar);
    neckCollar.visible=false;

    const headPivot=new THREE.Group();
    headPivot.scale.setScalar(0.52);
    neckPivot.add(headPivot);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0xe8c6a2,
        roughness: 0.65
      })
    );
    head.position.y=0.14;
    headPivot.add(head);

    // Realistic human face details
    const skinMaterial=new THREE.MeshStandardMaterial({
      color:0xe8c6a2,roughness:0.82,metalness:0
    });
    // Match the neck to the face skin tone
    neck.material=skinMaterial;

    // Subtle natural skin variation
    const cheekSkinMaterial=new THREE.MeshStandardMaterial({
      color:0xd99c83,roughness:0.92,metalness:0
    });
    const skinHighlightMaterial=new THREE.MeshStandardMaterial({
      color:0xf0c9a9,roughness:0.88,metalness:0
    });

    const hairMaterial=new THREE.MeshStandardMaterial({
      color:0x211a17,roughness:0.9,metalness:0
    });
    const hairStrandMaterial=new THREE.MeshStandardMaterial({
      color:0x38271f,roughness:0.94,metalness:0
    });
    const hairHighlightMaterial=new THREE.MeshStandardMaterial({
      color:0x493329,roughness:0.92,metalness:0
    });

    const eyeWhite=new THREE.MeshStandardMaterial({
      color:0xf4eee5,roughness:0.42
    });
    const irisMaterial=new THREE.MeshStandardMaterial({
      color:0x563b25,roughness:0.35
    });
    const pupilMaterial=new THREE.MeshBasicMaterial({color:0x100c0a});
    const browMaterial=new THREE.MeshStandardMaterial({
      color:0x30231d,roughness:0.95
    });
    const lipMaterial=new THREE.MeshStandardMaterial({
      color:0x925d55,roughness:0.85
    });

    function facePart(geometry,material,x,y,z,sx=1,sy=1,sz=1){
      const part=new THREE.Mesh(geometry,material);
      part.position.set(x,y,z);
      part.scale.set(sx,sy,sz);
      headPivot.add(part);
      return part;
    }

    // Natural neck contours and subtle tendons
    for(const side of [-1,1]){
      const tendon=facePart(
        new THREE.CapsuleGeometry(0.012,0.105,4,7),
        skinMaterial,side*0.043,0.005,0.067,1,1,0.75
      );
      tendon.rotation.z=side*0.16;
    }

    // Natural hair volume and front hairline
    facePart(new THREE.SphereGeometry(0.205,20,14),hairMaterial,
      0,0.295,-0.018,1,0.58,0.96);
    facePart(new THREE.SphereGeometry(0.105,16,10),hairMaterial,
      0,0.315,0.125,1,0.52,0.72);

    // Fine individual strands across the crown
    for(let i=0;i<9;i++){
      const strand=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0045,0.075,3,6),
        i%3===0?hairHighlightMaterial:hairStrandMaterial
      );
      strand.position.set(
        -0.105+i*0.026,
        0.385+Math.sin(i*0.48)*0.009,
        0.035+Math.sin(i*0.35)*0.012
      );
      strand.rotation.z=1.25+Math.sin(i*0.4)*0.18;
      headPivot.add(strand);
    }

    // Fine swept strands along the front hairline
    for(let i=0;i<7;i++){
      const strand=new THREE.Mesh(
        new THREE.CapsuleGeometry(0.0035,0.052,3,6),
        i%2===0?hairHighlightMaterial:hairStrandMaterial
      );
      strand.position.set(
        -0.105+i*0.034,
        0.302+Math.sin(i*0.55)*0.012,
        0.176
      );
      strand.rotation.z=-0.45+i*0.13;
      headPivot.add(strand);
    }

    // Subtle forehead expression contours
    const foreheadLineMaterial=new THREE.MeshStandardMaterial({
      color:0xd8b69b,roughness:0.96
    });
    for(let lineIndex=0;lineIndex<2;lineIndex++){
      facePart(
        new THREE.SphereGeometry(0.052,12,8),
        foreheadLineMaterial,0,0.265-lineIndex*0.018,0.153,
        0.78,0.055,0.12
      );
    }

    // Natural sideburns and temple hair
    for(const side of [-1,1]){
      const sideburn=facePart(
        new THREE.SphereGeometry(0.075,14,10),
        hairMaterial,side*0.184,0.125,0.055,0.34,1.05,0.62
      );
      sideburn.rotation.z=side*-0.12;

      const templeHair=facePart(
        new THREE.SphereGeometry(0.095,14,10),
        hairMaterial,side*0.17,0.225,-0.005,0.48,0.85,0.82
      );
      templeHair.rotation.z=side*0.16;
    }

    // Layered side-swept forehead fringe
    const fringeLeft=facePart(
      new THREE.SphereGeometry(0.09,16,10),
      hairMaterial,-0.065,0.278,0.158,0.78,0.30,0.48
    );
    fringeLeft.rotation.z=-0.22;

    const fringeCenter=facePart(
      new THREE.SphereGeometry(0.085,16,10),
      hairMaterial,0.025,0.292,0.17,0.72,0.27,0.42
    );
    fringeCenter.rotation.z=0.12;

    const fringeRight=facePart(
      new THREE.SphereGeometry(0.075,14,10),
      hairMaterial,0.105,0.30,0.145,0.68,0.24,0.40
    );
    fringeRight.rotation.z=0.30;

    // Natural ear rim and inner ear structure
    const earRimMaterial=new THREE.MeshStandardMaterial({
      color:0xd8ad91,roughness:0.9
    });
    const earShadowMaterial=new THREE.MeshStandardMaterial({
      color:0x986e5c,roughness:0.95
    });

    for(const side of [-1,1]){
      const earRim=facePart(
        new THREE.TorusGeometry(0.036,0.008,7,18),
        earRimMaterial,side*0.205,0.145,0.025
      );
      earRim.scale.set(0.78,1.25,0.7);
      earRim.rotation.z=side*-0.12;

      const innerEar=facePart(
        new THREE.SphereGeometry(0.021,10,8),
        earShadowMaterial,side*0.208,0.145,0.037,0.48,1.15,0.35
      );
      innerEar.rotation.z=side*0.12;

      facePart(
        new THREE.SphereGeometry(0.012,9,7),
        earRimMaterial,side*0.205,0.112,0.035,0.8,0.7,0.55
      );
    }

    // Fine hairline edge beneath the front hair
    for(const side of [-1,1]){
      const hairline=facePart(
        new THREE.SphereGeometry(0.052,12,8),
        hairMaterial,side*0.105,0.258,0.112,0.72,0.18,0.28
      );
      hairline.rotation.z=side*0.18;
    }

    // Ears
    for(const side of [-1,1]){
      facePart(new THREE.SphereGeometry(0.052,12,10),skinMaterial,
        side*0.205,0.135,0.005,0.72,1.05,0.62);
      facePart(new THREE.SphereGeometry(0.023,10,8),lipMaterial,
        side*0.218,0.135,0.025,0.55,0.8,0.5);

      // Eyes, irises and pupils
      facePart(new THREE.SphereGeometry(0.037,14,10),eyeWhite,
        side*0.078,0.185,0.174,1,0.72,0.42);
      facePart(new THREE.SphereGeometry(0.019,12,10),irisMaterial,
        side*0.078,0.184,0.190,1,1,0.5);
      facePart(new THREE.SphereGeometry(0.009,10,8),pupilMaterial,
        side*0.078,0.184,0.199,1,1,0.5);

      // Natural upper and lower eyelids
      const upperLid=facePart(
        new THREE.TorusGeometry(0.030,0.006,6,18,Math.PI),
        skinMaterial,side*0.078,0.185,0.188
      );
      upperLid.rotation.z=Math.PI;

      const lowerLid=facePart(
        new THREE.TorusGeometry(0.030,0.005,6,18,Math.PI),
        skinMaterial,side*0.078,0.184,0.187
      );

      // Subtle upper eyelid crease
      const eyeCrease=facePart(
        new THREE.SphereGeometry(0.034,12,8),
        skinMaterial,side*0.078,0.218,0.169,1,0.13,0.24
      );


      // Natural eyebrow arch and fine hair strokes
      const browArch=facePart(
        new THREE.SphereGeometry(0.043,12,8),
        browMaterial,side*0.078,0.231,0.176,1.08,0.22,0.30
      );
      browArch.rotation.z=side*-0.10;

      for(let hairIndex=0;hairIndex<4;hairIndex++){
        const browHair=facePart(
          new THREE.CapsuleGeometry(0.0022,0.018,2,5),
          hairMaterial,
          side*(0.052+hairIndex*0.014),
          0.238+Math.sin(hairIndex/3*Math.PI)*0.004,
          0.181
        );
        browHair.rotation.z=side*(0.22+hairIndex*0.06);
      }

      // Natural eyebrows
      const brow=facePart(new THREE.SphereGeometry(0.044,12,8),browMaterial,
        side*0.078,0.231,0.169,1,0.24,0.38);
      brow.rotation.z=side*-0.10;
    }

    // Nose bridge and tip
    facePart(new THREE.SphereGeometry(0.027,12,10),skinMaterial,
      0,0.135,0.192,0.72,1.55,0.85);
    facePart(new THREE.SphereGeometry(0.034,12,10),skinMaterial,
      0,0.105,0.211,1,0.72,0.9);

    // Natural nose wings and nostrils
    for(const side of [-1,1]){
      facePart(
        new THREE.SphereGeometry(0.019,10,8),
        skinMaterial,side*0.025,0.095,0.207,1.15,0.72,0.8
      );
      facePart(
        new THREE.SphereGeometry(0.008,10,8),
        browMaterial,side*0.018,0.088,0.216,1,0.55,0.35
      );
    }

    // Defined natural upper and lower lips
    facePart(
      new THREE.SphereGeometry(0.035,14,8),
      lipMaterial,0,0.056,0.187,1.12,0.22,0.38
    );
    facePart(
      new THREE.SphereGeometry(0.034,14,8),
      lipMaterial,0,0.043,0.184,1.05,0.24,0.34
    );

    // Subtle philtrum above the upper lip
    for(const side of [-1,1]){
      const philtrum=facePart(
        new THREE.SphereGeometry(0.008,8,6),
        skinMaterial,side*0.009,0.075,0.188,0.7,1.4,0.6
      );
      philtrum.rotation.z=side*0.12;
    }

    // Soft natural cheek warmth
    for(const side of [-1,1]){
      facePart(
        new THREE.SphereGeometry(0.052,12,8),
        cheekSkinMaterial,side*0.125,0.105,0.176,1.1,0.48,0.20
      );
      facePart(
        new THREE.SphereGeometry(0.018,10,8),
        skinHighlightMaterial,side*0.105,0.145,0.178,1,0.35,0.18
      );
    }

    // Natural cheek and jaw contours
    for(const side of [-1,1]){
      const cheek=facePart(
        new THREE.SphereGeometry(0.085,14,10),
        skinMaterial,side*0.112,0.085,0.135,0.82,0.58,0.52
      );
      cheek.rotation.z=side*-0.12;

      const jaw=facePart(
        new THREE.SphereGeometry(0.095,14,10),
        skinMaterial,side*0.085,0.025,0.105,0.72,0.62,0.58
      );
      jaw.rotation.z=side*0.18;
    }

    // Lips and subtle chin
    facePart(new THREE.SphereGeometry(0.043,14,8),lipMaterial,
      0,0.055,0.184,1,0.24,0.35);
    facePart(new THREE.SphereGeometry(0.105,14,10),skinMaterial,
      0,-0.005,0.115,0.78,0.38,0.58);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.09, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0x07111b,
        metalness: 0.7,
        roughness: 0.2
      })
    );
    visor.position.set(0, 1.04, 0.18);
    visor.visible=false;
    group.add(visor);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.34, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    group.add(ring);
    const gun = new THREE.Group();

    const gunBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.16,0.17,0.38),
      new THREE.MeshStandardMaterial({color:0x173b52,metalness:0.72,roughness:0.24})
    );
    gunBody.position.z=0.12;
    gun.add(gunBody);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055,0.07,0.48,12),
      new THREE.MeshStandardMaterial({color:0x63dfff,metalness:0.55,roughness:0.2})
    );
    barrel.rotation.x=Math.PI/2;
    barrel.position.z=0.43;
    gun.add(barrel);

    const nozzle = new THREE.Mesh(
      new THREE.TorusGeometry(0.075,0.018,8,16),
      new THREE.MeshBasicMaterial({color:0x9beeff})
    );
    nozzle.position.z=0.68;
    gun.add(nozzle);

    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.11,0.22,0.13),
      new THREE.MeshStandardMaterial({color:0x102333})
    );
    grip.position.set(0,-0.15,0.08);
    gun.add(grip);

    const magazine=new THREE.Group();
    const magazineBody=new THREE.Mesh(
      new THREE.BoxGeometry(0.115,0.22,0.14),
      new THREE.MeshStandardMaterial({
        color:0x087fa8,metalness:0.48,roughness:0.28,
        emissive:0x063b55,emissiveIntensity:0.35
      })
    );
    magazineBody.position.y=-0.10;
    magazine.add(magazineBody);
    const magazineBase=new THREE.Mesh(
      new THREE.BoxGeometry(0.13,0.035,0.15),
      new THREE.MeshStandardMaterial({color:0x102b40,metalness:0.65,roughness:0.3})
    );
    magazineBase.position.y=-0.215;
    magazine.add(magazineBase);
    magazine.position.set(0,-0.25,0.13);
    gun.add(magazine);
    group.userData.skyfallMagazine=magazine;

    const magazineGlow=new THREE.Mesh(
      new THREE.TorusGeometry(0.13,0.018,8,24),
      new THREE.MeshBasicMaterial({
        color:0x75f3ff,transparent:true,opacity:0,
        blending:THREE.AdditiveBlending,depthWrite:false
      })
    );
    magazineGlow.rotation.x=Math.PI/2;
    magazineGlow.position.set(0,-0.27,0.13);
    gun.add(magazineGlow);
    group.userData.skyfallMagazineGlow=magazineGlow;

    gun.position.set(0.25,0.78,0.16);
    group.add(gun);
    group.userData.skyfallGun=gun;
    group.userData.skyfallLeftArm=leftArm;
    group.userData.skyfallRightArm=rightArm;
    group.userData.skyfallLeftArmMuscles=leftArmMuscles;
    group.userData.skyfallRightArmMuscles=rightArmMuscles;
    group.userData.skyfallLeftShoulder=leftShoulder;
    group.userData.skyfallRightShoulder=rightShoulder;
    group.userData.skyfallLeftHand=leftHand;
    group.userData.skyfallRightHand=rightHand;
    group.userData.skyfallLeftElbow=leftElbow;
    group.userData.skyfallRightElbow=rightElbow;
    group.userData.skyfallLeftLeg=leftLeg;
    group.userData.skyfallRightLeg=rightLeg;
    group.userData.skyfallLeftFoot=leftFoot;
    group.userData.skyfallRightFoot=rightFoot;
    group.userData.skyfallLeftCalf=leftCalf;
    group.userData.skyfallRightCalf=rightCalf;
    group.userData.skyfallBody=body;
    group.userData.skyfallHead=head;
    group.userData.skyfallNeck=neckPivot;
    group.userData.skyfallHitMaterials=[
      body.material,legMaterial,armMaterial,head.material
    ];
    group.userData.skyfallWetMaterials=group.userData.skyfallHitMaterials.map(material=>({
      material,
      roughness:material.roughness,
      emissive:material.emissive.getHex()
    }));
    group.userData.skyfallWetUntil=0;
    group.userData.skyfallHitUntil=0;
    group.userData.skyfallHitPower=0;
    const dangerAura=new THREE.Mesh(
      new THREE.TorusGeometry(0.62,0.035,8,40),
      new THREE.MeshBasicMaterial({color:0xff263f,transparent:true,opacity:0,depthWrite:false})
    );
    dangerAura.rotation.x=Math.PI/2;
    dangerAura.position.y=0.045;
    group.add(dangerAura);
    group.userData.skyfallDangerAura=dangerAura;
    group.userData.skyfallDangerUntil=0;
    group.userData.skyfallMoveUntil=0;
    group.userData.skyfallTargetYaw=0;
    group.userData.skyfallMoveSide=0;
    group.userData.skyfallHasPosition=false;


    scene.add(group);
    return group;
  }

  players.push(makePlayer(0x27baff));
  players.push(makePlayer(0xff684b));

// ===== KAIRO REAL HUMAN MODEL =====
  const skyfallHumanLoader = new GLTFLoader();
  let skyfallHumanTemplate = null;

  // ===== KAIRO MIXAMO ANIMATION SYSTEM =====
  const skyfallFBXLoader = new FBXLoader();
  const skyfallAnimationClips = Object.create(null);

  const skyfallAnimationFiles = [
    "idle", "walk", "run", "aim", "fire", "death",
    "jump", "reload", "crouch-aim", "kneel",
    "kneel-to-stand", "stand-to-kneel", "draw-gun"
  ];

  function setupSkyfallAnimations(group) {
    const human = group?.userData?.skyfallHuman;
    if (!human) return;

    const data = group.userData;
    if (!data.skyfallMixer) {
      data.skyfallMixer = new THREE.AnimationMixer(human);
      data.skyfallActions = Object.create(null);
    }

    for (const [name, clip] of Object.entries(skyfallAnimationClips)) {
      if (data.skyfallActions[name]) continue;

      const action = data.skyfallMixer.clipAction(clip);
      const oneShot = [
        "fire", "death", "jump", "reload",
        "draw-gun", "kneel-to-stand", "stand-to-kneel"
      ].includes(name);

      action.enabled = true;
      action.clampWhenFinished = oneShot;
      action.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
      data.skyfallActions[name] = action;
    }

    if (!data.skyfallCurrentAnimation && data.skyfallActions.idle) {
      const idle = data.skyfallActions.idle;
      idle.reset().fadeIn(0.2).play();
      data.skyfallCurrentAnimation = "idle";
    }
  }

  function setSkyfallAnimation(group, name) {
    const data = group?.userData;
    const actions = data?.skyfallActions;
    if (!actions) return;

    const actualName = name;
    const next = actions[actualName];
    if (!next) return;

    if (actualName === "walk") {
      next.timeScale = Math.max(0.35, Math.min(1.3,
        0.55 + (data.skyfallRunBlend || 0) * 0.35
      ));
    } else if (actualName === "run") {
      next.timeScale = 1.0;
    }

    if (data.skyfallCurrentAnimation === actualName) return;

    const previous = actions[data.skyfallCurrentAnimation];
    next.reset().play();

    if (previous) {
      previous.crossFadeTo(next, 0.24, false);
    } else {
      next.fadeIn(0.18);
    }

    data.skyfallCurrentAnimation = actualName;
  }

  function smoothWalkLoop(clip) {
    for (const track of clip.tracks) {
      const times = track.times;
      const values = track.values;
      const stride = track.getValueSize();
      const count = times.length;

      if (count < 4 || !stride) continue;

      const first = Array.from(values.slice(0, stride));
      const blendStart = Math.max(1, Math.floor((count - 1) * 0.88));
      const last = count - 1;

      for (let i = blendStart; i <= last; i++) {
        const t = (i - blendStart) / Math.max(1, last - blendStart);
        const blend = t * t * (3 - 2 * t);
        const offset = i * stride;

        if (track.ValueTypeName === "quaternion" && stride === 4) {
          const current = new THREE.Quaternion().fromArray(values, offset);
          const initial = new THREE.Quaternion().fromArray(first);
          current.slerp(initial, blend);
          current.toArray(values, offset);
        } else {
          for (let j = 0; j < stride; j++) {
            values[offset + j] += (first[j] - values[offset + j]) * blend;
          }
        }
      }
    }
    return clip;
  }

  for (const animationName of skyfallAnimationFiles) {
    skyfallFBXLoader.load(
      "/animations/skyfall/" +
        (animationName === "run-forward" ? "Run Forward.fbx" : animationName + ".fbx"),
      fbx => {
        const clip = fbx.animations?.[0];
        if (!clip) {
          console.warn("SKYFALL animation has no clip:", animationName);
          return;
        }

        clip.name = "KAIRO_" + animationName;
        if (animationName === "walk" || animationName === "run") {
          smoothWalkLoop(clip);
        }
        skyfallAnimationClips[animationName] = clip;

        for (const player of players) setupSkyfallAnimations(player);

        console.log("SKYFALL animation loaded:", animationName);
      },
      undefined,
      error => console.error("SKYFALL animation load failed:", animationName, error)
    );
  }
  // ===== END KAIRO MIXAMO ANIMATION SYSTEM =====

  function attachSkyfallHuman(group) {
    if (!group || !skyfallHumanTemplate || group.userData.skyfallHuman) return;

    const human = cloneSkeleton(skyfallHumanTemplate);
    human.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(human);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());

    if (size.y < 0.1) {
      console.error("SKYFALL KAIRO model has invalid dimensions");
      return;
    }

    const fitScale = 1.62 / size.y;
    human.scale.setScalar(fitScale);
    human.position.set(
      -center.x * fitScale,
      -bounds.min.y * fitScale,
      -center.z * fitScale
    );

    human.traverse(object => {
      if (object.isMesh) {
        object.frustumCulled = false;
        if (object.material) {
          object.material.needsUpdate = true;
        }
      }
    });

    group.add(human);
    group.userData.skyfallHuman = human;
    group.userData.skyfallKairoRig = null;
    console.log("OLD PROCEDURAL WALK/RUN RIG DISABLED");
    setupSkyfallAnimations(group);

    // Keep the existing weapon and gameplay effects.
    for (const child of group.children) {
      if (child !== human &&
          child !== group.userData.skyfallGun &&
          child !== group.userData.skyfallDangerAura) {
        child.visible = false;
      }
    }

    console.log("SKYFALL KAIRO human attached", {
      height: size.y,
      scale: fitScale
    });
  }

  skyfallHumanLoader.load(
    "/models/passive_marker_man.glb",
    gltf => {
      skyfallHumanTemplate = gltf.scene;
      for (const player of players) attachSkyfallHuman(player);
      console.log("SKYFALL KAIRO GLB LOADED");
    },
    undefined,
    error => console.error("SKYFALL KAIRO GLB LOAD FAILED", error)
  );
// ===== END KAIRO HUMAN MODEL =====

  let skyfallAimState=null;
  let skyfallAimVector={dx:1,dz:0};
  const aimRaycaster=new THREE.Raycaster();
  const aimScreenCenter=new THREE.Vector2(0,0);

  const aimLaserMaterial=new THREE.LineBasicMaterial({
    color:0xffb13b,transparent:true,opacity:0.78,
    depthWrite:false
  });
  const aimLaser=new THREE.Line(
    new THREE.BufferGeometry(),
    aimLaserMaterial
  );
  scene.add(aimLaser);

  const targetMarker=new THREE.Mesh(
    new THREE.TorusGeometry(0.48,0.045,8,36),
    new THREE.MeshBasicMaterial({
      color:0x35e69b,transparent:true,opacity:0.95,
      depthWrite:false
    })
  );
  targetMarker.rotation.x=Math.PI/2;
  targetMarker.visible=false;
  scene.add(targetMarker);

  function setSkyfallCrosshairLock(locked){
    const crosshair=document.getElementById("skyfallCrosshair");
    if(!crosshair)return;
    const color=locked?"#ff3434":"#ffffff";
    crosshair.style.borderColor=color;
    const dot=crosshair.querySelector("span");
    if(dot)dot.style.backgroundColor=color;
    crosshair.style.filter=locked
      ?"drop-shadow(0 0 5px #ff2020)"
      :"drop-shadow(0 0 2px #000)";
  }

  function refreshSkyfallAimVisual(){
    const index=window.skyfallPlayerIndex;
    const state=skyfallAimState;
    if((index!==0&&index!==1)||!state){
      aimLaser.visible=false;
      targetMarker.visible=false;
      setSkyfallCrosshairLock(false);
      return;
    }

    const me=state.players?.[index];
    const opponent=state.players?.[1-index];
    const shooter=players[index];
    const opponentPlayer=players[1-index];
    if(!me||!opponent||!shooter||me.falling){
      aimLaser.visible=false;
      targetMarker.visible=false;
      setSkyfallCrosshairLock(false);
      return;
    }

    const start=shooter.position.clone();
    start.y+=0.92;

    camera.updateMatrixWorld(true);
    opponentPlayer.updateWorldMatrix(true,true);

    aimRaycaster.setFromCamera(aimScreenCenter,camera);
    aimRaycaster.near=0.1;
    aimRaycaster.far=6*TILE_GAP;

    const opponentHitRoot=opponentPlayer.userData?.skyfallHuman||opponentPlayer;
    const aimHits=aimRaycaster.intersectObject(opponentHitRoot,true);

    testHouse.updateWorldMatrix(true,false);
    for(const wall of aimWallBlockers) wall.updateWorldMatrix(false,false);

    const wallMaterialSides=new Map();
    for(const wall of aimWallBlockers){
      const materials=Array.isArray(wall.material)?wall.material:[wall.material];
      for(const material of materials){
        if(material&&!wallMaterialSides.has(material)){
          wallMaterialSides.set(material,material.side);
          material.side=THREE.DoubleSide;
        }
      }
    }

    const wallHits=aimRaycaster.intersectObjects(aimWallBlockers,false);
    for(const [material,side] of wallMaterialSides){
      material.side=side;
    }

    const wallBlocked=wallHits.length>0&&
      (!aimHits.length||wallHits[0].distance<aimHits[0].distance);

    const target=aimHits.length
      ? aimHits[0].point.clone()
      : new THREE.Vector3(
          opponent.x*TILE_GAP,
          floorY(opponent.floor)+0.92,
          opponent.z*TILE_GAP
        );

    const dir=aimRaycaster.ray.direction.clone();
    const along=aimHits.length?aimHits[0].distance:0;
    let locked=state.phase==="active"&&!opponent.falling&&aimHits.length>0&&!wallBlocked;

    if(locked){
      for(let step=0.5;step<along;step+=0.45){
        const point=start.clone().addScaledVector(dir,step);
        const gx=Math.round(point.x/TILE_GAP);
        const gz=Math.round(point.z/TILE_GAP);
        if(gx===Math.round(me.x)&&gz===Math.round(me.z))continue;
        if(gx===Math.round(opponent.x)&&gz===Math.round(opponent.z))continue;
        const sampleFloor=Math.max(0,Math.min(3,Math.round(-point.y/3.1)));
        const tile=state.tiles?.[sampleFloor+":"+gx+":"+gz];
        if(tile?.state==="broken"||tile?.breaking){
          locked=false;
          break;
        }
      }
    }

    const end=locked?target:start.clone().addScaledVector(dir,6*TILE_GAP);
    setSkyfallCrosshairLock(locked);
    const chargeBlend=shooter.userData.skyfallChargeBlend||0;

    aimLaser.geometry.setFromPoints([start,end]);
    aimLaser.visible=state.phase==="active";
    aimLaserMaterial.color.setHex(locked?0x35e69b:0xffb13b);
    aimLaserMaterial.opacity=locked?0.88+chargeBlend*0.1:0.58+chargeBlend*0.18;

    targetMarker.visible=locked;
    if(locked){
      targetMarker.position.set(
        opponent.x*TILE_GAP,
        floorY(opponent.floor)+0.13,
        opponent.z*TILE_GAP
      );
      const pulse=1+Math.sin(skyfallClock.elapsedTime*(7+chargeBlend*13))*(0.12+chargeBlend*0.09);
      targetMarker.scale.setScalar(pulse);
      targetMarker.material.opacity=0.82+chargeBlend*0.18;
      targetMarker.material.color.setHex(chargeBlend>0.65?0x8ff7ff:0x35e69b);
    }
  }

  window.skyfallGetAim3D=function(){
    const yaw=Number.isFinite(window.skyfallCameraYaw)?window.skyfallCameraYaw:0;
    const pitch=Number.isFinite(window.skyfallCameraPitch)?window.skyfallCameraPitch:0.18;
    const horizontal=Math.cos(pitch);
    return {
      x:Math.sin(yaw)*horizontal,
      y:-Math.sin(pitch),
      z:Math.cos(yaw)*horizontal
    };
  };

  window.skyfallSetCameraYaw=function(yaw){
    const i=window.skyfallPlayerIndex;
    if((i!==0&&i!==1)||!Number.isFinite(yaw))return;
    players[i].userData.skyfallTargetYaw=yaw;
  };
  window.skyfallAim3D=function(dx,dz){
    if(Math.abs(dx)+Math.abs(dz)!==1)return;
    skyfallAimVector={dx,dz};
    const index=window.skyfallPlayerIndex;
    if(index===0||index===1){
      players[index].userData.skyfallTargetYaw=Math.atan2(dx,dz);
    }
    refreshSkyfallAimVisual();
  };

  window.skyfallSetCharging=function(active){
    const index=window.skyfallPlayerIndex;
    if(index!==0&&index!==1)return;
    players[index].userData.skyfallCharging=!!active;
  };


  window.skyfallDodgeEffect=function(data){
    if(!data)return;
    const ownIndex=window.skyfallPlayerIndex;
    if(ownIndex!==0&&ownIndex!==1)return;
    const index=data.isSelf?ownIndex:1-ownIndex;
    const mesh=players[index];
    if(!mesh)return;
    const direction=Math.atan2(data.dx,data.dz);
    mesh.userData.skyfallDodgeSide=Math.sin(direction-mesh.rotation.y)>=0?1:-1;
    mesh.userData.skyfallDodgeUntil=performance.now()+420;
  };

  function placePlayer(mesh, p) {
    if (!p) return;
    const data = mesh.userData;
    data.floor=Number(p.floor)||0;
    data.skyfallTargetY=floorY(data.floor)+(Number(p.groundY)||0);
    data.skyfallServerJumping=!!p.jumping;
    data.skyfallServerFalling=!!p.falling;
    data.tileX=p.x;
    data.tileZ=p.z;
    const nextX = p.x * TILE_GAP;
    const nextZ = p.z * TILE_GAP;

    if (data.skyfallHasPosition) {
      const oldX = Number.isFinite(data.skyfallTargetX) ? data.skyfallTargetX : nextX;
      const oldZ = Number.isFinite(data.skyfallTargetZ) ? data.skyfallTargetZ : nextZ;
      const targetChanged =
        Math.abs(nextX-oldX) > 0.01 ||
        Math.abs(nextZ-oldZ) > 0.01;

      if (targetChanged) {
        const moveYaw = Number(p.yaw);
        if (Number.isFinite(moveYaw)) {
          data.skyfallMoveYaw = moveYaw;
          data.skyfallTargetYaw = moveYaw;
          data.skyfallMoveSide = Math.sin(moveYaw-mesh.rotation.y);
        }
        data.skyfallMoveUntil = performance.now()+220;
      }
    }

    if (!data.skyfallHasPosition) {
      mesh.position.set(nextX, data.skyfallTargetY, nextZ);
      data.skyfallTargetX = nextX;
      data.skyfallTargetZ = nextZ;
    } else {
      const now = performance.now();
      const changed =
        Math.abs(nextX - (data.skyfallTargetX ?? nextX)) > 0.01 ||
        Math.abs(nextZ - (data.skyfallTargetZ ?? nextZ)) > 0.01;

      if (changed) {
        // Keep movement continuous between incoming server snapshots.
        data.skyfallMoveStartedAt = 0;
        data.skyfallMoveReceivedAt = now;
      }

      data.skyfallTargetX = nextX;
      data.skyfallTargetZ = nextZ;
      data.skyfallTargetY = floorY(p.floor)+(Number(p.groundY)||0);
    }
    data.skyfallHasPosition = true;
    mesh.visible = true;
  }

  function spawnTileDebris(position) {
    const colors = [0x24c878, 0x397c91, 0x55d9bd, 0x8cecff];

    const flash = new THREE.Mesh(
      new THREE.CircleGeometry(0.48, 24),
      new THREE.MeshBasicMaterial({
        color: 0x8cecff,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    flash.rotation.x = -Math.PI / 2;
    flash.position.set(position.x, position.y + 0.085, position.z);
    scene.add(flash);
    impactWaves.push({ mesh: flash, life: 0.22, maxLife: 0.22 });

    // Expanding dust clouds after tile collapse.
    for(let i=0;i<4;i++){
      const dustMaterial=new THREE.MeshBasicMaterial({
        color:i%2===0?0xa9b9b5:0x718b91,
        transparent:true,
        opacity:0.42,
        depthWrite:false
      });
      const dust=new THREE.Mesh(
        new THREE.SphereGeometry(0.22+(i%2)*0.08,10,8),
        dustMaterial
      );
      const angle=i*Math.PI*0.5;
      dust.position.set(
        position.x+Math.cos(angle)*0.16,
        position.y+0.12+(i%2)*0.08,
        position.z+Math.sin(angle)*0.16
      );
      dust.scale.set(1,0.65,1);
      scene.add(dust);
      impactWaves.push({
        mesh:dust,
        life:0.58,
        maxLife:0.58
      });
    }

    // Nearby debris reacts to the tile-break shockwave.
    for(const existing of debrisPieces){
      const dx=existing.mesh.position.x-position.x;
      const dz=existing.mesh.position.z-position.z;
      const distance=Math.hypot(dx,dz);
      if(distance>2.4)continue;

      const falloff=1-distance/2.4;
      const inverseDistance=1/Math.max(0.15,distance);
      existing.velocity.x+=dx*inverseDistance*2.2*falloff;
      existing.velocity.z+=dz*inverseDistance*2.2*falloff;
      existing.velocity.y+=0.9*falloff;

      if(existing.spin){
        existing.spin.x+=dz*falloff*1.8;
        existing.spin.z-=dx*falloff*1.8;
      }
    }

    for (let i = 0; i < 12; i++) {
      const width = 0.12 + (i % 3) * 0.045;
      const height = 0.07 + (i % 2) * 0.045;
      let geometry;
      if(i%3===0){
        geometry=new THREE.DodecahedronGeometry(width*0.72,0);
        geometry.scale(1,height/(width*1.44),1);
      }else if(i%3===1){
        geometry=new THREE.BoxGeometry(width,height,width);
      }else{
        geometry=new THREE.TetrahedronGeometry(width*0.82,0);
        geometry.scale(1,height/(width*1.64),1);
      }

      const material = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        roughness: 0.58 + (i % 4) * 0.1,
        metalness: 0.04 + (i % 3) * 0.035,
        flatShading: true
      });
      material.color.offsetHSL(
        0,
        (i % 3 - 1) * 0.055,
        (i % 4 - 1.5) * 0.035
      );
      const piece = new THREE.Mesh(geometry, material);

      const angle = (i / 12) * Math.PI * 2;
      const radius = 0.12 + (i % 3) * 0.09;
      piece.position.set(
        position.x + Math.cos(angle) * radius,
        position.y + 0.12 + (i % 3) * 0.025,
        position.z + Math.sin(angle) * radius
      );
      piece.rotation.set(i * 0.31, i * 0.57, i * 0.23);
      scene.add(piece);

      debrisPieces.push({
        mesh: piece,
        velocity: new THREE.Vector3(
          Math.cos(angle) * (1.2 + (i % 4) * 0.55),
          1.4 + (i % 4) * 0.48,
          Math.sin(angle) * (1.2 + (i % 4) * 0.55)
        ),
        spin: new THREE.Vector3(
          2.5 + (i % 5) * 1.1,
          3.0 + (i % 4) * 1.3,
          2.0 + (i % 6) * 0.9
        ),
        bounce: 0.28 + (i % 3) * 0.08,
        life: 1.15,
        maxLife: 1.15,
        fade: true,
        sourceFloorY: position.y,
        bounceCount: 0,
        mass: 0.65 + (i % 4) * 0.18,
        airDrag: 0.55 / (0.65 + (i % 4) * 0.18),
        gravityScale: 0.92 + (0.65 + (i % 4) * 0.18) * 0.12
      });
    }
  }
  const platformFractures = new Map();

  function createPlatformFracture(f, x, z, power = 1) {
    const key = tileKey(f, x, z);
    const existing = platformFractures.get(key);

    if(existing){
      existing.userData.fracturePower=power;
      existing.scale.setScalar(0.65+power*0.35);
      existing.traverse(object=>{
        if(object.material){
          object.material.opacity=0.25+power*0.7;
          object.material.color.setHex(power>=0.9?0x9cf3ff:0x55dcff);
        }
      });
      return;
    }

    const platform = floorPlatforms[f];
    if (!platform) return;

    const group = new THREE.Group();
    group.position.set(
      x * TILE_GAP - GRID_CENTER,
      0.096,
      z * TILE_GAP - GRID_CENTER
    );

    const points = [];

    function addCrackLine(ax, az, bx, bz) {
      points.push(ax, 0, az, bx, 0, bz);
    }

    for (let arm = 0; arm < 8; arm++) {
      const angle = arm * Math.PI / 4;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const side = arm % 2 ? 1 : -1;
      const radius = 0.34 + (arm % 3) * 0.045;

      const p1x = dx * 0.14 + side * 0.035;
      const p1z = dz * 0.14 - side * 0.035;
      const p2x = dx * 0.27 - side * 0.025;
      const p2z = dz * 0.27 + side * 0.025;
      const p3x = dx * radius;
      const p3z = dz * radius;

      addCrackLine(0, 0, p1x, p1z);
      addCrackLine(p1x, p1z, p2x, p2z);
      addCrackLine(p2x, p2z, p3x, p3z);

      if (arm % 2 === 0) {
        const branchSide = arm % 4 === 0 ? 1 : -1;
        const bx = p2x + (-dz * branchSide) * 0.13;
        const bz = p2z + (dx * branchSide) * 0.13;
        const ex = bx + dx * 0.12 - dz * branchSide * 0.035;
        const ez = bz + dz * 0.12 + dx * branchSide * 0.035;
        addCrackLine(p2x, p2z, bx, bz);
        addCrackLine(bx, bz, ex, ez);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(points, 3)
    );

    const material = new THREE.LineBasicMaterial({
      color: 0x55dcff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });

    const fracture = new THREE.LineSegments(geometry, material);
    fracture.renderOrder = 6;
    group.add(fracture);
    group.userData.fracturePower=power;
    group.scale.setScalar(0.65+power*0.35);
    platform.add(group);
    platformFractures.set(key, group);
  }

  function updateTile(key, state) {
    const tile = tileMap.get(key);
    if (!tile || tile.lastState === state) return;

    if(state==="white"){
      const [f,x,z]=key.split(':').map(Number);
      createPlatformFracture(f,x,z,0.35);
    }

    if (state === "broken" && tile.lastState !== "broken") {
      cameraShake = Math.max(cameraShake, 0.14);
      cameraShakeTime = skyfallClock.elapsedTime;

      const [collapseFloor, collapseX, collapseZ] = key.split(':').map(Number);
      const collapseTime = performance.now();

      const damagedPlatform=floorPlatforms[collapseFloor];
      if(damagedPlatform){
        damagedPlatform.userData.damageUntil=collapseTime+1050;
        damagedPlatform.userData.damagePower=1;
      }

      const shockRadius = 2;

      for(let dx=-shockRadius;dx<=shockRadius;dx++){
        for(let dz=-shockRadius;dz<=shockRadius;dz++){
          if(dx===0&&dz===0)continue;
          const distance=Math.hypot(dx,dz);
          if(distance>shockRadius+0.25)continue;

          const neighbor=tileMap.get(
            tileKey(collapseFloor,collapseX+dx,collapseZ+dz)
          );
          if(!neighbor||neighbor.lastState==="broken")continue;

          const strength=Math.max(0.15,1-distance/(shockRadius+0.5));
          neighbor.shockStart=collapseTime;
          neighbor.shockUntil=collapseTime+650;
          neighbor.shockPower=Math.max(neighbor.shockPower||0,0.9*strength);
        }
      }

      const collapseRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.24,0.035,8,36),
        new THREE.MeshBasicMaterial({
          color:0x75eaff,
          transparent:true,
          opacity:0.9,
          depthWrite:false
        })
      );
      collapseRing.rotation.x=Math.PI/2;
      collapseRing.position.set(
        collapseX*TILE_GAP,
        floorY(collapseFloor)-0.065,
        collapseZ*TILE_GAP
      );
      scene.add(collapseRing);
      impactWaves.push({
        mesh:collapseRing,
        life:0.65,
        maxLife:0.65
      });

      const collapseMaterial = brokenMat.clone();
      collapseMaterial.transparent = true;
      collapseMaterial.opacity = 1;

      const collapsingSlab = new THREE.Mesh(
        tile.mesh.geometry.clone(),
        collapseMaterial
      );
      collapsingSlab.position.copy(tile.group.position);
      collapsingSlab.position.y += 0.015;
      collapsingSlab.rotation.copy(tile.group.rotation);
      scene.add(collapsingSlab);

      debrisPieces.push({
        mesh: collapsingSlab,
        velocity: new THREE.Vector3(0.15, -0.8, -0.12),
        spin: new THREE.Vector3(1.8, 2.6, 1.4),
        bounce: 0,
        bounceCount: 2,
        sourceFloorY: tile.group.position.y,
        mass: 1.5,
        airDrag: 0.18,
        gravityScale: 1.12,
        life: 1.15,
        maxLife: 1.15,
        fade: true
      });

      spawnTileDebris(tile.group.position);
      const [floor, x, z] = key.split(':').map(Number);
      createPlatformFracture(floor, x, z);

      if(x===0||x===GRID_MAX||z===0||z===GRID_MAX){
        spawnPlatformEdgeDebris(floor,x,z,1);
      }
    }
    tile.lastState = state;
    tile.cracks.visible = state === "yellow" || state === "white" || state === "broken";
    tile.crackPulse = state === "white" ? 1 : state === "yellow" ? 0.35 : 0;
    tile.crackMaterial.opacity = state === "white" ? 0.95 : state === "yellow" ? 0.38 : 0.15;

    if (state === "yellow") {
      tile.mesh.material = yellowMat;
      tile.mesh.visible = true;
    } else if (state === "white") {
      tile.mesh.material = whiteMat;
      tile.mesh.visible = true;
    } else if (state === "broken") {
      tile.mesh.material = brokenMat;
      tile.mesh.visible = false;
    } else {
      tile.mesh.material = tile.baseMaterial;
      tile.mesh.visible = true;
      tile.cracks.visible = false;
      tile.crackPulse = 0;
      tile.crackMaterial.opacity = 0.15;
    }
  }

  window.skyfallResetFractures = function() {
    for (const [key, group] of platformFractures) {
      group.parent?.remove(group);
      group.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) object.material.dispose();
      });
    }
    platformFractures.clear();

    for(const platform of floorPlatforms){
      platform.userData.damageUntil=0;
      platform.userData.damagePower=0;
      platform.material.emissiveIntensity=0;
      platform.position.y=platform.userData.impactBaseY;
      platform.rotation.set(0,0,0);
      platform.scale.set(1,1,1);
    }

    for(const tile of tileMap.values()){
      tile.impactUntil=0;
      tile.impactPower=0;
      tile.shockUntil=0;
      tile.shockPower=0;
      tile.group.position.y=tile.impactBaseY;
      tile.group.rotation.set(0,0,0);
      tile.mesh.scale.y=1;
    }
  };

  window.skyfallSetTile = function() {}; // permanent ground

  window.skyfallUpdate3D = function(data) {
    if (!data) return;
    skyfallAimState=data;

    /* Permanent ground: tile damage and fracture updates disabled. */

    if (Array.isArray(data.players)) {
      data.players.forEach((p, i) => {
        placePlayer(players[i], p);
        if(players[i]){
          const meshData=players[i].userData;
          meshData.skyfallAiming = !!(p.aiming || p.aim || p.isAiming);
          meshData.skyfallFiring = !!(p.shooting || p.firing || p.isShooting);
          meshData.skyfallJumping = !!(p.jumping || p.isJumping);
          meshData.skyfallDead = !!(p.dead || p.isDead);
          meshData.skyfallCrouching = !!(p.crouching || p.isCrouching);
          meshData.skyfallRunning = !!p.running;
          meshData.skyfallMovePower = Math.max(0,Math.min(1,Number(p.movePower)||0));
          meshData.skyfallMoveRun = !!p.moveRun;
          const isReloading=!!p.reloading;
          if(isReloading&&!meshData.skyfallReloading){
            meshData.skyfallReloadStartedAt=performance.now();
          }
          if(!isReloading){
            meshData.skyfallReloadStartedAt=0;
          }
          meshData.skyfallReloading=isReloading;
        }
      });
    }
  };

  function spawnLandingImpact(position) {
    const floorIndex = 0;
    const impactColor = floorGlowColors[floorIndex] || 0x8cecff;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.045, 8, 40),
      new THREE.MeshBasicMaterial({
        color: impactColor,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(position.x, position.y - 0.72, position.z);
    scene.add(ring);
    impactWaves.push({ mesh: ring, life: 0.82, maxLife: 0.82 });

    ring.scale.setScalar(0.72);

    for (let i = 0; i < 22; i++) {
      const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.08;
      const speed = 1.0 + (i % 5) * 0.38;
      const particle = new THREE.Mesh(
        new THREE.SphereGeometry(i % 4 === 0 ? 0.085 : 0.045, 6, 6),
        new THREE.MeshBasicMaterial({
          color: i % 4 === 0 ? impactColor : 0xb8efff,
          transparent: true,
          opacity: 0.95,
          depthWrite: false
        })
      );
      particle.position.copy(ring.position);
      scene.add(particle);
      debrisPieces.push({
        mesh: particle,
        velocity: new THREE.Vector3(
          Math.cos(angle) * speed,
          1.25 + (i % 6) * 0.38,
          Math.sin(angle) * speed
        ),
        life: 0.82,
        maxLife: 0.82,
        fade: true
      });
    }
  }

  window.skyfallPlayerFall = function(data) {
    if (!data) return;
    const socketId = window.shadowSocket?.id;
    const index = data.playerId === socketId
      ? (window.skyfallPlayerIndex || 0)
      : 1 - (window.skyfallPlayerIndex || 0);
    const mesh = players[index];
    if (!mesh) return;

    mesh.userData.skyfallFalling = true;
    setSkyfallAnimation(mesh, "death");
    fallAnimations.set(mesh, {
      startY: mesh.position.y,
      elapsed: 0,
      duration: 850,
      follow: data.playerId === socketId
    });
  };

  window.skyfallHitEffect = function(data) {
    if (!data || (window.skyfallPlayerIndex !== 0 && window.skyfallPlayerIndex !== 1)) return;
    const isSelf = data.playerId === window.shadowSocket?.id;
    const index = isSelf ? window.skyfallPlayerIndex : 1 - window.skyfallPlayerIndex;
    const mesh = players[index];
    if(mesh){
      const damage=Math.max(1,Math.min(100,Number(data.damage)||10));
      const power=Math.max(0.25,Math.min(1,damage/40));
      mesh.userData.skyfallHitPower=power;
      mesh.userData.skyfallRedFlashUntil=performance.now()+(data.mode==="charge"?900:420);
      mesh.userData.skyfallRedFlashDuration=data.mode==="charge"?900:420;
      mesh.userData.skyfallDangerUntil=performance.now()+(data.mode==="charge"?850:520);
      mesh.userData.skyfallHitDx=Math.max(-1,Math.min(1,Number(data.hitDx)||0));
      mesh.userData.skyfallHitDz=Math.max(-1,Math.min(1,Number(data.hitDz)||0));
      mesh.userData.skyfallHitDuration=data.mode==="charge"?900:300+power*180;
      mesh.userData.skyfallHitUntil=performance.now()+mesh.userData.skyfallHitDuration;
      mesh.userData.skyfallWetUntil=performance.now()+(data.mode==="charge"?3600:2200);
      for(const material of mesh.userData.skyfallHitMaterials||[]){
        material.emissive.setHex(0x168dff);
        material.emissiveIntensity=0.45+power*1.1;
      }

      const bodySplash=[];
      const chargeHit=data.mode==="charge";
      if(chargeHit){
        const crackGroup=new THREE.Group();
        const crackMaterial=new THREE.LineBasicMaterial({
          color:0xff263f,
          transparent:true,
          opacity:1,
          depthWrite:false
        });
        const crackPaths=[
          [[0,0],[0.16,0.12],[0.08,0.28],[0.25,0.39]],
          [[0.08,0.28],[-0.12,0.40],[-0.20,0.52]],
          [[0,0],[-0.18,-0.12],[-0.30,-0.30]],
          [[-0.18,-0.12],[-0.36,-0.08]],
          [[0,0],[0.20,-0.12],[0.34,-0.28]],
          [[0.20,-0.12],[0.38,-0.10]]
        ];
        for(const path of crackPaths){
          const points=path.map(([x,z])=>new THREE.Vector3(x,0,z));
          const geometry=new THREE.BufferGeometry().setFromPoints(points);
          crackGroup.add(new THREE.Line(geometry,crackMaterial.clone()));
        }
        crackGroup.position.set(
          mesh.position.x,
          floorY(mesh.userData.floor||0)+0.09,
          mesh.position.z
        );
        scene.add(crackGroup);
        impactWaves.push({
          mesh:crackGroup,
          life:0.7,
          maxLife:0.7,
          redCrack:true
        });
        for(let i=0;i<10;i++){
          const sparkMaterial=new THREE.MeshBasicMaterial({
            color:i%2===0?0xff3b32:0xffb347,
            transparent:true,
            opacity:1,
            depthWrite:false
          });
          const spark=new THREE.Mesh(
            new THREE.SphereGeometry(0.035,6,5),
            sparkMaterial
          );
          const angle=(i/10)*Math.PI*2;
          spark.position.set(
            mesh.position.x+Math.cos(angle)*0.24,
            floorY(mesh.userData.floor||0)+0.13,
            mesh.position.z+Math.sin(angle)*0.24
          );
          scene.add(spark);
          impactWaves.push({
            mesh:spark,
            life:0.42+Math.random()*0.16,
            maxLife:0.58,
            spark:true,
            vx:Math.cos(angle)*(0.8+Math.random()*1.1),
            vy:1.2+Math.random()*1.4,
            vz:Math.sin(angle)*(0.8+Math.random()*1.1)
          });
        }
        const shockwave=new THREE.Mesh(
          new THREE.RingGeometry(0.72,0.88,48),
          new THREE.MeshBasicMaterial({
            color:0xff263f,
            transparent:true,
            opacity:0.95,
            side:THREE.DoubleSide,
            depthWrite:false
          })
        );
        shockwave.rotation.x=-Math.PI/2;
        shockwave.position.set(
          mesh.position.x,
          floorY(mesh.userData.floor||0)+0.075,
          mesh.position.z
        );
        scene.add(shockwave);
        impactWaves.push({
          mesh:shockwave,
          life:0.48,
          maxLife:0.48,
          redShockwave:true
        });
      }
      const splashCount=chargeHit?18+Math.round(power*8):9;
      const splashOrigin=mesh.position.clone().add(new THREE.Vector3(0,0.88,0));

      for(let i=0;i<splashCount;i++){
        const particle=new THREE.Mesh(
          new THREE.SphereGeometry(chargeHit?0.055:0.042,7,6),
          new THREE.MeshBasicMaterial({
            color:i%3===0?0xffffff:(chargeHit?0x48dfff:0x8cecff),
            transparent:true,
            opacity:0.95,
            depthWrite:false
          })
        );

        particle.position.copy(splashOrigin);
        const angle=Math.random()*Math.PI*2;
        const speed=(chargeHit?1.5:0.9)*(0.55+Math.random()*0.75);
        particle.userData.velocity=new THREE.Vector3(
          Math.cos(angle)*speed,
          0.65+Math.random()*(chargeHit?1.5:0.9),
          Math.sin(angle)*speed
        );
        particle.userData.life=1;
        scene.add(particle);
        bodySplash.push(particle);
      }

      let splashElapsed=0;
      const splashTimer=setInterval(()=>{
        splashElapsed+=16;
        for(const particle of bodySplash){
          const velocity=particle.userData.velocity;
          particle.position.addScaledVector(velocity,0.016);
          velocity.y-=0.035;
          particle.userData.life-=0.035;
          particle.material.opacity=Math.max(0,particle.userData.life);
          particle.scale.multiplyScalar(0.985);
        }

        if(splashElapsed>=560){
          clearInterval(splashTimer);
          for(const particle of bodySplash){
            scene.remove(particle);
            particle.geometry.dispose();
            particle.material.dispose();
          }
        }
      },16);
    }
    if(isSelf){
      const power=data.mode==="charge"?0.19:0.055;
      const impactScale=data.mode==="charge"?0.72:0.24;
      cameraShake=Math.max(cameraShake,power);
      cameraImpactX+=Math.max(-1,Math.min(1,Number(data.hitDx)||0))*impactScale;
      cameraImpactZ+=Math.max(-1,Math.min(1,Number(data.hitDz)||0))*impactScale;
      cameraShakeTime=skyfallClock.elapsedTime;
    }
  };

  window.skyfallGunshotEffect = function(data) {
    if (!data?.from || !data?.to) return;

    const from = data.fromWorld
      ? new THREE.Vector3(data.fromWorld.x,data.fromWorld.y,data.fromWorld.z)
      : new THREE.Vector3(data.from.x*TILE_GAP,floorY(data.from.floor)+0.85,data.from.z*TILE_GAP);
    const to = data.toWorld
      ? new THREE.Vector3(data.toWorld.x,data.toWorld.y,data.toWorld.z)
      : new THREE.Vector3(data.to.x*TILE_GAP,floorY(data.to.floor)+0.85,data.to.z*TILE_GAP);

    const direction = new THREE.Vector3().subVectors(to,from);
    if (direction.lengthSq() < 0.0001) return;
    direction.normalize();

    const shooterIndex = players.findIndex(mesh =>
      Math.abs(mesh.position.x-from.x) < 0.8 &&
      Math.abs(mesh.position.z-from.z) < 0.8
    );
    const shooter = players[shooterIndex];
    const charge = data.mode === "charge";
    const power = charge ? Math.max(0.25,Math.min(1,Number(data.power)||0.5)) : 0.25;

    if (shooter) {
      shooter.userData.skyfallFireDuration = charge ? 380 : 220;
      shooter.userData.skyfallFirePower = charge ? Math.max(0.7,power) : 0.42;
      shooter.userData.skyfallFireUntil = performance.now()+(charge?380:220);

      if (shooterIndex === window.skyfallPlayerIndex) {
        cameraRecoil = Math.min(0.8,cameraRecoil+(charge?0.48:0.16));
        cameraShake = Math.max(cameraShake,charge?0.12:0.045);
        cameraShakeTime = skyfallClock.elapsedTime;
      }
    }

    let muzzle = from.clone();
    const gun = shooter?.userData?.skyfallGun;
    if (gun) {
      muzzle.set(0,0,0.73);
      gun.localToWorld(muzzle);
    }

    // Warm white and amber muzzle flash.
    const flash = new THREE.Group();
    const flashCore = new THREE.Mesh(
      new THREE.ConeGeometry(charge?0.13:0.085,charge?0.48:0.30,9),
      new THREE.MeshBasicMaterial({color:0xfff4d2,transparent:true,opacity:1})
    );
    flash.add(flashCore);

    const flashGlow = new THREE.Mesh(
      new THREE.SphereGeometry(charge?0.17:0.11,10,8),
      new THREE.MeshBasicMaterial({
        color:0xffa52e,transparent:true,opacity:0.78,
        blending:THREE.AdditiveBlending,depthWrite:false
      })
    );
    flash.add(flashGlow);
    flash.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);
    flash.position.copy(muzzle).addScaledVector(direction,0.15);
    const muzzleLight = new THREE.PointLight(0xffb34d,charge?4.5:2.4,charge?5:3,2);
    flash.add(muzzleLight);
    scene.add(flash);

    setTimeout(()=>{
      scene.remove(flash);
      flash.traverse(part=>{
        if(part.geometry)part.geometry.dispose();
        if(part.material)part.material.dispose();
      });
    },charge?145:85);

    // Fast bullet tracer travelling along the actual shot direction.
    const tracerGeometry = new THREE.BufferGeometry().setFromPoints([muzzle,muzzle]);
    const tracerMaterial = new THREE.LineBasicMaterial({
      color:0xffdf9a,transparent:true,opacity:1
    });
    const tracer = new THREE.Line(tracerGeometry,tracerMaterial);
    scene.add(tracer);

    const tracerGlowGeometry = new THREE.BufferGeometry().setFromPoints([muzzle,muzzle]);
    const tracerGlowMaterial = new THREE.LineBasicMaterial({
      color:0xff8b32,transparent:true,opacity:0.48
    });
    const tracerGlow = new THREE.Line(tracerGlowGeometry,tracerGlowMaterial);
    scene.add(tracerGlow);

    const sparks = [];
    const sparkCount = data.hit ? (charge ? 13 : 8) : 0;
    for(let i=0;i<sparkCount;i++){
      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.035+(i%3)*0.012),
        new THREE.MeshBasicMaterial({
          color:i%3===0?0xffe8ad:0xff963d,
          transparent:true,opacity:0,depthWrite:false
        })
      );
      spark.visible = false;
      scene.add(spark);
      const angle = i/sparkCount*Math.PI*2;
      spark.userData.velocity = new THREE.Vector3(
        Math.cos(angle)*(0.7+(i%3)*0.35),
        0.45+(i%4)*0.18,
        Math.sin(angle)*(0.7+(i%3)*0.35)
      );
      sparks.push(spark);
    }

    let elapsed = 0;
    let impactStarted = false;
    const duration = 150;
    const timer = setInterval(()=>{
      elapsed += 16;
      const progress = Math.min(1,elapsed/duration);
      const tracerEnd = muzzle.clone().lerp(to,progress);
      tracerGeometry.setFromPoints([muzzle,tracerEnd]);
      tracerGlowGeometry.setFromPoints([muzzle,tracerEnd]);
      tracerMaterial.opacity = Math.max(0,1-progress);
      tracerGlowMaterial.opacity = Math.max(0,0.48*(1-progress));

      if(progress>=1 && !impactStarted){
        impactStarted = true;
        for(const spark of sparks){
          spark.visible = true;
          spark.position.copy(to);
          spark.material.opacity = 0.95;
        }
      }

      if(impactStarted){
        for(const spark of sparks){
          const velocity = spark.userData.velocity;
          spark.position.addScaledVector(velocity,0.016);
          velocity.y -= 0.035;
          spark.userData.velocity.multiplyScalar(0.975);
          spark.material.opacity = Math.max(0,spark.material.opacity-0.065);
          spark.scale.multiplyScalar(0.97);
        }
      }

      if(elapsed>=390){
        clearInterval(timer);
        scene.remove(tracer,tracerGlow);
        tracerGeometry.dispose();
        tracerMaterial.dispose();
        tracerGlowGeometry.dispose();
        tracerGlowMaterial.dispose();
        for(const spark of sparks){
          scene.remove(spark);
          spark.geometry.dispose();
          spark.material.dispose();
        }
      }
    },16);
  };
  let lastWidth = 0;
  let lastHeight = 0;

  function resize() {
    const width = Math.max(1, wrap.clientWidth);
    const height = Math.max(1, wrap.clientHeight);

    if (width === lastWidth && height === lastHeight) return;
    lastWidth = width;
    lastHeight = height;

    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  window.addEventListener("resize", resize, { passive: true });

  if (typeof ResizeObserver !== "undefined") {
    const arenaObserver = new ResizeObserver(resize);
    arenaObserver.observe(wrap);
  }

  resize();

  renderer.setAnimationLoop(() => {
    const screen = document.getElementById("skyfallScreen");
    if (!screen?.classList.contains("active")) return;

    const dt = Math.min(skyfallClock.getDelta(), 0.05);
    for (const player of players) player.userData.skyfallMixer?.update(dt);

    const energyTime = skyfallClock.elapsedTime;
    for (let f = 0; f < atmosphereLights.length; f++) {
      atmosphereLights[f].intensity = 5.0 + Math.sin(energyTime * 1.1 + f * 0.8) * 0.65;
    }

    for (const strip of energyStrips) {
      const pulse = 0.48 + (Math.sin(energyTime * 2.2 - strip.floor * 0.7 + strip.side) + 1) * 0.22;
      strip.mesh.material.opacity = pulse;
      const travel = (energyTime * 0.7 + strip.floor * 0.23) % 1;
      strip.mesh.scale.x = strip.side < 2 ? 0.55 + travel * 0.45 : 1;
      strip.mesh.scale.z = strip.side >= 2 ? 0.55 + travel * 0.45 : 1;
    }


    for (const [mesh, fall] of fallAnimations) {
      fall.elapsed += dt;
      const t = Math.min(1, fall.elapsed / (fall.duration / 1000));
      const eased = t * t * (3 - 2 * t);

      const fallPhase = fall.elapsed * 19;
      const gravityDrop = 0.18 * t + 0.82 * t * t;
      const flail = Math.sin(fallPhase);
      const fallSecondary=Math.sin(fallPhase*0.63+0.8);
      const fallTwist=Math.sin(fallPhase*0.38)*0.12*eased;
      const fallStabilize=1-eased*0.25;

      mesh.position.y = fall.startY - FLOOR_GAP * gravityDrop;
      mesh.rotation.x = 0.18 + eased * 1.05 + fallSecondary*0.055*eased;
      mesh.rotation.z = Math.sin(fallPhase * 0.55) * 0.18 * eased;
      mesh.rotation.y = fall.baseRotationY+fallTwist;

      const parts = mesh.userData;
      if (parts.skyfallLeftArm) {
        parts.skyfallLeftArm.rotation.x = -0.7 + flail * 0.8 * eased+fallSecondary*0.12*eased;
        parts.skyfallLeftArm.rotation.z = -0.35 - eased * 0.35+fallTwist*0.8;
      }
      if (parts.skyfallRightArm) {
        parts.skyfallRightArm.rotation.x = -0.7 - flail * 0.8 * eased-fallSecondary*0.10*eased;
        parts.skyfallRightArm.rotation.z = 0.35 + eased * 0.35-fallTwist*0.8;
      }
      if (parts.skyfallLeftLeg) {
        parts.skyfallLeftLeg.rotation.x = flail * 0.85 * eased+fallSecondary*0.13*eased*fallStabilize;
        parts.skyfallLeftLeg.rotation.z = -0.18 * eased;
      }
      if (parts.skyfallRightLeg) {
        parts.skyfallRightLeg.rotation.x = -flail * 0.85 * eased-fallSecondary*0.11*eased*fallStabilize;
        parts.skyfallRightLeg.rotation.z = 0.18 * eased;
      }
      if (parts.skyfallGun) {
        parts.skyfallGun.rotation.x = -0.4 * eased;
      }

      if (fall.follow) {
        cameraFollowOffset = mesh.position.y - fall.startY;
        cameraShake = Math.max(cameraShake, 0.025 + Math.abs(Math.sin(fall.elapsed * 28)) * 0.035);
        cameraShakeTime = fall.elapsed;
      }
      if (t >= 1) {
        if (fall.follow) cameraShake = Math.max(cameraShake, 0.2);
        spawnLandingImpact(mesh.position);
        recoveryAnimations.set(mesh, {
          elapsed: 0,
          duration: 1.05,
          baseY: mesh.position.y,
          baseRotationY: mesh.rotation.y,
          landingSide:Math.random()<0.5?-1:1,
          impactStrength:0.85
        });
        fallAnimations.delete(mesh);
      }
    }

    if (fallAnimations.size === 0 && !(skyfallAimState?.players?.length >= 2)) {
      cameraFollowOffset += (0 - cameraFollowOffset) * Math.min(1, dt * 3);
    }

    cameraShake *= Math.exp(-dt * 5.5);
    cameraRecoil *= Math.exp(-dt * 8.5);
    cameraImpactX *= Math.exp(-dt*8.5);
    cameraImpactZ *= Math.exp(-dt*8.5);
    const shakeX = Math.sin(cameraShakeTime * 43) * cameraShake;
    const shakeZ = Math.cos(cameraShakeTime * 37) * cameraShake * 0.65;
    const shakeY = Math.sin(cameraShakeTime * 31) * cameraShake * 0.35;

    const cameraPlayers = skyfallAimState?.players || [];
    if(cameraPlayers.length >= 2){
      const a = cameraPlayers[0];
      const b = cameraPlayers[1];

      if(a && b){
        const targetX = ((a.x + b.x) * 0.5) * TILE_GAP;
        const targetZ = ((a.z + b.z) * 0.5) * TILE_GAP;
        const separation = Math.hypot(a.x-b.x,a.z-b.z);
        const floorA = Math.max(0,Math.min(3,Number(a.floor)||0));
        const floorB = Math.max(0,Math.min(3,Number(b.floor)||0));
        const heightA = floorY(floorA);
        const heightB = floorY(floorB);
        const targetHeight = (heightA+heightB)*0.5;
        const floorSpread = Math.abs(floorA-floorB);

        const blend = 1 - Math.exp(-dt * 2.8);
        cameraTrackX += (targetX-cameraTrackX)*blend;
        cameraTrackZ += (targetZ-cameraTrackZ)*blend;
        if(fallAnimations.size===0){
          cameraFollowOffset += (targetHeight-cameraFollowOffset)*
            (1-Math.exp(-dt*(floorSpread>0?2.4:1.8)));
        }

        const desiredZoom = Math.max(
          0.82,
          Math.min(1.12,0.84+separation*0.025+floorSpread*0.04)
        );
        cameraZoom += (desiredZoom-cameraZoom)*(1-Math.exp(-dt*2));
      }
    }

    const ownIndex=window.skyfallPlayerIndex;
    const ownPlayer=(ownIndex===0||ownIndex===1)?players[ownIndex]:null;
    if(ownPlayer){
      const desiredYaw=window.skyfallFreeLookActive?(Number(window.skyfallFreeLookYaw)||0):(Number.isFinite(window.skyfallCameraYaw)?window.skyfallCameraYaw:ownPlayer.rotation.y);
      cameraOrbitYaw+=Math.atan2(Math.sin(desiredYaw-cameraOrbitYaw),Math.cos(desiredYaw-cameraOrbitYaw))*(1-Math.exp(-dt*10));
      const pitch=window.skyfallFreeLookActive?(Number(window.skyfallFreeLookPitch)||0.18):(window.skyfallCameraPitch||0.18);
      const aimingNow=!!(ownPlayer.userData?.skyfallAiming||ownPlayer.userData?.skyfallFiring);
      const aimTarget=aimingNow?1:0;
      cameraAimBlend+=(aimTarget-cameraAimBlend)*(1-Math.exp(-dt*7));
      const enemyPlayer=players[ownIndex===0?1:0];
      const enemyDistance=enemyPlayer?ownPlayer.position.distanceTo(enemyPlayer.position):Infinity;
      const combatTarget=enemyPlayer?Math.max(0,Math.min(1,(7.5-enemyDistance)/5.5)):0;
      cameraCombatBlend+=(combatTarget-cameraCombatBlend)*(1-Math.exp(-dt*3.5));
      const distance=(1.35-cameraAimBlend*0.35)*cameraZoom+cameraCombatBlend*0.25+cameraRecoil;
      const ownData=ownPlayer.userData||{};
      const cameraMoveTime=performance.now();
      const cameraMoveStarted=Number(ownData.skyfallMoveStartedAt)||0;
      const cameraMoveDuration=Math.max(1,Number(ownData.skyfallMoveDuration)||155);
      const cameraMoveProgress=Math.min(1,Math.max(0,
        (cameraMoveTime-cameraMoveStarted)/cameraMoveDuration
      ));
      const px=ownPlayer.position.x;
      const py=ownPlayer.position.y;
      const pz=ownPlayer.position.z;
      cameraTarget.set(px,py+1.10,pz);

      const orbitPitch=Math.max(0.12,Math.min(1.20,pitch));
      const orbitHorizontal=Math.cos(orbitPitch)*distance;
      cameraDesired.set(
        px-Math.sin(cameraOrbitYaw)*orbitHorizontal+shakeX+cameraImpactX,
        cameraTarget.y+Math.sin(orbitPitch)*distance+shakeY+cameraFollowOffset*0.12,
        pz-Math.cos(cameraOrbitYaw)*orbitHorizontal+shakeZ+cameraImpactZ
      );
      cameraDirection.subVectors(cameraDesired,cameraTarget);
      const desiredDistance=cameraDirection.length();
      cameraDirection.normalize();
      cameraRaycaster.set(cameraTarget,cameraDirection);
      cameraRaycaster.far=desiredDistance;
      const cameraHits=cameraRaycaster.intersectObjects(cameraBlockers,false);
      const safeDistance=cameraHits.length?Math.max(1.6,cameraHits[0].distance-0.38):desiredDistance;
      cameraCollisionDistance+=(safeDistance-cameraCollisionDistance)*(1-Math.exp(-dt*(cameraHits.length?18:4.5)));
      camera.position.copy(cameraTarget).addScaledVector(cameraDirection,Math.min(cameraCollisionDistance,desiredDistance));
      const aimLookDistance=8;
      const viewPitch=Math.max(-1.48,Math.min(1.20,pitch));
      camera.lookAt(
        cameraTarget.x+Math.sin(cameraOrbitYaw)*Math.cos(viewPitch)*aimLookDistance,
        cameraTarget.y-Math.sin(viewPitch)*aimLookDistance,
        cameraTarget.z+Math.cos(cameraOrbitYaw)*Math.cos(viewPitch)*aimLookDistance
      );
    }

    for (let i = debrisPieces.length - 1; i >= 0; i--) {
      const piece = debrisPieces[i];
      piece.life -= dt;
      piece.velocity.y -= 9.8 * (piece.gravityScale || 1) * dt;
      const airResistance = Math.exp(-(piece.airDrag || 0.5) * dt);
      piece.velocity.multiplyScalar(airResistance);
      piece.mesh.position.addScaledVector(piece.velocity, dt);
      if (piece.spin) {
        piece.mesh.rotation.x += dt * piece.spin.x;
        piece.mesh.rotation.y += dt * piece.spin.y;
        piece.mesh.rotation.z += dt * piece.spin.z;
      } else {
        piece.mesh.rotation.x += dt * 4;
        piece.mesh.rotation.z += dt * 3;
      }
      const debrisFloorY = piece.sourceFloorY - 0.09;
      if (
        piece.bounceCount < 2 &&
        piece.mesh.position.y < debrisFloorY &&
        piece.velocity.y < 0
      ) {
        piece.mesh.position.y = debrisFloorY;
        piece.velocity.y = Math.abs(piece.velocity.y) * (piece.bounce || 0.2);
        piece.velocity.x *= 0.72;
        piece.velocity.z *= 0.72;

        if(piece.spin){
          const impactTwist=0.7+Math.min(1,piece.velocity.length()*0.12);
          piece.spin.x += piece.velocity.z*impactTwist;
          piece.spin.z -= piece.velocity.x*impactTwist;
          piece.spin.y += (piece.velocity.x-piece.velocity.z)*0.45;
          piece.spin.multiplyScalar(0.86);
        }

        piece.bounceCount++;

        const dustGeometry = new THREE.SphereGeometry(0.2, 8, 6);
        dustGeometry.scale(1, 0.22, 1);
        const dustMaterial = new THREE.MeshBasicMaterial({
          color: 0xa9c2bd,
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        });
        const dust = new THREE.Mesh(dustGeometry, dustMaterial);
        dust.position.set(
          piece.mesh.position.x,
          debrisFloorY + 0.035,
          piece.mesh.position.z
        );
        scene.add(dust);
        impactWaves.push({
          mesh: dust,
          life: 0.34,
          maxLife: 0.34
        });
      }
      if (piece.fade && piece.mesh.material) {
        piece.mesh.material.opacity = Math.max(0, piece.life / piece.maxLife);
      }

      if (piece.life <= 0) {
        scene.remove(piece.mesh);
        piece.mesh.geometry.dispose();
        piece.mesh.material.dispose();
        debrisPieces.splice(i, 1);
      }
    }

    for (let i = impactWaves.length - 1; i >= 0; i--) {
      const wave = impactWaves[i];
      wave.life -= dt;
      const progress = 1 - Math.max(0, wave.life) / wave.maxLife;
      if(wave.spark){
        wave.mesh.position.x+=wave.vx*dt;
        wave.mesh.position.y+=wave.vy*dt;
        wave.mesh.position.z+=wave.vz*dt;
        wave.vy-=5.5*dt;
        wave.mesh.material.opacity=Math.max(0,1-progress);
        wave.mesh.scale.setScalar(1-progress*0.65);
      }else if(wave.redCrack){
        wave.mesh.scale.setScalar(1+progress*0.12);
        wave.mesh.traverse(object=>{
          if(object.material)object.material.opacity=Math.max(0,1-progress);
        });
      }else if(wave.redShockwave){
        wave.mesh.scale.setScalar(0.65+progress*4.2);
        wave.mesh.material.opacity=Math.max(0,0.95*(1-progress));
      }else{
        wave.mesh.scale.setScalar(0.3 + progress * 2.8);
        wave.mesh.material.opacity = Math.max(0, 0.8 * (1 - progress));
      }
      if (wave.life <= 0) {
        scene.remove(wave.mesh);
        if(wave.redCrack){
          wave.mesh.traverse(object=>{
            if(object.geometry)object.geometry.dispose();
            if(object.material){
              if(Array.isArray(object.material)){
                object.material.forEach(material=>material.dispose());
              }else{
                object.material.dispose();
              }
            }
          });
        }else{
          if(wave.mesh.geometry)wave.mesh.geometry.dispose();
          if(wave.mesh.material){
            if(Array.isArray(wave.mesh.material)){
              wave.mesh.material.forEach(material=>material.dispose());
            }else{
              wave.mesh.material.dispose();
            }
          }
        }
        impactWaves.splice(i, 1);
      }
    }

    const wetTime = performance.now();

    for(const [key,group] of platformFractures){
      const power=group.userData.fracturePower||0.35;
      const pulse=0.5+0.5*Math.sin(skyfallClock.elapsedTime*(12+power*10));
      const baseScale=0.65+power*0.35;
      group.scale.setScalar(baseScale*(0.98+pulse*0.045));
      group.traverse(object=>{
        if(object.material){
          object.material.opacity=(0.2+power*0.65)*(0.78+pulse*0.22);
          object.material.color.setHex(
            power>=0.9 ? 0x9cf3ff : 0x55dcff
          );
        }
      });
    }

    for(const platform of floorPlatforms){
      const remaining=platform.userData.damageUntil-wetTime;
      if(remaining>0){
        const power=platform.userData.damagePower||0.25;
        const fade=Math.min(1,remaining/850);
        const pulse=0.72+Math.sin(skyfallClock.elapsedTime*18)*0.28;
        const shake=Math.sin(skyfallClock.elapsedTime*42)*0.012*power*fade
          +Math.sin(skyfallClock.elapsedTime*67)*0.006*power*fade;
        platform.material.emissiveIntensity=(0.35+power*1.15)*fade*pulse;
        platform.position.y=platform.userData.impactBaseY+shake;
        platform.rotation.z=Math.sin(skyfallClock.elapsedTime*31)*0.0015*power*fade;
        platform.rotation.x=Math.cos(skyfallClock.elapsedTime*27)*0.0012*power*fade;
        platform.scale.set(
          1-0.0015*power*fade,
          1-0.012*power*fade,
          1-0.0015*power*fade
        );
      }else{
        platform.material.emissiveIntensity=0;
        platform.position.y=platform.userData.impactBaseY;
        platform.rotation.set(0,0,0);
        platform.scale.set(1,1,1);
      }
    }

    for (const tile of tileMap.values()) {
      if (tile.impactUntil > wetTime && tile.lastState !== "broken") {
        const remaining = tile.impactUntil - wetTime;
        const fade = Math.min(1,remaining/(tile.impactPower>0.25?520:260));
        const pulse = 0.55 + Math.sin(skyfallClock.elapsedTime*24)*0.25;
        const impactStrength = tile.impactPower > 0.25 ? 0.055 : 0.025;
        const vibration = Math.sin(skyfallClock.elapsedTime*58) * impactStrength * fade;
        tile.group.position.y = tile.impactBaseY + vibration;
        tile.mesh.scale.y = 1 - Math.abs(vibration) * 1.8;
        tile.cracks.visible = true;
        tile.crackMaterial.color.setHex(0x70eaff);
        tile.crackMaterial.opacity = Math.min(1,(pulse+tile.impactPower*0.35)*fade);
      } else if (tile.cracks.visible && tile.lastState === "white") {
        const pulse = 0.72 + Math.sin(skyfallClock.elapsedTime * 16) * 0.23;
        tile.crackMaterial.color.setHex(0x8cecff);
        tile.crackMaterial.opacity = pulse;
      } else if (tile.lastState === "yellow") {
        tile.crackMaterial.color.setHex(0x8cecff);
        tile.crackMaterial.opacity = 0.38;
      }
      if (tile.impactUntil <= wetTime || tile.lastState === "broken") {
        tile.group.position.y = tile.impactBaseY;
        tile.mesh.scale.y = 1;
      }

      if(tile.shockUntil>wetTime&&tile.lastState!=="broken"){
        const duration=tile.shockUntil-tile.shockStart;
        const progress=Math.max(0,Math.min(1,(wetTime-tile.shockStart)/duration));
        const envelope=(1-progress)*tile.shockPower;
        const wobble=Math.sin(progress*Math.PI*9)*envelope*0.055;
        tile.group.rotation.x=wobble;
        tile.group.rotation.z=-wobble*0.8;
      }else{
        tile.group.rotation.x=0;
        tile.group.rotation.z=0;
      }

      if (tile.puddle?.visible) {
        const puddleRemaining = tile.puddleUntil - wetTime;
        if (puddleRemaining <= 0 || tile.lastState === "broken") {
          tile.puddle.visible = false;
          tile.ripple.visible = false;
        } else {
          const progress = 1 - puddleRemaining / 1800;
          const shimmer=0.88+Math.sin(wetTime*0.009)*0.12;
          tile.puddle.material.opacity = 0.62 * (1 - progress) * shimmer;
          tile.puddle.scale.setScalar(0.65 + progress * 0.35);
          tile.ripple.scale.setScalar(0.55 + progress * 1.8);
          tile.ripple.rotation.z += dt * 0.9;
          tile.ripple.material.opacity = 0.8 * (1 - progress) * shimmer;
        }
      }

      if (!tile.wet?.visible) continue;
      const remaining = tile.wetUntil - wetTime;
      if (remaining <= 0 || tile.lastState === "broken") {
        tile.wet.visible = false;
        tile.wet.material.opacity = 0;
      } else {
        const fade=Math.min(1,remaining/700);
        const shine=0.92+Math.sin(wetTime*0.006)*0.08;
        tile.wet.material.opacity=0.42*fade*shine;
      }
    }

    const moveTime = performance.now();
    for (const player of players) {
      const data = player.userData;
      const isOwnPlayer =
        player === players[window.skyfallPlayerIndex] &&
        (window.skyfallPlayerIndex === 0 || window.skyfallPlayerIndex === 1);

      const movingByInput = moveTime < (Number(data.skyfallMoveUntil) || 0);
      const desiredFacingYaw = isOwnPlayer
        ? (movingByInput && Number.isFinite(data.skyfallMoveYaw)
            ? data.skyfallMoveYaw : cameraOrbitYaw)
        : (Number.isFinite(data.skyfallTargetYaw) ? data.skyfallTargetYaw : player.rotation.y);

      const yawDifference = Math.atan2(
        Math.sin(desiredFacingYaw - player.rotation.y),
        Math.cos(desiredFacingYaw - player.rotation.y)
      );

      player.rotation.y += yawDifference * (1 - Math.exp(-dt * 12));

      const animationPreviousX = player.position.x;
      const animationPreviousZ = player.position.z;
      const moveStarted = Number(data.skyfallMoveStartedAt) || 0;
      const moveDuration = Math.max(1, Number(data.skyfallMoveDuration) || 155);

      if (moveStarted > 0 &&
          Number.isFinite(data.skyfallMoveFromX) &&
          Number.isFinite(data.skyfallMoveFromZ)) {
        const progress = Math.min(1, Math.max(0, (moveTime - moveStarted) / moveDuration));
        if (Number.isFinite(data.skyfallTargetX)) {
          player.position.x = data.skyfallMoveFromX +
            (data.skyfallTargetX - data.skyfallMoveFromX) * progress;
        }
        if (Number.isFinite(data.skyfallTargetZ)) {
          player.position.z = data.skyfallMoveFromZ +
            (data.skyfallTargetZ - data.skyfallMoveFromZ) * progress;
        }
      } else {
        const positionBlend = 1 - Math.exp(-dt * 14);
        if (Number.isFinite(data.skyfallTargetX)) {
          player.position.x += (data.skyfallTargetX - player.position.x) * positionBlend;
        }
        if (Number.isFinite(data.skyfallTargetZ)) {
          player.position.z += (data.skyfallTargetZ - player.position.z) * positionBlend;
        }
      }

      if (!data.skyfallServerJumping && !data.skyfallServerFalling &&
          Number.isFinite(data.skyfallTargetY)) {
        const verticalBlend = 1 - Math.exp(-dt * 14);
        player.position.y += (data.skyfallTargetY - player.position.y) * verticalBlend;
      }

      const animationDx = player.position.x - animationPreviousX;
      const animationDz = player.position.z - animationPreviousZ;
      const animationSpeed = dt > 0.0001
        ? Math.hypot(animationDx, animationDz) / dt
        : 0;

      // Underwater bubbles rising from the submerged character.
      if (!data.skyfallWaterBubbles) {
        data.skyfallWaterBubbles = Array.from({length:4}, () => {
          const material = new THREE.MeshBasicMaterial({
            color: 0xc5f5ff,
            transparent: true,
            opacity: 0.7,
            depthWrite: false
          });
          const bubble = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 8, 6),
            material
          );
          bubble.visible = false;
          bubble.renderOrder = 3;
          scene.add(bubble);
          return bubble;
        });
      }

      const canalLocalX = player.position.x - GRID_CENTER;
      const canalLocalZ = player.position.z - GRID_CENTER;
      let nearestCanalDistance = Infinity;

      for (let ci = 0; ci < canalPath.length - 1; ci++) {
        const a = canalPath[ci], b = canalPath[ci + 1];
        const vx = b[0] - a[0], vz = b[1] - a[1];
        const lengthSq = vx * vx + vz * vz;
        const t = Math.max(0, Math.min(1,
          ((canalLocalX - a[0]) * vx + (canalLocalZ - a[1]) * vz) / lengthSq
        ));
        const dx = canalLocalX - (a[0] + vx * t);
        const dz = canalLocalZ - (a[1] + vz * t);
        nearestCanalDistance = Math.min(nearestCanalDistance, Math.hypot(dx, dz));
      }

      const bubbleStartY = player.position.y + 0.12;
      const bubbleRise = -4.52 - bubbleStartY;
      const insideCanalWater =
        nearestCanalDistance < 15 && bubbleRise > 0.08;
      const makingWaterBubbles = insideCanalWater && animationSpeed > 0.12;

      for (let bi = 0; bi < data.skyfallWaterBubbles.length; bi++) {
        const bubble = data.skyfallWaterBubbles[bi];

        if (makingWaterBubbles) {
          const phase = ((moveTime / 1050) + bi * 0.25) % 1;
          const rise = bubbleStartY + bubbleRise * phase;
          const angle = bi * 1.5708 + moveTime * 0.0015;
          bubble.position.set(
            player.position.x + Math.cos(angle) * 0.22,
            rise,
            player.position.z + Math.sin(angle) * 0.22
          );
          const size = 0.65 + phase * 0.65;
          bubble.scale.setScalar(size);
          bubble.material.opacity = 0.72 * (1 - phase);
          bubble.visible = true;
        } else {
          bubble.visible = false;
        }
      }

      const moving = moveTime < (data.skyfallMoveUntil || 0);
      const phase = skyfallClock.elapsedTime * 13;
      const gait = Math.sin(phase);
      const motion = Math.max(0,Math.min(1,Number(data.skyfallMovePower)||0));
      data.skyfallRunBlend = (data.skyfallRunBlend || 0) +
        ((moving ? Math.max(0.35,motion) : 0)- (data.skyfallRunBlend || 0)) *
        (1-Math.exp(-dt*9));
      const strength = data.skyfallRunBlend;
      const animationState = (data.skyfallDead || data.skyfallFalling) ? "death"
        : data.skyfallReloading ? "reload"
        : moveTime < (data.skyfallFireUntil || 0) ? "fire"
        : data.skyfallJumping ? "jump"
        : data.skyfallCrouching ? "crouch-aim"
        : data.skyfallAiming ? "aim"
        : moving ? ((data.skyfallRunning || data.skyfallMoveRun) ? "run" : "walk")
        : "idle";

      setSkyfallAnimation(player, animationState);
      const turnLean = Math.max(-1,Math.min(1,yawDifference*1.8));
      const aimTurn = Math.max(-0.65,Math.min(0.65,yawDifference*1.35));
      const aimTurnTarget=Math.min(1,Math.abs(yawDifference)*1.8);
      data.skyfallAimTurnBlend=(data.skyfallAimTurnBlend||0)+
        (aimTurnTarget-(data.skyfallAimTurnBlend||0))*
        (1-Math.exp(-dt*6));
      const aimTurnBlend=data.skyfallAimTurnBlend;
      const aimStability = 1-strength*0.28;
      const aimSway = Math.sin(skyfallClock.elapsedTime*5.2)*0.018*strength
        + Math.sin(skyfallClock.elapsedTime*2.1)*0.007*(1-strength);
      const aimBob = Math.cos(skyfallClock.elapsedTime*6.5)*0.012*strength;
      const recoilPower = data.skyfallFirePower || 0.42;
      const chargeTarget=data.skyfallCharging?1:0;
      data.skyfallChargeBlend=(data.skyfallChargeBlend||0)+
        (chargeTarget-(data.skyfallChargeBlend||0))*(1-Math.exp(-dt*8));
      const chargeBlend=data.skyfallChargeBlend;
      const reloadTarget=data.skyfallReloading?1:0;
      data.skyfallReloadBlend=(data.skyfallReloadBlend||0)+
        (reloadTarget-(data.skyfallReloadBlend||0))*(1-Math.exp(-dt*7));
      const reloadBlend=data.skyfallReloadBlend;
      const reloadMotion=Math.sin(skyfallClock.elapsedTime*8);
      const reloadClock=(moveTime-(data.skyfallReloadStartedAt||moveTime))/2400;
      const reloadPhase=data.skyfallReloading
        ?(reloadClock<0.28?1:reloadClock<0.68?2:3):0;
      const extractProgress=Math.max(0,Math.min(1,(reloadClock-0.08)/0.18));
      const extractSmooth=extractProgress*extractProgress*(3-2*extractProgress);
      const insertProgress=Math.max(0,Math.min(1,(reloadClock-0.64)/0.12));
      const insertFade=insertProgress*insertProgress*(3-2*insertProgress);
      const magazineOut=data.skyfallReloading?extractSmooth*(1-insertFade):0;
      const magazineInsert=data.skyfallReloading?insertFade:0;
      if(data.skyfallReloadWasActive&&!data.skyfallReloading){
        data.skyfallReloadFlashUntil=moveTime+420;
      }
      data.skyfallReloadWasActive=!!data.skyfallReloading;
      const previousStrength = data.skyfallPreviousStrength || 0;
      const stopLean = Math.max(0,previousStrength-strength);
      data.skyfallPreviousStrength = strength;
      const breathing = Math.sin(skyfallClock.elapsedTime * 2.4);
      const fireDuration=data.skyfallFireDuration||220;
      const recoil = moveTime < (data.skyfallFireUntil || 0)
        ? Math.sin(Math.max(0,Math.min(1,
            1-(data.skyfallFireUntil-moveTime)/fireDuration
          ))*Math.PI)*(data.skyfallFirePower||0.42)
        : 0;
      const recoilVibration = recoil *
        Math.sin(skyfallClock.elapsedTime * 95) *
        (0.018 + recoilPower * 0.012);
      const recoilRecovery = recoil * recoilPower;
      const recoilKick = recoil * (0.65 + recoilPower * 0.45);
      const recoilSettle = recoilRecovery * 0.32;
      const recoilAfterElapsed=moveTime-(data.skyfallFireUntil||0);
      const recoilAftershock=recoilAfterElapsed>0&&recoilAfterElapsed<240
        ?Math.sin(recoilAfterElapsed/240*Math.PI)*
          Math.exp(-recoilAfterElapsed/105)*(data.skyfallFirePower||0.42)
        :0;
      const supportElapsed=Math.max(0,Math.min(1,
        1-(data.skyfallFireUntil-moveTime)/fireDuration-42/fireDuration
      ));
      const supportRecoil=moveTime<(data.skyfallFireUntil||0)
        ?Math.sin(supportElapsed*Math.PI)*(data.skyfallFirePower||0.42)*0.82:0;
      const supportRecoilKick=supportRecoil*(0.65+recoilPower*0.45);


      const hitPower=data.skyfallHitPower||0.25;
      const hitDuration=data.skyfallHitDuration||(300+hitPower*180);
      const hitActive=moveTime<(data.skyfallHitUntil||0);
      const hitProgress=hitActive
        ?Math.max(0,Math.min(1,1-(data.skyfallHitUntil-moveTime)/hitDuration)):1;
      const hitReaction=hitActive?Math.sin(hitProgress*Math.PI):0;
      if(data.skyfallDangerAura){
        const remaining=Math.max(0,(data.skyfallDangerUntil||0)-moveTime);
        const pulse=remaining>0?remaining/(data.skyfallHitPower>0.7?850:520):0;
        data.skyfallDangerAura.material.opacity=pulse*0.9;
        data.skyfallDangerAura.scale.setScalar(1+(1-pulse)*0.35);
        data.skyfallDangerAura.visible=pulse>0;
      }
      const knockback=hitReaction*(0.22+hitPower*0.24);
      const hitStagger=hitReaction*(0.12+hitPower*0.22);
      const hitSide=data.skyfallHitDx||0;
      const hitDepth=data.skyfallHitDz||0;
      const hitBrace=hitReaction*(0.08+hitPower*0.10);

      const redFlashRemaining=Math.max(0,(data.skyfallRedFlashUntil||0)-moveTime);
      const redFlash=data.skyfallRedFlashDuration
        ?Math.max(0,redFlashRemaining/data.skyfallRedFlashDuration):0;
      for(const material of data.skyfallHitMaterials||[]){
        const blueGlow=hitActive?(0.45+hitPower*1.1)*Math.sin(hitProgress*Math.PI):0;
        material.emissive.setHex(redFlash>0.05&&hitPower>0.7?0xff263f:0x168dff);
        material.emissiveIntensity=Math.max(blueGlow,redFlash*(hitPower>0.7?1.8:0.75));
      }

      if (player.position.y < -2.7) {
        data.skyfallWetUntil = moveTime + 1000;
      }
      const wetRemaining=Math.max(0,(data.skyfallWetUntil||0)-moveTime);
      const wetBlend=Math.min(1,wetRemaining/900);
      for(const entry of data.skyfallWetMaterials||[]){
        const material=entry.material;
        if(wetRemaining>0){
          material.roughness=entry.roughness-(entry.roughness-0.16)*wetBlend;
          material.emissive.setHex(0x168dff);
          material.emissiveIntensity=0.12+wetBlend*0.22;
        }else{
          material.roughness=entry.roughness;
          material.emissive.setHex(entry.emissive);
          material.emissiveIntensity=0;
        }
      }

      const dodgeProgress = moveTime < (data.skyfallDodgeUntil || 0)
        ? 1 - (data.skyfallDodgeUntil - moveTime) / 420 : 1;
      const dodge = moveTime < (data.skyfallDodgeUntil || 0)
        ? Math.sin(Math.max(0,dodgeProgress) * Math.PI) : 0;
      const dodgeSide = data.skyfallDodgeSide || 1;
      const bounce = Math.abs(gait) * 0.075 * strength;
      const weightShift = gait * strength;
      const sideMovement = data.skyfallMoveSide || 0;
      const stepLoad = Math.abs(gait) * strength;
      const torsoTwist=-gait*0.065*strength*(1-aimStability)+
        turnLean*0.045+aimTurn*0.10*aimTurnBlend;
      const reloadBodyReach=data.skyfallReloading
        ?Math.max(0,Math.min(1,(reloadClock-0.04)/0.22))*
          Math.max(0,Math.min(1,(0.98-reloadClock)/0.18)):0;
      const reloadBalance=reloadBlend*(0.55+reloadBodyReach*0.45);
      const reloadBodyMotion=reloadBlend*(0.65+reloadBodyReach*0.35);
      const reloadBodySway=Math.sin(reloadClock*Math.PI*2)*reloadBodyMotion;
      const torsoLean=-motion*0.035*strength+stopLean*0.045+
        dodge*0.10+reloadBalance*0.075+reloadBodyMotion*0.045;

      if (data.skyfallChest) {
        data.skyfallChest.rotation.y=
          torsoTwist+sideMovement*0.035*strength-reloadBalance*0.035;
        data.skyfallChest.rotation.x=torsoLean+recoil*0.035;
        const breathAmount=breathing*0.012*(1-aimStability*0.72);
        data.skyfallChest.rotation.z=-weightShift*0.025-dodgeSide*dodge*0.12+reloadBodySway*0.018;
        data.skyfallChest.position.y=0.73+bounce*0.18+breathing*0.003;
        data.skyfallChest.scale.set(1,1+breathAmount,1+breathAmount*0.65);
      }

      if (data.skyfallBody) {
        const hipCounterSwing=-gait*0.045*strength+turnLean*0.055-
          aimTurn*0.035*aimTurnBlend;
        const hipWeightShift=weightShift*0.045+sideMovement*0.035*strength;
        data.skyfallBody.position.y = 0.48 + bounce + breathing * 0.008 - dodge * 0.075 - stepLoad*0.008;
        data.skyfallBody.position.x = weightShift*0.026 + sideMovement*0.018*strength+reloadBodySway*0.012;
        data.skyfallBody.position.z = -knockback - strength * 0.035;
        data.skyfallBody.rotation.x =
          -0.07*strength-motion*0.13-stopLean*0.16-recoil*0.16+
          hitReaction*(0.28-data.skyfallHitDz*0.22)-hitStagger*0.28-
          dodge*0.34+chargeBlend*0.10-reloadBalance*0.035;
        data.skyfallBody.rotation.z = gait*0.055*strength-weightShift*0.035-sideMovement*0.13*strength-turnLean*0.09+hipWeightShift+hitReaction*(0.16-data.skyfallHitDx*0.28)+hitStagger*(0.18-data.skyfallHitDx*0.1)-dodgeSide*dodge*0.58;
        data.skyfallBody.rotation.y =
          hipCounterSwing+sideMovement*0.045*strength+reloadBalance*0.018-reloadBodySway*0.025;
      }

      const armCounterSwing=gait*strength*(1-aimStability)*0.20;
      const shoulderBalance=weightShift*0.045;

      if (data.skyfallLeftArm) {
        data.skyfallLeftArm.rotation.x = -0.95+gait*0.035*strength*aimStability+armCounterSwing-supportRecoil*0.24-chargeBlend*0.16+reloadBlend*(0.34+reloadMotion*0.07);
        data.skyfallLeftArm.rotation.y =
          aimTurn*(0.12+aimTurnBlend*0.06)+aimSway*0.22-reloadBlend*0.22;
        data.skyfallLeftArm.rotation.z = 0.62-gait*0.015*strength-weightShift*0.025-shoulderBalance+supportRecoil*0.10*recoilPower+hitReaction*(0.30+data.skyfallHitDx*0.18)+hitStagger*0.5+dodgeSide*dodge*0.38-chargeBlend*0.12-reloadBlend*0.48;
      }

      if (data.skyfallRightArm) {
        data.skyfallRightArm.rotation.x = -0.90+gait*0.025*strength*aimStability-armCounterSwing*0.85-recoil*0.42-chargeBlend*0.12+reloadBlend*(0.42+reloadMotion*0.06);
        data.skyfallRightArm.rotation.y = aimTurn*(0.16+aimTurnBlend*0.08)+aimSway*0.45+recoilVibration-reloadBlend*0.18;
        data.skyfallRightArm.rotation.z = -0.28+weightShift*0.025+shoulderBalance+recoil*(0.12+recoilPower*0.05)+recoilVibration*1.5-hitReaction*(0.30-data.skyfallHitDx*0.18)-hitStagger*0.45+dodgeSide*dodge*0.38+reloadBlend*0.24;
      }


      if(data.skyfallLeftShoulder){
        const leftShoulderX=-gait*0.035*strength+supportRecoil*0.045+chargeBlend*0.025;
        const leftShoulderZ=-weightShift*0.035+dodgeSide*dodge*0.08;
        data.skyfallLeftShoulder.joint.rotation.x=
          leftShoulderX-supportRecoilKick*0.075+supportRecoil*recoilPower*0.32*0.025-reloadBodyReach*0.16;
        data.skyfallLeftShoulder.pad.rotation.x=leftShoulderX-reloadBodyReach*0.08;
        data.skyfallLeftShoulder.joint.rotation.z=
          leftShoulderZ-reloadBodyReach*0.13+reloadBodySway*0.035+hitBrace*(0.8+hitSide*0.35);
        data.skyfallLeftShoulder.pad.rotation.z=leftShoulderZ-reloadBodyReach*0.08+hitBrace*(0.65+hitSide*0.25);
      }
      if(data.skyfallRightShoulder){
        const rightShoulderX=gait*0.025*strength-recoil*0.12-chargeBlend*0.055+reloadBlend*0.035;
        const rightShoulderZ=weightShift*0.035-dodgeSide*dodge*0.06;
        data.skyfallRightShoulder.joint.rotation.x=
          rightShoulderX+recoilKick*0.13-recoilSettle*0.035+reloadBlend*0.045;
        data.skyfallRightShoulder.pad.rotation.x=rightShoulderX+reloadBlend*0.025;
        data.skyfallRightShoulder.joint.rotation.z=
          rightShoulderZ+reloadBlend*0.055-reloadBodySway*0.025-hitBrace*(0.8-hitSide*0.35);
        data.skyfallRightShoulder.pad.rotation.z=rightShoulderZ+reloadBlend*0.035-hitBrace*(0.65-hitSide*0.25);
      }

      if(data.skyfallLeftElbow){
        data.skyfallLeftElbow.rotation.x=
          0.10+supportRecoil*0.16+supportRecoilKick*0.075-chargeBlend*0.10+
          reloadBlend*0.20+strength*0.035+reloadBodyReach*0.24;
        data.skyfallLeftElbow.rotation.y=
          aimTurn*(0.08+aimTurnBlend*0.05)+aimSway*0.12+
          reloadBodyReach*0.18-reloadBodySway*0.035;
        data.skyfallLeftElbow.rotation.z=
          0.04+recoilVibration*0.7-reloadBodyReach*0.14;
        data.skyfallLeftElbow.position.z=
          0.015+aimStability*0.035-reloadBlend*0.045-reloadBodyReach*0.025;
      }
      if(data.skyfallRightElbow){
        data.skyfallRightElbow.rotation.x=0.14+recoil*0.22+recoilKick*0.12-chargeBlend*0.12+reloadBlend*0.24+strength*0.025;
        data.skyfallRightElbow.rotation.z=-0.035-recoilVibration;
      }

      if(data.skyfallLeftHand){
        const reloadReach=data.skyfallReloading
          ?Math.max(0,Math.min(1,(reloadClock-0.04)/0.22))*
            Math.max(0,Math.min(1,(0.94-reloadClock)/0.22)):0;
        const reloadHandReturn=Math.max(reloadReach,reloadBlend*0.16);
        const gripOpen=Math.max(0,Math.min(1,(reloadClock-0.04)/0.14));
        const gripClose=Math.max(0,Math.min(1,(reloadClock-0.68)/0.16));
        const openSmooth=gripOpen*gripOpen*(3-2*gripOpen);
        const closeSmooth=gripClose*gripClose*(3-2*gripClose);
        const reloadGrip=data.skyfallReloading
          ?(1-openSmooth)*closeSmooth:0;
        const wristLockPress=data.skyfallReloading
          ?Math.exp(-Math.pow((insertProgress-0.82)/0.12,2)):0;
        data.skyfallLeftHand.rotation.x=
          -0.08-supportRecoil*0.12-supportRecoilKick*0.035+supportRecoil*recoilPower*0.32*0.025+
          chargeBlend*0.06-reloadBlend*0.10-reloadHandReturn*0.72-
          wristLockPress*0.075;
        data.skyfallLeftHand.rotation.y=
          reloadHandReturn*0.30+reloadBlend*0.025;
        data.skyfallLeftHand.rotation.z=
          -0.06+recoilVibration+aimStability*0.035-
          reloadHandReturn*0.24-reloadBlend*0.035+
          wristLockPress*0.035;
        data.skyfallLeftHand.position.x=-reloadHandReturn*0.12;
        data.skyfallLeftHand.position.y=0.20-reloadHandReturn*0.13;
        data.skyfallLeftHand.position.z=
          0.02+aimStability*0.055-reloadBlend*0.06-reloadHandReturn*0.20-supportRecoil*0.035;

        data.skyfallLeftHand.userData.reloadGrip=reloadGrip;
        data.skyfallLeftHand.rotation.z-=
          reloadGrip*0.12;
      }
      if(data.skyfallRightHand){
        data.skyfallRightHand.rotation.x=-0.10-recoil*0.18-recoilKick*0.065+recoilSettle*0.035+chargeBlend*0.08;
        data.skyfallRightHand.rotation.z=0.05-recoilVibration*1.4-recoil*0.045;
      }

      for(const hand of [data.skyfallLeftHand,data.skyfallRightHand]){
        const fingers=hand?.userData?.fingers;
        if(!fingers) continue;
        fingers.forEach((finger,i)=>{
          const side=(i-1)*0.025;
          const reloadGrip=hand.userData.reloadGrip||0;
          const leftHand=hand===data.skyfallLeftHand;
          const fingerCurl=[0.38,0.58,0.52,0.44][i]||0.45;
          const fingerSpread=[-0.12,-0.035,0.045,0.12][i]||0;
          const fingerDelay=[0,0.025,0.055,0.085][i]||0;
          const fingerProgress=leftHand
            ?Math.max(0,Math.min(1,(reloadGrip-fingerDelay)/0.24)):0;
          const fingerGrip=fingerProgress*fingerProgress*(3-2*fingerProgress);
          finger.rotation.x=0.12+recoil*0.08+chargeBlend*0.05-
            reloadBlend*0.16-fingerGrip*fingerCurl;
          finger.rotation.z=side+fingerGrip*fingerSpread;

          // Independent distal finger-joint articulation
          if(finger.userData.distalJoint){
            finger.userData.distalJoint.rotation.x=
              -0.10-fingerGrip*0.52-recoil*0.025;
          }
        });

        if(hand.userData.thumb){
          const thumbProgress=hand===data.skyfallLeftHand
            ?Math.max(0,Math.min(1,((hand.userData.reloadGrip||0)-0.10)/0.20)):0;
          const thumbGrip=thumbProgress*thumbProgress*(3-2*thumbProgress);
          hand.userData.thumb.rotation.x=-0.08-recoil*0.04+
            chargeBlend*0.06-reloadBlend*0.12-thumbGrip*0.68;
          const gripSide=hand===data.skyfallRightHand?1:-1;
          hand.userData.thumb.rotation.z=
            gripSide*(0.42+recoil*0.035+thumbGrip*0.56);
        }

        if(hand===data.skyfallRightHand && fingers[1]){
          fingers[1].rotation.x=0.08+recoil*0.20+chargeBlend*0.10-reloadBlend*0.18;
        }
      }

      const reloadFootBalance=Math.sin(reloadClock*Math.PI*2)*reloadBalance;
      const leftStep=gait*strength;
      const rightStep=-gait*strength;

      if (data.skyfallLeftLeg) {
        data.skyfallLeftLeg.rotation.x = gait * 0.72 * strength + dodge * 0.42 - dodge * 0.48 + reloadFootBalance*0.035+hitStagger*(0.22+hitDepth*0.12);
        data.skyfallLeftLeg.rotation.z = -weightShift*0.035-dodgeSide*dodge*0.08+hitBrace*(0.9+hitSide);
      }

      if (data.skyfallRightLeg) {
        data.skyfallRightLeg.rotation.x = -gait * 0.72 * strength - dodge * 0.42 - dodge * 0.48 - reloadFootBalance*0.035-hitStagger*(0.16-hitDepth*0.08);
        data.skyfallRightLeg.rotation.z = weightShift*0.035+dodgeSide*dodge*0.08-hitBrace*(0.9-hitSide);
      }

      const leftAnklePush=Math.max(0,leftStep)*0.22+Math.max(0,-leftStep)*0.08;
      const rightAnklePush=Math.max(0,rightStep)*0.22+Math.max(0,-rightStep)*0.08;
      const ankleRoll=dodgeSide*dodge*0.16;
      const leftFootPlant=Math.max(0,1-Math.abs(leftStep)*1.35);
      const rightFootPlant=Math.max(0,1-Math.abs(rightStep)*1.35);

      const leftKneeBend=Math.max(0,-leftStep)*0.62+Math.abs(gait)*strength*0.10+dodge*0.42+reloadBalance*0.055+Math.max(0,reloadFootBalance)*0.035;
      const rightKneeBend=Math.max(0,-rightStep)*0.62+Math.abs(gait)*strength*0.10+dodge*0.42+reloadBalance*0.055+Math.max(0,-reloadFootBalance)*0.035;

      if(data.skyfallLeftCalf){
        data.skyfallLeftCalf.rotation.x=leftKneeBend+hitStagger*(0.18+hitDepth*0.08);
        data.skyfallLeftCalf.rotation.z=-dodgeSide*dodge*0.10;
      }
      if(data.skyfallRightCalf){
        data.skyfallRightCalf.rotation.x=rightKneeBend+hitStagger*(0.14-hitDepth*0.06);
        data.skyfallRightCalf.rotation.z=dodgeSide*dodge*0.10;
      }

      if(data.skyfallLeftFoot){
        data.skyfallLeftFoot.rotation.x=
          leftStep*0.42+leftAnklePush-dodge*0.20-reloadFootBalance*0.045-leftFootPlant*0.025+Math.max(0,leftStep)*0.035+hitStagger*0.12;
        data.skyfallLeftFoot.rotation.z=
          -weightShift*0.025-ankleRoll;
        data.skyfallLeftFoot.position.y=
          -0.29+Math.max(0,leftStep)*0.025*(1-leftFootPlant*0.65)+dodge*0.018-leftFootPlant*stepLoad*0.004;
      }
      if(data.skyfallRightFoot){
        data.skyfallRightFoot.rotation.x=
          rightStep*0.42+rightAnklePush-dodge*0.20+reloadFootBalance*0.045-rightFootPlant*0.025+Math.max(0,rightStep)*0.035+hitStagger*0.10;
        data.skyfallRightFoot.rotation.z=
          weightShift*0.025+ankleRoll;
        data.skyfallRightFoot.position.y=
          -0.29+Math.max(0,rightStep)*0.025*(1-rightFootPlant*0.65)+dodge*0.018-rightFootPlant*stepLoad*0.004;
      }

      if (data.skyfallNeck) {
        data.skyfallNeck.rotation.x=motion*0.025*strength*(1-aimStability)-hitReaction*0.08-hitStagger*0.12+dodge*0.035;
        data.skyfallNeck.rotation.y=torsoTwist*0.28*(1-aimStability)+turnLean*0.018;
        data.skyfallNeck.rotation.z=weightShift*0.012-dodgeSide*dodge*0.045;
      }

      if (data.skyfallHead) {
        data.skyfallHead.position.y = 0.14 + bounce * 0.55 + breathing * 0.006;
        data.skyfallHead.rotation.x =
          -hitReaction*(0.12-data.skyfallHitDz*0.08)-hitStagger*0.45-
          motion*0.018*strength*(1-aimStability)+reloadBalance*0.14+
          reloadBodyReach*0.075;
        data.skyfallHead.rotation.y =
          -torsoTwist*0.72*(1-aimStability*0.65)+turnLean*0.025-
          reloadBodyReach*0.12-reloadBodyReach*0.045;
        data.skyfallHead.rotation.z = -gait*0.035*strength-weightShift*0.018+sideMovement*0.045*strength+turnLean*0.035-hitReaction*(0.12+data.skyfallHitDx*0.12)-hitStagger*0.35+dodgeSide*dodge*0.12;
      }

      if (data.skyfallGun) {
        const runSway=gait*strength*(1-aimStability*0.82);
        const aimLock=aimStability*aimStability;
        const reloadRecovery=1-reloadBlend;
        const combatReady=aimLock*reloadRecovery;
        const supportStability=aimLock*0.035+
          combatReady*0.012;

        data.skyfallGun.position.x =
          0.25+aimSway*aimStability*0.55+runSway*0.018+dodgeSide*dodge*0.035;
        data.skyfallGun.position.y =
          0.78+bounce*(1-aimLock*0.72)+breathing*0.004+
          chargeBlend*0.055+aimBob-supportStability+
          combatReady*0.008;
        data.skyfallGun.position.z =
          0.16-recoil*(0.24+recoilPower*0.12)+recoilAftershock*0.018+dodge*0.05;

        data.skyfallGun.rotation.x =
          -recoil*(0.52+recoilPower*0.16)+recoilAftershock*0.075+runSway*0.035-dodge*0.12-reloadBlend*(0.72+reloadMotion*0.035);
        data.skyfallGun.rotation.y =
          aimSway*0.7*(1-aimLock*0.55)+(data.skyfallMoveSide||0)*0.02*strength+aimTurn*(0.08+aimTurnBlend*0.12)+recoilVibration*1.8-reloadBlend*0.12;
        data.skyfallGun.rotation.z =
          -recoil*0.08-recoilRecovery*0.025-recoilAftershock*0.035+recoilVibration*2.2+dodgeSide*dodge*0.22+aimSway*0.35*(1-aimLock*0.5)+reloadBlend*0.16;
      }
      if(data.skyfallMagazine){
        const magazine=data.skyfallMagazine;
        const gun=data.skyfallGun;
        if(!magazine.userData.skyfallSocketPosition){
          magazine.userData.skyfallSocketPosition=magazine.position.clone();
          magazine.userData.skyfallSocketQuaternion=magazine.quaternion.clone();
        }
        if(data.skyfallLeftHand && gun && magazineOut>0.001){
          gun.updateWorldMatrix(true,false);
          data.skyfallLeftHand.updateWorldMatrix(true,false);
          const heldWorld=data.skyfallLeftHand.localToWorld(
            new THREE.Vector3(0,-0.355,0.125)
          );
          const heldLocal=gun.worldToLocal(heldWorld);
          magazine.position.copy(magazine.userData.skyfallSocketPosition)
            .lerp(heldLocal,magazineOut);
          const extractionArc=Math.sin(extractSmooth*Math.PI)*(1-insertFade);
          const releaseDrop=extractSmooth*(1-insertFade);
          magazine.position.y-=extractionArc*0.045+releaseDrop*0.055;
          magazine.position.z+=extractionArc*0.035;
          const handWorldRotation=data.skyfallLeftHand.getWorldQuaternion(new THREE.Quaternion());
          const gunWorldRotation=gun.getWorldQuaternion(new THREE.Quaternion());
          const heldLocalRotation=gunWorldRotation.invert().multiply(handWorldRotation);
          magazine.quaternion.copy(magazine.userData.skyfallSocketQuaternion)
            .slerp(heldLocalRotation,magazineOut);
        }else{
          magazine.position.copy(magazine.userData.skyfallSocketPosition);
          magazine.quaternion.copy(magazine.userData.skyfallSocketQuaternion);
        }
        if(data.skyfallReloading && insertProgress>0 && insertProgress<1){
          const seatPulse=Math.sin(insertProgress*Math.PI);
          const lockPress=Math.exp(-Math.pow((insertProgress-0.82)/0.12,2));
          magazine.position.y+=seatPulse*0.018-lockPress*0.012;
          magazine.rotation.x+=seatPulse*0.032-lockPress*0.045;
          magazine.rotation.z-=seatPulse*0.012;
        }
      }
      if(data.skyfallMagazineGlow){
        const remaining=Math.max(0,(data.skyfallReloadFlashUntil||0)-moveTime);
        const pulse=remaining>0?remaining/420:0;
        data.skyfallMagazineGlow.visible=pulse>0;
        data.skyfallMagazineGlow.material.opacity=pulse*0.9;
        data.skyfallMagazineGlow.scale.setScalar(0.75+(1-pulse)*0.7);
      }
    }

    refreshSkyfallAimVisual();

    for (const [mesh, recovery] of recoveryAnimations) {
      recovery.elapsed += dt;
      const t = Math.min(1, recovery.elapsed / recovery.duration);
      const smooth = t * t * (3 - 2 * t);
      const impact = Math.pow(Math.max(0,1-t/0.24),2);
      const rebound = Math.sin(Math.max(0,Math.min(1,(t-0.20)/0.48))*Math.PI);
      const rise = Math.max(0,Math.min(1,(t-0.24)/0.76));
      const brace = 1-rise;
      const crouch = impact*0.19 + rebound*0.035;
      const landingSide=recovery.landingSide||1;
      const impactStrength=recovery.impactStrength||0.85;
      const landingCompression=impact*impactStrength;
      const landingSettle=Math.sin(Math.max(0,Math.min(1,(t-0.28)/0.55))*Math.PI);
      const leftLandingLoad=landingCompression*(0.72+landingSide*0.10);
      const rightLandingLoad=landingCompression*(0.72-landingSide*0.10);
      const recoverySway=Math.sin((t-0.22)*Math.PI*3)*Math.max(0,1-t)*0.035;
      const recoveryCounter=Math.sin((t-0.18)*Math.PI*2)*Math.max(0,1-t);
      const parts = mesh.userData;

      mesh.position.y = recovery.baseY - crouch;
      mesh.rotation.x = 0.28*brace - Math.sin(t*Math.PI)*0.035;
      mesh.rotation.z = Math.sin(t*Math.PI*1.4)*0.09*brace;
      mesh.rotation.y = recovery.baseRotationY;

      if (parts.skyfallBody) {
        parts.skyfallBody.position.y = 0.48 - crouch*0.55 + rebound*0.018;
        parts.skyfallBody.rotation.x = -0.3*brace + impact*0.12*impactStrength - rebound*0.045+landingCompression*0.035;
        parts.skyfallBody.rotation.z = Math.sin(t*Math.PI*1.4)*0.07*brace + landingSide*impact*0.035+recoverySway;
      }
      if (parts.skyfallLeftArm) {
        parts.skyfallLeftArm.rotation.x = -1.25 + rise*1.0+Math.abs(recoveryCounter)*0.045;
        parts.skyfallLeftArm.rotation.z = -0.42 + rise*0.30+recoverySway*2.2;
      }
      if (parts.skyfallRightArm) {
        parts.skyfallRightArm.rotation.x = -1.05 + rise*0.5+Math.abs(recoveryCounter)*0.035;
        parts.skyfallRightArm.rotation.z = 0.38 - rise*0.26-recoverySway*2.2;
      }
      if (parts.skyfallLeftLeg) {
        parts.skyfallLeftLeg.rotation.x = -0.62*brace + impact*0.22*impactStrength + rebound*0.10+leftLandingLoad*0.10;
        parts.skyfallLeftLeg.rotation.z = -0.09*brace - landingSide*impact*0.045;
      }
      if (parts.skyfallRightLeg) {
        parts.skyfallRightLeg.rotation.x = -0.42*brace + impact*0.18*impactStrength + rebound*0.07+rightLandingLoad*0.12;
        parts.skyfallRightLeg.rotation.z = 0.07*brace + landingSide*impact*0.045;
      }
      if(parts.skyfallLeftCalf){
        parts.skyfallLeftCalf.rotation.x=0.72*brace+impact*0.32*impactStrength-rebound*0.12+leftLandingLoad*0.16-landingSettle*0.025;
        parts.skyfallLeftCalf.rotation.z=-landingSide*impact*0.06;
      }
      if(parts.skyfallRightCalf){
        parts.skyfallRightCalf.rotation.x=0.58*brace+impact*0.28*impactStrength-rebound*0.10+rightLandingLoad*0.18-landingSettle*0.025;
        parts.skyfallRightCalf.rotation.z=landingSide*impact*0.06;
      }
      if(parts.skyfallLeftFoot){
        parts.skyfallLeftFoot.rotation.x=impact*0.24-rebound*0.12;
        parts.skyfallLeftFoot.rotation.z=-landingSide*impact*0.035;
        parts.skyfallLeftFoot.position.y=-0.29+impact*0.018-leftLandingLoad*0.008+landingSettle*0.002;
      }
      if(parts.skyfallRightFoot){
        parts.skyfallRightFoot.rotation.x=impact*0.20-rebound*0.10;
        parts.skyfallRightFoot.rotation.z=landingSide*impact*0.035;
        parts.skyfallRightFoot.position.y=-0.29+impact*0.015-rightLandingLoad*0.008+landingSettle*0.002;
      }
      if (parts.skyfallGun) {
        parts.skyfallGun.rotation.x = -0.32*brace + rise*0.08;
        parts.skyfallGun.rotation.z = 0.12*brace;
      }

      if (t >= 1) {
        mesh.position.y = recovery.baseY;
        mesh.rotation.set(0, recovery.baseRotationY, 0);
        if (parts.skyfallBody) {
          parts.skyfallBody.position.y = 0.48;
          parts.skyfallBody.rotation.set(0, 0, 0);
        }
        if (parts.skyfallLeftArm) parts.skyfallLeftArm.rotation.set(-0.25, 0, -0.12);
        if (parts.skyfallRightArm) parts.skyfallRightArm.rotation.set(-0.55, 0, 0.12);
        if (parts.skyfallLeftLeg) parts.skyfallLeftLeg.rotation.set(0, 0, 0);
        if (parts.skyfallRightLeg) parts.skyfallRightLeg.rotation.set(0, 0, 0);
        if(parts.skyfallLeftCalf) parts.skyfallLeftCalf.rotation.set(0,0,0);
        if(parts.skyfallRightCalf) parts.skyfallRightCalf.rotation.set(0,0,0);
        if(parts.skyfallLeftFoot){
          parts.skyfallLeftFoot.rotation.set(0,0,0);
          parts.skyfallLeftFoot.position.y=-0.29;
        }
        if(parts.skyfallRightFoot){
          parts.skyfallRightFoot.rotation.set(0,0,0);
          parts.skyfallRightFoot.position.y=-0.29;
        }
        if (parts.skyfallGun) parts.skyfallGun.rotation.set(0, 0, 0);
        recoveryAnimations.delete(mesh);
      }
    }

    const width = wrap.clientWidth;
    const height = wrap.clientHeight;
    if (width && height) {
      skyDome.position.copy(camera.position);
      canalWaterMaterial.userData.waveUniforms.time.value = performance.now() * 0.001;
      renderer.render(scene, camera);
    }
  });

  console.log("SKYFALL 3D ARENA READY · 800M PERMANENT GROUND");
}
/* ===== END SKYFALL 3D ARENA ===== */
