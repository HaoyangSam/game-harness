# ArtIncoming（用户导入队列）

把自己建模/下载的 3D 美术资源先放到这里，运行：

```powershell
node bin\game-harness.mjs art-inspect --workspace examples\probes\art-pipeline
```

检查通过后再移动到 `UnityProject/Assets/Art/...`，并在 `docs/assets/ASSETS.md` 记录来源、作者与许可。

推荐格式：`.fbx`、`.glb`、`.gltf`、`.obj`；贴图 `.png`、`.jpg`、`.tga`；音频 `.wav`、`.ogg`、`.mp3`。`.blend` 请先在 Blender 导出 FBX/GLB。