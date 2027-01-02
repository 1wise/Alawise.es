# Actualización bibliográfica AlaWise · 2027-01-02

Aplicar en Excalibur sobre la versión c3 ya activa: `sudo python3 apply.py --apply`.
Cuatro fichas de solo referencia en portada, índice y ampliación de RAG T42; el JSON y el HTML funcionan independientemente del SPA. Se conserva la CSS c3 para no alterar su apariencia, los 38 volúmenes, los 31 clásicos, ChatWise y los índices existentes. No autoriza textos, no inicia consultas externas ni modifica derechos ya registrados. El instalador verifica checksums, ruta/host, prueba HTTPS, guarda los shells y revierte ante fallo. No reinicia Nginx ni servicios.

Pruebas: lint TypeScript, 32 pruebas de aplicación, 4 pruebas específicas, compilación Vite y ensayo servido localmente. El entorno no dispone de binario Chromium funcional, por lo que no se declara una comprobación visual de navegador.
