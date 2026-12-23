---
name: street-eye-parent-origin-move-root
description: >-
  Parent meshes under root at origin (keep world), THEN move root only.
  Anti M-GS-017 lot collapse. Use on every lot/car append.
---

# Street Eye — Parent at Origin Then Move Root (M-GS-017)

1. Place/import parts at intended local layout.  
2. Create root empty at origin; parent with keep-transform.  
3. Move/rotate **root only**; `view_layer.update()` before bbox gates.
