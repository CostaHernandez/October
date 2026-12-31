
"use strict";

/* =====================================================
   OCTOBER TREASURE
   Sistema de tienda online y administración
   ===================================================== */

/* =====================================================
   1. CONFIGURACIÓN GENERAL
   ===================================================== */



const CONFIG = {
    api: "/api/",
    instagram: "https://www.instagram.com/october_treasure/",
    duracionAviso: 5000,
    intervaloActualizacion: 15000,
    maxImagen: 3_000_000
};

const ESTADOS = {
    compra: [
        "Pendiente de pago",
        "Pago confirmado",
        "Preparando",
        "Enviado",
        "Entregado",
        "Cancelado"
    ],

    reserva: [
        "Pendiente",
        "Aprobada",
        "Rechazada",
        "Vencida",
        "Completada"
    ]
};

/* =====================================================
   2. ESTADO GLOBAL
   ===================================================== */

let sesion = recuperarSesion();

let datos = {
    productos: [],
    pedidos: [],
    avisos: []
};

let vista = "tienda";
let cargando = false;
let actualizando = false;
let temporizadorAviso = null;

/* =====================================================
   3. UTILIDADES
   ===================================================== */

const $ = (id) => document.getElementById(id);

const colones = (valor) => {
    const numero = Number(valor) || 0;

    return new Intl.NumberFormat("es-CR", {
        style: "currency",
        currency: "CRC",
        maximumFractionDigits: 0
    }).format(numero);
};

function recuperarSesion() {
    try {
        return JSON.parse(sessionStorage.getItem("s") || "null");
    } catch {
        sessionStorage.removeItem("s");
        return null;
    }
}

function guardarSesion(sesionActual) {
    sesion = sesionActual;
    sessionStorage.setItem("s", JSON.stringify(sesionActual));
}

function escaparTexto(valor) {
    return String(valor ?? "");
}

/* =====================================================
   4. CONSTRUCTOR DE ELEMENTOS HTML
   ===================================================== */

function h(tag, props = {}, ...hijos) {

    const elemento = document.createElement(tag);

    Object.entries(props).forEach(([clave, valor]) => {

        if (clave === "ariaLabel") {
            elemento.setAttribute("aria-label", valor);
        }

        else if (clave === "className") {
            elemento.className = valor;
        }

        else if (clave.startsWith("on") && typeof valor === "function") {
            elemento.addEventListener(clave.substring(2).toLowerCase(), valor);
        }

        else if (clave === "dataset") {
            Object.assign(elemento.dataset, valor);
        }

        else if (clave in elemento) {
            elemento[clave] = valor;
        }

        else {
            elemento.setAttribute(clave, valor);
        }

    });

    hijos.flat(Infinity).forEach(hijo => {

        if (hijo === null || hijo === undefined || hijo === false) {
            return;
        }

        elemento.append(
            hijo instanceof Node
                ? hijo
                : document.createTextNode(String(hijo))
        );

    });

    return elemento;
}

/* =====================================================
   5. COMPONENTES REUTILIZABLES
   ===================================================== */

const boton = (texto, accion, clase = "") => {

    return h("button", {
        type: "button",
        textContent: texto,
        className: clase,
        onclick: accion
    });

};

const campo = (
    name,
    placeholder,
    type = "text",
    required = true
) => {

    return h("input", {
        name,
        placeholder,
        type,
        required,
        autocomplete: type === "password"
            ? "current-password"
            : "on",
        ariaLabel: placeholder
    });

};

/* =====================================================
   6. NOTIFICACIONES
   ===================================================== */

function mostrarMensaje(mensaje, tipo = "success") {

    const elemento = $("msg");

    if (!elemento) return;

    clearTimeout(temporizadorAviso);

    elemento.textContent = mensaje;
    elemento.className = `notification-area active ${tipo}`;

    temporizadorAviso = setTimeout(() => {

        elemento.classList.remove("active");

    }, CONFIG.duracionAviso);

}

