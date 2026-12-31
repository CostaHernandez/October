"use strict";
/* Catálogo, ficha de producto, comparador, carrito, cuenta, páginas y gráfica */
const guardado = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
let carrito = guardado("carrito"), comparar = guardado("comparar");
const filtro = { q: "", categoria: "", talla: "", orden: "" };
const persistir = () => { localStorage.setItem("carrito", JSON.stringify(carrito)); localStorage.setItem("comparar", JSON.stringify(comparar)); $("cartCount").textContent = carrito.reduce((s, i) => s + i.cantidad, 0); };
const buscarP = id => datos.productos.find(p => p.id === id);
const promedio = p => p.resenas?.length ? p.resenas.reduce((s, r) => s + r.estrellas, 0) / p.resenas.length : 0;
const estrellas = n => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
const nota = p => p.resenas?.length ? `${estrellas(promedio(p))} ${promedio(p).toFixed(1)} (${p.resenas.length})` : "Sin reseñas";
const enlace = (href, texto, clase = "") => h("a", { href, textContent: texto, className: clase });
const pagina = (titulo, ...c) => h("section", { className: "pagina" }, h("h2", {}, titulo), ...c);
const opciones = (etiqueta, lista, clave) => {
    const s = h("select", { ariaLabel: etiqueta }, new Option(etiqueta, ""), ...lista.map(x => new Option(...[].concat(x))));
    s.value = filtro[clave]; s.onchange = () => { filtro[clave] = s.value; llenar(); }; return s;
};

function alternarComparar(id) {
    if (comparar.includes(id)) comparar = comparar.filter(x => x !== id);
    else if (comparar.length < 3) comparar.push(id);
    else return mostrarMensaje("Puedes comparar hasta 3 productos.", "error");
    persistir(); pintar();
}

tarjeta = p => h("article", { className: "product-card" },
    p.foto && h("a", { href: "#producto/" + p.id }, h("img", { src: p.foto, alt: p.nombre, loading: "lazy" })),
    h("div", { className: "product-info" }, h("h3", {}, enlace("#producto/" + p.id, p.nombre)),
        h("span", { className: "estrellas" }, nota(p)), h("strong", { className: "product-price" }, colones(p.precio)),
        enlace("#producto/" + p.id, obtenerTallas(p.tallas).length ? "Ver producto" : "Agotado, ver detalles", "btn"),
        boton(comparar.includes(p.id) ? "Quitar de comparación" : "Comparar", () => alternarComparar(p.id), "btn btn-outline")));

function llenar() {
    const caja = $("resultados"); if (!caja) return;
    const q = filtro.q.toLowerCase();
    const lista = datos.productos.filter(p => `${p.nombre} ${p.descripcion} ${p.categoria || ""}`.toLowerCase().includes(q)
        && (!filtro.categoria || p.categoria === filtro.categoria) && (!filtro.talla || p.tallas[filtro.talla] > 0));
    if (filtro.orden) lista.sort((a, b) => filtro.orden === "estrellas" ? promedio(b) - promedio(a) : (a.precio - b.precio) * (filtro.orden === "menor" ? 1 : -1));
    caja.replaceChildren(...(lista.length ? lista.map(tarjeta) : [h("p", { className: "empty-state" }, datos.productos.length ? "Ningún producto coincide. Cambia los filtros." : "Próximamente tendremos productos.")]));
}

function catalogo() {
    const q = h("input", { id: "q", type: "search", placeholder: "Buscar en el catálogo", ariaLabel: "Buscar en el catálogo", value: filtro.q, oninput: e => { filtro.q = e.target.value; llenar(); } });
    const unicos = a => [...new Set(a.filter(Boolean))].sort();
    return pagina("Catálogo", h("div", { className: "filtros" }, q,
        opciones("Todas las categorías", unicos(datos.productos.map(p => p.categoria)), "categoria"),
        opciones("Todas las tallas", unicos(datos.productos.flatMap(p => Object.keys(p.tallas))), "talla"),
        opciones("Ordenar", [["Menor precio", "menor"], ["Mayor precio", "mayor"], ["Mejor calificados", "estrellas"]], "orden")),
        comparar.length ? enlace("#comparar", `Ver comparación (${comparar.length})`, "btn") : null,
        h("div", { className: "grid", id: "resultados" }));
}

