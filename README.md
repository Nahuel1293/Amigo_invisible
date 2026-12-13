# Amigo Invisible · Navidad

Página estática en español para organizar un amigo invisible con exclusiones y códigos privados. No necesita cuentas, base de datos ni servidor propio.

## Publicar en Netlify

1. Descomprimí el ZIP.
2. Entrá en <https://app.netlify.com/drop>.
3. Arrastrá la carpeta `amigo-invisible-navidad-exclusiones` (la que contiene `index.html`, `styles.css` y `app.js`).
4. Abrí la URL HTTPS que te dé Netlify.
5. Desde esa URL, cargá los participantes y configurá las exclusiones.
6. Creá el sorteo y descargá `codigos-amigo-invisible.txt`.

**Creá el sorteo después de publicar la página.** El enlace de acceso incluye los resultados cifrados en el fragmento de la URL. Si generás el sorteo desde una vista previa local o desde otra dirección, los participantes no podrán usar la URL pública correcta.

## Cómo se usa

- Un nombre por línea. Viene precargada la lista: Ana, Carlitos, Papá, Agus, Nahuel, Vale, Naza y T. Mary.
- En exclusiones, abrí la tarjeta de cada participante y marcá a quién no puede regalarle.
- Las exclusiones son dirigidas. Por ejemplo, bloquear a Carlitos en la tarjeta de Ana impide que Ana saque a Carlitos; no impide automáticamente lo contrario.
- Nadie puede regalarse a sí mismo; eso se excluye automáticamente.
- El sistema busca una asignación completa: cada persona regala a una sola persona y recibe un solo regalo. Si las exclusiones hacen imposible el sorteo, lo informa sin crear resultados.
- Todos usan el mismo enlace, pero cada participante introduce únicamente su propio código.
- El organizador debe enviar los códigos individualmente y no publicarlos en el grupo.

## Privacidad y funcionamiento

- Cada resultado se cifra por separado en el navegador con AES-GCM de 256 bits.
- Cada código se genera con aleatoriedad criptográfica (80 bits) y la clave se deriva con PBKDF2-SHA-256.
- El fragmento `#d=...` de la URL contiene solamente datos cifrados; el fragmento no se envía al servidor web en las solicitudes HTTP normales.
- No se usan cuentas, cookies, analíticas ni servicios externos para almacenar las asignaciones.
- Los códigos se muestran al organizador una vez al crear el sorteo. Debe descargar o copiar la lista antes de cerrar o recargar esa pantalla.

**Límite importante:** esta solución protege los resultados frente al uso normal por parte de otros participantes, pero es una aplicación estática ejecutada en el navegador, no una plataforma auditada de extremo a extremo. La persona que administra el sitio controla los archivos publicados y podría modificarlos. Para una celebración informal, mantené el sitio en una URL de confianza y repartí los códigos por privado.

## Requisitos

Navegador moderno con Web Crypto API y conexión HTTPS (Netlify proporciona HTTPS). No requiere instalar dependencias ni ejecutar un proceso local.