function mostrarError(error) {

    console.error("October Treasure:", error);

    mostrarMensaje(
        error.message || "Ocurrió un error inesperado.",
        "error"
    );

}

/* =====================================================
   7. CONEXIÓN CON LA API
   ===================================================== */

async function api(ruta, cuerpo = {}) {

    let respuesta;

    try {

        respuesta = await fetch(CONFIG.api + ruta, {

            method: "POST",

            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-Token": sesion?.token ?? ""
            },

            credentials: "same-origin",

            body: JSON.stringify(cuerpo)

        });

    } catch (error) {

        throw new Error(
            "No se pudo conectar con el servidor."
        );

    }

    let resultado;

    try {

        resultado = await respuesta.json();

    } catch {

        throw new Error(
            "El servidor devolvió una respuesta inválida."
        );

    }

    if (!respuesta.ok) {

        if (respuesta.status === 401 || respuesta.status === 403) {

            salir();

            throw new Error(
                "Tu sesión expiró o no tienes permisos."
            );

        }

        throw new Error(
            resultado.error || "Error al procesar la solicitud."
        );

    }

    return resultado;

}

/* =====================================================
   8. CARGAR INFORMACIÓN
   ===================================================== */

async function cargar(mostrarCarga = false) {

    if (cargando) return;

    cargando = true;

    try {

        if (mostrarCarga) {

            $("vista").replaceChildren(
                h("p", {
                    textContent: "Cargando October Treasure...",
                    className: "loading"
                })
            );

        }

        const respuesta = await api("datos");

        datos = {
            productos: Array.isArray(respuesta.productos)
                ? respuesta.productos
                : [],

            pedidos: Array.isArray(respuesta.pedidos)
                ? respuesta.pedidos
                : [],

            compras: respuesta.compras || [],

            avisos: Array.isArray(respuesta.avisos)
                ? respuesta.avisos
                : []
        };

        pintar();

    } catch (error) {

        mostrarError(error);

    } finally {

        cargando = false;

    }

}

/* =====================================================
   9. NAVEGACIÓN
   ===================================================== */

async function ir(nuevaVista) {

    vista = nuevaVista;

    $("msg").textContent = "";

    await cargar(true);

}

function salir() {

    sesion = null;

    // No eliminar otros datos de sessionStorage.
    sessionStorage.removeItem("s");

    vista = "tienda";

    cargar(true);

}

/* =====================================================
   10. AUTENTICACIÓN
   ===================================================== */

function acceso(registro = false) {

    const titulo = registro
        ? "Crear cuenta"
        : "Bienvenido nuevamente";

    const f = h(
        "form",
        { className: "auth-form" },

        h("h2", { textContent: titulo }),

        h("p", {
            textContent: registro
                ? "Regístrate para descubrir nuestros productos."
                : "Ingresa a tu cuenta de October Treasure."
        }),

        ...(registro
            ? [campo("nombre", "Nombre completo")]
            : []),

        campo("correo", "Correo electrónico", "email"),

        campo("clave", "Contraseña", "password"),

        h("button", {
            type: "submit",
            textContent: registro ? "Registrarme" : "Iniciar sesión"
        })

    );

    f.onsubmit = async (ev) => {

        ev.preventDefault();

        const submit = f.querySelector('[type="submit"]');

        submit.disabled = true;

        try {

            const resultado = await api(
                registro ? "registro" : "entrar",
                Object.fromEntries(new FormData(f))
            );

            if (!resultado.token || !resultado.rol) {

                throw new Error("Respuesta de autenticación incompleta.");

            }

            guardarSesion(resultado);

            mostrarMensaje("¡Bienvenido a October Treasure!");

            await ir(
                resultado.rol === "admin"
                    ? "admin"
                    : "tienda"
            );

        } catch (error) {

            mostrarError(error);

        } finally {

            submit.disabled = false;

        }

    };

    return [f];

}

