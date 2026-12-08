#!/usr/bin/env python3
"""Gera o GLB do "Doce teste": prato de cerâmica de 20 cm + doce em formato de grão de café coberto de cacau + farofa.
Modelo procedural (não é fotogrametria): formas medidas pelas fotos e a foto de cima aplicada como textura do doce.
Uso: python3 -I tools/modelos/gerar-doce-teste.py <foto_de_cima.jpg> <foto_de_lado_estudio> <saida.glb>
Sem mesa: só o prato, o doce e a farofa entram no modelo; das fotos usa-se apenas o recorte do doce.
"""
import io, json, math, struct, sys
import numpy as np
from PIL import Image, ImageFilter

FOTO, LADO, SAIDA = sys.argv[1], sys.argv[2], sys.argv[3]
rng = np.random.default_rng(7)

# ── medidas reais (m): foto de cima (prato 940 px = 20 cm) e fotos de lado no estúdio (prato 1308 px = 20 cm) ──
R_PRATO, ALT_PRATO, FUNDO = 0.100, 0.020, 0.005      # raio, altura da borda, espessura do fundo
DOCE_A, DOCE_B, DOCE_H = 0.042, 0.031, 0.034         # semi-eixos (8,4 × 6,2 cm) e altura

def normais(v, f):
    n = np.zeros_like(v); t = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], t)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def grade(nu, nv, fecha_u=True):
    f = []
    for j in range(nv - 1):
        for i in range(nu if fecha_u else nu - 1):
            a, b = j * nu + i, j * nu + (i + 1) % nu; c, d = a + nu, b + nu
            f += [[a, c, b], [b, c, d]]
    return np.array(f, dtype=np.uint32)

# ── prato: superfície de revolução com borda levemente irregular (feito à mão) ──
def prato():
    nu = 160; th = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    irreg = 1 + 0.008 * np.sin(5 * th + .7) + 0.005 * np.sin(9 * th + 2.1) + 0.003 * np.sin(17 * th)
    # perfil (r relativo, z): fundo de cima → borda → lábio → parte de baixo → pé
    perfil = [(0, FUNDO), (.35, FUNDO), (.55, FUNDO + .0004), (.70, FUNDO + .0018), (.80, FUNDO + .0045), (.88, .0110), (.94, .0155), (.975, ALT_PRATO),
              (.995, ALT_PRATO - .0012), (1.0, ALT_PRATO - .0035), (.985, ALT_PRATO - .0055), (.93, .0095), (.82, .0045), (.70, .0018), (.66, 0), (.60, 0), (0, 0)]
    v, uv = [], []
    for k, (r, z) in enumerate(perfil):
        for i, t in enumerate(th):
            rr = r * R_PRATO * (irreg[i] if r > .5 else 1)
            v.append([rr * math.cos(t), z, rr * math.sin(t)]); uv.append([.5 + .5 * r * math.cos(t), .5 + .5 * r * math.sin(t)])
    v = np.array(v, np.float32); f = grade(nu, len(perfil))[:, ::-1].copy()   # normais para fora (fundo de cima voltado para cima)
    return v, np.array(uv, np.float32), f

# ── doce: grão de café (elipse com laterais arredondadas, topo cheio e o sulco em S) ──
def doce():
    nr, nt = 64, 160; v, uv = [], []
    for j in range(nr):
        s = 1 - (1 - j / (nr - 1)) ** 1.8                                # mais anéis perto da lateral (sem estrias)
        for i in range(nt):
            t = 2 * np.pi * i / nt; x, y = s * math.cos(t), s * math.sin(t)
            h = (max(0.0, 1 - s ** 3.0)) ** (1 / 2.6)                       # laterais bojudas e arredondadas (vista de lado)
            curva = .16 * math.sin(math.pi * x * .9)                       # sulco em S ao longo do comprimento
            sulco = .16 * math.exp(-((y - curva) / .11) ** 2) * max(0.0, 1 - x * x) ** 1.4
            ondula = .006 * math.sin(3 * t + 1.3)                         # o doce é feito à mão: não é perfeito
            z = FUNDO + DOCE_H * max(0.0, h * (1 - sulco) + ondula * h)
            k = 1 + .22 * (1 - h)                                           # laterais pegam a faixa de cacau fora do topo (sem estrias)
            v.append([x * DOCE_A, z, y * DOCE_B]); uv.append([.5 + .40 * x * k, .5 - .40 * y * k])
    v = np.array(v, np.float32); f = grade(nt, nr)
    f = f[:, ::-1].copy()                                                  # normais para fora (para cima)
    return v, np.array(uv, np.float32), f

