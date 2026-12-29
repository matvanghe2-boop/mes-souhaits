"""Images 3D de l'ouverture du site, une par occasion. Demande Blender (5.3) :
  blender -b -P outils/pingouins3d.py -- <dossier de sortie> <noel|anniversaire|fete> [échantillons, 96 par défaut]
Rend un PNG transparent 1500 x 1200, à rogner et convertir en WebP dans images/.
Repris du script des maquettes (Atelier) ; « fete » est l'image de la maquette choisie par l'utilisateur, inchangée."""
import bpy, sys, math
from mathutils import Vector
sortie, quoi, *reste = sys.argv[sys.argv.index("--") + 1:]
ECH = int(reste[0]) if reste else 96

def lin(h):
    c = [int(h[i:i+2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = "CYCLES"; s.cycles.samples = ECH; s.cycles.use_denoising = True
s.render.threads_mode = "FIXED"; s.render.threads = 8
s.render.resolution_x, s.render.resolution_y = 1500, 1200
s.render.resolution_percentage = 100 if ECH > 30 else 50
s.render.film_transparent = True
s.render.image_settings.file_format = "PNG"
s.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("m"); s.world = w; w.use_nodes = True
fond = w.node_tree.nodes["Background"]; fond.inputs[0].default_value = lin("#fff3e0"); fond.inputs[1].default_value = .55

def viser(o, pos, cible):
    o.location = pos; o.rotation_euler = (Vector(cible) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()

def lampe(pos, cible, force, taille, couleur=(1, 1, 1)):
    d = bpy.data.lights.new("l", "AREA"); d.energy = force; d.size = taille; d.color = couleur
    o = bpy.data.objects.new("l", d); s.collection.objects.link(o); viser(o, pos, cible)

def matiere(couleur, rugueux=.8, pate=False):
    m = bpy.data.materials.new("m"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links
    p = n["Principled BSDF"]; p.inputs["Base Color"].default_value = lin(couleur); p.inputs["Roughness"].default_value = rugueux
    if pate:
        t = n.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = 2.6; t.inputs["Detail"].default_value = 5
        c = n.new("ShaderNodeTexCoord"); l.new(c.outputs["Object"], t.inputs["Vector"])
        b = n.new("ShaderNodeBump"); b.inputs["Strength"].default_value = .55; b.inputs["Distance"].default_value = .12
        l.new(t.outputs[0], b.inputs["Height"]); l.new(b.outputs[0], p.inputs["Normal"])
    return m
P = lambda c: matiere(c, .82, True)

def fini(m, biseau=0):
    o = bpy.context.object; o.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if biseau:
        b = o.modifiers.new("b", "BEVEL"); b.width = biseau; b.segments = 6; b.limit_method = "ANGLE"
    for f in o.data.polygons: f.use_smooth = True
    return o

def boule(p, e, m, rot=(0, 0, 0)):
    e = (e,)*3 if isinstance(e, (int, float)) else e
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, location=p, rotation=rot); bpy.context.object.scale = e; return fini(m)
def boite(p, e, m, rz=0, b=.1):
    bpy.ops.mesh.primitive_cube_add(size=1, location=p, rotation=(0, 0, rz)); bpy.context.object.scale = e; return fini(m, b)
def cone(p, r1, r2, h, m, rot=(0, 0, 0), b=.06):
    bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=r1, radius2=r2, depth=h, location=p, rotation=rot); return fini(m, b)
def anneau(p, r, e, m, rot=(0, 0, 0), ech=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=e, major_segments=96, minor_segments=24, location=p, rotation=rot); bpy.context.object.scale = ech; return fini(m)
def boudin(points, r, m):
    """Un rouleau de pâte qui suit des points."""
    c = bpy.data.curves.new("c", "CURVE"); c.dimensions = "3D"; c.bevel_depth = r; c.bevel_resolution = 8; c.use_fill_caps = True
    q = c.splines.new("NURBS"); q.points.add(len(points) - 1); q.use_endpoint_u = True; q.order_u = 4
    for i, a in enumerate(points): q.points[i].co = (*a, 1)
    c.materials.append(m); o = bpy.data.objects.new("c", c); s.collection.objects.link(o); return o

def cadeau(x, y, z, l, h, c, r, rz):
    a, b = P(c), P(r); boite((x, y, z + h/2), (l, l, h), a, rz, .11); boite((x, y, z + h - .12), (l*1.1, l*1.1, .3), a, rz, .09)
    for q in (0, math.pi/2): boite((x, y, z + h/2 + .02), (l*1.125, l*.2, h + .07), b, rz + q, .05)
    for q in (-1, 1):
        d = Vector((math.cos(rz)*q, math.sin(rz)*q, 0))*l*.23
        anneau((x + d.x, y + d.y, z + h + l*.16), l*.2, l*.07, b, (math.pi/2, q*.5, rz))
    boule((x, y, z + h + l*.1), l*.1, b)

X = -1.25
def pingouin(aile_levee=False):
    x = X; n, bl, o_, no = P("#24365c"), P("#fff6e6"), P("#ff9a3d"), matiere("#0a0a0a", .25)
    boule((x, 0, 1.12), (.95, .8, 1.08), n); boule((x, -.36, 1.02), (.7, .52, .84), bl); boule((x, 0, 2.25), (.72, .66, .66), n)
    for q in (-1, 1):
        boule((x + q*.25, -.47, 2.3), (.27, .24, .31), bl); boule((x + q*.24, -.685, 2.31), (.12, .07, .15), no)
        boule((x + q*.36, -.5, .12), (.33, .44, .13), o_)
        if aile_levee and q == 1: boule((x + 1.12, -.12, 1.95), (.17, .32, .66), n, (0, math.pi - .8, 0))
        else: boule((x + q*.98, -.1, 1.3), (.17, .34, .68), n, (0, -q*.42, 0))
    boule((x, -.8, 2.06), (.17, .24, .1), o_)

def etoile(p, r, m, rot=0, ep=.12):
    v = []
    for i in range(10):
        a = math.pi/2 + rot + i*math.pi/5; k = r if i % 2 == 0 else r*.52
        v.append((math.cos(a)*k, math.sin(a)*k))
    me = bpy.data.meshes.new("e"); n = 10
    me.from_pydata([(a, -ep/2, b) for a, b in v] + [(a, ep/2, b) for a, b in v], [],
        [tuple(range(n)), tuple(range(2*n - 1, n - 1, -1))] + [((i + 1) % n, i, i + n, (i + 1) % n + n) for i in range(n)])
    o = bpy.data.objects.new("e", me); s.collection.objects.link(o); o.location = p; me.materials.append(m)
    b = o.modifiers.new("b", "BEVEL"); b.width = r*.11; b.segments = 5; b.limit_method = "ANGLE"
    for f in me.polygons: f.use_smooth = True
    return o

if quoi == "fete":
    pingouin()
    cadeau(1.15, .5, 0, 2.1, 1.5, "#ff4d8b", "#ffd76a", .28); cadeau(1.2, .5, 1.58, 1.45, 1.05, "#b8a4ed", "#ff6b5a", -.2)
    cadeau(2.75, -.7, 0, 1.15, .95, "#1f6b62", "#ffb084", -.35); cadeau(-3.05, .3, 0, 1.35, 1.25, "#e8b94a", "#1f6b62", .3)
    cone((X + .08, 0, 3.22), .42, .03, .95, P("#ff6b5a"), (0, .1, 0), 0); boule((X + .13, 0, 3.74), .15, P("#ffd76a"))
    for p, r, c in (((-2.35, -1.3, .2), .2, "#ff6b5a"), ((.05, -1.5, .17), .17, "#a4d4c5"), ((1.35, -1.6, .24), .24, "#e8b94a")): boule(p, r, P(c))

if quoi == "noel":
    pingouin()
    rouge, creme, vert = P("#ff5a4d"), P("#fff6e6"), P("#1f6b62")
    # bonnet : un bord roulé, un corps qui retombe sur le côté, un pompon
    anneau((X, 0, 2.66), .5, .15, creme, (0, .06, 0), (1.06, 1, 1))
    for i in range(15):
        t = i/14; boule((X + .02 + .62*t*t, -.02 - .1*t, 2.74 + .92*math.sin(t*2.15)*(1 - .22*t)), .5*(1 - t)**.8 + .09, rouge)
    boule((X + .72, -.14, 3.2), .19, creme)
    # écharpe
    anneau((X, -.03, 1.72), .58, .15, rouge, (.08, 0, 0), (1.05, .98, 1)); boule((X + .34, -.66, 1.6), (.17, .13, .17), rouge)
    boudin([(X + .36, -.68, 1.55), (X + .42, -.82, 1.3), (X + .46, -.92, 1.02), (X + .45, -.94, .86)], .13, rouge)
    # sapin : trois étages, des boules, une étoile
    tx, ty = 1.35, .75
    cone((tx, ty, .25), .28, .24, .6, P("#a8642f"))
    for z, r, h in ((1.05, 1.32, 1.35), (1.95, 1.04, 1.2), (2.78, .74, 1.05)): cone((tx, ty, z), r, .16, h, vert, b=.14)
    for a, z, r, c in ((-2.2, .72, 1.17, "#ff6b5a"), (-1.35, .8, 1.13, "#ffd76a"), (-.75, .66, 1.2, "#b8a4ed"), (-1.95, 1.68, .9, "#ffb084"), (-1.05, 1.62, .94, "#ff7fab"), (-1.6, 2.52, .65, "#ffd76a"), (-.85, 2.62, .6, "#ff6b5a")):
        boule((tx + math.cos(a)*r, ty + math.sin(a)*r, z), .155, P(c))
    etoile((tx, ty - .05, 3.55), .36, P("#ffd76a"))
    cadeau(2.85, -.5, 0, 1.2, 1.0, "#ff4d8b", "#ffd76a", -.3); cadeau(-3.05, .3, 0, 1.35, 1.25, "#e8b94a", "#1f6b62", .3)
    cadeau(.62, -1.05, 0, .82, .62, "#b8a4ed", "#ff6b5a", .25)
    # un peu de neige roulée en boules
    for p, r in (((-2.45, -1.3, .2), .2), ((-2.1, -1.55, .12), .12), ((1.75, -1.6, .22), .22), ((2.15, -1.75, .13), .13)): boule(p, r, P("#f4f8fb"))

if quoi == "anniversaire":
    pingouin(aile_levee=True)
    # couronne
    ocre = P("#ffcf4d")
    anneau((X, 0, 2.72), .47, .1, ocre, (0, 0, 0), (1.05, 1, 1.25))
    for i in range(7):
        a = -math.pi/2 + i*2*math.pi/7; cx, cy = X + math.cos(a)*.47, math.sin(a)*.46
        cone((cx, cy, 3.02), .17, .05, .5, ocre, b=.04); boule((cx, cy, 3.3), .085, P(("#ff6b5a", "#b8a4ed", "#a4d4c5")[i % 3]))
    # noeud papillon
    for q in (-1, 1): boule((X + q*.21, -.78, 1.64), (.23, .1, .17), P("#ff4d8b"), (0, q*.25, 0))
    boule((X, -.84, 1.64), .1, P("#ffd76a"))
    # grand gâteau à étages
    gx, gy = 1.3, .45
    for z, r, h, c, g in ((.42, 1.22, .84, "#ff7fab", "#fff6e6"), (1.2, .88, .72, "#b8a4ed", "#fff6e6"), (1.86, .56, .6, "#a4d4c5", "#fff6e6")):
        cone((gx, gy, z), r, r, h, P(c), b=.12); anneau((gx, gy, z + h/2), r*.93, .11, P(g))
        k = max(6, int(r*11))
        for i in range(k): boule((gx + math.cos(i*2*math.pi/k)*r*1.0, gy + math.sin(i*2*math.pi/k)*r*1.0, z + h/2 - .1 - (.1 if i % 2 else 0)), (.12, .12, .17), P(g))
    for dx, dy, h, c in ((-.3, -.1, .5, "#ff6b5a"), (0, -.2, .62, "#ffcf4d"), (.3, -.1, .5, "#ff4d8b")):
        cone((gx + dx, gy + dy, 2.12 + h/2), .075, .07, h, P(c), b=.02); boule((gx + dx, gy + dy, 2.12 + h + .15), (.085, .085, .15), P("#ff9a3d"))
    # ballons
    for bx, by, bz, r, c, px in ((-3.2, .5, 2.75, .52, "#ff6b5a", -3.0), (-2.62, .9, 3.42, .5, "#b8a4ed", -2.95), (2.98, .6, 2.8, .54, "#ff9a3d", 2.85)):
        boule((bx, by, bz), (r, r, r*1.16), P(c)); cone((bx, by, bz - r*1.2), .1, .03, .12, P(c), b=.02)
        boudin([(bx, by, bz - r*1.2), (bx + .12, by, bz - r*1.2 - .5), (px - .08, by, 1.4), (px, by, 1.0)], .022, P("#1a3a3a"))
    cadeau(2.85, -.45, 0, 1.15, .95, "#1f6b62", "#ffb084", -.35); cadeau(-3.0, .3, 0, 1.2, 1.0, "#e8b94a", "#ff4d8b", .3)
    for p, r, c in (((-2.35, -1.3, .2), .2, "#a4d4c5"), ((.0, -1.5, .17), .17, "#ff6b5a"), ((1.5, -1.6, .22), .22, "#b8a4ed")): boule(p, r, P(c))

lampe((-5, -6, 8), (0, 0, 1), 900, 5, (1, .96, .9)); lampe((6, -3, 4), (0, 0, 1), 260, 5, (1, .85, .8))
c = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(c); c.data.lens = 57
viser(c, (0, -13, 3.6), (-.1, 0, 1.72)); s.camera = c
s.render.filepath = f"{sortie}/pingouin-{quoi}.png"; bpy.ops.render.render(write_still=True)