/* =====================================================
   11. PRODUCTOS - VALIDACIONES
   ===================================================== */

function obtenerTallas(tallas = {}) {

    return Object.entries(tallas)
        .filter(([talla, cantidad]) =>
            talla && Number(cantidad) > 0
        );

}

function validarCompra(producto, cantidad, talla) {

    if (!producto) {

        throw new Error("Producto no encontrado.");

    }

    if (!Number.isInteger(cantidad) || cantidad < 1) {

        throw new Error("Selecciona una cantidad válida.");

    }

    const tallas = producto.tallas || {};

    if (!talla || !Object.hasOwn(tallas, talla)) {

        throw new Error("Selecciona una talla disponible.");

    }

    if (cantidad > Number(tallas[talla])) {

        throw new Error("No hay suficiente inventario disponible.");

    }

}

/* =====================================================
   12. TARJETAS DE PRODUCTOS
   ===================================================== */

function tarjeta(producto) {

    const tallas = obtenerTallas(producto.tallas);

    const talla = h(
        "select",
        {
            ariaLabel: "Seleccionar talla",
            required: true
        },

        new Option("Selecciona una talla", ""),

        ...tallas.map(([nombre, cantidad]) => {

            return new Option(
                `${nombre} (${cantidad} disponibles)`,
                nombre
            );

        })

    );

    const cantidad = h("input", {
        type: "number",
        min: "1",
        max: "99",
        value: "1",
        ariaLabel: "Cantidad",
        required: true
    });

    const cliente = campo(
        "cliente",
        "Nombre completo"
    );

    const telefono = campo(
        "telefono",
        "Número de teléfono",
        "tel"
    );

    cliente.value = sesion?.nombre || "";

    const imagen = producto.foto
        ? h("img", {
            src: producto.foto,
            alt: producto.nombre,
            loading: "lazy"
        })
        : null;

    const informacion = h(
        "div",
        { className: "product-info" },

        h("h3", {
            textContent: escaparTexto(producto.nombre)
        }),

        h("p", {
            textContent: escaparTexto(producto.descripcion)
        }),

        h("strong", {
            className: "product-price",
            textContent: colones(producto.precio)
        }),

        ...(tallas.length
            ? [
                talla,
                cantidad,
                cliente,
                telefono,

                boton("Comprar ahora", () =>
                    pedir(producto, talla, cantidad, cliente, telefono, "compra"),
                    "btn"
                ),

                boton("Reservar 48 horas", () =>
                    pedir(producto, talla, cantidad, cliente, telefono, "reserva"),
                    "btn btn-outline"
                )
            ]
            : [
                h("p", {
                    textContent: "Producto agotado.",
                    className: "product-out"
                })
            ])

    );

    return h(
        "article",
        { className: "product-card" },
        imagen,
        informacion
    );

}

/* =====================================================
   13. COMPRAS Y RESERVACIONES
   ===================================================== */

async function pedir(
    producto,
    talla,
    cantidad,
    cliente,
    telefono,
    tipo
) {

    try {

        const numero = Number(cantidad.value);

        validarCompra(
            producto,
            numero,
            talla.value
        );

        if (!cliente.value.trim()) {

            throw new Error("Escribe tu nombre.");

        }

        if (!telefono.value.trim()) {

            throw new Error("Escribe tu teléfono.");

        }

        const resultado = await api("pedir", {

            tipo,

            id: producto.id,

            talla: talla.value,

            cantidad: numero,

            cliente: cliente.value.trim(),

            telefono: telefono.value.trim()

        });

        await cargar();

        mostrarMensaje(
            `${tipo === "compra" ? "Pedido" : "Reserva"} ${resultado.codigo} registrado correctamente. Total: ${colones(resultado.total)}`
        );

    } catch (error) {

        mostrarError(error);

    }

}

/* =====================================================
   14. PEDIDOS Y RESERVACIONES
   ===================================================== */