# ── farofa: pedrinhas de biscoito em meia-lua na frente do doce ──
def farofa():
    vs, fs, base = [], [], 0
    ico = np.array([[-1, 1.618, 0], [1, 1.618, 0], [-1, -1.618, 0], [1, -1.618, 0], [0, -1, 1.618], [0, 1, 1.618], [0, -1, -1.618], [0, 1, -1.618], [1.618, 0, -1], [1.618, 0, 1], [-1.618, 0, -1], [-1.618, 0, 1]], float)
    ico /= np.linalg.norm(ico, axis=1, keepdims=True)
    fi = np.array([[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]])
    for _ in range(320):
        ang = rng.uniform(math.radians(200), math.radians(340)); dist = rng.uniform(1.0, 1.45)
        cx, cz = math.cos(ang) * DOCE_A * dist, -math.sin(ang) * DOCE_B * dist * 1.05
        tam = rng.uniform(.0008, .0022); esc = rng.uniform(.6, 1.4, 3)
        p = ico * esc * tam; p[:, 1] = np.abs(p[:, 1]) * .7
        p += [cx, FUNDO, cz]; vs.append(p); fs.append(fi + base); base += 12
    v = np.vstack(vs).astype(np.float32); return v, np.zeros((len(v), 2), np.float32), np.vstack(fs).astype(np.uint32)

def tex_doce():
    # laterais: cacau fino da foto de estúdio (fundo cinza fica de fora), sem a sombra da luz, espelhado até cobrir tudo
    lado = Image.open(LADO).convert('RGB').crop((620, 560, 900, 625))
    a = np.asarray(lado).astype(np.float32); luz = np.asarray(lado.filter(ImageFilter.GaussianBlur(25))).astype(np.float32)
    a = a - luz + luz.reshape(-1, 3).mean(0); t = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    w, h = t.size; tile = Image.new('RGB', (2 * w, 2 * h)); tile.paste(t, (0, 0)); tile.paste(t.transpose(0), (w, 0)); tile.paste(t.transpose(1), (0, h)); tile.paste(t.transpose(0).transpose(1), (w, h))
    base = Image.new('RGB', (1024, 1024))
    for y in range(0, 1024, 2 * h):
        for x in range(0, 1024, 2 * w): base.paste(tile, (x, y))
    # topo: só o doce recortado da foto de cima (com o sulco); a mesa de madeira não entra
    topo = Image.open(FOTO).convert('RGB').crop((563, 416, 967, 714)).resize((820, 820), Image.LANCZOS)
    m = Image.new('L', (820, 820), 0); from PIL import ImageDraw; ImageDraw.Draw(m).ellipse((50, 50, 770, 770), fill=255); m = m.filter(ImageFilter.GaussianBlur(30))
    lisa = np.asarray(topo).astype(np.float32); tom = np.asarray(base).reshape(-1, 3).mean(0) / lisa.reshape(-1, 3).mean(0)
    topo = Image.fromarray(np.clip(lisa * tom, 0, 255).astype(np.uint8))       # mesmo tom das laterais (a foto de cima tem luz amarela)
    base.paste(topo, (102, 102), m)
    a = np.asarray(base).astype(np.float32); cinza = a.mean(2, keepdims=True)
    a = (cinza + (a - cinza) * 0.78) * 0.78                                       # a luz do render já ilumina: tira o brilho da foto
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def tex_prato():
    n = 1024; base = np.zeros((n, n, 3), np.float32) + [44, 26, 21]
    ruido = rng.normal(0, 1, (n, n)); base += (ruido[..., None] * 3)
    yy, xx = np.mgrid[0:n, 0:n]; r = np.hypot(xx - n / 2, yy - n / 2) / (n / 2)
    bronze = np.clip((r - .975) / .02, 0, 1)[..., None] * .7                     # filete de bronze na beirada (fotos de estúdio)
    base = base * (1 - bronze) + (np.array([92, 62, 42]) + ruido[..., None] * 4) * bronze
    pont = rng.random((n, n)) > .992; base[pont] = [120, 82, 60]                 # pintinhas do esmalte
    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)); return im