function ficha(p) {
    if (!p) return pagina("Producto no encontrado", enlace("#catalogo", "Volver al catálogo"));
    const fotos = [p.foto, ...(p.fotos || [])].filter(Boolean);
    const grande = fotos.length ? h("img", { src: fotos[0], alt: p.nombre, className: "foto-grande" }) : h("p", {}, "Sin fotografía");
    const talla = h("select", { ariaLabel: "Talla" }, new Option("Selecciona una talla", ""), ...obtenerTallas(p.tallas).map(([t, n]) => new Option(`${t} (${n} disponibles)`, t)));
    const cant = h("input", { type: "number", min: "1", value: "1", ariaLabel: "Cantidad" });
    const nombre = campo("cliente", "Nombre completo"), tel = campo("telefono", "Teléfono", "tel");
    nombre.value = sesion?.nombre || "";
    const agregar = () => {
        const n = Number(cant.value), previo = carrito.find(i => i.id === p.id && i.talla === talla.value);
        try { validarCompra(p, n + (previo?.cantidad || 0), talla.value); } catch (e) { return mostrarError(e); }
        if (previo) previo.cantidad += n; else carrito.push({ id: p.id, talla: talla.value, cantidad: n });
        persistir(); mostrarMensaje("Agregado al carrito.");
    };
    const puntos = h("select", { ariaLabel: "Puntaje" }, ...[5, 4, 3, 2, 1].map(n => new Option(estrellas(n), n)));
    const opinion = h("textarea", { placeholder: "¿Qué te pareció?", maxLength: 500, required: true, ariaLabel: "Tu reseña" });
    const form = h("form", { onsubmit: async e => {
        e.preventDefault();
        try { await api("resena", { id: p.id, estrellas: Number(puntos.value), texto: opinion.value }); await cargar(); mostrarMensaje("Reseña publicada."); } catch (x) { mostrarError(x); }
    } }, puntos, opinion, h("button", { type: "submit", className: "btn" }, "Publicar reseña"));
    return pagina(p.nombre, h("div", { className: "ficha" },
        h("div", {}, grande, h("div", { className: "miniaturas" }, ...(fotos.length > 1 ? fotos.map((f, i) => h("button", { type: "button", ariaLabel: "Foto " + (i + 1), onclick: () => grande.src = f }, h("img", { src: f, alt: "" }))) : []))),
        h("div", { className: "compra" }, h("span", { className: "estrellas" }, nota(p)), h("strong", { className: "product-price" }, colones(p.precio)), h("p", {}, p.descripcion),
            ...(obtenerTallas(p.tallas).length ? [talla, cant, boton("Agregar al carrito", agregar, "btn"), h("h3", {}, "Reservar 48 horas"),
                ...(sesion ? [nombre, tel, boton("Reservar", () => pedir(p, talla, cant, nombre, tel, "reserva"), "btn btn-outline")] : [enlace("#cuenta", "Inicia sesión para reservar")])] : [h("p", {}, "Producto agotado.")]),
            boton(comparar.includes(p.id) ? "Quitar de comparación" : "Comparar", () => alternarComparar(p.id), "btn btn-outline"),
            comparar.length ? enlace("#comparar", `Ver comparación (${comparar.length})`) : null)),
        h("h3", {}, "Reseñas"), ...(p.resenas || []).map(r => h("blockquote", {}, h("span", { className: "estrellas" }, estrellas(r.estrellas)), h("p", {}, r.texto), h("small", {}, r.nombre))),
        sesion ? form : enlace("#cuenta", "Inicia sesión para dejar tu reseña"));
}

function comparacion() {
    const ps = comparar.map(buscarP).filter(Boolean);
    if (!ps.length) return pagina("Comparar", h("p", {}, "Elige hasta 3 productos desde el catálogo."), enlace("#catalogo", "Ir al catálogo", "btn"));
    const fila = (t, f) => h("tr", {}, h("th", {}, t), ...ps.map(p => h("td", {}, f(p))));
    return pagina("Comparar", h("div", { className: "tabla" }, h("table", {},
        fila("Producto", p => enlace("#producto/" + p.id, p.nombre)), fila("Foto", p => p.foto ? h("img", { src: p.foto, alt: p.nombre }) : "Sin foto"),
        fila("Precio", p => colones(p.precio)), fila("Categoría", p => p.categoria || "—"), fila("Tallas", p => obtenerTallas(p.tallas).map(x => x[0]).join(", ") || "Agotado"),
        fila("Calificación", nota), fila("Descripción", p => p.descripcion), fila("", p => boton("Quitar", () => alternarComparar(p.id), "btn btn-outline")))));
}

