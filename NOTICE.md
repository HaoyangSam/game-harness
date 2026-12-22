# Notices

`game-harness` / `dsh-game-harness` is an independent third-party bundle for
DeepSeek Harness (dsh). It is not affiliated with or endorsed by DeepSeek AI
or Unity Technologies.

- DeepSeek Harness (dsh) — MIT License, Copyright DeepSeek AI.
  https://github.com/deepseek-ai/deepseek-harness
  This bundle uses the host's tools/skills services; it does not redistribute
  DSH source code.
- Unity is a trademark of Unity Technologies. This bundle does not include
  engine binaries; it only detects installed Unity editors and launches them
  under the user's own license. Other product names are trademarks of their
  respective owners.
- No third-party game assets, code, or reverse-engineered content are bundled.
- Optional external tool Sculta (https://github.com/wrong-nebula/sculta) is
  licensed GPL-3.0-or-later and is NOT bundled. Game Harness only detects a
  user-installed `sculta` binary or invokes `npx -y sculta-3d@0.4.7` as a
  separate process; generated files are written to the user's workspace.
- The Sculta-Pipe templates under `templates/sculta-props/` are original
  Game Harness-authored scripts released under the repository's MIT License;
  they are not copied from Sculta's source code, examples, or assets.