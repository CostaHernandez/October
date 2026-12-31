import base64, hashlib, json, os, secrets, sys, threading, time, uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).parent
DB, FOTOS = BASE / "datos.json", BASE / "web" / "fotos"
candado, sesiones, fallos = threading.Lock(), {}, {}
ESTADOS = {"compra": ["Pendiente de pago", "Pago confirmado", "Preparando", "Enviado", "Entregado", "Cancelado"],
           "reserva": ["Pendiente", "Aprobada", "Rechazada", "Vencida", "Completada"]}
LIBERAN = ["Cancelado", "Rechazada", "Vencida"]

def leer():
    return json.loads(DB.read_text("utf-8")) if DB.exists() else {"usuarios": [], "productos": [], "pedidos": [], "avisos": []}

def guardar(d):
    tmp = DB.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=2), "utf-8")
    os.replace(tmp, DB)

def cifrar(clave, sal):
    return hashlib.pbkdf2_hmac("sha256", clave.encode(), bytes.fromhex(sal), 200_000).hex()

def usuario(nombre, correo, clave, rol):
    sal = secrets.token_hex(16)
    return {"nombre": nombre, "correo": correo, "sal": sal, "clave": cifrar(clave, sal), "rol": rol}

def texto(v, maximo=200):
    if not isinstance(v, str) or not v.strip() or len(v) > maximo: raise ValueError("Complete todos los campos.")
    return v.strip()

def entero(v):
    if type(v) is not int or not 0 <= v <= 10_000_000: raise ValueError("Número no válido.")
    return v

def cambiar(d, o, estado):
    if estado in LIBERAN:
        for p in d["productos"]:
            if p["id"] == o["producto_id"] and o["talla"] in p["tallas"]: p["tallas"][o["talla"]] += o["cantidad"]
    o["estado"] = estado

def vencer(d):
    for o in d["pedidos"]:
        if o["estado"] == "Pendiente" and time.time() > o["vence"]: cambiar(d, o, "Vencida")

def foto(dato):
    b = base64.b64decode(dato.split(",", 1)[1], validate=True)
    ext = "jpg" if b[:3] == b"\xff\xd8\xff" else "png" if b[:8] == b"\x89PNG\r\n\x1a\n" else None
    if not ext or len(b) > 3_000_000: raise ValueError("Use una foto JPG o PNG de hasta 3 MB.")
    nombre = f"{uuid.uuid4().hex}.{ext}"
    FOTOS.mkdir(exist_ok=True)
    (FOTOS / nombre).write_bytes(b)
    return "fotos/" + nombre

