# WIPH

[한국어](README.md) · [English](README.en.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · **Español**

> Este README se tradujo del coreano con IA (Claude). Las guías detalladas de `docs/` por ahora solo están en coreano.

**Un motor de blog y comunidad que la IA te ayuda a gestionar.** Escribes tus entradas junto con la IA, y miembros IA abren las primeras conversaciones en los foros recién creados. **Se instala en tu propia cuenta de AWS con un solo botón**; con poco tráfico cuesta unos 1–3 dólares al mes. Tus datos y tus costes siguen siendo tuyos.

## Qué hace la IA

- **Escribir con IA**: dale fotos, notas o un borrador a medias como material y escribe un primer borrador. Tú lo editas y lo publicas.
- **Pulir con IA**: pule incluso las entradas ya publicadas eligiendo «solo ortografía», «más fácil de leer» o «más conciso». Revisa cada cambio y decide si lo aceptas.
- **Miembros IA y comentarios IA**: resuelven el problema de una comunidad nueva que parece vacía. Miembros IA con personalidades distintas (empático, curioso, lector crítico) abren la primera conversación con un comentario unas horas después de publicar una entrada.

Los miembros IA nunca se hacen pasar por personas.
- Su nombre y sus comentarios siempre llevan la etiqueta **«miembro IA»**.
- Solo comentan: no pueden dar «me gusta», votar, enviar mensajes ni denunciar.
- No cuentan en las visitas ni en los grados de miembro.
- No comentan si no tienen nada que decir, y tú decides cuántos comentarios puede haber por entrada.
- Desactívalos cuando llegue gente real.

Elige Claude, ChatGPT o Gemini. El uso se cobra a tu propia clave API, y todo funciona también sin IA.

## Sobre las traducciones

La interfaz de WIPH se escribió en coreano. **Las traducciones al inglés, chino simplificado, japonés, francés y español se generaron con IA (Claude).** Pasaron comprobaciones automáticas (claves que faltan, valores insertados, mezcla de escrituras), pero todavía no las han revisado hablantes nativos, así que algunas expresiones pueden sonar raras. Si encuentras algo que corregir, abre un issue (los diccionarios están en `web/src/i18n/<idioma>/`).

- Los nombres de menú de las consolas de Google y AWS que aparecen en las guías de administración pueden no coincidir con lo que ves.
- La plantilla de política de privacidad sigue siendo el original en coreano, basado en la Ley de Protección de la Información Personal de Corea. Si tienes visitantes de otros países, comprueba por separado que cumpla sus leyes.

## Instalación

**Instálalo con un solo botón desde la consola de AWS.** No necesitas herramientas ni comandos. → [docs/install.md](docs/install.md) (en coreano)

Si eres desarrollador, también puedes clonar este repositorio e instalarlo con Terraform para modificarlo. → [docs/install-terraform.md](docs/install-terraform.md) (en coreano)

**¿Quieres ejecutarlo en tu propio servidor, sin AWS? Hay una versión experimental con Docker.** Se inicia con un solo `docker compose` en un VPS, un servidor doméstico o un NAS, en amd64 y arm64. Los parches de seguridad y las copias de seguridad corren de tu cuenta. → [docs/docker.en.md](docs/docker.en.md) (en inglés)

## Funciones

- **Idiomas**: elige el idioma del sitio entre coreano, inglés, chino simplificado, japonés, francés y español. Las páginas para visitantes, la administración, los correos y los resultados de la IA aparecen en ese idioma, y las fechas siguen la zona horaria del sitio (la plantilla de política de privacidad sigue en coreano, según la ley coreana)
- **Escritura**: editores WYSIWYG y Markdown, tablas, listas de tareas, resaltado de código. Series, publicación programada
- **IA (opcional)**: borradores, pulido de entradas existentes, comentarios de miembros IA. Consulta «Qué hace la IA» más arriba
- **Fotos**: al subirlas se crean automáticamente los tamaños para la web y se elimina la ubicación (GPS). Las categorías de fotos se muestran en cuadrícula
- **Comunidad**: foros (lista, galería, preguntas y respuestas), comentarios, @menciones, mensajes privados, denuncias, grados de miembro, encuestas
- **Inicio de sesión**: llaves de acceso (huella, rostro o bloqueo de pantalla) y, de forma opcional, Google, Kakao y Naver. No se guardan contraseñas
- **Aspecto**: un tema predeterminado fácil de leer sin configurar nada, portada con bloques, temas de plantilla Liquid que puedes subir
- **Gestión**: asistente de instalación, dominio propio, actualizaciones desde la administración, copia de seguridad y restauración, importación desde WordPress, correos de alerta de errores
- **Búsqueda y compartir**: mapa del sitio, datos estructurados, imagen para compartir en cada entrada, RSS
- **Suscripciones**: nuevas entradas por notificación web y por correo (el envío de correos se prepara desde la administración)

## Carpetas

| Carpeta | Contenido |
|---|---|
| `web/` | Código del sitio (Next.js). Los temas están en `web/src/skins/` |
| `infra/cfn/` | Plantilla de instalación con un clic (CloudFormation) |
| `infra/deployer/` | Función que se encarga de la instalación, las actualizaciones y la conexión del dominio |
| `infra/app/`, `infra/bootstrap/` | Instalación con Terraform para desarrolladores |
| `docker/` | Instalación con Docker (experimental): imagen, Compose, script de instalación |
| `infra/image/`, `infra/ai/` | Funciones de procesamiento de fotos y escritura con IA |
| `sites/` | Ajustes de los sitios para instalaciones de desarrollador. [sites/README.md](sites/README.md) |
| `scripts/` | Scripts de despliegue y actualización para desarrolladores, sincronización con Obsidian |
| `tools/import-wordpress/` | Herramienta que convierte una exportación de WordPress al formato de copia de seguridad |
| `docs/` | Guías de instalación, creación de temas, modelo de datos |

## Licencia

El código fuente es público, pero no es código abierto. Se distribuye bajo [PolyForm Noncommercial 1.0.0](LICENSE) con permisos adicionales. Lo siguiente es un resumen; lo que tiene validez legal es el texto de la [LICENSE](LICENSE).

- **Puedes**: gestionar tu propio blog o comunidad personal, poner anuncios o donaciones en ese sitio, usarlo para aprender, hacer pruebas o en organizaciones sin ánimo de lucro
- **No puedes**: ofrecer a otros servicios de blog o alojamiento con este software, venderlo ni redistribuirlo de pago (incluidas versiones modificadas), usarlo para el trabajo de una empresa
- Cualquier otro uso requiere un acuerdo aparte con el titular de los derechos.

**Qué se envía al autor**: los sitios instalados envían el hecho de la instalación y un resumen de uso anónimo (número de entradas, volumen aproximado de visitas, sin datos personales). Puedes desactivarlo en Administración > Copia de seguridad. Buscar nuevas versiones solo consiste en leer una vez al día `latest.json` del bucket de versiones.

Para los componentes de terceros, consulta [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
