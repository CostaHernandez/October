"""Punto de entrada para PythonAnywhere (WSGI). Reutiliza la lógica de servidor.py."""
import json, mimetypes, time
import servidor as s

SEGURIDAD = [("X-Content-Type-Options", "nosniff"), ("X-Frame-Options", "DENY"),
             ("Referrer-Policy", "strict-origin-when-cross-origin")]
WEB = (s.BASE / "web").resolve()

def responder(start, estado, tipo, cuerpo):
    start(estado, [("Content-Type", tipo), ("Content-Length", str(len(cuerpo)))] + SEGURIDAD)
    return [cuerpo]

def application(env, start):
    ruta = env.get("PATH_INFO", "/")
    if env["REQUEST_METHOD"] == "POST" and ruta.startswith("/api/"):
        estado = "200 OK"
        try:
            largo = int(env.get("CONTENT_LENGTH") or 0)
            if not 0 < largo <= 18_000_000: raise ValueError("Archivo demasiado grande.")
            b = json.loads(env["wsgi.input"].read(largo))
            with s.candado:
                d = s.leer()
                correo, expira = s.sesiones.get(env.get("HTTP_X_TOKEN", ""), (None, 0))
                if time.time() > expira: correo = None
                u = next((x for x in d["usuarios"] if x["correo"] == correo), None)
                s.vencer(d)
                r = s.api(d, ruta.removeprefix("/api/"), b, u)
                s.guardar(d)
        except PermissionError: estado, r = "403 Forbidden", {"error": "Solo el administrador."}
        except ValueError as e: estado, r = "400 Bad Request", {"error": str(e)}
        except (KeyError, TypeError, AttributeError, IndexError): estado, r = "400 Bad Request", {"error": "Datos incompletos."}
        return responder(start, estado, "application/json", json.dumps(r).encode())
    nombre = ruta.encode("latin-1").decode("utf-8", "replace").lstrip("/") or "index.html"
    archivo = (WEB / nombre).resolve()
    if not archivo.is_relative_to(WEB) or not archivo.is_file():
        return responder(start, "404 Not Found", "text/plain; charset=utf-8", b"No encontrado")
    tipo = mimetypes.guess_type(archivo.name)[0] or "application/octet-stream"
    return responder(start, "200 OK", tipo, archivo.read_bytes())