def api(d, ruta, b, u):
    admin = u and u["rol"] == "admin"
    if ruta == "registro":
        correo, clave = texto(b["correo"]).lower(), texto(b["clave"])
        if len(clave) < 8: raise ValueError("La contraseña necesita 8 caracteres.")
        if any(x["correo"] == correo for x in d["usuarios"]): raise ValueError("Ese correo ya está registrado.")
        d["usuarios"].append(usuario(texto(b["nombre"]), correo, clave, "cliente"))
        ruta = "entrar"
    if ruta == "entrar":
        correo = str(b["correo"]).strip().lower()
        recientes = [t for t in fallos.get(correo, []) if time.time() - t < 900]
        if len(recientes) >= 5: raise ValueError("Demasiados intentos. Espere 15 minutos.")
        x = next((x for x in d["usuarios"] if x["correo"] == correo), None)
        if not x or not secrets.compare_digest(x["clave"].encode(), cifrar(str(b["clave"]), x["sal"]).encode()):
            fallos[correo] = recientes + [time.time()]
            raise ValueError("Correo o contraseña incorrectos.")
        fallos.pop(correo, None)
        t = secrets.token_urlsafe(32)
        sesiones[t] = (x["correo"], time.time() + 28800)
        return {"token": t, "nombre": x["nombre"], "rol": x["rol"]}
    if ruta == "datos":
        mios = [o for o in d["pedidos"] if admin or (u and o["correo"] == u["correo"])]
        productos = [{**p, "resenas": [{k: r[k] for k in ("nombre", "estrellas", "texto")} for r in p.get("resenas", [])]} for p in d["productos"]]
        pagadas = ["Pago confirmado", "Preparando", "Enviado", "Entregado", "Completada"]
        for p in productos:
            p["vendidos"] = sum(o["cantidad"] for o in d["pedidos"] if o["producto_id"] == p["id"] and o["estado"] in pagadas)
        return {"productos": productos, "compras": d.get("compras", []) if admin else [], "pedidos": mios, "avisos": d["avisos"][-30:] if admin else []}
    if ruta == "resena":
        if not u: raise ValueError("Inicie sesión para opinar.")
        p = next((p for p in d["productos"] if p["id"] == b["id"]), None)
        n = entero(b["estrellas"])
        if not p or not 1 <= n <= 5: raise ValueError("Elija de 1 a 5 estrellas.")
        otras = [r for r in p.get("resenas", []) if r["correo"] != u["correo"]]
        p["resenas"] = otras + [{"correo": u["correo"], "nombre": u["nombre"], "estrellas": n, "texto": texto(b["texto"], 500)}]
        return {"ok": True}
    if ruta == "pedir":
        tipo, n = b["tipo"], entero(b["cantidad"])
        if tipo not in ESTADOS: raise ValueError("Tipo no válido.")
        if tipo == "reserva" and not u: raise ValueError("Inicie sesión para reservar.")
        p = next((p for p in d["productos"] if p["id"] == b["id"]), None)
        if not p or n < 1 or p["tallas"].get(b["talla"], 0) < n: raise ValueError("No hay existencias de esa talla.")
        extra = {}
        if tipo == "compra":
            entrega, pago = b.get("entrega"), b.get("pago")
            if entrega not in ("Retiro coordinado", "Correos de Costa Rica") or pago not in ("SINPE Móvil", "Transferencia bancaria"):
                raise ValueError("Elija la entrega y la forma de pago.")
            extra = {"entrega": entrega, "pago": pago, "direccion": texto(b.get("direccion"), 300) if entrega == "Correos de Costa Rica" else ""}
        cliente, telefono = texto(b["cliente"]), texto(b["telefono"], 20)
        p["tallas"][b["talla"]] -= n
        o = {"codigo": "OT-" + uuid.uuid4().hex[:8].upper(), "tipo": tipo, "producto_id": p["id"], "producto": p["nombre"],
             "talla": b["talla"], "cantidad": n, "total": n * p["precio"], "cliente": cliente,
             "telefono": telefono, **extra, "correo": u["correo"] if u else "", "estado": ESTADOS[tipo][0], "vence": time.time() + 172800, "fecha": time.time()}
        d["pedidos"].append(o)
        d["avisos"].append(f"{'Nueva venta' if tipo == 'compra' else 'Nueva reservación'} {o['codigo']}: {p['nombre']} ({o['talla']}) x{n}, {o['cliente']}")
        return o
    if not admin: raise PermissionError
    if ruta == "producto":
        tallas = {texto(k, 20): entero(v) for k, v in b["tallas"].items()}
        nuevo = {"nombre": texto(b["nombre"]), "precio": entero(b["precio"]), "descripcion": texto(b["descripcion"], 800), "tallas": tallas}
        p = next((p for p in d["productos"] if p["id"] == b.get("id")), None)
        if b.get("categoria"): nuevo["categoria"] = texto(b["categoria"], 40)
        if b.get("foto"): nuevo["foto"] = foto(b["foto"])
        if b.get("fotos"): nuevo["fotos"] = [foto(x) for x in b["fotos"][:4]]
        if p: p.update(nuevo)
        else: d["productos"].append({"id": uuid.uuid4().hex[:8], "foto": "", **nuevo})
    elif ruta == "compra_proveedor":
        d.setdefault("compras", []).append({"detalle": texto(b["detalle"]), "total": entero(b["total"]), "fecha": time.time()})
    elif ruta == "eliminar":
        d["productos"] = [p for p in d["productos"] if p["id"] != b["id"]]
    elif ruta == "estado":
        o = next((o for o in d["pedidos"] if o["codigo"] == b["codigo"]), None)
        if not o or o["estado"] in LIBERAN + ["Completada", "Entregado"] or b["estado"] not in ESTADOS[o["tipo"]]:
            raise ValueError("Cambio no permitido.")
        cambiar(d, o, b["estado"])
    else: raise ValueError("No existe.")
    return {"ok": True}

class App(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(BASE / "web"), **k)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        super().end_headers()

    def do_POST(self):
        codigo = 200
        try:
            largo = int(self.headers.get("Content-Length", 0))
            if not 0 < largo <= 18_000_000: raise ValueError("Archivo demasiado grande.")
            b = json.loads(self.rfile.read(largo))
            with candado:
                d = leer()
                correo, expira = sesiones.get(self.headers.get("X-Token", ""), (None, 0))
                if time.time() > expira: correo = None
                u = next((x for x in d["usuarios"] if x["correo"] == correo), None)
                vencer(d)
                r = api(d, self.path.removeprefix("/api/"), b, u)
                guardar(d)
        except PermissionError: codigo, r = 403, {"error": "Solo el administrador."}
        except ValueError as e: codigo, r = 400, {"error": str(e)}
        except (KeyError, TypeError, AttributeError, IndexError): codigo, r = 400, {"error": "Datos incompletos."}
        cuerpo = json.dumps(r).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

if __name__ == "__main__":
    d = leer()
    if "--reiniciar-admin" in sys.argv: d["usuarios"] = [x for x in d["usuarios"] if x["rol"] != "admin"]
    if not any(x["rol"] == "admin" for x in d["usuarios"]):
        clave = secrets.token_urlsafe(9)
        d["usuarios"].append(usuario("Administrador", "admin@tienda.local", clave, "admin"))
        guardar(d)
        print(f"ANOTE ESTO -> Administrador: admin@tienda.local  Contraseña: {clave}", flush=True)
    print("Abra http://localhost:8000", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8000), App).serve_forever()