function fila(pedido, administrador = false) {

    const elemento = h("li", {
        className: "order-item"
    });

    elemento.append(

        h("strong", {
            textContent: escaparTexto(pedido.codigo)
        }),

        h("p", {
            textContent:
                `${pedido.tipo} · ${pedido.producto} · ${pedido.talla} · Cantidad: ${pedido.cantidad}`
        }),

        h("p", {
            textContent:
                `${pedido.cliente} · ${pedido.telefono}`
        }),

        h("strong", {
            textContent: colones(pedido.total)
        })

    );

    if (pedido.entrega) {
        elemento.append(h("p", {}, `${pedido.entrega} · ${pedido.pago}${pedido.direccion ? " · " + pedido.direccion : ""}`));
    }

    if (!administrador) {

        elemento.append(
            h("span", {
                textContent: pedido.estado,
                className: "order-status"
            })
        );

    } else {

        const estados = ESTADOS[pedido.tipo] || [];

        const selector = h(
            "select",
            { ariaLabel: "Estado del pedido" },

            ...estados.map(estado =>
                new Option(estado, estado)
            )

        );

        selector.value = pedido.estado;

        selector.onchange = async () => {

            selector.disabled = true;

            try {

                await api("estado", {

                    codigo: pedido.codigo,

                    estado: selector.value

                });

                mostrarMensaje("Estado actualizado.");

                await cargar();

            } catch (error) {

                mostrarError(error);

            } finally {

                selector.disabled = false;

            }

        };

        elemento.append(selector);

    }

    return elemento;

}

/* =====================================================
   15. ADMINISTRACIÓN DE PRODUCTOS
   ===================================================== */