def jpg(im, q=86):
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True); return b.getvalue()

partes = [('prato', *prato(), 0), ('doce', *doce(), 1), ('farofa', *farofa(), 2)]
# ── monta o GLB (glTF 2.0 binário), sem extensões ──
bin_ = bytearray(); views, acc, meshes, nodes = [], [], [], []
def add(dados, alvo=None):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); bin_.extend(dados); v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(dados)}
    if alvo: v['target'] = alvo
    views.append(v); return len(views) - 1
for nome, v, uv, f, mat in partes:
    n = normais(v, f)
    a_p = len(acc); acc.append({'bufferView': add(v.tobytes(), 34962), 'componentType': 5126, 'count': len(v), 'type': 'VEC3', 'min': v.min(0).tolist(), 'max': v.max(0).tolist()})
    acc.append({'bufferView': add(n.astype(np.float32).tobytes(), 34962), 'componentType': 5126, 'count': len(v), 'type': 'VEC3'})
    acc.append({'bufferView': add(uv.tobytes(), 34962), 'componentType': 5126, 'count': len(v), 'type': 'VEC2'})
    acc.append({'bufferView': add(f.astype(np.uint32).tobytes(), 34963), 'componentType': 5125, 'count': f.size, 'type': 'SCALAR'})
    meshes.append({'name': nome, 'primitives': [{'attributes': {'POSITION': a_p, 'NORMAL': a_p + 1, 'TEXCOORD_0': a_p + 2}, 'indices': a_p + 3, 'material': mat}]})
    nodes.append({'mesh': len(meshes) - 1, 'name': nome})
img_doce, img_prato = add(jpg(tex_doce())), add(jpg(tex_prato(), 80))
g = {'asset': {'version': '2.0', 'generator': 'SemReservas gerar-doce-teste'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
     'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}],
     'images': [{'bufferView': img_prato, 'mimeType': 'image/jpeg'}, {'bufferView': img_doce, 'mimeType': 'image/jpeg'}],
     'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'textures': [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}],
     'materials': [
        {'name': 'ceramica', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 0.6}},
        {'name': 'cacau', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 1}, 'metallicFactor': 0.0, 'roughnessFactor': 0.98}},
        {'name': 'farofa', 'pbrMetallicRoughness': {'baseColorFactor': [0.10, 0.045, 0.025, 1], 'metallicFactor': 0.0, 'roughnessFactor': 1.0}}]}
while len(bin_) % 4: bin_.append(0)
g['buffers'][0]['byteLength'] = len(bin_)
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bin_
open(SAIDA, 'wb').write(out)
todos = np.vstack([p[1] for p in partes]); d = todos.max(0) - todos.min(0)
print('GLB', SAIDA, len(out), 'bytes | tamanho (m) x,y,z =', [round(float(x), 4) for x in d], '| base y =', round(float(todos.min(0)[1]), 4), '| centro x,z =', round(float((todos.max(0)[0] + todos.min(0)[0]) / 2), 4), round(float((todos.max(0)[2] + todos.min(0)[2]) / 2), 4))
