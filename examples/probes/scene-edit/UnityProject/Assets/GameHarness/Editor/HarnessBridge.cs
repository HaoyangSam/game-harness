using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GameHarness.Bridge
{
    [Serializable]
    public class BridgeRequest
    {
        public string action;
        public string scene_path;
        public string asset_folder;
        public string asset_type;
        public string filter;
        public string name;
        public string primitive;
        public string parent;
        public float[] position;
        public float[] rotation;
        public float[] scale;
        public string material_path;
        public string prefab_path;
        public string object_path;
        public float[] color;
        public string shader;
        public bool include_default_objects;
        public bool save;
        public bool set_build_scene;
        public string[] scene_paths;
        public string shape;
        public string mesh_path;
        public float[] size;
        public int segments;
        public int seed;
        public bool add_collider;
        public BridgeObjectSpec[] objects;
        public string new_name;
        public bool active;
        public bool set_active;
        public bool reparent;
    }

    [Serializable]
    public class BridgeObjectSpec
    {
        public string name;
        public string primitive;
        public string parent;
        public float[] position;
        public float[] rotation;
        public float[] scale;
        public string material_path;
        public string mesh_path;
        public bool add_collider;
    }

    [Serializable]
    public class BridgeAsset
    {
        public string path;
        public string name;
        public string type;
    }

    [Serializable]
    public class BridgeHierarchyItem
    {
        public string path;
        public string name;
        public int depth;
        public bool active;
        public string[] components;
        public float[] position;
        public string prefab;
    }

    [Serializable]
    public class BridgeResponse
    {
        public bool ok;
        public string action;
        public string error;
        public string message;
        public string unity_version;
        public string project_path;
        public string active_scene;
        public string[] build_scenes;
        public BridgeAsset[] assets;
        public BridgeHierarchyItem[] hierarchy;
        public string scene_path;
        public string asset_path;
        public string object_path;
        public string[] object_paths;
        public string[] scene_paths;
        public int count;
        public int vertex_count;
        public int triangle_count;
        public float[] bounds_size;

        public BridgeResponse()
        {
            ok = true;
            action = "";
            error = "";
            message = "";
            unity_version = "";
            project_path = "";
            active_scene = "";
            build_scenes = new string[0];
            assets = new BridgeAsset[0];
            hierarchy = new BridgeHierarchyItem[0];
            scene_path = "";
            asset_path = "";
            object_path = "";
            object_paths = new string[0];
            scene_paths = new string[0];
            bounds_size = new float[0];
        }
    }

    /// <summary>
    /// Controlled batchmode bridge: one action per Unity process, JSON request in and
    /// JSON response out. Enabled only through `game_unity_editor` (env paths).
    /// </summary>
    public static class HarnessBridge
    {
        private const int MaxAssets = 200;

        public static void Run()
        {
            string requestPath = Environment.GetEnvironmentVariable("GAME_HARNESS_BRIDGE_REQUEST") ?? "";
            string responsePath = Environment.GetEnvironmentVariable("GAME_HARNESS_BRIDGE_RESPONSE") ?? "";
            var response = new BridgeResponse();
            try
            {
                if (string.IsNullOrEmpty(requestPath) || string.IsNullOrEmpty(responsePath))
                    throw new Exception("bridge request/response env paths are required");
                if (!File.Exists(requestPath))
                    throw new Exception("bridge request file not found: " + requestPath);
                var request = JsonUtility.FromJson<BridgeRequest>(File.ReadAllText(requestPath, Encoding.UTF8));
                if (request == null || string.IsNullOrEmpty(request.action))
                    throw new Exception("bridge request action is empty");
                response.action = request.action;
                Execute(request, response);
                response.ok = true;
                WriteResponse(responsePath, response);
                Debug.Log("[GameHarnessBridge] ok action=" + request.action);
            }
            catch (Exception ex)
            {
                response.ok = false;
                response.error = ex.Message;
                try { WriteResponse(responsePath, response); } catch { }
                Debug.LogError("[GameHarnessBridge] failed: " + ex);
                throw;
            }
        }

        private static void WriteResponse(string responsePath, BridgeResponse response)
        {
            string dir = Path.GetDirectoryName(responsePath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(responsePath, JsonUtility.ToJson(response, true), new UTF8Encoding(false));
        }

        private static void Execute(BridgeRequest request, BridgeResponse response)
        {
            switch (request.action)
            {
                case "project_info": ProjectInfo(response); break;
                case "list_assets": ListAssets(request, response); break;
                case "get_hierarchy": GetHierarchy(request, response); break;
                case "create_scene": CreateScene(request, response); break;
                case "add_object": AddObject(request, response); break;
            case "add_objects": AddObjects(request, response); break;
                case "set_object": SetObject(request, response); break;
                case "delete_object": DeleteObject(request, response); break;
                case "instantiate_prefab": InstantiatePrefab(request, response); break;
                case "create_material": CreateMaterial(request, response); break;
                case "create_prefab": CreatePrefab(request, response); break;
                case "assign_material": AssignMaterial(request, response); break;
                case "set_build_scenes": SetBuildScenes(request, response); break;
                case "create_procedural_mesh": CreateProceduralMesh(request, response); break;
                default: throw new Exception("unknown bridge action: " + request.action);
            }
        }

        private static void ProjectInfo(BridgeResponse response)
        {
            response.unity_version = Application.unityVersion;
            response.project_path = Path.GetFullPath(Path.Combine(Application.dataPath, "..")).Replace('\\', '/');
            response.active_scene = SceneManager.GetActiveScene().path ?? "";
            response.build_scenes = EditorBuildSettings.scenes.Select(s => s.path).ToArray();
            response.message = "已读取 Unity 工程信息。";
        }

        private static void ListAssets(BridgeRequest request, BridgeResponse response)
        {
            string folder = string.IsNullOrEmpty(request.asset_folder) ? "Assets" : NormalizeAssetPath(request.asset_folder);
            if (!AssetDatabase.IsValidFolder(folder) && folder != "Assets")
                throw new Exception("asset folder not found: " + folder);
            string type = string.IsNullOrEmpty(request.asset_type) ? "all" : request.asset_type.ToLowerInvariant();
            string search = TypeSearchFilter(type);
            if (!string.IsNullOrEmpty(request.filter)) search = (search + " " + request.filter).Trim();
            string[] guids = AssetDatabase.FindAssets(search, new[] { folder });
            var rows = new List<BridgeAsset>();
            foreach (string guid in guids)
            {
                string assetPath = AssetDatabase.GUIDToAssetPath(guid);
                if (string.IsNullOrEmpty(assetPath) || assetPath.EndsWith(".meta", StringComparison.OrdinalIgnoreCase)) continue;
                if (type != "all" && ClassifyAsset(assetPath) != type && !TypeMatches(assetPath, type)) continue;
                rows.Add(new BridgeAsset
                {
                    path = assetPath,
                    name = Path.GetFileNameWithoutExtension(assetPath),
                    type = type == "all" ? ClassifyAsset(assetPath) : type,
                });
            }
            rows.Sort((a, b) => string.Compare(a.path, b.path, StringComparison.OrdinalIgnoreCase));
            response.count = rows.Count;
            response.assets = rows.Take(MaxAssets).ToArray();
            response.message = "已列出资源（最多 " + MaxAssets + " 条）。";
        }

        private static void GetHierarchy(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            var rows = new List<BridgeHierarchyItem>();
            foreach (GameObject root in scene.GetRootGameObjects())
                AppendHierarchy(root.transform, "", 0, rows);
            response.scene_path = scene.path ?? "";
            response.hierarchy = rows.ToArray();
            response.message = "已读取场景层级。";
        }

        private static void AppendHierarchy(Transform transform, string parentPath, int depth, List<BridgeHierarchyItem> rows)
        {
            string path = string.IsNullOrEmpty(parentPath) ? transform.name : parentPath + "/" + transform.name;
            string[] components = transform.GetComponents<Component>()
                .Where(c => c != null)
                .Select(c => c.GetType().Name)
                .ToArray();
            string prefabPath = "";
            try { prefabPath = PrefabUtility.GetPrefabAssetPathOfNearestInstanceRoot(transform.gameObject) ?? ""; } catch { }
            Vector3 p = transform.position;
            rows.Add(new BridgeHierarchyItem
            {
                path = path,
                name = transform.name,
                depth = depth,
                active = transform.gameObject.activeSelf,
                components = components,
                position = new[] { p.x, p.y, p.z },
                prefab = prefabPath,
            });
            foreach (Transform child in transform)
                AppendHierarchy(child, path, depth + 1, rows);
        }

        private static void CreateScene(BridgeRequest request, BridgeResponse response)
        {
            string scenePath = NormalizeAssetPath(request.scene_path);
            if (!scenePath.EndsWith(".unity", StringComparison.OrdinalIgnoreCase))
                throw new Exception("scene_path must end with .unity");
            EnsureAssetFolder(Path.GetDirectoryName(scenePath));
            NewSceneSetup setup = request.include_default_objects ? NewSceneSetup.DefaultGameObjects : NewSceneSetup.EmptyScene;
            Scene scene = EditorSceneManager.NewScene(setup, NewSceneMode.Single);
            if (request.save)
            {
                if (!EditorSceneManager.SaveScene(scene, scenePath))
                    throw new Exception("failed to save scene: " + scenePath);
            }
            if (request.set_build_scene) AddSceneToBuild(scenePath);
            AssetDatabase.Refresh();
            response.scene_path = scenePath;
            response.message = "已创建并保存场景。";
        }

        private static void AddObject(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            var spec = new BridgeObjectSpec
            {
                name = request.name,
                primitive = request.primitive,
                parent = request.parent,
                position = request.position,
                rotation = request.rotation,
                scale = request.scale,
                material_path = request.material_path,
                mesh_path = request.mesh_path,
                add_collider = request.add_collider,
            };
            string objectPath = CreateObjectInScene(scene, spec);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = objectPath;
            response.message = "已创建对象。";
        }

        private static void AddObjects(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            BridgeObjectSpec[] specs = request.objects ?? new BridgeObjectSpec[0];
            if (specs.Length == 0) throw new Exception("objects must contain at least one object");
            if (specs.Length > 200) throw new Exception("objects is limited to 200 entries per call");

            // Pre-validate names, parents, assets and target paths before mutating the scene.
            // If anything fails, no save happens and the Unity process exits without persisting changes.
            var existingPaths = new HashSet<string>(StringComparer.Ordinal);
            foreach (GameObject root in scene.GetRootGameObjects()) CollectObjectPaths(root.transform, "", existingPaths);
            var plannedPaths = new HashSet<string>(existingPaths, StringComparer.Ordinal);
            for (int i = 0; i < specs.Length; i++)
            {
                BridgeObjectSpec spec = specs[i];
                if (spec == null) throw new Exception("objects[" + i + "] is null");
                string name = (spec.name ?? "").Trim();
                if (string.IsNullOrEmpty(name))
                {
                    if (!string.IsNullOrEmpty(spec.mesh_path))
                        name = Path.GetFileNameWithoutExtension(NormalizeAssetPath(spec.mesh_path));
                    else
                    {
                        PrimitiveType? primitive = ParsePrimitive(spec.primitive);
                        name = primitive.HasValue ? primitive.Value.ToString() : "GameObject";
                    }
                }
                if (name.IndexOf('/') >= 0 || name == "." || name == "..")
                    throw new Exception("objects[" + i + "].name is invalid: " + spec.name);
                string parent = NormalizeObjectPath(spec.parent);
                if (!string.IsNullOrEmpty(parent) && !plannedPaths.Contains(parent))
                    throw new Exception("objects[" + i + "].parent not found: " + spec.parent);
                string path = string.IsNullOrEmpty(parent) ? name : parent + "/" + name;
                if (plannedPaths.Contains(path))
                    throw new Exception("objects[" + i + "] target path already exists or is duplicated: " + path);
                if (!string.IsNullOrEmpty(spec.mesh_path))
                {
                    string meshPath = NormalizeAssetPath(spec.mesh_path);
                    if (AssetDatabase.LoadAssetAtPath<Mesh>(meshPath) == null)
                        throw new Exception("objects[" + i + "].mesh asset not found: " + spec.mesh_path);
                }
                if (!string.IsNullOrEmpty(spec.material_path))
                {
                    string materialPath = NormalizeAssetPath(spec.material_path);
                    if (AssetDatabase.LoadAssetAtPath<Material>(materialPath) == null)
                        throw new Exception("objects[" + i + "].material not found: " + spec.material_path);
                }
                spec.name = name;
                spec.parent = parent;
                plannedPaths.Add(path);
            }

            var created = new List<string>();
            foreach (BridgeObjectSpec spec in specs) created.Add(CreateObjectInScene(scene, spec));
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_paths = created.ToArray();
            response.count = created.Count;
            response.message = "已批量创建 " + created.Count + " 个对象。";
        }

        private static string CreateObjectInScene(Scene scene, BridgeObjectSpec spec)
        {
            Transform parent = null;
            if (!string.IsNullOrEmpty(spec.parent))
            {
                GameObject parentObject = FindByPath(scene, spec.parent);
                if (parentObject == null) throw new Exception("parent object not found: " + spec.parent);
                parent = parentObject.transform;
            }
            GameObject go;
            if (!string.IsNullOrEmpty(spec.mesh_path))
            {
                string meshAssetPath = NormalizeAssetPath(spec.mesh_path);
                Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(meshAssetPath);
                if (mesh == null) throw new Exception("mesh asset not found: " + spec.mesh_path);
                go = new GameObject();
                MeshFilter filter = go.AddComponent<MeshFilter>();
                filter.sharedMesh = mesh;
                go.AddComponent<MeshRenderer>();
                if (spec.add_collider)
                {
                    MeshCollider meshCollider = go.AddComponent<MeshCollider>();
                    meshCollider.sharedMesh = mesh;
                }
                go.name = string.IsNullOrEmpty(spec.name) ? Path.GetFileNameWithoutExtension(meshAssetPath) : spec.name;
            }
            else
            {
                PrimitiveType? primitive = ParsePrimitive(spec.primitive);
                go = primitive.HasValue ? GameObject.CreatePrimitive(primitive.Value) : new GameObject();
                go.name = string.IsNullOrEmpty(spec.name) ? (primitive.HasValue ? primitive.Value.ToString() : "GameObject") : spec.name;
            }
            if (spec.add_collider && go.GetComponent<Collider>() == null) go.AddComponent<BoxCollider>();
            if (parent != null) go.transform.SetParent(parent, false);
            go.transform.localPosition = ToVector3(spec.position, Vector3.zero);
            go.transform.localEulerAngles = ToVector3(spec.rotation, Vector3.zero);
            go.transform.localScale = ToVector3(spec.scale, Vector3.one);
            if (!string.IsNullOrEmpty(spec.material_path))
            {
                Material material = AssetDatabase.LoadAssetAtPath<Material>(NormalizeAssetPath(spec.material_path));
                if (material == null) throw new Exception("material not found: " + spec.material_path);
                Renderer renderer = go.GetComponent<Renderer>();
                if (renderer == null) throw new Exception("object has no Renderer; cannot assign material");
                renderer.sharedMaterial = material;
            }
            string parentPath = string.IsNullOrEmpty(spec.parent) ? "" : spec.parent + "/";
            return parentPath + go.name;
        }

        private static void SetObject(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);

            Transform targetParent = go.transform.parent;
            if (request.reparent)
            {
                if (string.IsNullOrEmpty(request.parent))
                {
                    targetParent = null;
                }
                else
                {
                    GameObject parentObject = FindByPath(scene, request.parent);
                    if (parentObject == null) throw new Exception("parent object not found: " + request.parent);
                    for (Transform cursor = parentObject.transform; cursor != null; cursor = cursor.parent)
                    {
                        if (cursor == go.transform)
                            throw new Exception("cannot parent an object to itself or its descendant");
                    }
                    targetParent = parentObject.transform;
                }
            }

            string newName = go.name;
            if (!string.IsNullOrEmpty(request.new_name))
            {
                string candidate = request.new_name.Trim();
                if (candidate.Length == 0) throw new Exception("new_name must not be empty");
                if (candidate.IndexOf('/') >= 0 || candidate == "." || candidate == "..")
                    throw new Exception("new_name is invalid: " + request.new_name);
                newName = candidate;
            }
            string parentPath = targetParent == null ? "" : PathOf(targetParent);
            string targetPath = string.IsNullOrEmpty(parentPath) ? newName : parentPath + "/" + newName;
            if (targetPath != PathOf(go.transform))
            {
                GameObject existing = FindByPath(scene, targetPath);
                if (existing != null && existing != go)
                    throw new Exception("target object path already exists: " + targetPath);
            }

            if (request.reparent) go.transform.SetParent(targetParent, false);
            go.name = newName;
            if (request.position != null) go.transform.localPosition = ToVector3(request.position, go.transform.localPosition);
            if (request.rotation != null) go.transform.localEulerAngles = ToVector3(request.rotation, go.transform.localEulerAngles);
            if (request.scale != null) go.transform.localScale = ToVector3(request.scale, go.transform.localScale);
            if (request.set_active) go.SetActive(request.active);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = PathOf(go.transform);
            response.message = "已更新对象。";
        }

        private static void DeleteObject(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            string path = PathOf(go.transform);
            UnityEngine.Object.DestroyImmediate(go);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = path;
            response.message = "已删除对象。";
        }

        private static void InstantiatePrefab(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            string prefabPath = NormalizeAssetPath(request.prefab_path);
            if (!prefabPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase))
                throw new Exception("prefab_path must end with .prefab");
            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath);
            if (prefab == null) throw new Exception("prefab asset not found: " + request.prefab_path);
            Transform parent = null;
            if (!string.IsNullOrEmpty(request.parent))
            {
                GameObject parentObject = FindByPath(scene, request.parent);
                if (parentObject == null) throw new Exception("parent object not found: " + request.parent);
                parent = parentObject.transform;
            }
            string name = (request.name ?? "").Trim();
            if (string.IsNullOrEmpty(name)) name = prefab.name;
            if (name.IndexOf('/') >= 0 || name == "." || name == "..")
                throw new Exception("name is invalid: " + request.name);
            string parentPath = parent == null ? "" : PathOf(parent);
            string targetPath = string.IsNullOrEmpty(parentPath) ? name : parentPath + "/" + name;
            if (FindByPath(scene, targetPath) != null)
                throw new Exception("target object path already exists: " + targetPath);
            GameObject instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab, scene);
            instance.name = name;
            if (parent != null) instance.transform.SetParent(parent, false);
            instance.transform.localPosition = ToVector3(request.position, Vector3.zero);
            instance.transform.localEulerAngles = ToVector3(request.rotation, Vector3.zero);
            instance.transform.localScale = ToVector3(request.scale, Vector3.one);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = targetPath;
            response.asset_path = prefabPath;
            response.message = "已实例化预制体。";
        }

        private static void CreateMaterial(BridgeRequest request, BridgeResponse response)
        {
            string materialPath = NormalizeAssetPath(request.material_path);
            if (!materialPath.EndsWith(".mat", StringComparison.OrdinalIgnoreCase))
                throw new Exception("material_path must end with .mat");
            EnsureAssetFolder(Path.GetDirectoryName(materialPath));
            string shaderName = string.IsNullOrEmpty(request.shader) ? "Standard" : request.shader;
            Shader shader = Shader.Find(shaderName);
            if (shader == null) throw new Exception("shader not found: " + shaderName);
            Color color = ToColor(request.color, Color.white);
            Material material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material == null)
            {
                material = new Material(shader) { name = Path.GetFileNameWithoutExtension(materialPath) };
                if (material.HasProperty("_Color")) material.SetColor("_Color", color);
                if (material.HasProperty("_BaseColor")) material.SetColor("_BaseColor", color);
                AssetDatabase.CreateAsset(material, materialPath);
            }
            else
            {
                material.shader = shader;
                if (material.HasProperty("_Color")) material.SetColor("_Color", color);
                if (material.HasProperty("_BaseColor")) material.SetColor("_BaseColor", color);
                EditorUtility.SetDirty(material);
            }
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            response.asset_path = materialPath;
            response.message = "已创建/更新材质。";
        }

        private static void CreatePrefab(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            string prefabPath = NormalizeAssetPath(request.prefab_path);
            if (!prefabPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase))
                throw new Exception("prefab_path must end with .prefab");
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            EnsureAssetFolder(Path.GetDirectoryName(prefabPath));
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(go, prefabPath);
            if (prefab == null) throw new Exception("failed to create prefab: " + prefabPath);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = request.object_path;
            response.asset_path = prefabPath;
            response.message = "已从场景对象创建预制体。";
        }

        private static void AssignMaterial(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            Material material = AssetDatabase.LoadAssetAtPath<Material>(NormalizeAssetPath(request.material_path));
            if (material == null) throw new Exception("material not found: " + request.material_path);
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer == null) throw new Exception("object has no Renderer; cannot assign material");
            renderer.sharedMaterial = material;
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = request.object_path;
            response.asset_path = NormalizeAssetPath(request.material_path);
            response.message = "已给对象赋材质。";
        }

        private static void SetBuildScenes(BridgeRequest request, BridgeResponse response)
        {
            string[] requested = request.scene_paths ?? new string[0];
            var scenes = new List<EditorBuildSettingsScene>();
            var normalized = new List<string>();
            foreach (string raw in requested)
            {
                string scenePath = NormalizeAssetPath(raw);
                if (!File.Exists(Path.Combine(ProjectRoot(), scenePath)))
                    throw new Exception("scene not found: " + scenePath);
                scenes.Add(new EditorBuildSettingsScene(scenePath, true));
                normalized.Add(scenePath);
            }
            EditorBuildSettings.scenes = scenes.ToArray();
            AssetDatabase.SaveAssets();
            response.scene_paths = normalized.ToArray();
            response.message = "已更新 Build Settings 场景列表。";
        }

        private static void CreateProceduralMesh(BridgeRequest request, BridgeResponse response)
        {
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (!meshPath.EndsWith(".asset", StringComparison.OrdinalIgnoreCase))
                throw new Exception("mesh_path must end with .asset");
            string shape = (request.shape ?? "").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(shape))
                throw new Exception("shape is required: ramp/stairs/arch/column/disc/rock");
            string name = string.IsNullOrEmpty(request.name)
                ? char.ToUpperInvariant(shape[0]) + shape.Substring(1)
                : request.name;
            Vector3 size = ToVector3(request.size, Vector3.one);
            if (size.x <= 0f || size.y <= 0f || size.z <= 0f)
                throw new Exception("size values must be positive");
            int segments = request.segments <= 0 ? 0 : request.segments;
            int seed = request.seed == 0 ? 1 : request.seed;

            var builder = new MeshBuilder();
            switch (shape)
            {
                case "ramp": builder.AddRamp(size); break;
                case "stairs": builder.AddStairs(size, Mathf.Clamp(segments <= 0 ? 5 : segments, 2, 24)); break;
                case "arch": builder.AddArch(size, Mathf.Clamp(segments <= 0 ? 10 : segments, 4, 24)); break;
                case "column": builder.AddPrism(size, Mathf.Clamp(segments <= 0 ? 8 : segments, 3, 24)); break;
                case "disc": builder.AddPrism(size, Mathf.Clamp(segments <= 0 ? 24 : segments, 3, 48)); break;
                case "rock": builder.AddRock(size, Mathf.Clamp(segments <= 0 ? 1 : segments, 0, 2), seed); break;
                default: throw new Exception("unknown shape: " + request.shape + " (use ramp/stairs/arch/column/disc/rock)");
            }
            Mesh mesh = builder.Build(name);
            mesh.RecalculateBounds();
            EnsureAssetFolder(Path.GetDirectoryName(meshPath));
            Mesh existing = AssetDatabase.LoadAssetAtPath<Mesh>(meshPath);
            if (existing != null)
            {
                EditorUtility.CopySerialized(mesh, existing);
                existing.name = name;
                EditorUtility.SetDirty(existing);
                AssetDatabase.SaveAssets();
                mesh = existing;
            }
            else
            {
                AssetDatabase.CreateAsset(mesh, meshPath);
                AssetDatabase.SaveAssets();
            }
            AssetDatabase.Refresh();
            Vector3 b = mesh.bounds.size;
            response.asset_path = meshPath;
            response.vertex_count = mesh.vertexCount;
            response.triangle_count = mesh.triangles.Length / 3;
            response.bounds_size = new[] { b.x, b.y, b.z };
            response.message = "已创建程序化网格 " + shape + "（" + response.vertex_count + " 顶点 / " + response.triangle_count + " 三角形）。";
        }

        /// <summary>
        /// Low-poly mesh builder. Every quad/triangle gets its own vertices so
        /// RecalculateNormals produces crisp faceted shading suitable for placeholder art.
        /// Shapes use a bottom-center pivot (y = 0 is the ground plane).
        /// </summary>
        private class MeshBuilder
        {
            private readonly List<Vector3> vertices = new List<Vector3>();
            private readonly List<Vector2> uvs = new List<Vector2>();
            private readonly List<int> triangles = new List<int>();

            public Mesh Build(string name)
            {
                var mesh = new Mesh { name = name };
                mesh.SetVertices(vertices);
                mesh.SetUVs(0, uvs);
                mesh.SetTriangles(triangles, 0);
                mesh.RecalculateNormals();
                mesh.RecalculateBounds();
                return mesh;
            }

            public void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 outward)
            {
                Vector3 normal = Vector3.Cross(b - a, c - a);
                if (Vector3.Dot(normal, outward) < 0f)
                {
                    Vector3 tmp = b;
                    b = d;
                    d = tmp;
                }
                int start = vertices.Count;
                vertices.Add(a); vertices.Add(b); vertices.Add(c); vertices.Add(d);
                uvs.Add(new Vector2(0f, 0f)); uvs.Add(new Vector2(1f, 0f));
                uvs.Add(new Vector2(1f, 1f)); uvs.Add(new Vector2(0f, 1f));
                triangles.Add(start); triangles.Add(start + 1); triangles.Add(start + 2);
                triangles.Add(start); triangles.Add(start + 2); triangles.Add(start + 3);
            }

            public void AddTriangle(Vector3 a, Vector3 b, Vector3 c, Vector3 outward)
            {
                Vector3 normal = Vector3.Cross(b - a, c - a);
                if (Vector3.Dot(normal, outward) < 0f)
                {
                    Vector3 tmp = b;
                    b = c;
                    c = tmp;
                }
                int start = vertices.Count;
                vertices.Add(a); vertices.Add(b); vertices.Add(c);
                uvs.Add(new Vector2(0f, 0f)); uvs.Add(new Vector2(1f, 0f)); uvs.Add(new Vector2(0.5f, 1f));
                triangles.Add(start); triangles.Add(start + 1); triangles.Add(start + 2);
            }

            public void AddBox(Vector3 center, Vector3 size, bool includeBottom)
            {
                float x0 = center.x - size.x * 0.5f, x1 = center.x + size.x * 0.5f;
                float y0 = center.y - size.y * 0.5f, y1 = center.y + size.y * 0.5f;
                float z0 = center.z - size.z * 0.5f, z1 = center.z + size.z * 0.5f;
                AddQuad(new Vector3(x1, y0, z0), new Vector3(x1, y0, z1), new Vector3(x1, y1, z1), new Vector3(x1, y1, z0), Vector3.right);
                AddQuad(new Vector3(x0, y0, z0), new Vector3(x0, y1, z0), new Vector3(x0, y1, z1), new Vector3(x0, y0, z1), Vector3.left);
                AddQuad(new Vector3(x0, y1, z0), new Vector3(x1, y1, z0), new Vector3(x1, y1, z1), new Vector3(x0, y1, z1), Vector3.up);
                if (includeBottom)
                    AddQuad(new Vector3(x0, y0, z0), new Vector3(x0, y0, z1), new Vector3(x1, y0, z1), new Vector3(x1, y0, z0), Vector3.down);
                AddQuad(new Vector3(x0, y0, z1), new Vector3(x1, y0, z1), new Vector3(x1, y1, z1), new Vector3(x0, y1, z1), Vector3.forward);
                AddQuad(new Vector3(x0, y0, z0), new Vector3(x0, y1, z0), new Vector3(x1, y1, z0), new Vector3(x1, y0, z0), Vector3.back);
            }

            public void AddRamp(Vector3 size)
            {
                float hx = size.x * 0.5f, hz = size.z * 0.5f, h = size.y;
                Vector3 a = new Vector3(-hx, 0f, -hz);
                Vector3 b = new Vector3(hx, 0f, -hz);
                Vector3 c = new Vector3(hx, 0f, hz);
                Vector3 d = new Vector3(-hx, 0f, hz);
                Vector3 e = new Vector3(-hx, h, hz);
                Vector3 f = new Vector3(hx, h, hz);
                AddQuad(a, b, c, d, Vector3.down);
                AddQuad(d, c, f, e, Vector3.forward);
                AddTriangle(a, d, e, Vector3.left);
                AddTriangle(b, f, c, Vector3.right);
                AddQuad(a, e, f, b, new Vector3(0f, size.z, -h));
            }

            public void AddStairs(Vector3 size, int steps)
            {
                float hz = size.z * 0.5f;
                float dz = size.z / steps;
                float dy = size.y / steps;
                for (int i = 0; i < steps; i++)
                {
                    float z0 = -hz + i * dz;
                    float topY = (i + 1) * dy;
                    AddBox(new Vector3(0f, topY * 0.5f, z0 + dz * 0.5f), new Vector3(size.x, topY, dz), false);
                }
            }

            public void AddPrism(Vector3 size, int segments)
            {
                float rx = size.x * 0.5f, rz = size.z * 0.5f, h = size.y;
                Vector3 topCenter = new Vector3(0f, h, 0f);
                Vector3 bottomCenter = Vector3.zero;
                for (int i = 0; i < segments; i++)
                {
                    float a0 = Mathf.PI * 2f * i / segments;
                    float a1 = Mathf.PI * 2f * (i + 1) / segments;
                    float c0 = Mathf.Cos(a0), s0 = Mathf.Sin(a0);
                    float c1 = Mathf.Cos(a1), s1 = Mathf.Sin(a1);
                    Vector3 p0 = new Vector3(c0 * rx, 0f, s0 * rz);
                    Vector3 p1 = new Vector3(c1 * rx, 0f, s1 * rz);
                    Vector3 p2 = new Vector3(c1 * rx, h, s1 * rz);
                    Vector3 p3 = new Vector3(c0 * rx, h, s0 * rz);
                    float mid = (a0 + a1) * 0.5f;
                    Vector3 outward = new Vector3(Mathf.Cos(mid) / rx, 0f, Mathf.Sin(mid) / rz);
                    AddQuad(p0, p1, p2, p3, outward);
                    AddTriangle(topCenter, p3, p2, Vector3.up);
                    AddTriangle(bottomCenter, p0, p1, Vector3.down);
                }
            }

            public void AddArch(Vector3 size, int segments)
            {
                float outer = size.x * 0.5f;
                float h = size.y;
                if (h <= outer * 1.05f)
                    throw new Exception("arch height must be greater than half of width (size.y > size.x * 0.5)");
                float springY = h - outer;
                float inner = outer * 0.58f;
                float hz = size.z * 0.5f;

                // Front/back caps for both pillars.
                AddQuad(new Vector3(-outer, 0f, -hz), new Vector3(-inner, 0f, -hz), new Vector3(-inner, springY, -hz), new Vector3(-outer, springY, -hz), Vector3.back);
                AddQuad(new Vector3(inner, 0f, -hz), new Vector3(outer, 0f, -hz), new Vector3(outer, springY, -hz), new Vector3(inner, springY, -hz), Vector3.back);
                AddQuad(new Vector3(-outer, 0f, hz), new Vector3(-inner, 0f, hz), new Vector3(-inner, springY, hz), new Vector3(-outer, springY, hz), Vector3.forward);
                AddQuad(new Vector3(inner, 0f, hz), new Vector3(outer, 0f, hz), new Vector3(outer, springY, hz), new Vector3(inner, springY, hz), Vector3.forward);

                // Pillar outer and inner walls.
                AddQuad(new Vector3(-outer, 0f, -hz), new Vector3(-outer, 0f, hz), new Vector3(-outer, springY, hz), new Vector3(-outer, springY, -hz), Vector3.left);
                AddQuad(new Vector3(outer, 0f, -hz), new Vector3(outer, 0f, hz), new Vector3(outer, springY, hz), new Vector3(outer, springY, -hz), Vector3.right);
                AddQuad(new Vector3(-inner, 0f, -hz), new Vector3(-inner, 0f, hz), new Vector3(-inner, springY, hz), new Vector3(-inner, springY, -hz), Vector3.right);
                AddQuad(new Vector3(inner, 0f, -hz), new Vector3(inner, 0f, hz), new Vector3(inner, springY, hz), new Vector3(inner, springY, -hz), Vector3.left);

                // Semicircular arch ring, extruded along Z.
                for (int i = 0; i < segments; i++)
                {
                    float a0 = Mathf.PI * i / segments;
                    float a1 = Mathf.PI * (i + 1) / segments;
                    float mid = (a0 + a1) * 0.5f;
                    Vector3 in0f = new Vector3(Mathf.Cos(a0) * inner, springY + Mathf.Sin(a0) * inner, -hz);
                    Vector3 out0f = new Vector3(Mathf.Cos(a0) * outer, springY + Mathf.Sin(a0) * outer, -hz);
                    Vector3 in1f = new Vector3(Mathf.Cos(a1) * inner, springY + Mathf.Sin(a1) * inner, -hz);
                    Vector3 out1f = new Vector3(Mathf.Cos(a1) * outer, springY + Mathf.Sin(a1) * outer, -hz);
                    Vector3 in0b = new Vector3(in0f.x, in0f.y, hz);
                    Vector3 out0b = new Vector3(out0f.x, out0f.y, hz);
                    Vector3 in1b = new Vector3(in1f.x, in1f.y, hz);
                    Vector3 out1b = new Vector3(out1f.x, out1f.y, hz);
                    AddQuad(in0f, out0f, out1f, in1f, Vector3.back);
                    AddQuad(in0b, out0b, out1b, in1b, Vector3.forward);
                    Vector3 inward = new Vector3(-Mathf.Cos(mid), -Mathf.Sin(mid), 0f);
                    Vector3 outward = new Vector3(Mathf.Cos(mid), Mathf.Sin(mid), 0f);
                    AddQuad(in0f, in1f, in1b, in0b, inward);
                    AddQuad(out0f, out1f, out1b, out0b, outward);
                }
            }

            public void AddRock(Vector3 size, int subdivisions, int seed)
            {
                float t = (1f + Mathf.Sqrt(5f)) / 2f;
                var dirs = new List<Vector3>
                {
                    new Vector3(-1f, t, 0f), new Vector3(1f, t, 0f), new Vector3(-1f, -t, 0f), new Vector3(1f, -t, 0f),
                    new Vector3(0f, -1f, t), new Vector3(0f, 1f, t), new Vector3(0f, -1f, -t), new Vector3(0f, 1f, -t),
                    new Vector3(t, 0f, -1f), new Vector3(t, 0f, 1f), new Vector3(-t, 0f, -1f), new Vector3(-t, 0f, 1f),
                };
                for (int i = 0; i < dirs.Count; i++) dirs[i] = dirs[i].normalized;
                var faces = new List<int>
                {
                    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
                    1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
                    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
                    4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
                };
                for (int s = 0; s < subdivisions; s++)
                {
                    var cache = new Dictionary<long, int>();
                    var next = new List<int>();
                    for (int f = 0; f < faces.Count; f += 3)
                    {
                        int a = faces[f], b = faces[f + 1], c = faces[f + 2];
                        int ab = Midpoint(dirs, cache, a, b);
                        int bc = Midpoint(dirs, cache, b, c);
                        int ca = Midpoint(dirs, cache, c, a);
                        next.AddRange(new[] { a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca });
                    }
                    faces = next;
                }

                var perturbed = new List<Vector3>(dirs.Count);
                Vector3 min = new Vector3(float.MaxValue, float.MaxValue, float.MaxValue);
                Vector3 max = new Vector3(float.MinValue, float.MinValue, float.MinValue);
                foreach (Vector3 d in dirs)
                {
                    float n1 = Mathf.Sin(d.x * 12.9898f + d.y * 78.233f + d.z * 37.719f + seed * 1.618f);
                    float n2 = Mathf.Sin(d.x * -23.14f + d.y * 41.7f + d.z * 19.3f + seed * 2.71f);
                    float radial = 1f + 0.18f * n1 + 0.10f * n2;
                    Vector3 p = d * radial;
                    perturbed.Add(p);
                    min = Vector3.Min(min, p);
                    max = Vector3.Max(max, p);
                }
                Vector3 range = max - min;
                for (int i = 0; i < perturbed.Count; i++)
                {
                    Vector3 p = perturbed[i];
                    perturbed[i] = new Vector3(
                        range.x > 1e-5f ? ((p.x - min.x) / range.x - 0.5f) * size.x : 0f,
                        range.y > 1e-5f ? ((p.y - min.y) / range.y) * size.y : 0f,
                        range.z > 1e-5f ? ((p.z - min.z) / range.z - 0.5f) * size.z : 0f);
                }
                Vector3 center = new Vector3(0f, size.y * 0.5f, 0f);
                for (int f = 0; f < faces.Count; f += 3)
                {
                    Vector3 a = perturbed[faces[f]], b = perturbed[faces[f + 1]], c = perturbed[faces[f + 2]];
                    Vector3 centroid = (a + b + c) / 3f;
                    AddTriangle(a, b, c, centroid - center);
                }
            }

            private static int Midpoint(List<Vector3> dirs, Dictionary<long, int> cache, int a, int b)
            {
                int lo = Mathf.Min(a, b), hi = Mathf.Max(a, b);
                long key = ((long)lo << 32) | (uint)hi;
                int index;
                if (cache.TryGetValue(key, out index)) return index;
                Vector3 mid = ((dirs[a] + dirs[b]) * 0.5f).normalized;
                index = dirs.Count;
                dirs.Add(mid);
                cache[key] = index;
                return index;
            }
        }

        private static Scene ActiveSceneFor(BridgeRequest request)
        {
            if (!string.IsNullOrEmpty(request.scene_path))
            {
                string scenePath = NormalizeAssetPath(request.scene_path);
                if (!File.Exists(Path.Combine(ProjectRoot(), scenePath)))
                    throw new Exception("scene not found: " + scenePath);
                Scene current = SceneManager.GetActiveScene();
                if (current.path != scenePath)
                    return EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
                return current;
            }
            return SceneManager.GetActiveScene();
        }

        private static void AddSceneToBuild(string scenePath)
        {
            var list = EditorBuildSettings.scenes.ToList();
            if (list.All(s => s.path != scenePath))
                list.Add(new EditorBuildSettingsScene(scenePath, true));
            EditorBuildSettings.scenes = list.ToArray();
        }

        private static void CollectObjectPaths(Transform transform, string parentPath, HashSet<string> paths)
        {
            string path = string.IsNullOrEmpty(parentPath) ? transform.name : parentPath + "/" + transform.name;
            paths.Add(path);
            foreach (Transform child in transform) CollectObjectPaths(child, path, paths);
        }

        private static string PathOf(Transform transform)
        {
            var parts = new List<string>();
            Transform current = transform;
            while (current != null)
            {
                parts.Add(current.name);
                current = current.parent;
            }
            parts.Reverse();
            return string.Join("/", parts);
        }

        private static string NormalizeObjectPath(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string[] parts = raw.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            return string.Join("/", parts);
        }

        private static GameObject FindByPath(Scene scene, string objectPath)
        {
            if (string.IsNullOrEmpty(objectPath)) return null;
            string[] parts = objectPath.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return null;
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                if (root.name != parts[0]) continue;
                Transform current = root.transform;
                for (int i = 1; i < parts.Length; i++)
                {
                    current = current.Find(parts[i]);
                    if (current == null) break;
                }
                if (current != null) return current.gameObject;
            }
            return null;
        }

        private static PrimitiveType? ParsePrimitive(string value)
        {
            switch ((value ?? "").Trim().ToLowerInvariant())
            {
                case "cube": return PrimitiveType.Cube;
                case "sphere": return PrimitiveType.Sphere;
                case "capsule": return PrimitiveType.Capsule;
                case "cylinder": return PrimitiveType.Cylinder;
                case "plane": return PrimitiveType.Plane;
                case "quad": return PrimitiveType.Quad;
                default: return null;
            }
        }

        private static string TypeSearchFilter(string type)
        {
            switch (type)
            {
                case "all": return "";
                case "scene": return "t:Scene";
                case "prefab": return "t:Prefab";
                case "material": return "t:Material";
                case "script": return "t:MonoScript";
                case "asmdef": return "t:AssemblyDefinitionAsset";
                case "shader": return "t:Shader";
                case "texture": return "t:Texture";
                case "audio": return "t:AudioClip";
                case "animation": return "t:AnimationClip";
                case "controller": return "t:AnimatorController";
                case "model": return "t:Model";
                case "font": return "t:Font";
                default: throw new Exception("unknown asset_type: " + type);
            }
        }

        private static bool TypeMatches(string assetPath, string type)
        {
            return ClassifyAsset(assetPath) == type;
        }

        private static string ClassifyAsset(string assetPath)
        {
            string ext = (Path.GetExtension(assetPath) ?? "").ToLowerInvariant();
            switch (ext)
            {
                case ".unity": return "scene";
                case ".prefab": return "prefab";
                case ".mat": return "material";
                case ".cs": return "script";
                case ".asmdef": return "asmdef";
                case ".shader": return "shader";
                case ".asset": return "asset";
                case ".png": case ".jpg": case ".jpeg": case ".webp": case ".tga": case ".psd": return "texture";
                case ".wav": case ".mp3": case ".ogg": case ".aiff": return "audio";
                case ".anim": return "animation";
                case ".controller": return "controller";
                case ".fbx": case ".obj": case ".blend": return "model";
                case ".ttf": case ".otf": return "font";
                case ".uxml": case ".uss": return "ui";
                default: return "other";
            }
        }

        private static string NormalizeAssetPath(string raw)
        {
            string p = (raw ?? "").Trim().Replace('\\', '/');
            while (p.StartsWith("./", StringComparison.Ordinal)) p = p.Substring(2);
            if (p != "Assets" && !p.StartsWith("Assets/", StringComparison.Ordinal))
                throw new Exception("path must be inside Assets/: " + raw);
            return p.TrimEnd('/');
        }

        private static void EnsureAssetFolder(string folder)
        {
            if (string.IsNullOrEmpty(folder)) return;
            string normalized = NormalizeAssetPath(folder);
            if (AssetDatabase.IsValidFolder(normalized)) return;
            string[] parts = normalized.Split('/');
            string current = parts[0];
            for (int i = 1; i < parts.Length; i++)
            {
                string next = current + "/" + parts[i];
                if (!AssetDatabase.IsValidFolder(next)) AssetDatabase.CreateFolder(current, parts[i]);
                current = next;
            }
        }

        private static string ProjectRoot()
        {
            return Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        }

        private static Vector3 ToVector3(float[] values, Vector3 fallback)
        {
            if (values == null || values.Length < 3) return fallback;
            return new Vector3(values[0], values[1], values[2]);
        }

        private static Color ToColor(float[] values, Color fallback)
        {
            if (values == null || values.Length < 3) return fallback;
            float a = values.Length >= 4 ? values[3] : 1f;
            return new Color(values[0], values[1], values[2], a);
        }
    }
}