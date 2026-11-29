---
name: contexto
description: >-
  Activación ESTRICTAMENTE MANUAL: usar ÚNICAMENTE cuando el usuario escriba `/contexto` en el mensaje.
  NUNCA activar automáticamente ni por inferencia en otros prompts.
  Carga el contexto completo de ProSalud (decisiones, supuestos, reglas de negocio R1-R18 y roadmap).
---

# Carga de Contexto Completo — ProSalud

Activa esta skill **solo** cuando el usuario haya escrito `/contexto`.

## Pasos a ejecutar

1. Lee completo [DECISIONES.md](../../../docs/DECISIONES.md) y [progreso.json](../../../docs/progreso.json) para conocer las decisiones de arquitectura (`D1`–`D4`), los supuestos (`S1`–`S17`) y exactamente qué subfases y criterios están completados.
2. De [ROADMAP.md](../../../docs/ROADMAP.md), **NO leas el archivo completo** (1,124 líneas). Lee únicamente por rangos de líneas:
   - `## 4. Reglas de negocio globales` (búscalo con `Select-String` si se movió; referencia actual: líneas 73–229).
   - `### 5.6 Convenciones de interfaz obligatorias` (referencia actual: líneas 262–290).
   - `## 7. Mapa de fases` (referencia actual: líneas 311–331).
   - Únicamente la `### FASE N` actual pendiente según `progreso.json` (localízala con `Select-String -Path docs\ROADMAP.md -Pattern "^### FASE "` y lee solo esa sección).
   - Lee otras fases o Anexos `A`/`B` **solo si** el usuario los pide explícitamente o la tarea actual requiere ese anexo.
3. Si el usuario solo pidió cargar el contexto, confirma brevemente qué fase toca a continuación y las restricciones clave vigentes, y espera sus instrucciones sin modificar código. Si acompañó `/contexto` con una instrucción concreta, ejecútala respetando todas las reglas leídas.
