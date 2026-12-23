using System.Linq;
using NUnit.Framework;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace UiLab.Tests
{
    public class UiCanvasTests
    {
        private const string ScenePath = "Assets/UiLab/UiLab.unity";
        private const float Tolerance = 0.05f;

        private static void AssertApprox(float expected, float actual, string message = null)
        {
            Assert.AreEqual(expected, actual, Tolerance, message);
        }

        private static void AssertVec2(Vector2 expected, Vector2 actual, string message = null)
        {
            AssertApprox(expected.x, actual.x, message + ".x");
            AssertApprox(expected.y, actual.y, message + ".y");
        }

        private static void AssertColor(Color expected, Color actual, string message = null)
        {
            AssertApprox(expected.r, actual.r, message + ".r");
            AssertApprox(expected.g, actual.g, message + ".g");
            AssertApprox(expected.b, actual.b, message + ".b");
            AssertApprox(expected.a, actual.a, message + ".a");
        }

        private static Transform RequirePath(string path)
        {
            string[] parts = path.Split('/');
            foreach (GameObject root in SceneManager.GetActiveScene().GetRootGameObjects())
            {
                if (root.name != parts[0]) continue;
                Transform current = root.transform;
                for (int i = 1; i < parts.Length; i++)
                {
                    current = current.Find(parts[i]);
                    if (current == null) break;
                }
                if (current != null) return current;
            }
            Assert.Fail("missing UI object: " + path);
            return null;
        }

        private static Rect WorldRect(RectTransform rectTransform)
        {
            Vector3[] corners = new Vector3[4];
            rectTransform.GetWorldCorners(corners);
            float minX = corners.Min(c => c.x);
            float maxX = corners.Max(c => c.x);
            float minY = corners.Min(c => c.y);
            float maxY = corners.Max(c => c.y);
            return new Rect(minX, minY, maxX - minX, maxY - minY);
        }

        private static Rect ScreenRect(RectTransform rectTransform)
        {
            Vector3[] corners = new Vector3[4];
            rectTransform.GetWorldCorners(corners);
            Vector2[] screen = corners.Select(c => RectTransformUtility.WorldToScreenPoint(null, c)).ToArray();
            float minX = screen.Min(c => c.x);
            float maxX = screen.Max(c => c.x);
            float minY = screen.Min(c => c.y);
            float maxY = screen.Max(c => c.y);
            return new Rect(minX, minY, maxX - minX, maxY - minY);
        }

        private static void AssertRect(Rect expected, Rect actual, string message)
        {
            AssertApprox(expected.x, actual.x, message + ".x");
            AssertApprox(expected.y, actual.y, message + ".y");
            AssertApprox(expected.width, actual.width, message + ".width");
            AssertApprox(expected.height, actual.height, message + ".height");
        }

        [Test]
        public void UiCanvasHierarchyPersistsAcrossReopen()
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            AssertPersistedUiStructure();
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            AssertPersistedUiStructure();
        }

        private static void AssertPersistedUiStructure()
        {
            Transform canvasTransform = RequirePath("Canvas");
            Canvas canvas = canvasTransform.GetComponent<Canvas>();
            Assert.NotNull(canvas, "Canvas component missing");
            Assert.AreEqual(RenderMode.ScreenSpaceOverlay, canvas.renderMode);
            Assert.AreEqual(3, canvas.sortingOrder);
            Assert.IsFalse(canvas.pixelPerfect);
            CanvasScaler scaler = canvasTransform.GetComponent<CanvasScaler>();
            Assert.NotNull(scaler, "CanvasScaler missing on Canvas");
            Assert.AreEqual(CanvasScaler.ScaleMode.ConstantPixelSize, scaler.uiScaleMode);
            AssertApprox(1f, scaler.scaleFactor, "Canvas scale factor");
            Assert.NotNull(canvasTransform.GetComponent<GraphicRaycaster>(), "GraphicRaycaster missing on Canvas");
            Assert.AreEqual(8, canvasTransform.GetComponentsInChildren<RectTransform>(true).Length, "Canvas root + 7 UI elements");

            Transform scaleCanvasTransform = RequirePath("ScaleCanvas");
            Canvas scaleCanvas = scaleCanvasTransform.GetComponent<Canvas>();
            Assert.NotNull(scaleCanvas);
            Assert.AreEqual(RenderMode.ScreenSpaceOverlay, scaleCanvas.renderMode);
            Assert.AreEqual(7, scaleCanvas.sortingOrder);
            Assert.IsTrue(scaleCanvas.pixelPerfect);
            CanvasScaler scaleScaler = scaleCanvasTransform.GetComponent<CanvasScaler>();
            Assert.NotNull(scaleScaler);
            Assert.AreEqual(CanvasScaler.ScaleMode.ScaleWithScreenSize, scaleScaler.uiScaleMode);
            AssertVec2(new Vector2(1280f, 720f), scaleScaler.referenceResolution, "ScaleCanvas referenceResolution");
            AssertApprox(0.5f, scaleScaler.matchWidthOrHeight, "ScaleCanvas matchWidthOrHeight");
            Assert.AreEqual(4, scaleCanvasTransform.GetComponentsInChildren<RectTransform>(true).Length, "ScaleCanvas root + GridPanel + 2 cells");

            Transform gridPanel = RequirePath("ScaleCanvas/GridPanel");
            GridLayoutGroup grid = gridPanel.GetComponent<GridLayoutGroup>();
            Assert.NotNull(grid, "GridPanel GridLayoutGroup missing");
            Assert.AreEqual(8, grid.padding.left);
            Assert.AreEqual(8, grid.padding.right);
            Assert.AreEqual(8, grid.padding.top);
            Assert.AreEqual(8, grid.padding.bottom);
            AssertVec2(new Vector2(4f, 6f), grid.spacing, "GridPanel spacing");
            AssertVec2(new Vector2(80f, 40f), grid.cellSize, "GridPanel cellSize");
            Assert.AreEqual(TextAnchor.UpperLeft, grid.childAlignment);
            Assert.AreEqual(GridLayoutGroup.Constraint.FixedColumnCount, grid.constraint);
            Assert.AreEqual(2, grid.constraintCount);
            RectTransform gridRect = gridPanel.GetComponent<RectTransform>();
            AssertVec2(new Vector2(1f, 0f), gridRect.anchorMin, "GridPanel anchorMin");
            AssertVec2(new Vector2(1f, 0f), gridRect.anchorMax, "GridPanel anchorMax");
            AssertVec2(new Vector2(1f, 0f), gridRect.pivot, "GridPanel pivot");
            AssertVec2(new Vector2(-20f, 20f), gridRect.anchoredPosition, "GridPanel anchoredPosition");
            AssertVec2(new Vector2(220f, 140f), gridRect.sizeDelta, "GridPanel sizeDelta");

            EventSystem[] eventSystems = Object.FindObjectsByType<EventSystem>(FindObjectsInactive.Include, FindObjectsSortMode.None);
            Assert.AreEqual(1, eventSystems.Length, "exactly one EventSystem");
            Assert.NotNull(RequirePath("EventSystem").GetComponent<EventSystem>());
            Assert.NotNull(RequirePath("EventSystem").GetComponent<StandaloneInputModule>());

            Transform hud = RequirePath("Canvas/HudPanel");
            Image hudImage = hud.GetComponent<Image>();
            Assert.NotNull(hudImage, "HudPanel Image missing");
            AssertColor(new Color(0.05f, 0.06f, 0.1f, 0.85f), hudImage.color, "HudPanel color");
            Assert.IsTrue(hudImage.raycastTarget);
            RectTransform hudRect = hud.GetComponent<RectTransform>();
            AssertVec2(Vector2.zero, hudRect.anchorMin, "HudPanel anchorMin");
            AssertVec2(Vector2.one, hudRect.anchorMax, "HudPanel anchorMax");
            AssertVec2(new Vector2(0.5f, 0.5f), hudRect.pivot, "HudPanel pivot");
            AssertVec2(Vector2.zero, hudRect.sizeDelta, "HudPanel sizeDelta");

            Transform titleBar = RequirePath("Canvas/HudPanel/TitleBar");
            Assert.NotNull(titleBar.GetComponent<Image>());
            RectTransform titleBarRect = titleBar.GetComponent<RectTransform>();
            AssertVec2(new Vector2(0f, 1f), titleBarRect.anchorMin, "TitleBar anchorMin");
            AssertVec2(new Vector2(1f, 1f), titleBarRect.anchorMax, "TitleBar anchorMax");
            AssertVec2(new Vector2(0.5f, 1f), titleBarRect.pivot, "TitleBar pivot");
            AssertVec2(Vector2.zero, titleBarRect.anchoredPosition, "TitleBar anchoredPosition");
            AssertVec2(new Vector2(0f, 64f), titleBarRect.sizeDelta, "TitleBar sizeDelta");

            Transform titleText = RequirePath("Canvas/HudPanel/TitleBar/TitleText");
            Text text = titleText.GetComponent<Text>();
            Assert.NotNull(text, "TitleText Text missing");
            Assert.NotNull(text.font, "TitleText font missing");
            Assert.AreEqual("RUNNER HUD", text.text);
            Assert.AreEqual(30, text.fontSize);
            Assert.AreEqual(TextAnchor.MiddleLeft, text.alignment);
            AssertColor(new Color(1f, 0.85f, 0.2f, 1f), text.color, "TitleText color");
            Assert.IsFalse(text.raycastTarget, "TitleText raycastTarget");
            Assert.IsTrue(titleText.GetComponents<Component>().All(c => c != null), "TitleText has missing components");
            RectTransform titleTextRect = titleText.GetComponent<RectTransform>();
            AssertVec2(new Vector2(0f, 0.5f), titleTextRect.anchorMin, "TitleText anchorMin");
            AssertVec2(new Vector2(0f, 0.5f), titleTextRect.anchorMax, "TitleText anchorMax");
            AssertVec2(new Vector2(0f, 0.5f), titleTextRect.pivot, "TitleText pivot");
            AssertVec2(new Vector2(16f, 0f), titleTextRect.anchoredPosition, "TitleText anchoredPosition");
            AssertVec2(new Vector2(320f, 40f), titleTextRect.sizeDelta, "TitleText sizeDelta");

            Transform buttonTransform = RequirePath("Canvas/HudPanel/TitleBar/SettingsButton");
            Image buttonImage = buttonTransform.GetComponent<Image>();
            Button button = buttonTransform.GetComponent<Button>();
            Assert.NotNull(buttonImage, "SettingsButton Image missing");
            Assert.NotNull(button, "SettingsButton Button missing");
            Assert.AreSame(buttonImage, button.targetGraphic, "Button targetGraphic should be its own Image");
            Assert.IsFalse(button.interactable, "SettingsButton interactable");
            AssertColor(new Color(0.2f, 0.5f, 0.9f, 1f), buttonImage.color, "SettingsButton color");
            Assert.IsTrue(buttonImage.raycastTarget);
            RectTransform buttonRect = buttonTransform.GetComponent<RectTransform>();
            AssertVec2(new Vector2(1f, 1f), buttonRect.anchorMin, "SettingsButton anchorMin");
            AssertVec2(new Vector2(1f, 1f), buttonRect.anchorMax, "SettingsButton anchorMax");
            AssertVec2(new Vector2(1f, 1f), buttonRect.pivot, "SettingsButton pivot");
            AssertVec2(new Vector2(-12f, -8f), buttonRect.anchoredPosition, "SettingsButton anchoredPosition");
            AssertVec2(new Vector2(140f, 48f), buttonRect.sizeDelta, "SettingsButton sizeDelta");

            Transform listPanel = RequirePath("Canvas/HudPanel/ListPanel");
            VerticalLayoutGroup layout = listPanel.GetComponent<VerticalLayoutGroup>();
            Assert.NotNull(layout, "ListPanel VerticalLayoutGroup missing");
            Assert.AreEqual(16, layout.padding.left);
            Assert.AreEqual(16, layout.padding.right);
            Assert.AreEqual(12, layout.padding.top);
            Assert.AreEqual(12, layout.padding.bottom);
            AssertApprox(6f, layout.spacing, "ListPanel spacing");
            Assert.AreEqual(TextAnchor.UpperLeft, layout.childAlignment);
            Assert.IsFalse(layout.childControlWidth);
            Assert.IsFalse(layout.childControlHeight);
            Assert.IsFalse(layout.childForceExpandWidth);
            Assert.IsFalse(layout.childForceExpandHeight);
            RectTransform listRect = listPanel.GetComponent<RectTransform>();
            AssertVec2(new Vector2(0f, 0f), listRect.anchorMin, "ListPanel anchorMin");
            AssertVec2(new Vector2(0f, 0f), listRect.anchorMax, "ListPanel anchorMax");
            AssertVec2(new Vector2(0f, 0f), listRect.pivot, "ListPanel pivot");
            AssertVec2(new Vector2(24f, 24f), listRect.anchoredPosition, "ListPanel anchoredPosition");
            AssertVec2(new Vector2(320f, 220f), listRect.sizeDelta, "ListPanel sizeDelta");

            foreach (string row in new[] { "Canvas/HudPanel/ListPanel/RowA", "Canvas/HudPanel/ListPanel/RowB" })
            {
                Transform rowTransform = RequirePath(row);
                Image rowImage = rowTransform.GetComponent<Image>();
                Assert.NotNull(rowImage, row + " Image missing");
                Assert.IsFalse(rowImage.raycastTarget, row + " raycastTarget");
                AssertVec2(new Vector2(280f, 36f), rowTransform.GetComponent<RectTransform>().sizeDelta, row + " sizeDelta");
            }
        }

        [Test]
        public void UiLayoutMatchesExpectedRects()
        {
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            Transform canvasTransform = RequirePath("Canvas");
            RectTransform canvasRect = canvasTransform.GetComponent<RectTransform>();
            Canvas.ForceUpdateCanvases();
            LayoutRebuilder.ForceRebuildLayoutImmediate(canvasRect);
            Canvas.ForceUpdateCanvases();

            Rect canvasWorld = WorldRect(canvasRect);
            Assert.Greater(canvasWorld.width, 0f, "Canvas width should be positive");
            Assert.Greater(canvasWorld.height, 0f, "Canvas height should be positive");
            float left = canvasWorld.xMin;
            float right = canvasWorld.xMax;
            float bottom = canvasWorld.yMin;
            float top = canvasWorld.yMax;

            Rect hudWorld = WorldRect(RequirePath("Canvas/HudPanel").GetComponent<RectTransform>());
            AssertRect(new Rect(left, bottom, canvasWorld.width, canvasWorld.height), hudWorld, "HudPanel stretch");
            AssertRect(hudWorld, ScreenRect(RequirePath("Canvas/HudPanel").GetComponent<RectTransform>()), "HudPanel screen rect");

            Rect titleBarWorld = WorldRect(RequirePath("Canvas/HudPanel/TitleBar").GetComponent<RectTransform>());
            AssertRect(new Rect(left, top - 64f, right - left, 64f), titleBarWorld, "TitleBar top stretch");

            Rect titleTextWorld = WorldRect(RequirePath("Canvas/HudPanel/TitleBar/TitleText").GetComponent<RectTransform>());
            AssertRect(new Rect(left + 16f, top - 32f - 20f, 320f, 40f), titleTextWorld, "TitleText world rect");
            AssertRect(titleTextWorld, ScreenRect(RequirePath("Canvas/HudPanel/TitleBar/TitleText").GetComponent<RectTransform>()), "TitleText screen rect");

            Rect buttonWorld = WorldRect(RequirePath("Canvas/HudPanel/TitleBar/SettingsButton").GetComponent<RectTransform>());
            AssertRect(new Rect(right - 12f - 140f, top - 8f - 48f, 140f, 48f), buttonWorld, "SettingsButton top right world rect");
            AssertRect(buttonWorld, ScreenRect(RequirePath("Canvas/HudPanel/TitleBar/SettingsButton").GetComponent<RectTransform>()), "SettingsButton screen rect");

            Rect listWorld = WorldRect(RequirePath("Canvas/HudPanel/ListPanel").GetComponent<RectTransform>());
            AssertRect(new Rect(left + 24f, bottom + 24f, 320f, 220f), listWorld, "ListPanel bottom left world rect");

            Rect rowAWorld = WorldRect(RequirePath("Canvas/HudPanel/ListPanel/RowA").GetComponent<RectTransform>());
            Rect rowBWorld = WorldRect(RequirePath("Canvas/HudPanel/ListPanel/RowB").GetComponent<RectTransform>());
            AssertRect(new Rect(listWorld.xMin + 16f, listWorld.yMax - 12f - 36f, 280f, 36f), rowAWorld, "RowA layout rect");
            AssertRect(rowAWorld, ScreenRect(RequirePath("Canvas/HudPanel/ListPanel/RowA").GetComponent<RectTransform>()), "RowA screen rect");
            AssertRect(new Rect(rowAWorld.xMin, rowAWorld.yMin - 6f - 36f, 280f, 36f), rowBWorld, "RowB layout rect");
            Assert.AreEqual(6f, rowAWorld.yMin - rowBWorld.yMax, Tolerance, "Rows spacing should be 6");
            Assert.Greater(rowAWorld.yMin, rowBWorld.yMin, "RowA should be above RowB");

            Transform scaleCanvasTransform = RequirePath("ScaleCanvas");
            Canvas scaleCanvas = scaleCanvasTransform.GetComponent<Canvas>();
            float scale = scaleCanvas.scaleFactor;
            Assert.Greater(scale, 0f, "ScaleCanvas should compute a positive scale factor");
            Assert.Greater(scaleCanvas.pixelRect.width, 0f, "ScaleCanvas pixelRect width");
            Assert.Greater(scaleCanvas.pixelRect.height, 0f, "ScaleCanvas pixelRect height");

            Rect scaleCanvasWorld = WorldRect(scaleCanvasTransform.GetComponent<RectTransform>());
            Rect gridWorld = WorldRect(RequirePath("ScaleCanvas/GridPanel").GetComponent<RectTransform>());
            AssertRect(new Rect(
                scaleCanvasWorld.xMax - (20f + 220f) * scale,
                scaleCanvasWorld.yMin + 20f * scale,
                220f * scale,
                140f * scale), gridWorld, "GridPanel bottom right world rect");

            Rect cellAWorld = WorldRect(RequirePath("ScaleCanvas/GridPanel/CellA").GetComponent<RectTransform>());
            Rect cellBWorld = WorldRect(RequirePath("ScaleCanvas/GridPanel/CellB").GetComponent<RectTransform>());
            AssertRect(new Rect(
                gridWorld.xMin + 8f * scale,
                gridWorld.yMax - 8f * scale - 40f * scale,
                80f * scale,
                40f * scale), cellAWorld, "Grid CellA world rect");
            AssertRect(new Rect(
                cellAWorld.xMin + (80f + 4f) * scale,
                cellAWorld.yMin,
                80f * scale,
                40f * scale), cellBWorld, "Grid CellB world rect");
        }
    }
}