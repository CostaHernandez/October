let sesion: any = JSON.parse(sessionStorage.getItem("s") ?? "null");
let datos: any = { productos: [], pedidos: [], avisos: [] };
let vista = "tienda";
const ESTADOS: any = { compra: ["Pendiente de pago", "Pago confirmado", "Preparando", "Enviado", "Entregado", "Cancelado"], reserva: ["Pendiente", "Aprobada", "Rechazada", "Vencida", "Completada"] };
const colones = (n: number) => "₡" + n.toLocaleString("es-CR");
const $ = (id: string) => document.getElementById(id)!;
function h(tag: string, props: any = {}, ...hijos: any[]): any {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...hijos);
  return e;
}
const boton = (t: string, f: () => void) => h("button", { type: "button", textContent: t, onclick: f });
const campo = (name: string, placeholder: string, type = "text", required = true) => h("input", { name, placeholder, type, required, ariaLabel: placeholder });

async function api(ruta: string, cuerpo: any = {}) {
  const r = await fetch("/api/" + ruta, { method: "POST", headers: { "X-Token": sesion?.token ?? "" }, body: JSON.stringify(cuerpo) });
  const d = await r.json();
  if (!r.ok) { $("msg").textContent = d.error; throw new Error(d.error); }
  return d;
}
async function cargar() { datos = await api("datos"); pintar(); }
function ir(v: string) { vista = v; $("msg").textContent = ""; cargar(); }
function salir() { sesion = null; sessionStorage.clear(); ir("tienda"); }

function acceso(registro: boolean) {
  const f = h("form", {}, h("h2", { textContent: registro ? "Crear cuenta" : "Iniciar sesión" }),
    ...(registro ? [campo("nombre", "Nombre")] : []), campo("correo", "Correo", "email"), campo("clave", "Contraseña", "password"),
    h("button", { textContent: registro ? "Registrarme" : "Entrar" }));
  f.onsubmit = async (ev: Event) => {
    ev.preventDefault();
    sesion = await api(registro ? "registro" : "entrar", Object.fromEntries(new FormData(f)));
    sessionStorage.setItem("s", JSON.stringify(sesion));
    ir(sesion.rol === "admin" ? "admin" : "tienda");
  };
  return [f];
}
function tarjeta(p: any) {
  const tallas = Object.entries(p.tallas).filter(([, n]) => (n as number) > 0);
  const talla = h("select", { ariaLabel: "Talla" }, ...tallas.map(([t, n]) => new Option(`Talla ${t} (${n})`, t)));
  const cant = h("input", { type: "number", min: 1, value: 1, ariaLabel: "Cantidad" });
  const nombre = campo("c", "Su nombre"), tel = campo("t", "Teléfono", "tel");
  nombre.value = sesion?.nombre ?? "";
  const pedir = async (tipo: string) => {
    const o = await api("pedir", { tipo, id: p.id, talla: talla.value, cantidad: Number(cant.value), cliente: nombre.value, telefono: tel.value });
    await cargar();
    $("msg").textContent = `${tipo === "compra" ? "Pedido" : "Reserva"} ${o.codigo} registrado: ${colones(o.total)}`;
  };
  return h("article", {}, ...(p.foto ? [h("img", { src: p.foto, alt: p.nombre, loading: "lazy" })] : []),
    h("h3", { textContent: p.nombre }), h("p", { textContent: p.descripcion }), h("strong", { textContent: colones(p.precio) }),
    ...(tallas.length ? [talla, cant, nombre, tel, boton("Comprar", () => pedir("compra")), boton("Reservar 48 h", () => pedir("reserva"))] : [h("p", { textContent: "Agotado" })]));
}
function fila(o: any, admin: boolean) {
  const li = h("li", { textContent: `${o.codigo} · ${o.tipo} · ${o.producto} (${o.talla}) x${o.cantidad} · ${colones(o.total)} · ${o.cliente} ${o.telefono} · ` });
  if (!admin) li.append(o.estado);
  else {
    const s = h("select", { ariaLabel: "Estado" }, ...ESTADOS[o.tipo].map((e: string) => new Option(e)));
    s.value = o.estado;
    s.onchange = async () => { try { await api("estado", { codigo: o.codigo, estado: s.value }); } finally { cargar(); } };
    li.append(s);
  }
  return li;
}
function panel() {
  const id = h("select", { name: "id", ariaLabel: "Producto" }, new Option("Producto nuevo", ""), ...datos.productos.map((p: any) => new Option("Editar: " + p.nombre, p.id)));
  const nombre = campo("nombre", "Nombre"), precio = campo("precio", "Precio en colones", "number");
  const desc = h("textarea", { placeholder: "Descripción y explicaciones", required: true });
  const tallas = campo("tallas", "Tallas y cantidad, ej: S:3, M:2");
  const archivo = h("input", { type: "file", accept: "image/png,image/jpeg", ariaLabel: "Foto" });
  id.onchange = () => {
    const p = datos.productos.find((x: any) => x.id === id.value);
    nombre.value = p?.nombre ?? ""; precio.value = p?.precio ?? ""; desc.value = p?.descripcion ?? "";
    tallas.value = p ? Object.entries(p.tallas).map(([t, n]) => `${t}:${n}`).join(", ") : "";
  };
  const f = h("form", {}, h("h2", { textContent: "Productos" }), id, nombre, precio, desc, tallas, archivo, h("button", { textContent: "Guardar" }),
    boton("Eliminar seleccionado", async () => { if (id.value) { await api("eliminar", { id: id.value }); cargar(); } }));
  f.onsubmit = async (ev: Event) => {
    ev.preventDefault();
    const file = archivo.files?.[0];
    const foto = file ? await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); }) : "";
    await api("producto", { id: id.value, nombre: nombre.value, precio: Number(precio.value), descripcion: desc.value, foto,
      tallas: Object.fromEntries(tallas.value.split(",").map((x: string) => { const [t, n] = x.split(":"); return [t.trim(), Number(n)]; })) });
    await cargar();
    $("msg").textContent = "Producto guardado.";
  };
  return [h("h2", { textContent: "Notificaciones" }), h("ul", { id: "avisos" }), f, h("h2", { textContent: "Ventas y reservaciones" }), h("ul", { id: "lista" })];
}
function listas() {
  $("avisos")?.replaceChildren(...[...datos.avisos].reverse().map((a: string) => h("li", { textContent: a })));
  $("lista")?.replaceChildren(...[...datos.pedidos].reverse().map((o: any) => fila(o, sesion?.rol === "admin")));
}
function pintar() {
  const nav = [boton("Tienda", () => ir("tienda"))];
  if (!sesion) nav.push(boton("Iniciar sesión", () => ir("entrar")), boton("Registrarme", () => ir("registro")));
  else nav.push(sesion.rol === "admin" ? boton("Administración", () => ir("admin")) : boton("Mis compras", () => ir("mias")), boton("Salir", salir));
  $("vista").replaceChildren(...(vista === "entrar" ? acceso(false) : vista === "registro" ? acceso(true) : vista === "admin" ? panel()
    : vista === "mias" ? [h("h2", { textContent: "Mis compras y reservas" }), h("ul", { id: "lista" })]
    : [datos.productos.length ? h("section", { className: "grid" }, ...datos.productos.map(tarjeta)) : h("p", { textContent: "Aún no hay productos." })]));
  listas();
}
setInterval(async () => { if (vista === "admin" && !document.activeElement?.matches("#lista select")) { datos = await api("datos"); listas(); } }, 10000);
cargar();
