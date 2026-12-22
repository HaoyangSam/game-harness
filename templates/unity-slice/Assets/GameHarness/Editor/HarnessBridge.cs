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
        public string[] scene_paths;
        public int count;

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
            scene_paths = new string[0];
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
                case "create_material": CreateMaterial(request, response); break;
                case "create_prefab": CreatePrefab(request, response); break;
                case "assign_material": AssignMaterial(request, response); break;
                case "set_build_scenes": SetBuildScenes(request, response); break;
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
            Transform parent = null;
            if (!string.IsNullOrEmpty(request.parent))
            {
                GameObject parentObject = FindByPath(scene, request.parent);
                if (parentObject == null) throw new Exception("parent object not found: " + request.parent);
                parent = parentObject.transform;
            }
            PrimitiveType? primitive = ParsePrimitive(request.primitive);
            GameObject go = primitive.HasValue ? GameObject.CreatePrimitive(primitive.Value) : new GameObject();
            go.name = string.IsNullOrEmpty(request.name) ? (primitive.HasValue ? primitive.Value.ToString() : "GameObject") : request.name;
            if (parent != null) go.transform.SetParent(parent, false);
            go.transform.localPosition = ToVector3(request.position, Vector3.zero);
            go.transform.localEulerAngles = ToVector3(request.rotation, Vector3.zero);
            go.transform.localScale = ToVector3(request.scale, Vector3.one);
            if (!string.IsNullOrEmpty(request.material_path))
            {
                Material material = AssetDatabase.LoadAssetAtPath<Material>(NormalizeAssetPath(request.material_path));
                if (material == null) throw new Exception("material not found: " + request.material_path);
                Renderer renderer = go.GetComponent<Renderer>();
                if (renderer == null) throw new Exception("object has no Renderer; cannot assign material");
                renderer.sharedMaterial = material;
            }
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            string parentPath = string.IsNullOrEmpty(request.parent) ? "" : request.parent + "/";
            response.scene_path = scene.path ?? "";
            response.object_path = parentPath + go.name;
            response.message = "已创建对象。";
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