function panel() {

    if (sesion?.rol !== "admin") {

        return [
            h("h2", {
                textContent: "Acceso restringido"
            })
        ];

    }

    const id = h(
        "select",
        { ariaLabel: "Seleccionar producto" },

        new Option("Crear producto nuevo", ""),

        ...datos.productos.map(producto =>
            new Option(producto.nombre, producto.id)
        )

    );

    const nombre = campo("nombre", "Nombre del producto");

    const precio = campo(
        "precio",
        "Precio en colones",
        "number"
    );

    precio.min = "1";

    const descripcion = h("textarea", {
        name: "descripcion",
        placeholder: "Descripción del producto",
        required: true
    });

    const tallas = campo(
        "tallas",
        "Ejemplo: S:3, M:2, L:5"
    );

    const archivo = h("input", {
        type: "file",
        accept: "image/png,image/jpeg",
        ariaLabel: "Fotografía del producto"
    });

    /* Seleccionar producto */

    id.onchange = () => {

        const producto = datos.productos.find(
            p => String(p.id) === id.value
        );

        nombre.value = producto?.nombre || "";

        precio.value = producto?.precio || "";

        descripcion.value = producto?.descripcion || "";

        tallas.value = producto
            ? Object.entries(producto.tallas || {})
                .map(([t, n]) => `${t}:${n}`)
                .join(", ")
            : "";

        archivo.value = "";

    };

    /* Formulario */

    const categoria = campo("categoria", "Categoría (ej. Anillos)", "text", false);
    const extras = h("input", { type: "file", multiple: true, accept: "image/png,image/jpeg", ariaLabel: "Fotos adicionales (máximo 4)" });
    id.addEventListener("change", () => {
        categoria.value = datos.productos.find(p => String(p.id) === id.value)?.categoria || "";
        extras.value = "";
    });

    const formulario = h(
        "form",
        { className: "admin-product-form" },

        h("h2", {
            textContent: "Gestión de productos"
        }),

        id,
        nombre,
        precio,
        descripcion,
        tallas,
        archivo,
        categoria,
        h("label", {}, "Fotos adicionales (máximo 4)", extras),

        h("button", {
            type: "submit",
            textContent: "Guardar producto"
        }),

        boton(
            "Eliminar seleccionado",
            async () => {

                if (!id.value) {

                    mostrarMensaje(
                        "Selecciona un producto.",
                        "error"
                    );

                    return;

                }

                if (!confirm("¿Deseas eliminar este producto?")) {
                    return;
                }

                try {

                    await api("eliminar", {
                        id: id.value
                    });

                    mostrarMensaje("Producto eliminado.");

                    await cargar();

                } catch (error) {

                    mostrarError(error);

                }

            },
            "btn btn-outline"
        )

    );

    /* Guardar producto */

    formulario.onsubmit = async (ev) => {

        ev.preventDefault();

        const guardar = formulario.querySelector(
            '[type="submit"]'
        );

        try {

            const valorPrecio = Number(precio.value);

            if (!Number.isFinite(valorPrecio) || valorPrecio <= 0) {

                throw new Error("Introduce un precio válido.");

            }

            const inventario = {};

            tallas.value.split(",").forEach(item => {

                const partes = item.split(":");

                if (partes.length !== 2) return;

                const talla = partes[0].trim();

                const stock = Number(partes[1]);

                if (!talla || !Number.isInteger(stock) || stock < 0) {

                    throw new Error("Revisa el formato de las tallas.");

                }

                if (Object.hasOwn(inventario, talla)) {

                    throw new Error("No repitas una misma talla.");

                }

                inventario[talla] = stock;

            });

            if (!Object.keys(inventario).length) {

                throw new Error("Debes registrar al menos una talla.");

            }

            const archivoImagen = archivo.files?.[0];

            let foto = "";

            if (archivoImagen) {

                if (!archivoImagen.type.startsWith("image/")) {

                    throw new Error("Selecciona una imagen válida.");

                }

                if (archivoImagen.size > CONFIG.maxImagen) {

                    throw new Error("La imagen supera los 3 MB.");

                }

                foto = await leerImagen(archivoImagen);

            }

            guardar.disabled = true;

            const fotos = await Promise.all([...extras.files].slice(0, 4).map(leerImagen));

            await api("producto", {
                categoria: categoria.value.trim(),
                fotos,

                id: id.value,

                nombre: nombre.value.trim(),

                precio: valorPrecio,

                descripcion: descripcion.value.trim(),

                foto,

                tallas: inventario

            });

            mostrarMensaje("Producto guardado correctamente.");

            await cargar();

        } catch (error) {

            mostrarError(error);

        } finally {

            guardar.disabled = false;

        }

    };

    return [

        h("section", {
            className: "admin-section"
        },

            h("h2", {
                textContent: "Notificaciones"
            }),

            h("ul", {
                id: "avisos",
                className: "admin-list"
            })

        ),

        formulario,

        h("section", {
            className: "admin-section"
        },

            h("h2", {
                textContent: "Ventas y reservaciones"
            }),

            h("ul", {
                id: "lista",
                className: "admin-list"
            })

        )

    ];

}

/* =====================================================
   16. LECTURA DE IMÁGENES
   ===================================================== */

function leerImagen(archivo) {

    return new Promise((resolve, reject) => {

        const lector = new FileReader();

        lector.onload = () => resolve(lector.result);

        lector.onerror = () => reject(
            new Error("No se pudo leer la imagen.")
        );

        lector.readAsDataURL(archivo);

    });

}

/* =====================================================
   17. ACTUALIZAR LISTAS
   ===================================================== */

function listas() {

    const avisos = $("avisos");

    const lista = $("lista");

    if (avisos) {

        avisos.replaceChildren(

            ...[...datos.avisos]
                .reverse()
                .map(aviso =>

                    h("li", {
                        textContent: aviso,
                        className: "notification-item"
                    })

                )

        );

    }

    if (lista) {

        lista.replaceChildren(

            ...[...datos.pedidos]
                .reverse()
                .map(pedido =>
                    fila(pedido, sesion?.rol === "admin")
                )

        );

    }

}