function vistaCarrito() {
    const items = carrito.filter(i => buscarP(i.id));
    if (!items.length) return pagina("Carrito", h("p", {}, "Tu carrito está vacío."), enlace("#catalogo", "Ver catálogo", "btn"));
    const nombre = campo("cliente", "Nombre completo"), tel = campo("telefono", "Teléfono", "tel");
    nombre.value = sesion?.nombre || "";
    const entrega = h("select", { ariaLabel: "Entrega", required: true }, new Option("¿Cómo quieres recibirlo?", ""), new Option("Retiro coordinado"), new Option("Correos de Costa Rica"));
    const direccion = h("textarea", { placeholder: "Provincia, cantón, distrito y señas", ariaLabel: "Dirección de envío", maxLength: 300, hidden: true });
    entrega.onchange = () => { direccion.hidden = !(direccion.required = entrega.value === "Correos de Costa Rica"); };
    const pago = h("select", { ariaLabel: "Forma de pago", required: true }, new Option("Forma de pago", ""), new Option("SINPE Móvil"), new Option("Transferencia bancaria"));
    const form = h("form", { onsubmit: async e => {
        e.preventDefault();
        const enviar = e.submitter; enviar.disabled = true;
        const codigos = [];
        try {
            for (const i of [...items]) {
                const o = await api("pedir", { tipo: "compra", ...i, cliente: nombre.value, telefono: tel.value, entrega: entrega.value, pago: pago.value, direccion: direccion.value });
                codigos.push(o.codigo); carrito = carrito.filter(x => x !== i); persistir();
            }
            await cargar();
            $("vista").replaceChildren(pagina("Pedido registrado", h("p", {}, "Guarda tu código: " + codigos.join(", ")), h("p", {}, `Te contactaremos al ${tel.value} para darte los datos de pago por ${pago.value}${entrega.value === "Retiro coordinado" ? " y coordinar el retiro" : " y el costo del envío"}.`), enlace("#catalogo", "Seguir comprando", "btn")));
        } catch (x) { await cargar(); mostrarError(x); }
    } }, nombre, tel, entrega, direccion, pago, h("button", { type: "submit", className: "btn" }, "Confirmar pedido"));
    return pagina("Carrito", h("ul", {}, ...items.map(i => h("li", { className: "order-item" }, h("strong", {}, buscarP(i.id).nombre), ` · Talla ${i.talla} · ${i.cantidad} × ${colones(buscarP(i.id).precio)} `,
        boton("Quitar", () => { carrito = carrito.filter(x => x !== i); persistir(); pintar(); }, "btn btn-outline")))),
        h("p", { className: "product-price" }, "Total: " + colones(items.reduce((s, i) => s + i.cantidad * buscarP(i.id).precio, 0))), form);
}

function cuenta() {
    if (!sesion) return pagina("Mi cuenta", h("div", { className: "ficha" }, ...acceso(false), ...acceso(true)));
    return pagina("Mi cuenta", h("p", {}, `Hola, ${sesion.nombre}.`), boton("Cerrar sesión", salir, "btn btn-outline"), h("h3", {}, "Mis compras y reservas"),
        datos.pedidos.length ? h("ul", {}, ...[...datos.pedidos].reverse().map(o => fila(o))) : h("p", {}, "Todavía no tienes pedidos."));
}

function inicio() {
    // Primero los más vendidos; los espacios libres se completan con los más nuevos
    const destacados = [...datos.productos].reverse().sort((a, b) => b.vendidos - a.vendidos).slice(0, 4);
    return h("section", { className: "store-section" },
        h("div", { className: "section-title" },
            h("span", { className: "section-subtitle" }, "OCTOBER TREASURE"),
            h("h2", {}, "Encuentra tu próximo tesoro"),
            h("p", {}, "Explora la colección, compara y reserva por 48 horas."),
            enlace("#catalogo", "Ver catálogo", "btn")),
        destacados.length ? h("div", { className: "destacados" },
            h("h3", {}, destacados[0].vendidos ? "Los más vendidos" : "Productos destacados"),
            h("div", { className: "grid" }, ...destacados.map(tarjeta)),
            h("p", {}, enlace("#catalogo", "Ver todo el catálogo", "btn")))
            : h("p", { className: "empty-state" }, "Próximamente tendremos productos disponibles."));
}

const PAGINAS = {
    nosotros: ["Sobre nosotros", "October Treasure es una tienda en línea para descubrir piezas especiales.", "Conoce nuestras novedades en Instagram."],
    contacto: ["Contacto", "Escríbenos por mensaje directo en Instagram: @october_treasure."],
    politicas: ["Políticas de compra", "Precios en colones costarricenses.", "Las reservas requieren una cuenta y se mantienen 48 horas; si no se aprueban a tiempo, vencen y el producto vuelve al inventario.", "Los pedidos quedan como «Pendiente de pago» hasta que la tienda confirme el pago.", "Para cambios o devoluciones, contáctanos con tu código de pedido."]
};

