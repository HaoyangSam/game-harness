using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
#if GAME_HARNESS_UGUI
using UnityEngine.EventSystems;
using UnityEngine.UI;
#endif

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
        public string[] material_paths;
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
        public string component_type;
        public int component_index;
        public bool has_component_index;
        public BridgePropertySpec[] properties;
        public string[] keywords;
        public float[] translate;
        public bool flip_winding;
        public bool recalculate_normals;
        public bool recalculate_tangents;
        public bool include_geometry;
        public float[] normals;
        public float[] tangents;
        public float[] uvs;
        public float[] colors;
        public string[] clear_attributes;
        public float[] vertices;
        public BridgeSubmeshSpec[] submeshes;
        public string asset_path;
        public string output_path;
        public int width;
        public int height;
        public float[] background_color;
        public float[] camera_position;
        public float[] camera_target;
        public float[] camera_up;
        public float camera_fov;
        public bool camera_orthographic;
        public float camera_orthographic_size;
        public float[] light_direction;
        public float[] light_color;
        public float light_intensity;
        public float[] ambient_color;
        public bool transparent_background;
        public string source_path;
        public string mesh_name;
        public int mesh_index;
        public bool overwrite;
        public BridgePrefabStep[] steps;
        public string animation_clip_path;
        public string animation_object_path;
        public float animation_time;
        public bool has_animation_time;
        public bool loop;
        public int frame_rate;
        public BridgeAnimationCurveSpec[] curves;
        public int wait_frames;
        public string camera_path;
        public string canvas_path;
        public string ui_scale_mode;
        public float ui_scale_factor;
        public int[] ui_reference_resolution;
        public float ui_match_width_or_height;
        public int ui_sort_order;
        public bool ui_pixel_perfect;
        public bool ui_event_system;
        public BridgeUiElementSpec[] elements;
    }

    [Serializable]
    public class BridgeUiLayoutSpec
    {
        public string type;
        public float[] padding;
        public float[] spacing;
        public float[] cell_size;
        public string child_alignment;
        public string constraint;
        public int constraint_count;
        public bool child_control_width;
        public bool child_control_height;
        public bool child_force_expand_width;
        public bool child_force_expand_height;
    }

    [Serializable]
    public class BridgeUiElementSpec
    {
        public string name;
        public string type;
        public string parent;
        public float[] anchor_min;
        public float[] anchor_max;
        public float[] pivot;
        public float[] anchored_position;
        public float[] size_delta;
        public float[] color;
        public bool raycast_target;
        public bool has_raycast_target;
        public string text;
        public int font_size;
        public string alignment;
        public bool interactable;
        public bool has_interactable;
        public BridgeUiLayoutSpec layout;
    }

    [Serializable]
    public class BridgeUiCanvasInfo
    {
        public string path;
        public bool active;
        public string render_mode;
        public int sort_order;
        public bool pixel_perfect;
        public string scaler_ui_scale_mode;
        public float scaler_scale_factor;
        public float[] scaler_reference_resolution;
        public float scaler_match_width_or_height;
        public float canvas_scale_factor;
        public float canvas_pixel_rect_x;
        public float canvas_pixel_rect_y;
        public float canvas_pixel_rect_width;
        public float canvas_pixel_rect_height;
        public bool has_graphic_raycaster;
    }

    [Serializable]
    public class BridgeUiElementInfo
    {
        public string path;
        public string name;
        public int depth;
        public string canvas_path;
        public string parent_path;
        public bool active;
        public string[] components;
        public string graphic_type;
        public float[] color;
        public bool raycast_target;
        public bool has_text;
        public string text;
        public int font_size;
        public string alignment;
        public bool has_button;
        public bool button_interactable;
        public string layout_type;
        public float[] layout_padding;
        public float[] layout_spacing;
        public float[] layout_cell_size;
        public string layout_constraint;
        public int layout_constraint_count;
        public string layout_child_alignment;
        public bool layout_child_control_width;
        public bool layout_child_control_height;
        public bool layout_child_force_expand_width;
        public bool layout_child_force_expand_height;
        public float[] anchor_min;
        public float[] anchor_max;
        public float[] pivot;
        public float[] anchored_position;
        public float[] size_delta;
        public float[] offset_min;
        public float[] offset_max;
        public float[] rect;
        public float[] world_corners;
        public float world_rect_x;
        public float world_rect_y;
        public float world_rect_width;
        public float world_rect_height;
        public float screen_rect_x;
        public float screen_rect_y;
        public float screen_rect_width;
        public float screen_rect_height;
    }

    [Serializable]
    public class BridgeSubmeshSpec
    {
        public string topology;
        public int[] indices;
    }

    [Serializable]
    public class BridgePropertySpec
    {
        public string name;
        public string type;
        public float float_value;
        public int int_value;
        public bool bool_value;
        public string string_value;
        public string component_type;
        public float[] vector_value;
        public float[] scale;
        public float[] offset;
    }

    [Serializable]
    public class BridgePropertyInfo
    {
        public string name;
        public string type;
        public string value;
        public string component_type;
        public bool editable;
    }

    [Serializable]
    public class BridgeMaterialPropertyInfo
    {
        public string name;
        public string type;
        public string value;
        public bool editable;
        public float[] scale;
        public float[] offset;
    }

    [Serializable]
    public class BridgeMeshSubmeshInfo
    {
        public int index;
        public string topology;
        public int index_count;
        public int triangle_count;
        public float[] bounds_center;
        public float[] bounds_size;
    }

    [Serializable]
    public class BridgePrefabStep
    {
        public string op;
        public string object_path;
        public string parent;
        public string name;
        public string new_name;
        public string primitive;
        public float[] position;
        public float[] rotation;
        public float[] scale;
        public bool active;
        public bool set_active;
        public bool add_collider;
        public string material_path;
        public string[] material_paths;
        public string component_type;
        public int component_index;
        public bool has_component_index;
        public BridgePropertySpec[] properties;
    }

    [Serializable]
    public class BridgePrefabObjectInfo
    {
        public string path;
        public string name;
        public int depth;
        public bool active;
        public string[] components;
        public float[] local_position;
        public float[] local_euler;
        public float[] local_scale;
        public string prefab;
    }

    [Serializable]
    public class BridgePrefabMaterialSlot
    {
        public string object_path;
        public string[] material_paths;
        public int material_count;
        public int mesh_submesh_count;
    }

    [Serializable]
    public class BridgeAnimationKeyframeSpec
    {
        public float time;
        public float[] value;
        public string interpolation;
    }

    [Serializable]
    public class BridgeAnimationCurveSpec
    {
        public string path;
        public string property;
        public BridgeAnimationKeyframeSpec[] keys;
    }

    [Serializable]
    public class BridgeAnimationKeyframeInfo
    {
        public float time;
        public float value;
        public float in_tangent;
        public float out_tangent;
        public float in_weight;
        public float out_weight;
        public string interpolation;
    }

    [Serializable]
    public class BridgeAnimationCurveInfo
    {
        public string path;
        public string property;
        public string unity_property;
        public string property_type;
        public string type;
        public int key_count;
        public BridgeAnimationKeyframeInfo[] keys;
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
        public string prefab_path;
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
        public string[] material_paths;
        public int material_count;
        public int mesh_submesh_count;
        public string object_path;
        public string[] object_paths;
        public string[] scene_paths;
        public int count;
        public int vertex_count;
        public int triangle_count;
        public float[] bounds_size;
        public string component_type;
        public string component_full_type;
        public int component_index;
        public int component_count;
        public BridgePropertyInfo[] properties;
        public bool properties_truncated;
        public string shader;
        public string[] keywords;
        public BridgeMaterialPropertyInfo[] material_properties;
        public int submesh_count;
        public float[] bounds_center;
        public string[] mesh_attributes;
        public bool mesh_readable;
        public bool geometry_truncated;
        public float[] mesh_vertices;
        public int[] mesh_triangles;
        public float[] mesh_normals;
        public float[] mesh_tangents;
        public float[] mesh_uvs;
        public float[] mesh_colors;
        public string[] dropped_attributes;
        public BridgeMeshSubmeshInfo[] mesh_submeshes;
        public string preview_path;
        public string preview_kind;
        public string preview_asset_type;
        public int preview_width;
        public int preview_height;
        public int preview_bytes;
        public bool preview_transparent;
        public string source_path;
        public string mesh_name;
        public int mesh_count;
        public bool source_was_readable;
        public bool importer_restored;
        public string[] refreshed_paths;
        public int mesh_filter_count;
        public int mesh_collider_count;
        public int skinned_mesh_renderer_count;
        public int unresolved_count;
        public bool saved;
        public string prefab_path;
        public BridgePrefabObjectInfo[] prefab_hierarchy;
        public BridgePrefabMaterialSlot[] prefab_material_slots;
        public int prefab_object_count;
        public float[] prefab_bounds_center;
        public float[] prefab_bounds_size;
        public int applied_count;
        public string[] modified_paths;
        public string animation_clip_path;
        public string animation_clip_name;
        public float animation_length;
        public float animation_frame_rate;
        public string animation_wrap_mode;
        public bool animation_loop;
        public BridgeAnimationCurveInfo[] animation_curves;
        public int animation_curve_count;
        public int animation_binding_count;
        public int applied_curve_count;
        public int keyframe_count;
        public bool animation_clip_created;
        public bool preview_animation_applied;
        public string preview_animation_clip_path;
        public string preview_animation_object_path;
        public float preview_animation_time;
        public float preview_animation_length;
        public string runtime_scene_path;
        public int runtime_frames;
        public float runtime_time_seconds;
        public float runtime_realtime_seconds;
        public int runtime_object_count;
        public int runtime_console_error_count;
        public string[] runtime_console_errors;
        public string runtime_camera_path;
        public bool runtime_camera_created;
        public string canvas_path;
        public string canvas_render_mode;
        public int canvas_sort_order;
        public bool canvas_pixel_perfect;
        public string canvas_scaler_ui_scale_mode;
        public float canvas_scaler_scale_factor;
        public float[] canvas_scaler_reference_resolution;
        public float canvas_scaler_match_width_or_height;
        public bool event_system_created;
        public string event_system_path;
        public string[] element_paths;
        public int ui_canvas_count;
        public BridgeUiCanvasInfo[] ui_canvases;
        public int ui_element_count;
        public BridgeUiElementInfo[] ui_elements;
        public int ui_event_system_count;
        public string[] ui_event_system_paths;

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
            material_paths = new string[0];
            object_path = "";
            object_paths = new string[0];
            scene_paths = new string[0];
            bounds_size = new float[0];
            component_type = "";
            component_full_type = "";
            properties = new BridgePropertyInfo[0];
            shader = "";
            keywords = new string[0];
            material_properties = new BridgeMaterialPropertyInfo[0];
            bounds_center = new float[0];
            mesh_attributes = new string[0];
            mesh_vertices = new float[0];
            mesh_triangles = new int[0];
            mesh_normals = new float[0];
            mesh_tangents = new float[0];
            mesh_uvs = new float[0];
            mesh_colors = new float[0];
            dropped_attributes = new string[0];
            mesh_submeshes = new BridgeMeshSubmeshInfo[0];
            preview_path = "";
            preview_kind = "";
            preview_asset_type = "";
            source_path = "";
            mesh_name = "";
            refreshed_paths = new string[0];
            prefab_path = "";
            prefab_hierarchy = new BridgePrefabObjectInfo[0];
            prefab_material_slots = new BridgePrefabMaterialSlot[0];
            prefab_bounds_center = new float[0];
            prefab_bounds_size = new float[0];
            modified_paths = new string[0];
            animation_clip_path = "";
            animation_clip_name = "";
            animation_wrap_mode = "";
            animation_curves = new BridgeAnimationCurveInfo[0];
            preview_animation_clip_path = "";
            preview_animation_object_path = "";
            runtime_scene_path = "";
            runtime_console_errors = new string[0];
            runtime_camera_path = "";
            canvas_path = "";
            canvas_render_mode = "";
            canvas_scaler_ui_scale_mode = "";
            canvas_scaler_reference_resolution = new float[0];
            event_system_path = "";
            element_paths = new string[0];
            ui_canvases = new BridgeUiCanvasInfo[0];
            ui_elements = new BridgeUiElementInfo[0];
            ui_event_system_paths = new string[0];
        }
    }

    /// <summary>
    /// Controlled batchmode bridge: one action per Unity process, JSON request in and
    /// JSON response out. Enabled only through `game_unity_editor` (env paths).
    /// </summary>
    [InitializeOnLoad]
    public static class HarnessBridge
    {
        public const string BridgeVersion = "0.7.23";
        private const int MaxAssets = 200;
        private const int MaxMaterialProperties = 256;
        private const int MaxMeshGeometryVertices = 128;
        private const int MaxMeshGeometryTriangles = 128;
        private const int MaxMeshTopologySubmeshes = 16;
        private const int MaxMeshTopologyIndices = 131072;
        private const int MaxMeshVertices = 65536;
        private const int MinPreviewSize = 64;
        private const int MaxPreviewSize = 2048;
        private const float MinPreviewFov = 1f;
        private const float MaxPreviewFov = 179f;
        private const float MinPreviewOrthoSize = 0.01f;
        private const float MaxPreviewOrthoSize = 10000f;
        private const float MinPreviewLightIntensity = 0.01f;
        private const float MaxPreviewLightIntensity = 8f;
        private const int MaxAnimationCurves = 24;
        private const int MaxAnimationKeysPerCurve = 256;
        private const int MaxAnimationTotalKeys = 4096;
        private const int MaxAnimationBindings = 64;
        private const int MaxAnimationFrameRate = 240;
        private const float MaxAnimationTime = 3600f;
        private const int MaxRuntimeWaitFrames = 600;
        private const int MaxRuntimeConsoleErrorSamples = 20;
        private const int MaxRuntimeConsoleLogBytes = 256 * 1024;
        private const int RuntimePreviewTimeoutSeconds = 90;
        private const string RuntimeStateEnv = "GAME_HARNESS_BRIDGE_STATE";
        private const string RuntimeKeepAliveEnv = "GAME_HARNESS_BRIDGE_KEEP_ALIVE";
        private static RuntimePreviewState runtimeState;
        private static string runtimeStatePath = "";
        private static BridgeRequest runtimeRequest;
        private static BridgeResponse runtimeResponse;
        private static readonly object runtimeLogLock = new object();

        [Serializable]
        public class RuntimePreviewState
        {
            public bool active;
            public string request_path;
            public string response_path;
            public string state_path;
            public string error_log_path;
            public string stage;
            public int start_frame;
            public float start_time;
            public float start_realtime;
            public long started_utc_ticks;
        }

        private sealed class PreviewSettings
        {
            public bool hasCameraPosition;
            public Vector3 cameraPosition;
            public Vector3 cameraTarget;
            public bool hasCameraUp;
            public Vector3 cameraUp = Vector3.up;
            public bool hasCameraFov;
            public float cameraFov = 35f;
            public bool orthographic;
            public bool hasOrthoSize;
            public float orthoSize = 5f;
            public bool hasLightDirection;
            public Vector3 lightDirection = new Vector3(0.5f, -1f, 0.4f);
            public bool hasLightColor;
            public Color lightColor = Color.white;
            public bool hasLightIntensity;
            public float lightIntensity = 1.4f;
            public bool hasAmbientColor;
            public Color ambientColor = Color.black;
            public bool transparentBackground;

            public bool HasLightOverride
            {
                get { return hasLightDirection || hasLightColor || hasLightIntensity; }
            }
        }

        static HarnessBridge()
        {
            if (Environment.GetEnvironmentVariable(RuntimeKeepAliveEnv) != "1") return;
            try { TryLoadRuntimeState(); } catch { }
        }

        private static void TryLoadRuntimeState()
        {
            string statePath = (Environment.GetEnvironmentVariable(RuntimeStateEnv) ?? "").Trim();
            if (statePath.Length == 0 || !File.Exists(statePath)) return;
            RuntimePreviewState state = JsonUtility.FromJson<RuntimePreviewState>(File.ReadAllText(statePath, Encoding.UTF8));
            if (state == null || !state.active) return;
            if (string.IsNullOrEmpty(state.request_path) || !File.Exists(state.request_path)) return;
            runtimeState = state;
            runtimeStatePath = statePath;
            runtimeRequest = JsonUtility.FromJson<BridgeRequest>(File.ReadAllText(state.request_path, Encoding.UTF8));
            runtimeResponse = new BridgeResponse();
            runtimeResponse.action = "capture_runtime_preview";
            HookRuntimePreview();
        }

        private static void HookRuntimePreview()
        {
            EditorApplication.update -= RuntimePreviewUpdate;
            EditorApplication.update += RuntimePreviewUpdate;
            Application.logMessageReceived -= OnRuntimePreviewLog;
            Application.logMessageReceived += OnRuntimePreviewLog;
        }

        private static void SaveRuntimeState()
        {
            if (runtimeState == null || string.IsNullOrEmpty(runtimeStatePath)) return;
            string dir = Path.GetDirectoryName(runtimeStatePath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(runtimeStatePath, JsonUtility.ToJson(runtimeState, true), new UTF8Encoding(false));
        }

        private static void OnRuntimePreviewLog(string condition, string stackTrace, LogType type)
        {
            if (runtimeState == null || runtimeState.stage == "done") return;
            if (type != LogType.Error && type != LogType.Exception && type != LogType.Assert) return;
            string trace = stackTrace ?? "";
            if (trace.Contains("UnityEditor.Search.SearchDatabase") || trace.Contains("UnityEditor.Search.SearchInit")) return;
            string line = "[" + type + "] " + (condition ?? "").Replace("\r", " ").Replace("\n", " ");
            if (line.Length > 500) line = line.Substring(0, 500);
            lock (runtimeLogLock)
            {
                try
                {
                    if (string.IsNullOrEmpty(runtimeState.error_log_path)) return;
                    if (File.Exists(runtimeState.error_log_path) && new FileInfo(runtimeState.error_log_path).Length > MaxRuntimeConsoleLogBytes) return;
                    File.AppendAllText(runtimeState.error_log_path, line + "\n", new UTF8Encoding(false));
                }
                catch { }
            }
        }

        private static string[] ReadRuntimeConsoleErrors(out int count)
        {
            count = 0;
            var samples = new List<string>();
            string errorPath = runtimeState != null ? runtimeState.error_log_path : "";
            if (string.IsNullOrEmpty(errorPath) || !File.Exists(errorPath)) return samples.ToArray();
            string[] lines;
            try { lines = File.ReadAllLines(errorPath, Encoding.UTF8); }
            catch { return samples.ToArray(); }
            foreach (string raw in lines)
            {
                string line = (raw ?? "").Trim();
                if (line.Length == 0) continue;
                count++;
                if (samples.Count < MaxRuntimeConsoleErrorSamples)
                    samples.Add(line.Length > 300 ? line.Substring(0, 300) : line);
            }
            return samples.ToArray();
        }

        private static void CleanupRuntimeStateFiles()
        {
            if (runtimeState == null) return;
            try { if (!string.IsNullOrEmpty(runtimeStatePath) && File.Exists(runtimeStatePath)) File.Delete(runtimeStatePath); } catch { }
            try { if (!string.IsNullOrEmpty(runtimeState.error_log_path) && File.Exists(runtimeState.error_log_path)) File.Delete(runtimeState.error_log_path); } catch { }
            runtimeState.active = false;
        }

        private static void StartRuntimePreview(BridgeRequest request, string requestPath, string responsePath)
        {
            string sceneRaw = (request.scene_path ?? "").Trim();
            if (sceneRaw.Length == 0) throw new Exception("scene_path is required for capture_runtime_preview");
            string scenePath = NormalizeAssetPath(sceneRaw);
            if (!scenePath.StartsWith("Assets/", StringComparison.Ordinal) || !scenePath.EndsWith(".unity", StringComparison.OrdinalIgnoreCase) || scenePath.Split('/').Contains(".."))
                throw new Exception("scene_path must be an Assets/ .unity path without ..: " + sceneRaw);
            if (!File.Exists(Path.Combine(ProjectRoot(), scenePath)))
                throw new Exception("scene not found: " + scenePath);
            string outputRaw = (request.output_path ?? "").Trim();
            if (string.IsNullOrEmpty(outputRaw)) throw new Exception("output_path is required");
            if (!outputRaw.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
                throw new Exception("output_path must end with .png");
            string outputPath = Path.GetFullPath(outputRaw.Replace('/', Path.DirectorySeparatorChar));
            int width = request.width > 0 ? request.width : 960;
            int height = request.height > 0 ? request.height : 540;
            ValidatePreviewSize(width, height);
            if (request.wait_frames < 0 || request.wait_frames > MaxRuntimeWaitFrames)
                throw new Exception("wait_frames must be between 0 and " + MaxRuntimeWaitFrames);
            if (EditorApplication.isPlayingOrWillChangePlaymode)
                throw new Exception("editor is already in or entering Play Mode");
            string dir = Path.GetDirectoryName(outputPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            string statePath = (Environment.GetEnvironmentVariable(RuntimeStateEnv) ?? "").Trim();
            if (statePath.Length == 0) statePath = responsePath + ".runtime-state.json";
            string errorPath = statePath + ".errors.log";
            try { if (File.Exists(errorPath)) File.Delete(errorPath); } catch { }
            runtimeStatePath = statePath;
            runtimeState = new RuntimePreviewState
            {
                active = true,
                request_path = requestPath,
                response_path = responsePath,
                state_path = statePath,
                error_log_path = errorPath,
                stage = "waiting_play",
                started_utc_ticks = DateTime.UtcNow.Ticks,
            };
            runtimeRequest = request;
            runtimeResponse = new BridgeResponse();
            runtimeResponse.action = "capture_runtime_preview";
            SaveRuntimeState();
            HookRuntimePreview();
            EditorApplication.EnterPlaymode();
        }

        private static void FailRuntimePreview(string message)
        {
            if (runtimeState != null)
            {
                runtimeState.stage = "done";
                try { SaveRuntimeState(); } catch { }
            }
            Application.logMessageReceived -= OnRuntimePreviewLog;
            EditorApplication.update -= RuntimePreviewUpdate;
            if (runtimeResponse == null)
            {
                runtimeResponse = new BridgeResponse();
                runtimeResponse.action = "capture_runtime_preview";
            }
            runtimeResponse.ok = false;
            runtimeResponse.error = string.IsNullOrEmpty(message) ? "runtime preview failed" : message;
            try
            {
                if (runtimeState != null && !string.IsNullOrEmpty(runtimeState.response_path))
                    WriteResponse(runtimeState.response_path, runtimeResponse);
            }
            catch { }
            CleanupRuntimeStateFiles();
            Debug.LogError("[GameHarnessBridge] runtime preview failed: " + message);
            EditorApplication.Exit(1);
        }

        private static void RuntimePreviewUpdate()
        {
            if (runtimeState == null || runtimeRequest == null || !runtimeState.active) return;
            try
            {
                if (runtimeState.stage != "done" && DateTime.UtcNow.Ticks - runtimeState.started_utc_ticks > TimeSpan.FromSeconds(RuntimePreviewTimeoutSeconds).Ticks)
                {
                    FailRuntimePreview("timed out waiting for Play Mode runtime preview");
                    return;
                }
                if (runtimeState.stage == "waiting_play")
                {
                    if (EditorApplication.isPlaying && !EditorApplication.isCompiling && !EditorApplication.isUpdating)
                    {
                        runtimeState.stage = "waiting_frames";
                        runtimeState.start_frame = Time.frameCount;
                        runtimeState.start_time = Time.time;
                        runtimeState.start_realtime = Time.realtimeSinceStartup;
                        SaveRuntimeState();
                    }
                    return;
                }
                if (runtimeState.stage == "waiting_frames")
                {
                    if (!EditorApplication.isPlaying)
                    {
                        FailRuntimePreview("Play Mode exited before runtime capture");
                        return;
                    }
                    int elapsed = Time.frameCount - runtimeState.start_frame;
                    if (elapsed < 0)
                    {
                        runtimeState.start_frame = Time.frameCount;
                        SaveRuntimeState();
                        return;
                    }
                    if (elapsed < runtimeRequest.wait_frames) return;
                    CaptureRuntimePreviewNow(elapsed);
                }
            }
            catch (Exception ex)
            {
                FailRuntimePreview(ex.Message);
            }
        }

        private static void CaptureRuntimePreviewNow(int elapsedFrames)
        {
            runtimeState.stage = "done";
            SaveRuntimeState();
            Application.logMessageReceived -= OnRuntimePreviewLog;
            EditorApplication.update -= RuntimePreviewUpdate;
            Scene scene = SceneManager.GetActiveScene();
            string outputPath = Path.GetFullPath((runtimeRequest.output_path ?? "").Replace('/', Path.DirectorySeparatorChar));
            int width = runtimeRequest.width > 0 ? runtimeRequest.width : 960;
            int height = runtimeRequest.height > 0 ? runtimeRequest.height : 540;
            Color background = ParsePreviewBackground(runtimeRequest);
            Camera cam = null;
            string cameraPath = "";
            bool cameraCreated = false;
            try
            {
                string requestedCameraPath = NormalizeObjectPath(runtimeRequest.camera_path ?? "");
                if (!string.IsNullOrEmpty(requestedCameraPath))
                {
                    GameObject cameraObject = FindByPath(scene, requestedCameraPath);
                    if (cameraObject == null) throw new Exception("camera object not found: " + requestedCameraPath);
                    cam = cameraObject.GetComponent<Camera>();
                    if (cam == null) throw new Exception("object has no Camera component: " + requestedCameraPath);
                    cameraPath = PathOf(cam.transform);
                }
                else
                {
                    cam = Camera.main;
                    if (cam == null)
                    {
                        Camera[] cameras = UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None);
                        foreach (Camera candidate in cameras)
                        {
                            if (candidate != null && candidate.scene == scene && candidate.cameraType == CameraType.Game && candidate.enabled && candidate.gameObject.activeInHierarchy)
                            {
                                cam = candidate;
                                break;
                            }
                        }
                    }
                    if (cam == null)
                    {
                        Bounds bounds;
                        if (!TryGetRendererBounds(scene, out bounds))
                            throw new Exception("scene has no enabled Camera and no Renderer to frame: " + (scene.path ?? ""));
                        var cameraGo = new GameObject("GameHarnessRuntimePreviewCamera");
                        SceneManager.MoveGameObjectToScene(cameraGo, scene);
                        cam = cameraGo.AddComponent<Camera>();
                        cam.clearFlags = CameraClearFlags.SolidColor;
                        cam.backgroundColor = background;
                        cam.nearClipPlane = 0.1f;
                        cam.farClipPlane = 1000f;
                        FramePreviewCamera(cam, bounds, width, height, new Vector3(0.65f, 0.45f, -1f), new PreviewSettings());
                        cameraCreated = true;
                    }
                    if (cam != null) cameraPath = PathOf(cam.transform);
                }
                byte[] png = RenderCameraToPng(cam, width, height, null, false);
                File.WriteAllBytes(outputPath, png);
                int errorCount;
                string[] errors = ReadRuntimeConsoleErrors(out errorCount);
                int objectCount = 0;
                foreach (GameObject root in scene.GetRootGameObjects())
                    objectCount += root.GetComponentsInChildren<Transform>(true).Length;
                runtimeResponse.ok = true;
                runtimeResponse.preview_kind = "runtime";
                runtimeResponse.preview_asset_type = "scene";
                runtimeResponse.preview_width = width;
                runtimeResponse.preview_height = height;
                runtimeResponse.preview_bytes = png.Length;
                runtimeResponse.preview_transparent = false;
                runtimeResponse.scene_path = scene.path ?? "";
                runtimeResponse.runtime_scene_path = scene.path ?? "";
                runtimeResponse.runtime_frames = elapsedFrames;
                runtimeResponse.runtime_time_seconds = Mathf.Max(0f, Time.time - runtimeState.start_time);
                runtimeResponse.runtime_realtime_seconds = Mathf.Max(0f, Time.realtimeSinceStartup - runtimeState.start_realtime);
                runtimeResponse.runtime_object_count = objectCount;
                runtimeResponse.runtime_console_error_count = errorCount;
                runtimeResponse.runtime_console_errors = errors;
                runtimeResponse.runtime_camera_path = cameraPath;
                runtimeResponse.runtime_camera_created = cameraCreated;
                runtimeResponse.message = "已生成运行态预览截图：scene · " + width + "×" + height + "（" + png.Length + " 字节）。场景：" + runtimeResponse.scene_path
                    + " · Play Mode 第 " + elapsedFrames + " 帧 · 场景对象 " + objectCount + " · Console 错误 " + errorCount;
                WriteResponse(runtimeState.response_path, runtimeResponse);
            }
            catch (Exception ex)
            {
                FailRuntimePreview(ex.Message);
                return;
            }
            finally
            {
                if (cameraCreated && cam != null)
                {
                    try { UnityEngine.Object.Destroy(cam.gameObject); } catch { }
                }
            }
            CleanupRuntimeStateFiles();
            EditorApplication.Exit(0);
        }

        public static void Run()
        {
            string requestPath = Environment.GetEnvironmentVariable("GAME_HARNESS_BRIDGE_REQUEST") ?? "";
            string responsePath = Environment.GetEnvironmentVariable("GAME_HARNESS_BRIDGE_RESPONSE") ?? "";
            var response = new BridgeResponse();
            bool keepAlive = Environment.GetEnvironmentVariable(RuntimeKeepAliveEnv) == "1";
            bool asyncRuntime = false;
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
                if (request.action == "capture_runtime_preview")
                {
                    asyncRuntime = true;
                    StartRuntimePreview(request, requestPath, responsePath);
                    return;
                }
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
                if (asyncRuntime || keepAlive)
                {
                    CleanupRuntimeStateFiles();
                    EditorApplication.Exit(1);
                    return;
                }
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
                case "get_component": GetComponentInfo(request, response); break;
                case "add_component": AddComponent(request, response); break;
                case "set_component": SetComponent(request, response); break;
                case "remove_component": RemoveComponent(request, response); break;
                case "create_material": CreateMaterial(request, response); break;
                case "get_material": GetMaterial(request, response); break;
                case "set_material": SetMaterial(request, response); break;
                case "get_mesh": GetMesh(request, response); break;
                case "set_mesh": SetMesh(request, response); break;
                case "set_mesh_attributes": SetMeshAttributes(request, response); break;
                case "set_mesh_vertices": SetMeshVertices(request, response); break;
                case "set_mesh_topology": SetMeshTopology(request, response); break;
                case "copy_mesh_to_asset": CopyMeshToAsset(request, response); break;
                case "sync_mesh_references": SyncMeshReferences(request, response); break;
                case "get_prefab": GetPrefab(request, response); break;
                case "edit_prefab": EditPrefab(request, response); break;
                case "get_animation_clip": GetAnimationClip(request, response); break;
                case "set_animation_clip": SetAnimationClip(request, response); break;
                case "capture_preview": CapturePreview(request, response); break;
                case "capture_runtime_preview": throw new Exception("capture_runtime_preview is handled asynchronously by Run");
                case "create_ui_canvas": CreateUiCanvas(request, response); break;
                case "add_ui_element": AddUiElements(request, response); break;
                case "get_ui_layout": GetUiLayout(request, response); break;
                case "create_prefab": CreatePrefab(request, response); break;
                case "assign_material": AssignMaterial(request, response); break;
                case "get_renderer_materials": GetRendererMaterials(request, response); break;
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
                bool hasPrefab = !string.IsNullOrEmpty(spec.prefab_path);
                bool hasPrimitive = !string.IsNullOrEmpty(spec.primitive);
                bool hasMesh = !string.IsNullOrEmpty(spec.mesh_path);
                if (hasPrefab)
                {
                    if (hasPrimitive || hasMesh || !string.IsNullOrEmpty(spec.material_path) || spec.add_collider)
                        throw new Exception("objects[" + i + "].prefab_path cannot be combined with primitive, mesh_path, material_path or add_collider");
                }
                else if (hasPrimitive && hasMesh)
                {
                    throw new Exception("objects[" + i + "].primitive and mesh_path are mutually exclusive");
                }
                string name = (spec.name ?? "").Trim();
                if (string.IsNullOrEmpty(name))
                {
                    if (hasPrefab)
                        name = Path.GetFileNameWithoutExtension(NormalizeAssetPath(spec.prefab_path));
                    else if (!string.IsNullOrEmpty(spec.mesh_path))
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
                if (hasPrefab)
                {
                    string prefabPath = NormalizeAssetPath(spec.prefab_path);
                    if (AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath) == null)
                        throw new Exception("objects[" + i + "].prefab asset not found: " + spec.prefab_path);
                }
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
            if (!string.IsNullOrEmpty(spec.prefab_path))
            {
                string prefabAssetPath = NormalizeAssetPath(spec.prefab_path);
                GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(prefabAssetPath);
                if (prefab == null) throw new Exception("prefab asset not found: " + spec.prefab_path);
                go = PrefabUtility.InstantiatePrefab(prefab, scene) as GameObject;
                if (go == null) throw new Exception("failed to instantiate prefab: " + prefabAssetPath);
                go.name = string.IsNullOrEmpty(spec.name) ? Path.GetFileNameWithoutExtension(prefabAssetPath) : spec.name;
            }
            else if (!string.IsNullOrEmpty(spec.mesh_path))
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

        private const int MaxComponentProperties = 100;

        private static void GetComponentInfo(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            Component component = ResolveComponent(scene, request, out GameObject go, out int index, out int count);
            SerializedObject serialized = new SerializedObject(component);
            serialized.Update();
            SerializedProperty property = serialized.GetIterator();
            var properties = new List<BridgePropertyInfo>();
            bool truncated = false;
            int total = 0;
            bool enterChildren = true;
            while (property.NextVisible(enterChildren))
            {
                enterChildren = false;
                if (IsHiddenComponentProperty(property.propertyPath)) continue;
                total++;
                if (properties.Count >= MaxComponentProperties)
                {
                    truncated = true;
                    continue;
                }
                properties.Add(BuildPropertyInfo(property));
            }
            response.scene_path = scene.path ?? "";
            response.object_path = PathOf(go.transform);
            response.component_type = component.GetType().Name;
            response.component_full_type = component.GetType().FullName ?? component.GetType().Name;
            response.component_index = index;
            response.component_count = count;
            response.properties = properties.ToArray();
            response.properties_truncated = truncated;
            response.count = total;
            response.message = "已读取组件属性（" + total + " 项" + (truncated ? "，仅返回前 " + properties.Count + " 项" : "") + "）。";
        }

        private static void AddComponent(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            if (string.IsNullOrEmpty(request.object_path)) throw new Exception("object_path is required");
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            Type type = ResolveComponentType(request.component_type);
            Component component;
            try
            {
                component = go.AddComponent(type);
            }
            catch (Exception ex)
            {
                throw new Exception("failed to add component " + type.Name + ": " + ex.Message);
            }
            if (component == null)
                throw new Exception("failed to add component: " + type.Name + " (the type may disallow multiple instances or cannot be added)");
            BridgePropertySpec[] specs = request.properties ?? new BridgePropertySpec[0];
            if (specs.Length > 0) ApplyComponentProperties(component, specs, scene);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            LocateComponent(go, component, out int index, out int count);
            response.scene_path = scene.path ?? "";
            response.object_path = PathOf(go.transform);
            response.component_type = type.Name;
            response.component_full_type = type.FullName ?? type.Name;
            response.component_index = index;
            response.component_count = count;
            response.count = specs.Length;
            response.message = "已添加组件 " + type.Name + "。";
        }

        private static void SetComponent(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            Component component = ResolveComponent(scene, request, out GameObject go, out int index, out int count);
            BridgePropertySpec[] specs = request.properties ?? new BridgePropertySpec[0];
            if (specs.Length == 0) throw new Exception("properties must contain at least one property");
            ApplyComponentProperties(component, specs, scene);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            response.scene_path = scene.path ?? "";
            response.object_path = PathOf(go.transform);
            response.component_type = component.GetType().Name;
            response.component_full_type = component.GetType().FullName ?? component.GetType().Name;
            response.component_index = index;
            response.component_count = count;
            response.count = specs.Length;
            response.message = "已更新组件属性（" + specs.Length + " 项）。";
        }

        private static void RemoveComponent(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            if (string.IsNullOrEmpty(scene.path))
                throw new Exception("active scene is untitled; create or open a saved scene first");
            Component component = ResolveComponent(scene, request, out GameObject go, out int index, out int count);
            Type type = component.GetType();
            if (type == typeof(Transform) || type == typeof(RectTransform))
                throw new Exception("Transform cannot be added or removed; use set_object for position/rotation/scale");
            UnityEngine.Object.DestroyImmediate(component);
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
            LocateComponent(go, type, out index, out count);
            response.scene_path = scene.path ?? "";
            response.object_path = PathOf(go.transform);
            response.component_type = type.Name;
            response.component_full_type = type.FullName ?? type.Name;
            response.component_index = index;
            response.component_count = count;
            response.count = 0;
            response.message = "已移除组件 " + type.Name + "。";
        }

        private static Component ResolveComponent(Scene scene, BridgeRequest request, out GameObject go, out int index, out int count)
        {
            if (string.IsNullOrEmpty(request.object_path)) throw new Exception("object_path is required");
            go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            return ResolveComponentOnObject(go, request.object_path, request.component_type, request.has_component_index, request.component_index, out index, out count);
        }

        private static Component ResolveComponentOnObject(GameObject go, string objectLabel, string rawType, bool hasComponentIndex, int componentIndex, out int index, out int count)
        {
            string wanted = (rawType ?? "").Trim();
            if (string.IsNullOrEmpty(wanted)) throw new Exception("component_type is required");
            var matches = new List<Component>();
            foreach (Component candidate in go.GetComponents<Component>())
            {
                if (candidate == null) continue;
                Type type = candidate.GetType();
                if (string.Equals(type.Name, wanted, StringComparison.OrdinalIgnoreCase) || string.Equals(type.FullName, wanted, StringComparison.OrdinalIgnoreCase))
                    matches.Add(candidate);
            }
            if (matches.Count == 0)
            {
                var available = new List<string>();
                foreach (Component candidate in go.GetComponents<Component>())
                {
                    if (candidate == null) continue;
                    available.Add(candidate.GetType().Name);
                }
                throw new Exception("component not found: " + wanted + " on " + objectLabel + " (available: " + string.Join(", ", available.ToArray()) + ")");
            }
            count = matches.Count;
            if (count == 1)
            {
                index = 0;
                return matches[0];
            }
            if (!hasComponentIndex)
                throw new Exception("multiple " + matches[0].GetType().Name + " components found on " + objectLabel + " (" + count + "); pass component_index (0-based)");
            index = componentIndex;
            if (index < 0 || index >= count)
                throw new Exception("component_index out of range: " + index + " (count " + count + ")");
            return matches[index];
        }

        private static Component FindComponentByName(GameObject go, string wanted)
        {
            foreach (Component candidate in go.GetComponents<Component>())
            {
                if (candidate == null) continue;
                Type type = candidate.GetType();
                if (string.Equals(type.Name, wanted, StringComparison.OrdinalIgnoreCase) || string.Equals(type.FullName, wanted, StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }
            return null;
        }

        private static void LocateComponent(GameObject go, Component target, out int index, out int count)
        {
            LocateComponent(go, target.GetType(), out index, out count, target);
        }

        private static void LocateComponent(GameObject go, Type type, out int index, out int count)
        {
            LocateComponent(go, type, out index, out count, null);
        }

        private static void LocateComponent(GameObject go, Type type, out int index, out int count, Component target)
        {
            index = -1;
            count = 0;
            foreach (Component candidate in go.GetComponents<Component>())
            {
                if (candidate == null || candidate.GetType() != type) continue;
                if (target != null && ReferenceEquals(candidate, target)) index = count;
                count++;
            }
            if (index < 0) index = 0;
        }

        private static Type ResolveComponentType(string raw)
        {
            string wanted = (raw ?? "").Trim();
            if (string.IsNullOrEmpty(wanted)) throw new Exception("component_type is required");
            if (wanted.IndexOf('/') >= 0 || wanted.IndexOf(',') >= 0)
                throw new Exception("component_type must be a type name such as Rigidbody or My.Namespace.MyComponent");
            var found = new Dictionary<string, Type>(StringComparer.Ordinal);
            foreach (Assembly assembly in AppDomain.CurrentDomain.GetAssemblies())
            {
                Type[] types;
                try
                {
                    types = assembly.GetTypes();
                }
                catch (ReflectionTypeLoadException ex)
                {
                    types = ex.Types.Where(t => t != null).ToArray();
                }
                catch (Exception)
                {
                    continue;
                }
                foreach (Type type in types)
                {
                    if (type == null || !typeof(Component).IsAssignableFrom(type)) continue;
                    if (type == typeof(Component) || type.IsAbstract || type.IsGenericTypeDefinition || type.ContainsGenericParameters) continue;
                    if (!string.IsNullOrEmpty(type.Namespace) && type.Namespace.StartsWith("UnityEditor", StringComparison.Ordinal)) continue;
                    if (!string.Equals(type.Name, wanted, StringComparison.OrdinalIgnoreCase) && !string.Equals(type.FullName, wanted, StringComparison.OrdinalIgnoreCase)) continue;
                    if (!string.IsNullOrEmpty(type.FullName)) found[type.FullName] = type;
                }
            }
            if (found.Count == 0)
                throw new Exception("component type not found (is the script compiled and loaded?): " + wanted);
            if (found.Count > 1)
                throw new Exception("component_type is ambiguous: " + string.Join(", ", found.Keys.ToArray()) + "; pass the full type name");
            Type resolved = found.Values.First();
            if (resolved == typeof(Transform) || resolved == typeof(RectTransform))
                throw new Exception("Transform cannot be added or removed; use set_object for position/rotation/scale");
            return resolved;
        }

        private static void ApplyComponentProperties(Component component, BridgePropertySpec[] specs, Scene scene, GameObject objectRoot = null)
        {
            SerializedObject serialized = new SerializedObject(component);
            serialized.Update();
            for (int i = 0; i < specs.Length; i++)
            {
                BridgePropertySpec spec = specs[i];
                if (spec == null) throw new Exception("properties[" + i + "] is null");
                string name = (spec.name ?? "").Trim();
                if (string.IsNullOrEmpty(name)) throw new Exception("properties[" + i + "].name is required");
                SerializedProperty property = serialized.FindProperty(name);
                if (property == null)
                    throw new Exception("properties[" + i + "] not found: " + name + " on " + component.GetType().Name + " (use get_component to inspect field names)");
                if (IsHiddenComponentProperty(property.propertyPath))
                    throw new Exception("properties[" + i + "] is read-only: " + property.propertyPath);
                ApplyPropertyValue(property, spec, scene, i, objectRoot);
            }
            if (!serialized.ApplyModifiedPropertiesWithoutUndo())
                throw new Exception("failed to apply component properties");
            EditorUtility.SetDirty(component);
        }

        private static void ApplyPropertyValue(SerializedProperty property, BridgePropertySpec spec, Scene scene, int index, GameObject objectRoot = null)
        {
            string type = (spec.type ?? "").Trim().ToLowerInvariant();
            switch (type)
            {
                case "float":
                    RequirePropertyType(property, SerializedPropertyType.Float, index, "float");
                    property.floatValue = spec.float_value;
                    break;
                case "int":
                    if (property.propertyType != SerializedPropertyType.Integer && property.propertyType != SerializedPropertyType.Enum)
                        throw new Exception("properties[" + index + "] (" + property.propertyPath + ") is " + property.propertyType + ", not int");
                    property.intValue = spec.int_value;
                    break;
                case "bool":
                    RequirePropertyType(property, SerializedPropertyType.Boolean, index, "bool");
                    property.boolValue = spec.bool_value;
                    break;
                case "string":
                    RequirePropertyType(property, SerializedPropertyType.String, index, "string");
                    property.stringValue = spec.string_value ?? "";
                    break;
                case "enum":
                    RequirePropertyType(property, SerializedPropertyType.Enum, index, "enum");
                    string enumName = (spec.string_value ?? "").Trim();
                    if (!string.IsNullOrEmpty(enumName))
                    {
                        int match = -1;
                        for (int n = 0; n < property.enumNames.Length; n++)
                        {
                            if (string.Equals(property.enumNames[n], enumName, StringComparison.OrdinalIgnoreCase)) { match = n; break; }
                        }
                        if (match < 0)
                            throw new Exception("properties[" + index + "] unknown enum value '" + enumName + "'; available: " + string.Join(", ", property.enumNames));
                        property.enumValueIndex = match;
                    }
                    else
                    {
                        property.intValue = spec.int_value;
                    }
                    break;
                case "vector2":
                    RequirePropertyType(property, SerializedPropertyType.Vector2, index, "vector2");
                    RequireVectorLength(spec.vector_value, 2, index);
                    property.vector2Value = new Vector2(spec.vector_value[0], spec.vector_value[1]);
                    break;
                case "vector3":
                    RequirePropertyType(property, SerializedPropertyType.Vector3, index, "vector3");
                    RequireVectorLength(spec.vector_value, 3, index);
                    property.vector3Value = new Vector3(spec.vector_value[0], spec.vector_value[1], spec.vector_value[2]);
                    break;
                case "vector4":
                    RequirePropertyType(property, SerializedPropertyType.Vector4, index, "vector4");
                    RequireVectorLength(spec.vector_value, 4, index);
                    property.vector4Value = new Vector4(spec.vector_value[0], spec.vector_value[1], spec.vector_value[2], spec.vector_value[3]);
                    break;
                case "color":
                    RequirePropertyType(property, SerializedPropertyType.Color, index, "color");
                    RequireVectorLength(spec.vector_value, 3, index);
                    float alpha = spec.vector_value.Length >= 4 ? spec.vector_value[3] : 1f;
                    property.colorValue = new Color(spec.vector_value[0], spec.vector_value[1], spec.vector_value[2], alpha);
                    break;
                case "object":
                    RequirePropertyType(property, SerializedPropertyType.ObjectReference, index, "object");
                    UnityEngine.Object target = ResolveObjectReferenceValue(spec, scene, index, objectRoot);
                    property.objectReferenceValue = target;
                    if (property.objectReferenceValue != target)
                        throw new Exception("properties[" + index + "] object reference was rejected for " + property.propertyPath + " (check the expected type; use component_type for component references)");
                    break;
                default:
                    throw new Exception("properties[" + index + "].type is unsupported: " + spec.type + " (use float / int / bool / string / enum / vector2 / vector3 / vector4 / color / object)");
            }
        }

        private static void RequirePropertyType(SerializedProperty property, SerializedPropertyType expected, int index, string label)
        {
            if (property.propertyType != expected)
                throw new Exception("properties[" + index + "] (" + property.propertyPath + ") is " + property.propertyType + ", not " + label);
        }

        private static void RequireVectorLength(float[] values, int minimum, int index)
        {
            if (values == null || values.Length < minimum)
                throw new Exception("properties[" + index + "].vector_value needs at least " + minimum + " numbers");
        }

        private static UnityEngine.Object ResolveObjectReferenceValue(BridgePropertySpec spec, Scene scene, int index, GameObject objectRoot = null)
        {
            string raw = (spec.string_value ?? "").Trim();
            if (string.IsNullOrEmpty(raw)) return null;
            if (raw.StartsWith("Assets/", StringComparison.Ordinal))
            {
                string assetPath = NormalizeAssetPath(raw);
                UnityEngine.Object asset = AssetDatabase.LoadAssetAtPath<UnityEngine.Object>(assetPath);
                if (asset == null) throw new Exception("properties[" + index + "] asset not found: " + raw);
                return asset;
            }
            GameObject targetObject;
            if (objectRoot != null)
            {
                targetObject = FindPrefabObject(objectRoot, NormalizeObjectPath(raw));
                if (targetObject == null)
                    throw new Exception("properties[" + index + "] prefab object not found: " + raw + " (use Assets/... for assets or a prefab path such as Root/Child)");
            }
            else
            {
                targetObject = FindByPath(scene, NormalizeObjectPath(raw));
                if (targetObject == null)
                    throw new Exception("properties[" + index + "] scene object not found: " + raw + " (use Assets/... for assets or a scene path such as Root/Child)");
            }
            string componentType = (spec.component_type ?? "").Trim();
            if (string.IsNullOrEmpty(componentType)) return targetObject;
            Component component = FindComponentByName(targetObject, componentType);
            if (component == null)
                throw new Exception("properties[" + index + "] component not found: " + componentType + " on " + raw);
            return component;
        }

        private static BridgePropertyInfo BuildPropertyInfo(SerializedProperty property)
        {
            var info = new BridgePropertyInfo
            {
                name = property.propertyPath,
                type = PropertyTypeLabel(property),
                value = "",
                component_type = "",
                editable = IsEditablePropertyType(property.propertyType) && (property.propertyType == SerializedPropertyType.String || !property.isArray),
            };
            switch (property.propertyType)
            {
                case SerializedPropertyType.Float:
                    info.value = property.floatValue.ToString("G9", CultureInfo.InvariantCulture);
                    break;
                case SerializedPropertyType.Integer:
                    info.value = property.intValue.ToString(CultureInfo.InvariantCulture);
                    break;
                case SerializedPropertyType.Boolean:
                    info.value = property.boolValue ? "true" : "false";
                    break;
                case SerializedPropertyType.String:
                    info.value = property.stringValue ?? "";
                    break;
                case SerializedPropertyType.Enum:
                    int enumIndex = property.enumValueIndex;
                    if (enumIndex >= 0 && enumIndex < property.enumNames.Length)
                        info.value = property.enumNames[enumIndex];
                    else
                        info.value = property.intValue.ToString(CultureInfo.InvariantCulture);
                    break;
                case SerializedPropertyType.Vector2:
                    info.value = FormatNumbers(property.vector2Value.x, property.vector2Value.y);
                    break;
                case SerializedPropertyType.Vector3:
                    info.value = FormatNumbers(property.vector3Value.x, property.vector3Value.y, property.vector3Value.z);
                    break;
                case SerializedPropertyType.Vector4:
                    info.value = FormatNumbers(property.vector4Value.x, property.vector4Value.y, property.vector4Value.z, property.vector4Value.w);
                    break;
                case SerializedPropertyType.Color:
                    info.value = FormatNumbers(property.colorValue.r, property.colorValue.g, property.colorValue.b, property.colorValue.a);
                    break;
                case SerializedPropertyType.ObjectReference:
                    string componentType;
                    info.value = FormatObjectReference(property, out componentType);
                    info.component_type = componentType;
                    break;
                default:
                    info.value = "<" + property.propertyType + ">";
                    info.editable = false;
                    break;
            }
            return info;
        }

        private static string PropertyTypeLabel(SerializedProperty property)
        {
            // Unity reports isArray == true for string fields; strings are edited as plain strings here.
            if (property.propertyType == SerializedPropertyType.String) return "string";
            if (property.isArray) return "array";
            switch (property.propertyType)
            {
                case SerializedPropertyType.Float: return "float";
                case SerializedPropertyType.Integer: return "int";
                case SerializedPropertyType.Boolean: return "bool";
                case SerializedPropertyType.String: return "string";
                case SerializedPropertyType.Enum: return "enum";
                case SerializedPropertyType.Vector2: return "vector2";
                case SerializedPropertyType.Vector3: return "vector3";
                case SerializedPropertyType.Vector4: return "vector4";
                case SerializedPropertyType.Color: return "color";
                case SerializedPropertyType.ObjectReference: return "object";
                default: return "unsupported";
            }
        }

        private static bool IsEditablePropertyType(SerializedPropertyType type)
        {
            switch (type)
            {
                case SerializedPropertyType.Float:
                case SerializedPropertyType.Integer:
                case SerializedPropertyType.Boolean:
                case SerializedPropertyType.String:
                case SerializedPropertyType.Enum:
                case SerializedPropertyType.Vector2:
                case SerializedPropertyType.Vector3:
                case SerializedPropertyType.Vector4:
                case SerializedPropertyType.Color:
                case SerializedPropertyType.ObjectReference:
                    return true;
                default:
                    return false;
            }
        }

        private static string FormatNumbers(params float[] values)
        {
            return string.Join(",", values.Select(v => v.ToString("G9", CultureInfo.InvariantCulture)).ToArray());
        }

        private static string FormatObjectReference(SerializedProperty property, out string componentType)
        {
            componentType = "";
            UnityEngine.Object value = property.objectReferenceValue;
            if (value == null) return "";
            string assetPath = AssetDatabase.GetAssetPath(value);
            if (!string.IsNullOrEmpty(assetPath)) return assetPath;
            GameObject go = value as GameObject;
            if (go != null) return PathOf(go.transform);
            Component component = value as Component;
            if (component != null)
            {
                componentType = component.GetType().Name;
                return PathOf(component.transform);
            }
            return value.name;
        }

        private static bool IsHiddenComponentProperty(string name)
        {
            switch (name)
            {
                case "m_ObjectHideFlags":
                case "m_CorrespondingSourceObject":
                case "m_PrefabInstance":
                case "m_PrefabAsset":
                case "m_GameObject":
                case "m_Script":
                case "m_EditorHideFlags":
                case "m_EditorClassIdentifier":
                    return true;
                default:
                    return false;
            }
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

        private class MaterialPropertyPlan
        {
            public int index;
            public string name;
            public ShaderUtil.ShaderPropertyType type;
            public Texture texture;
        }

        private static Material LoadMaterialAsset(BridgeRequest request)
        {
            string raw = (request.material_path ?? "").Trim();
            if (string.IsNullOrEmpty(raw)) throw new Exception("material_path is required");
            string materialPath = NormalizeAssetPath(raw);
            if (!materialPath.EndsWith(".mat", StringComparison.OrdinalIgnoreCase))
                throw new Exception("material_path must end with .mat");
            Material material = AssetDatabase.LoadAssetAtPath<Material>(materialPath);
            if (material == null) throw new Exception("material not found: " + materialPath);
            if (material.shader == null) throw new Exception("material has no shader: " + materialPath);
            return material;
        }

        private static string MaterialPropertyTypeLabel(ShaderUtil.ShaderPropertyType type)
        {
            switch (type)
            {
                case ShaderUtil.ShaderPropertyType.Color: return "color";
                case ShaderUtil.ShaderPropertyType.Vector: return "vector";
                case ShaderUtil.ShaderPropertyType.Float: return "float";
                case ShaderUtil.ShaderPropertyType.Range: return "range";
                case ShaderUtil.ShaderPropertyType.Int: return "int";
                case ShaderUtil.ShaderPropertyType.TexEnv: return "texture";
                default: return "unsupported";
            }
        }

        private static int FindMaterialPropertyIndex(Shader shader, string name)
        {
            int count = ShaderUtil.GetPropertyCount(shader);
            for (int i = 0; i < count; i++)
            {
                if (string.Equals(ShaderUtil.GetPropertyName(shader, i), name, StringComparison.Ordinal)) return i;
            }
            return -1;
        }

        private static string AvailableMaterialPropertyNames(Shader shader, int limit)
        {
            int count = ShaderUtil.GetPropertyCount(shader);
            var names = new List<string>();
            for (int i = 0; i < count && names.Count < limit; i++)
                names.Add(ShaderUtil.GetPropertyName(shader, i));
            if (count > names.Count) names.Add("...");
            return string.Join(", ", names.ToArray());
        }

        private static void FillMaterialResponse(Material material, string materialPath, BridgeResponse response)
        {
            Shader shader = material.shader;
            response.asset_path = materialPath;
            response.shader = shader == null ? "" : shader.name;
            response.keywords = material.shaderKeywords ?? new string[0];
            int count = shader == null ? 0 : ShaderUtil.GetPropertyCount(shader);
            int limit = Math.Min(count, MaxMaterialProperties);
            var list = new List<BridgeMaterialPropertyInfo>();
            for (int i = 0; i < limit; i++)
            {
                string name = ShaderUtil.GetPropertyName(shader, i);
                ShaderUtil.ShaderPropertyType type = ShaderUtil.GetPropertyType(shader, i);
                var info = new BridgeMaterialPropertyInfo
                {
                    name = name,
                    type = MaterialPropertyTypeLabel(type),
                    value = "",
                    editable = true,
                    scale = new float[0],
                    offset = new float[0],
                };
                switch (type)
                {
                    case ShaderUtil.ShaderPropertyType.Color:
                    {
                        Color color = material.GetColor(name);
                        info.value = FormatNumbers(color.r, color.g, color.b, color.a);
                        break;
                    }
                    case ShaderUtil.ShaderPropertyType.Vector:
                    {
                        Vector4 vector = material.GetVector(name);
                        info.value = FormatNumbers(vector.x, vector.y, vector.z, vector.w);
                        break;
                    }
                    case ShaderUtil.ShaderPropertyType.Float:
                    case ShaderUtil.ShaderPropertyType.Range:
                        info.value = material.GetFloat(name).ToString("G9", CultureInfo.InvariantCulture);
                        break;
                    case ShaderUtil.ShaderPropertyType.Int:
                        info.value = material.GetInteger(name).ToString(CultureInfo.InvariantCulture);
                        break;
                    case ShaderUtil.ShaderPropertyType.TexEnv:
                    {
                        Texture texture = material.GetTexture(name);
                        info.value = texture == null ? "" : (AssetDatabase.GetAssetPath(texture) ?? "");
                        Vector2 scale = material.GetTextureScale(name);
                        Vector2 offset = material.GetTextureOffset(name);
                        info.scale = new float[] { scale.x, scale.y };
                        info.offset = new float[] { offset.x, offset.y };
                        break;
                    }
                    default:
                        info.type = "unsupported";
                        info.editable = false;
                        info.value = "<" + type + ">";
                        break;
                }
                list.Add(info);
            }
            response.material_properties = list.ToArray();
            response.count = count;
            response.properties_truncated = count > limit;
        }

        private static void GetMaterial(BridgeRequest request, BridgeResponse response)
        {
            Material material = LoadMaterialAsset(request);
            FillMaterialResponse(material, NormalizeAssetPath(request.material_path), response);
            response.message = "已读取材质属性。";
        }

        private static MaterialPropertyPlan PlanMaterialProperty(Shader shader, BridgePropertySpec spec, int index)
        {
            if (spec == null) throw new Exception("properties[" + index + "] must not be null");
            string name = (spec.name ?? "").Trim();
            if (string.IsNullOrEmpty(name)) throw new Exception("properties[" + index + "].name is required");
            int propertyIndex = FindMaterialPropertyIndex(shader, name);
            if (propertyIndex < 0)
            {
                throw new Exception("properties[" + index + "] material property not found: " + name + " (available: " + AvailableMaterialPropertyNames(shader, 24) + ")");
            }
            ShaderUtil.ShaderPropertyType actual = ShaderUtil.GetPropertyType(shader, propertyIndex);
            string actualLabel = MaterialPropertyTypeLabel(actual);
            string requested = (spec.type ?? "").Trim().ToLowerInvariant();
            bool compatible = (actual == ShaderUtil.ShaderPropertyType.Float || actual == ShaderUtil.ShaderPropertyType.Range)
                ? (requested == "float" || requested == "range")
                : string.Equals(requested, actualLabel, StringComparison.Ordinal);
            if (!compatible)
                throw new Exception("properties[" + index + "].type is " + (string.IsNullOrEmpty(requested) ? "(empty)" : requested) + ", but material property " + name + " is " + actualLabel);
            var plan = new MaterialPropertyPlan { index = index, name = name, type = actual, texture = null };
            switch (actual)
            {
                case ShaderUtil.ShaderPropertyType.Color:
                    if (spec.vector_value == null || (spec.vector_value.Length != 3 && spec.vector_value.Length != 4))
                        throw new Exception("properties[" + index + "] color property " + name + " needs 3 or 4 numbers");
                    break;
                case ShaderUtil.ShaderPropertyType.Vector:
                    if (spec.vector_value == null || spec.vector_value.Length != 4)
                        throw new Exception("properties[" + index + "] vector property " + name + " needs 4 numbers");
                    break;
                case ShaderUtil.ShaderPropertyType.Float:
                case ShaderUtil.ShaderPropertyType.Range:
                case ShaderUtil.ShaderPropertyType.Int:
                    break;
                case ShaderUtil.ShaderPropertyType.TexEnv:
                    if (spec.scale != null && spec.scale.Length != 2)
                        throw new Exception("properties[" + index + "].scale needs 2 numbers");
                    if (spec.offset != null && spec.offset.Length != 2)
                        throw new Exception("properties[" + index + "].offset needs 2 numbers");
                    string rawTexture = (spec.string_value ?? "").Trim();
                    if (rawTexture.Length > 0)
                    {
                        string texturePath = NormalizeAssetPath(rawTexture);
                        plan.texture = AssetDatabase.LoadAssetAtPath<Texture>(texturePath);
                        if (plan.texture == null)
                            throw new Exception("properties[" + index + "] texture not found: " + rawTexture);
                    }
                    break;
                default:
                    throw new Exception("properties[" + index + "] material property type is unsupported: " + actual);
            }
            return plan;
        }

        private static void SetMaterial(BridgeRequest request, BridgeResponse response)
        {
            Material material = LoadMaterialAsset(request);
            Shader shader = material.shader;
            bool hasProperties = request.properties != null;
            bool hasKeywords = request.keywords != null;
            if (!hasProperties && !hasKeywords)
                throw new Exception("set_material requires properties or keywords");
            if (hasProperties && request.properties.Length == 0)
                throw new Exception("properties must not be empty; omit it when only changing keywords");
            if (hasProperties && request.properties.Length > 64)
                throw new Exception("properties supports at most 64 entries");

            var plans = new List<MaterialPropertyPlan>();
            if (hasProperties)
            {
                var seen = new HashSet<string>(StringComparer.Ordinal);
                for (int i = 0; i < request.properties.Length; i++)
                {
                    MaterialPropertyPlan plan = PlanMaterialProperty(shader, request.properties[i], i);
                    if (!seen.Add(plan.name))
                        throw new Exception("properties contains duplicate material property: " + plan.name);
                    plans.Add(plan);
                }
            }

            string[] keywords = null;
            if (hasKeywords)
            {
                if (request.keywords.Length > 64)
                    throw new Exception("keywords supports at most 64 entries");
                var seenKeywords = new HashSet<string>(StringComparer.Ordinal);
                var keywordList = new List<string>();
                foreach (string rawKeyword in request.keywords)
                {
                    string keyword = (rawKeyword ?? "").Trim();
                    if (string.IsNullOrEmpty(keyword))
                        throw new Exception("keywords must not contain empty values");
                    if (keyword.IndexOfAny(new char[] { ' ', '\t', '\r', '\n' }) >= 0)
                        throw new Exception("keyword contains whitespace: " + keyword);
                    if (seenKeywords.Add(keyword)) keywordList.Add(keyword);
                }
                keywords = keywordList.ToArray();
            }

            for (int i = 0; i < plans.Count; i++)
            {
                MaterialPropertyPlan plan = plans[i];
                BridgePropertySpec spec = request.properties[plan.index];
                switch (plan.type)
                {
                    case ShaderUtil.ShaderPropertyType.Color:
                        material.SetColor(plan.name, ToColor(spec.vector_value, Color.white));
                        break;
                    case ShaderUtil.ShaderPropertyType.Vector:
                        material.SetVector(plan.name, new Vector4(spec.vector_value[0], spec.vector_value[1], spec.vector_value[2], spec.vector_value[3]));
                        break;
                    case ShaderUtil.ShaderPropertyType.Float:
                    case ShaderUtil.ShaderPropertyType.Range:
                        material.SetFloat(plan.name, spec.float_value);
                        break;
                    case ShaderUtil.ShaderPropertyType.Int:
                        material.SetInteger(plan.name, spec.int_value);
                        break;
                    case ShaderUtil.ShaderPropertyType.TexEnv:
                        material.SetTexture(plan.name, plan.texture);
                        if (spec.scale != null && spec.scale.Length == 2)
                            material.SetTextureScale(plan.name, new Vector2(spec.scale[0], spec.scale[1]));
                        if (spec.offset != null && spec.offset.Length == 2)
                            material.SetTextureOffset(plan.name, new Vector2(spec.offset[0], spec.offset[1]));
                        break;
                }
            }
            if (keywords != null) material.shaderKeywords = keywords;
            EditorUtility.SetDirty(material);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            FillMaterialResponse(material, NormalizeAssetPath(request.material_path), response);
            response.message = "已更新材质属性。";
        }

        private static Mesh LoadMeshAsset(BridgeRequest request)
        {
            string raw = (request.mesh_path ?? "").Trim();
            if (string.IsNullOrEmpty(raw)) throw new Exception("mesh_path is required");
            string meshPath = NormalizeAssetPath(raw);
            if (!meshPath.EndsWith(".asset", StringComparison.OrdinalIgnoreCase))
                throw new Exception("mesh_path must end with .asset");
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(meshPath);
            if (mesh == null) throw new Exception("mesh not found: " + meshPath);
            return mesh;
        }

        private static string MeshNotReadableError(string meshPath)
        {
            return "MESH_NOT_READABLE: mesh is not readable: " + meshPath
                + ". 请先用 copy_mesh_to_asset 将该网格复制为可读 .asset（不修改源模型）再编辑。";
        }

        private static string MeshTopologyLabel(MeshTopology topology)
        {
            switch (topology)
            {
                case MeshTopology.Triangles: return "triangles";
                case MeshTopology.Quads: return "quads";
                case MeshTopology.Lines: return "lines";
                case MeshTopology.LineStrip: return "line_strip";
                case MeshTopology.Points: return "points";
                default: return topology.ToString().ToLowerInvariant();
            }
        }

        private static string[] MeshAttributeLabels(Mesh mesh)
        {
            var labels = new List<string>();
            if (mesh.HasVertexAttribute(VertexAttribute.Normal)) labels.Add("normal");
            if (mesh.HasVertexAttribute(VertexAttribute.Tangent)) labels.Add("tangent");
            if (mesh.HasVertexAttribute(VertexAttribute.TexCoord0)) labels.Add("uv0");
            if (mesh.HasVertexAttribute(VertexAttribute.Color)) labels.Add("color");
            return labels.ToArray();
        }

        private static void FillMeshResponse(Mesh mesh, string meshPath, bool includeGeometry, BridgeResponse response)
        {
            response.asset_path = meshPath;
            response.vertex_count = mesh.vertexCount;
            response.submesh_count = mesh.subMeshCount;
            Vector3 size = mesh.bounds.size;
            Vector3 center = mesh.bounds.center;
            response.bounds_size = new float[] { size.x, size.y, size.z };
            response.bounds_center = new float[] { center.x, center.y, center.z };
            response.mesh_readable = mesh.isReadable;
            response.mesh_attributes = mesh.isReadable ? MeshAttributeLabels(mesh) : new string[0];

            var submeshes = new List<BridgeMeshSubmeshInfo>();
            int totalTriangles = 0;
            for (int i = 0; i < mesh.subMeshCount; i++)
            {
                SubMeshDescriptor descriptor = mesh.GetSubMesh(i);
                int triangles = 0;
                if (descriptor.topology == MeshTopology.Triangles) triangles = descriptor.indexCount / 3;
                else if (descriptor.topology == MeshTopology.Quads) triangles = (descriptor.indexCount / 4) * 2;
                totalTriangles += triangles;
                submeshes.Add(new BridgeMeshSubmeshInfo
                {
                    index = i,
                    topology = MeshTopologyLabel(descriptor.topology),
                    index_count = descriptor.indexCount,
                    triangle_count = triangles,
                    bounds_center = new float[] { descriptor.bounds.center.x, descriptor.bounds.center.y, descriptor.bounds.center.z },
                    bounds_size = new float[] { descriptor.bounds.size.x, descriptor.bounds.size.y, descriptor.bounds.size.z },
                });
            }
            response.triangle_count = totalTriangles;
            response.mesh_submeshes = submeshes.ToArray();
            response.geometry_truncated = false;
            if (!includeGeometry) return;
            if (!mesh.isReadable) throw new Exception(MeshNotReadableError(meshPath));

            Vector3[] vertices = mesh.vertices;
            int vertexLimit = Math.Min(vertices.Length, MaxMeshGeometryVertices);
            var flatVertices = new List<float>(vertexLimit * 3);
            for (int i = 0; i < vertexLimit; i++)
            {
                flatVertices.Add(vertices[i].x);
                flatVertices.Add(vertices[i].y);
                flatVertices.Add(vertices[i].z);
            }
            response.mesh_vertices = flatVertices.ToArray();
            bool truncated = vertices.Length > vertexLimit;

            if (mesh.HasVertexAttribute(VertexAttribute.Normal))
            {
                Vector3[] normals = mesh.normals;
                if (normals != null && normals.Length == vertices.Length)
                {
                    var flat = new List<float>(vertexLimit * 3);
                    for (int i = 0; i < vertexLimit; i++)
                    {
                        flat.Add(normals[i].x); flat.Add(normals[i].y); flat.Add(normals[i].z);
                    }
                    response.mesh_normals = flat.ToArray();
                }
            }
            if (mesh.HasVertexAttribute(VertexAttribute.Tangent))
            {
                Vector4[] tangents = mesh.tangents;
                if (tangents != null && tangents.Length == vertices.Length)
                {
                    var flat = new List<float>(vertexLimit * 4);
                    for (int i = 0; i < vertexLimit; i++)
                    {
                        flat.Add(tangents[i].x); flat.Add(tangents[i].y); flat.Add(tangents[i].z); flat.Add(tangents[i].w);
                    }
                    response.mesh_tangents = flat.ToArray();
                }
            }
            if (mesh.HasVertexAttribute(VertexAttribute.TexCoord0))
            {
                Vector2[] attrs = mesh.uv;
                if (attrs != null && attrs.Length == vertices.Length)
                {
                    var flat = new List<float>(vertexLimit * 2);
                    for (int i = 0; i < vertexLimit; i++)
                    {
                        flat.Add(attrs[i].x); flat.Add(attrs[i].y);
                    }
                    response.mesh_uvs = flat.ToArray();
                }
            }
            if (mesh.HasVertexAttribute(VertexAttribute.Color))
            {
                Color[] attrs = mesh.colors;
                if (attrs != null && attrs.Length == vertices.Length)
                {
                    var flat = new List<float>(vertexLimit * 4);
                    for (int i = 0; i < vertexLimit; i++)
                    {
                        flat.Add(attrs[i].r); flat.Add(attrs[i].g); flat.Add(attrs[i].b); flat.Add(attrs[i].a);
                    }
                    response.mesh_colors = flat.ToArray();
                }
            }

            var flatTriangles = new List<int>(Math.Min(totalTriangles, MaxMeshGeometryTriangles) * 3);
            int trianglesTaken = 0;
            for (int i = 0; i < mesh.subMeshCount; i++)
            {
                if (mesh.GetTopology(i) != MeshTopology.Triangles)
                {
                    truncated = true;
                    continue;
                }
                int[] indices = mesh.GetIndices(i);
                for (int t = 0; t + 2 < indices.Length; t += 3)
                {
                    if (trianglesTaken >= MaxMeshGeometryTriangles)
                    {
                        truncated = true;
                        break;
                    }
                    flatTriangles.Add(indices[t]);
                    flatTriangles.Add(indices[t + 1]);
                    flatTriangles.Add(indices[t + 2]);
                    trianglesTaken++;
                }
            }
            response.mesh_triangles = flatTriangles.ToArray();
            response.geometry_truncated = truncated;
        }

        private static void GetMesh(BridgeRequest request, BridgeResponse response)
        {
            Mesh mesh = LoadMeshAsset(request);
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (request.include_geometry && !mesh.isReadable)
                throw new Exception(MeshNotReadableError(meshPath));
            FillMeshResponse(mesh, meshPath, request.include_geometry, response);
            response.message = "已读取网格信息。";
        }

        private static void SetMesh(BridgeRequest request, BridgeResponse response)
        {
            Mesh mesh = LoadMeshAsset(request);
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (!mesh.isReadable) throw new Exception(MeshNotReadableError(meshPath));
            if (request.include_geometry) throw new Exception("set_mesh does not accept include_geometry; use get_mesh");
            int vertexCount = mesh.vertexCount;
            if (vertexCount <= 0) throw new Exception("mesh has no vertices: " + meshPath);

            bool hasTranslate = request.translate != null && request.translate.Length > 0;
            bool hasScale = request.scale != null && request.scale.Length > 0;
            Vector3 translate = Vector3.zero;
            Vector3 scale = Vector3.one;
            if (hasTranslate)
            {
                if (request.translate.Length != 3) throw new Exception("translate needs 3 numbers");
                if (request.translate.Any(v => float.IsNaN(v) || float.IsInfinity(v)))
                    throw new Exception("translate values must be finite");
                translate = new Vector3(request.translate[0], request.translate[1], request.translate[2]);
            }
            if (hasScale)
            {
                if (request.scale.Length != 3) throw new Exception("scale needs 3 numbers");
                if (request.scale.Any(v => float.IsNaN(v) || float.IsInfinity(v)))
                    throw new Exception("scale values must be finite");
                if (request.scale[0] <= 0f || request.scale[1] <= 0f || request.scale[2] <= 0f)
                    throw new Exception("scale values must be positive");
                scale = new Vector3(request.scale[0], request.scale[1], request.scale[2]);
            }
            bool translateChanged = hasTranslate && (translate.x != 0f || translate.y != 0f || translate.z != 0f);
            bool scaleChanged = hasScale && (scale.x != 1f || scale.y != 1f || scale.z != 1f);
            bool flip = request.flip_winding;
            bool recalcNormals = request.recalculate_normals;
            bool recalcTangents = request.recalculate_tangents;
            if (!translateChanged && !scaleChanged && !flip && !recalcNormals && !recalcTangents)
                throw new Exception("set_mesh requires at least one effective change: translate / scale / flip_winding / recalculate_normals / recalculate_tangents");

            Vector3[] vertices = mesh.vertices;
            if (vertices == null || vertices.Length != vertexCount)
                throw new Exception("mesh vertices could not be read: " + meshPath);
            Vector3[] normals = mesh.normals;
            Vector4[] tangents = mesh.tangents;
            Vector2[] uvs = mesh.uv;
            bool hasNormals = normals != null && normals.Length == vertexCount;
            bool hasTangents = tangents != null && tangents.Length == vertexCount;
            bool hasUvs = uvs != null && uvs.Length == vertexCount;
            bool nonUniformScale = scaleChanged && (scale.x != scale.y || scale.y != scale.z);
            if (recalcTangents && !hasUvs)
                throw new Exception("recalculate_tangents requires UV0 on every vertex");
            if (recalcTangents && !hasNormals && !recalcNormals)
                throw new Exception("recalculate_tangents requires existing normals or recalculate_normals: true");
            if (nonUniformScale && hasTangents && !recalcTangents)
                throw new Exception("mesh has tangents; non-uniform scale requires recalculate_tangents: true");

            if (flip)
            {
                for (int i = 0; i < mesh.subMeshCount; i++)
                {
                    SubMeshDescriptor descriptor = mesh.GetSubMesh(i);
                    if (descriptor.topology != MeshTopology.Triangles)
                        throw new Exception("flip_winding supports triangle submeshes only (submesh " + i + " is " + MeshTopologyLabel(descriptor.topology) + ")");
                    if (descriptor.baseVertex != 0)
                        throw new Exception("flip_winding does not support submesh baseVertex (submesh " + i + ")");
                }
            }

            var newVertices = new Vector3[vertexCount];
            for (int i = 0; i < vertexCount; i++)
            {
                Vector3 v = vertices[i];
                if (scaleChanged) v = new Vector3(v.x * scale.x, v.y * scale.y, v.z * scale.z);
                if (translateChanged) v += translate;
                newVertices[i] = v;
            }
            Vector3[] newNormals = null;
            if (hasNormals && !recalcNormals && (scaleChanged || flip))
            {
                newNormals = new Vector3[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    Vector3 n = normals[i];
                    if (scaleChanged) n = new Vector3(n.x / scale.x, n.y / scale.y, n.z / scale.z);
                    if (flip) n = -n;
                    if (n.sqrMagnitude > 1e-20f) n.Normalize();
                    newNormals[i] = n;
                }
            }
            Vector4[] newTangents = null;
            if (hasTangents && !recalcTangents && flip)
            {
                newTangents = new Vector4[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    Vector4 tangent = tangents[i];
                    tangent.w = -tangent.w;
                    newTangents[i] = tangent;
                }
            }
            int[][] flippedTriangles = null;
            if (flip)
            {
                flippedTriangles = new int[mesh.subMeshCount][];
                for (int i = 0; i < mesh.subMeshCount; i++)
                {
                    int[] indices = mesh.GetTriangles(i);
                    if (indices.Length % 3 != 0)
                        throw new Exception("flip_winding requires triangle submesh index count divisible by 3 (submesh " + i + ")");
                    for (int t = 0; t + 2 < indices.Length; t += 3)
                    {
                        int tmp = indices[t + 1];
                        indices[t + 1] = indices[t + 2];
                        indices[t + 2] = tmp;
                    }
                    flippedTriangles[i] = indices;
                }
            }

            mesh.SetVertices(newVertices);
            if (flip)
            {
                for (int i = 0; i < flippedTriangles.Length; i++)
                    mesh.SetTriangles(flippedTriangles[i], i);
            }
            if (recalcNormals) mesh.RecalculateNormals();
            else if (newNormals != null) mesh.SetNormals(newNormals);
            if (recalcTangents) mesh.RecalculateTangents();
            else if (newTangents != null) mesh.SetTangents(newTangents);
            mesh.RecalculateBounds();
            EditorUtility.SetDirty(mesh);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            FillMeshResponse(mesh, meshPath, false, response);

            var operations = new List<string>();
            if (scaleChanged) operations.Add("scale " + FormatNumbers(scale.x, scale.y, scale.z));
            if (translateChanged) operations.Add("translate " + FormatNumbers(translate.x, translate.y, translate.z));
            if (flip) operations.Add("flip_winding");
            if (recalcNormals) operations.Add("recalculate_normals");
            if (recalcTangents) operations.Add("recalculate_tangents");
            response.message = "已更新网格：" + string.Join(", ", operations.ToArray()) + "。";
        }

        private static void RequireFinite(float value, string where)
        {
            if (float.IsNaN(value) || float.IsInfinity(value))
                throw new Exception(where + " must be a finite number");
        }

        private static void SetMeshAttributes(BridgeRequest request, BridgeResponse response)
        {
            Mesh mesh = LoadMeshAsset(request);
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (!mesh.isReadable) throw new Exception(MeshNotReadableError(meshPath));
            if (request.include_geometry) throw new Exception("set_mesh_attributes does not accept include_geometry; use get_mesh");
            if (request.translate != null && request.translate.Length > 0) throw new Exception("set_mesh_attributes does not accept translate; use set_mesh");
            if (request.scale != null && request.scale.Length > 0) throw new Exception("set_mesh_attributes does not accept scale; use set_mesh");
            if (request.flip_winding) throw new Exception("set_mesh_attributes does not accept flip_winding; use set_mesh");
            if (request.recalculate_normals || request.recalculate_tangents)
                throw new Exception("set_mesh_attributes does not accept recalculate_*; use set_mesh or set_mesh_topology");
            if (request.vertices != null) throw new Exception("set_mesh_attributes does not accept vertices; use set_mesh_vertices");
            if (request.submeshes != null) throw new Exception("set_mesh_attributes does not accept submeshes; use set_mesh_topology or set_mesh_vertices");
            int vertexCount = mesh.vertexCount;
            if (vertexCount <= 0) throw new Exception("mesh has no vertices: " + meshPath);

            bool hasNormals = request.normals != null;
            bool hasTangents = request.tangents != null;
            bool hasUvs = request.uvs != null;
            bool hasColors = request.colors != null;
            int clearCount = request.clear_attributes == null ? 0 : request.clear_attributes.Length;
            if (!hasNormals && !hasTangents && !hasUvs && !hasColors && clearCount == 0)
                throw new Exception("set_mesh_attributes requires at least one of normals / tangents / uvs / colors / clear_attributes");

            Vector3[] newNormals = null;
            if (hasNormals)
            {
                if (request.normals.Length != vertexCount * 3)
                    throw new Exception("normals length must equal 3×vertex count (" + (vertexCount * 3) + "), got " + request.normals.Length);
                newNormals = new Vector3[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    float x = request.normals[i * 3];
                    float y = request.normals[i * 3 + 1];
                    float z = request.normals[i * 3 + 2];
                    RequireFinite(x, "normals[" + i + "]");
                    RequireFinite(y, "normals[" + i + "]");
                    RequireFinite(z, "normals[" + i + "]");
                    float mag = (float)Math.Sqrt(x * x + y * y + z * z);
                    if (mag < 1e-4f || Math.Abs(mag - 1f) > 1e-3f)
                        throw new Exception("normals[" + i + "] must be unit length (magnitude " + mag.ToString("0.######", System.Globalization.CultureInfo.InvariantCulture) + ")");
                    newNormals[i] = new Vector3(x / mag, y / mag, z / mag);
                }
            }

            Vector4[] newTangents = null;
            if (hasTangents)
            {
                if (request.tangents.Length != vertexCount * 4)
                    throw new Exception("tangents length must equal 4×vertex count (" + (vertexCount * 4) + "), got " + request.tangents.Length);
                newTangents = new Vector4[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    float x = request.tangents[i * 4];
                    float y = request.tangents[i * 4 + 1];
                    float z = request.tangents[i * 4 + 2];
                    float w = request.tangents[i * 4 + 3];
                    RequireFinite(x, "tangents[" + i + "]");
                    RequireFinite(y, "tangents[" + i + "]");
                    RequireFinite(z, "tangents[" + i + "]");
                    RequireFinite(w, "tangents[" + i + "].w");
                    float mag = (float)Math.Sqrt(x * x + y * y + z * z);
                    if (mag < 1e-4f || Math.Abs(mag - 1f) > 1e-3f)
                        throw new Exception("tangents[" + i + "] xyz must be unit length (magnitude " + mag.ToString("0.######", System.Globalization.CultureInfo.InvariantCulture) + ")");
                    if (Math.Abs(Math.Abs(w) - 1f) > 1e-3f)
                        throw new Exception("tangents[" + i + "].w must be 1 or -1");
                    newTangents[i] = new Vector4(x / mag, y / mag, z / mag, w > 0f ? 1f : -1f);
                }
            }

            Vector2[] newUvs = null;
            if (hasUvs)
            {
                if (request.uvs.Length != vertexCount * 2)
                    throw new Exception("uvs length must equal 2×vertex count (" + (vertexCount * 2) + "), got " + request.uvs.Length);
                newUvs = new Vector2[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    float u = request.uvs[i * 2];
                    float v = request.uvs[i * 2 + 1];
                    RequireFinite(u, "uvs[" + i + "]");
                    RequireFinite(v, "uvs[" + i + "]");
                    newUvs[i] = new Vector2(u, v);
                }
            }

            Color[] newColors = null;
            if (hasColors)
            {
                bool rgba = request.colors.Length == vertexCount * 4;
                bool rgb = request.colors.Length == vertexCount * 3;
                if (!rgba && !rgb)
                    throw new Exception("colors length must equal 3×vertex count (" + (vertexCount * 3) + ") or 4×vertex count (" + (vertexCount * 4) + "), got " + request.colors.Length);
                newColors = new Color[vertexCount];
                for (int i = 0; i < vertexCount; i++)
                {
                    int stride = rgba ? 4 : 3;
                    float r = request.colors[i * stride];
                    float g = request.colors[i * stride + 1];
                    float b = request.colors[i * stride + 2];
                    float a = rgba ? request.colors[i * stride + 3] : 1f;
                    RequireFinite(r, "colors[" + i + "]");
                    RequireFinite(g, "colors[" + i + "]");
                    RequireFinite(b, "colors[" + i + "]");
                    RequireFinite(a, "colors[" + i + "]");
                    if (r < 0f || r > 1f || g < 0f || g > 1f || b < 0f || b > 1f || a < 0f || a > 1f)
                        throw new Exception("colors[" + i + "] components must be between 0 and 1");
                    newColors[i] = new Color(r, g, b, a);
                }
            }

            var clear = new List<string>();
            if (request.clear_attributes != null)
            {
                var seen = new HashSet<string>();
                for (int i = 0; i < request.clear_attributes.Length; i++)
                {
                    string raw = (request.clear_attributes[i] ?? "").Trim().ToLowerInvariant();
                    string label;
                    if (raw == "normal") label = "normal";
                    else if (raw == "tangent") label = "tangent";
                    else if (raw == "uv0") label = "uv0";
                    else if (raw == "color") label = "color";
                    else throw new Exception("clear_attributes[" + i + "] must be normal / tangent / uv0 / color");
                    if (!seen.Add(label)) throw new Exception("clear_attributes contains duplicate: " + label);
                    if ((label == "normal" && hasNormals) || (label == "tangent" && hasTangents) ||
                        (label == "uv0" && hasUvs) || (label == "color" && hasColors))
                        throw new Exception("cannot clear and set the same mesh attribute: " + label);
                    clear.Add(label);
                }
            }

            if (clear.Contains("normal")) mesh.SetNormals(new List<Vector3>());
            if (clear.Contains("tangent")) mesh.SetTangents(new List<Vector4>());
            if (clear.Contains("uv0")) mesh.SetUVs(0, new List<Vector2>());
            if (clear.Contains("color")) mesh.SetColors(new List<Color>());
            if (newNormals != null) mesh.SetNormals(new List<Vector3>(newNormals));
            if (newTangents != null) mesh.SetTangents(new List<Vector4>(newTangents));
            if (newUvs != null) mesh.SetUVs(0, new List<Vector2>(newUvs));
            if (newColors != null) mesh.SetColors(new List<Color>(newColors));
            EditorUtility.SetDirty(mesh);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            FillMeshResponse(mesh, meshPath, false, response);

            var operations = new List<string>();
            if (hasNormals) operations.Add("normals");
            if (hasTangents) operations.Add("tangents");
            if (hasUvs) operations.Add("uvs");
            if (hasColors) operations.Add("colors");
            var parts = new List<string>();
            if (operations.Count > 0) parts.Add("写入 " + string.Join(" / ", operations.ToArray()));
            if (clear.Count > 0) parts.Add("清除 " + string.Join(" / ", clear.ToArray()));
            response.message = "已更新网格属性：" + string.Join("；", parts.ToArray()) + "。";
        }

        private static void ValidateSubmeshSpecs(BridgeSubmeshSpec[] specs, int vertexCount, out MeshTopology[] topologies, out int[][] indicesList, out string[] labels, out bool allTriangles)
        {
            if (specs == null || specs.Length == 0)
                throw new Exception("submeshes must be a non-empty array");
            if (specs.Length > MaxMeshTopologySubmeshes)
                throw new Exception("submeshes supports at most " + MaxMeshTopologySubmeshes + " entries");
            topologies = new MeshTopology[specs.Length];
            indicesList = new int[specs.Length][];
            labels = new string[specs.Length];
            int totalIndices = 0;
            allTriangles = true;
            for (int i = 0; i < specs.Length; i++)
            {
                BridgeSubmeshSpec spec = specs[i];
                if (spec == null) throw new Exception("submeshes[" + i + "] is null");
                MeshTopology? parsed = ParseMeshTopologyLabel(spec.topology);
                if (!parsed.HasValue)
                    throw new Exception("submeshes[" + i + "].topology must be triangles / quads / lines / line_strip / points");
                MeshTopology topology = parsed.Value;
                if (spec.indices == null || spec.indices.Length == 0)
                    throw new Exception("submeshes[" + i + "].indices must be a non-empty array");
                if (spec.indices.Length > MaxMeshTopologyIndices)
                    throw new Exception("submeshes[" + i + "].indices exceeds " + MaxMeshTopologyIndices + " entries");
                totalIndices += spec.indices.Length;
                if (totalIndices > MaxMeshTopologyIndices)
                    throw new Exception("total submesh indices exceeds " + MaxMeshTopologyIndices + " entries");
                int count = spec.indices.Length;
                if (topology == MeshTopology.Triangles && count % 3 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 3 for triangles");
                if (topology == MeshTopology.Quads && count % 4 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 4 for quads");
                if (topology == MeshTopology.Lines && count % 2 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 2 for lines");
                if (topology == MeshTopology.LineStrip && count < 2)
                    throw new Exception("submeshes[" + i + "].indices needs at least 2 indices for line_strip");
                for (int j = 0; j < count; j++)
                {
                    int index = spec.indices[j];
                    if (index < 0 || index >= vertexCount)
                        throw new Exception("submeshes[" + i + "].indices[" + j + "] out of range: " + index + " (vertex count " + vertexCount + ")");
                }
                topologies[i] = topology;
                indicesList[i] = (int[])spec.indices.Clone();
                labels[i] = MeshTopologyLabel(topology);
                if (topology != MeshTopology.Triangles) allTriangles = false;
            }
        }

        private static void SetMeshVertices(BridgeRequest request, BridgeResponse response)
        {
            Mesh mesh = LoadMeshAsset(request);
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (!mesh.isReadable) throw new Exception(MeshNotReadableError(meshPath));
            if (request.include_geometry) throw new Exception("set_mesh_vertices does not accept include_geometry; use get_mesh");
            if (request.translate != null && request.translate.Length > 0) throw new Exception("set_mesh_vertices does not accept translate; use set_mesh");
            if (request.scale != null && request.scale.Length > 0) throw new Exception("set_mesh_vertices does not accept scale; use set_mesh");
            if (request.flip_winding) throw new Exception("set_mesh_vertices does not accept flip_winding; use set_mesh");
            if (request.recalculate_normals || request.recalculate_tangents)
                throw new Exception("set_mesh_vertices does not accept recalculate_*; use set_mesh after replacing vertices");
            if (request.normals != null || request.tangents != null || request.uvs != null || request.colors != null || request.clear_attributes != null)
                throw new Exception("set_mesh_vertices does not accept vertex attributes; use set_mesh_attributes");

            if (request.vertices == null || request.vertices.Length == 0)
                throw new Exception("vertices must be a non-empty flat array of xyz triples");
            if (request.vertices.Length % 3 != 0)
                throw new Exception("vertices length must be divisible by 3");
            int newCount = request.vertices.Length / 3;
            if (newCount > MaxMeshVertices)
                throw new Exception("vertices supports at most " + MaxMeshVertices + " vertices (got " + newCount + ")");
            var newVertices = new Vector3[newCount];
            for (int i = 0; i < newCount; i++)
            {
                float x = request.vertices[i * 3];
                float y = request.vertices[i * 3 + 1];
                float z = request.vertices[i * 3 + 2];
                RequireFinite(x, "vertices[" + i + "]");
                RequireFinite(y, "vertices[" + i + "]");
                RequireFinite(z, "vertices[" + i + "]");
                newVertices[i] = new Vector3(x, y, z);
            }

            int oldCount = mesh.vertexCount;
            bool countChanged = newCount != oldCount;
            bool hasSubmeshes = request.submeshes != null;
            if (hasSubmeshes && request.submeshes.Length == 0)
                throw new Exception("submeshes must be a non-empty array when provided");
            if (countChanged && !hasSubmeshes)
                throw new Exception("changing vertex count (" + oldCount + " -> " + newCount + ") requires submeshes so indices are rebuilt against the new vertex list");
            MeshTopology[] topologies = null;
            int[][] indicesList = null;
            string[] labels = null;
            bool allTriangles = false;
            if (hasSubmeshes)
                ValidateSubmeshSpecs(request.submeshes, newCount, out topologies, out indicesList, out labels, out allTriangles);

            string[] oldAttributes = MeshAttributeLabels(mesh);
            if (countChanged)
            {
                mesh.Clear(false);
                mesh.SetVertices(new List<Vector3>(newVertices));
            }
            else
            {
                mesh.SetVertices(new List<Vector3>(newVertices));
            }
            if (hasSubmeshes)
            {
                mesh.subMeshCount = indicesList.Length;
                for (int i = 0; i < indicesList.Length; i++)
                    mesh.SetIndices(indicesList[i], topologies[i], i, false, 0);
            }
            mesh.RecalculateBounds();
            EditorUtility.SetDirty(mesh);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            FillMeshResponse(mesh, meshPath, false, response);
            response.dropped_attributes = countChanged ? oldAttributes : new string[0];

            string summary = "已替换网格顶点：" + oldCount + " -> " + newCount;
            if (countChanged && oldAttributes.Length > 0)
                summary += "（顶点数量变化，已丢弃旧属性：" + string.Join(", ", oldAttributes) + "）";
            if (hasSubmeshes)
            {
                summary += "，子网格 " + indicesList.Length + " 个（" + string.Join(", ", labels) + "）";
            }
            else
            {
                summary += "，保留原有子网格与属性";
            }
            response.message = summary + "。";
        }

        private static MeshTopology? ParseMeshTopologyLabel(string raw)
        {
            switch ((raw ?? "").Trim().ToLowerInvariant())
            {
                case "triangles": return MeshTopology.Triangles;
                case "quads": return MeshTopology.Quads;
                case "lines": return MeshTopology.Lines;
                case "line_strip": return MeshTopology.LineStrip;
                case "points": return MeshTopology.Points;
                default: return null;
            }
        }

        private static void SetMeshTopology(BridgeRequest request, BridgeResponse response)
        {
            Mesh mesh = LoadMeshAsset(request);
            string meshPath = NormalizeAssetPath(request.mesh_path);
            if (!mesh.isReadable) throw new Exception(MeshNotReadableError(meshPath));
            if (request.include_geometry) throw new Exception("set_mesh_topology does not accept include_geometry; use get_mesh");
            if (request.translate != null && request.translate.Length > 0) throw new Exception("set_mesh_topology does not accept translate; use set_mesh");
            if (request.scale != null && request.scale.Length > 0) throw new Exception("set_mesh_topology does not accept scale; use set_mesh");
            if (request.flip_winding) throw new Exception("set_mesh_topology does not accept flip_winding; use set_mesh");
            int vertexCount = mesh.vertexCount;
            if (vertexCount <= 0) throw new Exception("mesh has no vertices: " + meshPath);
            if (request.submeshes == null || request.submeshes.Length == 0)
                throw new Exception("submeshes must be a non-empty array");
            if (request.submeshes.Length > MaxMeshTopologySubmeshes)
                throw new Exception("submeshes supports at most " + MaxMeshTopologySubmeshes + " entries");

            var topologies = new MeshTopology[request.submeshes.Length];
            var indicesList = new int[request.submeshes.Length][];
            var labels = new string[request.submeshes.Length];
            int totalIndices = 0;
            bool allTriangles = true;
            for (int i = 0; i < request.submeshes.Length; i++)
            {
                BridgeSubmeshSpec spec = request.submeshes[i];
                if (spec == null) throw new Exception("submeshes[" + i + "] is null");
                MeshTopology? parsed = ParseMeshTopologyLabel(spec.topology);
                if (!parsed.HasValue)
                    throw new Exception("submeshes[" + i + "].topology must be triangles / quads / lines / line_strip / points");
                MeshTopology topology = parsed.Value;
                if (spec.indices == null || spec.indices.Length == 0)
                    throw new Exception("submeshes[" + i + "].indices must be a non-empty array");
                if (spec.indices.Length > MaxMeshTopologyIndices)
                    throw new Exception("submeshes[" + i + "].indices exceeds " + MaxMeshTopologyIndices + " entries");
                totalIndices += spec.indices.Length;
                if (totalIndices > MaxMeshTopologyIndices)
                    throw new Exception("total submesh indices exceeds " + MaxMeshTopologyIndices + " entries");
                int count = spec.indices.Length;
                if (topology == MeshTopology.Triangles && count % 3 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 3 for triangles");
                if (topology == MeshTopology.Quads && count % 4 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 4 for quads");
                if (topology == MeshTopology.Lines && count % 2 != 0)
                    throw new Exception("submeshes[" + i + "].indices must be divisible by 2 for lines");
                if (topology == MeshTopology.LineStrip && count < 2)
                    throw new Exception("submeshes[" + i + "].indices needs at least 2 indices for line_strip");
                for (int j = 0; j < count; j++)
                {
                    int index = spec.indices[j];
                    if (index < 0 || index >= vertexCount)
                        throw new Exception("submeshes[" + i + "].indices[" + j + "] out of range: " + index + " (vertex count " + vertexCount + ")");
                }
                topologies[i] = topology;
                indicesList[i] = (int[])spec.indices.Clone();
                labels[i] = MeshTopologyLabel(topology);
                if (topology != MeshTopology.Triangles) allTriangles = false;
            }

            bool recalcNormals = request.recalculate_normals;
            bool recalcTangents = request.recalculate_tangents;
            Vector3[] normals = mesh.normals;
            Vector2[] uvs = mesh.uv;
            bool hasNormals = normals != null && normals.Length == vertexCount;
            bool hasUvs = uvs != null && uvs.Length == vertexCount;
            if (recalcTangents && !allTriangles)
                throw new Exception("recalculate_tangents requires every submesh to use triangles topology");
            if (recalcTangents && !hasUvs)
                throw new Exception("recalculate_tangents requires UV0 on every vertex");
            if (recalcTangents && !hasNormals && !recalcNormals)
                throw new Exception("recalculate_tangents requires existing normals or recalculate_normals: true");

            mesh.subMeshCount = indicesList.Length;
            for (int i = 0; i < indicesList.Length; i++)
                mesh.SetIndices(indicesList[i], topologies[i], i, false, 0);
            if (recalcNormals) mesh.RecalculateNormals();
            if (recalcTangents) mesh.RecalculateTangents();
            mesh.RecalculateBounds();
            EditorUtility.SetDirty(mesh);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            FillMeshResponse(mesh, meshPath, false, response);

            var topologyCounts = new Dictionary<string, int>();
            for (int i = 0; i < labels.Length; i++)
            {
                int existing;
                topologyCounts.TryGetValue(labels[i], out existing);
                topologyCounts[labels[i]] = existing + 1;
            }
            string summary = string.Join(" ", topologyCounts.Select(pair => pair.Key + "×" + pair.Value).ToArray());
            var operations = new List<string>();
            if (recalcNormals) operations.Add("recalculate_normals");
            if (recalcTangents) operations.Add("recalculate_tangents");
            string suffix = operations.Count > 0 ? "；" + string.Join(", ", operations.ToArray()) : "";
            response.message = "已更新网格拓扑：" + indicesList.Length + " 个子网格 / " + totalIndices + " 索引（" + summary + "）" + suffix + "。";
        }

        private static bool IsCopyMeshSourceExtension(string path)
        {
            string lower = (path ?? "").ToLowerInvariant();
            return lower.EndsWith(".asset", StringComparison.Ordinal)
                || lower.EndsWith(".obj", StringComparison.Ordinal)
                || lower.EndsWith(".fbx", StringComparison.Ordinal)
                || lower.EndsWith(".glb", StringComparison.Ordinal)
                || lower.EndsWith(".gltf", StringComparison.Ordinal)
                || lower.EndsWith(".dae", StringComparison.Ordinal)
                || lower.EndsWith(".3ds", StringComparison.Ordinal)
                || lower.EndsWith(".dxf", StringComparison.Ordinal)
                || lower.EndsWith(".blend", StringComparison.Ordinal);
        }

        private static void CopyMeshToAsset(BridgeRequest request, BridgeResponse response)
        {
            string sourcePath = NormalizeAssetPath(request.source_path);
            string destPath = NormalizeAssetPath(request.asset_path);
            if (!IsCopyMeshSourceExtension(sourcePath))
                throw new Exception("source_path must be an Assets/ mesh .asset or supported model file (obj/fbx/glb/gltf/dae/3ds/dxf/blend): " + sourcePath);
            if (!destPath.EndsWith(".asset", StringComparison.OrdinalIgnoreCase))
                throw new Exception("asset_path must end with .asset");
            if (string.Equals(sourcePath, destPath, StringComparison.OrdinalIgnoreCase))
                throw new Exception("source_path and asset_path must be different");
            if (!File.Exists(Path.Combine(ProjectRoot(), sourcePath)))
                throw new Exception("source asset not found: " + sourcePath);

            AssetDatabase.ImportAsset(sourcePath, ImportAssetOptions.ForceUpdate);
            bool isModel = !sourcePath.EndsWith(".asset", StringComparison.OrdinalIgnoreCase);
            ModelImporter importer = isModel ? AssetImporter.GetAtPath(sourcePath) as ModelImporter : null;
            bool sourceWasReadable = false;
            bool changedImporter = false;
            response.source_path = sourcePath;
            response.importer_restored = false;

            Mesh existingDest = AssetDatabase.LoadAssetAtPath<Mesh>(destPath);
            if (existingDest != null && !request.overwrite)
                throw new Exception("destination already exists: " + destPath + " (pass overwrite: true to replace)");

            if (importer != null)
            {
                sourceWasReadable = importer.isReadable;
                if (!sourceWasReadable)
                {
                    importer.isReadable = true;
                    importer.SaveAndReimport();
                    changedImporter = true;
                    AssetDatabase.Refresh();
                }
            }

            try
            {
                var meshes = AssetDatabase.LoadAllAssetsAtPath(sourcePath)
                    .OfType<Mesh>()
                    .OrderBy(m => m.name, StringComparer.OrdinalIgnoreCase)
                    .ToList();
                response.mesh_count = meshes.Count;
                if (meshes.Count == 0)
                    throw new Exception("no Mesh found in source asset: " + sourcePath);

                Mesh sourceMesh = null;
                if (!string.IsNullOrEmpty(request.mesh_name))
                {
                    sourceMesh = meshes.FirstOrDefault(m => string.Equals(m.name, request.mesh_name, StringComparison.OrdinalIgnoreCase));
                    if (sourceMesh == null)
                    {
                        string available = string.Join(", ", meshes.Select(m => m.name).ToArray());
                        throw new Exception("mesh not found by name: " + request.mesh_name + " in " + sourcePath + " (available: " + available + ")");
                    }
                }
                else
                {
                    int index = request.mesh_index;
                    if (index < 0 || index >= meshes.Count)
                        throw new Exception("mesh_index out of range: " + index + " (source has " + meshes.Count + " meshes)");
                    sourceMesh = meshes[index];
                }
                response.mesh_name = sourceMesh.name;
                response.source_was_readable = sourceWasReadable;
                if (!sourceMesh.isReadable)
                    throw new Exception(MeshNotReadableError(sourcePath));

                Mesh copy = UnityEngine.Object.Instantiate(sourceMesh);
                copy.name = Path.GetFileNameWithoutExtension(destPath);
                if (!copy.isReadable)
                {
                    UnityEngine.Object.DestroyImmediate(copy);
                    throw new Exception("MESH_NOT_READABLE: copied mesh is not readable: " + sourcePath);
                }
                copy.RecalculateBounds();
                EnsureAssetFolder(Path.GetDirectoryName(destPath));
                Mesh saved;
                if (existingDest != null)
                {
                    EditorUtility.CopySerialized(copy, existingDest);
                    existingDest.name = copy.name;
                    EditorUtility.SetDirty(existingDest);
                    UnityEngine.Object.DestroyImmediate(copy);
                    AssetDatabase.SaveAssets();
                    saved = AssetDatabase.LoadAssetAtPath<Mesh>(destPath);
                }
                else
                {
                    AssetDatabase.CreateAsset(copy, destPath);
                    AssetDatabase.SaveAssets();
                    saved = AssetDatabase.LoadAssetAtPath<Mesh>(destPath);
                }
                AssetDatabase.Refresh();
                if (saved == null)
                    throw new Exception("failed to create mesh asset: " + destPath);
                if (!saved.isReadable)
                    throw new Exception("MESH_NOT_READABLE: copied mesh asset is not readable: " + destPath);
                FillMeshResponse(saved, destPath, false, response);
                response.mesh_name = sourceMesh.name;
                response.message = "已复制网格 " + sourceMesh.name + " -> " + destPath + "（" + saved.vertexCount + " 顶点，可读）。";
            }
            finally
            {
                if (changedImporter && importer != null)
                {
                    importer.isReadable = sourceWasReadable;
                    importer.SaveAndReimport();
                    AssetDatabase.Refresh();
                    response.importer_restored = true;
                }
            }
        }

        private static IEnumerable<KeyValuePair<GameObject, string>> WalkSceneObjectsForSync(Transform transform, string parentPath)
        {
            string path = string.IsNullOrEmpty(parentPath) ? transform.name : parentPath + "/" + transform.name;
            yield return new KeyValuePair<GameObject, string>(transform.gameObject, path);
            foreach (Transform child in transform)
            {
                foreach (var item in WalkSceneObjectsForSync(child, path))
                    yield return item;
            }
        }

        private static bool MeshReferenceMatches(Mesh mesh, string filterPath, Mesh filterMesh)
        {
            if (filterMesh == null) return true;
            if (mesh == filterMesh) return true;
            string path = AssetDatabase.GetAssetPath(mesh);
            return string.Equals(path, filterPath, StringComparison.OrdinalIgnoreCase);
        }

        private static void SyncMeshReferences(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            string scenePath = NormalizeAssetPath(request.scene_path);
            if (string.IsNullOrEmpty(scenePath) || !scenePath.EndsWith(".unity", StringComparison.OrdinalIgnoreCase))
                throw new Exception("scene_path must end with .unity");
            string filterPath = "";
            Mesh filterMesh = null;
            if (!string.IsNullOrEmpty(request.mesh_path))
            {
                filterPath = NormalizeAssetPath(request.mesh_path);
                if (!filterPath.EndsWith(".asset", StringComparison.OrdinalIgnoreCase))
                    throw new Exception("mesh_path must end with .asset");
                filterMesh = AssetDatabase.LoadAssetAtPath<Mesh>(filterPath);
                if (filterMesh == null)
                    throw new Exception("mesh not found: " + filterPath);
            }

            var targets = new List<KeyValuePair<GameObject, string>>();
            if (!string.IsNullOrEmpty(request.object_path))
            {
                GameObject target = FindByPath(scene, request.object_path);
                if (target == null)
                    throw new Exception("object not found: " + request.object_path);
                foreach (Transform t in target.GetComponentsInChildren<Transform>(true))
                {
                    string itemPath = t.name;
                    Transform ancestor = t.parent;
                    while (ancestor != null)
                    {
                        itemPath = ancestor.name + "/" + itemPath;
                        ancestor = ancestor.parent;
                    }
                    targets.Add(new KeyValuePair<GameObject, string>(t.gameObject, itemPath));
                }
            }
            else
            {
                foreach (GameObject root in scene.GetRootGameObjects())
                {
                    foreach (var item in WalkSceneObjectsForSync(root.transform, ""))
                        targets.Add(item);
                }
            }

            var refreshed = new HashSet<string>();
            int meshFilterCount = 0;
            int meshColliderCount = 0;
            int skinnedCount = 0;
            int unresolved = 0;

            foreach (var item in targets)
            {
                GameObject go = item.Key;
                string goPath = item.Value;
                bool touched = false;
                foreach (MeshFilter mf in go.GetComponents<MeshFilter>())
                {
                    Mesh shared = mf.sharedMesh;
                    if (shared == null) continue;
                    if (!MeshReferenceMatches(shared, filterPath, filterMesh)) continue;
                    string refPath = filterMesh != null ? filterPath : AssetDatabase.GetAssetPath(shared);
                    if (string.IsNullOrEmpty(refPath))
                    {
                        unresolved++;
                        continue;
                    }
                    Mesh fresh = filterMesh != null ? filterMesh : AssetDatabase.LoadAssetAtPath<Mesh>(refPath);
                    if (fresh == null)
                    {
                        unresolved++;
                        continue;
                    }
                    mf.sharedMesh = fresh;
                    EditorUtility.SetDirty(mf);
                    meshFilterCount++;
                    touched = true;
                }
                foreach (MeshCollider mc in go.GetComponents<MeshCollider>())
                {
                    Mesh shared = mc.sharedMesh;
                    if (shared == null) continue;
                    if (!MeshReferenceMatches(shared, filterPath, filterMesh)) continue;
                    string refPath = filterMesh != null ? filterPath : AssetDatabase.GetAssetPath(shared);
                    if (string.IsNullOrEmpty(refPath))
                    {
                        unresolved++;
                        continue;
                    }
                    Mesh fresh = filterMesh != null ? filterMesh : AssetDatabase.LoadAssetAtPath<Mesh>(refPath);
                    if (fresh == null)
                    {
                        unresolved++;
                        continue;
                    }
                    mc.sharedMesh = null;
                    mc.sharedMesh = fresh;
                    EditorUtility.SetDirty(mc);
                    meshColliderCount++;
                    touched = true;
                }
                foreach (SkinnedMeshRenderer smr in go.GetComponents<SkinnedMeshRenderer>())
                {
                    Mesh shared = smr.sharedMesh;
                    if (shared == null) continue;
                    if (!MeshReferenceMatches(shared, filterPath, filterMesh)) continue;
                    string refPath = filterMesh != null ? filterPath : AssetDatabase.GetAssetPath(shared);
                    if (string.IsNullOrEmpty(refPath))
                    {
                        unresolved++;
                        continue;
                    }
                    Mesh fresh = filterMesh != null ? filterMesh : AssetDatabase.LoadAssetAtPath<Mesh>(refPath);
                    if (fresh == null)
                    {
                        unresolved++;
                        continue;
                    }
                    smr.sharedMesh = fresh;
                    EditorUtility.SetDirty(smr);
                    skinnedCount++;
                    touched = true;
                }
                if (touched)
                {
                    EditorUtility.SetDirty(go);
                    refreshed.Add(goPath);
                }
            }

            bool didSave = false;
            if (request.save)
            {
                EditorSceneManager.MarkSceneDirty(scene);
                didSave = EditorSceneManager.SaveScene(scene, scenePath);
            }
            response.scene_path = scenePath;
            response.object_path = request.object_path ?? "";
            response.asset_path = filterPath;
            response.refreshed_paths = refreshed.OrderBy(p => p, StringComparer.OrdinalIgnoreCase).ToArray();
            response.mesh_filter_count = meshFilterCount;
            response.mesh_collider_count = meshColliderCount;
            response.skinned_mesh_renderer_count = skinnedCount;
            response.count = refreshed.Count;
            response.saved = didSave;
            response.unresolved_count = unresolved;
            response.message = "已刷新网格引用：" + refreshed.Count + " 个对象 / " + meshFilterCount + " MeshFilter / "
                + meshColliderCount + " MeshCollider / " + skinnedCount + " SkinnedMeshRenderer"
                + (unresolved > 0 ? "（跳过 " + unresolved + " 个无资产路径引用）" : "")
                + (request.save ? (didSave ? "，已保存场景。" : "，场景保存失败。") : "，未保存场景。");
        }

        private static string NormalizePrefabPath(string raw)
        {
            string prefabPath = NormalizeAssetPath(raw);
            if (Array.IndexOf(prefabPath.Split('/'), "..") >= 0)
                throw new Exception("prefab path cannot contain '..': " + raw);
            if (!prefabPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase))
                throw new Exception("prefab_path must end with .prefab: " + raw);
            if (AssetDatabase.LoadAssetAtPath<GameObject>(prefabPath) == null)
                throw new Exception("prefab not found: " + prefabPath);
            return prefabPath;
        }

        private static string NormalizeAnimationClipPath(string raw)
        {
            string clipPath = NormalizeAssetPath(raw);
            if (Array.IndexOf(clipPath.Split('/'), "..") >= 0)
                throw new Exception("animation clip path cannot contain '..': " + raw);
            if (!clipPath.EndsWith(".anim", StringComparison.OrdinalIgnoreCase))
                throw new Exception("animation_clip_path must end with .anim: " + raw);
            return clipPath;
        }

        private static string NormalizeAnimationBindingPath(string raw)
        {
            string p = (raw ?? "").Trim().Replace('\\', '/');
            if (p.Length == 0) return "";
            if (p.StartsWith("/", StringComparison.Ordinal) || p.EndsWith("/", StringComparison.Ordinal) || p.Contains("//"))
                throw new Exception("animation curve path cannot start/end with '/' or contain '//': " + raw);
            foreach (string part in p.Split('/'))
                if (part.Length == 0 || part == "." || part == "..")
                    throw new Exception("animation curve path contains an invalid segment: " + raw);
            return p;
        }

        private static string MapAnimationPropertyName(string propertyName)
        {
            string name = propertyName ?? "";
            if (name.StartsWith("m_LocalPosition.", StringComparison.Ordinal)) return "localPosition." + name.Substring("m_LocalPosition.".Length);
            if (name.StartsWith("m_LocalRotation.", StringComparison.Ordinal)) return "localRotation." + name.Substring("m_LocalRotation.".Length);
            if (name.StartsWith("m_LocalScale.", StringComparison.Ordinal)) return "localScale." + name.Substring("m_LocalScale.".Length);
            return name;
        }

        private static AnimationUtility.TangentMode AnimationTangentMode(string interpolation)
        {
            switch ((interpolation ?? "linear").Trim().ToLowerInvariant())
            {
                case "constant": return AnimationUtility.TangentMode.Constant;
                case "smooth": return AnimationUtility.TangentMode.ClampedAuto;
                default: return AnimationUtility.TangentMode.Linear;
            }
        }

        private static string AnimationKeyInterpolation(AnimationCurve curve, int index)
        {
            AnimationUtility.TangentMode left = AnimationUtility.GetKeyLeftTangentMode(curve, index);
            AnimationUtility.TangentMode right = AnimationUtility.GetKeyRightTangentMode(curve, index);
            if (left == AnimationUtility.TangentMode.Constant && right == AnimationUtility.TangentMode.Constant) return "constant";
            if (left == AnimationUtility.TangentMode.Linear && right == AnimationUtility.TangentMode.Linear) return "linear";
            return "smooth";
        }

        private static void FillAnimationClipResponse(AnimationClip clip, string clipPath, BridgeResponse response)
        {
            response.animation_clip_path = clipPath;
            response.animation_clip_name = clip.name;
            response.animation_length = clip.length;
            response.animation_frame_rate = clip.frameRate;
            response.animation_wrap_mode = clip.wrapMode.ToString();
            response.animation_loop = clip.wrapMode == WrapMode.Loop || clip.wrapMode == WrapMode.PingPong;
            EditorCurveBinding[] bindings = AnimationUtility.GetCurveBindings(clip);
            var rows = new List<BridgeAnimationCurveInfo>();
            foreach (EditorCurveBinding binding in bindings)
            {
                AnimationCurve curve = AnimationUtility.GetEditorCurve(clip, binding);
                if (curve == null) continue;
                Keyframe[] rawKeys = curve.keys ?? new Keyframe[0];
                var keyRows = new List<BridgeAnimationKeyframeInfo>();
                for (int i = 0; i < rawKeys.Length; i++)
                {
                    Keyframe key = rawKeys[i];
                    keyRows.Add(new BridgeAnimationKeyframeInfo
                    {
                        time = key.time,
                        value = key.value,
                        in_tangent = key.inTangent,
                        out_tangent = key.outTangent,
                        in_weight = key.inWeight,
                        out_weight = key.outWeight,
                        interpolation = AnimationKeyInterpolation(curve, i),
                    });
                }
                rows.Add(new BridgeAnimationCurveInfo
                {
                    path = binding.path ?? "",
                    property = MapAnimationPropertyName(binding.propertyName),
                    unity_property = binding.propertyName ?? "",
                    property_type = binding.type != null ? binding.type.Name : "",
                    type = "float",
                    key_count = rawKeys.Length,
                    keys = keyRows.ToArray(),
                });
            }
            rows.Sort((a, b) =>
            {
                int byPath = StringComparer.Ordinal.Compare(a.path ?? "", b.path ?? "");
                return byPath != 0 ? byPath : StringComparer.Ordinal.Compare(a.unity_property ?? "", b.unity_property ?? "");
            });
            response.animation_curves = rows.ToArray();
            response.animation_curve_count = rows.Count;
            response.animation_binding_count = rows.Count;
        }

        private static void GetAnimationClip(BridgeRequest request, BridgeResponse response)
        {
            string clipPath = NormalizeAnimationClipPath(request.animation_clip_path);
            AnimationClip clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath);
            if (clip == null) throw new Exception("animation clip not found: " + clipPath);
            FillAnimationClipResponse(clip, clipPath, response);
            response.saved = false;
            response.message = "已读取动画片段（" + response.animation_curve_count + " 条标量曲线，时长 "
                + response.animation_length.ToString("0.###", CultureInfo.InvariantCulture) + " 秒，只读未保存）。";
        }

        private static void SetAnimationClip(BridgeRequest request, BridgeResponse response)
        {
            string clipPath = NormalizeAnimationClipPath(request.animation_clip_path);
            int frameRate = request.frame_rate > 0 ? request.frame_rate : 30;
            if (frameRate < 1 || frameRate > MaxAnimationFrameRate)
                throw new Exception("frame_rate must be between 1 and " + MaxAnimationFrameRate);
            BridgeAnimationCurveSpec[] specs = request.curves ?? new BridgeAnimationCurveSpec[0];
            if (specs.Length == 0) throw new Exception("set_animation_clip requires at least one curve");
            if (specs.Length > MaxAnimationCurves)
                throw new Exception("set_animation_clip is limited to " + MaxAnimationCurves + " curves per call");
            var pendingBindings = new List<EditorCurveBinding>();
            var pendingCurves = new List<AnimationCurve>();
            var seenCurves = new HashSet<string>();
            int totalKeys = 0;
            for (int curveIndex = 0; curveIndex < specs.Length; curveIndex++)
            {
                BridgeAnimationCurveSpec spec = specs[curveIndex];
                if (spec == null) throw new Exception("curves[" + curveIndex + "] is null");
                string property = (spec.property ?? "").Trim();
                string prefix;
                string[] axes;
                bool isRotation = false;
                if (property == "localPosition") { prefix = "m_LocalPosition"; axes = new[] { "x", "y", "z" }; }
                else if (property == "localRotation") { prefix = "m_LocalRotation"; axes = new[] { "x", "y", "z", "w" }; isRotation = true; }
                else if (property == "localScale") { prefix = "m_LocalScale"; axes = new[] { "x", "y", "z" }; }
                else throw new Exception("curves[" + curveIndex + "].property must be localPosition / localRotation / localScale: " + (spec.property ?? ""));
                string path = NormalizeAnimationBindingPath(spec.path);
                string identity = path + "|" + property;
                if (!seenCurves.Add(identity))
                    throw new Exception("curves[" + curveIndex + "] duplicates path/property: " + (path.Length == 0 ? "(root)" : path) + " / " + property);
                BridgeAnimationKeyframeSpec[] keys = spec.keys ?? new BridgeAnimationKeyframeSpec[0];
                if (keys.Length == 0) throw new Exception("curves[" + curveIndex + "] requires at least one keyframe");
                if (keys.Length > MaxAnimationKeysPerCurve)
                    throw new Exception("curves[" + curveIndex + "] is limited to " + MaxAnimationKeysPerCurve + " keyframes");
                totalKeys += keys.Length;
                if (totalKeys > MaxAnimationTotalKeys)
                    throw new Exception("set_animation_clip is limited to " + MaxAnimationTotalKeys + " keyframes in total");
                var componentKeys = new Keyframe[axes.Length][];
                for (int c = 0; c < axes.Length; c++) componentKeys[c] = new Keyframe[keys.Length];
                string[] interpolations = new string[keys.Length];
                float previousTime = float.NegativeInfinity;
                for (int keyIndex = 0; keyIndex < keys.Length; keyIndex++)
                {
                    BridgeAnimationKeyframeSpec key = keys[keyIndex];
                    if (key == null) throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "] is null");
                    RequireFinite(key.time, "curves[" + curveIndex + "].keys[" + keyIndex + "].time");
                    if (key.time < 0f || key.time > MaxAnimationTime)
                        throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].time must be between 0 and " + MaxAnimationTime);
                    if (key.time <= previousTime)
                        throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].time must be strictly increasing");
                    previousTime = key.time;
                    float[] values = key.value ?? new float[0];
                    if (values.Length != axes.Length)
                        throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].value must have " + axes.Length + " numbers for " + property);
                    float[] copy = new float[axes.Length];
                    for (int c = 0; c < axes.Length; c++)
                    {
                        RequireFinite(values[c], "curves[" + curveIndex + "].keys[" + keyIndex + "].value[" + c + "]");
                        if (Mathf.Abs(values[c]) > 1e6f) throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].value[" + c + "] exceeds magnitude limit 1e6");
                        copy[c] = values[c];
                    }
                    if (isRotation)
                    {
                        double len = Math.Sqrt((double)copy[0] * copy[0] + (double)copy[1] * copy[1] + (double)copy[2] * copy[2] + (double)copy[3] * copy[3]);
                        if (len < 1e-4) throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].value quaternion cannot be zero (x,y,z,w)");
                        for (int c = 0; c < axes.Length; c++) copy[c] = (float)(copy[c] / len);
                    }
                    string interpolation = string.IsNullOrEmpty(key.interpolation) ? "linear" : key.interpolation.Trim().ToLowerInvariant();
                    if (interpolation != "linear" && interpolation != "constant" && interpolation != "smooth")
                        throw new Exception("curves[" + curveIndex + "].keys[" + keyIndex + "].interpolation must be linear / constant / smooth: " + key.interpolation);
                    interpolations[keyIndex] = interpolation;
                    for (int c = 0; c < axes.Length; c++)
                        componentKeys[c][keyIndex] = new Keyframe(key.time, copy[c], 0f, 0f);
                }
                int nextBindings = pendingBindings.Count + axes.Length;
                if (nextBindings > MaxAnimationBindings)
                    throw new Exception("set_animation_clip expands to more than " + MaxAnimationBindings + " scalar curves");
                for (int c = 0; c < axes.Length; c++)
                {
                    AnimationCurve scalar = new AnimationCurve(componentKeys[c]);
                    for (int keyIndex = 0; keyIndex < keys.Length; keyIndex++)
                    {
                        AnimationUtility.TangentMode mode = AnimationTangentMode(interpolations[keyIndex]);
                        AnimationUtility.SetKeyLeftTangentMode(scalar, keyIndex, mode);
                        AnimationUtility.SetKeyRightTangentMode(scalar, keyIndex, mode);
                    }
                    pendingCurves.Add(scalar);
                    pendingBindings.Add(EditorCurveBinding.FloatCurve(path, typeof(Transform), prefix + "." + axes[c]));
                }
            }
            bool created = false;
            bool existed = File.Exists(Path.Combine(ProjectRoot(), clipPath));
            AnimationClip clip;
            if (existed)
            {
                clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath);
                if (clip == null) throw new Exception("asset exists but is not an AnimationClip: " + clipPath);
                clip.ClearCurves();
            }
            else
            {
                EnsureAssetFolder(Path.GetDirectoryName(clipPath).Replace('\\', '/'));
                clip = new AnimationClip();
                AssetDatabase.CreateAsset(clip, clipPath);
                created = true;
            }
            clip.frameRate = frameRate;
            clip.wrapMode = request.loop ? WrapMode.Loop : WrapMode.ClampForever;
            for (int i = 0; i < pendingBindings.Count; i++)
                AnimationUtility.SetEditorCurve(clip, pendingBindings[i], pendingCurves[i]);
            EditorUtility.SetDirty(clip);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            AnimationClip savedClip = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath) ?? clip;
            FillAnimationClipResponse(savedClip, clipPath, response);
            response.animation_clip_created = created;
            response.applied_curve_count = specs.Length;
            response.keyframe_count = totalKeys;
            response.saved = true;
            response.message = "已" + (created ? "创建" : "替换") + "动画片段（" + specs.Length + " 组曲线 / "
                + pendingBindings.Count + " 条标量曲线 / " + totalKeys + " 关键帧）并保存。";
        }

        private static GameObject FindPrefabObject(GameObject root, string objectPath)
        {
            if (root == null || string.IsNullOrEmpty(objectPath)) return null;
            string[] parts = objectPath.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return null;
            if (parts[0] != root.name) return null;
            Transform current = root.transform;
            for (int i = 1; i < parts.Length; i++)
            {
                current = current.Find(parts[i]);
                if (current == null) return null;
            }
            return current == null ? null : current.gameObject;
        }

        private static GameObject RequirePrefabObject(GameObject root, string rawPath, int stepIndex)
        {
            string normalized = NormalizeObjectPath(rawPath);
            GameObject go = FindPrefabObject(root, normalized);
            if (go == null)
                throw new Exception("steps[" + stepIndex + "] object not found: " + (rawPath ?? "") + " (use the full prefab path including the root object name, as returned by get_prefab)");
            return go;
        }

        private static void AppendPrefabHierarchy(Transform transform, string parentPath, int depth, List<BridgePrefabObjectInfo> rows, List<BridgePrefabMaterialSlot> slots)
        {
            GameObject go = transform.gameObject;
            string path = string.IsNullOrEmpty(parentPath) ? transform.name : parentPath + "/" + transform.name;
            string[] components = go.GetComponents<Component>()
                .Where(c => c != null)
                .Select(c => c.GetType().Name)
                .ToArray();
            string nestedPrefab = "";
            try
            {
                if (PrefabUtility.IsAnyPrefabInstanceRoot(go))
                    nestedPrefab = PrefabUtility.GetPrefabAssetPathOfNearestInstanceRoot(go) ?? "";
            }
            catch { }
            Vector3 p = transform.localPosition;
            Vector3 e = transform.localEulerAngles;
            Vector3 s = transform.localScale;
            rows.Add(new BridgePrefabObjectInfo
            {
                path = path,
                name = transform.name,
                depth = depth,
                active = go.activeSelf,
                components = components,
                local_position = new[] { p.x, p.y, p.z },
                local_euler = new[] { e.x, e.y, e.z },
                local_scale = new[] { s.x, s.y, s.z },
                prefab = nestedPrefab,
            });
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer != null)
            {
                Material[] materials = renderer.sharedMaterials ?? new Material[0];
                string[] materialPaths = new string[materials.Length];
                for (int i = 0; i < materials.Length; i++)
                    materialPaths[i] = materials[i] == null ? "" : (AssetDatabase.GetAssetPath(materials[i]) ?? "");
                Mesh mesh = MeshOfRenderer(go, renderer);
                slots.Add(new BridgePrefabMaterialSlot
                {
                    object_path = path,
                    material_paths = materialPaths,
                    material_count = materialPaths.Length,
                    mesh_submesh_count = mesh == null ? 0 : mesh.subMeshCount,
                });
            }
            foreach (Transform child in transform)
                AppendPrefabHierarchy(child, path, depth + 1, rows, slots);
        }

        private static void FillPrefabResponse(GameObject root, string prefabPath, BridgeResponse response)
        {
            var rows = new List<BridgePrefabObjectInfo>();
            var slots = new List<BridgePrefabMaterialSlot>();
            AppendPrefabHierarchy(root.transform, "", 0, rows, slots);
            response.prefab_path = prefabPath;
            response.prefab_hierarchy = rows.ToArray();
            response.prefab_material_slots = slots.ToArray();
            response.prefab_object_count = rows.Count;
            Bounds bounds;
            if (TryGetObjectRendererBounds(root, out bounds))
            {
                response.prefab_bounds_center = new[] { bounds.center.x, bounds.center.y, bounds.center.z };
                response.prefab_bounds_size = new[] { bounds.size.x, bounds.size.y, bounds.size.z };
            }
            else
            {
                response.prefab_bounds_center = new float[0];
                response.prefab_bounds_size = new float[0];
            }
        }

        private static void GetPrefab(BridgeRequest request, BridgeResponse response)
        {
            string prefabPath = NormalizePrefabPath(request.prefab_path);
            GameObject root = PrefabUtility.LoadPrefabContents(prefabPath);
            if (root == null) throw new Exception("failed to load prefab contents: " + prefabPath);
            try
            {
                FillPrefabResponse(root, prefabPath, response);
                response.saved = false;
                response.message = "已读取预制体（" + response.prefab_object_count + " 个对象，" + response.prefab_material_slots.Length + " 个材质槽对象，只读未保存）。";
            }
            finally
            {
                PrefabUtility.UnloadPrefabContents(root);
            }
        }

        private static void EditPrefab(BridgeRequest request, BridgeResponse response)
        {
            string prefabPath = NormalizePrefabPath(request.prefab_path);
            BridgePrefabStep[] steps = request.steps ?? new BridgePrefabStep[0];
            if (steps.Length == 0) throw new Exception("edit_prefab requires at least one step");
            if (steps.Length > 100) throw new Exception("edit_prefab is limited to 100 steps per call");
            GameObject root = PrefabUtility.LoadPrefabContents(prefabPath);
            if (root == null) throw new Exception("failed to load prefab contents: " + prefabPath);
            var modified = new List<string>();
            try
            {
                for (int i = 0; i < steps.Length; i++)
                    modified.Add(ApplyPrefabStep(root, steps[i], i));
                GameObject savedAsset = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
                if (savedAsset == null) throw new Exception("failed to save prefab: " + prefabPath);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
                FillPrefabResponse(root, prefabPath, response);
                response.applied_count = steps.Length;
                response.modified_paths = modified.ToArray();
                response.saved = true;
                response.message = "已批处理编辑预制体（" + steps.Length + " 步）并保存。";
            }
            finally
            {
                PrefabUtility.UnloadPrefabContents(root);
            }
        }

        private static string ApplyPrefabStep(GameObject root, BridgePrefabStep step, int index)
        {
            if (step == null) throw new Exception("steps[" + index + "] is null");
            string op = (step.op ?? "").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(op)) throw new Exception("steps[" + index + "].op is required");
            switch (op)
            {
                case "add_object":
                    return AddPrefabObject(root, step, index);
                case "delete_object":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        if (go == root) throw new Exception("steps[" + index + "] cannot delete the prefab root object");
                        string path = PathOf(go.transform);
                        UnityEngine.Object.DestroyImmediate(go);
                        return path;
                    }
                case "rename_object":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        string newName = (step.new_name ?? "").Trim();
                        if (string.IsNullOrEmpty(newName)) throw new Exception("steps[" + index + "].new_name must not be empty");
                        if (newName.IndexOf('/') >= 0 || newName == "." || newName == "..")
                            throw new Exception("steps[" + index + "].new_name is invalid: " + step.new_name);
                        if (go.transform.parent != null)
                        {
                            Transform clash = go.transform.parent.Find(newName);
                            if (clash != null && clash != go.transform)
                                throw new Exception("steps[" + index + "] target object path already exists: " + PathOf(go.transform.parent) + "/" + newName);
                        }
                        go.name = newName;
                        EditorUtility.SetDirty(go);
                        return PathOf(go.transform);
                    }
                case "set_transform":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        if (step.position == null && step.rotation == null && step.scale == null && !step.set_active)
                            throw new Exception("steps[" + index + "] set_transform requires position, rotation, scale or active");
                        if (step.position != null) go.transform.localPosition = ToVector3(step.position, go.transform.localPosition);
                        if (step.rotation != null) go.transform.localEulerAngles = ToVector3(step.rotation, go.transform.localEulerAngles);
                        if (step.scale != null) go.transform.localScale = ToVector3(step.scale, go.transform.localScale);
                        if (step.set_active) go.SetActive(step.active);
                        EditorUtility.SetDirty(go);
                        return PathOf(go.transform);
                    }
                case "set_parent":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        if (go == root) throw new Exception("steps[" + index + "] cannot reparent the prefab root object");
                        Transform target = root.transform;
                        string rawParent = (step.parent ?? "").Trim();
                        if (rawParent.Length > 0)
                        {
                            GameObject parentGo = RequirePrefabObject(root, rawParent, index);
                            target = parentGo.transform;
                        }
                        for (Transform cursor = target; cursor != null; cursor = cursor.parent)
                        {
                            if (cursor == go.transform)
                                throw new Exception("steps[" + index + "] cannot parent an object to itself or its descendant");
                        }
                        go.transform.SetParent(target, false);
                        EditorUtility.SetDirty(go);
                        return PathOf(go.transform);
                    }
                case "set_component":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        int componentIndex;
                        int componentCount;
                        Component component = ResolveComponentOnObject(go, step.object_path ?? "", step.component_type, step.has_component_index, step.component_index, out componentIndex, out componentCount);
                        BridgePropertySpec[] specs = step.properties ?? new BridgePropertySpec[0];
                        if (specs.Length == 0) throw new Exception("steps[" + index + "].properties must contain at least one property");
                        ApplyComponentProperties(component, specs, default(Scene), root);
                        EditorUtility.SetDirty(component);
                        return PathOf(go.transform);
                    }
                case "add_component":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        Type type = ResolveComponentType(step.component_type);
                        Component component;
                        try
                        {
                            component = go.AddComponent(type);
                        }
                        catch (Exception ex)
                        {
                            throw new Exception("steps[" + index + "] failed to add component " + type.Name + ": " + ex.Message);
                        }
                        if (component == null)
                            throw new Exception("steps[" + index + "] failed to add component " + type.Name + " (the type may disallow multiple instances or cannot be added)");
                        BridgePropertySpec[] specs = step.properties ?? new BridgePropertySpec[0];
                        if (specs.Length > 0) ApplyComponentProperties(component, specs, default(Scene), root);
                        EditorUtility.SetDirty(go);
                        return PathOf(go.transform);
                    }
                case "remove_component":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        int componentIndex;
                        int componentCount;
                        Component component = ResolveComponentOnObject(go, step.object_path ?? "", step.component_type, step.has_component_index, step.component_index, out componentIndex, out componentCount);
                        Type type = component.GetType();
                        if (type == typeof(Transform) || type == typeof(RectTransform))
                            throw new Exception("steps[" + index + "] Transform cannot be removed");
                        UnityEngine.Object.DestroyImmediate(component);
                        EditorUtility.SetDirty(go);
                        return PathOf(go.transform);
                    }
                case "assign_material":
                    {
                        GameObject go = RequirePrefabObject(root, step.object_path, index);
                        string[] normalized;
                        int submeshCount;
                        ApplyRendererMaterialAssignment(go, step.material_path, step.material_paths, out normalized, out submeshCount);
                        return PathOf(go.transform);
                    }
                default:
                    throw new Exception("steps[" + index + "].op is unsupported: " + step.op + " (use add_object / delete_object / rename_object / set_transform / set_parent / add_component / set_component / remove_component / assign_material)");
            }
        }

        private static string AddPrefabObject(GameObject root, BridgePrefabStep step, int index)
        {
            string name = (step.name ?? "").Trim();
            if (string.IsNullOrEmpty(name)) throw new Exception("steps[" + index + "].name must not be empty");
            if (name.IndexOf('/') >= 0 || name == "." || name == "..")
                throw new Exception("steps[" + index + "].name is invalid: " + step.name);
            Transform parent = root.transform;
            string rawParent = (step.parent ?? "").Trim();
            if (rawParent.Length > 0)
            {
                GameObject parentGo = RequirePrefabObject(root, rawParent, index);
                parent = parentGo.transform;
            }
            string targetPath = PathOf(parent) + "/" + name;
            if (parent.Find(name) != null)
                throw new Exception("steps[" + index + "] target object path already exists: " + targetPath);
            PrimitiveType? primitive = ParsePrimitive(step.primitive);
            GameObject go = primitive.HasValue ? GameObject.CreatePrimitive(primitive.Value) : new GameObject();
            go.name = name;
            go.transform.SetParent(parent, false);
            go.transform.localPosition = ToVector3(step.position, Vector3.zero);
            go.transform.localEulerAngles = ToVector3(step.rotation, Vector3.zero);
            go.transform.localScale = ToVector3(step.scale, Vector3.one);
            if (step.add_collider && go.GetComponent<Collider>() == null) go.AddComponent<BoxCollider>();
            if (!string.IsNullOrEmpty(step.material_path))
            {
                string[] normalized;
                int submeshCount;
                ApplyRendererMaterialAssignment(go, step.material_path, null, out normalized, out submeshCount);
            }
            EditorUtility.SetDirty(go);
            return PathOf(go.transform);
        }

        private static void ApplyRendererMaterialAssignment(GameObject go, string materialPath, string[] materialPaths, out string[] normalized, out int meshSubmeshCount)
        {
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer == null) throw new Exception("object has no Renderer; cannot assign material");
            bool hasMulti = materialPaths != null;
            bool hasSingle = !string.IsNullOrEmpty(materialPath);
            if (hasMulti && hasSingle)
                throw new Exception("assign_material accepts either material_path or material_paths, not both");
            if (!hasMulti && !hasSingle)
                throw new Exception("assign_material requires material_path or material_paths");
            Mesh mesh = MeshOfRenderer(go, renderer);
            meshSubmeshCount = mesh == null ? 0 : mesh.subMeshCount;
            if (hasMulti)
            {
                if (materialPaths.Length == 0)
                    throw new Exception("material_paths must not be empty");
                if (mesh == null)
                    throw new Exception("material_paths requires a MeshFilter or SkinnedMeshRenderer with a mesh");
                if (materialPaths.Length != mesh.subMeshCount)
                    throw new Exception("material_paths count (" + materialPaths.Length + ") must equal mesh submesh count (" + mesh.subMeshCount + ")");
                Material[] materials = new Material[materialPaths.Length];
                normalized = new string[materialPaths.Length];
                for (int i = 0; i < materialPaths.Length; i++)
                {
                    string path = NormalizeMaterialPath(materialPaths[i]);
                    Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
                    if (material == null) throw new Exception("material not found: " + path);
                    materials[i] = material;
                    normalized[i] = path;
                }
                renderer.sharedMaterials = materials;
            }
            else
            {
                string path = NormalizeMaterialPath(materialPath);
                Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
                if (material == null) throw new Exception("material not found: " + path);
                renderer.sharedMaterial = material;
                normalized = new string[] { path };
            }
            EditorUtility.SetDirty(renderer);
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

        private static Mesh MeshOfRenderer(GameObject go, Renderer renderer)
        {
            MeshFilter meshFilter = go.GetComponent<MeshFilter>();
            if (meshFilter != null && meshFilter.sharedMesh != null) return meshFilter.sharedMesh;
            SkinnedMeshRenderer skinned = renderer as SkinnedMeshRenderer;
            if (skinned != null && skinned.sharedMesh != null) return skinned.sharedMesh;
            return null;
        }

        private static string NormalizeMaterialPath(string raw)
        {
            string materialPath = NormalizeAssetPath(raw);
            if (Array.IndexOf(materialPath.Split('/'), "..") >= 0)
                throw new Exception("material path cannot contain '..': " + raw);
            if (!materialPath.EndsWith(".mat", StringComparison.OrdinalIgnoreCase))
                throw new Exception("material path must end with .mat: " + raw);
            return materialPath;
        }

        private static void GetRendererMaterials(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer == null) throw new Exception("object has no Renderer; cannot read materials");
            Material[] materials = renderer.sharedMaterials ?? new Material[0];
            string[] paths = new string[materials.Length];
            for (int i = 0; i < materials.Length; i++)
                paths[i] = materials[i] == null ? "" : AssetDatabase.GetAssetPath(materials[i]);
            Mesh mesh = MeshOfRenderer(go, renderer);
            response.scene_path = scene.path ?? "";
            response.object_path = request.object_path;
            response.material_paths = paths;
            response.material_count = paths.Length;
            response.mesh_submesh_count = mesh == null ? 0 : mesh.subMeshCount;
            response.message = "已读取对象的 " + paths.Length + " 个材质槽。";
        }

        private static void AssignMaterial(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            GameObject go = FindByPath(scene, request.object_path);
            if (go == null) throw new Exception("object not found: " + request.object_path);
            string[] normalized;
            int meshSubmeshCount;
            bool hasMulti = request.material_paths != null;
            ApplyRendererMaterialAssignment(go, request.material_path, request.material_paths, out normalized, out meshSubmeshCount);
            response.scene_path = scene.path ?? "";
            response.object_path = request.object_path;
            response.mesh_submesh_count = meshSubmeshCount;
            response.material_paths = normalized;
            response.material_count = normalized.Length;
            response.asset_path = normalized.Length == 1 ? normalized[0] : "";
            response.message = hasMulti ? "已给对象赋 " + normalized.Length + " 个材质槽。" : "已给对象赋材质。";
            if (request.save) EditorSceneManager.SaveScene(scene);
            AssetDatabase.Refresh();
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

        private static bool HasPreviewArray(float[] values)
        {
            return values != null && values.Length > 0;
        }

        private static Vector3 ParsePreviewVector(float[] values, string name, bool requireNonZero)
        {
            if (values == null || values.Length != 3) throw new Exception(name + " needs 3 numbers");
            for (int i = 0; i < 3; i++) RequireFinite(values[i], name);
            var v = new Vector3(values[0], values[1], values[2]);
            if (requireNonZero && v.sqrMagnitude < 1e-12f) throw new Exception(name + " must not be zero");
            return v;
        }

        private static Color ParsePreviewColor(float[] c, string name, Color fallback)
        {
            if (c == null || c.Length == 0) return fallback;
            if (c.Length != 3 && c.Length != 4) throw new Exception(name + " needs 3 or 4 numbers");
            for (int i = 0; i < c.Length; i++)
            {
                if (float.IsNaN(c[i]) || float.IsInfinity(c[i]) || c[i] < 0f || c[i] > 1f)
                    throw new Exception(name + " values must be finite and between 0 and 1");
            }
            return new Color(c[0], c[1], c[2], c.Length == 4 ? c[3] : 1f);
        }

        private static Color ParsePreviewBackground(BridgeRequest request)
        {
            return ParsePreviewColor(request.background_color, "background_color", new Color(0.10f, 0.12f, 0.16f, 1f));
        }

        private static PreviewSettings ParsePreviewSettings(BridgeRequest request)
        {
            var settings = new PreviewSettings();
            bool hasPosition = HasPreviewArray(request.camera_position);
            bool hasTarget = HasPreviewArray(request.camera_target);
            if (hasPosition != hasTarget)
                throw new Exception("camera_position and camera_target must be provided together");
            if (hasPosition)
            {
                settings.cameraPosition = ParsePreviewVector(request.camera_position, "camera_position", false);
                settings.cameraTarget = ParsePreviewVector(request.camera_target, "camera_target", false);
                if ((settings.cameraTarget - settings.cameraPosition).sqrMagnitude < 1e-10f)
                    throw new Exception("camera_position and camera_target must differ");
                settings.hasCameraPosition = true;
            }
            if (HasPreviewArray(request.camera_up))
            {
                if (!settings.hasCameraPosition)
                    throw new Exception("camera_up requires camera_position and camera_target");
                Vector3 up = ParsePreviewVector(request.camera_up, "camera_up", true).normalized;
                Vector3 view = (settings.cameraTarget - settings.cameraPosition).normalized;
                if (Mathf.Abs(Vector3.Dot(up, view)) > 0.999f)
                    throw new Exception("camera_up must not be parallel to the view direction");
                settings.cameraUp = up;
                settings.hasCameraUp = true;
            }
            if (request.camera_fov != 0f)
            {
                RequireFinite(request.camera_fov, "camera_fov");
                if (request.camera_fov < MinPreviewFov || request.camera_fov > MaxPreviewFov)
                    throw new Exception("camera_fov must be between " + MinPreviewFov + " and " + MaxPreviewFov);
                settings.cameraFov = request.camera_fov;
                settings.hasCameraFov = true;
            }
            settings.orthographic = request.camera_orthographic;
            if (settings.orthographic && settings.hasCameraFov)
                throw new Exception("camera_fov cannot be used with camera_orthographic=true");
            if (request.camera_orthographic_size != 0f)
            {
                RequireFinite(request.camera_orthographic_size, "camera_orthographic_size");
                if (request.camera_orthographic_size < MinPreviewOrthoSize || request.camera_orthographic_size > MaxPreviewOrthoSize)
                    throw new Exception("camera_orthographic_size must be between " + MinPreviewOrthoSize + " and " + MaxPreviewOrthoSize);
                if (!settings.orthographic)
                    throw new Exception("camera_orthographic_size requires camera_orthographic=true");
                settings.orthoSize = request.camera_orthographic_size;
                settings.hasOrthoSize = true;
            }
            if (HasPreviewArray(request.light_direction))
            {
                settings.lightDirection = ParsePreviewVector(request.light_direction, "light_direction", true).normalized;
                settings.hasLightDirection = true;
            }
            if (HasPreviewArray(request.light_color))
            {
                settings.lightColor = ParsePreviewColor(request.light_color, "light_color", Color.white);
                settings.hasLightColor = true;
            }
            if (request.light_intensity != 0f)
            {
                RequireFinite(request.light_intensity, "light_intensity");
                if (request.light_intensity < MinPreviewLightIntensity || request.light_intensity > MaxPreviewLightIntensity)
                    throw new Exception("light_intensity must be between " + MinPreviewLightIntensity + " and " + MaxPreviewLightIntensity);
                settings.lightIntensity = request.light_intensity;
                settings.hasLightIntensity = true;
            }
            if (HasPreviewArray(request.ambient_color))
            {
                settings.ambientColor = ParsePreviewColor(request.ambient_color, "ambient_color", Color.black);
                settings.hasAmbientColor = true;
            }
            settings.transparentBackground = request.transparent_background;
            return settings;
        }

        private static void ValidatePreviewSize(int width, int height)
        {
            if (width < MinPreviewSize || width > MaxPreviewSize || height < MinPreviewSize || height > MaxPreviewSize)
                throw new Exception("preview width/height must be between " + MinPreviewSize + " and " + MaxPreviewSize);
        }

        private static Bounds NormalizePreviewBounds(Bounds bounds)
        {
            if (bounds.size.sqrMagnitude < 1e-8f) return new Bounds(bounds.center, Vector3.one * 0.1f);
            return bounds;
        }

        private static float ComputePreviewOrthoSize(Camera cam, Bounds bounds, int width, int height)
        {
            bounds = NormalizePreviewBounds(bounds);
            float aspect = (float)Mathf.Max(1, width) / Mathf.Max(1, height);
            Vector3 min = bounds.min, max = bounds.max;
            float minX = float.MaxValue, maxX = float.MinValue, minY = float.MaxValue, maxY = float.MinValue;
            for (int corner = 0; corner < 8; corner++)
            {
                var point = new Vector3(
                    (corner & 1) == 0 ? min.x : max.x,
                    (corner & 2) == 0 ? min.y : max.y,
                    (corner & 4) == 0 ? min.z : max.z);
                Vector3 local = cam.transform.InverseTransformPoint(point);
                minX = Mathf.Min(minX, local.x);
                maxX = Mathf.Max(maxX, local.x);
                minY = Mathf.Min(minY, local.y);
                maxY = Mathf.Max(maxY, local.y);
            }
            float halfW = Mathf.Max(Mathf.Abs(minX), Mathf.Abs(maxX));
            float halfH = Mathf.Max(Mathf.Abs(minY), Mathf.Abs(maxY));
            return Mathf.Max(MinPreviewOrthoSize, Mathf.Max(halfH, halfW / aspect) * 1.12f);
        }

        private static void FramePreviewCamera(Camera cam, Bounds bounds, int width, int height, Vector3 direction, PreviewSettings settings)
        {
            bounds = NormalizePreviewBounds(bounds);
            Vector3 center = bounds.center;
            float radius = Mathf.Max(bounds.extents.magnitude, 0.05f);
            Vector3 dir = direction.sqrMagnitude > 1e-8f ? direction.normalized : new Vector3(0.65f, 0.45f, -1f).normalized;
            Vector3 up = Mathf.Abs(Vector3.Dot(dir, Vector3.up)) > 0.98f ? Vector3.forward : Vector3.up;
            cam.orthographic = settings.orthographic;
            if (settings.orthographic)
            {
                float orthoDistance = Mathf.Max(radius * 3f, 1f);
                cam.transform.position = center + dir * orthoDistance;
                cam.transform.LookAt(center, up);
                cam.orthographicSize = settings.hasOrthoSize ? settings.orthoSize : ComputePreviewOrthoSize(cam, bounds, width, height);
                cam.nearClipPlane = 0.01f;
                cam.farClipPlane = Mathf.Max(cam.nearClipPlane + 1f, orthoDistance + radius * 4f + 50f);
                return;
            }
            cam.fieldOfView = settings.hasCameraFov ? settings.cameraFov : 35f;
            float halfV = cam.fieldOfView * 0.5f * Mathf.Deg2Rad;
            float aspect = (float)Mathf.Max(1, width) / Mathf.Max(1, height);
            float halfH = Mathf.Atan(Mathf.Tan(halfV) * aspect);
            float minHalf = Mathf.Min(halfV, halfH);
            float distance = radius / Mathf.Sin(minHalf) * 1.12f;
            cam.transform.position = center + dir * distance;
            cam.transform.LookAt(center, up);
            cam.nearClipPlane = Mathf.Max(0.01f, distance - radius * 2f);
            cam.farClipPlane = Mathf.Max(cam.nearClipPlane + 1f, distance + radius * 4f + 50f);
        }

        private static void ApplyExplicitPreviewCamera(Camera cam, Bounds? bounds, int width, int height, PreviewSettings settings)
        {
            Vector3 viewDir = (settings.cameraTarget - settings.cameraPosition).normalized;
            Vector3 up = settings.hasCameraUp ? settings.cameraUp : Vector3.up;
            if (!settings.hasCameraUp && Mathf.Abs(Vector3.Dot(viewDir, up)) > 0.98f) up = Vector3.forward;
            cam.transform.position = settings.cameraPosition;
            cam.transform.rotation = Quaternion.LookRotation(viewDir, up);
            float radius = 0.5f;
            Bounds normalized = new Bounds(settings.cameraTarget, Vector3.one * 0.1f);
            bool hasBounds = false;
            if (bounds.HasValue)
            {
                normalized = NormalizePreviewBounds(bounds.Value);
                radius = Mathf.Max(normalized.extents.magnitude, 0.05f);
                hasBounds = true;
            }
            float distance = Vector3.Distance(settings.cameraPosition, settings.cameraTarget);
            cam.orthographic = settings.orthographic;
            if (settings.orthographic)
            {
                cam.orthographicSize = settings.hasOrthoSize ? settings.orthoSize : (hasBounds ? ComputePreviewOrthoSize(cam, normalized, width, height) : 5f);
                cam.nearClipPlane = 0.01f;
                cam.farClipPlane = Mathf.Max(cam.nearClipPlane + 1f, distance + radius * 4f + 50f);
            }
            else
            {
                cam.fieldOfView = settings.hasCameraFov ? settings.cameraFov : 35f;
                cam.nearClipPlane = Mathf.Max(0.01f, distance - radius * 2f);
                cam.farClipPlane = Mathf.Max(cam.nearClipPlane + 1f, distance + radius * 4f + 50f);
            }
        }

        private static void ApplySceneCameraOverrides(Camera cam, Scene scene, int width, int height, PreviewSettings settings)
        {
            if (settings.hasCameraFov) cam.fieldOfView = settings.cameraFov;
            if (settings.orthographic)
            {
                cam.orthographic = true;
                Bounds bounds;
                if (settings.hasOrthoSize) cam.orthographicSize = settings.orthoSize;
                else if (TryGetRendererBounds(scene, out bounds))
                    cam.orthographicSize = ComputePreviewOrthoSize(cam, NormalizePreviewBounds(bounds), width, height);
                else cam.orthographicSize = 5f;
            }
        }

        private static Material CreatePreviewFallbackMaterial(Color color, Texture2D texture, List<UnityEngine.Object> tempObjects)
        {
            Shader shader = null;
            if (texture != null)
            {
                shader = Shader.Find("Unlit/Texture");
                if (shader == null) shader = Shader.Find("Sprites/Default");
            }
            else
            {
                if (GraphicsSettings.currentRenderPipeline != null) shader = Shader.Find("Universal Render Pipeline/Lit");
                if (shader == null) shader = Shader.Find("Standard");
                if (shader == null) shader = Shader.Find("Sprites/Default");
                if (shader == null) shader = Shader.Find("Unlit/Color");
            }
            if (shader == null) throw new Exception("no usable shader found for preview material");
            var material = new Material(shader);
            tempObjects.Add(material);
            if (material.HasProperty("_Color")) material.SetColor("_Color", color);
            if (material.HasProperty("_BaseColor")) material.SetColor("_BaseColor", color);
            if (texture != null)
            {
                if (material.HasProperty("_MainTex")) material.SetTexture("_MainTex", texture);
                if (material.HasProperty("_BaseMap")) material.SetTexture("_BaseMap", texture);
            }
            return material;
        }

        private static GameObject AddPreviewLight(Scene scene, Vector3 direction, float intensity, Color color)
        {
            var go = new GameObject("GameHarnessPreviewLight");
            if (go.scene != scene) SceneManager.MoveGameObjectToScene(go, scene);
            var light = go.AddComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = intensity;
            light.color = color;
            light.shadows = LightShadows.None;
            light.transform.rotation = Quaternion.LookRotation(direction.normalized);
            return go;
        }

        private static bool TryGetRendererBounds(Scene scene, out Bounds bounds)
        {
            bool has = false;
            bounds = new Bounds(Vector3.zero, Vector3.zero);
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                foreach (Renderer renderer in root.GetComponentsInChildren<Renderer>(true))
                {
                    if (renderer == null || !renderer.enabled || !renderer.gameObject.activeInHierarchy) continue;
                    if (!has) { bounds = renderer.bounds; has = true; }
                    else bounds.Encapsulate(renderer.bounds);
                }
            }
            return has;
        }

        private static bool TryGetObjectRendererBounds(GameObject root, out Bounds bounds)
        {
            bool has = false;
            bounds = new Bounds(root.transform.position, Vector3.zero);
            foreach (Renderer renderer in root.GetComponentsInChildren<Renderer>(true))
            {
                if (renderer == null || !renderer.enabled) continue;
                Bounds local;
                MeshFilter filter = renderer.GetComponent<MeshFilter>();
                if (filter != null && filter.sharedMesh != null)
                {
                    local = filter.sharedMesh.bounds;
                }
                else if (renderer is SkinnedMeshRenderer && ((SkinnedMeshRenderer)renderer).sharedMesh != null)
                {
                    local = ((SkinnedMeshRenderer)renderer).sharedMesh.bounds;
                }
                else
                {
                    local = renderer.localBounds;
                }
                Matrix4x4 matrix = renderer.transform.localToWorldMatrix;
                Vector3 min = local.min, max = local.max;
                for (int corner = 0; corner < 8; corner++)
                {
                    var point = new Vector3((corner & 1) == 0 ? min.x : max.x, (corner & 2) == 0 ? min.y : max.y, (corner & 4) == 0 ? min.z : max.z);
                    Vector3 world = matrix.MultiplyPoint3x4(point);
                    if (!has) { bounds = new Bounds(world, Vector3.zero); has = true; }
                    else bounds.Encapsulate(world);
                }
            }
            return has;
        }

        private static byte[] RenderCameraToPng(Camera cam, int width, int height, Color? backgroundOverride, bool transparent)
        {
            var rt = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
            rt.antiAliasing = 1;
            if (!rt.Create()) throw new Exception("failed to create preview RenderTexture");
            RenderTexture previousActive = RenderTexture.active;
            RenderTexture previousTarget = cam.targetTexture;
            CameraClearFlags previousClear = cam.clearFlags;
            Color previousBackground = cam.backgroundColor;
            bool previousEnabled = cam.enabled;
            Texture2D tex = null;
            try
            {
                cam.targetTexture = rt;
                if (backgroundOverride.HasValue)
                {
                    cam.clearFlags = CameraClearFlags.SolidColor;
                    cam.backgroundColor = backgroundOverride.Value;
                }
                cam.enabled = true;
                cam.Render();
                RenderTexture.active = rt;
                tex = new Texture2D(width, height, transparent ? TextureFormat.RGBA32 : TextureFormat.RGB24, false);
                tex.ReadPixels(new Rect(0, 0, width, height), 0, 0, false);
                tex.Apply(false, false);
                return tex.EncodeToPNG();
            }
            finally
            {
                cam.targetTexture = previousTarget;
                cam.clearFlags = previousClear;
                cam.backgroundColor = previousBackground;
                cam.enabled = previousEnabled;
                RenderTexture.active = previousActive;
                if (tex != null) UnityEngine.Object.DestroyImmediate(tex);
                rt.Release();
                UnityEngine.Object.DestroyImmediate(rt);
            }
        }

        private static void CaptureScenePreview(BridgeRequest request, string outputPath, int width, int height, Color background, bool hasBackgroundOverride, PreviewSettings settings, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            AnimationClip animationClip = LoadPreviewAnimationClip(request);
            GameObject animationTarget = null;
            AnimationPoseBackup backup = ApplyScenePreviewAnimation(scene, request, animationClip, out animationTarget);
            try
            {
                CaptureScenePreviewInScene(request, scene, outputPath, width, height, background, hasBackgroundOverride, settings, response, animationClip, animationTarget);
            }
            finally
            {
                if (backup != null) backup.Restore();
            }
        }

        private static void CaptureScenePreviewInScene(BridgeRequest request, Scene scene, string outputPath, int width, int height, Color background, bool hasBackgroundOverride, PreviewSettings settings, BridgeResponse response, AnimationClip animationClip, GameObject animationTarget)
        {
            Camera cam = null;
            string cameraPath = "";
            if (!string.IsNullOrEmpty(request.object_path))
            {
                GameObject cameraObject = FindByPath(scene, request.object_path);
                if (cameraObject == null) throw new Exception("object not found: " + request.object_path);
                cam = cameraObject.GetComponent<Camera>();
                if (cam == null) throw new Exception("object has no Camera component: " + request.object_path);
                cameraPath = PathOf(cam.transform);
            }
            else
            {
                cam = Camera.main;
                if (cam == null)
                {
                    Camera[] cameras = UnityEngine.Object.FindObjectsByType<Camera>(FindObjectsSortMode.None);
                    foreach (Camera candidate in cameras)
                    {
                        if (candidate != null && candidate.scene == scene && candidate.cameraType == CameraType.Game && candidate.enabled)
                        {
                            cam = candidate;
                            break;
                        }
                    }
                    if (cam == null)
                    {
                        foreach (Camera candidate in cameras)
                        {
                            if (candidate != null && candidate.scene == scene) { cam = candidate; break; }
                        }
                    }
                }
                if (cam != null) cameraPath = PathOf(cam.transform);
            }

            bool cameraIsExisting = cam != null;
            Vector3 savedPosition = Vector3.zero;
            Quaternion savedRotation = Quaternion.identity;
            float savedFov = 60f, savedOrthoSize = 5f, savedNear = 0.3f, savedFar = 1000f;
            bool savedOrtho = false;
            if (cameraIsExisting)
            {
                savedPosition = cam.transform.position;
                savedRotation = cam.transform.rotation;
                savedFov = cam.fieldOfView;
                savedOrtho = cam.orthographic;
                savedOrthoSize = cam.orthographicSize;
                savedNear = cam.nearClipPlane;
                savedFar = cam.farClipPlane;
                if (settings.hasCameraPosition)
                {
                    Bounds sceneBounds;
                    Bounds? maybeBounds = TryGetRendererBounds(scene, out sceneBounds) ? (Bounds?)sceneBounds : null;
                    ApplyExplicitPreviewCamera(cam, maybeBounds, width, height, settings);
                }
                else
                {
                    ApplySceneCameraOverrides(cam, scene, width, height, settings);
                }
            }

            GameObject tempCamera = null;
            GameObject tempLight = null;
            if (cam == null)
            {
                Bounds bounds;
                if (!TryGetRendererBounds(scene, out bounds))
                    throw new Exception("scene has no enabled Camera and no Renderer to frame: " + (scene.path ?? ""));
                tempCamera = new GameObject("GameHarnessPreviewCamera");
                SceneManager.MoveGameObjectToScene(tempCamera, scene);
                cam = tempCamera.AddComponent<Camera>();
                cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = background;
                if (settings.hasCameraPosition) ApplyExplicitPreviewCamera(cam, bounds, width, height, settings);
                else FramePreviewCamera(cam, bounds, width, height, new Vector3(0.65f, 0.45f, -1f), settings);
            }
            var disabledLights = new List<Light>();
            if (settings.HasLightOverride)
            {
                foreach (GameObject root in scene.GetRootGameObjects())
                {
                    foreach (Light light in root.GetComponentsInChildren<Light>(true))
                    {
                        if (light != null && light.enabled && light.gameObject.activeInHierarchy)
                        {
                            light.enabled = false;
                            disabledLights.Add(light);
                        }
                    }
                }
                tempLight = AddPreviewLight(
                    scene,
                    settings.lightDirection,
                    settings.hasLightIntensity ? settings.lightIntensity : 1.4f,
                    settings.hasLightColor ? settings.lightColor : Color.white);
            }
            else
            {
                bool hasEnabledLight = false;
                foreach (GameObject root in scene.GetRootGameObjects())
                {
                    foreach (Light light in root.GetComponentsInChildren<Light>(true))
                    {
                        if (light != null && light.enabled && light.gameObject.activeInHierarchy) { hasEnabledLight = true; break; }
                    }
                    if (hasEnabledLight) break;
                }
                if (!hasEnabledLight)
                    tempLight = AddPreviewLight(scene, new Vector3(0.5f, -1f, 0.4f), 1.4f, Color.white);
            }
            AmbientMode previousAmbientMode = RenderSettings.ambientMode;
            Color previousAmbientLight = RenderSettings.ambientLight;
            bool ambientChanged = settings.hasAmbientColor;
            try
            {
                if (ambientChanged)
                {
                    RenderSettings.ambientMode = AmbientMode.Flat;
                    RenderSettings.ambientLight = settings.ambientColor;
                }
                Color? renderBackground = (hasBackgroundOverride || settings.transparentBackground) ? (Color?)background : null;
                byte[] png = RenderCameraToPng(cam, width, height, renderBackground, settings.transparentBackground);
                File.WriteAllBytes(outputPath, png);
                response.preview_kind = "scene";
                response.preview_asset_type = "scene";
                response.preview_width = width;
                response.preview_height = height;
                response.preview_bytes = png.Length;
                response.preview_transparent = settings.transparentBackground;
                response.scene_path = scene.path ?? "";
                if (!string.IsNullOrEmpty(cameraPath)) response.object_path = cameraPath;
                if (animationClip != null)
                {
                    response.preview_animation_applied = true;
                    response.preview_animation_clip_path = AssetDatabase.GetAssetPath(animationClip) ?? "";
                    response.preview_animation_object_path = PathOf(animationTarget.transform);
                    response.preview_animation_time = request.animation_time;
                    response.preview_animation_length = animationClip.length;
                }
            }
            finally
            {
                if (ambientChanged)
                {
                    RenderSettings.ambientMode = previousAmbientMode;
                    RenderSettings.ambientLight = previousAmbientLight;
                }
                foreach (Light light in disabledLights)
                    if (light != null) light.enabled = true;
                if (tempLight != null) UnityEngine.Object.DestroyImmediate(tempLight);
                if (cameraIsExisting && cam != null)
                {
                    cam.orthographic = savedOrtho;
                    cam.orthographicSize = savedOrthoSize;
                    cam.fieldOfView = savedFov;
                    cam.nearClipPlane = savedNear;
                    cam.farClipPlane = savedFar;
                    cam.transform.position = savedPosition;
                    cam.transform.rotation = savedRotation;
                }
                if (tempCamera != null) UnityEngine.Object.DestroyImmediate(tempCamera);
            }
        }

        private static void CaptureAssetPreview(BridgeRequest request, string outputPath, int width, int height, Color background, PreviewSettings settings, BridgeResponse response)
        {
            string assetPath = NormalizeAssetPath(request.asset_path);
            if (!assetPath.StartsWith("Assets/", StringComparison.Ordinal) || assetPath.Split('/').Contains(".."))
                throw new Exception("asset_path must be an Assets/ path without ..: " + request.asset_path);
            UnityEngine.Object asset = AssetDatabase.LoadAssetAtPath<UnityEngine.Object>(assetPath);
            if (asset == null) throw new Exception("asset not found: " + assetPath);

            Scene activeScene = SceneManager.GetActiveScene();
            var tempObjects = new List<UnityEngine.Object>();
            AmbientMode previousAmbientMode = RenderSettings.ambientMode;
            Color previousAmbientLight = RenderSettings.ambientLight;
            bool ambientChanged = settings.hasAmbientColor;
            try
            {
                string assetType = "texture";
                GameObject root = null;
                bool isTexture = false;
                if (asset is GameObject)
                {
                    GameObject prefab = (GameObject)asset;
                    assetType = assetPath.EndsWith(".prefab", StringComparison.OrdinalIgnoreCase) ? "prefab" : "model";
                    root = UnityEngine.Object.Instantiate(prefab) as GameObject;
                    if (root == null) throw new Exception("failed to instantiate asset preview: " + assetPath);
                    tempObjects.Add(root);
                    if (root.scene != activeScene) SceneManager.MoveGameObjectToScene(root, activeScene);
                    root.SetActive(true);
                }
                else if (asset is Mesh)
                {
                    assetType = "mesh";
                    root = new GameObject("PreviewMesh");
                    tempObjects.Add(root);
                    Mesh previewMesh = (Mesh)asset;
                    root.AddComponent<MeshFilter>().sharedMesh = previewMesh;
                    MeshRenderer renderer = root.AddComponent<MeshRenderer>();
                    Material previewMaterial = CreatePreviewFallbackMaterial(new Color(0.55f, 0.68f, 0.85f, 1f), null, tempObjects);
                    int submeshCount = Mathf.Max(1, previewMesh.subMeshCount);
                    var previewMaterials = new Material[submeshCount];
                    for (int i = 0; i < submeshCount; i++) previewMaterials[i] = previewMaterial;
                    renderer.sharedMaterials = previewMaterials;
                }
                else if (asset is Material)
                {
                    assetType = "material";
                    root = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                    tempObjects.Add(root);
                    var collider = root.GetComponent<Collider>();
                    if (collider != null) UnityEngine.Object.DestroyImmediate(collider);
                    root.GetComponent<Renderer>().sharedMaterial = (Material)asset;
                }
                else if (asset is Texture2D)
                {
                    assetType = "texture";
                    isTexture = true;
                    root = GameObject.CreatePrimitive(PrimitiveType.Quad);
                    tempObjects.Add(root);
                    var collider = root.GetComponent<Collider>();
                    if (collider != null) UnityEngine.Object.DestroyImmediate(collider);
                    Material previewMaterial = CreatePreviewFallbackMaterial(Color.white, (Texture2D)asset, tempObjects);
                    root.GetComponent<Renderer>().sharedMaterial = previewMaterial;
                }
                else
                {
                    throw new Exception("capture_preview supports prefab/model, mesh, material and texture assets; got " + asset.GetType().Name + ": " + assetPath);
                }
                if (root.scene != activeScene) SceneManager.MoveGameObjectToScene(root, activeScene);

                AnimationClip animationClip = null;
                GameObject animationTarget = null;
                if (request.has_animation_time)
                {
                    animationClip = LoadPreviewAnimationClip(request);
                    if (!(asset is GameObject))
                        throw new Exception("capture_preview animation sampling requires a prefab or model asset: " + assetPath);
                    animationTarget = ResolveAssetAnimationTarget(root, request.animation_object_path);
                    if (animationTarget == null)
                        throw new Exception("animation target object not found in asset: " + (request.animation_object_path ?? ""));
                    SampleTransformAnimation(animationTarget, animationClip, request.animation_time);
                }

                Bounds bounds;
                if (!TryGetObjectRendererBounds(root, out bounds))
                    throw new Exception("asset has no enabled Renderer to preview: " + assetPath);

                if (!isTexture)
                {
                    Vector3 lightDirection = settings.hasLightDirection ? settings.lightDirection : new Vector3(0.5f, -1f, 0.4f);
                    float keyIntensity = settings.hasLightIntensity ? settings.lightIntensity : 1.5f;
                    Color keyColor = settings.hasLightColor ? settings.lightColor : Color.white;
                    tempObjects.Add(AddPreviewLight(activeScene, lightDirection, keyIntensity, keyColor));
                    tempObjects.Add(AddPreviewLight(activeScene, new Vector3(-0.6f, -0.2f, -0.5f), 0.6f, new Color(0.8f, 0.86f, 1f, 1f)));
                }

                var cameraObject = new GameObject("GameHarnessPreviewCamera");
                tempObjects.Add(cameraObject);
                var cam = cameraObject.AddComponent<Camera>();
                cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = background;
                cam.allowMSAA = false;
                cam.allowHDR = false;
                if (settings.hasCameraPosition) ApplyExplicitPreviewCamera(cam, bounds, width, height, settings);
                else FramePreviewCamera(cam, bounds, width, height, isTexture ? new Vector3(0f, 0f, -1f) : new Vector3(0.65f, 0.45f, -1f), settings);
                if (ambientChanged)
                {
                    RenderSettings.ambientMode = AmbientMode.Flat;
                    RenderSettings.ambientLight = settings.ambientColor;
                }
                byte[] png = RenderCameraToPng(cam, width, height, background, settings.transparentBackground);
                File.WriteAllBytes(outputPath, png);
                response.preview_kind = "asset";
                response.preview_asset_type = assetType;
                response.preview_width = width;
                response.preview_height = height;
                response.preview_bytes = png.Length;
                response.preview_transparent = settings.transparentBackground;
                response.asset_path = assetPath;
                if (animationClip != null)
                {
                    response.preview_animation_applied = true;
                    response.preview_animation_clip_path = AssetDatabase.GetAssetPath(animationClip) ?? "";
                    response.preview_animation_object_path = PathOf(animationTarget.transform);
                    response.preview_animation_time = request.animation_time;
                    response.preview_animation_length = animationClip.length;
                }
            }
            finally
            {
                if (ambientChanged)
                {
                    RenderSettings.ambientMode = previousAmbientMode;
                    RenderSettings.ambientLight = previousAmbientLight;
                }
                foreach (UnityEngine.Object temp in tempObjects)
                    if (temp != null) UnityEngine.Object.DestroyImmediate(temp);
            }
        }

        private sealed class TransformPoseSnapshot
        {
            public Transform transform;
            public Vector3 localPosition;
            public Quaternion localRotation;
            public Vector3 localScale;
            public bool activeSelf;
        }

        private sealed class AnimationPoseBackup
        {
            public readonly List<TransformPoseSnapshot> items = new List<TransformPoseSnapshot>();

            public void Restore()
            {
                foreach (TransformPoseSnapshot item in items)
                {
                    if (item.transform == null) continue;
                    item.transform.localPosition = item.localPosition;
                    item.transform.localRotation = item.localRotation;
                    item.transform.localScale = item.localScale;
                    if (item.transform.gameObject.activeSelf != item.activeSelf)
                        item.transform.gameObject.SetActive(item.activeSelf);
                }
            }
        }

        private static AnimationClip LoadPreviewAnimationClip(BridgeRequest request)
        {
            string rawClip = (request.animation_clip_path ?? "").Trim();
            bool hasClip = rawClip.Length > 0;
            if (!request.has_animation_time)
            {
                if (hasClip) throw new Exception("animation_time is required when animation_clip_path is set");
                if (!string.IsNullOrEmpty((request.animation_object_path ?? "").Trim()))
                    throw new Exception("animation_object_path requires animation_clip_path and animation_time");
                return null;
            }
            if (!hasClip) throw new Exception("animation_clip_path is required when animation_time is set");
            string clipPath = NormalizeAnimationClipPath(rawClip);
            AnimationClip clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath);
            if (clip == null) throw new Exception("animation clip not found: " + clipPath);
            RequireFinite(request.animation_time, "animation_time");
            if (request.animation_time < 0f || request.animation_time > MaxAnimationTime)
                throw new Exception("animation_time must be between 0 and " + MaxAnimationTime);
            if (request.animation_time > clip.length + 0.0001f)
                throw new Exception("animation_time " + request.animation_time.ToString("0.###", CultureInfo.InvariantCulture)
                    + " exceeds clip length " + clip.length.ToString("0.###", CultureInfo.InvariantCulture));
            return clip;
        }

        private static Transform FindRelativeTransform(Transform root, string relativePath)
        {
            if (root == null) return null;
            if (string.IsNullOrEmpty(relativePath)) return root;
            string[] parts = relativePath.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            Transform current = root;
            for (int i = 0; i < parts.Length; i++)
            {
                current = current.Find(parts[i]);
                if (current == null) return null;
            }
            return current;
        }

        private static int AxisIndex(char axis)
        {
            if (axis == 'x') return 0;
            if (axis == 'y') return 1;
            if (axis == 'z') return 2;
            if (axis == 'w') return 3;
            return -1;
        }

        private static void SampleTransformAnimation(GameObject target, AnimationClip clip, float time)
        {
            if (target == null || clip == null) return;
            EditorCurveBinding[] bindings = AnimationUtility.GetCurveBindings(clip);
            var positions = new Dictionary<Transform, Vector3>();
            var rotations = new Dictionary<Transform, Quaternion>();
            var scales = new Dictionary<Transform, Vector3>();
            foreach (EditorCurveBinding binding in bindings)
            {
                if (binding.type != typeof(Transform)) continue;
                string propertyName = binding.propertyName ?? "";
                int dot = propertyName.LastIndexOf('.');
                if (dot < 0) continue;
                string prefix = propertyName.Substring(0, dot);
                int axis = AxisIndex(propertyName[dot + 1]);
                if (axis < 0) continue;
                bool isPosition = prefix == "m_LocalPosition";
                bool isRotation = prefix == "m_LocalRotation";
                bool isScale = prefix == "m_LocalScale";
                if (!isPosition && !isRotation && !isScale) continue;
                Transform targetTransform = FindRelativeTransform(target.transform, binding.path);
                if (targetTransform == null) continue;
                AnimationCurve curve = AnimationUtility.GetEditorCurve(clip, binding);
                if (curve == null) continue;
                float value = curve.Evaluate(time);
                if (isPosition)
                {
                    Vector3 current;
                    if (!positions.TryGetValue(targetTransform, out current)) current = targetTransform.localPosition;
                    current[axis] = value;
                    positions[targetTransform] = current;
                }
                else if (isScale)
                {
                    Vector3 current;
                    if (!scales.TryGetValue(targetTransform, out current)) current = targetTransform.localScale;
                    current[axis] = value;
                    scales[targetTransform] = current;
                }
                else
                {
                    Quaternion current;
                    if (!rotations.TryGetValue(targetTransform, out current)) current = targetTransform.localRotation;
                    if (axis == 0) current.x = value;
                    else if (axis == 1) current.y = value;
                    else if (axis == 2) current.z = value;
                    else current.w = value;
                    rotations[targetTransform] = current;
                }
            }
            foreach (KeyValuePair<Transform, Vector3> pair in positions)
                if (pair.Key != null) pair.Key.localPosition = pair.Value;
            foreach (KeyValuePair<Transform, Vector3> pair in scales)
                if (pair.Key != null) pair.Key.localScale = pair.Value;
            foreach (KeyValuePair<Transform, Quaternion> pair in rotations)
            {
                if (pair.Key == null) continue;
                Quaternion q = pair.Value;
                double length = Math.Sqrt((double)q.x * q.x + (double)q.y * q.y + (double)q.z * q.z + (double)q.w * q.w);
                if (length > 1e-6) q = new Quaternion((float)(q.x / length), (float)(q.y / length), (float)(q.z / length), (float)(q.w / length));
                pair.Key.localRotation = q;
            }
        }

        private static AnimationPoseBackup ApplyScenePreviewAnimation(Scene scene, BridgeRequest request, AnimationClip clip, out GameObject target)
        {
            target = null;
            if (clip == null) return null;
            string targetPath = NormalizeObjectPath(request.animation_object_path ?? "");
            if (string.IsNullOrEmpty(targetPath))
                throw new Exception("animation_object_path is required for scene preview animation sampling");
            target = FindByPath(scene, targetPath);
            if (target == null)
                throw new Exception("animation target object not found: " + (request.animation_object_path ?? ""));
            var backup = new AnimationPoseBackup();
            foreach (Transform t in target.GetComponentsInChildren<Transform>(true))
            {
                if (t == null) continue;
                backup.items.Add(new TransformPoseSnapshot
                {
                    transform = t,
                    localPosition = t.localPosition,
                    localRotation = t.localRotation,
                    localScale = t.localScale,
                    activeSelf = t.gameObject.activeSelf,
                });
            }
            SampleTransformAnimation(target, clip, request.animation_time);
            return backup;
        }

        private static GameObject ResolveAssetAnimationTarget(GameObject root, string rawPath)
        {
            if (root == null) return null;
            string path = NormalizeAnimationBindingPath(rawPath);
            if (path.Length == 0) return root;
            string[] parts = path.Split('/');
            if (parts.Length == 1 && parts[0] == root.name) return root;
            Transform current = root.transform;
            int start = parts.Length > 1 && parts[0] == root.name ? 1 : 0;
            for (int i = start; i < parts.Length; i++)
            {
                current = current.Find(parts[i]);
                if (current == null) return null;
            }
            return current == null ? null : current.gameObject;
        }

        private static void CapturePreview(BridgeRequest request, BridgeResponse response)
        {
            string sceneRaw = (request.scene_path ?? "").Trim();
            string assetRaw = (request.asset_path ?? "").Trim();
            bool hasScene = sceneRaw.Length > 0;
            bool hasAsset = assetRaw.Length > 0;
            if (hasScene == hasAsset) throw new Exception("capture_preview requires exactly one of scene_path or asset_path");
            string outputRaw = (request.output_path ?? "").Trim();
            if (string.IsNullOrEmpty(outputRaw)) throw new Exception("output_path is required");
            if (!outputRaw.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
                throw new Exception("output_path must end with .png");
            string outputPath = Path.GetFullPath(outputRaw.Replace('/', Path.DirectorySeparatorChar));
            int width = request.width > 0 ? request.width : (hasAsset ? 512 : 960);
            int height = request.height > 0 ? request.height : (hasAsset ? 512 : 540);
            ValidatePreviewSize(width, height);
            PreviewSettings settings = ParsePreviewSettings(request);
            Color background = ParsePreviewBackground(request);
            if (settings.transparentBackground) background.a = 0f;
            bool hasBackgroundOverride = HasPreviewArray(request.background_color);
            string dir = Path.GetDirectoryName(outputPath);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            if (hasScene)
            {
                string scenePath = NormalizeAssetPath(sceneRaw);
                if (!scenePath.StartsWith("Assets/", StringComparison.Ordinal) || !scenePath.EndsWith(".unity", StringComparison.OrdinalIgnoreCase) || scenePath.Split('/').Contains(".."))
                    throw new Exception("scene_path must be an Assets/ .unity path without ..: " + sceneRaw);
                CaptureScenePreview(request, outputPath, width, height, background, hasBackgroundOverride, settings, response);
            }
            else
            {
                CaptureAssetPreview(request, outputPath, width, height, background, settings, response);
            }
            response.preview_path = outputPath.Replace('\\', '/');
            string source = hasScene ? response.scene_path : response.asset_path;
            response.message = "已生成" + (hasScene ? "场景" : "资产") + "预览截图：" + response.preview_kind + " / " + response.preview_asset_type + " · " + width + "×" + height + "（" + response.preview_bytes + " 字节）。" + (hasScene ? "场景：" + source : "资源：" + source) + (settings.transparentBackground ? " · 透明背景（RGBA）" : "");
        }

        private const string MissingUguiMessage = "com.unity.ugui package is required for UI actions (create_ui_canvas / add_ui_element / get_ui_layout)";

#if GAME_HARNESS_UGUI
        private static void CreateUiCanvas(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            string canvasName = NormalizeUiName(request.name, "create_ui_canvas.name", "Canvas");
            if (FindRootObject(scene, canvasName) != null)
                throw new Exception("scene root object already exists: " + canvasName);
            if (request.ui_sort_order < -32768 || request.ui_sort_order > 32767)
                throw new Exception("create_ui_canvas.ui_sort_order must be between -32768 and 32767");
            string scaleMode = NormalizeUiScaleMode(request.ui_scale_mode);
            float scaleFactor = 1f;
            float[] referenceResolution = new[] { 1920f, 1080f };
            float matchWidthOrHeight = 0.5f;
            if (scaleMode == "constant_pixel_size")
            {
                if (float.IsNaN(request.ui_scale_factor) || float.IsInfinity(request.ui_scale_factor) || request.ui_scale_factor < 0.01f || request.ui_scale_factor > 100f)
                    throw new Exception("create_ui_canvas.ui_scale_factor must be between 0.01 and 100");
                scaleFactor = request.ui_scale_factor;
            }
            else
            {
                if (request.ui_reference_resolution == null || request.ui_reference_resolution.Length != 2)
                    throw new Exception("create_ui_canvas.ui_reference_resolution must contain 2 integers");
                for (int i = 0; i < 2; i++)
                {
                    int v = request.ui_reference_resolution[i];
                    if (v < 1 || v > 16384) throw new Exception("create_ui_canvas.ui_reference_resolution values must be between 1 and 16384");
                }
                referenceResolution = new[] { (float)request.ui_reference_resolution[0], (float)request.ui_reference_resolution[1] };
                if (float.IsNaN(request.ui_match_width_or_height) || float.IsInfinity(request.ui_match_width_or_height) || request.ui_match_width_or_height < 0f || request.ui_match_width_or_height > 1f)
                    throw new Exception("create_ui_canvas.ui_match_width_or_height must be between 0 and 1");
                matchWidthOrHeight = request.ui_match_width_or_height;
            }

            GameObject canvasObject = new GameObject(canvasName, typeof(RectTransform));
            canvasObject.transform.SetParent(null, false);
            Canvas canvas = canvasObject.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = request.ui_sort_order;
            canvas.pixelPerfect = request.ui_pixel_perfect;
            CanvasScaler scaler = canvasObject.AddComponent<CanvasScaler>();
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            scaler.matchWidthOrHeight = 0.5f;
            if (scaleMode == "scale_with_screen_size")
            {
                scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
                scaler.referenceResolution = new Vector2(referenceResolution[0], referenceResolution[1]);
                scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
                scaler.matchWidthOrHeight = matchWidthOrHeight;
            }
            else
            {
                scaler.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize;
                scaler.scaleFactor = scaleFactor;
            }
            canvasObject.AddComponent<GraphicRaycaster>();

            response.event_system_created = false;
            response.event_system_path = "";
            if (request.ui_event_system)
            {
                EventSystem existing = UnityEngine.Object.FindFirstObjectByType<EventSystem>();
                if (existing != null)
                {
                    response.event_system_path = PathOf(existing.transform);
                }
                else
                {
                    if (FindRootObject(scene, "EventSystem") != null)
                        throw new Exception("scene root object already exists but has no EventSystem component: EventSystem");
                    GameObject eventSystemObject = new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));
                    response.event_system_created = true;
                    response.event_system_path = PathOf(eventSystemObject.transform);
                }
            }

            if (request.save && !EditorSceneManager.SaveScene(scene))
                throw new Exception("failed to save scene: " + scene.path);

            response.scene_path = scene.path ?? "";
            response.canvas_path = PathOf(canvasObject.transform);
            response.canvas_render_mode = "ScreenSpaceOverlay";
            response.canvas_sort_order = canvas.sortingOrder;
            response.canvas_pixel_perfect = canvas.pixelPerfect;
            response.canvas_scaler_ui_scale_mode = scaleMode;
            response.canvas_scaler_scale_factor = scaler.scaleFactor;
            response.canvas_scaler_reference_resolution = new[] { scaler.referenceResolution.x, scaler.referenceResolution.y };
            response.canvas_scaler_match_width_or_height = scaler.matchWidthOrHeight;
            response.saved = request.save;
            response.message = "已创建 UI Canvas（" + response.canvas_path + "）并配置 CanvasScaler / GraphicRaycaster。";
        }

        private static void AddUiElements(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            string canvasPath = NormalizeUiPath(request.canvas_path, "add_ui_element.canvas_path", false);
            GameObject canvasObject = FindByPath(scene, canvasPath);
            if (canvasObject == null) throw new Exception("canvas not found: " + canvasPath);
            Canvas canvas = canvasObject.GetComponent<Canvas>();
            if (canvas == null) throw new Exception("object is not a Canvas: " + canvasPath);
            if (request.elements == null || request.elements.Length == 0)
                throw new Exception("add_ui_element requires a non-empty elements array");
            if (request.elements.Length > 100)
                throw new Exception("add_ui_element supports at most 100 elements per call");

            Transform canvasTransform = canvas.transform;
            var availableParents = new HashSet<string> { canvasPath };
            foreach (RectTransform existing in canvasTransform.GetComponentsInChildren<RectTransform>(true))
            {
                string existingPath = PathOf(existing);
                if (existingPath != canvasPath) availableParents.Add(existingPath);
            }
            var plannedPaths = new HashSet<string>();
            for (int i = 0; i < request.elements.Length; i++)
                ValidateUiElementSpec(request.elements[i], i, canvasPath, scene, availableParents, plannedPaths);

            var createdPaths = new List<string>();
            foreach (BridgeUiElementSpec spec in request.elements)
            {
                GameObject parentObject = FindByPath(scene, spec.parent);
                if (parentObject == null) throw new Exception("UI parent not found: " + spec.parent);
                GameObject go = new GameObject(spec.name, typeof(RectTransform));
                go.transform.SetParent(parentObject.transform, false);
                RectTransform rt = go.GetComponent<RectTransform>();
                rt.localScale = Vector3.one;
                rt.localRotation = Quaternion.identity;
                rt.anchorMin = new Vector2(spec.anchor_min[0], spec.anchor_min[1]);
                rt.anchorMax = new Vector2(spec.anchor_max[0], spec.anchor_max[1]);
                rt.pivot = new Vector2(spec.pivot[0], spec.pivot[1]);
                rt.anchoredPosition = new Vector2(spec.anchored_position[0], spec.anchored_position[1]);
                rt.sizeDelta = new Vector2(spec.size_delta[0], spec.size_delta[1]);

                if (spec.type == "panel" || spec.type == "image")
                {
                    Image image = go.AddComponent<Image>();
                    image.color = ToUiColor(spec.color);
                    image.raycastTarget = spec.raycast_target;
                }
                else if (spec.type == "text")
                {
                    Text text = go.AddComponent<Text>();
                    text.font = LoadUiFont();
                    text.text = spec.text ?? "Text";
                    text.fontSize = spec.font_size;
                    text.alignment = ParseUiTextAnchor(spec.alignment, "middle_center");
                    text.color = ToUiColor(spec.color);
                    text.raycastTarget = spec.raycast_target;
                }
                else if (spec.type == "button")
                {
                    Image image = go.AddComponent<Image>();
                    image.color = ToUiColor(spec.color);
                    image.raycastTarget = spec.raycast_target;
                    Button button = go.AddComponent<Button>();
                    button.targetGraphic = image;
                    button.interactable = spec.interactable;
                }
                if (spec.layout != null) ApplyUiLayout(go, spec.layout);
                createdPaths.Add(PathOf(go.transform));
            }

            if (request.save && !EditorSceneManager.SaveScene(scene))
                throw new Exception("failed to save scene: " + scene.path);

            response.scene_path = scene.path ?? "";
            response.canvas_path = canvasPath;
            response.element_paths = createdPaths.ToArray();
            response.count = createdPaths.Count;
            response.saved = request.save;
            response.message = "已创建 " + createdPaths.Count + " 个 UI 元素。";
        }

        private static void GetUiLayout(BridgeRequest request, BridgeResponse response)
        {
            Scene scene = ActiveSceneFor(request);
            string canvasFilter = "";
            if (!string.IsNullOrWhiteSpace(request.canvas_path))
                canvasFilter = NormalizeUiPath(request.canvas_path, "get_ui_layout.canvas_path", false);

            var canvases = new List<Canvas>();
            foreach (GameObject root in scene.GetRootGameObjects())
                canvases.AddRange(root.GetComponentsInChildren<Canvas>(true));
            if (canvasFilter.Length > 0)
            {
                canvases = canvases.Where(c => PathOf(c.transform) == canvasFilter).ToList();
                if (canvases.Count == 0)
                {
                    if (FindByPath(scene, canvasFilter) == null) throw new Exception("canvas not found: " + canvasFilter);
                    throw new Exception("object is not a Canvas: " + canvasFilter);
                }
            }

            Canvas.ForceUpdateCanvases();
            foreach (Canvas canvas in canvases)
            {
                RectTransform canvasRect = canvas.GetComponent<RectTransform>();
                if (canvasRect != null) LayoutRebuilder.ForceRebuildLayoutImmediate(canvasRect);
            }
            Canvas.ForceUpdateCanvases();

            var eventSystemPaths = new List<string>();
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                foreach (EventSystem eventSystem in root.GetComponentsInChildren<EventSystem>(true))
                    eventSystemPaths.Add(PathOf(eventSystem.transform));
            }
            eventSystemPaths.Sort(StringComparer.Ordinal);

            var canvasInfos = new List<BridgeUiCanvasInfo>();
            var elementInfos = new List<BridgeUiElementInfo>();
            foreach (Canvas canvas in canvases)
            {
                string canvasPath = PathOf(canvas.transform);
                CanvasScaler scaler = canvas.GetComponent<CanvasScaler>();
                Rect pixelRect = canvas.pixelRect;
                string scalerMode = "";
                float scalerScaleFactor = 0f;
                float[] scalerReference = new float[0];
                float scalerMatch = 0f;
                if (scaler != null)
                {
                    scalerMode = scaler.uiScaleMode == CanvasScaler.ScaleMode.ScaleWithScreenSize ? "scale_with_screen_size" : "constant_pixel_size";
                    scalerScaleFactor = scaler.scaleFactor;
                    scalerReference = new[] { scaler.referenceResolution.x, scaler.referenceResolution.y };
                    scalerMatch = scaler.matchWidthOrHeight;
                }
                canvasInfos.Add(new BridgeUiCanvasInfo
                {
                    path = canvasPath,
                    active = canvas.gameObject.activeInHierarchy,
                    render_mode = canvas.renderMode.ToString(),
                    sort_order = canvas.sortingOrder,
                    pixel_perfect = canvas.pixelPerfect,
                    scaler_ui_scale_mode = scalerMode,
                    scaler_scale_factor = scalerScaleFactor,
                    scaler_reference_resolution = scalerReference,
                    scaler_match_width_or_height = scalerMatch,
                    canvas_scale_factor = canvas.scaleFactor,
                    canvas_pixel_rect_x = pixelRect.x,
                    canvas_pixel_rect_y = pixelRect.y,
                    canvas_pixel_rect_width = pixelRect.width,
                    canvas_pixel_rect_height = pixelRect.height,
                    has_graphic_raycaster = canvas.GetComponent<GraphicRaycaster>() != null,
                });
                foreach (RectTransform rectTransform in canvas.transform.GetComponentsInChildren<RectTransform>(true))
                    elementInfos.Add(BuildUiElementInfo(canvas, canvasPath, rectTransform));
            }

            response.scene_path = scene.path ?? "";
            response.ui_canvases = canvasInfos.ToArray();
            response.ui_canvas_count = canvasInfos.Count;
            response.ui_elements = elementInfos.ToArray();
            response.ui_element_count = elementInfos.Count;
            response.ui_event_system_paths = eventSystemPaths.ToArray();
            response.ui_event_system_count = eventSystemPaths.Count;
            response.message = "已读取 " + canvasInfos.Count + " 个 UI Canvas / " + elementInfos.Count + " 个 RectTransform 元素；只读，未保存场景。";
        }

        private static BridgeUiElementInfo BuildUiElementInfo(Canvas canvas, string canvasPath, RectTransform rt)
        {
            GameObject go = rt.gameObject;
            int depth = 0;
            Transform cursor = rt;
            while (cursor != null && cursor != canvas.transform)
            {
                depth++;
                cursor = cursor.parent;
            }
            string[] components = go.GetComponents<Component>()
                .Where(c => c != null)
                .Select(c => c.GetType().Name)
                .ToArray();
            BridgeUiElementInfo info = new BridgeUiElementInfo
            {
                path = PathOf(rt),
                name = rt.name,
                depth = depth,
                canvas_path = canvasPath,
                parent_path = rt == canvas.transform ? "" : PathOf(rt.parent),
                active = go.activeInHierarchy,
                components = components,
                graphic_type = "",
                color = new float[0],
                layout_type = "",
                layout_padding = new float[0],
                layout_spacing = new float[0],
                layout_cell_size = new float[0],
                layout_constraint = "",
                layout_child_alignment = "",
            };
            Graphic graphic = go.GetComponent<Graphic>();
            if (graphic != null)
            {
                info.graphic_type = graphic.GetType().Name;
                info.color = new[] { graphic.color.r, graphic.color.g, graphic.color.b, graphic.color.a };
                info.raycast_target = graphic.raycastTarget;
            }
            Text text = go.GetComponent<Text>();
            if (text != null)
            {
                info.has_text = true;
                info.text = text.text;
                info.font_size = text.fontSize;
                info.alignment = UiAlignmentFromTextAnchor(text.alignment);
            }
            Button button = go.GetComponent<Button>();
            if (button != null)
            {
                info.has_button = true;
                info.button_interactable = button.interactable;
            }
            LayoutGroup layout = go.GetComponent<LayoutGroup>();
            if (layout != null)
            {
                RectOffset p = layout.padding;
                info.layout_padding = new[] { (float)p.left, (float)p.right, (float)p.top, (float)p.bottom };
                info.layout_child_alignment = UiAlignmentFromTextAnchor(layout.childAlignment);
                GridLayoutGroup grid = layout as GridLayoutGroup;
                if (grid != null)
                {
                    info.layout_type = "grid";
                    info.layout_spacing = new[] { grid.spacing.x, grid.spacing.y };
                    info.layout_cell_size = new[] { grid.cellSize.x, grid.cellSize.y };
                    info.layout_constraint = grid.constraint == GridLayoutGroup.Constraint.FixedColumnCount ? "fixed_column_count"
                        : grid.constraint == GridLayoutGroup.Constraint.FixedRowCount ? "fixed_row_count" : "flexible";
                    info.layout_constraint_count = grid.constraintCount;
                }
                else
                {
                    HorizontalOrVerticalLayoutGroup hv = layout as HorizontalOrVerticalLayoutGroup;
                    if (hv != null)
                    {
                        info.layout_type = layout is HorizontalLayoutGroup ? "horizontal" : "vertical";
                        info.layout_spacing = new[] { hv.spacing, 0f };
                        info.layout_cell_size = new[] { 0f, 0f };
                        info.layout_constraint = "";
                        info.layout_constraint_count = 0;
                        info.layout_child_control_width = hv.childControlWidth;
                        info.layout_child_control_height = hv.childControlHeight;
                        info.layout_child_force_expand_width = hv.childForceExpandWidth;
                        info.layout_child_force_expand_height = hv.childForceExpandHeight;
                    }
                }
            }

            info.anchor_min = new[] { rt.anchorMin.x, rt.anchorMin.y };
            info.anchor_max = new[] { rt.anchorMax.x, rt.anchorMax.y };
            info.pivot = new[] { rt.pivot.x, rt.pivot.y };
            info.anchored_position = new[] { rt.anchoredPosition.x, rt.anchoredPosition.y };
            info.size_delta = new[] { rt.sizeDelta.x, rt.sizeDelta.y };
            info.offset_min = new[] { rt.offsetMin.x, rt.offsetMin.y };
            info.offset_max = new[] { rt.offsetMax.x, rt.offsetMax.y };
            Rect localRect = rt.rect;
            info.rect = new[] { localRect.x, localRect.y, localRect.width, localRect.height };

            Vector3[] corners = new Vector3[4];
            rt.GetWorldCorners(corners);
            float[] worldCorners = new float[12];
            float minX = float.MaxValue, maxX = float.MinValue, minY = float.MaxValue, maxY = float.MinValue;
            float screenMinX = float.MaxValue, screenMaxX = float.MinValue, screenMinY = float.MaxValue, screenMaxY = float.MinValue;
            Camera worldCamera = canvas.renderMode == RenderMode.ScreenSpaceOverlay ? null
                : (canvas.worldCamera != null ? canvas.worldCamera : Camera.main);
            for (int i = 0; i < 4; i++)
            {
                worldCorners[i * 3] = corners[i].x;
                worldCorners[i * 3 + 1] = corners[i].y;
                worldCorners[i * 3 + 2] = corners[i].z;
                minX = Mathf.Min(minX, corners[i].x);
                maxX = Mathf.Max(maxX, corners[i].x);
                minY = Mathf.Min(minY, corners[i].y);
                maxY = Mathf.Max(maxY, corners[i].y);
                Vector2 screenPoint = RectTransformUtility.WorldToScreenPoint(worldCamera, corners[i]);
                screenMinX = Mathf.Min(screenMinX, screenPoint.x);
                screenMaxX = Mathf.Max(screenMaxX, screenPoint.x);
                screenMinY = Mathf.Min(screenMinY, screenPoint.y);
                screenMaxY = Mathf.Max(screenMaxY, screenPoint.y);
            }
            info.world_corners = worldCorners;
            info.world_rect_x = minX;
            info.world_rect_y = minY;
            info.world_rect_width = maxX - minX;
            info.world_rect_height = maxY - minY;
            info.screen_rect_x = screenMinX;
            info.screen_rect_y = screenMinY;
            info.screen_rect_width = screenMaxX - screenMinX;
            info.screen_rect_height = screenMaxY - screenMinY;
            return info;
        }

        private static void ValidateUiElementSpec(BridgeUiElementSpec spec, int index, string canvasPath, Scene scene, HashSet<string> availableParents, HashSet<string> plannedPaths)
        {
            string where = "add_ui_element.elements[" + index + "]";
            if (spec == null) throw new Exception(where + " must be an object");
            string name = NormalizeUiName(spec.name, where + ".name", null);
            string type = (spec.type ?? "").Trim().ToLowerInvariant();
            if (type != "empty" && type != "panel" && type != "image" && type != "text" && type != "button")
                throw new Exception(where + ".type must be empty / panel / image / text / button");
            string parent = NormalizeUiPath(spec.parent, where + ".parent", true);
            if (parent.Length == 0) parent = canvasPath;
            if (parent != canvasPath && !parent.StartsWith(canvasPath + "/", StringComparison.Ordinal))
                throw new Exception(where + ".parent must be canvas_path or a descendant of it");
            if (!availableParents.Contains(parent))
                throw new Exception(where + ".parent does not exist, is not an earlier element, or is not a RectTransform: " + parent);
            ValidateUiFloatArray(spec.anchor_min, where + ".anchor_min", 2, 0f, 1f, false);
            ValidateUiFloatArray(spec.anchor_max, where + ".anchor_max", 2, 0f, 1f, false);
            if (spec.anchor_min[0] > spec.anchor_max[0] || spec.anchor_min[1] > spec.anchor_max[1])
                throw new Exception(where + ".anchor_min must not exceed anchor_max");
            ValidateUiFloatArray(spec.pivot, where + ".pivot", 2, 0f, 1f, false);
            ValidateUiFloatArray(spec.anchored_position, where + ".anchored_position", 2, -1000000f, 1000000f, false);
            ValidateUiFloatArray(spec.size_delta, where + ".size_delta", 2, -1000000f, 1000000f, false);

            if (type == "empty")
            {
                spec.color = null;
                spec.raycast_target = false;
            }
            else
            {
                if (spec.color == null || (spec.color.Length != 3 && spec.color.Length != 4))
                    throw new Exception(where + ".color must contain 3 or 4 numbers between 0 and 1");
                for (int i = 0; i < spec.color.Length; i++)
                {
                    float v = spec.color[i];
                    if (float.IsNaN(v) || float.IsInfinity(v) || v < 0f || v > 1f)
                        throw new Exception(where + ".color values must be between 0 and 1");
                }
                if (spec.color.Length == 3) spec.color = new[] { spec.color[0], spec.color[1], spec.color[2], 1f };
                if (!spec.has_raycast_target) spec.raycast_target = type != "text";
            }

            if (type == "text")
            {
                if (spec.text == null) spec.text = "Text";
                if (spec.text.Length > 2000) throw new Exception(where + ".text must be at most 2000 characters");
                if (spec.font_size < 1 || spec.font_size > 512)
                    throw new Exception(where + ".font_size must be between 1 and 512");
                spec.alignment = NormalizeUiAlignment(spec.alignment, where + ".alignment", "middle_center");
            }
            else
            {
                spec.text = null;
                spec.font_size = 0;
                spec.alignment = "";
            }
            if (type == "button")
            {
                if (!spec.has_interactable) spec.interactable = true;
            }
            else
            {
                spec.interactable = false;
                spec.has_interactable = false;
            }
            if (spec.layout != null && string.IsNullOrWhiteSpace(spec.layout.type)) spec.layout = null;
            if (spec.layout != null) ValidateUiLayoutSpec(spec.layout, where + ".layout");

            spec.name = name;
            spec.type = type;
            spec.parent = parent;
            string fullPath = parent + "/" + name;
            if (FindByPath(scene, fullPath) != null)
                throw new Exception(where + " target already exists: " + fullPath);
            if (!plannedPaths.Add(fullPath))
                throw new Exception("duplicate UI element path in batch: " + fullPath);
            availableParents.Add(fullPath);
        }

        private static string ValidateUiLayoutSpec(BridgeUiLayoutSpec layout, string label)
        {
            if (layout == null) return "";
            string type = (layout.type ?? "").Trim().ToLowerInvariant();
            if (type != "horizontal" && type != "vertical" && type != "grid")
                throw new Exception(label + ".type must be horizontal / vertical / grid");
            layout.type = type;
            if (layout.padding == null) layout.padding = new[] { 0f, 0f, 0f, 0f };
            ValidateUiFloatArray(layout.padding, label + ".padding", 4, 0f, 4096f, true);
            if (layout.spacing == null) layout.spacing = new[] { 0f, 0f };
            ValidateUiFloatArray(layout.spacing, label + ".spacing", 2, 0f, 10000f, false);
            layout.child_alignment = NormalizeUiAlignment(layout.child_alignment, label + ".child_alignment", "upper_left");
            if (type == "grid")
            {
                if (layout.cell_size == null) layout.cell_size = new[] { 100f, 100f };
                ValidateUiFloatArray(layout.cell_size, label + ".cell_size", 2, 0.01f, 100000f, false);
                string constraint = (layout.constraint ?? "").Trim().ToLowerInvariant();
                if (constraint.Length == 0) constraint = "flexible";
                if (constraint != "flexible" && constraint != "fixed_column_count" && constraint != "fixed_row_count")
                    throw new Exception(label + ".constraint must be flexible / fixed_column_count / fixed_row_count");
                layout.constraint = constraint;
                if (layout.constraint_count == 0) layout.constraint_count = 2;
                if (layout.constraint_count < 1 || layout.constraint_count > 100)
                    throw new Exception(label + ".constraint_count must be between 1 and 100");
                layout.child_control_width = false;
                layout.child_control_height = false;
                layout.child_force_expand_width = false;
                layout.child_force_expand_height = false;
            }
            else
            {
                layout.cell_size = layout.cell_size ?? new[] { 0f, 0f };
                if (layout.cell_size.Length != 2) throw new Exception(label + ".cell_size must contain 2 numbers");
                layout.constraint = "";
                layout.constraint_count = 0;
            }
            return type;
        }

        private static void ApplyUiLayout(GameObject go, BridgeUiLayoutSpec layout)
        {
            float[] padding = layout.padding ?? new[] { 0f, 0f, 0f, 0f };
            RectOffset rectOffset = new RectOffset(
                (int)Mathf.Round(padding[0]),
                (int)Mathf.Round(padding[1]),
                (int)Mathf.Round(padding[2]),
                (int)Mathf.Round(padding[3]));
            float[] spacing = layout.spacing ?? new[] { 0f, 0f };
            TextAnchor alignment = ParseUiTextAnchor(layout.child_alignment, "upper_left");
            if (layout.type == "horizontal" || layout.type == "vertical")
            {
                HorizontalOrVerticalLayoutGroup group = layout.type == "horizontal"
                    ? (HorizontalOrVerticalLayoutGroup)go.AddComponent<HorizontalLayoutGroup>()
                    : (HorizontalOrVerticalLayoutGroup)go.AddComponent<VerticalLayoutGroup>();
                group.padding = rectOffset;
                group.spacing = spacing[0];
                group.childAlignment = alignment;
                group.childControlWidth = layout.child_control_width;
                group.childControlHeight = layout.child_control_height;
                group.childForceExpandWidth = layout.child_force_expand_width;
                group.childForceExpandHeight = layout.child_force_expand_height;
            }
            else if (layout.type == "grid")
            {
                GridLayoutGroup grid = go.AddComponent<GridLayoutGroup>();
                grid.padding = rectOffset;
                grid.spacing = new Vector2(spacing[0], spacing[1]);
                grid.cellSize = new Vector2(layout.cell_size[0], layout.cell_size[1]);
                grid.startCorner = GridLayoutGroup.Corner.UpperLeft;
                grid.startAxis = GridLayoutGroup.Axis.Horizontal;
                grid.childAlignment = alignment;
                grid.constraint = layout.constraint == "fixed_column_count" ? GridLayoutGroup.Constraint.FixedColumnCount
                    : layout.constraint == "fixed_row_count" ? GridLayoutGroup.Constraint.FixedRowCount : GridLayoutGroup.Constraint.Flexible;
                grid.constraintCount = layout.constraint_count;
            }
        }

        private static string NormalizeUiName(string raw, string label, string fallback)
        {
            string value = raw == null ? "" : raw.Trim();
            if (value.Length == 0) value = fallback ?? "";
            if (value.Length == 0) throw new Exception(label + " must be a non-empty string");
            if (value.Length > 128) throw new Exception(label + " must be at most 128 characters");
            if (value.IndexOf('/') >= 0 || value.IndexOf('\\') >= 0 || value == "." || value == "..")
                throw new Exception(label + " must not contain / or \\ or be . / ..");
            return value;
        }

        private static string NormalizeUiPath(string raw, string label, bool allowEmpty)
        {
            string value = (raw ?? "").Trim().Replace('\\', '/');
            if (value.Length == 0)
            {
                if (allowEmpty) return "";
                throw new Exception(label + " must be a non-empty object path");
            }
            string[] parts = value.Split('/');
            foreach (string part in parts)
            {
                if (string.IsNullOrEmpty(part) || part == "." || part == "..")
                    throw new Exception(label + " has an invalid path segment: " + raw);
            }
            return string.Join("/", parts);
        }

        private static string NormalizeUiScaleMode(string raw)
        {
            string value = (raw ?? "").Trim().ToLowerInvariant();
            if (value.Length == 0) return "constant_pixel_size";
            if (value != "constant_pixel_size" && value != "scale_with_screen_size")
                throw new Exception("ui_scale_mode must be constant_pixel_size / scale_with_screen_size");
            return value;
        }

        private static void ValidateUiFloatArray(float[] values, string label, int length, float min, float max, bool requireInteger)
        {
            if (values == null || values.Length != length)
                throw new Exception(label + " must contain " + length + " numbers");
            for (int i = 0; i < values.Length; i++)
            {
                float v = values[i];
                if (float.IsNaN(v) || float.IsInfinity(v) || v < min || v > max)
                    throw new Exception(label + " values must be between " + min + " and " + max);
                if (requireInteger && Mathf.Abs(v - Mathf.Round(v)) > 0.0001f)
                    throw new Exception(label + " values must be integers");
            }
        }

        private static string NormalizeUiAlignment(string raw, string label, string fallback)
        {
            string value = (raw ?? "").Trim().ToLowerInvariant();
            if (value.Length == 0) value = fallback;
            if (value == "center") value = "middle_center";
            switch (value)
            {
                case "upper_left":
                case "upper_center":
                case "upper_right":
                case "middle_left":
                case "middle_center":
                case "middle_right":
                case "lower_left":
                case "lower_center":
                case "lower_right":
                    return value;
                default:
                    throw new Exception(label + " must be one of upper_left / upper_center / upper_right / middle_left / middle_center / middle_right / lower_left / lower_center / lower_right");
            }
        }

        private static TextAnchor ParseUiTextAnchor(string raw, string fallback)
        {
            string value = NormalizeUiAlignment(raw, "alignment", fallback);
            switch (value)
            {
                case "upper_left": return TextAnchor.UpperLeft;
                case "upper_center": return TextAnchor.UpperCenter;
                case "upper_right": return TextAnchor.UpperRight;
                case "middle_left": return TextAnchor.MiddleLeft;
                case "middle_center": return TextAnchor.MiddleCenter;
                case "middle_right": return TextAnchor.MiddleRight;
                case "lower_left": return TextAnchor.LowerLeft;
                case "lower_center": return TextAnchor.LowerCenter;
                case "lower_right": return TextAnchor.LowerRight;
                default: return TextAnchor.MiddleCenter;
            }
        }

        private static string UiAlignmentFromTextAnchor(TextAnchor anchor)
        {
            switch (anchor)
            {
                case TextAnchor.UpperLeft: return "upper_left";
                case TextAnchor.UpperCenter: return "upper_center";
                case TextAnchor.UpperRight: return "upper_right";
                case TextAnchor.MiddleLeft: return "middle_left";
                case TextAnchor.MiddleCenter: return "middle_center";
                case TextAnchor.MiddleRight: return "middle_right";
                case TextAnchor.LowerLeft: return "lower_left";
                case TextAnchor.LowerCenter: return "lower_center";
                case TextAnchor.LowerRight: return "lower_right";
                default: return "middle_center";
            }
        }

        private static Color ToUiColor(float[] values)
        {
            if (values == null || values.Length < 3) return Color.white;
            return new Color(values[0], values[1], values[2], values.Length >= 4 ? values[3] : 1f);
        }

        private static Font LoadUiFont()
        {
            Font font = null;
            try { font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } catch { }
            if (font == null)
            {
                try { font = Resources.GetBuiltinResource<Font>("Arial.ttf"); } catch { }
            }
            if (font == null)
                throw new Exception("failed to load builtin UI font (LegacyRuntime.ttf / Arial.ttf)");
            return font;
        }

        private static GameObject FindRootObject(Scene scene, string name)
        {
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                if (root.name == name) return root;
            }
            return null;
        }
#else
        private static void CreateUiCanvas(BridgeRequest request, BridgeResponse response)
        {
            throw new Exception(MissingUguiMessage);
        }

        private static void AddUiElements(BridgeRequest request, BridgeResponse response)
        {
            throw new Exception(MissingUguiMessage);
        }

        private static void GetUiLayout(BridgeRequest request, BridgeResponse response)
        {
            throw new Exception(MissingUguiMessage);
        }
#endif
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