/* =====================================================
   18. RENDERIZADO DE LA APLICACIÓN
   ===================================================== */

function pintar() {

    const nav = $("nav");

    const contenido = $("vista");

    if (!nav || !contenido) return;

    const enlaces = [

        boton("Inicio", () => ir("tienda"), "nav-link")

    ];

    if (!sesion) {

        enlaces.push(

            boton(
                "Iniciar sesión",
                () => ir("entrar"),
                "nav-link"
            ),

            boton(
                "Crear cuenta",
                () => ir("registro"),
                "nav-link"
            )

        );

    } else {

        enlaces.push(

            sesion.rol === "admin"

                ? boton(
                    "Administración",
                    () => ir("admin"),
                    "nav-link"
                )

                : boton(
                    "Mis compras",
                    () => ir("mias"),
                    "nav-link"
                ),

            boton(
                "Cerrar sesión",
                salir,
                "nav-link"
            )

        );

    }

    const instagram = h("a", {

        href: CONFIG.instagram,

        target: "_blank",

        rel: "noopener noreferrer",

        textContent: "Instagram",

        className: "nav-link"

    });

    nav.replaceChildren(...enlaces, instagram);

    /* Actualizar contador */

    const contador = $("cartCount");

    if (contador) {

        contador.textContent = "0";

    }

    /* Contenido de las vistas */

    let contenidoVista = [];

    switch (vista) {

        case "entrar":

            contenidoVista = acceso(false);

            break;

        case "registro":

            contenidoVista = acceso(true);

            break;

        case "admin":

            contenidoVista = panel();

            break;

        case "mias":

            contenidoVista = [

                h("section", {
                    className: "customer-orders"
                },

                    h("h2", {
                        textContent: "Mis compras y reservaciones"
                    }),

                    h("ul", {
                        id: "lista",
                        className: "admin-list"
                    })

                )

            ];

            break;

        default:

            contenidoVista = [

                h("section", {
                    className: "store-section"
                },

                    h("div", {
                        className: "section-title"
                    },

                        h("span", {
                            className: "section-subtitle",
                            textContent: "OCTOBER TREASURE"
                        }),

                        h("h2", {
                            textContent: "Descubre nuestros productos"
                        }),

                        h("p", {
                            textContent: "Encuentra ese detalle especial que estás buscando."
                        })

                    ),

                    datos.productos.length

                        ? h(
                            "div",
                            { className: "grid" },

                            ...datos.productos.map(tarjeta)

                        )

                        : h("p", {
                            textContent: "Próximamente tendremos productos disponibles.",
                            className: "empty-state"
                        })

                )

            ];

            break;

    }

    contenido.replaceChildren(...contenidoVista);

    listas();

}

/* =====================================================
   19. ACTUALIZACIÓN AUTOMÁTICA
   ===================================================== */

async function actualizarAutomaticamente() {

    if (
        vista !== "admin" ||
        actualizando ||
        document.hidden
    ) {
        return;
    }

    actualizando = true;

    try {

        const respuesta = await api("datos");

        datos = {

            productos: respuesta.productos || [],

            pedidos: respuesta.pedidos || [],

            avisos: respuesta.avisos || [],
            compras: respuesta.compras || []

        };

        listas();

    } catch (error) {

        console.error("Error de actualización:", error);

    } finally {

        actualizando = false;

    }

}

setInterval(
    actualizarAutomaticamente,
    CONFIG.intervaloActualizacion
);

/* =====================================================
   20. INICIALIZACIÓN
   ===================================================== */

async function iniciarTienda() {

    console.log(
        "%c OCTOBER TREASURE ",
        "background:#493126;color:#fff;padding:8px;font-weight:bold;"
    );

    console.log("Inicializando aplicación...");

    await cargar(true);

}

document.addEventListener(
    "DOMContentLoaded",
    iniciarTienda
);