function resumen() {
    const dato = (t, n) => h("div", {}, t, h("b", {}, n));
    return h("div", { className: "resumen" },
        dato("Pedidos por cobrar", datos.pedidos.filter(o => o.estado === "Pendiente de pago").length),
        dato("Reservas por aprobar", datos.pedidos.filter(o => o.estado === "Pendiente").length),
        dato("Productos", datos.productos.length),
        dato("Agotados", datos.productos.filter(p => !obtenerTallas(p.tallas).length).length));
}

function grafica() {
    const meses = [...Array(6)].map((_, k) => { const f = new Date(); f.setDate(1); f.setMonth(f.getMonth() - 5 + k); return f; });
    const suma = (lista, m) => lista.filter(x => x.fecha && new Date(x.fecha * 1000).toDateString().slice(4, 7) === m.toDateString().slice(4, 7) && new Date(x.fecha * 1000).getFullYear() === m.getFullYear()).reduce((s, x) => s + x.total, 0);
    const ventas = datos.pedidos.filter(o => ["Pago confirmado", "Preparando", "Enviado", "Entregado", "Completada"].includes(o.estado));
    const v = meses.map(m => [suma(ventas, m), suma(datos.compras || [], m)]), max = Math.max(1, ...v.flat());
    const barra = (n, c, t) => h("i", { className: c, style: `height:${n / max * 100}%`, title: `${t}: ${colones(n)}`, ariaLabel: `${t}: ${colones(n)}` });
    const detalle = h("input", { placeholder: "Qué se compró", required: true, ariaLabel: "Detalle de la compra" });
    const total = h("input", { type: "number", min: "1", placeholder: "Monto en colones", required: true, ariaLabel: "Monto" });
    return h("section", { className: "admin-section" }, h("h2", {}, "Ventas y compras, últimos 6 meses"),
        h("p", {}, h("b", { className: "k v" }), "Ventas pagadas ", h("b", { className: "k c" }), "Compras a proveedores"),
        h("div", { className: "grafica" }, ...meses.map((m, k) => h("div", {}, h("div", {}, barra(v[k][0], "v", "Ventas"), barra(v[k][1], "c", "Compras")),
            h("small", {}, m.toLocaleDateString("es-CR", { month: "short" })), h("small", {}, colones(v[k][0]) + " / " + colones(v[k][1]))))),
        h("form", { onsubmit: async e => { e.preventDefault(); try { await api("compra_proveedor", { detalle: detalle.value, total: Number(total.value) }); await cargar(); mostrarMensaje("Compra registrada."); } catch (x) { mostrarError(x); } } },
            h("h3", {}, "Registrar compra a proveedor"), detalle, total, h("button", { type: "submit", className: "btn" }, "Registrar compra")));
}

const pintarBase = pintar, irBase = ir;
pintar = function () {
    pintarBase();
    const [ruta, id] = location.hash.slice(1).split("/");
    const vistas = { catalogo, comparar: comparacion, carrito: vistaCarrito, cuenta, producto: () => ficha(buscarP(id)) };
    let nodo = vistas[ruta]?.();
    if (PAGINAS[ruta]) { const [t, ...ps] = PAGINAS[ruta]; nodo = pagina(t, ...ps.map(x => h("p", {}, x)), ruta === "contacto" ? h("a", { href: CONFIG.instagram, target: "_blank", rel: "noopener", className: "btn" }, "Abrir Instagram") : null); }
    if (!nodo && vista === "tienda") nodo = inicio();
    if (nodo) $("vista").replaceChildren(nodo);
    else if (vista === "admin" && sesion?.rol === "admin") $("vista").prepend(resumen(), grafica());
    llenar(); listas(); persistir();
    $("nav").firstChild.after(enlace("#catalogo", "Catálogo", "nav-link"), enlace("#carrito", "Carrito", "nav-link"));
};
ir = v => { history.replaceState(null, "", location.pathname); return irBase(v); };
addEventListener("hashchange", () => { if (location.hash === "#contenido-principal") return; vista = "tienda"; $("nav").classList.remove("abierto"); pintar(); scrollTo(0, 0); });
$("btnCarrito").onclick = () => location.hash = "carrito";
$("btnBuscar").onclick = () => { location.hash = "catalogo"; setTimeout(() => $("q")?.focus(), 100); };
$("menuToggle").onclick = e => e.currentTarget.setAttribute("aria-expanded", $("nav").classList.toggle("abierto"));
$("currentYear").textContent = new Date().getFullYear();
