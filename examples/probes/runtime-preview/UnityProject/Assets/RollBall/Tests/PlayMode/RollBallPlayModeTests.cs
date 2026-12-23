using System.Collections;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace GameHarness.RollBall.Tests
{
    /// <summary>
    /// Runtime-only probe tests: these require Unity PlayMode, not EditMode.
    /// They verify the harness can run PlayMode suites and capture isolated NUnit XML.
    /// </summary>
    public class RollBallPlayModeTests
    {
        [UnityTest]
        public IEnumerator BootstrapBuildsRuntimeWorldInPlayMode()
        {
            yield return null;
            var game = Object.FindAnyObjectByType<RollBallGame>();
            Assert.IsNotNull(game, "RollBallBootstrap should create RollBallGame when PlayMode starts");
            var ball = GameObject.Find("PlayerBall");
            Assert.IsNotNull(ball, "RollBallGame should build PlayerBall at runtime");
            Assert.IsNotNull(ball.GetComponent<Rigidbody>(), "PlayerBall should have a Rigidbody");
            Assert.IsNotNull(GameObject.Find("Floor"), "RollBallGame should build Floor at runtime");
            var chaser = GameObject.Find("Chaser");
            Assert.IsNotNull(chaser, "RollBallGame should build Chaser at runtime");
            Assert.IsNotNull(Object.FindAnyObjectByType<RollBallPickup>(), "Arena should contain pickup markers");
        }

        [UnityTest]
        public IEnumerator PhysicsMovesBallAndPickupCollectionWorksInPlayMode()
        {
            yield return null;
            var game = Object.FindAnyObjectByType<RollBallGame>();
            Assert.IsNotNull(game, "RollBallGame should exist before physics checks");
            var ball = GameObject.Find("PlayerBall");
            Assert.IsNotNull(ball, "PlayerBall should exist before physics checks");
            var body = ball.GetComponent<Rigidbody>();
            Assert.IsNotNull(body, "PlayerBall should have a Rigidbody");

            const BindingFlags privateInstance = BindingFlags.Instance | BindingFlags.NonPublic;
            var smokeDrive = typeof(RollBallGame).GetField("_smokeDrive", privateInstance);
            var smokeDirection = typeof(RollBallGame).GetField("_smokeDirection", privateInstance);
            Assert.IsNotNull(smokeDrive, "Probe expects RollBallGame._smokeDrive for deterministic runtime driving");
            Assert.IsNotNull(smokeDirection, "Probe expects RollBallGame._smokeDirection for deterministic runtime driving");

            Vector3 start = body.position;
            smokeDirection.SetValue(game, Vector3.right);
            smokeDrive.SetValue(game, true);
            for (int i = 0; i < 8; i++) yield return new WaitForFixedUpdate();
            smokeDrive.SetValue(game, false);
            Assert.Greater(body.position.x, start.x + 0.1f, "Ball should move under physics in PlayMode");

            RollBallPickup pickup = Object.FindAnyObjectByType<RollBallPickup>();
            Assert.IsNotNull(pickup, "Arena should contain a pickup");
            Assert.IsTrue(pickup.gameObject.activeSelf, "Pickup should start active");
            body.linearVelocity = Vector3.zero;
            body.position = new Vector3(pickup.transform.position.x, 0.46f, pickup.transform.position.z);
            yield return null;
            yield return new WaitForFixedUpdate();
            Assert.IsFalse(pickup.gameObject.activeSelf, "Moving the ball onto a pickup should collect and deactivate it");
        }
    }
}